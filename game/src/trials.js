// Trials and demo scenes for Tumble Yard: the goals beyond free play, and the
// exact scenes the screenshot mode stages. Each builder takes a fresh world
// and a seeded rng, so a shot with seed 1 always shows the same yard.

import { makeWorld, makeBody, addBody } from './physics.js';
import { spawnBlock, spawnPlank, spawnBall, spawnWreckingBall, spawnRope, spawnRover, spawnTower, spawnPyramid, buildBounds } from './parts.js';

export const YARD_W = 1280;
export const YARD_H = 720;
export const FLOOR_Y = 640;

export const TRIALS = [
  {
    id: 'topple',
    name: 'Topple the Tower',
    hint: 'Swing the wrecking ball (drag it back, let go) and knock every block off the platform.',
    stars: 3,
  },
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    hint: 'Planks + rope across the pit, then drive the rover (A / D) to the flag. The bridge must hold!',
    stars: 3,
  },
  {
    id: 'basket',
    name: 'Basket Bonanza',
    hint: 'Drop balls into the golden basket. 5 in the basket wins — bounce them off the walls.',
    stars: 3,
  },
];

/** A fresh empty yard with floor and walls. */
export function freshYard() {
  const world = makeWorld();
  buildBounds(world, YARD_W, YARD_H, FLOOR_Y);
  return world;
}

/** Free-play yard: a tower, a pyramid, some balls and a rover, ready to smash. */
export function buildFreeYard(rng) {
  const world = freshYard();
  spawnTower(world, 420, FLOOR_Y, 5, 3, 'wood');
  spawnPyramid(world, 880, FLOOR_Y, 4);
  spawnBall(world, 200, 300, 26, 'rubber');
  spawnBall(world, 1080, 200, 20, 'steel');
  spawnPlank(world, 600, 280, 170, 'wood', 0.2);
  spawnPlank(world, 740, 220, 150, 'wood', -0.15);
  spawnRover(world, 150, FLOOR_Y);
  return world;
}

/** Trial 1: wrecking ball vs. a tower on a platform. */
export function buildToppleTrial(rng) {
  const world = freshYard();
  spawnBlock(world, 820, FLOOR_Y - 20, 560, 40, 'stone');
  spawnTower(world, 820, FLOOR_Y - 40, 5, 3, 'wood');
  spawnBlock(world, 820, FLOOR_Y - 40 - 5 * 42 - 20, 90, 40, 'gold');
  spawnWreckingBall(world, 560, 90, 300, 36);
  spawnBall(world, 150, 500, 22, 'rubber');
  return world;
}

function floorSlab(world, x, w) {
  const s = makeBody({ shape: 'box', x, y: FLOOR_Y + 30, w, h: 60, static: true });
  s.label = 'floor'; s.color = '#5d7a4a'; s.material = 'stone';
  addBody(world, s);
  return s;
}

function sideWall(world, x) {
  const w = makeBody({ shape: 'box', x, y: YARD_H / 2, w: 60, h: YARD_H * 2, static: true });
  w.label = 'wall';
  addBody(world, w);
  return w;
}

/** Trial 2: a pit in the floor, rover on the left, flag on the right. */
export function buildBridgeTrial(rng) {
  const world = makeWorld();
  floorSlab(world, 255, 510);
  floorSlab(world, 1025, 510);
  sideWall(world, -30);
  sideWall(world, YARD_W + 30);
  // Starter planks lying by the pit, a rope coil, the rover, and the flag post.
  spawnPlank(world, 300, FLOOR_Y - 8, 150, 'wood', 0);
  spawnPlank(world, 330, FLOOR_Y - 24, 150, 'wood', 0.1);
  spawnPlank(world, 300, FLOOR_Y - 40, 150, 'wood', -0.08);
  spawnRope(world, 520, FLOOR_Y - 60, 560, FLOOR_Y - 10, 6);
  spawnRover(world, 150, FLOOR_Y);
  const flag = makeBody({ shape: 'box', x: 1150, y: FLOOR_Y - 60, w: 10, h: 120, static: true });
  flag.label = 'flag'; flag.color = '#f2c14e';
  addBody(world, flag);
  return world;
}

/** Trial 3: a golden basket on a pedestal, balls waiting above. */
export function buildBasketTrial(rng) {
  const world = freshYard();
  const basketX = 880;
  const base = makeBody({ shape: 'box', x: basketX, y: FLOOR_Y - 30, w: 30, h: 60, static: true });
  base.label = 'pedestal'; base.color = '#6b655e'; addBody(world, base);
  const lipL = makeBody({ shape: 'box', x: basketX - 70, y: FLOOR_Y - 90, w: 16, h: 80, static: true });
  const lipR = makeBody({ shape: 'box', x: basketX + 70, y: FLOOR_Y - 90, w: 16, h: 80, static: true });
  lipL.label = 'basket'; lipR.label = 'basket';
  lipL.color = '#f2c14e'; lipR.color = '#f2c14e';
  addBody(world, lipL); addBody(world, lipR);
  const basketFloor = makeBody({ shape: 'box', x: basketX, y: FLOOR_Y - 58, w: 156, h: 12, static: true });
  basketFloor.label = 'basket'; basketFloor.color = '#f2c14e'; addBody(world, basketFloor);
  // A shelf of balls on the left, a ramp to roll them down.
  const ramp = makeBody({ shape: 'box', x: 300, y: 480, w: 320, h: 18, angle: 0.35, static: true });
  ramp.label = 'ramp'; ramp.color = '#8d9aa8'; addBody(world, ramp);
  for (let i = 0; i < 6; i += 1) spawnBall(world, 180 + i * 46, 300 - i * 8, 22, i % 2 ? 'rubber' : 'steel');
  spawnPlank(world, 620, 420, 170, 'wood', 0.3);
  return world;
}

/** Pick a trial builder by id. */
export function buildTrial(id, rng) {
  if (id === 'bridge') return buildBridgeTrial(rng);
  if (id === 'basket') return buildBasketTrial(rng);
  return buildToppleTrial(rng);
}
