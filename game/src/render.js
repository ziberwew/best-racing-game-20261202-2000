import * as Config from './config.js';
import * as Track from './track.js';
import * as Sim from './sim.js';
import * as Racers from './racers.js';

export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PIT = 'pit';
export const SCREEN_FINISH = 'finish';

export const PIT_CARD_RECTS = Object.freeze(
  [150, 490, 830].map(x => Object.freeze({ x, y: 216, w: 300, h: 360 }))
);

const W = 1280;
const H = 720;
const TAU = Math.PI * 2;
const ROAD = Config.TRACK_WIDTH ?? 170;
const LAPS = Config.LAPS ?? 3;
const BOOST = Config.BOOST ?? { max: 100 };
const PALETTE = Config.COLORS ?? {};
const GOLD = PALETTE.gold ?? '#f6cc73';
const TEAL = PALETTE.teal ?? '#69e1d4';
const WHITE = '#fff4df';
const FONT = 'Arial, Helvetica, sans-serif';
const FALLBACK_POINTS = [
  { x: 700, y: 430 }, { x: 1760, y: 330 }, { x: 2830, y: 580 },
  { x: 3100, y: 1200 }, { x: 2620, y: 1900 }, { x: 1690, y: 2020 },
  { x: 1370, y: 1440 }, { x: 650, y: 1810 }, { x: 380, y: 1050 }
];
const FALLBACK_CARDS = [
  { name: 'REDLINE RIDGE', tier: 1, desc: 'More top speed for the long canyon straights.', stat: 'TOP SPEED' },
  { name: 'APEX ANCHOR', tier: 2, desc: 'More grip to carry speed through the switchbacks.', stat: 'GRIP' },
  { name: 'EMBER CELL', tier: 1, desc: 'A larger boost reserve for your next attack.', stat: 'BOOST CAPACITY' }
];
const SHAPES = ['dart', 'wedge', 'pod', 'arrow', 'blade', 'comet', 'bolt', 'wedge'];
const geometryCache = new WeakMap();
let defaultGeometry;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mod = (v, n) => ((v % n) + n) % n;
const angleDelta = a => Math.atan2(Math.sin(a), Math.cos(a));
const finite = (n, fallback = 0) => Number.isFinite(n) ? n : fallback;

