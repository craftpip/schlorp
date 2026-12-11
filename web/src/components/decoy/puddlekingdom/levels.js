// The 16 handcrafted levels (two regions) plus the sandbox template.
// Coordinates are in tiles; x to the right, y down.
import { buildTerrain } from "./terrain.js";

export const REGIONS = [
  { id: "meadow", name: "Meadow", blurb: "Soft hills, honey bees and the first puddling villages." },
  { id: "volcano", name: "Volcano Isles", blurb: "Hot rock, salty sea and lava you can turn into land." },
];

const M = { W: 36, H: 24 };

export const LEVELS = [
  // ---------------- Meadow ----------------
  {
    id: "m1", region: 0, name: "First Sip", ...M, seed: 11, base: 4,
    terrain: [["tilt", -0.035, 0.0], ["noise", 0.22], ["basin", 7, 7, 2.8, 1.3], ["trench", [[6, 6], [3, 3]], 1.0, 0.75], ["basin", 26, 15, 2.6, 1.6], ["paint", "sand", "circle", 26, 15, 2.4], ["paint", "sand", "circle", 7, 7, 2.4], ["hill", 30, 5, 4, 1.4], ["hill", 14, 20, 4, 1.0]],
    sources: [{ kind: "spring", x: 7, y: 7, rate: 0.75 }, { kind: "sink", x: 3, y: 3 }],
    houses: [{ x: 22, y: 12, n: 1 }, { x: 29, y: 12, n: 1 }, { x: 28, y: 19, n: 1 }],
    tools: ["dig"], budget: 45, par: 30,
    goals: [{ type: "happy", count: 3, time: 20 }],
    bonus: { type: "time", t: 75, text: "Finish within 75 seconds" },
    intro: "The spring's water spills away into a sinkhole. Dig a channel so it runs to the village hollow instead.",
    hint: "Drag with Dig from the spring pool to the hollow by the houses. Hold to dig deeper.",
  },
  {
    id: "m2", region: 0, name: "Hold the Line", ...M, seed: 23, base: 5,
    terrain: [["tilt", 0, -0.13], ["noise", 0.2], ["trench", [[16, -1], [15, 5], [19, 11], [17, 17], [18, 25]], 1.6, 1.0], ["basin", 18, 11, 3.4, 0.7, 1.8], ["paint", "sand", "line", [[16, -1], [15, 5], [19, 11], [17, 17], [18, 25]], 1.2], ["hill", 7, 6, 5, 1.2], ["hill", 30, 18, 5, 1.2]],
    sources: [{ kind: "spring", x: 15, y: 2, rate: 0.9 }, { kind: "sink", x: 18, y: 22, rate: 3 }],
    houses: [{ x: 12, y: 10, n: 1 }, { x: 24, y: 12, n: 1 }, { x: 13, y: 14, n: 1 }, { x: 23, y: 8, n: 1 }],
    gauge: { x: 18, y: 12, line: null, above: 1.0 },
    tools: ["dig", "raise"], budget: 30, par: 16,
    goals: [{ type: "fill", hold: 5 }],
    fail: { maxLost: 0 },
    bonus: { type: "noFlood", text: "No house gets wet" },
    intro: "The stream rushes past the village. Build a dam below the pond so it fills up to the line.",
    hint: "Use Raise across the stream just below the pond. A dam must be higher than the water it holds.",
  },
  {
    id: "m3", region: 0, name: "Festival Pond", ...M, seed: 31, base: 5,
    terrain: [["tilt", 0.0, -0.06], ["noise", 0.15], ["basin", 10, 5, 3.2, 1.6], ["ridge", [[3, 10], [19, 10]], 1.1, 1.4, 0.6], ["paint", "rock", "line", [[3, 10], [19, 10]], 0.9], ["trench", [[11.5, 6], [11.5, 11.5], [13.5, 12.5], [17, 13]], 0.8, 1.6, 0.5], ["flat", [[11.5, 8], [11.5, 11.5]], 0.6, 3.5, 0.3], ["basin", 20, 14, 3.4, 1.4], ["trench", [[23, 16], [27, 19], [30, 21]], 1.0, 0.8], ["basin", 30, 21, 2.2, 0.6], ["trench", [[9, 4], [3, 3]], 1.0, 1.5], ["hill", 30, 6, 5, 1.5], ["paint", "sand", "circle", 20, 14, 2.8]],
    sources: [{ kind: "spring", x: 10, y: 5, rate: 1.5 }, { kind: "sink", x: 3, y: 3, rate: 3 }],
    houses: [{ x: 29, y: 21, kind: "bakery", n: 1 }, { x: 16, y: 17, n: 1 }, { x: 24, y: 10, n: 1 }],
    built: [{ kind: "gate", x: 11, y: 10, open: false }],
    gauge: { x: 20, y: 14, above: 1.15 },
    lanterns: [[17, 11], [23, 18], [16, 14]],
    tools: ["gate", "raise", "dig"], budget: 20, par: 5,
    goals: [{ type: "fill", hold: 5 }],
    fail: { bakery: true },
    bonus: { type: "allHappy", text: "Every puddling happy at the end" },
    intro: "Fill the festival pond to the line for tonight's lanterns, but don't let it spill into the bakery!",
    hint: "Tap the gate with the Hand to open it. Close it again when the water reaches the line.",
  },
  {
    id: "m4", region: 0, name: "Under the Hill", ...M, seed: 47, base: 4.5,
    terrain: [["tilt", -0.06, 0], ["noise", 0.2], ["ridge", [[17, -2], [18, 8], [16, 15], [18, 26]], 1.8, 3.2, 1.4], ["paint", "rock", "line", [[17, -2], [18, 8], [16, 15], [18, 26]], 1.9], ["basin", 9, 12, 3.6, 1.4], ["trench", [[6, 10], [3, 6]], 0.9, 0.9], ["basin", 26, 13, 2.2, 1.2], ["paint", "sand", "circle", 9, 12, 3]],
    sources: [{ kind: "spring", x: 8, y: 12, rate: 0.85 }, { kind: "sink", x: 3, y: 6, rate: 3 }],
    houses: [{ x: 23, y: 9, n: 1 }, { x: 30, y: 11, n: 1 }, { x: 24, y: 17, n: 1 }, { x: 30, y: 16, n: 1 }],
    tools: ["pipe", "dig", "raise"], budget: 25, par: 12,
    goals: [{ type: "happy", count: 4, time: 30 }],
    bonus: { type: "time", t: 70, text: "Finish within 70 seconds" },
    intro: "A wall of rock stands between the lake and the village. Rock can't be dug, but a pipe can go underneath.",
    hint: "Drag a Pipe from the lake to the village hollow. Liquid runs from the higher end to the lower one.",
  },
  {
    id: "m5", region: 0, name: "Uphill Thirst", ...M, seed: 53, base: 3,
    terrain: [["noise", 0.2], ["mesa", 26, 12, 8.5, 2.8, 2.2], ["basin", 22.5, 12.5, 2.0, 1.1, 1.2], ["basin", 10, 13, 3.4, 1.3], ["trench", [[8, 16], [4, 21]], 0.9, 0.9], ["paint", "sand", "circle", 10, 13, 3.0], ["paint", "rock", "circle", 30, 6, 2]],
    sources: [{ kind: "spring", x: 9, y: 11, rate: 0.9 }, { kind: "sink", x: 4, y: 21, rate: 3 }],
    houses: [{ x: 23, y: 9, n: 1 }, { x: 28, y: 9, n: 1 }, { x: 30, y: 13, n: 1 }, { x: 26, y: 17, n: 1 }, { x: 29, y: 17, n: 1 }],
    tools: ["pump", "straw", "dig", "raise"], budget: 40, par: 26,
    goals: [{ type: "happy", count: 5, time: 40 }],
    bonus: { type: "allHappy", text: "Everyone happy at the end" },
    intro: "The village sits up on a plateau, far above the lake. Water won't flow uphill on its own.",
    hint: "Pump from the lake into the little cistern. Straws let far-off houses drink from it.",
  },
  {
    id: "m6", region: 0, name: "Sweet Trickle", ...M, seed: 61, base: 4,
    terrain: [["tilt", -0.07, -0.05], ["noise", 0.2], ["hill", 5, 4, 3.5, 1.6], ["basin", 5, 4, 1.2, 0.6, 0.8], ["trench", [[2, 13], [12, 12], [20, 13], [24, 9], [27, -1]], 1.1, 0.9], ["basin", 7, 12, 2, 0.6], ["paint", "sand", "line", [[2, 13], [12, 12], [20, 13], [24, 9], [27, -1]], 0.9]],
    sources: [{ kind: "hive", x: 5, y: 4, rate: 0.34 }, { kind: "spring", x: 2, y: 13, rate: 0.7 }, { kind: "sink", x: 27, y: 1, rate: 3 }],
    houses: [{ x: 26, y: 17, n: 1 }, { x: 31, y: 16, n: 1 }, { x: 30, y: 21, n: 1 }, { x: 22, y: 15, n: 1 }],
    jar: { x: 28, y: 18 },
    needs: { thirst: true, hunger: true },
    tools: ["dig", "raise", "pipe"], budget: 45, par: 30, dayLength: 240,
    goals: [{ type: "deliver", amount: 10 }],
    fail: { timeLimit: 240 },
    bonus: { type: "jar", amount: 13, text: "Fill the jar with 13 honey" },
    intro: "Bring honey from the hill hive to the village jar before sunset. Honey is thick and slow. Keep it out of the stream, or it washes away!",
    hint: "Dig a path for the honey that crosses the stream with a pipe, or dam the stream where they meet.",
  },
  {
    id: "m7", region: 0, name: "Muddy Waters", ...M, seed: 71, base: 5,
    terrain: [["tilt", 0, -0.08], ["noise", 0.18], ["trench", [[8, -1], [11, 6], [17, 11]], 1.2, 0.9], ["basin", 21, 13, 3.3, 1.2], ["trench", [[24, 16], [27, 20], [28, 25]], 1.0, 0.8], ["hill", 31, 4, 3, 1.4], ["basin", 31, 4, 1.0, 0.5, 0.8], ["basin", 28, 8, 1.4, 0.5, 1.0], ["paint", "sand", "circle", 21, 13, 3]],
    sources: [{ kind: "mud", x: 8, y: 1, rate: 0.95 }, { kind: "hive", x: 31, y: 4, rate: 0.22 }, { kind: "sink", x: 28, y: 23, rate: 3 }],
    houses: [{ x: 13, y: 12, n: 1 }, { x: 26, y: 11, n: 1 }, { x: 16, y: 15, n: 1 }, { x: 26, y: 15, n: 1 }, { x: 21, y: 18, n: 1 }, { x: 22, y: 8, n: 1 }],
    jar: { x: 20, y: 7 },
    needs: { thirst: true, hunger: true },
    tools: ["filter", "dig", "raise", "straw", "pipe"], budget: 40, par: 24,
    goals: [{ type: "happy", count: 6, time: 45 }],
    bonus: { type: "noFlood", text: "No house gets wet" },
    intro: "The only spring here runs muddy brown, and nobody drinks mud. The puddlings are hungry too.",
    hint: "A Filter on the stream cleans the water flowing past. Lead the hive's honey to the jar: it feeds the whole village.",
  },
  {
    id: "m8", region: 0, name: "Storm Over Meadow", ...M, seed: 83, base: 4,
    terrain: [["noise", 0.25], ["basin", 18, 12, 8, 1.1, 4], ["hill", 4, 4, 4, 1.5], ["hill", 32, 20, 4, 1.5], ["hill", 30, 3, 3, 1.0], ["mesa", 18.5, 12.5, 1.4, 0.8, 0.8], ["mesa", 14.5, 14.5, 1.2, 0.75, 0.8], ["mesa", 22.5, 10.5, 1.2, 0.75, 0.8], ["mesa", 15.5, 9.5, 1.2, 0.75, 0.8]],
    sources: [{ kind: "spring", x: 20, y: 15, rate: 0.15 }, { kind: "sink", x: 34, y: 13, rate: 4 }],
    clouds: [
      { t: 14, dur: 28, x0: 8, y0: 6, x1: 20, y1: 12, r: 5, rate: 0.05 },
      { t: 48, dur: 30, x0: 28, y0: 16, x1: 16, y1: 10, r: 5.5, rate: 0.055 },
      { t: 84, dur: 32, x0: 18, y0: 3, x1: 18, y1: 18, r: 6.5, rate: 0.06 },
    ],
    houses: [{ x: 18, y: 12, n: 2 }, { x: 14, y: 14, n: 1 }, { x: 22, y: 10, n: 1 }, { x: 15, y: 9, n: 1 }],
    tools: ["dig", "raise", "sponge", "pipe", "gate"], budget: 50, par: 32,
    goals: [{ type: "survive", time: 120 }],
    fail: { maxLost: 0 },
    bonus: { type: "noFlood", text: "No house gets wet" },
    intro: "Storm clouds are coming. The village sits in a bowl. Make sure no house is washed away.",
    hint: "Dig a drain out of the bowl, or place Sponge towers near houses to soak up the floods.",
  },

  // ---------------- Volcano Isles ----------------
  {
    id: "v1", region: 1, name: "Ember Shore", ...M, seed: 101, base: 1.0, soil: "ash",
    terrain: [["mesa", 18, 12, 15, 2.4, 5], ["tilt", -0.04, -0.03], ["hill", 14.5, 8.5, 4, 2.6], ["trench", [[15.5, 9.5], [19, 12], [23, 14]], 1.3, 0.7], ["basin", 24.5, 14.5, 1.6, 0.8], ["noise", 0.2], ["below", 2.5, "sand"], ["paint", "grass", "circle", 24, 14, 4]],
    sea: { level: 2.0 },
    sources: [{ kind: "vent", x: 14, y: 8, rate: 0.55, start: 8 }, { kind: "spring", x: 24, y: 14, rate: 0.25 }],
    houses: [{ x: 20, y: 13, n: 1 }, { x: 27, y: 12, n: 1 }, { x: 21, y: 16, n: 1 }, { x: 26, y: 17, n: 1 }],
    tools: ["dig", "raise"], budget: 35, par: 22, dayLength: 150,
    goals: [{ type: "survive", time: 100 }],
    fail: { maxLost: 0 },
    bonus: { type: "allHappy", text: "Everyone happy at the end" },
    intro: "The old vent is waking up! Lava burns houses. Guide it down to the sea, where it cools into stone.",
    hint: "Dig a channel from the vent to the shore, or raise a wall to turn the lava aside.",
  },
  {
    id: "v2", region: 1, name: "Stone Step", ...M, seed: 113, base: 1.35, soil: "ash",
    terrain: [["mesa", 8, 12, 9, 2.1, 4], ["mesa", 26, 12, 6.5, 2.0, 3], ["hill", 5.5, 12.5, 3.5, 2.4], ["basin", 5.5, 12.5, 1.1, 0.6, 0.8], ["trench", [[6, 12.5], [12, 12.5]], 1.1, 0.9], ["basin", 12, 12.5, 1.8, 0.4], ["basin", 27.5, 11.5, 1.4, 0.6], ["noise", 0.12], ["below", 2.5, "sand"], ["paint", "grass", "circle", 27, 12, 4]],
    sea: { level: 2.0 },
    sources: [{ kind: "vent", x: 5, y: 12, rate: 0.6, start: 4 }, { kind: "spring", x: 27, y: 11, rate: 0.2 }],
    houses: [{ x: 27, y: 9, n: 1 }, { x: 28, y: 14, n: 1 }, { x: 25, y: 14, n: 1 }],
    tools: ["dig", "raise", "gate"], budget: 40, par: 24,
    goals: [{ type: "bridge", from: [9, 9], to: [24, 12] }],
    bonus: { type: "time", t: 135, text: "Bridge within 135 seconds" },
    intro: "The island village is cut off by the strait. Lava meeting water sets into stone: build them a bridge!",
    hint: "Lava pools in the hollow by the shore. Dig through the rim so it pours onto the shallow sandbar in the strait.",
  },
  {
    id: "v3", region: 1, name: "Steam Garden", ...M, seed: 127, base: 1.0, soil: "ash",
    terrain: [["mesa", 18, 12, 15, 2.4, 5], ["ridge", [[12.5, 1], [12.5, 23]], 1.2, 2.0, 0.8], ["paint", "rock", "line", [[12.5, 1], [12.5, 23]], 1.2], ["mesa", 7.5, 12.5, 4.5, 1.3, 2], ["basin", 8.5, 12.5, 2.2, 0.9], ["hill", 23.5, 5.5, 3.2, 2.4], ["trench", [[23.5, 7], [22.5, 10], [22, 12]], 1.2, 0.6], ["noise", 0.18], ["below", 2.5, "sand"], ["paint", "grass", "circle", 21, 15, 5]],
    sea: { level: 2.0 },
    sources: [{ kind: "spring", x: 8, y: 12, rate: 0.8 }, { kind: "sink", x: 4, y: 16, rate: 1 }, { kind: "vent", x: 23, y: 5, rate: 0.45, start: 10 }],
    houses: [{ x: 18, y: 12, n: 1 }, { x: 22, y: 14, n: 1 }, { x: 17, y: 16, n: 1 }, { x: 25, y: 16, n: 1 }, { x: 21, y: 19, n: 1 }, { x: 16, y: 9, n: 1 }],
    tools: ["pipe", "dig", "raise", "straw", "gate"], budget: 45, par: 32, dayLength: 240,
    goals: [{ type: "happy", count: 6, time: 45 }],
    fail: { maxLost: 0 },
    bonus: { type: "noFlood", text: "No house gets wet" },
    intro: "Fresh water lies behind the rock wall, and the vent above the village will wake soon. Bring water in and keep the lava out.",
    hint: "Pipe water through the rock into a hollow you dig. The lava will follow the gully from the north-east.",
  },
  {
    id: "v4", region: 1, name: "Honey Isle", ...M, seed: 131, base: 1.0, soil: "ash",
    terrain: [["mesa", 11, 13, 9, 2.6, 4], ["mesa", 27.5, 8.5, 5.5, 3.3, 2.5], ["basin", 26.5, 9.5, 2.0, 0.8, 1.2], ["basin", 7.5, 12.5, 1.6, 0.7], ["noise", 0.15], ["below", 2.5, "sand"], ["paint", "grass", "circle", 10, 14, 6], ["paint", "grass", "circle", 28, 8, 3.5]],
    sea: { level: 2.0 },
    sources: [{ kind: "hive", x: 27, y: 9, rate: 0.4 }, { kind: "spring", x: 7, y: 12, rate: 0.3 }],
    houses: [{ x: 9, y: 16, n: 1 }, { x: 13, y: 16, n: 1 }, { x: 5, y: 15, n: 1 }, { x: 11, y: 9, n: 1 }],
    jar: { x: 15, y: 12 },
    needs: { thirst: true, hunger: true },
    tools: ["pipe", "pump", "dig", "raise"], budget: 30, par: 14, dayLength: 240,
    goals: [{ type: "deliver", amount: 22 }],
    fail: { timeLimit: 240 },
    bonus: { type: "time", t: 160, text: "Deliver within 160 seconds" },
    intro: "The bees live on a little islet across salty water. Get their honey to the village jar before sunset.",
    hint: "Pipes run under the sea. Honey pools in the islet's hollow: pipe it from there toward the jar.",
  },
  {
    id: "v5", region: 1, name: "Rising Tide", ...M, seed: 149, base: 1.0, soil: "ash",
    terrain: [["mesa", 18, 12, 10, 1.7, 4], ["hill", 18, 12, 5, 0.5], ["mesa", 16.5, 10.5, 1, 0.35, 0.6], ["mesa", 20.5, 10.5, 1, 0.35, 0.6], ["mesa", 16.5, 14.5, 1, 0.35, 0.6], ["mesa", 20.5, 14.5, 1, 0.35, 0.6], ["basin", 18.5, 12.5, 1.2, 0.5, 0.8], ["noise", 0.1], ["below", 2.7, "sand"], ["paint", "grass", "circle", 18, 12, 4.5]],
    sea: { level: 2.0, tide: { t0: 15, dur: 90, rise: 1.7 } },
    sources: [{ kind: "spring", x: 18, y: 12, rate: 0.06 }],
    clouds: [{ t: 60, dur: 40, x0: 10, y0: 8, x1: 26, y1: 14, r: 6, rate: 0.05 }],
    houses: [{ x: 16, y: 10, n: 1 }, { x: 20, y: 10, n: 1 }, { x: 16, y: 14, n: 1 }, { x: 20, y: 14, n: 1 }],
    tools: ["raise", "sponge", "pump", "dig"], budget: 100, par: 80,
    goals: [{ type: "survive", time: 130 }],
    fail: { maxLost: 0 },
    bonus: { type: "allHappy", text: "Everyone happy at the end" },
    intro: "The tide is rising tonight, and rain is on the way. Build a sea wall around the village.",
    hint: "Raise a ring of earth around the houses before the water comes. Sponges or a pump can bail out the rain.",
  },
  {
    id: "v6", region: 1, name: "Twin Vents", ...M, seed: 157, base: 1.0, soil: "ash",
    terrain: [["mesa", 18, 12, 15, 2.5, 5], ["tilt", 0, -0.05], ["hill", 11.5, 7.5, 3.0, 2.0], ["hill", 25.5, 7.5, 3.0, 2.0], ["basin", 11.5, 7.5, 1.0, 0.7, 0.6], ["basin", 25.5, 7.5, 1.0, 0.7, 0.6], ["trench", [[11.5, 7.5], [13.5, 12], [14.5, 15]], 1.0, 0.9], ["trench", [[25.5, 7.5], [23.5, 12], [22.5, 15]], 1.0, 0.9], ["basin", 18.5, 11, 2.6, 1.0], ["noise", 0.18], ["below", 2.6, "sand"], ["paint", "grass", "circle", 18, 16, 5]],
    sea: { level: 2.0 },
    sources: [{ kind: "vent", x: 11, y: 7, rate: 0.55, start: 10 }, { kind: "vent", x: 25, y: 7, rate: 0.55, start: 40 }, { kind: "spring", x: 18, y: 10, rate: 0.3 }],
    houses: [{ x: 14, y: 15, n: 1 }, { x: 18, y: 15, n: 1 }, { x: 22, y: 15, n: 1 }, { x: 16, y: 18, n: 1 }, { x: 21, y: 18, n: 1 }],
    tools: ["dig", "raise", "gate", "pipe"], budget: 45, par: 30,
    goals: [{ type: "survive", time: 120 }],
    fail: { maxLost: 0 },
    bonus: { type: "allHappy", text: "Everyone happy at the end" },
    intro: "Two vents, one village. The west vent wakes first, the east one later. Lava that reaches water turns to stone.",
    hint: "Turn each flow aside with a wall, or dig it a path down to the sea.",
  },
  {
    id: "v7", region: 1, name: "Lantern Festival", ...M, seed: 163, base: 1.0, soil: "ash",
    terrain: [["mesa", 18, 12, 15, 2.5, 5], ["hill", 28.5, 5.5, 3.0, 2.0], ["basin", 28.5, 5.5, 0.9, 0.6, 0.6], ["trench", [[28.5, 5.5], [26, 9], [24, 12]], 1.0, 0.8], ["hill", 10.5, 6.5, 3, 1.4], ["basin", 10.5, 7, 1.7, 0.6, 0.8], ["basin", 13.5, 13.5, 2.4, 1.0], ["noise", 0.15], ["below", 2.7, "sand"], ["paint", "grass", "circle", 19, 14, 6]],
    sea: { level: 2.0 },
    sources: [{ kind: "mud", x: 13, y: 13, rate: 0.6 }, { kind: "hive", x: 10, y: 6, rate: 0.3 }, { kind: "vent", x: 28, y: 5, rate: 0.45, start: 30 }],
    houses: [{ x: 18, y: 11, n: 1 }, { x: 21, y: 13, n: 1 }, { x: 17, y: 16, n: 1 }, { x: 21, y: 17, n: 1 }],
    grow: { every: 8, n: 1, plots: [[19, 9], [23, 15], [19, 19], [16, 10], [23, 11], [15, 18], [24, 18]] },
    lanterns: [[19, 14], [16, 13], [23, 14], [19, 17]],
    jar: { x: 19, y: 13 },
    needs: { thirst: true, hunger: true },
    tools: ["filter", "pipe", "dig", "raise", "straw", "gate", "pump"], budget: 60, par: 40, dayLength: 220,
    goals: [{ type: "happy", count: 8, time: 30 }],
    fail: { maxLost: 1 },
    bonus: { type: "grow", houses: 10, text: "Grow the village to 10 houses" },
    intro: "Tonight is the Lantern Festival! Keep the puddlings fed and watered and the village grows. 8 happy puddlings light the square.",
    hint: "Filter the muddy pond, lead honey from the hive to the jar, and mind the vent in the east.",
  },
  {
    id: "v8", region: 1, name: "The Caldera", W: 44, H: 30, seed: 179, base: 1.35, soil: "ash",
    terrain: [["mesa", 11, 15, 10, 2.2, 4], ["mesa", 32.5, 15, 8, 2.1, 3], ["hill", 10.5, 11.5, 3.5, 2.4], ["basin", 10.5, 11.5, 1.1, 0.7, 0.8], ["trench", [[10.5, 11.5], [13, 13.5], [16, 14.5]], 1.1, 0.9], ["basin", 16, 14.5, 1.7, 0.4], ["basin", 34.5, 18.5, 1.8, 0.9], ["hill", 35.5, 11.5, 2.2, 1.0], ["basin", 35.5, 11.5, 1.1, 0.5, 0.6], ["noise", 0.12], ["below", 2.5, "sand"], ["paint", "grass", "circle", 34, 15, 5.5]],
    sea: { level: 2.0 },
    sources: [{ kind: "vent", x: 10, y: 11, rate: 0.8, start: 4 }, { kind: "mud", x: 34, y: 18, rate: 0.5 }, { kind: "hive", x: 35, y: 11, rate: 0.16 }],
    houses: [{ x: 31, y: 14, n: 1 }, { x: 35, y: 15, n: 1 }, { x: 33, y: 16, n: 1 }, { x: 37, y: 16, n: 1 }, { x: 34, y: 13, n: 1 }],
    lanterns: [[32, 12], [36, 13]],
    needs: { thirst: true, hunger: true },
    tools: ["dig", "raise", "pipe", "pump", "straw", "gate", "filter", "sponge"], budget: 70, par: 45, dayLength: 300,
    goals: [{ type: "bridge", from: [10, 15], to: [29, 15] }, { type: "happy", count: 5, time: 30 }],
    fail: { maxLost: 0 },
    bonus: { type: "time", t: 130, text: "Finish within 130 seconds" },
    intro: "The last island village is cut off, its spring runs muddy and its people are hungry. Build them a bridge and make them happy.",
    hint: "Lava from the old caldera can build the bridge. A filter cleans the island spring. Honey pools by the hive.",
  },
];

