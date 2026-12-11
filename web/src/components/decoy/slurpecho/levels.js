// Slurp Echo levels. Map legend:
//   # wall   (space) void   . floor   S start   E exit drain   o goo drop
//   a b c pressure plates (pink / gold / violet channel)
//   A B C doors, open while their channel is on
//   X Y Z valves (reverse doors), open while their channel is OFF
//   1 2 3 bridges over a pit, out while their channel is on
//   l m n levers: flip their channel every time something steps on
//   * crate   _ pit   ~ gel pit (an echo can dive in and fill it)
//   > < ^ v pipes (carry whoever stands on them)
//   % & steam vents (out of phase with each other)
//   H membrane (echoes only)
// par = { moves, loops } is filled in from the solver (see the report).

export const DISTRICTS = [
  { id: 0, name: "The Sump", sub: "Where the drips begin", need: 0, hue: 172 },
  { id: 1, name: "Pressure Works", sub: "Crates, pipes and steam", need: 14, hue: 200 },
  { id: 2, name: "The Undertow", sub: "Echoes with weight", need: 32, hue: 262 },
];

export const LEVELS = [
  // ---------------- District 1: The Sump ----------------
  {
    id: "1-1", d: 0, name: "First Drip", loops: 1, ticks: 30, teach: "move",
    map: [
      "#########",
      "#S..#..o#",
      "#.#.#.#.#",
      "#o#...#E#",
      "#########",
    ],
  },
  {
    id: "1-2", d: 0, name: "Hold the Door", loops: 2, ticks: 14, teach: "echo",
    map: [
      "##############",
      "#a...S...Ao.E#",
      "##############",
    ],
  },
  {
    id: "1-3", d: 0, name: "Two Hands", loops: 3, ticks: 14, teach: "echoes",
    map: [
      "###########",
      "#a#######b#",
      "#.#######.#",
      "#....S....#",
      "#####A#####",
      "#####B#####",
      "#####o#####",
      "#####E#####",
      "###########",
    ],
  },
  {
    id: "1-4", d: 0, name: "The Errand", loops: 2, ticks: 12, teach: "tried",
    map: [
      "###########",
      "#o..A..S..#",
      "#######.#.#",
      "#######a#.#",
      "#########E#",
      "###########",
    ],
  },
  {
    id: "1-5", d: 0, name: "Valve", loops: 2, ticks: 12, teach: "valve",
    map: [
      "###########",
      "#E.A.S.X.o#",
      "#####.#####",
      "#####a#####",
      "###########",
    ],
  },
  {
    id: "1-6", d: 0, name: "Lever Pull", loops: 2, ticks: 12, teach: "lever",
    map: [
      "###########",
      "#####E#####",
      "#####A#####",
      "#l...S.X.o#",
      "###########",
    ],
  },
  {
    id: "1-7", d: 0, name: "Relay", loops: 2, ticks: 16,
    map: [
      "###########",
      "#b.A...a.o#",
      "#####.#####",
      "#E.B.S#####",
      "###########",
    ],
  },
  {
    id: "1-8", d: 0, name: "Sump Heart", loops: 3, ticks: 18,
    map: [
      "#############",
      "#o.A.....B.o#",
      "#####.#.#####",
      "#####a#b#####",
      "#####.#.#####",
      "#E.X.S......#",
      "#############",
    ],
  },
  // ---------------- District 2: Pressure Works ----------------
  {
    id: "2-1", d: 1, name: "Heavy Lid", loops: 2, ticks: 18, teach: "crate",
    map: [
      "##########",
      "#.*.a#..b#",
      "#....S..##",
      "####A#####",
      "####B#####",
      "####o#####",
      "####E#####",
      "##########",
    ],
  },
  {
    id: "2-2", d: 1, name: "Bridgework", loops: 2, ticks: 18, teach: "bridge",
    map: [
      "############",
      "#a....S.1..#",
      "#########*.#",
      "######Eo._.#",
      "############",
    ],
  },
  {
    id: "2-3", d: 1, name: "Downpipe", loops: 2, ticks: 16, teach: "pipe",
    map: [
      "############",
      "#S..>>>>o..#",
      "#.########A#",
      "#a########.#",
      "##########E#",
      "############",
    ],
  },
  {
    id: "2-4", d: 1, name: "Steam Shift", loops: 2, ticks: 20, teach: "vent",
    map: [
      "#############",
      "#S...%.&.AoE#",
      "#.###########",
      "#a###########",
      "#############",
    ],
  },
  {
    id: "2-5", d: 1, name: "Shove Off", loops: 2, ticks: 14,
    map: [
      "###########",
      "#o.A...S..#",
      "#####@#.#.#",
      "#####.#.#X#",
      "#####...#E#",
      "###########",
    ],
  },
  {
    id: "2-6", d: 1, name: "Pipe Dream", loops: 2, ticks: 16,
    map: [
      "###########",
      "#l<<<<S...#",
      "#.#######v#",
      "#o#####E.v#",
      "#######X..#",
      "###########",
    ],
  },
  {
    id: "2-7", d: 1, name: "Boiler Room", loops: 3, ticks: 20,
    map: [
      "#############",
      "#a.%...S..&b#",
      "#######.#####",
      "#######A#####",
      "#######B#####",
      "#####E.o#####",
      "#############",
    ],
  },
  {
    id: "2-8", d: 1, name: "Works Engine", loops: 3, ticks: 22,
    map: [
      "#############",
      "#b._.*..S>>.#",
      "########.##.#",
      "#E..%B..A##a#",
      "#############",
    ],
  },
  // ---------------- District 3: The Undertow ----------------
  {
    id: "3-1", d: 2, name: "Membrane", loops: 2, ticks: 12, teach: "membrane",
    map: [
      "##########",
      "#S...H.o.#",
      "#.########",
      "#..E######",
      "##########",
    ],
  },
  {
    id: "3-2", d: 2, name: "Sinkhole", loops: 2, ticks: 12, teach: "gel",
    map: [
      "############",
      "#S...~..o.E#",
      "############",
    ],
  },
  {
    id: "3-3", d: 2, name: "Flip Side", loops: 2, ticks: 14,
    map: [
      "###########",
      "#l.H..S.X.o#",
      "######.####",
      "######A####",
      "######E####",
      "###########",
    ],
  },
  {
    id: "3-4", d: 2, name: "Deep End", loops: 3, ticks: 14,
    map: [
      "##########",
      "#S.~.~.oE#",
      "##########",
    ],
  },
  {
    id: "3-5", d: 2, name: "Through the Skin", loops: 2, ticks: 14,
    map: [
      "###########",
      "#S..H.a...#",
      "#.#####.###",
      "#.#####~###",
      "#...A..o.E#",
      "###########",
    ],
  },
  {
    id: "3-6", d: 2, name: "Hot Gel", loops: 2, ticks: 18,
    map: [
      "############",
      "#S.&..~..oE#",
      "#.##########",
      "#a##########",
      "############",
    ],
  },
  {
    id: "3-7", d: 2, name: "Undertow", loops: 3, ticks: 18,
    map: [
      "############",
      "#o.H..S....l#",
      "#####.######",
      "#####~######",
      "#E.X..######",
      "############",
    ],
  },
  {
    id: "3-8", d: 2, name: "The Last Drain", loops: 3, ticks: 22,
    map: [
      "#############",
      "#o..H...a...#",
      "####.#####.##",
      "#S..........b#",
      "####~#####.##",
      "#E..B..~..oX#",
      "#############",
    ],
  },
];

