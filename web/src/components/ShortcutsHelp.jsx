const LIBRARY_SECTIONS = [
  { heading: "Anywhere in the app", rows: [
    { keys: ["w", "a", "s", "d"], desc: "Move the outline to the next button, link or field (scrolls when there is none)" },
    { keys: ["Space", "Enter"], desc: "Press the outlined button · put the caret in the outlined field" },
    { keys: ["Esc", "Enter"], desc: "Leave a field and go back to moving around" },
    { keys: ["w", "s"], desc: "From the first / last row of files: carry on to the toolbar and menu" },
  ] },
  { heading: "Move around", rows: [
    { keys: ["↑", "w"], desc: "Move selection up (list view)" },
    { keys: ["↓", "s"], desc: "Move selection down (list view)" },
    { keys: ["←", "a"], desc: "Go up one folder (list view)" },
    { keys: ["→", "d", "Enter", "Space"], desc: "Open selected folder / file (list view)" },
    { keys: ["↑", "↓", "←", "→", "w", "a", "s", "d"], desc: "Grid view: nearest item up / left / down / right" },
    { keys: ["Shift", "W", "A", "S", "D"], desc: "Grid view: move selected file (custom order; onto a pile joins it)" },
    { keys: ["Ctrl", "W", "S"], desc: "Grid view: page up / down (Ctrl+W closes the tab instead)" },
    { keys: ["Space", "Enter"], desc: "Grid view: open selected item" },
    { keys: ["x"], desc: "Grid view: collapse / expand stack" },
    { keys: ["q"], desc: "Grid view: go up one folder" },
    { keys: ["e", "Menu"], desc: "Open the right-click menu for the selected file / folder (then W / S and Space; Esc closes)" },
    { keys: ["Right-drag"], desc: "Grid view: draw a box to select from the first file it touches to the last, everything in between included (hold Ctrl or Shift to add to the selection)" },
  ] },
  { heading: "Sort & filter", rows: [
    { keys: ["g"], desc: "Toggle grid / list view" },
    { keys: ["j"], desc: "Toggle flatten (list all files recursively)" },
    { keys: ["Shift", "G"], desc: "Generate video thumbnails (missing / all)" },
    { keys: ["2"], desc: "Cycle type filter (All → Img → Vid → GIF)" },
    { keys: ["Shift", "1–4"], desc: "Toggle sort Gallery / Name / Size / Time" },
  ] },
  { heading: "Saved lists", rows: [
    { keys: ["hold F"], desc: "Keep save popup open for selected file" },
    { keys: ["A–Z"], desc: "While holding F: add / remove file in the first list starting with that letter" },
    { keys: ["1–9"], desc: "While holding F: add / remove extra list by number (lists sharing a first letter)" },
  ] },
  { heading: "Danger", rows: [
    { keys: ["p", "p"], desc: "Delete selected file (press twice to confirm)" },
  ] },
  { heading: "Guide", rows: [
    { keys: ["/"], desc: "Show this shortcut guide" },
    { keys: ["Esc"], desc: "Close this guide" },
  ] },
];

const VIEWER_SECTIONS = [
  { heading: "Browse", rows: [
    { keys: ["←", "a"], desc: "Previous image · seek back (1s, 1 frame in frame mode, 5s with ⇧)" },
    { keys: ["→", "d"], desc: "Next image · seek forward (1s, 1 frame in frame mode, 5s with ⇧)" },
    { keys: ["↑", "w"], desc: "Previous file" },
    { keys: ["↓", "s"], desc: "Next file" },
  ] },
  { heading: "Playback", rows: [
    { keys: ["Space"], desc: "Play / pause · photos: slideshow on / off" },
    { keys: ["m"], desc: "Mute / unmute" },
    { keys: ["e"], desc: "Toggle frame-seek mode (1s ↔ 1 frame)" },
    { keys: ["r"], desc: "Cycle end mode (End → Next → Loop → Shuffle)" },
    { keys: ["c", "<"], desc: "Slower playback (−0.1×)" },
    { keys: ["v", ">"], desc: "Faster playback (+0.1×)" },
    { keys: ["hold ⇧"], desc: "Hold to pause video (resume on release)" },
    { keys: ["⇧R"], desc: "Rotate 90° clockwise (persists per file)" },
    { keys: ["Ctrl", "C"], desc: "Crop the photo (the original is kept; open again to change or revert)" },
  ] },
  { heading: "Saved & delete", rows: [
    { keys: ["hold F"], desc: "Keep save popup open for this file" },
    { keys: ["A–Z"], desc: "While holding F: add / remove file in the first list starting with that letter" },
    { keys: ["1–9"], desc: "While holding F: add / remove extra list by number (lists sharing a first letter)" },
    { keys: ["p", "p"], desc: "Delete file (press twice to confirm)" },
  ] },
  { heading: "Leave", rows: [
    { keys: ["q", "Esc"], desc: "Close player" },
    { keys: ["/"], desc: "Show this shortcut guide" },
  ] },
];

