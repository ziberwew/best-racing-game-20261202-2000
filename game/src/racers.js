// Fisika mobil & AI rival: satu file untuk semua yang bergerak di trek.
// Dipakai sim.js (headless) dan main.js (browser) dengan kode yang sama.

import {
  TOP_SPEED, ACCEL, BRAKE, REVERSE_MAX, TURN_RATE, CORNER_LAT_ACCEL,
  ROLL_DRAG, OFFTRACK_DRAG, OFFTRACK_GRIP, DRIFT_MIN_SPEED, DRIFT_MIN_STEER,
  DRIFT_BOOST_GAIN, DRIFT_SCRUB_BASE, BOOST_CAP_BASE, BOOST_DRAIN,
  BOOST_MIN_START, BOOST_MULT, BOOST_PAD_GAIN, SLIP_RANGE, SLIP_LATERAL,
  SLIP_MULT, RUBBER_GAP, RUBBER_AHEAD, RUBBER_BEHIND, TUNING_PATHS,
} from './config.js';
import { trackPointAt, locateOnTrack, curvatureAt, angleDiff } from './track.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TAU = Math.PI * 2;

// --- Pembuatan mobil -------------------------------------------------------

// spec: { id, name, color, pace?, isPlayer, chassisId?, gridRow, gridCol }
export function makeCar(track, spec) {
  const row = spec.gridRow ?? 0;
  const col = spec.gridCol ?? 0;
  // Grid di belakang garis start: tiap baris 70 px ke belakang, dua kolom.
  const back = 40 + row * 70;
  const side = col === 0 ? -34 : 34;
  const spot = trackPointAt(track, -back);
  const nx = Math.cos(spot.angle + Math.PI / 2) * side;
  const ny = Math.sin(spot.angle + Math.PI / 2) * side;
  return {
    id: spec.id,
    name: spec.name,
    color: spec.color,
    isPlayer: !!spec.isPlayer,
    pace: spec.pace ?? 1,
    chassisId: spec.chassisId ?? 'dart',
    x: spot.x + nx,
    y: spot.y + ny,
    // Hadap mengikuti tangen DI titik grid sendiri (bukan di garis start):
    // kalau tidak, mobil berangkat melawan arah trek.
    angle: spot.angle,
    speed: 0,
    slide: 0,
    steer: 0,
    distance: -back, // jarak tempuh tak-terbungkus; garis finish di L, 2L, 3L
    startDistance: -back, // untuk progress (jarak dari grid)
    lap: 1,
    nextLapAt: track.length,
    lapStart: 0,
    lastLapTime: null,
    bestLap: null,
    boost: 0,
    boostActive: false,
    drifting: false,
    offTrack: false,
    slipstream: false,
    slipTimer: 0,
    slipTarget: null,
    overtakes: 0,
    nearMiss: 0,
    slipPasses: 0,
    score: 0,
    rank: spec.isPlayer ? 8 : 1,
    lastRank: spec.isPlayer ? 8 : 1,
    trackIndex: Math.round(spot.s / track.spacing),
    lateral: side,
    _lastS: spot.s,
    // Internal (di-reset tiap balapan): celah rival & cooldown near-miss.
    _nearMissed: {},
    _padHit: {},
    _wasBoost: false,
    picks: {}, // jalur tuning -> berapa kali dipilih di pit
  };
}

// --- Handling efektif: chassis x tuning pit -------------------------------

export function handlingFor(car) {
  const t = car.tuning;
  return {
    top: TOP_SPEED * (car.chassis?.top ?? 1) * t.top,
    accel: ACCEL * (car.chassis?.accel ?? 1) * t.accel,
    grip: (car.chassis?.grip ?? 1) * t.grip,
    boostCap: BOOST_CAP_BASE * t.boostCap,
    slipMult: 1 + (SLIP_MULT - 1) * t.slip,
  };
}

// Tuning awal: belum ada kartu pit yang dipilih.
export function freshTuning() {
  return { top: 1, accel: 1, grip: 1, boostCap: 1, slip: 1 };
}

// Terapkan satu kartu pit: { path, tier } — tier menaik tiap kali jalur
// yang sama dipilih lagi.
export function applyPitCard(car, card) {
  const path = TUNING_PATHS[card.path];
  if (!path) return;
  car.picks[card.path] = (car.picks[card.path] ?? 0) + 1;
  if (path.stat === 'boostCap') {
    car.tuning.boostCap *= 1 + path.perTier;
  } else {
    car.tuning[path.stat] *= 1 + path.perTier;
  }
  car.boost = Math.min(handlingFor(car).boostCap, car.boost + 30);
}

