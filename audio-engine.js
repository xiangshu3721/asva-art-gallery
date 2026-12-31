/**
 * ASVA 活泉 · 舒缓钢琴轻音乐 & 语音导览引擎
 * 1. 彻底去除持续低频铺底音（零嗡嗡声），采用清透柔和的「柔音钢琴（Felt Piano）+ 展厅微混响」
 *    演奏真实舒缓的东方五声 / 治愈系分解和弦旋律（日间清亮温柔 / 暮色静谧诗意）
 * 2. 仍支持后续放入 audio/bgm.mp3 与 audio/voice-01.mp3 ~ voice-22.mp3 无缝替换
 * 3. 播放语音说明时，轻音乐自动柔和压低音量（Auto-Ducking），结束后平滑恢复
 */

class AsvaAudioEngine {
  constructor(config = {}) {
    this.bgmUrl = config.bgmUrl || "audio/bgm.mp3";
    this.enableCustomBgm = Boolean(config.enableCustomBgm);
    this.enableCustomVoice = Boolean(config.enableCustomVoice);

    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.reverbSend = null;

    this.isBgmPlaying = false;
    this.isDucked = false;
    this.theme = "day"; // "day" | "twilight"

    // Custom BGM audio element
    this.customBgmEl = null;
    this.hasCustomBgm = false;
    this.bgmChecked = false;

    // iOS Silent-Switch Bypass: HTML5 <audio> playback channel keeper
    // (iOS Web Audio defaults to Ambient session and gets muted by physical silent switch;
    //  setting audioSession="playback" + playing a silent <audio> flips iOS to Playback session!)
    this.iosPlaybackKeeper = null;

    // Felt-Piano Sequencer State
    this.seqTimer = null;
    this.barIndex = 0;
    this.beatIndex = 0;

    // Voice Guide State
    this.voiceEl = null;
    this.isVoicePlaying = false;
    this.currentVoiceId = null;
    this.voiceMode = "idle";
    this.simTimer = null;
    this.simElapsed = 0;
    this.simDuration = 28;
    this.onVoiceStateChange = null;
    this.onVoiceProgress = null;
    this.onBgmStateChange = null;

    // Dedicated Artwork Song State (单幅画作专属乐曲)
    this.songEl = null;
    this.isSongPlaying = false;
    this.currentSongWork = null;
    this.bgmWasPlayingBeforeSong = false;
    this.onSongStateChange = null;
    this.onSongProgress = null;
  }

  _activateIosPlaybackChannel() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch {}

    try {
      if (!this.iosPlaybackKeeper) {
        const el = document.createElement("audio");
        // Tiny valid silent WAV (~44 bytes) that flips iOS Safari/WeChat audio session to Playback
        el.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
        el.loop = true;
        el.setAttribute("playsinline", "");
        el.setAttribute("webkit-playsinline", "");
        el.volume = 0.01;
        this.iosPlaybackKeeper = el;
      }
      const p = this.iosPlaybackKeeper.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch {}
  }

