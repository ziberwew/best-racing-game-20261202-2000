// CRIMSON CANYON GP — pure race simulation (no DOM, no canvas, no audio).
// Owns the world: countdown -> race -> pit draft -> finish. The per-car
// physics live in racers.js; this file only stages the race, offers pit
// cards, and settles the result. Deterministic given seed + inputs.
import {
  BOOST,
  CHASSIS,
  COLORS,
  EVENT_BOOST,
  EVENT_DRIFT,
  EVENT_FINISH,
  EVENT_LAP,
  EVENT_OVERTAKE,
  EVENT_PIT,
  LAPS,
  MEDALS,
  PIT_CARDS,
  RIVALS,
  SCORING,
  STEP,
  TRACK_POINTS,
  TRACKS,
  TUNING_TRACKS,
} from "./config.js";
import { hashSeed, mulberry32 } from "./random.js";
import { buildTrack, trackPointAt } from "./track.js";
import {
  racePosition,
  updatePlayer,
  updateRivals,
} from "./racers.js";

export {
  EVENT_LAP,
  EVENT_FINISH,
  EVENT_OVERTAKE,
  EVENT_PIT,
  EVENT_BOOST,
  EVENT_DRIFT,
  racePosition,
};

const PLAYER_DEF = {
  name: "YOU",
  color: "#d93749",
  number: 1,
  pace: 1,
  offset: 0,
  shape: "dart",
};

const COUNTDOWN_SECONDS = 3.2;
const FINISH_SETTLE_SECONDS = 8;

function normalizeSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) {
    return seed >>> 0;
  }
  return hashSeed(String(seed));
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function makeCar(track, definition, slot, isPlayer) {
  const row = Math.floor(slot / 2);
  const column = slot % 2;
  const progress = -42 - row * 48 - column * 18;
  const lateral = column === 0 ? -27 : 27;
  const point = trackPointAt(track, progress);
  return {
    x: point.x - Math.sin(point.angle) * lateral,
    y: point.y + Math.cos(point.angle) * lateral,
    angle: point.angle,
    speed: 0,
    lap: 1,
    progress,
    finished: false,
    finishTime: 0,
    color: definition.color,
    name: definition.name,
    number: definition.number,
    offset: lateral,
    pace: definition.pace,
    shape: definition.shape,
    isPlayer,
    boost: 0,
    boosting: false,
    drifting: false,
    slip: 0,
    slipLocked: false,
    offTrack: false,
    lapStartTime: 0,
    lastLapTime: 0,
    bestLap: null,
    overtakes: 0,
    nearMiss: 0,
    score: 0,
    smoke: [],
    skid: [],
    _trackIndex: point.index,
    _trackDistance: point.distance,
    _lateral: lateral,
    _curvature: point.curvature,
    _completedLaps: 0,
    _lastPosition: 8,
    _rivalGaps: {},
    _nearMissed: {},
    _steer: 0,
    _vx: 0,
    _vy: 0,
    _scrapeCooldown: 0,
  };
}

// Three distinct tuning cards for the next pit stop: the tier offered is the
// driver's current tier + 1 on that track (capped at tier 5).
function offerPitCards(world) {
  const rng = world._cardRng;
  const tracks = [...TUNING_TRACKS];
  for (let i = tracks.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
  }
  const cards = tracks.slice(0, 3).map((track) => {
    const level = clamp(world.tuningLevels[track.stat] || 0, 0, 4);
    const tier = level + 1;
    return PIT_CARDS.find((c) => c.stat === track.stat && c.tier === tier)
      || PIT_CARDS.find((c) => c.stat === track.stat);
  });
  world.pitCards = cards;
  world.pitChoice = cards;
  return cards;
}

function medalFor(position, bestLap) {
  if (position <= (MEDALS.gold ?? 1)) return "S";
  if (position <= (MEDALS.silver ?? 3)) return "A";
  if (position <= (MEDALS.bronze ?? 5)) return "B";
  return "C";
}

function settleFinish(world) {
  const player = playerCar(world);
  const position = racePosition(world, player);
  // finalizePlayer (racers.js) already added the win bonus at the line.
  world.playerFinal = {
    position,
    totalTime: player.finishTime,
    bestLap: player.bestLap,
    overtakes: player.overtakes,
    medal: medalFor(position, player.bestLap),
    score: Math.round(player.score),
  };
  world.state = "finish";
}

export function trackDef(trackId) {
  const list = Array.isArray(TRACKS) && TRACKS.length > 0
    ? TRACKS
    : [{ id: "canyon", name: "CRIMSON CANYON", points: TRACK_POINTS }];
  return list.find((t) => t.id === trackId) || list[0];
}

export function chassisDef(chassisId) {
  const list = Array.isArray(CHASSIS) && CHASSIS.length > 0
    ? CHASSIS
    : [{ id: "dart", name: "CRIMSON DART", topSpeed: 1, accel: 1, grip: 1, shape: "dart" }];
  return list.find((c) => c.id === chassisId) || list[0];
}

// Effective handling = pit tuning x chassis multipliers. Pit tuning stays
// pure in world.tuning (shown on the pit screen); physics reads _effTuning.
export function effectiveTuning(world) {
  const t = world.tuning;
  const c = world.chassis || { topSpeed: 1, accel: 1, grip: 1 };
  return {
    topSpeed: t.topSpeed * c.topSpeed,
    accel: t.accel * c.accel,
    grip: t.grip * c.grip,
    boostCap: t.boostCap,
    slip: t.slip,
  };
}

