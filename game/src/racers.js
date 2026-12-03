import {
  BASE_SPEED,
  BOOST,
  COLORS,
  EVENT_BOOST,
  EVENT_DRIFT,
  EVENT_FINISH,
  EVENT_LAP,
  EVENT_OVERTAKE,
  LAPS,
  MEDALS,
  PHYSICS,
  SCORING,
  SLIP,
  TRACK_WIDTH,
} from "./config.js";
import {
  nearestOnTrack,
  progressDelta,
  trackPointAt,
} from "./track.js";

const TAU = Math.PI * 2;
const CONTACT_DISTANCE = 34;

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

// Effective handling: pit tuning x chassis multipliers, resolved by sim.js
// into world._effTuning each race step; falls back to plain tuning.
function eff(world) {
  return world._effTuning || world.tuning;
}

function angleDifference(from, to) {
  return ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

function normalizeAngle(angle) {
  return ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

function moveTowards(value, target, amount) {
  if (value < target) return Math.min(target, value + amount);
  return Math.max(target, value - amount);
}

function message(world, car, text, color = COLORS.gold, ttl = 1.7) {
  world.message.push({
    text,
    x: car.x,
    y: car.y - 42,
    ttl,
    color,
  });

  if (world.message.length > 32) {
    world.message.splice(0, world.message.length - 32);
  }
}

function randomFX(world) {
  return typeof world._fxRng === "function" ? world._fxRng() : 0.5;
}

function saveProjection(car, nearest) {
  car._trackIndex = nearest.index;
  car._trackDistance = nearest.distance;
  car._lateral = nearest.lateral;
  car._curvature = nearest.point.curvature;

  if (car.isPlayer) {
    car.offset = nearest.lateral;
  }
}

function projectionDelta(track, previous, next) {
  let delta =
    progressDelta(track, previous.index, next.index) +
    (next.distance - track.cumulative[next.index]) -
    (previous.distance - track.cumulative[previous.index]);

  if (delta > track.totalLength / 2) delta -= track.totalLength;
  if (delta < -track.totalLength / 2) delta += track.totalLength;

  return delta;
}

function compareCars(a, b) {
  if (a === b) return 0;

  if (a.finished && b.finished) {
    const aTime = Number.isFinite(a.finishTime) ? a.finishTime : Infinity;
    const bTime = Number.isFinite(b.finishTime) ? b.finishTime : Infinity;
    if (aTime !== bTime) return aTime - bTime;
  } else if (a.finished !== b.finished) {
    return a.finished ? -1 : 1;
  }

  if (a.lap !== b.lap) return b.lap - a.lap;
  if (a.progress !== b.progress) return b.progress - a.progress;
  return a.number - b.number;
}

export function racePosition(world, car) {
  let position = 1;

  for (const other of world.cars) {
    if (other !== car && compareCars(other, car) < 0) {
      position += 1;
    }
  }

  return position;
}

export function carSpeedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.42);
}

function updateSlipstream(world, car, dt, projection) {
  const forwardX = Math.cos(projection.point.angle);
  const forwardY = Math.sin(projection.point.angle);
  const range = SLIP.range * eff(world).slip;
  let target = null;
  let nearestForward = Infinity;

  for (const rival of world.cars) {
    if (rival === car || rival.finished) continue;

    const dx = rival.x - car.x;
    const dy = rival.y - car.y;
    const forward = dx * forwardX + dy * forwardY;
    const sideways = -dx * forwardY + dy * forwardX;

    if (
      forward > 12 &&
      forward < range &&
      Math.abs(sideways) < SLIP.lateral &&
      Math.cos(rival.angle - projection.point.angle) > 0.35 &&
      forward < nearestForward
    ) {
      target = rival;
      nearestForward = forward;
    }
  }

  if (target && car.speed > 80) {
    car.slip = Math.min(
      SLIP.lockTime,
      car.slip + dt * eff(world).slip,
    );
  } else {
    car.slip = Math.max(0, car.slip - dt * 1.6);
  }

  if (car.slip >= SLIP.lockTime - 1e-9 && !car.slipLocked) {
    car.slipLocked = true;
    message(world, car, "SLIPSTREAM LOCKED", COLORS.teal);
  }

  if (car.slip <= 0) {
    car.slipLocked = false;
  }
}

