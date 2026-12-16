import { useEffect, useState, useRef, useMemo, useLayoutEffect, startTransition } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import FileViewer from "../components/FileViewer";
import ShortcutsHelp from "../components/ShortcutsHelp";
import PlaylistHoverMenu from "../components/PlaylistHoverMenu.jsx";
import { usePlaylists, playlistKeyForMedia } from "../store/PlaylistsContext.jsx";
import { useStacks } from "../store/StacksContext.jsx";
import ConfirmModal from "../components/ConfirmModal.jsx";
import PromptModal from "../components/PromptModal.jsx";
import AlertModal from "../components/AlertModal.jsx";
import MediaContextMenu from "../components/MediaContextMenu.jsx";
import MoveDialog from "../components/MoveDialog.jsx";
import { useMediaTasks, MediaTasksPanel, UploadDropOverlay, VaultLockedBanner, filesFromDataTransfer, isOsFileDrag } from "../components/MediaTasksPanel.jsx";
import { moveKeys, pileLandMember, planDetach, planJoin } from "../lib/stackDrag.js";
import { roaming as wasdRoaming, leave as wasdLeave, covered as wasdCovered, enter as wasdEnter } from "../lib/wasdNav.js";

import { dateTimelineGroups } from "../lib/timelineGroups.js";
import { cropCoverStyle } from "../lib/cropImage.js";
import { setDragOutData, prefetchDragLink, isDragOutImage, applyDragPicture, DRAG_LAYER_STYLE } from "../lib/dragOut.js";

let coarseMql = null;
const ROT_STORE_KEY = "schlorp_viewer_rotations";
// Parsed once per change of the stored string: this runs for every tile on
// every render, and re-parsing the whole map each time added up.
let rotCache = { raw: null, map: {} };
function readMediaRotation(fp) {
  if (!fp) return 0;
  try {
    const raw = localStorage.getItem(ROT_STORE_KEY) || "{}";
    if (raw !== rotCache.raw) rotCache = { raw, map: JSON.parse(raw) };
    const map = rotCache.map;
    const v = Number(map[fp]);
    return v === 90 || v === 180 || v === 270 ? v : 0;
  } catch { return 0; }
}

// Each stack id gets a random color sampled from the theme's blue→purple→pink
// family. The stop list spans 7 visually distinct variants of that family
// (indigo → violet → purple → fuchsia → pink), all part of the app's Tailwind
// palette — so any two stacks at least MIN_T_GAP apart along this path land on
// clearly different colors. Random per stack; cached so colors stay stable
// across renders. The render pass re-rolls any stack whose color lands too
// close (along the gradient) to the stack shown beside it.
const GRADIENT_STOPS_RGB = [
  [79, 70, 229],   // indigo-600  #4f46e5 (accent-dark)
  [99, 102, 241],  // indigo-500  #6366f1 (accent)
  [139, 92, 246],  // violet-500  #8b5cf6 (accent-2)
  [168, 85, 247],  // purple-500  #a855f7
  [217, 70, 239],  // fuchsia-500 #d946ef
  [236, 72, 153],  // pink-500    #ec4899
  [244, 114, 182], // pink-400    #f472b6
];
const STACK_COLOR_MIN_T_GAP = 0.22;
const stackColorCache = new Map(); // stackId → { color, t } (t: position along gradient)
const sampleGradient = (t) => {
  const u = t * (GRADIENT_STOPS_RGB.length - 1);
  const seg = Math.min(Math.floor(u), GRADIENT_STOPS_RGB.length - 2);
  const p = u - seg;
  const [r1, g1, b1] = GRADIENT_STOPS_RGB[seg];
  const [r2, g2, b2] = GRADIENT_STOPS_RGB[seg + 1];
  const lerp = (a, b) => Math.round(a + (b - a) * p);
  return `rgb(${lerp(r1, r2)},${lerp(g1, g2)},${lerp(b1, b2)})`;
};
const rollStackT = (avoidT) => {
  for (let i = 0; i < 20; i++) {
    const t = Math.random();
    if (avoidT == null || Math.abs(t - avoidT) >= STACK_COLOR_MIN_T_GAP) return t;
  }
  return avoidT < 0.56 ? Math.min(avoidT + STACK_COLOR_MIN_T_GAP, 1) : Math.max(avoidT - STACK_COLOR_MIN_T_GAP, 0);
};
const stackColorFor = (stackId, avoidT, force = false) => {
  let rec = stackColorCache.get(stackId);
  if (!rec || force) {
    const t = rollStackT(avoidT);
    rec = { color: sampleGradient(t), t };
    stackColorCache.set(stackId, rec);
  }
  return rec;
};

