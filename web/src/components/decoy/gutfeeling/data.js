// Gut Feeling: all game content (things in the stomach, snacks on the menu,
// parasites, the creature's stages, organ upgrades and achievements).

export const CREATURE_NAME = "Bellow";
export const DAY_LENGTH = 180; // seconds

// Things that end up inside the stomach. r = physics radius (world units).
// cat: food | poison | coin | junk
export const THINGS = {
  berry:   { cat: "food", name: "Pond Berry", r: 11, energy: 7, happy: 1, mass: 1, blurb: "Tart, squishy, pops nicely." },
  bugbit:  { cat: "food", name: "Bug Bits", r: 10, energy: 6, happy: 0, mass: 1, blurb: "Crunchy wings. High in protein, low in dignity." },
  sweet:   { cat: "food", name: "Honey Glob", r: 12, energy: 5, happy: 7, mass: 1, blurb: "Pure joy in goo form. Bellow loves it." },
  fishbit: { cat: "food", name: "Fish Chunk", r: 14, energy: 12, happy: 1, mass: 1.4, blurb: "Silvery, flaky, a solid meal." },
  shroom:  { cat: "food", name: "Glowshroom", r: 13, energy: 9, happy: 4, mass: 1.2, blurb: "Glows in the dark. Bellow's dreams get weird." },
  kelp:    { cat: "food", name: "Kelp Ribbon", r: 13, energy: 8, happy: 3, mass: 1, blurb: "Salty sea spaghetti." },
  jelly:   { cat: "food", name: "Jelly Wobble", r: 15, energy: 12, happy: 2, mass: 1.2, blurb: "Wobbles even after it's eaten." },
  meat:    { cat: "food", name: "Mystery Meat", r: 18, energy: 22, happy: 1, mass: 2.2, blurb: "Best not to ask where it came from." },
  coconut: { cat: "food", name: "Coconut", r: 16, energy: 15, happy: 3, mass: 2, blurb: "Hard outside, creamy inside. Like Bellow." },
  spine:   { cat: "poison", name: "Toxic Spine", r: 12, dmg: 12, mass: 1, blurb: "Spit it out before it melts. Trust me." },
  sting:   { cat: "poison", name: "Sting Goo", r: 13, dmg: 14, mass: 1, blurb: "Fizzy, purple and extremely rude." },
  hook:    { cat: "poison", name: "Rusty Hook", r: 12, dmg: 10, mass: 1.3, blurb: "Tetanus with extra steps." },
  oil:     { cat: "poison", name: "Lamp Oil", r: 15, dmg: 18, mass: 1.5, blurb: "Smells like a lighthouse. Burns like one too." },
  coin:    { cat: "coin", name: "Coin", r: 8, value: 1, mass: 0.6, blurb: "Shiny. Somebody dropped it in a pond." },
  gem:     { cat: "coin", name: "Gem", r: 10, value: 5, mass: 0.8, blurb: "Worth five coins and a great deal of smugness." },
  boot:    { cat: "junk", name: "Old Boot", r: 20, mass: 3, blurb: "Size 46. Left foot. No owner." },
  spoon:   { cat: "junk", name: "Lost Spoon", r: 14, mass: 1.6, blurb: "Bellow keeps hoping it's a fish." },
  shell:   { cat: "junk", name: "Crawdad Shell", r: 14, mass: 1.8, blurb: "The crunchy part nobody wants." },
  bottle:  { cat: "junk", name: "Glass Bottle", r: 16, mass: 2, blurb: "The message inside said 'help'. Too late." },
  plank:   { cat: "junk", name: "Ship Plank", r: 22, mass: 3, blurb: "Splinters. So many splinters." },
  brick:   { cat: "junk", name: "Lighthouse Brick", r: 18, mass: 4, blurb: "Heavy. Very heavy. Why did it eat this." },
  anchor:  { cat: "junk", name: "Anchor", r: 22, mass: 5, blurb: "Keeps Bellow grounded." },
};

// Parasites.
export const MONSTERS = {
  worm:    { name: "Gutworm", r: 16, coins: 3, speed: 55, blurb: "Wanders around eating Bellow's food. Ram it to stun it." },
  bug:     { name: "Bilebug", r: 15, coins: 5, speed: 40, blurb: "Wiggles, glares, then charges. Dodge, then ram it while it's dizzy." },
  splotch: { name: "Splotch", r: 20, coins: 2, speed: 35, blurb: "Ram it and it splits in two. Ram the halves to stun them." },
};

