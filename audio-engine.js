/**
 * ASVA 活泉 · 东方诗意音频引擎
 * 1. 整体背景轻音乐：优先加载 audio/bgm.mp3；未提供时自动启用 Web Audio API 东方五声轻音乐合成器（昼夜调式自适应）
 * 2. 单幅作品语音说明：优先加载 audio/voice-{id}.mp3；未提供时自动启用温柔中文语音伴读试听（Web Speech API + 丝绸声波进度）
 * 3. 语音播放时背景音乐自动柔和压低（Auto-Ducking），结束后平滑恢复
 */

class AsvaAudioEngine {
  constructor(config = {}) {
    this.bgmUrl = config.bgmUrl || "audio/bgm.mp3";
    this.enableCustomBgm = Boolean(config.enableCustomBgm);
    this.enableCustomVoice = Boolean(config.enableCustomVoice);
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.isBgmPlaying = false;
    this.isDucked = false;
    this.theme = "day"; // "day" | "twilight"

    // Custom BGM audio element (if user adds audio/bgm.mp3 later)
    this.customBgmEl = null;
    this.hasCustomBgm = false;
    this.bgmChecked = false;

    // Generative Oriental Pentatonic BGM state
    this.noteTimer = null;
    this.padOscs = [];
    this.stepIndex = 0;

    // Voice Guide state
    this.voiceEl = null;
    this.isVoicePlaying = false;
    this.currentVoiceId = null;
    this.voiceMode = "idle"; // "file" | "tts" | "sim" | "idle"
    this.simTimer = null;
    this.simElapsed = 0;
    this.simDuration = 28;
    this.onVoiceStateChange = null;
    this.onVoiceProgress = null;
    this.onBgmStateChange = null;
  }

  async checkCustomBgm() {
    if (!this.enableCustomBgm) return false;
    if (this.bgmChecked) return this.hasCustomBgm;
    this.bgmChecked = true;
    try {
      const res = await fetch(this.bgmUrl, { method: "HEAD" });
      this.hasCustomBgm = res.ok && (res.headers.get("content-type") || "").includes("audio");
    } catch {
      this.hasCustomBgm = false;
    }
    return this.hasCustomBgm;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.0001;
      this.bgmGain.connect(this.masterGain);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  setTheme(theme) {
    this.theme = theme === "twilight" ? "twilight" : "day";
    if (this.isBgmPlaying && !this.hasCustomBgm && this.ctx) {
      this._refreshPadHarmonics();
    }
  }

  async startBgm() {
    this.ensureContext();
    await this.checkCustomBgm();

    if (this.isBgmPlaying) return;
    this.isBgmPlaying = true;

    if (this.hasCustomBgm) {
      if (!this.customBgmEl) {
        this.customBgmEl = new Audio(this.bgmUrl);
        this.customBgmEl.loop = true;
        this.customBgmEl.volume = this.isDucked ? 0.14 : 0.42;
      }
      this.customBgmEl.play().catch(() => {});
    } else {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(Math.max(this.bgmGain.gain.value, 0.0001), now);
      this.bgmGain.gain.exponentialRampToValueAtTime(this.isDucked ? 0.16 : 0.55, now + 1.8);
      this._startWarmPad();
      this._scheduleNextNote();
    }

    if (this.onBgmStateChange) this.onBgmStateChange(true);
  }

  stopBgm() {
    if (!this.isBgmPlaying) return;
    this.isBgmPlaying = false;

    if (this.hasCustomBgm && this.customBgmEl) {
      this.customBgmEl.pause();
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(Math.max(this.bgmGain.gain.value, 0.0001), now);
      this.bgmGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
      clearTimeout(this.noteTimer);
      this.noteTimer = null;
      setTimeout(() => {
        if (!this.isBgmPlaying) this._stopWarmPad();
      }, 850);
    }

    if (this.onBgmStateChange) this.onBgmStateChange(false);
  }

  toggleBgm() {
    if (this.isBgmPlaying) {
      this.stopBgm();
    } else {
      this.startBgm();
    }
    return this.isBgmPlaying;
  }

  _duckBgm(shouldDuck) {
    this.isDucked = shouldDuck;
    if (!this.isBgmPlaying) return;

    if (this.hasCustomBgm && this.customBgmEl) {
      this.customBgmEl.volume = shouldDuck ? 0.12 : 0.42;
    } else if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(Math.max(this.bgmGain.gain.value, 0.0001), now);
      this.bgmGain.gain.exponentialRampToValueAtTime(shouldDuck ? 0.14 : 0.55, now + 0.65);
    }
  }