function separatePair(a, b, playerOnly = false) {
  if (a.finished || b.finished) return;

  let dx = a.x - b.x;
  let dy = a.y - b.y;
  let distance = Math.hypot(dx, dy);

  if (distance >= CONTACT_DISTANCE) return;

  if (distance < 0.0001) {
    dx = -Math.sin(a.angle);
    dy = Math.cos(a.angle);
    distance = 1;
  }

  const nx = dx / distance;
  const ny = dy / distance;
  const overlap = CONTACT_DISTANCE - distance + 0.01;
  const aShare = playerOnly ? 0.7 : 0.5;
  const bShare = 1 - aShare;

  a.x += nx * overlap * aShare;
  a.y += ny * overlap * aShare;
  b.x -= nx * overlap * bShare;
  b.y -= ny * overlap * bShare;

  const aVX = Number.isFinite(a._vx)
    ? a._vx
    : Math.cos(a.angle) * a.speed;
  const aVY = Number.isFinite(a._vy)
    ? a._vy
    : Math.sin(a.angle) * a.speed;
  const bVX = Number.isFinite(b._vx)
    ? b._vx
    : Math.cos(b.angle) * b.speed;
  const bVY = Number.isFinite(b._vy)
    ? b._vy
    : Math.sin(b.angle) * b.speed;
  const closingSpeed = (aVX - bVX) * nx + (aVY - bVY) * ny;

  if (closingSpeed < 0) {
    a._vx = aVX - nx * closingSpeed * 0.45;
    a._vy = aVY - ny * closingSpeed * 0.45;
    b._vx = bVX + nx * closingSpeed * 0.45;
    b._vy = bVY + ny * closingSpeed * 0.45;
    a.speed *= 0.985;
    b.speed *= 0.985;
  }
}

function separateAllCars(world) {
  for (let pass = 0; pass < 2; pass += 1) {
    for (let a = 0; a < world.cars.length; a += 1) {
      for (let b = a + 1; b < world.cars.length; b += 1) {
        separatePair(world.cars[a], world.cars[b]);
      }
    }
  }
}

function separatePlayer(world, car) {
  for (let pass = 0; pass < 2; pass += 1) {
    for (const rival of world.cars) {
      if (rival !== car) separatePair(car, rival, true);
    }
  }
}

function constrainToCanyon(world, car, track, nearest) {
  const wallDistance = TRACK_WIDTH / 2 + 46;

  if (nearest.dist <= wallDistance) return nearest;

  const side = nearest.lateral >= 0 ? 1 : -1;
  const allowedDistance = wallDistance - 2;
  const nx = -Math.sin(nearest.point.angle);
  const ny = Math.cos(nearest.point.angle);

  car.x = nearest.point.x + nx * allowedDistance * side;
  car.y = nearest.point.y + ny * allowedDistance * side;
  car.speed *= PHYSICS.wallLoss;
  car._vx = Math.cos(car.angle) * car.speed;
  car._vy = Math.sin(car.angle) * car.speed;
  car.sparks = true;
  car._sparksTime = 0.18;

  if ((car._scrapeCooldown || 0) <= 0) {
    message(world, car, "CANYON SCRAPE", COLORS.ember, 1.1);
    car._scrapeCooldown = 1;
  }

  return nearestOnTrack(track, car.x, car.y, nearest.index);
}