function hashSeed(value) {
  const text = String(value ?? 20261202);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function randomFor(seed) {
  let state = hashSeed(seed);
  return () => {
    state += 0x6d2b79f5;
    let n = state;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

function xy(value) {
  const p = value?.point ?? value?.position ?? value?.pos ?? value;
  const x = Array.isArray(p) ? p[0] : p?.x;
  const y = Array.isArray(p) ? p[1] : p?.y;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

function sourcePoints(track) {
  const source = Array.isArray(track) ? track
    : track?.points ?? track?.samples ?? track?.controlPoints ?? Config.TRACK_POINTS;
  const result = Array.isArray(source) ? source.map(xy).filter(Boolean) : [];
  if (result.length > 3) {
    const a = result[0];
    const b = result[result.length - 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.1) result.pop();
  }
  return result.length >= 3 ? result : FALLBACK_POINTS;
}

function geometry(track) {
  const cacheable = track && typeof track === 'object';
  if (cacheable && geometryCache.has(track)) return geometryCache.get(track);
  if (!cacheable && defaultGeometry) return defaultGeometry;

  const nodes = sourcePoints(track);
  const cumulative = [0];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    cumulative.push(cumulative[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const polygonLength = cumulative[cumulative.length - 1];
  const suppliedLength = [track?.totalLength, track?.length, track?.totalDistance]
    .find(n => Number.isFinite(n) && n > 100);
  const length = suppliedLength ?? polygonLength;

  function polygonPoint(distance) {
    const d = mod(distance, length) / length * polygonLength;
    let i = 0;
    while (i < nodes.length - 1 && cumulative[i + 1] < d) i++;
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const f = (d - cumulative[i]) / Math.max(1, cumulative[i + 1] - cumulative[i]);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  let useTrackFunction = typeof Track.trackPointAt === 'function' && !!track;
  function sample(distance) {
    if (useTrackFunction) {
      try {
        const p = xy(Track.trackPointAt(track, mod(distance, length)));
        if (p) return p;
      } catch {
        useTrackFunction = false;
      }
    }
    return polygonPoint(distance);
  }

  const count = clamp(Math.ceil(length / 18), 180, 1200);
  const samples = Array.from({ length: count }, (_, i) => ({
    ...sample(i / count * length), d: i / count * length
  }));
  for (let i = 0; i < count; i++) {
    const a = samples[mod(i - 1, count)];
    const b = samples[(i + 1) % count];
    samples[i].angle = Math.atan2(b.y - a.y, b.x - a.x);
  }
  for (let i = 0; i < count; i++) {
    samples[i].curve = angleDelta(
      samples[(i + 3) % count].angle - samples[mod(i - 3, count)].angle
    );
  }
  const bounds = {
    minX: Math.min(...samples.map(p => p.x)),
    minY: Math.min(...samples.map(p => p.y)),
    maxX: Math.max(...samples.map(p => p.x)),
    maxY: Math.max(...samples.map(p => p.y))
  };
  const margin = ROAD / 2 + 200;
  const worldBounds = {
    minX: Math.min(0, bounds.minX - margin),
    minY: Math.min(0, bounds.minY - margin),
    maxX: Math.max(3600, bounds.maxX + margin),
    maxY: Math.max(2400, bounds.maxY + margin)
  };
  const result = { samples, length, bounds, worldBounds, layer: null, layerSeed: null };
  if (cacheable) geometryCache.set(track, result);
  else defaultGeometry = result;
  return result;
}

function pointAt(g, distance) {
  const f = mod(distance, g.length) / g.length * g.samples.length;
  const i = Math.floor(f);
  const a = g.samples[i];
  const b = g.samples[(i + 1) % g.samples.length];
  const t = f - i;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + angleDelta(b.angle - a.angle) * t
  };
}

function rounded(ctx, x, y, w, h, radius = 12) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.88) {
  rounded(ctx, x, y, w, h, 14);
  ctx.fillStyle = `rgba(10, 20, 27, ${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(246,204,115,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, value, x, y, size, color = WHITE, align = 'left') {
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(String(value), x, y);
}

function fittedText(ctx, value, x, y, size, maxWidth, color = WHITE, align = 'left') {
  let s = size;
  ctx.font = `bold ${s}px ${FONT}`;
  while (ctx.measureText(String(value)).width > maxWidth && s > 14) {
    ctx.font = `bold ${--s}px ${FONT}`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(String(value), x, y);
}

function wrappedText(ctx, value, x, y, maxWidth, lineHeight, maxLines = 4) {
  const words = String(value).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    let last = shown[shown.length - 1];
    while (ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    shown[shown.length - 1] = `${last}…`;
  }
  shown.forEach((s, i) => ctx.fillText(s, x, y + i * lineHeight));
}

function clock(seconds, hundredths = false) {
  if (!Number.isFinite(seconds) || seconds <= 0) return hundredths ? '--:--.--' : '00:00.0';
  const unit = hundredths ? 100 : 10;
  const ticks = Math.floor(seconds * unit + 0.00001);
  const minutes = Math.floor(ticks / (60 * unit));
  const sec = Math.floor(ticks / unit) % 60;
  const fraction = String(ticks % unit).padStart(hundredths ? 2 : 1, '0');
  return `${String(minutes).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${fraction}`;
}

function player(world) {
  return typeof Sim.playerCar === 'function'
    ? Sim.playerCar(world) ?? world.cars?.[0] ?? {}
    : world.cars?.[0] ?? {};
}

function position(world, car) {
  if (world.state === SCREEN_FINISH && world.playerFinal?.position) {
    return world.playerFinal.position;
  }
  if (typeof Sim.racePosition === 'function') {
    const result = Sim.racePosition(world, car);
    if (Number.isFinite(result)) return clamp(result, 1, 8);
  }
  return 1 + (world.cars ?? []).filter(other => other !== car && (
    finite(other.lap) > finite(car.lap) ||
    (finite(other.lap) === finite(car.lap) && finite(other.progress) > finite(car.progress))
  )).length;
}

function trace(ctx, samples) {
  ctx.beginPath();
  samples.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
}

function paintTerrain(ctx, g, seed) {
  const b = g.worldBounds;
  const width = b.maxX - b.minX;
  const height = b.maxY - b.minY;
  const rng = randomFor(seed);
  const sky = ctx.createLinearGradient(0, b.minY, 0, b.maxY);
  sky.addColorStop(0, '#173f4c');
  sky.addColorStop(0.27, '#588b86');
  sky.addColorStop(0.53, '#e0b16b');
  sky.addColorStop(1, '#7b3c37');
  ctx.fillStyle = sky;
  ctx.fillRect(b.minX, b.minY, width, height);

  for (let layer = 0; layer < 4; layer++) {
    const horizon = b.minY + 100 + layer * 72;
    ctx.beginPath();
    ctx.moveTo(b.minX, b.maxY);
    ctx.lineTo(b.minX, horizon);
    for (let x = b.minX; x <= b.maxX + 200; x += 150) {
      const y = horizon + Math.sin(x * 0.003 + layer * 1.7) * 55 + rng() * 70;
      ctx.lineTo(x, y);
      ctx.lineTo(x + 70, y - 25 - rng() * 70);
    }
    ctx.lineTo(b.maxX, b.maxY);
    ctx.closePath();
    ctx.fillStyle = ['#715450', '#8e5546', '#a86048', '#aa654b'][layer];
    ctx.fill();
  }

  const bands = [
    [ROAD + 670, '#744139'], [ROAD + 580, '#85463b'],
    [ROAD + 480, '#b66848'], [ROAD + 390, '#8e493c'],
    [ROAD + 320, '#c67c50'], [ROAD + 265, '#a35b42'],
    [ROAD + 220, '#cd8958'], [ROAD + 160, '#ba7951'],
    [ROAD + 110, '#d39a67']
  ];
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const [lineWidth, color] of bands) {
    trace(ctx, g.samples);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  for (let i = 0; i < 3000; i++) {
    const x = b.minX + rng() * width;
    const y = b.minY + 200 + rng() * Math.max(1, height - 200);
    const r = 1 + rng() * 5;
    ctx.fillStyle = rng() < 0.5 ? 'rgba(71,35,32,0.20)' : 'rgba(255,215,154,0.17)';
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.8, r * 0.55, -0.22, 0, TAU);
    ctx.fill();
  }

  for (let i = 0; i < 150; i++) {
    const x = b.minX + rng() * width;
    const y = b.minY + 350 + rng() * Math.max(1, height - 350);
    const r = 8 + rng() * 29;
    ctx.fillStyle = 'rgba(77,39,34,0.32)';
    ctx.beginPath();
    ctx.moveTo(x - r, y + r * 0.4);
    ctx.lineTo(x - r * 0.6, y - r * 0.5);
    ctx.lineTo(x + r * 0.35, y - r * 0.65);
    ctx.lineTo(x + r, y + r * 0.1);
    ctx.lineTo(x + r * 0.4, y + r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,202,137,0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.55, y - r * 0.4);
    ctx.lineTo(x + r * 0.3, y - r * 0.5);
    ctx.lineTo(x + r * 0.7, y);
    ctx.stroke();
  }

  for (let i = 0; i < 65; i++) {
    const x = b.minX + rng() * width;
    const y = b.minY + 400 + rng() * Math.max(1, height - 400);
    const size = 10 + rng() * 12;
    ctx.strokeStyle = '#485848';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - size * 2);
    ctx.moveTo(x, y - size * 0.7);
    ctx.lineTo(x - size * 0.65, y - size * 0.7);
    ctx.lineTo(x - size * 0.65, y - size * 1.45);
    ctx.moveTo(x, y - size * 1.1);
    ctx.lineTo(x + size * 0.6, y - size * 1.1);
    ctx.lineTo(x + size * 0.6, y - size * 1.8);
    ctx.stroke();
  }
}

function paintShortcut(ctx, g) {
  let corner = Math.floor(g.samples.length * 0.57);
  let best = -1;
  for (let i = Math.floor(g.samples.length * 0.32); i < g.samples.length * 0.8; i++) {
    const score = Math.abs(g.samples[i].curve);
    if (score > best) {
      best = score;
      corner = i;
    }
  }
  const d = g.samples[corner].d;
  const a = pointAt(g, d - 225);
  const b = pointAt(g, d + 225);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = '#a77750';
  ctx.lineWidth = 91;
  ctx.stroke();
  ctx.strokeStyle = '#d7ae77';
  ctx.lineWidth = 75;
  ctx.stroke();
  ctx.setLineDash([9, 23]);
  ctx.strokeStyle = 'rgba(114,78,48,0.35)';
  ctx.lineWidth = 3;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  for (const side of [-1, 1]) {
    const nx = -Math.sin(angle) * side * 19;
    const ny = Math.cos(angle) * side * 19;
    ctx.beginPath();
    ctx.moveTo(a.x + nx, a.y + ny);
    ctx.lineTo(b.x + nx, b.y + ny);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function paintRoad(ctx, g, seed) {
  paintShortcut(ctx, g);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trace(ctx, g.samples);
  ctx.strokeStyle = 'rgba(41,24,25,0.38)';
  ctx.lineWidth = ROAD + 27;
  ctx.stroke();
  ctx.strokeStyle = '#e9b65f';
  ctx.lineWidth = ROAD + 7;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphalt ?? '#282d33';
  ctx.lineWidth = ROAD;
  ctx.stroke();
  ctx.strokeStyle = '#2c3238';
  ctx.lineWidth = ROAD - 22;
  ctx.stroke();

  for (let i = 0; i < g.samples.length; i++) {
    const a = g.samples[i];
    const b = g.samples[(i + 1) % g.samples.length];
    if (Math.abs(a.curve) < 0.16) continue;
    const side = a.curve > 0 ? -1 : 1;
    const offset = side * (ROAD / 2 + 4);
    ctx.beginPath();
    ctx.moveTo(a.x - Math.sin(a.angle) * offset, a.y + Math.cos(a.angle) * offset);
    ctx.lineTo(b.x - Math.sin(b.angle) * offset, b.y + Math.cos(b.angle) * offset);
    ctx.lineCap = 'butt';
    ctx.lineWidth = 13;
    ctx.strokeStyle = i % 2 ? '#f0e2c7' : '#c64c43';
    ctx.stroke();
  }

  const rng = randomFor(`${seed}:asphalt`);
  ctx.lineCap = 'round';
  for (let i = 0; i < g.samples.length * 2; i++) {
    const p = pointAt(g, rng() * g.length);
    const lateral = (rng() - 0.5) * (ROAD - 24);
    const x = p.x - Math.sin(p.angle) * lateral;
    const y = p.y + Math.cos(p.angle) * lateral;
    ctx.strokeStyle = 'rgba(225,219,196,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(p.angle) * 9, y + Math.sin(p.angle) * 9);
    ctx.stroke();
  }
  trace(ctx, g.samples);
  ctx.setLineDash([23, 25]);
  ctx.strokeStyle = 'rgba(250,239,210,0.44)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.setLineDash([]);

  for (const fraction of [0.15, 0.46, 0.79]) {
    const p = pointAt(g, fraction * g.length);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.shadowColor = '#5cf0d9';
    ctx.shadowBlur = 17;
    ctx.fillStyle = '#224e50';
    ctx.fillRect(-42, -ROAD / 2 + 16, 84, ROAD - 32);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#c9ba6c';
    ctx.lineWidth = 2;
    ctx.strokeRect(-42, -ROAD / 2 + 16, 84, ROAD - 32);
    for (let x = -24; x <= 24; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x - 9, -36);
      ctx.lineTo(x + 9, 0);
      ctx.lineTo(x - 9, 36);
      ctx.strokeStyle = x === 0 ? GOLD : TEAL;
      ctx.lineWidth = 6;
      ctx.lineJoin = 'miter';
      ctx.stroke();
    }
    ctx.restore();
  }

  const start = pointAt(g, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const cells = Math.ceil(ROAD / 12);
  for (let x = 0; x < 3; x++) {
    for (let y = 0; y < cells; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#182129' : '#fff1cf';
      ctx.fillRect(-18 + x * 12, -ROAD / 2 + y * 12, 12, Math.min(12, ROAD - y * 12));
    }
  }
  ctx.fillStyle = GOLD;
  ctx.fillRect(-24, -ROAD / 2, 3, ROAD);
  text(ctx, 'START / FINISH', -20, -ROAD / 2 - 18, 13, WHITE);
  ctx.restore();
}

function sceneryLayer(g, seed) {
  const key = hashSeed(seed);
  if (g.layer && g.layerSeed === key) return g.layer;
  const b = g.worldBounds;
  const width = Math.ceil(b.maxX - b.minX);
  const height = Math.ceil(b.maxY - b.minY);
  let canvas = null;
  if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(width, height);
  else if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas?.getContext('2d');
  if (!ctx) return null;
  ctx.translate(-b.minX, -b.minY);
  paintTerrain(ctx, g, seed);
  paintRoad(ctx, g, seed);
  g.layer = canvas;
  g.layerSeed = key;
  return canvas;
}

function drawSkids(ctx, cars) {
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  for (const car of cars) {
    for (const skid of car.skid ?? []) {
      if (![skid.x1, skid.y1, skid.x2, skid.y2].every(Number.isFinite)) continue;
      ctx.strokeStyle = `rgba(8,13,18,${clamp(finite(skid.ttl, 1) / 3, 0, 0.52)})`;
      ctx.beginPath();
      ctx.moveTo(skid.x1, skid.y1);
      ctx.lineTo(skid.x2, skid.y2);
      ctx.stroke();
    }
  }
}

function drawSlipstreams(ctx, cars, p) {
  for (const car of cars) {
    if (car === p || Math.hypot(car.x - p.x, car.y - p.y) > 260) continue;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(finite(car.angle));
    const gradient = ctx.createLinearGradient(-155, 0, -18, 0);
    gradient.addColorStop(0, 'rgba(246,204,115,0)');
    gradient.addColorStop(1, p.slipLocked ? 'rgba(255,222,140,0.29)' : 'rgba(246,204,115,0.12)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-160, -45);
    ctx.lineTo(-160, 45);
    ctx.closePath();
    ctx.fill();
    if (p.slipLocked) {
      ctx.strokeStyle = 'rgba(255,225,151,0.20)';
      ctx.lineWidth = 1.5;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-32, side * 8);
        ctx.lineTo(-145, side * 34);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function bodyPath(ctx, shape) {
  if (shape === 'pod') {
    ctx.beginPath();
    ctx.moveTo(29, 0);
    ctx.bezierCurveTo(25, -13, -2, -17, -23, -12);
    ctx.quadraticCurveTo(-31, 0, -23, 12);
    ctx.bezierCurveTo(-2, 17, 25, 13, 29, 0);
    ctx.closePath();
    return;
  }
  const bodies = {
    dart: [[33, 0], [13, -8], [2, -13], [-23, -12], [-28, -7], [-28, 7], [-23, 12], [2, 13], [13, 8]],
    kestrel: [[24, 0], [12, -9], [-4, -15], [-24, -13], [-27, -6], [-27, 6], [-24, 13], [-4, 15], [12, 9]],
    lancer: [[38, 0], [20, -6], [4, -11], [-20, -12], [-28, -8], [-28, 8], [-20, 12], [4, 11], [20, 6]],
    wedge: [[30, -5], [12, -14], [-25, -14], [-28, 13], [11, 13], [30, 5]],
    arrow: [[34, 0], [5, -15], [-26, -11], [-17, 0], [-26, 11], [5, 15]],
    blade: [[32, 0], [16, -10], [-27, -14], [-22, -3], [-27, 14], [16, 10]],
    comet: [[31, 0], [20, -10], [-8, -15], [-27, -9], [-24, 10], [-8, 15], [20, 10]],
    bolt: [[32, -2], [12, -12], [-10, -11], [-17, -16], [-29, -9], [-23, 12], [10, 14], [18, 6]]
  };
  const points = bodies[shape] ?? bodies.wedge;
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
}

function drawCar(ctx, car, index, p, time) {
  const isPlayer = car === p || car.isPlayer;
  const shape = car.shape ?? Config.RIVALS?.[index - 1]?.shape ?? SHAPES[index % SHAPES.length];
  const color = isPlayer ? '#d93749' : car.color ?? '#69d3cc';
  const angle = finite(car.angle);
  for (const smoke of car.smoke ?? []) {
    const ttl = Math.max(0, finite(smoke.ttl));
    if (ttl <= 0) continue;
    ctx.beginPath();
    ctx.arc(smoke.x, smoke.y, Math.max(1, finite(smoke.r, 9)), 0, TAU);
    ctx.fillStyle = `rgba(208,211,207,${clamp(ttl * 0.21, 0, 0.36)})`;
    ctx.fill();
  }
  if (car.offTrack) {
    for (let i = 0; i < 9; i++) {
      const f = mod(time * 1.1 + i * 0.137, 1);
      const back = 24 + f * 80;
      const side = Math.sin(i * 5.7) * (8 + f * 19);
      ctx.beginPath();
      ctx.arc(
        car.x - Math.cos(angle) * back - Math.sin(angle) * side,
        car.y - Math.sin(angle) * back + Math.cos(angle) * side,
        4 + f * 15, 0, TAU
      );
      ctx.fillStyle = `rgba(222,181,125,${(1 - f) * 0.23})`;
      ctx.fill();
    }
  }

  ctx.save();
  ctx.translate(finite(car.x), finite(car.y));
  ctx.rotate(angle);
  if (car.boosting) {
    const length = 38 + 12 * Math.sin(time * 39 + index);
    ctx.shadowColor = '#ffb440';
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(-25, -8);
    ctx.lineTo(-39, -5);
    ctx.lineTo(-28 - length, 0);
    ctx.lineTo(-39, 5);
    ctx.lineTo(-25, 8);
    ctx.closePath();
    ctx.fillStyle = '#ffac48';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(-27, -4);
    ctx.lineTo(-44 - length * 0.3, 0);
    ctx.lineTo(-27, 4);
    ctx.fillStyle = '#b3fff1';
    ctx.fill();
  }

  ctx.save();
  ctx.translate(3, 4);
  bodyPath(ctx, shape);
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 7;
  ctx.fill();
  ctx.restore();

  for (const x of [-17, 15]) {
    for (const y of [-16, 16]) {
      rounded(ctx, x - 7, y - 4, 14, 8, 2);
      ctx.fillStyle = '#10161b';
      ctx.fill();
      ctx.fillStyle = '#64686a';
      ctx.fillRect(x - 3, y - 3, 5, 6);
    }
  }

  bodyPath(ctx, shape);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = isPlayer ? GOLD : 'rgba(255,244,218,0.5)';
  ctx.lineWidth = isPlayer ? 2.2 : 1.2;
  ctx.stroke();
  ctx.save();
  bodyPath(ctx, shape);
  ctx.clip();
  ctx.fillStyle = isPlayer ? GOLD : 'rgba(255,248,220,0.65)';
  ctx.fillRect(-25, -2, 57, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(-26, -14, 50, 5);
  ctx.restore();

  ctx.fillStyle = isPlayer ? '#f5cb70' : color;
  ctx.fillRect(-30, -22, 6, 44);
  ctx.fillStyle = '#141e26';
  ctx.fillRect(-29, -18, 3, 36);
  ctx.fillStyle = '#101e2b';
  ctx.beginPath();
  ctx.moveTo(13, -6);
  ctx.lineTo(3, -8);
  ctx.lineTo(-3, -5);
  ctx.lineTo(-3, 5);
  ctx.lineTo(3, 8);
  ctx.lineTo(13, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7bacae';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#a4e0db';
  ctx.fillRect(6, -4, 3, 8);
  ctx.beginPath();
  ctx.arc(-13, 0, 7.8, 0, TAU);
  ctx.fillStyle = WHITE;
  ctx.fill();
  text(ctx, car.number ?? index + 1, -13, 3.7, 10, '#20232b', 'center');
  ctx.fillStyle = '#ff654e';
  ctx.fillRect(-25, -10, 3, 4);
  ctx.fillRect(-25, 6, 3, 4);
  ctx.restore();

  if (isPlayer) {
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - 36);
    ctx.lineTo(car.x - 6, car.y - 46);
    ctx.lineTo(car.x + 6, car.y - 46);
    ctx.closePath();
    ctx.fillStyle = GOLD;
    ctx.fill();
  }
}

function drawMessages(ctx, world, p) {
  for (const message of world.message ?? []) {
    const ttl = finite(message.ttl);
    if (ttl <= 0) continue;
    const x = finite(message.x, p.x);
    const y = finite(message.y, p.y - 60) - Math.max(0, 1.8 - ttl) * 23;
    ctx.save();
    ctx.globalAlpha = clamp(ttl / 0.5, 0, 1);
    ctx.font = `bold 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#172029';
    ctx.strokeText(message.text ?? '', x, y);
    ctx.fillStyle = message.color ?? GOLD;
    ctx.fillText(message.text ?? '', x, y);
    ctx.restore();
  }
}

function drawVignette(ctx, speed, time) {
  const gradient = ctx.createRadialGradient(W / 2, H / 2, 170, W / 2, H / 2, 760);
  gradient.addColorStop(0, 'rgba(8,15,23,0)');
  gradient.addColorStop(1, 'rgba(8,15,23,0.47)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  if (speed <= 380) return;
  const intensity = clamp((speed - 380) / 250, 0, 1);
  ctx.save();
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 32; i++) {
    const a = i * 2.399963;
    const phase = mod(time * 1.8 + i * 0.113, 1);
    const radius = 420 + phase * 270;
    const length = 18 + intensity * 65;
    const x = Math.cos(a);
    const y = Math.sin(a);
    ctx.strokeStyle = `rgba(255,233,181,${intensity * (1 - phase) * 0.23})`;
    ctx.beginPath();
    ctx.moveTo(W / 2 + x * radius, H / 2 + y * radius * 0.64);
    ctx.lineTo(W / 2 + x * (radius + length), H / 2 + y * (radius + length) * 0.64);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawWorld(ctx, world, track, screen = world.state, tNow = world.time ?? 0) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  if (screen === SCREEN_PIT) {
    drawPit(ctx, world);
    ctx.restore();
    return;
  }

  const g = geometry(track);
  const p = player(world);
  const b = g.worldBounds;
  const cameraX = clamp(finite(p.x, 1800), b.minX + W / 2, b.maxX - W / 2);
  const cameraY = clamp(finite(p.y, 1200), b.minY + H / 2, b.maxY - H / 2);
  const time = finite(tNow, finite(world.time));
  const layer = sceneryLayer(g, world.seed);
  ctx.fillStyle = '#203b41';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2 - cameraX, H / 2 - cameraY);
  if (layer) ctx.drawImage(layer, b.minX, b.minY);
  else {
    paintTerrain(ctx, g, world.seed);
    paintRoad(ctx, g, world.seed);
  }
  const cars = world.cars ?? [];
  drawSkids(ctx, cars);
  drawSlipstreams(ctx, cars, p);
  cars.forEach((car, index) => {
    if (car !== p) drawCar(ctx, car, index, p, time);
  });
  if (cars.length) drawCar(ctx, p, Math.max(0, cars.indexOf(p)), p, time);
  drawMessages(ctx, world, p);
  ctx.restore();
  drawVignette(ctx, finite(p.speed), time);
  if (screen === SCREEN_FINISH) drawFinish(ctx, world);
  else {
    drawHUD(ctx, world, track);
    if (screen === SCREEN_COUNTDOWN) {
      drawTitle(ctx, world);
      drawChassisPicker(ctx, world);
    }
  }
  ctx.restore();
}

export function drawHUD(ctx, world, track) {
  ctx.save();
  const p = player(world);
  const time = world.state === SCREEN_COUNTDOWN ? 0
    : finite(world.raceTime, finite(world.elapsedTime, finite(world.time)));
  const lap = clamp(Math.floor(finite(world.lap, finite(p.lap, 1))) || 1, 1, LAPS);
  const rank = position(world, p);
  ctx.fillStyle = 'rgba(9,19,27,0.91)';
  ctx.fillRect(0, 0, W, 88);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, 87, W, 2);
  text(ctx, `LAP ${lap}/${LAPS}`, 30, 48, 34);
  text(ctx, `${(world.trackName || 'CRIMSON CANYON')} CIRCUIT`, 32, 72, 12, '#a9bab9');
  text(ctx, 'RACE TIME', 640, 23, 12, '#a9bab9', 'center');
  text(ctx, clock(time), 640, 62, 36, WHITE, 'center');
  text(ctx, 'BEST LAP', 1248, 25, 12, '#a9bab9', 'right');
  text(ctx, clock(p.bestLap ?? world.bestLap, true), 1248, 61, 29, GOLD, 'right');

  panel(ctx, 22, 536, 244, 160);
  text(ctx, 'SPEED', 45, 561, 12, '#a9bab9');
  const speed = typeof Racers.carSpeedKmh === 'function'
    ? Racers.carSpeedKmh(p) : Math.round(finite(p.speed) * 0.42);
  text(ctx, Math.max(0, speed), 43, 632, 76);
  text(ctx, 'km/h', 197, 629, 18, GOLD);
  ctx.fillStyle = 'rgba(246,204,115,0.2)';
  ctx.fillRect(44, 649, 199, 1);
  text(ctx, `POSITION ${rank}/${world.cars?.length || 8}`, 45, 680, 21, GOLD);

  panel(ctx, 960, 590, 298, 106);
  const capMultiplier = finite(world.tuning?.boostCap, 1);
  const cap = (BOOST.max ?? 100) * (capMultiplier > 0 && capMultiplier < 10 ? capMultiplier : 1);
  const amount = clamp(finite(p.boost) / cap, 0, 1);
  text(ctx, 'BOOST [SPACE]', 983, 622, 19, GOLD);
  text(ctx, `${Math.round(amount * 100)}%`, 1234, 622, 17, WHITE, 'right');
  rounded(ctx, 1000, 650, 220, 18, 9);
  ctx.fillStyle = '#394249';
  ctx.fill();
  if (amount > 0) {
    ctx.save();
    rounded(ctx, 1000, 650, 220, 18, 9);
    ctx.clip();
    const fill = ctx.createLinearGradient(1000, 0, 1220, 0);
    fill.addColorStop(0, '#d99b42');
    fill.addColorStop(1, '#ffe49a');
    ctx.fillStyle = fill;
    ctx.globalAlpha = amount >= 0.995 ? 0.7 + 0.3 * Math.sin(finite(world.time) * 9) ** 2 : 1;
    ctx.fillRect(1000, 650, 220 * amount, 18);
    ctx.restore();
  }
  text(ctx, p.boosting ? 'EMBER DRIVE ACTIVE' : 'DRIFT TO RECHARGE', 1110, 686, 11,
    p.boosting ? TEAL : '#a9bab9', 'center');

  if (p.slipLocked) {
    rounded(ctx, 530, 650, 220, 36, 18);
    ctx.fillStyle = 'rgba(246,204,115,0.94)';
    ctx.fill();
    text(ctx, 'SLIPSTREAM!', 640, 675, 21, '#243039', 'center');
  }

  const g = geometry(track);
  panel(ctx, 1084, 107, 174, 126, 0.88);
  const mw = g.bounds.maxX - g.bounds.minX;
  const mh = g.bounds.maxY - g.bounds.minY;
  const scale = Math.min(146 / Math.max(1, mw), 96 / Math.max(1, mh));
  const ox = 1096 + (150 - mw * scale) / 2;
  const oy = 120 + (100 - mh * scale) / 2;
  const mapPoint = car => ({
    x: ox + (car.x - g.bounds.minX) * scale,
    y: oy + (car.y - g.bounds.minY) * scale
  });
  ctx.beginPath();
  g.samples.forEach((s, i) => {
    const q = mapPoint(s);
    if (i) ctx.lineTo(q.x, q.y);
    else ctx.moveTo(q.x, q.y);
  });
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#08151e';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = '#b9a372';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const car of world.cars ?? []) {
    if (car === p) continue;
    const q = mapPoint(car);
    ctx.beginPath();
    ctx.arc(q.x, q.y, 3.3, 0, TAU);
    ctx.fillStyle = car.color ?? TEAL;
    ctx.fill();
  }
  const q = mapPoint(p);
  ctx.beginPath();
  ctx.arc(q.x, q.y, 5, 0, TAU);
  ctx.fillStyle = GOLD;
  ctx.fill();
  ctx.strokeStyle = '#18232b';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (world.state === SCREEN_COUNTDOWN) {
    ctx.fillStyle = 'rgba(8,16,24,0.27)';
    ctx.fillRect(0, 89, W, H - 89);
    const remaining = Math.max(0, finite(world.countdown));
    const lit = clamp(Math.ceil(remaining), 0, 5);
    panel(ctx, 457, 274, 366, 78, 0.94);
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(516 + i * 62, 313, 18, 0, TAU);
      ctx.fillStyle = i < lit ? '#f2524d' : '#412b31';
      ctx.shadowColor = '#f35b48';
      ctx.shadowBlur = i < lit ? 17 : 0;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = i < lit ? '#ffb097' : '#67413f';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.shadowColor = '#101b26';
    ctx.shadowBlur = 18;
    text(ctx, remaining > 0 ? String(Math.max(1, Math.ceil(remaining))) : 'GO!',
      640, 461, 112, GOLD, 'center');
    ctx.shadowBlur = 0;
    text(ctx, remaining > 0 ? 'GET READY' : 'FULL THROTTLE', 640, 506, 29, WHITE, 'center');
  } else if (Number.isFinite(world.goTTL) && world.goTTL > 0) {
    text(ctx, 'GO!', 640, 420, 108, GOLD, 'center');
  }
  ctx.restore();
}

function draftCards(world) {
  const configured = Array.isArray(Config.TUNING_TRACKS)
    ? Config.TUNING_TRACKS : Object.values(Config.TUNING_TRACKS ?? {});
  const choice = world.pitChoice;
  const offered = Array.isArray(choice) ? choice
    : choice?.cards ?? choice?.choices ?? choice?.options ?? world.pitCards;
  const source = Array.isArray(offered) && offered.length ? offered : configured;
  return [0, 1, 2].map(i => {
    let card = source[i];
    if (typeof card === 'number') card = configured[card];
    if (typeof card === 'string') {
      card = configured.find(c => c.id === card || c.name === card) ?? { name: card };
    }
    return { ...FALLBACK_CARDS[i], ...(card && typeof card === 'object' ? card : {}) };
  });
}

function screenCanyon(ctx) {
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, '#102c37');
  gradient.addColorStop(0.5, '#533d3b');
  gradient.addColorStop(1, '#713d34');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 230 + i * 55);
    for (let x = 0; x <= W + 100; x += 80) {
      const y = 260 + i * 52 + Math.sin(x * 0.006 + i * 1.5) * (48 - i * 3);
      ctx.lineTo(x, y);
      ctx.lineTo(x + 35, y - 21);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = ['#735149', '#835044', '#955c47', '#784638', '#a26447', '#744637', '#4d3230'][i];
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(6,15,23,0.68)';
  ctx.fillRect(0, 0, W, H);
}

function tuningIcon(ctx, x, y, index, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  if (index === 0) {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-29 + i * 17, -14);
      ctx.lineTo(-12 + i * 17, 0);
      ctx.lineTo(-29 + i * 17, 14);
      ctx.stroke();
    }
  } else if (index === 1) {
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, TAU);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * TAU - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
      ctx.lineTo(Math.cos(a) * 21, Math.sin(a) * 21);
      ctx.stroke();
    }
  } else {
    ctx.beginPath();
    ctx.moveTo(5, -27);
    ctx.lineTo(-17, 5);
    ctx.lineTo(-2, 5);
    ctx.lineTo(-7, 28);
    ctx.lineTo(20, -7);
    ctx.lineTo(4, -7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawPit(ctx, world) {
  ctx.save();
  screenCanyon(ctx);
  const completed = Math.max(1, finite(world.pitCompletedLap, finite(world.lap, 2) - 1));
  text(ctx, 'THE CANYON REWARDS ADAPTATION', 640, 52, 13, TEAL, 'center');
  fittedText(ctx, `PIT STOP — LAP ${completed} COMPLETE`, 640, 107, 44, 1140, GOLD, 'center');
  text(ctx, 'Choose 1 tuning card (keys 1-3 or click)', 640, 151, 23, WHITE, 'center');
  const cards = draftCards(world);
  PIT_CARD_RECTS.forEach((r, i) => {
    const card = cards[i];
    const hovered = finite(world.mouseX, -1) >= r.x && finite(world.mouseX, -1) <= r.x + r.w
      && finite(world.mouseY, -1) >= r.y && finite(world.mouseY, -1) <= r.y + r.h;
    const accent = [GOLD, TEAL, '#f2a27c'][i];
    ctx.save();
    rounded(ctx, r.x, r.y, r.w, r.h, 17);
    ctx.shadowColor = hovered ? 'rgba(246,204,115,0.3)' : 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = hovered ? 25 : 16;
    ctx.shadowOffsetY = 8;
    const gradient = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    gradient.addColorStop(0, '#283842');
    gradient.addColorStop(1, '#111e29');
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = hovered ? GOLD : 'rgba(207,205,177,0.24)';
    ctx.lineWidth = hovered ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(r.x + 22, r.y + 1, r.w - 44, 4);
    tuningIcon(ctx, r.x + 48, r.y + 49, i, accent);
    text(ctx, String(i + 1).padStart(2, '0'), r.x + 274, r.y + 41, 20, '#819497', 'right');
    fittedText(ctx, String(card.name ?? card.title).toUpperCase(), r.x + 24, r.y + 110,
      26, 252, WHITE);
    const tierValue = Number(card.tier ?? card.level ?? 1);
    const tier = clamp(Number.isFinite(tierValue) ? tierValue : 1, 1, 3);
    for (let j = 0; j < 3; j++) {
      rounded(ctx, r.x + 24 + j * 20, r.y + 126, 14, 6, 3);
      ctx.fillStyle = j < tier ? accent : '#465158';
      ctx.fill();
    }
    text(ctx, `TIER ${tier}`, r.x + 92, r.y + 133, 11, '#9fb0b0');
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = '#c5d0ce';
    ctx.textAlign = 'left';
    wrappedText(ctx, card.desc ?? card.description ?? FALLBACK_CARDS[i].desc,
      r.x + 24, r.y + 174, 252, 27, 3);
    rounded(ctx, r.x + 24, r.y + 263, 87, 43, 9);
    ctx.fillStyle = accent;
    ctx.fill();
    text(ctx, '+6%', r.x + 67, r.y + 293, 28, '#17252c', 'center');
    fittedText(ctx, String(card.statLabel ?? card.stat ?? FALLBACK_CARDS[i].stat).toUpperCase(),
      r.x + 124, r.y + 290, 15, 154, accent);
    text(ctx, hovered ? 'CLICK TO EQUIP' : `PRESS ${i + 1} TO EQUIP`, r.x + 150, r.y + 339,
      14, hovered ? GOLD : '#9aafaf', 'center');
    ctx.restore();
  });
  const tuning = world.tuning ?? {};
  const mult = key => `x${finite(tuning[key], 1).toFixed(2)}`;
  text(ctx, `Current: TOP SPEED ${mult('topSpeed')}  ·  ACCEL ${mult('accel')}  ·  GRIP ${mult('grip')}`,
    640, 632, 20, '#d4d7c8', 'center');
  text(ctx, `BOOST CAP ${mult('boostCap')}  ·  SLIPSTREAM ${mult('slip')}`,
    640, 665, 18, '#9bb5b3', 'center');
  ctx.restore();
}

function drawMedal(ctx, x, y, medal, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + side * 24, y + 88);
    ctx.quadraticCurveTo(x + side * 114, y + 36, x + side * 62, y - 68);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = -1.12 + i * 0.295;
      const lx = x + side * (63 + Math.cos(a) * 20);
      const ly = y + Math.sin(a) * 76;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(side * (0.65 + a * 0.3));
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 5, 0, 0, TAU);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.beginPath();
  ctx.arc(x, y, 65, 0, TAU);
  ctx.fillStyle = '#172832';
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 55, 0, TAU);
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, medal, x, y + 28, 77, color, 'center');
  ctx.restore();
}

