import { NavLink, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import PatternPad from "./components/PatternPad.jsx";
import SameNamePrompt from "./components/SameNamePrompt.jsx";
import { lazy, Suspense } from "react";

// Logged-out decoys: the Memo to-do page and full-screen games. Each game
// loads only when its tab is opened (they are big).
const TasteLab = lazy(() => import("./components/decoy/tastelab/index.jsx"));
const GutFeeling = lazy(() => import("./components/decoy/gutfeeling/index.jsx"));
const SlurpEcho = lazy(() => import("./components/decoy/slurpecho/index.jsx"));
const PuddleKingdom = lazy(() => import("./components/decoy/puddlekingdom/index.jsx"));
const BlobGame = lazy(() => import("./components/decoy/BlobGame.jsx"));
const DECOY_GAMES = { tastelab: TasteLab, gut: GutFeeling, echo: SlurpEcho, puddle: PuddleKingdom, blob: BlobGame };
const DECOY_TABS = [["memo", "Memo", "bi-check2-square"], ["tastelab", "The Taste Lab", "bi-cup-hot"], ["gut", "Gut Feeling", "bi-emoji-dizzy"], ["echo", "Slurp Echo", "bi-arrow-repeat"], ["puddle", "Puddle Kingdom", "bi-droplet-half"], ["blob", "Schlorp the Blob", "bi-circle-fill"]];
const DECOY_TITLES = { memo: "Memo", tastelab: "Schlorp: The Taste Lab", gut: "Gut Feeling", echo: "Slurp Echo", puddle: "Puddle Kingdom", blob: "Schlorp the Blob" };
import SetupWizard, { setupSkipped } from "./components/SetupWizard.jsx";
import { usePlaylists } from "./store/PlaylistsContext.jsx";


if (typeof window !== "undefined" && !window._schlorpFetchPatched) {
  window._schlorpFetchPatched = true;
  const _origFetch = window.fetch.bind(window);
  window.fetch = (url, opts = {}) => {
    try {
      // Logins carry a random session token — the password itself is never
      // stored in the browser (plan 040).
      const st = localStorage.getItem("schlorp_session_token") || "";
      if (st) opts = { ...opts, headers: { ...(opts.headers || {}), "x-schlorp-session": st } };
    } catch {}
    return _origFetch(url, opts).then((r) => {
      // The server ended this session (idle logout, restart): show the login
      // rather than a panel whose videos silently fail to load.
      if (r.status === 401 && r.headers.get("X-Schlorp-Auth") === "required") {
        try { window.dispatchEvent(new Event("schlorp-session-ended")); } catch {}
      }
      return r;
    });
  };
}

export default function App() {
  const [health, setHealth] = useState({ busy: false, browserReady: false });
  const [auth, setAuth] = useState({ checking: true, protected: false, authed: false });
  // First-run wizard state from /api/setup/state (no panel password yet).
  const [setup, setSetup] = useState(null);
  const [pw, setPw] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  // Login box: both methods available; preferLogin picks the first tab.
  const [loginMethods, setLoginMethods] = useState({ loginPattern: null, preferLogin: "password" });
  const [loginTab, setLoginTab] = useState("password");
  const [hasFlagged, setHasFlagged] = useState(false);
  const [footerClicks, setFooterClicks] = useState(0);
  const [decoyTab, setDecoyTabState] = useState(() => { try { const v = localStorage.getItem("schlorp_decoy_tab"); return DECOY_TITLES[v] ? v : "memo"; } catch { return "memo"; } });
  const setDecoyTab = (v) => { setDecoyTabState(v); try { localStorage.setItem("schlorp_decoy_tab", v); } catch {} };

  // --- Memo decoy: polished todo (localStorage only, looks real) ---
  const TODO_DEFAULTS = [
    { id: "t1", text: "Buy groceries — milk, eggs, sourdough", done: false, group: "Personal" },
    { id: "t2", text: "Review Atlas kickoff notes with Priya", done: false, group: "Work" },
    { id: "t3", text: "Japan trip: book ryokan for Apr 14", done: false, group: "Personal" },
    { id: "t4", text: "Weekly review — fill habit tracker", done: true, group: "Personal" },
    { id: "t5", text: "Read Deep Work Ch. 3 — take notes", done: false, group: "Reading" },
    { id: "t6", text: "Draft side-project RFC", done: true, group: "Ideas" },
  ];
  const GROUP_DEFAULTS = ["Inbox", "Work", "Personal", "Reading", "Ideas"];
  const [todos, setTodos] = useState(() => {
    try {
      const raw = localStorage.getItem("haven_todos_v1");
      if (raw != null) { const p = JSON.parse(raw); if (Array.isArray(p)) return p; }
    } catch {}
    return TODO_DEFAULTS;
  });
  const [todoGroups, setTodoGroups] = useState(() => {
    try {
      const raw = localStorage.getItem("haven_todo_groups_v1");
      if (raw != null) { const p = JSON.parse(raw); if (Array.isArray(p)) return p.length ? p : GROUP_DEFAULTS; }
    } catch {}
    return GROUP_DEFAULTS;
  });
  const [newTodoText, setNewTodoText] = useState("");
  const [newTodoGroup, setNewTodoGroup] = useState("Inbox");
  const [todoFilter, setTodoFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("All");
  const [newGroupName, setNewGroupName] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editingText, setEditingText] = useState("");
  useEffect(() => { try { localStorage.setItem("haven_todos_v1", JSON.stringify(todos)); } catch {} }, [todos]);
  useEffect(() => { try { localStorage.setItem("haven_todo_groups_v1", JSON.stringify(todoGroups)); } catch {} }, [todoGroups]);
  const startEdit = (t) => { setEditingId(t.id); setEditingText(t.text); };
  const cancelEdit = () => { setEditingId(null); setEditingText(""); };
  const saveEdit = () => {
    const txt = String(editingText || "").trim();
    if (!txt) return cancelEdit();
    setTodos((prev) => prev.map((x) => (x.id === editingId ? { ...x, text: txt } : x)));
    cancelEdit();
  };
  useEffect(() => {
    fetch("/api/auth/status").then((r) => r.json()).then((j) => {
      if (!j.protected) {
        // No password yet: fresh install (or lost settings) — maybe show the wizard.
        fetch("/api/setup/state").then((r) => r.json()).then((s) => {
          if (s && s.ok && s.needsSetup && !setupSkipped()) setSetup(s);
        }).catch(() => {}).finally(() => setAuth({ checking: false, protected: false, authed: true }));
      }
      else {
        // Older builds saved the password itself: trade it for a session
        // token once, then delete it from the browser.
        const t2 = localStorage.getItem("schlorp_panel_pw") || localStorage.getItem("schlorp_admin_pw") || "";
        localStorage.removeItem("schlorp_panel_pw");
        localStorage.removeItem("schlorp_admin_pw");
        const tok = localStorage.getItem("schlorp_session_token") || "";
        if (tok) {
          fetch("/api/auth/session").then((r) => r.json().catch(() => ({})).then((j2) => {
            if (r.ok && j2.ok) {
              try { if (!localStorage.getItem("schlorp_last_activity")) localStorage.setItem("schlorp_last_activity", String(Date.now())); } catch {}
              setAuth({ checking: false, protected: true, authed: true });
            }
            else { localStorage.removeItem("schlorp_session_token"); setAuth({ checking: false, protected: true, authed: false }); }
          })).catch(() => setAuth({ checking: false, protected: true, authed: false }));
        }
        else if (!t2) setAuth({ checking: false, protected: true, authed: false });
        else fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: t2 }) }).then((r) => r.json().catch(() => ({})).then((j3) => {
          if (r.ok && j3.ok) { if (j3.token) localStorage.setItem("schlorp_session_token", j3.token); setAuth({ checking: false, protected: true, authed: true }); }
          else setAuth({ checking: false, protected: true, authed: false });
        })).catch(() => setAuth({ checking: false, protected: true, authed: false }));
      }
    // If the status check itself fails, show the login rather than an
    // empty panel (the server enforces auth either way).
    }).catch(() => setAuth({ checking: false, protected: true, authed: false }));
  }, []);
  useEffect(() => {
    document.title = auth.protected && !auth.authed ? DECOY_TITLES[decoyTab] || "Memo" : "Memo";
  }, [auth.protected, auth.authed, decoyTab]);
  const doLogin = async (e) => {
    e.preventDefault(); setPwErr("");
    const r = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) { if (j.token) localStorage.setItem("schlorp_session_token", j.token); localStorage.setItem("schlorp_last_activity", String(Date.now())); setShowLogin(false); setPwErr(""); setAuth({ checking: false, protected: true, authed: true }); setPw(""); }
    else setPwErr(j.error || "Invalid password");
  };
  // Pattern login: rejections bubble to the pad (red flash + message).
  const doPatternLogin = async (pattern) => {
    const r = await fetch("/api/auth/pattern", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pattern }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || "Wrong pattern");
    if (j.token) localStorage.setItem("schlorp_session_token", j.token);
    localStorage.setItem("schlorp_last_activity", String(Date.now()));
    setTimeout(() => { setShowLogin(false); setPwErr(""); setAuth({ checking: false, protected: true, authed: true }); }, 350);
  };
  useEffect(() => {
    if (!showLogin) return;
    fetch("/api/auth/methods").then((r) => r.json()).then((j) => {
      if (!j || !j.ok) return;
      setLoginMethods({ loginPattern: j.loginPattern, preferLogin: j.preferLogin, minDots: j.minDots });
      setLoginTab(j.loginPattern && j.preferLogin === "pattern" ? "pattern" : "password");
    }).catch(() => {});
  }, [showLogin]);
  const doLogout = () => { fetch("/api/auth/logout", { method: "POST" }); localStorage.removeItem("schlorp_admin_pw"); localStorage.removeItem("schlorp_panel_pw"); localStorage.removeItem("schlorp_session_token"); localStorage.removeItem("schlorp_last_activity"); setShowLogin(false); setPw(""); setPwErr(""); setAuth({ checking: false, protected: true, authed: false }); };

  // "Log out after idle" (Settings → Password & pattern; 0 = never). The
  // server enforces it too; this logs the page out at the same moment.
  const [idleMins, setIdleMins] = useState(0);
  useEffect(() => {
    if (!auth.protected || !auth.authed) return;
    const load = () => fetch("/api/security").then((r) => r.json()).then((j) => { if (j && j.ok) setIdleMins(Number(j.autoLockMinutes) || 0); }).catch(() => {});
    load();
    window.addEventListener("schlorp-security-changed", load);
    return () => window.removeEventListener("schlorp-security-changed", load);
  }, [auth.protected, auth.authed]);
  useEffect(() => {
    if (!auth.protected || !auth.authed || !idleMins) return;
    const expired = () => {
      try {
        const last = Number(localStorage.getItem("schlorp_last_activity") || 0);
        return !!last && Date.now() - last > idleMins * 60000;
      } catch { return false; }
    };
    // Coming back to a tab after the idle limit: the first click/key must log
    // out, not count as fresh activity (background tabs run the timer late).
    const touch = () => {
      if (expired()) { doLogout(); return; }
      try { localStorage.setItem("schlorp_last_activity", String(Date.now())); } catch {}
    };
    const events = ["keydown", "click", "mousedown", "touchstart", "scroll"];
    events.forEach((ev) => document.addEventListener(ev, touch, { passive: true, capture: true }));
    const check = () => { if (expired()) doLogout(); };
    const t = setInterval(check, 30000);
    check();
    return () => { events.forEach((ev) => document.removeEventListener(ev, touch, { capture: true })); clearInterval(t); };
  }, [auth.protected, auth.authed, idleMins]);
  // Session ended on the server (idle logout, restart, logged out elsewhere):
  // any API call answers 401 → back to the login. Re-check whenever the tab
  // becomes visible again, before the user starts clicking around.
  useEffect(() => {
    if (!auth.protected || !auth.authed) return;
    const ended = () => doLogout();
    const probe = () => { if (document.visibilityState === "visible") fetch("/api/auth/session").catch(() => {}); };
    window.addEventListener("schlorp-session-ended", ended);
    document.addEventListener("visibilitychange", probe);
    window.addEventListener("focus", probe);
    return () => {
      window.removeEventListener("schlorp-session-ended", ended);
      document.removeEventListener("visibilitychange", probe);
      window.removeEventListener("focus", probe);
    };
  }, [auth.protected, auth.authed]);

  // Hidden login hotkey when logged out: Ctrl+Shift+L -> open login modal, Esc -> close
  useEffect(() => {
    if (!auth.protected || auth.authed) return;
    const onKey = (e) => {
      if (e.key === "Escape" && showLogin) { setShowLogin(false); setPwErr(""); }
      if (e.ctrlKey && e.shiftKey && String(e.key).toLowerCase() === "l") { e.preventDefault(); setShowLogin(true); setPwErr(""); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [auth.protected, auth.authed, showLogin]);

  useEffect(() => {
    if (!auth.protected || !auth.authed) return;
    const down = new Set();
    const isEsc = (e) => e.code === "Escape" || e.key === "Escape";
    const isTilde = (e) => e.code === "Backquote" || e.key === "~" || e.key === "`";
    const onKeyDown = (e) => {
      if (isEsc(e)) down.add("Escape");
      if (isTilde(e)) down.add("Backquote");
      if (down.has("Escape") && down.has("Backquote")) { e.preventDefault(); down.clear(); doLogout(); }
    };
    const onKeyUp = (e) => {
      if (isEsc(e)) down.delete("Escape");
      if (isTilde(e)) down.delete("Backquote");
    };
    const onBlur = () => down.clear();
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => { document.removeEventListener("keydown", onKeyDown); document.removeEventListener("keyup", onKeyUp); window.removeEventListener("blur", onBlur); };
  }, [auth.protected, auth.authed]);

  useEffect(() => {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws`);
    ws.onmessage = (e) => {
      try {
        const m = JSON.parse(e.data);
        if (m.type === "health") setHealth(m);
        // Encrypt/Decrypt folder finished (any tab or device): pages inside a
        // renamed folder follow it (Media listens; dedupes by job id).
        if (m.type === "media:lock" && m.job && m.job.status !== "running" && Array.isArray(m.job.dirMoves) && m.job.dirMoves.length) {
          window.dispatchEvent(new CustomEvent("schlorp:folders-moved", { detail: { jobId: m.job.id, moves: m.job.dirMoves } }));
        }
      } catch {}
    };
    return () => ws.close();
  }, []);
  useEffect(() => {
    if (auth.protected && !auth.authed) return;
    const check = async () => {
      try {
        const r = await fetch("/sync-config");
        const j = await r.json();
        const lists = j.lists || {};
        // Only configured lists count: stale state for removed lists must not flag the tab.
        const configuredUrls = new Set(
          (j.config?.savedLists || []).map((l) => String(l?.url || "").trim()).filter(Boolean)
        );
        const flagged = Object.entries(lists).some(
          ([url, v]) => v && v.paused && configuredUrls.has(String(url).trim())
        );
        setHasFlagged(!!flagged);
      } catch { setHasFlagged(false); }
    };
    check();
    const t = setInterval(check, 5000);
    return () => clearInterval(t);
  }, [auth.protected, auth.authed]);
  // The playlist store sits above the login screen and loads once when the
  // page opens -- before login that request is refused and the list stays
  // empty. Load it again as soon as the session exists.
  const { refresh: refreshPlaylists } = usePlaylists();
  useEffect(() => {
    if (auth.checking || !auth.authed) return;
    refreshPlaylists();
  }, [auth.checking, auth.authed, refreshPlaylists]);
  if (auth.checking) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg)" }} />
    );
  }
  if (setup) {
    return (
      <SetupWizard
        state={setup}
        onDone={(token) => {
          if (token) localStorage.setItem("schlorp_session_token", token);
          localStorage.setItem("schlorp_last_activity", String(Date.now()));
          setSetup(null);
          setAuth({ checking: false, protected: true, authed: true });
        }}
        onSkip={() => setSetup(null)}
      />
    );
  }
  if (auth.protected && !auth.authed) {
    return (
      <div className="decoy-shell" style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", justifyContent: "center", padding: "24px 16px" }}>
        <div className="decoy-pane" style={{ width: "100%", maxWidth: 720, padding: "0 18px", boxSizing: "border-box" }}>
          {/* Decoy tabs (for now: try each decoy). Login stays on Ctrl+Shift+L everywhere. */}
          {(() => {
            const tabs = (
              <div data-testid="decoy-tabs" style={{ display: "flex", gap: 6, flexWrap: "nowrap", overflowX: "auto", alignItems: "center", scrollbarWidth: "none" }}>
                {DECOY_TABS.map(([k, label, icon]) => (
                  <button key={k} type="button" data-testid={`decoy-tab-${k}`} className={`btn btn-sm ${decoyTab === k ? "btn-primary" : "btn-outline-secondary"}`} style={{ borderRadius: 99, fontSize: 12, padding: "4px 11px", whiteSpace: "nowrap", flex: "0 0 auto" }} onClick={() => setDecoyTab(k)}><i className={`bi ${icon}`} /> {label}</button>
                ))}
              </div>
            );
            if (decoyTab === "memo") return <div style={{ marginBottom: 16 }}>{tabs}</div>;
            // Games fill the whole window (and can go true fullscreen).
            const toggleFs = () => {
              try {
                if (document.fullscreenElement) document.exitFullscreen();
                else document.documentElement.requestFullscreen({ navigationUI: "hide" });
              } catch {}
            };
            return (
              <div data-testid="decoy-game-screen" style={{ position: "fixed", inset: 0, zIndex: 40, background: "#0b0d12", display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", flex: "0 0 auto" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>{tabs}</div>
                  <button type="button" data-testid="decoy-fullscreen" className="btn btn-sm btn-outline-secondary" title="Fullscreen" onClick={toggleFs} style={{ flex: "0 0 auto", padding: "4px 9px" }}><i className="bi bi-arrows-fullscreen" /></button>
                </div>
                <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: "0 10px 10px" }}>
                  {(() => {
                    const Game = DECOY_GAMES[decoyTab];
                    return Game ? (
                      <Suspense fallback={<div style={{ flex: 1, display: "grid", placeItems: "center", color: "#94a3b8", fontSize: 13 }}>Loading…</div>}>
                        <Game key={decoyTab} />
                      </Suspense>
                    ) : null;
                  })()}
                </div>
              </div>
            );
          })()}
          {decoyTab === "memo" && (<>
          <div className="decoy-header" style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, paddingTop: 4 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, cursor: "default", userSelect: "none" }} title="Memo">
              <span style={{ width: 32, height: 32, borderRadius: 9, background: "linear-gradient(135deg,#6366f1,#8b5cf6)", display: "grid", placeItems: "center", color: "#fff", fontSize: 14 }}><i className="bi bi-check2-square" /></span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-.02em", color: "var(--text)", lineHeight: 1 }}>Memo</div>
                <div style={{ fontSize: 10, color: "var(--muted)", letterSpacing: ".14em", textTransform: "uppercase", fontWeight: 600, marginTop: 1 }}>Private workspace</div>
              </div>
            </div>
            <div className="decoy-nav" style={{ marginLeft: "auto", display: "flex", gap: 16, fontSize: 13, color: "var(--muted)", fontWeight: 500 }}>
              <span>Notes</span>
              <span>Archive</span>
              <span>About</span>
            </div>
          </div>

          <div className="card decoy-card" style={{ padding: 16, marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: "var(--text)", lineHeight: 1, display: "flex", alignItems: "center", gap: 8 }}><i className="bi bi-check2-square" style={{ color: "var(--accent)" }} /> Todo</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 3 }}>{todos.filter((t) => !t.done).length} to do · {todos.filter((t) => t.done).length} done</div>
              </div>
              <span style={{ fontSize: 11, color: "var(--faint)", background: "var(--surface-2)", border: "1px solid var(--border)", padding: "4px 9px", borderRadius: 99, fontWeight: 600, whiteSpace: "nowrap" }}>{todos.length} total</span>
            </div>

            <form
              className="decoy-add-form"
              onSubmit={(e) => {
                e.preventDefault();
                const txt = String(newTodoText || "").trim();
                if (!txt) return;
                const g = String(newTodoGroup || "Inbox").trim() || "Inbox";
                if (!todoGroups.includes(g)) { setTodoGroups((prev) => [...prev, g]); }
                setTodos((prev) => [{ id: `t${Date.now()}${Math.random().toString(36).slice(2, 4)}`, text: txt, done: false, group: g }, ...prev]);
                setNewTodoText("");
              }}
              style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap", alignItems: "center" }}
            >
              <input
                className="form-control decoy-add-input"
                value={newTodoText}
                onChange={(e) => setNewTodoText(e.target.value)}
                placeholder="Add a task…"
                aria-label="New task"
                style={{ flex: "1 1 200px", minWidth: 0, padding: "9px 12px", fontSize: 13.5 }}
              />
              <select
                value={newTodoGroup}
                onChange={(e) => setNewTodoGroup(e.target.value)}
                className="form-control decoy-group-select"
                aria-label="Group"
                style={{ flex: "0 1 148px", minWidth: 0, padding: "9px 10px", fontSize: 13 }}
              >
                {todoGroups.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <button type="submit" className="btn btn-primary decoy-add-btn" style={{ padding: "9px 16px", whiteSpace: "nowrap", flex: "0 0 auto" }}><i className="bi bi-plus-lg" /> Add</button>
            </form>

            <div className="decoy-filters" style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  { k: "all", l: "All" },
                  { k: "active", l: "To do" },
                  { k: "done", l: "Done" },
                ].map((f) => (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setTodoFilter(f.k)}
                    className={`btn btn-sm ${todoFilter === f.k ? "btn-primary" : "btn-outline-secondary"}`}
                    style={{ fontSize: 12, padding: "5px 10px", borderRadius: 99 }}
                  >
                    {f.l}
                    <span style={{ marginLeft: 6, fontSize: 10, opacity: .85, background: todoFilter === f.k ? "rgba(255,255,255,.22)" : "var(--surface-2)", padding: "1px 6px", borderRadius: 99 }}>
                      {f.k === "all" ? todos.length : f.k === "active" ? todos.filter((t) => !t.done).length : todos.filter((t) => t.done).length}
                    </span>
                  </button>
                ))}
              </div>
              <span style={{ flex: 1, minWidth: 8 }} />
              {todos.some((t) => t.done) && (
                <button type="button" data-testid="clear-done" className="btn btn-sm btn-outline-secondary" style={{ fontSize: 12, padding: "5px 10px" }} onClick={() => setTodos((prev) => prev.filter((t) => !t.done))}><i className="bi bi-trash" /> Clear done</button>
              )}
            </div>
          </div>

          <div className="decoy-groups" style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
            <div className="decoy-group-chips" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", flex: "1 1 auto", minWidth: 0 }}>
              {["All", ...todoGroups].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroupFilter(g)}
                  className="decoy-chip"
                  style={{ padding: "5px 11px", borderRadius: 99, fontSize: 12, fontWeight: groupFilter === g ? 600 : 500, whiteSpace: "nowrap", background: groupFilter === g ? "linear-gradient(135deg,var(--accent),var(--accent-2))" : "var(--surface)", color: groupFilter === g ? "#fff" : "var(--muted)", border: `1px solid ${groupFilter === g ? "transparent" : "var(--border)"}`, cursor: "pointer", boxShadow: groupFilter === g ? "0 2px 8px rgba(99,102,241,.35)" : "none" }}
                >
                  {g}
                </button>
              ))}
            </div>
            <div className="decoy-new-group" style={{ display: "flex", gap: 6, alignItems: "center", flex: "0 1 auto", minWidth: 0 }}>
              <input
                className="form-control"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="New group"
                aria-label="New group name"
                style={{ width: 128, minWidth: 0, padding: "6px 10px", fontSize: 12 }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const n = String(newGroupName || "").trim();
                    if (!n || todoGroups.includes(n)) return;
                    setTodoGroups((prev) => [...prev, n]);
                    setNewTodoGroup(n);
                    setGroupFilter(n);
                    setNewGroupName("");
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                style={{ fontSize: 12, padding: "6px 10px", whiteSpace: "nowrap" }}
                onClick={() => {
                  const n = String(newGroupName || "").trim();
                  if (!n || todoGroups.includes(n)) return;
                  setTodoGroups((prev) => [...prev, n]);
                  setNewTodoGroup(n);
                  setGroupFilter(n);
                  setNewGroupName("");
                }}
              >
                <i className="bi bi-folder-plus" /> Add group
              </button>
            </div>
          </div>

          {(() => {
            const filtered = todos.filter((t) => {
              if (groupFilter !== "All" && t.group !== groupFilter) return false;
              if (todoFilter === "active" && t.done) return false;
              if (todoFilter === "done" && !t.done) return false;
              return true;
            });
            if (!filtered.length) {
              return (
                <div className="card" style={{ padding: 28, textAlign: "center", color: "var(--muted)", marginBottom: 14 }}>
                  <div style={{ fontSize: 20, marginBottom: 6 }}><i className="bi bi-inbox" /></div>
                  <div style={{ fontWeight: 600, fontSize: 13, color: "var(--text)" }}>{todoFilter === "done" ? "No completed tasks" : todoFilter === "active" ? "All caught up" : groupFilter !== "All" ? `No tasks in ${groupFilter}` : "No tasks yet"}</div>
                  <div style={{ fontSize: 12.5, marginTop: 4 }}>{todoFilter === "all" ? "Add a task above to get started." : "Try switching filters."}</div>
                </div>
              );
            }
            const groupsToShow = groupFilter === "All" ? [...new Set(filtered.map((t) => t.group))] : [groupFilter];
            return (
              <div style={{ display: "grid", gap: 10, marginBottom: 14 }}>
                {groupsToShow.map((gname) => {
                  const items = filtered.filter((t) => t.group === gname);
                  if (!items.length) return null;
                  return (
                    <div key={gname} className="card decoy-group-card" style={{ overflow: "hidden" }}>
                      <div style={{ padding: "10px 14px", display: "flex", alignItems: "center", gap: 8, background: "var(--surface-2)", borderBottom: "1px solid var(--border)" }}>
                        <span style={{ width: 7, height: 7, borderRadius: 99, background: gname === "Work" ? "#6366f1" : gname === "Personal" ? "#0ea5e9" : gname === "Reading" ? "#f59e0b" : gname === "Ideas" ? "#8b5cf6" : "#94a3b8", display: "inline-block", flexShrink: 0 }} />
                        <span style={{ fontWeight: 700, fontSize: 12, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--text)" }}>{gname}</span>
                        <span style={{ fontSize: 11, color: "var(--muted)", background: "var(--surface)", border: "1px solid var(--border)", padding: "2px 7px", borderRadius: 99 }}>{items.filter((t) => !t.done).length} to do · {items.filter((t) => t.done).length} done</span>
                        {todoGroups.length > 1 && groupFilter === "All" && (
                          <button type="button" className="btn btn-sm btn-outline-secondary" style={{ marginLeft: "auto", fontSize: 11, padding: "3px 8px", flexShrink: 0 }} onClick={() => { if (confirm(`Remove group "${gname}"? Tasks will move to Inbox.`)) { setTodos((prev) => prev.map((t) => (t.group === gname ? { ...t, group: "Inbox" } : t))); setTodoGroups((prev) => prev.filter((x) => x !== gname)); if (newTodoGroup === gname) setNewTodoGroup("Inbox"); if (groupFilter === gname) setGroupFilter("All"); } }} title="Remove group" aria-label={`Remove ${gname}`}><i className="bi bi-trash" /></button>
                        )}
                      </div>
                      <div style={{ display: "grid" }}>
                        {items.map((t) => (
                          <div key={t.id} className="decoy-row" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderBottom: "1px solid var(--border)", background: t.done ? "var(--surface-2)" : "var(--surface)", opacity: t.done ? .82 : 1 }}>
                            <button
                              type="button"
                              aria-label={t.done ? "Mark as to do" : "Mark as done"}
                              onClick={() => setTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
                              style={{ width: 20, height: 20, borderRadius: 6, border: `1.5px solid ${t.done ? "#10b981" : "var(--border-strong)"}`, background: t.done ? "#10b981" : "var(--surface)", color: "#fff", display: "grid", placeItems: "center", flexShrink: 0, cursor: "pointer", fontSize: 12, lineHeight: 1, padding: 0 }}
                            >
                              {t.done && <i className="bi bi-check-lg" style={{ lineHeight: 1, fontSize: 11 }} />}
                            </button>
                            {editingId === t.id ? (
                              <input
                                className="form-control"
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Enter") saveEdit(); if (e.key === "Escape") cancelEdit(); }}
                                autoFocus
                                style={{ flex: 1, minWidth: 0, padding: "6px 10px", fontSize: 13 }}
                              />
                            ) : (
                              <span
                                onDoubleClick={() => startEdit(t)}
                                style={{ flex: 1, minWidth: 0, fontSize: 13.5, color: t.done ? "var(--muted)" : "var(--text)", textDecoration: t.done ? "line-through" : "none", wordBreak: "break-word", lineHeight: 1.4, cursor: "text" }}
                              >
                                {t.text}
                              </span>
                            )}
                            {groupFilter === "All" && editingId !== t.id && (
                              <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--faint)", background: "var(--surface-2)", border: "1px solid var(--border)", padding: "2px 6px", borderRadius: 99, whiteSpace: "nowrap", flexShrink: 0 }}>{t.group}</span>
                            )}
                            {editingId === t.id ? (
                              <>
                                <button type="button" className="btn btn-sm btn-primary" style={{ padding: "4px 10px", fontSize: 12, flexShrink: 0 }} onClick={saveEdit}>Save</button>
                                <button type="button" className="btn btn-sm btn-outline-secondary" style={{ padding: "4px 10px", fontSize: 12, flexShrink: 0 }} onClick={cancelEdit}>Cancel</button>
                              </>
                            ) : (
                              <>
                                <button type="button" className="btn btn-sm btn-outline-secondary decoy-edit-btn" style={{ padding: "5px 8px", fontSize: 12, flexShrink: 0, display: "grid", placeItems: "center", width: 28, height: 28 }} onClick={() => startEdit(t)} title="Edit" aria-label="Edit task"><i className="bi bi-pencil" style={{ fontSize: 12 }} /></button>
                                <button type="button" className="btn btn-sm btn-outline-secondary decoy-remove-btn" style={{ padding: "5px 8px", fontSize: 12, flexShrink: 0, display: "grid", placeItems: "center", width: 28, height: 28 }} onClick={() => setTodos((prev) => prev.filter((x) => x.id !== t.id))} title="Remove" aria-label="Remove task"><i className="bi bi-x-lg" style={{ fontSize: 12 }} /></button>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          <div className="card decoy-foot" style={{ padding: 12, display: "flex", alignItems: "center", gap: 10, background: "var(--surface-2)", marginBottom: 14 }}>
            <span style={{ width: 28, height: 28, borderRadius: 8, background: "rgba(16,185,129,.14)", color: "#10b981", display: "grid", placeItems: "center", fontSize: 13, flexShrink: 0 }}><i className="bi bi-shield-check" /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, fontSize: 12.5, color: "var(--text)" }}>All changes saved locally</div>
              <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{todos.length} tasks · {todos.filter((t) => !t.done).length} to do · stored on this device</div>
            </div>
            <div style={{ height: 6, width: 90, background: "var(--border)", borderRadius: 99, overflow: "hidden", flexShrink: 0 }}><div style={{ width: `${todos.length ? Math.round((todos.filter((t) => t.done).length / todos.length) * 100) : 0}%`, height: "100%", background: "linear-gradient(90deg,#6366f1,#8b5cf6)" }} /></div>
          </div>

          <div style={{ textAlign: "center", marginTop: 14, fontSize: 11, color: "var(--faint)", letterSpacing: ".02em", userSelect: "none" }}>
            <span style={{ cursor: "pointer" }} onClick={() => {
              const n = footerClicks + 1;
              if (n >= 5) { setShowLogin(true); setFooterClicks(0); }
              else setFooterClicks(n);
            }}>© 2026 Memo — Private workspace</span>
            <span style={{ margin: "0 8px", opacity: .4 }}>·</span>
            <span style={{ cursor: "default" }}>Privacy</span>
          </div>

          </>)}

          {showLogin && (
            <div onClick={() => { setShowLogin(false); setPwErr(""); }} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 50 }}>
              <div onClick={(e) => e.stopPropagation()} className="card" style={{ padding: 20, width: "100%", maxWidth: 320, boxShadow: "0 12px 32px rgba(0,0,0,.18)" }}>
                {loginMethods.loginPattern && (
                  <div data-testid="login-tabs" style={{ display: "flex", gap: 4, marginBottom: 12, padding: 3, borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                    {[["pattern", "Pattern", "bi-grid-3x3-gap"], ["password", "Password", "bi-key"]].map(([k, label, icon]) => (
                      <button key={k} type="button" data-testid={`login-tab-${k}`} className={`btn btn-sm ${loginTab === k ? "btn-primary" : "btn-link"}`} style={{ flex: 1, fontSize: 12, padding: "5px 8px", textDecoration: "none" }} onClick={() => { setLoginTab(k); setPwErr(""); }}><i className={`bi ${icon}`} /> {label}</button>
                    ))}
                  </div>
                )}
                {loginMethods.loginPattern && loginTab === "pattern" ? (
                  <PatternPad size={loginMethods.loginPattern.size} px={260} minDots={loginMethods.minDots || 8} hint="Draw your pattern" testId="login-pattern" onComplete={doPatternLogin} />
                ) : (
                  <>
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 10, color: "var(--text)" }}>Enter password</div>
                    <form onSubmit={doLogin} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input type="password" className="form-control" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" autoFocus style={{ flex: 1, padding: "9px 10px", fontSize: 13 }} />
                      <button type="submit" className="btn btn-primary btn-sm" style={{ padding: "9px 14px" }}>Continue</button>
                    </form>
                    {pwErr && <div style={{ color: "var(--danger)", fontSize: 11.5, marginTop: 8 }}>{pwErr}</div>}
                  </>
                )}
                <div style={{ marginTop: 10, textAlign: "right" }}>
                  <button type="button" className="btn btn-sm btn-outline-secondary" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => { setShowLogin(false); setPwErr(""); }}>Close</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="app-shell" style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", justifyContent: "center", padding: "24px 16px" }}>
      <div className="app-pane" style={{ width: "100%", maxWidth: 860, padding: "0 var(--pane-pad, 18px)", boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <img src="/logo.png" alt="schlorp logo" style={{ height: 36, width: "auto", display: "block", borderRadius: 10, transform: "translateY(-3px)" }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-.02em", color: "var(--text)", lineHeight: 1 }}>schlorp</div>
              <div style={{ fontSize: 10, color: "var(--muted)", letterSpacing: ".2em", textTransform: "uppercase", fontWeight: 600, marginTop: 2 }}>Private workspace</div>
            </div>
          </div>
          <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--muted)" }}>
            <span style={{ width: 8, height: 8, borderRadius: 99, background: health.busy ? "#f59e0b" : health.browserReady ? "#10b981" : "#64748b", display: "inline-block" }} />
            {health.busy ? "Working" : health.browserReady ? "Ready" : "Idle"}
          </span>
          {auth.protected && auth.authed && <button className="btn btn-sm btn-outline-secondary" style={{ marginLeft: 8 }} onClick={doLogout}><i className="bi bi-box-arrow-right" /> Logout</button>}
        </div>
        <nav className="app-nav" style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
          <NavLink to="/home" title="Dashboard" className={({ isActive }) => `btn btn-sm ${isActive ? "btn-primary" : "btn-outline-secondary"}`}><i className="bi bi-download" /> <span className="app-nav-label">Dashboard</span></NavLink>
          <NavLink to="/notes" title="Media" className={({ isActive }) => `btn btn-sm ${isActive ? "btn-primary" : "btn-outline-secondary"}`}><i className="bi bi-collection-play" /> <span className="app-nav-label">Media</span></NavLink>
          <NavLink to="/lists" title="Collections" className={({ isActive }) => `btn btn-sm ${isActive ? "btn-primary" : "btn-outline-secondary"}`}><i className="bi bi-bookmark-star" /> <span className="app-nav-label">Collections</span>{hasFlagged && <i className="bi bi-exclamation-triangle-fill" style={{ color: "#f59e0b", marginLeft: 2, fontSize: 11 }} title="Login expired — some collections paused" />}</NavLink>
          <NavLink to="/people" title="Profiles" className={({ isActive }) => `btn btn-sm ${isActive ? "btn-primary" : "btn-outline-secondary"}`}><i className="bi bi-people" /> <span className="app-nav-label">Profiles</span></NavLink>
          <NavLink to="/prefs" title="Settings" className={({ isActive }) => `btn btn-sm ${isActive ? "btn-primary" : "btn-outline-secondary"}`}><i className="bi bi-gear" /> <span className="app-nav-label">Settings</span></NavLink>
        </nav>
        <Outlet />
        <SameNamePrompt />
      </div>
    </div>
  );
}
