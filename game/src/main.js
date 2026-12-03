import * as Config from './config.js';
import * as Sim from './sim.js';
import * as Racers from './racers.js';
import * as Track from './track.js';
import {
  drawWorld, SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_PIT, SCREEN_FINISH,
  PIT_CARD_RECTS
} from './render.js';
import { stageShot } from './shots.js';
import * as Input from './input.js';
import { createAudio } from './audio.js';

const STEP = Config.STEP ?? 1 / 60;
const EVENT_FINISH = Sim.EVENT_FINISH ?? 2;
const EVENT_OVERTAKE = Sim.EVENT_OVERTAKE ?? 4;

function fallbackInput() {
  return {
    up: false, down: false, left: false, right: false, boost: false,
    boostEdge: false, anyEdge: false, pitPick: -1, restartEdge: false,
    mouseX: -1, mouseY: -1, mouseEdge: false,
    attach() {},
    update() {
      this.boostEdge = false;
      this.anyEdge = false;
      this.pitPick = -1;
      this.restartEdge = false;
      this.mouseEdge = false;
    }
  };
}

function seedFrom(value) {
  if (value === null || value === '') return 20261202;
  const number = Number(value);
  if (Number.isFinite(number)) return number;
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function buildWorldTrack(world) {
  if (world.track) return world.track;
  const points = Config.TRACK_POINTS ?? [
    { x: 700, y: 430 }, { x: 1760, y: 330 }, { x: 2830, y: 580 },
    { x: 3100, y: 1200 }, { x: 2620, y: 1900 }, { x: 1690, y: 2020 },
    { x: 1370, y: 1440 }, { x: 650, y: 1810 }, { x: 380, y: 1050 }
  ];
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

function eventMask(events) {
  if (typeof events === 'number') return events;
  if (!Array.isArray(events)) return 0;
  return events.reduce((mask, event) => {
    const type = typeof event === 'object' ? event.type ?? event.flag : event;
    if (typeof type === 'number') return mask | type;
    if (type === 'finish') return mask | EVENT_FINISH;
    if (type === 'overtake') return mask | EVENT_OVERTAKE;
    return mask;
  }, 0);
}

function boot() {
  const canvas = document.getElementById('game');
  if (!canvas) return;
  canvas.width = 1280;
  canvas.height = 720;
  canvas.tabIndex = 0;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const params = new URLSearchParams(window.location.search);
  const seed = seedFrom(params.get('seed'));
  let trackId = params.get('track') || 'canyon';
  let chassisId = params.get('chassis') || 'dart';
  const input = typeof Input.createInput === 'function' ? Input.createInput() : fallbackInput();
  input.attach?.(canvas);
  const audio = createAudio();
  const held = new Set();
  const pointer = { x: -1, y: -1 };
  let world = Sim.createWorld(seed, { trackId, chassisId });
  let track = buildWorldTrack(world);
  let stagedScreen = null;
  let waiting = !params.has('scene') && params.get('autostart') === '0';
  let paused = false;
  let previousTimestamp = null;
  let accumulator = 0;
  let pendingRestart = false;
  let pendingBoost = false;
  let pendingAny = false;
  let pendingMouse = false;
  let pendingPit = -1;
  let lastOvertakeTime = -Infinity;
  let finishSoundPlayed = false;

  if (params.has('scene')) {
    stagedScreen = stageShot(params.get('scene'), world).screen;
    track = buildWorldTrack(world);
  }

  const debug = { world, track };
  window.__game = debug;

  function currentPlayer() {
    return typeof Sim.playerCar === 'function'
      ? Sim.playerCar(world) ?? world.cars?.[0] : world.cars?.[0];
  }

  function clearEdges() {
    pendingBoost = false;
    pendingAny = false;
    pendingMouse = false;
    pendingPit = -1;
  }

  function reset() {
    world = Sim.createWorld(seed, { trackId, chassisId });
    track = buildWorldTrack(world);
    debug.world = world;
    debug.track = track;
    stagedScreen = null;
    waiting = false;
    paused = false;
    accumulator = 0;
    previousTimestamp = null;
    lastOvertakeTime = -Infinity;
    finishSoundPlayed = false;
    pendingRestart = false;
    held.clear();
    clearEdges();
    audio.engine(-1);
  }

  function pause() {
    if (stagedScreen || waiting) return;
    paused = true;
    held.clear();
    clearEdges();
    accumulator = 0;
    previousTimestamp = null;
    audio.engine(-1);
  }

  function pointerPosition(event) {
    const bounds = canvas.getBoundingClientRect();
    pointer.x = (event.clientX - bounds.left) * canvas.width / Math.max(1, bounds.width);
    pointer.y = (event.clientY - bounds.top) * canvas.height / Math.max(1, bounds.height);
  }

  window.addEventListener('keydown', event => {
    const code = event.code;
    const isControl = [
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
      'Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3', 'KeyR'
    ].includes(code);
    if (isControl) event.preventDefault();
    audio.ensure();
    held.add(code);
    if (event.repeat) return;
    pendingAny = true;
    // Track select on the countdown grid (keys 1/2); pit picks use the
    // same keys later, but only while the pit screen is up.
    if (!params.has('scene') && world.state === 'countdown'
      && (code === 'Digit1' || code === 'Numpad1' || code === 'Digit2' || code === 'Numpad2')) {
      const wanted = (code === 'Digit1' || code === 'Numpad1') ? 'canyon' : 'ridge';
      if (wanted !== trackId) {
        trackId = wanted;
        reset();
      }
      return;
    }
    // Chassis select on the countdown grid: C cycles dart -> kestrel -> lancer.
    if (!params.has('scene') && world.state === 'countdown' && code === 'KeyC') {
      const order = ['dart', 'kestrel', 'lancer'];
      const next = order[(order.indexOf(chassisId) + 1) % order.length];
      chassisId = next;
      reset();
      return;
    }
    if (code === 'KeyR') pendingRestart = true;
    if (code === 'Space') pendingBoost = true;
    const match = /^(?:Digit|Numpad)([1-3])$/.exec(code);
    if (match) pendingPit = Number(match[1]) - 1;
    if (waiting) {
      waiting = false;
      accumulator = 0;
      previousTimestamp = null;
    }
  }, { passive: false });

  window.addEventListener('keyup', event => held.delete(event.code));
  canvas.addEventListener('pointermove', pointerPosition);
  canvas.addEventListener('pointerleave', () => {
    pointer.x = -1;
    pointer.y = -1;
  });
  canvas.addEventListener('pointerdown', event => {
    event.preventDefault();
    pointerPosition(event);
    audio.ensure();
    canvas.focus({ preventScroll: true });
    if (paused || waiting) {
      paused = false;
      waiting = false;
      accumulator = 0;
      previousTimestamp = null;
      clearEdges();
      return;
    }
    pendingMouse = true;
    pendingAny = true;
  }, { passive: false });

  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });

  function controls() {
    return {
      up: !!input.up || held.has('ArrowUp') || held.has('KeyW'),
      down: !!input.down || held.has('ArrowDown') || held.has('KeyS'),
      left: !!input.left || held.has('ArrowLeft') || held.has('KeyA'),
      right: !!input.right || held.has('ArrowRight') || held.has('KeyD'),
      boost: !!input.boost || held.has('Space'),
      boostEdge: pendingBoost || !!input.boostEdge,
      anyEdge: pendingAny || !!input.anyEdge,
      restartEdge: false,
      pitPick: pendingPit,
      mouseX: pointer.x,
      mouseY: pointer.y,
      mouseEdge: pendingMouse || !!input.mouseEdge
    };
  }

  function choosePit(control) {
    let pick = pendingPit;
    if (pick < 0 && input.anyEdge && Number.isInteger(input.pitPick)
      && input.pitPick >= 0 && input.pitPick <= 2) {
      pick = input.pitPick;
    }
    if (pick < 0 && control.mouseEdge) {
      const mx = pointer.x >= 0 ? pointer.x : input.mouseX;
      const my = pointer.y >= 0 ? pointer.y : input.mouseY;
      pick = PIT_CARD_RECTS.findIndex(r =>
        mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h
      );
    }
    if (pick >= 0 && pick <= 2) {
      if (typeof Sim.applyPitCard === 'function') Sim.applyPitCard(world, pick);
      else {
        world.tuning ??= {};
        const stat = ['topSpeed', 'grip', 'boostCap'][pick];
        world.tuning[stat] = (world.tuning[stat] ?? 1) * 1.06;
        world.state = 'race';
      }
      audio.beep(660 + pick * 110, 0.13, 'triangle', 0.045);
    }
    clearEdges();
  }

  function soundStep(oldState, oldCount) {
    if (oldState === 'countdown' && world.state === 'countdown') {
      const count = Math.ceil(Math.max(0, world.countdown));
      if (count > 0 && count !== oldCount) audio.countBeep(count);
    }
    if (oldState === 'countdown' && world.state === 'race') {
      audio.goBeep();
      world.goTTL = 0.8;
    }
    const mask = eventMask(world.events);
    const now = Number.isFinite(world.time) ? world.time : 0;
    if ((mask & EVENT_OVERTAKE) && now - lastOvertakeTime > 0.15) {
      audio.overtakeBeep();
      lastOvertakeTime = now;
    }
    if (!finishSoundPlayed && (world.state === 'finish' || (mask & EVENT_FINISH))) {
      const p = currentPlayer();
      if (world.state === 'finish' || p?.finished) {
        audio.finishFanfare();
        finishSoundPlayed = true;
      }
    }
  }

  function screenForWorld() {
    if (stagedScreen) return stagedScreen;
    if (world.state === 'pit') return SCREEN_PIT;
    if (world.state === 'finish') return SCREEN_FINISH;
    if (world.state === 'countdown') return SCREEN_COUNTDOWN;
    return SCREEN_RACE;
  }

  function overlay(title, subtitle) {
    ctx.save();
    ctx.fillStyle = 'rgba(6,15,23,0.73)';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.textAlign = 'center';
    ctx.font = 'bold 43px Arial, Helvetica, sans-serif';
    ctx.fillStyle = '#f6cc73';
    ctx.fillText(title, 640, 359);
    ctx.font = 'bold 21px Arial, Helvetica, sans-serif';
    ctx.fillStyle = '#eee8d7';
    ctx.fillText(subtitle, 640, 404);
    ctx.restore();
  }

  function paint() {
    if (!stagedScreen) {
      world.mouseX = pointer.x;
      world.mouseY = pointer.y;
    }
    drawWorld(ctx, world, track, screenForWorld(), world.time ?? 0);
    if (paused) overlay('PAUSED — click to resume', 'Your place on the grid is saved.');
    else if (waiting) overlay('CRIMSON CANYON GP', 'Press any key or click to start');
  }

  function frame(timestamp) {
    if (pendingRestart || input.restartEdge) reset();
    const delta = previousTimestamp === null ? 0
      : Math.min(0.1, Math.max(0, (timestamp - previousTimestamp) / 1000));
    previousTimestamp = timestamp;

    if (!stagedScreen && !paused && !waiting) {
      const control = controls();
      if (world.state === 'pit') {
        accumulator = 0;
        choosePit(control);
      } else if (world.state !== 'finish') {
        accumulator += delta;
        let steps = 0;
        while (accumulator >= STEP && steps < 8) {
          const oldState = world.state;
          const oldCount = Math.ceil(Math.max(0, world.countdown ?? 0));
          if (world.goTTL > 0) world.goTTL = Math.max(0, world.goTTL - STEP);
          Sim.stepWorld(world, control, STEP);
          soundStep(oldState, oldCount);
          control.boostEdge = false;
          control.anyEdge = false;
          control.pitPick = -1;
          control.mouseEdge = false;
          accumulator -= STEP;
          steps++;
          if (world.state === 'pit' || world.state === 'finish') {
            accumulator = 0;
            break;
          }
        }
        if (steps > 0) clearEdges();
      } else clearEdges();

      const p = currentPlayer();
      const kmh = p ? (typeof Racers.carSpeedKmh === 'function'
        ? Racers.carSpeedKmh(p) : Math.round((p.speed ?? 0) * 0.42)) : 0;
      audio.engine(world.state === 'race' ? kmh / 270 : -1);
    } else {
      accumulator = 0;
      audio.engine(-1);
      clearEdges();
    }

    paint();
    input.update?.();
    window.requestAnimationFrame(frame);
  }

  paint();
  window.requestAnimationFrame(frame);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') boot();
