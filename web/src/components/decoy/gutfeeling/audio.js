// Gut Feeling: every sound is synthesized with WebAudio. Nothing is loaded.
// createAudio() returns a small sound board; call unlock() from a user
// gesture, then play("gulp") etc. Music is a soft procedural loop.

const SCALE = [0, 2, 4, 7, 9]; // major pentatonic
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]; // Am F C G
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createAudio() {
  let ctx = null, master = null, sfx = null, mus = null, noiseBuf = null, delay = null;
  let soundOn = true, musicOn = true, musicTimer = null, nextBeat = 0, beat = 0;
  const last = {};

  function unlock() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch { ctx = null; return; }
    master = ctx.createGain(); master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = soundOn ? 1 : 0; sfx.connect(master);
    mus = ctx.createGain(); mus.gain.value = musicOn ? 0.32 : 0; mus.connect(master);
    delay = ctx.createDelay(1); delay.delayTime.value = 0.36;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const dl = ctx.createBiquadFilter(); dl.type = "lowpass"; dl.frequency.value = 1800;
    delay.connect(dl); dl.connect(fb); fb.connect(delay); dl.connect(mus);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    startMusic();
  }

  function setSound(on) { soundOn = on; if (sfx) sfx.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.02); }
  function setMusic(on) { musicOn = on; if (mus) mus.gain.setTargetAtTime(on ? 0.32 : 0, ctx.currentTime, 0.3); }

  // --- building blocks ---
  function tone(type, f0, f1, dur, vol, { at = 0, dest = sfx, attack = 0.005, q = 0, filter = 0 } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o;
    if (filter) {
      const bq = ctx.createBiquadFilter(); bq.type = "lowpass"; bq.frequency.value = filter; bq.Q.value = q;
      o.connect(bq); node = bq;
    }
    node.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    return { o, g };
  }
  function noise(dur, vol, { at = 0, type = "bandpass", f0 = 1000, f1 = 0, q = 1, dest = sfx, attack = 0.005 } = {}) {
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = 0.5 + Math.random();
    const bq = ctx.createBiquadFilter(); bq.type = type; bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t);
    if (f1) bq.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq); bq.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  const SOUNDS = {
    click: () => tone("sine", 900, 600, 0.06, 0.15),
    menu: () => { tone("sine", 660, 0, 0.18, 0.12); tone("sine", 990, 0, 0.25, 0.1, { at: 0.08 }); },
    pick: () => { tone("triangle", 300, 900, 0.12, 0.25); noise(0.08, 0.1, { f0: 2500 }); },
    chomp: () => { noise(0.09, 0.35, { f0: 900, q: 2 }); noise(0.1, 0.3, { f0: 600, q: 2, at: 0.13 }); },
    gulp: () => {
      tone("sine", 260, 70, 0.32, 0.5, { filter: 600 });
      noise(0.28, 0.18, { type: "lowpass", f0: 500, f1: 120 });
      tone("sine", 160, 50, 0.25, 0.35, { at: 0.18 });
    },
    plop: () => tone("sine", 420 + Math.random() * 160, 140, 0.11, 0.18),
    squish: () => { noise(0.12, 0.16, { f0: 700, f1: 300, q: 4 }); tone("sine", 200, 120, 0.1, 0.12); },
    grab: () => tone("sine", 500, 800, 0.08, 0.16),
    drop: () => tone("sine", 600, 350, 0.08, 0.12),
    digest: () => {
      for (let i = 0; i < 4; i++) tone("sine", 500 + Math.random() * 600, 900 + Math.random() * 500, 0.06, 0.08, { at: i * 0.05 });
      noise(0.35, 0.09, { type: "highpass", f0: 3000 });
    },
    sizzle: () => noise(0.5, 0.12, { type: "highpass", f0: 4000, attack: 0.05 }),
    coin: () => { tone("square", 1318, 0, 0.07, 0.07, { filter: 4000 }); tone("square", 1975, 0, 0.18, 0.07, { at: 0.06, filter: 5000 }); },
    gem: () => { [1318, 1661, 1975, 2637].forEach((f, i) => tone("triangle", f, 0, 0.22, 0.09, { at: i * 0.05 })); },
    spit: () => {
      noise(0.16, 0.4, { f0: 1800, f1: 600, q: 1.5 });
      tone("sawtooth", 180, 520, 0.18, 0.12, { filter: 1200 });
    },
    burst: () => {
      tone("sawtooth", 140, 55, 0.5, 0.25, { filter: 900 });
      tone("sawtooth", 147, 52, 0.5, 0.2, { filter: 900 });
      noise(0.4, 0.3, { type: "lowpass", f0: 1400, f1: 200 });
    },
    bite: () => { noise(0.07, 0.45, { f0: 2400, q: 3 }); noise(0.1, 0.35, { f0: 1200, q: 3, at: 0.07 }); tone("square", 220, 110, 0.12, 0.1, { filter: 800 }); },
    bonk: () => {
      const { o } = tone("sine", 520, 260, 0.35, 0.3);
      { const l = ctx.createOscillator(); const lg = ctx.createGain(); l.frequency.value = 22; lg.gain.value = 40; l.connect(lg); lg.connect(o.frequency); l.start(); l.stop(ctx.currentTime + 0.4); }
    },
    slurp: () => { tone("sine", 200, 900, 0.25, 0.25, { filter: 1500, q: 6 }); noise(0.25, 0.15, { f0: 400, f1: 2000, q: 5 }); },
    split: () => { tone("sine", 300, 600, 0.15, 0.2); tone("sine", 300, 150, 0.15, 0.2); },
    charge: () => tone("sawtooth", 200, 500, 0.4, 0.07, { filter: 1500, attack: 0.2 }),
    hurt: () => tone("square", 330, 160, 0.25, 0.08, { filter: 1200 }),
    burp: () => {
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = "sawtooth";
      o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(75, t + 0.7);
      const l = ctx.createOscillator(); l.frequency.value = 23; const lg = ctx.createGain(); lg.gain.value = 18;
      l.connect(lg); lg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = 3;
      f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(800, t + 0.25); f.frequency.linearRampToValueAtTime(380, t + 0.7);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.04);
      g.gain.setValueAtTime(0.6, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
      o.connect(f); f.connect(g); g.connect(sfx);
      o.start(t); l.start(t); o.stop(t + 0.8); l.stop(t + 0.8);
    },
    rumble: () => tone("sine", 70, 45, 0.6, 0.3, { attack: 0.1 }),
    tick: () => tone("sine", 1200, 0, 0.04, 0.06),
    evolve: () => {
      [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => tone("triangle", mtof(m), 0, 0.5, 0.14, { at: i * 0.09 }));
      [72, 76, 79].forEach((m) => tone("sine", mtof(m), 0, 1.6, 0.1, { at: 0.7, attack: 0.05 }));
    },
    fanfare: () => { [67, 72, 76, 79].forEach((m, i) => tone("triangle", mtof(m), 0, 0.3, 0.13, { at: i * 0.11 })); },
    buy: () => { tone("square", 880, 0, 0.06, 0.06, { filter: 3000 }); tone("square", 1320, 0, 0.12, 0.06, { at: 0.07, filter: 3000 }); noise(0.1, 0.1, { f0: 5000, at: 0.05 }); },
    deny: () => tone("square", 180, 140, 0.2, 0.08, { filter: 700 }),
    lose: () => { [64, 60, 57, 52].forEach((m, i) => tone("triangle", mtof(m), 0, 0.4, 0.12, { at: i * 0.18 })); },
  };

  function play(name, minGap = 0.03) {
    if (!ctx || !soundOn || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < minGap) return;
    last[name] = now;
    try { SOUNDS[name] && SOUNDS[name](); } catch { /* ignore */ }
  }

  // --- music: 84 bpm, pad + bass + plinky pentatonic melody through a delay ---
  function startMusic() {
    nextBeat = ctx.currentTime + 0.2;
    musicTimer = setInterval(schedule, 100);
  }
  function schedule() {
    if (!ctx || ctx.state !== "running") return;
    const spb = 60 / 84 / 2; // eighth notes
    while (nextBeat < ctx.currentTime + 0.3) {
      const at = nextBeat - ctx.currentTime;
      const bar = Math.floor(beat / 8) % 4;
      const chord = CHORDS[bar];
      const step = beat % 8;
      if (musicOn) {
        if (step === 0) chord.forEach((m) => {
          tone("sawtooth", mtof(m - 12), 0, spb * 8.2, 0.035, { at, attack: 0.5, filter: 650, dest: mus });
          tone("triangle", mtof(m), 0, spb * 8.2, 0.03, { at, attack: 0.6, dest: mus });
        });
        if (step === 0 || step === 5) tone("triangle", mtof(chord[0] - 24), 0, spb * 2.5, 0.16, { at, dest: mus });
        if (step === 3 || step === 7) noise(0.05, 0.025, { at, type: "highpass", f0: 6000, dest: mus });
        if (Math.random() < (step % 2 ? 0.22 : 0.45)) {
          const m = 72 + SCALE[(Math.random() * 5) | 0] + (Math.random() < 0.3 ? 12 : 0) - 3;
          const { g } = tone("sine", mtof(m), 0, 0.35, 0.07, { at, dest: mus });
          g.connect(delay);
        }
      }
      nextBeat += spb; beat++;
    }
  }

  function pause(p) { if (!ctx) return; if (p) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {}); }

  function close() {
    clearInterval(musicTimer);
    if (ctx) { try { ctx.close(); } catch { /* ignore */ } }
    ctx = null;
  }

  return { unlock, play, setSound, setMusic, pause, close };
}
