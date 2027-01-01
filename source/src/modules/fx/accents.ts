import type { V3 } from '../../core/physics.ts';
import type { FxAccent, FxAccentOpts } from './api.ts';
import { C, type Effects, type RGB } from './effects.ts';
import { CHIP, HIT, MODE, TILE } from './pool.ts';
import { rgbOf, type Fx } from './system.ts';

const WARM: RGB = [1, 0.62, 0.25];
const TAU = Math.PI * 2;
const fin = (v: number | undefined, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function accent(s: Fx, kind: FxAccent, at: V3, o: FxAccentOpts = {}) {
  if (!at || !Number.isFinite(at.x + at.y + at.z)) return;
  if (s.ctx.time > 0 && !s.near(at.x, at.z)) return;
  const k = fin(o.strength, 0.5, 0, 1), inside = s.indoors ? 0.65 : 1;
  const r = (d: number) => fin(o.radius, d * inside, 0.2, 12), h = fin(o.height, 1.9, 0.5, 8);
  const c = o.color === undefined ? WARM : rgbOf(o.color);
  const v = o.velocity, carry = { x: fin(v?.x, 0, -80, 80), z: fin(v?.z, 0, -80, 80) };
  const ground = kind === 'glint' ? at.y : Math.abs(at.y - s.ground(at.x, at.z, at.y)) < 0.6 && !s.indoors ? s.ground(at.x, at.z, at.y) : at.y;
  let dx = fin(o.dir?.x, 0, -1e3, 1e3), dz = fin(o.dir?.z, 0, -1e3, 1e3);
  const dl = Math.hypot(dx, dz);
  if (dl > 1e-4) { dx /= dl; dz /= dl; } else dx = dz = 0;

  switch (kind) {
    case 'glint': return glint(s.fx, at, c, k, r(0.7), carry);
    case 'pulse': return pulse(s.fx, at.x, ground, at.z, c, k, r(2.2));
    case 'rise': return rise(s.fx, at.x, ground, at.z, c, k, r(0.6), h, carry);
    case 'crown':
      pulse(s.fx, at.x, ground, at.z, c, Math.max(k, 0.6), r(0.65) * 3);
      return spiral(s.fx, at.x, ground, at.z, c, k, r(0.65), h * 1.3, carry);
    case 'scuff': return scuff(s, at.x, ground, at.z, k, dx, dz);
    default: { const never: never = kind; void never; }
  }
}

type Carry = { x: number; z: number };
const many = (fx: Effects, n: number) => Math.max(3, Math.round(n * (0.45 + 0.55 * Math.min(1.2, fx.density)) * fx.load));
const light = (fx: Effects) => 2 - fx.dark * 1;

function mote(fx: Effects, x: number, y: number, z: number, c: RGB, size: number, life: number, a: number) {
  const p = fx.s.reset().at(x, y, z).color(c[0], c[1], c[2], a).size(size, size * 0.4);
  p.tile = TILE.glow; p.life = life; p.glow = light(fx); p.fadeIn = 0.15; p.fadeOut = 0.45; p.drag = 3;
  return p;
}

function halo(fx: Effects, x: number, y: number, z: number, c: RGB, size: number, life: number, a: number, carry: Carry) {
  const p = mote(fx, x, y, z, c, size, life, a);
  p.size(size * 0.7, size * 1.15).vel(carry.x, 0, carry.z);
  p.drag = 0; p.fadeIn = 0.2; p.fadeOut = 0.25;
  fx.soft.spawn(p);
}

function glint(fx: Effects, at: V3, c: RGB, k: number, r: number, carry: Carry) {
  halo(fx, at.x, at.y, at.z, c, r * 1.8, 0.35, 0.35 + k * 0.2, carry);
  const n = many(fx, 10 + k * 10);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + fx.r(0, 0.5), u = fx.r(-0.4, 1), w = Math.sqrt(1 - u * u), sp = r * fx.r(2.2, 3.6);
    const p = mote(fx, at.x, at.y, at.z, c, r * fx.r(0.22, 0.34), fx.r(0.5, 0.8), 0.95);
    p.vel(carry.x + Math.cos(a) * w * sp, u * sp, carry.z + Math.sin(a) * w * sp);
    p.drag = Math.hypot(carry.x, carry.z) > 3 ? 1.5 : 3.5; p.gravity = -0.8;
    fx.soft.spawn(p);
  }
}

