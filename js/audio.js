// Tiny procedural audio engine. No audio downloads, no external libraries.
// Every sound is synthesised with WebAudio oscillators and filtered noise.

export class AudioEngine {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.noiseBuffer = null;
    this.musicTimer = null;
    this.nextStepTime = 0;
    this.step = 0;
    this.lastShot = 0;
    this.intensity = false;
  }

  get settings() {
    return this.getSettings?.() ?? { sfx: true, music: true, muted: false, gunVolume: 0.75, hitVolume: 0.85, musicVolume: 0.3 };
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.master);

      this.noiseBuffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.4, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i += 1) {
        const white = Math.random() * 2 - 1;
        last = last * 0.35 + white * 0.65;
        data[i] = last;
      }
      this.applySettings();
      this.startMusic();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch {
      this.ctx = null;
    }
  }

  applySettings() {
    if (!this.ctx) return;
    const s = this.settings;
    const masterVol = s.muted ? 0 : 1;
    this.master.gain.setTargetAtTime(masterVol * 0.9, this.ctx.currentTime, 0.03);
    this.sfxGain.gain.setTargetAtTime(s.sfx ? 1 : 0, this.ctx.currentTime, 0.02);
    this.musicGain.gain.setTargetAtTime(s.music ? Math.max(0, Math.min(1, s.musicVolume)) * 0.62 : 0, this.ctx.currentTime, 0.04);
  }

  setIntensity(value) {
    this.intensity = Boolean(value);
  }

  _tone({ freq = 440, to = null, dur = 0.12, type = 'sine', vol = 0.1, delay = 0, attack = 0.004, dest = null }) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(dest || this.sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _noise({ dur = 0.08, vol = 0.08, filter = 'highpass', freq = 900, q = 0.7, delay = 0, dest = null }) {
    if (!this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.setValueAtTime(freq, t);
    f.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(gain);
    gain.connect(dest || this.sfxGain);
    src.start(t);
    src.stop(t + dur + 0.03);
  }

  play(name, options = {}) {
    if (!this.ctx) return;
    const s = this.settings;
    if (s.muted || !s.sfx) return;
    const hit = Math.max(0.05, Math.min(1.3, s.hitVolume ?? 0.85));
    const gun = Math.max(0.05, Math.min(1.3, s.gunVolume ?? 0.75));
    switch (name) {
      case 'click':
        this._tone({ freq: 620, to: 780, dur: 0.045, type: 'triangle', vol: 0.06 });
        break;
      case 'back':
        this._tone({ freq: 500, to: 340, dur: 0.06, type: 'triangle', vol: 0.05 });
        break;
      case 'shoot': {
        const now = this.ctx.currentTime;
        if (now - this.lastShot < 0.035) return;
        this.lastShot = now;
        this._tone({ freq: 190, to: 62, dur: 0.075, type: 'square', vol: 0.032 * gun });
        this._noise({ dur: 0.035, vol: 0.028 * gun, filter: 'highpass', freq: 1700 });
        break;
      }
      case 'rail':
        this._tone({ freq: 980, to: 130, dur: 0.18, type: 'sawtooth', vol: 0.05 * gun });
        this._noise({ dur: 0.11, vol: 0.035 * gun, filter: 'bandpass', freq: 1900, q: 1.1 });
        break;
      case 'hit':
        this._noise({ dur: 0.045, vol: 0.035 * hit, filter: 'bandpass', freq: 1250 + Math.random() * 500, q: 1.2 });
        break;
      case 'kill':
        this._tone({ freq: 420, to: 95, dur: 0.09, type: 'triangle', vol: 0.055 * hit });
        this._noise({ dur: 0.06, vol: 0.03 * hit, filter: 'lowpass', freq: 1800 });
        break;
      case 'elite':
        this._tone({ freq: 180, to: 45, dur: 0.34, type: 'sawtooth', vol: 0.1 * hit });
        this._noise({ dur: 0.25, vol: 0.08 * hit, filter: 'lowpass', freq: 520 });
        break;
      case 'gate':
        [520, 660, 880].forEach((f, i) => this._tone({ freq: f, dur: 0.1, type: 'triangle', vol: 0.055, delay: i * 0.055 }));
        break;
      case 'reverse':
        [760, 1010, 1320].forEach((f, i) => this._tone({ freq: f, dur: 0.1, type: 'square', vol: 0.035, delay: i * 0.04 }));
        break;
      case 'bad':
        this._tone({ freq: 260, to: 115, dur: 0.2, type: 'sawtooth', vol: 0.06 });
        break;
      case 'hurt':
        this._tone({ freq: 150, to: 62, dur: 0.2, type: 'sawtooth', vol: 0.1 });
        this._noise({ dur: 0.1, vol: 0.06, filter: 'lowpass', freq: 500 });
        break;
      case 'armor':
        this._tone({ freq: 880, to: 550, dur: 0.16, type: 'triangle', vol: 0.07 });
        this._noise({ dur: 0.08, vol: 0.04, filter: 'highpass', freq: 2400 });
        break;
      case 'support':
        this._noise({ dur: 0.55, vol: 0.11 * hit, filter: 'bandpass', freq: 700, q: 0.6 });
        this._tone({ freq: 130, to: 45, dur: 0.55, type: 'sawtooth', vol: 0.08 * hit });
        this._tone({ freq: 900, to: 300, dur: 0.25, type: 'triangle', vol: 0.05 * hit, delay: 0.08 });
        break;
      case 'boss':
        this._tone({ freq: 95, to: 42, dur: 0.65, type: 'sawtooth', vol: 0.13 * hit });
        this._tone({ freq: 180, to: 90, dur: 0.45, type: 'square', vol: 0.035 * hit, delay: 0.1 });
        break;
      case 'bossdown':
        this._noise({ dur: 0.7, vol: 0.15 * hit, filter: 'lowpass', freq: 1000 });
        [440, 554, 660, 880, 1108].forEach((f, i) => this._tone({ freq: f, dur: 0.22, type: 'triangle', vol: 0.055 * hit, delay: i * 0.07 }));
        break;
      case 'card':
        [660, 880, 1175].forEach((f, i) => this._tone({ freq: f, dur: 0.13, type: 'triangle', vol: 0.05, delay: i * 0.055 }));
        break;
      case 'pick':
        this._tone({ freq: 720, to: 1080, dur: 0.08, type: 'sine', vol: 0.05 });
        break;
      case 'warn':
        this._tone({ freq: 600, to: 600, dur: 0.1, type: 'square', vol: 0.035 });
        this._tone({ freq: 600, to: 600, dur: 0.1, type: 'square', vol: 0.035, delay: 0.14 });
        break;
      case 'zone':
        [330, 440, 554, 660].forEach((f, i) => this._tone({ freq: f, dur: 0.2, type: 'triangle', vol: 0.055, delay: i * 0.08 }));
        break;
      case 'overdrive':
        this._tone({ freq: 330, to: 1320, dur: 0.3, type: 'sawtooth', vol: 0.045 });
        break;
      case 'chest':
        [523, 659, 784, 1046].forEach((f, i) => this._tone({ freq: f, dur: 0.18, type: 'triangle', vol: 0.055, delay: i * 0.07 }));
        break;
      default:
        break;
    }
  }

  testMusic() {
    this.unlock();
    if (!this.ctx) return;
    const was = this.settings.music;
    this._tone({ freq: 220, to: 440, dur: 0.25, type: 'triangle', vol: 0.09 });
    this._tone({ freq: 330, to: 660, dur: 0.3, type: 'triangle', vol: 0.07, delay: 0.13 });
    if (!was) this._tone({ freq: 440, dur: 0.12, type: 'sine', vol: 0.05, delay: 0.35 });
  }

  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.nextStepTime = this.ctx.currentTime + 0.08;
    this.step = 0;
    this.musicTimer = window.setInterval(() => this._scheduleMusic(), 70);
  }

  _scheduleMusic() {
    if (!this.ctx) return;
    const stepDur = 60 / 112 / 4;
    while (this.nextStepTime < this.ctx.currentTime + 0.2) {
      this._musicStep(this.step, this.nextStepTime);
      this.nextStepTime += stepDur;
      this.step = (this.step + 1) % 32;
    }
  }

  _musicStep(step, time) {
    const s = this.settings;
    if (s.muted || !s.music || this.musicGain.gain.value < 0.001) return;
    const dest = this.musicGain;
    const bassPattern = [55, 55, 65.4, 55, 49, 49, 58.3, 58.3];
    const arpA = [220, 261.6, 329.6, 392, 329.6, 261.6, 293.7, 329.6];
    const arpB = [220, 261.6, 329.6, 440, 392, 329.6, 293.7, 261.6];
    const beat = step % 16;
    const bar = Math.floor(step / 16);
    if (beat % 2 === 0) {
      const note = bassPattern[(Math.floor(beat / 2) + bar * 3) % bassPattern.length];
      this._tone({ freq: note, dur: 0.21, type: 'sawtooth', vol: 0.055, dest, attack: 0.01 });
      if (this.intensity) this._tone({ freq: note * 2, dur: 0.13, type: 'square', vol: 0.022, dest, delay: 0.07 });
    }
    if (beat % 2 === 1 || this.intensity) {
      const arp = bar ? arpB : arpA;
      const note = arp[(beat + bar * 2) % arp.length];
      this._tone({ freq: note, dur: 0.095, type: 'triangle', vol: this.intensity ? 0.038 : 0.03, dest });
    }
    if (beat % 4 === 0) this._noise({ dur: 0.11, vol: 0.05, filter: 'lowpass', freq: 170, dest });
    if (beat === 4 || beat === 12) this._noise({ dur: 0.08, vol: 0.035, filter: 'bandpass', freq: 1900, q: 0.8, dest });
    if (beat % 2 === 0) this._noise({ dur: 0.035, vol: 0.012, filter: 'highpass', freq: 5200, dest });
    if (this.intensity && beat % 8 === 7) this._tone({ freq: 660, to: 1320, dur: 0.16, type: 'sawtooth', vol: 0.022, dest });
  }
}
