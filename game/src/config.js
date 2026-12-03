// CRIMSON CANYON GP — tuning & content constants.
// Ditulis ulang dari nol di sesi rewrite (bukan salinan): angka-angka di sini
// mengikuti desain di WINNER-PATTERN.md (2 sirkuit, 8 mobil, 3 chassis,
// slipstream +12%, drift-boost, pit-draft 5 jalur tuning, 3 lap).

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TOTAL_LAPS = 3;
export const CAR_COUNT = 8;
export const COUNTDOWN_SECONDS = 3.0;
export const DEFAULT_SEED = 20261202;

// --- Fisika (satuan: piksel & detik, dunia top-down) ---
export const TOP_SPEED = 335; // px/detik, Dart di lintasan lurus
export const ACCEL = 215; // px/detik^2 saat gas penuh
export const BRAKE = 460; // px/detik^2 saat rem
export const REVERSE_MAX = 90; // mundur tercepat
export const TURN_RATE = 2.75; // rad/detik pada kecepatan sedang
export const CORNER_LAT_ACCEL = 300; // px/detik^2, batas menikung (v = sqrt(a/kappa))
export const ROLL_DRAG = 0.06; // kehilangan kecepatan per detik tanpa gas
export const OFFTRACK_DRAG = 150; // hambatan ekstra di tanah (jalan pintas)
export const OFFTRACK_GRIP = 0.55; // pengali grip di luar aspal

// --- Drift & boost ---
export const DRIFT_MIN_SPEED = 170;
export const DRIFT_MIN_STEER = 0.78;
export const DRIFT_BOOST_GAIN = 26; // meter boost per detik saat drift
export const DRIFT_SCRUB_BASE = 260; // px/detik^2 yang terkikis saat drift (skala grip)
export const BOOST_CAP_BASE = 100;
export const BOOST_DRAIN = 42; // meter per detik saat boost aktif
export const BOOST_MIN_START = 25; // meter minimal untuk menyalakan boost
export const BOOST_MULT = 1.32; // +32% kecepatan saat boost
export const BOOST_PAD_GAIN = 40; // meter dari tiap pad di trek

// --- Slipstream ---
export const SLIP_RANGE = 260; // px di belakang rival
export const SLIP_LATERAL = 70; // px simpangan lateral maksimal
export const SLIP_MULT = 1.12; // +12% kecepatan saat tuck-in
export const SLIP_OVERTAKE_BONUS = 150;

// --- Rubber-banding: field tetap rapat sepanjang balapan ---
export const RUBBER_GAP = 700; // px
export const RUBBER_AHEAD = 0.92; // rival jauh di depan melambat
export const RUBBER_BEHIND = 1.1; // rival jauh di belakang mengejar

// --- Skor ---
export const SCORE_OVERTAKE = 150;
export const SCORE_NEAR_MISS = 100;
export const SCORE_FINISH_BONUS = 1200;
export const SCORE_PER_SPOT = 250;
export const SCORE_BEST_LAP_BASE = 45; // detik referensi bonus best lap
export const SCORE_BEST_LAP_RATE = 40;

// --- Sirkuit ---
// Titik kontrol (loop tertutup, y ke bawah). buildTrack() menghaluskannya
// dengan Catmull-Rom lalu mengukur panjang totalnya.
export const TRACKS = {
  canyon: {
    id: 'canyon',
    name: 'CANYON LOOP',
    tagline: 'Hairpin, esses & chicane di tebing terracotta',
    scale: 1.5,
    halfWidth: 58,
    points: [
      [1100, 1560], [1850, 1560], [2350, 1480],
      [2620, 1180], [2660, 820], [2400, 520], [1980, 380],
      [1620, 330], [1380, 470], [1120, 340], [760, 380],
      [480, 560], [380, 900], [420, 1180], [560, 1380], [420, 1560],
    ],
    pads: [0.16, 0.52, 0.84],
    ground: '#3a2a22',
    groundAlt: '#453227',
    wall: '#8a4a32',
  },
  ridge: {
    id: 'ridge',
    name: 'EMBER RIDGE',
    tagline: 'Sweeper cepat di punggung bukit bara',
    scale: 1.65,
    halfWidth: 58,
    points: [
      [1300, 1450], [2000, 1400], [2400, 1150],
      [2450, 750], [2100, 480], [1600, 420], [1150, 620],
      [800, 480], [480, 700], [420, 1050], [480, 1300], [500, 1450],
    ],
    pads: [0.2, 0.58, 0.86],
    ground: '#33261f',
    groundAlt: '#3d2d24',
    wall: '#7d4430',
  },
};