export function levelIndex(id) { return LEVELS.findIndex((l) => l.id === id); }

// Finalise gauges (line given relative to the ground at the gauge).
for (const l of LEVELS) {
  if (l.gauge && l.gauge.line == null) {
    const { g } = buildTerrain(l);
    const base = g[l.gauge.y * l.W + l.gauge.x];
    l.gauge.floor = base;
    l.gauge.line = Math.round((base + l.gauge.above) * 100) / 100;
  }
}

export function sandboxLevel() {
  return {
    id: "sandbox", sandbox: true, name: "Sandbox", W: 40, H: 28, seed: 5, base: 4,
    terrain: [["noise", 0.5, 0.12], ["hill", 10, 8, 5, 2.0], ["basin", 26, 16, 4, 1.4], ["hill", 32, 6, 4, 1.4], ["paint", "sand", "circle", 26, 16, 3.5], ["paint", "rock", "circle", 10, 7, 1.5]],
    sources: [{ kind: "spring", x: 10, y: 10 }],
    houses: [{ x: 22, y: 12, n: 2 }, { x: 30, y: 19, n: 2 }],
    tools: [], budget: null, par: 0, goals: [],
    needs: { thirst: true },
    dayLength: 400,
  };
}

// The title screen diorama.
export function titleLevel() {
  return {
    id: "title", name: "Title", W: 30, H: 18, seed: 9, base: 4,
    terrain: [["tilt", -0.06, 0], ["noise", 0.25], ["trench", [[2, 4], [8, 6], [13, 10], [18, 9], [24, 12], [31, 13]], 1.1, 0.8], ["basin", 15, 10, 2.4, 0.6], ["paint", "sand", "line", [[2, 4], [8, 6], [13, 10], [18, 9], [24, 12], [31, 13]], 1.0], ["hill", 8, 14, 3, 1.2], ["hill", 24, 4, 3, 1.3]],
    sources: [{ kind: "spring", x: 2, y: 4, rate: 1.0 }, { kind: "sink", x: 29, y: 13, rate: 2.5 }],
    houses: [{ x: 12, y: 13, n: 1 }, { x: 17, y: 6, n: 1 }, { x: 19, y: 13, n: 1 }, { x: 22, y: 8, n: 1 }],
    tools: [], budget: null, goals: [], needs: { thirst: true }, dayLength: 600,
  };
}