function Row({ r }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "3px 0" }}>
      <span style={{ display: "flex", gap: 3, minWidth: 118, flexShrink: 0, flexWrap: "wrap" }}>
        {r.keys.map((kk, j) => (
          <kbd key={j} style={{ fontFamily: "var(--mono)", fontSize: 11, padding: "2px 6px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface-2)", color: "var(--text)", whiteSpace: "nowrap" }}>{kk}</kbd>
        ))}
      </span>
      <span style={{ fontSize: 12, color: "var(--muted)", minWidth: 0 }}>{r.desc}</span>
    </div>
  );
}

function Group({ title, sub, rows, sections, dimmed }) {
  return (
    <div style={{ opacity: dimmed ? 0.55 : 1, minWidth: 0 }}>
      <div style={{ fontWeight: 700, fontSize: 13, color: "var(--text)", marginBottom: 2 }}>{title}</div>
      <div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 6 }}>{sub}</div>
      {sections ? (
        <div style={{ display: "grid", gap: 10 }}>
          {sections.map((s, i) => (
            <div key={i}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--faint)", marginBottom: 2 }}>{s.heading}</div>
              <div style={{ display: "grid", gap: 2 }}>
                {s.rows.map((r, j) => <Row key={j} r={r} />)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 2 }}>
          {rows.map((r, i) => <Row key={i} r={r} />)}
        </div>
      )}
    </div>
  );
}

export default function ShortcutsHelp({ active, onClose }) {
  return (
    <div
      data-testid="shortcuts-help"
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 120, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(6,8,18,0.72)", backdropFilter: "blur(8px)" }}
    >
      <style>{`@media (max-width: 760px){ .shcut-cols{ grid-template-columns: 1fr !important; } }`}</style>
      <div
        data-testid="shortcuts-help-card"
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(980px, 96vw)", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: "14px 18px", boxShadow: "0 12px 40px rgba(0,0,0,.5)" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <i className="bi bi-keyboard" style={{ color: "var(--accent)" }} />
          <span style={{ fontWeight: 700, fontSize: 14, color: "var(--text)" }}>Keyboard shortcuts</span>
          <span style={{ flex: 1 }} />
          <button data-testid="shortcuts-help-close" type="button" className="btn btn-sm btn-outline-secondary" onClick={onClose} title="Close (Esc)">✕</button>
        </div>
        <div className="shcut-cols" style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 24, alignItems: "start" }}>
          <Group title="Library" sub="Available when no player is open" sections={LIBRARY_SECTIONS} dimmed={active === "viewer"} />
          <Group title="Player open" sub="Available while viewing a file" sections={VIEWER_SECTIONS} dimmed={active === "library"} />
        </div>
        <div style={{ marginTop: 12, fontSize: 11, color: "var(--muted)" }}>Press <kbd style={{ fontFamily: "var(--mono)", fontSize: 11, padding: "1px 6px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface-2)" }}>/</kbd> again or <kbd style={{ fontFamily: "var(--mono)", fontSize: 11, padding: "1px 6px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface-2)" }}>Esc</kbd> to close.</div>
      </div>
    </div>
  );
}
