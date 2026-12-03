import { TRACK_WIDTH } from "./config.js";

const TAU = Math.PI * 2;
const SAMPLE_SPACING = 12;

function wrap(value, modulus) {
  return ((value % modulus) + modulus) % modulus;
}

function angleDifference(from, to) {
  return wrap(to - from + Math.PI, TAU) - Math.PI;
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;

  return {
    x:
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y:
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

export function buildTrack(points) {
  if (!Array.isArray(points) || points.length < 4) {
    throw new RangeError("A closed track needs at least four control points.");
  }

  const controls = points.map((point) => {
    if (
      !Array.isArray(point) ||
      !Number.isFinite(point[0]) ||
      !Number.isFinite(point[1])
    ) {
      throw new TypeError("Track points must be finite [x, y] coordinates.");
    }
    return [point[0], point[1]];
  });

  const last = controls[controls.length - 1];
  if (last[0] === controls[0][0] && last[1] === controls[0][1]) {
    controls.pop();
  }

  if (controls.length < 4) {
    throw new RangeError("A closed track needs four distinct control entries.");
  }

  const dense = [];
  const count = controls.length;

  for (let index = 0; index < count; index += 1) {
    const p0 = controls[wrap(index - 1, count)];
    const p1 = controls[index];
    const p2 = controls[(index + 1) % count];
    const p3 = controls[(index + 2) % count];
    const chord = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const neighbors =
      Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) +
      Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
    const subdivisions = Math.max(
      24,
      Math.ceil((chord + neighbors * 0.2) / 4),
    );

    for (let step = 0; step < subdivisions; step += 1) {
      dense.push(catmullRom(p0, p1, p2, p3, step / subdivisions));
    }
  }

  dense.push({ x: dense[0].x, y: dense[0].y });

  const denseCumulative = [0];
  for (let index = 1; index < dense.length; index += 1) {
    denseCumulative.push(
      denseCumulative[index - 1] +
        Math.hypot(
          dense[index].x - dense[index - 1].x,
          dense[index].y - dense[index - 1].y,
        ),
    );
  }

  const denseLength = denseCumulative[denseCumulative.length - 1];
  if (!(denseLength > 1)) {
    throw new RangeError("The track must have a nonzero length.");
  }

  const sampleCount = Math.max(16, Math.ceil(denseLength / SAMPLE_SPACING));
  const spacing = denseLength / sampleCount;
  const sampled = [];
  let cursor = 0;

  for (let index = 0; index < sampleCount; index += 1) {
    const distance = index * spacing;

    while (
      cursor < dense.length - 2 &&
      denseCumulative[cursor + 1] < distance
    ) {
      cursor += 1;
    }

    const a = dense[cursor];
    const b = dense[cursor + 1];
    const length = denseCumulative[cursor + 1] - denseCumulative[cursor];
    const fraction =
      length > 0 ? (distance - denseCumulative[cursor]) / length : 0;

    sampled.push({
      x: a.x + (b.x - a.x) * fraction,
      y: a.y + (b.y - a.y) * fraction,
      angle: 0,
      curvature: 0,
    });
  }

  const cumulative = [0];
  for (let index = 0; index < sampled.length; index += 1) {
    const a = sampled[index];
    const b = sampled[(index + 1) % sampled.length];

    cumulative.push(
      cumulative[index] + Math.hypot(b.x - a.x, b.y - a.y),
    );
  }

  const totalLength = cumulative[cumulative.length - 1];

  for (let index = 0; index < sampled.length; index += 1) {
    const previous = sampled[wrap(index - 1, sampled.length)];
    const next = sampled[(index + 1) % sampled.length];
    sampled[index].angle = Math.atan2(
      next.y - previous.y,
      next.x - previous.x,
    );
  }

  for (let index = 0; index < sampled.length; index += 1) {
    const previousIndex = wrap(index - 1, sampled.length);
    const nextIndex = (index + 1) % sampled.length;
    const previous = sampled[previousIndex];
    const next = sampled[nextIndex];
    const previousLength =
      cumulative[previousIndex + 1] - cumulative[previousIndex];
    const nextLength = cumulative[index + 1] - cumulative[index];

    sampled[index].curvature =
      angleDifference(previous.angle, next.angle) /
      Math.max(0.001, previousLength + nextLength);
  }

  return {
    points: controls,
    sampled,
    cumulative,
    cumulativeDistances: cumulative,
    totalLength,
    spacing: totalLength / sampled.length,
    width: TRACK_WIDTH,
  };
}

function projectSegment(track, x, y, index) {
  const sampled = track.sampled;
  const a = sampled[index];
  const b = sampled[(index + 1) % sampled.length];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared > 0
      ? Math.max(
          0,
          Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared),
        )
      : 0;

  const px = a.x + dx * t;
  const py = a.y + dy * t;
  const errorX = x - px;
  const errorY = y - py;
  const segmentLength = Math.sqrt(lengthSquared);
  const angle = segmentLength > 0 ? Math.atan2(dy, dx) : a.angle;
  const distance =
    track.cumulative[index] +
    (track.cumulative[index + 1] - track.cumulative[index]) * t;

  return {
    index,
    t,
    dist: Math.hypot(errorX, errorY),
    lateral: -Math.sin(angle) * errorX + Math.cos(angle) * errorY,
    distance,
    point: {
      x: px,
      y: py,
      angle,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
      distance,
    },
  };
}