  _pauseIosPlaybackChannel() {
    try {
      if (this.iosPlaybackKeeper && !this.iosPlaybackKeeper.paused) {
        this.iosPlaybackKeeper.pause();
      }
    } catch {}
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

      // Master bus with gentle high-pass (cuts muddy <160Hz hum completely!)
      const hp = this.ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 165;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

      hp.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.0001;
      this.bgmGain.connect(hp);

      // Soft airy gallery echo/reverb send (two delicate stereo-feel taps)
      this.reverbSend = this.ctx.createGain();
      this.reverbSend.gain.value = 0.32;

      const delay1 = this.ctx.createDelay(1.0);
      delay1.delayTime.value = 0.36;
      const delay2 = this.ctx.createDelay(1.0);
      delay2.delayTime.value = 0.62;

      const fb1 = this.ctx.createGain();
      fb1.gain.value = 0.28;
      const fb2 = this.ctx.createGain();
      fb2.gain.value = 0.22;

      const wetFilter = this.ctx.createBiquadFilter();
      wetFilter.type = "lowpass";
      wetFilter.frequency.value = 1650;

      this.reverbSend.connect(delay1);
      this.reverbSend.connect(delay2);
      delay1.connect(fb1);
      fb1.connect(delay2);
      delay2.connect(fb2);
      fb2.connect(wetFilter);
      delay1.connect(wetFilter);
      wetFilter.connect(this.bgmGain);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  setTheme(theme) {
    this.theme = theme === "twilight" ? "twilight" : "day";
  }

  async startBgm() {
    // Must run synchronously inside user gesture to bypass iPhone physical silent switch!
    this._activateIosPlaybackChannel();
    this.ensureContext();
    await this.checkCustomBgm();

    if (this.isBgmPlaying) return;
    this.isBgmPlaying = true;

    if (this.hasCustomBgm) {
      if (!this.customBgmEl) {
        this.customBgmEl = new Audio(this.bgmUrl);
        this.customBgmEl.loop = true;
        this.customBgmEl.volume = this.isDucked ? 0.14 : 0.4;
      }
      this.customBgmEl.play().catch(() => {});
    } else {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(Math.max(this.bgmGain.gain.value, 0.0001), now);
      this.bgmGain.gain.exponentialRampToValueAtTime(this.isDucked ? 0.16 : 0.68, now + 1.4);
      this._scheduleNextBeat();
    }

    if (this.onBgmStateChange) this.onBgmStateChange(true);
  }

  stopBgm() {
    if (!this.isBgmPlaying) return;
    this.isBgmPlaying = false;
    this._pauseIosPlaybackChannel();

    if (this.hasCustomBgm && this.customBgmEl) {
      this.customBgmEl.pause();
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(Math.max(this.bgmGain.gain.value, 0.0001), now);
      this.bgmGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
      clearTimeout(this.seqTimer);
      this.seqTimer = null;
    }

    if (this.onBgmStateChange) this.onBgmStateChange(false);
  }

  toggleBgm() {
    if (this.isBgmPlaying) this.stopBgm();
    else this.startBgm();
    return this.isBgmPlaying;
  }

  _duckBgm(shouldDuck) {
    this.isDucked = shouldDuck;
    if (!this.isBgmPlaying) return;

    if (this.hasCustomBgm && this.customBgmEl) {
      this.customBgmEl.volume = shouldDuck ? 0.12 : 0.4;
    } else if (this.ctx && this.bgmGain) {
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(Math.max(this.bgmGain.gain.value, 0.0001), now);
      this.bgmGain.gain.exponentialRampToValueAtTime(shouldDuck ? 0.15 : 0.68, now + 0.6);
    }
  }

  // Convert MIDI note number to Hz
  _midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /**
   * Play one clean, velvety Felt-Piano note (zero buzz, natural acoustic decay)
   */
  _playFeltPianoNote(midi, velocity = 0.09, decaySec = 2.6, delayOffset = 0) {
    if (!this.ctx || !this.bgmGain || !midi) return;
    const start = this.ctx.currentTime + delayOffset;
    const freq = this._midiToFreq(midi);

    // Pure fundamental + very soft 2nd harmonic (warm felt hammer tone)
    const osc1 = this.ctx.createOscillator();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, start);

    const osc2 = this.ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2, start);

    const h2Gain = this.ctx.createGain();
    h2Gain.gain.setValueAtTime(velocity * 0.16, start);
    h2Gain.gain.exponentialRampToValueAtTime(0.0001, start + decaySec * 0.45);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    // Soft felt hammer attack (22ms)
    env.gain.linearRampToValueAtTime(velocity, start + 0.022);
    // Natural piano exponential decay
    env.gain.exponentialRampToValueAtTime(velocity * 0.35, start + 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, start + decaySec);

    osc1.connect(env);
    osc2.connect(h2Gain);
    h2Gain.connect(env);