export function drawFinish(ctx, world) {
  ctx.save();
  ctx.fillStyle = 'rgba(5,14,22,0.77)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 290, 40, 700, 640, 0.96);
  ctx.fillStyle = GOLD;
  ctx.fillRect(326, 40, 628, 4);
  text(ctx, 'CRIMSON CANYON GRAND PRIX', 640, 83, 14, '#a9bebc', 'center');
  text(ctx, 'FINISH!', 640, 153, 72, GOLD, 'center');
  const p = player(world);
  const result = world.playerFinal ?? {};
  const rank = clamp(finite(result.position, position(world, p)), 1, 8);
  const medal = String(result.medal ?? (rank === 1 ? 'S' : rank <= 3 ? 'A' : rank <= 5 ? 'B' : 'C')).toUpperCase();
  const medalColor = { S: GOLD, A: '#d8e2e5', B: '#d99a68', C: '#a1a8ac' }[medal] ?? '#a1a8ac';
  drawMedal(ctx, 466, 261, medal, medalColor);
  const ordinal = rank === 1 ? '1st' : rank === 2 ? '2nd' : rank === 3 ? '3rd' : `${rank}th`;
  text(ctx, `P${rank} — ${ordinal} of 8`, 603, 246, 30, WHITE);
  text(ctx, rank === 1 ? 'CANYON CHAMPION' : 'CANYON CONQUERED', 605, 280, 15, medalColor);
  text(ctx, `${LAPS} LAPS  ·  EMBER-DUSK CIRCUIT`, 605, 307, 12, '#94aaa9');
  ctx.fillStyle = 'rgba(246,204,115,0.24)';
  ctx.fillRect(334, 357, 612, 1);
  const score = finite(result.score, finite(p.score,
    finite(result.overtakes, finite(p.overtakes)) * 150 + 1500 + (rank === 1 ? 2000 : 0)));
  const rows = [
    ['FINAL TIME', clock(result.totalTime ?? p.finishTime ?? world.time, true)],
    ['BEST LAP', clock(result.bestLap ?? p.bestLap, true)],
    ['OVERTAKES', String(result.overtakes ?? p.overtakes ?? 0)],
    ['SCORE', Math.round(score).toLocaleString('en-US')]
  ];
  rows.forEach(([label, value], i) => {
    const y = 400 + i * 47;
    text(ctx, label, 344, y, 18, '#a9bcba');
    text(ctx, value, 936, y, 28, i === 3 ? GOLD : WHITE, 'right');
  });
  rounded(ctx, 470, 598, 340, 46, 12);
  ctx.fillStyle = 'rgba(246,204,115,0.1)';
  ctx.fill();
  text(ctx, 'press R to restart', 640, 629, 23, GOLD, 'center');
  ctx.restore();
}