// --- Kecepatan target dari kelengkungan (dipakai bot & AI) -----------------

export function targetSpeedFor(track, h, distance) {
  const kappa = curvatureAt(track, distance + 250);
  const corner = Math.sqrt((CORNER_LAT_ACCEL * h.grip) / Math.max(kappa, 0.00008));
  return Math.min(h.top, corner);
}

// --- Fisika pemain ---------------------------------------------------------

function stepBody(world, car, h, input, dt) {
  const track = world.track;
  car.boostCap = h.boostCap;
  const loc = locateOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = loc.index;
  car.lateral = loc.lateral;
  car.offTrack = Math.abs(loc.lateral) > track.halfWidth + 6;
  const grip = h.grip * (car.offTrack ? OFFTRACK_GRIP : 1);

  // Setir: makin cepat makin kecil beloknya, makin rendah grip makin liar.
  // Mobil harus bisa belok dari diam (arcade) — faktor minimal 0.3.
  const steer = clamp(input.left ? -1 : input.right ? 1 : 0, -1, 1);
  car.steer = steer;
  const speedFactor = clamp(0.3 + Math.abs(car.speed) / 150, 0, 1);
  const highSpeedCalm = 1 - 0.22 * clamp(Math.abs(car.speed) / h.top, 0, 1);
  car.angle += steer * TURN_RATE * speedFactor * highSpeedCalm * dt * (car.speed < 0 ? -1 : 1);
  car.angle = ((car.angle % TAU) + TAU) % TAU;

  // Drift: HANYA pemain — setir keras di kecepatan tinggi mengisi boost
  // tapi mengikis kecepatan. AI tidak pernah drift (setir proporsional,
  // tanpa slide): drift itu keunggulan pemain.
  const wantDrift = car.isPlayer && Math.abs(steer) >= DRIFT_MIN_STEER && car.speed > DRIFT_MIN_SPEED && !car.offTrack;
  car.drifting = wantDrift;
  if (wantDrift) {
    car.boost = Math.min(h.boostCap, car.boost + DRIFT_BOOST_GAIN * dt);
    // Slide makin lebar & kikisan makin besar bila grip rendah — di
    // sinilah chassis Lancer (-8% grip) kehilangan waktu di tikungan.
    car.speed -= DRIFT_SCRUB_BASE * (1.25 - grip) * dt;
    const slideTarget = steer * car.speed * (0.10 + (1.15 - grip) * 0.35);
    car.slide += (slideTarget - car.slide) * Math.min(1, 4 * dt);
    world.spawnSmoke(car, 2, dt);
  } else {
    car.slide *= Math.exp(-3.4 * grip * dt);
  }

  // Boost: tepi tombol + meter cukup -> aktif sampai meter habis.
  if (input.boostEdge && !car.boostActive && car.boost >= BOOST_MIN_START) {
    car.boostActive = true;
  }
  if (car.boostActive) {
    car.boost -= BOOST_DRAIN * dt;
    if (car.boost <= 0 || !input.boost) {
      car.boostActive = false;
      car.boost = Math.max(0, car.boost);
    }
  }

  // Slipstream: rival di depan dalam kerucut -> +12% top speed.
  car.slipstream = false;
  car.slipTarget = null;
  if (!car.offTrack) {
    for (const other of world.cars) {
      if (other === car) continue;
      const gap = other.distance - car.distance;
      if (gap > 0 && gap < SLIP_RANGE) {
        const otherLoc = locateOnTrack(track, other.x, other.y, other.trackIndex);
        if (Math.abs(otherLoc.lateral - loc.lateral) < SLIP_LATERAL) {
          car.slipstream = true;
          car.slipTarget = other.id;
          car.slipTimer = 2.0;
          break;
        }
      }
    }
  }
  car.slipTimer = Math.max(0, car.slipTimer - dt);

  // Salah arah: bila hidung mobil > ~109 derajat dari arah trek dan masih
  // melaju, paksa rem — kalau tidak, mobil yang terpelintir akan terus
  // melaju mundur mengelilingi trek (lookahead ikut mundur bersamanya).
  const headingError = Math.abs(angleDiff(car.angle, loc.angle));
  const wrongWay = headingError > 1.9 && car.speed > 80;
  const go = input.up && !wrongWay;
  const stop = input.down || wrongWay;

  // Kecepatan target & akselerasi.
  let top = h.top;
  if (car.slipstream) top *= h.slipMult;
  if (car.boostActive) top *= BOOST_MULT;
  if (go) {
    if (car.speed < top) car.speed += h.accel * (1 - car.speed / top) * dt * 1.6;
  } else if (stop) {
    car.speed -= (car.speed > 0 ? BRAKE : BRAKE * 0.6) * dt;
    if (car.speed < -REVERSE_MAX) car.speed = -REVERSE_MAX;
  } else {
    car.speed -= car.speed * ROLL_DRAG * dt;
    if (Math.abs(car.speed) < 4) car.speed = 0;
  }
  if (car.speed > top) {
    // Di atas top speed (habis boost): luruh pelan, bukan potong mendadak.
    car.speed -= (car.speed - top) * 0.5 * dt;
  }
  if (car.offTrack) {
    car.speed -= Math.sign(car.speed) * OFFTRACK_DRAG * dt;
    if (Math.abs(car.speed) < 8) car.speed = 0;
    world.spawnSmoke(car, 1, dt, true);
  }

  // Boost pad: lewati garis emas -> isi meter.
  for (const frac of track.pads) {
    const padAt = frac * track.length;
    const key = String(frac);
    const crossed = car.distance >= padAt && car.distance - car.speed * dt < padAt;
    if (crossed && !car._padHit[key]) {
      car._padHit[key] = true;
      car.boost = Math.min(h.boostCap, car.boost + BOOST_PAD_GAIN);
    }
    if (car.distance - padAt > 400) car._padHit[key] = false;
  }

  // Integrasi posisi: maju + slide lateral.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const px = -fy;
  const py = fx;
  car.x += (fx * car.speed + px * car.slide) * dt;
  car.y += (fy * car.speed + py * car.slide) * dt;

  // Jarak tempuh tak-terbungkus: dari perubahan posisi di centerline.
  const after = locateOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = after.index;
  car.lateral = after.lateral;
  let ds = after.s - car._lastS;
  if (ds > track.length / 2) ds -= track.length;
  if (ds < -track.length / 2) ds += track.length;
  // Abaikan lompatan mustahil (teleport pencarian) supaya lap tak rusak.
  if (Math.abs(ds) < 120) car.distance += ds;
  car._lastS = after.s;

  // Jejak skid saat drift.
  if (car.drifting) world.spawnSkid(car);
}

