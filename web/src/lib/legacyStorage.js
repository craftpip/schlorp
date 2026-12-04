// The project used to be called "xdl": settings saved under "xdl_*" keys are
// moved to "schlorp_*" once, before anything reads them. Imported first in
// main.jsx so it runs before every other module.
(() => {
  try {
    const ls = window.localStorage;
    const old = [];
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (k && k.startsWith("xdl_")) old.push(k);
    }
    for (const k of old) {
      const next = `schlorp_${k.slice(4)}`;
      if (ls.getItem(next) === null) ls.setItem(next, ls.getItem(k));
      ls.removeItem(k);
    }
  } catch {}
})();
