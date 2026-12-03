// Semua gambar di canvas: trek, mobil, efek, HUD, dan layar
// (countdown / pit / finish). Satu arah seni: ember-dusk canyon.

import { VIEW_W, VIEW_H, TOTAL_LAPS, PALETTE, CHASSIS, TUNING_PATHS } from './config.js';
import { trackPointAt } from './track.js';
import { mulberry32 } from './random.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Format waktu: 89.3 -> "01:29.3" (1 desimal) atau "01:29.30" (2 desimal).
export function fmtTime(seconds, decimals = 1) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rest.toFixed(decimals).padStart(decimals + 3, '0')}`;
}

function fmtSpeed(pxPerSec) {
  return Math.round(Math.abs(pxPerSec) * 0.62);
}

// Dekor bebatuan di luar trek — deterministik per sirkuit.
const decorCache = new Map();
function decorFor(track) {
  if (decorCache.has(track.id)) return decorCache.get(track.id);
  const rng = mulberry32(Math.floor(track.length));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of track.points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const rocks = [];
  for (let i = 0; i < 260; i++) {
    rocks.push({
      x: minX + rng() * (maxX - minX),
      y: minY + rng() * (maxY - minY),
      r: 12 + rng() * 42,
      shade: rng(),
    });
  }
  const out = { rocks, minX, minY, maxX, maxY };
  decorCache.set(track.id, out);
  return out;
}

function pathOf(ctx, pts, close = true) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (close) ctx.closePath();
}

// --- Trek ------------------------------------------------------------------

function drawTrack(ctx, world) {
  const track = world.track;
  const pts = track.points;
  const decor = decorFor(track);

  // Tanah: alas + bercak + bebatuan.
  ctx.fillStyle = track.ground;
  ctx.fillRect(decor.minX - 300, decor.minY - 300, (decor.maxX - decor.minX) + 600, (decor.maxY - decor.minY) + 600);
  for (const rock of decor.rocks) {
    ctx.fillStyle = rock.shade > 0.5 ? track.groundAlt : track.wall;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(rock.x, rock.y, rock.r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Tebing (pinggir lebar) -> bahu tanah -> aspal.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  pathOf(ctx, pts);
  ctx.strokeStyle = track.wall;
  ctx.lineWidth = track.halfWidth * 2 + 96;
  ctx.stroke();
  pathOf(ctx, pts);
  ctx.strokeStyle = '#54402e';
  ctx.lineWidth = track.halfWidth * 2 + 26;
  ctx.stroke();
  pathOf(ctx, pts);
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke();

  // Garis tepi emas & garis tengah putus-putus.
  pathOf(ctx, pts);
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.save();
  pathOf(ctx, pts);
  ctx.strokeStyle = PALETTE.centerDash;
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.restore();

  // Boost pad: strip emas melintang di tiga titik trek.
  for (const frac of track.pads) {
    const spot = trackPointAt(track, frac * track.length);
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(spot.angle);
    ctx.fillStyle = 'rgba(255, 176, 58, 0.85)';
    ctx.fillRect(-6, -track.halfWidth + 4, 12, (track.halfWidth - 4) * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillRect(-2, -track.halfWidth + 4, 4, (track.halfWidth - 4) * 2);
    ctx.restore();
  }

  // Garis start/finish kotak-kotak di s = 0.
  const line = trackPointAt(track, 0);
  ctx.save();
  ctx.translate(line.x, line.y);
  ctx.rotate(line.angle);
  const cell = 14;
  const rows = 2;
  const cols = Math.floor((track.halfWidth * 2) / cell);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? PALETTE.checkerA : PALETTE.checkerB;
      ctx.fillRect(-cell + r * cell, -track.halfWidth + c * cell, cell, cell);
    }
  }
  ctx.restore();

  // Jejak skid (memudar) & asap.
  for (const skid of world.skids) {
    ctx.save();
    ctx.translate(skid.x, skid.y);
    ctx.rotate(skid.angle);
    ctx.globalAlpha = 0.4 * skid.life;
    ctx.fillStyle = '#0c0a10';
    ctx.fillRect(-14, -3, 28, 6);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  for (const puff of world.smoke) {
    ctx.globalAlpha = Math.max(0, puff.life * 0.35);
    ctx.fillStyle = puff.dust ? '#a0805a' : '#cfc8bd';
    ctx.beginPath();
    ctx.arc(puff.x, puff.y, puff.size, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- Mobil -----------------------------------------------------------------

function bodyPath(ctx, silhouette) {
  ctx.beginPath();
  if (silhouette === 'wedge') {
    ctx.moveTo(24, 0);
    ctx.lineTo(12, -11);
    ctx.lineTo(-20, -11);
    ctx.lineTo(-24, -6);
    ctx.lineTo(-24, 6);
    ctx.lineTo(-20, 11);
    ctx.lineTo(12, 11);
    ctx.closePath();
  } else if (silhouette === 'long') {
    ctx.moveTo(28, -4);
    ctx.lineTo(28, 4);
    ctx.lineTo(14, 11);
    ctx.lineTo(-24, 11);
    ctx.lineTo(-24, -11);
    ctx.lineTo(14, -11);
    ctx.closePath();
  } else {
    // rounded (kestrel): badan membulat
    ctx.roundRect(-24, -11, 48, 22, 10);
  }
}

function drawCar(ctx, car, isPlayer, ghost = false) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  ctx.globalAlpha = ghost ? 0.35 : 1;
  // Bayangan.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 26, 13, 0, 0, TAU);
  ctx.fill();
  // Roda.
  ctx.fillStyle = '#101014';
  for (const [wx, wy] of [[14, -12], [14, 12], [-14, -12], [-14, 12]]) {
    ctx.fillRect(wx - 6, wy - 3, 12, 6);
  }
  // Badan sesuai siluet chassis.
  const silhouette = isPlayer ? (CHASSIS[car.chassisId]?.silhouette ?? 'wedge') : 'wedge';
  ctx.fillStyle = car.color;
  bodyPath(ctx, silhouette);
  ctx.fill();
  if (isPlayer) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffd76a';
    ctx.stroke();
  }
  // Kokpit + garis tengah.
  ctx.fillStyle = 'rgba(10, 12, 20, 0.85)';
  ctx.beginPath();
  ctx.roundRect(-6, -7, 14, 14, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(10, -2, 10, 4);
  ctx.restore();

  if (isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 34);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd76a';
    ctx.fillText('YOU', 0, 0);
    ctx.restore();
  }
}

// Kerucut slipstream di belakang rival (aliran udara terlihat).
function drawSlipCones(ctx, world) {
  const player = world.player;
  for (const car of world.cars) {
    if (car.isPlayer) continue;
    const gap = car.distance - player.distance;
    if (gap <= 0 || gap > 520) continue;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const grad = ctx.createLinearGradient(-20, 0, -280, 0);
    const hot = car.id === player.slipTarget;
    grad.addColorStop(0, hot ? 'rgba(125, 227, 255, 0.34)' : 'rgba(125, 227, 255, 0.13)');
    grad.addColorStop(1, 'rgba(125, 227, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-18, -8);
    ctx.lineTo(-280, -64);
    ctx.lineTo(-280, 64);
    ctx.lineTo(-18, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

// --- HUD -------------------------------------------------------------------

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
}

function drawHud(ctx, world) {
  const player = world.player;
  const track = world.track;
  const kmh = fmtSpeed(player.speed);

  // Kiri atas: LAP + nama sirkuit.
  panel(ctx, 16, 14, 210, 64);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 30, 44);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText(track.name, 30, 64);

  // Tengah atas: TIME + BEST LAP (disembunyikan saat countdown — judul
  // layar countdown memakai ruang yang sama).
  if (world.state !== 'countdown') {
    panel(ctx, VIEW_W / 2 - 130, 14, 260, 64);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText(fmtTime(world.raceTime, 1), VIEW_W / 2, 42);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '13px system-ui, sans-serif';
    const best = player.bestLap === null ? '--:--.-' : fmtTime(player.bestLap, 2);
    ctx.fillText(`BEST ${best}`, VIEW_W / 2, 64);
  }

  // Kanan atas: POSITION.
  panel(ctx, VIEW_W - 196, 14, 180, 64);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`P${player.rank}/8`, VIEW_W - 32, 48);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('POSITION', VIEW_W - 32, 66);

  // Kiri bawah: SPEED + BOOST.
  panel(ctx, 16, VIEW_H - 96, 250, 80);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(`${kmh}`, 30, VIEW_H - 44);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('km/h', 118, VIEW_H - 44);
  // Meter boost.
  const cap = player.boostCap ?? 100;
  const frac = clamp(player.boost / cap, 0, 1);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.roundRect(30, VIEW_H - 34, 180, 12, 6);
  ctx.fill();
  ctx.fillStyle = player.boostActive ? '#ffd23d' : PALETTE.boost;
  ctx.beginPath();
  ctx.roundRect(30, VIEW_H - 34, 180 * frac, 12, 6);
  ctx.fill();
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(player.boostActive ? 'BOOST!' : `BOOST ${Math.round(frac * 100)}%`, 218, VIEW_H - 23);

  // Pesan feed (tengah, mengambang) — hanya saat balapan; layar pit /
  // finish punya teks sendiri yang akan bertabrakan.
  if (world.state === 'race') {
    ctx.textAlign = 'center';
    const now = world.raceTime;
    world.feed.slice(-3).forEach((item, i) => {
      const age = now - item.at;
      if (age > 2.6) return;
      ctx.globalAlpha = clamp(1 - age / 2.6, 0, 1);
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(item.text, VIEW_W / 2, 118 + i * 30);
    });
    ctx.globalAlpha = 1;
  }

  // Pill SLIPSTREAM! saat tuck-in.
  if (player.slipstream) {
    ctx.fillStyle = 'rgba(20, 60, 90, 0.85)';
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - 90, 150, 180, 34, 17);
    ctx.fill();
    ctx.fillStyle = PALETTE.slip;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('SLIPSTREAM!', VIEW_W / 2, 174);
  }
  if (world.wrongWay) {
    ctx.fillStyle = 'rgba(120, 10, 10, 0.85)';
    ctx.beginPath();
    ctx.roundRect(VIEW_W / 2 - 90, 192, 180, 34, 17);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('WRONG WAY!', VIEW_W / 2, 216);
  }

  drawMinimap(ctx, world);
}

function drawMinimap(ctx, world) {
  const track = world.track;
  const pts = track.points;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const boxX = VIEW_W - 246;
  const boxY = VIEW_H - 166;
  const boxW = 230;
  const boxH = 150;
  panel(ctx, boxX, boxY, boxW, boxH);
  const sx = (boxW - 24) / (maxX - minX);
  const sy = (boxH - 24) / (maxY - minY);
  const s = Math.min(sx, sy);
  const ox = boxX + 12 + ((boxW - 24) - (maxX - minX) * s) / 2;
  const oy = boxY + 12 + ((boxH - 24) - (maxY - minY) * s) / 2;
  const mx = (x) => ox + (x - minX) * s;
  const my = (y) => oy + (y - minY) * s;
  ctx.strokeStyle = '#e8c95a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mx(pts[0].x), my(pts[0].y));
  for (let i = 1; i < pts.length; i++) ctx.lineTo(mx(pts[i].x), my(pts[i].y));
  ctx.closePath();
  ctx.stroke();
  for (const car of world.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffd76a' : car.color;
    ctx.beginPath();
    ctx.arc(mx(car.x), my(car.y), car.isPlayer ? 5 : 3.5, 0, TAU);
    ctx.fill();
  }
}

// --- Layar -----------------------------------------------------------------

function dim(ctx) {
  ctx.fillStyle = 'rgba(8, 6, 14, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function drawCountdown(ctx, world) {
  dim(ctx);
  const lit = world.state === 'countdown'
    ? 5 - Math.ceil(world.countdown / (3.0 / 5))
    : 5;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('CRIMSON CANYON GP', VIEW_W / 2, 96);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(world.track.name + '  —  ' + world.track.tagline, VIEW_W / 2, 128);

  // 5 lampu start.
  for (let i = 0; i < 5; i++) {
    const x = VIEW_W / 2 - 140 + i * 70;
    ctx.beginPath();
    ctx.arc(x, 190, 22, 0, TAU);
    ctx.fillStyle = i < lit ? '#ff2e2e' : 'rgba(255, 46, 46, 0.25)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(world.state === 'countdown' ? 'GET READY' : 'GO!', VIEW_W / 2, 250);

  // Picker chassis: 3 kartu.
  const names = Object.keys(CHASSIS);
  names.forEach((id, i) => {
    const c = CHASSIS[id];
    const x = VIEW_W / 2 - 345 + i * 230;
    const y = 300;
    const selected = world.chassisId === id;
    ctx.fillStyle = selected ? 'rgba(255, 176, 58, 0.92)' : 'rgba(12, 10, 18, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x, y, 220, 150, 12);
    ctx.fill();
    if (selected) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fff2c9';
      ctx.stroke();
    }
    ctx.fillStyle = selected ? '#1c1408' : c.color;
    ctx.beginPath();
    ctx.arc(x + 30, y + 32, 14, 0, TAU);
    ctx.fill();
    ctx.fillStyle = selected ? '#1c1408' : PALETTE.hudText;
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(c.name, x + 54, y + 40);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = selected ? '#3a2c10' : PALETTE.hudDim;
    const words = c.blurb.split(' — ');
    ctx.fillText(words[0], x + 18, y + 78);
    if (words[1]) ctx.fillText(words[1], x + 18, y + 102);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillStyle = selected ? '#1c1408' : PALETTE.accent;
    ctx.fillText(i === 0 ? 'C — GANTI' : ' ', x + 18, y + 132);
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('↑ gas   ↓ rem   ← → setir   SPASI boost   1/2 sirkuit   C chassis', VIEW_W / 2, 500);
  ctx.fillText('Slipstream di belakang rival: +12% kecepatan. Drift di tikungan mengisi BOOST.', VIEW_W / 2, 528);
}

function drawPit(ctx, world) {
  dim(ctx);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.fillText('PIT STOP', VIEW_W / 2, 120);
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`LAP ${world.pitLap - 1} COMPLETE — CHOOSE ONE TUNE`, VIEW_W / 2, 158);

  world.pitCards.forEach((card, i) => {
    const path = TUNING_PATHS[card.path];
    const x = VIEW_W / 2 - 345 + i * 230;
    const y = 210;
    ctx.fillStyle = 'rgba(12, 10, 18, 0.85)';
    ctx.beginPath();
    ctx.roundRect(x, y, 220, 190, 12);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.accent;
    ctx.stroke();
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(path.name, VIEW_W / 2 - 235 + i * 230, y + 44);
    // Pips tier.
    for (let t = 0; t < 5; t++) {
      ctx.beginPath();
      ctx.arc(x + 40 + t * 28, y + 80, 8, 0, TAU);
      ctx.fillStyle = t < card.tier ? PALETTE.accent : 'rgba(255,255,255,0.2)';
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`TIER ${'I'.repeat(card.tier)}`, VIEW_W / 2 - 235 + i * 230, y + 126);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(path.desc, VIEW_W / 2 - 235 + i * 230, y + 156);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(`[ ${i + 1} ]`, VIEW_W / 2 - 235 + i * 230, y + 182);
  });

  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('Tekan 1 / 2 / 3 atau klik kartu — balapan berlanjut setelah memilih.', VIEW_W / 2, 460);
}

function drawFinish(ctx, world) {
  dim(ctx);
  const fin = world.playerFinal;
  const player = world.player;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('FINISH!', VIEW_W / 2, 130);

  // Medal.
  ctx.fillStyle = fin.medal === 'S' ? '#ffd23d' : fin.medal === 'A' ? '#dfe6ee' : '#e09a5a';
  ctx.beginPath();
  ctx.arc(VIEW_W / 2, 210, 44, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#1c1408';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.fillText(fin.medal, VIEW_W / 2, 228);

  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`P${fin.position} — ${fin.position === 1 ? '1st' : fin.position === 2 ? '2nd' : fin.position === 3 ? '3rd' : fin.position + 'th'} of 8`, VIEW_W / 2, 300);

  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`FINAL TIME  ${fmtTime(fin.totalTime, 2)}`, VIEW_W / 2, 360);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(`BEST LAP  ${fmtTime(fin.bestLap, 2)}      OVERTAKES  ${player.overtakes}      NEAR-MISS  ${player.nearMiss}`, VIEW_W / 2, 396);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText(`SCORE  ${Math.round(player.score).toLocaleString('en-US')}`, VIEW_W / 2, 446);
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('press R to restart', VIEW_W / 2, 500);
}

// --- Entry -----------------------------------------------------------------

export function drawWorld(ctx, world) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  // Alas tanah memenuhi seluruh layar dulu — kalau tidak, kamera di tepi
  // trek menampilkan latar canvas yang gelap & kosong.
  ctx.fillStyle = world.track.ground;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const player = world.player;
  const CAM_SCALE = 0.78;

  // Kamera mengikuti pemain (tanpa rotasi — utara tetap di atas).
  ctx.save();
  const camX = VIEW_W / 2 - player.x * CAM_SCALE;
  const camY = VIEW_H / 2 - player.y * CAM_SCALE;
  ctx.translate(camX, camY);
  ctx.scale(CAM_SCALE, CAM_SCALE);

  drawTrack(ctx, world);
  drawSlipCones(ctx, world);
  // Rival dulu, pemain terakhir supaya selalu terlihat.
  for (const car of world.cars) {
    if (!car.isPlayer) drawCar(ctx, car, false);
  }
  drawCar(ctx, player, true);
  ctx.restore();

  // Garis kecepatan saat boost (streak di tepi layar).
  if (player.boostActive && player.speed > 300) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 10; i++) {
      const y = ((i * 137) % VIEW_H) + 20;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(90, y);
      ctx.moveTo(VIEW_W, y);
      ctx.lineTo(VIEW_W - 90, y);
      ctx.stroke();
    }
  }

  drawHud(ctx, world);
  if (world.state === 'countdown') drawCountdown(ctx, world);
  if (world.state === 'pit' && world.pitCards) drawPit(ctx, world);
  if (world.state === 'finish' && world.playerFinal) drawFinish(ctx, world);
}