  _startWarmPad() {
    this._stopWarmPad();
    if (!this.ctx) return;

    // Gentle Oriental drone / silk string pad
    const freqs = this.theme === "twilight" ? [146.83, 220.0, 293.66] : [174.61, 261.63, 329.63];
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    filter.Q.value = 0.7;

    const padGain = this.ctx.createGain();
    padGain.gain.value = 0.06;

    // Slow breathing LFO
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 0.025;
    lfo.connect(lfoGain);
    lfoGain.connect(padGain.gain);
    lfo.start();

    filter.connect(padGain);
    padGain.connect(this.bgmGain);

    const oscs = freqs.map((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.value = f;
      osc.connect(filter);
      osc.start();
      return osc;
    });

    this.padOscs = [...oscs, lfo];
  }

  _refreshPadHarmonics() {
    if (!this.isBgmPlaying) return;
    this._startWarmPad();
  }

  _stopWarmPad() {
    this.padOscs.forEach((o) => {
      try { o.stop(); o.disconnect(); } catch {}
    });
    this.padOscs = [];
  }

  _scheduleNextNote() {
    if (!this.isBgmPlaying || !this.ctx) return;

    // Pentatonic scales:
    // Day Rice-Paper: F-major / C-major pentatonic airy guzheng-piano feel
    // Soft Twilight: D-minor / A-minor poetic evening pentatonic
    const dayScale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99];
    const twilightScale = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
    const scale = this.theme === "twilight" ? twilightScale : dayScale;

    // Poetic non-repetitive melodic contour
    const pattern = [0, 2, 4, 5, 4, 3, 2, 5, 6, 4, 2, 1, 3, 5, 7, 4];
    const idx = pattern[this.stepIndex % pattern.length];
    const jitter = Math.random() > 0.72 ? 1 : 0;
    const freq = scale[Math.min(idx + jitter, scale.length - 1)];

    this._playSoftPluck(freq, 0.095);

    // Occasional gentle harmonic overtone (like distant guzheng / piano bell)
    if (this.stepIndex % 4 === 0) {
      setTimeout(() => {
        if (this.isBgmPlaying) this._playSoftPluck(freq * 1.5, 0.035);
      }, 420);
    }

