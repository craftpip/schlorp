// Hand-drawn style SVG icons for tools and buttons.
const S = { stroke: "#4a3f5c", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" };

const ICONS = {
  hand: (
    <g {...S} fill="#ffe3c9">
      <path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12m0-6.5V4.5a1.5 1.5 0 0 1 3 0V12m0-6a1.5 1.5 0 0 1 3 0v6m0-3.5a1.5 1.5 0 0 1 3 0V15c0 4-3 6.5-6.5 6.5S8.5 19.5 7 17l-2.6-4.2a1.5 1.5 0 0 1 2.5-1.6L8 13" />
    </g>
  ),
  dig: (
    <g {...S}>
      <path d="M14 4l6 6" fill="none" />
      <path d="M17 7l-7.5 7.5" fill="none" stroke="#9a6b47" strokeWidth="2.4" />
      <path d="M9.5 14.5l-4.5 1-1 4.5 4.5-1z" fill="#c9d3df" />
      <path d="M3 21c2-1 5-1 7 0" fill="none" stroke="#b07a4e" />
    </g>
  ),
  raise: (
    <g {...S}>
      <path d="M2.5 20c3-6 6-8 9.5-8s6.5 2 9.5 8z" fill="#cfa77a" />
      <path d="M12 10V3m-3 3l3-3 3 3" fill="none" stroke="#5ca36a" strokeWidth="2" />
    </g>
  ),
  pipe: (
    <g {...S}>
      <rect x="2.5" y="9" width="19" height="6" rx="1.5" fill="#b9c7d6" />
      <rect x="2" y="8" width="3.5" height="8" rx="1" fill="#93a6ba" />
      <rect x="18.5" y="8" width="3.5" height="8" rx="1" fill="#93a6ba" />
      <path d="M8 12h7m-2-2l2 2-2 2" fill="none" stroke="#3d9ad6" />
    </g>
  ),
  pump: (
    <g {...S}>
      <rect x="4" y="9" width="11" height="11" rx="2.5" fill="#f4a77d" />
      <circle cx="9.5" cy="14.5" r="2.8" fill="#fff3e6" />
      <path d="M9.5 12.2v4.6M7.2 14.5h4.6" fill="none" />
      <path d="M15 12h3.5V5" fill="none" stroke="#3d9ad6" strokeWidth="2" />
      <path d="M16 7l2.5-2.5L21 7" fill="none" stroke="#3d9ad6" />
    </g>
  ),
  straw: (
    <g {...S}>
      <path d="M9 21V7.5C9 5 10.5 3.5 13 3.5h4" fill="none" stroke="#4a3f5c" strokeWidth="5" />
      <path d="M9 21V7.5C9 5 10.5 3.5 13 3.5h4" fill="none" stroke="#fff" strokeWidth="3" />
      <path d="M9 21V7.5C9 5 10.5 3.5 13 3.5h4" fill="none" stroke="#ff7fa6" strokeWidth="3" strokeDasharray="2.5 2.5" strokeLinecap="butt" />
    </g>
  ),
  filter: (
    <g {...S}>
      <ellipse cx="12" cy="13" rx="8.5" ry="7" fill="#e7c99c" />
      <path d="M6 10h12M5 13h14M6 16h12M9 7v12M12 6v14M15 7v12" fill="none" stroke="#a9875d" strokeWidth="1" />
      <path d="M12 2.5c1.5 1.8 1.5 3 0 4-1.5-1-1.5-2.2 0-4z" fill="#7fcf8a" />
    </g>
  ),
  gate: (
    <g {...S}>
      <rect x="3" y="4" width="3" height="17" rx="1" fill="#a7805e" />
      <rect x="18" y="4" width="3" height="17" rx="1" fill="#a7805e" />
      <rect x="6" y="9" width="12" height="9" fill="#d7ad80" />
      <path d="M6 12h12M6 15h12" fill="none" stroke="#9c7550" strokeWidth="1" />
      <path d="M2 4h20" fill="none" stroke="#6f523b" strokeWidth="2.2" />
    </g>
  ),
  sponge: (
    <g {...S}>
      <rect x="6" y="3" width="12" height="18" rx="3" fill="#ffe07a" />
      <rect x="6" y="13" width="12" height="8" rx="3" fill="#8fd0f5" />
      <circle cx="10" cy="7" r="1.2" fill="#d9a83a" stroke="none" />
      <circle cx="14" cy="9.5" r="1" fill="#d9a83a" stroke="none" />
      <circle cx="10.5" cy="11.5" r="1.1" fill="#d9a83a" stroke="none" />
    </g>
  ),
  spring: (
    <g {...S}>
      <ellipse cx="12" cy="17" rx="9" ry="4" fill="#cfd6dc" />
      <ellipse cx="12" cy="17" rx="5.5" ry="2.4" fill="#6fd0ee" />
      <path d="M12 3c2.5 3.2 3.5 5 3.5 6.6a3.5 3.5 0 0 1-7 0C8.5 8 9.5 6.2 12 3z" fill="#7fd6f5" />
    </g>
  ),
  hive: (
    <g {...S}>
      <path d="M5 19c0-2 .5-3 1.5-3.5C5.5 14.5 5.5 12 7 11c-.5-2 1-4 5-4s5.5 2 5 4c1.5 1 1.5 3.5.5 4.5 1 .5 1.5 1.5 1.5 3.5z" fill="#f3c35b" />
      <path d="M7 11h10M6.5 15.5h11" fill="none" stroke="#c98d2f" />
      <ellipse cx="12" cy="17" rx="1.6" ry="1.4" fill="#6a4423" />
      <path d="M12 7V4.5" fill="none" />
    </g>
  ),
  mud: (
    <g {...S}>
      <path d="M12 3c3 3.8 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0C6.5 10 9 6.8 12 3z" fill="#a7825a" />
      <circle cx="10" cy="13" r="1.2" fill="#7a5a3a" stroke="none" />
      <circle cx="13.5" cy="15.5" r="1" fill="#7a5a3a" stroke="none" />
    </g>
  ),
  vent: (
    <g {...S}>
      <path d="M2.5 21l6.5-11h6l6.5 11z" fill="#6c5c66" />
      <path d="M9 10c1 1.5 5 1.5 6 0" fill="#ff8a3a" />
      <path d="M11 7c-1-2 1-2.5 0-4.5M14 7.5c1-1.5-.5-2.5.5-4" fill="none" stroke="#a89aa6" />
      <path d="M11.5 11l-1.5 5 2.5-2 .5 4" fill="none" stroke="#ff8a3a" />
    </g>
  ),
  cloud: (
    <g {...S}>
      <path d="M7 15a4 4 0 0 1 .5-8A5.5 5.5 0 0 1 18 8.5a3.5 3.5 0 0 1-.5 6.5z" fill="#eef0fa" />
      <path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" fill="none" stroke="#5aaee8" />
    </g>
  ),
  house: (
    <g {...S}>
      <path d="M4.5 12.5C4.5 7 8 4 12 4s7.5 3 7.5 8.5z" fill="#ffb3c7" />
      <rect x="6" y="12" width="12" height="8" rx="2" fill="#fff6ea" />
      <path d="M10.5 20v-3.5a1.5 1.5 0 0 1 3 0V20" fill="#c99a70" />
    </g>
  ),
  erase: (
    <g {...S}>
      <path d="M4 15l8.5-8.5a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L13 18H7z" fill="#ffb3c0" />
      <path d="M8.5 10.5l5.5 5.5" fill="none" />
      <path d="M7 18h13" fill="none" />
    </g>
  ),
  undo: <path {...S} fill="none" strokeWidth="2.2" d="M9 7L4.5 11.5 9 16M5 11.5h9.5a5 5 0 0 1 0 10H12" />,
  pause: <g fill="#4a3f5c"><rect x="6" y="5" width="4.2" height="14" rx="1.6" /><rect x="13.8" y="5" width="4.2" height="14" rx="1.6" /></g>,
  play: <path fill="#4a3f5c" d="M7.5 5.2v13.6c0 .9 1 1.4 1.7.9l10-6.8a1.1 1.1 0 0 0 0-1.8l-10-6.8c-.7-.5-1.7 0-1.7.9z" />,
  restart: <path {...S} fill="none" strokeWidth="2.2" d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4v4.5H9" />,
  menu: <path {...S} fill="none" strokeWidth="2.4" d="M5 7h14M5 12h14M5 17h14" />,
  back: <path {...S} fill="none" strokeWidth="2.4" d="M14.5 5L8 12l6.5 7" />,
  close: <path {...S} fill="none" strokeWidth="2.4" d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  sound: (
    <g {...S} fill="none" strokeWidth="2">
      <path d="M4 9.5h3.5L12 5.5v13L7.5 14.5H4z" fill="#4a3f5c" />
      <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </g>
  ),
  music: (
    <g {...S} fill="#4a3f5c" strokeWidth="2">
      <path d="M9 17.5V6l10-2v11.5" fill="none" />
      <ellipse cx="7" cy="17.5" rx="2.6" ry="2.1" />
      <ellipse cx="17" cy="15.5" rx="2.6" ry="2.1" />
    </g>
  ),
  lock: (
    <g {...S} strokeWidth="2">
      <rect x="5.5" y="10.5" width="13" height="10" rx="2.5" fill="#d7cfe6" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" />
    </g>
  ),
  star: <path fill="currentColor" stroke="#4a3f5c" strokeWidth="1.2" strokeLinejoin="round" d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 16.8l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  coin: (
    <g>
      <circle cx="12" cy="12" r="9" fill="#ffd45e" stroke="#c98d2f" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="5.5" fill="none" stroke="#e8ac3f" strokeWidth="1.4" />
      <path d="M10.5 9.5c.5-1 3-1 3 .5s-3 1-3 2.6 2.5 1.6 3 .6" fill="none" stroke="#c98d2f" strokeWidth="1.3" strokeLinecap="round" />
    </g>
  ),
  drop: <path fill="#5ab8ee" stroke="#2f7fb8" strokeWidth="1.2" d="M12 3c3 3.8 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0C6.5 10 9 6.8 12 3z" />,
  honey: (
    <g stroke="#a86a20" strokeWidth="1.2">
      <path d="M6 9h12l-1 9.5a2 2 0 0 1-2 1.5H9a2 2 0 0 1-2-1.5z" fill="#f7b733" />
      <rect x="5.5" y="6" width="13" height="3" rx="1" fill="#d98a2b" />
    </g>
  ),
  heart: <path fill="#ff7fa6" stroke="#c84f78" strokeWidth="1.2" d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />,
  shield: <path fill="#9fd8a8" stroke="#3f8a55" strokeWidth="1.4" strokeLinejoin="round" d="M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6z" />,
  flag: (
    <g stroke="#4a3f5c" strokeWidth="1.6" strokeLinecap="round">
      <path d="M6 21V4" />
      <path d="M6 4.5c3-1.5 5 1.5 8 0s4 0 4 0v7s-1-1.5-4 0-5-1.5-8 0z" fill="#ff8fa3" />
    </g>
  ),
  sun: (
    <g stroke="#e59a2f" strokeWidth="1.8" strokeLinecap="round">
      <circle cx="12" cy="12" r="4.5" fill="#ffd45e" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </g>
  ),
  save: <path {...S} fill="#d7e8ff" d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" />,
  load: <path {...S} fill="none" strokeWidth="2" d="M12 4v11m-4-4l4 4 4-4M5 19h14" />,
  newmap: <path {...S} fill="none" strokeWidth="2" d="M4 17c3-6 5-6 8-2s5 3 8-3M4 7h6M7 4v6" />,
  drain: <path {...S} fill="none" strokeWidth="2" d="M5 8c2-2 4 2 7 0s5-2 7 0M5 13c2-2 4 2 7 0s5-2 7 0M12 16v5m-2.5-2.5L12 21l2.5-2.5" />,
};

export function Icon({ name, size = 24, color, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block", color, ...style }} aria-hidden="true">
      {ICONS[name] || null}
    </svg>
  );
}