function addParticle(world, car, kind) {
  const jitter = randomFX(world) - 0.5;
  const side = randomFX(world) < 0.5 ? -1 : 1;
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const normalX = -forwardY;
  const normalY = forwardX;
  const isSpark = kind === "spark";
  const life = isSpark ? 0.22 + randomFX(world) * 0.18 : 0.65 + randomFX(world) * 0.4;
  const color =
    kind === "dust"
      ? COLORS.sand
      : isSpark
        ? COLORS.gold
        : COLORS.smoke;

  car.smoke.push({
    x: car.x - forwardX * 18 + normalX * side * 11,
    y: car.y - forwardY * 18 + normalY * side * 11,
    vx:
      -forwardX * Math.abs(car.speed) * 0.13 +
      normalX * (jitter * (isSpark ? 180 : 45)),
    vy:
      -forwardY * Math.abs(car.speed) * 0.13 +
      normalY * (jitter * (isSpark ? 180 : 45)),
    ttl: life,
    life,
    maxLife: life,
    size: isSpark ? 1.8 : 5 + randomFX(world) * 5,
    growth: isSpark ? 0 : 13,
    alpha: isSpark ? 0.95 : 0.5,
    color,
    kind,
    type: kind,
  });

  if (car.smoke.length > 96) {
    car.smoke.splice(0, car.smoke.length - 96);
  }
}

function spawnDrivingEffects(world, car, dt, oldX, oldY, oldAngle) {
  car._effectTimer = Math.max(0, (car._effectTimer || 0) - dt);
  if (car._effectTimer > 0 || Math.abs(car.speed) < 40) return;

  car._effectTimer = 0.045;

  if (car.offTrack) {
    addParticle(world, car, "dust");
    addParticle(world, car, "dust");
  } else if (car.drifting) {
    addParticle(world, car, "smoke");
  }

  if (car.sparks) {
    addParticle(world, car, "spark");
    addParticle(world, car, "spark");
  }

  if (!car.drifting) return;

  for (const side of [-1, 1]) {
    const life = 4.5;
    car.skid.push({
      x1:
        oldX -
        Math.cos(oldAngle) * 15 -
        Math.sin(oldAngle) * side * 10,
      y1:
        oldY -
        Math.sin(oldAngle) * 15 +
        Math.cos(oldAngle) * side * 10,
      x2:
        car.x -
        Math.cos(car.angle) * 15 -
        Math.sin(car.angle) * side * 10,
      y2:
        car.y -
        Math.sin(car.angle) * 15 +
        Math.cos(car.angle) * side * 10,
      ttl: life,
      life,
      width: 2.6,
      alpha: 0.38,
      color: "#14151b",
    });
  }

  if (car.skid.length > 160) {
    car.skid.splice(0, car.skid.length - 160);
  }
}

function collectBoostPad(world, car, track, oldProgress) {
  if (car.progress <= oldProgress || world.padCooldown > 0) return;

  for (const pad of track.pads || []) {
    const lapNumber =
      Math.floor((oldProgress - pad.distance) / track.totalLength) + 1;
    const crossing = pad.distance + lapNumber * track.totalLength;

    if (crossing > oldProgress && crossing <= car.progress) {
      car.boost = Math.min(BOOST.max, car.boost + BOOST.gainPad);
      world.padCooldown = BOOST.padCooldown;
      pad.flash = 0.45;
      message(world, car, "BOOST PAD +45", COLORS.teal);
      break;
    }
  }
}

