// Slurp Echo — every sound is synthesized with WebAudio. The context is only
// created on the first user gesture (browsers require it).

export function createAudio() {
  let ctx = null, master = null, sfxBus = null, musicBus = null, delay = null, noiseBuf = null;
  let soundOn = true, musicOn = true;
  let musicTimer = null, nextChordAt = 0, chordIdx = 0, drone = null;

  const ensure = () => {
    if (ctx) {
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch { return false; }
    master = ctx.createGain();
    master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = soundOn ? 0.9 : 0;
    sfxBus.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    // a dark feedback delay — the "echo" of the drips
    delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.42;
    const fb = ctx.createGain();
    fb.gain.value = 0.42;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1800;
    delay.connect(lp).connect(fb).connect(delay);
    lp.connect(master);
    musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (musicOn) startMusic();
    return true;
  };

  const now = () => ctx.currentTime;

  function tone({ type = "sine", f0 = 440, f1 = null, dur = 0.15, vol = 0.3, at = 0, attack = 0.005, bus = sfxBus, toDelay = 0, filter = null }) {
    if (!ctx) return;
    const t = now() + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter.type || "lowpass";
      f.frequency.value = filter.f || 1200;
      f.Q.value = filter.q || 1;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(bus);
    if (toDelay) {
      const s = ctx.createGain();
      s.gain.value = toDelay;
      g.connect(s).connect(delay);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function noise({ dur = 0.2, vol = 0.2, at = 0, type = "bandpass", f0 = 800, f1 = null, q = 1, bus = sfxBus, attack = 0.005 }) {
    if (!ctx) return;
    const t = now() + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  const SFX = {
    move: (o = {}) => {
      const p = o.pitch || 1;
      tone({ type: "sine", f0: 300 * p, f1: 170 * p, dur: 0.09, vol: o.echo ? 0.04 : 0.13 });
      noise({ dur: 0.06, vol: o.echo ? 0.015 : 0.05, f0: 900 * p, q: 3 });
    },
    bump: () => {
      tone({ type: "triangle", f0: 120, f1: 60, dur: 0.14, vol: 0.25 });
      noise({ dur: 0.08, vol: 0.08, type: "lowpass", f0: 400 });
    },
    slurp: () => {
      tone({ type: "sine", f0: 260, f1: 900, dur: 0.22, vol: 0.22, toDelay: 0.25 });
      noise({ dur: 0.25, vol: 0.12, f0: 500, f1: 2400, q: 6 });
      tone({ type: "triangle", f0: 1320, dur: 0.18, vol: 0.06, at: 0.12, toDelay: 0.3 });
    },
    plate: (on) => {
      tone({ type: "square", f0: on ? 900 : 600, f1: on ? 700 : 400, dur: 0.05, vol: 0.06, filter: { f: 2200 } });
      noise({ dur: 0.04, vol: 0.06, f0: 3000, q: 2 });
    },
    door: (open) => {
      noise({ dur: 0.35, vol: 0.12, f0: open ? 300 : 900, f1: open ? 1100 : 250, q: 2 });
      tone({ type: "sawtooth", f0: open ? 70 : 90, f1: open ? 110 : 55, dur: 0.3, vol: 0.05, filter: { f: 400 } });
    },
    lever: () => {
      tone({ type: "square", f0: 220, f1: 140, dur: 0.07, vol: 0.08, filter: { f: 1500 } });
      tone({ type: "triangle", f0: 660, dur: 0.12, vol: 0.06, at: 0.05 });
    },
    push: () => noise({ dur: 0.18, vol: 0.12, type: "lowpass", f0: 600, f1: 300 }),
    fill: () => {
      tone({ type: "sine", f0: 200, f1: 70, dur: 0.3, vol: 0.25 });
      noise({ dur: 0.3, vol: 0.1, type: "lowpass", f0: 800, f1: 200 });
    },
    sink: () => {
      tone({ type: "sine", f0: 500, f1: 90, dur: 0.5, vol: 0.2, toDelay: 0.3 });
      noise({ dur: 0.4, vol: 0.08, f0: 1200, f1: 200, q: 5 });
    },
    scald: () => noise({ dur: 0.6, vol: 0.22, type: "highpass", f0: 2500, f1: 1200, attack: 0.02 }),
    deny: () => {
      tone({ type: "square", f0: 180, dur: 0.08, vol: 0.06, filter: { f: 900 } });
      tone({ type: "square", f0: 150, dur: 0.1, vol: 0.06, at: 0.09, filter: { f: 900 } });
    },
    rewind: () => {
      tone({ type: "sawtooth", f0: 900, f1: 120, dur: 0.5, vol: 0.06, filter: { f: 1600 }, toDelay: 0.4 });
      noise({ dur: 0.5, vol: 0.12, f0: 3000, f1: 300, q: 1.5 });
      tone({ type: "sine", f0: 220, f1: 440, dur: 0.35, vol: 0.1, at: 0.35, toDelay: 0.5 });
    },
    undo: () => tone({ type: "sine", f0: 500, f1: 330, dur: 0.1, vol: 0.08 }),
    win: () => {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ type: "triangle", f0: f, dur: 0.35, vol: 0.12, at: i * 0.08, toDelay: 0.35 }));
      noise({ dur: 0.6, vol: 0.08, f0: 400, f1: 3000, q: 4, at: 0.05 });
    },
    star: (i) => tone({ type: "sine", f0: 880 * Math.pow(1.26, i), dur: 0.3, vol: 0.12, toDelay: 0.3 }),
    click: () => tone({ type: "sine", f0: 700, f1: 500, dur: 0.05, vol: 0.06 }),
  };

  // ---- ambient music: drone + slow chords + drips + distant pipe clanks ----
  const CHORDS = [
    [45, 52, 57, 60], // A minor
    [41, 48, 53, 57], // F
    [43, 50, 55, 59], // G
    [40, 47, 52, 55], // E minor
  ];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function startMusic() {
    if (!ctx || musicTimer) return;
    musicBus.gain.cancelScheduledValues(now());
    musicBus.gain.setTargetAtTime(0.5, now(), 1.2);
    drone = [];
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 160;
    lfo.connect(lfoG).connect(lp.frequency);
    lfo.start();
    const dg = ctx.createGain();
    dg.gain.value = 0.08;
    lp.connect(dg).connect(musicBus);
    for (const det of [-6, 5]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = mtof(33);
      o.detune.value = det;
      o.connect(lp);
      o.start();
      drone.push(o);
    }
    drone.push(lfo);
    nextChordAt = now() + 0.2;
    let nextDrip = now() + 1;
    let nextClank = now() + 4;
    musicTimer = setInterval(() => {
      if (!ctx || ctx.state !== "running") return;
      const t = now();
      if (t + 0.3 > nextChordAt) {
        const ch = CHORDS[chordIdx++ % CHORDS.length];
        for (const o of drone) if (o.type === "sawtooth") o.frequency.setTargetAtTime(mtof(ch[0] - 12), nextChordAt, 1.5);
        ch.forEach((m, i) => pad(mtof(m + 12), nextChordAt + i * 0.25, 7.5));
        nextChordAt += 8;
      }
      if (t + 0.3 > nextDrip) {
        const ch = CHORDS[(chordIdx + 3) % CHORDS.length];
        const m = ch[Math.floor(Math.random() * ch.length)] + 24 + (Math.random() < 0.3 ? 12 : 0);
        drip(mtof(m), nextDrip - t);
        nextDrip += 0.7 + Math.random() * 2.2;
      }
      if (t + 0.3 > nextClank) {
        noise({ dur: 0.5, vol: 0.05, f0: 180 + Math.random() * 300, q: 8, at: nextClank - t, bus: musicBus });
        tone({ type: "triangle", f0: 110 + Math.random() * 60, dur: 0.6, vol: 0.03, at: nextClank - t, bus: musicBus, toDelay: 0.3 });
        nextClank += 6 + Math.random() * 9;
      }
    }, 120);
  }

  function pad(f, at, dur) {
    const t = Math.max(now(), at);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.025, t + 2.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f1 = ctx.createBiquadFilter();
    f1.type = "lowpass";
    f1.frequency.value = 900;
    for (const det of [-8, 8]) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(f1);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    f1.connect(g).connect(musicBus);
  }

  function drip(f, at) {
    const t = now() + Math.max(0, at);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f * 0.7, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(musicBus);
    const s = ctx.createGain();
    s.gain.value = 0.6;
    g.connect(s).connect(delay);
    o.start(t);
    o.stop(t + 0.4);
  }

  function stopMusic() {
    if (musicTimer) clearInterval(musicTimer);
    musicTimer = null;
    if (!ctx) return;
    musicBus.gain.cancelScheduledValues(now());
    musicBus.gain.setTargetAtTime(0, now(), 0.3);
    const ds = drone || [];
    drone = null;
    setTimeout(() => ds.forEach((o) => { try { o.stop(); } catch {} }), 1200);
  }

  return {
    ensure,
    play(name, ...args) {
      if (!ctx || !soundOn || ctx.state !== "running") return;
      const f = SFX[name];
      if (f) f(...args);
    },
    setSound(on) {
      soundOn = on;
      if (sfxBus) sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, now(), 0.05);
    },
    setMusic(on) {
      musicOn = on;
      if (!ctx) return;
      if (on) startMusic();
      else stopMusic();
    },
    suspend() { if (ctx && ctx.state === "running") ctx.suspend().catch(() => {}); },
    resume() { if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {}); },
    destroy() {
      if (musicTimer) clearInterval(musicTimer);
      musicTimer = null;
      if (ctx) ctx.close().catch(() => {});
      ctx = null;
    },
  };
}
