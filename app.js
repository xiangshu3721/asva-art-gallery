(() => {
  const DATA = window.ASVA_GALLERY;
  if (!DATA) return;

  const $ = (id) => document.getElementById(id);

  const audio = new window.AsvaAudioEngine({
    bgmUrl: DATA.bgmUrl,
    enableCustomBgm: DATA.hasCustomBgm,
    enableCustomVoice: DATA.hasCustomVoiceFiles
  });

  const LOCAL_LIKED_KEY = "asva_gallery_liked_ids_v1";
  const LOCAL_VISITOR_KEY = "asva_gallery_visitor_id_v1";

  function getOrCreateVisitorId() {
    try {
      let id = localStorage.getItem(LOCAL_VISITOR_KEY);
      if (!id) {
        id = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem(LOCAL_VISITOR_KEY, id);
      }
      return id;
    } catch {
      return `v_${Date.now().toString(36)}`;
    }
  }

  function loadPersistedLikedIds() {
    try {
      const raw = localStorage.getItem(LOCAL_LIKED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function savePersistedLikedIds(set) {
    try {
      localStorage.setItem(LOCAL_LIKED_KEY, JSON.stringify([...set]));
    } catch {}
  }

  const VISITOR_ID = getOrCreateVisitorId();

  const state = {
    activeIndex: 0,
    nearbyIndex: -1,
    theme: "day",
    autoTour: false,
    mediumFilter: "all",
    resonatedIds: loadPersistedLikedIds(),
    baseResonanceCounts: {},
    resonanceCounts: {},
    aiTurns: 0,
    lbScale: 1
  };

  DATA.artworks.forEach((w, idx) => {
    const base = 16 + ((idx * 7 + 5) % 29);
    state.baseResonanceCounts[w.id] = base;
    state.resonanceCounts[w.id] = base + (state.resonatedIds.has(w.id) ? 1 : 0);
  });

  // DOM
  const prologue = $("prologue");
  const enterGalleryBtn = $("enterGalleryBtn");
  const actNav = $("actNav");
  const roomStatusText = $("roomStatusText");
  const viewModeBtn = $("viewModeBtn");
  const bgmToggleBtn = $("bgmToggleBtn");
  const bgmLabel = $("bgmLabel");

  const arProximityBar = $("arProximityBar");
  const arProximityBtn = $("arProximityBtn");
  const arProximityText = $("arProximityText");

  const artworkPanel = $("artworkPanel");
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

  const gyroBtn = $("gyroBtn");
  const gyroLabel = $("gyroLabel");

  const overviewView = $("overviewView");
  const overviewGrid = $("overviewGrid");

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

  // ========== 1. Boot Live 3D WebGL Virtual Museum ==========
  const gallery3d = new window.AsvaGallery3D($("gallery3dStage"), DATA, {
    onRoomChange: (roomId) => {
      updateActiveRoomUI(roomId);
    },
    onNearbyArtwork: (idx) => {
      state.nearbyIndex = idx;
      if (idx >= 0 && !artworkPanel.classList.contains("is-open")) {
        const w = DATA.artworks[idx];
        arProximityText.textContent = w.isPdf
          ? `NO.${w.id}《${w.title}》 · 点击翻阅 PDF 作品集`
          : w.songUrl
            ? `♪ NO.${w.id}《${w.title}》配有专属乐曲 · 点击白纸聆听或互动`
            : `NO.${w.id}《${w.title}》 · 点击与作者互动`;
        arProximityBar.classList.add("is-visible");
      } else {
        arProximityBar.classList.remove("is-visible");
      }
    },
    onFocusArtwork: (idx) => {
      // 纯净观画模式：不主动弹出底部弹窗，仅定位到画前，点击墙面纸贴「与作者互动」或轻提示条再打开
      state.activeIndex = idx;
      state.nearbyIndex = idx;
      closeArtworkPanel();
      const w = DATA.artworks[idx];
      if (w) {
        arProximityText.textContent = w.isPdf
          ? `正在浏览 《${w.title}》 · 点击翻阅 10 页 PDF 作品集`
          : w.songUrl
            ? `♪ 正在赏画 《${w.title}》 · 点击右侧白纸聆听专属音乐`
            : `正在赏画 《${w.title}》 · 点击与作者互动`;
        arProximityBar.classList.add("is-visible");
      }
    },
    onOpenArtworkDialog: (idx) => {
      const w = DATA.artworks[idx];
      if (w && w.isPdf) {
        state.activeIndex = idx;
        arProximityBar.classList.remove("is-visible");
        openPdfModal(w);
        return;
      }
      openArtworkPanel(idx);
    },
    onToggleArtworkSong: (idx) => {
      const w = DATA.artworks[idx];
      if (w && w.songUrl) {
        bgmAutoUnlocked = true;
        audio.toggleArtworkSong(w);
      }
    },
    onFirstFrame: () => {
      const loader = $("bootLoader");
      if (loader && !loader.classList.contains("is-done")) {
        loader.classList.add("is-done");
      }
    },
    onAutoTourStop: () => {
      state.autoTour = false;
    },
    onOpenWechat: () => openWechatModal()
  });

  // Safety fallback: never leave bootLoader stuck even if WebGL takes longer on very old devices
  setTimeout(() => {
    const loader = $("bootLoader");
    if (loader) loader.classList.add("is-done");
  }, 4000);

  // 固定温暖日间宣纸模式（已取消黑夜模式）
  document.documentElement.setAttribute("data-theme", "day");

  // ========== 3. Room / Act Navigation ==========
  function buildActNav() {
    actNav.innerHTML = "";
    const rooms = [
      { id: 0, label: "序厅" },
      ...DATA.acts.map((a) => ({ id: a.id, label: `${a.roman} · ${a.title}` }))
    ];
    rooms.forEach((r) => {
      const btn = document.createElement("button");
      btn.className = "act-tab";
      btn.dataset.room = String(r.id);
      btn.textContent = r.label;
      btn.addEventListener("click", () => {
        closeOverview();
        closeArtworkPanel();
        gallery3d.jumpToAct(r.id);
      });
      actNav.appendChild(btn);
    });
    updateActiveRoomUI(0);
  }

  function updateActiveRoomUI(roomId) {
    actNav.querySelectorAll(".act-tab").forEach((t) => {
      t.classList.toggle("is-active", Number(t.dataset.room) === roomId);
    });
    if (roomId === 0) {
      roomStatusText.textContent = "序厅 · 屏息水院";
    } else {
      const act = DATA.acts.find((a) => a.id === roomId);
      roomStatusText.textContent = act ? `${act.roman} · ${act.title}` : "ASVA 3D 展厅";
    }
  }

  // ========== 4. Artwork Intro Side Panel ==========
  function initVoiceWaveBars() {
    if (!voiceWaveBars) return;
    voiceWaveBars.innerHTML = "";
    for (let i = 0; i < 24; i++) {
      voiceWaveBars.appendChild(document.createElement("span"));
    }
  }

  function formatSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function openArtworkPanel(idx) {
    const work = DATA.artworks[idx];
    if (!work) return;
    if (audio.isVoicePlaying && audio.currentVoiceId !== work.id) {
      audio.stopVoiceGuide();
    }

    state.activeIndex = idx;
    const thumbImg = $("panelThumbImg");
    if (thumbImg) {
      thumbImg.src = work.image.replace("assets/", "assets/thumbs/");
      thumbImg.alt = `${work.title} — ${work.artist}`;
    }
    placardNum.textContent = `NO. ${work.id} · ${String(idx + 1).padStart(2, "0")}/${DATA.artworks.length}`;
    placardMedium.textContent = work.medium === "AI" ? "AI 共创" : work.medium;
    placardTitle.textContent = work.title;
    placardArtist.textContent = work.artist;
    placardSize.textContent = work.size ? `· ${work.size}` : "";
    placardStatement.textContent = work.statement;
    placardAiNote.textContent = work.aiNote;
    statementWrap.scrollTop = 0;

    placardTags.innerHTML = (work.emotions || [])
      .map((t) => `<span class="emotion-tag"># ${t}</span>`)
      .join("");

    const isRes = state.resonatedIds.has(work.id);
    resonateBtn.classList.toggle("is-resonated", isRes);
    resonateIcon.textContent = isRes ? "♥" : "♡";
    resonateCount.textContent = String(state.resonanceCounts[work.id] || 18);
    updateGuestbookBadge(work.id);
    syncPanelSongCard(work);

    const zoomBtn = $("zoomArtBtn");
    const thumbBadge = $("panelThumbBadge");
    const thumbHint = $("panelThumbHint");
    if (work.isPdf) {
      const pageCount = (work.pdfPages || []).length || 10;
      if (zoomBtn) zoomBtn.textContent = `翻阅 PDF (${pageCount}页)`;
      if (thumbBadge) thumbBadge.textContent = "翻阅 PDF";
      if (thumbHint) thumbHint.textContent = `轻触封面或下方按钮翻阅完整 ${pageCount} 页 PDF 作品集`;
    } else {
      if (zoomBtn) zoomBtn.textContent = "放大原图";
      if (thumbBadge) thumbBadge.textContent = "放大";
      if (thumbHint) thumbHint.textContent = "轻触缩略图可全屏缩放细赏";
    }

    arProximityBar.classList.remove("is-visible");
    artworkPanel.classList.add("is-open");
  }

  const expandPanelBtn = $("expandPanelBtn");
  function setPanelExpanded(expanded) {
    artworkPanel.classList.toggle("is-expanded", expanded);
    if (expandPanelBtn) {
      expandPanelBtn.textContent = expanded ? "收起 ⤡" : "展开阅读 ⤢";
    }
  }
  expandPanelBtn?.addEventListener("click", () => {
    setPanelExpanded(!artworkPanel.classList.contains("is-expanded"));
  });

  function closeArtworkPanel() {
    artworkPanel.classList.remove("is-open");
    setPanelExpanded(false);
    if (audio.isVoicePlaying) audio.stopVoiceGuide();
  }

  // Dedicated Artwork Song UI Sync (画作专属乐曲播放器)
  const songFloatBar = $("songFloatBar");
  const songFloatTitle = $("songFloatTitle");
  const songFloatTime = $("songFloatTime");
  const songFloatToggleBtn = $("songFloatToggleBtn");
  const songFloatStopBtn = $("songFloatStopBtn");
  const panelSongCard = $("panelSongCard");
  const panelSongPlayBtn = $("panelSongPlayBtn");
  const panelSongTitle = $("panelSongTitle");
  const panelSongTime = $("panelSongTime");
  const panelSongFill = $("panelSongFill");

  function syncPanelSongCard(work) {
    if (!panelSongCard) return;
    if (!work || !work.songUrl) {
      panelSongCard.hidden = true;
      return;
    }
    panelSongCard.hidden = false;
    const isCurrent = audio.currentSongWork && audio.currentSongWork.id === work.id;
    const isPlayingThis = isCurrent && audio.isSongPlaying;
    if (panelSongTitle) panelSongTitle.textContent = work.songTitle || `《${work.title}》原声`;
    if (panelSongPlayBtn) panelSongPlayBtn.textContent = isPlayingThis ? "❚❚" : "▶";
    if (!isCurrent) {
      if (panelSongTime) panelSongTime.textContent = `00:00 / ${work.songDuration || "03:57"}`;
      if (panelSongFill) panelSongFill.style.width = "0%";
    }
  }

  audio.onSongStateChange = (playing, work) => {
    if (songFloatBar) {
      if (work) {
        songFloatBar.classList.add("is-visible");
        songFloatBar.classList.toggle("is-playing", playing);
        if (songFloatTitle) songFloatTitle.textContent = `《${work.songTitle || work.title}》`;
        if (songFloatToggleBtn) songFloatToggleBtn.textContent = playing ? "❚❚" : "▶";
      } else {
        songFloatBar.classList.remove("is-visible", "is-playing");
      }
    }
    const active = DATA.artworks[state.activeIndex];
    if (active) syncPanelSongCard(active);
  };

  audio.onSongProgress = (pct, elapsed, duration, work) => {
    const durText = duration > 0 ? formatSec(duration) : (work?.songDuration || "03:57");
    const timeStr = `${formatSec(elapsed)} / ${durText}`;
    if (songFloatTime) songFloatTime.textContent = timeStr;
    const active = DATA.artworks[state.activeIndex];
    if (active && work && active.id === work.id) {
      if (panelSongTime) panelSongTime.textContent = timeStr;
      if (panelSongFill) panelSongFill.style.width = `${Math.min(100, Math.max(0, pct * 100)).toFixed(1)}%`;
    }
  };

  panelSongPlayBtn?.addEventListener("click", () => {
    const work = DATA.artworks[state.activeIndex];
    if (work && work.songUrl) {
      bgmAutoUnlocked = true;
      audio.toggleArtworkSong(work);
    }
  });
  songFloatToggleBtn?.addEventListener("click", () => {
    if (audio.currentSongWork) audio.toggleArtworkSong(audio.currentSongWork);
  });
  songFloatStopBtn?.addEventListener("click", () => {
    audio.stopArtworkSong(true);
  });

  // Audio Callbacks
  audio.onBgmStateChange = (playing) => {
    bgmToggleBtn.classList.toggle("is-playing", playing);
    bgmToggleBtn.classList.toggle("is-active", playing);
    bgmLabel.textContent = playing ? "轻音乐" : "已静音";
  };

  audio.onVoiceStateChange = (playing, mode) => {
    if (!voiceCard || !voicePlayBtn || !voiceBadge) return;
    voiceCard.classList.toggle("is-playing", playing);
    voicePlayBtn.textContent = playing ? "❚❚" : "▶";
    if (!playing) {
      voiceBadge.textContent = "AI 诗意伴读 · 待补充原声";
    } else if (mode === "file") {
      voiceBadge.textContent = "正在播放 · 艺术家语音说明";
    } else {
      voiceBadge.textContent = "正在朗读 · AI 诗意伴读预览";
    }
  };

  audio.onVoiceProgress = (pct, elapsed, duration) => {
    if (!voiceWaveBars || !voiceTime) return;
    const bars = voiceWaveBars.querySelectorAll("span");
    const passed = Math.round(pct * bars.length);
    bars.forEach((b, i) => b.classList.toggle("is-passed", i < passed));
    voiceTime.textContent = elapsed > 0 ? `${formatSec(elapsed)} / ${formatSec(duration)}` : "00:00";
  };

  // ========== 5. Overview Catalog Grid ==========
  function renderOverviewGrid() {
    overviewGrid.innerHTML = "";
    const filtered = DATA.artworks.filter((w) => {
      if (state.mediumFilter === "all") return true;
      if (state.mediumFilter === "AI") return w.medium === "AI";
      if (state.mediumFilter === "digital") {
        return w.isPdf || w.medium.includes("电子手绘") || w.medium.includes("数字");
      }
      return w.medium.includes("丙烯") || w.medium.includes("油画") || w.medium.includes("水彩");
    });

    filtered.forEach((w) => {
      const idx = DATA.artworks.findIndex((item) => item.id === w.id);
      const act = DATA.acts.find((a) => a.id === w.act);
      const card = document.createElement("article");
      card.className = "overview-card";
      const thumbSrc = w.image.replace("assets/", "assets/thumbs/");
      const songTag = w.songUrl ? `<span class="overview-song-tag">♪ 含乐曲</span>` : "";
      card.innerHTML = `
        <div class="overview-thumb"><img src="${thumbSrc}" alt="${w.title}" loading="lazy" decoding="async"></div>
        <div class="overview-meta">
          <div class="overview-meta-top">
            <span>NO. ${w.id} · ${act ? act.roman : ""}</span>
            <span>${w.medium === "AI" ? "AI 共创" : w.medium}</span>
          </div>
          <h3>${w.title}${songTag}</h3>
          <p>${w.artist}${w.size ? ` · ${w.size}` : ""}</p>
        </div>
      `;
      card.addEventListener("click", () => {
        closeOverview();
        gallery3d.walkToArtwork(idx);
      });
      overviewGrid.appendChild(card);
    });
  }

  function openOverview() {
    renderOverviewGrid();
    overviewView.classList.add("is-visible");
    viewModeBtn.classList.add("is-active");
    viewModeBtn.textContent = "返回 3D";
  }

  function closeOverview() {
    overviewView.classList.remove("is-visible");
    viewModeBtn.classList.remove("is-active");
    viewModeBtn.textContent = "全览画册";
  }

  // ========== 6. AI Poetic Companion ==========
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
    let picked = [];
    rules.forEach((r) => { if (r.keys.some((k) => text.includes(k))) picked.push(...r.ids); });
    if (!picked.length) picked = ["01", "16", "08"];
    return [...new Set(picked)].slice(0, 3).map((id) => DATA.artworks.find((w) => w.id === id)).filter(Boolean);
  }

  function handleAiQuery(query) {
    const trimmed = query.trim();
    if (!trimmed) return;
    const u = document.createElement("div");
    u.className = "ai-msg ai-msg--user";
    u.textContent = trimmed;
    aiChatBody.appendChild(u);

    const matches = matchArtworksByMood(trimmed);
    state.aiTurns++;

    const b = document.createElement("div");
    b.className = "ai-msg ai-msg--bot";
    b.innerHTML = `<div>我听见了你的心声。轻点下方画作，我将带你穿过 3D 展厅、直接漫步到它面前：</div>`;

    matches.forEach((w) => {
      const rec = document.createElement("div");
      rec.className = "ai-rec-card";
      const thumbSrc = w.image.replace("assets/", "assets/thumbs/");
      rec.innerHTML = `<img src="${thumbSrc}" alt="${w.title}" loading="lazy" decoding="async"><div><h4>NO.${w.id}《${w.title}》· ${w.artist}</h4><p>${w.aiNote.slice(0, 32)}…</p></div>`;
      rec.addEventListener("click", () => {
        const idx = DATA.artworks.findIndex((item) => item.id === w.id);
        closeAiDrawer();
        closeOverview();
        gallery3d.walkToArtwork(idx);
      });
      b.appendChild(rec);
    });

    if (state.aiTurns >= 2) {
      const invite = document.createElement("div");
      invite.style.cssText = "margin-top:10px;padding-top:9px;border-top:1px solid var(--line);font-size:12px;color:var(--ink-faint);";
      invite.innerHTML = `欢迎加入 <button style="color:var(--seal);text-decoration:underline;" id="aiWechatLink">ASVA 微信艺术社群</button>，与创作者继续这场共振。`;
      b.appendChild(invite);
      setTimeout(() => {
        const link = invite.querySelector("#aiWechatLink");
        if (link) link.addEventListener("click", () => { closeAiDrawer(); openWechatModal(); });
      }, 0);
    }

    aiChatBody.appendChild(b);
    aiChatBody.scrollTop = aiChatBody.scrollHeight;
  }

  // ========== 7. WeChat QR & Resonance Ticket ==========
  function createArtisticQrSvg() {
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
        <text x="50" y="53" text-anchor="middle" fill="#fff9f5" font-size="8.5" font-family="serif">ASVA</text>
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

  function openWechatModal() { wechatModal.classList.add("is-open"); }
  function closeWechatModal() { wechatModal.classList.remove("is-open"); }

  function drawResonanceTicket() {
    const work = DATA.artworks[state.activeIndex] || DATA.artworks[0];
    const ctx = ticketCanvas.getContext("2d");
    const W = ticketCanvas.width, H = ticketCanvas.height;
    const isTwilight = state.theme === "twilight";

    ctx.fillStyle = isTwilight ? "#262028" : "#f7f2ea";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = isTwilight ? "rgba(219,185,136,0.45)" : "rgba(184,152,103,0.5)";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    ctx.fillStyle = isTwilight ? "#d65b4c" : "#b33d2e";
    ctx.font = '600 18px "Songti SC", serif';
    ctx.fillText("ASVA 活泉 · 3D 线上艺术画廊", 48, 68);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const boxX = 48, boxY = 92, boxW = W - 96, boxH = 440;
      ctx.fillStyle = isTwilight ? "#322a33" : "#fcfaf5";
      ctx.fillRect(boxX, boxY, boxW, boxH);
      const ratio = Math.min((boxW - 24) / img.width, (boxH - 24) / img.height);
      const dw = img.width * ratio, dh = img.height * ratio;
      ctx.drawImage(img, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);

      ctx.fillStyle = isTwilight ? "#f4ebe3" : "#2c2421";
      ctx.font = '400 28px "Songti SC", serif';
      ctx.fillText(`《${work.title}》`, 48, 586);
      ctx.fillStyle = isTwilight ? "#d65b4c" : "#b33d2e";
      ctx.font = '400 17px "Songti SC", serif';
      ctx.fillText(`${work.artist}  ·  ${work.medium}`, 48, 618);

      ctx.beginPath();
      for (let x = 48; x <= W - 48; x += 4) {
        const n = (x - 48) / (W - 96);
        const y = 668 + Math.sin(n * 22 + state.activeIndex) * Math.sin(n * Math.PI) * 18;
        if (x === 48) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isTwilight ? "#dbb988" : "#b89867";
      ctx.lineWidth = 2;
      ctx.stroke();

      const note = ticketNoteInput.value.trim() || "她不高声，也不沉默。不唱大调，只唱自己。";
      ctx.fillStyle = isTwilight ? "#cbbcb4" : "#5e534c";
      ctx.font = '400 18px "Songti SC", serif';
      ctx.fillText(`“${note}”`, 48, 728);

      ctx.fillStyle = isTwilight ? "#f4ebe3" : "#2c2421";
      ctx.font = '400 16px "Songti SC", serif';
      ctx.fillText("嘘｜她声与共振 · 专属共振电子藏票", 48, 816);
      ctx.fillStyle = isTwilight ? "#9e8e88" : "#8b7f76";
      ctx.font = '13px sans-serif';
      ctx.fillText("加入 ASVA 微信艺术社群 · 参与线上互动共创", 48, 846);
    };
    img.src = work.image;
  }

  // ========== 8. Lightbox & Multi-Page PDF Reader ==========
  const pdfModal = $("pdfModal");
  const pdfModalTitle = $("pdfModalTitle");
  const pdfPageCounter = $("pdfPageCounter");
  const pdfDownloadLink = $("pdfDownloadLink");
  const pdfModalScroll = $("pdfModalScroll");
  const pdfModalPages = $("pdfModalPages");
  let pdfLoadedWorkId = null;

  function openPdfModal(work) {
    if (!work || !work.isPdf || !pdfModal) return;
    const pages = work.pdfPages || [];
    pdfModalTitle.textContent = `${work.title} · ${work.artist}`;
    if (pdfDownloadLink && work.pdfUrl) {
      pdfDownloadLink.href = work.pdfUrl;
    }
    if (pdfLoadedWorkId !== work.id) {
      pdfLoadedWorkId = work.id;
      pdfModalPages.innerHTML = pages
        .map(
          (src, idx) => `
            <figure class="pdf-page-card" data-page="${idx + 1}">
              <img src="${src}" alt="${work.title} 第 ${idx + 1} 页" loading="${idx < 2 ? "eager" : "lazy"}" decoding="async">
              <figcaption class="pdf-page-badge">P.${String(idx + 1).padStart(2, "0")} / ${String(pages.length).padStart(2, "0")}</figcaption>
            </figure>
          `
        )
        .join("");
    }
    pdfPageCounter.textContent = `1 / ${pages.length}`;
    pdfModalScroll.scrollTop = 0;
    pdfModal.classList.add("is-open");
    pdfModal.setAttribute("aria-hidden", "false");
  }

  function closePdfModal() {
    if (!pdfModal) return;
    pdfModal.classList.remove("is-open");
    pdfModal.setAttribute("aria-hidden", "true");
  }

  pdfModalScroll?.addEventListener("scroll", () => {
    const cards = pdfModalPages?.querySelectorAll(".pdf-page-card");
    if (!cards || !cards.length) return;
    const scrollMid = pdfModalScroll.scrollTop + pdfModalScroll.clientHeight * 0.35;
    let current = 1;
    cards.forEach((card, i) => {
      if (card.offsetTop <= scrollMid) current = i + 1;
    });
    pdfPageCounter.textContent = `${current} / ${cards.length}`;
  }, { passive: true });

  $("pdfCloseBtn")?.addEventListener("click", closePdfModal);
  pdfModalScroll?.addEventListener("click", (e) => {
    if (e.target === pdfModalScroll || e.target === pdfModalPages) closePdfModal();
  });

  function openLightbox() {
    const work = DATA.artworks[state.activeIndex];
    if (!work) return;
    if (work.isPdf) {
      openPdfModal(work);
      return;
    }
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

  // ========== 9. Event Wiring ==========
  // 无入馆遮罩，打开直接进入 3D 展厅；在用户首次轻触/操作时自动解锁并开启舒缓轻音乐 + 隐藏「点击地面往前观看」提醒
  const entryWalkHint = $("entryWalkHint");
  const hideEntryWalkHint = () => {
    if (entryWalkHint && !entryWalkHint.classList.contains("is-hidden")) {
      entryWalkHint.classList.add("is-hidden");
    }
  };
  setTimeout(hideEntryWalkHint, 4000);

  let bgmAutoUnlocked = false;
  const unlockBgmOnFirstGesture = (e) => {
    hideEntryWalkHint();
    if (bgmAutoUnlocked) return;
    if (e.target && e.target.closest && e.target.closest("#bgmToggleBtn")) {
      bgmAutoUnlocked = true;
      return;
    }
    bgmAutoUnlocked = true;
    audio.startBgm();
  };
  window.addEventListener("pointerdown", unlockBgmOnFirstGesture, { once: true });
  window.addEventListener("keydown", unlockBgmOnFirstGesture, { once: true });

  bgmToggleBtn.addEventListener("click", () => {
    bgmAutoUnlocked = true;
    audio.toggleBgm();
  });
  viewModeBtn.addEventListener("click", () => {
    if (overviewView.classList.contains("is-visible")) closeOverview();
    else openOverview();
  });
  $("backToSpatialBtn").addEventListener("click", closeOverview);

  arProximityBtn.addEventListener("click", () => {
    const targetIdx = state.nearbyIndex >= 0 ? state.nearbyIndex : state.activeIndex;
    if (targetIdx >= 0) gallery3d.walkToArtwork(targetIdx, true);
  });

  $("closeArtworkPanelBtn").addEventListener("click", closeArtworkPanel);
  $("prevArtBtn").addEventListener("click", () => {
    const prev = (state.activeIndex - 1 + DATA.artworks.length) % DATA.artworks.length;
    gallery3d.walkToArtwork(prev, true);
  });
  $("nextArtBtn").addEventListener("click", () => {
    const next = (state.activeIndex + 1) % DATA.artworks.length;
    gallery3d.walkToArtwork(next, true);
  });
  $("zoomArtBtn").addEventListener("click", openLightbox);
  $("panelThumbBtn")?.addEventListener("click", openLightbox);

  voicePlayBtn?.addEventListener("click", () => {
    const work = DATA.artworks[state.activeIndex];
    if (work) audio.playVoiceGuide(work);
  });

  resonateBtn.addEventListener("click", () => {
    const work = DATA.artworks[state.activeIndex];
    if (!work) return;
    // 一个人对同一幅画只能点赞一次，不可反复点击
    if (state.resonatedIds.has(work.id)) return;
    state.resonatedIds.add(work.id);
    savePersistedLikedIds(state.resonatedIds);
    state.resonanceCounts[work.id] = (state.resonanceCounts[work.id] || 18) + 1;
    audio.playGentleChime(659.25);
    syncLikeToServer(work.id);
    openArtworkPanel(state.activeIndex);
  });

  // ========== 10. Visitor Guestbook (观众寄语与感悟，支持全员共享服务端持久化 + 静态端本地回退) ==========
  const GUESTBOOK_API_BASE = (DATA.guestbookApiBase || "").replace(/\/$/, "");
  const LOCAL_GB_KEY = "asva_gallery_guestbook_v1";
  const LOCAL_NICK_KEY = "asva_gallery_nickname_v1";
  const guestbookState = {
    serverReady: false,
    counts: {},
    cache: {}
  };

  const guestbookModal = $("guestbookModal");
  const guestbookWorkTitle = $("guestbookWorkTitle");
  const guestbookList = $("guestbookList");
  const guestbookForm = $("guestbookForm");
  const guestbookAuthorInput = $("guestbookAuthorInput");
  const guestbookTextInput = $("guestbookTextInput");
  const guestbookCharTip = $("guestbookCharTip");
  const guestbookSubmitBtn = $("guestbookSubmitBtn");

  function readLocalGuestbook() {
    try {
      const raw = localStorage.getItem(LOCAL_GB_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveLocalGuestbook(map) {
    try {
      localStorage.setItem(LOCAL_GB_KEY, JSON.stringify(map));
    } catch {}
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatCommentTime(iso) {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "刚刚";
      const diff = (Date.now() - d.getTime()) / 1000;
      if (diff < 60) return "刚刚";
      if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
      if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      return `${m}-${day} ${hh}:${mm}`;
    } catch {
      return "刚刚";
    }
  }

  function updateGuestbookBadge(workId) {
    const countEl = $("guestbookCount");
    const teaserEl = $("guestbookTeaserText");
    const ctaEl = $("guestbookTeaserCta");
    const localMap = readLocalGuestbook();
    const localLen = Array.isArray(localMap[workId]) ? localMap[workId].length : 0;
    const n = guestbookState.serverReady
      ? (guestbookState.counts[workId] || 0)
      : Math.max(guestbookState.counts[workId] || 0, localLen);
    if (countEl) countEl.textContent = String(n);
    if (teaserEl) {
      teaserEl.textContent = n > 0
        ? `观众寄语与感悟（已有 ${n} 条）`
        : "观众寄语与感悟 · 留下你的心声";
    }
    if (ctaEl) {
      ctaEl.textContent = n > 0 ? "查看 / 留言 ›" : "写下寄语 ›";
    }
  }

  async function loadGuestbookCounts() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      const res = await fetch(`${GUESTBOOK_API_BASE}/api/comments`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return;
      const json = await res.json();
      if (json && json.ok && json.counts) {
        guestbookState.serverReady = true;
        guestbookState.counts = json.counts;
        if (json.likes && typeof json.likes === "object") {
          Object.entries(json.likes).forEach(([wid, serverDelta]) => {
            if (typeof state.baseResonanceCounts[wid] === "number") {
              state.resonanceCounts[wid] = state.baseResonanceCounts[wid] + (Number(serverDelta) || 0);
            }
          });
        }
        const active = DATA.artworks[state.activeIndex];
        if (active) {
          updateGuestbookBadge(active.id);
          if (artworkPanel.classList.contains("is-open")) {
            resonateCount.textContent = String(state.resonanceCounts[active.id] || 18);
          }
        }
      }
    } catch {
      // Pure static hosting fallback (GitHub Pages)
    }
  }

  async function syncLikeToServer(workId) {
    if (!guestbookState.serverReady) return;
    try {
      const res = await fetch(`${GUESTBOOK_API_BASE}/api/likes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId, visitorId: VISITOR_ID })
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.ok && typeof json.deltaCount === "number" && typeof state.baseResonanceCounts[workId] === "number") {
          state.resonanceCounts[workId] = state.baseResonanceCounts[workId] + json.deltaCount;
          const active = DATA.artworks[state.activeIndex];
          if (active && active.id === workId) {
            resonateCount.textContent = String(state.resonanceCounts[workId]);
          }
        }
      }
    } catch {}
  }

  function renderGuestbookList(comments) {
    if (!guestbookList) return;
    if (!comments || !comments.length) {
      guestbookList.innerHTML = `<div class="guestbook-empty">此刻尚无寄语<br>写下你的感受，成为第一位与这幅画共振的人 ✦</div>`;
      return;
    }
    guestbookList.innerHTML = comments
      .map(
        (c) => `
          <article class="guestbook-item">
            <div class="guestbook-item-head">
              <span class="guestbook-item-author">${escapeHtml(c.author || "匿名观展者")}</span>
              <span class="guestbook-item-time">${formatCommentTime(c.createdAt)}</span>
            </div>
            <div class="guestbook-item-text">${escapeHtml(c.text)}</div>
          </article>
        `
      )
      .join("");
  }

  async function openGuestbookModal() {
    const work = DATA.artworks[state.activeIndex];
    if (!work || !guestbookModal) return;
    guestbookWorkTitle.textContent = `NO.${work.id}《${work.title}》`;
    try {
      const savedNick = localStorage.getItem(LOCAL_NICK_KEY);
      if (savedNick && guestbookAuthorInput && !guestbookAuthorInput.value) {
        guestbookAuthorInput.value = savedNick;
      }
    } catch {}
    guestbookModal.classList.add("is-open");
    guestbookModal.setAttribute("aria-hidden", "false");

    // Show cached/local list immediately, then refresh from live server if available
    const localMap = readLocalGuestbook();
    const initial = guestbookState.cache[work.id] || localMap[work.id] || [];
    renderGuestbookList(initial);

    try {
      const res = await fetch(`${GUESTBOOK_API_BASE}/api/comments?workId=${encodeURIComponent(work.id)}`);
      if (res.ok) {
        const json = await res.json();
        if (json && json.ok && Array.isArray(json.comments)) {
          guestbookState.serverReady = true;
          guestbookState.cache[work.id] = json.comments;
          guestbookState.counts[work.id] = json.comments.length;
          renderGuestbookList(json.comments);
          updateGuestbookBadge(work.id);
        }
      }
    } catch {}
  }

  function closeGuestbookModal() {
    if (!guestbookModal) return;
    guestbookModal.classList.remove("is-open");
    guestbookModal.setAttribute("aria-hidden", "true");
  }

  $("openGuestbookBtn")?.addEventListener("click", openGuestbookModal);
  $("guestbookTeaserBtn")?.addEventListener("click", openGuestbookModal);
  $("closeGuestbookBtn")?.addEventListener("click", closeGuestbookModal);
  guestbookModal?.addEventListener("click", (e) => {
    if (e.target === guestbookModal) closeGuestbookModal();
  });

  guestbookTextInput?.addEventListener("input", () => {
    if (guestbookCharTip) guestbookCharTip.textContent = `${guestbookTextInput.value.length} / 200`;
  });

  guestbookForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const work = DATA.artworks[state.activeIndex];
    if (!work) return;
    const author = (guestbookAuthorInput?.value || "").trim() || "匿名观展者";
    const text = (guestbookTextInput?.value || "").trim();
    if (!text) return;

    try {
      if (guestbookAuthorInput?.value.trim()) {
        localStorage.setItem(LOCAL_NICK_KEY, guestbookAuthorInput.value.trim());
      }
    } catch {}

    guestbookSubmitBtn.disabled = true;
    guestbookSubmitBtn.textContent = "提交中…";

    let posted = null;
    try {
      const res = await fetch(`${GUESTBOOK_API_BASE}/api/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workId: work.id, author, text })
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.ok && json.comment) {
          guestbookState.serverReady = true;
          posted = json.comment;
        }
      }
    } catch {}

    if (!posted) {
      posted = {
        id: `${Date.now()}`,
        author,
        text,
        createdAt: new Date().toISOString()
      };
      const localMap = readLocalGuestbook();
      if (!Array.isArray(localMap[work.id])) localMap[work.id] = [];
      localMap[work.id].unshift(posted);
      saveLocalGuestbook(localMap);
    }

    const list = Array.isArray(guestbookState.cache[work.id]) ? [...guestbookState.cache[work.id]] : [...(readLocalGuestbook()[work.id] || [])];
    if (!list.some((c) => c.id === posted.id)) list.unshift(posted);
    guestbookState.cache[work.id] = list;
    guestbookState.counts[work.id] = list.length;

    renderGuestbookList(list);
    updateGuestbookBadge(work.id);
    audio.playGentleChime(587.33);

    guestbookTextInput.value = "";
    if (guestbookCharTip) guestbookCharTip.textContent = "0 / 200";
    guestbookSubmitBtn.disabled = false;
    guestbookSubmitBtn.textContent = "留下寄语";
  });

  // D-Pad press-and-hold walking
  document.querySelectorAll("[data-dpad]").forEach((btn) => {
    const dir = btn.dataset.dpad;
    const onDown = (e) => { e.preventDefault(); hideEntryWalkHint(); gallery3d.setDpad(dir, true); };
    const onUp = () => gallery3d.setDpad(dir, false);
    btn.addEventListener("pointerdown", onDown);
    btn.addEventListener("pointerup", onUp);
    btn.addEventListener("pointerleave", onUp);
    btn.addEventListener("pointercancel", onUp);
  });

  // AR Gyroscope (removed from UI)
  gyroBtn?.addEventListener("click", async () => {
    const active = await gallery3d.toggleGyroscope();
    gyroBtn.classList.toggle("is-active", active);
    if (gyroLabel) gyroLabel.textContent = active ? "AR 开启中" : "AR 视角";
  });

  // Overview filters
  $("mediumFilters").querySelectorAll("[data-medium]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mediumFilter = btn.dataset.medium;
      $("mediumFilters").querySelectorAll("[data-medium]").forEach((b) => b.classList.toggle("is-active", b === btn));
      renderOverviewGrid();
    });
  });

  // AI Drawer (removed from UI; keep safe guards)
  $("openAiBtn")?.addEventListener("click", openAiDrawer);
  $("closeAiBtn")?.addEventListener("click", closeAiDrawer);
  aiBackdrop?.addEventListener("click", closeAiDrawer);
  $("moodChips")?.querySelectorAll(".mood-chip").forEach((c) => {
    c.addEventListener("click", () => handleAiQuery(c.dataset.mood));
  });
  aiChatForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    handleAiQuery(aiChatInput.value);
    aiChatInput.value = "";
  });

  // WeChat & Ticket Modals
  $("openWechatBtn").addEventListener("click", openWechatModal);
  $("closeWechatBtn").addEventListener("click", closeWechatModal);
  wechatModal.addEventListener("click", (e) => { if (e.target === wechatModal) closeWechatModal(); });
  $("copyCodeBtn").addEventListener("click", () => {
    navigator.clipboard?.writeText("ASVA她声共振").catch(() => {});
    $("copyCodeBtn").textContent = "已复制暗号：ASVA她声共振 ✓";
    setTimeout(() => { $("copyCodeBtn").textContent = "一键复制入群暗号：ASVA她声共振"; }, 2200);
  });

  $("openTicketBtn").addEventListener("click", () => {
    ticketModal.classList.add("is-open");
    drawResonanceTicket();
  });
  $("closeTicketBtn").addEventListener("click", () => ticketModal.classList.remove("is-open"));
  ticketModal.addEventListener("click", (e) => { if (e.target === ticketModal) ticketModal.classList.remove("is-open"); });
  $("refreshTicketBtn").addEventListener("click", drawResonanceTicket);
  $("downloadTicketBtn").addEventListener("click", () => {
    const a = document.createElement("a");
    a.download = `ASVA-共振藏票-NO${DATA.artworks[state.activeIndex].id}.png`;
    a.href = ticketCanvas.toDataURL("image/png");
    a.click();
  });

  const closeLightbox = () => lightbox.classList.remove("is-open");
  $("lbCloseBtn")?.addEventListener("click", closeLightbox);
  lbImg.addEventListener("click", closeLightbox);
  lightbox.querySelector(".lightbox-stage")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeLightbox();
  });
  $("lbZoomIn").addEventListener("click", () => updateLbZoom(0.3));
  $("lbZoomOut").addEventListener("click", () => updateLbZoom(-0.3));

  // Boot
  initVoiceWaveBars();
  buildActNav();
  initWechatQr();
  loadGuestbookCounts();
})();
