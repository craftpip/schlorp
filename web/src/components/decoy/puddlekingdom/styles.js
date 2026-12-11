// Scoped styles for the game UI (everything lives under .pk).
export const CSS = `
.pk { --ink:#4a3f5c; --ink2:#7a6c8f; --cream:#fffaf3; --panel:rgba(255,251,246,0.93); --pink:#ff8fa3; --mint:#7ee0b0; --sky:#8fd3ff; --honey:#ffcf5e; --lilac:#c9b6f2;
  font-family: ui-rounded, "SF Pro Rounded", "Nunito", "Quicksand", "Varela Round", system-ui, -apple-system, "Segoe UI", sans-serif;
  background-color: #e6f4ea;
  background-image: radial-gradient(rgba(255,255,255,0.45) 2px, transparent 2.5px), linear-gradient(#d4f1ea, #f6ecd2);
  background-size: 34px 34px, 100% 100%;
  color: var(--ink); user-select: none; -webkit-user-select: none; overflow: hidden; -webkit-tap-highlight-color: transparent; }
.pk[data-region="1"] { background-image: radial-gradient(rgba(255,255,255,0.4) 2px, transparent 2.5px), linear-gradient(#ffd9c9, #c9b6e4); }
.pk-vig { position:absolute; inset:0; pointer-events:none; background: radial-gradient(ellipse at center, rgba(40,30,60,0) 55%, rgba(40,30,60,0.2) 100%); }
.pk canvas { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; }
.pk button { font: inherit; color: inherit; }
.pk-btn { appearance:none; border:2px solid rgba(74,63,92,0.18); background:var(--cream); border-radius:16px; padding:10px 18px; font-weight:800; font-size:16px; cursor:pointer;
  box-shadow: 0 3px 0 rgba(74,63,92,0.22), 0 6px 18px rgba(74,63,92,0.10); transition: transform .08s ease, box-shadow .08s ease, background .15s; display:inline-flex; align-items:center; justify-content:center; gap:8px; }
.pk-btn:hover { background:#fff; transform: translateY(-1px); }
.pk-btn:active { transform: translateY(2px); box-shadow: 0 1px 0 rgba(74,63,92,0.22); }
.pk-btn:disabled { opacity:.5; cursor:default; transform:none; }
.pk-btn.big { font-size:20px; padding:14px 30px; border-radius:20px; min-width: 200px; }
.pk-btn.pink { background: linear-gradient(#ffb0c0, #ff8fa3); border-color: rgba(200,80,110,0.35); color:#fff; text-shadow: 0 1px 2px rgba(150,40,80,0.75); }
.pk-btn.mint { background: linear-gradient(#a6f0cb, #6fd8a6); border-color: rgba(60,150,110,0.35); color:#235a43; }
.pk-btn.sky { background: linear-gradient(#bfe7ff, #8fd3ff); border-color: rgba(60,130,180,0.35); color:#21506e; }
.pk-btn.round { width:46px; height:46px; padding:0; border-radius:50%; }
.pk-btn.sq { width:44px; height:44px; padding:0; border-radius:14px; }
.pk-btn.on { background: #fff0c4; }
.pk-panel { background: var(--panel); border:2px solid rgba(74,63,92,0.12); border-radius:20px; box-shadow: 0 8px 30px rgba(74,63,92,0.18); backdrop-filter: blur(6px); }

.pk-title { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; padding:20px; text-align:center;
  background: radial-gradient(ellipse at 50% 45%, rgba(255,255,255,0.35), rgba(255,255,255,0) 60%); }
.pk-logo { font-weight:900; font-size: clamp(40px, 9vw, 92px); line-height:0.95; letter-spacing:-0.02em; margin:0; display:flex; flex-wrap:wrap; justify-content:center; gap:0 .25em; }
.pk-logo span { display:inline-block; animation: pkBob 2.6s ease-in-out infinite; }
.pk-logo .w1 { color:#5aaee8; text-shadow: 0 4px 0 #2f7fb8, 0 10px 24px rgba(47,127,184,0.35); -webkit-text-stroke: 2px #fff; paint-order: stroke fill; }
.pk-logo .w2 { color:#ff8fa3; text-shadow: 0 4px 0 #c84f78, 0 10px 24px rgba(200,79,120,0.35); -webkit-text-stroke: 2px #fff; paint-order: stroke fill; }
@keyframes pkBob { 0%,100% { transform: translateY(0) rotate(-1deg) } 50% { transform: translateY(-6px) rotate(1deg) } }
.pk-sub { font-weight:700; font-size: clamp(14px, 2.4vw, 19px); color: var(--ink2); background: rgba(255,255,255,0.7); padding: 6px 14px; border-radius: 99px; }
.pk-col { display:flex; flex-direction:column; gap:12px; align-items:center; margin-top: 10px; }
.pk-lockline { font-size:12px; font-weight:700; color: var(--ink2); margin-top:-6px; }

.pk-top { position:absolute; left:10px; right:10px; top:10px; display:flex; justify-content:space-between; align-items:flex-start; gap:10px; pointer-events:none; z-index:2; }
.pk-top > * { pointer-events:auto; }
.pk-goal { padding:10px 14px; min-width: 210px; max-width: min(360px, 52vw); }
.pk-goal h3 { margin:0 0 6px; font-size:15px; font-weight:900; display:flex; align-items:center; gap:8px; }
.pk-goal .lv { font-size:11px; font-weight:800; color:#fff; background: var(--ink2); border-radius:99px; padding:2px 8px; }
.pk-g { display:flex; gap:8px; align-items:center; font-size:13px; font-weight:700; margin: 5px 0; }
.pk-g .txt { flex:1; min-width:0; }
.pk-bar { height:8px; background: rgba(74,63,92,0.12); border-radius:99px; overflow:hidden; margin-top:3px; }
.pk-bar > i { display:block; height:100%; background: linear-gradient(90deg, #8fd3ff, #7ee0b0); border-radius:99px; transition: width .25s; }
.pk-g.done .pk-bar > i { background: linear-gradient(90deg, #7ee0b0, #b6f0a0); }
.pk-g.done .txt { color:#3f8a55; }
.pk-warn { font-size:12px; font-weight:800; color:#c84f78; display:flex; gap:6px; align-items:center; margin-top:4px; }
.pk-small { font-size:12px; font-weight:700; color: var(--ink2); }
.pk-right { display:flex; flex-direction:column; align-items:flex-end; gap:8px; }
.pk-row { display:flex; gap:6px; align-items:center; flex-wrap:wrap; justify-content:flex-end; }
.pk-coins { display:flex; align-items:center; gap:6px; padding:6px 12px 6px 8px; font-weight:900; font-size:18px; }
.pk-coins .par { font-size:11px; font-weight:800; color: var(--ink2); }
.pk-speed { display:flex; padding:3px; gap:2px; border-radius:16px; }
.pk-speed button { border:0; background:transparent; border-radius:12px; height:38px; min-width:40px; font-weight:900; font-size:14px; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.pk-speed button.on { background: #fff0c4; box-shadow: inset 0 0 0 2px rgba(232,172,63,0.5); }
.pk-dial { display:flex; align-items:center; gap:6px; padding:4px 10px; font-size:12px; font-weight:800; }

.pk-tools { position:absolute; left:50%; transform:translateX(-50%); bottom:10px; display:flex; gap:6px; padding:8px; max-width: calc(100% - 16px); overflow-x:auto; scrollbar-width:none; z-index:2; }
.pk-tools::-webkit-scrollbar { display:none; }
.pk-tool { position:relative; flex:0 0 auto; width:64px; height:70px; border-radius:16px; border:2px solid transparent; background: rgba(255,255,255,0.65); cursor:pointer; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; padding:4px 2px; transition: transform .1s, background .15s; }
.pk-tool:hover { background:#fff; transform: translateY(-2px); }
.pk-tool.on { background:#fff; border-color: #ff8fa3; box-shadow: 0 4px 0 rgba(255,143,163,0.35); transform: translateY(-3px); }
.pk-tool .nm { font-size:11px; font-weight:800; line-height:1; }
.pk-tool .cost { font-size:11px; font-weight:900; color:#b37a12; display:flex; align-items:center; gap:2px; line-height:1; }
.pk-tool .key { position:absolute; top:3px; left:5px; font-size:9px; font-weight:900; color: var(--ink2); opacity:.7; }
.pk-tool.new::after { content:"NEW"; position:absolute; top:-6px; right:-4px; background:#ff8fa3; color:#fff; font-size:9px; font-weight:900; border-radius:99px; padding:2px 5px; }

.pk-tip { position:absolute; left:50%; transform:translateX(-50%); bottom: 98px; width: min(420px, calc(100% - 24px)); padding:12px 14px; display:flex; gap:12px; align-items:flex-start; z-index:3; animation: pkPop .25s ease-out; }
.pk-tip p { margin:2px 0 8px; font-size:14px; font-weight:600; line-height:1.35; }
.pk-tip b { font-size:15px; }
@keyframes pkPop { from { transform: translateX(-50%) translateY(10px) scale(.96); opacity:0 } to { transform: translateX(-50%) translateY(0) scale(1); opacity:1 } }

.pk-toast { position:absolute; left:50%; top: 86px; transform:translateX(-50%); padding:8px 16px; font-weight:800; font-size:14px; z-index:4; animation: pkToast 2.2s ease forwards; pointer-events:none; white-space:nowrap; }
@keyframes pkToast { 0% { opacity:0; transform:translate(-50%,-8px) } 10% { opacity:1; transform:translate(-50%,0) } 80% { opacity:1 } 100% { opacity:0; transform: translate(-50%,-6px) } }

.pk-card { position:absolute; left:12px; bottom: 100px; width: 230px; padding:12px 14px; z-index:3; animation: pkFade .2s ease-out; }
.pk-card h4 { margin:0; font-size:17px; font-weight:900; display:flex; justify-content:space-between; align-items:center; }
.pk-card .mood { font-size:13px; font-weight:700; color: var(--ink2); margin: 2px 0 8px; }
.pk-need { display:flex; align-items:center; gap:8px; font-size:12px; font-weight:800; margin:5px 0; }
.pk-need .pk-bar { flex:1; margin:0; }
@keyframes pkFade { from { opacity:0; transform: translateY(6px) } to { opacity:1; transform:none } }

.pk-modal { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; padding:16px; background: rgba(74,63,92,0.28); z-index:10; animation: pkFadeIn .2s ease-out; }
@keyframes pkFadeIn { from { opacity:0 } to { opacity:1 } }
.pk-dialog { width: min(440px, 100%); max-height: 100%; overflow:auto; padding:22px 22px 18px; text-align:center; animation: pkDrop .35s cubic-bezier(.2,1.4,.4,1); }
@keyframes pkDrop { from { transform: translateY(-24px) scale(.95); opacity:0 } to { transform:none; opacity:1 } }
.pk-dialog h2 { margin: 0 0 4px; font-size: 26px; font-weight: 900; }
.pk-dialog .kicker { font-size:12px; font-weight:900; letter-spacing:.08em; text-transform:uppercase; color: var(--ink2); }
.pk-dialog p { font-size:15px; font-weight:600; line-height:1.45; margin:10px 0; }
.pk-dialog .hint { background: #fff4d8; border-radius:14px; padding:10px 12px; font-size:14px; text-align:left; display:flex; gap:10px; align-items:flex-start; }
.pk-dialog .btns { display:flex; gap:10px; justify-content:center; flex-wrap:wrap; margin-top:16px; }
.pk-goals-list { text-align:left; margin: 12px 0; display:flex; flex-direction:column; gap:8px; }
.pk-goals-list div { display:flex; gap:10px; align-items:center; font-weight:700; font-size:14px; background: rgba(143,211,255,0.18); border-radius:12px; padding:8px 10px; }
.pk-toolchips { display:flex; gap:6px; justify-content:center; flex-wrap:wrap; margin-top:6px; }
.pk-chip { display:flex; align-items:center; gap:4px; font-size:12px; font-weight:800; background: rgba(255,255,255,0.8); border:2px solid rgba(74,63,92,0.1); border-radius:99px; padding:3px 9px 3px 4px; }
.pk-stars { display:flex; justify-content:center; gap:10px; margin: 8px 0 6px; }
.pk-stars .s { color:#e6e0ee; transform: scale(.6); opacity:.5; transition: all .4s cubic-bezier(.2,1.6,.4,1); }
.pk-stars .s.got { color:#ffd45e; transform: scale(1); opacity:1; filter: drop-shadow(0 4px 6px rgba(232,172,63,0.5)); }
.pk-stars .s.mid { margin-top:-14px; }
.pk-checks { text-align:left; display:flex; flex-direction:column; gap:6px; margin: 10px auto; max-width: 320px; }
.pk-checks div { display:flex; gap:8px; align-items:center; font-size:14px; font-weight:700; }
.pk-checks .ok { color:#3f8a55; } .pk-checks .no { color:#b3a7c2; }
.pk-set { display:flex; flex-direction:column; gap:10px; margin: 14px 0 4px; }
.pk-set label { display:flex; justify-content:space-between; align-items:center; font-weight:800; font-size:15px; background: rgba(255,255,255,0.7); border-radius:14px; padding:8px 12px; }
.pk-seg { display:flex; gap:4px; }
.pk-seg button { border:2px solid rgba(74,63,92,0.15); background:#fff; border-radius:10px; padding:5px 10px; font-weight:800; cursor:pointer; font-size:13px; }
.pk-seg button.on { background:#ffe3ea; border-color:#ff8fa3; }
.pk-switch { width:52px; height:30px; border-radius:99px; border:0; background:#ddd5e8; position:relative; cursor:pointer; transition: background .2s; }
.pk-switch::after { content:""; position:absolute; top:3px; left:3px; width:24px; height:24px; border-radius:50%; background:#fff; box-shadow: 0 2px 4px rgba(0,0,0,0.2); transition: left .2s; }
.pk-switch.on { background:#7ee0b0; } .pk-switch.on::after { left:25px; }

.pk-map { position:absolute; inset:0; overflow:auto; padding: 14px 14px 30px; background: rgba(255,250,244,0.35); backdrop-filter: blur(3px); }
.pk-maphead { display:flex; align-items:center; gap:12px; max-width: 1100px; margin: 0 auto 12px; }
.pk-maphead h2 { margin:0; font-size: 26px; font-weight:900; flex:1; }
.pk-total { display:flex; gap:6px; align-items:center; font-weight:900; font-size:18px; padding:6px 12px; }
.pk-regions { display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap:16px; max-width:1100px; margin:0 auto; }
.pk-region { padding:16px; position:relative; overflow:hidden; }
.pk-region.r0 { background: linear-gradient(160deg, rgba(220,250,225,0.95), rgba(255,248,226,0.95)); }
.pk-region.r1 { background: linear-gradient(160deg, rgba(255,226,214,0.95), rgba(226,214,250,0.95)); }
.pk-region h3 { margin:0; font-size:22px; font-weight:900; }
.pk-region .blurb { margin: 2px 0 8px; font-size:13px; font-weight:700; color: var(--ink2); }
.pk-region .locked { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; flex-direction:column; gap:6px; background: rgba(255,255,255,0.55); font-weight:900; z-index:2; backdrop-filter: blur(2px); }
.pk-nodes { position:relative; width:100%; aspect-ratio: 1.45; }
.pk-nodes svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
.pk .pk-node { position:absolute; transform: translate(-50%,-50%); width:58px; height:58px; border-radius:50%; border:3px solid #fff; cursor:pointer; font-weight:900; font-size:20px; display:flex; align-items:center; justify-content:center;
  box-shadow: 0 4px 0 rgba(74,63,92,0.25), 0 8px 18px rgba(74,63,92,0.18); transition: transform .12s; color:#fff; text-shadow: 0 2px 0 rgba(0,0,0,0.18); }
.pk-node:hover { transform: translate(-50%,-54%) scale(1.06); }
.pk-node.r0 { background: radial-gradient(circle at 35% 30%, #a6f0cb, #4fbf8a); }
.pk-node.r1 { background: radial-gradient(circle at 35% 30%, #ffc29e, #ef7a5a); }
.pk-node.lock { background: #d9d2e3; cursor:default; color:#fff; }
.pk-node.next { animation: pkPulse 1.4s ease-in-out infinite; }
@keyframes pkPulse { 0%,100% { box-shadow: 0 4px 0 rgba(74,63,92,0.25), 0 0 0 0 rgba(255,143,163,0.6) } 50% { box-shadow: 0 4px 0 rgba(74,63,92,0.25), 0 0 0 10px rgba(255,143,163,0) } }
.pk-node .st { position:absolute; bottom:-17px; left:50%; transform:translateX(-50%); display:flex; gap:1px; }
.pk-node .nm { position:absolute; top:-20px; left:50%; transform:translateX(-50%); font-size:11px; white-space:nowrap; color: var(--ink); text-shadow:none; background: rgba(255,255,255,0.85); padding:1px 7px; border-radius:99px; font-weight:800; }
.pk-sandcard { max-width:1100px; margin: 16px auto 0; padding:14px 16px; display:flex; align-items:center; gap:14px; flex-wrap:wrap; }
.pk-sandcard div { flex:1; min-width: 200px; }
.pk-sandcard b { font-size:18px; }

@media (max-width: 640px) {
  .pk-goal { min-width: 0; max-width: 58vw; padding: 8px 10px; }
  .pk-goal h3 { font-size: 13px; }
  .pk-g { font-size: 12px; }
  .pk-tool { width:56px; height:62px; }
  .pk-btn.sq { width:40px; height:40px; }
  .pk-speed button { min-width:34px; height:34px; }
  .pk-card { bottom: 88px; width: 200px; }
  .pk-tip { bottom: 86px; }
  .pk-coins { font-size: 16px; }
  .pk-coins .par { display:none; }
  .pk-toast { top:auto; bottom: 92px; }
  .pk-dialog { padding: 16px 14px 14px; }
  .pk-dialog h2 { font-size: 22px; }
  .pk-dialog p { font-size: 14px; margin: 6px 0; }
  .pk-goals-list { margin: 8px 0; gap:6px; }
  .pk-btn.big { font-size:18px; padding: 11px 22px; min-width: 170px; }
  .pk-g .pk-small { display:none; }
}
`;
