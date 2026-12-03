// CRIMSON CANYON GP — self-test headless (Node, tanpa DOM).
// Menyetir simulasi murni (game/src/sim.js) dengan autopilot dan membuktikan:
// WIN di Canyon & Ridge & dua chassis, LOSE untuk pengemudi diam, dan
// determinisme (seed sama -> hasil sama persis).
// Pakai: node tests/sim-test.mjs  (exit 0 hanya bila semua lolos)

import { createWorld, stepWorld, playerCar, racePosition } from '../game/src/sim.js';
import { trackPointAt, angleDiff } from '../game/src/track.js';
import { CORNER_LAT_ACCEL } from '../game/src/config.js';

const DT = 1 / 60;
const IDLE = {
  up: false, down: false, left: false, right: false,
  boost: false, boostEdge: false, anyEdge: false,
  pitPick: null, restartEdge: false,
};

// Autopilot: bidik titik 320 px di depan garis balap, rem bila tikungan
// di depan lebih tajam dari kecepatan, boost di lurusan, ambil kartu
// pertama saat pit. Setir on/off dengan deadzone kecil.
function drive(world) {
  const car = playerCar(world);
  if (world.state === 'pit') return { ...IDLE, pitPick: 0 };
  if (world.state !== 'race') return { ...IDLE, up: true };
  const near = trackPointAt(world.track, car.distance + 320);
  const far = trackPointAt(world.track, car.distance + 750);
  const want = Math.atan2(near.y - car.y, near.x - car.x);
  const diff = angleDiff(want, car.angle);
  const bend = Math.abs(angleDiff(far.angle, near.angle));
  const kappa = bend / 430;
  const cornerCap = Math.sqrt(CORNER_LAT_ACCEL / Math.max(kappa, 0.00008));
  const tooFast = car.speed > cornerCap + 8;
  const facingAway = Math.abs(diff) > 1.1 && car.speed > 220;
  const brake = tooFast || facingAway;
  const straight = bend < 0.1;
  const boost = straight && car.boost >= 60 && Math.abs(diff) < 1.5;
  return {
    ...IDLE,
    up: !brake,
    down: brake,
    left: diff < -0.05,
    right: diff > 0.05,
    boost,
    boostEdge: boost && !drive._wasBoost,
  };
}
drive._wasBoost = false;

function run(seed, autopilot, maxSeconds = 420, trackId, chassisId) {
  const world = createWorld(seed, { trackId, chassisId });
  const steps = Math.floor(maxSeconds / DT);
  let prevBoost = false;
  for (let i = 0; i < steps; i++) {
    const input = autopilot ? drive(world) : { ...IDLE };
    if (autopilot) {
      input.boostEdge = input.boost && !prevBoost;
      prevBoost = input.boost;
    }
    drive._wasBoost = input.boost;
    stepWorld(world, input, DT);
    if (world.state === 'finish') return world;
  }
  return world;
}

function summarize(label, world) {
  const car = playerCar(world);
  const fin = world.playerFinal;
  const line = {
    track: world.trackId, state: world.state, lap: car.lap,
    position: fin?.position ?? racePosition(world),
    totalTime: fin?.totalTime ?? null,
    bestLap: fin?.bestLap ?? null,
    overtakes: car.overtakes, nearMiss: car.nearMiss,
    score: Math.round(car.score), medal: fin?.medal ?? null,
    raceTime: +world.raceTime.toFixed(1),
    trackLength: Math.round(world.track.length),
  };
  console.log(`${label}:`, JSON.stringify(line));
  return line;
}

function fail(msg) {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

// --- WIN: Canyon Loop, Dart ---
const canyon = run(20261202, true);
const canyonOut = summarize('WIN canyon ', canyon);
if (canyon.state !== 'finish' || !canyon.playerFinal || canyon.playerFinal.position > 3) {
  fail(`WIN canyon tidak finis 3 besar (state=${canyon.state}, pos=${canyon.playerFinal?.position})`);
}

// --- WIN: Ember Ridge, sirkuit kedua ---
const ridge = run(20261203, true, 420, 'ridge');
summarize('WIN ridge  ', ridge);
if (ridge.state !== 'finish' || !ridge.playerFinal || ridge.playerFinal.position > 3) {
  fail(`WIN ridge tidak finis 3 besar (state=${ridge.state}, pos=${ridge.playerFinal?.position})`);
}

// --- WIN: Lancer — chassis sulit harus tetap bisa finis ---
const lancer = run(20261204, true, 420, 'canyon', 'lancer');
summarize('WIN lancer ', lancer);
if (lancer.state !== 'finish' || !lancer.playerFinal) {
  fail(`Lancer tidak finis (state=${lancer.state})`);
}

// --- WIN: Kestrel — chassis tengah harus menang ---
const kestrel = run(20261204, true, 420, 'canyon', 'kestrel');
summarize('WIN kestrel', kestrel);
if (kestrel.state !== 'finish' || !kestrel.playerFinal || kestrel.playerFinal.position > 3) {
  fail(`Kestrel tidak finis 3 besar (state=${kestrel.state}, pos=${kestrel.playerFinal?.position})`);
}

// --- LOSE: pengemudi diam tidak boleh menang sendiri ---
const idle = run(777, false, 120);
const idleCar = playerCar(idle);
console.log('LOSE idle  :', JSON.stringify({
  state: idle.state, lap: idleCar.lap,
  progress: Math.round(idleCar.distance - idleCar.startDistance),
  score: Math.round(idleCar.score), raceTime: +idle.raceTime.toFixed(1),
}));
if (idle.state === 'finish' || idleCar.lap > 1 || (idleCar.distance - idleCar.startDistance) > 500) {
  fail('pengemudi diam finis / maju — game auto-win');
}

// --- DETERMINISME: seed sama -> skor, waktu, posisi sama ---
const first = run(4242, true);
const second = run(4242, true);
const identical = Math.round(playerCar(first).score) === Math.round(playerCar(second).score)
  && first.playerFinal?.totalTime === second.playerFinal?.totalTime
  && first.playerFinal?.position === second.playerFinal?.position;
console.log('DETERMINISM:', JSON.stringify({
  scoreA: Math.round(playerCar(first).score), scoreB: Math.round(playerCar(second).score),
  timeA: first.playerFinal?.totalTime, timeB: second.playerFinal?.totalTime, identical,
}));
if (!identical) fail('seed sama memberi hasil berbeda');

console.log('SIM-TEST PASS: WIN canyon + WIN ridge + WIN lancer + WIN kestrel + LOSE + determinism');
