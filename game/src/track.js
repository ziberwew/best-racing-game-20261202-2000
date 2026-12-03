// Geometri trek: centerline halus dari titik kontrol, progress sepanjang
// trek, dan penempatan mobil di atasnya. Murni matematika — tanpa DOM,
// supaya sim-test Node bisa memakainya langsung.

const TAU = Math.PI * 2;

// Selisih sudut terpendek di (-PI, PI].
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d <= -Math.PI) d += TAU;
  return d;
}

// Satu titik Catmull-Rom di antara p1..p2 (loop tertutup: titik tetangga dibungkus).
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
    + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
    + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
    + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
    + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

// Bangun trek siap pakai dari definisi di config.js:
// sampel centerline tiap ~14 px, lengkap dengan sudut tangen & jarak kumulatif.
export function buildTrack(def) {
  const raw = def.points.map(([x, y]) => [x * def.scale, y * def.scale]);
  const n = raw.length;
  const dense = [];
  const STEPS_PER_SPAN = 48; // rapat: jarak antar-titik padat (~12 px)
  // harus di bawah jarak resample supaya hasil akhirnya seragam.
  for (let i = 0; i < n; i++) {
    const p0 = raw[(i - 1 + n) % n];
    const p1 = raw[i];
    const p2 = raw[(i + 1) % n];
    const p3 = raw[(i + 2) % n];
    for (let k = 0; k < STEPS_PER_SPAN; k++) {
      dense.push(catmullRom(p0, p1, p2, p3, k / STEPS_PER_SPAN));
    }
  }
  // Resample dengan jarak seragam supaya progress == jarak tempuh.
  // (acc dikurangi step, bukan di-nol-kan: kalau tidak, sisanya hilang
  // dan jarak antar-sampel jadi ~25 px, bukan 14 px — petunjuk indeks
  // mobil lalu menunjuk ruas yang salah.)
  const step = 14;
  const pts = [];
  let acc = 0;
  let prev = dense[0];
  pts.push({ x: prev[0], y: prev[1], s: 0, angle: 0 });
  for (let i = 1; i <= dense.length; i++) {
    const p = dense[i % dense.length];
    const dx = p[0] - prev[0];
    const dy = p[1] - prev[1];
    acc += Math.hypot(dx, dy);
    prev = p;
    if (acc >= step) {
      acc -= step;
      pts.push({ x: p[0], y: p[1], s: 0, angle: 0 });
    }
  }
  // Jarak kumulatif + sudut tangen tiap sampel.
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    a.s = total;
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    total += seg;
  }
  return {
    id: def.id,
    name: def.name,
    tagline: def.tagline,
    halfWidth: def.halfWidth,
    ground: def.ground,
    groundAlt: def.groundAlt,
    wall: def.wall,
    pads: def.pads,
    points: pts,
    length: total,
    spacing: total / pts.length,
  };
}

// Titik + sudut trek pada jarak s (dibungkus ke panjang loop).
export function trackPointAt(track, s) {
  const L = track.length;
  let d = ((s % L) + L) % L;
  const pts = track.points;
  // Pencarian biner pada jarak kumulatif.
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= d) lo = mid;
    else hi = mid - 1;
  }
  const a = pts[lo];
  const b = pts[(lo + 1) % pts.length];
  const segLen = (lo === pts.length - 1) ? L - a.s : b.s - a.s;
  const t = segLen > 0 ? (d - a.s) / segLen : 0;
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  return { x, y, angle: a.angle + angleDiff(b.angle, a.angle) * t, s: d };
}

// Kelengkungan (radian per px) di sekitar jarak s: beda sudut dua titik
// yang dipisah 300 px, dibagi jaraknya. Dipakai bot & AI untuk mengerem.
export function curvatureAt(track, s) {
  const a = trackPointAt(track, s + 120);
  const b = trackPointAt(track, s + 420);
  return Math.abs(angleDiff(b.angle, a.angle)) / 300;
}

// Lokasi terdekat sebuah posisi (x, y) pada centerline, dicari di jendela
// sekitar petunjuk indeks terakhir supaya tidak lompat ke ruas sejajar.
// Mengembalikan { s, lateral, angle, index, dist }.
export function locateOnTrack(track, x, y, hint = 0) {
  const pts = track.points;
  const n = pts.length;
  const WINDOW = 90;
  let best = -1;
  let bestD2 = Infinity;
  for (let k = -WINDOW; k <= WINDOW; k++) {
    const i = (((hint + k) % n) + n) % n;
    const p = pts[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  // Bila terlalu jauh dari jendela (mobil terlempar), cari di seluruh trek.
  if (bestD2 > 220 * 220) {
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const dx = p.x - x;
      const dy = p.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
  }
  // Proyeksi halus ke segmen best -> best+1 untuk s & lateral yang mulus.
  const a = pts[best];
  const b = pts[(best + 1) % n];
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const segLen2 = abx * abx + aby * aby;
  let t = segLen2 > 0 ? ((x - a.x) * abx + (y - a.y) * aby) / segLen2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = a.x + abx * t;
  const py = a.y + aby * t;
  const segLen = Math.sqrt(segLen2);
  const s = a.s + segLen * t;
  // Lateral: positif bila mobil di kiri arah jalan.
  const lateral = (x - px) * -Math.sin(a.angle) + (y - py) * Math.cos(a.angle);
  return { s, lateral, angle: a.angle, index: best, dist: Math.hypot(x - px, y - py) };
}
