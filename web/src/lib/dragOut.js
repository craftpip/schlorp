// Drag a media file out of the browser window: onto the desktop, a file
// manager, or another app/page that takes dropped files.
//
// Chrome/Edge: the "DownloadURL" type ("mime:filename:absolute-url") makes the
// browser save the file wherever it is dropped (fetched with this page's
// cookies, so encrypted files arrive decrypted via ?download=1).
// Everyone else (and apps that take links): text/uri-list + text/x-moz-url.
// In-page drags are not affected: internal drop targets read their own
// application/x-schlorp-* types, and these never add the "Files" type.

const MIME = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  avif: "image/avif", bmp: "image/bmp", svg: "image/svg+xml", heic: "image/heic", heif: "image/heif",
  tif: "image/tiff", tiff: "image/tiff", jxl: "image/jxl",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska",
  avi: "video/x-msvideo", ts: "video/mp2t",
  mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", opus: "audio/opus", wav: "audio/wav", flac: "audio/flac",
};

export function mimeForName(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ""));
  return (m && MIME[m[1].toLowerCase()]) || "application/octet-stream";
}

// `url` is a same-origin media URL (e.g. /media/a/b.jpg); `name` the file's
// real name (the on-disk name of an encrypted file is a random code).
export function setDragOutData(dataTransfer, { url, name }) {
  if (!dataTransfer || !url) return;
  let abs;
  try {
    const u = new URL(url, window.location.href);
    u.searchParams.set("download", "1");
    abs = u.href;
  } catch { return; }
  // ':' separates the DownloadURL fields; '/' or '\' would make a path.
  const file = String(name || "").split("/").pop().replace(/[:\\/]/g, "_") || "file";
  try { dataTransfer.setData("DownloadURL", `${mimeForName(file)}:${file}:${abs}`); } catch {}
  try { dataTransfer.setData("text/uri-list", abs); } catch {}
  try { dataTransfer.setData("text/x-moz-url", `${abs}\n${file}`); } catch {}
  // Copy must be allowed, or the OS refuses the drop. Keep "move" for the
  // in-page reorder/move drops.
  try {
    const cur = dataTransfer.effectAllowed;
    if (cur === "move") dataTransfer.effectAllowed = "copyMove";
    else if (!cur || cur === "none" || cur === "uninitialized") dataTransfer.effectAllowed = "all";
  } catch {}
}