    env.connect(this.bgmGain);
    if (this.reverbSend) env.connect(this.reverbSend);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + decaySec + 0.08);
    osc2.stop(start + decaySec + 0.08);
  }

  /**
   * Lyrical 8-bar Felt-Piano Light Music Progression (64 BPM, 4 beats/bar)
   * Day Mode: Sunlit C-Major / F-Lydian Pentatonic Serenity
   * Twilight Mode: Tender A-Minor / D-Dorian Poetic Evening
   */
  _scheduleNextBeat() {
    if (!this.isBgmPlaying || !this.ctx) return;

    // Each bar has: left-hand broken chord [beat0, beat1, beat2, beat3] & right-hand melody [beat0..beat3]
    const dayProgression = [
      { lh: [60, 67, 72, 67], rh: [76, null, 79, null] }, // Cmaj7
      { lh: [57, 64, 69, 64], rh: [74, null, 72, null] }, // Am7
      { lh: [53, 60, 65, 69], rh: [76, 74, 72, null] },   // Fmaj7
      { lh: [55, 62, 67, 71], rh: [74, null, null, null] }, // G6 (gentle breath)
      { lh: [60, 67, 71, 67], rh: [79, null, 81, 79] },   // Cmaj7
      { lh: [57, 64, 69, 72], rh: [76, null, 74, null] }, // Am9
      { lh: [53, 60, 64, 69], rh: [72, 74, 76, null] },   // Fmaj7
      { lh: [55, 62, 67, 62], rh: [72, null, null, null] }  // Gsus -> resolve
    ];

    const twilightProgression = [
      { lh: [57, 64, 69, 64], rh: [76, null, 74, null] }, // Am9
      { lh: [53, 60, 65, 69], rh: [72, null, 76, null] }, // Fmaj7
      { lh: [60, 67, 71, 67], rh: [79, 76, 74, null] },   // Cmaj7
      { lh: [55, 62, 67, 64], rh: [74, null, null, null] }, // G6
      { lh: [57, 64, 67, 72], rh: [76, null, 79, 76] },   // Am7
      { lh: [53, 60, 64, 69], rh: [74, null, 72, null] }, // Fmaj7
      { lh: [50, 57, 62, 65], rh: [69, 72, 74, null] },   // Dm7
      { lh: [52, 59, 64, 59], rh: [72, null, null, null] }  // Em7
    ];

    const prog = this.theme === "twilight" ? twilightProgression : dayProgression;
    const bar = prog[this.barIndex % prog.length];
    const lhNote = bar.lh[this.beatIndex];
    const rhNote = bar.rh[this.beatIndex];

    // Gentle humanization (slight timing & velocity breath)
    const humanize = Math.random() * 0.03;

    if (lhNote) {
      const lhVel = this.beatIndex === 0 ? 0.068 : 0.048;
      this._playFeltPianoNote(lhNote, lhVel, 2.8, humanize);
    }

    if (rhNote) {
      const rhVel = 0.088 + Math.random() * 0.015;
      this._playFeltPianoNote(rhNote, rhVel, 3.2, humanize + 0.02);
    }

    this.beatIndex++;
    if (this.beatIndex >= 4) {
      this.beatIndex = 0;
      this.barIndex = (this.barIndex + 1) % prog.length;
    }

    // Unhurried, soothing ~64 BPM pacing with subtle rubato at phrase end
    const baseBeatMs = this.theme === "twilight" ? 1020 : 920;
    const phraseBreath = this.beatIndex === 0 ? 180 : 0;
    this.seqTimer = setTimeout(() => this._scheduleNextBeat(), baseBeatMs + phraseBreath);
  }

  // Delicate bell-like chime on gentle interactions
  playGentleChime(midi = 76) {
    try {
      this.ensureContext();
      this._playFeltPianoNote(midi > 120 ? 76 : midi, 0.075, 2.0, 0);
    } catch {}
  }

  // ========== Per-Artwork Voice Guide (语音说明) ==========
  async playVoiceGuide(artwork) {
    if (this.isVoicePlaying && this.currentVoiceId === artwork.id) {
      this.stopVoiceGuide();
      return { playing: false, mode: "idle" };
    }

    this.stopVoiceGuide();
    this.ensureContext();
    this.currentVoiceId = artwork.id;
    this.isVoicePlaying = true;
    this._duckBgm(true);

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
        window.speechSynthesis.speak(utter);
        ttsStarted = true;
      } catch {
        ttsStarted = false;
      }
    }

    this.voiceMode = ttsStarted ? "tts" : "sim";
    this.playGentleChime(79);

    this.simTimer = setInterval(() => {
      this.simElapsed += 0.2;
      const pct = Math.min(1, this.simElapsed / this.simDuration);
      if (this.onVoiceProgress) this.onVoiceProgress(pct, this.simElapsed, this.simDuration);
      if (pct >= 1) this.stopVoiceGuide();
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

  /**
   * Play / pause a dedicated song composed for a specific artwork (单幅画作专属乐曲)
   */
  toggleArtworkSong(work) {
    if (!work || !work.songUrl) return;
    this._activateIosPlaybackChannel();

    // If tapping the currently loaded song -> toggle pause/resume
    if (this.songEl && this.currentSongWork && this.currentSongWork.id === work.id) {
      if (this.isSongPlaying) {
        this.songEl.pause();
        this.isSongPlaying = false;
        if (this.onSongStateChange) this.onSongStateChange(false, work);
        if (this.bgmWasPlayingBeforeSong) this.startBgm();
      } else {
        this.bgmWasPlayingBeforeSong = this.isBgmPlaying;
        if (this.isBgmPlaying) this.stopBgm();
        this.songEl.play().catch(() => {});
        this.isSongPlaying = true;
        if (this.onSongStateChange) this.onSongStateChange(true, work);
      }
      return;
    }

    // Switching to a new song
    this.stopArtworkSong(false);
    this.bgmWasPlayingBeforeSong = this.isBgmPlaying;
    if (this.isBgmPlaying) this.stopBgm();

    const el = new Audio(work.songUrl);
    el.setAttribute("playsinline", "");
    el.setAttribute("webkit-playsinline", "");
    el.volume = 0.92;
    this.songEl = el;
    this.currentSongWork = work;
    this.isSongPlaying = true;

    el.addEventListener("timeupdate", () => {
      const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
      const pct = dur > 0 ? el.currentTime / dur : 0;
      if (this.onSongProgress) this.onSongProgress(pct, el.currentTime, dur, work);
    });
    el.addEventListener("ended", () => {
      this.stopArtworkSong(true);
    });
    el.play().catch(() => {});
    if (this.onSongStateChange) this.onSongStateChange(true, work);
  }

  stopArtworkSong(resumeBgm = true) {
    const prev = this.currentSongWork;
    if (this.songEl) {
      try {
        this.songEl.pause();
        this.songEl.currentTime = 0;
      } catch {}
      this.songEl = null;
    }
    this.isSongPlaying = false;
    this.currentSongWork = null;
    if (this.onSongProgress) this.onSongProgress(0, 0, 0, prev);
    if (this.onSongStateChange) this.onSongStateChange(false, null);
    if (resumeBgm && this.bgmWasPlayingBeforeSong) {
      this.bgmWasPlayingBeforeSong = false;
      this.startBgm();
    }
  }
}

window.AsvaAudioEngine = AsvaAudioEngine;
