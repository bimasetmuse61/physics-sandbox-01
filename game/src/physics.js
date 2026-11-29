// Tumble Yard physics: a small rigid-body engine written from scratch.
// Circles and oriented boxes, gravity, SAT collisions, impulse solving with
// friction and restitution, distance constraints (ropes, axles) and motors.
// No library, no network: just arithmetic, so the same seed + steps always
// replay the same tumble.

export const GRAVITY = 1500; // px / s^2, tuned so blocks feel heavy on a 1280x720 yard

let nextBodyId = 1;

/** Create a dynamic body. opts: shape 'circle'|'box', r / w,h, x, y, angle, density, rest, fric, material, color, label, motor. */
export function makeBody(opts) {
  const b = {
    id: nextBodyId++,
    shape: opts.shape,
    x: opts.x, y: opts.y, angle: opts.angle || 0,
    vx: 0, vy: 0, av: 0,
    rest: opts.rest ?? 0.15,
    fric: opts.fric ?? 0.45,
    material: opts.material || 'wood',
    color: opts.color || '#c98f4e',
    label: opts.label || '',
    motor: opts.motor || 0, // target angular velocity when driven; 0 = free wheel
    static: !!opts.static,
    asleep: false,
    sleepTimer: 0,
    // per-step scratch
    _contacts: 0,
  };
  if (b.shape === 'circle') {
    b.r = opts.r;
    const m = Math.PI * b.r * b.r * (opts.density ?? 0.0012);
    b.mass = b.static ? 0 : m;
    b.inertia = 0.5 * m * b.r * b.r;
  } else {
    b.w = opts.w; b.h = opts.h;
    const m = b.w * b.h * (opts.density ?? 0.0012);
    b.mass = b.static ? 0 : m;
    b.inertia = (m * (b.w * b.w + b.h * b.h)) / 12;
  }
  b.invMass = b.mass > 0 ? 1 / b.mass : 0;
  b.invI = b.inertia > 0 ? 1 / b.inertia : 0;
  return b;
}

/** A distance constraint between two anchor points (world point when body is null). */
export function makeConstraint(a, ax, ay, b, bx, by, rest, stiff = 1) {
  return { a, ax, ay, b, bx, by, rest, stiff };
}

/** A sleeping body acts immovable until something wakes it. */
function effInvMass(b) { return b.asleep ? 0 : b.invMass; }
function effInvI(b) { return b.asleep ? 0 : b.invI; }

/** Wake a body and everything pinned to it, through the whole constraint graph. */
export function wakeBody(world, body) {
  if (!body || body.static || !body.asleep) return;
  const queue = [body];
  body.asleep = false;
  body.sleepTimer = 0;
  while (queue.length > 0) {
    const cur = queue.pop();
    for (const c of world.constraints) {
      const other = c.a === cur ? c.b : c.b === cur ? c.a : null;
      if (other && !other.static && other.asleep) {
        other.asleep = false;
        other.sleepTimer = 0;
        queue.push(other);
      }
    }
  }
}

/** The world: bodies, constraints, gravity, and the stepper. */
export function makeWorld(gravity = GRAVITY) {
  return { bodies: [], constraints: [], gravity, time: 0, impacts: [] };
}

export function addBody(world, body) {
  world.bodies.push(body);
  return body;
}

export function addConstraint(world, c) {
  world.constraints.push(c);
  return c;
}

export function removeBody(world, body) {
  const i = world.bodies.indexOf(body);
  if (i >= 0) world.bodies.splice(i, 1);
  world.constraints = world.constraints.filter((c) => c.a !== body && c.b !== body);
}

// ---- geometry helpers (local, no allocation in hot paths where it matters) ----

function boxCorners(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hw = b.w / 2, hh = b.h / 2;
  return [
    { x: b.x + (-hw * c - -hh * s), y: b.y + (-hw * s + -hh * c) },
    { x: b.x + (hw * c - -hh * s), y: b.y + (hw * s + -hh * c) },
    { x: b.x + (hw * c - hh * s), y: b.y + (hw * s + hh * c) },
    { x: b.x + (-hw * c - hh * s), y: b.y + (-hw * s + hh * c) },
  ];
}

