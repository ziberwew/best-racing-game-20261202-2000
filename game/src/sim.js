// Dunia balapan murni (tanpa DOM): state machine countdown -> race ->
// pit -> finish, peringkat, lap, skor, dan efek visual deterministik.
// Satu-satunya yang dibaca sim-test & main.js — perilaku di sini yang
// menentukan angka-angka gate (P1 ~89 dtk Canyon, ~83 dtk Ridge).

import {
  TRACKS, CHASSIS, RIVALS, TOTAL_LAPS, COUNTDOWN_SECONDS, CAR_COUNT,
  PIT_ROTATION, TUNING_PATHS, SCORE_OVERTAKE, SCORE_NEAR_MISS,
  SCORE_FINISH_BONUS, SCORE_PER_SPOT, SCORE_BEST_LAP_BASE,
  SCORE_BEST_LAP_RATE, SLIP_OVERTAKE_BONUS,
} from './config.js';
import { buildTrack } from './track.js';
import { mulberry32 } from './random.js';
import {
  makeCar, freshTuning, stepPlayerCar, stepRivalCar,
  applyPitCard,
} from './racers.js';

// --- Skor & medal --------------------------------------------------------

export function medalFor(position, finished) {
  if (!finished) return 'C';
  if (position === 1) return 'S';
  if (position <= 3) return 'A';
  return 'B';
}

function liveScore(car) {
  // Poin balapan yang terlihat di HUD: hanya aksi (overtake, near-miss,
  // slip-pass). Bonus posisi / best lap / finis ditambah saat finis.
  return Math.round(
    SCORE_OVERTAKE * car.overtakes
    + SCORE_NEAR_MISS * car.nearMiss
    + SLIP_OVERTAKE_BONUS * car.slipPasses,
  );
}

function finishScore(car, position) {
  const bestBonus = car.bestLap === null
    ? 0
    : Math.max(0, SCORE_BEST_LAP_BASE - car.bestLap) * SCORE_BEST_LAP_RATE;
  return liveScore(car)
    + SCORE_FINISH_BONUS
    + SCORE_PER_SPOT * (CAR_COUNT + 1 - position)
    + Math.round(bestBonus);
}

// --- Pembuatan dunia ------------------------------------------------------

export function createWorld(seed, opts = {}) {
  const trackId = opts.trackId ?? 'canyon';
  const chassisId = opts.chassisId ?? 'dart';
  const def = TRACKS[trackId] ?? TRACKS.canyon;
  const track = buildTrack(def);
  const chassis = CHASSIS[chassisId] ?? CHASSIS.dart;
  const rng = mulberry32(seed >>> 0);

  const world = {
    seed,
    trackId,
    track,
    chassisId,
    rng,
    state: 'countdown',
    countdown: COUNTDOWN_SECONDS,
    time: 0, // waktu total sejak dunia dibuat
    raceTime: 0, // waktu balapan (countdown & pit tidak dihitung)
    cars: [],
    feed: [], // { text, at } — pesan mengambang untuk HUD
    skids: [], // { x, y, angle, life }
    smoke: [], // { x, y, vx, vy, life, size, dust }
    pitCards: null,
    pitLap: 0,
    playerFinal: null,
    wrongWay: false,
  };

  // Efek visual (dipanggil racers.js): asap ban & debu, deterministik.
  world.spawnSmoke = (car, count, dt, dust = false) => {
    for (let i = 0; i < count; i++) {
      if (world.smoke.length > 140) world.smoke.shift();
      const back = -16;
      const bx = car.x + Math.cos(car.angle) * back + (rng() - 0.5) * 14;
      const by = car.y + Math.sin(car.angle) * back + (rng() - 0.5) * 14;
      world.smoke.push({
        x: bx, y: by,
        vx: (rng() - 0.5) * 30 - Math.cos(car.angle) * car.speed * 0.12,
        vy: (rng() - 0.5) * 30 - Math.sin(car.angle) * car.speed * 0.12,
        life: 0.9, size: dust ? 9 + rng() * 8 : 6 + rng() * 7, dust,
      });
    }
  };
  world.spawnSkid = (car) => {
    if (world.skids.length > 420) world.skids.shift();
    world.skids.push({ x: car.x, y: car.y, angle: car.angle, life: 1 });
  };

  // Grid: 4 baris x 2 kolom, pemain di baris terakhir (P8).
  const grid = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) grid.push({ row, col });
  }
  // Acak urutan rival di grid (seeded) — pemain tetap terakhir.
  const order = [...RIVALS];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((rival, i) => {
    const slot = grid[i];
    const car = makeCar(track, {
      id: rival.id, name: rival.name, color: rival.color,
      pace: rival.pace, gridRow: slot.row, gridCol: slot.col,
    });
    car.chassis = { top: 1, accel: 1, grip: 1 };
    car.tuning = freshTuning();
    world.cars.push(car);
  });
  const playerSlot = grid[7];
  const player = makeCar(track, {
    id: 'you', name: 'YOU', color: chassis.color, isPlayer: true,
    gridRow: playerSlot.row, gridCol: playerSlot.col, chassisId,
  });
  player.chassis = chassis;
  player.tuning = freshTuning();
  world.cars.push(player);
  world.player = player;
  // Semua rival mulai di depan pemain (grid baris 0-2 vs baris 3).
  player._aheadOf = {};
  for (const car of world.cars) {
    if (!car.isPlayer) player._aheadOf[car.id] = true;
  }

  return world;
}