// Snacks the creature can pick outside. stage = first stage where it shows up.
// mon: [kind, chance] pairs.
export const SNACKS = {
  berries:    { stage: 0, name: "Pond Berries", gives: [["berry", 3]], w: 3 },
  dragonfly:  { stage: 0, name: "Dragonfly", gives: [["bugbit", 3]], w: 2 },
  honeycomb:  { stage: 0, name: "Honeycomb", gives: [["sweet", 2], ["sting", 1]], w: 1.5 },
  boot:       { stage: 0, name: "Old Boot", gives: [["boot", 1], ["coin", 2]], mon: [["bug", 0.3]], w: 1.2 },
  burr:       { stage: 0, name: "Thistle Burr", gives: [["spine", 2], ["berry", 1]], mon: [["worm", 0.55]], w: 1.2 },
  purse:      { stage: 0, name: "Coin Purse", gives: [["coin", 6]], w: 1 },
  minnow:     { stage: 1, name: "Minnow School", gives: [["fishbit", 3]], w: 2.5 },
  crawdad:    { stage: 1, name: "Crawdad", gives: [["meat", 1], ["shell", 1]], mon: [["worm", 0.25]], w: 1.5 },
  spoon:      { stage: 1, name: "Lost Spoon", gives: [["spoon", 1], ["coin", 3]], w: 1 },
  lure:       { stage: 1, name: "Fishing Lure", gives: [["hook", 1], ["bugbit", 2], ["coin", 2]], mon: [["bug", 0.25]], w: 1.2 },
  glowshroom: { stage: 1, name: "Glowshroom", gives: [["shroom", 2]], mon: [["splotch", 0.3]], w: 1.4 },
  jellyfish:  { stage: 2, name: "Jellyfish", gives: [["jelly", 2], ["sting", 1]], mon: [["splotch", 0.45]], w: 2 },
  urchin:     { stage: 2, name: "Spiky Urchin", gives: [["spine", 3]], mon: [["worm", 0.6], ["bug", 0.3]], w: 1.2 },
  chest:      { stage: 2, name: "Treasure Chest", gives: [["coin", 6], ["gem", 2], ["plank", 1]], mon: [["bug", 0.4]], w: 1 },
  bottle:     { stage: 2, name: "Message Bottle", gives: [["bottle", 1], ["coin", 2], ["sweet", 1]], w: 1 },
  kelpbed:    { stage: 2, name: "Kelp Bed", gives: [["kelp", 4]], w: 2 },
  boat:       { stage: 3, name: "Fishing Boat", gives: [["plank", 2], ["fishbit", 4], ["hook", 1], ["anchor", 1]], mon: [["worm", 0.5]], w: 1.4 },
  lighthouse: { stage: 3, name: "Lighthouse", gives: [["brick", 2], ["oil", 2], ["coin", 5], ["gem", 1]], mon: [["bug", 0.6]], w: 1 },
  palm:       { stage: 3, name: "Palm Islet", gives: [["coconut", 3], ["sweet", 2]], w: 2 },
  kraken:     { stage: 3, name: "Kraken Arm", gives: [["meat", 3], ["sting", 1]], mon: [["splotch", 0.6]], w: 1.4 },
  galleon:    { stage: 3, name: "Sunken Galleon", gives: [["plank", 2], ["gem", 3], ["coin", 6]], mon: [["bug", 0.5], ["worm", 0.5]], w: 0.8 },
};

export const STAGES = [
  { name: "Pondling", place: "Lily Pond", growth: 0, blurb: "A round little tadpole with big dreams and a bigger appetite." },
  { name: "Riverfin", place: "Rushing River", growth: 120, blurb: "Grew fins and a jaw. Now chases minnows downstream." },
  { name: "Seacoil", place: "Open Sea", growth: 360, blurb: "A long, curly sea serpent. Sailors tell stories." },
  { name: "Isleback", place: "Far Ocean", growth: 800, blurb: "So big that a palm tree grows on its back. Eats lighthouses." },
];

export const UPGRADES = [
  { id: "pool", name: "Bigger Belly Pool", desc: "Wider acid pool that digests faster.", costs: [20, 45, 90, 160] },
  { id: "fins", name: "Flippy Fins", desc: "Your blob swims faster and pushes harder.", costs: [15, 35, 70, 130] },
  { id: "magnet", name: "Slurp Magnet", desc: "Coins drift to you from further away.", costs: [15, 40, 80, 140] },
  { id: "gland", name: "Acid Gland", desc: "A gland that melts nearby poison into coins.", costs: [40, 90, 170] },
  { id: "conveyor", name: "Cilia Conveyor", desc: "Tiny hairs sweep stuff on the floor toward the pool.", costs: [30, 70, 140] },
  { id: "immune", name: "Immune Cells", desc: "Little white cells that hunt and stun parasites.", costs: [50, 110, 200] },
  { id: "valve", name: "Spit Valves", desc: "Lv1: a second valve on the right. Lv2: valves suck in nearby poison.", costs: [60, 140] },
];

export const ACHIEVEMENTS = [
  { id: "first", name: "First Bite", desc: "Feed Bellow anything." },
  { id: "digest50", name: "Good Gut", desc: "Digest 50 foods." },
  { id: "gourmet", name: "Gourmet", desc: "Digest 6 different foods in one day." },
  { id: "spit25", name: "Spit Take", desc: "Spit out 25 things." },
  { id: "germ10", name: "Germ Buster", desc: "Slurp 10 parasites." },
  { id: "germ50", name: "Immune System", desc: "Slurp 50 parasites." },
  { id: "irongut", name: "Iron Gut", desc: "End a day with full health." },
  { id: "gradeA", name: "Gold Star Gut", desc: "Get an A on a day report." },
  { id: "burps", name: "Burp Symphony", desc: "Make Bellow burp 20 times." },
  { id: "rich", name: "Hoarder", desc: "Collect 300 coins in total." },
  { id: "evo1", name: "Fins!", desc: "Evolve into a Riverfin." },
  { id: "evo2", name: "Here Be Serpents", desc: "Evolve into a Seacoil." },
  { id: "evo3", name: "Walking Island", desc: "Evolve into an Isleback." },
  { id: "boat", name: "Ship Shape", desc: "Eat a fishing boat." },
  { id: "lighthouse", name: "Ate a Lighthouse", desc: "Exactly what it says." },
  { id: "galleon", name: "Davy Bellow's Locker", desc: "Eat a sunken galleon." },
  { id: "maxed", name: "Organ Grinder", desc: "Max out any organ upgrade." },
  { id: "journal", name: "Field Guide", desc: "Discover every entry in the journal." },
];

export const GRADE_TEXT = {
  A: "Bellow is stuffed, smiling and healthy. Perfect gut work!",
  B: "A happy tummy. A few rough moments, but well done.",
  C: "Bellow got by. Could have been tastier.",
  D: "Grumbly, achy, a bit sad. Tomorrow will be better.",
  F: "Tummy trouble! Bellow needs a nap and some honey.",
};
