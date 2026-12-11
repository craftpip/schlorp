// Scoped styles for the Taste Lab menus and overlays (all classes tl-*).
export const CSS = `
.tl-root{overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:none;background:#3a2418;
  font-family:ui-rounded,"SF Pro Rounded","Nunito","Varela Round","Arial Rounded MT Bold",system-ui,sans-serif;color:#4a2e1a;
  -webkit-tap-highlight-color:transparent}
.tl-canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.tl-screen{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;overflow:auto}
.tl-btn{font:inherit;font-weight:800;font-size:16px;letter-spacing:.2px;color:#4a2e1a;background:#fff4df;border:none;border-radius:16px;
  padding:12px 22px;min-height:46px;cursor:pointer;box-shadow:0 4px 0 #c98b4f,0 8px 18px rgba(60,25,5,.25);
  transition:transform .08s ease,box-shadow .08s ease,background .15s}
.tl-btn:hover{background:#fffaf0;transform:translateY(-1px)}
.tl-btn:active{transform:translateY(3px);box-shadow:0 1px 0 #c98b4f,0 3px 8px rgba(60,25,5,.25)}
.tl-btn:focus-visible{outline:3px solid #ffd24a;outline-offset:3px}
.tl-primary{background:#ff6b5a;color:#fff;box-shadow:0 4px 0 #b8382c,0 8px 18px rgba(120,20,10,.3);text-shadow:0 1px 0 rgba(0,0,0,.15)}
.tl-primary:hover{background:#ff7d6d}
.tl-primary:active{box-shadow:0 1px 0 #b8382c}
.tl-big{font-size:22px;padding:14px 40px;min-height:58px;border-radius:20px}
.tl-small{font-size:14px;padding:8px 14px;min-height:38px;border-radius:12px}
.tl-btn kbd{font:inherit;font-size:11px;background:rgba(74,46,26,.12);border-radius:6px;padding:2px 6px;margin-left:6px}
.tl-toggles{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.tl-toggle{font:inherit;font-weight:800;font-size:14px;display:flex;align-items:center;gap:8px;border:none;border-radius:999px;
  padding:8px 14px 8px 8px;background:rgba(255,244,223,.92);color:#4a2e1a;cursor:pointer;box-shadow:0 3px 0 #c98b4f}
.tl-toggle .knob{width:30px;height:18px;border-radius:9px;background:#cdb9a2;position:relative;transition:background .15s}
.tl-toggle .knob::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .15s}
.tl-toggle.on .knob{background:#7bc950}
.tl-toggle.on .knob::after{left:14px}
.tl-total{display:inline-flex;align-items:center;gap:6px;font-weight:900;color:#fff3e0;font-size:15px;text-shadow:0 2px 0 rgba(60,25,5,.4)}
.tl-stars{display:inline-flex;gap:2px}
.tl-stars svg path{fill:rgba(60,30,15,.35);stroke:rgba(255,240,220,.5);stroke-width:1.2}
.tl-stars svg.on path{fill:#ffd24a;stroke:#b8791a}

/* title */
.tl-title{justify-content:center;gap:4vh;padding:20px 16px 24vh}
.tl-logo{text-align:center}
.tl-logo-main{font-size:clamp(48px,12vw,118px);font-weight:900;line-height:.95;letter-spacing:2px;display:flex;justify-content:center}
.tl-logo-main span{display:inline-block;color:#9be15d;-webkit-text-stroke:3px #2c5a17;
  text-shadow:0 6px 0 #2c5a17,0 10px 24px rgba(40,60,10,.45),inset 0 0 0 #fff;animation:tl-wob 2.6s ease-in-out infinite;paint-order:stroke fill}
@keyframes tl-wob{0%,100%{transform:translateY(0) scale(1,1)}40%{transform:translateY(-6px) scale(.95,1.07)}60%{transform:translateY(0) scale(1.06,.94)}}
.tl-logo-sub{margin-top:8px;display:inline-block;font-size:clamp(20px,4.5vw,36px);font-weight:900;color:#fff;background:#ff6b5a;
  padding:4px 22px 6px;border-radius:14px;transform:rotate(-3deg);box-shadow:0 5px 0 #b8382c,0 10px 20px rgba(100,20,10,.3)}
.tl-tag{margin:16px 0 0;font-weight:800;color:#5a3a20;font-size:clamp(14px,2.4vw,18px);text-shadow:0 1px 0 rgba(255,255,255,.6)}
.tl-menu{display:flex;flex-direction:column;align-items:stretch;gap:12px;min-width:min(280px,80vw)}
.tl-menu .tl-total{justify-content:center;color:#5a3a20;text-shadow:0 1px 0 rgba(255,255,255,.6)}

/* headers */
.tl-head{width:100%;max-width:1100px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px 4px;box-sizing:border-box}
.tl-head-title{text-align:center}
.tl-head h2{margin:0;font-size:clamp(24px,4vw,34px);font-weight:900;color:#fff7ea;text-shadow:0 3px 0 #5a2a14,0 6px 16px rgba(0,0,0,.35)}

/* map */
.tl-map-scroll{flex:1;width:100%;overflow:auto;display:flex;flex-direction:column;align-items:center;padding:10px 0 30px}
.tl-map-board{position:relative;flex:none;margin-top:6px}
.tl-map-path{position:absolute;inset:0;pointer-events:none;overflow:visible}
.tl-map-path path{fill:none;stroke:#fff1dc;stroke-width:10;stroke-linecap:round;stroke-dasharray:2 18;opacity:.85}
.tl-node{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:3px;background:none;border:none;
  cursor:pointer;font:inherit;color:#fff7ea;padding:0;width:110px}
.tl-node-disc{width:58px;height:58px;border-radius:50%;display:grid;place-items:center;font-size:24px;font-weight:900;color:#fff;
  background:radial-gradient(circle at 35% 30%,#b6ef7f,#6cbf3c 60%,#3f8a1f);box-shadow:0 5px 0 #2c5a17,0 10px 18px rgba(30,15,5,.4);
  border:3px solid #fff7ea;transition:transform .12s}
.tl-node:hover .tl-node-disc{transform:scale(1.08) translateY(-2px)}
.tl-node.done .tl-node-disc{background:radial-gradient(circle at 35% 30%,#ffe7a0,#ffc53d 60%,#d48a0e);box-shadow:0 5px 0 #8a5605,0 10px 18px rgba(30,15,5,.4)}
.tl-node.next .tl-node-disc{animation:tl-pulse 1.3s ease-in-out infinite}
@keyframes tl-pulse{0%,100%{box-shadow:0 5px 0 #2c5a17,0 0 0 0 rgba(255,240,180,.7)}50%{box-shadow:0 5px 0 #2c5a17,0 0 0 12px rgba(255,240,180,0)}}
.tl-node.locked{cursor:default}
.tl-node.locked .tl-node-disc{background:#8d7a6b;color:#5d4c40;box-shadow:0 5px 0 #54443a;border-color:#c9b8a5}
.tl-node-name{font-size:12px;font-weight:900;text-shadow:0 2px 0 rgba(50,20,5,.7);white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis}
.tl-map-help{color:#fff1dc;font-weight:700;font-size:13px;opacity:.85;text-align:center;padding:0 16px;margin-top:6px}

/* modal */
.tl-modal-wrap{position:absolute;inset:0;display:grid;place-items:center;background:rgba(40,18,8,.45);backdrop-filter:blur(2px);padding:16px;
  animation:tl-fade .18s ease-out;overflow:auto}
@keyframes tl-fade{from{opacity:0}to{opacity:1}}
.tl-modal{position:relative;background:#fff6e6;border-radius:26px;padding:22px 22px 20px;min-width:min(320px,88vw);max-width:min(460px,94vw);text-align:center;
  box-shadow:0 8px 0 #c98b4f,0 24px 60px rgba(40,15,5,.5);border:3px solid #f0d2a8;animation:tl-pop .28s cubic-bezier(.2,1.6,.4,1)}
@keyframes tl-pop{from{transform:scale(.7);opacity:0}to{transform:scale(1);opacity:1}}
.tl-modal h2{margin:2px 0 4px;font-size:30px;font-weight:900;color:#5a2a14}
.tl-sub{margin:0 0 6px;color:#8a6040;font-weight:700;font-size:14px}
.tl-modal-body{display:flex;flex-direction:column;gap:10px;margin-top:12px}
.tl-keys{font-size:12px;color:#8a6040;margin:4px 0 0;font-weight:700}
.tl-kicker{margin:0;text-transform:uppercase;letter-spacing:2px;font-size:13px;font-weight:900;color:#ff6b5a}
.tl-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:14px}

.tl-combo{overflow:hidden}
.tl-burst{position:absolute;left:50%;top:38%;width:600px;height:600px;margin:-300px 0 0 -300px;pointer-events:none;opacity:.5;
  background:repeating-conic-gradient(from 0deg,#ffe7a8 0 10deg,transparent 10deg 20deg);animation:tl-spin 9s linear infinite;
  -webkit-mask:radial-gradient(circle,#000 10%,transparent 60%);mask:radial-gradient(circle,#000 10%,transparent 60%)}
@keyframes tl-spin{to{transform:rotate(360deg)}}
.tl-combo > *:not(.tl-burst){position:relative}
.tl-pair{display:flex;align-items:center;gap:6px;justify-content:center}
.tl-pair span{font-weight:900;font-size:22px;color:#c98b4f}
.tl-pair.big{margin:10px 0 2px}
.tl-pair.big span{font-size:34px}
.tl-combo-desc{font-weight:800;font-size:16px;color:#4a2e1a;margin:4px 6px 10px}
.tl-combo .tl-btn{margin-top:8px}

.tl-bigstars{display:flex;justify-content:center;gap:12px;margin:14px 0 6px}
.tl-bigstar{display:flex;flex-direction:column;align-items:center;gap:4px;width:92px}
.tl-bigstar span{font-size:12px;font-weight:800;color:#8a6040}
.tl-bigstar path{fill:#e8d7bf;stroke:#c9ad88;stroke-width:1.2;transition:fill .2s}
.tl-bigstar.on svg{animation:tl-starpop .45s cubic-bezier(.2,1.8,.4,1)}
.tl-bigstar.on path{fill:#ffd24a;stroke:#b8791a}
.tl-bigstar.wait svg{opacity:.35}
@keyframes tl-starpop{0%{transform:scale(.2) rotate(-40deg)}100%{transform:scale(1) rotate(0)}}
.tl-stats{display:flex;justify-content:center;gap:28px;margin:6px 0}
.tl-stats div{display:flex;flex-direction:column;align-items:center}
.tl-stats small{font-size:11px;text-transform:uppercase;letter-spacing:1.5px;font-weight:900;color:#a07850}
.tl-stats b{font-size:24px;font-weight:900;color:#4a2e1a;font-variant-numeric:tabular-nums}
.tl-stats em{font-style:normal;font-size:11px;font-weight:900;color:#fff;background:#7bc950;border-radius:8px;padding:1px 7px;margin-top:2px}

/* book */
.tl-book-wrap{background:rgba(40,18,8,.25)}
.tl-book{width:min(980px,94%);background:#fff6e6;border-radius:24px;padding:18px clamp(14px,3vw,30px) 26px;margin:10px 0 30px;
  box-shadow:0 8px 0 #c98b4f,0 24px 60px rgba(40,15,5,.45);border:3px solid #f0d2a8;position:relative;
  background-image:repeating-linear-gradient(#fff6e6 0 31px,#f3e2c6 31px 32px)}
.tl-book::before{content:"";position:absolute;top:-6px;right:40px;width:26px;height:70px;background:#ff6b5a;border-radius:0 0 6px 6px;
  clip-path:polygon(0 0,100% 0,100% 100%,50% 82%,0 100%)}
.tl-book h3{margin:6px 0 4px;font-size:22px;font-weight:900;color:#5a2a14}
.tl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px;margin:10px 0 18px}
.tl-card{display:flex;gap:12px;align-items:center;background:#fffaf2;border:2px solid #f0d2a8;border-radius:18px;padding:10px 14px;
  box-shadow:0 3px 0 #e6c79c}
.tl-card b{font-size:17px;font-weight:900;color:#4a2e1a}
.tl-card p{margin:3px 0 0;font-size:13.5px;font-weight:700;color:#7a5638;line-height:1.3}
.tl-card.unknown{background:#f4e8d6;border-style:dashed}
.tl-card.unknown b{color:#9a8068}
.tl-card.recipe .tl-pair{flex:none}
.tl-icon{display:block;flex:none}

/* in-game */
.tl-pause-btn{position:absolute;top:12px;right:12px;width:44px;height:44px;border-radius:14px;border:none;background:rgba(48,28,22,.55);
  display:flex;align-items:center;justify-content:center;gap:5px;cursor:pointer}
.tl-pause-btn span{width:5px;height:17px;border-radius:3px;background:#fff3e0}
.tl-pause-btn:hover{background:rgba(48,28,22,.75)}
.tl-touch{position:absolute;left:0;right:0;bottom:0;height:0;pointer-events:none}
.tl-pad{position:absolute;left:max(14px,env(safe-area-inset-left));bottom:max(16px,env(safe-area-inset-bottom));width:132px;height:132px;border-radius:50%;
  background:rgba(255,244,223,.18);border:2px solid rgba(255,244,223,.35);pointer-events:auto;touch-action:none;backdrop-filter:blur(1px)}
.tl-pad-arrow{position:absolute;color:rgba(255,244,223,.75);font-size:15px;line-height:1}
.tl-pad-arrow.l{left:10px;top:50%;transform:translateY(-50%)}
.tl-pad-arrow.r{right:10px;top:50%;transform:translateY(-50%)}
.tl-pad-arrow.u{top:9px;left:50%;transform:translateX(-50%);font-size:12px}
.tl-pad-arrow.d{bottom:9px;left:50%;transform:translateX(-50%);font-size:12px}
.tl-knob{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;
  background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.75),rgba(255,244,223,.4));box-shadow:0 3px 10px rgba(0,0,0,.25)}
.tl-tbtns{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));width:170px;height:150px;pointer-events:none}
.tl-tbtn{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;border:2px solid rgba(255,244,223,.5);font:inherit;font-weight:900;
  color:#fff7ea;text-shadow:0 1px 2px rgba(0,0,0,.4);display:grid;place-items:center;-webkit-user-select:none;user-select:none}
.tl-tbtn:active{transform:scale(.92)}
.tl-tbtn.jump{right:0;bottom:0;width:82px;height:82px;font-size:15px;background:rgba(122,201,80,.55)}
.tl-tbtn.spit{right:94px;bottom:2px;width:60px;height:60px;font-size:12px;background:rgba(255,107,90,.5)}
.tl-tbtn.act{right:62px;bottom:84px;width:62px;height:62px;font-size:11px;background:rgba(255,244,223,.18);opacity:.65}
.tl-tbtn.act.ready{background:rgba(255,210,74,.6);opacity:1}
.tl-restart-btn{position:absolute;top:12px;right:64px;width:44px;height:44px;border-radius:14px;border:none;background:rgba(48,28,22,.55);
  color:#fff3e0;font-size:22px;font-weight:900;cursor:pointer;line-height:1}
@media (max-width:520px){.tl-btn{font-size:15px}.tl-big{font-size:20px}}
`;