export function playerCar(world) {
  return world.player;
}

// Peringkat pemain saat ini (1 = terdepan), dari (lap, distance).
export function racePosition(world) {
  const ranked = [...world.cars].sort((a, b) => {
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.distance - a.distance;
  });
  return ranked.findIndex((c) => c.isPlayer) + 1;
}

function rankAll(world) {
  return [...world.cars].sort((a, b) => {
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.distance - a.distance;
  });
}

function pushFeed(world, text) {
  world.feed.push({ text, at: world.raceTime });
  if (world.feed.length > 8) world.feed.shift();
}

// --- Satu langkah simulasi ------------------------------------------------

export function stepWorld(world, input, dt) {
  world.time += dt;

  if (world.state === 'countdown') {
    world.countdown -= dt;
    if (world.countdown <= 0) {
      world.state = 'race';
      for (const car of world.cars) car.lapStart = 0;
      pushFeed(world, 'GO!');
    }
    return;
  }

  if (world.state === 'pit') {
    // Jam balapan berhenti saat pit — pilih kartu, lalu lanjut.
    if (input.pitPick !== null && input.pitPick !== undefined
      && world.pitCards && input.pitPick < world.pitCards.length) {
      const card = world.pitCards[input.pitPick];
      applyPitCard(world.player, card);
      pushFeed(world, `${TUNING_PATHS[card.path].name} ${'I'.repeat(card.tier)}!`);
      world.pitCards = null;
      world.state = 'race';
    }
    return;
  }

  if (world.state === 'finish') return;

  // --- race ---
  world.raceTime += dt;
  const player = world.player;

  stepPlayerCar(world, player, input, dt);
  for (const car of world.cars) {
    if (!car.isPlayer) stepRivalCar(world, car, dt);
  }

  // Peringkat untuk HUD.
  const ranked = rankAll(world);
  ranked.forEach((car, i) => { car.rank = i + 1; });
  const rank = player.rank;

  // Overtake dengan histeresis per rival: rival dihitung "dilewati" hanya
  // bila celah (lap, distance) melewati -60 px, dan kembali "di depan"
  // bila melewati +60 px — jadi goyangan posisi di pack rapat tidak
  // dihitung berkali-kali.
  for (const other of world.cars) {
    if (other.isPlayer) continue;
    const gap = (other.lap - player.lap) * world.track.length
      + (other.distance - player.distance);
    if (player._aheadOf[other.id] && gap < -60) {
      player._aheadOf[other.id] = false;
      player.overtakes += 1;
      if (player.slipTimer > 0) {
        player.slipPasses += 1;
        pushFeed(world, `OVERTAKE +${SLIP_OVERTAKE_BONUS}`);
      } else {
        pushFeed(world, `P${rank} — OVERTAKE +${SCORE_OVERTAKE}`);
      }
    } else if (!player._aheadOf[other.id] && gap > 60) {
      player._aheadOf[other.id] = true;
    }
  }

  // Near-miss: PEMAIN yang menyalip rival dari belakang dengan jarak
  // lateral < 55 px — pemain harus lebih cepat dari rival (bukan rival
  // yang menjauh dari pemain yang diam).
  for (const other of world.cars) {
    if (other.isPlayer) continue;
    const gapAlong = other.distance - player.distance;
    const gapLat = Math.abs(other.lateral - player.lateral);
    const closing = player.speed - other.speed > 40;
    if (gapAlong > 0 && gapAlong < 130 && gapLat < 55 && closing) {
      if (!player._nearMissed[other.id]) {
        player._nearMissed[other.id] = true;
        player.nearMiss += 1;
        pushFeed(world, 'NEAR-MISS +100');
      }
    } else if (Math.abs(gapAlong) > 320) {
      player._nearMissed[other.id] = false;
    }
  }

  // Wrong-way: pemain menghadap jauh dari arah trek.
  const trackAngle = world.track.points[player.trackIndex]?.angle ?? 0;
  let diff = player.angle - trackAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  world.wrongWay = Math.abs(diff) > 1.9 && player.speed > 60;

  // Lap selesai / pit / finish.
  if (player.distance >= player.nextLapAt) {
    const lapTime = world.raceTime - player.lapStart;
    player.lastLapTime = lapTime;
    if (player.bestLap === null || lapTime < player.bestLap) player.bestLap = lapTime;
    player.lapStart = world.raceTime;
    player.nextLapAt += world.track.length;
    if (player.lap >= TOTAL_LAPS) {
      world.state = 'finish';
      const position = racePosition(world);
      player.score = finishScore(player, position);
      world.playerFinal = {
        position,
        totalTime: +world.raceTime.toFixed(2),
        bestLap: +(player.bestLap ?? 0).toFixed(2),
        medal: medalFor(position, true),
      };
      pushFeed(world, `FINISH — P${position}`);
    } else {
      player.lap += 1;
      pushFeed(world, `LAP ${player.lap}/${TOTAL_LAPS}`);
      // Pit stop tiap lap selesai (kecuali lap terakhir).
      const stopIndex = player.lap - 2; // lap 2 -> stop 0, lap 3 -> stop 1
      if (stopIndex >= 0 && stopIndex < PIT_ROTATION.length) {
        // Tier kartu = 1 + berapa kali jalur itu sudah dipilih sebelumnya.
        world.pitCards = PIT_ROTATION[stopIndex].map((pathId) => ({
          path: pathId,
          tier: 1 + (player.picks[pathId] ?? 0),
        }));
        world.pitLap = player.lap;
        world.state = 'pit';
        pushFeed(world, 'PIT STOP — CHOOSE A TUNE');
      }
    }
  }

  // Rival juga melewati garis (lap mereka, tanpa pit).
  for (const car of world.cars) {
    if (car.isPlayer) continue;
    if (car.distance >= car.nextLapAt) {
      car.lap += 1;
      car.nextLapAt += world.track.length;
    }
  }

  // Skor live pemain.
  if (world.state !== 'finish') {
    player.score = liveScore(player);
  }

  // Efek visual menua.
  for (const s of world.skids) s.life -= dt * 0.25;
  world.skids = world.skids.filter((s) => s.life > 0);
  for (const s of world.smoke) {
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.size += 14 * dt;
  }
  world.smoke = world.smoke.filter((s) => s.life > 0);
}