function advanceLaps(world, car, oldProgress, dt) {
  if (car.finished || car.progress <= oldProgress) return;

  const track = world.track;
  const delta = car.progress - oldProgress;
  let completed = car._completedLaps || 0;

  while (completed < LAPS) {
    const boundary = (completed + 1) * track.totalLength;
    if (car.progress < boundary) break;

    const fraction = clamp((boundary - oldProgress) / delta, 0, 1);
    const crossingTime = Math.max(0, world.time - dt + fraction * dt);
    const lapTime = Math.max(0, crossingTime - car.lapStartTime);

    completed += 1;
    car._completedLaps = completed;
    car.lastLapTime = lapTime;
    car.bestLap =
      car.bestLap === null || !Number.isFinite(car.bestLap)
        ? lapTime
        : Math.min(car.bestLap, lapTime);
    car.lapStartTime = crossingTime;
    car.lap = Math.min(LAPS, completed + 1);

    if (car.isPlayer) {
      car.score += SCORING.lapBonus;
      world.events |= EVENT_LAP;

      if (completed < LAPS) {
        message(
          world,
          car,
          completed === LAPS - 1 ? "FINAL LAP" : `LAP ${car.lap} / ${LAPS}`,
          COLORS.gold,
          2,
        );
      }
    }

    if (completed === LAPS) {
      car.finished = true;
      car.finishTime = crossingTime;
      car.progress = LAPS * track.totalLength;
      car.speed = 0;
      car._vx = 0;
      car._vy = 0;
      car.boosting = false;
      car.drifting = false;
      car.slipLocked = false;
      car.slip = 0;

      if (
        world.winner === null ||
        car.finishTime < world.winner.finishTime
      ) {
        world.winner = car;
      }

      if (car.isPlayer) {
        world.events |= EVENT_FINISH;
        world._finishStartedTime = crossingTime;
      }
      break;
    }
  }
}

function updatePassing(world, car, oldProgress, preContactLateral) {
  const currentPosition = racePosition(world, car);
  const previousPosition = Number.isInteger(car._lastPosition)
    ? car._lastPosition
    : currentPosition;

  if (currentPosition < previousPosition) {
    const gained = previousPosition - currentPosition;
    car.overtakes += gained;
    car.score += gained * SCORING.overtake;
    world.events |= EVENT_OVERTAKE;

    for (let index = 0; index < gained; index += 1) {
      message(world, car, "+150 OVERTAKE", COLORS.gold);
      world.message[world.message.length - 1].y -= index * 23;
    }
  }

  car._lastPosition = currentPosition;
  const lapKey = Math.min(LAPS, Math.floor(Math.max(0, car.progress) / world.track.totalLength) + 1);

  for (const rival of world.cars) {
    if (rival === car) continue;

    const key = String(rival.number);
    const previousGap = Object.prototype.hasOwnProperty.call(
      car._rivalGaps,
      key,
    )
      ? car._rivalGaps[key]
      : oldProgress - rival.progress;
    const gap = car.progress - rival.progress;
    const nearKey = `${lapKey}:${rival.number}`;
    const rivalLateral = Number.isFinite(rival._lateral)
      ? rival._lateral
      : rival.offset;

    if (
      !rival.finished &&
      previousGap <= 0 &&
      gap > 0 &&
      Math.abs(preContactLateral - rivalLateral) < 26 &&
      Math.abs(car.speed - rival.speed) > 60 &&
      Math.hypot(car.x - rival.x, car.y - rival.y) < 100 &&
      !car._nearMissed[nearKey]
    ) {
      car._nearMissed[nearKey] = true;
      car.nearMiss += 1;
      car.score += SCORING.nearMiss;
      message(world, car, "+100 NEAR MISS", COLORS.teal);
    }

    car._rivalGaps[key] = gap;
  }
}

function finalizePlayer(world, car) {
  if (!car.finished || world.playerFinal !== null) return;

  const position = racePosition(world, car);
  // Medal letters match the finish screen (S/A/B/C), not metal names.
  const medal =
    position <= MEDALS.gold
      ? "S"
      : position <= MEDALS.silver
        ? "A"
        : position <= MEDALS.bronze
          ? "B"
          : "C";

  if (position === 1) {
    car.score += SCORING.winBonus;
  }

  world.playerFinal = {
    position,
    totalTime: car.finishTime,
    bestLap: car.bestLap,
    overtakes: car.overtakes,
    medal,
  };

  message(
    world,
    car,
    position === 1 ? "CANYON CHAMPION!" : `FINISHED P${position}`,
    COLORS.gold,
    3,
  );
}

