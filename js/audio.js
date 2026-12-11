'use strict';
// All sound is synthesised with the Web Audio API: no audio files to load.

// The loudness of effects and of music at the default volume.
const VOLUME_DEFAULT = 0.7;
const SFX_GAIN = 0.6;
const MUSIC_GAIN = 0.22;

const Sound = {
  ctx: null,
  master: null,
  sfxGain: null,
  musicGain: null,
  enabled: true,
  musicOn: true,
  // Volumes from the Settings sliders, 0 (off) to 1. VOLUME_DEFAULT is the
  // game's original loudness, so 1 is a little louder than it used to be.
  sfxLevel: 0.7,
  musicLevel: 0.7,
  musicTimer: null,
  musicStep: 0,

  // Must be called from a user gesture (browsers block audio until then).
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.loudness(this.sfxLevel, SFX_GAIN);
      this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.0;
      // A feedback delay gives the music a dreamy, cavernous tail.
      const delay = this.ctx.createDelay(1.5);
      delay.delayTime.value = 0.42;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.38;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2200;
      this.musicGain.connect(this.master);
      this.musicGain.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(this.master);
      this.updateMusic();
    }
    // Every tap checks: iOS can leave audio 'interrupted' (a call, Siri,
    // another app's sound) and only resumes it from a tap.
    this.wake();
  },

  wake() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  },

  // Called when the page is hidden or shown (switching apps, locking the
  // phone, minimising the browser): suspend all audio so music stops, then
  // pick up again on return.
  setHidden(hidden) {
    if (!this.ctx) return;
    if (hidden) {
      if (this.ctx.state === 'running') this.ctx.suspend();
    } else {
      this.wake();
    }
  },

  // Ears hear loudness roughly as the square of the slider, so the curve is squared.
  loudness: (v, full) => full * (v / VOLUME_DEFAULT) ** 2,

  setVolume(kind, v) {
    if (kind === 'music') {
      this.musicLevel = v;
      this.musicOn = v > 0;
      this.updateMusic();
    } else {
      this.sfxLevel = v;
      this.enabled = v > 0;
      if (this.ctx) this.sfxGain.gain.setTargetAtTime(this.loudness(v, SFX_GAIN), this.ctx.currentTime, 0.03);
    }
  },

  tone({ freq = 440, type = 'sine', dur = 0.15, vol = 0.3, attack = 0.005, slide = 0, delay = 0, dest }) {
    if (!this.ctx || (!this.enabled && !dest)) return; // music (dest) plays even with effects off
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest || this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  },

  noise({ dur = 0.2, vol = 0.2, freq = 1200, q = 1, delay = 0, type = 'bandpass' }) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime + delay;
    // Noise buffers are generated once per duration and reused.
    this.noiseCache ??= new Map();
    let buf = this.noiseCache.get(dur);
    if (!buf) {
      const len = Math.floor(this.ctx.sampleRate * dur);
      buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      this.noiseCache.set(dur, buf);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    src.start(t);
  },

  // ---- Effects ----
  shoot() { this.noise({ dur: 0.18, vol: 0.25, freq: 900, q: 0.8 }); this.tone({ freq: 520, slide: 1.8, dur: 0.12, vol: 0.08, type: 'triangle' }); },
  bounce() { this.tone({ freq: 900, dur: 0.05, vol: 0.06, type: 'square' }); },
  land() { this.tone({ freq: 220, slide: 0.6, dur: 0.1, vol: 0.15, type: 'sine' }); },
  pop(i = 0, combo = 0) {
    const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const semi = scale[Math.min(scale.length - 1, i)] + Math.min(12, combo * 2);
    const f = 523.25 * Math.pow(2, semi / 12);
    this.tone({ freq: f, dur: 0.12, vol: 0.18, type: 'sine', slide: 1.5 });
    this.tone({ freq: f * 2, dur: 0.08, vol: 0.05, type: 'triangle' });
  },
  drop(i = 0) { this.tone({ freq: 1200 - Math.min(i, 20) * 30, slide: 0.5, dur: 0.25, vol: 0.06, type: 'sine', delay: i * 0.025 }); },
  chime(n = 0) {
    const notes = [659.25, 783.99, 987.77, 1174.66, 1318.5];
    this.tone({ freq: notes[n % notes.length], dur: 0.6, vol: 0.14, type: 'sine' });
    this.tone({ freq: notes[n % notes.length] * 2, dur: 0.4, vol: 0.04, type: 'sine' });
  },
  star(i) { this.tone({ freq: [784, 988, 1318][i] || 1318, dur: 0.5, vol: 0.2, type: 'triangle' }); this.tone({ freq: ([784, 988, 1318][i] || 1318) * 1.5, dur: 0.6, vol: 0.06, delay: 0.05 }); },
  click() { this.tone({ freq: 660, dur: 0.05, vol: 0.08, type: 'triangle' }); },
  swap() { this.tone({ freq: 400, slide: 1.6, dur: 0.1, vol: 0.1, type: 'sine' }); },
  powerup() { [0, 4, 7, 12].forEach((s, i) => this.tone({ freq: 440 * Math.pow(2, s / 12), dur: 0.25, vol: 0.12, type: 'triangle', delay: i * 0.06 })); },
  boom() { this.noise({ dur: 0.6, vol: 0.5, freq: 200, q: 0.5, type: 'lowpass' }); this.tone({ freq: 120, slide: 0.3, dur: 0.5, vol: 0.3 }); },
  comet() { this.noise({ dur: 0.8, vol: 0.3, freq: 2000, q: 0.4 }); this.tone({ freq: 300, slide: 4, dur: 0.6, vol: 0.1, type: 'sawtooth' }); },
  spirit() { [0, 5, 9, 12].forEach((s, i) => this.tone({ freq: 660 * Math.pow(2, s / 12), dur: 0.3, vol: 0.09, type: 'sine', delay: i * 0.07 })); },
  praise() { [0, 4, 7, 11, 14].forEach((s, i) => this.tone({ freq: 392 * Math.pow(2, s / 12), dur: 0.35, vol: 0.1, type: 'triangle', delay: i * 0.05 })); },
  descend() { this.tone({ freq: 110, slide: 0.7, dur: 0.6, vol: 0.25, type: 'sawtooth' }); this.noise({ dur: 0.5, vol: 0.15, freq: 300, type: 'lowpass' }); },
  win() {
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone({ freq: 392 * Math.pow(2, s / 12), dur: 0.5, vol: 0.13, type: 'triangle', delay: i * 0.09 }));
  },
  lose() { [0, -3, -7, -12].forEach((s, i) => this.tone({ freq: 330 * Math.pow(2, s / 12), dur: 0.6, vol: 0.12, type: 'sine', delay: i * 0.22 })); },
  coin(i = 0) { this.tone({ freq: 1568, dur: 0.08, vol: 0.07, type: 'square', delay: i * 0.04 }); this.tone({ freq: 2093, dur: 0.12, vol: 0.06, type: 'square', delay: i * 0.04 + 0.05 }); },
  flip() { this.noise({ dur: 0.15, vol: 0.2, freq: 3000, q: 1 }); },
  // Two low thumps: the sky is about to reach the launcher.
  heartbeat() {
    this.tone({ freq: 70, slide: 0.6, dur: 0.16, vol: 0.32, type: 'sine' });
    this.tone({ freq: 62, slide: 0.6, dur: 0.18, vol: 0.24, type: 'sine', delay: 0.2 });
  },
  // A rising sparkle for earning a star mid-level (n = 2 or 3).
  starEarned(n) { [0, 4, 7].forEach((s, i) => this.tone({ freq: (n === 3 ? 880 : 660) * Math.pow(2, s / 12), dur: 0.3, vol: 0.1, type: 'triangle', delay: i * 0.05 })); },

  // ---- Music: a slow, slightly eerie music-box loop in A minor. ----
  // Beats are queued up to a second ahead on the audio clock, so a busy main
  // thread (the level bot, a slow frame) can't make the music stumble the
  // way a timer firing each note late would.
  BEAT: 0.3, // seconds per step
  AHEAD: 1, // seconds of music queued in advance
  nextBeat: 0,

  updateMusic() {
    if (!this.ctx) return;
    const want = this.musicOn;
    this.musicGain.gain.setTargetAtTime(want ? this.loudness(this.musicLevel, MUSIC_GAIN) : 0, this.ctx.currentTime, 0.5);
    if (want && !this.musicTimer) {
      this.nextBeat = 0;
      this.musicTimer = setInterval(() => this.musicTick(), 250);
      this.musicTick();
    } else if (!want && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  },

  musicTick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.nextBeat < now) this.nextBeat = now + 0.05; // starting, or back after a long stall
    while (this.nextBeat < now + this.AHEAD) {
      this.musicBeat(this.nextBeat - now);
      this.nextBeat += this.BEAT;
    }
  },

  // One step of the loop, starting `delay` seconds from now.
  musicBeat(delay) {
    // Chord roots: Am, F, C, E (with a spooky major-third E for tension).
    const chords = [[57, 60, 64, 69], [53, 57, 60, 65], [48, 55, 60, 64], [52, 56, 59, 64]];
    const step = this.musicStep++;
    const chord = chords[Math.floor(step / 16) % chords.length];
    const midi = n => 440 * Math.pow(2, (n - 69) / 12);
    const pattern = [0, 2, 1, 3, 2, 1, 3, 2];
    const dest = this.musicGain;
    if (step % 2 === 0) {
      const note = chord[pattern[(step / 2) % pattern.length]] + 12;
      this.tone({ freq: midi(note), dur: 1.2, vol: 0.12, type: 'sine', attack: 0.01, delay, dest });
      this.tone({ freq: midi(note) * 3, dur: 0.4, vol: 0.015, type: 'sine', delay, dest });
    }
    if (step % 16 === 0) {
      this.tone({ freq: midi(chord[0] - 12), dur: 4.6, vol: 0.09, type: 'triangle', attack: 0.8, delay, dest });
      this.tone({ freq: midi(chord[2] - 12), dur: 4.6, vol: 0.05, type: 'sine', attack: 1.2, delay, dest });
    }
  },
};

const Haptics = {
  enabled: true,
  buzz(ms) { if (this.enabled && navigator.vibrate) navigator.vibrate(ms); },
};
