// Bootstrap browser: canvas, loop 60 Hz, parameter URL (?scene=, ?track=,
// ?chassis=, ?seed=, ?autostart=), dan staging screenshot via shots.js.

import { VIEW_W, VIEW_H, DEFAULT_SEED, CHASSIS_ORDER } from './config.js';
import { createWorld, stepWorld, playerCar } from './sim.js';
import { drawWorld } from './render.js';
import { createInput, emptyInput } from './input.js';
import { createAudio } from './audio.js';
import { stageScene, SCENES } from './shots.js';

const DT = 1 / 60;

function params() {
  return new URLSearchParams(window.location.search);
}

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const q = params();

  const seed = Number(q.get('seed') ?? DEFAULT_SEED) || DEFAULT_SEED;
  const trackId = q.get('track') === 'ridge' ? 'ridge' : 'canyon';
  const chassisId = CHASSIS_ORDER.includes(q.get('chassis')) ? q.get('chassis') : 'dart';
  const scene = q.get('scene');
  const autostart = q.get('autostart') === '1';

  let world = createWorld(seed, { trackId, chassisId });
  const input = createInput();
  input.attach(canvas);
  const audio = createAudio();
  let lastBeep = -1;

  // Mode pementasan screenshot: bekukan satu frame yang sudah di-stage.
  if (scene && SCENES.includes(scene)) {
    stageScene(world, scene);
    drawWorld(ctx, world);
    // Tetap gambar ulang tiap frame supaya canvas tidak kosong bila
    // headless menunggu virtual-time — dunianya beku, gambarnya sama.
    const paint = () => {
      drawWorld(ctx, world);
      requestAnimationFrame(paint);
    };
    requestAnimationFrame(paint);
    return;
  }

  if (autostart) {
    // Lewati countdown untuk demo cepat (bukan screenshot).
    world.state = 'race';
    world.countdown = 0;
  }

  let acc = 0;
  let last = performance.now();
  let prevFeed = 0;

  function frame(now) {
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += elapsed;

    const snap = input.read();
    const meta = input.consumeMeta();

    // Ganti sirkuit / chassis saat countdown (dunia dibuat ulang).
    if (world.state === 'countdown') {
      if (meta.trackKey && meta.trackKey !== world.trackId) {
        world = createWorld(seed, { trackId: meta.trackKey, chassisId: world.chassisId });
      } else if (meta.chassisKey) {
        const next = CHASSIS_ORDER[(CHASSIS_ORDER.indexOf(world.chassisId) + 1) % CHASSIS_ORDER.length];
        world = createWorld(seed, { trackId: world.trackId, chassisId: next });
      }
      const sec = Math.ceil(world.countdown);
      if (sec !== lastBeep && sec > 0) {
        lastBeep = sec;
        audio.ensure();
        audio.countdownBeep(false);
      }
    }

    // Klik kartu pit: petakan posisi klik ke kartu tengah layar.
    if (world.state === 'pit' && meta.click && world.pitCards) {
      const { x, y } = meta.click;
      if (y >= 210 && y <= 400) {
        const idx = Math.floor((x - (VIEW_W / 2 - 345)) / 230);
        if (idx >= 0 && idx < 3) snap.pitPick = idx;
      }
    }

    if (snap.restartEdge && world.state === 'finish') {
      world = createWorld(seed, { trackId: world.trackId, chassisId: world.chassisId });
      lastBeep = -1;
    }
    if (snap.anyEdge) audio.ensure();

    while (acc >= DT) {
      stepWorld(world, snap, DT);
      acc -= DT;
      // Konsumsi edge sekali per langkah (bukan per frame).
      snap.boostEdge = false;
      snap.pitPick = null;
      snap.restartEdge = false;
    }

    // Suara mengikuti dunia.
    const player = playerCar(world);
    audio.engine(Math.min(1, Math.abs(player.speed) / 370), player.boostActive);
    if (world.feed.length > prevFeed) {
      const latest = world.feed[world.feed.length - 1].text;
      if (latest.startsWith('OVERTAKE') || latest.startsWith('P')) audio.overtake();
      if (latest.startsWith('FINISH')) audio.fanfare();
      prevFeed = world.feed.length;
    }

    drawWorld(ctx, world);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
