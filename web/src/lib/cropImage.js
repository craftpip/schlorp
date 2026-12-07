// Non-destructive crop helpers. A crop is { x, y, w, h } in fractions of the
// original image (0..1). The original file never changes: the viewer shows a
// cropped copy made in memory, and grid tiles shift the image with CSS.

export const cropKey = (url, c) => `${url}|${c.x},${c.y},${c.w},${c.h}`;

export const isFullCrop = (c) => !c || (c.x <= 0.0005 && c.y <= 0.0005 && c.w >= 0.999 && c.h >= 0.999);

const MAX_CACHED = 16;
const cache = new Map(); // key -> Promise<objectURL>, oldest first

// → Promise<objectURL> of the cropped part of the image at `url`.
// `ext` picks the encoding: JPEG stays JPEG, the rest becomes PNG (keeps alpha).
export function croppedUrl(url, crop, ext) {
  const key = cropKey(url, crop);
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const p = (async () => {
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error("image failed to load")); img.src = url; });
    const nw = img.naturalWidth, nh = img.naturalHeight;
    if (!nw || !nh) throw new Error("image has no size");
    const sx = Math.min(nw - 1, Math.max(0, Math.round(crop.x * nw)));
    const sy = Math.min(nh - 1, Math.max(0, Math.round(crop.y * nh)));
    const sw = Math.max(1, Math.min(nw - sx, Math.round(crop.w * nw)));
    const sh = Math.max(1, Math.min(nh - sy, Math.round(crop.h * nh)));
    const canvas = document.createElement("canvas");
    canvas.width = sw; canvas.height = sh;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const jpeg = /^jpe?g$/i.test(String(ext || ""));
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, jpeg ? "image/jpeg" : "image/png", 0.95));
    canvas.width = 0; canvas.height = 0;
    if (!blob) throw new Error("crop failed");
    return URL.createObjectURL(blob);
  })();
  cache.set(key, p);
  p.catch(() => { if (cache.get(key) === p) cache.delete(key); });
  while (cache.size > MAX_CACHED) {
    const [oldKey, oldP] = cache.entries().next().value;
    cache.delete(oldKey);
    oldP.then((u) => URL.revokeObjectURL(u), () => {});
  }
  return p;
}

// Style for an <img> showing only `crop`, covering a boxW×boxH box (px).
// `ratio` is the ORIGINAL image's width / height.
export function cropCoverStyle(crop, ratio, boxW, boxH) {
  const rc = (ratio || 1) * (crop.w / crop.h); // cropped part's aspect
  let dw, dh;
  if (rc > boxW / boxH) { dh = boxH; dw = boxH * rc; } else { dw = boxW; dh = boxW / rc; }
  return {
    position: "absolute",
    width: dw / crop.w,
    height: dh / crop.h,
    left: (boxW - dw) / 2 - (crop.x / crop.w) * dw,
    top: (boxH - dh) / 2 - (crop.y / crop.h) * dh,
    maxWidth: "none",
    maxHeight: "none",
    objectFit: "fill",
  };
}