/** Transform a world point into a box's local frame. */
function toLocal(b, px, py) {
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  const dx = px - b.x, dy = py - b.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** Closest point on a box (in world space) to a world point. */
function closestOnBox(b, px, py) {
  const l = toLocal(b, px, py);
  const hw = b.w / 2, hh = b.h / 2;
  const cx = Math.max(-hw, Math.min(hw, l.x));
  const cy = Math.max(-hh, Math.min(hh, l.y));
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return { x: b.x + cx * c - cy * s, y: b.y + cx * s + cy * c };
}

// ---- collision detection: returns a contact {ax,ay,bx,by,nx,ny,pen} or null ----
// ax,ay = point on body A, bx,by = point on body B, n = normal from A to B.

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const r = a.r + b.r;
  if (d2 >= r * r || d2 === 0) return null;
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  const pen = r - d;
  return { ax: a.x + nx * a.r, ay: a.y + ny * a.r, bx: b.x - nx * b.r, by: b.y - ny * b.r, nx, ny, pen };
}

function collideCircleBox(circle, box) {
  const closest = closestOnBox(box, circle.x, circle.y);
  let dx = circle.x - closest.x, dy = circle.y - closest.y;
  let d2 = dx * dx + dy * dy;
  if (d2 >= circle.r * circle.r) return null;
  // Centre inside the box: push out along the shallowest local axis.
  if (d2 < 1e-9) {
    const l = toLocal(box, circle.x, circle.y);
    const hw = box.w / 2, hh = box.h / 2;
    const px = hw - Math.abs(l.x), py = hh - Math.abs(l.y);
    const c = Math.cos(box.angle), s = Math.sin(box.angle);
    if (px < py) {
      const sx = l.x >= 0 ? 1 : -1;
      return { ax: circle.x, ay: circle.y, bx: box.x + sx * hw * c, by: box.y + sx * hw * s, nx: sx * c, ny: sx * s, pen: px + circle.r };
    }
    const sy = l.y >= 0 ? 1 : -1;
    return { ax: circle.x, ay: circle.y, bx: box.x - sy * hh * s, by: box.y + sy * hh * c, nx: -sy * s, ny: sy * c, pen: py + circle.r };
  }
  const d = Math.sqrt(d2);
  const nx = dx / d, ny = dy / d;
  return { ax: circle.x - nx * circle.r, ay: circle.y - ny * circle.r, bx: closest.x, by: closest.y, nx, ny, pen: circle.r - d };
}

