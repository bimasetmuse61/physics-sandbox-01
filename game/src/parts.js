// Part factories for Tumble Yard: every thing the player can spawn, and the
// pre-built contraptions (wrecking ball, rover, tower) the trials use.
// Materials carry weight, bounce and colour, so wood stacks, steel thuds and
// rubber grips — a player can feel which part to reach for.

import { makeBody, makeConstraint, addBody, addConstraint } from './physics.js';

export const MATERIALS = {
  wood:   { density: 0.0012, rest: 0.1,  fric: 0.5,  color: '#c98f4e', edge: '#8a5a28' },
  steel:  { density: 0.004,  rest: 0.05, fric: 0.35, color: '#8d9aa8', edge: '#5a6673' },
  rubber: { density: 0.0009, rest: 0.55, fric: 0.9,  color: '#e05252', edge: '#8f2f2f' },
  stone:  { density: 0.0028, rest: 0.02, fric: 0.6,  color: '#9a938a', edge: '#6b655e' },
  glass:  { density: 0.0008, rest: 0.3,  fric: 0.2,  color: '#9fd8e8', edge: '#5d93a8' },
  gold:   { density: 0.002,  rest: 0.2,  fric: 0.4,  color: '#f2c14e', edge: '#a67c1e' },
};

function bodyFromMaterial(shape, opts, material) {
  const m = MATERIALS[material] || MATERIALS.wood;
  return makeBody({
    ...opts, shape,
    density: m.density, rest: m.rest, fric: m.fric,
    color: opts.color || m.color, material,
  });
}

/** A wooden/steel/stone block the player drops. */
export function spawnBlock(world, x, y, w = 64, h = 64, material = 'wood', angle = 0) {
  const b = bodyFromMaterial('box', { x, y, w, h, angle }, material);
  b.label = 'block';
  return addBody(world, b);
}

/** A long thin plank — the bridge builder's best friend. */
export function spawnPlank(world, x, y, len = 150, material = 'wood', angle = 0) {
  const b = bodyFromMaterial('box', { x, y, w: len, h: 16, angle }, material);
  b.label = 'plank';
  return addBody(world, b);
}

/** A ball; rubber bounces, steel smashes. */
export function spawnBall(world, x, y, r = 24, material = 'rubber') {
  const b = bodyFromMaterial('circle', { x, y, r }, material);
  b.label = 'ball';
  return addBody(world, b);
}

/** A wheel with a hub; give it `motor` to make it drivable. */
export function spawnWheel(world, x, y, r = 26, motor = 0) {
  const b = bodyFromMaterial('circle', { x, y, r, motor }, 'rubber');
  b.label = 'wheel';
  b.fric = 1.0;
  return addBody(world, b);
}

/** A heavy wrecking ball on a rope, pinned to a sky anchor. */
export function spawnWreckingBall(world, anchorX, anchorY, ropeLen = 260, ballR = 34) {
  const links = 8;
  const seg = ropeLen / links;
  let prev = null;
  let prevX = anchorX, prevY = anchorY;
  for (let i = 0; i < links; i += 1) {
    const x = anchorX + 6, y = anchorY + seg * (i + 1);
    const link = bodyFromMaterial('circle', { x, y, r: 5, density: 0.004 }, 'steel');
    link.label = 'rope';
    addBody(world, link);
    if (prev) addConstraint(world, makeConstraint(prev, 0, 0, link, 0, 0, seg, 1));
    else addConstraint(world, makeConstraint(null, anchorX, anchorY, link, 0, 0, seg, 1));
    prev = link; prevX = x; prevY = y;
  }
  const ball = bodyFromMaterial('circle', { x: prevX + 10, y: prevY + ballR, r: ballR }, 'steel');
  ball.label = 'wrecker';
  addBody(world, ball);
  addConstraint(world, makeConstraint(prev, 0, 0, ball, 0, 0, seg + ballR - 4, 1));
  return ball;
}

/** A rope the player flings: pinned at (x0,y0), free end at (x1,y1). */
export function spawnRope(world, x0, y0, x1, y1, links = 8) {
  const dx = (x1 - x0) / links, dy = (y1 - y0) / links;
  const seg = Math.hypot(dx, dy) || 20;
  let prev = null;
  for (let i = 0; i < links; i += 1) {
    const link = bodyFromMaterial('circle', { x: x0 + dx * (i + 1), y: y0 + dy * (i + 1), r: 5, density: 0.003 }, 'steel');
    link.label = 'rope';
    addBody(world, link);
    if (prev) addConstraint(world, makeConstraint(prev, 0, 0, link, 0, 0, seg, 1));
    else addConstraint(world, makeConstraint(null, x0, y0, link, 0, 0, seg, 1));
    prev = link;
  }
  return prev;
}

/** A drivable rover: wooden chassis on two motor wheels. Returns {chassis, wheels}. */
export function spawnRover(world, x, y) {
  // `y` is the ground level: wheel centres sit one radius above it, the
  // chassis hangs just above the wheel tops so nothing overlaps at spawn,
  // and each axle pins a wheel centre to the chassis point above it.
  const wheelR = 26;
  const chassis = bodyFromMaterial('box', { x, y: y - wheelR - 41, w: 110, h: 30 }, 'wood');
  chassis.label = 'rover';
  chassis.color = '#4e8fc9';
  addBody(world, chassis);
  const wheels = [];
  for (const off of [-38, 38]) {
    const wheel = spawnWheel(world, x + off, y - wheelR, wheelR, 9);
    addBody(world, wheel);
    // Axle: pin the wheel centre to the chassis underside point above it.
    addConstraint(world, makeConstraint(chassis, off, 41, wheel, 0, 0, 0, 1));
    wheels.push(wheel);
  }
  return { chassis, wheels };
}

/** A stack of blocks: `rows` high, `cols` wide, centred at (cx, baseY). */
export function spawnTower(world, cx, baseY, rows = 5, cols = 3, material = 'wood') {
  const made = [];
  const w = 58, h = 40;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const x = cx + (c - (cols - 1) / 2) * (w + 3);
      const y = baseY - h / 2 - r * (h + 2);
      made.push(spawnBlock(world, x, y, w, h, r % 2 ? 'stone' : material));
    }
  }
  return made;
}

/** A crate pyramid, the classic knock-down target. */
export function spawnPyramid(world, cx, baseY, levels = 4) {
  const made = [];
  const s = 52;
  for (let level = 0; level < levels; level += 1) {
    const n = levels - level;
    for (let i = 0; i < n; i += 1) {
      const x = cx + (i - (n - 1) / 2) * (s + 3);
      const y = baseY - s / 2 - level * (s + 2);
      made.push(spawnBlock(world, x, y, s, s, level % 2 ? 'gold' : 'wood'));
    }
  }
  return made;
}

/** The yard floor and walls: static bodies that never move. */
export function buildBounds(world, width, height, floorY) {
  const floor = makeBody({ shape: 'box', x: width / 2, y: floorY + 30, w: width * 2, h: 60, static: true });
  floor.label = 'floor'; floor.color = '#5d7a4a'; floor.material = 'stone';
  addBody(world, floor);
  const left = makeBody({ shape: 'box', x: -30, y: height / 2, w: 60, h: height * 2, static: true });
  left.label = 'wall'; addBody(world, left);
  const right = makeBody({ shape: 'box', x: width + 30, y: height / 2, w: 60, h: height * 2, static: true });
  right.label = 'wall'; addBody(world, right);
  return floor;
}