    this.stepIndex++;
    const nextInterval = 1900 + Math.random() * 1700; // unhurried, meditative pacing
    this.noteTimer = setTimeout(() => this._scheduleNextNote(), nextInterval);
  }

  _playSoftPluck(freq, peakGain = 0.09) {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);

    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, now);

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.14;

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(380, now + 3.2);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.09);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);

    osc.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(this.bgmGain);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 4.0);
    osc2.stop(now + 4.0);
  }

  // Subtle chime when entering a new artwork or resonating
  playGentleChime(pitch = 523.25) {
    try {
      this.ensureContext();
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(pitch, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.055, now + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      osc.connect(env);
      env.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.7);
    } catch {}
  }

  // ========== Per-Artwork Voice Guide (语音说明) ==========
  async playVoiceGuide(artwork) {
    // If clicking the same artwork while playing, toggle pause/stop
    if (this.isVoicePlaying && this.currentVoiceId === artwork.id) {
      this.stopVoiceGuide();
      return { playing: false, mode: "idle" };
    }

    this.stopVoiceGuide();
    this.ensureContext();
    this.currentVoiceId = artwork.id;
    this.isVoicePlaying = true;
    this._duckBgm(true);

    // 1. Check if user uploaded a real voice recording at artwork.voiceUrl (e.g. audio/voice-01.mp3)
    let hasFile = false;
    if (this.enableCustomVoice && artwork.voiceUrl) {
      try {
        const res = await fetch(artwork.voiceUrl, { method: "HEAD" });
        hasFile = res.ok && (res.headers.get("content-type") || "").includes("audio");
      } catch {
        hasFile = false;
      }
    }

    if (hasFile) {
      this.voiceMode = "file";
      this.voiceEl = new Audio(artwork.voiceUrl);
      this.voiceEl.addEventListener("timeupdate", () => {
        if (this.onVoiceProgress && this.voiceEl.duration) {
          this.onVoiceProgress(
            this.voiceEl.currentTime / this.voiceEl.duration,
            this.voiceEl.currentTime,
            this.voiceEl.duration
          );
        }
      });
      this.voiceEl.addEventListener("ended", () => this.stopVoiceGuide());
      this.voiceEl.play().catch(() => this.stopVoiceGuide());
      if (this.onVoiceStateChange) this.onVoiceStateChange(true, "file", artwork.id);
      return { playing: true, mode: "file" };
    }

    // 2. Graceful poetic TTS preview via Web Speech API (if available) + timed progress
    const cleanText = `${artwork.title}，作者${artwork.artist}。${artwork.statement.replace(/\n+/g, "，")}`;
    const estDuration = Math.max(12, Math.min(60, Math.round(cleanText.length * 0.24)));
    this.simDuration = estDuration;
    this.simElapsed = 0;

    let ttsStarted = false;
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(cleanText);
        utter.lang = "zh-CN";
        utter.rate = 0.88;
        utter.pitch = 1.02;
        const voices = window.speechSynthesis.getVoices() || [];
        const zhFemale = voices.find(
          (v) => /zh|cmn/i.test(v.lang) && /female|xiaoxiao|ting-ting|meijia|yaoyao|huihui|sin-ji|siri/i.test(v.name)
        ) || voices.find((v) => /zh|cmn/i.test(v.lang));
        if (zhFemale) utter.voice = zhFemale;

        utter.onend = () => {
          if (this.currentVoiceId === artwork.id) this.stopVoiceGuide();
        };
        utter.onerror = () => {
          // Keep timed gentle preview running if browser lacks local TTS voices
        };
        window.speechSynthesis.speak(utter);
        ttsStarted = true;
      } catch {
        ttsStarted = false;
      }
    }

    this.voiceMode = ttsStarted ? "tts" : "sim";
    this.playGentleChime(587.33);

    this.simTimer = setInterval(() => {
      this.simElapsed += 0.2;
      const pct = Math.min(1, this.simElapsed / this.simDuration);
      if (this.onVoiceProgress) {
        this.onVoiceProgress(pct, this.simElapsed, this.simDuration);
      }
      if (pct >= 1) {
        this.stopVoiceGuide();
      }
    }, 200);

    if (this.onVoiceStateChange) this.onVoiceStateChange(true, this.voiceMode, artwork.id);
    return { playing: true, mode: this.voiceMode };
  }

  stopVoiceGuide() {
    if (this.voiceEl) {
      try {
        this.voiceEl.pause();
        this.voiceEl.currentTime = 0;
      } catch {}
      this.voiceEl = null;
    }
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
    const prevId = this.currentVoiceId;
    this.isVoicePlaying = false;
    this.currentVoiceId = null;
    this.voiceMode = "idle";
    this._duckBgm(false);

    if (this.onVoiceProgress) this.onVoiceProgress(0, 0, this.simDuration);
    if (this.onVoiceStateChange) this.onVoiceStateChange(false, "idle", prevId);
  }
}

window.AsvaAudioEngine = AsvaAudioEngine;