export function drawTitle(ctx, world) {
  ctx.save();
  ctx.shadowColor = 'rgba(7,15,21,0.95)';
  ctx.shadowBlur = 18;
  text(ctx, 'CRIMSON CANYON GP', 640, 180, 58, GOLD, 'center');
  ctx.shadowBlur = 0;
  text(ctx, `3 LAPS · 8 CARS · ${(world.trackName || 'CRIMSON CANYON')}`, 640, 219, 23, WHITE, 'center');
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(8,16,24,0.72)';
  rounded(ctx, 360, 232, 560, 30, 15);
  ctx.fill();
  text(ctx, 'TRACK [1] CANYON · [2] RIDGE — press 1 / 2 · CHASSIS [C] to cycle', 640, 248, 15, '#d4d7c8', 'center');
  ctx.restore();
}

export function drawChassisPicker(ctx, world) {
  const list = Config.CHASSIS ?? [];
  if (!Array.isArray(list) || list.length === 0) return;
  const selected = world.chassisId || 'dart';
  ctx.save();
  text(ctx, 'CHOOSE YOUR CHASSIS — [C] TO CYCLE', 640, 560, 13, TEAL, 'center');
  const w = 220, h = 92, gap = 12;
  const total = list.length * w + (list.length - 1) * gap;
  list.forEach((entry, i) => {
    const x = 640 - total / 2 + i * (w + gap);
    const y = 576;
    const active = entry.id === selected;
    rounded(ctx, x, y, w, h, 14);
    ctx.fillStyle = active ? 'rgba(46,52,44,0.96)' : 'rgba(17,30,41,0.92)';
    ctx.fill();
    ctx.strokeStyle = active ? GOLD : 'rgba(207,205,177,0.24)';
    ctx.lineWidth = active ? 3 : 1.5;
    ctx.stroke();
    text(ctx, entry.name, x + 16, y + 28, 16, active ? GOLD : WHITE);
    text(ctx, entry.desc, x + 16, y + 52, 11, '#c5d0ce');
    text(ctx, entry.tradeoff, x + 16, y + 74, 11, active ? TEAL : '#9aafaf');
    if (active) text(ctx, 'SELECTED', x + w - 14, y + 28, 11, GOLD, 'right');
  });
  ctx.restore();
}
