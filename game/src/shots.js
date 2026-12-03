import * as Config from './config.js';
import * as Track from './track.js';
import { createWorld, stepWorld, playerCar } from './sim.js';
import * as Sim from './sim.js';
import {
  SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_PIT, SCREEN_FINISH
} from './render.js';

export const SHOT_NAMES = ['cover', 'start', 'pit', 'finish'];

const STEP = Config.STEP ?? 1 / 60;
const LAPS = Config.LAPS ?? 3;
const BOOST = Config.BOOST ?? { max: 100, minUse: 25 };
const FALLBACK_POINTS = [
  { x: 700, y: 430 }, { x: 1760, y: 330 }, { x: 2830, y: 580 },
  { x: 3100, y: 1200 }, { x: 2620, y: 1900 }, { x: 1690, y: 2020 },
  { x: 1370, y: 1440 }, { x: 650, y: 1810 }, { x: 380, y: 1050 }
];
const SHAPES = ['dart', 'wedge', 'pod', 'arrow', 'blade', 'comet', 'bolt', 'wedge'];
const COLORS = ['#d93749', '#69d9ce', '#eca86a', '#b0b8ee', '#eee2bc', '#db79a5', '#74b8e3', '#a9c77d'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mod = (v, n) => ((v % n) + n) % n;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

function xy(value) {
  const p = value?.point ?? value?.position ?? value?.pos ?? value;
  const x = Array.isArray(p) ? p[0] : p?.x;
  const y = Array.isArray(p) ? p[1] : p?.y;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function makeTrack(world) {
  if (world.track) return world.track;
  const points = Config.TRACK_POINTS ?? FALLBACK_POINTS;
  let track;
  if (typeof Track.buildTrack === 'function') {
    try {
      track = Track.buildTrack(points);
    } catch {
      track = null;
    }
  }
  world.track = track ?? { points };
  return world.track;
}

function trackTools(track) {
  const raw = Array.isArray(track) ? track
    : track.points ?? track.samples ?? track.controlPoints ?? Config.TRACK_POINTS ?? FALLBACK_POINTS;
  const parsed = Array.isArray(raw) ? raw.map(xy).filter(Boolean) : [];
  const nodes = parsed.length >= 3 ? parsed : FALLBACK_POINTS;
  const distances = [0];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    distances.push(distances[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const polygonLength = distances[distances.length - 1];
  const length = [track.totalLength, track.length, track.totalDistance]
    .find(n => Number.isFinite(n) && n > 100) ?? polygonLength;

  function point(distance) {
    const d = mod(distance, length);
    if (typeof Track.trackPointAt === 'function') {
      try {
        const result = xy(Track.trackPointAt(track, d));
        if (result) return result;
      } catch {
        // The polygon adapter also supports minimal local track fallbacks.
      }
    }
    const scaled = d / length * polygonLength;
    let i = 0;
    while (i < nodes.length - 1 && distances[i + 1] < scaled) i++;
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const t = (scaled - distances[i]) / Math.max(1, distances[i + 1] - distances[i]);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function at(distance) {
    const p = point(distance);
    const next = point(distance + 3);
    return { ...p, angle: Math.atan2(next.y - p.y, next.x - p.x) };
  }
  return { length, at };
}

// No mutation, clocks, random calls, or retained controller state.
function autopilot(world, track, tools) {
  const car = playerCar(world) ?? world.cars[0];
  const progress = Number.isFinite(car.progress) ? car.progress : 0;
  const target = tools.at(progress + 260);
  const near = tools.at(progress + 80);
  const ahead = tools.at(progress + 410);
  const error = wrap(Math.atan2(target.y - car.y, target.x - car.x) - car.angle);
  const curvature = Math.abs(wrap(ahead.angle - near.angle));
  const sharp = curvature > 0.62;
  const brake = (sharp && car.speed > 305) || (Math.abs(error) > 1.1 && car.speed > 220);
  const straight = curvature < 0.24 && Math.abs(error) < 0.20 && !car.offTrack;
  const boost = straight && (
    car.boost >= (BOOST.max ?? 100) * 0.97 ||
    (car.boosting && car.boost > (BOOST.minUse ?? 25))
  );
  return {
    up: true,
    down: brake,
    left: error < -0.035,
    right: error > 0.035,
    boost,
    boostEdge: boost && !car.boosting,
    drift: sharp && Math.abs(error) > 0.13 && car.speed > 230,
    anyEdge: false,
    pitPick: -1,
    restartEdge: false,
    mouseX: -1,
    mouseY: -1,
    mouseEdge: false
  };
}

function equip(world) {
  if (typeof Sim.applyPitCard === 'function') Sim.applyPitCard(world, 0);
  if (world.state === 'pit') {
    world.state = 'race';
    world.pitChoice = null;
  }
}

function decorate(world) {
  world.tuning ??= { topSpeed: 1, accel: 1, grip: 1, boostCap: 1, slip: 1 };
  world.message ??= [];
  world.cars.forEach((car, i) => {
    car.shape ??= Config.RIVALS?.[i - 1]?.shape ?? SHAPES[i % SHAPES.length];
    car.color ??= COLORS[i % COLORS.length];
    car.number ??= i === 0 ? 7 : i + 10;
    car.name ??= i === 0 ? 'YOU' : `RIVAL ${i}`;
    car.isPlayer = i === 0;
    car.smoke ??= [];
    car.skid ??= [];
  });
}

function drive(world, track, tools, maxSeconds, stop) {
  const count = Math.ceil(maxSeconds / STEP);
  for (let i = 0; i < count; i++) {
    if (stop?.(world)) break;
    if (world.state === 'finish') break;
    if (world.state === 'pit') {
      equip(world);
      continue;
    }
    stepWorld(world, autopilot(world, track, tools), STEP);
  }
}

function place(car, tools, distance, lateral = 0, lap = 2) {
  const point = tools.at(distance);
  car.x = point.x - Math.sin(point.angle) * lateral;
  car.y = point.y + Math.cos(point.angle) * lateral;
  car.angle = point.angle;
  car.progress = mod(distance, tools.length);
  car.lap = lap + Math.floor(distance / tools.length);
  car.offset = lateral;
  car.finished = false;
  car.finishTime = 0;
  car.offTrack = false;
  car.boosting = false;
  car.drifting = false;
  car.slipLocked = false;
  car.slip = 0;
  car.smoke = [];
  car.skid = [];
}

function setRaceClock(world, time) {
  world.time = time;
  if ('raceTime' in world) world.raceTime = time;
  if ('elapsedTime' in world) world.elapsedTime = time;
}

function stageStart(world) {
  const neutral = {
    up: false, down: false, left: false, right: false, boost: false,
    boostEdge: false, anyEdge: false, pitPick: -1, restartEdge: false
  };
  const grid = world.cars.map(car => ({
    x: car.x, y: car.y, angle: car.angle, progress: car.progress, lap: car.lap
  }));
  for (let i = 0; i < Math.ceil(8 / STEP); i++) {
    if (world.state !== 'countdown' || world.countdown <= 1.6 + STEP) break;
    stepWorld(world, neutral, STEP);
  }
  world.cars.forEach((car, i) => {
    Object.assign(car, grid[i]);
    car.speed = 0;
    car.boosting = false;
    car.drifting = false;
    car.smoke = [];
    car.skid = [];
  });
  world.state = 'countdown';
  world.countdown = 1.6;
  world.events = 0;
  world.message = [];
  return { screen: SCREEN_COUNTDOWN };
}

function stageCover(world, track, tools) {
  drive(world, track, tools, 43);
  const p = playerCar(world) ?? world.cars[0];
  let distance = tools.length * 0.23;
  let best = -Infinity;
  for (let f = 0.16; f < 0.84; f += 0.02) {
    const d = tools.length * f;
    const turn = Math.abs(wrap(tools.at(d + 180).angle - tools.at(d - 140).angle));
    const score = -Math.abs(turn - 0.54) + Math.cos(f * 19) * 0.035;
    if (score > best) {
      best = score;
      distance = d;
    }
  }
  const gaps = [0, 76, 126, 246, -104, -204, -332, -472];
  const lateral = [-14, -4, 23, -35, 40, -30, 25, -8];
  world.cars.forEach((car, i) => {
    place(car, tools, distance + gaps[i], lateral[i], 2);
    car.speed = i === 0 ? 510 : 427 + i * 8;
    car.boost = i === 0 ? 82 : 35 + i * 6;
    car.bestLap = 28.41 + i * 0.41;
  });
  p.angle += 0.105;
  p.boosting = true;
  p.drifting = true;
  p.slipLocked = true;
  p.slip = Config.SLIP?.lockTime ?? 1.2;
  p.overtakes = 3;
  p.nearMiss = 2;
  p.score = 2890;
  p.lastLapTime = 28.41;
  p.lapStartTime = 28.41;
  const tangent = tools.at(distance).angle;
  const tx = Math.cos(tangent);
  const ty = Math.sin(tangent);
  const nx = -ty;
  const ny = tx;
  for (let i = 0; i < 19; i++) {
    const back = 24 + i * 8;
    const side = Math.sin(i * 2.31) * (8 + i * 0.6);
    p.smoke.push({
      x: p.x - tx * back + nx * side,
      y: p.y - ty * back + ny * side,
      r: 5 + i * 0.7,
      ttl: 1.35 - i * 0.045
    });
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const a = tools.at(distance - 25 - i * 10);
      const b = tools.at(distance - 35 - i * 10);
      p.skid.push({
        x1: a.x - Math.sin(a.angle) * (side * 12 - 14),
        y1: a.y + Math.cos(a.angle) * (side * 12 - 14),
        x2: b.x - Math.sin(b.angle) * (side * 12 - 14),
        y2: b.y + Math.cos(b.angle) * (side * 12 - 14),
        ttl: 2.8 - i * 0.075
      });
    }
  }
  world.state = 'race';
  world.lap = 2;
  world.countdown = 0;
  world.winner = null;
  world.playerFinal = null;
  world.events = 0;
  world.message = [
    { text: 'DRIFT +34 BOOST', x: p.x - 54, y: p.y - 86, ttl: 1.45, color: '#f6cc73' }
  ];
  setRaceClock(world, 38.6);
  return { screen: SCREEN_RACE };
}

function stagePit(world, track, tools) {
  drive(world, track, tools, 180, w => w.state === 'pit');
  world.state = 'pit';
  world.countdown = 0;
  world.lap = 2;
  world.pitCompletedLap = 1;
  world.events = 0;
  world.message = [];
  const p = playerCar(world) ?? world.cars[0];
  p.lastLapTime = Number.isFinite(p.lastLapTime) && p.lastLapTime > 0 ? p.lastLapTime : 28.41;
  p.bestLap = Number.isFinite(p.bestLap) && p.bestLap > 0 ? p.bestLap : p.lastLapTime;
  const configured = Array.isArray(Config.TUNING_TRACKS)
    ? Config.TUNING_TRACKS : Object.values(Config.TUNING_TRACKS ?? {});
  const choice = world.pitChoice;
  const valid = Array.isArray(choice) ? choice.length >= 3
    : Array.isArray(choice?.cards ?? choice?.choices ?? choice?.options);
  if (!valid) {
    world.pitChoice = configured.length >= 3 ? configured.slice(0, 3) : [
      { name: 'REDLINE RIDGE', tier: 1, stat: 'TOP SPEED', desc: 'More top speed for the long canyon straights.' },
      { name: 'APEX ANCHOR', tier: 2, stat: 'GRIP', desc: 'More grip to carry speed through the switchbacks.' },
      { name: 'EMBER CELL', tier: 1, stat: 'BOOST CAPACITY', desc: 'A larger boost reserve for your next attack.' }
    ];
  }
  world.mouseX = 640;
  world.mouseY = 390;
  return { screen: SCREEN_PIT };
}

function stageFinish(world, track, tools) {
  const p = playerCar(world) ?? world.cars[0];
  drive(world, track, tools, 420, () => p.finished || world.state === 'finish');
  world.cars.forEach((car, i) => {
    place(car, tools, 24 - i * 115, (i % 3 - 1) * 29, LAPS);
    car.speed = i === 0 ? 330 : 290;
  });
  p.finished = true;
  p.finishTime = 89.30;
  p.bestLap = 27.82;
  p.lastLapTime = 28.05;
  p.overtakes = 17;
  p.score = 6672;
  p.boost = 26;
  world.state = 'finish';
  world.lap = LAPS;
  world.countdown = 0;
  world.events = 0;
  world.winner = p;
  world.message = [];
  setRaceClock(world, 89.30);
  world.playerFinal = {
    position: 1,
    totalTime: 89.30,
    bestLap: 27.82,
    overtakes: 17,
    medal: 'S',
    score: 6672
  };
  return { screen: SCREEN_FINISH };
}

export function stageShot(name, world) {
  const fresh = createWorld(world.seed, { trackId: world.trackId || 'canyon', chassisId: world.chassisId || 'dart' });
  for (const key of Object.keys(world)) delete world[key];
  Object.assign(world, fresh);
  decorate(world);
  const track = makeTrack(world);
  const tools = trackTools(track);
  if (name === 'cover') return stageCover(world, track, tools);
  if (name === 'pit') return stagePit(world, track, tools);
  if (name === 'finish') return stageFinish(world, track, tools);
  return stageStart(world);
}
