/**
 * ASVA 活泉 · 《嘘｜她声与共振》
 * First-Person 3D Neo-Oriental Virtual Art Gallery Engine (Three.js WebGL)
 * - 4 interconnected thematic 3D gallery rooms + Entrance Atrium + Courtyard Pond
 * - All 22 real artworks with true aspect-ratio 3D frames, wall placards & overhead light halos
 * - Floor click-to-walk water-ripple reticle, 360° drag-look, WASD/Arrows, Mobile AR Gyroscope, Auto-Tour
 * - Real-time Day Rice-Paper <-> Soft Twilight 3D lighting & atmosphere transition
 */

class AsvaGallery3D {
  constructor(container, data, callbacks = {}) {
    this.container = container;
    this.data = data;
    this.cb = callbacks;

    this.theme = "day"; // "day" | "twilight"
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    // Camera / First-Person State (spawns comfortably back in Atrium)
    this.eyeHeight = 1.68;
    this.pos = new THREE.Vector3(0, this.eyeHeight, 13.8);
    this.targetPos = this.pos.clone();
    this.yaw = 0; // 0 looks toward -Z
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.isGliding = false;
    this.walkBobPhase = 0;

    // Input State
    this.keys = {};
    this.dpad = { forward: false, back: false, left: false, right: false };
    this.isDragging = false;
    this.dragMoved = false;
    this.lastX = 0;
    this.lastY = 0;
    this.gyroEnabled = false;
    this.gyroBaseAlpha = null;

    // Scene Collections
    this.artworkMeshes = [];
    this.artworkSpots = []; // { work, index, viewPos, viewYaw, wallPos }
    this.floorMesh = null;
    this.reticleGroup = null;
    this.floorWaypoints = [];
    this.silkCurtains = [];
    this.waveSculpture = null;
    this.wallMaterials = [];
    this.trimMaterials = [];
    this.floorMaterial = null;
    this.ceilingMaterial = null;
    this.pondMaterial = null;
    this.lanternMats = [];
    this.spotlightHalos = [];
    this.ambientLight = null;
    this.hemiLight = null;
    this.sunLight = null;
    this.roomLights = [];
    this.finalePlaqueMesh = null;

    // Active / Nearby State
    this.activeWorkIndex = -1;
    this.nearbyWorkIndex = -1;
    this.currentRoomId = 0;
    this.autoTour = false;
    this.autoTourIdx = 0;
    this.autoTourTimer = 0;

    this._initRenderer();
    this._initScene();
    this._buildArchitecture();
    this._buildCourtyard();
    this._buildArtworks();
    this._buildFinaleSculpture();
    this._buildFloorReticle();
    this._buildFloorWaypoints();
    this._bindEvents();
    this.setTheme("day");
    this._animate();
  }

