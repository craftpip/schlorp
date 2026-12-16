// Drag an image out of the browser window: onto the desktop, a file manager,
// or another app that takes dropped files. Images only.
//
// The drag itself is the browser's native image drag (the tile/viewer <img>
// is the drag source, so the browser carries the loaded picture). What a
// desktop app does with it is fetch the image's link itself, without this
// page's login cookie — so the link handed over is a short-lived signed
// link to that one file (/dl/<token>/<real name>, from
// POST /api/media/drag-link). It is fetched on pointerdown so it is ready
// when the drag starts; a synchronous request covers a drag that beats it.
// In-page drags are not affected: internal drop targets read their own
// application/x-schlorp-* types, and isOsFileDrag() ignores drags that
// started on this page (Chrome adds the image as "Files" to an <img> drag).

const IMAGE_RE = /\.(jpe?g|png|gif|webp|avif|bmp|svg|heic|heif|tiff?|jxl)$/i;
const MIME = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml", heic: "image/heic", heif: "image/heif",
  tif: "image/tiff", tiff: "image/tiff", jxl: "image/jxl",
};

export function isDragOutImage(name) {
  return IMAGE_RE.test(String(name || ""));
}

export function mimeForName(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ""));
  return (m && MIME[m[1].toLowerCase()]) || "application/octet-stream";
}

// media URL (/media/...) → { href, exp }
const links = new Map();
const pending = new Map();
const FRESH_MS = 60 * 1000; // re-ask when less than this is left

function cached(url) {
  const c = links.get(url);
  return c && c.exp - Date.now() > FRESH_MS ? c.href : null;
}

function remember(url, j) {
  if (!j || !j.ok || !j.url) return null;
  const href = new URL(j.url, window.location.href).href;
  links.set(url, { href, name: j.name || "", exp: Number(j.expiresAt) || Date.now() + 5 * 60 * 1000 });
  if (links.size > 500) links.delete(links.keys().next().value);
  return href;
}

function mediaPath(url) {
  try { return new URL(url, window.location.href).pathname; } catch { return null; }
}

// Ask for the signed link in the background (call on pointerdown).
export function prefetchDragLink(url, name) {
  const u = mediaPath(url);
  if (!u || !isDragOutImage(name) || cached(u) || pending.has(u)) return;
  const p = fetch("/api/media/drag-link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: u }) })
    .then((r) => r.json())
    .then((j) => remember(u, j))
    .catch(() => null)
    .finally(() => pending.delete(u));
  pending.set(u, p);
}

// dragstart can't wait for a promise: fall back to a synchronous request.
function linkNow(u) {
  const c = cached(u);
  if (c) return c;
  try {
    const x = new XMLHttpRequest();
    x.open("POST", "/api/media/drag-link", false);
    x.setRequestHeader("Content-Type", "application/json");
    try { const st = localStorage.getItem("schlorp_session_token"); if (st) x.setRequestHeader("x-schlorp-session", st); } catch {}
    x.send(JSON.stringify({ url: u }));
    if (x.status === 200) return remember(u, JSON.parse(x.responseText));
  } catch {}
  return null;
}

// `url` is the image's same-origin media URL (e.g. /media/a/b.jpg); `name`
// its real name (an encrypted file's on-disk name is a random code).
// Returns false (and adds nothing) for non-images.
export function setDragOutData(dataTransfer, { url, name }) {
  if (!dataTransfer || !url || !isDragOutImage(name)) return false;
  const u = mediaPath(url);
  const href = u && linkNow(u);
  if (!href) return false;
  // ':' separates the DownloadURL fields; '/' or '\' would make a path.
  // The server's name wins: a cropped photo may be saved as PNG.
  const served = (links.get(u) || {}).name;
  const file = String(served || name || "").split("/").pop().replace(/[:\\/]/g, "_") || "image";
  // Chrome on Windows/macOS/X11 saves the file itself from DownloadURL;
  // elsewhere (Wayland, Firefox) the drop target fetches the uri-list link.
  try { dataTransfer.setData("DownloadURL", `${mimeForName(file)}:${file}:${href}`); } catch {}
  try { dataTransfer.setData("text/uri-list", href); } catch {}
  try { dataTransfer.setData("text/x-moz-url", `${href}\n${file}`); } catch {}
  // Copy must be allowed, or the OS refuses the drop. Keep "move" for the
  // in-page reorder/move drops.
  try {
    const cur = dataTransfer.effectAllowed;
    if (cur === "move") dataTransfer.effectAllowed = "copyMove";
    else if (!cur || cur === "none" || cur === "uninitialized") dataTransfer.effectAllowed = "all";
  } catch {}
  return true;
}

// ---- Lightweight drag picture ----
// Chrome paints the drag source on the main thread before dragstart, and a
// tile showing a full-size photo means decoding the whole JPEG synchronously
// (100 ms – 1 s+ per pickup). So tiles/piles/the viewer start drags from an
// empty transparent layer on top (see DRAG_LAYER_STYLE), and the picture under
// the pointer is this small label: the file name, or a count for several.
export const DRAG_LAYER_STYLE = { position: "absolute", inset: 0, zIndex: 2, background: "transparent" };

let picEl = null;
export function applyDragPicture(e, { count = 1, label = "" } = {}) {
  const dt = e && e.dataTransfer;
  if (!dt || typeof dt.setDragImage !== "function") return;
  if (picEl) { picEl.remove(); picEl = null; }
  const node = document.createElement("div");
  node.textContent = count > 1 ? `${count} files` : (label || "file");
  Object.assign(node.style, { position: "fixed", left: "-10000px", top: "0", maxWidth: "240px", padding: "6px 12px", borderRadius: "999px", background: "rgba(99,102,241,.95)", color: "#fff", font: "600 12px system-ui, sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", boxShadow: "0 4px 14px rgba(0,0,0,.35)", pointerEvents: "none" });
  document.body.appendChild(node);
  picEl = node;
  try { dt.setDragImage(node, -12, -12); } catch {}
  // Chrome snapshots it synchronously; remove once the drag has started.
  setTimeout(() => { if (picEl === node) { node.remove(); picEl = null; } }, 0);
}