// --- Chassis pemain (pengali di atas tuning pit) ---
export const CHASSIS = {
  dart: {
    id: 'dart', name: 'DART', top: 1.0, accel: 1.0, grip: 1.0,
    color: '#ff2e63', blurb: 'Baseline seimbang — tanpa kelemahan',
    silhouette: 'wedge',
  },
  kestrel: {
    id: 'kestrel', name: 'KESTREL', top: 0.95, accel: 1.08, grip: 1.08,
    color: '#39c6d6', blurb: 'Grip & akselerasi +8% — top speed -5%',
    silhouette: 'rounded',
  },
  lancer: {
    id: 'lancer', name: 'LANCER', top: 1.07, accel: 0.92, grip: 0.92,
    color: '#ffd23d', blurb: 'Top speed +7% — grip & akselerasi -8%',
    silhouette: 'long',
  },
};
export const CHASSIS_ORDER = ['dart', 'kestrel', 'lancer'];

// --- Rival AI: 7 pembalap dengan pace & warna berbeda ---
export const RIVALS = [
  { id: 'vex', name: 'VEX', color: '#e2483a', pace: 0.988 },
  { id: 'nova', name: 'NOVA', color: '#ff9a3d', pace: 0.978 },
  { id: 'orin', name: 'ORIN', color: '#ffd23d', pace: 0.968 },
  { id: 'kai', name: 'KAI', color: '#57d977', pace: 0.958 },
  { id: 'mira', name: 'MIRA', color: '#39c6d6', pace: 0.948 },
  { id: 'sol', name: 'SOL', color: '#5b8cff', pace: 0.938 },
  { id: 'ash', name: 'ASH', color: '#b678f0', pace: 0.928 },
];

// --- Jalur tuning pit-draft: 5 jalur, tier naik tiap kali dipilih ---
export const TUNING_PATHS = {
  topspeed: { id: 'topspeed', name: 'TOP SPEED', stat: 'top', perTier: 0.06, desc: '+6% top speed' },
  accel: { id: 'accel', name: 'ACCELERATION', stat: 'accel', perTier: 0.07, desc: '+7% akselerasi' },
  grip: { id: 'grip', name: 'CANYON GRIP', stat: 'grip', perTier: 0.06, desc: '+6% grip menikung' },
  boost: { id: 'boost', name: 'BOOST TANK', stat: 'boostCap', perTier: 0.2, desc: '+20 kapasitas boost' },
  slip: { id: 'slip', name: 'SLIPSTREAM', stat: 'slip', perTier: 0.04, desc: '+4% efek slipstream' },
};
// Kartu yang ditawarkan tiap pit stop (lap 1 -> tiga pertama, lap 2 -> tiga berikut).
export const PIT_ROTATION = [
  ['topspeed', 'grip', 'boost'],
  ['accel', 'slip', 'topspeed'],
];

// --- Palet seni "ember-dusk canyon" ---
export const PALETTE = {
  asphalt: '#26232e',
  asphaltEdge: '#c9a227',
  centerDash: '#e8c95a',
  dirt: '#6b4a33',
  checkerA: '#f2f2f2',
  checkerB: '#181818',
  hudPanel: 'rgba(12, 10, 18, 0.72)',
  hudText: '#f5eeda',
  hudDim: '#b9ac8f',
  accent: '#ffb03a',
  boost: '#ff7847',
  slip: '#7de3ff',
};
