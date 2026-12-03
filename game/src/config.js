export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const LAPS = 3;
export const TRACK_WIDTH = 170;
export const BASE_SPEED = 480;

export const TRACK_POINTS = [
  [650, 250],
  [1700, 250],
  [2750, 250],
  [3250, 410],
  [3350, 690],
  [3000, 940],
  [2420, 1040],
  [2720, 1310],
  [3260, 1560],
  [3020, 2010],
  [2400, 2150],
  [1740, 2020],
  [1340, 1570],
  [1110, 1800],
  [760, 1450],
  [310, 1590],
  [250, 850],
  [420, 350],
];

// EMBER RIDGE — second circuit: shorter straights, a right hairpin, esses
// and a bottom-left chicane, so it rewards earlier braking than the Canyon
// Loop's long sweepers. Same world bounds, no self-intersection, arms kept
// >200 px apart so lap projection never jumps between arms.
export const TRACK_POINTS_RIDGE = [
  [700, 1950],
  [1800, 2050],
  [2900, 1950],
  [3300, 1600],
  [3150, 1200],
  [2700, 950],
  [2900, 600],
  [2400, 400],
  [1800, 280],
  [1200, 350],
  [700, 600],
  [900, 1000],
  [500, 1300],
  [750, 1500],
  [450, 1750],
];

export const TRACKS = [
  { id: "canyon", name: "CRIMSON CANYON", points: TRACK_POINTS },
  { id: "ridge", name: "EMBER RIDGE", points: TRACK_POINTS_RIDGE },
];

// Selectable player chassis: real handling tradeoffs, applied on top of pit
// tuning. DART is the balanced baseline; KESTREL trades top speed for
// acceleration/grip (later braking, quicker exits); LANCER trades accel/grip
// for top speed (earlier braking, faster straights).
export const CHASSIS = [
  { id: "dart", name: "CRIMSON DART", desc: "Balanced speed and corners", tradeoff: "Baseline handling", topSpeed: 1.0, accel: 1.0, grip: 1.0, shape: "dart" },
  { id: "kestrel", name: "CRIMSON KESTREL", desc: "Quick exits, tighter cornering", tradeoff: "−5% speed · +8% accel/grip", topSpeed: 0.95, accel: 1.08, grip: 1.08, shape: "kestrel" },
  { id: "lancer", name: "CRIMSON LANCER", desc: "Higher speed; earlier braking", tradeoff: "+7% speed · −8% accel/grip", topSpeed: 1.07, accel: 0.92, grip: 0.92, shape: "lancer" },
];

export const RIVALS = [
  {
    name: "Ash Vega",
    color: "#f27648",
    number: 7,
    pace: 0.99,
    offset: -38,
    shape: "dart",
  },
  {
    name: "Teal Talon",
    color: "#37d5c6",
    number: 22,
    pace: 1.03,
    offset: 38,
    shape: "wedge",
  },
  {
    name: "Sable Fox",
    color: "#aa94ef",
    number: 31,
    pace: 0.98,
    offset: -16,
    shape: "pod",
  },
  {
    name: "Gold Rush",
    color: "#f8ce59",
    number: 46,
    pace: 1.01,
    offset: 51,
    shape: "arrow",
  },
  {
    name: "Copper Kite",
    color: "#de976c",
    number: 58,
    pace: 0.96,
    offset: -52,
    shape: "blade",
  },
  {
    name: "Dusk Nova",
    color: "#ed83ba",
    number: 64,
    pace: 1,
    offset: 16,
    shape: "comet",
  },
  {
    name: "Cobalt Comet",
    color: "#699fff",
    number: 83,
    pace: 0.94,
    offset: -31,
    shape: "bolt",
  },
];

export const TUNING_TRACKS = [
  {
    id: "topspeed",
    stat: "topSpeed",
    name: "TOP SPEED",
    desc: "Raise maximum road speed.",
    perTier: 0.06,
    tiers: 5,
  },
  {
    id: "accel",
    stat: "accel",
    name: "ACCELERATION",
    desc: "Pull harder out of every canyon corner.",
    perTier: 0.06,
    tiers: 5,
  },
  {
    id: "grip",
    stat: "grip",
    name: "CANYON GRIP",
    desc: "Sharpen steering and recover slides faster.",
    perTier: 0.06,
    tiers: 5,
  },
  {
    id: "boost",
    stat: "boostCap",
    name: "BOOST TANK",
    desc: "Store more energy in each full boost meter.",
    perTier: 0.06,
    tiers: 5,
  },
  {
    id: "slip",
    stat: "slip",
    name: "SLIPSTREAM",
    desc: "Catch a draft farther away and lock on faster.",
    perTier: 0.06,
    tiers: 5,
  },
];

const ROMAN_TIERS = ["I", "II", "III", "IV", "V"];

export const PIT_CARDS = TUNING_TRACKS.flatMap((track) =>
  Array.from({ length: track.tiers }, (_, index) => {
    const tier = index + 1;
    return {
      id: track.id,
      key: `${track.id}-${tier}`,
      stat: track.stat,
      tier,
      name: `${track.name} ${ROMAN_TIERS[index]}`,
      desc: `${track.desc} +6% this tier; +${tier * 6}% total.`,
      perTier: track.perTier,
      bonus: track.perTier,
      multiplier: 1 + tier * track.perTier,
    };
  }),
);

export const BOOST = {
  max: 100,
  gainDrift: 34,
  gainPad: 45,
  cost: 42,
  mult: 1.38,
  minUse: 25,
  padCooldown: 1.5,
};

export const SLIP = {
  range: 130,
  lateral: 46,
  lockTime: 1.2,
  mult: 1.12,
};

export const PHYSICS = {
  accel: 340,
  brake: 520,
  reverseMax: 120,
  drag: 0.55,
  gripBase: 3.4,
  steerBase: 2.6,
  driftSteer: 3.4,
  dirtMax: 0.55,
  wallLoss: 0.55,
};

export const SCORING = {
  overtake: 150,
  nearMiss: 100,
  lapBonus: 500,
  winBonus: 2000,
};

// Maximum finishing position awarded each medal.
export const MEDALS = {
  gold: 1,
  silver: 3,
  bronze: 8,
};

export const COLORS = {
  asphalt: "#292a30",
  asphaltLight: "#34343a",
  edge: "#e7b958",
  edgeGold: "#e7b958",
  gold: "#f5ca6b",
  canyon: "#a84f3a",
  canyonDark: "#65392f",
  canyonLight: "#d27a4d",
  canyonShadow: "#422f31",
  sky: "#315e68",
  skyTop: "#244f61",
  skyBottom: "#edba71",
  kerb: "#f1cf93",
  kerbDark: "#9b443a",
  sand: "#bd7952",
  dirt: "#ad6847",
  teal: "#48d2bf",
  ember: "#ff7952",
  ink: "#191c25",
  white: "#fff1d5",
  smoke: "#cec2b1",
};

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_OVERTAKE = 4;
export const EVENT_PIT = 8;
export const EVENT_BOOST = 16;
export const EVENT_DRIFT = 32;
