// Kitchen 1: fourteen handcrafted rooms for Schlorp: The Taste Lab.
//
// Rooms are built with a tiny grid builder so the geometry is easy to read
// and tweak. Tile legend:
//   #  solid kitchen tile        =  shelf (one-way, drop through with Down)
//   I  ice block (chili melts)   ~  water (ice freezes the surface)
//   C  cracked crate             S  hot stove top (burns unless chili)
//   ^  fork spikes               <  >  conveyor belts
//   1 2  pressure plates (salt / shockwave)  ->  open doors A / B
//   P  start   E  exit jar   o  goo drop   ?  hint sign
//   c chili  h honey  s soda  i ice  n salt (flavour items)

function build(w, h, fn) {
  const g = Array.from({ length: h }, () => Array(w).fill("."));
  const b = {
    w,
    h,
    fill(c0, r0, c1, r1, ch) {
      for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++)
        for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++)
          if (r >= 0 && r < h && c >= 0 && c < w) g[r][c] = ch;
    },
    set(c, r, ch) {
      if (r >= 0 && r < h && c >= 0 && c < w) g[r][c] = ch;
    },
  };
  b.fill(0, 0, w - 1, 0, "#");
  b.fill(0, h - 1, w - 1, h - 1, "#");
  b.fill(0, 0, 0, h - 1, "#");
  b.fill(w - 1, 0, w - 1, h - 1, "#");
  fn(b);
  return g.map((r) => r.join(""));
}