  _initRenderer() {
    const isMobile = window.innerWidth < 900;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2));
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.container.appendChild(this.renderer.domElement);

    const aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(
      aspect < 0.85 ? 72 : 58,
      aspect,
      0.1,
      140
    );
    this.camera.position.copy(this.pos);
    this.camera.rotation.order = "YXZ";
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf3ece1);
    this.scene.fog = new THREE.FogExp2(0xf3ece1, 0.014);

    this.ambientLight = new THREE.AmbientLight(0xfff7ec, 0.95);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xfff6ea, 0xd8c8b6, 0.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe9d2, 0.72);
    this.sunLight.position.set(-14, 18, 12);
    this.scene.add(this.sunLight);

    // Warm gallery ceiling lights per room
    const roomZs = [7, -8, -30, -53, -74];
    roomZs.forEach((z) => {
      const pt = new THREE.PointLight(0xffe4c4, 1.1, 26, 1.4);
      pt.position.set(0, 4.1, z);
      this.scene.add(pt);
      this.roomLights.push(pt);
    });
  }

  // Generate subtle procedural cocoa-egg-milk (可可蛋奶) plaster texture
  _makePaperTexture(baseHex = "#eae1d3", noiseAlpha = 0.024) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2200; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const w = 1 + Math.random() * 3.5;
      ctx.fillStyle = `rgba(128, 106, 84, ${Math.random() * noiseAlpha})`;
      ctx.fillRect(x, y, w, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Generate crisp HD canvas wall typography panel (memory-safe for iOS/WeChat WebGL)
  _makeWallTextTexture(lines, opts = {}) {
    const logicalW = opts.width || 1024;
    const logicalH = opts.height || 512;
    const scale = Math.min(1.5, 2048 / Math.max(logicalW, logicalH));

    const c = document.createElement("canvas");
    c.width = Math.round(logicalW * scale);
    c.height = Math.round(logicalH * scale);
    const ctx = c.getContext("2d");
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    ctx.clearRect(0, 0, logicalW, logicalH);
    if (opts.bg) {
      ctx.fillStyle = opts.bg;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 3;
      ctx.strokeRect(20, 20, logicalW - 40, logicalH - 40);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    lines.forEach((l) => {
      ctx.fillStyle = l.color || "#2c2421";
      ctx.font = l.font || '500 44px "Songti SC", "STSong", "Noto Serif SC", serif';
      ctx.fillText(l.text, logicalW / 2, l.y);
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    tex.needsUpdate = true;
    return tex;
  }

  // Editorial Museum Atrium Feature Wall (序厅主墙满铺：5.6m × 4.5m 无留边，左深黑 × 右宣纸)
  _makeAtriumWallTexture() {
    const W = 1800, H = 1446;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    const splitX = 630;

    // 1. Left Dark Architectural Obsidian Panel (深炭黑砖石肌理，上下左右满铺)
    ctx.fillStyle = "#181716";
    ctx.fillRect(0, 0, splitX, H);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.048)";
    ctx.lineWidth = 1.5;
    for (let y = 0; y < H; y += 58) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(splitX, y); ctx.stroke();
    }
    for (let row = 0; row < H / 58; row++) {
      const off = (row % 2) * 68;
      for (let x = off; x < splitX; x += 136) {
        ctx.beginPath(); ctx.moveTo(x, row * 58); ctx.lineTo(x, (row + 1) * 58); ctx.stroke();
      }
    }

    // 2. Right Warm Handmade Rice-Paper Panel (暖米宣纸肌理，上下左右满铺)
    ctx.fillStyle = "#f4efe6";
    ctx.fillRect(splitX, 0, W - splitX, H);
    let seed = 3141;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 4200; i++) {
      const x = splitX + rand() * (W - splitX);
      const y = rand() * H;
      const len = 2 + rand() * 9;
      ctx.fillStyle = rand() > 0.5
        ? `rgba(148, 126, 98, ${0.04 + rand() * 0.06})`
        : `rgba(182, 160, 130, ${0.03 + rand() * 0.05})`;
      ctx.fillRect(x, y, len, 1.2);
    }

    // Minimalist botanical / acoustic-silk ink line art in far right negative space
    ctx.save();
    ctx.strokeStyle = "rgba(44, 36, 33, 0.13)";
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      const bx = W - 250 + i * 36;
      ctx.moveTo(bx, H);
      ctx.bezierCurveTo(bx - 30, H - 280 - i * 30, bx + 34, H - 540, bx - 12, H - 720 - (i % 3) * 80);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(W - 148, 340, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W - 148, 340, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 3. Left Panel Editorial Typography (with real ASVA logo + ASVA wordmark)
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f2ebe0";
    ctx.font = '500 44px Georgia, "Times New Roman", serif';
    ctx.fillText("ASVA", 158, 149);
    ctx.textBaseline = "alphabetic";

    // Sculptural hero character「嘘」
    ctx.fillStyle = "#f6f0e6";
    ctx.font = '400 196px "Songti SC", "STSong", "Noto Serif SC", serif';
    ctx.fillText("嘘", 68, 520);

    ctx.fillStyle = "#b33d2e";
    ctx.fillRect(74, 574, 72, 3.5);

    ctx.fillStyle = "#f2ebe0";
    ctx.font = '400 58px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText("她声与共振", 72, 668);

    ctx.fillStyle = "#c5b296";
    ctx.font = 'italic 27px Georgia, serif';
    ctx.fillText("Shh · Her Voice & Resonance", 74, 724);

    ctx.fillStyle = "#dfd2be";
    ctx.font = '400 32px "Songti SC", "PingFang SC", serif';
    ctx.fillText("小调，亦是发声", 74, 814);

    // Bottom architectural metadata on black panel
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(72, 1216); ctx.lineTo(splitX - 72, 1216); ctx.stroke();

    ctx.fillStyle = "#b8ab9a";
    ctx.font = '400 23px "PingFang SC", sans-serif';
    ctx.fillText("四幕空间  ·  二十二件女性主题作品", 72, 1274);
    ctx.fillStyle = "#8a7e72";
    ctx.font = '400 21px "PingFang SC", sans-serif';
    ctx.fillText("ASVA 活泉 · 用艺术点亮爱与美的生命", 72, 1320);

    // 4. Right Panel Swiss-Oriental Curatorial Foreword
    const rx = splitX + 86;
    const rightEdge = W - 86;

    ctx.fillStyle = "#1b1816";
    ctx.font = '400 98px "Songti SC", "STSong", "Noto Serif SC", serif';
    ctx.fillText("序", rx, 232);

    ctx.fillStyle = "#7a6b5c";
    ctx.font = 'italic 25px Georgia, serif';
    ctx.fillText("FOREWORD", rx + 4, 278);

    ctx.textAlign = "right";
    ctx.fillStyle = "#5c5047";
    ctx.font = '400 27px "Songti SC", serif';
    ctx.fillText("（写给你，也写给每一个她）", rightEdge, 224);

    ctx.strokeStyle = "#cfc3b2";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(rx, 326); ctx.lineTo(rightEdge, 326); ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#241f1c";
    ctx.font = '400 34px "PingFang SC", "Songti SC", serif';
    const para1 = [
      "我们并非没有力量，只是它常被“懂事、付出、忍耐”所遮蔽。",
      "这次画展不控诉、不对立，借由丙烯、手绘与 AI，",
      "把被压低的声音、被忽略的愿望和被搁置的自我画出来——",
      "在这里，柔软与锋利、脆弱与倔强，都被允许如实呈现。"
    ];
    para1.forEach((line, i) => ctx.fillText(line, rx, 446 + i * 70));

    // Short vertical vermilion accent bar + second poetic stanza
    ctx.fillStyle = "#b33d2e";
    ctx.fillRect(rx, 796, 4.5, 132);

    ctx.fillStyle = "#3a2e27";
    ctx.font = '500 35px "Songti SC", "PingFang SC", serif';
    ctx.fillText("一声轻“嘘”，不是沉默，", rx + 28, 846);
    ctx.fillText("是邀你放轻脚步，听见一个个“她”的小调。", rx + 28, 912);

    ctx.fillStyle = "#b33d2e";
    ctx.font = '500 36px "Songti SC", "PingFang SC", serif';
    ctx.fillText("愿你在这些画面里，遇见他人，也照见自己。", rx, 1028);

    ctx.fillStyle = "#8a7a6a";
    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillText("A quiet \"shh\" is never silence — it is an invitation to listen to her minor key.", rx, 1094);

    // Bottom museum grid footer
    ctx.strokeStyle = "#cfc3b2";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(rx, 1216); ctx.lineTo(rightEdge, 1216); ctx.stroke();

    ctx.fillStyle = "#241f1c";
    ctx.font = '500 24px "PingFang SC", sans-serif';
    ctx.fillText("丙烯  ·  电子手绘  ·  AI 共创", rx, 1274);
    ctx.fillStyle = "#7a6b5c";
    ctx.font = '400 22px Georgia, serif';
    ctx.fillText("Curated by ASVA Living Spring", rx, 1318);

    ctx.textAlign = "right";
    ctx.fillStyle = "#5c5047";
    ctx.font = '400 24px "PingFang SC", sans-serif';
    ctx.fillText("请沿地面光圈步入第一幕  →", rightEdge, 1294);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    tex.needsUpdate = true;

    // Draw real transparent ASVA logo onto top-left of obsidian panel once loaded
    const logoImg = new Image();
    logoImg.onload = () => {
      ctx.drawImage(logoImg, 68, 112, 72, 72);
      tex.needsUpdate = true;
    };
    logoImg.src = "assets/asva-logo.png";

    return tex;
  }

  // Editorial Museum Finale Epilogue Wall (尾厅整墙满铺：12.0m × 4.8m 无留边，左宣纸 × 右深黑，首尾呼应)
  _makeFinaleWallTexture() {
    const W = 2048, H = 820;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    const splitX = 1310;

    // 1. Left Warm Handmade Rice-Paper Panel (满铺左侧)
    ctx.fillStyle = "#f4efe6";
    ctx.fillRect(0, 0, splitX, H);
    let seed = 8291;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < 3600; i++) {
      const x = rand() * splitX;
      const y = rand() * H;
      const len = 2 + rand() * 9;
      ctx.fillStyle = rand() > 0.5
        ? `rgba(148, 126, 98, ${0.04 + rand() * 0.06})`
        : `rgba(182, 160, 130, ${0.03 + rand() * 0.05})`;
      ctx.fillRect(x, y, len, 1.2);
    }

    // 2. Right Deep Architectural Obsidian Panel (满铺右侧，与序厅首尾呼应)
    ctx.fillStyle = "#181716";
    ctx.fillRect(splitX, 0, W - splitX, H);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.048)";
    ctx.lineWidth = 1.4;
    for (let y = 0; y < H; y += 48) {
      ctx.beginPath(); ctx.moveTo(splitX, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let row = 0; row < H / 48; row++) {
      const off = (row % 2) * 60;
      for (let x = splitX + off; x < W; x += 120) {
        ctx.beginPath(); ctx.moveTo(x, row * 48); ctx.lineTo(x, (row + 1) * 48); ctx.stroke();
      }
    }

    // 3. Left Panel Curatorial Epilogue Typography (居中偏左宽裕构图，手机与电脑均完整可读)
    const lx = 150;
    const leftEdge = splitX - 100;

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "#1b1816";
    ctx.font = '400 72px "Songti SC", "STSong", "Noto Serif SC", serif';
    ctx.fillText("跋", lx, 132);

    ctx.fillStyle = "#7a6b5c";
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText("EPILOGUE · RESONANCE", lx + 86, 126);

    ctx.textAlign = "right";
    ctx.fillStyle = "#5c5047";
    ctx.font = '400 22px "Songti SC", serif';
    ctx.fillText("（尾厅 · 与序厅首尾相望）", leftEdge, 126);

    ctx.strokeStyle = "#cfc3b2";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(lx, 166); ctx.lineTo(leftEdge, 166); ctx.stroke();

    // Elevated thematic title
    ctx.textAlign = "left";
    ctx.fillStyle = "#1b1816";
    ctx.font = '500 44px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText("当小调彼此呼应，便成海与光", lx, 240);

    // Body stanza 1
    ctx.fillStyle = "#28221e";
    ctx.font = '400 26px "PingFang SC", "Songti SC", serif';
    const ep1 = [
      "走过二十二幅画，我们看见的不只是曾被压低的声音，",
      "更是一个个“她”从被观看、被定义，重新站回生命中央的瞬间。",
      "当色彩与思索落下，柔软有了锋芒，脆弱生出了力量；",
      "那些曾独自反复回响的小调，此刻在此彼此认出、温柔共振。"
    ];
    ep1.forEach((line, i) => ctx.fillText(line, lx, 310 + i * 48));

    // Accent bar + closing elevation
    ctx.fillStyle = "#b33d2e";
    ctx.fillRect(lx, 524, 4, 92);

    ctx.fillStyle = "#3a2e27";
    ctx.font = '500 27px "Songti SC", "PingFang SC", serif';
    ctx.fillText("走出展厅，愿你不必迎合宏大，也不再藏起真实——", lx + 24, 558);
    ctx.fillStyle = "#b33d2e";
    ctx.fillText("勇敢表达，成为自己的主语，照见彼此，也照亮自己。", lx + 24, 606);

    ctx.fillStyle = "#8a7a6a";
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText("When quiet minor keys answer one another, they become the sea and the light.", lx, 668);

    ctx.strokeStyle = "#cfc3b2";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(lx, 706); ctx.lineTo(leftEdge, 706); ctx.stroke();

    ctx.fillStyle = "#5c5047";
    ctx.font = '400 20px "PingFang SC", sans-serif';
    ctx.fillText("《嘘｜她声与共振》 · 线上当代艺术展", lx, 752);

    // 4. Right Dark Architectural Panel (声波图腾 + 真实 ASVA Logo + 社群互动入口)
    const rx = splitX + 76;
    const panelCenter = splitX + (W - splitX) / 2;

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f2ebe0";
    ctx.font = '500 36px Georgia, "Times New Roman", serif';
    ctx.fillText("ASVA", rx + 72, 103);
    ctx.textBaseline = "alphabetic";

    // Minimalist golden resonance wave illustration on obsidian background
    ctx.save();
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let x = rx; x <= W - 76; x += 6) {
        const n = (x - rx) / (W - 76 - rx);
        const env = Math.sin(n * Math.PI);
        const y = 266 + Math.sin(n * 14 + k * 1.1) * env * (28 + k * 10);
        if (x === rx) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = k === 0 ? "rgba(219, 185, 136, 0.85)" : `rgba(219, 185, 136, ${0.42 - k * 0.1})`;
      ctx.lineWidth = k === 0 ? 2.2 : 1.4;
      ctx.stroke();
    }
    ctx.restore();

    ctx.textAlign = "center";
    ctx.fillStyle = "#f4eee4";
    ctx.font = '400 44px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText("她声回响", panelCenter, 368);

    ctx.fillStyle = "#c5b296";
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText("Her Voice Echoes On", panelCenter, 404);

    // Spring Festival Offline Exhibition Teaser Badge (春节线下展预告提醒)
    const noticeW = 520, noticeH = 58;
    const nx = panelCenter - noticeW / 2, ny = 442;
    ctx.fillStyle = "rgba(219, 185, 136, 0.14)";
    ctx.fillRect(nx, ny, noticeW, noticeH);
    ctx.strokeStyle = "rgba(219, 185, 136, 0.65)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(nx, ny, noticeW, noticeH);

    ctx.fillStyle = "#f0d4a4";
    ctx.textBaseline = "middle";
    ctx.font = '500 24px "PingFang SC", "Songti SC", sans-serif';
    ctx.fillText("✦  春节期间，敬请期待线下艺术展！", panelCenter, ny + noticeH / 2 + 1);
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "#b8ab9a";
    ctx.font = '400 21px "PingFang SC", sans-serif';
    ctx.fillText("扫码参加线上社群互动共创 · 领取电子画册", panelCenter, 540);

    // Refined vermilion CTA button on dark panel
    const btnW = 360, btnH = 62;
    const bx = panelCenter - btnW / 2, by = 574, r = 31;
    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.lineTo(bx + btnW - r, by);
    ctx.quadraticCurveTo(bx + btnW, by, bx + btnW, by + r);
    ctx.lineTo(bx + btnW, by + btnH - r);
    ctx.quadraticCurveTo(bx + btnW, by + btnH, bx + btnW - r, by + btnH);
    ctx.lineTo(bx + r, by + btnH);
    ctx.quadraticCurveTo(bx, by + btnH, bx, by + btnH - r);
    ctx.lineTo(bx, by + r);
    ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath();
    ctx.fillStyle = "#b33d2e";
    ctx.fill();

    ctx.fillStyle = "#fffaf4";
    ctx.textBaseline = "middle";
    ctx.font = '500 24px "PingFang SC", sans-serif';
    ctx.fillText("轻触此墙 · 加入艺术社群  ›", panelCenter, by + btnH / 2 + 1);

    ctx.textBaseline = "alphabetic";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(rx, 706); ctx.lineTo(W - 76, 706); ctx.stroke();

    ctx.fillStyle = "#8a7e72";
    ctx.font = '400 19px "PingFang SC", sans-serif';
    ctx.fillText("ASVA 活泉 · 用艺术点亮爱与美的生命", panelCenter, 752);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    tex.needsUpdate = true;

    const logoImg = new Image();
    logoImg.onload = () => {
      ctx.drawImage(logoImg, rx - 4, 72, 60, 60);
      tex.needsUpdate = true;
    };
    logoImg.src = "assets/asva-logo.png";

    return tex;
  }

  // Generate soft radial overhead light halo for gallery wall above each painting
  _makeLightHaloTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(128, 30, 8, 128, 110, 125);
    g.addColorStop(0, "rgba(255, 232, 198, 0.55)");
    g.addColorStop(0.5, "rgba(255, 224, 185, 0.18)");
    g.addColorStop(1, "rgba(255, 224, 185, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Generate matte-satin light-gray architectural cement tile floor matching camera-photo-1.jpg
  _makeSandstoneTileTexture() {
    const S = 1024;
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S;
    const ctx = c.getContext("2d");

    // Seeded deterministic PRNG for organic troweled concrete clouding
    let seed = 7319;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Soft serene architectural cement gray base
    ctx.fillStyle = "#a8aaa7";
    ctx.fillRect(0, 0, S, S);

    // Large 1:2 rectangular cement tiles in half-offset staggered running bond (matching reference photo)
    const cols = 2; // 512px wide -> 1.2m
    const rows = 4; // 256px tall -> 0.6m
    const tileW = S / cols;
    const tileH = S / rows;
    const tileTones = [
      "#a9aba8", "#a2a5a1", "#aeb0ad", "#a5a8a4",
      "#a7aaa6", "#b0b2af", "#a1a4a0", "#abadaa"
    ];

    for (let r = 0; r < rows; r++) {
      const offsetX = (r % 2 === 1) ? tileW * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const tx = col * tileW + offsetX;
        const ty = r * tileH;
        const toneIdx = ((r * 3 + col + 4) % tileTones.length + tileTones.length) % tileTones.length;
        const tone = tileTones[toneIdx];

        ctx.save();
        ctx.beginPath();
        ctx.rect(tx, ty, tileW, tileH);
        ctx.clip();

        // Base cement wash
        ctx.fillStyle = tone;
        ctx.fillRect(tx, ty, tileW, tileH);

        // Broad, soft troweled micro-cement clouding & water-stain patina
        for (let m = 0; m < 28; m++) {
          const cx = tx + rand() * tileW;
          const cy = ty + rand() * tileH;
          const rad = 55 + rand() * 145;
          const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, rad);
          const isLight = rand() > 0.48;
          grad.addColorStop(0, isLight
            ? `rgba(218, 220, 217, ${0.10 + rand() * 0.12})`
            : `rgba(118, 121, 118, ${0.09 + rand() * 0.11})`);
          grad.addColorStop(1, "rgba(168, 170, 167, 0)");
          ctx.fillStyle = grad;
          ctx.fillRect(tx, ty, tileW, tileH);
        }

        // Subtle sweeping trowel wisps
        for (let s = 0; s < 10; s++) {
          const sx = tx + rand() * tileW;
          const sy = ty + rand() * tileH;
          const len = 45 + rand() * 110;
          ctx.strokeStyle = rand() > 0.5
            ? `rgba(128, 131, 128, ${0.05 + rand() * 0.05})`
            : `rgba(224, 226, 223, ${0.05 + rand() * 0.05})`;
          ctx.lineWidth = 6 + rand() * 14;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + len * 0.45, sy + (rand() - 0.5) * 28, sx + len, sy + (rand() - 0.5) * 24);
          ctx.stroke();
        }

        // Ultra-fine smooth concrete mineral micro-grain
        for (let p = 0; p < 900; p++) {
          const px = tx + rand() * tileW;
          const py = ty + rand() * tileH;
          const sz = 0.8 + rand() * 1.4;
          ctx.fillStyle = rand() > 0.5
            ? `rgba(110, 113, 110, ${0.07 + rand() * 0.09})`
            : `rgba(225, 227, 224, ${0.07 + rand() * 0.09})`;
          ctx.fillRect(px, py, sz, sz);
        }

        ctx.restore();

        // Refined hairline cement tile grout seam (subtle, calm architectural look)
        ctx.strokeStyle = "rgba(104, 107, 104, 0.28)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(tx + 0.8, ty + 0.8, tileW - 1.6, tileH - 1.6);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    // Floor is 12m wide x 99.5m long; 1 texture tile = 2.4m (2x1.2m) x 2.4m (4x0.6m)
    tex.repeat.set(5, 41);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  // Generate warm woven jute/sisal area rug texture
  _makeSisalRugTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#b58e62";
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 4) {
      for (let x = 0; x < 256; x += 6) {
        const alt = ((x / 6 + y / 4) % 2 === 0);
        ctx.fillStyle = alt ? "rgba(148, 108, 66, 0.42)" : "rgba(218, 184, 138, 0.32)";
        ctx.fillRect(x, y, 5, 3);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _buildArchitecture() {
    const H = 4.8;
    const W = 12; // x: -6 to +6
    const zStart = 15.5;
    const zEnd = -84;
    const totalLen = zStart - zEnd; // 99.5m
    const centerZ = (zStart + zEnd) / 2;

    const paperTex = this._makePaperTexture("#f5efe6", 0.04);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf6f0e7,
      map: paperTex,
      roughness: 0.92,
      metalness: 0.02
    });
    this.wallMaterials.push(wallMat);

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xc2a882,
      roughness: 0.5,
      metalness: 0.25
    });
    this.trimMaterials.push(trimMat);

    // Smooth Matte-Satin Architectural Cement Tile Floor (matching camera-photo-1.jpg)
    const floorTex = this._makeSandstoneTileTexture();
    this.floorMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.44,
      metalness: 0.06
    });

    const floorGeo = new THREE.PlaneGeometry(W, totalLen);
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMaterial);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.set(0, 0, centerZ);
    this.floorMesh.name = "walkable-floor";
    this.scene.add(this.floorMesh);

    // Ceiling with recessed skylight strips (warm cocoa-cream 可可蛋奶)
    this.ceilingMaterial = new THREE.MeshStandardMaterial({
      color: 0xeee6d8,
      roughness: 0.95
    });
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, totalLen), this.ceilingMaterial);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, H, centerZ);
    this.scene.add(ceil);

    // Linear skylight luminous beams running down ceiling
    const skylightMat = new THREE.MeshBasicMaterial({ color: 0xfff8ee, transparent: true, opacity: 0.85 });
    this.lanternMats.push(skylightMat);
    [-2.4, 2.4].forEach((sx) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.45, totalLen - 6), skylightMat);
      strip.rotation.x = Math.PI / 2;
      strip.position.set(sx, H - 0.02, centerZ);
      this.scene.add(strip);
    });

    // Right solid wall (x = +6)
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(totalLen, H), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(W / 2, H / 2, centerZ);
    this.scene.add(rightWall);

    // Baseboard trim right
    const rightBase = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, totalLen), trimMat);
    rightBase.position.set(W / 2 - 0.03, 0.07, centerZ);
    this.scene.add(rightBase);

    // Left wall (x = -6): Alternating solid gallery wall segments & panoramic courtyard windows!
    // Solid bays where left-side artworks hang, open glass bays in Atrium & between acts
    const leftSolidSegments = [
      { z1: -1.5, z2: -16.5 },
      { z1: -20.5, z2: -40.5 },
      { z1: -44.0, z2: -62.5 },
      { z1: -66.5, z2: -84.0 }
    ];
    leftSolidSegments.forEach((seg) => {
      const len = seg.z1 - seg.z2;
      const cz = (seg.z1 + seg.z2) / 2;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, H), wallMat);
      m.rotation.y = Math.PI / 2;
      m.position.set(-W / 2, H / 2, cz);
      this.scene.add(m);

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, len), trimMat);
      base.position.set(-W / 2 + 0.03, 0.07, cz);
      this.scene.add(base);
    });

    // Window mullions on open courtyard glass sections
    const glassBays = [
      { z1: 12.0, z2: -1.5 },
      { z1: -16.5, z2: -20.5 },
      { z1: -40.5, z2: -44.0 },
      { z1: -62.5, z2: -66.5 }
    ];
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.1,
      metalness: 0.1
    });
    glassBays.forEach((bay) => {
      const len = bay.z1 - bay.z2;
      const cz = (bay.z1 + bay.z2) / 2;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, H - 0.3), glassMat);
      pane.rotation.y = Math.PI / 2;
      pane.position.set(-W / 2, H / 2, cz);
      this.scene.add(pane);

      // Slender Oriental wood/bronze vertical mullions
      const count = Math.max(2, Math.round(len / 2.2));
      for (let i = 0; i <= count; i++) {
        const mz = bay.z1 - (len / count) * i;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, H, 0.07), trimMat);
        mullion.position.set(-W / 2, H / 2, mz);
        this.scene.add(mullion);
      }
      // Horizontal lattice transom
      const transom = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), trimMat);
      transom.position.set(-W / 2, H - 0.85, cz);
      this.scene.add(transom);

      // Hanging flowing sheer silk curtain near window edge (轻纱帷幔)
      this._addSilkCurtain(-W / 2 + 0.38, bay.z1 - 0.55);
    });

    // Back Entrance Wall (z = +12) & Far Finale Wall (z = -84)
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat);
    backWall.rotation.y = Math.PI;
    backWall.position.set(0, H / 2, zStart);
    this.scene.add(backWall);

    const endWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat);
    endWall.position.set(0, H / 2, zEnd);
    this.scene.add(endWall);

    // ===== Entrance Feature Partition Wall at z = +2.5 =====
    const introWallH = H - 0.3;
    const introWall = new THREE.Mesh(new THREE.BoxGeometry(5.6, introWallH, 0.35), wallMat);
    introWall.position.set(0, introWallH / 2, 2.5);
    this.scene.add(introWall);

    const introTex = this._makeAtriumWallTexture();
    const introSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, introWallH),
      new THREE.MeshBasicMaterial({ map: introTex })
    );
    introSign.position.set(0, introWallH / 2, 2.685);
    this.scene.add(introSign);

    // ===== Inter-Room Oriental Moon-Gate Portal Dividers =====
    const portals = [
      { z: -18, roman: "第二幕", title: "裂隙与低语", en: "ACT II · FISSURES & WHISPERS" },
      { z: -42, roman: "第三幕", title: "镜面与边界", en: "ACT III · MIRRORS & BOUNDARIES" },
      { z: -64, roman: "第四幕", title: "成为海与光", en: "ACT IV · BECOMING SEA & LIGHT" }
    ];

    portals.forEach((p) => {
      // Left & Right architectural piers leaving a generous 4.8m center opening
      const pierW = (W - 4.8) / 2; // 3.6m each
      [-1, 1].forEach((side) => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(pierW, H, 0.42), wallMat);
        pier.position.set(side * (W / 2 - pierW / 2), H / 2, p.z);
        this.scene.add(pier);
      });
      // Top header beam above doorway
      const header = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.15, 0.42), wallMat);
      header.position.set(0, H - 1.15 / 2, p.z);
      this.scene.add(header);

      // Subtle champagne-gold portal arch trim
      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.38, 0.045, 12, 48, Math.PI),
        trimMat
      );
      archRing.position.set(0, 1.35, p.z + 0.22);
      this.scene.add(archRing);

      // Bilingual Curatorial Typography right on the portal header!
      const pTex = this._makeWallTextTexture([
        { text: `${p.roman} · ${p.title}`, y: 182, font: '500 58px "Songti SC", "Noto Serif SC", serif', color: "#1f1916" },
        { text: p.en, y: 296, font: '500 24px Georgia, serif', color: "#b33d2e" }
      ], { width: 1024, height: 380 });
      const pSign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 1.05),
        new THREE.MeshBasicMaterial({ map: pTex, transparent: true })
      );
      pSign.position.set(0, H - 0.56, p.z + 0.23);
      this.scene.add(pSign);

      // Flowing sheer silk curtains framing each portal
      this._addSilkCurtain(-2.25, p.z + 0.3);
      this._addSilkCurtain(2.25, p.z + 0.3);

      // Warm hanging Oriental lantern accent beside portal
      this._addLantern(-3.2, 3.35, p.z + 0.45);
      this._addLantern(3.2, 3.35, p.z + 0.45);
    });

    // Curated Sparse Sculptural Gallery Furniture
    this._buildCuratedFurniture();

    // Finale Wall Thematic Epilogue Plaque at z = -83.92 (整面尾墙满铺，上下左右无留边)
    const finTex = this._makeFinaleWallTexture();
    this.finalePlaqueMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(W, H),
      new THREE.MeshBasicMaterial({ map: finTex })
    );
    this.finalePlaqueMesh.position.set(0, H / 2, -83.92);
    this.finalePlaqueMesh.userData = { isFinaleCommunity: true };
    this.scene.add(this.finalePlaqueMesh);
  }

  _buildCuratedFurniture() {
    const sisalTex = this._makeSisalRugTexture();
    const rugMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sisalTex,
      roughness: 0.95,
      metalness: 0.0
    });
    const blackWoodMat = new THREE.MeshStandardMaterial({
      color: 0x1b1918,
      roughness: 0.52,
      metalness: 0.08
    });
    const redLacquerMat = new THREE.MeshStandardMaterial({
      color: 0xa82e24,
      roughness: 0.36,
      metalness: 0.1
    });
    const cognacLeatherMat = new THREE.MeshStandardMaterial({
      color: 0x6f3b23,
      roughness: 0.48,
      metalness: 0.06
    });
    const boucleMat = new THREE.MeshStandardMaterial({
      color: 0xede5d8,
      roughness: 0.92,
      metalness: 0.0
    });
    const rawTimberMat = new THREE.MeshStandardMaterial({
      color: 0x8f5b34,
      roughness: 0.72,
      metalness: 0.04
    });
    const glassTopMat = new THREE.MeshPhysicalMaterial({
      color: 0xeff4f0,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.05
    });
    const smokedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x2d2926,
      transparent: true,
      opacity: 0.68,
      roughness: 0.1,
      metalness: 0.12
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xc8c5be,
      roughness: 0.22,
      metalness: 0.82
    });
    const ceramicMat = new THREE.MeshStandardMaterial({
      color: 0xece4d8,
      roughness: 0.65
    });

    const addRug = (x, z, w, d) => {
      const rug = new THREE.Mesh(new THREE.BoxGeometry(w, 0.018, d), rugMat);
      rug.position.set(x, 0.009, z);
      this.scene.add(rug);
    };

    // Helper: Architectural Matte Black Timber Bench-Sofa
    const addBlackArchSofa = (x, z, rotY = 0) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 2.25), blackWoodMat);
      seat.position.set(0, 0.42, 0);
      g.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 2.25), blackWoodMat);
      back.position.set(-0.32, 0.62, 0);
      g.add(back);
      [-1.06, 1.06].forEach((ez) => {
        const end = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.78, 0.14), blackWoodMat);
        end.position.set(0, 0.39, ez);
        g.add(end);
      });
      [-0.36, 0.36].forEach((cz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), blackWoodMat);
        leg.position.set(0.28, 0.18, cz);
        g.add(leg);
      });
      this.scene.add(g);
    };

    // Helper: Sculptural Slatted Lounge Chair (supports vermilion red or matte black)
    const addSlattedLoungeChair = (x, z, rotY = 0, mat = blackWoodMat) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.045, 0.72), mat);
      seat.position.set(0, 0.36, 0);
      seat.rotation.z = 0.16;
      g.add(seat);

      const backGroup = new THREE.Group();
      backGroup.position.set(0.28, 0.36, 0);
      backGroup.rotation.z = -0.34;
      for (let i = 0; i < 6; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.88, 0.045), mat);
        slat.position.set(0, 0.44, -0.3 + i * 0.12);
        backGroup.add(slat);
      }
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.72), mat);
      topRail.position.set(0, 0.86, 0);
      backGroup.add(topRail);
      g.add(backGroup);

      [-0.34, 0.34].forEach((lz) => {
        const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.045), mat);
        frontLeg.position.set(-0.28, 0.24, lz);
        g.add(frontLeg);
        const rearLeg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.76, 0.045), mat);
        rearLeg.position.set(0.46, 0.22, lz);
        rearLeg.rotation.z = 0.72;
        g.add(rearLeg);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.035, 0.045), mat);
        arm.position.set(0.05, 0.52, lz);
        g.add(arm);
      });
      this.scene.add(g);
    };

    // Helper: Plush Low-Slung Cognac Leather Togo Lounge Sofa (inspired by reference photo)
    const addTogoLeatherSofa = (x, z, rotY = 0) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;

      // Sculpted low quilted base
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 0.96), cognacLeatherMat);
      base.position.set(0, 0.13, 0);
      g.add(base);

      // Three rounded horizontal seat bolsters for plush Togo silhouette
      [-0.28, 0.0, 0.28].forEach((sz, idx) => {
        const bolster = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.13, 0.9, 14),
          cognacLeatherMat
        );
        bolster.rotation.z = Math.PI / 2;
        bolster.position.set(0, 0.28 - idx * 0.02, sz);
        g.add(bolster);
      });

      // Reclined quilted backrest with curved pillowy ribs
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.56, 0.28), cognacLeatherMat);
      back.position.set(0, 0.48, -0.34);
      back.rotation.x = -0.36;
      g.add(back);

      [0.36, 0.55, 0.71].forEach((by, idx) => {
        const rib = new THREE.Mesh(
          new THREE.CylinderGeometry(0.115, 0.115, 0.88, 14),
          cognacLeatherMat
        );
        rib.rotation.z = Math.PI / 2;
        rib.position.set(0, by, -0.25 - idx * 0.08);
        g.add(rib);
      });

      this.scene.add(g);
    };

    // Helper: Sleek Low Smoked-Glass & Chrome Coffee Table with Red Art Book (inspired by reference photo)
    const addSmokedGlassTable = (x, z) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.025, 0.92), smokedGlassMat);
      top.position.set(0, 0.29, 0);
      g.add(top);

      // Minimalist chrome sled frame
      [-0.36, 0.36].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.28, 0.78), chromeMat);
        leg.position.set(lx, 0.14, 0);
        g.add(leg);
      });

      // Red art catalog book accent on the smoked glass
      const book = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.032, 0.31), redLacquerMat);
      book.position.set(0.12, 0.318, -0.06);
      book.rotation.y = 0.22;
      g.add(book);
      this.scene.add(g);
    };

    // Helper: Soft Warm Cream Bouclé 2-Seater Gallery Sofa
    const addBoucleSofa = (x, z, rotY = 0) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      // Plinth base
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.1, 0.86), rawTimberMat);
      plinth.position.set(0, 0.05, 0);
      g.add(plinth);
      // Thick plush seat cushion
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.28, 0.84), boucleMat);
      seat.position.set(0, 0.24, 0.02);
      g.add(seat);
      // Soft rounded backrest
      const back = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.44, 0.22), boucleMat);
      back.position.set(0, 0.56, -0.3);
      g.add(back);
      // Rounded armrests
      [-0.86, 0.86].forEach((ax) => {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.36, 0.84), boucleMat);
        arm.position.set(ax, 0.44, 0.02);
        g.add(arm);
      });
      // Accent vermilion throw pillow
      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.12), redLacquerMat);
      pillow.position.set(-0.56, 0.52, -0.1);
      pillow.rotation.set(-0.18, 0.24, 0.08);
      g.add(pillow);
      this.scene.add(g);
    };

    // Helper: Raw-Timber & Thick Glass Low Coffee Table
    const addTimberGlassTable = (x, z) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      [-0.52, 0.48].forEach((tz, i) => {
        const block = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.46), rawTimberMat);
        block.position.set(i === 0 ? -0.04 : 0.04, 0.18, tz);
        block.rotation.y = i === 0 ? 0.08 : -0.06;
        g.add(block);
      });
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.03, 1.72), glassTopMat);
      top.position.set(0, 0.375, 0);
      g.add(top);
      const vessel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.09, 0.14, 16), ceramicMat);
      vessel.position.set(0.04, 0.46, -0.15);
      g.add(vessel);
      this.scene.add(g);
    };

    // Keep Room 2 (z = -30) as the signature Collector Salon Island with Vermilion Red Lounge Chair!
    // (Room 1 & Room 3 center islands are upgraded to classical marble Goddess Sculptures!)
    addRug(0, -30.0, 4.3, 4.6);
    addBlackArchSofa(-1.38, -30.0, 0.08);
    addTimberGlassTable(0.02, -30.0);
    addSlattedLoungeChair(1.42, -29.8, -0.42, redLacquerMat);
    const totem = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.22), blackWoodMat);
    totem.position.set(1.15, 0.34, -31.55);
    this.scene.add(totem);

    // Build 4 Museum-Grade Classical White Marble Goddess Sculptures
    this._buildGoddessSculptures();
  }

  // Classical & Neo-Classical Carrara Marble Goddess Sculptures (维纳斯、胜利女神、缪斯女神、月光女神)
  _buildGoddessSculptures() {
    const marbleMat = new THREE.MeshStandardMaterial({
      color: 0xf7f3ec,
      roughness: 0.28,
      metalness: 0.04
    });
    const draperyMat = new THREE.MeshStandardMaterial({
      color: 0xf2ece2,
      roughness: 0.36,
      metalness: 0.03
    });
    const plinthStoneMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      roughness: 0.68,
      metalness: 0.04
    });
    const plinthDarkMat = new THREE.MeshStandardMaterial({
      color: 0x201e1c,
      roughness: 0.45,
      metalness: 0.12
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd8b47c,
      roughness: 0.24,
      metalness: 0.78
    });

    // Helper: Museum Pedestal Plinth (square stepped or cylindrical fluted)
    const createPlinth = (height = 0.92, style = "stepped") => {
      const p = new THREE.Group();
      if (style === "fluted") {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.12, 24), plinthStoneMat);
        base.position.y = 0.06;
        p.add(base);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.37, height - 0.22, 20), plinthStoneMat);
        shaft.position.y = 0.12 + (height - 0.22) / 2;
        p.add(shaft);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.1, 24), plinthStoneMat);
        cap.position.y = height - 0.05;
        p.add(cap);
      } else if (style === "obsidian") {
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.1, 0.84), plinthDarkMat);
        base.position.y = 0.05;
        p.add(base);
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.66, height - 0.18, 0.66), plinthDarkMat);
        shaft.position.y = 0.1 + (height - 0.18) / 2;
        p.add(shaft);
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.74), plinthStoneMat);
        top.position.y = height - 0.04;
        p.add(top);
      } else {
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.12, 0.96), plinthStoneMat);
        base.position.y = 0.06;
        p.add(base);
        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.72, height - 0.2, 0.72), plinthStoneMat);
        shaft.position.y = 0.12 + (height - 0.2) / 2;
        p.add(shaft);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.08, 0.82), plinthStoneMat);
        cap.position.y = height - 0.04;
        p.add(cap);
      }
      // Subtle brass museum nameplate on front of plinth
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.015), goldMat);
      plate.position.set(0, height * 0.66, style === "fluted" ? 0.37 : 0.365);
      p.add(plate);
      return p;
    };

    // Helper: Graceful Classical Draped Female Figure via smooth LatheGeometry + sculpted torso & chignon head
    const buildClassicalBody = (opts = {}) => {
      const fig = new THREE.Group();

      // 1. Flowing carved marble draped skirt (himation) with organic flared silhouette
      const skirtPts = [
        new THREE.Vector2(0.27, 0.0),
        new THREE.Vector2(0.24, 0.16),
        new THREE.Vector2(0.21, 0.36),
        new THREE.Vector2(0.22, 0.56),
        new THREE.Vector2(0.245, 0.74),
        new THREE.Vector2(0.215, 0.88),
        new THREE.Vector2(0.155, 0.96)
      ];
      const skirtGeo = new THREE.LatheGeometry(skirtPts, 28);
      const skirt = new THREE.Mesh(skirtGeo, draperyMat);
      skirt.scale.set(1.0, 1.0, 0.84);
      fig.add(skirt);

      // Sculpted draped sash fold wrapping diagonally around hips (iconic Venus de Milo drapery!)
      const sash = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.042, 12, 28), draperyMat);
      sash.rotation.set(Math.PI / 2 + 0.22, 0.18, 0);
      sash.position.set(0, 0.86, 0.01);
      fig.add(sash);

      // Vertical carved drapery pleats along skirt
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + 0.25;
        const pleat = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.026, 0.86, 8), draperyMat);
        pleat.position.set(Math.cos(ang) * 0.20, 0.44, Math.sin(ang) * 0.17);
        pleat.rotation.z = (i % 2 === 0 ? 0.05 : -0.05);
        fig.add(pleat);
      }

      // 2. Sculpted upper torso with subtle S-curve contrapposto lean
      const torsoGroup = new THREE.Group();
      torsoGroup.position.set(0.015, 0.92, 0);
      torsoGroup.rotation.z = opts.leanZ ?? -0.06;

      const torsoPts = [
        new THREE.Vector2(0.15, 0.0),
        new THREE.Vector2(0.132, 0.12),
        new THREE.Vector2(0.145, 0.26),
        new THREE.Vector2(0.168, 0.38),
        new THREE.Vector2(0.185, 0.46),
        new THREE.Vector2(0.072, 0.54)
      ];
      const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 24), marbleMat);
      torso.scale.set(1.08, 1.0, 0.72);
      torsoGroup.add(torso);

      // Soft classical bust sculpting
      [-0.068, 0.068].forEach((bx) => {
        const bust = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 14), marbleMat);
        bust.position.set(bx, 0.34, 0.088);
        bust.scale.set(1.0, 0.92, 0.85);
        torsoGroup.add(bust);
      });

      // Rounded classical shoulders
      [-0.19, 0.19].forEach((sx) => {
        const sh = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 12), marbleMat);
        sh.position.set(sx, 0.44, -0.01);
        torsoGroup.add(sh);
      });

      // Slender graceful neck
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.14, 16), marbleMat);
      neck.position.set(0, 0.57, 0.01);
      torsoGroup.add(neck);

      // Classical head + Greek chignon bun (unless headless like Nike of Samothrace)
      if (!opts.headless) {
        const headGroup = new THREE.Group();
        headGroup.position.set(0, 0.71, 0.02);
        headGroup.rotation.set(0.08, opts.headYaw ?? 0.24, 0.04);

        const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 18), marbleMat);
        head.scale.set(0.88, 1.12, 0.96);
        headGroup.add(head);

        // Classical wavy hair crown & Greek chignon bun at back
        const crown = new THREE.Mesh(new THREE.SphereGeometry(0.108, 18, 14), marbleMat);
        crown.position.set(0, 0.025, -0.02);
        crown.scale.set(0.92, 1.05, 0.96);
        headGroup.add(crown);

        const bun = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 12), marbleMat);
        bun.position.set(0, 0.02, -0.115);
        headGroup.add(bun);

        torsoGroup.add(headGroup);
      }

      fig.add(torsoGroup);
      return { fig, torsoGroup };
    };

    // ===== 1. 序厅入口首屏雕塑：《米洛斯的维纳斯 · 致敬》(Venus de Milo) =====
    // Positioned in Atrium left foreground so it greets visitors IMMEDIATELY on page open!
    {
      const group = new THREE.Group();
      group.position.set(-2.35, 0, 8.6);
      group.rotation.y = 0.48;
      const plinthH = 0.88;
      group.add(createPlinth(plinthH, "stepped"));

      const { fig, torsoGroup } = buildClassicalBody({ leanZ: -0.075, headYaw: 0.28 });
      // Subtle sculpted upper-arm stubs echoing the iconic Venus de Milo silhouette
      const leftStub = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.036, 0.18, 12), marbleMat);
      leftStub.position.set(-0.23, 0.36, 0.02);
      leftStub.rotation.z = -0.35;
      torsoGroup.add(leftStub);

      const rightStub = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.24, 12), marbleMat);
      rightStub.position.set(0.22, 0.33, 0.05);
      rightStub.rotation.set(0.25, 0, 0.28);
      torsoGroup.add(rightStub);

      fig.position.y = plinthH;
      fig.scale.setScalar(1.08);
      group.add(fig);
      this.scene.add(group);
    }

    // ===== 2. 第一幕中央雕塑：《萨莫色雷斯的胜利女神 · 展翼》(Nike of Samothrace) =====
    // Replaces Room 1 sofas at z = -8.5
    {
      const group = new THREE.Group();
      group.position.set(0, 0, -8.5);
      group.rotation.y = 0.16;
      const plinthH = 0.96;
      group.add(createPlinth(plinthH, "stepped"));

      const { fig, torsoGroup } = buildClassicalBody({ leanZ: 0.03, headless: true });
      torsoGroup.rotation.x = 0.14; // Forward wind-swept heroic stride!

      // Dramatic sweeping feathered twin wings unfurling upward & back
      [-1, 1].forEach((side) => {
        const wingGroup = new THREE.Group();
        wingGroup.position.set(side * 0.14, 0.44, -0.10);
        wingGroup.rotation.set(-0.28, side * -0.52, side * -0.36);

        // Layered sculpted marble feather blades
        for (let f = 0; f < 7; f++) {
          const len = 0.92 - f * 0.085;
          const blade = new THREE.Mesh(
            new THREE.BoxGeometry(0.045, len, 0.13 - f * 0.008),
            marbleMat
          );
          blade.position.set(side * (0.08 + f * 0.068), len * 0.45 + f * 0.03, -f * 0.045);
          blade.rotation.z = side * (-0.18 - f * 0.07);
          blade.rotation.x = -0.12 - f * 0.03;
          wingGroup.add(blade);
        }
        torsoGroup.add(wingGroup);
      });

      fig.position.y = plinthH;
      fig.scale.setScalar(1.12);
      group.add(fig);
      this.scene.add(group);
    }

    // ===== 3. 第三幕中央雕塑：《缪斯女神 · 竖琴与小调》(Muse of Resonance) =====
    // Replaces Room 3 sofa & chair at z = -53.0
    {
      const group = new THREE.Group();
      group.position.set(0, 0, -53.0);
      group.rotation.y = -0.22;
      const plinthH = 0.94;
      group.add(createPlinth(plinthH, "fluted"));

      const { fig, torsoGroup } = buildClassicalBody({ leanZ: 0.05, headYaw: -0.22 });

      // Graceful sculpted arms cradling a delicate champagne-gold classical lyre
      const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.42, 12), marbleMat);
      leftArm.position.set(-0.21, 0.25, 0.08);
      leftArm.rotation.set(0.48, 0, 0.22);
      torsoGroup.add(leftArm);

      const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.42, 12), marbleMat);
      rightArm.position.set(0.20, 0.26, 0.12);
      rightArm.rotation.set(0.65, 0, -0.35);
      torsoGroup.add(rightArm);

      // Champagne-gold classical lyre (古典竖琴)
      const lyre = new THREE.Group();
      lyre.position.set(-0.08, 0.30, 0.26);
      lyre.rotation.set(0.12, 0.25, 0.12);
      const lyreFrame = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 10, 24, Math.PI * 1.45), goldMat);
      lyreFrame.rotation.z = Math.PI * 0.78;
      lyre.add(lyreFrame);
      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.28, 8), goldMat);
      crossbar.rotation.z = Math.PI / 2;
      crossbar.position.y = 0.12;
      lyre.add(crossbar);
      for (let s = -2; s <= 2; s++) {
        const str = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.24, 6), goldMat);
        str.position.set(s * 0.028, 0.0, 0);
        lyre.add(str);
      }
      torsoGroup.add(lyre);

      fig.position.y = plinthH;
      fig.scale.setScalar(1.08);
      group.add(fig);
      this.scene.add(group);
    }

    // ===== 4. 第四幕光影雕塑：《月光与自由女神》(Artemis / Lunar Goddess) =====
    // Stands gracefully on obsidian & marble plinth at Room 4 entrance (-2.45, -68.8)
    {
      const group = new THREE.Group();
      group.position.set(-2.45, 0, -68.8);
      group.rotation.y = 0.55;
      const plinthH = 0.90;
      group.add(createPlinth(plinthH, "obsidian"));

      const { fig, torsoGroup } = buildClassicalBody({ leanZ: -0.05, headYaw: 0.18 });

      // Luminous champagne-gold lunar halo ring rising behind her shoulders
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.014, 12, 48), goldMat);
      halo.position.set(0, 0.58, -0.14);
      torsoGroup.add(halo);

      // Delicate raised arm reaching gently toward the light
      const raisedArm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.028, 0.46, 12), marbleMat);
      raisedArm.position.set(0.24, 0.56, 0.06);
      raisedArm.rotation.set(-0.25, 0, -0.58);
      torsoGroup.add(raisedArm);

      fig.position.y = plinthH;
      fig.scale.setScalar(1.04);
      group.add(fig);
      this.scene.add(group);
    }
  }

  _addSilkCurtain(x, z) {
    const geo = new THREE.PlaneGeometry(0.85, 4.4, 6, 16);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfffcf7,
      transparent: true,
      opacity: 0.32,
      roughness: 0.9,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 2.35, z);
    mesh.userData = {
      basePos: geo.attributes.position.array.slice(),
      phase: Math.random() * Math.PI * 2
    };
    this.scene.add(mesh);
    this.silkCurtains.push(mesh);
  }

  _addLantern(x, y, z) {
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 1.4, 6),
      new THREE.MeshBasicMaterial({ color: 0x8b7355 })
    );
    cord.position.set(x, y + 0.7, z);
    this.scene.add(cord);

    const bodyMat = new THREE.MeshBasicMaterial({ color: 0xffe4c4, transparent: true, opacity: 0.88 });
    this.lanternMats.push(bodyMat);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 16), bodyMat);
    lantern.position.set(x, y, z);
    this.scene.add(lantern);
  }

  // Build serene Oriental Courtyard Pond + Pink Magnolia Trees outside the left windows!
  _buildCourtyard() {
    // Pond water surface outside x < -6
    this.pondMaterial = new THREE.MeshStandardMaterial({
      color: 0xb9cbd0,
      roughness: 0.12,
      metalness: 0.35
    });
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(14, 100), this.pondMaterial);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(-13.2, -0.05, -36);
    this.scene.add(pond);

    // Distant courtyard garden enclosure wall
    const gardenWallMat = new THREE.MeshStandardMaterial({ color: 0xede6dc, roughness: 0.95 });
    this.wallMaterials.push(gardenWallMat);
    const gardenWall = new THREE.Mesh(new THREE.PlaneGeometry(100, 6), gardenWallMat);
    gardenWall.rotation.y = Math.PI / 2;
    gardenWall.position.set(-18, 2.8, -36);
    this.scene.add(gardenWall);

    // Stylized poetic Magnolia Blossom Trees & Slender Bamboo Silhouettes
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f594c, roughness: 0.9 });
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xf4c8ce,
      roughness: 0.85,
      emissive: 0x4a242c,
      emissiveIntensity: 0.12
    });
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0x7b937a, roughness: 0.8 });

    const treeZs = [7.5, 2.0, -18.5, -42.2, -64.5];
    treeZs.forEach((tz, i) => {
      const tx = -9.5 - (i % 2) * 1.8;
      // Trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 3.2, 8), trunkMat);
      trunk.position.set(tx, 1.5, tz);
      trunk.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.1;
      this.scene.add(trunk);

      // Soft blossom clusters
      [
        [0, 3.1, 0, 1.15],
        [0.75, 2.75, 0.4, 0.85],
        [-0.7, 2.9, -0.35, 0.9],
        [0.2, 3.6, -0.4, 0.78]
      ].forEach(([dx, dy, dz, r]) => {
        const cloud = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), blossomMat);
        cloud.position.set(tx + dx, dy, tz + dz);
        cloud.scale.set(1.15, 0.72, 1.05);
        this.scene.add(cloud);
      });

      // Slender bamboo stalks beside the pond
      for (let b = 0; b < 4; b++) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 4.6, 6), bambooMat);
        stalk.position.set(tx - 2.2 + b * 0.42, 2.2, tz + 1.4 - b * 0.35);
        stalk.rotation.z = (b - 1.5) * 0.03;
        this.scene.add(stalk);
      }
    });
  }

  // Place all 22 real artworks on the 4 thematic room walls with exact aspect ratio & museum placards
  _buildArtworks() {
    const loader = new THREE.TextureLoader();
    const haloTex = this._makeLightHaloTexture();

    // Curated spatial coordinates for all 22 artworks across 4 rooms
    // side: "right" (x = +5.92, faces -X) | "left" (x = -5.92, faces +X)
    const layoutByAct = {
      1: [
        { side: "right", z: -2.5 },
        { side: "right", z: -8.0 },
        { side: "right", z: -13.5 },
        { side: "left", z: -5.2 },
        { side: "left", z: -12.2 }
      ],
      2: [
        { side: "right", z: -22.0 },
        { side: "right", z: -27.5 },
        { side: "right", z: -33.0 },
        { side: "right", z: -38.5 },
        { side: "left", z: -24.0 },
        { side: "left", z: -30.5 },
        { side: "left", z: -37.0 }
      ],
      3: [
        { side: "right", z: -46.5 },
        { side: "right", z: -53.0 },
        { side: "right", z: -59.5 },
        { side: "left", z: -46.5 },
        { side: "left", z: -53.0 },
        { side: "left", z: -59.5 }
      ],
      4: [
        { side: "right", z: -69.5 },
        { side: "right", z: -76.5 },
        { side: "left", z: -69.5 },
        { side: "left", z: -76.5 }
      ]
    };

    const actCounters = { 1: 0, 2: 0, 3: 0, 4: 0 };
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xc9af84,
      roughness: 0.4,
      metalness: 0.35
    });
    const backingMat = new THREE.MeshStandardMaterial({ color: 0xfaf6ef, roughness: 0.9 });

    this.data.artworks.forEach((work, globalIdx) => {
      const slotIdx = actCounters[work.act]++;
      const slot = (layoutByAct[work.act] || [])[slotIdx] || { side: "right", z: -10 - globalIdx * 3 };
      const isRight = slot.side === "right";
      const wallX = isRight ? 5.93 : -5.93;
      const rotY = isRight ? -Math.PI / 2 : Math.PI / 2;

      const group = new THREE.Group();
      group.position.set(wallX, 2.02, slot.z);
      group.rotation.y = rotY;
      this.scene.add(group);

      // Overhead soft gallery light halo on wall
      const haloMat = new THREE.MeshBasicMaterial({
        map: haloTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
      this.spotlightHalos.push(haloMat);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.0), haloMat);
      halo.position.set(0, 0.55, 0.01);
      group.add(halo);

      // Default canvas placeholder before image dimensions resolve
      const defaultW = 1.85;
      const defaultH = 1.65;

      const frameOuter = new THREE.Mesh(new THREE.BoxGeometry(defaultW + 0.16, defaultH + 0.16, 0.06), frameMat);
      frameOuter.position.z = 0.03;
      frameOuter.userData = { workIndex: globalIdx, workId: work.id, isArtCanvas: true };
      group.add(frameOuter);
      this.artworkMeshes.push(frameOuter);

      const matBoard = new THREE.Mesh(new THREE.BoxGeometry(defaultW + 0.06, defaultH + 0.06, 0.07), backingMat);
      matBoard.position.z = 0.035;
      matBoard.userData = { workIndex: globalIdx, workId: work.id, isArtCanvas: true };
      group.add(matBoard);
      this.artworkMeshes.push(matBoard);

      const artMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.02 });
      const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(defaultW, defaultH), artMat);
      artMesh.position.z = 0.075;
      artMesh.userData = { workIndex: globalIdx, workId: work.id, isArtCanvas: true };
      group.add(artMesh);
      this.artworkMeshes.push(artMesh);

      // Generous invisible touch hit-pad covering entire painting + frame edges for effortless mobile & desktop clicks
      const hitPad = new THREE.Mesh(
        new THREE.PlaneGeometry(defaultW + 0.36, defaultH + 0.36),
        new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
      );
      hitPad.position.z = 0.085;
      hitPad.userData = { workIndex: globalIdx, workId: work.id, isArtCanvas: true };
      group.add(hitPad);
      this.artworkMeshes.push(hitPad);

      // Museum Wall Placard right beside the painting (墙面纸贴，含「与作者互动」点击入口)
      const placardTex = this._makePlacardTexture(work);

      const placardMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.82, 0.54),
        new THREE.MeshBasicMaterial({ map: placardTex })
      );
      placardMesh.position.set(defaultW / 2 + 0.56, -0.32, 0.02);
      placardMesh.userData = { workIndex: globalIdx, workId: work.id, isPlacard: true };
      group.add(placardMesh);
      this.artworkMeshes.push(placardMesh);

      // Assign lightweight warm placeholder immediately so frame never looks broken while loading
      if (!this._loadingPlaceholderTex) {
        this._loadingPlaceholderTex = this._makeLoadingPlaceholderTexture();
      }
      artMat.map = this._loadingPlaceholderTex;
      artMat.needsUpdate = true;

      // Enqueue lightweight 3D wall thumbnail (assets/thumbs/work-XX.jpg, ~55KB) into priority queue
      if (!this.artworkLoadQueue) {
        this.artworkLoadQueue = [];
        this.artworkActiveLoads = 0;
        this.artworkLoader = loader;
      }
      const thumbUrl = work.image.replace("assets/", "assets/thumbs/");
      this.artworkLoadQueue.push({
        z: slot.z,
        thumbUrl,
        fallbackUrl: work.image,
        artMat,
        artMesh,
        frameOuter,
        matBoard,
        hitPad,
        placardMesh,
        retries: 0
      });

      // Compute ideal standing viewpoint in front of this painting
      const viewDist = 3.05;
      const viewX = isRight ? wallX - viewDist : wallX + viewDist;
      const viewYaw = isRight ? -Math.PI / 2 : Math.PI / 2;

      this.artworkSpots.push({
        work,
        index: globalIdx,
        viewPos: new THREE.Vector3(viewX, this.eyeHeight, slot.z),
        viewYaw,
        wallPos: new THREE.Vector3(wallX, 2.02, slot.z)
      });
    });

    // Add final interactive framed QR artwork at the end of Act IV (最后一幅特展画作：微信二维码互动共创)
    this._buildQrFinaleArtwork(frameMat, backingMat, haloTex);

    // Kick off prioritized artwork loading (max 3 concurrent, closest to viewer first)
    this._pumpArtworkLoadQueue();
  }

  _buildQrFinaleArtwork(frameMat, backingMat, haloTex) {
    const group = new THREE.Group();
    // Hang right after the last Act IV paintings on the right wall, facing into the room before the Finale Wall
    group.position.set(5.93, 2.02, -81.0);
    group.rotation.y = -Math.PI / 2;
    this.scene.add(group);

    const haloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.58,
      depthWrite: false
    });
    this.spotlightHalos.push(haloMat);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 2.9), haloMat);
    halo.position.set(0, 0.55, 0.01);
    group.add(halo);

    const artW = 1.48, artH = 1.82;
    const frameOuter = new THREE.Mesh(new THREE.BoxGeometry(artW + 0.16, artH + 0.16, 0.06), frameMat);
    frameOuter.position.z = 0.03;
    frameOuter.userData = { isQrArtwork: true };
    group.add(frameOuter);

    const matBoard = new THREE.Mesh(new THREE.BoxGeometry(artW + 0.06, artH + 0.06, 0.07), backingMat);
    matBoard.position.z = 0.035;
    matBoard.userData = { isQrArtwork: true };
    group.add(matBoard);

    const qrTex = this._makeQrArtworkTexture();
    const artMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(artW, artH),
      new THREE.MeshBasicMaterial({ map: qrTex })
    );
    artMesh.position.z = 0.075;
    artMesh.userData = { isQrArtwork: true };
    group.add(artMesh);

    const hitPad = new THREE.Mesh(
      new THREE.PlaneGeometry(artW + 0.36, artH + 0.36),
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    );
    hitPad.position.z = 0.085;
    hitPad.userData = { isQrArtwork: true };
    group.add(hitPad);

    // Adjacent wall placard for the QR artwork
    const placardTex = this._makePlacardTexture({
      id: "23",
      medium: "互动共创",
      title: "下一幅，由你共创",
      artist: "ASVA 微信艺术社群",
      size: ""
    });
    const placardMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.82, 0.54),
      new THREE.MeshBasicMaterial({ map: placardTex })
    );
    placardMesh.position.set(artW / 2 + 0.56, -0.32, 0.02);
    placardMesh.userData = { isQrPlacard: true };
    group.add(placardMesh);

    this.artworkMeshes.push(frameOuter, matBoard, artMesh, hitPad, placardMesh);
  }

  _makeQrArtworkTexture() {
    const W = 760, H = 940;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    // Warm museum print background
    ctx.fillStyle = "#faf5ec";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#d8c7af";
    ctx.lineWidth = 4;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#b33d2e";
    ctx.font = '500 24px "PingFang SC", "Songti SC", sans-serif';
    ctx.fillText("ASVA 活泉 · 第 23 件特别展品", W / 2, 86);

    ctx.fillStyle = "#1f1916";
    ctx.font = '500 42px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText("扫码参加线上社群互动共创", W / 2, 148);

    // Crisp white QR mount box
    const qrSize = 440;
    const qx = (W - qrSize) / 2, qy = 212;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(qx - 18, qy - 18, qrSize + 36, qrSize + 36);
    ctx.strokeStyle = "#e2d6c3";
    ctx.lineWidth = 2;
    ctx.strokeRect(qx - 18, qy - 18, qrSize + 36, qrSize + 36);

    // Draw clean artistic placeholder QR immediately (replaced automatically if assets/wechat-qr.png exists)
    const drawPlaceholderQr = () => {
      const s = qrSize / 100;
      ctx.save();
      ctx.translate(qx, qy);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, qrSize, qrSize);
      ctx.fillStyle = "#241e1b";
      const rect = (x, y, w, h) => ctx.fillRect(x * s, y * s, w * s, h * s);
      // 3 finder squares
      [[8,8],[68,8],[8,68]].forEach(([fx, fy]) => {
        ctx.fillStyle = "#241e1b"; rect(fx, fy, 24, 24);
        ctx.fillStyle = "#ffffff"; rect(fx + 4, fy + 4, 16, 16);
        ctx.fillStyle = "#241e1b"; rect(fx + 8, fy + 8, 8, 8);
      });
      // Decorative QR modules
      ctx.fillStyle = "#241e1b";
      [
        [38,10,6,6],[50,10,6,12],[44,22,12,6],[38,30,6,6],
        [10,40,12,6],[28,40,6,18],[14,52,10,6],[10,58,6,6],
        [68,40,12,6],[84,40,8,12],[68,54,18,6],[82,58,10,6],
        [40,68,10,6],[56,68,6,16],[40,80,12,10],[50,86,10,6],
        [70,70,10,10],[84,74,8,16],[68,84,12,8],[38,56,6,8]
      ].forEach(([mx, my, mw, mh]) => rect(mx, my, mw, mh));
      // Center ASVA badge
      ctx.fillStyle = "#b33d2e";
      rect(39, 39, 22, 22);
      ctx.fillStyle = "#fffaf4";
      ctx.font = `600 ${Math.round(9 * s)}px "Songti SC", serif`;
      ctx.fillText("ASVA", 50 * s, 50.5 * s);
      ctx.restore();
    };
    drawPlaceholderQr();

    // Prompt lines below QR
    ctx.fillStyle = "#3a2e27";
    ctx.font = '500 28px "PingFang SC", "Songti SC", sans-serif';
    ctx.fillText("加入 ASVA 艺术雅集 · 领取电子画册", W / 2, 738);

    ctx.fillStyle = "#7a6b5c";
    ctx.font = '400 23px "PingFang SC", sans-serif';
    ctx.fillText("轻触此画放大二维码 · 微信内长按即可识别入群", W / 2, 792);

    ctx.fillStyle = "#b33d2e";
    ctx.font = '500 22px "PingFang SC", sans-serif';
    ctx.fillText("✦ 春节期间，敬请期待线下艺术展 ✦", W / 2, 856);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    tex.needsUpdate = true;

    // If real assets/wechat-qr.png is present, draw it crisp inside the frame automatically!
    if (this.data?.wechatQrUrl) {
      const qrImg = new Image();
      qrImg.onload = () => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(qx, qy, qrSize, qrSize);
        ctx.drawImage(qrImg, qx, qy, qrSize, qrSize);
        tex.needsUpdate = true;
      };
      qrImg.src = this.data.wechatQrUrl;
    }

    return tex;
  }

  _makeLoadingPlaceholderTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#f3ede3";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#ded3c2";
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, 220, 220);
    ctx.fillStyle = "#9c8f82";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '400 18px "Songti SC", "PingFang SC", sans-serif';
    ctx.fillText("画作展陈中…", 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    return tex;
  }

  _pumpArtworkLoadQueue() {
    const maxConcurrent = 3;
    while (this.artworkActiveLoads < maxConcurrent && this.artworkLoadQueue && this.artworkLoadQueue.length > 0) {
      // Pick the unloaded artwork closest to the viewer's current/target Z position
      const focusZ = this.targetPos ? this.targetPos.z : 0;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < this.artworkLoadQueue.length; i++) {
        const d = Math.abs(this.artworkLoadQueue[i].z - focusZ);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const job = this.artworkLoadQueue.splice(bestIdx, 1)[0];
      this.artworkActiveLoads++;

      const baseUrl = job.retries >= 2 ? job.fallbackUrl : job.thumbUrl;
      const loadUrl = job.retries > 0 ? `${baseUrl}?r=${job.retries}` : baseUrl;

      this.artworkLoader.load(
        loadUrl,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.generateMipmaps = false;
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = Math.min(4, this.renderer?.capabilities?.getMaxAnisotropy?.() || 2);
          job.artMat.map = tex;
          job.artMat.needsUpdate = true;

          const img = tex.image;
          if (img && img.width && img.height) {
            const aspect = img.width / img.height;
            let targetH = 1.75;
            let targetW = targetH * aspect;
            if (targetW > 2.65) {
              targetW = 2.65;
              targetH = targetW / aspect;
            }
            job.artMesh.geometry.dispose();
            job.artMesh.geometry = new THREE.PlaneGeometry(targetW, targetH);

            job.frameOuter.geometry.dispose();
            job.frameOuter.geometry = new THREE.BoxGeometry(targetW + 0.16, targetH + 0.16, 0.06);

            job.matBoard.geometry.dispose();
            job.matBoard.geometry = new THREE.BoxGeometry(targetW + 0.06, targetH + 0.06, 0.07);

            job.hitPad.geometry.dispose();
            job.hitPad.geometry = new THREE.PlaneGeometry(targetW + 0.36, targetH + 0.36);

            job.placardMesh.position.x = targetW / 2 + 0.56;
          }

          this.artworkActiveLoads--;
          this._pumpArtworkLoadQueue();
        },
        undefined,
        () => {
          this.artworkActiveLoads--;
          if (job.retries < 3) {
            job.retries++;
            setTimeout(() => {
              this.artworkLoadQueue.push(job);
              this._pumpArtworkLoadQueue();
            }, 600 * job.retries);
          }
          this._pumpArtworkLoadQueue();
        }
      );
    }
  }

  // Floating 3D Golden Silk Acoustic Wave Sculpture in Room 4 (第四幕中央声波共振装置)
  _buildFinaleSculpture() {
    const group = new THREE.Group();
    group.position.set(0, 1.9, -73);

    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xdcb882,
      emissive: 0x8e5d3a,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.6,
      transparent: true,
      opacity: 0.86
    });

    for (let r = 0; r < 3; r++) {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const t = (i / 48) * Math.PI * 2;
        const radius = 1.05 + r * 0.24 + Math.sin(t * 3 + r) * 0.16;
        pts.push(new THREE.Vector3(
          Math.cos(t) * radius,
          Math.sin(t * 2 + r * 1.1) * 0.32,
          Math.sin(t) * radius
        ));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.022, 8, true), ribbonMat);
      group.add(tube);
    }

    // Minimalist round plinth underneath
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.18, 32),
      new THREE.MeshStandardMaterial({ color: 0xeae2d6, roughness: 0.6 })
    );
    plinth.position.y = -1.81;
    group.add(plinth);

    this.scene.add(group);
    this.waveSculpture = group;
  }

  // Concentric Water-Ripple Floor Reticle (地面水波点击漫步光环)
  _buildFloorReticle() {
    this.reticleGroup = new THREE.Group();
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0xb33d2e,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    });
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0xc8a46e,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });

    const inner = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 32), ringMat1);
    inner.rotation.x = -Math.PI / 2;
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.32, 32), ringMat2);
    outer.rotation.x = -Math.PI / 2;

    this.reticleGroup.add(inner, outer);
    this.reticleGroup.position.set(0, 0.02, 5);
    this.reticleGroup.visible = false;
    this.scene.add(this.reticleGroup);
  }

  // Wall paper placard texture with clear vermilion '与作者互动' button (crisp & iOS VRAM-safe)
  _makePlacardTexture(work) {
    const W = 540, H = 360;
    const scale = 1.5;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // Warm rice-paper card background
    ctx.fillStyle = "#fcf9f3";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#d8c7af";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, W - 20, H - 20);

    // Subtle top metadata
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#85766b";
    ctx.font = '500 23px "PingFang SC", sans-serif';
    ctx.fillText(`NO. ${work.id}  ·  ${work.medium === "AI" ? "AI 共创" : work.medium}`, W / 2, 62);

    // Title
    ctx.fillStyle = "#1f1916";
    ctx.font = '500 44px "Songti SC", "Noto Serif SC", serif';
    ctx.fillText(`《${work.title}》`, W / 2, 134);

    // Artist & size
    ctx.fillStyle = "#685447";
    ctx.font = '500 26px "PingFang SC", "Songti SC", serif';
    ctx.fillText(`${work.artist}${work.size ? "  ·  " + work.size : ""}`, W / 2, 198);

    // Crisp vermilion pill button: 「 与作者互动 」
    const btnW = 294, btnH = 64;
    const bx = (W - btnW) / 2, by = 248, r = 32;
    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.lineTo(bx + btnW - r, by);
    ctx.quadraticCurveTo(bx + btnW, by, bx + btnW, by + r);
    ctx.lineTo(bx + btnW, by + btnH - r);
    ctx.quadraticCurveTo(bx + btnW, by + btnH, bx + btnW - r, by + btnH);
    ctx.lineTo(bx + r, by + btnH);
    ctx.quadraticCurveTo(bx, by + btnH, bx, by + btnH - r);
    ctx.lineTo(bx, by + r);
    ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath();
    ctx.fillStyle = "#b33d2e";
    ctx.fill();

    ctx.fillStyle = "#fffaf4";
    ctx.font = '600 28px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText("与作者互动  ›", W / 2, by + btnH / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 4);
    tex.needsUpdate = true;
    return tex;
  }

  // Visible, gently pulsing floor guide circles along the walkable gallery path (for mobile & desktop tap-to-walk)
  _buildFloorWaypoints() {
    this.floorWaypoints = [];
    this.floorWaypointHits = [];

    // Placed on open oak wood floor avoiding furniture islands
    const coords = [
      [0, 9.8],
      [-3.3, 4.4],
      [3.3, 4.4],
      [-3.2, -1.6],
      [3.2, -1.6],
      [-3.0, -8.5],
      [3.0, -8.5],
      [0, -15.0],
      [0, -21.8],
      [-3.2, -30.0],
      [3.2, -30.0],
      [0, -39.0],
      [0, -45.5],
      [-3.2, -53.0],
      [3.2, -53.0],
      [0, -61.0],
      [0, -68.2],
      [0, -77.6]
    ];

    const outerGeo = new THREE.RingGeometry(0.24, 0.30, 32);
    const innerGeo = new THREE.CircleGeometry(0.11, 24);
    const hitGeo = new THREE.CircleGeometry(0.55, 16);

    coords.forEach(([x, z], i) => {
      const g = new THREE.Group();
      g.position.set(x, 0.022, z);

      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide
      });
      const outerRing = new THREE.Mesh(outerGeo, outerMat);
      outerRing.rotation.x = -Math.PI / 2;

      const innerMat = new THREE.MeshBasicMaterial({
        color: 0xb33d2e,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide
      });
      const innerDot = new THREE.Mesh(innerGeo, innerMat);
      innerDot.rotation.x = -Math.PI / 2;
      innerDot.position.y = 0.002;

      // Invisible generous touch target for mobile tap accuracy
      const hitMesh = new THREE.Mesh(
        hitGeo,
        new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
      );
      hitMesh.rotation.x = -Math.PI / 2;
      hitMesh.position.y = 0.005;
      hitMesh.userData = { isWaypoint: true, targetX: x, targetZ: z };

      g.add(outerRing, innerDot, hitMesh);
      g.userData = { phase: i * 0.65, outerRing, outerMat };
      this.scene.add(g);
      this.floorWaypoints.push(g);
      this.floorWaypointHits.push(hitMesh);
    });
  }

  // ========== Warm Sunlit Cocoa-Cream (可可蛋奶) Lighting ==========
  setTheme() {
    this.theme = "day";
    const bgHex = 0xe6ddd0;
    this.scene.background.setHex(bgHex);
    this.scene.fog.color.setHex(bgHex);
    this.scene.fog.density = 0.011;

    // 墙壁色号：可可蛋奶 (#e8dfd1)
    this.wallMaterials.forEach((m) => m.color.setHex(0xe8dfd1));
    this.trimMaterials.forEach((m) => m.color.setHex(0xc2a882));
    if (this.floorMaterial) {
      this.floorMaterial.color.setHex(0xffffff);
      this.floorMaterial.roughness = 0.44;
    }
    if (this.ceilingMaterial) this.ceilingMaterial.color.setHex(0xeee6d8);
    if (this.pondMaterial) this.pondMaterial.color.setHex(0xb9cbd0);

    this.ambientLight.color.setHex(0xfff7ec);
    this.ambientLight.intensity = 0.96;
    this.hemiLight.color.setHex(0xfff6ea);
    this.hemiLight.groundColor.setHex(0xc9b398);
    this.hemiLight.intensity = 0.65;
    this.sunLight.color.setHex(0xffe9d2);
    this.sunLight.intensity = 0.72;

    this.roomLights.forEach((pt) => {
      pt.color.setHex(0xffe8ce);
      pt.intensity = 1.05;
    });
    this.spotlightHalos.forEach((m) => { m.opacity = 0.45; });
    this.lanternMats.forEach((m) => {
      m.color.setHex(0xfff8ee);
      m.opacity = 0.78;
    });
  }

  // ========== Navigation APIs ==========
  walkToArtwork(index, openPopup = false) {
    const spot = this.artworkSpots[index];
    if (!spot) return;
    this.activeWorkIndex = index;

    // In Pure Viewing Mode on mobile portrait, stand slightly farther back so both painting & wall placard fit in view
    const isPortrait = window.innerWidth < window.innerHeight;
    const extraPullback = (!openPopup && isPortrait) ? 0.35 : 0;
    const isRightWall = spot.wallPos.x > 0;
    const viewX = spot.viewPos.x + (isRightWall ? -extraPullback : extraPullback);

    this.targetPos.set(viewX, this.eyeHeight, spot.viewPos.z);
    const desktopOffset = (openPopup && window.innerWidth > 900) ? -0.15 : 0;
    this.targetYaw = spot.viewYaw + desktopOffset;
    this.targetPitch = 0.03;
    this.isGliding = true;

    if (openPopup) {
      if (this.cb.onOpenArtworkDialog) this.cb.onOpenArtworkDialog(index);
    } else {
      if (this.cb.onFocusArtwork) this.cb.onFocusArtwork(index);
    }
  }

  jumpToAct(actId) {
    const actSpawns = {
      0: { z: 13.8, yaw: 0 },
      1: { z: 0.2, yaw: 0 },
      2: { z: -19.5, yaw: 0 },
      3: { z: -43.5, yaw: 0 },
      4: { z: -65.5, yaw: 0 }
    };
    const sp = actSpawns[actId] || actSpawns[0];
    this.targetPos.set(0, this.eyeHeight, sp.z);
    this.targetYaw = sp.yaw;
    this.targetPitch = 0;
    this.isGliding = true;
  }

  setAutoTour(enabled) {
    this.autoTour = enabled;
    if (enabled) {
      this.autoTourIdx = Math.max(0, this.activeWorkIndex >= 0 ? this.activeWorkIndex : 0);
      this.autoTourTimer = 0;
      this.walkToArtwork(this.autoTourIdx);
    }
  }

  setDpad(dir, active) {
    this.dpad[dir] = active;
    if (active) {
      this.isGliding = false;
      this.autoTour = false;
      if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
    }
  }

  async toggleGyroscope() {
    if (this.gyroEnabled) {
      this.gyroEnabled = false;
      this.gyroBaseAlpha = null;
      return false;
    }
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      try {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== "granted") return false;
      } catch {
        return false;
      }
    }
    this.gyroEnabled = true;
    this.gyroBaseAlpha = null;
    return true;
  }

  // ========== Input & Raycasting Events ==========
  _bindEvents() {
    const dom = this.renderer.domElement;

    window.addEventListener("resize", () => {
      if (!this.container.clientWidth) return;
      const aspect = this.container.clientWidth / this.container.clientHeight;
      this.camera.fov = aspect < 0.85 ? 72 : 58;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    });

    const updatePointerFromEvent = (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    // Pointer Drag to Look + Click Floor/Artwork (mobile-friendly tap detection)
    dom.addEventListener("pointerdown", (e) => {
      updatePointerFromEvent(e);
      this.isDragging = true;
      this.dragMoved = false;
      this.downX = e.clientX;
      this.downY = e.clientY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      updatePointerFromEvent(e);

      if (this.isDragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        const totalDist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
        if (totalDist > 10) this.dragMoved = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;

        if (this.dragMoved) {
          this.isGliding = false;
          this.targetYaw += dx * 0.0042;
          this.targetPitch = Math.max(-0.42, Math.min(0.45, this.targetPitch + dy * 0.0032));
        }
      } else {
        // Update floor click-to-walk reticle hover
        this._updateFloorReticle();
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      updatePointerFromEvent(e);
      if (!this.dragMoved && e.target === dom) {
        this._handleSceneClick();
      }
    });

    // Mouse Wheel gentle forward/backward stroll
    dom.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.isGliding = false;
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const step = -Math.sign(e.deltaY) * 1.15;
      this.targetPos.addScaledVector(forward, step);
      this._clampPosition(this.targetPos);
    }, { passive: false });

    // Keyboard WASD / Arrow Keys
    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      this.keys[e.code] = true;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        this.isGliding = false;
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

    // Mobile AR Gyroscope Orientation
    window.addEventListener("deviceorientation", (e) => {
      if (!this.gyroEnabled || e.alpha == null) return;
      if (this.gyroBaseAlpha == null) this.gyroBaseAlpha = e.alpha;
      const deltaAlpha = THREE.MathUtils.degToRad(e.alpha - this.gyroBaseAlpha);
      const beta = THREE.MathUtils.degToRad((e.beta || 75) - 75);
      this.targetYaw = deltaAlpha;
      this.targetPitch = Math.max(-0.35, Math.min(0.35, beta * 0.6));
    });
  }

  _updateFloorReticle() {
    if (!this.floorMesh || !this.reticleGroup) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Check if hovering an artwork first
    const artHits = this.raycaster.intersectObjects([...this.artworkMeshes, this.finalePlaqueMesh].filter(Boolean));
    if (artHits.length > 0 && artHits[0].distance < 36) {
      this.renderer.domElement.style.cursor = "pointer";
      this.reticleGroup.visible = false;
      return;
    }

    const floorHits = this.raycaster.intersectObject(this.floorMesh);
    if (floorHits.length > 0 && floorHits[0].distance < 26) {
      const pt = floorHits[0].point;
      this.reticleGroup.position.set(pt.x, 0.025, pt.z);
      this.reticleGroup.visible = true;
      this.renderer.domElement.style.cursor = "pointer";
    } else {
      this.reticleGroup.visible = false;
      this.renderer.domElement.style.cursor = "grab";
    }
  }

  _handleSceneClick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 1. Check Finale Community Wall click
    if (this.finalePlaqueMesh) {
      const finHits = this.raycaster.intersectObject(this.finalePlaqueMesh);
      if (finHits.length > 0 && finHits[0].distance < 24) {
        if (this.cb.onOpenWechat) this.cb.onOpenWechat();
        return;
      }
    }

    // 2. Check Artwork or Wall Placard click:
    //    - Click final QR artwork canvas -> Pure Viewing Mode (glide to front of painting, NO popup)
    //    - Click final QR wall placard ('与作者互动') -> open WeChat QR modal
    //    - Click anywhere on painting/frame -> Pure Viewing Mode (NO bottom popup by default)
    //    - Click wall paper placard ('与作者互动') -> Glide & open bottom/side popup!
    const artHits = this.raycaster.intersectObjects(this.artworkMeshes);
    if (artHits.length > 0 && artHits[0].distance < 42) {
      const qrPlacardHit = artHits.find((h) => h.distance < 42 && h.object.userData.isQrPlacard);
      if (qrPlacardHit) {
        if (this.cb.onOpenWechat) this.cb.onOpenWechat();
        return;
      }
      if (artHits[0].object.userData.isQrArtwork) {
        this.autoTour = false;
        if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
        const isPortrait = window.innerWidth < window.innerHeight;
        const viewDist = isPortrait ? 3.25 : 2.95;
        this.targetPos.set(5.93 - viewDist, this.eyeHeight, -81.0);
        this.targetYaw = -Math.PI / 2;
        this.targetPitch = 0.03;
        this.isGliding = true;
        return;
      }
      // If user tapped directly on a placard, prioritize it even if overlapping padded art hit-area
      const placardHit = artHits.find((h) => h.distance < 42 && h.object.userData.isPlacard);
      const chosen = placardHit || artHits[0];
      const idx = chosen.object.userData.workIndex;
      if (typeof idx === "number") {
        this.autoTour = false;
        if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
        const isPlacard = Boolean(chosen.object.userData.isPlacard);
        this.walkToArtwork(idx, isPlacard);
        return;
      }
    }

    // 3. Check Floor Waypoint Guide Circle click (generous hit target for mobile)
    if (this.floorWaypointHits && this.floorWaypointHits.length > 0) {
      const wpHits = this.raycaster.intersectObjects(this.floorWaypointHits);
      if (wpHits.length > 0 && wpHits[0].distance < 32) {
        const { targetX, targetZ } = wpHits[0].object.userData;
        this.targetPos.set(targetX, this.eyeHeight, targetZ);
        this._clampPosition(this.targetPos);
        this.isGliding = true;
        this.autoTour = false;
        if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
        return;
      }
    }

    // 4. Check Walkable Floor click -> smooth teleport walk!
    const floorHits = this.raycaster.intersectObject(this.floorMesh);
    if (floorHits.length > 0 && floorHits[0].distance < 28) {
      const pt = floorHits[0].point;
      this.targetPos.set(pt.x, this.eyeHeight, pt.z);
      this._clampPosition(this.targetPos);
      this.isGliding = true;
      this.autoTour = false;
      if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
      if (this.reticleGroup) {
        this.reticleGroup.position.set(pt.x, 0.025, pt.z);
        this.reticleGroup.visible = true;
        clearTimeout(this._reticleHideTimer);
        this._reticleHideTimer = setTimeout(() => {
          if (this.reticleGroup) this.reticleGroup.visible = false;
        }, 900);
      }
    }
  }

  _clampPosition(v) {
    v.x = Math.max(-4.9, Math.min(4.9, v.x));
    v.z = Math.max(-81.5, Math.min(14.6, v.z));
    // Gentle collision avoidance around the center entrance feature wall at z=2.5 (width 5.2m)
    if (Math.abs(v.z - 2.5) < 0.9 && Math.abs(v.x) < 2.85) {
      v.x = v.x >= 0 ? 2.95 : -2.95;
    }
    v.y = this.eyeHeight;
  }

  _detectRoomAndNearby() {
    const z = this.pos.z;
    let roomId = 0;
    if (z <= 2 && z > -18) roomId = 1;
    else if (z <= -18 && z > -42) roomId = 2;
    else if (z <= -42 && z > -64) roomId = 3;
    else if (z <= -64) roomId = 4;

    if (roomId !== this.currentRoomId) {
      this.currentRoomId = roomId;
      if (this.cb.onRoomChange) this.cb.onRoomChange(roomId);
    }

    // Find closest artwork within 4.4 meters for AR proximity prompt
    let closestIdx = -1;
    let minDist = 4.4;
    for (let i = 0; i < this.artworkSpots.length; i++) {
      const d = this.pos.distanceTo(this.artworkSpots[i].wallPos);
      if (d < minDist) {
        minDist = d;
        closestIdx = i;
      }
    }
    if (closestIdx !== this.nearbyWorkIndex) {
      this.nearbyWorkIndex = closestIdx;
      if (this.cb.onNearbyArtwork) this.cb.onNearbyArtwork(closestIdx);
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    if (document.hidden) return;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // 1. Continuous WASD / D-Pad First-Person Walking
    const moveSpeed = 4.4 * dt;
    const turnSpeed = 1.65 * dt;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let walkingManually = false;

    if (this.keys["KeyW"] || this.keys["ArrowUp"] || this.dpad.forward) {
      this.targetPos.addScaledVector(forward, moveSpeed);
      walkingManually = true;
    }
    if (this.keys["KeyS"] || this.keys["ArrowDown"] || this.dpad.back) {
      this.targetPos.addScaledVector(forward, -moveSpeed);
      walkingManually = true;
    }
    if (this.keys["KeyA"]) {
      this.targetPos.addScaledVector(right, -moveSpeed);
      walkingManually = true;
    }
    if (this.keys["KeyD"]) {
      this.targetPos.addScaledVector(right, moveSpeed);
      walkingManually = true;
    }
    if (this.keys["ArrowLeft"] || this.dpad.left) {
      this.targetYaw += turnSpeed;
    }
    if (this.keys["ArrowRight"] || this.dpad.right) {
      this.targetYaw -= turnSpeed;
    }
    if (walkingManually) this._clampPosition(this.targetPos);

    // 2. Auto-Tour Cinema Walkthrough
    if (this.autoTour) {
      this.autoTourTimer += dt;
      if (this.autoTourTimer > 7.0) {
        this.autoTourTimer = 0;
        this.autoTourIdx = (this.autoTourIdx + 1) % this.artworkSpots.length;
        this.walkToArtwork(this.autoTourIdx, false);
      }
    }

    // 3. Smooth Camera Interpolation + Gentle Natural Head-Bob
    const distToTarget = this.pos.distanceTo(this.targetPos);
    const lerpFactor = 1 - Math.exp(-5.2 * dt);
    this.pos.lerp(this.targetPos, lerpFactor);

    // Shortest-angle yaw interpolation
    let diffYaw = this.targetYaw - this.yaw;
    while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
    while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
    this.yaw += diffYaw * (1 - Math.exp(-7.5 * dt));
    this.pitch += (this.targetPitch - this.pitch) * (1 - Math.exp(-7.5 * dt));

    if (distToTarget > 0.06) {
      this.walkBobPhase += dt * 7.2;
    }
    const bobY = distToTarget > 0.06 ? Math.sin(this.walkBobPhase) * 0.022 : Math.sin(t * 1.1) * 0.004;

    this.camera.position.set(this.pos.x, this.pos.y + bobY, this.pos.z);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // 4. Animate Sheer Silk Curtains (轻纱微动)
    this.silkCurtains.forEach((curtain) => {
      const posAttr = curtain.geometry.attributes.position;
      const base = curtain.userData.basePos;
      const phase = curtain.userData.phase;
      for (let i = 0; i < posAttr.count; i++) {
        const by = base[i * 3 + 1];
        const factor = Math.max(0, (2.2 - by) / 4.4);
        const sway = Math.sin(t * 1.1 + by * 0.8 + phase) * 0.09 * factor;
        posAttr.setZ(i, base[i * 3 + 2] + sway);
      }
      posAttr.needsUpdate = true;
    });

    // 5. Animate Finale Acoustic Wave Sculpture
    if (this.waveSculpture) {
      this.waveSculpture.rotation.y = t * 0.18;
      this.waveSculpture.position.y = 1.9 + Math.sin(t * 0.9) * 0.08;
    }

    // 6. Animate Floor Reticle Pulse
    if (this.reticleGroup && this.reticleGroup.visible) {
      const s = 1 + Math.sin(t * 3.5) * 0.08;
      this.reticleGroup.scale.set(s, 1, s);
    }

    // 7. Animate Gentle Breathing Pulse on Floor Waypoint Guide Circles
    if (this.floorWaypoints && this.floorWaypoints.length > 0) {
      for (let i = 0; i < this.floorWaypoints.length; i++) {
        const wp = this.floorWaypoints[i];
        const { phase, outerRing, outerMat } = wp.userData;
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + phase);
        const s = 0.94 + pulse * 0.16;
        outerRing.scale.set(s, s, 1);
        outerMat.opacity = 0.45 + pulse * 0.38;
      }
    }

    this._detectRoomAndNearby();
    this.renderer.render(this.scene, this.camera);
  }
}

window.AsvaGallery3D = AsvaGallery3D;
