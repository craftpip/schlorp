// Every sound in the Taste Lab is synthesised here with WebAudio: no files.
// The AudioContext is created on the first user gesture (see unlock()).

export function createAudio() {
  let ctx = null;
  let master, sfxBus, musicBus, noiseBuf;
  let sfxOn = true;
  let musicOn = true;
  let musicTimer = null;
  let nextBeat = 0;
  let beat = 0;
  let wantMusic = false;

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.8;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      master.connect(comp).connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = sfxOn ? 0.55 : 0;
      sfxBus.connect(master);
      musicBus = ctx.createGain();
      musicBus.gain.value = musicOn ? 0.2 : 0;
      musicBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    if (wantMusic) startMusic();
  }

  const now = () => ctx.currentTime;

  function tone({ type = "sine", f = 440, f2, t = 0, dur = 0.15, vol = 0.3, attack = 0.005, bus, q, filter }) {
    if (!ctx) return;
    const s = now() + t;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, s);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), s + dur);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, s);
    gn.gain.exponentialRampToValueAtTime(vol, s + attack);
    gn.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    let node = o;
    if (filter) {
      const bq = ctx.createBiquadFilter();
      bq.type = filter;
      bq.frequency.value = q || 1200;
      o.connect(bq);
      node = bq;
    }
    node.connect(gn).connect(bus || sfxBus);
    o.start(s);
    o.stop(s + dur + 0.05);
  }

  function noise({ t = 0, dur = 0.2, vol = 0.3, type = "lowpass", f = 1000, f2, Q = 1, bus }) {
    if (!ctx) return;
    const s = now() + t;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const bq = ctx.createBiquadFilter();
    bq.type = type;
    bq.Q.value = Q;
    bq.frequency.setValueAtTime(f, s);
    if (f2) bq.frequency.exponentialRampToValueAtTime(f2, s + dur);
    const gn = ctx.createGain();
    gn.gain.setValueAtTime(0.0001, s);
    gn.gain.exponentialRampToValueAtTime(vol, s + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    src.connect(bq).connect(gn).connect(bus || sfxBus);
    src.start(s, Math.random() * 0.5);
    src.stop(s + dur + 0.05);
  }

  const lastPlayed = {};
  function play(name, opt = {}) {
    if (!ctx || !sfxOn) return;
    const tnow = performance.now();
    if (lastPlayed[name] && tnow - lastPlayed[name] < (opt.gap ?? 40)) return;
    lastPlayed[name] = tnow;
    const r = 1 + (Math.random() - 0.5) * 0.08;
    switch (name) {
      case "jump":
        if (opt.soda) {
          tone({ type: "sine", f: 300 * r, f2: 900 * r, dur: 0.22, vol: 0.22 });
          tone({ type: "triangle", f: 600 * r, f2: 1500, dur: 0.12, vol: 0.06, t: 0.02 });
          noise({ type: "highpass", f: 5000, dur: 0.25, vol: 0.05 });
        } else if (opt.salt) tone({ type: "sine", f: 160 * r, f2: 260, dur: 0.12, vol: 0.25 });
        else tone({ type: "sine", f: 340 * r, f2: 620 * r, dur: 0.14, vol: 0.2 });
        tone({ type: "triangle", f: 180, f2: 120, dur: 0.06, vol: 0.08 });
        break;
      case "land": {
        const p = opt.power || 0.5;
        noise({ type: "lowpass", f: opt.salt ? 400 : 900, dur: 0.12 + p * 0.1, vol: 0.12 + p * 0.25 });
        tone({ type: "sine", f: opt.salt ? 90 : 160, f2: 60, dur: 0.12, vol: 0.12 + p * 0.25 });
        break;
      }
      case "slurp":
        noise({ type: "bandpass", f: 2400, f2: 500, Q: 4, dur: 0.22, vol: 0.25 });
        tone({ type: "sine", f: 900 * r, f2: 220, dur: 0.2, vol: 0.18 });
        tone({ type: "sine", f: 180, f2: 90, dur: 0.12, vol: 0.32, t: 0.2 }); // gulp
        tone({ type: "triangle", f: 520 * r, f2: 780, dur: 0.1, vol: 0.08, t: 0.27 });
        break;
      case "spit":
        noise({ type: "bandpass", f: 900, f2: 2600, Q: 3, dur: 0.14, vol: 0.28 });
        tone({ type: "sine", f: 220, f2: 520, dur: 0.1, vol: 0.18, t: 0.03 });
        break;
      case "melt":
        noise({ type: "highpass", f: 3000, dur: 0.5, vol: 0.18 });
        tone({ type: "sine", f: 600, f2: 200, dur: 0.3, vol: 0.08 });
        break;
      case "sizzle":
        noise({ type: "highpass", f: 4500, dur: 0.12, vol: 0.06 });
        break;
      case "freeze": {
        const base = [1318, 1568, 1976, 2637];
        tone({ type: "sine", f: base[(Math.random() * 4) | 0], dur: 0.35, vol: 0.06 });
        noise({ type: "highpass", f: 7000, dur: 0.15, vol: 0.05 });
        break;
      }
      case "door":
        tone({ type: "sawtooth", f: 70, f2: 110, dur: 0.6, vol: 0.12, filter: "lowpass", q: 400 });
        noise({ type: "lowpass", f: 300, dur: 0.6, vol: 0.12 });
        tone({ type: "sine", f: 140, f2: 70, dur: 0.15, vol: 0.3, t: 0.55 });
        break;
      case "plate":
        tone({ type: "square", f: 880, dur: 0.06, vol: 0.06, filter: "lowpass", q: 2000 });
        tone({ type: "sine", f: 220, f2: 110, dur: 0.1, vol: 0.25 });
        break;
      case "goo": {
        const n = opt.n || 1;
        const notes = [784, 988, 1175, 1568];
        tone({ type: "sine", f: notes[n - 1] || 1175, dur: 0.25, vol: 0.18 });
        tone({ type: "sine", f: (notes[n] || 1568) * 1.5, dur: 0.35, vol: 0.1, t: 0.07 });
        tone({ type: "triangle", f: 300, f2: 150, dur: 0.08, vol: 0.1 });
        break;
      }
      case "win":
        [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: "triangle", f, dur: 0.3, vol: 0.14, t: i * 0.08 }));
        [523, 784, 1047].forEach((f) => tone({ type: "sine", f, dur: 0.9, vol: 0.08, t: 0.42 }));
        break;
      case "die":
        tone({ type: "sawtooth", f: 400, f2: 60, dur: 0.45, vol: 0.12, filter: "lowpass", q: 1400 });
        noise({ type: "bandpass", f: 700, f2: 200, Q: 2, dur: 0.35, vol: 0.25 });
        break;
      case "burn":
        noise({ type: "highpass", f: 2500, dur: 0.5, vol: 0.25 });
        tone({ type: "square", f: 300, f2: 80, dur: 0.4, vol: 0.06 });
        break;
      case "crate":
        noise({ type: "bandpass", f: 1500, f2: 400, Q: 1.5, dur: 0.22, vol: 0.35 });
        tone({ type: "square", f: 140 * r, f2: 70, dur: 0.1, vol: 0.08, filter: "lowpass", q: 900 });
        break;
      case "pound":
        tone({ type: "sine", f: 120, f2: 35, dur: 0.5, vol: 0.55 });
        noise({ type: "lowpass", f: 800, f2: 100, dur: 0.5, vol: 0.4 });
        break;
      case "poundStart":
        tone({ type: "sine", f: 700, f2: 200, dur: 0.18, vol: 0.12 });
        break;
      case "dash":
        noise({ type: "bandpass", f: 600, f2: 3000, Q: 1.2, dur: 0.3, vol: 0.3 });
        tone({ type: "sawtooth", f: 120, f2: 300, dur: 0.25, vol: 0.06, filter: "lowpass", q: 900 });
        break;
      case "steam":
        noise({ type: "highpass", f: 2000, f2: 5000, dur: 0.9, vol: 0.12 });
        tone({ type: "sine", f: 400, f2: 900, dur: 0.6, vol: 0.06 });
        break;
      case "stick":
        noise({ type: "lowpass", f: 600, dur: 0.08, vol: 0.18 });
        tone({ type: "sine", f: 260, f2: 180, dur: 0.07, vol: 0.12 });
        break;
      case "splash":
        noise({ type: "bandpass", f: 1200, f2: 300, Q: 0.8, dur: 0.4, vol: 0.3 * (opt.power || 0.6) + 0.1 });
        tone({ type: "sine", f: 500, f2: 900, dur: 0.12, vol: 0.06, t: 0.05 });
        break;
      case "bonk":
        tone({ type: "sine", f: 200, f2: 100, dur: 0.1, vol: 0.2 });
        break;
      case "full":
        tone({ type: "square", f: 220, dur: 0.08, vol: 0.06, filter: "lowpass", q: 1200 });
        tone({ type: "square", f: 180, dur: 0.1, vol: 0.06, t: 0.1, filter: "lowpass", q: 1200 });
        break;
      case "combo":
        [392, 523, 659, 784, 1047].forEach((f, i) => tone({ type: "triangle", f, dur: 0.35, vol: 0.12, t: i * 0.06 }));
        [784, 988, 1175, 1568].forEach((f, i) => tone({ type: "sine", f, dur: 0.6, vol: 0.06, t: 0.35 + i * 0.05 }));
        noise({ type: "highpass", f: 6000, dur: 0.6, vol: 0.05, t: 0.3 });
        break;
      case "click":
        tone({ type: "sine", f: 660, f2: 880, dur: 0.05, vol: 0.1 });
        break;
      case "star":
        tone({ type: "triangle", f: 880 * (opt.k || 1), dur: 0.25, vol: 0.14 });
        tone({ type: "sine", f: 1760 * (opt.k || 1), dur: 0.4, vol: 0.06, t: 0.04 });
        break;
      case "pop":
        tone({ type: "sine", f: 400, f2: 700, dur: 0.08, vol: 0.12 });
        break;
      default:
        break;
    }
  }

  // ---- music: a soft, slow kitchen-radio loop ----------------------------
  const BPM = 84;
  const SPB = 60 / BPM / 2; // eighth notes
  // Fmaj7, Em7, Dm7, Cmaj7(add9) - warm and lazy
  const CHORDS = [
    [53, 57, 60, 64],
    [52, 55, 59, 62],
    [50, 53, 57, 60],
    [48, 52, 55, 59],
  ];
  const SCALE = [60, 62, 64, 67, 69, 72, 74, 76];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let melodySeed = 1;
  const rnd = () => ((melodySeed = (melodySeed * 16807) % 2147483647) / 2147483647);

  function scheduleBeat(t) {
    const bar = Math.floor(beat / 8) % 4;
    const b = beat % 8;
    const ch = CHORDS[bar];
    const mb = musicBus;
    const keys = (m, at, dur, vol) => {
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      o.type = "sine";
      o2.type = "triangle";
      o.frequency.value = mtof(m);
      o2.frequency.value = mtof(m) * 2.001;
      const g = ctx.createGain();
      const g2 = ctx.createGain();
      g2.gain.value = 0.18;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.02);
      g.gain.exponentialRampToValueAtTime(vol * 0.4, at + 0.25);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g);
      o2.connect(g2).connect(g);
      g.connect(mb);
      o.start(at);
      o2.start(at);
      o.stop(at + dur + 0.05);
      o2.stop(at + dur + 0.05);
    };
    if (b === 0) ch.forEach((m, i) => keys(m, t + i * 0.012, SPB * 7, 0.07));
    if (b === 5) ch.slice(1).forEach((m, i) => keys(m + 12, t + i * 0.01, SPB * 2.5, 0.035));
    // bass
    if (b === 0 || b === 3 || b === 6) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = mtof(ch[0] - 12 + (b === 6 ? 7 : 0));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + SPB * 2.6);
      o.connect(g).connect(mb);
      o.start(t);
      o.stop(t + SPB * 3);
    }
    // soft kick + shaker
    if (b === 0 || b === 4) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g).connect(mb);
      o.start(t);
      o.stop(t + 0.25);
    }
    {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bq = ctx.createBiquadFilter();
      bq.type = "highpass";
      bq.frequency.value = 7000;
      const g = ctx.createGain();
      const v = b % 2 ? 0.03 : 0.05;
      g.gain.setValueAtTime(v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(bq).connect(g).connect(mb);
      src.start(t, Math.random());
      src.stop(t + 0.06);
    }
    // a lazy pentatonic melody, re-seeded every 4 bars so phrases repeat
    if (b === 0 && bar === 0) melodySeed = 1 + (Math.floor(beat / 32) % 3) * 977;
    if (rnd() < (b % 2 ? 0.18 : 0.45)) {
      const m = SCALE[Math.floor(rnd() * SCALE.length)];
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = mtof(m + 12);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5;
      const lg = ctx.createGain();
      lg.gain.value = 3;
      lfo.connect(lg).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + SPB * 1.8);
      o.connect(g).connect(mb);
      o.start(t);
      lfo.start(t);
      o.stop(t + SPB * 2);
      lfo.stop(t + SPB * 2);
    }
  }

  function startMusic() {
    wantMusic = true;
    if (!ctx || musicTimer || !musicOn) return;
    nextBeat = now() + 0.1;
    musicTimer = setInterval(() => {
      if (!ctx || ctx.state !== "running") return;
      while (nextBeat < now() + 0.25) {
        scheduleBeat(nextBeat);
        nextBeat += SPB;
        beat++;
      }
    }, 60);
  }
  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
  }

  return {
    unlock,
    play,
    startMusic,
    setSfx(on) {
      sfxOn = on;
      if (sfxBus) sfxBus.gain.value = on ? 0.55 : 0;
    },
    setMusic(on) {
      musicOn = on;
      if (musicBus) musicBus.gain.value = on ? 0.2 : 0;
      if (on && wantMusic) startMusic();
      if (!on) stopMusic();
    },
    suspend() {
      if (ctx && ctx.state === "running") ctx.suspend().catch(() => {});
    },
    resume() {
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    },
    close() {
      stopMusic();
      wantMusic = false;
      if (ctx) ctx.close().catch(() => {});
      ctx = null;
    },
  };
}