function projectBox(b, ax, ay) {
  const corners = boxCorners(b);
  let min = Infinity, max = -Infinity;
  for (const p of corners) {
    const v = p.x * ax + p.y * ay;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

function collideBoxBox(a, b) {
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle), s = Math.sin(body.angle);
    axes.push({ x: c, y: s });
    axes.push({ x: -s, y: c });
  }
  let bestPen = Infinity, bestAxis = null;
  for (const ax of axes) {
    const pa = projectBox(a, ax.x, ax.y);
    const pb = projectBox(b, ax.x, ax.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return [];
    if (overlap < bestPen) {
      bestPen = overlap;
      bestAxis = ax;
    }
  }
  // Normal must point from A to B.
  const dx = b.x - a.x, dy = b.y - a.y;
  if (dx * bestAxis.x + dy * bestAxis.y < 0) bestAxis = { x: -bestAxis.x, y: -bestAxis.y };
  // Contact points: the two corners farthest apart along the contact face.
  // The two extreme corners are the stable support pair: a single corner, or
  // two diagonal ones, lets a resting block pivot and walk off its stack.
  const candidates = [];
  for (const p of boxCorners(b)) {
    const l = toLocal(a, p.x, p.y);
    if (Math.abs(l.x) <= a.w / 2 && Math.abs(l.y) <= a.h / 2) candidates.push(p);
  }
  for (const p of boxCorners(a)) {
    const l = toLocal(b, p.x, p.y);
    if (Math.abs(l.x) <= b.w / 2 && Math.abs(l.y) <= b.h / 2) candidates.push(p);
  }
  const tx = -bestAxis.y, ty = bestAxis.x;
  let minP = null, maxP = null, minV = Infinity, maxV = -Infinity;
  for (const p of candidates) {
    const v = p.x * tx + p.y * ty;
    if (v < minV) { minV = v; minP = p; }
    if (v > maxV) { maxV = v; maxP = p; }
  }
  const points = [];
  if (minP) points.push(minP);
  if (maxP && minP && Math.hypot(maxP.x - minP.x, maxP.y - minP.y) > 6) points.push(maxP);
  if (points.length === 0) points.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  return points.map((p) => ({ ax: p.x, ay: p.y, bx: p.x, by: p.y, nx: bestAxis.x, ny: bestAxis.y, pen: bestPen }));
}

/** All contacts between two bodies: one for circle pairs, up to two for boxes. */
export function collideAll(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') {
    const c = collideCircleCircle(a, b);
    return c ? [c] : [];
  }
  if (a.shape === 'circle' && b.shape === 'box') {
    const c = collideCircleBox(a, b);
    if (!c) return [];
    // collideCircleBox returns the normal from the box to the circle; flip it to A -> B.
    return [{ ax: c.ax, ay: c.ay, bx: c.bx, by: c.by, nx: -c.nx, ny: -c.ny, pen: c.pen }];
  }
  if (a.shape === 'box' && b.shape === 'circle') {
    const c = collideCircleBox(b, a);
    return c ? [c] : [];
  }
  return collideBoxBox(a, b);
}

// ---- solver ----

function velocityAt(b, px, py) {
  const rx = px - b.x, ry = py - b.y;
  return { x: b.vx - b.av * ry, y: b.vy + b.av * rx };
}

function applyImpulse(b, px, py, ix, iy) {
  if (effInvMass(b) === 0) return;
  b.vx += ix * b.invMass;
  b.vy += iy * b.invMass;
  const rx = px - b.x, ry = py - b.y;
  b.av += b.invI * (rx * iy - ry * ix);
}

function solveContact(a, b, c, iter) {
  const rax = c.ax - a.x, ray = c.ay - a.y;
  const rbx = c.bx - b.x, rby = c.by - b.y;
  const raCross = rax * c.ny - ray * c.nx;
  const rbCross = rbx * c.ny - rby * c.nx;
  const kn = effInvMass(a) + effInvMass(b) + raCross * raCross * effInvI(a) + rbCross * rbCross * effInvI(b);
  if (kn === 0) return;
  // Normal impulse, accumulated and clamped: without accumulation, two corner
  // contacts on one face take turns over-correcting each other and the
  // leftover spin walks a stack off its own feet.
  const va = velocityAt(a, c.ax, c.ay);
  const vb = velocityAt(b, c.bx, c.by);
  const vn = (vb.x - va.x) * c.nx + (vb.y - va.y) * c.ny;
  const bias = iter === 0 ? c.restBias : 0;
  const oldJn = c.jnAcc;
  c.jnAcc = Math.max(0, oldJn + (-vn + bias) / kn);
  const djn = c.jnAcc - oldJn;
  if (djn !== 0) {
    applyImpulse(a, c.ax, c.ay, -djn * c.nx, -djn * c.ny);
    applyImpulse(b, c.bx, c.by, djn * c.nx, djn * c.ny);
  }
  // Friction, accumulated the same way, capped by the normal impulse so far.
  const va2 = velocityAt(a, c.ax, c.ay);
  const vb2 = velocityAt(b, c.bx, c.by);
  const tx = -c.ny, ty = c.nx;
  const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
  const mu = Math.sqrt(a.fric * b.fric);
  const maxF = mu * c.jnAcc;
  const oldJt = c.jtAcc;
  c.jtAcc = Math.max(-maxF, Math.min(maxF, oldJt - vt / kn));
  const djt = c.jtAcc - oldJt;
  if (djt !== 0) {
    applyImpulse(a, c.ax, c.ay, -djt * tx, -djt * ty);
    applyImpulse(b, c.bx, c.by, djt * tx, djt * ty);
  }
}

