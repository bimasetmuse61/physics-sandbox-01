// Canvas rendering for Tumble Yard: sky, ground, materials with texture and
// weight, ropes, particles, impact flashes and the in-canvas HUD. Everything
// is drawn from the world state, so a screenshot is always a real frame.

import { YARD_W, YARD_H, FLOOR_Y } from './trials.js';
import { MATERIALS } from './parts.js';

const SKY_TOP = '#7ec8e3';
const SKY_BOTTOM = '#e8f6ff';

/** Draw the sky, sun, clouds and distant hills behind the yard. */
export function drawBackground(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, YARD_H);
  grad.addColorStop(0, SKY_TOP);
  grad.addColorStop(0.65, SKY_BOTTOM);
  grad.addColorStop(1, '#ffe9b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, YARD_W, YARD_H);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath(); ctx.arc(1120, 90, 44, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.25)';
  ctx.beginPath(); ctx.arc(1120, 90, 64, 0, Math.PI * 2); ctx.fill();
  // Drifting clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 4; i += 1) {
    const cx = ((i * 340 + time * 12) % (YARD_W + 240)) - 120;
    const cy = 70 + i * 46;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70, 22, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 44, cy + 8, 46, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#a8d08a';
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_Y);
  ctx.quadraticCurveTo(300, FLOOR_Y - 130, 640, FLOOR_Y);
  ctx.quadraticCurveTo(980, FLOOR_Y - 100, YARD_W, FLOOR_Y);
  ctx.closePath(); ctx.fill();
  // Ground.
  ctx.fillStyle = '#5d7a4a';
  ctx.fillRect(0, FLOOR_Y, YARD_W, YARD_H - FLOOR_Y);
  ctx.fillStyle = '#6f8f57';
  ctx.fillRect(0, FLOOR_Y, YARD_W, 10);
  // Grass tufts.
  ctx.strokeStyle = '#4a6339';
  ctx.lineWidth = 2;
  for (let x = 20; x < YARD_W; x += 46) {
    ctx.beginPath();
    ctx.moveTo(x, FLOOR_Y + 2);
    ctx.lineTo(x + 3, FLOOR_Y - 8);
    ctx.moveTo(x + 8, FLOOR_Y + 2);
    ctx.lineTo(x + 10, FLOOR_Y - 6);
    ctx.stroke();
  }
}

/** Wood grain: two darker lines along a box, following its angle. */
function woodGrain(ctx, b) {
  ctx.strokeStyle = 'rgba(90, 55, 15, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-b.w / 2 + 8, -b.h / 4);
  ctx.lineTo(b.w / 2 - 8, -b.h / 4);
  ctx.moveTo(-b.w / 2 + 8, b.h / 4);
  ctx.lineTo(b.w / 2 - 8, b.h / 4);
  ctx.stroke();
}

function drawBox(ctx, b) {
  const mat = MATERIALS[b.material] || MATERIALS.wood;
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.fillStyle = b.color;
  ctx.strokeStyle = mat.edge;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, 4);
  ctx.fill();
  ctx.stroke();
  if (b.material === 'wood') woodGrain(ctx, b);
  if (b.material === 'steel') {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-b.w / 2 + 4, -b.h / 2 + 4, b.w - 8, 5);
  }
  if (b.material === 'gold') {
    ctx.fillStyle = '#fff3b0';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 0, 1);
  }
  if (b.label === 'flag') {
    ctx.fillStyle = '#e05252';
    ctx.beginPath();
    ctx.moveTo(5, -60);
    ctx.lineTo(52, -42);
    ctx.lineTo(5, -24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawCircle(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  const mat = MATERIALS[b.material] || MATERIALS.wood;
  ctx.fillStyle = b.color;
  ctx.strokeStyle = mat.edge;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, b.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (b.label === 'wheel') {
    // Hub + spokes so spin is visible.
    ctx.fillStyle = '#3a3f45';
    ctx.beginPath(); ctx.arc(0, 0, b.r * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#dfe6ec';
    ctx.lineWidth = 3;
    ctx.rotate(b.angle);
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(b.r * 0.85, 0);
      ctx.stroke();
      ctx.rotate(Math.PI / 2);
    }
  } else if (b.label === 'wrecker') {
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath(); ctx.arc(-b.r * 0.3, -b.r * 0.3, b.r * 0.35, 0, Math.PI * 2); ctx.fill();
  } else if (b.label === 'rope') {
    ctx.fillStyle = '#5a6673';
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
  } else {
    // A shine dot so balls read as round.
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.arc(-b.r * 0.3, -b.r * 0.35, b.r * 0.3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** Draw every body, then the rope links as a chain line on top. */
export function drawWorld(ctx, world, time) {
  drawBackground(ctx, time);
  // Ropes: draw the constraint lines first so links sit on top.
  ctx.strokeStyle = '#4a3b28';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const c of world.constraints) {
    if (!c.a && !c.b) continue;
    const pa = c.a ? { x: c.a.x, y: c.a.y } : { x: c.ax, y: c.ay };
    const pb = c.b ? { x: c.b.x, y: c.b.y } : { x: c.bx, y: c.by };
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }
  for (const b of world.bodies) {
    if (b.label === 'wall') continue;
    if (b.shape === 'circle') drawCircle(ctx, b);
    else drawBox(ctx, b);
  }
}

/** Dust puffs and impact stars. Each particle: {x, y, vx, vy, life, max, size, color}. */
export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.max);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Ghost preview of the part about to be placed, following the mouse. */
export function drawGhost(ctx, tool, x, y, angle) {
  if (!tool || tool === 'grab' || tool === 'erase' || tool === 'bomb') return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.translate(x, y);
  ctx.rotate(angle || 0);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2b3a4a';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  if (tool === 'ball' || tool === 'wheel') {
    ctx.beginPath(); ctx.arc(0, 0, tool === 'wheel' ? 26 : 24, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  } else if (tool === 'plank') {
    ctx.beginPath(); ctx.roundRect(-75, -8, 150, 16, 4); ctx.fill(); ctx.stroke();
  } else if (tool === 'block') {
    ctx.beginPath(); ctx.roundRect(-32, -32, 64, 64, 4); ctx.fill(); ctx.stroke();
  } else if (tool === 'rope') {
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