function fmtSize(bytes) {
  if (bytes == null) return "";
  const n = Number(bytes);
  if (!Number.isFinite(n)) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
function toMediaUrl(folder, rel) {
  const base = folder ? `${folder.replace(/\/$/, "")}/${rel}` : rel;
  return "/media/" + base.split("/").filter(Boolean).map(encodeURIComponent).join("/");
}
function timeAgo(iso) {
  if (!iso) return "";
  const d = new Date(iso).getTime();
  if (!d) return "";
  const diff = Date.now() - d;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  return `${days}d ago`;
}
function fileCategory(name) {
  const ext = String(name || "").split(".").pop()?.toLowerCase() || "";
  if (ext === "gif") return "gif";
  if (/^(mp4|webm|mkv|mov|m4v|avi|mpg|mpeg|3gp|flv|ts|m3u8)$/i.test(ext)) return "video";
  if (/^(jpg|jpeg|png|webp|bmp|avif)$/i.test(ext)) return "photo";
  if (/^(mp3|m4a|aac|ogg|wav|flac|opus)$/i.test(ext)) return "audio";
  return "other";
}
// "a/b/<code>.mp4" + real name "x.mp4" -> "a/b/x.mp4" (hidden-name files).
// `dir`: the folder part as shown (hidden folders by real name), when the
// server sent one (displayDir).
function withRealName(rel, real, dir) {
  const r = String(rel || "");
  const i = r.lastIndexOf("/");
  const base = real ? String(real) : i === -1 ? r : r.slice(i + 1);
  const folderPart = dir ? String(dir) : i === -1 ? "" : r.slice(0, i);
  return folderPart ? `${folderPart}/${base}` : base;
}
function isPosterFile(name) {
  return /-poster\.(jpe?g|png|webp|avif|gif)$/i.test(String(name || ""));
}
const catIcon = {
  video: "bi-file-earmark-play",
  photo: "bi-file-earmark-image",
  gif: "bi-filetype-gif",
  audio: "bi-file-earmark-music",
  other: "bi-file-earmark",
};
const TYPE_CHIPS = [["all", "All", "bi-grid"], ["photo", "Img", "bi-image"], ["video", "Vid", "bi-camera-video"], ["gif", "GIF", "bi-filetype-gif"], ["stacks", "Stacks", "bi-stack"]];

// Obfuscated URL params: `?f=` = base64url(folder), `?s=` = base64url(selKey).
// Legacy plaintext `?folder=` / `?sel=` still read (old bookmarks) but never written.
function encB64(s) {
  try {
    return btoa(unescape(encodeURIComponent(String(s ?? ""))))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  } catch { return ""; }
}
function decB64(s) {
  try {
    const b64 = String(s ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
    return decodeURIComponent(escape(atob(b64 + pad)));
  } catch { return ""; }
}

export default function Media() {
  const [searchParams, setSearchParams] = useSearchParams();
  const folder = (() => {
    const v = searchParams.get("f");
    if (v != null) return decB64(v);
    return searchParams.get("folder") || "";
  })();
  const isFlat = searchParams.get("flat") === "1";
  const isGrid = searchParams.get("view") !== "list";
  const type = searchParams.get("type") || "all";
  const sort = searchParams.get("sort") || "custom";
  const sortDir = searchParams.get("dir") || "asc";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const filter = searchParams.get("q") || "";
  // Custom manual order (sort=custom): server-persisted per folder+flat scope.
  // Loaded on demand when custom sort is active. Rendering is date-desc with
  // manual pins on top: stored items hold their saved slots, everything else
  // flows around them latest-to-oldest (so Gallery matches Time-desc except
  // where you dragged).
  const [customOrder, setCustomOrder] = useState([]);
  const [dropInfo, setDropInfo] = useState(null);
  const dragKeyRef = useRef(null);
  const dragKeysRef = useRef(null); // pile drag: whole member block moves as one
  const dragOverPosRef = useRef(null); // last grid dragover point (rAF-throttled drop line)
  const dragOverRafRef = useRef(0);
  // Shift+drag file1 onto file2 = compare file2 against file1 in the viewer.
  // The dragged key and whether Shift was down at drag start (some platforms
  // drop modifier state on dragover) live here; data-compare-over lights the target (see compareOverElRef).
  const compareDragRef = useRef({ key: null, shift: false });
  // Compare-drag visuals live in the DOM, not React state: a state change
  // re-renders the whole page (every tile) each time the pointer crosses a
  // tile, which made dragging lag. `data-compare-over` on the target tile/row
  // (Shift held only) lights it (styles.css).
  const compareOverElRef = useRef(null);
  const setCompareOver = (el, label) => {
    const prev = compareOverElRef.current;
    if (prev === el) return;
    if (prev) { prev.removeAttribute("data-compare-over"); prev.style.removeProperty("--compare-label"); }
    compareOverElRef.current = el || null;
    if (el) {
      el.setAttribute("data-compare-over", "1");
      el.style.setProperty("--compare-label", JSON.stringify(`Compare with ${label || "dragged file"}`));
    }
  };
  const customOrderMap = useMemo(() => {
    const m = new Map();
    for (let i = 0; i < customOrder.length; i++) {
      if (!m.has(customOrder[i])) m.set(customOrder[i], i);
    }
    return m;
  }, [customOrder]);

  const crumbs = folder ? folder.split("/").filter(Boolean) : [];
  // Hidden (encrypted) folders have code names on disk; the listing sends the
  // path as shown (real names while the vault is open) for the breadcrumbs.
  const [folderDisplay, setFolderDisplay] = useState({ folder: "", shown: "" });
  const crumbLabels = (() => {
    if (!folder || folderDisplay.folder !== folder || !folderDisplay.shown) return crumbs;
    const shown = folderDisplay.shown.split("/").filter(Boolean);
    return shown.length === crumbs.length ? shown : crumbs;
  })();
  // filtered/viewable and playlistItemsForView are assigned after playlist state (which defines activePlId etc.) to avoid TDZ

  const setParam = (k, v) => {
    // Functional update: multiple setSearchParams in one batch (e.g. select
    // + spread-sync on pile click) must chain instead of clobbering each
    // other from a stale snapshot.
    setSearchParams((prev) => {
      const ns = new URLSearchParams(prev);
      const key = k === "folder" ? "f" : k === "sel" ? "s" : k;
      const val = k === "folder" || k === "sel" ? encB64(v) : v;
      if (v == null || v === "" || val === "") ns.delete(key);
      else ns.set(key, val);
      if (k === "folder") ns.delete("folder");
      if (k === "sel") ns.delete("sel");
      return ns;
    }, { replace: true });
  };
  const setFilter = (v) => setParam("q", v);
  // The filter box keeps its own text: writing every keystroke to the URL
  // and reading it back made the box lag behind the router while the grid
  // re-filtered, and letters typed in that gap were lost. The URL (?q=) and
  // the filtering follow a moment after typing stops.
  const [filterText, setFilterText] = useState(filter);
  const filterTimerRef = useRef(0);
  useEffect(() => {
    // Outside changes (Clear filters, back/forward) — not our own pending write.
    if (!filterTimerRef.current) setFilterText(filter);
  }, [filter]);
  useEffect(() => () => clearTimeout(filterTimerRef.current), []);
  const onFilterInput = (v) => {
    setFilterText(v);
    clearTimeout(filterTimerRef.current);
    filterTimerRef.current = setTimeout(() => { filterTimerRef.current = 0; setFilter(v); }, 200);
  };
  const setType = (v) => setParam("type", v === "all" ? "" : v);
  const [viewerKey, setViewerKey] = useState(null);
  const [showHelp, setShowHelp] = useState(false);
  // Sticky overflow menu (plan 030): on mobile (≤640px) the toolbar +
  // view/sort controls collapse behind a `...` toggle; breadcrumbs stay
  // visible. Desktop ignores this state (toggle hidden, all shown).
  const [menuOpen, setMenuOpen] = useState(false);
  // Thumbnail generation popup (Shift+G): generates `<stem>-poster.jpg`
  // frames for videos in the current folder — missing-only or all.
  const [thumbGenOpen, setThumbGenOpen] = useState(false);
  const [thumbGenBusy, setThumbGenBusy] = useState(false);
  const [thumbGenResult, setThumbGenResult] = useState(null);
  const [thumbGenProgress, setThumbGenProgress] = useState(null);
  // Bottom-right toast for the run while the popup is closed; dismissed by
  // its close button once finished, re-armed by the next run.
  const [thumbToastDismissed, setThumbToastDismissed] = useState(false);
  // Poster overwrites keep the same URL, so the browser serves the stale
  // cached bytes after a regenerate. Bumped on every thumbgen refresh and
  // appended to poster URLs to force a refetch of the new bytes.
  const [thumbBust, setThumbBust] = useState(0);
  // Per-file bust for posters written by a live thumbnail run, so each new
  // poster swaps in as it lands without refetching every other thumbnail.
  const [posterBust, setPosterBust] = useState({});
  const thumbLiveTimerRef = useRef(null);
  const folderNowRef = useRef("");
  const thumbGenStateRef = useRef({ busy: false, result: null, open: false });
  thumbGenStateRef.current = { busy: thumbGenBusy, result: thumbGenResult, open: thumbGenOpen };
  const [ratios, setRatios] = useState({});
  const [imgErr, setImgErr] = useState({});
  const [thumbLoaded, setThumbLoaded] = useState({});
  const [gifVideo, setGifVideo] = useState({});
  const [gridW, setGridW] = useState(0);
  // Range-ruler rail (plan 034): files per range. Default 100; server value
  // from GET /api/client-config (MEDIA_RANGE_SIZE) wins when it lands.
  const [rangeSize, setRangeSize] = useState(100);
  const [timelineMode, setTimelineMode] = useState(() => {
    try { const mode = localStorage.getItem("schlorp_timeline_mode"); return ["clusters", "calendar"].includes(mode) ? mode : "count"; } catch { return "count"; }
  });
  const [timelineGap, setTimelineGap] = useState(() => {
    try { const gap = Number(localStorage.getItem("schlorp_timeline_gap")); return [1, 6, 24].includes(gap) ? gap : 6; } catch { return 6; }
  });
  useEffect(() => {
    try {
      localStorage.setItem("schlorp_timeline_mode", timelineMode);
      localStorage.setItem("schlorp_timeline_gap", String(timelineGap));
    } catch { /* Storage may be unavailable. */ }
  }, [timelineMode, timelineGap]);
  useEffect(() => {
    fetch("/api/client-config").then((r) => r.json()).then((j) => {
      const n = Number(j && j.rangeSize);
      if (Number.isFinite(n) && n >= 10 && n <= 5000) setRangeSize(n);
    }).catch(() => {});
  }, []);
  const gridRef = useRef(null);
  const filterInputRef = useRef(null);
  const clampRatio = (r) => Math.min(2.2, Math.max(0.55, Number(r) || NaN));
  // Photo crops (non-destructive): media-relative path → { x, y, w, h } in
  // fractions of the original. Tiles and the viewer show only that part.
  const [crops, setCrops] = useState({});
  const natRatiosRef = useRef({});
  const loadCropsRef = useRef(null);
  loadCropsRef.current = () => {
    fetch("/api/crop", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (j && j.ok && j.crops) setCrops(j.crops); }).catch(() => {});
  };
  useEffect(() => { loadCropsRef.current(); }, []);
  const mediaRelOfItem = (it) => { const k = rowKey(it); if (it && it._isPlaylistItem) return k; return folder ? `${folder}/${k}` : k; };
  const isCropImage = (it) => !!it && !it.dir && fileCategory(it.displayName || it.name) === "photo";
  const cropOf = (it) => (isCropImage(it) && crops[mediaRelOfItem(it)]) || null;
  const [cropOnOpenKey, setCropOnOpenKey] = useState(null);
  useEffect(() => { if (viewerKey == null) setCropOnOpenKey(null); }, [viewerKey]);
  // Rotation-aware tile sizing: a 90/270° rotated file displays transposed,
  // so its tile ratio is inverted (portrait poster -> landscape tile).
  // Bumped when the viewer saves a rotation (viewer close) or another tab
  // writes the rotation map, so width memos recompute.
  const [rotVersion, setRotVersion] = useState(0);
  useEffect(() => {
    const bump = () => setRotVersion((v) => v + 1);
    window.addEventListener("storage", bump);
    return () => window.removeEventListener("storage", bump);
  }, []);
  useEffect(() => { setRotVersion((v) => v + 1); }, [viewerKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const tileRotFor = (it, key) => {
    const rk = it && it._isPlaylistItem ? key : (folder ? `${folder}/${key}` : key);
    return readMediaRotation(rk);
  };
  const effRatioFor = (it, key) => {
    void rotVersion;
    const crop = cropOf(it);
    const raw = (natRatiosRef.current[key] || parseFloat(ratios[key]) || it.ratio || 1) * (crop ? crop.w / crop.h : 1);
    const rot = tileRotFor(it, key);
    const transposed = rot === 90 || rot === 270;
    return clampRatio(transposed ? 1 / raw : raw);
  };
  const GRID_GAP = 8;
  const GRID_TARGET_H = gridW > 0 && gridW < 640 ? 140 : 240;
  // Range-ruler rail (plan 034): files per range segment (rangeSize state,
  // server-driven, default 100). RANGE_SIZE aliases it for the memo below.
  const RANGE_SIZE = rangeSize;
  // Must match renderPile's PEEK (10): the closed pile shows a 10px strip of
  // each under-card. The footprint collapse below uses it to rebuild the pile's
  // exact PEEK offsets when the stack opens/closes.
  const STACK_PEEK_PX = 10;
  useEffect(() => {
    if (!isGrid) return;
    const el = gridRef.current;
    if (!el) return;
    const measure = () => setGridW(Math.max(el.offsetWidth || window.innerWidth || 1200, 40));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isGrid]);
  const onImgLoad = (e, rk) => {
    const nw = e.currentTarget.naturalWidth;
    const nh = e.currentTarget.naturalHeight;
    if (!nw || !nh) return;
    natRatiosRef.current[rk] = nw / nh; // unclamped, for cropped tiles
    const r = clampRatio(nw / nh);
    setRatios((prev) => (prev[rk] === r ? prev : { ...prev, [rk]: r }));
  };
  const sanitizeKey = (s) => String(s || "").replace(/[^a-zA-Z0-9]/g, "-");
  const rowKey = (it) => {
    if (it && it._isPlaylistItem) return it.rel || it.name;
    return isFlat ? it.rel || it.name : it.name;
  };
  // Encrypted files have a random code name on disk; the listing sends the
  // real one as `displayName` while the vault is unlocked (plan 041).
  const displayName = (it) => {
    if (it && it._isPlaylistItem) return withRealName(it.rel || it.name, it.displayName, it.displayDir).replace(/\//g, " > ");
    return isFlat ? withRealName(it.rel || it.name, it.displayName, it.displayDir).replace(/\//g, " > ") : (it.displayName || it.name);
  };
  // Single-select model (plan 014): `?s=<base64url rowKey>` is the source of truth (single select only).
  // 1 click = select, double-click = open. Derived index follows the key across reloads.
  const selKey = (() => {
    const v = searchParams.get("s");
    if (v != null) return decB64(v);
    return searchParams.get("sel") || "";
  })();
  const setSelectedKey = (k) => {
    const next = k || "";
    if (next !== selKey) setParam("sel", next);
  };
  // Atomic selection+spread URL write (plan 019). Pile entry/exit changes
  // BOTH ?s= and ?spread= in one gesture; writing them with two separate
  // setSearchParams calls (selection now, ?spread= a tick later in the sync
  // effect) races and the later write clobbers ?s= from a stale snapshot —
  // the double-keypress-to-enter/leave-a-pile bug. One functional updater
  // writing both params makes the deferred effect see cur===want and no-op.
  // Mirrors setParam's sel encoding (?s= base64, legacy ?sel= deleted).
  const setSelectedKeyAndSpread = (k, spread) => {
    const next = k || "";
    const wantSpread = spread || "";
    if (next === selKey && wantSpread === (spreadStackIdRef.current || "")) return;
    setSearchParams((prev) => {
      const ns = new URLSearchParams(prev);
      const enc = next ? encB64(next) : "";
      if (enc) ns.set("s", enc); else ns.delete("s");
      ns.delete("sel");
      if (wantSpread) ns.set("spread", wantSpread); else ns.delete("spread");
      return ns;
    }, { replace: true });
  };
  // One MediaQueryList for the page: matchMedia() was called per tile per
  // render (hundreds of times a click). .matches stays live.
  const isCoarsePointer = () => {
    try {
      if (!coarseMql && window.matchMedia) coarseMql = window.matchMedia("(pointer: coarse)");
      return !!(coarseMql && coarseMql.matches);
    } catch { return false; }
  };
  // Mobile (coarse pointer): single tap selects, double-tap opens. Touch
  // browsers don't reliably fire dblclick, so track tap timing manually.
  const lastTapRef = useRef({ key: null, time: 0 });
  const DOUBLE_TAP_MS = 350;
  const isDoubleTap = (key) => {
    const now = Date.now();
    const last = lastTapRef.current;
    if (last.key === key && now - last.time < DOUBLE_TAP_MS) {
      lastTapRef.current = { key: null, time: 0 };
      return true;
    }
    lastTapRef.current = { key, time: now };
    return false;
  };
  // Playlists (015)
  const { playlists, createPlaylist, renamePlaylist, deletePlaylist, removeItem: removePlaylistItem, refresh: refreshPlaylists, toggleItem: togglePlaylistItem, toggleItems: togglePlaylistItems } = usePlaylists();
  const activePlId = searchParams.get("pl") || searchParams.get("p") || "";
  const activePlaylist = activePlId ? playlists.find((p) => p.id === activePlId) : null;
  const [playlistDetail, setPlaylistDetail] = useState(null);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [playlistErr, setPlaylistErr] = useState("");
  const [editingPlId, setEditingPlId] = useState(null);
  const [editingPlName, setEditingPlName] = useState("");
  const [openMenuKey, setOpenMenuKey] = useState(null);
  const [fMenuKey, setFMenuKey] = useState(null);
  const fHeldRef = useRef(false);
  const [hoveredPlId, setHoveredPlId] = useState(null);
  const [hoveredFolderKey, setHoveredFolderKey] = useState(null);
  const [folderDel, setFolderDel] = useState(null); // { name, phase: 1 | 2 } — double confirmation before deleting a folder
  const [promptState, setPromptState] = useState({ open: false, id: null, value: "" });
  const [confirmState, setConfirmState] = useState({ open: false, id: null, name: "" });
  const [alertState, setAlertState] = useState({ open: false, title: "", message: "" });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [multiDeleteTarget, setMultiDeleteTarget] = useState(null);
  const [yArmKey, setYArmKey] = useState(null);
  const lastYRef = useRef(0);
  const yArmRef = useRef(null);
  const yTimerRef = useRef(null);
  const playlistMenuCloseTimer = useRef(null);
  const playlistKey = (it) => {
    if (it && it._isPlaylistItem) return rowKey(it);
    return playlistKeyForMedia(folder, rowKey(it));
  };
  const bookmarkedKeys = useMemo(() => {
    const s = new Set();
    for (const pl of playlists) for (const k of pl.items || []) s.add(k);
    return s;
  }, [playlists]);
  // Memoized: a new array every render would recompute everything built on
  // `filtered` (layout, piles, timeline) on every click/selection/drag.
  const playlistItemsForView = useMemo(() => {
    if (!activePlId || !playlistDetail || !Array.isArray(playlistDetail.items)) return null;
    return playlistDetail.items.filter((it) => !it.missing).map((it) => {
      const key = it.key;
      const name = it.name || key.split("/").pop() || key;
      const rel = key;
      return {
        name,
        rel,
        dir: false,
        size: it.size || 0,
        mtime: it.mtime || it.addedAt,
        created: it.created || it.mtime || it.addedAt,
        thumb: it.thumb || null,
        locked: !!it.locked,
        displayName: it.displayName || undefined,
        playlistKey: key,
        _isPlaylistItem: true,
      };
    });
  }, [activePlId, playlistDetail]);
  const inPlaylistView = !!activePlId;
  // Stacks (016): per-folder pile state + grid-only multi-select. Stacks only
  // apply to non-playlist grid views; list view stays flat single-select.
  const { stacksForFolder: stacksForFolderAll, refresh: refreshStacks, createStack, renameStack, deleteStack, addItems: addStackItems, removeItems: removeStackItems } = useStacks();
  const folderStacks = isGrid && !inPlaylistView ? stacksForFolderAll(folder) : [];
  // Videos in the current folder for the Shift+G thumbnail popup: N total vs
  // M without a poster sibling (`it.thumb`), derived from the loaded listing.
  const thumbGenVideos = useMemo(() => {
    if (inPlaylistView) return [];
    return (items || []).filter((it) => !it.dir && fileCategory(it.displayName || it.name) === "video").map((it) => ({ key: rowKey(it), name: it.name, missing: !it.thumb }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, inPlaylistView, isFlat]);
  const thumbGenMissingCount = thumbGenVideos.filter((v) => v.missing).length;
  const [selKeys, setSelKeys] = useState(() => new Set());
  const [anchorKey, setAnchorKey] = useState(null);
  // Selection mode (plan 033, grid only): single (clicks/right-click select
  // only the current cell) vs multi (clicks toggle, right-click adds).
  // Sticky like stacksMode; explicit Shift/Ctrl always work in both modes.
  const [multiSelect, setMultiSelect] = useState(false);
  // Spread (open) pile survives reloads via ?spread= (validated below).
  const [spreadStackId, setSpreadStackId] = useState(() => searchParams.get("spread") || null);
  const [closingSpreadId, setClosingSpreadId] = useState(null);
  const closingTimerRef = useRef(null);
  const prevSpreadRef = useRef(spreadStackId);
  useEffect(() => {
    const prev = prevSpreadRef.current;
    const wasUserClose = userCloseRef.current;
    userCloseRef.current = false;
    if (prev && !spreadStackId) {
      // Only user-initiated closes play the roll-in members window; navigation
      // resets and ?spread= clears collapse instantly.
      if (wasUserClose) {
        setClosingSpreadId(prev);
        if (closingTimerRef.current) clearTimeout(closingTimerRef.current);
        const st = folderStacksRef.current.find((s) => s.id === prev);
        const n = st && Array.isArray(st.items) ? st.items.length : 4;
        const closeMs = 320 + (n - 1) * 40 + 160;
        closingTimerRef.current = setTimeout(() => { setClosingSpreadId(null); rollRectsRef.current = null; }, closeMs);
      } else {
        setClosingSpreadId(null);
        rollRectsRef.current = null;
      }
    }
    if (spreadStackId) {
      if (closingTimerRef.current) { clearTimeout(closingTimerRef.current); closingTimerRef.current = null; }
      setClosingSpreadId(null);
    }
    prevSpreadRef.current = spreadStackId;
    return () => {};
  }, [spreadStackId]);
  useEffect(() => () => { if (closingTimerRef.current) clearTimeout(closingTimerRef.current); }, []);
  // Pile-origin roll-out/roll-in. spreadFromRectRef holds per-member peeked
  // rects captured at click time (pile still mounted, so we can FLIP from each
  // card's own slot); userCloseRef gates the collapse animation to explicit
  // user closes, never to navigation resets or ?spread= restore.
  const spreadFromRectRef = useRef(null);
  const userCloseRef = useRef(false);
  const animatedClosingSpreadRef = useRef(null);
  // Safety net: clears leftover inline animation styles if a roll-out's
  // transitionend never fires (hidden tab, interrupted transition) so the grid
  // can't stay stuck in its collapsed layout.
  const stackAnimTimerRef = useRef(null);
  // transitionend handlers of the in-flight roll-out (keyed by element) so a
  // fast open→close can't have a stale handler wipe the roll-in's styles.
  const stackOpenCleanupsRef = useRef(new Map());
  // Per-stack rects kept alive until the pile reforms (used by roll-in).
  const rollRectsRef = useRef(null);
  // Per-member source rects captured from the pile's own peeked tiles at click
  // time. `rects` maps member rowKey → its card's rect inside the pile, so each
  // card rolls out from ITS OWN slot (not the whole pile cell) and folds back
  // to the same slot on close — preserving the pile's one-under-the-other look.
  const capturePileRect = (stackId) => {
    const gridEl = gridRef.current;
    if (!gridEl) return;
    let rects = null;
    for (const el of gridEl.querySelectorAll('[data-testid="media-tile-pile"]')) {
      if (el.getAttribute('data-filename') !== stackId) continue;
      rects = new Map();
      for (const tile of el.querySelectorAll('[data-testid="media-tile-file"], [data-testid="media-pile-edge"]')) {
        const key = tile.getAttribute('data-filename');
        if (!key) continue;
        const r = tile.getBoundingClientRect();
        if (r.width && r.height) rects.set(key, { left: r.left, top: r.top, width: r.width, height: r.height });
      }
      break;
    }
    spreadFromRectRef.current = rects && rects.size ? { stackId, rects } : null;
    // Persist the same rects through the whole open→close cycle so roll-in
    // returns each card to its own pile slot.
    rollRectsRef.current = rects && rects.size ? { stackId, rects } : null;
  };
  // User-driven collapse: switch to the closing window synchronously (so the
  // members roll back IN toward the pile instead of flashing the pile first),
  // then let the effect below reschedule the teardown timer.
  const closeSpread = () => {
    const sid = spreadStackIdRef.current;
    if (!sid) return;
    userCloseRef.current = true;
    if (closingTimerRef.current) clearTimeout(closingTimerRef.current);
    setClosingSpreadId(sid);
    setSpreadStackId(null);
  };
  // Stacks mode: "stacked" (piles, open on select/navigate) · "open"
  // (all stacks spread) · "locked" (piles that never open on select/navigate).
  const [stacksMode, setStacksMode] = useState("stacked");
  const pilesLocked = stacksMode === "locked";
  // Stacks pile grouping is a Gallery (custom) sort feature. Name/Size/Time
  // sorts show every file as a plain tile in its sorted order — no piles.
  // Membership hint (ring) + file-level stack menu are grid-wide (032).
  const stacksActive = isGrid && !inPlaylistView && sort === "custom";
  const stacksHintActive = isGrid && !inPlaylistView;
  useEffect(() => {
    // Drop ?spread= ids that don't exist in this folder.
    if (spreadStackId && folderStacks.length && !folderStacks.some((s) => s.id === spreadStackId)) setSpreadStackId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderStacks, spreadStackId]);
  useEffect(() => {
    // Keep ?spread= in sync (replace: no history spam on open/close).
    // Deferred a tick so a same-gesture selection write lands first. Read the
    // live URL in the callback: React Router's updater can otherwise receive
    // the render-time location and overwrite that new ?s= value.
    const cur = searchParams.get("spread") || "";
    const want = spreadStackId || "";
    if (cur === want) return;
    const t = setTimeout(() => {
      setSearchParams(() => {
        const ns = new URLSearchParams(window.location.search);
        if (spreadStackId) ns.set("spread", spreadStackId);
        else ns.delete("spread");
        return ns;
      }, { replace: true });
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spreadStackId, searchParams]);
  useEffect(() => {
    if (isGrid && !inPlaylistView) refreshStacks(folder);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGrid, folder, inPlaylistView]);
  // Reset grid multi-select + spread whenever the visible set changes meaningfully.
  // Skipped on mount so a ?spread= restore survives the reload.
  const resetSkipRef = useRef(true);
  useEffect(() => {
    if (resetSkipRef.current) { resetSkipRef.current = false; return; }
    setSelKeys(new Set());
    setAnchorKey(null);
    setSpreadStackId(null);
  }, [folder, isFlat, type, filter, sort, activePlId]);
  // Shared view ordering (filter text + type + sort, dirs first) so the
  // list render and the default-selection pick in load() agree.
  // Search/type filters apply to files only — folders are always visible.
  // Numeric created-time cache (rowKey → ms): comparators below must not
  // construct Dates per comparison (O(n log n) parsing on big folders).
  const createdMsCache = useMemo(() => {
    const m = new Map();
    for (const it of items || []) {
      if (!it || it.dir) continue;
      m.set(isFlat ? it.rel || it.name : it.name, Date.parse(it.created || it.mtime || 0) || 0);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, isFlat]);
  const createdMsOf = (it) => {
    const hit = createdMsCache.get(isFlat ? it.rel || it.name : it.name);
    return hit == null ? Date.parse(it.created || it.mtime || 0) || 0 : hit;
  };
  const applyViewOrder = (list) => {
    const raw = filter.trim();
    const isNeg = raw.startsWith("!");
    const term = (isNeg ? raw.slice(1).trim() : raw).toLowerCase();
    let base = list.filter((it) => {
      if (it.dir) return true;
      if (term) {
        const hay = `${isFlat ? withRealName(it.rel || it.name, it.displayName, it.displayDir) : it.displayName || it.name} ${it.name}`.toLowerCase();
        const hit = hay.includes(term);
        if (isNeg ? hit : !hit) return false;
      }
      if (type === "stacks") {
        if (!(Array.isArray(it.stacks) && it.stacks.length > 0)) return false;
      } else if (type !== "all" && fileCategory(it.displayName || it.name) !== type) {
        return false;
      }
      return true;
    });
    if (sort === "custom") {
      // Manual order: dirs stay name-sorted on top; playlist views keep
      // their own order (custom drag-drop is a media-folder feature).
      if (inPlaylistView) return base;
      const dirs = [];
      const files = [];
      for (const it of base) (it.dir ? dirs : files).push(it);
      const col = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      dirs.sort((a, b) => col.compare(a.displayName || a.name, b.displayName || b.name));
      if (customOrderMap.size) {
        const keyOf = (it) => (isFlat ? it.rel || it.name : it.name);
        const byDateDesc = (a, b) => createdMsOf(b) - createdMsOf(a);
        // Files absent from the saved order (new downloads) sit on top,
        // latest first; manually-ordered files keep their saved sequence
        // below them. Pinning by absolute slot buried new files under the
        // whole manual block.
        const fresh = files.filter((it) => !customOrderMap.has(keyOf(it))).sort(byDateDesc);
        const pinned = files.filter((it) => customOrderMap.has(keyOf(it)));
        pinned.sort((a, b) => customOrderMap.get(keyOf(a)) - customOrderMap.get(keyOf(b)));
        return [...dirs, ...fresh, ...pinned];
      }
      // No custom order yet — inside a collection (folder) show latest to oldest,
      // so new downloads naturally prepend.
      if (folder) {
        files.sort((a, b) => createdMsOf(b) - createdMsOf(a));
      }
      return [...dirs, ...files];
    }
    if (sort) {
      const dirs = [];
      const files = [];
      for (const it of base) (it.dir ? dirs : files).push(it);
      const col = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      const by = (a, b) => {
        if (sort === "name") return col.compare(a.displayName || a.name, b.displayName || b.name);
        if (sort === "size") return (a.size || 0) - (b.size || 0);
        if (sort === "time") return createdMsOf(a) - createdMsOf(b);
        return 0;
      };
      files.sort((a, b) => (sortDir === "desc" ? -by(a, b) : by(a, b)));
      dirs.sort((a, b) => col.compare(a.displayName || a.name, b.displayName || b.name));
      return [...dirs, ...files];
    }
    return base;
  };
  // Memoized on exactly what applyViewOrder reads. Rebuilt on every render it
  // was a new array each time, so every memo below (piles, tile widths, row
  // layout, timeline, virtual window) recomputed over ALL files on each click,
  // Shift-select and drag — the grid lagged with ~500+ files.
  const filtered = useMemo(() => {
    const base = inPlaylistView && playlistItemsForView ? playlistItemsForView : items;
    return applyViewOrder(base);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, playlistItemsForView, inPlaylistView, filter, type, sort, sortDir, isFlat, customOrderMap, createdMsCache, folder]);
  // Pile grouping, independent of the measured grid width: a stack with 2+
  // visible members collapses into ONE cell that takes the slot of its first
  // member, and the other members' slots disappear. Shared by the grid
  // renderer and the viewer list so both agree on what "next" is. Null = no
  // grouping (list view, playlist, non-Gallery sorts); callers fall back to
  // plain file order.
  const pileSeq = useMemo(() => {
    if (inPlaylistView || !stacksActive) return null;
    const files = filtered.filter((it) => !it.dir);
    const stackCount = new Map();
    for (const it of files) {
      const st = (it.stacks || [])[0];
      if (st) stackCount.set(st.id, (stackCount.get(st.id) || 0) + 1);
    }
    const seq = [];
    const emitted = new Set();
    for (const it of files) {
      if (emitted.has(it)) continue;
      const st = (it.stacks || [])[0];
      if (st && stackCount.get(st.id) >= 2) {
        const members = files.filter((x) => (x.stacks || [])[0]?.id === st.id && !emitted.has(x));
        if (!members.length) continue;
        for (const m of members) emitted.add(m);
        seq.push({ kind: "pile", stackId: st.id, st, members });
        continue;
      }
      seq.push({ kind: "file", it });
    }
    return seq;
  }, [filtered, inPlaylistView, stacksActive]);
  // The viewer's list, in the order the grid shows: a pile's members are one
  // contiguous run sitting at the pile's cell. Keeping `filtered` order here
  // leaves the members at their scattered positions, so next from the file
  // before a pile shows ONE member and then jumps straight back out to an
  // unrelated file — the stack looks skipped.
  const viewable = (() => {
    if (!pileSeq) return filtered.filter((it) => !it.dir);
    const out = [];
    for (const cell of pileSeq) {
      if (cell.kind === "pile") for (const m of cell.members) out.push(m);
      else out.push(cell.it);
    }
    return out;
  })();
  const isEmptyForList = filtered.length === 0 && (!folder ? playlists.length === 0 : true);
  const filtersActive = type !== "all" || filter.trim() !== "";
  // Missing folder on disk (API 400 ENOENT) with nothing loaded.
  const folderMissing = !!err && items.length === 0 && /ENOENT|no such file or directory|ENOTDIR/i.test(err);
  const clearFilters = () => {
    clearTimeout(filterTimerRef.current); filterTimerRef.current = 0; setFilterText("");
    const ns = new URLSearchParams(searchParams);
    ns.delete("q");
    ns.delete("type");
    setSearchParams(ns, { replace: true });
  };
  // Shown instead of "no files" whenever search/type filters hide everything.
  const filterEmptyNotice = (
    <div data-testid="media-empty-filters" className="empty" style={{ padding: 20, gridColumn: "1 / -1", width: "100%", textAlign: "center" }}>
      <i className="bi bi-funnel" /> No files match the current filters — folders are always shown.
      <div style={{ marginTop: 8 }}>
        <button data-testid="media-clear-filters" type="button" className="btn btn-sm btn-outline-secondary" onClick={clearFilters}>Clear search & type filter</button>
      </div>
    </div>
  );
  // Playlists as selectable items for keyboard nav (root only, not in playlist view) — shown first like folders
  const playlistsAsItems = !folder && !inPlaylistView ? playlists.map((pl) => ({ _isPlaylist: true, _pl: pl, name: pl.name, dir: false, plKey: `playlist:${pl.id}` })) : [];
  const allSelectable = [...playlistsAsItems, ...filtered];
  const selectableKey = (it) => (it && it._isPlaylist ? it.plKey : rowKey(it));
  const pendingSelectRef = useRef(null); // key to restore after the next load (go-up, delete)
  const freshLoadRef = useRef(false); // next committed items scroll once to the selection
  const keyboardScrollRef = useRef(false); // next selection commit scrolls (arrow-key nav)
  const loadSeqRef = useRef(0); // latest folder fetch wins; stale responses are ignored

  // Same-folder reloads (refresh / delete) keep the stale rows mounted while
  // fetching — unmounting the list collapses the page height and the browser
  // clamps scrollY to the top with no way back. Only fresh navigation clears.
  const load = async (f, { clear = false } = {}) => {
    if (clear) setItems([]);
    setLoading(true); setErr("");
    const seq = ++loadSeqRef.current;
    const pending = pendingSelectRef.current;
    pendingSelectRef.current = null;
    try {
      const qs = new URLSearchParams();
      if (f) qs.set("folder", f);
      if (isFlat) qs.set("flat", "1");
      // Bypass the HTTP cache: /api/media answers 304 (empty body) when the
      // listing is unchanged, and a stale cached body would hide freshly
      // generated posters. The 304 guard below keeps strays (proxies) safe.
      const r = await fetch(`/api/media?${qs.toString()}`, { cache: "no-store" });
      if (r.status === 304) {
        if (seq === loadSeqRef.current) setLoading(false);
        return;
      }
      const j = await r.json();
      if (seq !== loadSeqRef.current) return;
      if (!j.ok) throw new Error(j.error || "failed");
      loadCropsRef.current();
      setFolderDisplay({ folder: f || "", shown: j.folderDisplay || "" });
      const fresh = (j.items || []).filter((it) => it.dir || !isPosterFile(it.displayName || it.name));
      const keyOf = (it) => (isFlat ? it.rel || it.name : it.name);
      if (clear) {
        natRatiosRef.current = {};
        setRatios({});
        setImgErr({});
        setThumbLoaded({});
        setGifVideo({});
      } else {
        // Incremental refresh: mounted tiles keep their <img> src, so no new
        // onLoad fires for them — wiping thumbnail state here would stick the
        // spinner over already-loaded images forever. Prune only gone files.
        const freshKeys = new Set(fresh.map(keyOf));
        const pruneGone = (prev) => {
          if (!prev || typeof prev !== "object") return prev;
          let changed = false;
          const next = {};
          for (const k of Object.keys(prev)) {
            if (freshKeys.has(k)) next[k] = prev[k];
            else changed = true;
          }
          return changed ? next : prev;
        };
        setRatios(pruneGone);
        setImgErr(pruneGone);
        setThumbLoaded(pruneGone);
        setGifVideo(pruneGone);
      }
      setItems(fresh);
      // Key-based restore: explicit pending key wins, then keep ?s if still present,
      // else select the first item (playlists first when in root, per user request).
      const allKeys = new Set(fresh.map(keyOf));
      const isRootForSelect = !f && !activePlId;
      if (isRootForSelect) {
        for (const pl of playlists) allKeys.add(`playlist:${pl.id}`);
      }
      const curSel = selKey;
      if (pending && allKeys.has(pending)) {
        if (pending !== curSel) setParam("sel", pending);
      } else if (curSel && allKeys.has(curSel)) {
        // keep — selection survives reload/refresh
      } else if (allKeys.size) {
        if (isRootForSelect && playlists.length) setParam("sel", `playlist:${playlists[0].id}`);
        else {
          // Default to the first VISIBLE item (view order), not raw API order.
          const ordered = applyViewOrder(fresh);
          if (ordered.length) setParam("sel", keyOf(ordered[0]));
          else if (curSel) setParam("sel", "");
        }
      } else if (curSel) {
        setParam("sel", "");
      }
    } catch (e) { if (seq === loadSeqRef.current) setErr(e.message); }
    finally { if (seq === loadSeqRef.current) setLoading(false); }
  };

  // Fresh content (mount / folder / flat change / explicit refresh) scrolls once
  // to the selection. Delete-triggered reloads must NOT scroll (plan 014).
  const refresh = () => { freshLoadRef.current = true; load(folder); };
  // Uploads + lock/unlock jobs (plan 039). Finished work reloads the listing.
  folderNowRef.current = folder;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const tasks = useMediaTasks({ onFilesChanged: () => { if (refreshRef.current) refreshRef.current(); } });
  const vaultOn = !!(tasks.vault && tasks.vault.available);
  const uploadInputRef = useRef(null);
  const osDragDepth = useRef(0);
  const [osDropActive, setOsDropActive] = useState(false);
  // Folder under the pointer during a drag: { key, path, label } or null.
  const [folderDrop, setFolderDrop] = useState(null);
  // Safety net: a drop or drag-end anywhere always clears the upload overlay
  // (a child that swallows the drop event would otherwise leave it stuck).
  useEffect(() => {
    const clear = () => { osDragDepth.current = 0; setOsDropActive(false); setFolderDrop(null); };
    window.addEventListener("drop", clear);
    window.addEventListener("dragend", clear);
    return () => { window.removeEventListener("drop", clear); window.removeEventListener("dragend", clear); };
  }, []);
  // Shift+G popup: POST to generate posters (missing-only or all), stream
  // NDJSON per-file progress into the bottom-right toast (the popup closes on
  // start). Each new poster swaps in live via a per-file cache bust, and the
  // listing reloads silently (throttled) so missing thumbnails appear.
  const runThumbGen = async (mode, keys) => {
    setThumbGenBusy(true);
    setThumbToastDismissed(false);
    setThumbGenResult(null);
    setThumbGenProgress(null);
    // Progress runs in the bottom-right toast, not the popup.
    setThumbGenOpen(false);
    const runFolder = folder;
    // Silent listing reload (no scroll-to-selection), throttled so a fast run
    // reloads at most every ~1.5s; the final reload happens on completion.
    const liveReload = (now) => {
      if (thumbLiveTimerRef.current) { if (!now) return; clearTimeout(thumbLiveTimerRef.current); }
      thumbLiveTimerRef.current = setTimeout(() => { thumbLiveTimerRef.current = null; if (folderNowRef.current === runFolder) load(runFolder); }, now ? 0 : 1500);
    };
    let lastGenerated = 0;
    try {
      const r = await fetch("/api/posters/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(keys ? { folder, mode, keys } : { folder, mode }),
      });
      // Hard errors (400/404/503) are single JSON responses; success is NDJSON.
      if (r.headers.get("content-type") && r.headers.get("content-type").includes("application/json")) {
        const j = await r.json().catch(() => ({ ok: false, error: "invalid response" }));
        if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`);
        setThumbGenResult(j);
        setThumbBust((v) => v + 1);
        liveReload(true);
        return;
      }
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const decoder = new TextDecoder();
      const reader = r.body.getReader();
      let buf = "";
      let result = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          let ev;
          try { ev = JSON.parse(line); } catch { continue; }
          if (ev.type === "progress") {
            setThumbGenProgress({ index: ev.index, total: ev.total, generated: ev.generated, skipped: ev.skipped, failed: ev.failed, file: ev.file });
            if (ev.generated > lastGenerated && ev.file) {
              const stamp = Date.now();
              setPosterBust((m) => ({ ...m, [ev.file]: stamp }));
              liveReload(false);
            }
            lastGenerated = ev.generated || lastGenerated;
          } else if (ev.type === "done") {
            result = ev;
          }
        }
      }
      if (!result) throw new Error("connection closed before the job finished");
      if (!result.ok) throw new Error(result.error || "generation failed");
      setThumbGenResult(result);
      liveReload(true);
    } catch (e) {
      setThumbGenResult({ ok: false, error: e.message || String(e) });
    } finally {
      setThumbGenBusy(false);
    }
  };
  const closeThumbGen = () => {
    // Runs refresh the grid live (per-poster bust + silent reloads), so
    // closing the popup needs no reload of its own.
    setThumbGenOpen(false);
  };
  // Playlist detail fetch when ?pl is set
  useEffect(() => {
    if (!activePlId) { setPlaylistDetail(null); setPlaylistLoading(false); return; }
    setPlaylistLoading(true);
    let cancelled = false;
    let timer = null;
    const url = `/api/playlists/${encodeURIComponent(activePlId)}`;
    // Posters of encrypted videos are paired in the background on the server
    // (`postersPending`): ask again until they are all in.
    const followUp = (playlist, tries) => {
      if (cancelled || !playlist || !playlist.postersPending || tries <= 0) return;
      timer = setTimeout(() => {
        fetch(url).then((r) => r.json()).then((j) => {
          if (cancelled || !j.ok) return;
          setPlaylistDetail(j.playlist);
          followUp(j.playlist, tries - 1);
        }).catch(() => {});
      }, 2000);
    };
    fetch(url).then((r) => r.json()).then((j) => {
      if (!j.ok) throw new Error(j.error || "failed");
      if (cancelled) return;
      setPlaylistDetail(j.playlist);
      followUp(j.playlist, 90);
    }).catch(() => { if (!cancelled) setPlaylistDetail(null); }).finally(() => { if (!cancelled) setPlaylistLoading(false); });
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [activePlId]);
  // Keep detail in sync when playlists list updates (e.g. toggle via hover menu)
  useEffect(() => {
    if (!activePlId || !playlistDetail) return;
    const active = playlists.find((p) => p.id === activePlId);
    if (!active) return;
    const curCount = playlistDetail.items ? playlistDetail.items.length : 0;
    const newCount = active.count ?? (active.items ? active.items.length : 0);
    if (active.updatedAt !== playlistDetail.updatedAt || newCount !== curCount) {
      fetch(`/api/playlists/${encodeURIComponent(activePlId)}`).then((r) => r.json()).then((j) => { if (j.ok) setPlaylistDetail(j.playlist); }).catch(() => {});
    }
  }, [playlists]); // eslint-disable-line react-hooks/exhaustive-deps
  // Custom order: fetch the stored sequence for this folder+flat scope when
  // custom sort becomes active (or the scope changes while active).
  useEffect(() => {
    if (sort !== "custom" || inPlaylistView) return;
    const qs = new URLSearchParams();
    if (folder) qs.set("folder", folder);
    if (isFlat) qs.set("flat", "1");
    fetch(`/api/mediaorder?${qs.toString()}`).then((r) => r.json()).then((j) => {
      if (j && j.ok && Array.isArray(j.order)) setCustomOrder(j.order);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, folder, isFlat, inPlaylistView]);
  // Persist a reordered visible sequence (optimistic: state first, PUT after).
  const saveCustomOrder = (order) => {
    setCustomOrder(order);
    fetch("/api/mediaorder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, flat: isFlat ? "1" : "", order }),
    }).catch(() => {});
  };
  // Reorder helpers operate on the visible file sequence (drag-drop is
  // disabled while search/type filters are active, so visible === all).
  const moveCustomKey = (dragKey, targetKey, after = false) => {
    moveCustomKeys(dragKey ? [dragKey] : [], targetKey, after);
  };
  // Move a block of file keys (a pile's members) as one unit to before/after
  // a target file key in the visible custom order.
  const moveCustomKeys = (dragKeys, targetKey, after = false) => {
    const vis = filtered.filter((it) => !it.dir).map((it) => rowKey(it));
    const next = moveKeys(vis, dragKeys, targetKey, after);
    if (!next) return;
    const set = new Set(dragKeys || []);
    setSelectedKey(vis.filter((k) => set.has(k))[0]);
    saveCustomOrder(next);
  };
  // Is this key a member of the currently spread pile? (Same basename
  // rule as grouping; keeps the pile open when selecting inside it.)
  const isSpreadMember = (k) => {
    if (!spreadStackId || !k) return false;
    const st = folderStacks.find((s) => s.id === spreadStackId);
    const items = st && Array.isArray(st.items) ? st.items : [];
    return items.includes(String(k).split("/").pop());
  };
  // Member file keys of a stack in visible order (works flat + non-flat by
  // matching bare basenames, same rule as pile grouping).
  const pileMemberKeys = (stackId) => {
    const st = folderStacks.find((s) => s.id === stackId);
    const items = st && Array.isArray(st.items) ? st.items : [];
    if (!items.length) return [];
    const set = new Set(items);
    return filtered.filter((it) => !it.dir && set.has(String(rowKey(it)).split("/").pop())).map((it) => rowKey(it));
  };
  // Animations are handled in the FLIP layout effect (rolled out from the pile
  // cell on open, folded back into the front card on user close).
  // For a given mouse point inside the tile container, find the nearest file
  // tile and where on it the drop should land: its closest edge/side, which
  // tells us both the insertion point (before/after the tile) and the visual
  // line position (left/right/top/bottom of the tile).
  // `skip` is a Set of dragged keys (single file or whole pile block incl.
  // the pile id). Pile containers resolve to an edge member file key so
  // drops onto piles insert before/after the whole pile.
  const nearestDropInfo = (container, px, py, skip) => {
    const skipSet = skip instanceof Set ? skip : new Set(skip ? [skip] : []);
    const vis = filtered.filter((it) => !it.dir).map((it) => rowKey(it));
    const els = container.querySelectorAll("[data-filename]");
    let best = null;
    let bestDist = Infinity;
    for (const el of els) {
      if (skipSet.has(el.dataset.filename)) continue;
      if (el.classList.contains("media-tile-folder")) continue;
      // Inner cascade tiles of a collapsed pile are hidden: the pile
      // container itself represents the whole block as drop target.
      if (el.getAttribute("data-testid") === "media-tile-file" && el.closest && el.closest('[data-testid="media-tile-pile"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const dx = px < r.left ? r.left - px : px > r.right ? px - r.right : 0;
      const dy = py < r.top ? r.top - py : py > r.bottom ? py - r.bottom : 0;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestDist) { bestDist = d; best = el; }
    }
    if (!best) return null;
    const r = best.getBoundingClientRect();
    let side, align;
    if (px < r.left) { side = "before"; align = "left"; }
    else if (px > r.right) { side = "after"; align = "right"; }
    else if (py < r.top) { side = "before"; align = "top"; }
    else if (py > r.bottom) { side = "after"; align = "bottom"; }
    else {
      // Hovering ON the item: it is the destination, so the dragged file
      // takes its slot. If the target sits after the source, that slot is
      // one position ahead (after the target); otherwise it is before it.
      const firstDrag = [...skipSet].find((k) => vis.includes(k));
      const si = firstDrag !== undefined ? vis.indexOf(firstDrag) : -1;
      const ti = vis.indexOf(best.dataset.filename);
      if (si > -1 && ti > -1 && si < ti) { side = "after"; align = "right"; }
      else { side = "before"; align = "left"; }
    }
    let key = best.dataset.filename;
    if (best.getAttribute("data-testid") === "media-tile-pile") {
      // Dropping onto a pile inserts before/after the whole pile block:
      // resolve to the edge member in visible order.
      const mem = pileMemberKeys(key);
      if (!mem.length) return null;
      if (side === "after") key = mem[mem.length - 1];
      else key = mem[0];
      // If the dragged block sits before the pile, "before pile" really
      // means after it (same slot rule as files above).
      const firstDrag = [...skipSet].find((k) => vis.includes(k));
      const si = firstDrag !== undefined ? vis.indexOf(firstDrag) : -1;
      const ti = vis.indexOf(key);
      if (si > -1 && ti > -1 && si < ti && side !== "after") { side = "after"; align = "right"; key = mem[mem.length - 1]; }
    }
    return { key, side, align };
  };
  const sameDropInfo = (a, b) => !!a && !!b && a.key === b.key && a.side === b.side && a.align === b.align;
  useEffect(() => () => { if (playlistMenuCloseTimer.current) clearTimeout(playlistMenuCloseTimer.current); if (yTimerRef.current) clearTimeout(yTimerRef.current); }, []);
  // Merge server-side dimensions without resetting thumbnails
  // (setItems/load would flash spinners). Retries a few times so entries
  // still warming on the server land without a reload. Playlist view items
  // get `ratio` inline from the detail endpoint instead.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const dimsPollRef = useRef({ scope: "", rounds: 0, timer: null });
  useEffect(() => {
    if (inPlaylistView || !items.length) return undefined;
    const scopeKey = `${folder}\n${isFlat ? 1 : 0}\n${items.length}`;
    const st = dimsPollRef.current;
    if (st.scope !== scopeKey) {
      st.scope = scopeKey;
      st.rounds = 0;
      if (st.timer) { clearInterval(st.timer); st.timer = null; }
    }
    const qs = new URLSearchParams();
    if (folder) qs.set("folder", folder);
    if (isFlat) qs.set("flat", "1");
    const query = qs.toString();
    const doFetch = () => {
      const cur = itemsRef.current;
      if (!cur.some((it) => !it.dir && !Number.isFinite(it.ratio))) { stopPoll(); return; }
      if (st.rounds >= 4) { stopPoll(); return; }
      st.rounds += 1;
      fetch(`/api/mediadims?${query}`).then((r) => r.json()).then((j) => {
        if (!j || !j.ok || !j.dims) return;
        setRatios((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const [k, v] of Object.entries(j.dims)) {
            if (!Number.isFinite(v) || k in next) continue;
            next[k] = v;
            changed = true;
          }
          return changed ? next : prev;
        });
      }).catch(() => {});
    };
    const stopPoll = () => { if (st.timer) { clearInterval(st.timer); st.timer = null; } };
    doFetch();
    st.timer = setInterval(doFetch, 4000);
    return () => { if (st.timer) { clearInterval(st.timer); st.timer = null; } };
  }, [items, folder, isFlat, inPlaylistView]);
  const handleCreatePlaylist = async () => {
    const name = String(newPlaylistName || "").trim();
    if (!name) return;
    setCreatingPlaylist(true); setPlaylistErr("");
    try { await createPlaylist(name); setNewPlaylistName(""); } catch (e) { setPlaylistErr(e.message || String(e)); } finally { setCreatingPlaylist(false); }
  };
  const openPlaylist = (id) => {
    setMenuOpen(false);
    const ns = new URLSearchParams(searchParams);
    ns.set("pl", id);
    ns.delete("p");
    // clear folder crumbs when opening playlist? keep folder for context but playlist view ignores it
    setSearchParams(ns, { replace: true });
  };
  const closePlaylist = () => {
    setMenuOpen(false);
    const ns = new URLSearchParams(searchParams);
    ns.delete("pl"); ns.delete("p");
    setSearchParams(ns, { replace: true });
  };
  useEffect(() => { freshLoadRef.current = true; load(folder, { clear: true }); }, [folder, isFlat]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (searchParams.get("open")) setParam("open", "");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Derived selection: index follows the ?s key (single select, now includes playlists when in root)
  const selectedIdx = selKey ? allSelectable.findIndex((it) => selectableKey(it) === selKey) : -1;
  // Key-based viewer: index follows the viewed key across reloads/deletes.
  const viewerIdx = viewerKey ? viewable.findIndex((v) => rowKey(v) === viewerKey) : null;
  const viewerOpen = viewerKey != null;
  const lastViewerIdxRef = useRef(0);
  // Library help belongs to the no-player context: close it when the player opens
  // (the player renders its own copy of the guide while open).
  useEffect(() => { if (viewerOpen) setShowHelp(false); }, [viewerOpen]);
  useEffect(() => {
    if (viewerIdx != null && viewerIdx !== -1) lastViewerIdxRef.current = viewerIdx;
  }, [viewerIdx]);
  // Index actually rendered by the viewer (last position while reloading).
  const shownViewerIdx = viewerOpen
    ? (viewerIdx !== null && viewerIdx !== -1 ? viewerIdx : Math.min(lastViewerIdxRef.current, Math.max(0, viewable.length - 1)))
    : null;

  // Grid piles render member tiles inside the pile container: those inner
  // tiles are not nav cells. TILE_NAV_Q selects only top-level cells
  // (pile container counts as one cell for its members), and navSelectedEl
  // prefers the pile container over an inner tile when both are marked.
  const TILE_NAV_Q = '[data-testid="media-tile-file"]:not([data-testid="media-tile-pile"] [data-testid="media-tile-file"]), [data-testid="media-tile-folder"], [data-testid="media-tile-playlist"], [data-testid="media-tile-pile"]';
  const navSelectedEl = () => {
    const all = [...document.querySelectorAll('[data-selected="true"]')];
    if (!all.length) return null;
    return all.find((el) => el.getAttribute("data-testid") === "media-tile-pile" || !(el.closest && el.closest('[data-testid="media-tile-pile"]'))) || all[0];
  };
  // Sticky-aware scroll: native scrollIntoView({block:"nearest"}) ignores the
  // sticky toolbar, leaving the row hidden under it or bottom-flush. Scroll
  // manually only when the selected row is actually out of view.
  // Directional minimal scroll: rows leaving through the top pin just below
  // the sticky toolbar; rows leaving through the bottom only just come into
  // view at the bottom edge (never yanked up to the top).
  const scrollSelectionIntoView = (smooth = false) => {
    const el = navSelectedEl();
    if (!el) {
      // Windowed grid: the selected row isn't rendered, so there is nothing
      // to measure yet. Pull it into the window and re-run when it lands.
      revealKeyInWindow(selKey, () => scrollSelectionIntoView(smooth));
      return;
    }
    // Cancel any in-flight smooth scroll first: single presses glide, so when
    // reversing direction the previous animation is still running and the
    // measurement below reads a mid-flight position (row looks in-view, no
    // scroll fires, animation settles with the selection out of view — the
    // "two presses to turn around" bug). Measuring at rest fixes it.
    window.scrollTo({ top: window.scrollY, behavior: "auto" });
    const sticky = document.querySelector(`[data-testid="media-sticky"]`);
    const offset = (sticky ? sticky.offsetHeight : 0) + 12;
    const rect = el.getBoundingClientRect();
    const behavior = smooth ? "smooth" : "auto";
    if (rect.top < offset) {
      window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - offset), behavior });
    } else if (rect.bottom > window.innerHeight) {
      window.scrollTo({ top: window.scrollY + (rect.bottom - window.innerHeight) + 12, behavior });
    }
  };

  // Scroll ONLY on fresh content load (mount / folder change / explicit refresh).
  // Delete reloads, viewer close, clicks and double-clicks never scroll.
  useEffect(() => {
    if (!freshLoadRef.current || loading || !filtered.length || viewerOpen) return;
    freshLoadRef.current = false;
    scrollSelectionIntoView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, loading]);
  // Keyboard navigation arms a one-shot scroll so the highlight stays visible.
  // Single presses glide (smooth); held-key repeats snap (instant) so the
  // view advances one row at a time instead of chasing a smooth animation.
  useEffect(() => {
    if (!keyboardScrollRef.current || viewerOpen) { keyboardScrollRef.current = false; return; }
    const smooth = keyboardScrollRef.current === "smooth";
    keyboardScrollRef.current = false;
    scrollSelectionIntoView(smooth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIdx]);

  useEffect(() => {
    if (viewerOpen || confirmState.open || promptState.open || alertState.open || !!deleteTarget || !!folderDel || !!multiDeleteTarget) return;
    const moveSelection = (delta, smooth = true) => {
      if (!allSelectable.length) return;
      const base = selectedIdx !== -1 ? selectedIdx : (delta > 0 ? -1 : 0);
      const next = Math.min(allSelectable.length - 1, Math.max(0, base + delta));
      keyboardScrollRef.current = smooth ? "smooth" : "instant";
      selectSingleKey(selectableKey(allSelectable[next]));
    };
    // Grid view: move to the nearest tile/chip in a direction (WASD).
    // Piles ("media-tile-pile") are single cells: keyboard entering a pile
    // expands it with a SINGLE primary (first member) — never mass-selects.
    // Moving onto a file outside the spread pile collapses it again.
const collapseSpreadUnlessMember = (fid) => {
        const spread = spreadStackIdRef.current;
        if (!spread || !fid) return;
        const st = (folderStacksRef.current || []).find((s) => s.id === spread);
        const items = st && Array.isArray(st.items) ? st.items : [];
        if (!items.includes(String(fid).split("/").pop())) closeSpread();
      };
    // Keyboard motion is always single-select: primary + selKeys + anchor
    // move together so no stale multi-selection (ghost outlines) survives.
    const selectSingleKey = (k) => {
      if (!k) return;
      // Atomic URL write (plan 019): the collapse above changes ?spread= in
      // the same gesture as ?s= — write both in one updater (same membership
      // test as collapseSpreadUnlessMember so URL and state agree).
      const spread = spreadStackIdRef.current;
      const st = spread ? (folderStacksRef.current || []).find((s) => s.id === spread) : null;
      const items = st && Array.isArray(st.items) ? st.items : [];
      const keep = spread && items.includes(String(k).split("/").pop()) ? spread : null;
      collapseSpreadUnlessMember(k);
      setSelKeys(new Set([k]));
      setAnchorKey(k);
      setSelectedKeyAndSpread(k, keep);
    };
    const landOn = (el, dir) => {
      if (el.getAttribute("data-testid") === "media-tile-pile") {
        const entry = gridVisibleRef.current.find((ve) => ve.kind === "pile" && ve.stackId === el.getAttribute("data-filename"));
        if (entry && entry.members && entry.members.length) {
          // Locked piles stay collapsed: always land on the first member.
          // Unlocked piles spread open: land on the nearest edge (first
          // from left/above, last from right/below).
          const m = pileLandMember(entry.members, dir, stacksModeRef.current === "locked");
          if (stacksModeRef.current !== "locked") { capturePileRect(entry.stackId); setSpreadStackId(entry.stackId); }
          const fk = rowKey(m);
          setSelKeys(new Set([fk]));
          setAnchorKey(fk);
          // Atomic URL write (plan 019): pile entry changes ?s= and ?spread=
          // together. Locked mode touches no spread (keep URL as-is, no race).
          setSelectedKeyAndSpread(fk, stacksModeRef.current === "locked" ? spreadStackIdRef.current : entry.stackId);
        }
        return;
      }
      const fid = el.getAttribute("data-filename");
      if (fid) selectSingleKey(fid);
    };
    // Nearest tile/chip from `current` in `dir` (shared by selection
    // movement and keyboard reorder). Left/right ignore other rows.
    const spatialBest = (dir, current, nodes) => {
      const cr = current.getBoundingClientRect();
      const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
      if (dir === "up" || dir === "down") {
        // Vertical moves land on the nearest row's tile that horizontally
        // overlaps the current one the most. Wide tiles below have off-center
        // centers, so center alignment would skip them and jump sideways;
        // horizontal overlap keeps the column relationship across rows and
        // center distance only breaks exact ties.
        const below = dir === "down";
        let minGap = Infinity;
        for (const el of nodes) {
          if (el === current) continue;
          const r = el.getBoundingClientRect();
          const g = below ? r.top - cr.bottom : cr.top - r.bottom;
          if (g >= 4 && g < minGap) minGap = g;
        }
        if (minGap === Infinity) return null;
        let best = null, bestScore = Infinity;
        for (const el of nodes) {
          if (el === current) continue;
          const r = el.getBoundingClientRect();
          const g = below ? r.top - cr.bottom : cr.top - r.bottom;
          if (g < 4 || g > minGap + 48) continue;
          const x = r.left + r.width / 2;
          const overlap = Math.min(cr.right, r.right) - Math.max(cr.left, r.left);
          // Overlap class dominates; within a class the closest center wins.
          const secondary = overlap > 0
            ? -overlap * 1000 + Math.abs(x - cx)
            : Math.max(cr.left - r.right, r.left - cr.right, 0) * 1000 + Math.abs(x - cx);
          if (secondary < bestScore) { bestScore = secondary; best = el; }
        }
        return best;
      }
      let best = null, bestScore = Infinity;
      for (const el of nodes) {
        if (el === current) continue;
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const dx = x - cx, dy = y - cy;
        let primary, secondary;
        // Left/right stay on the same visual row: candidates on other rows
        // are ignored so row-end Right falls through to array order below
        // instead of jumping to the far-right tile elsewhere on the page.
        if (dir === "left") { if (dx >= -4) continue; if (Math.abs(r.top - cr.top) >= 4) continue; primary = -dx; secondary = Math.abs(dy); }
        else if (dir === "right") { if (dx <= 4) continue; if (Math.abs(r.top - cr.top) >= 4) continue; primary = dx; secondary = Math.abs(dy); }
        else { if (dy <= 4) continue; primary = dy; secondary = Math.abs(dx); }
        const score = primary + secondary * 2.5;
        if (score < bestScore) { bestScore = score; best = el; }
      }
      return best;
    };
    // Windowed grid: the cell a move needs may not be rendered yet. Scroll it
    // into the window and re-run the move once the new rows are in the DOM.
    const navViaWindow = (dir, key, retry) => {
      const v = virtNavRef.current;
      if (!v || !v.on || !v.win) return false;
      let row = key != null ? v.rowOfKey(key) : -1;
      if (row < 0) {
        if (dir === "down" || dir === "right") {
          if (v.win.end >= v.rowCount) return false;
          row = Math.min(v.rowCount - 1, v.win.end);
        } else if (dir === "up" || dir === "left") {
          if (v.win.start <= 0) return false;
          row = Math.max(0, v.win.start - 1);
        } else return false;
      }
      if (row >= v.win.start && row < v.win.end) return false;
      navEdgeRef.current = retry;
      return v.scrollRow(row);
    };
    const moveSelectionSpatial = (dir, smooth = true) => {
      const nodes = [...document.querySelectorAll(TILE_NAV_Q)];
      if (!nodes.length) return;
      const current = navSelectedEl();
      if (!current) {
        // Windowed grid: the selected cell isn't rendered, so "first tile" is
        // the wrong answer — it throws the selection to the top of the folder.
        // Bring the selected row into the window and move on from there.
        if (revealKeyInWindow(selKey, () => moveSelectionSpatial(dir, smooth))) return;
        keyboardScrollRef.current = true;
        landOn(nodes[0], dir);
        return;
      }
      const best = spatialBest(dir, current, nodes);
      if (!best && (dir === "left" || dir === "right")) {
        // Row edge: move to the next/prev cell in VISUAL grid order (not
        // folder order — members of a spread pile would otherwise jump to
        // unrelated files and wrongly collapse the pile).
        const delta = dir === "right" ? 1 : -1;
        const order = gridVisibleRef.current;
        const curGKey = current.getAttribute("data-testid") === "media-tile-pile"
          ? `stack:${current.getAttribute("data-filename")}`
          : current.getAttribute("data-filename");
        const gi = order.findIndex((ve) => ve.key === curGKey);
        if (gi !== -1 && order.length) {
          const gj = gi + delta;
          if (gj >= 0 && gj < order.length) {
            keyboardScrollRef.current = smooth ? "smooth" : "instant";
            const target = order[gj];
            if (target.kind === "pile") {
              const pel = nodes.find((n) => n.getAttribute("data-testid") === "media-tile-pile" && n.getAttribute("data-filename") === target.stackId);
              if (pel) { landOn(pel, dir); return; }
              if (navViaWindow(dir, target.key, () => moveSelectionSpatial(dir, smooth))) return;
            } else {
              if (navViaWindow(dir, target.key, () => moveSelectionSpatial(dir, smooth))) return;
              selectSingleKey(target.key);
              return;
            }
          }
          return;
        }
        // Non file/pile cells (folders at root): fall back to DOM order.
        const ci = nodes.indexOf(current);
        const ni = ci + delta;
        if (ci !== -1 && ni >= 0 && ni < nodes.length) {
          keyboardScrollRef.current = smooth ? "smooth" : "instant";
          landOn(nodes[ni], dir);
        }
        return;
      }
      if (best) {
        keyboardScrollRef.current = smooth ? "smooth" : "instant";
        landOn(best, dir);
      } else {
        navViaWindow(dir, null, () => moveSelectionSpatial(dir, smooth));
      }
    };
    // Grid view: Shift+W / Shift+S jumps a full page up / down, keeping the
    // column. Tiles are grouped into visual rows by offsetTop.
    const moveSelectionPage = (dir, smooth = true) => {
      const nodes = [...document.querySelectorAll(TILE_NAV_Q)];
      if (!nodes.length) return;
      const rows = [];
      for (const el of nodes) {
        const top = el.offsetTop;
        const row = rows.find((r) => Math.abs(r.top - top) < 4);
        if (row) row.els.push(el);
        else rows.push({ top, els: [el] });
      }
      rows.sort((a, b) => a.top - b.top);
      let curRow = dir > 0 ? 0 : rows.length - 1, curCol = 0;
      const current = navSelectedEl();
      if (current) {
        const ci = rows.findIndex((r) => r.els.includes(current));
        if (ci !== -1) { curRow = ci; curCol = rows[ci].els.indexOf(current); }
      }
      const sticky = document.querySelector('[data-testid="media-sticky"]');
      const offset = (sticky ? sticky.offsetHeight : 0) + 24;
      {
        const v = virtNavRef.current;
        if (v && v.on && v.win) {
          const atEdge = dir > 0 ? curRow >= rows.length - 1 : curRow <= 0;
          const more = dir > 0 ? v.win.end < v.rowCount : v.win.start > 0;
          if (atEdge && more) {
            navEdgeRef.current = () => moveSelectionPage(dir, smooth);
            v.scrollRow(dir > 0 ? Math.min(v.rowCount - 1, v.win.end) : Math.max(0, v.win.start - 1));
            return;
          }
        }
      }
      const heights = rows.map((r) => Math.max(...r.els.map((el) => el.offsetHeight || GRID_TARGET_H)));
      const rowH = [...heights].sort((a, b) => a - b)[Math.floor(heights.length / 2)] || GRID_TARGET_H;
      const rowsPerPage = Math.max(1, Math.floor((window.innerHeight - offset) / (rowH + GRID_GAP)));
      const nextRow = Math.min(rows.length - 1, Math.max(0, curRow + dir * rowsPerPage));
      const target = rows[nextRow].els[Math.min(curCol, rows[nextRow].els.length - 1)];
      if (target) {
        keyboardScrollRef.current = smooth ? "smooth" : "instant";
        landOn(target, dir > 0 ? "down" : "up");
      }
    };
    const onKey = (e) => {
      // Q closes any open popup/modal instead of navigating up.
      if ((e.key || "").toLowerCase() === "q" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const typing = e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable);
        if (!typing) {
          if (showHelp) { e.preventDefault(); setShowHelp(false); return; }
          if (thumbGenOpen) { e.preventDefault(); closeThumbGen(); return; }
          if (ctxMenu) { e.preventDefault(); setCtxMenu(null); return; }
          if (confirmState.open) { e.preventDefault(); setConfirmState({ open: false, id: null, name: "" }); return; }
          if (promptState.open) { e.preventDefault(); setPromptState({ open: false, id: null, value: "" }); return; }
          if (alertState.open) { e.preventDefault(); setAlertState({ open: false, title: "", message: "" }); return; }
          if (deleteTarget) { e.preventDefault(); setDeleteTarget(null); return; }
          if (multiDeleteTarget) { e.preventDefault(); setMultiDeleteTarget(null); return; }
          if (folderDel) { e.preventDefault(); setFolderDel(null); return; }
        }
      }
      if (confirmState.open || promptState.open || alertState.open || !!deleteTarget || !!folderDel || !!multiDeleteTarget) return;
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.isContentEditable) return;
      const k = e.key;
      // App-wide WASD navigation (lib/wasdNav.js). While its cursor is out on
      // the toolbar or the menu these keys are its own, not the selection's.
      const wasdKey = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && /^[wasd]$/i.test(k);
      // The same goes while a menu or dialog covers the page: the cursor works
      // inside it, and the files underneath stay put.
      if ((wasdKey || k === " " || k === "Enter") && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !viewerOpen && (wasdRoaming() || wasdCovered())) return;
      // And at the top or bottom of the files the selection has nowhere left
      // to go, so the key carries on to the controls beyond them.
      if (wasdKey && !viewerOpen && !showHelp && !menuOpen && !thumbGenOpen) {
        const wdir = { w: "up", s: "down" }[k.toLowerCase()];
        if (wdir) {
          let edgeEl = null;
          if (isGrid) {
            const current = navSelectedEl();
            const v = virtNavRef.current;
            const more = v && v.on && v.win ? (wdir === "down" ? v.win.end < v.rowCount : v.win.start > 0) : false;
            if (current && !more && !spatialBest(wdir, current, [...document.querySelectorAll(TILE_NAV_Q)])) edgeEl = current;
          } else if (allSelectable.length && selectedIdx === (wdir === "up" ? 0 : allSelectable.length - 1)) {
            edgeEl = document.querySelector('[data-testid="media-row"][data-selected="true"]');
          }
          if (edgeEl && wasdLeave(edgeEl, wdir)) { e.preventDefault(); return; }
        }
      }
      const isUp = k === "ArrowUp" || k === "w" || k === "W";
      const isDown = k === "ArrowDown" || k === "s" || k === "S";
      const isLeft = k === "ArrowLeft" || k === "a" || k === "A";
      const isRight = k === "ArrowRight" || k === "d" || k === "D";
      const isEnter = k === " " || k === "Enter";
      const lowK = k.toLowerCase();
      if ((k === "/" || k === "?") && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); setShowHelp((v) => !v); return; }
      if (k === "Escape" && showHelp) { e.preventDefault(); setShowHelp(false); return; }
      // Sticky overflow menu (plan 030): Esc closes it first.
      if (k === "Escape" && menuOpen) { e.preventDefault(); setMenuOpen(false); return; }
      // Thumbnail generation popup: Esc closes it.
      if (k === "Escape" && thumbGenOpen) { e.preventDefault(); closeThumbGen(); return; }
      // Grid: Esc clears multi-select and collapses any spread stack.
      if (isGrid && !inPlaylistView && k === "Escape") {
        e.preventDefault();
        const hadSpread = !!spreadStackIdRef.current;
        if (hadSpread) closeSpread();
        setSelKeys(new Set(selKey ? [selKey] : []));
        setAnchorKey(selKey || null);
        if (hadSpread) return;
      }
      // E (or the keyboard's own menu key) opens the right-click menu for the
      // selected file or folder, as a right-click on it would. Inside the menu
      // the WASD cursor takes over (lib/wasdNav.js).
      if ((lowK === "e" || k === "ContextMenu") && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !wasdCovered() && !wasdRoaming()) {
        const target = isGrid ? navSelectedEl() : document.querySelector('[data-testid="media-row"][data-selected="true"]');
        if (target) {
          e.preventDefault();
          if (e.repeat) return;
          const r = target.getBoundingClientRect();
          target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2), button: 2 }));
          requestAnimationFrame(() => requestAnimationFrame(wasdEnter));
          return;
        }
      }
      // 1 focuses the search / filter bar (opens the overflow menu first
      // on mobile, where the input is hidden while collapsed).
      if (k === "1" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        setMenuOpen(true);
        requestAnimationFrame(() => { if (filterInputRef.current) filterInputRef.current.focus(); });
        return;
      }
      // Grid: X cycles the stacks mode — stacked → open → locked (same as the
      // toolbar stacks-toggle button).
      if (isGrid && !inPlaylistView && lowK === "x" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        cycleStacksMode();
        return;
      }
      if (lowK === "g" && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // Shift+G (key reads "G" on US layouts): thumbnail generation popup.
        // Reload the folder silently (no scroll) so grid thumbnails and the
        // popup's counts are fresh before the user decides what to generate.
        // Reset any previous run's state so the popup never shows a stale
        // "Done" from last time.
        e.preventDefault();
        if (!viewerOpen && !inPlaylistView) {
          if (!thumbGenOpen && !thumbGenStateRef.current.busy) {
            setThumbGenResult(null);
            setThumbGenProgress(null);
            load(folder);
          }
          setThumbGenOpen(true);
        }
        return;
      }
      if (lowK === "g" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); setParam("view", isGrid ? "list" : ""); }
      else if (lowK === "j" && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); if (isFlat) setParam("flat", ""); else setConfirmState({ open: true, id: "flatten:", name: "" }); }
      else if (k === "2" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        const order = TYPE_CHIPS.map((c) => c[0]);
        const i = order.indexOf(type);
        const next = order[(i + 1) % order.length];
        setType(next);
      }
      else if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3" || e.code === "Digit4")) {
        // Shift+1/2/3/4 toggles Gallery/Name/Size/Time sort (grid + list, viewer closed).
        // Uses e.code: with Shift held the key reads "!" / "@" / "#" / "$" on US layouts.
        e.preventDefault();
        if (e.code === "Digit1") toggleSort("custom");
        else if (e.code === "Digit2") toggleSort("name");
        else if (e.code === "Digit3") toggleSort("size");
        else toggleSort("time");
      }
      else if (lowK === "p" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (e.repeat) return;
        e.preventDefault();
        // Grid multi-select: p p deletes all selected files
        const multiKeys = isGrid && !inPlaylistView ? [...selectedKeysForStack].filter((k) => { const it = filtered.find((x) => rowKey(x) === k); return it && !it.dir && !it._isPlaylist; }) : [];
        if (multiKeys.length > 1) {
          const armKey = "multi:" + multiKeys.slice().sort().join("|");
          const now = Date.now();
          if (now - lastYRef.current < 600 && yArmRef.current === armKey) {
            lastYRef.current = 0;
            yArmRef.current = null;
            setYArmKey(null);
            if (yTimerRef.current) { clearTimeout(yTimerRef.current); yTimerRef.current = null; }
            const targets = multiKeys.map((k) => filtered.find((x) => rowKey(x) === k)).filter(Boolean);
            if (targets.length) {
              const deletedKeys = targets.map((t) => rowKey(t));
              const deletedSet = new Set(deletedKeys);
              const idxs = deletedKeys.map((k) => filtered.findIndex((x) => rowKey(x) === k)).filter((i) => i !== -1).sort((a, b) => a - b);
              let nextKey = null;
              if (idxs.length) {
                const max = idxs[idxs.length - 1];
                for (let i2 = max + 1; i2 < filtered.length; i2++) { const rk = rowKey(filtered[i2]); if (!deletedSet.has(rk)) { nextKey = rk; break; } }
                if (!nextKey) { const min = idxs[0]; for (let i2 = min - 1; i2 >= 0; i2--) { const rk = rowKey(filtered[i2]); if (!deletedSet.has(rk)) { nextKey = rk; break; } } }
              }
              (async () => {
                for (const it of targets) {
                  try {
                    const key = rowKey(it);
                    const isPlItem = !!it._isPlaylistItem;
                    const slash = key.lastIndexOf("/");
                    let parent, base;
                    if (isPlItem) { parent = slash === -1 ? "" : key.slice(0, slash); base = slash === -1 ? key : key.slice(slash + 1); }
                    else { parent = slash === -1 ? folder : (folder ? `${folder}/${key.slice(0, slash)}` : key.slice(0, slash)); base = slash === -1 ? key : key.slice(slash + 1); }
                    await fetch(`/api/media?folder=${encodeURIComponent(parent)}&name=${encodeURIComponent(base)}`, { method: "DELETE" });
                  } catch {}
                }
                if (nextKey) {
                  pendingSelectRef.current = nextKey;
                  setSelKeys(new Set([nextKey]));
                  setAnchorKey(nextKey);
                  setSelectedKey(nextKey);
                } else {
                  setSelKeys(new Set());
                  setAnchorKey(null);
                  if (deletedSet.has(selKey)) setSelectedKey("");
                }
                setItems((prev) => prev.filter((x) => { const rk = rowKey(x); return !deletedSet.has(rk) && !deletedSet.has(playlistKeyForMedia(folder, rk)); }));
                if (!nextKey && deletedSet.size) refresh();
              })();
            }
          } else {
            lastYRef.current = now;
            yArmRef.current = armKey;
            setYArmKey(armKey);
            if (yTimerRef.current) clearTimeout(yTimerRef.current);
            yTimerRef.current = setTimeout(() => { setYArmKey(null); yArmRef.current = null; lastYRef.current = 0; yTimerRef.current = null; }, 600);
          }
          return;
        }
        if (selectedIdx === -1) return;
        const it = allSelectable[selectedIdx];
        if (!it || it._isPlaylist || it.dir) return;
        const now = Date.now();
        const k = selectableKey(it);
        if (now - lastYRef.current < 600 && yArmRef.current === k) {
          lastYRef.current = 0;
          yArmRef.current = null;
          setYArmKey(null);
          if (yTimerRef.current) { clearTimeout(yTimerRef.current); yTimerRef.current = null; }
          if (runDeleteItemRef.current) runDeleteItemRef.current(it);
        } else {
          lastYRef.current = now;
          yArmRef.current = k;
          setYArmKey(k);
          if (yTimerRef.current) clearTimeout(yTimerRef.current);
          yTimerRef.current = setTimeout(() => { setYArmKey(null); yArmRef.current = null; lastYRef.current = 0; yTimerRef.current = null; }, 600);
        }
      }
      else if (isGrid && !inPlaylistView && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && (lowK === "w" || lowK === "a" || lowK === "s" || lowK === "d")) {
        // Shift+WASD: move the selected file for manual ordering (custom
        // sort only). Moving onto a pile joins it; moving a spread member
        // outside its pile detaches it (same as drag rules).
        e.preventDefault();
        if (sort !== "custom" || filtersActive) return;
        if (!allSelectable.length || selectedIdx === -1) return;
        const it = allSelectable[selectedIdx];
        if (!it || it._isPlaylist || it.dir) return;
        const dk = selectableKey(it);
        const afterMove = () => { keyboardScrollRef.current = false; scrollSelectionIntoView(!e.repeat); };
        const vis = filtered.filter((x) => !x.dir).map((x) => rowKey(x));
        if (lowK === "a" || lowK === "d") {
          const i = vis.indexOf(dk);
          const j = i + (lowK === "d" ? 1 : -1);
          if (i === -1 || j < 0 || j >= vis.length) return;
          detachIfOutsideSpread([dk], vis[j]);
          moveCustomKeys([dk], vis[j], lowK === "d");
          afterMove();
          return;
        }
        // Up/down: take the slot of the tile above/below (pile = join it).
        const nodes = [...document.querySelectorAll(TILE_NAV_Q)];
        const current = navSelectedEl();
        if (!nodes.length || !current) return;
        const best = spatialBest(lowK === "w" ? "up" : "down", current, nodes);
        if (!best || best === current) return;
        if (best.getAttribute("data-testid") === "media-tile-pile") {
          const sid = best.getAttribute("data-filename");
          const entry = gridVisibleRef.current.find((ve) => ve.kind === "pile" && ve.stackId === sid);
          const mem = entry && entry.members ? entry.members.map((m) => rowKey(m)) : pileMemberKeys(sid);
          if (!mem.length) return;
          const after = lowK === "s";
          const edge = after ? mem[mem.length - 1] : mem[0];
          if (edge === dk) return;
          moveCustomKeys([dk], edge, after);
          if (!mem.includes(dk) && stacksModeRef.current !== "locked") {
            addStackItems(sid, [dk], folder).then(() => {
              detachIfOutsideSpread([dk], edge);
              refreshStacksAndAnnotate();
            }).catch(() => {});
          }
          afterMove();
          return;
        }
        const tk = best.getAttribute("data-filename");
        if (!tk || tk === dk) return;
        const si = vis.indexOf(dk), ti = vis.indexOf(tk);
        detachIfOutsideSpread([dk], tk);
        moveCustomKeys([dk], tk, si > -1 && ti > -1 ? si < ti : lowK === "s");
        afterMove();
      }
      else if (isGrid && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (lowK === "w" || lowK === "s")) {
        e.preventDefault();
        moveSelectionPage(lowK === "w" ? -1 : 1, !e.repeat);
      }
      else if (isGrid && !e.ctrlKey && !e.altKey && !e.metaKey && (lowK === "w" || lowK === "a" || lowK === "s" || lowK === "d" || lowK === "q"
        || (!e.shiftKey && (k === "ArrowUp" || k === "ArrowLeft" || k === "ArrowDown" || k === "ArrowRight")))) {
        e.preventDefault();
        const glide = !e.repeat;
        if (lowK === "w" || k === "ArrowUp") moveSelectionSpatial("up", glide);
        else if (lowK === "a" || k === "ArrowLeft") moveSelectionSpatial("left", glide);
        else if (lowK === "s" || k === "ArrowDown") moveSelectionSpatial("down", glide);
        else if (lowK === "d" || k === "ArrowRight") moveSelectionSpatial("right", glide);
        else goUp();
      }
      // With Ctrl / Alt / Cmd held these are someone else's keys (Ctrl+A,
      // the browser's Alt+arrow back): they must not move or leave the folder.
      else if (e.ctrlKey || e.altKey || e.metaKey) return;
      else if (isLeft) { e.preventDefault(); goUp(); }
      else if (isUp) { e.preventDefault(); moveSelection(-1, !e.repeat); }
      else if (isDown) { e.preventDefault(); moveSelection(1, !e.repeat); }
      else if (isRight || isEnter) {
        if (!allSelectable.length || selectedIdx === -1) return;
        e.preventDefault();
        const it = allSelectable[selectedIdx];
        if (it) {
          // Grid: Enter on a member of a collapsed pile spreads it (that pile
          // becomes the selection instead of opening the file).
          if (isGrid && !inPlaylistView && isEnter && !it._isPlaylist && !it.dir && !spreadStackIdRef.current && stacksModeRef.current !== "locked") {
            const pileId = keyPileMapRef.current.get(selectableKey(it));
            if (pileId) {
              const entry = gridVisibleRef.current.find((ve) => ve.kind === "pile" && ve.stackId === pileId);
              if (entry) {
                capturePileRect(pileId);
                setSpreadStackId(pileId);
                const fk = rowKey(entry.members[0]);
                setSelKeys(new Set([fk]));
                setAnchorKey(fk);
                // Atomic URL write (plan 019): pile entry changes ?s= and
                // ?spread= together so the deferred spread sync can't clobber.
                setSelectedKeyAndSpread(fk, pileId);
                return;
              }
            }
          }
          if (it._isPlaylist) openPlaylist(it._pl.id);
          else if (it.dir) goFolder(it.name);
          else openViewer(it);
        }
      }
    };
    // The WASD cursor walked onto a file: it becomes the selection.
    const onWasdMedia = (e) => {
      const el = e.detail && e.detail.el;
      if (!el || viewerOpen) return;
      keyboardScrollRef.current = "smooth";
      if (isGrid && el.matches(TILE_NAV_Q)) { landOn(el, e.detail.dir); return; }
      const fid = el.getAttribute("data-filename");
      if (fid) selectSingleKey(fid);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("wasd:media", onWasdMedia);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("wasd:media", onWasdMedia); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerOpen, allSelectable, selectedIdx, searchParams, showHelp, menuOpen, thumbGenOpen, confirmState.open, promptState.open, alertState.open, deleteTarget, folderDel, multiDeleteTarget]);

  // Hold-F: while F is held, keep the save popup open for the selected file;
  // letter toggles the first matching list, 1-9 toggles extras by number.
  // Release F closes. Grid + list, viewer closed.
  useEffect(() => {
    const isEditable = (t) => t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    const selectedFile = () => {
      if (selectedIdx == null || selectedIdx < 0 || selectedIdx >= allSelectable.length) return null;
      const it = allSelectable[selectedIdx];
      if (!it || it._isPlaylist || it.dir) return null;
      return it;
    };
    const onKeyDown = (e) => {
      if (viewerOpen || confirmState.open || promptState.open || alertState.open || !!deleteTarget || !!folderDel || !!multiDeleteTarget) return;
      if (isEditable(e.target)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const k = e.key;
      if (k === "f" || k === "F") {
        if (e.repeat) { e.preventDefault(); return; }
        const it = selectedFile();
        if (!it) return;
        e.preventDefault();
        fHeldRef.current = true;
        setFMenuKey(selectableKey(it));
        return;
      }
      if (fHeldRef.current && /^[1-9]$/.test(k)) {
        // Digits toggle extras (lists without a letter hotkey: shared first
        // letter beyond the first, or non-letter names), numbered 1-9.
        const extras = playlists.filter((p, i) => {
          const ch = String(p.name || "").trim().charAt(0).toLowerCase();
          return !(/^[a-z]$/.test(ch) && playlists.findIndex((q) => String(q.name || "").trim().charAt(0).toLowerCase() === ch) === i);
        });
        const hit = extras[parseInt(k, 10) - 1];
        if (hit) {
          const it = selectedFile();
          if (!it) return;
          e.preventDefault();
          e.stopPropagation();
          togglePlaylistItems(hit.id, playlistKeysFor(it), playlistKey(it)).catch(() => {});
        }
        return;
      }
      if (fHeldRef.current && /^[a-zA-Z]$/.test(k)) {
        // Letter hotkey: toggles the first list starting with that letter
        // (F+O → "orange"). Later lists sharing the letter use 1-9.
        const hit = playlists.find((p) => String(p.name || "").trim().charAt(0).toLowerCase() === k.toLowerCase());
        if (hit) {
          e.preventDefault();
          e.stopPropagation();
          const it = selectedFile();
          if (!it) return;
          togglePlaylistItems(hit.id, playlistKeysFor(it), playlistKey(it)).catch(() => {});
          return;
        }
        // No list starts with this letter — fall through to normal navigation.
      }
    };
    const onKeyUp = (e) => {
      const k = e.key;
      if (k === "f" || k === "F") {
        if (fHeldRef.current) {
          fHeldRef.current = false;
          setFMenuKey(null);
        }
      }
    };
    const onBlur = () => {
      if (fHeldRef.current) {
        fHeldRef.current = false;
        setFMenuKey(null);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerOpen, allSelectable, selectedIdx, playlists, confirmState.open, promptState.open, alertState.open, deleteTarget, folderDel, multiDeleteTarget]);

  // Follow selection while F is held (arrow keys move the popup with it).
  useEffect(() => {
    if (!fHeldRef.current) return;
    if (viewerOpen || confirmState.open || promptState.open || alertState.open || !!deleteTarget || !!folderDel || !!multiDeleteTarget) {
      fHeldRef.current = false;
      setFMenuKey(null);
      return;
    }
    if (selectedIdx == null || selectedIdx < 0 || selectedIdx >= allSelectable.length) {
      setFMenuKey(null);
      return;
    }
    const it = allSelectable[selectedIdx];
    if (!it || it._isPlaylist || it.dir) {
      setFMenuKey(null);
      return;
    }
    setFMenuKey(selectableKey(it));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIdx, selKey]);

  const goFolder = (name) => {
    setMenuOpen(false);
    const ns = new URLSearchParams(searchParams);
    ns.set("f", encB64(folder ? `${folder}/${name}` : name));
    ns.delete("folder");
    ns.delete("flat");
    setSearchParams(ns);
  };
  const goUp = () => {
    setMenuOpen(false);
    if (inPlaylistView) { closePlaylist(); return; }
    if (!folder) return;
    const parts = folder.split("/").filter(Boolean);
    const cameFrom = parts.pop();
    const nf = parts.join("/");
    const ns = new URLSearchParams(searchParams);
    if (nf) ns.set("f", encB64(nf)); else ns.delete("f");
    ns.delete("folder");
    ns.delete("flat");
    pendingSelectRef.current = cameFrom;
    setSearchParams(ns);
  };
  // Folders renamed under the page (Encrypt/Decrypt folder hides/restores
  // names): moves arrive deepest first, each `from` in the paths of the moment.
  useEffect(() => {
    const seenJobs = new Set();
    const onMoved = (ev) => {
      const d = (ev && ev.detail) || {};
      if (d.jobId != null) { if (seenJobs.has(d.jobId)) return; seenJobs.add(d.jobId); }
      const moves = d.moves || [];
      setSearchParams((prev) => {
        const raw = prev.get("f");
        const cur = raw != null ? decB64(raw) : prev.get("folder") || "";
        if (!cur) return prev;
        let next = cur;
        for (const m of moves) {
          if (!m || !m.from) continue;
          if (next === m.from) next = m.to;
          else if (next.startsWith(`${m.from}/`)) next = `${m.to}${next.slice(m.from.length)}`;
        }
        if (next === cur) return prev;
        const ns = new URLSearchParams(prev);
        ns.set("f", encB64(next));
        ns.delete("folder");
        ns.delete("s");
        return ns;
      }, { replace: true });
    };
    window.addEventListener("schlorp:folders-moved", onMoved);
    return () => window.removeEventListener("schlorp:folders-moved", onMoved);
  }, [setSearchParams]);
  const goCrumb = (idx) => {
    setMenuOpen(false);
    const nf = crumbs.slice(0, idx + 1).join("/");
    const ns = new URLSearchParams(searchParams);
    ns.set("f", encB64(nf));
    ns.delete("folder");
    ns.delete("flat");
    setSearchParams(ns);
  };
  // --- Image compare (main ← source). Paths are media-relative. ---
  const saveCrop = async (it, rect) => {
    if (!it) return;
    const file = mediaRelOfItem(it);
    try {
      const r = await fetch("/api/crop", { method: rect ? "POST" : "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rect ? { file, rect } : { file }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setCrops((prev) => {
        const next = { ...prev };
        if (rect && j.crop) next[file] = j.crop; else delete next[file];
        return next;
      });
    } catch (e) {
      setAlertState({ open: true, title: "Crop failed", message: e.message || String(e) });
    }
  };
  const isCompareImage = (it) => !!it && !it.dir && /^(photo|gif)$/.test(fileCategory(it.displayName || it.name));
  const setCompareLocal = (mainKey, source) => setItems((prev) => prev.map((x) => {
    if (x.dir || rowKey(x) !== mainKey) return x;
    const { compareWith: _drop, ...rest } = x;
    return source ? { ...rest, compareWith: source } : rest;
  }));
  const bindCompare = async (sourceKey, mainIt) => {
    const sourceIt = items.find((x) => !x.dir && rowKey(x) === sourceKey);
    if (!sourceIt || !mainIt || rowKey(mainIt) === sourceKey) return;
    if (!isCompareImage(sourceIt) || !isCompareImage(mainIt)) {
      setAlertState({ open: true, title: "Can't compare", message: "Compare works between two images (unlock the vault first for encrypted files)." });
      return;
    }
    try {
      const r = await fetch("/api/compare", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ main: mediaRelOfItem(mainIt), source: mediaRelOfItem(sourceIt) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || "bind failed");
      setCompareLocal(rowKey(mainIt), j.source);
    } catch (e) {
      setAlertState({ open: true, title: "Compare failed", message: e.message || String(e) });
    }
  };
  const unbindCompare = async (mainIt) => {
    if (!mainIt) return;
    try {
      const r = await fetch("/api/compare", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ main: mediaRelOfItem(mainIt) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || "unbind failed");
      setCompareLocal(rowKey(mainIt), null);
    } catch (e) {
      setAlertState({ open: true, title: "Unbind failed", message: e.message || String(e) });
    }
  };
  // Drag handlers that turn a file tile/row into a Shift+drop compare target.
  // They swallow the event only while a compare drag is over them, so plain
  // drags keep reordering / stacking / moving as before.
  const compareDropProps = (it) => {
    const k = rowKey(it);
    // Shift counts once seen at any point of the drag (latched in d.shift):
    // browsers don't always report it on every drag event after the drag
    // has begun, so pressing it mid-drag must stick.
    const active = (e) => {
      const d = compareDragRef.current;
      if (!d.key || d.key === k) return false;
      if (e.shiftKey) d.shift = true;
      return d.shift;
    };
    return {
      onDragOver: (e) => {
        if (!active(e)) { if (compareOverElRef.current === e.currentTarget) setCompareOver(null); return; }
        e.preventDefault(); e.stopPropagation();
        // Must be an effect the drag source allows: tiles/rows set
        // effectAllowed "move" (or leave it open), and a dropEffect outside
        // it makes the browser cancel the drop before onDrop fires.
        e.dataTransfer.dropEffect = "move";
        if (dropInfo) setDropInfo(null);
        if (compareOverElRef.current !== e.currentTarget) setCompareOver(e.currentTarget, compareSourceLabel());
      },
      onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget) && compareOverElRef.current === e.currentTarget) setCompareOver(null); },
      onDrop: (e) => {
        if (!active(e)) return;
        e.preventDefault(); e.stopPropagation();
        const src = compareDragRef.current.key;
        endCompareDrag();
        dragKeyRef.current = null; dragKeysRef.current = null;
        setDropInfo(null);
        bindCompare(src, it);
      },
    };
  };
  const compareSourceLabel = () => {
    const sk = compareDragRef.current.key;
    const sit = sk && itemsRef.current.find((x) => !x.dir && rowKey(x) === sk);
    return sit ? displayName(sit) : "dragged file";
  };
  // File picked up by a drag: its ?s= selection is written on dragend.
  const pendingDragSelRef = useRef(null);
  const flushDragSel = () => {
    const k = pendingDragSelRef.current;
    pendingDragSelRef.current = null;
    if (k) startTransition(() => setSelectedKey(k));
  };
  // Compare is Shift-only: a plain drag changes nothing on the tiles.
  const startCompareDrag = (e, k) => {
    compareDragRef.current = { key: k, shift: !!e.shiftKey };
  };
  const endCompareDrag = () => {
    compareDragRef.current = { key: null, shift: false };
    setCompareOver(null);
  };
  // Pressing / releasing Shift after a native drag has started: catch it on
  // every channel the browser may use (key events, or the modifier flags of
  // the drag/dragover events, which keep firing while the mouse is still).
  useEffect(() => {
    const latch = (e) => { const d = compareDragRef.current; if (d.key && e.shiftKey) d.shift = true; };
    const onKey = (e) => {
      if (e.key !== "Shift") return;
      const d = compareDragRef.current;
      if (d.key) d.shift = e.type === "keydown";
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    document.addEventListener("drag", latch, true);
    document.addEventListener("dragover", latch, true);
    document.addEventListener("dragenter", latch, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      document.removeEventListener("drag", latch, true);
      document.removeEventListener("dragover", latch, true);
      document.removeEventListener("dragenter", latch, true);
    };
  }, []);
  // Chrome never starts a native drag when Shift is held at mouse-down (it
  // means "extend selection"), so Shift+press → move → release is tracked
  // with pointer events instead. The HTML5 path above still covers pressing
  // Shift after a drag has started.
  const shiftDragRef = useRef(null); // { key, x, y, active }
  const bindCompareRef = useRef(bindCompare);
  bindCompareRef.current = bindCompare;
  const compareShiftDown = (e, k) => {
    if (!e.shiftKey || e.button !== 0 || e.pointerType !== "mouse") return;
    shiftDragRef.current = { key: k, x: e.clientX, y: e.clientY, active: false };
  };
  useEffect(() => {
    const fileElAt = (x, y) => {
      const el = document.elementFromPoint(x, y);
      return (el && el.closest && el.closest('[data-testid="media-tile-file"], [data-testid="media-row"].mrow-file')) || null;
    };
    const fileKeyAt = (x, y) => {
      const hit = fileElAt(x, y);
      return hit ? hit.getAttribute("data-filename") : null;
    };
    let ghost = null;
    const it0Label = (key) => { const x = itemsRef.current.find((y) => !y.dir && rowKey(y) === key); return x ? displayName(x) : "dragged file"; };
    const clear = () => {
      shiftDragRef.current = null;
      compareDragRef.current = { key: null, shift: false };
      setCompareOver(null);
      if (ghost) { ghost.remove(); ghost = null; }
      document.body.style.cursor = "";
    };
    const onMove = (e) => {
      const d = shiftDragRef.current;
      if (!d) return;
      if (!d.active) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.active = true;
        compareDragRef.current = { key: d.key, shift: true };
        const it = itemsRef.current.find((x) => !x.dir && rowKey(x) === d.key);
        ghost = document.createElement("div");
        ghost.setAttribute("data-testid", "media-compare-ghost");
        ghost.textContent = `⇆ ${it ? (it.displayName || it.name) : d.key}`;
        Object.assign(ghost.style, { position: "fixed", zIndex: 9999, pointerEvents: "none", padding: "4px 10px", borderRadius: "999px", background: "rgba(99,102,241,.92)", color: "#fff", font: "600 12px system-ui, sans-serif", whiteSpace: "nowrap", maxWidth: "260px", overflow: "hidden", textOverflow: "ellipsis", boxShadow: "0 4px 14px rgba(0,0,0,.35)" });
        document.body.appendChild(ghost);
        document.body.style.cursor = "copy";
        try { window.getSelection().removeAllRanges(); } catch {}
      }
      e.preventDefault();
      if (ghost) { ghost.style.left = `${e.clientX + 14}px`; ghost.style.top = `${e.clientY + 14}px`; }
      const hit = fileElAt(e.clientX, e.clientY);
      const k = hit ? hit.getAttribute("data-filename") : null;
      setCompareOver(k && k !== d.key ? hit : null, it0Label(d.key));
    };
    const onUp = (e) => {
      const d = shiftDragRef.current;
      if (!d) return;
      const wasActive = d.active;
      const k = wasActive ? fileKeyAt(e.clientX, e.clientY) : null;
      clear();
      if (!wasActive) return;
      // The release must not also count as a Shift+click (range select).
      const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 0);
      if (!k || k === d.key) return;
      const mainIt = itemsRef.current.find((x) => !x.dir && rowKey(x) === k);
      if (mainIt) bindCompareRef.current(d.key, mainIt);
    };
    // A native drag took over (Firefox, or Chrome when it does start one):
    // stop the pointer tracking only. compareDragRef belongs to the native
    // path now — the tile's onDragStart has just set it (React's root
    // listener runs before this window listener), so it must not be reset.
    const onCancel = () => {
      const d = shiftDragRef.current;
      if (!d) return;
      shiftDragRef.current = null;
      if (ghost) { ghost.remove(); ghost = null; }
      document.body.style.cursor = "";
      // Even when the pointer tracking had already activated (its first
      // move comes before dragstart), compareDragRef is left alone.
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("dragstart", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("dragstart", onCancel);
      if (ghost) ghost.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlat]);

  const delFile = (it) => {
    setDeleteTarget(it);
  };
  // Playlist "Goto file": leave the playlist view and land on the file in
  // whatever folder it lives in (folder param = dirname, selection = basename).
  const gotoPlaylistFile = (key) => {
    const rel = String(key || "").split("/").filter(Boolean).join("/");
    if (!rel) return;
    const parts = rel.split("/");
    const base = parts.pop();
    const dir = parts.join("/");
    const ns = new URLSearchParams(searchParams);
    ns.delete("pl"); ns.delete("p");
    if (dir) ns.set("f", encB64(dir)); else ns.delete("f");
    ns.delete("folder");
    if (base) ns.set("s", encB64(base)); else ns.delete("s");
    ns.delete("sel");
    setSearchParams(ns);
  };
  const confirmDeleteFile = async () => {
    const it = deleteTarget;
    if (!it) return;
    setDeleteTarget(null);
    await runDeleteItem(it);
  };
  const renameFolder = async (name, newName) => {
    try {
      const r = await fetch("/api/media/rename", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder, name, newName }) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) throw new Error(j.error || "rename failed");
      setPromptState({ open: false, id: null, value: "" });
      refresh();
    } catch (e) {
      setPromptState({ open: false, id: null, value: "" });
      setAlertState({ open: true, title: "Rename failed", message: e.message || String(e) });
    }
  };
  const createFolder = async (name) => {
    const v = String(name || "").trim();
    setPromptState({ open: false, id: null, value: "" });
    if (!v) return;
    try {
      const r = await fetch("/api/media/folder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder, name: v }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || "create failed");
      refresh();
    } catch (e) {
      setAlertState({ open: true, title: "Create folder failed", message: e.message || String(e) });
    }
  };
  const confirmDeleteFolder = async () => {    const name = folderDel && folderDel.name;
    setFolderDel(null);
    if (!name) return;
    try {
      const r = await fetch("/api/media/folder/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder, name }) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) throw new Error(j.error || "delete failed");
      refresh();
    } catch (e) {
      setAlertState({ open: true, title: "Delete failed", message: e.message || String(e) });
    }
  };
  const runDeleteItem = async (it) => {
    if (!it) return;
    const key = rowKey(it);
    const isPlItem = !!it._isPlaylistItem;
    const slash = key.lastIndexOf("/");
    let parent, base;
    if (isPlItem) {
      if (slash === -1) { parent = ""; base = key; }
      else { parent = key.slice(0, slash); base = key.slice(slash + 1); }
    } else {
      if (slash === -1) { parent = folder; base = key; }
      else { parent = folder ? `${folder}/${key.slice(0, slash)}` : key.slice(0, slash); base = key.slice(slash + 1); }
    }
    const r = await fetch(`/api/media?folder=${encodeURIComponent(parent)}&name=${encodeURIComponent(base)}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setAlertState({ open: true, title: "Delete failed", message: j.error || "delete failed" }); return; }
    // Keep selection on the neighbour (next ?? prev) instead of jumping to the top.
    const fi = filtered.findIndex((x) => rowKey(x) === key);
    if (fi !== -1) {
      const next = filtered[fi + 1] || filtered[fi - 1];
      pendingSelectRef.current = next ? rowKey(next) : null;
    }
    if (inPlaylistView && activePlId) {
      try {
        const rr = await fetch(`/api/playlists/${encodeURIComponent(activePlId)}`);
        const jj = await rr.json();
        if (jj.ok) setPlaylistDetail(jj.playlist);
      } catch {}
      refreshPlaylists();
    }
    // Optimistic UI: drop just the deleted row locally instead of a full
    // reload — keeps scroll position and loaded thumbnails intact.
    setItems((prev) => prev.filter((x) => {
      const rk = rowKey(x);
      return rk !== key && playlistKeyForMedia(folder, rk) !== key;
    }));
    const pending = pendingSelectRef.current;
    pendingSelectRef.current = null;
    if (pending) {
      setSelectedKey(pending);
      if (isGrid && !inPlaylistView) { setSelKeys(new Set([pending])); setAnchorKey(pending); }
    } else if (isGrid && !inPlaylistView && selKey === key) {
      setSelKeys(new Set());
      setAnchorKey(null);
      setSelectedKey("");
    }
  };
  const runDeleteItemRef = useRef(null);
  runDeleteItemRef.current = runDeleteItem;

  const rows = useMemo(() => {
    if (!isGrid || !gridW) return [];
    return filtered.map((it, i) => {
      const isDir = !!it.dir;
      if (isDir) return { it, i, h: GRID_TARGET_H, w: Math.min(GRID_TARGET_H * 1.25, 260), isDir: true };
      // Server-provided ratio (from .mediadims.json) sizes tiles on first
      // paint; measured ratios refine afterwards. No reflow from scratch.
      // A 90/270° rotation transposes the display, so invert the ratio.
      const r = effRatioFor(it, rowKey(it));
      let w = Math.round(GRID_TARGET_H * r);
      const max = Math.max(gridW - GRID_GAP * 2, 80);
      if (w > max) w = max;
      return { it, i, h: GRID_TARGET_H, w, isDir: false };
    });
  }, [isGrid, gridW, filtered, ratios, rotVersion, crops]); // eslint-disable-line react-hooks/exhaustive-deps
  // 1 click / tap = select only; double-click / double-tap = open.
  const selectOnly = (it) => { const k = rowKey(it); setSelKeys(new Set([k])); setAnchorKey(k); setSelectedKey(k); };
  const openItem = (it) => {
    if (!it) return;
    setSelectedKey(rowKey(it));
    if (it.dir) goFolder(it.name);
    else openViewer(it);
  };
  const tapItem = (it) => {
    // Mobile: second tap within the double-tap window opens.
    if (isCoarsePointer() && isDoubleTap(rowKey(it))) { openItem(it); return; }
    selectOnly(it);
  };
  const tapPlaylist = (pl) => {
    const plKey = `playlist:${pl.id}`;
    if (isCoarsePointer() && isDoubleTap(plKey)) { openPlaylist(pl.id); return; }
    setSelectedKey(plKey);
  };
  const openViewer = (it) => {
    if (!it || it.dir) return;
    const k = rowKey(it);
    if (!viewable.some((v) => rowKey(v) === k)) return;
    // Viewing is single-select: collapse any stale multi-selection so the
    // grid highlight follows the viewed file on close.
    setSelKeys(new Set([k]));
    setAnchorKey(k);
    setSelectedKey(k);
    setViewerKey(k);
  };
  const thrumb = (it, thumb) => {
    if (!it || it.dir) return null;
    if (thumb === undefined) thumb = it.thumb;
    const isPlItem = !!it._isPlaylistItem;
    if (thumb && !isPlItem) {
      const u = toMediaUrl(folder, thumb);
      const v = posterBust[rowKey(it)] || thumbBust;
      return v ? `${u}?v=${v}` : u;
    }
    if (isPlItem && thumb) {
      const u = "/media/" + String(thumb).split("/").filter(Boolean).map(encodeURIComponent).join("/");
      return thumbBust ? `${u}?v=${thumbBust}` : u;
    }
    const cat = fileCategory(it.displayName || it.name);
    if (cat === "photo" || cat === "gif") {
      if (isPlItem) return "/media/" + String(it.rel || it.name).split("/").filter(Boolean).map(encodeURIComponent).join("/");
      return toMediaUrl(folder, it.rel || it.name);
    }
    // Video without a `-poster.*` sibling: serve the cover art embedded in the
    // file itself (if any). The endpoint only copies an attached-pic stream
    // (no decode/transcode); 404s fall back to the icon via onError.
    if (cat === "video") {
      const qs = new URLSearchParams();
      if (isPlItem) {
        qs.set("key", String(it.rel || it.name));
      } else {
        if (folder) qs.set("folder", folder);
        qs.set("key", rowKey(it));
      }
      return `/api/mediathumb?${qs.toString()}`;
    }
    return null;
  };
  // Google-Drive-style folder chip (grid view only): compact fixed-size row
  // item, not a tall preview box — folders have no thumbnails.
  // Folder drop targets (folder chips, folder rows, breadcrumbs): files from
  // the computer upload into that folder; files/piles dragged from the grid
  // or list move there (same path as Move…, via MoveDialog autoTarget).
  // Dropping anywhere else keeps the old behavior (upload to this folder).
  const folderPathOf = (it) => { const sub = isFlat ? (it.rel || it.name) : it.name; return folder ? `${folder}/${sub}` : sub; };
  const isInternalDrag = (e) => { const t = e && e.dataTransfer && e.dataTransfer.types; if (!t) return false; const a = Array.from(t); return a.includes("application/x-schlorp-stack") || a.includes("application/x-schlorp-move"); };
  const folderDropProps = (dropKey, targetPath, label) => {
    if (inPlaylistView) return {};
    return {
      "data-drop-target": folderDrop && folderDrop.key === dropKey ? "true" : undefined,
      onDragOver: (e) => {
        const os = isOsFileDrag(e);
        if (!os && !isInternalDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = os ? "copy" : "move";
        if (!folderDrop || folderDrop.key !== dropKey) setFolderDrop({ key: dropKey, path: targetPath, label });
      },
      onDragLeave: (e) => { if (e.currentTarget.contains(e.relatedTarget)) return; setFolderDrop((cur) => (cur && cur.key === dropKey ? null : cur)); },
      onDrop: (e) => {
        const os = isOsFileDrag(e);
        if (!os && !isInternalDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setFolderDrop(null);
        osDragDepth.current = 0;
        setOsDropActive(false);
        if (os) {
          filesFromDataTransfer(e.dataTransfer).then((picked) => tasks.enqueueUploads(picked, targetPath)).catch(() => {});
          return;
        }
        let keys = [];
        try { keys = JSON.parse(e.dataTransfer.getData("application/x-schlorp-move") || e.dataTransfer.getData("application/x-schlorp-stack") || "[]"); } catch {}
        dragKeyRef.current = null;
        dragKeysRef.current = null;
        setDropInfo(null);
        keys = (Array.isArray(keys) ? keys : []).filter(Boolean);
        if (keys.length && targetPath !== folder) setMoveCtx({ files: keys, autoTarget: targetPath });
      },
    };
  };
  const dropRing = (dropKey) => (folderDrop && folderDrop.key === dropKey ? { outline: "3px solid var(--accent)", outlineOffset: 2 } : null);
  const FOLDER_CHIP_W = 220;
  const FOLDER_CHIP_H = 56;
  const renderFolderChip = (it) => {
    const rk = rowKey(it);
    // Instant highlight from local selKeys (sync state); selKey (URL param)
    // lands a tick later via router — without this the tap feels laggy.
    const selected = selKey === rk || selKeys.has(rk);
    return (
      <div
        key={isFlat ? it.rel || it.name : it.name}
        id={`media-file-${sanitizeKey(rowKey(it))}`}
        data-testid="media-tile-folder"
        data-filename={rowKey(it)}
        data-selected={selected}
        onClick={() => tapItem(it)}
        onDoubleClick={() => openItem(it)}
        onContextMenu={(e) => { if (e.ctrlKey) return; openContextMenu(e, { kind: "folder", it, key: rk }); }}
        onMouseEnter={() => setHoveredFolderKey(rowKey(it))}
        onMouseLeave={() => setHoveredFolderKey((cur) => (cur === rowKey(it) ? null : cur))}
        {...folderDropProps(`dir:${rk}`, folderPathOf(it), displayName(it))}
        title={`${displayName(it)} — click to select, double-click to open; drop files here to upload or move them in`}
        style={{ width: FOLDER_CHIP_W, height: FOLDER_CHIP_H, flex: "0 0 auto", display: "flex", alignItems: "center", gap: 10, padding: "0 12px", overflow: "hidden", borderRadius: 10, background: folderDrop && folderDrop.key === `dir:${rk}` ? "rgba(99,102,241,.18)" : "var(--surface-2)", border: "1px solid var(--border)", outline: selected ? "4px solid #fff" : "none", cursor: "pointer", position: "relative", userSelect: "none", WebkitUserSelect: "none", touchAction: "manipulation", WebkitTapHighlightColor: "rgba(99,102,241,.25)", ...dropRing(`dir:${rk}`) }}
      >
        <i className="bi bi-folder-fill" style={{ fontSize: 24, color: "#f59e0b", flex: "0 0 auto" }} />
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayName(it)}</span>
        <span className="playlist-chip-actions" style={{ display: "flex", gap: 2, position: "absolute", right: 4, top: "50%", transform: "translateY(-50%)", opacity: hoveredFolderKey === rowKey(it) || selected ? 1 : 0, transition: "opacity .15s", background: "var(--surface-2)", paddingLeft: 6 }}>
          <button data-testid={`folder-chip-edit-${rowKey(it)}`} title="Rename" onClick={(e) => { e.stopPropagation(); setPromptState({ open: true, id: `folder:${it.name}`, value: it.displayName || it.name }); }} style={{ background: "none", border: 0, padding: 4, cursor: "pointer", color: "var(--muted)" }}><i className="bi bi-pencil" /></button>
          <button data-testid={`folder-chip-delete-${rowKey(it)}`} title="Delete folder" onClick={(e) => { e.stopPropagation(); setFolderDel({ name: it.name, label: it.displayName || it.name, phase: 1 }); }} style={{ background: "none", border: 0, padding: 4, cursor: "pointer", color: "#f87171" }}><i className="bi bi-trash" /></button>
        </span>
      </div>
    );
  };
  const renderPlaylistChip = (pl) => {
    const plKey = `playlist:${pl.id}`;
    const selected = selKey === plKey;
    const count = pl.count ?? (pl.items ? pl.items.length : 0);
    return (
      <div
        key={pl.id}
        id={`media-playlist-${pl.id}`}
        data-testid="media-tile-playlist"
        data-filename={plKey}
        data-selected={selected}
        className="media-tile-playlist"
        onClick={() => tapPlaylist(pl)}
        onDoubleClick={() => openPlaylist(pl.id)}
        onMouseEnter={() => setHoveredPlId(pl.id)}
        onMouseLeave={() => setHoveredPlId((cur) => (cur === pl.id ? null : cur))}
        title={`${pl.name} · ${count} items — click to select, double-click to open`}
        style={{ width: FOLDER_CHIP_W, height: FOLDER_CHIP_H, flex: "0 0 auto", display: "flex", alignItems: "center", gap: 10, padding: "0 8px 0 12px", overflow: "hidden", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)", outline: selected ? "4px solid #6366f1" : "none", cursor: "pointer", position: "relative", userSelect: "none", WebkitUserSelect: "none" }}
      >
        <i className="bi bi-collection-play-fill" style={{ fontSize: 22, color: "#6366f1", flex: "0 0 auto" }} />
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pl.name}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 4, flex: "0 0 auto", position: "relative", minWidth: 48, justifyContent: "flex-end" }}>
              <span style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap", marginRight: 6, transform: hoveredPlId === pl.id || selected ? "translateX(-52px)" : "translateX(0)", transition: "transform .15s" }}>{count}</span>
          <span className="playlist-chip-actions" style={{ display: "flex", gap: 2, position: "absolute", right: 0, top: "50%", transform: "translateY(-50%)", opacity: hoveredPlId === pl.id || selected ? 1 : 0, transition: "opacity .15s", background: "var(--surface-2)", paddingLeft: 6 }}>
            <button data-testid={`playlist-chip-edit-${pl.id}`} title="Rename" onClick={(e) => { e.stopPropagation(); setPromptState({ open: true, id: pl.id, value: pl.name }); }} style={{ background: "none", border: 0, padding: 4, cursor: "pointer", color: "var(--muted)" }}><i className="bi bi-pencil" /></button>
            <button data-testid={`playlist-chip-delete-${pl.id}`} title="Delete playlist" onClick={(e) => { e.stopPropagation(); setConfirmState({ open: true, id: pl.id, name: pl.name }); }} style={{ background: "none", border: 0, padding: 4, cursor: "pointer", color: "#f87171" }}><i className="bi bi-trash" /></button>
          </span>
        </span>
      </div>
    );
  };
const stackBorderColor = (stackId) => stackColorFor(stackId, null).color;
  const renderTile = (it, fi, w, h, anim) => {
    const rk = rowKey(it);
    // A thumbnail URL that 404s (no poster sibling, no embedded cover art)
    // falls back to the icon placeholder instead of a blank black tile.
    // Once a row is flagged err, it stays icon-only — EXCEPT when a `-poster.*`
    // sibling now exists (`it.thumb`): the err flag predates the poster (e.g.
    // a thumbgen run just wrote it), so render the poster URL and let <img>
    // load it instead of keeping the stale icon. Resolve against the live
    // listing (`thumbByKey`) rather than the tile prop, which can lag after
    // in-place refreshes.
    const liveThumb = thumbByKey.has(rk) ? thumbByKey.get(rk) : it.thumb;
    const src = imgErr[rk] && !liveThumb ? null : thrumb(it, liveThumb);
    const isPrimary = selKey === rk;
    // Grid multi-select: `selKeys` drives the highlight (primary inside it).
    // List view / single selection: highlight == primary. `data-selected` stays
    // primary-only so keyboard nav & scroll keep working with multi-select on.
    const gridMulti = isGrid && !inPlaylistView;
    const highlight = gridMulti && selKeys.size ? selKeys.has(rk) : isPrimary;
    const selected = isPrimary;
    const isDir = !!it.dir;
    // Stack membership ring is the stack's own gradient color (independent of
    // selection): members of a stack always show their stack's ring; selection
    // overrides with accent. Ring shows in all grid sorts (032); piles
    // collapse only in Gallery (stacksActive).
    const inStack = stacksHintActive && !isDir && Array.isArray(it.stacks) && it.stacks.length > 0;
    const stackColor = inStack ? stackBorderColor((it.stacks || [])[0].id) : null;
    // `.gif` files that are actually MP4 bytes (mislabeled at download time,
    // e.g. reddit saves) fail in <img> — the server sniffs them as video/mp4.
    // Flip to a muted looping <video> on image error so they still preview.
    const cat = fileCategory(it.displayName || it.name);
    const asVideo = cat === "gif" && !!gifVideo[rk];
    const loaded = !!thumbLoaded[rk];
    const rotKey = it._isPlaylistItem ? rowKey(it) : (folder ? `${folder}/${rowKey(it)}` : rowKey(it));
    const tileRot = readMediaRotation(rotKey);
    // Transposed (90/270°): the tile box is already swapped to landscape by
    // effRatioFor, but a plain `rotate()` on a 100%×100% cover image would
    // just spin the cropped pixels in place (portrait content clipped inside
    // a landscape box). Instead lay the image out swapped (h×w), centered,
    // then rotate — equivalent to rotate-then-cover, so the portrait source
    // fills the landscape tile. 180° needs no swap (center-symmetric).
    const tileTransposed = tileRot === 90 || tileRot === 270;
    const tileRotStyle = tileTransposed
      ? { position: "absolute", left: "50%", top: "50%", width: h, height: w, transform: `translate(-50%,-50%) rotate(${tileRot}deg)` }
      : tileRot === 0 ? {} : { transform: `rotate(${tileRot}deg)` };
    // Cropped photo: a box the size of the (rotated) tile clips an enlarged,
    // shifted image so only the cropped part shows.
    const tileCrop = isDir ? null : cropOf(it);
    const cropBoxW = tileTransposed ? h : w, cropBoxH = tileTransposed ? w : h;
    const tileCropRatio = tileCrop ? (natRatiosRef.current[rk] || parseFloat(ratios[rk]) || it.ratio || (cropBoxW / cropBoxH) * (tileCrop.h / tileCrop.w)) : 1;
    const markLoaded = (e) => {
      onImgLoad(e, rowKey(it));
      const k = rowKey(it);
      setThumbLoaded((prev) => (prev[k] ? prev : { ...prev, [k]: 1 }));
    };
    const markVideoLoaded = () => {
      const k = rowKey(it);
      setThumbLoaded((prev) => (prev[k] ? prev : { ...prev, [k]: 1 }));
    };
    const markErr = () => {
      const k = rowKey(it);
      // GIF <img> failure → retry as video before falling back to the icon.
      if (cat === "gif" && !gifVideo[k]) {
        setGifVideo((prev) => ({ ...prev, [k]: 1 }));
        return;
      }
      setImgErr((prev) => (prev[k] ? prev : { ...prev, [k]: 1 }));
    };
    const pk = !isDir ? playlistKey(it) : null;
    const menuOpen = openMenuKey === rk || fMenuKey === rk;
    const viaF = fMenuKey === rk;
    const isBookmarked = pk ? bookmarkedKeys.has(pk) : false;
    // On touch, a tap also fires emulated mouseenter *before* click, so hover
    // would open the menu and the click would immediately toggle it shut —
    // costing the user two taps. Leave the toggle to click on coarse pointers.
    const handleMenuEnter = () => { if (isCoarsePointer()) return; if (playlistMenuCloseTimer.current) { clearTimeout(playlistMenuCloseTimer.current); playlistMenuCloseTimer.current = null; } setOpenMenuKey(rk); };
    const handleMenuLeave = () => { if (playlistMenuCloseTimer.current) clearTimeout(playlistMenuCloseTimer.current); playlistMenuCloseTimer.current = setTimeout(() => setOpenMenuKey((cur) => (cur === rk ? null : cur)), 120); };
    const isCoarse = isCoarsePointer();
    // Custom manual order: file tiles are draggable in grid view only (list
    // view just displays the order). Disabled for folders, playlist views,
    // and while search/type filters hide files (visible !== all there).
    const dragEnabled = sort === "custom" && !inPlaylistView && !isDir && !filtersActive;
    // Images can be dragged out of the window (desktop, other apps): the <img>
    // itself is the drag source so the browser carries the loaded picture.
    const dragOutImg = !isDir && !isCoarse && isDragOutImage(it.displayName || it.name);
    // Drags start from an empty layer on top (drag-layer), never from the
    // tile itself: Chrome would decode the full-size photo to paint it.
    const tileDraggable = !isCoarse && (dragEnabled || (gridMulti && !isDir) || dragOutImg);
    const isDropTarget = dropInfo && dropInfo.key === rk;
    const dropAlign = isDropTarget ? dropInfo.align : null;
    return (
      <div
        key={isFlat ? it.rel || it.name : it.name}
        id={`media-file-${sanitizeKey(rowKey(it))}`}
        data-testid={isDir ? "media-tile-folder" : "media-tile-file"}
        className={isDir ? "media-tile-folder" : "media-tile-file"}
        data-filename={rowKey(it)}
        data-selected={selected}
        onClick={(e) => { if (!isDir && gridMulti) gridClickHandler({ kind: "file", it, key: rk }, e); else tapItem(it); }}
        onDoubleClick={() => openItem(it)}
        onContextMenu={(e) => { if (e.ctrlKey) { e.preventDefault(); toggleSelection({ kind: "file", it, key: rk }); return; } if (!isDir && (gridMulti || (it && it._isPlaylistItem))) { e.preventDefault(); openContextMenu(e, { kind: "file", it, key: rk }); } }}
        title={dragEnabled ? `${displayName(it)} — drag to reorder` : `${displayName(it)} — click to select, double-click to open`}
        draggable={false}
        {...(!isDir ? compareDropProps(it) : {})}
        onPointerDown={!isDir ? (e) => { compareShiftDown(e, rk); if (dragOutImg) prefetchDragLink(mediaUrlOf(it), it.displayName || it.name); } : undefined}
        onDragStart={(e) => {
          if (isCoarse) return;
          // Small label as the drag picture (see applyDragPicture).
          const pic = { label: displayName(it) };
          if (!(dragEnabled || (gridMulti && !isDir))) {
            // Playlist view: no in-page drops, only image drag-out to the desktop/other apps.
            applyDragPicture(e, pic);
            if (dragOutImg) setDragOutData(e.dataTransfer, { url: mediaUrlOf(it), name: it.displayName || it.name });
            return;
          }
          startCompareDrag(e, rk);
          // Dragging an unselected file carries just that file — never a
          // stale multi-selection (dragstart suppresses the click that
          // would otherwise select it first).
          let carry = [...selectedKeysForStack];
          if (!carry.includes(rk)) {
            carry = [rk];
            // Low priority: re-rendering the grid inside dragstart made
            // picking a tile up stutter; the highlight follows a moment later.
            // The URL (?s=) waits for dragend: changing it mid-drag makes
            // Chrome cancel the drag.
            startTransition(() => { setSelKeys(new Set([rk])); setAnchorKey(rk); });
            pendingDragSelRef.current = rk;
          }
          if (dragEnabled) {
            // Multi-drag: dragging a selected file carries the whole
            // selection as one block (visible order) so all move together.
            // Single file otherwise (even spread members: dropping outside
            // the open pile detaches them, inside reorders).
            const visSet = new Set(filtered.filter((x) => !x.dir).map((x) => rowKey(x)));
            const block = carry.filter((k) => visSet.has(k));
            if (block.length > 1 && block.includes(rk)) {
              dragKeysRef.current = block;
              dragKeyRef.current = null;
            } else {
              dragKeyRef.current = rk;
              dragKeysRef.current = null;
            }
            e.dataTransfer.effectAllowed = "move";
            try { e.dataTransfer.setData("text/plain", rk); } catch {}
          }
          // Stack drag: carry the dragged file(s) so pile drop targets add them
          try { e.dataTransfer.setData("application/x-schlorp-stack", JSON.stringify(carry)); } catch {}
          applyDragPicture(e, { ...pic, count: dragEnabled && dragKeysRef.current ? dragKeysRef.current.length : carry.length });
          // Images: dropping outside the window (desktop, another app) saves the file.
          if (dragOutImg) setDragOutData(e.dataTransfer, { url: mediaUrlOf(it), name: it.displayName || it.name });
        }}
        onDragEnd={() => { endCompareDrag(); flushDragSel(); dragKeyRef.current = null; dragKeysRef.current = null; if (dropInfo) setDropInfo(null); }}
        style={{ position: "relative", flex: isDir ? "0 0 auto" : "0 0 auto", width: w, height: h, overflow: (menuOpen || isDropTarget) ? "visible" : "hidden", zIndex: menuOpen ? 60 : "auto", borderRadius: highlight || stackColor ? 10 : 0, background: isDir ? "var(--surface-2)" : "var(--surface-2)", outline: highlight ? "4px solid #fff" : (stackColor ? `3px solid ${stackColor}` : "none"), cursor: dragEnabled ? "grab" : "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, contentVisibility: menuOpen ? "visible" : "auto", containIntrinsicSize: `${w}px ${h}px`, animation: anim || undefined, userSelect: "none", WebkitUserSelect: "none", touchAction: "manipulation" }}
      >
        {src ? (
          <span style={{ position: "relative", width: "100%", height: "100%", flex: 1, display: "block", background: "#000", borderRadius: highlight || stackColor ? 10 : 0, minHeight: 0, overflow: "hidden" }}>
            {!loaded && (
              <span data-testid="media-thumb-loading" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", pointerEvents: "none" }}>
                <span className="schlorp-thumb-spinner" />
              </span>
            )}
            {asVideo ? (
              <video src={src} autoPlay muted loop playsInline preload="metadata" onLoadedData={markVideoLoaded} onError={markErr} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", background: "#000", borderRadius: highlight || stackColor ? 10 : 0, opacity: loaded ? 1 : 0, transition: "opacity .45s ease", ...tileRotStyle }} />
            ) : tileCrop ? (
              <span data-testid="media-tile-cropped" style={{ position: "absolute", left: "50%", top: "50%", width: cropBoxW, height: cropBoxH, overflow: "hidden", display: "block", transform: `translate(-50%,-50%) rotate(${tileRot}deg)` }}>
                <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onLoad={markLoaded} onError={markErr} style={{ display: "block", background: "#000", opacity: loaded ? 1 : 0, transition: "opacity .45s ease", ...cropCoverStyle(tileCrop, tileCropRatio, cropBoxW, cropBoxH) }} />
              </span>
            ) : (
              <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onLoad={markLoaded} onError={markErr} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", background: "#000", borderRadius: highlight || stackColor ? 10 : 0, opacity: loaded ? 1 : 0, transition: "opacity .45s ease", ...tileRotStyle }} />
            )}
          </span>
        ) : isDir ? (
          <i className="bi bi-folder-fill" style={{ fontSize: 44, color: "#f59e0b" }} />
        ) : (
          <i className={`bi ${catIcon[fileCategory(it.displayName || it.name)]}`} style={{ fontSize: 34, color: "var(--muted)" }} />
        )}
        {isDir && (
          <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "4px 6px", fontSize: 11, color: "#fff", background: "linear-gradient(transparent, rgba(0,0,0,.7))", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", pointerEvents: "none" }}>{displayName(it)}</span>
        )}
        {!isDir && (
          <span style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "4px 6px", fontSize: 10, color: "#fff", background: "linear-gradient(transparent, rgba(0,0,0,.65))", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", pointerEvents: "none" }}>{displayName(it)}</span>
        )}
        {!isDir && !it.locked && vaultOn && (
          <span data-testid="media-tile-lock" data-locked={it.locked ? "true" : "false"} title={it.locked ? "Encrypted — opens only in this panel" : "Not encrypted"} style={{ position: "absolute", top: 6, right: 6, zIndex: 3, width: 22, height: 22, borderRadius: 999, display: "grid", placeItems: "center", pointerEvents: "none", background: it.locked ? "rgba(16,185,129,.9)" : "rgba(0,0,0,.5)", color: "#fff", border: "1px solid rgba(255,255,255,.18)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)", opacity: it.locked ? 1 : 0.8 }}>
            <i className={`bi ${it.locked ? "bi-lock-fill" : "bi-unlock"}`} style={{ fontSize: 11 }} />
          </span>
        )}
        {!isDir && (
          <div
            className="media-tile-playlist-btn-wrap"
            style={{ position: "absolute", top: 6, left: 6, zIndex: 4, opacity: isCoarse || menuOpen || isBookmarked ? 1 : 0, transition: "opacity .12s" }}
            onMouseEnter={handleMenuEnter}
            onMouseLeave={handleMenuLeave}
          >
            <button
              data-testid="media-tile-playlist-btn"
              type="button"
              onClick={(e) => { e.stopPropagation(); if (isCoarse) setOpenMenuKey((cur) => (cur === rk ? null : rk)); else setOpenMenuKey(rk); }}
              style={{ width: 28, height: 28, padding: 0, borderRadius: 999, border: "1px solid rgba(255,255,255,.18)", background: menuOpen ? "rgba(99,102,241,.9)" : isBookmarked ? "rgba(99,102,241,.85)" : "rgba(0,0,0,.55)", color: "#fff", backdropFilter: "blur(6px)", display: "grid", placeItems: "center", cursor: "pointer" }}
            >
              <i className={`bi ${isBookmarked ? "bi-bookmark-fill" : "bi-bookmark"}`} style={{ fontSize: 12 }} />
            </button>
            {menuOpen && pk && (
              <div style={{ position: "absolute", top: 34, left: 0, zIndex: 90 }} onClick={(e) => e.stopPropagation()}>
                <PlaylistHoverMenu mediaKey={pk} mediaKeys={playlistKeysFor(it)} placement="left" showIndex={viaF} />
              </div>
            )}
          </div>
        )}
        {!isDir && it.compareWith && (
          <span data-testid="media-tile-compare" title={`Compares with ${String(it.compareWith).split("/").pop()} — right-click to unbind`} style={{ position: "absolute", top: !it.locked && vaultOn ? 32 : 6, right: 6, zIndex: 3, width: 22, height: 22, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(99,102,241,.85)", color: "#fff", pointerEvents: "none" }}>
            <i className="bi bi-layout-split" style={{ fontSize: 11 }} />
          </span>
        )}
        {tileDraggable && <span data-testid="media-drag-layer" draggable="true" aria-hidden="true" style={DRAG_LAYER_STYLE} />}
        {tileCrop && (
          <span data-testid="media-tile-crop" title="Cropped — the original is kept (right-click to change or revert)" style={{ position: "absolute", bottom: 22, right: 6, zIndex: 3, width: 22, height: 22, borderRadius: 999, display: "grid", placeItems: "center", background: "rgba(0,0,0,.55)", color: "#fff", pointerEvents: "none" }}>
            <i className="bi bi-crop" style={{ fontSize: 11 }} />
          </span>
        )}
        {isDropTarget && (
          <span data-testid="media-drop-line" style={{
            position: "absolute",
            borderRadius: 2,
            background: "#6366f1",
            boxShadow: "0 0 8px rgba(99,102,241,.9)",
            zIndex: 5,
            pointerEvents: "none",
            ...(dropAlign === "left" ? { left: -6, top: -2, bottom: -2, width: 4 }
              : dropAlign === "right" ? { right: -6, top: -2, bottom: -2, width: 4 }
              : dropAlign === "top" ? { top: -6, left: -2, right: -2, height: 4 }
              : { bottom: -6, left: -2, right: -2, height: 4 }),
          }} />
        )}
      </div>
    );
  };
  const toggleSort = (key) => {
    const ns = new URLSearchParams(searchParams);
    const cur = ns.get("sort");
    if (key === "custom") {
      // Custom has no direction and is the default: click activates, second
      // click clears the param (falls back to the custom default).
      if (cur !== "custom") { ns.set("sort", "custom"); ns.delete("dir"); }
      else { ns.delete("sort"); ns.delete("dir"); }
      setSearchParams(ns, { replace: true });
      return;
    }
    const curDir = ns.get("dir");
    const initialDir = key === "name" ? "asc" : "desc";
    if (cur !== key) { ns.set("sort", key); ns.set("dir", initialDir); }
    else if (curDir === initialDir) { ns.set("dir", initialDir === "asc" ? "desc" : "asc"); }
    else { ns.delete("sort"); ns.delete("dir"); }
    setSearchParams(ns, { replace: true });
  };
  const sortBtn = (key, label, tid) => (
    <button data-testid={tid || `media-sort-${key}`} type="button" onClick={() => toggleSort(key)} title={`Sort by ${label}`} style={{ background: "none", border: 0, padding: 0, color: sort === key ? "var(--text)" : "inherit", fontWeight: 700, fontSize: 12, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4, textAlign: "left" }}>
      {label}<span style={{ color: "var(--accent)", minWidth: 10, display: "inline-block" }}>{sort === key ? (sortDir === "desc" ? "▼" : "▲") : ""}</span>
    </button>
  );
  const sortBarBtn = (key, label, tid, hint) => {
    const active = sort === key;
    const isCustom = key === "custom";
    return (
      <button data-testid={tid} type="button" className={`btn btn-sm ${active ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => toggleSort(key)} title={isCustom ? "Custom order — drag tiles to rearrange (grid)" : `Sort by ${label}`} style={{ position: "relative", height: 25, padding: "0 10px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 6, fontWeight: 600 }}>
        {hint && <span className="btn-kbd-hint">{hint}</span>}
        {isCustom ? (<><span className="media-sort-full">Gallery</span><span className="media-sort-abbr">Gal</span></>) : label}
        {!isCustom && active && <span style={{ color: "#fff", display: "inline-block", fontSize: 10 }}>{sortDir === "desc" ? "▼" : "▲"}</span>}
      </button>
    );
  };
  // Stacks mode cycle: stacked → open → locked → stacked. Leaving "open"
  // collapses any per-pile spread too.
  const cycleStacksMode = () => {
    const next = stacksMode === "stacked" ? "open" : stacksMode === "open" ? "locked" : "stacked";
    if (next !== "open") setSpreadStackId(null);
    setStacksMode(next);
  };
  // Close the viewer if its file disappears entirely (e.g. externally deleted
  // with no neighbour to fall back to). Delete flows set viewerKey explicitly.
  useEffect(() => {
    if (viewerOpen && viewable.length === 0) setViewerKey(null);
  }, [viewable.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const goViewer = (i) => {
    if (i >= 0 && i < viewable.length) {
      const k = rowKey(viewable[i]);
      setSelKeys(new Set([k]));
      setAnchorKey(k);
      setSelectedKey(k);
      setViewerKey(k);
    }
  };
  // After a delete inside the viewer: stay open on the neighbour (next ?? prev),
  // keep it selected, reload without jumping to the top. Only item → close.
  const handleViewerDeleted = (deletedRef) => {
    // FileViewer passes its filePath (`${folder}/${key}`); recover the rowKey.
    let deletedKey = viewerKey;
    if (deletedRef) {
      const s = String(deletedRef);
      const prefix = folder ? `${folder}/` : "";
      // For playlist items filePath is already absolute key, so prefix check may not match — keep as is if _isPlaylistItem
      const cur = viewable.find((v) => String(deletedRef).endsWith(rowKey(v)));
      if (cur && cur._isPlaylistItem) deletedKey = rowKey(cur);
      else deletedKey = prefix && s.startsWith(prefix) ? s.slice(prefix.length) : s;
    }
    const di = viewable.findIndex((v) => rowKey(v) === deletedKey);
    const next = di !== -1 ? (viewable[di + 1] || viewable[di - 1]) : null;
    if (!next) {
      pendingSelectRef.current = null;
      setViewerKey(null);
    } else {
      const nk = rowKey(next);
      pendingSelectRef.current = null;
      setSelKeys(new Set([nk]));
      setAnchorKey(nk);
      setSelectedKey(nk);
      setViewerKey(nk);
    }
    if (inPlaylistView && activePlId) {
      fetch(`/api/playlists/${encodeURIComponent(activePlId)}`).then((r) => r.json()).then((j) => { if (j.ok) setPlaylistDetail(j.playlist); }).catch(() => {});
      refreshPlaylists();
    }
    // Optimistic UI: drop just the deleted file locally instead of a full
    // reload — keeps loaded thumbnails intact when quitting the viewer.
    const dk = deletedKey;
    if (dk != null) {
      setItems((prev) => prev.filter((x) => {
        const rk = rowKey(x);
        return rk !== dk && playlistKeyForMedia(folder, rk) !== dk;
      }));
    }
  };

  // Grid view only: folders render as a Drive-style fixed-size row on top,
  // files render as preview tiles below. List view is untouched.
  const dirRows = rows.filter((r) => r.isDir);
  const fileRows = rows.filter((r) => !r.isDir);

  // --- Stacks (016): gridVisible pile grouping ---
  // Each item's `it.stacks` (from API) tells which stack(s) it belongs to.
  // A pile cell groups 2+ visible members of the same stack into one grid slot.
  const gridVisible = useMemo(() => {
    if (!isGrid || !gridW) return [];
    const fileCell = (it) => ({ kind: "file", it, key: rowKey(it), w: 0, h: GRID_TARGET_H });
    // No pile grouping (playlist view, list view, non-Gallery sorts): files
    // render flat, one per tile, in their sorted order.
    if (!pileSeq) return filtered.filter((it) => !it.dir).map(fileCell);
    const seq = [];
    for (const cell of pileSeq) {
      if (cell.kind === "file") { seq.push(fileCell(cell.it)); continue; }
      const sid = cell.stackId;
      if (spreadStackId === sid || stacksMode === "open" || closingSpreadId === sid) {
        // Spread (or closing/ open-all): show members as normal tiles (closing anim handled separately)
        for (const m of cell.members) seq.push({ ...fileCell(m), closing: closingSpreadId === sid });
      } else {
        // Pile: one cell containing up to 4 stacked cards
        const stack = folderStacks.find((s) => s.id === sid);
        seq.push({ kind: "pile", stackId: sid, stackName: (stack && stack.name) || cell.st.name, stack: stack || { id: sid, name: cell.st.name, count: cell.st.count }, members: cell.members, count: cell.members.length, key: `stack:${sid}` });
      }
    }
    return seq;
  }, [isGrid, gridW, filtered, pileSeq, spreadStackId, closingSpreadId, stacksMode, folderStacks]);
  // Adjacency guarantee for stack border colors: side-by-side stacks must be
  // distinguishable, so any stack whose cached color is too close (along the
  // gradient) to the color of the stack rendered right beside it gets re-rolled.
  // Consecutive members of the same stack share one color; a non-stack tile
  // between two stacks breaks the adjacency (they are not side by side).
  if (isGrid && gridVisible.length) {
    let lastId = null;
    let lastT = null;
    for (const e of gridVisible) {
      const id = e.kind === "pile" ? e.stackId : ((e.it.stacks || [])[0] || {}).id || null;
      if (!id) { lastId = null; lastT = null; continue; }
      if (lastId === id) continue;
      const rec = stackColorCache.get(id);
      if (rec && lastT != null && Math.abs(rec.t - lastT) < STACK_COLOR_MIN_T_GAP) {
        stackColorFor(id, lastT, true);
      } else if (!rec) {
        stackColorFor(id, lastId != null ? lastT : null);
      }
      lastId = id;
      lastT = stackColorCache.get(id).t;
    }
  }
  // Compute widths for gridVisible entries
  const gridVisibleWithWidths = useMemo(() => {
    if (!isGrid || !gridW) return [];
    return gridVisible.map((entry) => {
      if (entry.kind === "pile") return { ...entry, w: GRID_TARGET_H * 1.25, h: GRID_TARGET_H };
      const it = entry.it;
      const r = effRatioFor(it, entry.key);
      let w = Math.round(GRID_TARGET_H * r);
      const max = Math.max(gridW - GRID_GAP * 2, 80);
      if (w > max) w = max;
      return { ...entry, w, h: GRID_TARGET_H };
    });
  }, [isGrid, gridW, gridVisible, ratios, rotVersion, crops, folder]); // eslint-disable-line react-hooks/exhaustive-deps
  // --- Grid windowing (plan 012 follow-up) ---
  // Large grids render only the rows near the viewport. The wrap is computed in
  // pure JS from the same widths the tiles use, so the row count and total
  // height are known before any tile mounts — the container can never collapse
  // to zero height and leave the page blank. Any unusable layout (no measured
  // width, zero rows, empty slice) falls back to rendering every cell.
  // Above this many cells only the rows near the viewport are rendered. At 600
  // a 510-photo folder rendered every tile, and each click / Shift-select
  // re-rendered all of them (~200 ms at laptop speed).
  const VIRT_MIN = 120;
  const VIRT_OVERSCAN = 3;
  const [filesBox, setFilesBox] = useState(null);
  const filesBoxRef = useRef(null);
  const [filesW, setFilesW] = useState(0);
  const [winRows, setWinRows] = useState(null);
  useEffect(() => {
    if (!filesBox) return undefined;
    const measure = () => setFilesW(filesBox.clientWidth || 0);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(filesBox);
    return () => ro.disconnect();
  }, [filesBox]);
  const gridLayout = useMemo(() => {
    const n = gridVisibleWithWidths.length;
    const maxTileW = Math.max(gridW - GRID_GAP * 2, 80);
    const out = { starts: [], rowOf: [], rowCount: 0, totalH: 0, ok: false };
    if (!n || filesW <= 0) return out;
    try {
      let x = 0;
      let start = 0;
      for (let i = 0; i < n; i++) {
        const e = gridVisibleWithWidths[i];
        let w = e.w;
        if (e.kind === "pile" && e.members && e.members.length) {
          const m0 = e.members[0];
          const m0w = Math.round(GRID_TARGET_H * effRatioFor(m0, rowKey(m0)));
          w = Math.min(m0w, maxTileW) + STACK_PEEK_PX * (e.members.length - 1);
        }
        if (!(w > 0) || !Number.isFinite(w)) return out;
        if (x === 0) x = w;
        else if (x + GRID_GAP + w <= filesW) x += GRID_GAP + w;
        else { out.starts.push(start); start = i; x = w; }
        out.rowOf[i] = out.starts.length;
      }
      out.starts.push(start);
      out.rowCount = out.starts.length;
      out.totalH = out.rowCount * GRID_TARGET_H + (out.rowCount - 1) * GRID_GAP;
      out.ok = out.rowCount > 0 && out.totalH > 0;
    } catch {
      out.starts = [];
      out.rowOf = [];
      out.rowCount = 0;
      out.totalH = 0;
    }
    return out;
  }, [gridVisibleWithWidths, filesW, gridW, rotVersion, ratios, crops, folder]); // eslint-disable-line react-hooks/exhaustive-deps
  const gridVirtualOn = gridLayout.ok && gridVisibleWithWidths.length > VIRT_MIN;
  const gridRowH = GRID_TARGET_H + GRID_GAP;
  useEffect(() => {
    if (!gridVirtualOn || !filesBox) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const top = filesBox.getBoundingClientRect().top + window.scrollY;
      const visible = Math.ceil(window.innerHeight / gridRowH) + VIRT_OVERSCAN * 2 + 1;
      const first = Math.floor((window.scrollY - top) / gridRowH);
      const start = Math.max(0, Math.min(gridLayout.rowCount - 1, first - VIRT_OVERSCAN));
      const end = Math.min(gridLayout.rowCount, start + visible);
      if (end <= start) return;
      setWinRows((prev) => (prev && prev.start === start && prev.end === end ? prev : { start, end }));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [gridVirtualOn, gridLayout, filesBox, gridRowH]);
  const gridSlice = useMemo(() => {
    if (!gridVirtualOn) return null;
    const win = winRows && winRows.end > winRows.start && winRows.end <= gridLayout.rowCount
      ? winRows
      : { start: 0, end: Math.min(gridLayout.rowCount, 12) };
    const from = gridLayout.starts[win.start];
    const to = win.end >= gridLayout.rowCount ? gridVisibleWithWidths.length : gridLayout.starts[win.end];
    const cells = gridVisibleWithWidths.slice(from, to);
    if (!cells.length) return null;
    return {
      cells,
      // Spacers stand in for the rows above/below the window. Each spacer is
      // one flex line, so the gap that follows it accounts for the missing
      // inter-row gap and the total height matches a full render exactly.
      padTop: win.start * gridRowH - GRID_GAP,
      padBottom: (gridLayout.rowCount - win.end) * gridRowH - GRID_GAP,
    };
  }, [gridVirtualOn, gridLayout, winRows, gridVisibleWithWidths, gridRowH]);
  // Scroll so `row` is inside the rendered window (off-window cells have no
  // DOM node to scroll to or measure).
  const scrollRowIntoWindow = (row) => {
    const box = filesBoxRef.current;
    if (!box || !gridLayout.ok) return false;
    const top = box.getBoundingClientRect().top + window.scrollY + row * gridRowH;
    const sticky = document.querySelector('[data-testid="media-sticky"]');
    const offset = (sticky ? sticky.offsetHeight : 0) + 24;
    const want = Math.max(0, top - offset);
    if (Math.abs(window.scrollY - want) > 4) window.scrollTo({ top: want, behavior: "smooth" });
    return true;
  };
  const gridRowOfKey = (key) => {
    let idx = gridVisibleWithWidths.findIndex((e) => e.key === key);
    if (idx < 0) {
      const sid = keyPileMap.get(key);
      if (sid) idx = gridVisibleWithWidths.findIndex((e) => e.stackId === sid);
    }
    return idx >= 0 && gridLayout.ok ? gridLayout.rowOf[idx] : -1;
  };
  const virtNavRef = useRef({ on: false, rowCount: 0, win: null });
  virtNavRef.current = { on: gridVirtualOn, rowCount: gridLayout.rowCount, win: winRows, rowOfKey: gridRowOfKey, scrollRow: scrollRowIntoWindow };
  // Keyboard nav runs from an effect closure; these refs let it step the
  // window forward when the next cell isn't rendered yet, then retry.
  const navEdgeRef = useRef(null);
  useEffect(() => {
    const retry = navEdgeRef.current;
    if (!retry) return;
    navEdgeRef.current = null;
    retry();
  });
  // The selected cell can sit outside the rendered rows (the viewer walks
  // anywhere, e.g. shuffle), so it has no DOM node at all — nothing to
  // highlight, measure or scroll to. Bring its row into the window and re-run
  // `retry` once the new rows have committed. Returns true when it took over.
  const revealKeyInWindow = (key, retry) => {
    const v = virtNavRef.current;
    if (!v || !v.on || !v.win || !key) return false;
    const row = v.rowOfKey(key);
    if (row < 0 || (row >= v.win.start && row < v.win.end)) return false;
    navEdgeRef.current = retry;
    return v.scrollRow(row);
  };
  const gridKeys = useMemo(() => gridVisible.map((e) => e.key), [gridVisible]);
  // Map: member rowKey → pile stackId (for Enter-to-spread on a selected member)
  const keyPileMap = useMemo(() => {
    const m = new Map();
    for (const e of gridVisible) {
      if (e.kind !== "pile") continue;
      for (const mem of e.members) m.set(rowKey(mem), e.stackId);
    }
    return m;
  }, [gridVisible]);
  // Visual order index of spread members (for stagger delays). Declared
  // here because gridVisible is only available below (memo runs on render).
  const spreadVisualOrder = useMemo(() => {
    const m = new Map();
    if (!spreadStackId) return m;
    const st = folderStacks.find((s) => s.id === spreadStackId);
    const items = st && Array.isArray(st.items) ? st.items : [];
    if (!items.length) return m;
    const set = new Set(items);
    let i = 0;
    for (const e of gridVisible) {
      if (e.kind === "file" && set.has(String(e.key).split("/").pop())) m.set(e.key, i++);
    }
    return m;
  }, [spreadStackId, gridVisible, folderStacks]);
  const closingVisualOrder = useMemo(() => {
    const m = new Map();
    if (!closingSpreadId) return m;
    const st = folderStacks.find((s) => s.id === closingSpreadId);
    const items = st && Array.isArray(st.items) ? st.items : [];
    if (!items.length) return m;
    const set = new Set(items);
    let i = 0;
    for (const e of gridVisible) {
      if (e.kind === "file" && set.has(String(e.key).split("/").pop())) m.set(e.key, i++);
    }
    return m;
  }, [closingSpreadId, gridVisible, folderStacks]);
  // Range-ruler rail: partition viewable order by count or creation dates.
  // Display order always follows the grid
  // top→bottom — ONLY the Gallery labels differ: they count from 0 at the
  // bottom (N=120: 120-100, 100-50, 50-0). Other sorts label from the top
  // from the top. Piles are atomic: a pile straddling a boundary belongs
  // wholly to the range holding its first member in view order.
  const isGalleryRail = sort === "custom" && !inPlaylistView;
  const rangeSegments = useMemo(() => {
    if (!isGrid || !gridW) return [];
    const list = inPlaylistView && playlistItemsForView ? playlistItemsForView : filtered.filter((it) => !it.dir);
    const n = list.length;
    if (!n || (timelineMode === "count" && n <= RANGE_SIZE)) return [];
    // Pile membership: member rowKey -> pile stackId + first-member index.
    const memberPile = new Map();
    const pileFirstIdx = new Map();
    const pileCoverKey = new Map();
    if (stacksActive) {
      const byId = new Map();
      list.forEach((it, idx) => {
        const st = (it.stacks || [])[0];
        if (!st) return;
        if (!byId.has(st.id)) byId.set(st.id, []);
        byId.get(st.id).push({ it, idx, key: rowKey(it) });
      });
      for (const [sid, members] of byId) {
        if (members.length < 2) continue;
        const first = Math.min(...members.map((mm) => mm.idx));
        pileFirstIdx.set(sid, first);
        pileCoverKey.set(sid, members.find((mm) => mm.idx === first).key);
        for (const mm of members) memberPile.set(mm.key, sid);
      }
    }
    // Chunk of a view-order index. Normal sorts anchor chunks at the top;
    // Gallery anchors at the bottom counting from 0 (bottom item = 0).
    // Display index k always runs top→bottom in grid order — never reversed.
    const dated = timelineMode === "count" ? null : dateTimelineGroups(list, {
      mode: timelineMode,
      gapHours: timelineGap,
      anchorIndex: (idx) => pileFirstIdx.get(memberPile.get(rowKey(list[idx]))) ?? idx,
    });
    const count = dated ? dated.groups.length : Math.ceil(n / RANGE_SIZE);
    const chunkOf = (idx) => (isGalleryRail ? Math.floor((n - 1 - idx) / RANGE_SIZE) : Math.floor(idx / RANGE_SIZE));
    const segOf = (idx, key) => {
      if (dated) return dated.groupOf[idx];
      const sid = memberPile.get(key);
      const c = sid != null && pileFirstIdx.has(sid) ? chunkOf(pileFirstIdx.get(sid)) : chunkOf(idx);
      return isGalleryRail ? count - 1 - c : c;
    };
    const segs = [];
    for (let k = 0; k < count; k++) {
      let label;
      if (dated) {
        label = dated.groups[k].dates;
      } else if (isGalleryRail) {
        const j = count - 1 - k; // chunk from the bottom (0 = bottom chunk)
        label = `${Math.min((j + 1) * RANGE_SIZE, n)}-${j * RANGE_SIZE}`;
      } else {
        label = `${k * RANGE_SIZE + 1}-${Math.min((k + 1) * RANGE_SIZE, n)}`;
      }
      segs.push({ idx: k, label, ...(dated ? dated.groups[k] : {}), keys: [], minis: [] });
    }
    list.forEach((it, idx) => {
      const key = rowKey(it);
      const r = segOf(idx, key);
      if (segs[r]) segs[r].keys.push({ it, idx, key });
    });
    // Two minis per range: the first file + the file at half the range
    // (first thumb-bearing file at/after the midpoint). Positions, not just
    // the first two files.
    for (const seg of segs) {
      const mid = Math.floor(seg.keys.length / 2);
      for (let i = 0; i < seg.keys.length && seg.minis.length < 1; i++) {
        let url = null;
        try { url = thrumb(seg.keys[i].it); } catch { url = null; }
        if (url) seg.minis.push({ url, key: seg.keys[i].key });
      }
      for (let i = mid; i < seg.keys.length && seg.minis.length < 2; i++) {
        if (seg.minis.some((mm) => mm.key === seg.keys[i].key)) continue;
        let url = null;
        try { url = thrumb(seg.keys[i].it); } catch { url = null; }
        if (url) seg.minis.push({ url, key: seg.keys[i].key });
      }
      // Jump target: first assigned file (view order = visual top of range).
      seg.target = seg.keys.length ? seg.keys[0] : null;
    }
    return segs;
  }, [isGrid, gridW, filtered, playlistItemsForView, inPlaylistView, stacksActive, sort, folder, rangeSize, timelineMode, timelineGap]); // eslint-disable-line react-hooks/exhaustive-deps
  // Key -> range idx (for scroll-spy active state). Pile members map via
  // their pile's first member, matching the atomic assignment above.
  const keyRangeMap = useMemo(() => {
    const m = new Map();
    for (const seg of rangeSegments) for (const { key } of seg.keys) m.set(key, seg.idx);
    return m;
  }, [rangeSegments]);
  const showRail = isGrid && !!gridW && rangeSegments.length > 0;
  const [activeRangeIdx, setActiveRangeIdx] = useState(null);
  useEffect(() => {
    setActiveRangeIdx(null);
    setHoverPreview(null);
    jumpRailRef.current = null;
  }, [timelineMode, timelineGap]);
  // Rail overflow edge shadows: which sides can scroll further.
  const [railEdges, setRailEdges] = useState({ top: false, bottom: false });
  // (No scroll-sync echo guards needed: sync is one-way page→rail, and the
  // rail never drives the page. Jump-to-range glides use smooth scrolling.)
  // Touch-hold: manual rail interaction (touch/wheel/drag) pauses the
  // page-follow so the rail doesn't snap back mid-browse. Press-and-hold
  // keeps the hold for the whole touch (pointer/touch start → end); wheel
  // ticks and release get a 2.5s grace window.
  const railHoldUntilRef = useRef(0);
  const RAIL_HOLD_GRACE_MS = 2500;
  // Capped (30s) so a lost pointer-up can't pause the follow forever.
  const holdRailStart = () => { railHoldUntilRef.current = performance.now() + 30000; };
  const holdRailEnd = () => { railHoldUntilRef.current = performance.now() + RAIL_HOLD_GRACE_MS; };
  // Jump pin: after click-to-jump, the rail holds the TARGET segment until
  // the page glide arrives (spy says so) or 2.5s pass — no retargeting past
  // intermediate ranges mid-flight, no glitch scroll.
  const jumpRailRef = useRef(null);

  // Scroll-spy: active segment follows the top-visible tile (rAF-throttled).
  useEffect(() => {
    if (!showRail) return undefined;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const grid = gridFilesRef.current;
        if (!grid) return;
        const sticky = document.querySelector('[data-testid="media-sticky"]');
        const offset = (sticky ? sticky.offsetHeight : 0) + 12;
        let best = null;
        // Active = last range present in the first visible ROW: when the next
        // range starts on the same line as the previous one, it highlights
        // immediately (not only after the previous range leaves the window).
        const rangeOfKey = (key) => {
          let cur = keyRangeMap.get(key);
          if (cur == null && String(key).startsWith("stack:")) {
            const mem = pileMemberKeys(String(key).slice("stack:".length));
            if (mem.length) cur = keyRangeMap.get(mem[0]);
          }
          return cur;
        };
        // Resolve a tile key to its range-member key (pile containers map to
        // their first member, matching the pile-atomic range assignment).
        const resolveRangeKey = (key) => {
          if (keyRangeMap.get(key) != null) return key;
          if (String(key).startsWith("stack:")) {
            const mem = pileMemberKeys(String(key).slice("stack:".length));
            if (mem.length) return mem[0];
          }
          return key;
        };
        let rowTop = null;
        let firstBelow = null;
        let bestKey = null;
        let firstBelowKey = null;
        const tiles = spyTilesRef.current.length ? spyTilesRef.current : grid.querySelectorAll("[data-filename]");
        for (const el of tiles) {
          if (el.classList.contains("media-tile-folder")) continue;
          if (el.getAttribute("data-testid") === "media-tile-file" && el.closest && el.closest('[data-testid="media-tile-pile"]')) continue;
          const r = el.getBoundingClientRect();
          if (r.bottom <= offset || r.top >= window.innerHeight) continue;
          const rawKey = el.getAttribute("data-filename");
          const cur = rangeOfKey(rawKey);
          if (cur == null) continue;
          const resKey = resolveRangeKey(rawKey);
          if (rowTop == null) {
            if (r.top <= offset + 4) { rowTop = r.top; best = cur; bestKey = resKey; }
            else { firstBelow = cur; firstBelowKey = resKey; break; }
          } else {
            if (Math.abs(r.top - rowTop) <= 12) { if (cur > best) { best = cur; bestKey = resKey; } }
            else break;
          }
        }
        const ridx0 = best != null ? best : firstBelow;
        if (ridx0 == null) return;
        let ridx = ridx0;
        // Jump pin: hold the clicked segment until the page glide arrives.
        const jr = jumpRailRef.current;
        if (jr) {
          if (performance.now() >= jr.until || ridx === jr.idx) jumpRailRef.current = null;
          else ridx = jr.idx;
        }
        if (ridx != null) setActiveRangeIdx((cur) => (cur === ridx ? cur : ridx));
        // Range progress line: how far the first visible row sits inside the
        // active range (0 = range top at viewport top). Tile-count based, so
        // it survives variable tile heights and wrapped rows. Written straight
        // to the DOM (no React state) to stay 60fps. Skipped while the jump
        // pin holds another segment mid-glide.
        if (ridx === ridx0) {
          const visKey = best != null ? bestKey : firstBelowKey;
          const seg = rangeSegments.find((s) => s.idx === ridx);
          if (seg && visKey != null) {
            const pos = seg.keys.findIndex((k) => k.key === visKey);
            if (pos >= 0) {
              const p = seg.keys.length < 2 ? 0 : Math.min(1, Math.max(0, pos / (seg.keys.length - 1)));
              const rail0 = document.querySelector('[data-testid="media-range-ruler"]');
              const line = rail0 && ridx != null ? rail0.querySelector(`[data-range-idx="${ridx}"] .media-range-progress`) : null;
              if (line) line.style.top = `${p * 100}%`;
            }
          }
        }
        // Page→rail follow: bring the ACTIVE segment into view, centered in
        // the rail box when possible (no proportional scroll sync). Paused
        // while the user is manually browsing the rail (touch-hold). The rail
        // CSS glides (scroll-behavior:smooth) toward each write.
        {
          const rail = document.querySelector('[data-testid="media-range-ruler"]');
          if (rail && performance.now() >= railHoldUntilRef.current) {
            const rMax = rail.scrollHeight - rail.clientHeight;
            if (rMax > 0) {
              const segEl = ridx != null ? rail.querySelector(`[data-range-idx="${ridx}"]`) : null;
              if (segEl) {
                const target = Math.min(rMax, Math.max(0, segEl.offsetTop + segEl.offsetHeight / 2 - rail.clientHeight / 2));
                if (Math.abs(rail.scrollTop - target) > 2) rail.scrollTop = target;
              }
            }
          }
        }
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, [showRail, keyRangeMap, rangeSegments]); // eslint-disable-line react-hooks/exhaustive-deps
  // Custom rail scrollbar (plan 034): native bars hidden, own physical lane.
  // Thumb sized/positioned from rail metrics; drag + track-click supported.
  const railTrackRef = useRef(null);
  const railThumbRef = useRef(null);
  const railDragRef = useRef(null); // { y, scroll } while dragging the thumb
  const updateRailThumb = (rail) => {
    const track = railTrackRef.current;
    const thumb = railThumbRef.current;
    if (!rail || !track || !thumb) return;
    const rMax = rail.scrollHeight - rail.clientHeight;
    const trackH = track.clientHeight;
    if (rMax <= 0 || trackH <= 0) { track.style.visibility = "hidden"; return; }
    track.style.visibility = "visible";
    const th = Math.max(24, (rail.clientHeight / rail.scrollHeight) * trackH);
    const top = (rail.scrollTop / rMax) * (trackH - th);
    thumb.style.height = `${th}px`;
    thumb.style.transform = `translateY(${top}px)`;
  };
  useEffect(() => {
    if (!showRail) return undefined;
    const update = () => updateRailThumb(document.querySelector('[data-testid="media-range-ruler"]'));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [showRail, rangeSegments]);
  // Rail overflow edges (for inset scroll shadows): refreshed on rail
  // scroll, on show/segments change, and on window resize.
  const updateRailEdges = (rail) => {    if (!rail) return;
    const canUp = rail.scrollTop > 2;
    const canDown = rail.scrollTop + rail.clientHeight < rail.scrollHeight - 2;
    setRailEdges((prev) => (prev.top === canUp && prev.bottom === canDown ? prev : { top: canUp, bottom: canDown }));
  };
  useEffect(() => {
    if (!showRail) return undefined;
    const update = () => updateRailEdges(document.querySelector('[data-testid="media-range-ruler"]'));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [showRail, rangeSegments]);
  // Rail scroll is follow-only: it never drives the page (click a segment
  // to jump). The handler just refreshes overflow edge shadows.
  const onRailScroll = (e) => {
    updateRailEdges(e.currentTarget);
    updateRailThumb(e.currentTarget);
  };
  const railThumbHeight = () => (railThumbRef.current ? railThumbRef.current.offsetHeight : 24);
  const onRailThumbDown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const rail = document.querySelector('[data-testid="media-range-ruler"]');
    if (!rail) return;
    railDragRef.current = { y: e.clientY, scroll: rail.scrollTop };
    rail.style.scrollBehavior = "auto"; // direct manipulation: no glide lag
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  };
  const onRailThumbMove = (e) => {
    const d = railDragRef.current;
    if (!d) return;
    const rail = document.querySelector('[data-testid="media-range-ruler"]');
    const track = railTrackRef.current;
    if (!rail || !track) return;
    const rMax = rail.scrollHeight - rail.clientHeight;
    const span = track.clientHeight - railThumbHeight();
    if (span <= 0 || rMax <= 0) return;
    rail.scrollTop = d.scroll + ((e.clientY - d.y) / span) * rMax;
  };
  const onRailThumbUp = (e) => {
    railDragRef.current = null;
    const rail = document.querySelector('[data-testid="media-range-ruler"]');
    if (rail) rail.style.scrollBehavior = "";
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
  };
  const onRailTrackDown = (e) => {
    // Click (not drag) on the track lane: jump proportionally.
    if (railThumbRef.current && railThumbRef.current.contains(e.target)) return;
    const rail = document.querySelector('[data-testid="media-range-ruler"]');
    const track = railTrackRef.current;
    if (!rail || !track) return;
    const rMax = rail.scrollHeight - rail.clientHeight;
    if (rMax <= 0) return;
    const rect = track.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    rail.style.scrollBehavior = "smooth";
    rail.scrollTop = ratio * rMax;
  };
  const escSel = (key) => {
    try { return `[data-filename="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(key) : key}"]`; }
    catch { return "[data-filename]"; }
  };
  // Click a range: scroll the target tile/pile just below the sticky toolbar
  // (piles stay closed) and move selection there so arrows continue from it.
  // Clears the touch-hold so the rail follows to the jumped segment.
  const jumpToFileKey = (key, segIdx) => {
    const sid = (() => {
      const it = (inPlaylistView && playlistItemsForView ? playlistItemsForView : filtered.filter((x) => !x.dir)).find((x) => rowKey(x) === key);
      return it && Array.isArray(it.stacks) && it.stacks[0] && stacksActive ? it.stacks[0].id : null;
    })();
    // Closed pile showing this file? Land on the pile container instead.
    let sel = null;
    if (sid && spreadStackId !== sid && stacksMode !== "open") {
      const pileEl = gridFilesRef.current && gridFilesRef.current.querySelector(`[data-testid="media-tile-pile"]${escSel(`stack:${sid}`)}`);
      if (pileEl) {
        const sticky = document.querySelector('[data-testid="media-sticky"]');
        const offset = (sticky ? sticky.offsetHeight : 0) + 12;
        const r = pileEl.getBoundingClientRect();
        window.scrollTo({ top: Math.max(0, window.scrollY + r.top - offset), behavior: "smooth" });
        const mem = pileMemberKeys(sid);
        const firstKey = mem.length ? mem[0] : key;
        setSelKeys(new Set([firstKey]));
        setAnchorKey(firstKey);
        setSelectedKey(firstKey);
        if (segIdx != null) setActiveRangeIdx(segIdx);
        return;
      }
    }
    const grid = gridFilesRef.current;
    sel = grid && grid.querySelector(`[data-testid="media-tile-file"]${escSel(key)}`);
    if (!sel) sel = document.querySelector(`[data-testid="media-tile-file"]${escSel(key)}`);
    if (sel) {
      const sticky = document.querySelector('[data-testid="media-sticky"]');
      const offset = (sticky ? sticky.offsetHeight : 0) + 12;
      const r = sel.getBoundingClientRect();
      window.scrollTo({ top: Math.max(0, window.scrollY + r.top - offset), behavior: "smooth" });
    } else if (gridVirtualOn) {
      // Windowed grid: the target cell has no DOM node yet — scroll to where
      // it will be, which also pulls its row into the rendered window.
      const row = gridRowOfKey(key);
      if (row >= 0) scrollRowIntoWindow(row);
    }
    setSelKeys(new Set([key]));
    setAnchorKey(key);
    setSelectedKey(key);
    if (segIdx != null) setActiveRangeIdx(segIdx);
  };
  // Segment click → range start; 2nd mini click → that file's own position.
  const jumpToRangeKey = (seg, key) => {
    railHoldUntilRef.current = 0;
    jumpRailRef.current = { idx: seg.idx, until: performance.now() + 2500 };
    jumpToFileKey(key, seg.idx);
  };
  const jumpToRange = (seg) => {
    if (!seg || !seg.target) return;
    jumpToRangeKey(seg, seg.target.key);
  };
  // Rail hover preview: popup sized to the image's real ratio. Natural dims
  // are preloaded once per URL and cached; the popup fits within 320px.
  const [hoverPreview, setHoverPreview] = useState(null); // { url, w, h }
  const ratioCacheRef = useRef(new Map());
  const hoverUrlRef = useRef(null);
  const onRailPhotoEnter = (url) => {
    hoverUrlRef.current = url;
    const cached = ratioCacheRef.current.get(url);
    if (cached) { setHoverPreview({ url, w: cached.w, h: cached.h }); return; }
    const img = new Image();
    img.onload = () => {
      const nw = img.naturalWidth || 1;
      const nh = img.naturalHeight || 1;
      const s = Math.min(320 / nw, 320 / nh, 40 * window.innerWidth / 100 / nw, 50 * window.innerHeight / 100 / nh);
      const dims = { w: Math.max(1, Math.round(nw * s)), h: Math.max(1, Math.round(nh * s)) };
      ratioCacheRef.current.set(url, dims);
      if (hoverUrlRef.current === url) setHoverPreview({ url, ...dims });
    };
    img.src = url;
  };
  const onRailPhotoLeave = () => { hoverUrlRef.current = null; setHoverPreview(null); };
  const renderRangeRail = () => {
    if (!showRail) return null;
    // Inset scroll shadows on sides that have overflowed content.
    const railShadow = [
      railEdges.top ? "inset 0 12px 10px -8px rgba(0,0,0,.4)" : null,
      railEdges.bottom ? "inset 0 -12px 10px -8px rgba(0,0,0,.4)" : null,
    ].filter(Boolean).join(", ") || "none";
    return (
      <div className="media-range-railwrap">
      <div data-testid="media-range-ruler" className="media-range-rail" onScroll={onRailScroll} style={{ boxShadow: railShadow }}
        onPointerDown={holdRailStart} onPointerUp={holdRailEnd} onPointerCancel={holdRailEnd} onPointerLeave={holdRailEnd}
        onTouchStart={holdRailStart} onTouchEnd={holdRailEnd} onWheel={holdRailEnd}>
        {hoverPreview && createPortal(
          <div data-testid="media-range-popup" className="media-range-popup"
            style={{ width: hoverPreview.w, height: hoverPreview.h, backgroundImage: `url("${hoverPreview.url}")` }} />,
          document.body
        )}
        {rangeSegments.map((seg) => {
          const active = activeRangeIdx === seg.idx || (activeRangeIdx == null && selKey && keyRangeMap.get(selKey) === seg.idx);
          // Gallery counts ranges from 0 at the bottom, so seasons run reversed
          // (bottom = S1, top = S{count}); other sorts run S1 at the top.
          const season = isGalleryRail ? rangeSegments.length - seg.idx : seg.idx + 1;
          const title = seg.title ? `${seg.title} · ${seg.keys.length} items${timelineMode === "calendar" ? ` · ${seg.dates}` : ""}` : `Season ${season} · Items ${seg.label}`;
          return (
            <button key={seg.idx} data-testid="media-range-ruler-seg" data-range-idx={seg.idx} data-active={active ? "true" : "false"}
              type="button" className="media-range-seg" onClick={() => jumpToRange(seg)}
              title={title}>
              <span className="media-range-minis">
                {seg.minis.length ? seg.minis.map((mm, mi) => (
                  mi === 1 ? (
                    <span key={mm.key} className="media-range-photo media-range-photo-jump" title="Jump to this file"
                      style={{ backgroundImage: `url("${mm.url}")` }}
                      onMouseEnter={() => onRailPhotoEnter(mm.url)} onMouseLeave={onRailPhotoLeave}
                      onClick={(e) => { e.stopPropagation(); jumpToRangeKey(seg, mm.key); }} />
                  ) : (
                    <span key={mm.key} className="media-range-photo" style={{ backgroundImage: `url("${mm.url}")` }}
                      onMouseEnter={() => onRailPhotoEnter(mm.url)} onMouseLeave={onRailPhotoLeave} />
                  )
                )) : <span className="media-range-mini-fallback"><i className="bi bi-image" /></span>}
              </span>
              <span className="media-range-progress" />
              <span className="media-range-label" title={`${title} — Jump to range start`}
                onClick={(e) => { e.stopPropagation(); jumpToRange(seg); }}>
                <span className="media-range-season">{seg.shortLabel || `S${season}`}</span>
                <span className="media-range-range">{seg.title ? `${seg.keys.length} items` : seg.label}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div ref={railTrackRef} className="media-range-scrolltrack" data-testid="media-range-scrolltrack"
        onPointerDown={onRailTrackDown}>
        <div ref={railThumbRef} className="media-range-scrollthumb" data-testid="media-range-scrollthumb"
          onPointerDown={onRailThumbDown} onPointerMove={onRailThumbMove}
          onPointerUp={onRailThumbUp} onPointerCancel={onRailThumbUp} />
      </div>
      </div>
    );
  };
  // Scroll-spy tile cache: querying 7k+ nodes per scroll frame is the
  // scroll-jank hotspot on big folders. Refresh on grid commits; frames
  // reuse the array (fall back to a live query when empty/stale).
  const spyTilesRef = useRef([]);
  useEffect(() => {
    if (!isGrid) { spyTilesRef.current = []; return; }
    const grid = gridFilesRef.current;
    if (!grid) { spyTilesRef.current = []; return; }
    spyTilesRef.current = Array.from(grid.querySelectorAll("[data-filename]"));
  }, [isGrid, gridVisibleWithWidths, fileRows]);
  // Live refs so the keyboard effect can always read fresh grid data
  const gridVisibleRef = useRef(gridVisible);
  gridVisibleRef.current = gridVisible;
  const keyPileMapRef = useRef(keyPileMap);
  keyPileMapRef.current = keyPileMap;
  const spreadStackIdRef = useRef(spreadStackId);
  spreadStackIdRef.current = spreadStackId;
  const stacksModeRef = useRef(stacksMode);
  stacksModeRef.current = stacksMode;
  const folderStacksRef = useRef(folderStacks);
  folderStacksRef.current = folderStacks;
  // Pile-origin roll-out/roll-in. The user wants the stack's FOOTPRINT to be
  // part of the animation: opening grows it (progressively pushing the grid
  // items after the stack), closing shrinks it (pulling them back), while the
  // member cards stay fully visible and slide between their closed pile slots
  // and their grid cells — no fade in/out. The grid is `flex-wrap` so item
  // margins are layout: animating each member's margin-left between the
  // collapsed pile overlap (-(width + GRID_GAP - PEEK): right edges advance by
  // exactly PEEK, matching renderPile) and its natural 0 makes the browser
  // reflow following items every frame. Runs ONLY for real user-initiated
  // opens/closes (spreadFromRectRef / closingSpreadId); ?spread= restore and
  // folder navigation render statically.
  useLayoutEffect(() => {
    if (!closingSpreadId) animatedClosingSpreadRef.current = null;
    const container = gridRef.current;
    if (!container || !isGrid) return;
    const tiles = [...container.querySelectorAll('[data-testid="media-tile-file"]')];
    // ROLL-OUT (open): each card starts at its pile slot (negative marginLeft
    // shrinks the laid-out footprint to pile size), then spreads to its grid
    // cell as the margin animates to 0, growing the footprint and pushing the
    // items after the stack.
    const from = spreadFromRectRef.current;
    if (from && spreadStackId === from.stackId) {
      spreadFromRectRef.current = null;
      const order = spreadVisualOrder;
      const total = order.size || 1;
      const active = [];
      for (const el of tiles) {
        const key = el.getAttribute('data-filename');
        if (!key || !order.has(key)) continue;
        const idx = order.get(key);
        // Pile stacking order: cover (idx 0) on top, each deeper card one step
        // below — same as renderPile's `zIndex: members.length - i`.
        el.style.zIndex = total - idx;
        if (!idx) continue;
        const w = el.getBoundingClientRect().width;
        const shift = w > STACK_PEEK_PX ? w + GRID_GAP - STACK_PEEK_PX : 0;
        if (!shift) continue;
        active.push({ el, idx, shift });
      }
      if (active.length) {
        for (const { el, shift } of active) {
          el.style.transition = 'margin-left 0s';
          el.style.marginLeft = `-${shift}px`;
        }
        void container.offsetWidth;
        for (const { el, idx, shift } of active) {
          el.style.transition = `margin-left .34s cubic-bezier(.22,.8,.36,1) ${idx * 45}ms`;
          el.style.marginLeft = '';
          const clean = (event) => {
            if (event.target !== el || event.propertyName !== 'margin-left') return;
            stackOpenCleanupsRef.current.delete(el);
            el.style.transition = ''; el.style.marginLeft = ''; el.style.zIndex = '';
            el.removeEventListener('transitionend', clean);
          };
          el.addEventListener('transitionend', clean);
          stackOpenCleanupsRef.current.set(el, clean);
        }
        if (stackAnimTimerRef.current) clearTimeout(stackAnimTimerRef.current);
        stackAnimTimerRef.current = setTimeout(() => {
          for (const { el } of active) {
            const clean = stackOpenCleanupsRef.current.get(el);
            if (clean) el.removeEventListener('transitionend', clean);
            stackOpenCleanupsRef.current.delete(el);
            el.style.transition = ''; el.style.marginLeft = ''; el.style.zIndex = '';
          }
        }, 400 + (total - 2) * 45);
      }
      return;
    }
    // ROLL-IN (close): margins animate 0 → -(width + GRID_GAP - PEEK), sliding
    // each card back under its predecessor into its pile slot while the
    // footprint shrinks and pulls following items along. Opacity stays 1 and
    // the trailing swap to the static pile is visually identical to this end
    // state, so the pile just "is there" when the closing window ends.
    if (closingSpreadId) {
      // The ?spread= cleanup rerenders the grid while this window is still
      // open. Do not restart the same roll-in from the new DOM nodes.
      if (animatedClosingSpreadRef.current === closingSpreadId) return;
      animatedClosingSpreadRef.current = closingSpreadId;
      // Drop any in-flight roll-out state: a fast open→close reuses the same
      // DOM nodes, so detach the open's transitionend handlers and cancel its
      // safety timer before driving the margins back in.
      if (stackAnimTimerRef.current) { clearTimeout(stackAnimTimerRef.current); stackAnimTimerRef.current = null; }
      for (const [el, clean] of stackOpenCleanupsRef.current) {
        el.removeEventListener('transitionend', clean);
      }
      stackOpenCleanupsRef.current.clear();
      const order = closingVisualOrder;
      const total = order.size || 1;
      for (const el of tiles) {
        const key = el.getAttribute('data-filename');
        if (!key || !order.has(key)) continue;
        const idx = order.get(key);
        el.style.zIndex = total - idx;
        if (!idx) continue;
        const w = el.getBoundingClientRect().width;
        const shift = w > STACK_PEEK_PX ? w + GRID_GAP - STACK_PEEK_PX : 0;
        if (!shift) continue;
        const rev = total - idx - 1;
        el.style.transition = `margin-left .3s cubic-bezier(.4,0,.6,1) ${rev * 40}ms`;
        el.style.marginLeft = `-${shift}px`;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spreadStackId, closingSpreadId, gridVisible]);
  // Right-click drag (grid, mouse): draw a box; every file / pile it touches
  // is selected on release (Ctrl or Shift held at the press adds to the
  // selection). While dragging, the preview is DOM-only (data-rsel + CSS) so
  // the grid never re-renders per move; React state changes once, on release.
  // A plain right-click still opens the menu: on Linux the contextmenu event
  // arrives at the press, so it is held back and replayed on release when
  // the mouse didn't move; a real drag swallows it (on every platform).
  const rselLiveRef = useRef({});
  rselLiveRef.current = { enabled: isGrid && !inPlaylistView, gridVisible, selKeys, selKey };
  const rselCommitRef = useRef(null);
  rselCommitRef.current = (keys, additive) => {
    if (!keys.length) return;
    setSelKeys((prev) => {
      const next = additive ? new Set(prev.size ? prev : (selKey ? [selKey] : [])) : new Set();
      for (const k of keys) next.add(k);
      return next;
    });
    setAnchorKey(keys[0]);
    setSelectedKey(keys[0]);
  };
  useEffect(() => {
    const CELL_SEL = '[data-testid="media-tile-file"], [data-testid="media-tile-pile"]';
    const THRESH = 6;
    let st = null;
    let suppressCtxUntil = 0;
    let replaying = false;
    let box = null;
    let raf = 0;
    const cellKeysOf = (el) => {
      const k = el.getAttribute("data-filename");
      if (!k) return [];
      if (el.getAttribute("data-testid") === "media-tile-pile") {
        const ve = (rselLiveRef.current.gridVisible || []).find((v) => v.kind === "pile" && v.stackId === k);
        return ve ? ve.members.map((m) => rowKey(m)) : [];
      }
      return [k];
    };
    const clearMarks = () => { for (const el of document.querySelectorAll("[data-rsel]")) el.removeAttribute("data-rsel"); };
    const update = () => {
      raf = 0;
      if (!st || !st.active) return;
      const cx = st.cx, cy = st.cy;
      // Auto-scroll near the window's top / bottom edge.
      const EDGE = 48;
      const dy = cy < EDGE ? -Math.ceil((EDGE - cy) / 3) : cy > window.innerHeight - EDGE ? Math.ceil((cy - (window.innerHeight - EDGE)) / 3) : 0;
      if (dy) window.scrollBy(0, dy);
      const px = cx + window.scrollX, py = cy + window.scrollY;
      const l = Math.min(st.px0, px), r = Math.max(st.px0, px), t = Math.min(st.py0, py), b = Math.max(st.py0, py);
      Object.assign(box.style, { left: `${l - window.scrollX}px`, top: `${t - window.scrollY}px`, width: `${r - l}px`, height: `${b - t}px` });
      // Remember every cell's page rect seen during this drag: virtualised
      // tiles leave the DOM when scrolled away but must stay selectable.
      for (const el of document.querySelectorAll(CELL_SEL)) {
        if (!st.root.contains(el)) continue;
        const rc = el.getBoundingClientRect();
        const k = (el.getAttribute("data-testid") === "media-tile-pile" ? "pile:" : "") + el.getAttribute("data-filename");
        st.seen.set(k, { l: rc.left + window.scrollX, t: rc.top + window.scrollY, r: rc.right + window.scrollX, b: rc.bottom + window.scrollY, el });
      }
      // Like selecting text: everything from the first cell the box touches
      // to the last one, in grid order — the cells in between count too.
      let lo = Infinity, hi = -1;
      for (const [k, g] of st.seen) {
        if (!(g.l < r && g.r > l && g.t < b && g.b > t)) continue;
        const i = st.order.get(k);
        if (i == null) continue;
        if (i < lo) lo = i;
        if (i > hi) hi = i;
      }
      st.hits = new Set(hi >= 0 ? st.orderList.slice(lo, hi + 1) : []);
      for (const g of st.seen.values()) {
        if (!g.el.isConnected) continue;
        const k = (g.el.getAttribute("data-testid") === "media-tile-pile" ? "pile:" : "") + g.el.getAttribute("data-filename");
        if (st.hits.has(k)) g.el.setAttribute("data-rsel", "1"); else g.el.removeAttribute("data-rsel");
      }
      if (dy) raf = requestAnimationFrame(update);
    };
    const finish = (commit) => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      const cur = st;
      st = null;
      if (box) { box.remove(); box = null; }
      document.body.classList.remove("rsel-active", "rsel-replace");
      clearMarks();
      if (!cur || !cur.active || !commit) return;
      // Grid order, so the first selected cell becomes the anchor.
      const keys = [];
      for (const ve of rselLiveRef.current.gridVisible || []) {
        const sk = ve.kind === "pile" ? `pile:${ve.stackId}` : ve.key;
        if (!cur.hits.has(sk)) continue;
        if (ve.kind === "pile") for (const m of ve.members) keys.push(rowKey(m));
        else keys.push(ve.key);
      }
      rselCommitRef.current(keys, cur.additive);
    };
    const onDown = (e) => {
      if (e.button !== 2 || e.pointerType !== "mouse" || !rselLiveRef.current.enabled) return;
      const root = e.target && e.target.closest && e.target.closest('[data-testid="media-grid-files"]');
      if (!root) return;
      const orderList = (rselLiveRef.current.gridVisible || []).map((ve) => (ve.kind === "pile" ? `pile:${ve.stackId}` : ve.key));
      const order = new Map(orderList.map((k, i) => [k, i]));
      st = { x0: e.clientX, y0: e.clientY, px0: e.clientX + window.scrollX, py0: e.clientY + window.scrollY, cx: e.clientX, cy: e.clientY, active: false, additive: e.ctrlKey || e.metaKey || e.shiftKey, root, seen: new Map(), hits: new Set(), ctx: null, order, orderList };
    };
    const onMove = (e) => {
      if (!st) return;
      if (!(e.buttons & 2)) { finish(false); return; }
      st.cx = e.clientX; st.cy = e.clientY;
      if (!st.active) {
        if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) < THRESH) return;
        st.active = true;
        box = document.createElement("div");
        box.setAttribute("data-testid", "media-rubber-band");
        Object.assign(box.style, { position: "fixed", zIndex: 9998, pointerEvents: "none", border: "1px solid var(--accent, #6366f1)", background: "rgba(99,102,241,.15)", borderRadius: "3px" });
        document.body.appendChild(box);
        document.body.classList.add("rsel-active");
        if (!st.additive) document.body.classList.add("rsel-replace");
        try { window.getSelection().removeAllRanges(); } catch {}
      }
      e.preventDefault();
      if (!raf) raf = requestAnimationFrame(update);
    };
    const onScroll = () => { if (st && st.active && !raf) raf = requestAnimationFrame(update); };
    const onUp = (e) => {
      if (!st || e.button !== 2) return;
      const cur = st;
      if (cur.active) {
        suppressCtxUntil = Date.now() + 400; // Windows / macOS: contextmenu comes after the release
        finish(true);
        return;
      }
      finish(false);
      // Plain right-click whose menu was held back at the press (Linux): open it now.
      if (cur.ctx && cur.ctx.target && cur.ctx.target.isConnected) {
        replaying = true;
        try {
          cur.ctx.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, button: 2, buttons: 0, clientX: cur.ctx.x, clientY: cur.ctx.y, screenX: cur.ctx.sx, screenY: cur.ctx.sy, ctrlKey: cur.ctx.ctrl, shiftKey: cur.ctx.shift, altKey: cur.ctx.alt, metaKey: cur.ctx.meta }));
        } finally { replaying = false; }
      }
    };
    const onCtx = (e) => {
      if (replaying) return;
      if (Date.now() < suppressCtxUntil) { e.preventDefault(); e.stopPropagation(); suppressCtxUntil = 0; return; }
      if (st && !st.ctx) {
        // Pressed, not released yet (Linux): decide on release.
        st.ctx = { target: e.target, x: e.clientX, y: e.clientY, sx: e.screenX, sy: e.screenY, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey, meta: e.metaKey };
        e.preventDefault(); e.stopPropagation();
      }
    };
    const onKey = (e) => { if (e.key === "Escape" && st) finish(false); };
    const onBlur = () => { if (st) finish(false); };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("contextmenu", onCtx, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("contextmenu", onCtx, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("blur", onBlur);
      finish(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFlat]);
  // Toggle an entry (file tile or pile container) in/out of the selection —
  // desktop Ctrl+click lands here. The mobile two-finger tap uses shiftSelectTo.
  const toggleSelection = (entry) => {
    const k = entry.key;
    const isPile = entry.kind === "pile";
    const cellKeys = isPile ? entry.members.map((m) => rowKey(m)) : [k];
    setSelKeys((prev) => {
      const next = new Set(prev);
      // First Ctrl+click after a lone primary selection (e.g. restored from
      // ?s= on reload, where selKeys starts empty): carry the primary file
      // into the multi-set so it isn't dropped — standard OS behaviour.
      // Only real file rows qualify (never folder/playlist keys).
      if (!next.size && selKey && !cellKeys.includes(selKey)) {
        const it = filtered.find((x) => !x.dir && rowKey(x) === selKey);
        if (it) next.add(selKey);
      }
      for (const ck of cellKeys) { if (next.has(ck)) next.delete(ck); else next.add(ck); }
      return next;
    });
    setAnchorKey(cellKeys[0]);
    // Atomic URL write (plan 019): the conditional spread below lands in
    // the same ?s= navigation instead of racing it a tick later.
    const wantCtrlSpread = (isPile && !spreadStackId && !pilesLocked) ? entry.stackId : (spreadStackId || null);
    if (isPile && !spreadStackId && !pilesLocked) { capturePileRect(entry.stackId); setSpreadStackId(entry.stackId); }
    setSelectedKeyAndSpread(cellKeys[0], wantCtrlSpread);
  };
  // Two-finger tap on a tile extends the selection like desktop Shift+click:
  // range-select from the anchor (or last selection, or the tapped tile when
  // nothing was selected) to the tapped tile; the anchor stays at its start.
  const shiftSelectTo = (entry) => {
    const k = entry.key;
    const isPile = entry.kind === "pile";
    const cellKeys = isPile ? entry.members.map((m) => rowKey(m)) : [k];
    let fromKey = anchorKey && selKeys.has(anchorKey) ? anchorKey : (selKey || "");
    if (!fromKey) fromKey = cellKeys[0];
    const fromIdx = gridKeys.indexOf(fromKey);
    const toIdx = gridKeys.indexOf(k);
    const lo = Math.min(fromIdx !== -1 ? fromIdx : toIdx, toIdx);
    const hi = Math.max(fromIdx !== -1 ? fromIdx : toIdx, toIdx);
    const range = new Set();
    for (let i = lo; i <= hi; i++) {
      const ve = gridVisible[i];
      if (!ve) continue;
      if (ve.kind === "pile") { for (const mk of ve.members.map((m) => rowKey(m))) range.add(mk); }
      else range.add(ve.key);
    }
    setSelKeys(range);
    setAnchorKey(fromKey);
    setSelectedKey(cellKeys[0]);
  };
  // Grid click handler: Shift/Ctrl-aware multi-select (replaces tapItem for grid tiles).
  const gridClickHandler = (entry, e) => {
    if (!isGrid) { tapItem(entry.kind === "file" ? entry.it : entry.members[0]); return; }
    const k = entry.key;
    const isPile = entry.kind === "pile";
    const cellKeys = isPile ? entry.members.map((m) => rowKey(m)) : [k];
    const shift = e?.shiftKey;
    const ctrl = e?.ctrlKey || e?.metaKey;
    // Coarse pointer (mobile): single tap selects, double-tap opens.
    // Multi-select mode (033): taps toggle instead of replacing, and piles
    // never spread/collapse — same as the desktop multi branch below.
    if (isCoarsePointer()) {
      if (multiSelect) {
        if (!isPile && isDoubleTap(k)) { openViewer(entry.it); return; }
        if (!isPile) { toggleSelection(entry); return; }
        const cur = selKeys.size ? selKeys : selKey ? new Set([selKey]) : new Set();
        if (cellKeys.every((ck) => cur.has(ck))) {
          setSelKeys((prev) => { const next = new Set(prev); for (const ck of cellKeys) next.delete(ck); return next; });
        } else {
          setSelKeys((prev) => { const next = new Set(prev.size ? prev : (selKey ? [selKey] : [])); for (const ck of cellKeys) next.add(ck); return next; });
        }
        setAnchorKey(cellKeys[0]);
        setSelectedKey(cellKeys[0]);
        return;
      }
      if (isPile) {
        const ks = pilesLocked ? cellKeys : [cellKeys[0]];
        if (!pilesLocked) { capturePileRect(entry.stackId); setSpreadStackId(entry.stackId); }
        setSelKeys(new Set(ks));
        setAnchorKey(ks[0]);
        // Atomic URL write (plan 019). Locked mode changes no spread.
        setSelectedKeyAndSpread(ks[0], pilesLocked ? spreadStackId : entry.stackId);
      } else {
        if (isDoubleTap(k)) { openViewer(entry.it); return; }
        setSelKeys(new Set([k])); setAnchorKey(k); setSelectedKey(k);
      }
      return;
    }
    if (shift) {
      // Range select from anchor to clicked in gridVisible order
      const fromKey = anchorKey || selKey;
      const fromIdx = gridKeys.indexOf(fromKey);
      const toIdx = gridKeys.indexOf(k);
      const lo = Math.min(fromIdx !== -1 ? fromIdx : toIdx, toIdx);
      const hi = Math.max(fromIdx !== -1 ? fromIdx : toIdx, toIdx);
      const range = new Set();
      for (let i = lo; i <= hi; i++) {
        const ve = gridVisible[i];
        if (!ve) continue;
        if (ve.kind === "pile") { for (const mk of ve.members.map((m) => rowKey(m))) range.add(mk); }
        else range.add(ve.key);
      }
      setSelKeys(range);
      setSelectedKey(cellKeys[0]);
      return;
    }
    if (ctrl) {
      // Toggle clicked in/out of selection (shared with the mobile two-finger
      // tap via toggleSelection).
      toggleSelection(entry);
      return;
    }
    // Plain click
    if (multiSelect) {
      // Multi mode (033): toggle the cell in/out of the selection, never
      // spread or collapse piles.
      if (!isPile) { toggleSelection(entry); return; }
      const cur = selKeys.size ? selKeys : selKey ? new Set([selKey]) : new Set();
      if (cellKeys.every((ck) => cur.has(ck))) {
        setSelKeys((prev) => { const next = new Set(prev); for (const ck of cellKeys) next.delete(ck); return next; });
      } else {
        setSelKeys((prev) => { const next = new Set(prev.size ? prev : (selKey ? [selKey] : [])); for (const ck of cellKeys) next.add(ck); return next; });
      }
      setAnchorKey(cellKeys[0]);
      setSelectedKey(cellKeys[0]);
      return;
    }
    if (isPile && !spreadStackId) {
      if (pilesLocked) {
        // Locked: select the whole stack without opening it.
        setSelKeys(new Set(cellKeys));
        setAnchorKey(cellKeys[0]);
        setSelectedKey(cellKeys[0]);
        return;
      }
      // Click on a pile: spread it, select the first member only
      capturePileRect(entry.stackId);
      setSpreadStackId(entry.stackId);
      setSelKeys(new Set([cellKeys[0]]));
      setAnchorKey(cellKeys[0]);
      // Atomic URL write (plan 019).
      setSelectedKeyAndSpread(cellKeys[0], entry.stackId);
      return;
    }
    // Collapse any spread stack when clicking outside it (clicking a
    // member of the open pile keeps it open).
    if (spreadStackId && !isSpreadMember(k)) closeSpread();
    // Clicking the already-selected single item deselects it (single
    // selection only). Deselecting a member of the open pile closes it.
    if ((selKeys.size === 1 && selKeys.has(k)) || (!selKeys.size && selKey === k)) {
      if (spreadStackId && isSpreadMember(k)) closeSpread();
      setSelKeys(new Set());
      setAnchorKey(null);
      // Atomic URL write (plan 019): a spread collapse (above or inside this
      // branch) always ends with spread state null — drop ?spread= together
      // with ?s= so the deferred sync can't clobber the deselect.
      setSelectedKeyAndSpread("", null);
      return;
    }
    setSelKeys(new Set([k]));
    setAnchorKey(k);
    // Atomic URL write (plan 019): keep ?spread= only when k stays a member
    // of the open pile, matching the closeSpread() call above.
    setSelectedKeyAndSpread(k, (spreadStackId && isSpreadMember(k)) ? spreadStackId : null);
  };
  const gridClickRef = useRef(gridClickHandler);
  gridClickRef.current = gridClickHandler;
  // Multi-delete state (batch delete with confirm) — see declaration above.
  const confirmMultiDelete = async () => {
    const targets = multiDeleteTarget;
    setMultiDeleteTarget(null);
    if (!targets || !targets.length) return;
    const deletedKeys = targets.map((t) => rowKey(t));
    const deletedSet = new Set(deletedKeys);
    const idxs = deletedKeys.map((k) => filtered.findIndex((x) => rowKey(x) === k)).filter((i) => i !== -1).sort((a, b) => a - b);
    let nextKey = null;
    if (idxs.length) {
      const max = idxs[idxs.length - 1];
      for (let i = max + 1; i < filtered.length; i++) { const rk = rowKey(filtered[i]); if (!deletedSet.has(rk)) { nextKey = rk; break; } }
      if (!nextKey) { const min = idxs[0]; for (let i = min - 1; i >= 0; i--) { const rk = rowKey(filtered[i]); if (!deletedSet.has(rk)) { nextKey = rk; break; } } }
    }
    for (const it of targets) {
      try {
        const key = rowKey(it);
        const isPlItem = !!it._isPlaylistItem;
        const slash = key.lastIndexOf("/");
        let parent, base;
        if (isPlItem) { parent = slash === -1 ? "" : key.slice(0, slash); base = slash === -1 ? key : key.slice(slash + 1); }
        else { parent = slash === -1 ? folder : (folder ? `${folder}/${key.slice(0, slash)}` : key.slice(0, slash)); base = slash === -1 ? key : key.slice(slash + 1); }
        await fetch(`/api/media?folder=${encodeURIComponent(parent)}&name=${encodeURIComponent(base)}`, { method: "DELETE" });
      } catch {}
    }
    if (nextKey) {
      pendingSelectRef.current = nextKey;
      setSelKeys(new Set([nextKey]));
      setAnchorKey(nextKey);
      setSelectedKey(nextKey);
    } else {
      setSelKeys(new Set());
      setAnchorKey(null);
      if (deletedSet.has(selKey)) setSelectedKey("");
    }
    setItems((prev) => prev.filter((x) => { const rk = rowKey(x); return !deletedSet.has(rk) && !deletedSet.has(playlistKeyForMedia(folder, rk)); }));
    if (!nextKey && deletedSet.size) {
      // No neighbour: full reload to pick default selection
      refresh();
    }
  };
  // Pile rendering: regular member tiles cascaded in a single grid cell —
  // first tile full, each next tile tucked behind showing only its right
  // PEEK strip. Clicks/drops are handled at the pile container level.
  const renderPile = (entry) => {
    const { stackId, stackName, members, count, key } = entry;
    const PEEK = 10;
    const firstKey = rowKey(members[0]);
    const r0 = effRatioFor(members[0], firstKey);
    let memberW = Math.round(GRID_TARGET_H * r0);
    const max = Math.max(gridW - GRID_GAP * 2, 80);
    if (memberW > max) memberW = max;
    const inSel = selKeys.size ? members.some((m) => selKeys.has(rowKey(m))) : false;
    const stackColor = stackBorderColor(stackId);
    const pileOutline = inSel ? "4px solid #fff" : `3px solid ${stackColor}`;
    const shift = Math.max(memberW - PEEK, 0);
    // Custom manual order: the whole pile drags as one block. Dropping onto
    // another pile inserts before/after it (by half); dropping files onto a
    // pile still adds them to the stack (existing behavior).
    const isCustomReorder = sort === "custom" && !inPlaylistView && !filtersActive;
    const pileDropSide = (() => {
      if (!dropInfo || !isCustomReorder) return null;
      const mem = pileMemberKeys(stackId);
      if (!mem.includes(dropInfo.key)) return null;
      return dropInfo.side === "after" ? "right" : "left";
    })();
    return (
      <div
        key={key}
        data-testid="media-tile-pile"
        data-filename={stackId}
        data-selected={members.some((m) => selKey === rowKey(m))}
        onClick={(e) => gridClickHandler(entry, e)}
        onContextMenu={(e) => { if (e.ctrlKey) { e.preventDefault(); toggleSelection(entry); return; } openContextMenu(e, entry); }}
        onDoubleClick={(e) => {
          // Double-click pile: spread it, select the first member only
          // (locked mode: never opens).
          e.stopPropagation();
          if (stacksModeRef.current !== "locked") {
            capturePileRect(stackId);
            setSpreadStackId(stackId);
            setSelKeys(new Set([rowKey(members[0])]));
          }
        }}
        draggable={false}
        onDragStart={(e) => {
          if (isCoarsePointer()) return;
          const mem = pileMemberKeys(stackId);
          if (!mem.length) return;
          applyDragPicture(e, { count: mem.length, label: stackName || "stack" });
          // Folder drop targets move the whole pile (its stack travels along).
          // Own type, so dropping a pile on another pile never merges them.
          try { e.dataTransfer.setData("application/x-schlorp-move", JSON.stringify(mem)); } catch {}
          e.dataTransfer.effectAllowed = "move";
          if (!isCustomReorder) return;
          dragKeysRef.current = mem;
          dragKeyRef.current = null;
          e.dataTransfer.effectAllowed = "move";
          try { e.dataTransfer.setData("text/plain", mem[0]); } catch {}
        }}
        onDragEnd={() => { dragKeysRef.current = null; dragKeyRef.current = null; if (dropInfo) setDropInfo(null); }}
        onDragOver={(e) => { if (isOsFileDrag(e)) return; /* OS files bubble to the page upload drop */ e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move"; e.currentTarget.style.outline = "3px solid var(--accent)"; }}
        onDragLeave={(e) => { e.currentTarget.style.outline = pileOutline; }}
        onDrop={(e) => {
          if (isOsFileDrag(e)) return; // let the page-level handler upload them
          e.preventDefault(); e.stopPropagation();
          e.currentTarget.style.outline = pileOutline;
          // Files (one or a selected block) carry x-schlorp-stack and always
          // join the pile; only a dragged pile (no x-schlorp-stack) reorders.
          const isFileDrag = Array.from(e.dataTransfer.types || []).includes("application/x-schlorp-stack");
          if (!isFileDrag && dragKeysRef.current && dragKeysRef.current.length) {
            // Reorder: drop the dragged pile block before/after this pile.
            const r = e.currentTarget.getBoundingClientRect();
            const after = (e.clientX - r.left) > r.width / 2;
            const mem = pileMemberKeys(stackId);
            const edge = after ? mem[mem.length - 1] : mem[0];
            const dks = dragKeysRef.current;
            dragKeysRef.current = null; dragKeyRef.current = null; setDropInfo(null);
            if (edge) moveCustomKeys(dks, edge, after);
            return;
          }
          try {
            const data = JSON.parse(e.dataTransfer.getData("application/x-schlorp-stack") || "null");
            if (Array.isArray(data) && data.length && stackId) {
              // Dropped onto a pile: join it at the drop position (not just
              // append), leaving the open pile. Locked mode stays locked
              // (both helpers no-op there).
              detachIfOutsideSpread(data, null);
              const r = e.currentTarget.getBoundingClientRect();
              const join = planJoin({
                keys: data,
                stackId,
                pilesLocked,
                customReorder: isCustomReorder,
                x: e.clientX - r.left,
                width: r.width,
                membersOf: (sid) => pileMemberKeys(sid),
              });
              if (!join) return;
              if (join.move) moveCustomKeys(join.addKeys, join.move.target, join.move.after);
              addStackItems(stackId, join.addKeys, folder).then(() => refreshStacksAndAnnotate()).catch(() => {});
            }
          } catch {}
        }}
        title={isCustomReorder ? `${stackName} — ${count} files — drag to reorder` : `${stackName} — ${count} files`}
        style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "row", alignItems: "stretch", width: memberW + PEEK * (members.length - 1), height: GRID_TARGET_H, flex: "0 0 auto", cursor: isCustomReorder ? "grab" : "pointer", borderRadius: 10, outline: pileOutline, userSelect: "none", WebkitUserSelect: "none", touchAction: "manipulation" }}
      >
        {pileDropSide && (
          <div style={{ position: "absolute", top: 0, bottom: 0, [pileDropSide]: -3, width: 4, borderRadius: 2, background: "var(--accent)", zIndex: 10, pointerEvents: "none" }} />
        )}
        {/* Only the top card is a real tile; the cards behind it show just a
            PEEK-wide edge, so they are plain blocks — no <img>, no thumbnail
            requests, no tile machinery for files nobody can see. */}
        {members.map((m, i) => (
          <div key={rowKey(m)} style={{ marginLeft: i === 0 ? 0 : -shift, zIndex: members.length - i, pointerEvents: "none", flex: "0 0 auto" }}>
            {i === 0 ? renderTile(m, i, memberW, GRID_TARGET_H) : (
              <div data-testid="media-pile-edge" data-filename={rowKey(m)} style={{ width: memberW, height: GRID_TARGET_H, borderRadius: 10, background: "var(--surface-2)", boxShadow: "inset -1px 0 0 rgba(255,255,255,.08), -2px 0 4px rgba(0,0,0,.35)" }} />
            )}
          </div>
        ))}
        {/* Drag source (see DRAG_LAYER_STYLE): above the members, so Chrome never paints their photos for a drag. */}
        {!isCoarsePointer() && !inPlaylistView && <span data-testid="media-drag-layer" draggable="true" aria-hidden="true" style={{ ...DRAG_LAYER_STYLE, zIndex: members.length + 1 }} />}
      </div>
    );
  };

  // --- Context menu (grid only) ---
  const [ctxMenu, setCtxMenu] = useState(null); // { x, y, entry }
  const [ctxMenuStackId, setCtxMenuStackId] = useState(null);
  // --- Move files dialog (plan 026): { files: string[] } rowKeys snapshot, null = closed
  const [moveCtx, setMoveCtx] = useState(null);
  useEffect(() => { setMoveCtx(null); }, [folder]);
  useEffect(() => { if (ctxMenu) setMoveCtx(null); }, [ctxMenu]);
  const ctxRef = useRef(null);
  const openContextMenu = (e, entry) => {
    e.preventDefault();
    e.stopPropagation();
    let sid = null;
    if (entry.kind === "pile") sid = entry.stackId;
    else if (entry.kind === "file") {
      const stacks = entry.it && entry.it.stacks;
      if (Array.isArray(stacks) && stacks.length) sid = stacks[0].id;
    }
    // Right-click selection (plan 033): single mode moves the selection to
    // the current cell only (a pile selects its members, staying collapsed)
    // — unless the cell is already selected (e.g. after shift+click), in
    // which case the selection is kept; multi mode never touches it.
    if (!multiSelect) {
      const cur = selKeys.size ? selKeys : selKey ? new Set([selKey]) : new Set();
      if (entry.kind === "pile" && Array.isArray(entry.members) && entry.members.length) {
        const keys = entry.members.map((m) => rowKey(m));
        if (!keys.every((k) => cur.has(k))) {
          setSelKeys(new Set(keys));
          setAnchorKey(keys[0]);
          setSelectedKey(keys[0]);
        }
      } else if (entry.kind === "file" && entry.key) {
        if (!cur.has(entry.key)) {
          setSelKeys(new Set([entry.key]));
          setAnchorKey(entry.key);
          setSelectedKey(entry.key);
        }
      }
    }
    setCtxMenu({ x: e.clientX, y: e.clientY, entry });
    setCtxMenuStackId(sid);
  };
  // Close context menu on outside click / escape
  useEffect(() => {
    if (!ctxMenu) return;
    const onDoc = (e) => {
      if (e.target && e.target.closest && e.target.closest('[data-testid="media-context-menu"]')) return;
      setCtxMenu(null);
    };
    const onKey = (e) => { if (e.key === "Escape") setCtxMenu(null); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [ctxMenu]);
  // Selected keys in grid (files only)
  const selectedKeysForStack = useMemo(() => {
    const s = new Set();
    if (selKeys.size) for (const k of selKeys) s.add(k);
    else if (selKey) s.add(selKey);
    return s;
  }, [selKeys, selKey]);
  // What a playlist action on this file applies to: the file itself, or the
  // whole multi-selection when the file is part of one.
  const playlistKeysFor = (it) => {
    const pk = playlistKey(it);
    if (it && selectedKeysForStack.size > 1 && selectedKeysForStack.has(rowKey(it))) {
      const keys = filtered.filter((x) => !x.dir && !x._isPlaylist && selectedKeysForStack.has(rowKey(x))).map((x) => playlistKey(x)).filter(Boolean);
      if (keys.includes(pk)) return keys;
    }
    return [pk];
  };
  // Shift+G popup: which of the currently selected tiles are videos in the
  // current folder scope — the "Generate selected" target set.
  const thumbGenSelectedKeys = useMemo(() => {
    if (inPlaylistView) return [];
    const sel = new Set(selectedKeysForStack);
    return thumbGenVideos.filter((v) => sel.has(v.key)).map((v) => v.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thumbGenVideos, selectedKeysForStack, inPlaylistView]);
  // Live thumbnail lookup by row key. Tile `it` props can lag the listing
  // after in-place refreshes (e.g. a thumbgen run wrote a poster the fresh
  // listing already reports); resolving against current `items` keeps newly
  // generated posters visible without a page reload.
  const thumbByKey = useMemo(() => {
    const map = new Map();
    for (const it of items || []) {
      if (!it || it.dir) continue;
      map.set(rowKey(it), it.thumb || null);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, isFlat]);
  // Stack picker thumbnails (plan 021): resolve each stack's visually-first
  // member from the current grid order (`filtered`, not `s.items[0]`) so the
  // context-menu thumbnail matches the pile's front card. No memo needed —
  // recomputes only when the menu is open and filtered list changes.
  const stackMenuEntries = folderStacks.map((s) => {
    const itemsArr = Array.isArray(s.items) ? s.items : [];
    const membersSet = new Set(itemsArr);
    const orderedMembers = filtered.filter((x) => !x.dir && membersSet.has(String(rowKey(x)).split("/").pop()));
    const firstMember = orderedMembers[0];
    // Slideshow frames for the context-menu hover preview: member thumbs in
    // grid order (capped so huge stacks don't ship thousands of URLs).
    const thumbs = orderedMembers.slice(0, 12).map((m) => thrumb(m)).filter(Boolean);
    return {
      id: s.id,
      name: s.name,
      count: s.count ?? itemsArr.length,
      thumb: firstMember ? thrumb(firstMember) : null,
      thumbs,
    };
  });
  const promptStackPropsFor = (id) => {
    const st = folderStacks.find((s) => s.id === id);
    return { title: "Rename stack", message: "", defaultValue: st ? st.name : "", placeholder: "Stack name" };
  };
  // After stack mutations, refresh stacks + patch `it.stacks` annotations
  // in place. A full media reload would wipe thumbnail state (ratios,
  // loaded flags) and force ~1000 images to refetch with spinners.
  // Stacks left with a lone file are dissolved server-side; a spread pile
  // whose stack vanished collapses.
  const annotateItems = (stacks) => {
    const byBase = new Map();
    for (const s of stacks || []) {
      const scount = s.count ?? (Array.isArray(s.items) ? s.items.length : 0);
      for (const b of (s.items || [])) {
        if (!byBase.has(b)) byBase.set(b, []);
        byBase.get(b).push({ id: s.id, name: s.name, count: scount });
      }
    }
    setItems((prev) => prev.map((it) => {
      if (it.dir) return it;
      const base = String(isFlat ? (it.rel || it.name) : it.name).split("/").pop();
      const mine = byBase.get(base) || [];
      if (!mine.length && !it.stacks) return it;
      const next = { ...it };
      if (mine.length) next.stacks = mine;
      else delete next.stacks;
      return next;
    }));
  };
  const refreshStacksAndAnnotate = async () => {
    const stacks = await refreshStacks(folder);
    if (!Array.isArray(stacks)) { refresh(); return; }
    if (spreadStackIdRef.current && !stacks.some((s) => s.id === spreadStackIdRef.current)) setSpreadStackId(null);
    annotateItems(stacks);
  };
  // A member dragged out of the open (spread) pile leaves the stack.
  // Dropping inside the open pile (infoKey is a fellow member) keeps it.
  // Locked mode keeps stacks locked: no detach via drag.
  const detachIfOutsideSpread = (keys, infoKey) => {
    const plans = planDetach({
      keys,
      infoKey,
      pilesLocked,
      spreadStackId,
      stacksMode,
      stackOf: (k) => {
        const it = filtered.find((x) => rowKey(x) === k);
        return it && Array.isArray(it.stacks) && it.stacks[0] ? it.stacks[0].id : null;
      },
      membersOf: (sid) => pileMemberKeys(sid),
    });
    for (const p of plans) {
      removeStackItems(p.stackId, p.keys, folder).then(() => refreshStacksAndAnnotate()).catch(() => {});
    }
  };
  // Which stack absorbs an outsider dropped at `infoKey`'s slot: the spread
  // pile, or in open-all mode the stack that owns the target member. Locked
  // mode never joins.
  const joinStackForDrop = (infoKey) => {
    if (pilesLocked) return null;
    if (spreadStackId) return spreadStackId;
    if (stacksMode === "open" && infoKey) {
      const it = filtered.find((x) => rowKey(x) === infoKey);
      return it && Array.isArray(it.stacks) && it.stacks[0] ? it.stacks[0].id : null;
    }
    return null;
  };
  const handleStackPromptConfirm = async (v) => {
    const id = String(promptState.id || "").replace(/^stack:/, "");
    setPromptState({ open: false, id: null, value: "" });
    try {
      await renameStack(id, v, folder);
      await refreshStacksAndAnnotate();
    } catch (e) {
      setAlertState({ open: true, title: "Stack error", message: e.message || String(e) });
    }
  };
  // Stacks need no name: create immediately with the first unused "Stack N".
  const stackSelectionNow = async () => {
    const items = [...selectedKeysForStack];
    if (items.length < 2) return;
    const used = new Set(folderStacks.map((s) => String(s.name || "").toLowerCase()));
    let n = 1;
    while (used.has(`stack ${n}`)) n++;
    try {
      await createStack({ name: `Stack ${n}`, folder, items });
      await refreshStacksAndAnnotate();
    } catch (e) {
      setAlertState({ open: true, title: "Stack error", message: e.message || String(e) });
    }
  };
  const confirmStackDelete = (id) => {
    setConfirmState({ open: true, id: `stack:${id}`, name: folderStacks.find((s) => s.id === id)?.name || "" });
  };
  const handleStackDeleteConfirm = async () => {
    const id = String(confirmState.id || "").replace(/^stack:/, "");
    setConfirmState({ open: false, id: null, name: "" });
    try {
      await deleteStack(id, folder);
      await refreshStacksAndAnnotate();
      if (spreadStackId === id) setSpreadStackId(null);
    } catch (e) {
      setAlertState({ open: true, title: "Delete failed", message: e.message || String(e) });
    }
  };
  const handleRemoveFromStack = async (stackId, keys) => {
    try {
      // Custom-sort grid: place the removed file(s) right after the pile slot
      // so the tile shows up next to the stack it left. moveKeys targets the
      // pile's front member (remaining[0] once the removed keys are gone), so
      // the tile lands exactly one slot after the pile cell. Filters off --
      // same guard as the drag-drop reorder path (filtered would prune the
      // saved order).
      if (sort === "custom" && !inPlaylistView && !filtersActive && Array.isArray(keys) && keys.length) {
        const members = pileMemberKeys(stackId);
        const removed = keys.filter((k) => members.includes(k));
        const remaining = members.filter((k) => !removed.includes(k));
        const anchor = remaining.length ? remaining[0] : members[0];
        if (anchor && removed.length) {
          const vis = filtered.filter((it) => !it.dir).map((it) => rowKey(it));
          const next = moveKeys(vis, removed, anchor, true);
          if (next) saveCustomOrder(next);
        }
      }
      // Server dissolves stacks left with a lone file; sync clears dead spread.
      await removeStackItems(stackId, keys, folder);
      await refreshStacksAndAnnotate();
      setSelKeys(new Set());
    } catch (e) {
      setAlertState({ open: true, title: "Remove failed", message: e.message || String(e) });
    }
  };

  // --- Touch gestures (plan 022, mobile only) ---
  // Tap = select only (existing coarse-tap behavior, untouched).
  // Long-press (~500ms, stationary) = context menu at the press point
  // (synthesized for iOS, unified with Android's native one).
  // Two-finger touch = single-item reorder drag (no arm timer — two fingers
  // are unambiguous against scroll/tap/open).
  // All handlers are native ({passive:false} where preventDefault is needed)
  // because React registers touch handlers passively at the root.
  const gridFilesRef = useRef(null);
  const touchCtlRef = useRef({ mode: "idle" }); // idle | pending | drag
  const touchTimersRef = useRef({ hold: 0, suppressUntil: 0 });
  const TOUCH_HOLD_MS = 500;
  const TOUCH_SLOP_PX = 10;
  const dropInfoRef = useRef(null);
  dropInfoRef.current = dropInfo;
  const touchGate = isGrid && !inPlaylistView && sort === "custom" && !filtersActive;
  const touchGateRef = useRef(touchGate);
  touchGateRef.current = touchGate;
  // Fresh closures for the native listeners (attached once per gate value).
  const touchLiveRef = useRef({});
  touchLiveRef.current = {
    filtered, spreadStackId, pilesLocked, folder, rowKey,
    nearestDropInfo, sameDropInfo, moveCustomKey, detachIfOutsideSpread,
    addStackItems, refreshStacksAndAnnotate, pileMemberKeys, openContextMenu,
    setDropInfo, toggleSelection, shiftSelectTo,
    joinStackForDrop,
  };
  const touchTileFromTarget = (target) => {
    if (!target || !target.closest) return null;
    const el = target.closest('[data-testid="media-tile-file"], [data-testid="media-tile-pile"], [data-testid="media-tile-folder"]');
    if (!el) return null;
    const tid = el.getAttribute("data-testid");
    if (tid === "media-tile-folder") return { folder: true };
    return { el, key: el.getAttribute("data-filename"), pile: tid === "media-tile-pile" };
  };
  const touchSel = (key) => {
    try {
      return `[data-filename="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(key) : key}"]`;
    } catch {
      return '[data-filename]';
    }
  };
  useEffect(() => {
    if (!touchGate) return undefined;
    const grid = gridFilesRef.current;
    if (!grid) return undefined;
    const ctl = touchCtlRef.current;
    const timers = touchTimersRef.current;
    let rafId = 0;
    const clearHold = () => { if (timers.hold) { clearTimeout(timers.hold); timers.hold = 0; } };
    const vibrate = () => { try { if (navigator.vibrate) navigator.vibrate(20); } catch { /* no haptics */ } };
    const clearGhost = () => {
      if (ctl.el) {
        try { ctl.el.style.transform = ""; ctl.el.style.boxShadow = ""; ctl.el.style.position = ""; ctl.el.style.zIndex = ""; } catch { /* detached */ }
        ctl.el = null;
      }
    };
    // Long-press fired: open the existing context menu at the press point.
    const fireHold = () => {
      timers.hold = 0;
      if (ctl.mode !== "pending" || !ctl.pending) return;
      const p = ctl.pending;
      ctl.mode = "idle";
      ctl.pending = null;
      const L = touchLiveRef.current;
      let entry = null;
      if (p.pile) {
        // Resolve the full pile entry (with members): the collapsed pile's
        // context menu (incl. "Move stack & files") needs members to enable.
        const ve = gridVisibleRef.current.find((e) => e.kind === "pile" && e.stackId === p.key);
        if (ve && Array.isArray(ve.members) && ve.members.length) {
          entry = ve;
        } else {
          const keys = L.pileMemberKeys ? L.pileMemberKeys(p.key) : [];
          const members = (L.filtered || []).filter((x) => !x.dir && keys.includes(L.rowKey(x)));
          entry = { kind: "pile", stackId: p.key, stackName: p.key, members, count: members.length, key: `stack:${p.key}` };
        }
      } else {
        const it = (L.filtered || []).find((x) => !x.dir && L.rowKey(x) === p.key);
        if (!it) return;
        entry = { kind: "file", it, key: p.key };
      }
      vibrate();
      L.openContextMenu({ clientX: p.sx, clientY: p.sy, preventDefault() {}, stopPropagation() {} }, entry);
      // Swallow the release click (desktop right-click changes no selection)
      // and any late native contextmenu from Android.
      timers.suppressUntil = Date.now() + 600;
    };
    const onTouchStart = (e) => {
      if (!touchGateRef.current) return;
      if (e.touches.length === 1 && ctl.mode === "idle") {
        const hit = touchTileFromTarget(e.target);
        if (!hit || hit.folder) return; // empty area / folder chips: untouched
        const t = e.touches[0];
        ctl.mode = "pending";
        ctl.pending = { id: t.identifier, key: hit.key, pile: !!hit.pile, sx: t.clientX, sy: t.clientY };
        clearHold();
        timers.hold = setTimeout(fireHold, TOUCH_HOLD_MS);
        return;
      }
      if (e.touches.length === 2 && ctl.mode === "pending" && ctl.pending) {
        // Second finger: files engage the two-finger reorder drag; piles
        // never drag (plan 022). The sequence stays grabbed (preventDefault)
        // so pinch/pan can't start, but its outcome is decided by motion: a
        // static two-finger release is a TAP that toggles selection (plan
        // 024). Ghost + vibrate apply only once the midpoint actually moves.
        clearHold();
        const p = ctl.pending;
        ctl.pending = null;
        const list = [...e.touches];
        const first = list.find((t) => t.identifier === p.id) || list[0];
        const second = list.find((t) => t.identifier !== p.id) || list[1] || list[0];
        ctl.mode = "drag";
        ctl.drag = {
          key: p.key,
          pile: !!p.pile,
          allowDrag: !p.pile,
          moved: false,
          ids: [p.id, second.identifier],
          sx: (first.clientX + second.clientX) / 2,
          sy: (first.clientY + second.clientY) / 2,
          mx: (first.clientX + second.clientX) / 2,
          my: (first.clientY + second.clientY) / 2,
        };
        try { e.preventDefault(); } catch { /* passive fallback */ }
        ctl.el = grid.querySelector(touchSel(p.key));
      }
    };
    const onTouchMove = (e) => {
      if (!touchGateRef.current) return;
      if (ctl.mode === "pending" && ctl.pending) {
        const t = [...e.touches].find((x) => x.identifier === ctl.pending.id);
        if (!t) return;
        if (Math.hypot(t.clientX - ctl.pending.sx, t.clientY - ctl.pending.sy) > TOUCH_SLOP_PX) {
          clearHold();
          ctl.mode = "idle";
          ctl.pending = null; // it was a scroll
        }
        return;
      }
      if (ctl.mode === "drag" && ctl.drag) {
        try { e.preventDefault(); } catch { /* passive fallback */ }
        const L = touchLiveRef.current;
        const a = [...e.touches].find((x) => x.identifier === ctl.drag.ids[0]);
        const b = [...e.touches].find((x) => x.identifier === ctl.drag.ids[1]);
        if (!a || !b) return;
        const mx = (a.clientX + b.clientX) / 2;
        const my = (a.clientY + b.clientY) / 2;
        ctl.drag.mx = mx;
        ctl.drag.my = my;
        if (!ctl.drag.moved) {
          // Two-finger tap phase: while the midpoint stays within slop both
          // outcomes (tap => toggle selection, moved => reorder drag) remain
          // reachable — no ghost, no haptic yet.
          if (Math.hypot(mx - ctl.drag.sx, my - ctl.drag.sy) <= TOUCH_SLOP_PX) return;
          ctl.drag.moved = true;
          if (!ctl.drag.allowDrag) {
            // Moved two-finger over a pile: piles never drag — cancel.
            ctl.mode = "idle";
            ctl.drag = null;
            clearGhost();
            return;
          }
          // Drag engaged on motion: lift the tile + haptic tick. The tile
          // must also paint ABOVE the tiles that come later in the DOM
          // (position:relative raises it out of static flow, and a high
          // z-index lets it overlap them while translating).
          if (ctl.el) {
            try {
              ctl.el.style.position = "relative";
              ctl.el.style.zIndex = 500;
              ctl.el.style.transform = "scale(1.05)";
              ctl.el.style.boxShadow = "0 12px 32px rgba(0,0,0,.45)";
            } catch { /* detached */ }
          }
          vibrate();
        }
        if (ctl.drag.allowDrag) {
          if (ctl.el) {
            try { ctl.el.style.transform = `translate(${mx - ctl.drag.sx}px, ${my - ctl.drag.sy}px) scale(1.05)`; } catch { /* detached */ }
          }
          if (my < 70) window.scrollBy(0, -14);
          else if (my > window.innerHeight - 70) window.scrollBy(0, 14);
          if (rafId) return;
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            if (ctl.mode !== "drag" || !ctl.drag) return;
            const info = L.nearestDropInfo(grid, ctl.drag.mx, ctl.drag.my, ctl.drag.key);
            if (!L.sameDropInfo(dropInfoRef.current, info)) L.setDropInfo(info);
          });
        }
      }
    };
    const tapEntryFor = (d) => {
      const L = touchLiveRef.current;
      if (d.pile) {
        const ve = gridVisibleRef.current.find((e) => e.kind === "pile" && e.stackId === d.key);
        if (ve && ve.members && ve.members.length) return ve;
        return null;
      }
      const it = (L.filtered || []).find((x) => !x.dir && L.rowKey(x) === d.key);
      return it ? { kind: "file", it, key: d.key } : null;
    };
    // Desktop single-file commit block, driven by the release point. A
    // two-finger release with no motion is a TAP (plan 024): range-select from
    // the anchor to the tile under the fingers (desktop Shift+click parity)
    // instead of moving it.
    const finishDrag = () => {
      const L = touchLiveRef.current;
      const d = ctl.drag;
      ctl.drag = null;
      ctl.mode = "idle";
      clearGhost();
      const info = (d && d.moved && d.allowDrag) ? L.nearestDropInfo(grid, d.mx, d.my, d.key) : null;
      L.setDropInfo(null);
      timers.suppressUntil = Date.now() + 600;
      if (!d) return;
      if (!d.moved) {
        const entry = tapEntryFor(d);
        if (entry) L.shiftSelectTo(entry);
        return;
      }
      if (!d.allowDrag) return;
      if (info && info.key !== d.key) {
        L.detachIfOutsideSpread([d.key], info.key);
        const joinId = L.joinStackForDrop(info.key);
        if (joinId) {
          const mem = L.pileMemberKeys(joinId);
          if (mem.includes(info.key) && !mem.includes(d.key)) {
            L.addStackItems(joinId, [d.key], L.folder).then(() => L.refreshStacksAndAnnotate()).catch(() => {});
          }
        }
        L.moveCustomKey(d.key, info.key, info.side === "after");
      }
    };
    const onTouchEnd = (e) => {
      if (!touchGateRef.current) return;
      if (ctl.mode === "pending" && ctl.pending) {
        const gone = ![...e.touches].some((t) => t.identifier === ctl.pending.id);
        if (gone) { clearHold(); ctl.mode = "idle"; ctl.pending = null; } // plain tap; click runs
        return;
      }
      if (ctl.mode === "drag" && ctl.drag) {
        const still = [...e.touches].map((t) => t.identifier);
        if (!still.includes(ctl.drag.ids[0]) || !still.includes(ctl.drag.ids[1])) finishDrag();
      }
    };
    // Swallow clicks synthesized right after a menu open or drag release
    // (they would otherwise reselect/open the tile).
    const onClickCapture = (e) => {
      if (Date.now() < timers.suppressUntil) { e.preventDefault(); e.stopPropagation(); }
    };
    // During (or just after) a touch gesture, kill the native context menu;
    // otherwise pass through so desktop right-click keeps working.
    const onContextMenu = (e) => {
      if (ctl.mode !== "idle" || Date.now() < timers.suppressUntil) { e.preventDefault(); e.stopPropagation(); }
    };
    grid.addEventListener("touchstart", onTouchStart, { passive: false });
    grid.addEventListener("touchmove", onTouchMove, { passive: false });
    grid.addEventListener("touchend", onTouchEnd, { passive: true });
    grid.addEventListener("touchcancel", onTouchEnd, { passive: true });
    grid.addEventListener("contextmenu", onContextMenu);
    grid.addEventListener("click", onClickCapture, true);
    return () => {
      clearHold();
      if (rafId) cancelAnimationFrame(rafId);
      clearGhost();
      ctl.mode = "idle";
      ctl.pending = null;
      ctl.drag = null;
      grid.removeEventListener("touchstart", onTouchStart);
      grid.removeEventListener("touchmove", onTouchMove);
      grid.removeEventListener("touchend", onTouchEnd);
      grid.removeEventListener("touchcancel", onTouchEnd);
      grid.removeEventListener("contextmenu", onContextMenu);
      grid.removeEventListener("click", onClickCapture, true);
    };
    // Re-attach when the item count changes too: the grid container only
    // mounts once items exist, so a first load into an empty folder must
    // bind the listeners after the container appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touchGate, filtered.length]);

  // --- Two-finger tap range select OUTSIDE the drag gate (plan 024) ---
  // Passive listeners (never preventDefault): one-finger scroll and two-finger
  // pinch-zoom stay fully native. Two fingers down on a tile and up without
  // moving past slop = range-select from the anchor to the tapped tile
  // (desktop Shift+click parity). Runs only when the drag controller is off,
  // so no sequence is double-handled.
  const tapTwoRef = useRef({ mode: "idle", pending: null, ids: null, key: null, pile: false, sx: 0, sy: 0 });
  const tapGate = isGrid && !touchGate;
  const tapGateRef = useRef(tapGate);
  tapGateRef.current = tapGate;
  useEffect(() => {
    if (!tapGate) return undefined;
    const grid = gridFilesRef.current;
    if (!grid) return undefined;
    const two = tapTwoRef.current;
    const reset = () => {
      if (two.mode !== "idle") {
        two.mode = "idle";
        two.pending = null;
        two.ids = null;
        two.key = null;
      }
    };
    const onTouchStart = (e) => {
      if (!tapGateRef.current) return;
      if (two.mode === "two") return;
      if (e.touches.length === 1) {
        const hit = touchTileFromTarget(e.target);
        if (!hit || hit.folder) return;
        const t = e.touches[0];
        two.mode = "armed";
        two.pending = { id: t.identifier, key: hit.key, pile: !!hit.pile, sx: t.clientX, sy: t.clientY };
        return;
      }
      if (e.touches.length === 2) {
        const list = [...e.touches];
        const mx = (list[0].clientX + list[1].clientX) / 2;
        const my = (list[0].clientY + list[1].clientY) / 2;
        let key = two.mode === "armed" && two.pending ? two.pending.key : null;
        let pile = two.mode === "armed" && two.pending ? !!two.pending.pile : false;
        if (!key) {
          // First finger wasn't on a tile: midpoint hit-test fallback.
          const at = document.elementFromPoint(mx, my);
          const hit = at ? touchTileFromTarget(at) : null;
          if (!hit || hit.folder) { reset(); return; }
          key = hit.key;
          pile = !!hit.pile;
        }
        two.mode = "two";
        two.ids = list.map((t) => t.identifier);
        two.key = key;
        two.pile = pile;
        two.sx = mx;
        two.sy = my;
      }
    };
    const onTouchMove = (e) => {
      if (!tapGateRef.current || two.mode === "idle") return;
      if (two.mode === "armed" && two.pending) {
        const t = [...e.touches].find((x) => x.identifier === two.pending.id);
        if (!t) return;
        if (Math.hypot(t.clientX - two.pending.sx, t.clientY - two.pending.sy) > TOUCH_SLOP_PX) reset();
        return;
      }
      if (two.mode === "two" && two.ids) {
        const a = [...e.touches].find((x) => x.identifier === two.ids[0]);
        const b = [...e.touches].find((x) => x.identifier === two.ids[1]);
        if (!a || !b) return;
        const mx = (a.clientX + b.clientX) / 2;
        const my = (a.clientY + b.clientY) / 2;
        if (Math.hypot(mx - two.sx, my - two.sy) > TOUCH_SLOP_PX) reset();
      }
    };
    const onTouchEnd = (e) => {
      if (!tapGateRef.current) return;
      if (two.mode === "armed" && two.pending) {
        const gone = ![...e.touches].some((t) => t.identifier === two.pending.id);
        if (gone) reset(); // plain one-finger tap; click runs
        return;
      }
      if (two.mode !== "two" || !two.ids) return;
      const still = [...e.touches].map((t) => t.identifier);
      if (still.includes(two.ids[0]) || still.includes(two.ids[1])) return; // one finger still down
      const d = { key: two.key, pile: two.pile };
      reset();
      if (!d.key) return;
      const L = touchLiveRef.current;
      let entry = null;
      if (d.pile) {
        const ve = gridVisibleRef.current.find((e2) => e2.kind === "pile" && e2.stackId === d.key);
        if (!ve || !ve.members || !ve.members.length) return;
        entry = ve;
      } else {
        const it = (L.filtered || []).find((x) => !x.dir && L.rowKey(x) === d.key);
        if (!it) return;
        entry = { kind: "file", it, key: d.key };
      }
      try { if (navigator.vibrate) navigator.vibrate(20); } catch { /* no haptics */ }
      L.shiftSelectTo(entry);
    };
    const onTouchCancel = () => { if (tapGateRef.current) reset(); };
    grid.addEventListener("touchstart", onTouchStart, { passive: true });
    grid.addEventListener("touchmove", onTouchMove, { passive: true });
    grid.addEventListener("touchend", onTouchEnd, { passive: true });
    grid.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      reset();
      grid.removeEventListener("touchstart", onTouchStart);
      grid.removeEventListener("touchmove", onTouchMove);
      grid.removeEventListener("touchend", onTouchEnd);
      grid.removeEventListener("touchcancel", onTouchCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tapGate, filtered.length]);

  // --- Move files (plan 026): same target resolution as Delete, and an
  // empty selection means nothing to move. Collapsed piles move as a unit
  // via "Move stack" (stack file + members). Snapshot taken at menu click so
  // a selection change while the dialog is open never shifts the target set.
  const moveTargets = useMemo(() => {
    const keys = [...selectedKeysForStack];
    if (!keys.length && ctxMenu && ctxMenu.entry && ctxMenu.entry.kind === "file" && ctxMenu.entry.it) keys.push(rowKey(ctxMenu.entry.it));
    return keys.filter((k) => {
      const it = filtered.find((x) => rowKey(x) === k);
      return it && !it.dir && !it._isPlaylistItem;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKeysForStack, ctxMenu, filtered]);
  const canMove = !(ctxMenu && ctxMenu.entry && ctxMenu.entry.kind === "pile") && moveTargets.length > 0;
  // Piles move as a unit (stack file + members together). Right-clicking a
  // collapsed pile with nothing else selected offers "Move stack"; with
  // other files in the selection it offers "Move stack & files" and moves
  // everything (the pile as a unit via moveStackImpact, rest as files).
  const ctxPile = ctxMenu && ctxMenu.entry && ctxMenu.entry.kind === "pile" ? ctxMenu.entry : null;
  // Pile members may be missing when the menu entry was built without them
  // (mobile long-press). Fall back to the visible member keys so the move
  // target set and the enabled state stay correct.
  const ctxPileDirectKeys = ctxPile && Array.isArray(ctxPile.members) && ctxPile.members.length ? ctxPile.members.map((m) => rowKey(m)) : [];
  const ctxPileFallbackKeys = ctxPile ? pileMemberKeys(ctxPile.stackId) : [];
  const ctxPileMemberKeys = ctxPileDirectKeys.length ? ctxPileDirectKeys : ctxPileFallbackKeys;
  const canMoveStack = !!ctxPile && !isFlat && ctxPileMemberKeys.length > 0;
  const ctxPileExtras = ctxPile ? moveTargets.filter((k) => !ctxPileMemberKeys.includes(k)) : [];
  // Smart move menu: classify the file selection against this folder's
  // stacks (non-flat grid only — flat keeps plain "Move files").
  // stack  = selection is exactly one full stack · stackfiles = full
  // stack(s) plus other files · files = no full stack. The dialog +
  // moveStackImpact (from moveCtx.files) handle unit moves and the
  // partial-stack notice; this only picks the label.
  const moveMenuInfo = useMemo(() => {
    const keys = [...selectedKeysForStack];
    const none = { mode: "files", fullCount: 0, single: null };
    if (isFlat || inPlaylistView || !keys.length) return none;
    const sel = new Set(keys);
    let fullCount = 0;
    let covered = 0;
    let single = null;
    for (const s of folderStacks) {
      const itemsArr = Array.isArray(s.items) ? s.items : [];
      if (!itemsArr.length) continue;
      if (!itemsArr.every((n) => sel.has(n))) continue;
      fullCount++;
      covered += itemsArr.length;
      single = s;
    }
    if (!fullCount) return none;
    if (fullCount === 1 && covered === keys.length) return { mode: "stack", fullCount, single };
    return { mode: "stackfiles", fullCount, single: null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKeysForStack, folderStacks, filtered, isFlat, inPlaylistView]);
  const moveMenuMode = ctxPile ? (ctxPileExtras.length ? "stackfiles" : "stack") : moveMenuInfo.mode;
  const moveMenuLabel = moveMenuMode === "stack" ? "Move stack" : moveMenuMode === "stackfiles" ? "Move stack & files" : "Move files";
  const canMoveMenu = ctxPile ? (canMoveStack || ctxPileExtras.length > 0) : moveMenuMode === "stackfiles" ? moveMenuInfo.fullCount > 0 : canMove;
  const requestStackMove = async (stackId, target) => {
    const r = await fetch(`/api/stacks/${encodeURIComponent(stackId)}/move?folder=${encodeURIComponent(folder)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, target }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error((j && j.error) || "move failed");
    return j;
  };
  const moveNames = useMemo(
    () => (moveCtx ? moveCtx.files.map((k) => (isFlat ? k : String(k).split("/").pop())) : []),
    [moveCtx, isFlat]
  );
  // Stack impact of the pending file move (grid view): stacks whose members
  // ALL move travel with their files (the .schlorpstack moves too — no notice),
  // while partially-selected stacks lose members (notice in the dialog).
  // Mirrors splitStacksByCoverage() in scan-videos/media-move.js.
  const moveStackImpact = useMemo(() => {
    const empty = { partialCount: 0, partialStacks: [], fullStacks: [] };
    if (!moveCtx || moveCtx.stackId || !Array.isArray(moveCtx.files) || !moveCtx.files.length) return empty;
    const moveBases = new Set(moveCtx.files.map((k) => String(k).split("/").pop()));
    const moveBaseToKeys = new Map();
    for (const k of moveCtx.files) {
      const b = String(k).split("/").pop();
      if (!moveBaseToKeys.has(b)) moveBaseToKeys.set(b, []);
      moveBaseToKeys.get(b).push(k);
    }
    const partialBases = new Set();
    const partialNames = new Map();
    const fullStacks = [];
    for (const s of folderStacks || []) {
      const itemsArr = Array.isArray(s.items) ? s.items.map(String) : [];
      if (!itemsArr.length) continue;
      const moving = itemsArr.filter((x) => moveBases.has(x));
      if (!moving.length) continue;
      if (moving.length === itemsArr.length) {
        fullStacks.push({ id: s.id, name: s.name || s.id, files: moving.flatMap((b) => moveBaseToKeys.get(b) || []) });
      } else {
        for (const x of moving) partialBases.add(x);
        partialNames.set(s.id, s.name || s.id);
      }
    }
    // Flat view: stacked files from subfolders whose stacks aren't loaded
    // here count as partial (their full member list is unknown client-side;
    // the server still auto-moves truly-full stacks silently).
    if (isFlat) {
      const fullBases = new Set();
      for (const s of folderStacks || []) for (const x of (s.items || [])) fullBases.add(String(x));
      const covered = new Set([...partialBases, ...fullBases]);
      for (const k of moveCtx.files) {
        const base = String(k).split("/").pop();
        if (covered.has(base)) continue;
        const it = filtered.find((x) => !x.dir && rowKey(x) === k);
        if (it && Array.isArray(it.stacks) && it.stacks.length) partialBases.add(base);
      }
    }
    return { partialCount: partialBases.size, partialStacks: [...partialNames.values()], fullStacks };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveCtx, folderStacks, filtered, isFlat]);
  const handleMoveDone = async (j) => {
    setMoveCtx(null);
    setSelKeys(new Set());
    setAnchorKey(null);
    setSelectedKey("");
    refresh();
    try { await refreshStacksAndAnnotate(); } catch {}
    const failed = j && Array.isArray(j.results) ? j.results.filter((r) => !r.moved && !r.skipped) : [];
    const posterSkipped = [];
    for (const r of (j && Array.isArray(j.results) ? j.results : [])) {
      for (const p of (r.posters || [])) {
        if (!p.moved) posterSkipped.push(`${r.name} poster ${p.name}: ${p.error || "skipped"}`);
      }
    }
    if (!j || j.ok === false) {
      const first = failed[0];
      setAlertState({ open: true, title: "Move failed", message: (first && (first.error || first.name)) || "move failed" });
    } else if (failed.length) {
      setAlertState({ open: true, title: "Move partially completed", message: failed.map((r) => `${r.name}: ${r.error || "skipped"}`).join("\n") });
    } else if ((j.stacksSkipped || []).length || posterSkipped.length) {
      const lines = (j.stacksSkipped || []).map((s) => `stack "${s.name || s.id}": ${s.error || "stayed behind"}`);
      setAlertState({ open: true, title: (j.stacksSkipped || []).length ? "Moved, stack stayed behind" : "Moved, poster stayed behind", message: [...lines, ...posterSkipped].join("\n") });
    }
  };

  // Lock / unlock (plan 039). Keys go to the server media-relative.
  const mediaKeyOf = (it) => (it && it._isPlaylistItem ? String(it.rel || it.name) : folder ? `${folder}/${rowKey(it)}` : rowKey(it));
  const runLock = async (action, body) => {
    if (!(body.keys && body.keys.length) && !(body.dirs && body.dirs.length)) return;
    try {
      await tasks.startLock({ action, ...body });
    } catch (e) {
      setAlertState({ open: true, title: action === "lock" ? "Encryption failed" : "Decryption failed", message: e.message || String(e) });
    }
  };
  // Files a context-menu action applies to: the selection, plus a right-clicked
  // pile's members, falling back to the right-clicked file itself.
  const ctxFileItems = () => {
    const entry = ctxMenu && ctxMenu.entry;
    if (!entry) return [];
    let rks = [...selectedKeysForStack];
    if (entry.kind === "pile" && Array.isArray(entry.members)) rks = [...new Set([...rks, ...entry.members.map((m) => rowKey(m))])];
    if (!rks.length && entry.it) rks = [rowKey(entry.it)];
    const byKey = new Map();
    for (const x of filtered) if (x && !x.dir) byKey.set(rowKey(x), x);
    const its = rks.map((k) => byKey.get(k)).filter(Boolean);
    if (!its.length && entry.it && !entry.it.dir) its.push(entry.it);
    return its;
  };
  // Generate preview (poster) from the context menu — reuses the Shift+G
  // popup: selected videos regenerate immediately; empty space opens the
  // popup for the whole folder. Playlist views have no folder scope.
  const openThumbGenPopup = () => {
    // A run in progress keeps its state so the popup shows its progress.
    if (!thumbGenStateRef.current.busy) {
      setThumbGenResult(null);
      setThumbGenProgress(null);
      load(folder);
    }
    setThumbGenOpen(true);
  };
  const ctxPreview = (() => {
    if (!ctxMenu || !ctxMenu.entry || inPlaylistView) return null;
    const entry = ctxMenu.entry;
    if (entry.kind === "folder") return null;
    if (entry.kind === "file" && !entry.it) return { label: "Generate previews…", onGenerate: openThumbGenPopup };
    const videoKeys = new Set(thumbGenVideos.map((v) => v.key));
    const keys = ctxFileItems().map((x) => rowKey(x)).filter((k) => videoKeys.has(k));
    if (!keys.length) return null;
    return {
      label: keys.length > 1 ? `Generate preview (${keys.length} videos)` : "Generate preview",
      onGenerate: () => {
        if (!thumbGenStateRef.current.busy) runThumbGen("all", keys);
      },
    };
  })();
  // Download (save to disk) for the clicked/selected files — folders never.
  // Encrypted files arrive decrypted (server ?download=1 → attachment).
  const mediaUrlOf = (it) => (it && it._isPlaylistItem ? "/media/" + String(it.rel || it.name).split("/").filter(Boolean).map(encodeURIComponent).join("/") : toMediaUrl(folder, rowKey(it)));
  const ctxDownload = (() => {
    if (!ctxMenu || !ctxMenu.entry) return null;
    const entry = ctxMenu.entry;
    if (entry.kind === "folder" || (entry.kind === "file" && !entry.it)) return null;
    const its = ctxFileItems().filter((x) => x && !x.dir);
    if (!its.length) return null;
    return {
      label: its.length > 1 ? `Download ${its.length} files` : "Download",
      onDownload: () => {
        its.forEach((it, i) => {
          // Stagger so the browser accepts several downloads in a row.
          setTimeout(() => {
            const a = document.createElement("a");
            a.href = `${mediaUrlOf(it)}?download=1`;
            a.download = String(it.name || "").split("/").pop();
            a.rel = "noopener";
            document.body.appendChild(a);
            a.click();
            a.remove();
          }, i * 400);
        });
      },
    };
  })();
  // Open the clicked video by its own link in a new browser tab — the
  // browser's plain player, without the viewer around it.
  const ctxOpenTab = (() => {
    if (!ctxMenu || !ctxMenu.entry) return null;
    const entry = ctxMenu.entry;
    if (entry.kind !== "file" || !entry.it || entry.it.dir) return null;
    if (fileCategory(entry.it.displayName || entry.it.name) !== "video") return null;
    const url = mediaUrlOf(entry.it);
    return { onOpenTab: () => { window.open(url, "_blank", "noopener"); } };
  })();
  const ctxLock = (() => {
    if (!ctxMenu || !ctxMenu.entry || !tasks.vault) return null;
    const entry = ctxMenu.entry;
    const available = !!tasks.vault.available;
    if (available && !tasks.vault.exists) return { available, needsSetup: true };
    if (entry.kind === "folder" || (entry.kind === "file" && !entry.it)) {
      if (inPlaylistView) return null;
      const dirKey = entry.kind === "folder" ? (folder ? `${folder}/${entry.it.name}` : entry.it.name) : folder;
      const label = entry.kind === "folder" ? entry.it.displayName || entry.it.name : folder ? crumbLabels[crumbLabels.length - 1] || folder.split("/").pop() : "Media";
      // Whole-folder jobs are recursive (and at the root: the entire library),
      // so they ask first.
      const askFolder = (verb) => window.confirm(dirKey
        ? `${verb} every file in “${label}” and all its subfolders?`
        : `${verb} EVERY file in your whole media library (all folders and drives)?\n\nThis can take a long time.`);
      return {
        available,
        folderLabel: label,
        onLockFolder: () => { if (askFolder("Encrypt")) runLock("lock", { dirs: [dirKey] }); },
        onUnlockFolder: () => { if (askFolder("Decrypt")) runLock("unlock", { dirs: [dirKey] }); },
      };
    }
    const its = ctxFileItems();
    const locked = its.filter((x) => x.locked);
    const unlocked = its.filter((x) => !x.locked);
    return {
      available,
      files: { locked: locked.length, unlocked: unlocked.length },
      onLockFiles: () => runLock("lock", { keys: unlocked.map(mediaKeyOf) }),
      onUnlockFiles: () => runLock("unlock", { keys: locked.map(mediaKeyOf) }),
    };
  })();

  return (
    <div
      data-testid="media-page"
      className="media-page"
      onDragEnter={(e) => { if (inPlaylistView || !isOsFileDrag(e)) return; e.preventDefault(); osDragDepth.current += 1; if (!osDropActive) setOsDropActive(true); }}
      onDragOver={(e) => { if (inPlaylistView || !isOsFileDrag(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
      onDragLeave={(e) => { if (!isOsFileDrag(e)) return; osDragDepth.current = Math.max(0, osDragDepth.current - 1); if (!osDragDepth.current) setOsDropActive(false); }}
      onDrop={(e) => {
        if (inPlaylistView || !isOsFileDrag(e)) return;
        e.preventDefault();
        osDragDepth.current = 0;
        setOsDropActive(false);
        const target = folder;
        filesFromDataTransfer(e.dataTransfer).then((picked) => tasks.enqueueUploads(picked, target)).catch(() => {});
      }}
    >
      <UploadDropOverlay visible={osDropActive} folder={folderDrop ? folderDrop.path : folder} onFolder={!!folderDrop} encrypt={!!(tasks.vault && tasks.vault.encryptNew)} />
      <MediaTasksPanel
        tasks={tasks}
        thumbGen={!thumbGenOpen && !thumbToastDismissed ? {
          busy: thumbGenBusy,
          progress: thumbGenProgress,
          result: thumbGenResult,
          onOpen: () => setThumbGenOpen(true),
          onDismiss: () => setThumbToastDismissed(true),
        } : null}
      />
      <VaultLockedBanner tasks={tasks} />
      <div className="media-page-title" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <div data-testid="media-title" style={{ fontWeight: 700, fontSize: 14 }}><i className="bi bi-collection-play" style={{ marginRight: 8 }} /> Media library</div>
        <span data-testid="media-item-count" className="badge text-bg-secondary">{inPlaylistView ? (playlistItemsForView ? playlistItemsForView.length : 0) : items.length} items</span>
        {loading && items.length > 0 && <span data-testid="media-updating" className="small text-muted"><i className="bi bi-arrow-clockwise" /> Updating…</span>}
        <span className="small text-muted media-hint" style={{ marginLeft: 2 }}>Click to select · double-click to open</span>
      </div>
      <div data-testid="media-sticky" data-menu-open={menuOpen ? "true" : "false"} className={`media-sticky${menuOpen ? " menu-open" : ""}`} style={{ position: "sticky", top: 0, zIndex: 100, margin: "0 -10px", paddingTop: 6, paddingLeft: 10, paddingRight: 10, paddingBottom: 10, borderRadius: "0 0 10px 10px", background: "color-mix(in srgb, var(--bg) 60%, transparent)", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)", borderBottom: err ? "none" : "1px solid var(--border)", marginBottom: 12, boxShadow: "0 6px 12px -8px rgba(0,0,0,.4)" }}>
      <div data-testid="media-toolbar" id="media-toolbar" className="media-toolbar" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div className="media-tools-row" data-tools-row="search" style={{ display: "contents" }}>
        <span className="media-filter-wrap" style={{ position: "relative", display: "inline-flex", maxWidth: 200, height: 31 }}>
        <span className="btn-kbd-hint">1</span>
        <input data-testid="media-filter" ref={filterInputRef} className="form-control form-control-sm media-filter" style={{ width: "100%", maxWidth: "none", height: 31 }} placeholder="Filter files…" value={filterText} onChange={(e) => onFilterInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.blur(); }} />
        </span>
        <button data-testid="media-refresh" className="btn btn-sm btn-outline-secondary" style={{ height: 31, display: "inline-flex", alignItems: "center" }} onClick={refresh} disabled={loading} title="Refresh"><i className="bi bi-arrow-clockwise" /></button>
        <button data-testid="media-upload" type="button" className="btn btn-sm btn-outline-secondary" style={{ height: 31, display: "inline-flex", alignItems: "center", gap: 5 }} onClick={() => { if (uploadInputRef.current) uploadInputRef.current.click(); }} disabled={inPlaylistView} title={inPlaylistView ? "Open a folder to upload" : `Upload files to ${folder || "Media"} — or drag & drop files/folders here${tasks.vault && tasks.vault.encryptNew ? " (encrypted)" : ""}`}><i className="bi bi-cloud-arrow-up" /> <span className="media-btn-label">Upload</span></button>
        <input data-testid="media-upload-input" ref={uploadInputRef} type="file" multiple hidden onChange={(e) => { const picked = Array.from(e.target.files || []).map((f) => ({ file: f, relPath: f.name })); e.target.value = ""; tasks.enqueueUploads(picked, folder); }} />
        </div>
        <div className="media-tools-row" data-tools-row="type" style={{ display: "contents" }}>
          <div data-testid="media-type-filter" style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 2, border: "1px solid var(--border)", borderRadius: 8, padding: 2, background: "var(--surface-2)" }} title="Type filter — press 2 to cycle">
            <span className="btn-kbd-hint">2</span>
            {TYPE_CHIPS.map(([v, label, icon]) => (
              <button key={v} data-testid={`media-type-${v}`} type="button" className={`btn btn-sm ${type === v ? "btn-primary" : "btn-outline-secondary"}`} style={{ height: 25, padding: "0 10px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 6 }} onClick={() => setType(v)}><i className={`bi ${icon} media-type-icon`} style={{ fontSize: 12 }} /><span className="media-type-label">{label}</span></button>
            ))}
          </div>
        <button data-testid="media-flatten" type="button" className={`btn btn-sm ${isFlat ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => { if (isFlat) setParam("flat", ""); else setConfirmState({ open: true, id: "flatten:", name: "" }); }} title="Flatten: list all files recursively under this folder (j)" style={{ position: "relative", height: 31, display: "inline-flex", alignItems: "center", gap: 5 }}><span className="btn-kbd-hint">J</span><i className="bi bi-layers" /> <span className="media-btn-label">Flatten</span></button>
        </div>
      </div>

      <div data-testid="media-breadcrumbs" style={{ display: "flex", gap: 6, flexWrap: "wrap", rowGap: 6, alignItems: "center", marginTop: 8 }}>
        <div data-testid="media-breadcrumb-path" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "nowrap", minWidth: 0, overflow: "hidden", flex: "1 1 auto", padding: 6, margin: -6 }}>
        <button data-testid="media-breadcrumb-root" className="btn btn-sm btn-outline-secondary" {...(folder ? folderDropProps("crumb:", "", "Media") : {})} style={dropRing("crumb:") || undefined} onClick={() => { setMenuOpen(false); const ns = new URLSearchParams(searchParams); ns.delete("f"); ns.delete("folder"); ns.delete("pl"); ns.delete("p"); ns.delete("flat"); setSearchParams(ns); }} disabled={!folder && !inPlaylistView}><i className="bi bi-house" /> Media</button>
        {!inPlaylistView && crumbs.map((c, i) => (
          <span key={i} data-testid={`media-breadcrumb-${c}`} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "var(--muted)" }}>/</span>
            <button className="btn btn-sm btn-outline-secondary" {...(i < crumbs.length - 1 ? folderDropProps(`crumb:${i}`, crumbs.slice(0, i + 1).join("/"), crumbLabels[i] || c) : {})} style={dropRing(`crumb:${i}`) || undefined} onClick={() => goCrumb(i)}>{crumbLabels[i] || c}</button>
          </span>
        ))}
        {inPlaylistView && activePlaylist && (
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "var(--muted)" }}>/</span>
            <span className="btn btn-sm btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i className="bi bi-collection-play-fill" /> {activePlaylist.name}</span>
          </span>
        )}
        {inPlaylistView && playlistDetail && !activePlaylist && (
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ color: "var(--muted)" }}>/</span>
            <span className="btn btn-sm btn-primary">{playlistDetail.name}</span>
          </span>
        )}
        </div>
        {(folder || inPlaylistView) && <button data-testid="media-up" className="btn btn-sm btn-outline-secondary" onClick={goUp} style={{ position: "relative", marginLeft: 8, flex: "0 0 auto" }}><span className="btn-kbd-hint">Q</span><i className="bi bi-arrow-90deg-up" /> Up</button>}
        <div id="media-side-controls" className="media-side-controls" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "nowrap", marginLeft: "auto" }}>
        <div data-testid="media-view-toggle" style={{ position: "relative", display: "inline-flex", alignItems: "center", gap: 2, border: "1px solid var(--border)", borderRadius: 8, padding: 2, background: "var(--surface-2)" }}>
          <span className="btn-kbd-hint">G</span>
          <button data-testid="media-view-list" type="button" className={`btn btn-sm ${isGrid ? "btn-outline-secondary" : "btn-primary"}`} style={{ height: 25, width: 25, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6 }} onClick={() => setParam("view", "list")} title="List view (g)"><i className="bi bi-list-ul" /></button>
          <button data-testid="media-view-grid" type="button" className={`btn btn-sm ${isGrid ? "btn-primary" : "btn-outline-secondary"}`} style={{ height: 25, width: 25, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6 }} onClick={() => setParam("view", "")} title="Grid view (g)"><i className="bi bi-grid-3x3-gap-fill" /></button>
        </div>
        <button data-testid="media-multiselect-toggle" type="button" disabled={!isGrid || inPlaylistView} className={`btn btn-sm ${multiSelect ? "btn-primary" : "btn-outline-secondary"}`} onClick={() => setMultiSelect((v) => !v)} title={multiSelect ? "Multi-select on — clicks add/remove" : "Multi-select off — clicks select one"} style={{ height: 29, width: 29, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 8, border: "1px solid var(--border)", background: multiSelect ? undefined : "var(--surface-2)", flex: "0 0 auto" }}>
          <i className="bi bi-check2-square" style={{ fontSize: 12 }} />
        </button>
        <span data-testid="media-sort-bar" title="Sort (same as list header)" style={{ display: "inline-flex", alignItems: "center", gap: 2, border: "1px solid var(--border)", borderRadius: 8, padding: 2, background: "var(--surface-2)" }}>
          <button data-testid="media-stacks-toggle" type="button" disabled={!stacksActive} className={`btn btn-sm ${stacksMode === "open" ? "btn-primary" : "btn-outline-secondary"}`} onClick={cycleStacksMode} title={stacksMode === "locked" ? "stacked & locked — piles never open on select or navigation" : stacksMode === "open" ? "unstacked — all stacks spread open; click to lock" : "stacked — piles open on select/navigate; click to unstack"} style={{ position: "relative", height: 25, width: 25, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6 }}>
            <span className="btn-kbd-hint">X</span>
            <i className={`bi ${stacksMode === "locked" ? "bi-lock-fill" : stacksMode === "open" ? "bi-grid-3x3-gap-fill" : "bi-stack"}`} style={{ fontSize: 12 }} />
          </button>
          {sortBarBtn("custom", "Gallery", "media-sortbar-custom", "⇧1")}
          {sortBarBtn("name", "Name", "media-sortbar-name", "⇧2")}
          {sortBarBtn("size", "Size", "media-sortbar-size", "⇧3")}
          {sortBarBtn("time", "Time", "media-sortbar-time", "⇧4")}
        </span>
        {isGrid && <span className="media-timeline-controls">
          <label htmlFor="media-timeline-mode">Timeline</label>
          <select id="media-timeline-mode" data-testid="media-timeline-mode" value={timelineMode} onChange={(e) => setTimelineMode(e.target.value)}>
            <option value="count">Fixed items</option>
            <option value="clusters">Created together</option>
            <option value="calendar">Calendar seasons</option>
          </select>
          {timelineMode === "clusters" && <select aria-label="Creation gap between groups" title="Start a new group when adjacent files were created more than this far apart" value={timelineGap} onChange={(e) => setTimelineGap(Number(e.target.value))}>
            <option value={1}>1h gap</option>
            <option value={6}>6h gap</option>
            <option value={24}>24h gap</option>
          </select>}
        </span>}
        </div>
        <button data-testid="media-menu-toggle" type="button" className="btn btn-sm btn-outline-secondary media-menu-toggle" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen} aria-controls="media-toolbar media-side-controls" aria-label={menuOpen ? "Hide filters" : "Show filters"} title={menuOpen ? "Hide filters (Esc)" : "Show filters"} style={{ position: "relative", height: 31, width: 31, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 8, flex: "0 0 auto" }}>
          <span className="btn-kbd-hint">Esc</span>
          <i className={`bi ${menuOpen ? "bi-x-lg" : "bi-three-dots"}`} style={{ fontSize: 14 }} />
        </button>
      </div>
      </div>

      <div data-testid="media-content" className="media-full">
      {err && <div data-testid="media-error" className="card" style={{ padding: 12, color: "var(--danger)", marginBottom: 12 }}>{folderMissing ? `Folder not found: ${folder} — it may have been moved, renamed or deleted.` : err}</div>}

      <style>{`.media-tile-file:hover .media-tile-playlist-btn-wrap{opacity:1 !important} .media-row:hover .media-row-playlist-btn{opacity:1 !important} .media-tile-playlist:hover .playlist-chip-actions{opacity:1 !important} .media-row-playlist:hover .playlist-row-actions{opacity:1 !important}`}</style>
      {isGrid ? (
        <div data-testid="media-grid-card" className="card media-lib-card">
          <div data-testid="media-grid" ref={gridRef} className="card-body" style={{ padding: GRID_GAP }}>
            {inPlaylistView ? (
              playlistLoading ? <div data-testid="media-loading" style={{ padding: 20, gridColumn: "1 / -1", color: "var(--muted)" }}>Loading playlist…</div> : !playlistDetail ? <div data-testid="media-error" style={{ padding: 20, gridColumn: "1 / -1", color: "var(--danger)" }}>Playlist not found</div> : filtered.length === 0 ? (filtersActive ? filterEmptyNotice : <div data-testid="media-empty" className="empty" style={{ padding: 20, gridColumn: "1 / -1" }}><i className="bi bi-collection-play" /> Empty playlist — add files from Media</div>) : !gridW ? <div data-testid="media-grid-measuring" style={{ padding: 20, color: "var(--muted)" }}>Measuring…</div> : (
                <div data-testid="media-grid-tiles" className="media-grid-tiles" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                    <span className="small" style={{ color: "var(--muted)", fontWeight: 700 }}><i className="bi bi-collection-play-fill" style={{ color: "#6366f1", marginRight: 6 }} />{playlistDetail.name} · {playlistDetail.items.length} items</span>
                    <span style={{ flex: 1 }} />
                    <button className="btn btn-sm btn-outline-secondary" onClick={closePlaylist} title="Back to Media"><i className="bi bi-arrow-90deg-up" /> Back</button>
                  </div>
                  <div style={{ display: "flex", gap: 0, alignItems: "flex-start" }}>
                  <div data-testid="media-grid-files" ref={gridFilesRef} style={{ display: "flex", flexWrap: "wrap", gap: GRID_GAP, flex: 1, minWidth: 0 }}>
                    {fileRows.map((row) => renderTile(row.it, row.i, row.w, row.h))}
                  </div>
                  {renderRangeRail()}
                  </div>
                </div>
              )
            ) : loading && items.length === 0 ? <div data-testid="media-loading" style={{ padding: 20, gridColumn: "1 / -1", color: "var(--muted)" }}>Loading…</div> : !gridW ? <div data-testid="media-grid-measuring" style={{ padding: 20, color: "var(--muted)" }}>Measuring…</div> : (
              <div data-testid="media-grid-tiles" className="media-grid-tiles" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {(dirRows.length > 0 || (!folder && playlists.length > 0)) && (
                  <div data-testid="media-grid-folders">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                      <span className="small" style={{ color: "var(--muted)", fontWeight: 700 }}><i className="bi bi-folder-fill" style={{ color: "#f59e0b", marginRight: 4 }} />Folders</span>
                      <span className="badge text-bg-secondary">{!folder ? dirRows.length + playlists.length : dirRows.length}</span>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: GRID_GAP }}>
                      {!folder && playlists.map((pl) => renderPlaylistChip(pl))}
                      {dirRows.map((row) => renderFolderChip(row.it))}
                    </div>
                  </div>
                )}
                {(gridVisibleWithWidths.length > 0 || (gridVisibleWithWidths.length === 0 && filtered.length === 0 && (folder || playlists.length === 0))) && (
                  <div style={{ display: "flex", gap: 0, alignItems: "flex-start" }}>
                  <div data-testid="media-grid-files" ref={(el) => { gridFilesRef.current = el; filesBoxRef.current = el; setFilesBox(el); }} style={{ display: "flex", flexWrap: "wrap", gap: GRID_GAP, flex: 1, minWidth: 0 }}
                    onContextMenu={(e) => {
                      // Ctrl+click (macOS right-click emulation) only toggles
                      // selection — never opens the menu.
                      if (e.ctrlKey) { e.preventDefault(); return; }
                      // Empty-area context menu: keep selection, allow stack actions
                      if (e.target && e.target.closest && e.target.closest('[data-testid="media-tile-file"], [data-testid="media-tile-pile"], [data-testid="media-tile-folder"]')) return;
                      e.preventDefault();
                      setCtxMenu({ x: e.clientX, y: e.clientY, entry: { kind: "file", it: null, key: null } });
                      setCtxMenuStackId(null);
                    }}
                    onDragOver={(e) => {
                      if (sort !== "custom" || inPlaylistView || filtersActive || (!dragKeyRef.current && !dragKeysRef.current)) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      // The drop line is worked out at most once per frame:
                      // measuring every tile on each dragover event made
                      // dragging heavy. onDrop computes its own position.
                      dragOverPosRef.current = { box: e.currentTarget, x: e.clientX, y: e.clientY };
                      if (dragOverRafRef.current) return;
                      dragOverRafRef.current = requestAnimationFrame(() => {
                        dragOverRafRef.current = 0;
                        const p = dragOverPosRef.current;
                        if (!p || !p.box.isConnected || (!dragKeyRef.current && !dragKeysRef.current)) return;
                        const skip = dragKeysRef.current && dragKeysRef.current.length ? new Set(dragKeysRef.current) : dragKeyRef.current;
                        const info = nearestDropInfo(p.box, p.x, p.y, skip);
                        setDropInfo((cur) => (sameDropInfo(cur, info) ? cur : info));
                      });
                    }}
                    onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && dropInfo) setDropInfo(null); }}
                    onDrop={(e) => {
                      if (sort !== "custom" || inPlaylistView || filtersActive || (!dragKeyRef.current && !dragKeysRef.current)) return;
                      e.preventDefault();
                      const dk = dragKeyRef.current;
                      const dks = dragKeysRef.current;
                      setDropInfo(null);
                      const skip = dks && dks.length ? new Set(dks) : dk;
                      const info = nearestDropInfo(e.currentTarget, e.clientX, e.clientY, skip);
                      if (dks && dks.length) {
                        if (info && !dks.includes(info.key)) {
                          // Multi-file / pile block: same detach + join rules
                          // as the single-file path, applied to the block.
                          detachIfOutsideSpread(dks, info.key);
                          const joinId = joinStackForDrop(info.key);
                          if (joinId) {
                            const mem = pileMemberKeys(joinId);
                            const outsiders = dks.filter((k) => !mem.includes(k));
                            if (outsiders.length && mem.includes(info.key)) {
                              addStackItems(joinId, outsiders, folder).then(() => refreshStacksAndAnnotate()).catch(() => {});
                            }
                          }
                          moveCustomKeys(dks, info.key, info.side === "after");
                        }
                      } else if (info && info.key !== dk) {
                        // Spread member dropped outside the open pile leaves it.
                        detachIfOutsideSpread([dk], info.key);
                        // Outsider dropped at a stack member's slot joins that
                        // stack (at the drop index via the reorder below) —
                        // the spread pile, or in open-all mode the stack that
                        // owns the drop target. Locked mode keeps stacks
                        // locked: no join via drag.
                        const joinId = joinStackForDrop(info.key);
                        if (joinId) {
                          const mem = pileMemberKeys(joinId);
                          if (mem.includes(info.key) && !mem.includes(dk)) {
                            addStackItems(joinId, [dk], folder).then(() => refreshStacksAndAnnotate()).catch(() => {});
                          }
                        }
                        moveCustomKey(dk, info.key, info.side === "after");
                      }
                    }}
                  >
                    {filtered.length === 0 ? (!loading && !err ? (filtersActive ? filterEmptyNotice : <div data-testid="media-empty" className="empty" style={{ padding: 20, gridColumn: "1 / -1", width: "100%", textAlign: "center" }}><i className="bi bi-inbox" /> {folder ? "This folder is empty" : "No files — download something!"}</div>) : null) : gridSlice ? (<>
                      {gridSlice.padTop > 0 && <div aria-hidden="true" style={{ flex: "0 0 100%", width: "100%", height: gridSlice.padTop }} />}
                      {gridSlice.cells.map((entry) => (entry.kind === "pile" ? renderPile(entry) : renderTile(entry.it, 0, entry.w, entry.h)))}
                      {gridSlice.padBottom > 0 && <div aria-hidden="true" style={{ flex: "0 0 100%", width: "100%", height: gridSlice.padBottom }} />}
                    </>) : gridVisibleWithWidths.map((entry) => (entry.kind === "pile" ? renderPile(entry) : renderTile(entry.it, 0, entry.w, entry.h)))}
                  </div>
                  {renderRangeRail()}
                  </div>
                )}
                {filtered.length > 0 && fileRows.length === 0 && !inPlaylistView && (filtersActive ? filterEmptyNotice : <div data-testid="media-empty" className="empty" style={{ padding: 12 }}><i className="bi bi-inbox" /> No files in this folder</div>)}
              </div>
            )}
          </div>
        </div>
      ) : (
      <div data-testid="media-list-card" className="card media-lib-card">
        <div className="card-body" style={{ padding: 0, display: "grid", gridTemplateColumns: "28px minmax(0, 1fr) auto auto auto", gap: "0 10px", alignItems: "center" }}>
          <div data-testid="media-list-header" className="mrow" style={{ display: "grid", gridTemplateColumns: "subgrid", gridColumn: "1 / -1", gap: "0 10px", fontSize: 12, fontWeight: 700, color: "var(--muted)", padding: "10px 14px", borderBottom: "1px solid var(--border)", alignItems: "center" }}>
            <span />{sortBtn("name", "Name")}<span className="mcol-size" style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>{sortBtn("size", "Size")}</span><span className="mcol-time" style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>{sortBtn("time", "Time")}</span><span data-testid="media-header-actions" style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>Actions</span>
          </div>
          {inPlaylistView ? (
            playlistLoading ? <div data-testid="media-loading" style={{ padding: 20, gridColumn: "1 / -1", color: "var(--muted)" }}>Loading playlist…</div> : !playlistDetail ? <div data-testid="media-error" style={{ padding: 20, gridColumn: "1 / -1", color: "var(--danger)" }}>Playlist not found</div> : (
              <>
                {filtered.length === 0 ? (filtersActive ? filterEmptyNotice : <div data-testid="media-empty" className="empty" style={{ padding: 20, gridColumn: "1 / -1" }}><i className="bi bi-collection-play" /> Empty playlist — add files from Media</div>) : (
                  <div data-testid="media-list-rows" style={{ display: "contents" }}>
                    {filtered.map((it) => {
                      const ky = rowKey(it);
                      const pk = playlistKey(it);
                      const menuOpen = openMenuKey === ky || fMenuKey === ky;
                      const viaF = fMenuKey === ky;
                      const isSel = selKey === ky || selKeys.has(ky);
                      const isBookmarked = bookmarkedKeys.has(pk);
                      return (
                        <div key={ky} id={`media-file-${sanitizeKey(ky)}`} data-testid="media-row" data-filename={ky} data-selected={isSel} className="mrow" style={{ display: "grid", gridTemplateColumns: "subgrid", gridColumn: "1 / -1", gap: "0 10px", alignItems: "center", padding: "10px 14px", borderBottom: "1px solid var(--border)", background: isSel ? "rgba(99,102,241,0.14)" : "var(--surface)", cursor: "pointer", userSelect: "none", WebkitUserSelect: "none" }} onClick={(e) => { if (e.ctrlKey || e.metaKey) toggleSelection({ kind: "file", it, key: ky }); else tapItem(it); }} onContextMenu={(e) => { if (e.ctrlKey) { e.preventDefault(); toggleSelection({ kind: "file", it, key: ky }); } else { e.preventDefault(); openContextMenu(e, { kind: "file", it, key: ky }); } }} onDoubleClick={() => openItem(it)} title={displayName(it)}>
                          <div style={{ position: "relative", display: "grid", placeItems: "center" }} onMouseEnter={() => { if (isCoarsePointer()) return; if (playlistMenuCloseTimer.current) clearTimeout(playlistMenuCloseTimer.current); setOpenMenuKey(ky); }} onMouseLeave={() => { if (playlistMenuCloseTimer.current) clearTimeout(playlistMenuCloseTimer.current); playlistMenuCloseTimer.current = setTimeout(() => setOpenMenuKey((cur) => cur === ky ? null : cur), 120); }}>
                            <button data-testid="media-row-playlist-btn" className="media-row-playlist-btn" type="button" onClick={(e) => { e.stopPropagation(); const coarse = isCoarsePointer(); if (coarse) setOpenMenuKey((cur) => cur === ky ? null : ky); else setOpenMenuKey(ky); }} style={{ width: 28, height: 28, padding: 0, borderRadius: 999, border: isBookmarked ? "1px solid rgba(99,102,241,.35)" : "1px solid var(--border)", background: menuOpen ? "rgba(99,102,241,.15)" : isBookmarked ? "rgba(99,102,241,.12)" : "var(--surface-2)", color: isBookmarked ? "#6366f1" : "var(--muted)", display: "grid", placeItems: "center", cursor: "pointer", opacity: 1 }}><i className={`bi ${isBookmarked ? "bi-bookmark-fill" : "bi-bookmark"}`} /></button>
                            {menuOpen && <div style={{ position: "absolute", top: 34, left: 0, zIndex: 90 }}><PlaylistHoverMenu mediaKey={pk} mediaKeys={playlistKeysFor(it)} showIndex={viaF} /></div>}
                          </div>
                          <div data-testid="media-row-name" style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0, marginLeft: "5px" }}>
                            <i className={`bi ${catIcon[fileCategory(it.displayName || it.name)]}`} style={{ color: "var(--accent)", display: "grid", placeItems: "center", width: 18, height: 18, fontSize: 14, lineHeight: 1, flex: "0 0 auto", transform: "translateY(1px)" }} />{!it.dir && !it.locked && vaultOn && <i data-testid="media-row-lock" data-locked={it.locked ? "true" : "false"} className={`bi ${it.locked ? "bi-lock-fill" : "bi-unlock"}`} title={it.locked ? "Encrypted — opens only in this panel" : "Not encrypted"} style={{ color: it.locked ? "#10b981" : "var(--muted)", fontSize: 12, flex: "0 0 auto", marginLeft: -4, opacity: it.locked ? 1 : 0.7 }} />}
                            <button data-testid="media-row-open-file" onClick={(e) => { e.stopPropagation(); tapItem(it); }} onDoubleClick={(e) => { e.stopPropagation(); openItem(it); }} style={{ background: "none", border: 0, color: "var(--text)", fontWeight: 500, textAlign: "left", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", padding: 0, minWidth: 0, maxWidth: "100%", userSelect: "none", WebkitUserSelect: "none" }}>{displayName(it)}</button>
                          </div>
                          <span data-testid="media-row-size" className="small mcol-size" style={{ display:"flex", alignItems:"center", justifyContent:"flex-end", color: "var(--muted)", whiteSpace: "nowrap" }}>{fmtSize(it.size)}</span>
                          <span data-testid="media-row-time" className="small mcol-time" style={{ display:"flex", alignItems:"center", justifyContent:"flex-end", color: "var(--muted)", whiteSpace: "nowrap" }} title={it.created ? new Date(it.created).toLocaleString() : ""}>{timeAgo(it.created || it.mtime)}</span>
                          <div data-testid="media-row-actions" style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}>
                            <button data-testid="media-row-playlist-remove" className="btn btn-sm btn-outline-secondary" onClick={async (e) => { e.stopPropagation(); try { await removePlaylistItem(activePlId, pk); const r = await fetch(`/api/playlists/${encodeURIComponent(activePlId)}`); const j = await r.json(); if (j.ok) setPlaylistDetail(j.playlist); } catch {} }} title="Remove from playlist" style={{ color: "#f87171" }}><i className="bi bi-x-lg" /></button>
                            <button data-testid="media-row-action-delete" className="btn btn-sm btn-outline-secondary" onClick={(e) => { e.stopPropagation(); delFile(it); }}><i className="bi bi-trash" style={{ color: "#f87171" }} /></button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )
          ) : (
            <>
              {loading && items.length === 0 ? <div data-testid="media-loading" style={{ padding: 20, gridColumn: "1 / -1", color: "var(--muted)" }}>Loading…</div> : (isEmptyForList ? (!loading && !err ? (filtersActive ? filterEmptyNotice : <div data-testid="media-empty" className="empty" style={{ padding: 20, gridColumn: "1 / -1" }}><i className="bi bi-inbox" /> {folder ? "This folder is empty" : "No files — download something!"}</div>) : null) : (
                <div data-testid="media-list-rows" style={{ display: "contents" }}>
                  {!folder && playlists.map((pl) => {
                    const plKey = `playlist:${pl.id}`;
                    const sel = selKey === plKey;
                    return (
                      <div key={pl.id} id={`media-playlist-row-${pl.id}`} data-testid="media-row-playlist" data-filename={plKey} data-selected={sel} className="mrow mrow-dir media-row-playlist" style={{ display: "grid", gridTemplateColumns: "subgrid", gridColumn: "1 / -1", gap: "0 10px", alignItems: "center", padding: "10px 14px", borderBottom: "1px solid var(--border)", background: sel ? "rgba(99,102,241,0.14)" : "var(--surface-2)", cursor: "pointer", userSelect: "none", WebkitUserSelect: "none" }} onClick={() => tapPlaylist(pl)} onDoubleClick={() => openPlaylist(pl.id)} title={`${pl.name} — click to select, double-click to open`}>
                        <div data-testid="media-row-name" style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0, marginLeft: "5px", gridColumn: "1 / span 2" }}>
                          <i className="bi bi-collection-play-fill" style={{ color: "#6366f1", display: "grid", placeItems: "center", width: 18, height: 18, fontSize: 14, lineHeight: 1, flex: "0 0 auto", transform: "translateY(1px)" }} />
                          <button data-testid="media-row-open-playlist" onClick={(e) => { e.stopPropagation(); tapPlaylist(pl); }} onDoubleClick={(e) => { e.stopPropagation(); openPlaylist(pl.id); }} title={`${pl.name} — click to select, double-click to open`} style={{ background: "none", border: 0, color: "var(--text)", fontWeight: 600, textAlign: "left", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, maxWidth: "100%", flex: 1, padding: 0, marginLeft: "5px", userSelect: "none", WebkitUserSelect: "none" }}>{pl.name}</button>
                          <span className="playlist-row-actions" style={{ display: "inline-flex", gap: 4, opacity: sel ? 1 : 0, transition: "opacity .12s", marginLeft: 6, flex: "0 0 auto" }}>
                            <button data-testid={`playlist-row-edit-${pl.id}`} title="Rename" onClick={(e) => { e.stopPropagation(); setPromptState({ open: true, id: pl.id, value: pl.name }); }} className="btn btn-sm btn-outline-secondary" style={{ padding: "2px 6px" }}><i className="bi bi-pencil" /></button>
                            <button data-testid={`playlist-row-delete-${pl.id}`} title="Delete" onClick={(e) => { e.stopPropagation(); setConfirmState({ open: true, id: pl.id, name: pl.name }); }} className="btn btn-sm btn-outline-secondary" style={{ padding: "2px 6px", color: "#f87171" }}><i className="bi bi-trash" /></button>
                          </span>
                        </div>
                        <span className="small mcol-size" style={{ display:"flex", alignItems:"center", justifyContent:"flex-end", color: "var(--muted)" }}>{pl.count ?? (pl.items ? pl.items.length : 0)} items</span>
                        <span className="small mcol-time" style={{ display:"flex", alignItems:"center", justifyContent:"flex-end", color: "var(--muted)" }}>{timeAgo(pl.updatedAt || pl.createdAt)}</span>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}>
                          <button data-testid={`playlist-row-open-${pl.id}`} className="btn btn-sm btn-outline-secondary" onClick={(e) => { e.stopPropagation(); openPlaylist(pl.id); }}><i className="bi bi-folder2-open" /></button>
                        </div>
                      </div>
                    );
                  })}
                  {filtered.map((it) => {
                    const ky = rowKey(it);
                    const pk = !it.dir ? playlistKey(it) : null;
                    const menuOpen = openMenuKey === ky || fMenuKey === ky;
                    const viaF = fMenuKey === ky;
                    const isSel = selKey === ky || selKeys.has(ky);
                    const isBookmarked = pk ? bookmarkedKeys.has(pk) : false;
                    return (
                      <div key={isFlat ? it.rel || it.name : it.name} id={`media-file-${sanitizeKey(ky)}`} data-testid="media-row" data-filename={ky} data-selected={isSel} className={it.dir ? "mrow mrow-dir" : "mrow mrow-file"} style={{ display: "grid", gridTemplateColumns: "subgrid", gridColumn: "1 / -1", gap: "0 10px", alignItems: "center", padding: "10px 14px", borderBottom: "1px solid var(--border)", background: it.dir && folderDrop && folderDrop.key === `dir:${ky}` ? "rgba(99,102,241,0.22)" : isSel ? "rgba(99,102,241,0.14)" : it.dir ? "var(--surface-2)" : "var(--surface)", cursor: "pointer", userSelect: "none", WebkitUserSelect: "none", ...(it.dir ? dropRing(`dir:${ky}`) : null) }}
                        {...(it.dir ? folderDropProps(`dir:${ky}`, folderPathOf(it), displayName(it)) : {})}
                        draggable={!it.dir && !isCoarsePointer() && (!inPlaylistView || isDragOutImage(it.displayName || it.name))}
                        {...(!it.dir ? compareDropProps(it) : {})}
                        onPointerDown={it.dir ? undefined : (e) => { compareShiftDown(e, ky); prefetchDragLink(mediaUrlOf(it), it.displayName || it.name); }}
                        onDragEnd={it.dir ? undefined : () => { endCompareDrag(); flushDragSel(); }}
                        onDragStart={it.dir ? undefined : (e) => {
                          if (inPlaylistView) { setDragOutData(e.dataTransfer, { url: mediaUrlOf(it), name: it.displayName || it.name }); return; }
                          startCompareDrag(e, ky);
                          // Drag a file (or the selection it belongs to) onto a folder to move it.
                          let carry = [...selectedKeysForStack];
                          if (!carry.includes(ky)) { carry = [ky]; startTransition(() => { setSelKeys(new Set([ky])); setAnchorKey(ky); }); pendingDragSelRef.current = ky; }
                          e.dataTransfer.effectAllowed = "move";
                          try { e.dataTransfer.setData("application/x-schlorp-stack", JSON.stringify(carry)); } catch {}
                          setDragOutData(e.dataTransfer, { url: mediaUrlOf(it), name: it.displayName || it.name });
                        }} onClick={(e) => { if (e.ctrlKey || e.metaKey) toggleSelection({ kind: "file", it, key: ky }); else tapItem(it); }} onContextMenu={(e) => { if (e.ctrlKey) { e.preventDefault(); toggleSelection({ kind: "file", it, key: ky }); } else { openContextMenu(e, { kind: it.dir ? "folder" : "file", it, key: ky }); } }} onDoubleClick={() => openItem(it)} title="Click to select, double-click to open">
                        {!it.dir && (
                          <div style={{ position: "relative", display: "grid", placeItems: "center" }} onMouseEnter={() => { if (isCoarsePointer()) return; if (playlistMenuCloseTimer.current) clearTimeout(playlistMenuCloseTimer.current); setOpenMenuKey(ky); }} onMouseLeave={() => { if (playlistMenuCloseTimer.current) clearTimeout(playlistMenuCloseTimer.current); playlistMenuCloseTimer.current = setTimeout(() => setOpenMenuKey((cur) => cur === ky ? null : cur), 120); }}>
                            <button data-testid="media-row-playlist-btn" className="media-row-playlist-btn" type="button" onClick={(e) => { e.stopPropagation(); const coarse = isCoarsePointer(); if (coarse) setOpenMenuKey((cur) => cur === ky ? null : ky); else setOpenMenuKey(ky); }} style={{ width: 28, height: 28, padding: 0, borderRadius: 999, border: isBookmarked ? "1px solid rgba(99,102,241,.35)" : "1px solid var(--border)", background: menuOpen ? "rgba(99,102,241,.15)" : isBookmarked ? "rgba(99,102,241,.12)" : "var(--surface-2)", color: isBookmarked ? "#6366f1" : "var(--muted)", display: "grid", placeItems: "center", cursor: "pointer", opacity: 1 }}><i className={`bi ${isBookmarked ? "bi-bookmark-fill" : "bi-bookmark"}`} /></button>
                            {menuOpen && pk && <div style={{ position: "absolute", top: 34, left: 0, zIndex: 90 }}><PlaylistHoverMenu mediaKey={pk} mediaKeys={playlistKeysFor(it)} showIndex={viaF} /></div>}
                          </div>
                        )}
                        <div data-testid="media-row-name" style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0, marginLeft: "5px", ...(it.dir ? { gridColumn: "1 / span 2" } : {}) }}>
                          <i className={`bi ${it.dir ? "bi-folder-fill" : catIcon[fileCategory(it.displayName || it.name)]}`} style={{ color: it.dir ? "#f59e0b" : "var(--accent)", display: "grid", placeItems: "center", width: 18, height: 18, fontSize: 14, lineHeight: 1, flex: "0 0 auto", transform: "translateY(1px)" }} />{!it.dir && !it.locked && vaultOn && <i data-testid="media-row-lock" data-locked={it.locked ? "true" : "false"} className={`bi ${it.locked ? "bi-lock-fill" : "bi-unlock"}`} title={it.locked ? "Encrypted — opens only in this panel" : "Not encrypted"} style={{ color: it.locked ? "#10b981" : "var(--muted)", fontSize: 12, flex: "0 0 auto", marginLeft: -4, opacity: it.locked ? 1 : 0.7 }} />}
                          {it.dir ? (
                            <button data-testid="media-row-open-folder" onClick={(e) => { e.stopPropagation(); tapItem(it); }} onDoubleClick={(e) => { e.stopPropagation(); openItem(it); }} title={`${displayName(it)} — click to select, double-click to open`} style={{ background: "none", border: 0, color: "var(--text)", fontWeight: 600, textAlign: "left", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, maxWidth: "100%", userSelect: "none", WebkitUserSelect: "none" }}>{displayName(it)}</button>
                          ) : (
                            <button data-testid="media-row-open-file" onClick={(e) => { e.stopPropagation(); tapItem(it); }} onDoubleClick={(e) => { e.stopPropagation(); openItem(it); }} title={`${displayName(it)} — click to select, double-click to open`} style={{ background: "none", border: 0, color: "var(--text)", fontWeight: 500, textAlign: "left", cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", padding: 0, minWidth: 0, maxWidth: "100%", userSelect: "none", WebkitUserSelect: "none" }}>{displayName(it)}</button>
                          )}
                          {!it.dir && it.compareWith && <i data-testid="media-row-compare" className="bi bi-layout-split" title={`Compares with ${String(it.compareWith).split("/").pop()} — right-click to unbind`} style={{ color: "#818cf8", fontSize: 12, flex: "0 0 auto" }} />}
                        </div>
                        <span data-testid="media-row-size" className="small mcol-size" style={{ display:"flex", alignItems:"center", justifyContent:"flex-end", color: "var(--muted)", whiteSpace: "nowrap" }}>{fmtSize(it.size)}</span>
                        <span data-testid="media-row-time" className="small mcol-time" style={{ display:"flex", alignItems:"center", justifyContent:"flex-end", color: "var(--muted)", whiteSpace: "nowrap" }} title={it.created ? new Date(it.created).toLocaleString() : ""}>{timeAgo(it.created || it.mtime)}</span>
                        <div data-testid="media-row-actions" style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}>
                          {it.dir ? (
                            <button data-testid="media-row-action-open" className="btn btn-sm btn-outline-secondary" onClick={(e) => { e.stopPropagation(); goFolder(it.name); }}><i className="bi bi-folder2-open" /></button>
                          ) : (
                            <button data-testid="media-row-action-delete" className="btn btn-sm btn-outline-secondary" onClick={(e) => { e.stopPropagation(); delFile(it); }} style={{ color: "var(--muted)", borderColor: "var(--border)" }}><i className="bi bi-trash" style={{ color: "#f87171" }} /></button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
      )}
      {(() => {
        if (!viewerOpen || shownViewerIdx == null || !viewable[shownViewerIdx]) return null;
        const it = viewable[shownViewerIdx];
        const label = displayName(it);
        const keyName = rowKey(it);
        const isPlItem = !!it._isPlaylistItem;
        const viewerSrc = isPlItem ? "/media/" + String(keyName).split("/").filter(Boolean).map(encodeURIComponent).join("/") : toMediaUrl(folder, keyName);
        const viewerFilePath = isPlItem ? String(keyName) : (folder ? `${folder}/${keyName}` : keyName);
        // Bound compare source (main file only): slide between the two images.
        const cmp = (() => {
          const rel = it.compareWith ? String(it.compareWith) : "";
          if (!rel) return null;
          const peer = items.find((x) => !x.dir && mediaRelOfItem(x) === rel);
          const label = peer ? (peer.displayName || peer.name) : rel.split("/").pop();
          return { src: "/media/" + rel.split("/").filter(Boolean).map(encodeURIComponent).join("/"), label };
        })();
        const handleClose = () => {
          setViewerKey(null);
          setTimeout(() => scrollSelectionIntoView(true), 0);
          setTimeout(() => scrollSelectionIntoView(), 900);
          setTimeout(() => scrollSelectionIntoView(), 1700);
        };
        return (
          <div data-testid="media-viewer">
            <FileViewer
              src={viewerSrc}
              title={label}
              name={it.displayName || undefined}
              filePath={viewerFilePath}
              url=""
              viewable={viewable}
              idx={shownViewerIdx}
              onClose={handleClose}
              onPrev={() => goViewer(shownViewerIdx - 1)}
              onNext={() => goViewer(shownViewerIdx + 1)}
              onGoto={goViewer}
              onDeleted={handleViewerDeleted}
              compareSrc={cmp ? cmp.src : undefined}
              compareLabel={cmp ? cmp.label : undefined}
              crop={cropOf(it) || undefined}
              onCrop={isCropImage(it) ? (rect) => saveCrop(it, rect) : undefined}
              startCrop={cropOnOpenKey === keyName}
            />
          </div>
        );
      })()}
      {showHelp && !viewerOpen && <ShortcutsHelp active="library" onClose={() => setShowHelp(false)} />}
      <PromptModal
        open={promptState.open}
        title={(() => { const i = String(promptState.id || ""); return i === "newfolder" ? "Create folder" : i.startsWith("stack:") ? "Rename stack" : i.startsWith("folder:") ? "Rename folder" : "Rename playlist"; })()}
        message={(() => { const i = String(promptState.id || ""); return i === "newfolder" ? `Create a new folder inside "${folder || "Media"}"` : i.startsWith("stack:") ? `Enter a new name for "${folderStacks.find((s) => s.id === i.slice(6))?.name || ""}"` : i.startsWith("folder:") ? `Enter a new name for "${(items.find((x) => x.dir && x.name === i.slice(7)) || {}).displayName || i.slice(7)}"` : `Enter new name for "${playlists.find((p) => p.id === promptState.id)?.name || ""}"`; })()}
        defaultValue={promptState.value}
        placeholder={(() => { const i = String(promptState.id || ""); return i === "newfolder" ? "Folder name" : i.startsWith("stack:") ? "Stack name" : i.startsWith("folder:") ? "Folder name" : "Playlist name"; })()}
        onCancel={() => setPromptState({ open: false, id: null, value: "" })}
        onConfirm={async (v) => {
          const i = String(promptState.id || "");
          if (i === "newfolder") {
            await createFolder(v);
            return;
          }
          if (i.startsWith("stack:")) {
            await handleStackPromptConfirm(v);
            return;
          }
          if (i.startsWith("folder:")) {
            await renameFolder(i.slice(7), v);
            return;
          }
          try {
            await renamePlaylist(promptState.id, v);
            setPromptState({ open: false, id: null, value: "" });
          } catch (e) {
            setAlertState({ open: true, title: "Rename failed", message: e.message || String(e) });
          }
        }}
      />
      <ConfirmModal
        open={confirmState.open}
        title={String(confirmState.id || "").startsWith("flatten:") ? "Flatten folder" : String(confirmState.id || "").startsWith("stack:") ? "Unstack" : "Delete playlist"}
        message={String(confirmState.id || "").startsWith("flatten:") ? "Flatten this view — all files from the subfolders are listed together in one flat view. This may take a moment on larger libraries." : String(confirmState.id || "").startsWith("stack:") ? `Delete stack "${confirmState.name}"? Files stay in Media.` : `Delete playlist "${confirmState.name}"? Files stay in Media.`}
        confirmLabel={String(confirmState.id || "").startsWith("flatten:") ? "Flatten" : "Delete"}
        danger={!String(confirmState.id || "").startsWith("flatten:")}
        onCancel={() => setConfirmState({ open: false, id: null, name: "" })}
        onConfirm={async () => {
          if (String(confirmState.id || "").startsWith("flatten:")) {
            setParam("flat", "1");
            setConfirmState({ open: false, id: null, name: "" });
            return;
          }
          if (String(confirmState.id || "").startsWith("stack:")) {
            await handleStackDeleteConfirm();
            return;
          }
          try {
            await deletePlaylist(confirmState.id);
            setConfirmState({ open: false, id: null, name: "" });
          } catch (e) {
            setAlertState({ open: true, title: "Delete failed", message: e.message || String(e) });
          }
        }}
      />
      <MediaContextMenu
        menu={ctxMenu}
        stacks={stackMenuEntries}
        selCount={selectedKeysForStack.size}
        deleteLabel={(() => {
          const e = ctxMenu && ctxMenu.entry;
          const n = selectedKeysForStack.size;
          if (!e || e.kind === "pile" || n < 2) return null;
          if (e.kind === "file" && e.it && !selectedKeysForStack.has(rowKey(e.it))) return null;
          return `Delete ${n} files`;
        })()}
        noStacks={inPlaylistView}
        lock={ctxLock}
        preview={ctxPreview}
        download={ctxDownload}
        openTab={ctxOpenTab}
        compare={(() => {
          const e = ctxMenu && ctxMenu.entry;
          if (!e || e.kind !== "file" || !e.it || !e.it.compareWith) return null;
          return { label: `Unbind compare (${String(e.it.compareWith).split("/").pop()})`, onUnbind: () => unbindCompare(e.it) };
        })()}
        crop={(() => {
          const e = ctxMenu && ctxMenu.entry;
          if (!e || e.kind !== "file" || !isCropImage(e.it)) return null;
          const it = e.it;
          return { cropped: !!cropOf(it), onCrop: () => { setCropOnOpenKey(rowKey(it)); openItem(it); }, onRevert: () => saveCrop(it, null) };
        })()}
        onRenameFolder={() => { const e = ctxMenu && ctxMenu.entry; if (e && e.kind === "folder" && e.it) setPromptState({ open: true, id: `folder:${e.it.name}`, value: e.it.displayName || e.it.name }); }}
        onDeleteFolder={() => { const e = ctxMenu && ctxMenu.entry; if (e && e.kind === "folder" && e.it) setFolderDel({ name: e.it.name, label: e.it.displayName || e.it.name, phase: 1 }); }}
        onClose={() => setCtxMenu(null)}
        onGotoFile={() => {
          const entry = ctxMenu && ctxMenu.entry;
          const key = entry && (entry.key || (entry.it && (entry.it.rel || entry.it.name)));
          if (key) gotoPlaylistFile(key);
        }}
        onStack={() => stackSelectionNow()}
        onMove={() => {
          if (ctxPile) {
            if (ctxPileExtras.length) {
              // Pile + other selected files: move everything. moveStackImpact
              // (from moveCtx.files) detects the full pile stack for a unit
              // move; extras go as files, with the partial-stack notice.
              setMoveCtx({ files: [...ctxPileMemberKeys, ...ctxPileExtras] });
              return;
            }
            setMoveCtx({
              stackId: ctxPile.stackId,
              stackName: ctxPile.stackName || ctxPile.stackId,
              files: ctxPileMemberKeys,
            });
            return;
          }
          if (moveMenuInfo.mode === "stack" && moveMenuInfo.single) {
            const s = moveMenuInfo.single;
            setMoveCtx({ stackId: s.id, stackName: s.name || s.id, files: (s.items || []).filter((n) => selectedKeysForStack.has(n)) });
            return;
          }
          // files + stackfiles: same snapshot — moveStackImpact (from
          // moveCtx.files) detects full stacks for unit moves and raises
          // the partial-stack notice.
          setMoveCtx({ files: moveTargets });
        }}
        canMove={canMoveMenu}
        moveLabel={moveMenuLabel}
        onCreateFolder={() => setPromptState({ open: true, id: "newfolder", value: "" })}
        onOpen={() => {
          const entry = ctxMenu && ctxMenu.entry;
          if (!entry) return;
          if ((entry.kind === "file" || entry.kind === "folder") && entry.it) openItem(entry.it);
          else if (entry.kind === "pile" && entry.members && entry.members.length) openViewer(entry.members[0]);
        }}
        onOpenStack={(stackId) => {
          const pile = gridVisibleRef.current.find((ve) => ve.kind === "pile" && ve.stackId === stackId);
          if (pile) { capturePileRect(stackId); setSpreadStackId(stackId); return; }
          const st = folderStacks.find((s) => s.id === stackId);
          const members = st && Array.isArray(st.items) ? st.items : [];
          for (const it of filtered) {
            if (it.dir || it._isPlaylist) continue;
            if (members.includes(String(rowKey(it)).split("/").pop())) { openItem(it); return; }
          }
        }}
        onDelete={() => {
          const entry = ctxMenu && ctxMenu.entry;
          if (!entry) return;
          if (entry.kind === "pile") { confirmStackDelete(entry.stackId); return; }
          // Right-click on a file that is part of a multi-selection: delete the
          // whole selection (same as Move / Encrypt), not just that file.
          if (entry.kind === "file" && entry.it) {
            const sel = [...selectedKeysForStack];
            if (!(sel.length > 1 && sel.includes(rowKey(entry.it)))) { setDeleteTarget(entry.it); return; }
          }
          // Empty-area / selection: delete selected files
          const keys = [...selectedKeysForStack];
          const targets = keys.map((k) => filtered.find((it) => rowKey(it) === k)).filter(Boolean);
          if (targets.length === 1) setDeleteTarget(targets[0]);
          else if (targets.length > 1) setMultiDeleteTarget(targets);
        }}
        onAddToStack={(stackId, stackName) => {
          const keys = [...selectedKeysForStack];
          if (!keys.length && ctxMenu && ctxMenu.entry && ctxMenu.entry.kind === "file" && ctxMenu.entry.it) keys.push(rowKey(ctxMenu.entry.it));
          if (!keys.length) return;
          (async () => {
            try {
              await addStackItems(stackId, keys, folder);
              // Move: files already stacked elsewhere leave those stacks
              // (server dissolves any left with a lone file).
              const leaving = new Map();
              for (const k of keys) {
                const it = filtered.find((x) => rowKey(x) === k);
                const st = it && Array.isArray(it.stacks) ? it.stacks : [];
                for (const s of st) {
                  if (s.id === stackId) continue;
                  if (!leaving.has(s.id)) leaving.set(s.id, []);
                  leaving.get(s.id).push(k);
                }
              }
              for (const [sid, ks] of leaving) {
                try { await removeStackItems(sid, ks, folder); } catch {}
              }
            } catch (e) {
              setAlertState({ open: true, title: "Add failed", message: e.message || String(e) });
              return;
            }
            refreshStacksAndAnnotate();
          })();
        }}
        onRename={() => {
          const entry = ctxMenu && ctxMenu.entry;
          const id = entry && entry.kind === "pile" ? entry.stackId : ctxMenuStackId;
          if (!id) return;
          setPromptState({ open: true, id: `stack:${id}`, value: folderStacks.find((s) => s.id === id)?.name || "" });
        }}
        onUnstack={() => {
          const entry = ctxMenu && ctxMenu.entry;
          const id = entry && entry.kind === "pile" ? entry.stackId : ctxMenuStackId;
          if (id) confirmStackDelete(id);
        }}
        onRemoveFromStack={() => {
          const entry = ctxMenu && ctxMenu.entry;
          const id = entry && entry.kind === "pile" ? entry.stackId : ctxMenuStackId;
          if (!id) return;
          let keys = [...selectedKeysForStack];
          if (entry && entry.kind === "file" && entry.it) {
            const rk = rowKey(entry.it);
            if (!keys.includes(rk)) keys = [rk];
          }
          if (!keys.length) return;
          handleRemoveFromStack(id, keys);
        }}
      />
      <MoveDialog
        key={moveCtx ? `${folder}::${moveCtx.stackId || ""}::${moveCtx.autoTarget ?? ""}::${moveCtx.files.join("\n")}` : "move-closed"}
        open={!!moveCtx}
        autoTarget={moveCtx ? moveCtx.autoTarget : undefined}
        items={moveNames}
        sourceFolder={folder}
        heading={moveCtx && moveCtx.stackId ? `Move stack "${moveCtx.stackName || moveCtx.stackId}"` : moveStackImpact.fullStacks.length ? "Move stack & files" : undefined}
        stackNotice={moveStackImpact.partialCount > 0 ? { count: moveStackImpact.partialCount, stackNames: moveStackImpact.partialStacks } : null}
        stackMoves={moveCtx && !moveCtx.stackId && moveStackImpact.fullStacks.length ? moveStackImpact.fullStacks : null}
        onMoveTarget={moveCtx && moveCtx.stackId ? async (target) => {
          const r = await fetch(`/api/stacks/${encodeURIComponent(moveCtx.stackId)}/move?folder=${encodeURIComponent(folder)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ folder, target }),
          });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.ok) throw new Error((j && j.error) || "move failed");
          const results = (Array.isArray(j.moved) ? j.moved : []).map((n) => ({ name: String(n).split("/").pop(), moved: true }));
          for (const s of (Array.isArray(j.skipped) ? j.skipped : [])) results.push({ name: s.name, moved: false, error: s.error || "skipped" });
          return { ok: true, moved: results.filter((x) => x.moved).length, results };
        } : undefined}
        onClose={() => setMoveCtx(null)}
        onDone={handleMoveDone}
      />
      {yArmKey && !viewerOpen && (
        <div
          data-testid="media-y-confirm"
          onClick={() => { setYArmKey(null); yArmRef.current = null; lastYRef.current = 0; }}
          style={{ position: "fixed", bottom: 18, left: "50%", transform: "translateX(-50%)", zIndex: 120, fontSize: 12, fontWeight: 600, color: "#fff", background: "#ef4444", padding: "6px 12px", borderRadius: 999, border: "1px solid rgba(255,255,255,.2)", whiteSpace: "nowrap", cursor: "pointer" }}
        >
          Press p again to confirm delete
        </div>
      )}
      <AlertModal open={alertState.open} title={alertState.title} message={alertState.message} onClose={() => setAlertState({ open: false, title: "", message: "" })} />
      <ConfirmModal
        open={!!deleteTarget}
        title="Delete file"
        message={deleteTarget ? `Delete "${displayName(deleteTarget)}"? This removes the file from /media.` : ""}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteFile}
      />
      <ConfirmModal
        open={!!multiDeleteTarget}
        title="Delete selected files"
        message={multiDeleteTarget ? `Delete ${multiDeleteTarget.length} files? This removes them from /media.` : ""}
        confirmLabel="Delete"
        danger
        onCancel={() => setMultiDeleteTarget(null)}
        onConfirm={confirmMultiDelete}
      />
      <ConfirmModal
        open={!!folderDel && folderDel.phase === 1}
        title="Delete folder"
        message={folderDel ? `Delete folder "${folderDel.label || folderDel.name}"? All files inside it will be removed.` : ""}
        confirmLabel="Delete"
        danger
        onCancel={() => setFolderDel(null)}
        onConfirm={() => setFolderDel({ ...folderDel, phase: 2 })}
      />
      <ConfirmModal
        open={!!folderDel && folderDel.phase === 2}
        title="Are you really sure?"
        message={folderDel ? `This permanently deletes "${folderDel.label || folderDel.name}" and ALL files inside it. This cannot be undone.` : ""}
        confirmLabel="Delete forever"
        danger
        onCancel={() => setFolderDel(null)}
        onConfirm={confirmDeleteFolder}
      />
      {thumbGenOpen && (
        <div
          data-testid="thumbgen-popup"
          onClick={closeThumbGen}
          style={{ position: "fixed", inset: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(6,8,18,0.55)", backdropFilter: "blur(6px)" }}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 12px 32px rgba(0,0,0,.25)", overflow: "hidden" }}>
            <div style={{ padding: "16px 18px 12px", borderBottom: "1px solid var(--border)" }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "var(--text)" }}>Generate thumbnails</div>
              <div style={{ marginTop: 8, fontSize: 13, color: "var(--muted)", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                {thumbGenBusy
                  ? (thumbGenProgress && thumbGenProgress.total
                    ? `Generating ${thumbGenProgress.index} / ${thumbGenProgress.total} · ${thumbGenProgress.file}`
                    : "Generating… this may take a while on large folders. Keep this tab open.")
                  : thumbGenResult
                    ? (thumbGenResult.ok
                      ? `Done: ${thumbGenResult.generated} generated · ${thumbGenResult.skipped} skipped · ${thumbGenResult.failed} failed`
                      : `Failed: ${thumbGenResult.error || "unknown error"}`)
                    : `Folder: ${folder || "Media root"} — ${thumbGenVideos.length} videos, ${thumbGenMissingCount} missing thumbnails${thumbGenSelectedKeys.length ? ` · ${thumbGenSelectedKeys.length} selected` : ""}.${isFlat ? " Current folder only (no recursion)." : ""}`}
              </div>
              {thumbGenBusy && thumbGenProgress && thumbGenProgress.total > 0 && (
                <>
                  <div className="progress" style={{ height: 6, marginTop: 10 }}>
                    <div className="progress-bar" style={{ width: `${Math.round((thumbGenProgress.index / thumbGenProgress.total) * 100)}%` }} />
                  </div>
                  <div style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>{thumbGenProgress.generated} generated · {thumbGenProgress.skipped} skipped · {thumbGenProgress.failed} failed</div>
                </>
              )}
            </div>
            <div style={{ padding: 12, display: "flex", gap: 8, justifyContent: "flex-end", background: "var(--surface-2)", flexWrap: "wrap" }}>
              {!thumbGenBusy && !thumbGenResult && (
                <>
                  <button data-testid="thumbgen-missing" className="btn btn-sm" disabled={thumbGenMissingCount === 0} onClick={() => runThumbGen("missing")} style={{ padding: "6px 14px" }}>Generate missing ({thumbGenMissingCount})</button>
                  <button data-testid="thumbgen-all" className="btn btn-sm" disabled={thumbGenVideos.length === 0} onClick={() => runThumbGen("all")} style={{ padding: "6px 14px" }}>Regenerate all ({thumbGenVideos.length})</button>
                  <button data-testid="thumbgen-selected" className="btn btn-sm btn-outline-secondary" disabled={thumbGenSelectedKeys.length === 0} onClick={() => runThumbGen("all", thumbGenSelectedKeys)} style={{ padding: "6px 14px" }}>Generate selected ({thumbGenSelectedKeys.length})</button>
                </>
              )}
              <button data-testid="thumbgen-cancel" className="btn btn-sm btn-outline-secondary" onClick={closeThumbGen} style={{ padding: "6px 14px" }}>{thumbGenBusy || thumbGenResult ? "Close" : "Cancel"}</button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