export const TEACH = {
  move: { title: "Slurp the goo", text: "Move with the arrows or WASD (swipe on a phone). Slurp every goo drop, then dive into the drain." },
  echo: { title: "Echoes", text: "Press R to rewind. The loop you just played becomes an echo that repeats your exact moves, in step with you. When its moves run out, it waits where it stopped." },
  echoes: { title: "More loops, more echoes", text: "Each rewind adds another echo. Every echo replays its own loop alongside you." },
  tried: { title: "Echoes replay what you tried", text: "An echo repeats the keys you pressed, even the steps that bumped. Walk into a closed door now, and your echo walks through it later, if someone holds it open." },
  valve: { title: "Valves", text: "A valve is the opposite of a door: it is open while its plate is up, and shuts while the plate is pressed." },
  lever: { title: "Levers", text: "A lever flips its colour every time anyone steps onto it. It stays flipped until stepped on again." },
  crate: { title: "Crates", text: "Walk into a crate to push it. Crates hold plates down and fill pits. Echoes push crates too." },
  bridge: { title: "Bridges and pits", text: "A bridge slides out over the pit while its plate is pressed. A crate pushed into a pit fills it for good." },
  pipe: { title: "Pipes", text: "Pipes carry whoever steps on them to the end of the flow. You cannot walk against them." },
  vent: { title: "Steam vents", text: "Vents fire in a rhythm (watch the timeline). You can't step into steam, and standing on a vent when it fires ends the loop. Space waits a tick." },
  membrane: { title: "Membranes", text: "Only echoes can pass a membrane. Bump into it, and your echo will slip through." },
  gel: { title: "Gel pits", text: "You can't cross gel. But an echo that steps in sinks and sets solid, a bridge for everyone after it. That echo is spent." },
};
