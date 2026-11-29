// Tumble Yard main: the game loop, mouse + keyboard input, the build toolbar,
// trial scoring and the deterministic screenshot mode. The physics lives in
// physics.js, the parts in parts.js, the scenes in trials.js.

import { makeWorld, stepWorld, explode, makeConstraint, addConstraint, removeBody, wakeBody } from './physics.js';
import { spawnBlock, spawnPlank, spawnBall, spawnWheel, spawnRope, spawnRover, buildBounds } from './parts.js';
import { buildFreeYard, buildTrial, TRIALS, YARD_W, YARD_H, FLOOR_Y } from './trials.js';
import { drawWorld, drawParticles, drawGhost } from './render.js';
import { playThud, playPop, playClank, playBoom, playWin, setMuted, isMuted } from './audio.js';
import { stageShot } from './shots.js';
import { mulberry32 } from './rng.js';

const STEP = 1 / 60;
const TOOL_KEYS = { 1: 'grab', 2: 'block', 3: 'plank', 4: 'ball', 5: 'wheel', 6: 'rope', 7: 'rover', 8: 'bomb', 9: 'erase' };

export function createGame(canvas) {
  const ctx = canvas.getContext('2d');
  const game = {
    canvas, ctx,
    world: null,
    mode: 'free',
    trialId: null,
    tool: 'grab',
    particles: [],
    paused: false,
    shotMode: false,
    moon: false,
    drive: 0,
    keys: new Set(),
    mouse: { x: 0, y: 0, down: false },
    placeAngle: 0,
    grabConstraint: null,
    ropeStart: null,
    score: 0,
    partsPlaced: 0,
    stars: { topple: 0, bridge: 0, basket: 0 },
    won: false,
    lastSoundAt: 0,
    banner: '',
  };

  // ---- world management ----

  game.setWorld = function setWorld(world, mode, trialId) {
    game.world = world;
    game.mode = mode;
    game.trialId = trialId;
    game.particles.length = 0;
    game.won = false;
    game.grabConstraint = null;
    game.ropeStart = null;
    const trial = TRIALS.find((t) => t.id === trialId);
    game.setBanner(trial ? `${trial.name} — ${trial.hint}` : 'Free Play — grab, stack, smash. Pick a trial above for a goal, or just make a mess.');
    game.updateScore();
  };

  game.loadFree = function loadFree() {
    game.setWorld(buildFreeYard(mulberry32(20261129)), 'free', null);
    document.querySelectorAll('#trials button').forEach((b) => b.classList.toggle('active', b.dataset.trial === 'free'));
  };

  game.loadTrial = function loadTrial(id) {
    game.setWorld(buildTrial(id, mulberry32(20261129)), 'trial', id);
    document.querySelectorAll('#trials button').forEach((b) => b.classList.toggle('active', b.dataset.trial === id));
  };

  game.setBanner = function setBanner(text) {
    game.banner = text;
    const el = document.getElementById('banner');
    if (el) el.textContent = text;
  };

  game.selectTool = function selectTool(name) {
    game.tool = name;
    document.querySelectorAll('#toolbar .tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === name));
  };

  game.updateScore = function updateScore() {
    const totalStars = game.stars.topple + game.stars.bridge + game.stars.basket;
    const el = document.getElementById('score');
    if (el) el.textContent = `★ ${totalStars}  ·  ${game.partsPlaced} parts`;
  };

  // ---- stepping ----

  game.spawnImpactParticles = function spawnImpactParticles() {
    for (const hit of game.world.impacts) {
      if (hit.kind === 'blast') {
        for (let i = 0; i < 22; i += 1) {
          const a = Math.random() * Math.PI * 2;
          const sp = 80 + Math.random() * 320;
          game.particles.push({ x: hit.x, y: hit.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.7, max: 0.7, size: 4 + Math.random() * 6, color: i % 3 ? '#ff9a3d' : '#5a5a5a' });
        }
        continue;
      }
      const n = Math.min(6, Math.floor(hit.speed / 160));
      for (let i = 0; i < n; i += 1) {
        game.particles.push({ x: hit.x + (Math.random() - 0.5) * 14, y: hit.y + (Math.random() - 0.5) * 10, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 90, life: 0.5, max: 0.5, size: 2 + Math.random() * 3, color: '#cbb98a' });
      }
      if (!game.shotMode && game.world.time - game.lastSoundAt > 0.07) {
        game.lastSoundAt = game.world.time;
        const s = Math.min(1, hit.speed / 900);
        if (hit.speed > 700) playClank();
        else if (hit.speed > 420) playThud(s);
        else playPop();
      }
    }
  };

  game.stepFixed = function stepFixed(dt, drive) {
    stepWorld(game.world, dt, drive);
    game.spawnImpactParticles();
    for (const p of game.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
    }
    game.particles = game.particles.filter((p) => p.life > 0);
    // Anything that falls out of the yard (the pit in Bridge the Gap has no
    // floor) is gone: drop it, and respawn a rover that fell so the player
    // can try the crossing again instead of losing their vehicle.
    for (const b of [...game.world.bodies]) {
      if (b.static || b.y < 1100) continue;
      if (b.label === 'rover') {
        const wheels = game.world.bodies.filter((w) => w.label === 'wheel' && Math.hypot(w.x - b.x, w.y - b.y) < 160);
        for (const w of wheels) removeBody(game.world, w);
        removeBody(game.world, b);
        spawnRover(game.world, 150, FLOOR_Y);
        game.setBanner('The rover fell in the pit! A fresh one is ready — build a bridge first.');
      } else if (b.label !== 'wall') {
        removeBody(game.world, b);
      }
    }
    game.checkTrial();
  };

  // ---- trial scoring ----

  game.checkTrial = function checkTrial() {
    if (game.mode !== 'trial' || game.won || !game.world) return;
    if (game.trialId === 'topple') {
      let knocked = 0;
      for (const b of game.world.bodies) {
        if (b.static || b.label !== 'block') continue;
        if (b.y > FLOOR_Y + 10 || Math.abs(b.x - 820) > 300) knocked += 1;
      }
      if (knocked >= 12) game.winTrial(knocked >= 15 ? 3 : knocked >= 13 ? 2 : 1, `Tower toppled! ${knocked} blocks knocked down.`);
    } else if (game.trialId === 'bridge') {
      for (const b of game.world.bodies) {
        if (b.label === 'rover' && b.x > 1080 && b.y < FLOOR_Y - 10) {
          game.winTrial(3, 'The rover crossed the gap! Bridge holds — 3 stars!');
          return;
        }
      }
    } else if (game.trialId === 'basket') {
      let inside = 0;
      for (const b of game.world.bodies) {
        if (b.label === 'ball' && b.x > 815 && b.x < 945 && b.y > FLOOR_Y - 130 && b.y < FLOOR_Y - 50) inside += 1;
      }
      if (inside >= 5) game.winTrial(3, `Basket Bonanza! ${inside} balls in the basket — 3 stars!`);
      else if (inside > 0) game.setBanner(`Basket Bonanza — ${inside}/5 balls in the basket. Keep dropping!`);
    }
  };

  game.winTrial = function winTrial(stars, message) {
    game.won = true;
    game.stars[game.trialId] = Math.max(game.stars[game.trialId], stars);
    game.score += stars * 100;
    game.setBanner(`★ ${message}`);
    game.updateScore();
    if (!game.shotMode) playWin();
  };

  // ---- picking ----

  game.toWorld = function toWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (YARD_W / rect.width),
      y: (clientY - rect.top) * (YARD_H / rect.height),
    };
  };

  game.bodyAt = function bodyAt(x, y) {
    let best = null, bestD = Infinity;
    for (const b of game.world.bodies) {
      if (b.static || b.label === 'wall') continue;
      const dx = b.x - x, dy = b.y - y;
      const reach = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      const d = Math.hypot(dx, dy) - reach;
      if (d < 12 && d < bestD) { best = b; bestD = d; }
    }
    return best;
  };

  game.placePart = function placePart(x, y) {
    const w = game.world;
    if (game.tool === 'block') spawnBlock(w, x, y, 64, 64, 'wood', game.placeAngle);
    else if (game.tool === 'plank') spawnPlank(w, x, y, 150, 'wood', game.placeAngle);
    else if (game.tool === 'ball') spawnBall(w, x, y, 24, 'rubber');
    else if (game.tool === 'wheel') spawnWheel(w, x, y, 26, 0);
    else if (game.tool === 'rover') spawnRover(w, x, y);
    else return;
    game.partsPlaced += 1;
    game.updateScore();
    if (!game.shotMode) playPop();
  };

  // ---- input ----

  canvas.addEventListener('pointerdown', (e) => {
    if (game.shotMode) return;
    const p = game.toWorld(e.clientX, e.clientY);
    game.mouse.x = p.x; game.mouse.y = p.y; game.mouse.down = true;
    canvas.setPointerCapture(e.pointerId);
    if (game.tool === 'grab') {
      const b = game.bodyAt(p.x, p.y);
      if (b) {
        wakeBody(game.world, b);
        // Pin the grabbed point to the mouse with a springy constraint.
        const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
        const dx = p.x - b.x, dy = p.y - b.y;
        const lx = dx * c - dy * s, ly = dx * s + dy * c;
        game.grabConstraint = makeConstraint(null, p.x, p.y, b, lx, ly, 0, 0.6);
        addConstraint(game.world, game.grabConstraint);
      }
    } else if (game.tool === 'rope') {
      game.ropeStart = p;
    } else if (game.tool === 'bomb') {
      explode(game.world, p.x, p.y, 240, 3500);
      if (!game.shotMode) playBoom();
    } else if (game.tool === 'erase') {
      const b = game.bodyAt(p.x, p.y);
      if (b) removeBody(game.world, b);
    } else {
      game.placePart(p.x, p.y);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const p = game.toWorld(e.clientX, e.clientY);
    game.mouse.x = p.x; game.mouse.y = p.y;
    if (game.grabConstraint) {
      game.grabConstraint.ax = p.x;
      game.grabConstraint.ay = p.y;
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    const p = game.toWorld(e.clientX, e.clientY);
    if (game.tool === 'rope' && game.ropeStart) {
      const dx = p.x - game.ropeStart.x, dy = p.y - game.ropeStart.y;
      if (Math.hypot(dx, dy) > 40) {
        spawnRope(game.world, game.ropeStart.x, game.ropeStart.y, p.x, p.y, Math.max(4, Math.floor(Math.hypot(dx, dy) / 28)));
        game.partsPlaced += 1;
        game.updateScore();
      }
      game.ropeStart = null;
    }
    if (game.grabConstraint) {
      game.world.constraints = game.world.constraints.filter((c) => c !== game.grabConstraint);
      game.grabConstraint = null;
    }
    game.mouse.down = false;
  });

  window.addEventListener('keydown', (e) => {
    game.keys.add(e.key.toLowerCase());
    if (TOOL_KEYS[e.key]) game.selectTool(TOOL_KEYS[e.key]);
    else if (e.key === ' ') { e.preventDefault(); game.togglePause(); }
    else if (e.key.toLowerCase() === 'r') game.loadFree();
    else if (e.key.toLowerCase() === 'c') game.clearParts();
    else if (e.key.toLowerCase() === 'm') game.toggleMute();
    else if (e.key.toLowerCase() === 'g') game.toggleMoon();
    else if (e.key.toLowerCase() === 'q') game.placeAngle -= 0.15;
    else if (e.key.toLowerCase() === 'e') game.placeAngle += 0.15;
    game.updateDrive();
  });
  window.addEventListener('keyup', (e) => {
    game.keys.delete(e.key.toLowerCase());
    game.updateDrive();
  });

  game.updateDrive = function updateDrive() {
    const left = game.keys.has('a') || game.keys.has('arrowleft');
    const right = game.keys.has('d') || game.keys.has('arrowright');
    game.drive = (right ? 1 : 0) - (left ? 1 : 0);
  };

  game.togglePause = function togglePause() {
    game.paused = !game.paused;
    document.getElementById('pauseBtn').textContent = game.paused ? '▶ Play' : '⏸ Pause';
  };

  game.toggleMute = function toggleMute() {
    setMuted(!isMuted());
    document.getElementById('soundBtn').textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
  };

  game.toggleMoon = function toggleMoon() {
    game.moon = !game.moon;
    game.world.gravity = game.moon ? 500 : 1500;
    document.getElementById('gravBtn').textContent = game.moon ? '🌙 Moon: on' : '🌙 Moon: off';
  };

  game.clearParts = function clearParts() {
    const world = game.world;
    for (const b of [...world.bodies]) {
      if (!b.static) removeBody(world, b);
    }
    game.particles.length = 0;
  };

  // ---- toolbar wiring ----

  document.querySelectorAll('#toolbar .tool-btn').forEach((b) => {
    b.addEventListener('click', () => game.selectTool(b.dataset.tool));
  });
  document.querySelectorAll('#trials button').forEach((b) => {
    b.addEventListener('click', () => {
      if (b.dataset.trial === 'free') game.loadFree();
      else game.loadTrial(b.dataset.trial);
    });
  });
  document.getElementById('pauseBtn').addEventListener('click', () => game.togglePause());
  document.getElementById('resetBtn').addEventListener('click', () => game.loadFree());
  document.getElementById('soundBtn').addEventListener('click', () => game.toggleMute());
  document.getElementById('gravBtn').addEventListener('click', () => game.toggleMoon());
  document.getElementById('clearBtn').addEventListener('click', () => game.clearParts());

  // ---- render + loop ----

  game.draw = function draw() {
    drawWorld(ctx, game.world, game.world.time);
    drawParticles(ctx, game.particles);
    if (!game.shotMode) drawGhost(ctx, game.tool, game.mouse.x, game.mouse.y, game.placeAngle);
    if (game.ropeStart) {
      ctx.strokeStyle = '#f2c14e';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(game.ropeStart.x, game.ropeStart.y);
      ctx.lineTo(game.mouse.x, game.mouse.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (game.paused) {
      ctx.fillStyle = 'rgba(20, 30, 40, 0.45)';
      ctx.fillRect(0, 0, YARD_W, YARD_H);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 44px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', YARD_W / 2, YARD_H / 2);
    }
  };

  game.loop = function loop() {
    if (!game.paused) game.stepFixed(STEP, game.drive);
    game.draw();
    requestAnimationFrame(game.loop);
  };

  game.start = function start() {
    const params = new URLSearchParams(location.search);
    const shot = params.get('shot');
    const seed = Number(params.get('seed') || 1);
    if (shot) {
      game.shotMode = true;
      stageShot(game, shot, seed);
      game.draw();
      return;
    }
    game.loadFree();
    requestAnimationFrame(game.loop);
  };

  return game;
}

const canvas = document.getElementById('game');
createGame(canvas).start();