export function updatePlayer(world, car, input, dt, track) {
  if (car.finished || dt <= 0) return;
  input = input || {};

  const oldX = car.x;
  const oldY = car.y;
  const oldAngle = car.angle;
  const oldProgress = car.progress;
  const previous = nearestOnTrack(
    track,
    car.x,
    car.y,
    Number.isInteger(car._trackIndex) ? car._trackIndex : -1,
  );

  car._scrapeCooldown = Math.max(0, (car._scrapeCooldown || 0) - dt);
  car.offTrack = previous.dist > TRACK_WIDTH / 2;

  updateSlipstream(world, car, dt, previous);

  if (
    input.boostEdge &&
    !car.boosting &&
    car.boost >= BOOST.minUse
  ) {
    car.boosting = true;
    world.events |= EVENT_BOOST;
    message(world, car, "BOOST!", COLORS.ember, 0.9);
  }

  if ((!input.boost && !input.boostEdge) || car.boost <= 0) {
    car.boosting = false;
  }

  const rawSteer = Number(Boolean(input.right)) - Number(Boolean(input.left));
  car._steer = moveTowards(car._steer || 0, rawSteer, dt * 10);
  const steer = car._steer;
  const wasDrifting = car.drifting;

  car.drifting =
    Math.abs(steer) > 0.7 &&
    car.speed > 260 &&
    !car.offTrack;

  if (car.drifting && !wasDrifting) {
    world.events |= EVENT_DRIFT;
  }

  if (car.drifting) {
    car.boost = Math.min(BOOST.max, car.boost + BOOST.gainDrift * dt);
  }

  const boostingThisStep = car.boosting;
  if (boostingThisStep) {
    // The visible meter stays at 0..100; tank tuning increases its duration.
    car.boost = Math.max(
      0,
      car.boost - (BOOST.cost * dt) / eff(world).boostCap,
    );
    if (car.boost === 0) car.boosting = false;
  }

  const acceleration =
    PHYSICS.accel *
    eff(world).accel *
    (boostingThisStep ? 1.32 : 1);

  if (input.down) {
    if (car.speed > 0) {
      car.speed = moveTowards(car.speed, 0, PHYSICS.brake * dt);
    } else {
      car.speed -= acceleration * 0.6 * dt;
    }
  } else if (input.up) {
    car.speed += acceleration * dt;
  } else {
    car.speed = moveTowards(car.speed, 0, 24 * dt);
  }

  car.speed *= Math.exp(-PHYSICS.drag * dt);

  if (car.drifting) {
    car.speed *= Math.exp(-0.13 * dt);
  }

  let speedLimit = BASE_SPEED * eff(world).topSpeed;
  if (boostingThisStep) speedLimit *= BOOST.mult;
  if (car.slipLocked) speedLimit *= SLIP.mult;
  if (car.offTrack) speedLimit *= PHYSICS.dirtMax;

  if (car.speed > speedLimit) {
    car.speed = moveTowards(
      car.speed,
      speedLimit,
      PHYSICS.brake * dt * 0.9,
    );
  }

  car.speed = Math.max(
    -PHYSICS.reverseMax * (car.offTrack ? PHYSICS.dirtMax : 1),
    car.speed,
  );

  if (Math.abs(car.speed) < 1 && !input.up && !input.down) {
    car.speed = 0;
  }

  const absoluteSpeed = Math.abs(car.speed);
  const speedSteer = clamp(absoluteSpeed / 320, 0, 1);
  const roadGrip = eff(world).grip * (car.offTrack ? 0.52 : 1);
  const turnRate =
    (car.drifting ? PHYSICS.driftSteer : PHYSICS.steerBase) *
    roadGrip *
    (0.18 + speedSteer * 0.82) *
    clamp(absoluteSpeed / 30, 0, 1);
  const direction = car.speed >= 0 ? 1 : -1;

  car.angle = normalizeAngle(
    car.angle + steer * turnRate * direction * dt,
  );

  const response =
    PHYSICS.gripBase *
    roadGrip *
    (car.drifting ? 0.85 : 2.8);
  const alignment = 1 - Math.exp(-response * dt);
  const targetVX = Math.cos(car.angle) * car.speed;
  const targetVY = Math.sin(car.angle) * car.speed;

  car._vx = (car._vx || 0) + (targetVX - (car._vx || 0)) * alignment;
  car._vy = (car._vy || 0) + (targetVY - (car._vy || 0)) * alignment;
  car.x += car._vx * dt;
  car.y += car._vy * dt;

  let nearest = nearestOnTrack(track, car.x, car.y, previous.index);
  nearest = constrainToCanyon(world, car, track, nearest);
  const preContactLateral = nearest.lateral;

  separatePlayer(world, car);
  nearest = nearestOnTrack(track, car.x, car.y, nearest.index);
  nearest = constrainToCanyon(world, car, track, nearest);

  let delta = projectionDelta(track, previous, nearest);
  const displacement = Math.hypot(car.x - oldX, car.y - oldY);

  // Reject projection jumps between neighboring arms of a hairpin.
  if (Math.abs(delta) > Math.max(80, displacement * 3 + 30)) {
    delta = 0;
  }

  car.progress += delta;
  car.offTrack = nearest.dist > TRACK_WIDTH / 2;
  if (car.offTrack) car.drifting = false;
  saveProjection(car, nearest);

  car.score += Math.max(0, car.speed) * dt * 0.02;
  collectBoostPad(world, car, track, oldProgress);
  spawnDrivingEffects(world, car, dt, oldX, oldY, oldAngle);
  advanceLaps(world, car, oldProgress, dt);
  updatePassing(world, car, oldProgress, preContactLateral);
  finalizePlayer(world, car);

  world.lap = car.lap;
}

