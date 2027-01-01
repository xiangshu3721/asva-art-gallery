const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { URL } = require("url");

const COMPRESSIBLE_EXTS = new Set([".html", ".css", ".js", ".json", ".svg", ".bin"]);

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "guestbook.json");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".pdf": "application/pdf",
  ".bin": "application/octet-stream",
  ".woff2": "font/woff2"
};

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ comments: {}, likes: {} }, null, 2), "utf8");
  }
}

function readDb() {
  ensureDb();
  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      comments: parsed && typeof parsed.comments === "object" ? parsed.comments : {},
      likes: parsed && typeof parsed.likes === "object" ? parsed.likes : {},
      likedBy: parsed && typeof parsed.likedBy === "object" ? parsed.likedBy : {}
    };
  } catch {
    return { comments: {}, likes: {}, likedBy: {} };
  }
}

function writeDb(db) {
  ensureDb();
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmp, DB_FILE);
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function readBody(req, maxBytes = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sanitizeText(str, maxLen) {
  return String(str || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = reqUrl.pathname;

  if (req.method === "OPTIONS" && pathname.startsWith("/api/")) {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  // GET /api/comments?workId=XX  (or omit workId to get counts map)
  if (req.method === "GET" && pathname === "/api/comments") {
    const db = readDb();
    const workId = sanitizeText(reqUrl.searchParams.get("workId"), 20);
    if (workId) {
      const list = Array.isArray(db.comments[workId]) ? db.comments[workId] : [];
      sendJson(res, 200, { ok: true, workId, comments: list });
    } else {
      const counts = {};
      for (const [id, list] of Object.entries(db.comments)) {
        counts[id] = Array.isArray(list) ? list.length : 0;
      }
      sendJson(res, 200, { ok: true, counts, likes: db.likes });
    }
    return;
  }

  // POST /api/comments  { workId, author, text }
  if (req.method === "POST" && pathname === "/api/comments") {
    try {
      const body = await readBody(req);
      const workId = sanitizeText(body.workId, 20);
      const author = sanitizeText(body.author, 16) || "匿名观展者";
      const text = sanitizeText(body.text, 200);
      if (!workId || !text) {
        sendJson(res, 400, { ok: false, error: "请输入寄语内容" });
        return;
      }
      const db = readDb();
      if (!Array.isArray(db.comments[workId])) db.comments[workId] = [];
      const comment = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        author,
        text,
        createdAt: new Date().toISOString()
      };
      db.comments[workId].unshift(comment);
      // Cap at 300 messages per artwork to keep file compact
      if (db.comments[workId].length > 300) db.comments[workId].length = 300;
      writeDb(db);
      sendJson(res, 201, { ok: true, comment, total: db.comments[workId].length });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  // POST /api/likes  { workId, visitorId } (strictly 1 like per visitor per artwork)
  if (req.method === "POST" && pathname === "/api/likes") {
    try {
      const body = await readBody(req);
      const workId = sanitizeText(body.workId, 20);
      const visitorId = sanitizeText(body.visitorId, 48);
      if (!workId) {
        sendJson(res, 400, { ok: false, error: "Missing workId" });
        return;
      }
      const db = readDb();
      if (!Array.isArray(db.likedBy[workId])) db.likedBy[workId] = [];
      if (visitorId && db.likedBy[workId].includes(visitorId)) {
        sendJson(res, 200, {
          ok: true,
          workId,
          alreadyLiked: true,
          deltaCount: Number(db.likes[workId] || db.likedBy[workId].length)
        });
        return;
      }
      if (visitorId) db.likedBy[workId].push(visitorId);
      const prev = Number(db.likes[workId] || 0);
      db.likes[workId] = prev + 1;
      writeDb(db);
      sendJson(res, 200, { ok: true, workId, alreadyLiked: false, deltaCount: db.likes[workId] });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  // Static file server (protect against path traversal & block direct access to data/ or .git/)
  let relPath = decodeURIComponent(pathname);
  if (relPath === "/") relPath = "/index.html";
  const safePath = path.normalize(path.join(ROOT, relPath));
  if (
    !safePath.startsWith(ROOT) ||
    safePath.startsWith(DATA_DIR) ||
    safePath.includes(`${path.sep}.git`) ||
    safePath === path.join(ROOT, "server.js")
  ) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(safePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const cacheControl = ext === ".html" ? "no-cache" : "public, max-age=604800";
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    const shouldGzip = COMPRESSIBLE_EXTS.has(ext) && acceptEnc.includes("gzip") && stat.size > 1024;
    if (shouldGzip) {
      res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Encoding": "gzip",
        "Vary": "Accept-Encoding",
        "Cache-Control": cacheControl
      });
      fs.createReadStream(safePath).pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": cacheControl
      });
      fs.createReadStream(safePath).pipe(res);
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`ASVA 3D Gallery Server running at http://0.0.0.0:${PORT}`);
});
