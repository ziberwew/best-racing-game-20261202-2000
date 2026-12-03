// Pementasan scene screenshot (?scene=cover|start|pit|finish).
// Setiap scene menjalankan simulasi deterministik yang sama dengan
// sim-test, lalu membekukan dunia pada momen yang difoto — jadi angka
// di HUD (waktu, lap, posisi, skor) adalah angka balapan sungguhan,
// bukan angka yang diketik manual.

import { stepWorld, playerCar } from './sim.js';
import { trackPointAt } from './track.js';
import { angleDiff } from './track.js';
import { CORNER_LAT_ACCEL } from './config.js';

export const SCENES = ['cover', 'start', 'pit', 'finish'];

const DT = 1 / 60;
const IDLE = {
  up: false, down: false, left: false, right: false,
  boost: false, boostEdge: false, anyEdge: false,
  pitPick: null, restartEdge: false,
};

// Autopilot pementasan: kejar titik di depan, rem ikut kelengkungan,
// boost di lurusan, pilih kartu pertama saat pit.
function stageBot(world) {
  const car = playerCar(world);
  if (world.state === 'pit') return { ...IDLE, pitPick: 0 };
  if (world.state !== 'race') return { ...IDLE, up: true };
  const look = trackPointAt(world.track, car.distance + 300);
  const far = trackPointAt(world.track, car.distance + 700);
  const want = Math.atan2(look.y - car.y, look.x - car.x);
  const diff = angleDiff(want, car.angle);
  const bend = Math.abs(angleDiff(far.angle, look.angle));
  const curve = bend / 400;
  const cornerCap = Math.sqrt(CORNER_LAT_ACCEL / Math.max(curve, 0.00008));
  const brake = (car.speed > cornerCap + 10) || (Math.abs(diff) > 1.1 && car.speed > 220);
  const straight = bend < 0.12;
  const boost = straight && car.boost >= 60 && Math.abs(diff) < 1.5;
  return {
    ...IDLE,
    up: !brake,
    down: brake,
    left: diff < -0.06,
    right: diff > 0.06,
    boost,
    boostEdge: boost && !stageBot._prevBoost,
  };
}
stageBot._prevBoost = false;

// Majukan dunia sampai kondisi terpenuhi (atau batas langkah).
function advanceUntil(world, done, maxSeconds = 400) {
  const maxSteps = Math.floor(maxSeconds / DT);
  let lastBoost = false;
  for (let i = 0; i < maxSteps; i++) {
    const input = stageBot(world);
    input.boostEdge = input.boost && !lastBoost;
    lastBoost = input.boost;
    stageBot._prevBoost = input.boost;
    stepWorld(world, input, DT);
    if (done(world)) return true;
  }
  return false;
}

// Bekukan dunia pada satu scene. Dipanggil main.js sebelum frame pertama.
export function stageScene(world, scene) {
  if (scene === 'start') {
    // Countdown dengan 2 dari 5 lampu menyala, grid 8 mobil di belakang garis.
    world.state = 'countdown';
    world.countdown = 1.8;
    return world;
  }
  if (scene === 'cover') {
    // Tengah lap 2: pack rapat, kecepatan tinggi, boost terisi.
    advanceUntil(world, (w) => w.state === 'race' && w.raceTime >= 38.6);
    return world;
  }
  if (scene === 'pit') {
    // Layar pit-draft setelah lap 1 selesai.
    advanceUntil(world, (w) => w.state === 'pit');
    return world;
  }
  if (scene === 'finish') {
    // Layar FINISH setelah 3 lap.
    advanceUntil(world, (w) => w.state === 'finish');
    return world;
  }
  return world;
}