export const ROOMS = [
  {
    name: "Countertop Hop",
    par: 12,
    signs: ["{move} to wobble along, {jump} to hop. Slurp the pink goo drops, then dive into the jar!"],
    map: build(30, 12, (b) => {
      b.fill(1, 10, 28, 10, "#");
      b.set(1, 9, "P");
      b.set(3, 9, "?");
      b.fill(8, 9, 12, 9, "#");
      b.fill(9, 8, 12, 8, "#");
      b.fill(10, 7, 12, 7, "#");
      b.fill(13, 9, 15, 9, "^");
      b.fill(19, 9, 21, 9, "#");
      b.fill(20, 8, 21, 8, "#");
      b.fill(18, 6, 20, 6, "=");
      b.set(11, 6, "o");
      b.set(19, 5, "o");
      b.set(24, 7, "o");
      b.set(27, 9, "E");
    }),
  },
  {
    name: "Some Like It Hot",
    par: 13,
    signs: ["Slurp the chili! A hot belly melts ice blocks on touch."],
    map: build(30, 12, (b) => {
      b.fill(1, 10, 28, 10, "#");
      b.set(1, 9, "P");
      b.set(3, 9, "?");
      b.set(7, 9, "c");
      b.set(4, 9, "o");
      b.fill(14, 7, 16, 9, "I");
      b.set(15, 8, "o");
      b.fill(20, 1, 21, 9, "I");
      b.fill(24, 9, 26, 9, "I");
      b.set(25, 7, "o");
      b.set(27, 9, "E");
    }),
  },
  {
    name: "Sticky Fingers",
    par: 14,
    signs: ["Honey makes you sticky. Jump at a wall and hold toward it to cling; {up}/{down} climbs. Bump a ceiling while holding {up} to crawl along it."],
    map: build(24, 14, (b) => {
      b.fill(1, 12, 22, 12, "#");
      b.set(1, 11, "P");
      b.set(3, 11, "?");
      b.set(5, 11, "h");
      b.fill(10, 5, 10, 11, "#");
      b.set(9, 8, "o");
      b.fill(14, 5, 18, 5, "#");
      b.set(17, 4, "o");
      b.set(20, 10, "o");
      b.set(21, 11, "E");
    }),
  },
  {
    name: "Pop Fizz",
    par: 15,
    signs: ["Soda puts a spring in your wobble: super-sized jumps!"],
    map: build(28, 13, (b) => {
      b.fill(1, 11, 26, 11, "#");
      b.set(1, 10, "P");
      b.set(3, 10, "?");
      b.set(5, 10, "s");
      b.fill(12, 9, 16, 10, "#");
      b.fill(20, 6, 26, 10, "#");
      b.fill(10, 4, 12, 4, "=");
      b.set(11, 3, "o");
      b.set(14, 8, "o");
      b.set(24, 2, "o");
      b.set(23, 5, "E");
    }),
  },
  {
    name: "A Pinch of Salt",
    par: 15,
    signs: [
      "Salt rock makes you HEAVY: you sink plates down and shove cracked crates apart. But you can barely hop.",
      "Too heavy to hop? Spit it out with {spit}.",
    ],
    map: build(30, 11, (b) => {
      b.fill(1, 9, 28, 9, "#");
      b.set(1, 8, "P");
      b.set(3, 8, "?");
      b.set(6, 8, "n");
      b.set(8, 9, "1");
      b.fill(12, 1, 12, 8, "A");
      b.set(15, 8, "o");
      b.fill(17, 6, 17, 8, "C");
      b.set(19, 8, "?");
      b.fill(21, 7, 22, 8, "#");
      b.set(22, 5, "o");
      b.set(26, 6, "o");
      b.set(27, 8, "E");
    }),
  },
  {
    name: "Cold Feet",
    par: 14,
    signs: ["An ice cube in the belly freezes water into a path where you step. Fall in without one and it's back to the start."],
    map: build(30, 13, (b) => {
      b.fill(1, 9, 8, 11, "#");
      b.fill(9, 10, 23, 11, "~");
      b.fill(24, 8, 28, 11, "#");
      b.set(1, 8, "P");
      b.set(3, 8, "?");
      b.set(6, 8, "i");
      b.set(12, 8, "o");
      b.set(16, 7, "o");
      b.set(20, 6, "o");
      b.set(26, 7, "E");
    }),
  },
  {
    name: "Hot Plate",
    par: 15,
    signs: ["Stove tops burn... unless you're already full of chili. Conveyors push you around."],
    map: build(32, 11, (b) => {
      b.fill(1, 9, 30, 9, "#");
      b.set(1, 8, "P");
      b.set(3, 8, "?");
      b.set(5, 8, "c");
      b.fill(7, 7, 9, 7, "=");
      b.set(8, 4, "o");
      b.fill(12, 1, 25, 5, "#");
      b.fill(14, 9, 21, 9, "S");
      b.fill(22, 9, 25, 9, "<");
      b.set(17, 7, "o");
      b.fill(27, 1, 27, 8, "I");
      b.set(29, 6, "o");
      b.set(30, 8, "E");
    }),
  },
  {
    name: "Rocket Recipe",
    par: 13,
    signs: ["Some flavours are better together. Try holding two at once..."],
    map: build(36, 12, (b) => {
      b.fill(1, 10, 34, 10, "#");
      b.set(1, 9, "P");
      b.set(3, 9, "?");
      b.set(4, 9, "c");
      b.set(6, 9, "s");
      b.fill(11, 9, 19, 9, "^");
      b.set(15, 3, "o");
      b.set(24, 6, "o");
      b.fill(28, 1, 28, 9, "C");
      b.set(31, 8, "o");
      b.set(33, 9, "E");
    }),
  },
  {
    name: "The Deep End",
    par: 24,
    signs: ["Salty blobs sink like stones and can stroll along the bottom. Spit the salt to bob back up."],
    map: build(30, 15, (b) => {
      b.fill(1, 7, 6, 13, "#");
      b.fill(7, 8, 19, 13, "~");
      b.set(15, 14, "1");
      b.fill(20, 7, 28, 13, "#");
      b.fill(24, 1, 24, 6, "A");
      b.set(1, 6, "P");
      b.set(3, 6, "?");
      b.set(5, 6, "n");
      b.set(18, 13, "o");
      b.set(8, 11, "o");
      b.set(13, 6, "o");
      b.set(27, 6, "E");
    }),
  },
  {
    name: "Frost Grip",
    par: 19,
    signs: ["Honey slides right off ice. If only it were colder and stickier at the same time..."],
    map: build(24, 12, (b) => {
      b.fill(1, 10, 22, 10, "#");
      b.fill(1, 1, 1, 9, "I");
      b.fill(1, 1, 12, 1, "I");
      b.fill(14, 3, 22, 9, "#");
      b.fill(13, 3, 13, 9, "I");
      b.set(2, 9, "P");
      b.set(4, 9, "?");
      b.set(6, 9, "h");
      b.set(9, 9, "i");
      b.set(12, 6, "o");
      b.set(2, 4, "o");
      b.set(17, 2, "o");
      b.set(21, 2, "E");
    }),
  },
  {
    name: "Shake the Shelf",
    par: 16,
    signs: ["Heavy AND fizzy? Jump, then press {down} to slam. The shockwave reaches plates hidden under the floor."],
    map: build(32, 12, (b) => {
      b.fill(1, 8, 30, 10, "#");
      b.set(1, 7, "P");
      b.set(3, 7, "?");
      b.set(4, 7, "n");
      b.set(7, 7, "s");
      b.set(10, 9, ".");
      b.set(10, 10, "1");
      b.fill(14, 1, 14, 7, "A");
      b.fill(19, 6, 20, 7, "C");
      b.set(22, 9, ".");
      b.set(22, 10, "2");
      b.fill(26, 1, 26, 7, "B");
      b.set(11, 5, "o");
      b.set(20, 2, "o");
      b.set(28, 4, "o");
      b.set(29, 7, "E");
    }),
  },
  {
    name: "Steam Room",
    par: 25,
    signs: ["Hot and cold at once makes steam. Press {act} to puff up and float!"],
    map: build(22, 20, (b) => {
      b.set(1, 18, "P");
      b.set(3, 18, "?");
      b.set(5, 18, "c");
      b.set(7, 18, "i");
      b.fill(12, 18, 20, 18, "^");
      b.fill(12, 14, 20, 14, "=");
      b.fill(1, 9, 8, 9, "=");
      b.fill(9, 4, 20, 4, "=");
      b.fill(1, 4, 6, 4, "#");
      b.set(16, 11, "o");
      b.set(3, 6, "o");
      b.set(15, 2, "o");
      b.set(2, 3, "E");
    }),
  },
  {
    name: "Mise en Place",
    par: 40,
    signs: ["Your belly holds three. {spit} spits out the LAST flavour you slurped, so mind the order."],
    map: build(40, 16, (b) => {
      b.set(1, 14, "P");
      b.set(3, 14, "h");
      b.set(5, 14, "n");
      b.set(7, 14, "s");
      b.set(9, 14, "?");
      b.fill(10, 8, 21, 14, "#");
      b.set(16, 8, "1");
      b.set(18, 7, "i");
      b.fill(20, 1, 20, 7, "A");
      b.set(11, 5, "o");
      b.fill(22, 9, 28, 14, "~");
      b.set(25, 14, "o");
      b.fill(29, 7, 38, 14, "#");
      b.fill(29, 7, 29, 14, "I");
      b.set(31, 6, "c");
      b.fill(34, 1, 34, 6, "I");
      b.fill(35, 7, 37, 7, "S");
      b.set(36, 4, "o");
      b.set(38, 6, "E");
    }),
  },
  {
    name: "Head Chef",
    par: 38,
    signs: [
      "Final exam. Everything you've learned, in one big kitchen.",
      "Two recipes in one belly? Hold {up} while pressing {act} to steam instead of dash.",
    ],
    map: build(50, 22, (b) => {
      b.fill(1, 4, 36, 9, "#");
      b.fill(1, 16, 24, 20, "#");
      b.set(1, 15, "P");
      b.set(3, 15, "c");
      b.set(5, 15, "s");
      b.set(6, 15, "?");
      b.fill(8, 15, 14, 15, "^");
      b.set(11, 10, "o");
      b.fill(19, 10, 19, 15, "C");
      b.set(23, 15, "n");
      b.fill(25, 17, 33, 20, "~");
      b.set(29, 21, "1");
      b.set(31, 20, "o");
      b.fill(34, 16, 48, 20, "#");
      b.fill(36, 10, 36, 15, "A");
      b.set(38, 15, "i");
      b.set(40, 15, "?");
      b.fill(40, 9, 48, 9, "=");
      b.fill(37, 4, 48, 4, "=");
      b.set(40, 3, "n");
      b.set(30, 5, ".");
      b.set(30, 6, "2");
      b.fill(8, 4, 20, 4, "<");
      b.fill(24, 1, 24, 3, "B");
      b.set(45, 3, "o");
      b.set(3, 3, "E");
    }),
  },
];
