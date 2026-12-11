// All sound is synthesised with WebAudio: effects, a trickle that follows
// how much liquid is moving, and a calm generative tune.

const PENTA = [0, 2, 4, 7, 9];
const CHORDS = [
  [0, 4, 7, 11], // Imaj7
  [-3, 0, 4, 7], // vi7
  [5, 9, 12, 16], // IVmaj7
  [7, 11, 14, 17], // V
];

export class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true;
    this.musicOn = true;
    this.flow = 0;
    this.last = {};
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { this.ctx = new AC(); } catch { return false; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0.8;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = this.sfxOn ? 0.9 : 0; this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = this.musicOn ? 0.32 : 0; this.mus.connect(this.master);
    // echo for music
    this.delay = c.createDelay(1); this.delay.delayTime.value = 0.36;
    const fb = c.createGain(); fb.gain.value = 0.32;
    const dl = c.createBiquadFilter(); dl.type = "lowpass"; dl.frequency.value = 2200;
    this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay); dl.connect(this.mus);
    // noise buffer
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // trickle bed
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1400; bp.Q.value = 1.2;
    const bp2 = c.createBiquadFilter(); bp2.type = "peaking"; bp2.frequency.value = 3200; bp2.gain.value = 6;
    this.trickleGain = c.createGain(); this.trickleGain.gain.value = 0;
    const lfo = c.createOscillator(); lfo.frequency.value = 7.3;
    const lfoG = c.createGain(); lfoG.gain.value = 500;
    lfo.connect(lfoG); lfoG.connect(bp.frequency);
    src.connect(bp); bp.connect(bp2); bp2.connect(this.trickleGain); this.trickleGain.connect(this.sfx);
    src.start(); lfo.start();
    this.music = { next: c.currentTime + 0.2, step: 0, bar: 0, note: 2 };
    this.timer = setInterval(() => this.schedule(), 120);
    return true;
  }

  setSfx(on) { this.sfxOn = on; if (this.sfx) this.sfx.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05); }
  setMusic(on) { this.musicOn = on; if (this.mus) this.mus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.3); }
  suspend() { if (this.ctx && this.ctx.state === "running") this.ctx.suspend().catch(() => {}); }
  resume() { if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {}); }

  close() {
    clearInterval(this.timer);
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
  }

  setFlow(f, busy) {
    if (!this.ctx) return;
    const target = busy ? Math.min(0.11, Math.sqrt(Math.max(0, f)) * 0.03) : 0;
    this.trickleGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  // ----- building blocks -----
  tone(freq, t, dur, { type = "sine", vol = 0.2, attack = 0.005, to = null, out = null, curve = 0 } = {}) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(out || this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
    void curve;
    return g;
  }
  noiseHit(t, dur, { freq = 1000, q = 1, type = "bandpass", vol = 0.2, to = null } = {}) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  bell(freq, t, vol = 0.12, out = null) {
    this.tone(freq, t, 1.2, { vol, out });
    this.tone(freq * 2.01, t, 0.6, { vol: vol * 0.35, out });
    this.tone(freq * 3.02, t, 0.3, { vol: vol * 0.15, out });
  }

  play(name, opt = {}) {
    if (!this.ctx || !this.sfxOn) return;
    const c = this.ctx, t = c.currentTime + 0.005;
    const now = performance.now();
    const gap = { dig: 70, raise: 70, sip: 120, steam: 160, splash: 90, glug: 200, happy: 250, sad: 400, rock: 200, broke: 300, blocked: 200 }[name] || 0;
    if (gap && now - (this.last[name] || 0) < gap) return;
    this.last[name] = now;
    const r = Math.random();
    switch (name) {
      case "click": this.tone(900, t, 0.05, { type: "triangle", vol: 0.08 }); break;
      case "select": this.tone(660, t, 0.08, { type: "triangle", vol: 0.08 }); this.tone(990, t + 0.05, 0.1, { type: "triangle", vol: 0.06 }); break;
      case "dig": this.noiseHit(t, 0.12, { freq: 500 + r * 200, q: 0.8, type: "lowpass", vol: 0.28 }); this.tone(120 + r * 30, t, 0.1, { vol: 0.15, to: 70 }); break;
      case "raise": this.noiseHit(t, 0.1, { freq: 900, q: 0.7, type: "lowpass", vol: 0.2 }); this.tone(180 + r * 40, t, 0.12, { type: "triangle", vol: 0.14, to: 140 }); break;
      case "build":
        this.tone(140, t, 0.18, { vol: 0.25, to: 80 });
        this.noiseHit(t, 0.08, { freq: 1800, vol: 0.12 });
        this.bell(523, t + 0.08, 0.07); this.bell(784, t + 0.16, 0.06);
        break;
      case "toggle": this.tone(420, t, 0.06, { type: "square", vol: 0.05 }); this.tone(opt.open ? 640 : 300, t + 0.07, 0.1, { type: "square", vol: 0.05 }); this.noiseHit(t + 0.1, 0.25, { freq: 1500, vol: opt.open ? 0.1 : 0.03 }); break;
      case "undo": this.tone(700, t, 0.18, { type: "triangle", vol: 0.08, to: 300 }); break;
      case "splash": this.noiseHit(t, 0.3, { freq: 1600, q: 0.6, vol: 0.2, to: 500 }); this.tone(700, t, 0.15, { vol: 0.08, to: 250 }); break;
      case "sip": this.tone(900 + r * 300, t, 0.07, { vol: 0.05, to: 1400 }); break;
      case "glug": this.tone(220 + r * 60, t, 0.12, { vol: 0.08, to: 330 }); break;
      case "boop": this.tone(520 + r * 200, t, 0.12, { type: "triangle", vol: 0.12, to: 900 }); this.tone(900, t + 0.08, 0.1, { vol: 0.06 }); break;
      case "happy": { const b = 784 * Math.pow(2, PENTA[Math.floor(r * 5)] / 12); this.bell(b, t, 0.07); this.bell(b * 1.5, t + 0.1, 0.05); break; }
      case "sad": this.tone(420, t, 0.25, { type: "triangle", vol: 0.05, to: 330 }); break;
      case "flood": for (let k = 0; k < 2; k++) { this.tone(660, t + k * 0.32, 0.15, { type: "triangle", vol: 0.1 }); this.tone(520, t + k * 0.32 + 0.16, 0.15, { type: "triangle", vol: 0.1 }); } break;
      case "washAway": this.noiseHit(t, 0.9, { freq: 900, vol: 0.3, to: 200 }); this.tone(330, t + 0.1, 0.6, { type: "triangle", vol: 0.12, to: 110 }); break;
      case "burnHouse": this.noiseHit(t, 1.0, { freq: 300, type: "lowpass", vol: 0.4 }); this.tone(220, t, 0.6, { type: "sawtooth", vol: 0.05, to: 60 }); break;
      case "steam": this.noiseHit(t, 0.5, { freq: 5000, type: "highpass", vol: 0.07 }); break;
      case "erupt": this.noiseHit(t, 2.2, { freq: 160, type: "lowpass", q: 0.5, vol: 0.55, to: 60 }); this.tone(55, t, 1.8, { vol: 0.3, to: 35 }); break;
      case "thunder": this.noiseHit(t, 2.5, { freq: 220, type: "lowpass", q: 0.4, vol: 0.5, to: 50 }); break;
      case "rock": this.tone(1200, t, 0.04, { type: "square", vol: 0.04 }); this.tone(900, t + 0.05, 0.04, { type: "square", vol: 0.04 }); break;
      case "broke": case "blocked": this.tone(200, t, 0.14, { type: "sawtooth", vol: 0.05, to: 150 }); break;
      case "grow": [0, 2, 4, 7].forEach((n, k) => this.bell(659 * Math.pow(2, n / 12), t + k * 0.08, 0.05)); this.tone(160, t, 0.2, { vol: 0.15, to: 90 }); break;
      case "lantern": this.bell(1046, t, 0.05); this.bell(1568, t + 0.12, 0.035); break;
      case "goal": [0, 4, 7, 12].forEach((n, k) => this.bell(523 * Math.pow(2, n / 12), t + k * 0.07, 0.06)); break;
      case "win": [0, 4, 7, 12, 16, 19, 24].forEach((n, k) => this.bell(392 * Math.pow(2, n / 12), t + k * 0.09, 0.08)); this.tone(98, t, 1.2, { vol: 0.15 }); break;
      case "star": this.bell(1046 * Math.pow(2, (opt.n || 0) * 4 / 12), t, 0.09); break;
      case "fail": [7, 4, 0, -5].forEach((n, k) => this.tone(392 * Math.pow(2, n / 12), t + k * 0.16, 0.3, { type: "triangle", vol: 0.08 })); break;
      case "bridge": [0, 7, 12, 19].forEach((n, k) => this.bell(330 * Math.pow(2, n / 12), t + k * 0.1, 0.08)); break;
      case "erase": this.noiseHit(t, 0.2, { freq: 1200, vol: 0.12, to: 300 }); break;
      default: break;
    }
  }

  // ----- music -----
  schedule() {
    const c = this.ctx;
    if (!c || c.state !== "running") return;
    const m = this.music;
    const spb = 60 / 76 / 2; // eighth notes at 76 bpm
    while (m.next < c.currentTime + 0.45) {
      const t = m.next;
      const chord = CHORDS[m.bar % 4];
      const root = 53; // F3
      const f = (n) => 440 * Math.pow(2, (n - 69) / 12);
      if (m.step === 0) {
        // soft pad
        for (const n of chord) this.pad(f(root + n), t, spb * 8);
        this.tone(f(root - 12 + chord[0]), t, spb * 6, { vol: 0.12, attack: 0.08, out: this.mus });
      }
      if (m.step === 4) this.tone(f(root - 12 + chord[0] + 7), t, spb * 3, { vol: 0.06, attack: 0.05, out: this.mus });
      // melody: wandering pentatonic plucks
      if (Math.random() < (m.step % 2 === 0 ? 0.62 : 0.28)) {
        m.note = Math.max(0, Math.min(9, m.note + Math.floor(Math.random() * 5) - 2));
        const oct = Math.floor(m.note / 5), deg = PENTA[m.note % 5];
        const n = root + 12 + oct * 12 + deg;
        this.pluck(f(n), t);
      }
      m.step++;
      if (m.step >= 8) { m.step = 0; m.bar++; }
      m.next += spb;
    }
  }
  pad(freq, t, dur) {
    const c = this.ctx;
    for (const det of [-6, 6]) {
      const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = freq; o.detune.value = det;
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022, t + dur * 0.4);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(lp); lp.connect(g); g.connect(this.mus);
      o.start(t); o.stop(t + dur + 0.1);
    }
  }
  pluck(freq, t) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = "sine"; o.frequency.value = freq;
    const o2 = c.createOscillator(); o2.type = "sine"; o2.frequency.value = freq * 4.01;
    const g = c.createGain(), g2 = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(0.03, t + 0.004); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g); o2.connect(g2); g.connect(this.mus); g2.connect(this.mus); g.connect(this.delay);
    o.start(t); o2.start(t); o.stop(t + 1); o2.stop(t + 0.2);
  }
}