export function stepPlayerCar(world, car, input, dt) {
  const h = handlingFor(car);
  stepBody(world, car, h, input, dt);
}

// --- AI rival --------------------------------------------------------------

// Kontroler rival: kejar titik racing line di depan, rem ikut kelengkungan,
// rubber-band supaya field tetap rapat.
export function stepRivalCar(world, car, dt) {
  const track = world.track;
  const h = handlingFor(car);
  const player = world.cars.find((c) => c.isPlayer);
  const look = trackPointAt(track, car.distance + 260);
  const want = Math.atan2(look.y - car.y, look.x - car.x);
  const diff = angleDiff(want, car.angle);
  const steer = clamp(diff * 2.0, -1, 1);

  // Pace + rubber-banding terhadap pemain.
  let pace = car.pace;
  if (player) {
    const gap = car.distance - player.distance;
    if (gap > RUBBER_GAP) pace *= RUBBER_AHEAD;
    else if (gap < -RUBBER_GAP) pace *= RUBBER_BEHIND;
  }
  const top = h.top * pace;
  const cornerCap = targetSpeedFor(track, h, car.distance);
  const wantSpeed = Math.min(top, cornerCap);

  // Bila menghadap jauh dari arah trek, rem dulu supaya bisa berbalik —
  // tanpa ini mobil yang terpelintir akan terus melaju mundur (wrong-way).
  const facingAway = Math.abs(diff) > 1.1 && car.speed > 200;

  // Boost AI: isi pelan, pakai di lurusan.
  car.boost = Math.min(h.boostCap, car.boost + 12 * dt);
  const straight = curvatureAt(track, car.distance + 250) < 0.0012;
  const boostOn = straight && car.boost > 80 && car.speed > 200 && !facingAway;

  const input = {
    up: car.speed < wantSpeed && !facingAway,
    down: car.speed > wantSpeed + 12 || facingAway,
    left: steer < -0.06,
    right: steer > 0.06,
    boost: boostOn,
    boostEdge: boostOn && !car._wasBoost,
  };
  car._wasBoost = boostOn;
  // AI tidak pernah drift (setir proporsional, tanpa slide) — drift itu
  // keunggulan pemain: meter boost pemain terisi dari drift, AI dari waktu.
  stepBody(world, car, h, input, dt);
}