export function nearestOnTrack(track, x, y, hintIndex = -1) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    throw new TypeError("Track queries require finite coordinates.");
  }

  const count = track.sampled.length;
  const hasHint =
    Number.isInteger(hintIndex) && hintIndex >= 0 && hintIndex < count;
  let best = null;

  if (hasHint) {
    const radius = Math.min(32, Math.floor((count - 1) / 2));

    for (let offset = -radius; offset <= radius; offset += 1) {
      const index = wrap(hintIndex + offset, count);
      const candidate = projectSegment(track, x, y, index);
      if (best === null || candidate.dist < best.dist) {
        best = candidate;
      }
    }
  }

  if (
    !hasHint ||
    best === null ||
    best.dist > Math.max(180, track.width || TRACK_WIDTH)
  ) {
    for (let index = 0; index < count; index += 1) {
      const candidate = projectSegment(track, x, y, index);
      if (best === null || candidate.dist < best.dist) {
        best = candidate;
      }
    }
  }

  return best;
}

export function trackPointAt(track, distance) {
  const wrappedDistance = wrap(
    Number.isFinite(distance) ? distance : 0,
    track.totalLength,
  );
  const cumulative = track.cumulative;
  let low = 0;
  let high = track.sampled.length;

  while (low + 1 < high) {
    const middle = (low + high) >>> 1;
    if (cumulative[middle] <= wrappedDistance) {
      low = middle;
    } else {
      high = middle;
    }
  }

  const a = track.sampled[low];
  const b = track.sampled[(low + 1) % track.sampled.length];
  const length = cumulative[low + 1] - cumulative[low];
  const fraction =
    length > 0 ? (wrappedDistance - cumulative[low]) / length : 0;

  return {
    x: a.x + (b.x - a.x) * fraction,
    y: a.y + (b.y - a.y) * fraction,
    angle: a.angle + angleDifference(a.angle, b.angle) * fraction,
    curvature: a.curvature + (b.curvature - a.curvature) * fraction,
    index: low,
    distance: wrappedDistance,
  };
}

export function progressDelta(track, prevIndex, newIndex) {
  const count = track.sampled.length;

  if (
    !Number.isInteger(prevIndex) ||
    !Number.isInteger(newIndex) ||
    prevIndex < 0 ||
    newIndex < 0 ||
    prevIndex >= count ||
    newIndex >= count
  ) {
    return 0;
  }

  let delta = track.cumulative[newIndex] - track.cumulative[prevIndex];
  const halfLength = track.totalLength / 2;

  if (delta > halfLength) delta -= track.totalLength;
  if (delta < -halfLength) delta += track.totalLength;

  return delta;
}
