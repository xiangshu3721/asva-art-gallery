(() => {
  const DATA = window.ASVA_GALLERY;
  if (!DATA) return;

  const audio = new window.AsvaAudioEngine({
    bgmUrl: DATA.bgmUrl,
    enableCustomBgm: DATA.hasCustomBgm,
    enableCustomVoice: DATA.hasCustomVoiceFiles
  });

  const state = {
    index: 0,
    theme: "day", // "day" | "twilight"
    viewMode: "spatial", // "spatial" | "overview"
    mediumFilter: "all",
    autoStroll: false,
    autoStrollTimer: null,
    resonatedIds: new Set(),
    resonanceCounts: {},
    aiTurns: 0,
    lbScale: 1
  };

  // Seed tasteful initial resonance counts
  DATA.artworks.forEach((w, idx) => {
    state.resonanceCounts[w.id] = 16 + ((idx * 7 + 5) % 29);
  });

  // DOM References
  const $ = (id) => document.getElementById(id);
  const prologue = $("prologue");
  const enterGalleryBtn = $("enterGalleryBtn");
  const actNav = $("actNav");
  const viewModeBtn = $("viewModeBtn");
  const bgmToggleBtn = $("bgmToggleBtn");
  const bgmLabel = $("bgmLabel");

  const spatialView = $("spatialView");
  const overviewView = $("overviewView");
  const overviewGrid = $("overviewGrid");
  const exhibitStage = $("exhibitStage");

  const actRoman = $("actRoman");
  const actTitle = $("actTitle");
  const actEn = $("actEn");
  const workCounter = $("workCounter");

  const artworkFrame = $("artworkFrame");
  const artworkImg = $("artworkImg");
  const placardNum = $("placardNum");
  const placardMedium = $("placardMedium");
  const placardTitle = $("placardTitle");
  const placardArtist = $("placardArtist");
  const placardSize = $("placardSize");
  const placardStatement = $("placardStatement");
  const placardAiNote = $("placardAiNote");
  const placardTags = $("placardTags");
  const statementWrap = $("statementWrap");

  const voiceCard = $("voiceCard");
  const voicePlayBtn = $("voicePlayBtn");
  const voiceBadge = $("voiceBadge");
  const voiceWaveBars = $("voiceWaveBars");
  const voiceTime = $("voiceTime");

  const resonateBtn = $("resonateBtn");
  const resonateIcon = $("resonateIcon");
  const resonateCount = $("resonateCount");
  const thumbRail = $("thumbRail");

  const autoStrollBtn = $("autoStrollBtn");
  const autoStrollDot = $("autoStrollDot");
  const autoStrollLabel = $("autoStrollLabel");

  // Modals & Drawers
  const aiBackdrop = $("aiBackdrop");
  const aiDrawer = $("aiDrawer");
  const aiChatBody = $("aiChatBody");
  const aiChatForm = $("aiChatForm");
  const aiChatInput = $("aiChatInput");

  const wechatModal = $("wechatModal");
  const ticketModal = $("ticketModal");
  const ticketCanvas = $("ticketCanvas");
  const ticketNoteInput = $("ticketNoteInput");

  const lightbox = $("lightbox");
  const lbImg = $("lbImg");
  const lbTitle = $("lbTitle");
  const lbScaleText = $("lbScaleText");

  // ========== 1. Theme System (Day Rice-Paper <-> Soft Twilight) ==========
  function setTheme(theme) {
    state.theme = theme === "twilight" ? "twilight" : "day";
    document.documentElement.setAttribute("data-theme", state.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute("content", state.theme === "twilight" ? "#231e24" : "#f6f1e9");

    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.setTheme === state.theme);
    });

    audio.setTheme(state.theme);
  }

  document.querySelectorAll("[data-set-theme]").forEach((btn) => {
    btn.addEventListener("click", () => setTheme(btn.dataset.setTheme));
  });

  // ========== 2. Ambient Canvas (Dawn Petals / Twilight Golden Motes) ==========
  function initAmbientCanvas() {
    const canvas = $("ambientCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const particles = Array.from({ length: 26 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.5 + Math.random() * 3.2,
      vx: (Math.random() - 0.3) * 0.25,
      vy: -0.12 - Math.random() * 0.22,
      alpha: 0.16 + Math.random() * 0.35,
      phase: Math.random() * Math.PI * 2
    }));

    window.addEventListener("resize", () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    });

    function tick() {
      ctx.clearRect(0, 0, w, h);
      const isTwilight = state.theme === "twilight";
      particles.forEach((p) => {
        p.phase += 0.012;
        p.x += p.vx + Math.sin(p.phase) * 0.18;
        p.y += isTwilight ? p.vy : -p.vy * 0.7;

        if (p.y < -15) p.y = h + 15;
        if (p.y > h + 15) p.y = -15;
        if (p.x < -15) p.x = w + 15;
        if (p.x > w + 15) p.x = -15;

        ctx.save();
        ctx.translate(p.x, p.y);
        if (isTwilight) {
          // Warm champagne-gold lantern motes
          ctx.fillStyle = `rgba(228, 194, 146, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(0, 0, p.r * 0.75, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Soft blush magnolia petal shimmer
          ctx.rotate(p.phase * 0.6);
          ctx.fillStyle = `rgba(222, 166, 162, ${p.alpha * 0.75})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.4, p.r * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
      requestAnimationFrame(tick);
    }
    tick();
  }

  // ========== 3. Audio Callbacks & Voice Waveform Bars ==========
  const WAVE_COUNT = 26;
  function initVoiceWaveBars() {
    voiceWaveBars.innerHTML = "";
    for (let i = 0; i < WAVE_COUNT; i++) {
      const span = document.createElement("span");
      voiceWaveBars.appendChild(span);
    }
  }

  function formatSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  audio.onBgmStateChange = (playing) => {
    bgmToggleBtn.classList.toggle("is-playing", playing);
    bgmToggleBtn.classList.toggle("is-active", playing);
    bgmLabel.textContent = playing ? "轻音乐 · 演奏中" : "轻音乐 · 已静音";
  };

  audio.onVoiceStateChange = (playing, mode) => {
    voiceCard.classList.toggle("is-playing", playing);
    voicePlayBtn.textContent = playing ? "❚❚" : "▶";
    if (!playing) {
      voiceBadge.textContent = "AI 诗意伴读 · 支持后续替换为原声";
    } else if (mode === "file") {
      voiceBadge.textContent = "正在播放 · 艺术家语音说明";
    } else {
      voiceBadge.textContent = "正在朗读 · AI 诗意伴读预览";
    }
  };

  audio.onVoiceProgress = (pct, elapsed, duration) => {
    const bars = voiceWaveBars.querySelectorAll("span");
    const passed = Math.round(pct * bars.length);
    bars.forEach((b, i) => b.classList.toggle("is-passed", i < passed));
    voiceTime.textContent = elapsed > 0 ? `${formatSec(elapsed)} / ${formatSec(duration)}` : "00:00";
  };

  // ========== 4. Build Navigation & Thumbnail Filmstrip ==========
  function buildActNav() {
    actNav.innerHTML = "";
    DATA.acts.forEach((act) => {
      const btn = document.createElement("button");
      btn.className = "act-tab";
      btn.dataset.act = String(act.id);
      btn.textContent = `${act.roman} · ${act.title}`;
      btn.addEventListener("click", () => {
        const firstIdx = DATA.artworks.findIndex((w) => w.act === act.id);
        if (firstIdx >= 0) {
          switchViewMode("spatial");
          goToWork(firstIdx);
        }
      });
      actNav.appendChild(btn);
    });
  }

  function buildThumbRail() {
    thumbRail.innerHTML = "";
    DATA.artworks.forEach((w, idx) => {
      const btn = document.createElement("button");
      btn.className = "thumb-item";
      btn.title = `NO.${w.id} ${w.title} · ${w.artist}`;
      btn.innerHTML = `<img src="${w.image}" alt="${w.title}" loading="lazy">`;
      btn.addEventListener("click", () => goToWork(idx));
      thumbRail.appendChild(btn);
    });
  }

  // ========== 5. Render Current Artwork in Spatial Stage ==========
  function renderCurrentWork(direction = null) {
    const work = DATA.artworks[state.index];
    if (!work) return;

    // Stop any previous artwork voice guide when walking away
    if (audio.isVoicePlaying) audio.stopVoiceGuide();

    const applyContent = () => {
      const act = DATA.acts.find((a) => a.id === work.act) || DATA.acts[0];
      actRoman.textContent = act.roman;
      actTitle.textContent = act.title;
      actEn.textContent = act.en;
      workCounter.textContent = `${String(state.index + 1).padStart(2, "0")} / ${DATA.artworks.length}`;

      artworkImg.src = work.image;
      artworkImg.alt = `${work.title} — ${work.artist}`;

      placardNum.textContent = `NO. ${work.id}`;
      placardMedium.textContent = work.medium === "AI" ? "AI 共创" : work.medium;
      placardTitle.textContent = work.title;
      placardArtist.textContent = work.artist;
      placardSize.textContent = work.size ? `· ${work.size}` : "";
      placardStatement.textContent = work.statement;
      placardAiNote.textContent = work.aiNote;
      statementWrap.scrollTop = 0;

      placardTags.innerHTML = (work.emotions || [])
        .map((tag) => `<span class="emotion-tag"># ${tag}</span>`)
        .join("");

      const isRes = state.resonatedIds.has(work.id);
      resonateBtn.classList.toggle("is-resonated", isRes);
      resonateIcon.textContent = isRes ? "♥" : "♡";
      resonateCount.textContent = String(state.resonanceCounts[work.id] || 18);

      // Update active Act tab
      actNav.querySelectorAll(".act-tab").forEach((t) => {
        t.classList.toggle("is-active", Number(t.dataset.act) === work.act);
      });

      // Update active thumbnail
      const thumbs = thumbRail.querySelectorAll(".thumb-item");
      thumbs.forEach((el, i) => {
        el.classList.toggle("is-active", i === state.index);
      });
      if (thumbs[state.index]) {
        thumbs[state.index].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    };

    if (direction) {
      const cls = direction === "next" ? "is-transitioning-next" : "is-transitioning-prev";
      exhibitStage.classList.add(cls);
      setTimeout(() => {
        applyContent();
        exhibitStage.classList.remove(cls);
      }, 240);
    } else {
      applyContent();
    }
  }

  function goToWork(newIdx, dir = null) {
    const total = DATA.artworks.length;
    const normalized = ((newIdx % total) + total) % total;
    if (normalized === state.index && dir) return;
    const inferredDir = dir || (normalized > state.index ? "next" : "prev");
    state.index = normalized;
    renderCurrentWork(inferredDir);
  }

  // ========== 6. Overview Catalog Grid ==========
  function renderOverviewGrid() {
    overviewGrid.innerHTML = "";
    const filtered = DATA.artworks.filter((w) => {
      if (state.mediumFilter === "all") return true;
      if (state.mediumFilter === "AI") return w.medium === "AI";
      if (state.mediumFilter === "digital") return w.medium.includes("电子手绘");
      return w.medium.includes("丙烯") || w.medium.includes("油画");
    });

    filtered.forEach((w) => {
      const idx = DATA.artworks.findIndex((item) => item.id === w.id);
      const act = DATA.acts.find((a) => a.id === w.act);
      const card = document.createElement("article");
      card.className = "overview-card";
      card.innerHTML = `
        <div class="overview-thumb">
          <img src="${w.image}" alt="${w.title}" loading="lazy">
        </div>
        <div class="overview-meta">
          <div class="overview-meta-top">
            <span>NO. ${w.id} · ${act ? act.roman : ""}</span>
            <span>${w.medium === "AI" ? "AI 共创" : w.medium}</span>
          </div>
          <h3>${w.title}</h3>
          <p>${w.artist}${w.size ? ` · ${w.size}` : ""}</p>
        </div>
      `;
      card.addEventListener("click", () => {
        switchViewMode("spatial");
        goToWork(idx);
      });
      overviewGrid.appendChild(card);
    });
  }

  function switchViewMode(mode) {
    state.viewMode = mode;
    const isOverview = mode === "overview";
    spatialView.classList.toggle("is-hidden", isOverview);
    overviewView.classList.toggle("is-visible", isOverview);
    viewModeBtn.textContent = isOverview ? "沉浸漫步" : "全览画册";
    viewModeBtn.classList.toggle("is-active", isOverview);
    if (isOverview) {
      stopAutoStroll();
      renderOverviewGrid();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  // ========== 7. Auto Stroll (电影级自动漫游) ==========
  function stopAutoStroll() {
    state.autoStroll = false;
    clearInterval(state.autoStrollTimer);
    state.autoStrollTimer = null;
    autoStrollBtn.classList.remove("is-active");
    autoStrollDot.textContent = "○";
    autoStrollLabel.textContent = "自动漫游";
  }

  function toggleAutoStroll() {
    if (state.autoStroll) {
      stopAutoStroll();
      return;
    }
    switchViewMode("spatial");
    state.autoStroll = true;
    autoStrollBtn.classList.add("is-active");
    autoStrollDot.textContent = "●";
    autoStrollLabel.textContent = "漫游中 · 停止";
    state.autoStrollTimer = setInterval(() => {
      if (!audio.isVoicePlaying) {
        goToWork(state.index + 1, "next");
      }
    }, 6500);
  }

  // ========== 8. AI Poetic Companion (情绪寻画) ==========
  function openAiDrawer() {
    aiBackdrop.classList.add("is-open");
    aiDrawer.classList.add("is-open");
  }

  function closeAiDrawer() {
    aiBackdrop.classList.remove("is-open");
    aiDrawer.classList.remove("is-open");
  }

  function matchArtworksByMood(text) {
    const rules = [
      { keys: ["标签", "期待", "定义", "压力", "累", "束缚", "规训", "讨好"], ids: ["03", "07", "15", "22"] },
      { keys: ["伤", "痛", "疤", "委屈", "哭", "破碎", "压抑", "治愈", "母亲", "产"], ids: ["02", "13", "20", "08"] },
      { keys: ["爱", "关系", "亲密", "边界", "独立", "孤独", "选择", "伴侣"], ids: ["16", "21", "05", "01"] },
      { keys: ["自由", "海", "光", "绽放", "力量", "自己", "勇敢", "飞", "春天"], ids: ["12", "16", "06", "19", "14"] },
      { keys: ["空", "信息", "焦虑", "迷茫", "沉默", "声音", "低语"], ids: ["04", "01", "11", "17"] }
    ];

    let pickedIds = [];
    rules.forEach((r) => {
      if (r.keys.some((k) => text.includes(k))) {
        pickedIds.push(...r.ids);
      }
    });

    if (pickedIds.length === 0) {
      pickedIds = ["01", "16", "08"];
    }

    const unique = [...new Set(pickedIds)].slice(0, 3);
    return unique
      .map((id) => DATA.artworks.find((w) => w.id === id))
      .filter(Boolean);
  }

  function handleAiQuery(query) {
    const trimmed = query.trim();
    if (!trimmed) return;

    const userMsg = document.createElement("div");
    userMsg.className = "ai-msg ai-msg--user";
    userMsg.textContent = trimmed;
    aiChatBody.appendChild(userMsg);

    const matches = matchArtworksByMood(trimmed);
    state.aiTurns++;

    const botMsg = document.createElement("div");
    botMsg.className = "ai-msg ai-msg--bot";
    botMsg.innerHTML = `
      <div>我听见了你心里的这一缕低语。在这个空间里，有 ${matches.length} 幅作品正与你此刻的心境遥相呼应，轻点即可漫步到它们面前：</div>
    `;

    matches.forEach((w) => {
      const rec = document.createElement("div");
      rec.className = "ai-rec-card";
      rec.innerHTML = `
        <img src="${w.image}" alt="${w.title}">
        <div>
          <h4>NO.${w.id}《${w.title}》· ${w.artist}</h4>
          <p>${w.aiNote.slice(0, 34)}…</p>
        </div>
      `;
      rec.addEventListener("click", () => {
        const idx = DATA.artworks.findIndex((item) => item.id === w.id);
        closeAiDrawer();
        switchViewMode("spatial");
        goToWork(idx);
      });
      botMsg.appendChild(rec);
    });

    // Gentle private-domain invitation after 2+ meaningful exchanges
    if (state.aiTurns >= 2) {
      const invite = document.createElement("div");
      invite.style.cssText = "margin-top:12px;padding-top:10px;border-top:1px solid var(--line);font-size:12px;color:var(--ink-faint);";
      invite.innerHTML = `如果你愿意听见更多创作者的幕后故事，或参与下期女性与 AI 艺术共创，欢迎来到 <button style="color:var(--seal);text-decoration:underline;" id="aiWechatLink">ASVA 微信艺术社群</button>。`;
      botMsg.appendChild(invite);
      setTimeout(() => {
        const link = invite.querySelector("#aiWechatLink");
        if (link) link.addEventListener("click", () => { closeAiDrawer(); openWechatModal(); });
      }, 0);
    }

    aiChatBody.appendChild(botMsg);
    aiChatBody.scrollTop = aiChatBody.scrollHeight;
  }

  // ========== 9. WeChat Community QR Loader (支持替换 assets/wechat-qr.png) ==========
  function createArtisticQrSvg() {
    // Crisp decorative placeholder QR SVG until user drops assets/wechat-qr.png
    return `
      <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-label="ASVA 微信社群二维码占位图">
        <rect width="100" height="100" fill="#ffffff"/>
        <g fill="#2c2421">
          <rect x="8" y="8" width="24" height="24" rx="2"/><rect x="12" y="12" width="16" height="16" fill="#fff"/><rect x="16" y="16" width="8" height="8"/>
          <rect x="68" y="8" width="24" height="24" rx="2"/><rect x="72" y="12" width="16" height="16" fill="#fff"/><rect x="76" y="16" width="8" height="8"/>
          <rect x="8" y="68" width="24" height="24" rx="2"/><rect x="12" y="72" width="16" height="16" fill="#fff"/><rect x="16" y="76" width="8" height="8"/>
          <rect x="38" y="10" width="6" height="6"/><rect x="50" y="10" width="6" height="12"/><rect x="44" y="22" width="12" height="6"/>
          <rect x="10" y="40" width="12" height="6"/><rect x="28" y="40" width="6" height="18"/><rect x="14" y="52" width="10" height="6"/>
          <rect x="68" y="40" width="12" height="6"/><rect x="84" y="40" width="8" height="12"/><rect x="68" y="54" width="18" height="6"/>
          <rect x="40" y="68" width="10" height="6"/><rect x="56" y="68" width="6" height="16"/><rect x="40" y="80" width="12" height="10"/>
          <rect x="70" y="70" width="10" height="10"/><rect x="84" y="74" width="8" height="16"/><rect x="68" y="84" width="12" height="8"/>
        </g>
        <rect x="39" y="39" width="22" height="22" rx="4" fill="#b33d2e"/>
        <text x="50" y="53" text-anchor="middle" fill="#fff9f5" font-size="8.5" font-family="serif" letter-spacing="0.5">ASVA</text>
      </svg>
    `;
  }

  async function initWechatQr() {
    const miniQrBox = $("miniQrBox");
    const largeQrBox = $("largeQrBox");
    const qrHint = $("qrReplaceHint");

    let hasRealQr = false;
    if (DATA.hasCustomWechatQr) {
      try {
        const res = await fetch(DATA.wechatQrUrl, { method: "HEAD" });
        hasRealQr = res.ok && (res.headers.get("content-type") || "").includes("image");
      } catch {
        hasRealQr = false;
      }
    }

    if (hasRealQr) {
      miniQrBox.innerHTML = `<img src="${DATA.wechatQrUrl}" alt="ASVA 微信社群二维码">`;
      largeQrBox.innerHTML = `<img src="${DATA.wechatQrUrl}" alt="ASVA 微信社群二维码">`;
      if (qrHint) qrHint.innerHTML = "微信内可直接长按识别上方二维码入群";
    } else {
      const svg = createArtisticQrSvg();
      miniQrBox.innerHTML = svg;
      largeQrBox.innerHTML = svg;
    }
  }

  function openWechatModal() {
    wechatModal.classList.add("is-open");
  }

  function closeWechatModal() {
    wechatModal.classList.remove("is-open");
  }

  // ========== 10. Resonance Ticket Canvas Generator (专属共振电子藏票) ==========
  function drawResonanceTicket() {
    const work = DATA.artworks[state.index];
    const ctx = ticketCanvas.getContext("2d");
    const W = ticketCanvas.width;
    const H = ticketCanvas.height;
    const isTwilight = state.theme === "twilight";

    // Background
    ctx.fillStyle = isTwilight ? "#262028" : "#f7f2ea";
    ctx.fillRect(0, 0, W, H);

    // Subtle border frame
    ctx.strokeStyle = isTwilight ? "rgba(219,185,136,0.45)" : "rgba(184,152,103,0.5)";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // Top Header
    ctx.fillStyle = isTwilight ? "#d65b4c" : "#b33d2e";
    ctx.font = '600 18px "Songti SC", serif';
    ctx.fillText("ASVA 活泉 · 线上艺术画廊", 48, 68);

    const serial = `NO. ASVA-${String(128 + state.index * 7).padStart(4, "0")}`;
    ctx.fillStyle = isTwilight ? "#9e8e88" : "#9b8e84";
    ctx.font = '14px monospace';
    ctx.textAlign = "right";
    ctx.fillText(serial, W - 48, 68);
    ctx.textAlign = "left";

    // Draw Artwork Image
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const boxX = 48, boxY = 92, boxW = W - 96, boxH = 440;
      ctx.fillStyle = isTwilight ? "#322a33" : "#fcfaf5";
      ctx.fillRect(boxX, boxY, boxW, boxH);

      const ratio = Math.min((boxW - 24) / img.width, (boxH - 24) / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);

      ctx.strokeStyle = isTwilight ? "#b89566" : "#cbb189";
      ctx.lineWidth = 2;
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      // Artwork Title & Artist
      ctx.fillStyle = isTwilight ? "#f4ebe3" : "#2c2421";
      ctx.font = '400 28px "Songti SC", serif';
      ctx.fillText(`《${work.title}》`, 48, 586);

      ctx.fillStyle = isTwilight ? "#d65b4c" : "#b33d2e";
      ctx.font = '400 17px "Songti SC", serif';
      ctx.fillText(`${work.artist}  ·  ${work.medium}`, 48, 618);

      // Silk Acoustic Wave Graphic
      ctx.beginPath();
      for (let x = 48; x <= W - 48; x += 4) {
        const norm = (x - 48) / (W - 96);
        const amp = Math.sin(norm * Math.PI) * 18;
        const y = 668 + Math.sin(norm * 22 + state.index) * amp;
        if (x === 48) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isTwilight ? "#dbb988" : "#b89867";
      ctx.lineWidth = 2;
      ctx.stroke();

      // User Quote or Default Exhibition Quote
      const note = ticketNoteInput.value.trim() || "她不高声，也不沉默。不唱大调，只唱自己。";
      ctx.fillStyle = isTwilight ? "#cbbcb4" : "#5e534c";
      ctx.font = '400 18px "Songti SC", serif';
      ctx.fillText(`“${note}”`, 48, 728);

      // Footer & Community Callout
      ctx.strokeStyle = isTwilight ? "rgba(219,185,136,0.2)" : "rgba(154,134,114,0.25)";
      ctx.beginPath();
      ctx.moveTo(48, 774);
      ctx.lineTo(W - 48, 774);
      ctx.stroke();

      ctx.fillStyle = isTwilight ? "#f4ebe3" : "#2c2421";
      ctx.font = '400 16px "Songti SC", serif';
      ctx.fillText("嘘｜她声与共振 · 专属共振电子藏票", 48, 816);

      ctx.fillStyle = isTwilight ? "#9e8e88" : "#8b7f76";
      ctx.font = '13px sans-serif';
      ctx.fillText("扫码加入 ASVA 微信艺术社群 · 领取完整电子画册", 48, 846);

      // Seal badge bottom right
      ctx.strokeStyle = isTwilight ? "#d65b4c" : "#b33d2e";
      ctx.lineWidth = 2;
      ctx.strokeRect(W - 104, 796, 54, 54);
      ctx.fillStyle = isTwilight ? "#d65b4c" : "#b33d2e";
      ctx.font = '600 15px "Songti SC", serif';
      ctx.fillText("AS", W - 88, 820);
      ctx.fillText("VA", W - 88, 840);
    };
    img.src = work.image;
  }

  // ========== 11. Lightbox Zoom ==========
  function openLightbox() {
    const work = DATA.artworks[state.index];
    state.lbScale = 1;
    lbImg.src = work.image;
    lbImg.style.transform = "scale(1)";
    lbTitle.textContent = `NO.${work.id}《${work.title}》 · ${work.artist}`;
    lbScaleText.textContent = "100%";
    lightbox.classList.add("is-open");
  }

  function updateLbZoom(delta) {
    state.lbScale = Math.max(0.6, Math.min(3, state.lbScale + delta));
    lbImg.style.transform = `scale(${state.lbScale})`;
    lbScaleText.textContent = `${Math.round(state.lbScale * 100)}%`;
  }

  // ========== 12. Event Bindings ==========
  enterGalleryBtn.addEventListener("click", () => {
    prologue.classList.add("is-hidden");
    audio.startBgm();
    audio.playGentleChime(523.25);
  });

  bgmToggleBtn.addEventListener("click", () => audio.toggleBgm());
  viewModeBtn.addEventListener("click", () => switchViewMode(state.viewMode === "spatial" ? "overview" : "spatial"));
  $("backToSpatialBtn").addEventListener("click", () => switchViewMode("spatial"));

  $("prevWalkBtn").addEventListener("click", () => goToWork(state.index - 1, "prev"));
  $("nextWalkBtn").addEventListener("click", () => goToWork(state.index + 1, "next"));

  voicePlayBtn.addEventListener("click", () => {
    const work = DATA.artworks[state.index];
    audio.playVoiceGuide(work);
  });

  resonateBtn.addEventListener("click", () => {
    const work = DATA.artworks[state.index];
    if (state.resonatedIds.has(work.id)) {
      state.resonatedIds.delete(work.id);
      state.resonanceCounts[work.id]--;
    } else {
      state.resonatedIds.add(work.id);
      state.resonanceCounts[work.id]++;
      audio.playGentleChime(659.25);
    }
    renderCurrentWork(null);
  });

  autoStrollBtn.addEventListener("click", toggleAutoStroll);

  // Medium Filters in Overview
  $("mediumFilters").querySelectorAll("[data-medium]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mediumFilter = btn.dataset.medium;
      $("mediumFilters").querySelectorAll("[data-medium]").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderOverviewGrid();
    });
  });

  // AI Drawer
  $("openAiBtn").addEventListener("click", openAiDrawer);
  $("closeAiBtn").addEventListener("click", closeAiDrawer);
  aiBackdrop.addEventListener("click", closeAiDrawer);
  $("moodChips").querySelectorAll(".mood-chip").forEach((chip) => {
    chip.addEventListener("click", () => handleAiQuery(chip.dataset.mood));
  });
  aiChatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    handleAiQuery(aiChatInput.value);
    aiChatInput.value = "";
  });

  // WeChat Modal
  $("openWechatBtn").addEventListener("click", openWechatModal);
  $("closeWechatBtn").addEventListener("click", closeWechatModal);
  wechatModal.addEventListener("click", (e) => { if (e.target === wechatModal) closeWechatModal(); });
  $("copyCodeBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText("ASVA她声共振").catch(() => {});
    $("copyCodeBtn").textContent = "已复制暗号：ASVA她声共振 ✓";
    setTimeout(() => { $("copyCodeBtn").textContent = "一键复制入群暗号：ASVA她声共振"; }, 2200);
  });

  // Ticket Modal
  $("openTicketBtn").addEventListener("click", () => {
    ticketModal.classList.add("is-open");
    drawResonanceTicket();
  });
  $("closeTicketBtn").addEventListener("click", () => ticketModal.classList.remove("is-open"));
  ticketModal.addEventListener("click", (e) => { if (e.target === ticketModal) ticketModal.classList.remove("is-open"); });
  $("refreshTicketBtn").addEventListener("click", drawResonanceTicket);
  $("downloadTicketBtn").addEventListener("click", () => {
    const a = document.createElement("a");
    a.download = `ASVA-共振藏票-NO${DATA.artworks[state.index].id}.png`;
    a.href = ticketCanvas.toDataURL("image/png");
    a.click();
  });

  // Lightbox
  artworkFrame.addEventListener("click", openLightbox);
  $("lbCloseBtn").addEventListener("click", () => lightbox.classList.remove("is-open"));
  $("lbZoomIn").addEventListener("click", () => updateLbZoom(0.3));
  $("lbZoomOut").addEventListener("click", () => updateLbZoom(-0.3));

  // Keyboard Navigation
  window.addEventListener("keydown", (e) => {
    if (!prologue.classList.contains("is-hidden")) return;
    if (aiDrawer.classList.contains("is-open") || ticketModal.classList.contains("is-open")) return;
    if (e.key === "ArrowRight") goToWork(state.index + 1, "next");
    if (e.key === "ArrowLeft") goToWork(state.index - 1, "prev");
    if (e.key === "Escape") {
      lightbox.classList.remove("is-open");
      closeWechatModal();
      closeAiDrawer();
    }
  });

  // Touch Swipe for Mobile WeChat Browsing
  let touchStartX = 0;
  exhibitStage.addEventListener("touchstart", (e) => {
    touchStartX = e.changedTouches[0].clientX;
  }, { passive: true });
  exhibitStage.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 55) {
      if (dx < 0) goToWork(state.index + 1, "next");
      else goToWork(state.index - 1, "prev");
    }
  }, { passive: true });

  // ========== Boot ==========
  initAmbientCanvas();
  initVoiceWaveBars();
  buildActNav();
  buildThumbRail();
  initWechatQr();
  renderCurrentWork(null);
})();