export function updateRivals(world, dt, track) {
  if (dt <= 0) return;

  const player = world.cars[0];

  for (const car of world.cars) {
    if (car.isPlayer || car.finished) continue;

    const oldProgress = car.progress;
    const currentPoint = trackPointAt(track, car.progress);
    const lookahead = Math.max(60, car.speed * 0.32);
    let curvature = Math.abs(currentPoint.curvature);

    for (const distance of [lookahead * 0.5, lookahead, lookahead * 1.6]) {
      curvature = Math.max(
        curvature,
        Math.abs(trackPointAt(track, car.progress + distance).curvature),
      );
    }

    const curvatureFactor = clamp(1 / (1 + curvature * 145), 0.44, 1);
    let targetSpeed = BASE_SPEED * 0.91 * car.pace * curvatureFactor;
    const gap = car.progress - player.progress;

    if (gap > 600) targetSpeed *= 0.94;
    else if (gap < -600) targetSpeed *= 1.06;

    car.speed = moveTowards(
      car.speed,
      targetSpeed,
      (targetSpeed > car.speed ? PHYSICS.accel * 0.94 : PHYSICS.brake) * dt,
    );

    car.progress += Math.max(0, car.speed) * dt;
    const point = trackPointAt(track, car.progress);
    const goal = trackPointAt(track, car.progress + lookahead);
    const goalX = goal.x - Math.sin(goal.angle) * car.offset;
    const goalY = goal.y + Math.cos(goal.angle) * car.offset;

    car.x = point.x - Math.sin(point.angle) * car.offset;
    car.y = point.y + Math.cos(point.angle) * car.offset;

    const desiredAngle = Math.atan2(goalY - car.y, goalX - car.x);
    car.angle = normalizeAngle(
      car.angle +
        angleDifference(car.angle, desiredAngle) *
          (1 - Math.exp(-9 * dt)),
    );

    car._vx = Math.cos(point.angle) * car.speed;
    car._vy = Math.sin(point.angle) * car.speed;
    car._trackIndex = point.index;
    car._trackDistance = point.distance;
    car._lateral = car.offset;
    car._curvature = point.curvature;
    car.offTrack = false;
    car.drifting = false;
    car.boosting = false;

    advanceLaps(world, car, oldProgress, dt);
  }

  separateAllCars(world);
}