function wave(fx: Effects, x: number, y: number, z: number, c: RGB, r0: number, r1: number, life: number, a: number, delay = 0) {
  const p = fx.s.reset().at(x, y + 0.12, z).color(c[0], c[1], c[2], a * (1 - fx.dark * 0.45)).size(r0 * 2.5, r1 * 2.5);
  p.tile = TILE.ring; p.mode = MODE.flat; p.glow = light(fx); p.life = life; p.delay = delay; p.fadeIn = 0.15; p.fadeOut = 0.3; p.rot = fx.r(0, TAU);
  fx.soft.spawn(p);
}

function pulse(fx: Effects, x: number, y: number, z: number, c: RGB, k: number, r: number) {
  wave(fx, x, y, z, c, r * 0.25, r, 0.75 + k * 0.3, 0.65 + k * 0.3);
  if (k >= 0.6) wave(fx, x, y, z, c, r * 0.2, r * 0.75, 0.7, 0.3, 0.18);
}

function rise(fx: Effects, x: number, y: number, z: number, c: RGB, k: number, r: number, h: number, carry: Carry) {
  wave(fx, x, y, z, c, r * 0.8, r * 1.8, 0.8, 0.5);
  const n = many(fx, 10 + k * 10);
  for (let i = 0; i < n; i++) {
    const a = fx.r(0, TAU), d = r * fx.r(0.75, 1.15);
    const p = mote(fx, x + Math.cos(a) * d, y + fx.r(0.1, h * 0.5), z + Math.sin(a) * d, c, fx.r(0.13, 0.2), fx.r(0.8, 1.2), 0.95);
    p.vel(carry.x, fx.r(0.6, 1.2), carry.z); p.drag = 0; p.delay = fx.r(0, 0.35);
    fx.soft.spawn(p);
  }
}

function spiral(fx: Effects, x: number, y: number, z: number, c: RGB, k: number, r: number, h: number, carry: Carry) {
  const n = many(fx, 22 + k * 16), turn = fx.r(0, TAU), scale = 1 + (r - 0.65) * 0.3;
  for (let i = 0; i < n; i++) {
    const f = i / n, a = turn + f * TAU * 1.25 + (i % 2) * Math.PI, d = r * fx.r(0.92, 1.08);
    const lead = f * 0.6, size = fx.r(0.15, 0.21) * scale * (1.15 - f * 0.3);
    const p = mote(fx, x + Math.cos(a) * d + carry.x * lead, y + 0.15 + f * h * 0.75, z + Math.sin(a) * d + carry.z * lead, c, size, fx.r(0.7, 1), 1);
    p.vel(carry.x - Math.sin(a) * 0.35, fx.r(0.5, 0.8), carry.z + Math.cos(a) * 0.35); p.drag = 0; p.delay = lead;
    p.to(1, 0.85, 0.7);
    fx.soft.spawn(p);
  }
  halo(fx, x, y + h * 0.45, z, c, r * 3.2, 0.7, 0.16, carry);
}

function scuff(s: Fx, x: number, y: number, z: number, k: number, dx: number, dz: number) {
  const fx = s.fx, surf = s.surface(x, z, undefined, y);
  if (s.indoors || surf.kind === 'water' || Math.abs(y - s.ground(x, z, y)) > 1) return;
  if (s.wet > 0.4) {
    if (surf.kind === 'hard') fx.emit('splash', { x, y, z }, { count: Math.ceil(3 + k * 5), scale: 0.45, alpha: 0.7, stream: true, film: true, floor: y });
    return;
  }
  if (!surf.dust) return;
  const bits = surf.bits ?? C.dust, n = many(fx, 3 + k * 5);
  for (let i = 0; i < n; i++) {
    const sp = fx.r(1, 2.6) * (0.6 + k * 0.6);
    const p = fx.chip(x + fx.sym(0.15), y + 0.06, z + fx.sym(0.15), y, CHIP.chunk, bits, fx.r(0.025, 0.045));
    p.vel(dx * sp + fx.sym(0.7), fx.r(0.8, 1.8), dz * sp + fx.sym(0.7));
    p.rest = 0.4; p.life = 1.2; p.hit = HIT.bounce;
    fx.chips.spawn(p);
  }
  if (surf.dust > 0.6) fx.emit('dust', { x, y, z }, { count: Math.ceil(1 + k * 2), scale: 0.3, rgb: surf.color, alpha: 0.6, dir: { x: dx, y: 0.2, z: dz }, stream: true, floor: y });
}