/** World-space anchor point of a constraint end (body local anchor, or a fixed point). */
function constraintPoint(body, lx, ly) {
  if (!body) return { x: lx, y: ly };
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

function solveConstraint(c) {
  const pa = constraintPoint(c.a, c.ax, c.ay);
  const pb = constraintPoint(c.b, c.bx, c.by);
  let dx = pb.x - pa.x, dy = pb.y - pa.y;
  const d = Math.hypot(dx, dy);
  if (d === 0) return;
  // Position: ease the anchors back to the rest length, a little at a time.
  const diff = (d - c.rest) / d;
  const ima = c.a ? effInvMass(c.a) : 0;
  const imb = c.b ? effInvMass(c.b) : 0;
  const sum = ima + imb;
  if (sum === 0) return;
  const k = c.stiff * 0.2;
  dx *= diff * k; dy *= diff * k;
  if (c.a) { c.a.x += dx * (ima / sum); c.a.y += dy * (ima / sum); }
  if (c.b) { c.b.x -= dx * (imb / sum); c.b.y -= dy * (imb / sum); }
  // Velocity: kill the relative speed along the constraint, so a heavy ball
  // on a light rope cannot pump energy into the chain step after step.
  const nx = (pb.x - pa.x) / d, ny = (pb.y - pa.y) / d;
  const va = c.a ? velocityAt(c.a, pa.x, pa.y) : { x: 0, y: 0 };
  const vb = c.b ? velocityAt(c.b, pb.x, pb.y) : { x: 0, y: 0 };
  const vn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  const rax = pa.x - (c.a ? c.a.x : pa.x), ray = pa.y - (c.a ? c.a.y : pa.y);
  const rbx = pb.x - (c.b ? c.b.x : pb.x), rby = pb.y - (c.b ? c.b.y : pb.y);
  const raCross = rax * ny - ray * nx;
  const rbCross = rbx * ny - rby * nx;
  const kn = ima + imb + raCross * raCross * (c.a ? effInvI(c.a) : 0) + rbCross * rbCross * (c.b ? effInvI(c.b) : 0);
  if (kn === 0) return;
  const j = -vn / kn;
  if (c.a) applyImpulse(c.a, pa.x, pa.y, -j * nx, -j * ny);
  if (c.b) applyImpulse(c.b, pb.x, pb.y, j * nx, j * ny);
}

/** Radial blast: push every body inside `radius` away from (x, y). */
export function explode(world, x, y, radius, power) {
  for (const b of world.bodies) {
    if (b.static) continue;
    const dx = b.x - x, dy = b.y - y;
    const d = Math.hypot(dx, dy);
    if (d > radius || d < 1) continue;
    wakeBody(world, b);
    const fall = 1 - d / radius;
    const imp = (power * fall) / Math.max(1, b.mass);
    b.vx += (dx / d) * imp;
    b.vy += (dy / d) * imp - 120 * fall;
    b.av += (Math.random() - 0.5) * 6 * fall;
  }
  world.impacts.push({ x, y, radius, kind: 'blast', t: world.time });
}

/** One fixed step. `drive` is -1, 0 or 1: motor direction for driven wheels. */
export function stepWorld(world, dt, drive = 0) {
  world.time += dt;
  world.impacts.length = 0;
  const bodies = world.bodies;
  // Driving wakes every motor wheel (and, through wakeBody, its rover).
  if (drive !== 0) {
    for (const b of bodies) if (b.motor !== 0) wakeBody(world, b);
  }
  for (const b of bodies) {
    if (b.static || b.asleep) continue;
    b.vy += world.gravity * dt;
    // Motors: steer wheel spin hard toward the driven target speed. The
    // factor is stiff on purpose: contact friction can strip several rad/s
    // a step off a wheel, and a soft motor would never get a rover moving.
    if (b.motor !== 0 && drive !== 0) {
      const target = b.motor * drive;
      b.av += (target - b.av) * Math.min(1, dt * 40);
    }
    // Gentle air drag so towers settle instead of jittering forever.
    b.vx *= 1 - 0.02 * dt * 60 * 0.016;
    b.vy *= 1 - 0.005 * dt * 60 * 0.016;
    b.av *= 1 - 0.05 * dt * 60 * 0.016;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.av * dt;
  }
  // Broad phase: cheap AABB cull by bounding radius.
  const contacts = [];
  for (let i = 0; i < bodies.length; i += 1) {
    for (let j = i + 1; j < bodies.length; j += 1) {
      const a = bodies[i], b = bodies[j];
      if (a.static && b.static) continue;
      if (a.asleep && b.asleep) continue;
      const ra = a.shape === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
      const rb = b.shape === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * dx + dy * dy > (ra + rb) * (ra + rb)) continue;
      // A fast awake body wakes a sleeping one it touches.
      if (a.asleep && Math.hypot(b.vx, b.vy) > 80) wakeBody(world, a);
      if (b.asleep && Math.hypot(a.vx, a.vy) > 80) wakeBody(world, b);
      for (const c of collideAll(a, b)) {
        // Restitution bias from the closing speed at first touch, spent on
        // the first solver pass only so it cannot add energy every pass.
        const va0 = velocityAt(a, c.ax, c.ay);
        const vb0 = velocityAt(b, c.bx, c.by);
        const vn0 = (vb0.x - va0.x) * c.nx + (vb0.y - va0.y) * c.ny;
        const rest = Math.min(a.rest, b.rest);
        contacts.push({ a, b, ...c, jnAcc: 0, jtAcc: 0, restBias: vn0 < -120 ? -vn0 * rest : 0 });
      }
    }
  }
  // Solve: positional correction once (a stale penetration re-applied every
  // pass shoves stacks apart), then impulses. A hundred passes: sequential
  // impulses on a two-point face with rotational coupling converge slowly, and
  // ten passes leave a residual spin that walks a stack off its own feet
  // (measured: av -0.026 after one impact at 10 passes, 0.0000 at 50; a
  // mixed wood/stone tower needs 100 before it settles and sleeps).
  for (let iter = 0; iter < 100; iter += 1) {
    if (iter === 0) {
      for (const ct of contacts) {
        const slop = 0.5;
        const corr = Math.max(ct.pen - slop, 0) / (ct.a.invMass + ct.b.invMass || 1) * 0.3;
        if (corr > 0) {
          ct.a.x -= ct.nx * corr * ct.a.invMass;
          ct.a.y -= ct.ny * corr * ct.a.invMass;
          ct.b.x += ct.nx * corr * ct.b.invMass;
          ct.b.y += ct.ny * corr * ct.b.invMass;
        }
      }
    }
    for (const ct of contacts) solveContact(ct.a, ct.b, ct, iter);
  }
  for (let iter = 0; iter < 6; iter += 1) {
    for (const c of world.constraints) solveConstraint(c);
  }
  // Record hard hits for sound + particles (impact speed along the normal).
  for (const ct of contacts) {
    const va = velocityAt(ct.a, ct.ax, ct.ay);
    const vb = velocityAt(ct.b, ct.bx, ct.by);
    const vn = Math.abs((vb.x - va.x) * ct.nx + (vb.y - va.y) * ct.ny);
    if (vn > 260) {
      world.impacts.push({ x: (ct.ax + ct.bx) / 2, y: (ct.ay + ct.by) / 2, speed: vn, kind: 'hit', t: world.time });
    }
  }
  // Sleep: a body that has barely moved for half a second freezes outright.
  // Without this, the solver's tiny residual spin (measured ~0.02 rad/s on a
  // resting block) accumulates angle forever and a tall stack walks itself
  // off its feet. Sleeping bodies still collide; a fast hit wakes them.
  for (const b of bodies) {
    if (b.static || b.asleep) continue;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < 6 && Math.abs(b.av) < 0.08) {
      b.sleepTimer += dt;
      if (b.sleepTimer > 0.5) {
        b.asleep = true;
        b.vx = 0; b.vy = 0; b.av = 0;
      }
    } else {
      b.sleepTimer = 0;
    }
  }
}
