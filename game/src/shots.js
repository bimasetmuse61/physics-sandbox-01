// Deterministic screenshot scenes for Tumble Yard. Each shot builds a real
// scene with the same builders the player uses, plays the physics forward a
// fixed number of steps from a seeded rng, and freezes — so the frame a
// screenshot catches is a genuine moment of the game, identical every run.
// Usage: game/index.html?shot=yard|collapse|drive|build&seed=1

import { mulberry32 } from './rng.js';
import { buildFreeYard, buildToppleTrial, buildBridgeTrial } from './trials.js';
import { spawnPlank, spawnRope } from './parts.js';
import { FLOOR_Y } from './trials.js';

const STEP = 1 / 60;

/** Run `n` fixed steps on the game's world, driving any rover with `drive`. */
function runSteps(game, n, drive = 0) {
  for (let i = 0; i < n; i += 1) game.stepFixed(STEP, drive);
}

/**
 * Stage the named shot on `game` (duck-typed: setWorld, stepFixed, selectTool,
 * setBanner, setTrial). Returns the caption shown in the shot banner.
 */
export function stageShot(game, name, seed) {
  const rng = mulberry32(seed);
  if (name === 'collapse') {
    const world = buildToppleTrial(rng);
    game.setWorld(world, 'trial', 'topple');
    // Hurl the wrecking ball at the tower: swing it back left, give it speed.
    const wrecker = world.bodies.find((b) => b.label === 'wrecker');
    if (wrecker) {
      wrecker.x = 300; wrecker.y = 200;
      wrecker.vx = 1000; wrecker.vy = 100;
    }
    runSteps(game, 110);
    game.selectTool('bomb');
    game.setBanner('TOPPLE THE TOWER — the wrecking ball just met the tower');
    return;
  }
  if (name === 'drive') {
    const world = buildBridgeTrial(rng);
    game.setWorld(world, 'trial', 'bridge');
    // A plank bridge already spans the pit; the rover is caught mid-air
    // above it, launched off the left slab toward the flag.
    spawnPlank(world, 640, FLOOR_Y - 6, 300, 'wood', 0.02);
    const rover = world.bodies.find((b) => b.label === 'rover');
    if (rover) {
      rover.x = 640; rover.y = FLOOR_Y - 130;
      rover.vx = 280; rover.vy = -300;
      rover.angle = 0.15;
    }
    const wheels = world.bodies.filter((b) => b.label === 'wheel');
    for (const w of wheels) { w.x += 640 - 150; w.y = FLOOR_Y - 80; w.vx = 280; w.vy = -300; }
    runSteps(game, 8, 1);
    game.selectTool('wheel');
    game.setBanner('BRIDGE THE GAP — the rover flies over the pit');
    return;
  }
  if (name === 'build') {
    const world = buildBridgeTrial(rng);
    game.setWorld(world, 'trial', 'bridge');
    // A half-finished bridge: the deck plank spans the pit, one more plank
    // is mid-drop above it, and a rope coil waits on the left slab.
    spawnPlank(world, 640, FLOOR_Y - 8, 300, 'wood', 0.02);
    spawnPlank(world, 640, FLOOR_Y - 170, 150, 'wood', 0.25);
    spawnRope(world, 480, FLOOR_Y - 30, 540, FLOOR_Y - 90, 5);
    runSteps(game, 25);
    game.selectTool('plank');
    game.setBanner('BUILD MODE — planks, rope and a rover waiting to cross');
    return;
  }
  // Default: 'yard' — the free-play yard, parts tumbling.
  const world = buildFreeYard(rng);
  game.setWorld(world, 'free', null);
  const balls = world.bodies.filter((b) => b.label === 'ball');
  if (balls[0]) { balls[0].vx = 240; balls[0].vy = -320; }
  runSteps(game, 150);
  game.selectTool('block');
  game.setBanner('TUMBLE YARD — build it, break it, drive it');
}

export const SHOT_NAMES = ['yard', 'collapse', 'drive', 'build'];