export function createWorld(seed, options) {
  const clean = normalizeSeed(seed);
  const trackId = typeof options === "string"
    ? options
    : options?.trackId || "canyon";
  const def = trackDef(trackId);
  const chassisId = typeof options === "string"
    ? "dart"
    : options?.chassisId || "dart";
  const chassis = chassisDef(chassisId);
  const track = buildTrack(def.points);
  const rng = mulberry32(clean);
  const cars = [makeCar(track, PLAYER_DEF, 7, true)];
  cars[0].shape = chassis.shape;
  for (let i = 0; i < RIVALS.length; i += 1) {
    cars.push(makeCar(track, RIVALS[i], i, false));
  }
  const world = {
    seed: clean,
    trackId: def.id,
    trackName: def.name,
    chassisId: chassis.id,
    chassisName: chassis.name,
    chassis,
    track,
    cars,
    state: "countdown",
    countdown: COUNTDOWN_SECONDS,
    time: 0,
    raceTime: 0,
    elapsedTime: 0,
    lap: 1,
    events: 0,
    message: [],
    tuning: { topSpeed: 1, accel: 1, grip: 1, boostCap: 1, slip: 1 },
    tuningLevels: { topSpeed: 0, accel: 0, grip: 0, boostCap: 0, slip: 0 },
    pitCards: [],
    pitChoice: null,
    pitCompletedLap: 0,
    playerFinal: null,
    winner: null,
    bestLap: null,
    goTTL: 0,
    padCooldown: 0,
    mouseX: -1,
    mouseY: -1,
    _fxRng: rng,
    _cardRng: mulberry32(clean ^ 0x9e3779b9),
    _finishStartedTime: null,
    _pitOfferedForLap: 0,
  };
  offerPitCards(world);
  return world;
}

export function playerCar(world) {
  return world.cars[0];
}

export function applyPitCard(world, index) {
  const cards = world.pitChoice || world.pitCards || [];
  const card = cards[index];
  if (!card || world.state !== "pit") return false;
  const stat = card.stat;
  const bonus = card.bonus || card.perTier || 0.06;
  world.tuning[stat] = (world.tuning[stat] || 1) * (1 + bonus);
  world.tuningLevels[stat] = clamp((world.tuningLevels[stat] || 0) + 1, 0, 5);
  world.message.push({
    text: `TUNED: ${card.name} +${Math.round(bonus * 100)}%`,
    x: playerCar(world).x,
    y: playerCar(world).y - 42,
    ttl: 2,
    color: COLORS.gold,
  });
  world.pitChoice = cards;
  world.state = "race";
  return true;
}

function ageEffects(world, dt) {
  for (const car of world.cars) {
    for (const puff of car.smoke) puff.ttl -= dt;
    car.smoke = car.smoke.filter((p) => p.ttl > 0);
    for (const mark of car.skid) mark.ttl -= dt;
    car.skid = car.skid.filter((m) => m.ttl > 0);
  }
  for (const msg of world.message) msg.ttl -= dt;
  world.message = world.message.filter((m) => m.ttl > 0);
  if (world.goTTL > 0) world.goTTL = Math.max(0, world.goTTL - dt);
}

function validPick(input) {
  const pick = input ? input.pitPick : null;
  return Number.isInteger(pick) && pick >= 0 && pick <= 2 ? pick : -1;
}

export function stepWorld(world, input, dt) {
  if (!world || !Number.isFinite(dt) || dt <= 0) return world;
  dt = Math.min(dt, 1 / 20);
  input = input || {};
  world.events = 0;

  if (input.restartEdge) {
    const fresh = createWorld(world.seed, { trackId: world.trackId || "canyon", chassisId: world.chassisId || "dart" });
    for (const key of Object.keys(world)) delete world[key];
    Object.assign(world, fresh);
    return world;
  }

  if (world.state === "countdown") {
    world.countdown -= dt;
    ageEffects(world, dt);
    if (world.countdown <= 0) {
      world.countdown = 0;
      world.state = "race";
      world.message.push({
        text: "GO!",
        x: playerCar(world).x,
        y: playerCar(world).y - 60,
        ttl: 0.9,
        color: COLORS.gold,
      });
    }
    return world;
  }

  if (world.state === "pit") {
    const pick = validPick(input);
    if (pick >= 0) applyPitCard(world, pick);
    ageEffects(world, dt);
    return world;
  }

  if (world.state === "finish") {
    ageEffects(world, dt);
    return world;
  }

  // Race.
  world.time += dt;
  world.raceTime = world.time;
  world.elapsedTime = world.time;
  world.padCooldown = Math.max(0, (world.padCooldown || 0) - dt);
  world._effTuning = effectiveTuning(world);
  const player = playerCar(world);
  const completedBefore = player._completedLaps || 0;
  updatePlayer(world, player, input, dt, world.track);
  updateRivals(world, dt, world.track);
  world.lap = player.lap;
  world.bestLap = player.bestLap;
  ageEffects(world, dt);

  const completed = player._completedLaps || 0;
  if (
    (world.events & EVENT_LAP) !== 0 &&
    completed > completedBefore &&
    completed < LAPS &&
    world._pitOfferedForLap !== completed
  ) {
    world._pitOfferedForLap = completed;
    world.pitCompletedLap = completed;
    offerPitCards(world);
    world.events |= EVENT_PIT;
    world.state = "pit";
    return world;
  }

  if (player.finished) {
    const settled =
      world._finishStartedTime !== null &&
      world.time - world._finishStartedTime > FINISH_SETTLE_SECONDS;
    const allDone = world.cars.every((c) => c.finished);
    if (settled || allDone) settleFinish(world);
  }
  return world;
}
