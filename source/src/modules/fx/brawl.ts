import type { V3 } from '../../core/physics.ts';
import type { MeleePuff as Puff } from '../player/api.ts';
import { C, type Effects, type RGB } from './effects.ts';
import { CHIP, HIT, MODE, TILE } from './pool.ts';
import type { Fx } from './system.ts';

const CHALK: RGB = [0.9, 0.88, 0.84], COOL: RGB = [0.4, 0.7, 1], WARM: RGB = [1, 0.62, 0.22];
const light = (fx: Effects) => 0.45 + fx.dark * 0.6;

const many = (fx: Effects, n: number) => Math.max(2, Math.round(n * (0.55 + 0.45 * Math.min(1.2, fx.density)) * fx.load));

function cloud(fx: Effects, at: V3, dx: number, dy: number, dz: number, n: number, speed: number, spread: number, size: number, alpha: number, c: RGB = CHALK) {
  const count = many(fx, n);
  fx.spawned.dust += count;
  for (let i = 0; i < count; i++) {
    const s = fx.puff(at.x + fx.sym(0.04), at.y + fx.sym(0.04), at.z + fx.sym(0.04), -1e4, c, alpha), v = speed * fx.r(0.6, 1.2);
    s.hit = HIT.none;
    s.vel(dx * v + fx.sym(spread), dy * v + fx.sym(spread), dz * v + fx.sym(spread)).size(size * 0.35, size * fx.r(0.8, 1.2));
    s.life = fx.r(0.28, 0.45); s.drag = 6; s.fadeIn = 0.04; s.fadeOut = 0.3; s.wind = 0; s.glow = 0.05;
    fx.soft.spawn(s);
  }
}

function streaks(fx: Effects, at: V3, side: V3, dx: number, dy: number, dz: number, n: number, speed: number, lean: number, c: RGB, life = 0.16) {
  const count = many(fx, n);
  for (let i = 0; i < count; i++) {
    const a = ((i + fx.r(0, 0.7)) / count) * Math.PI * 2, u = Math.cos(a), w = Math.sin(a), v = speed * fx.r(0.75, 1.15);
    const s = fx.s.reset().at(at.x + side.x * u * 0.12, at.y + w * 0.12, at.z + side.z * u * 0.12).color(c[0], c[1], c[2], 0.9).size(0.07, 0.04);
    s.vel((side.x * u + dx * lean) * v, (w + dy * lean) * v, (side.z * u + dz * lean) * v);
    s.mode = MODE.sheet; s.tile = TILE.streak; s.stretch = 4; s.life = life * fx.r(0.8, 1.2); s.drag = 6; s.glow = light(fx); s.fadeIn = 0; s.fadeOut = 0.4;
    fx.soft.spawn(s);
  }
}

function flash(fx: Effects, at: V3, c: RGB, size: number, life: number, a: number) {
  const s = fx.s.reset().at(at.x, at.y, at.z).color(c[0], c[1], c[2], a).size(size * 0.7, size);
  s.tile = TILE.flash; s.life = life; s.glow = 1.2; s.fadeIn = 0; s.fadeOut = 0.2; s.rot = fx.r(0, 6.28);
  fx.soft.spawn(s);
}

function ground(S: Fx, at: V3, dx: number, dz: number, k: number, wide: boolean) {
  const fx = S.fx, surf = S.indoors ? null : S.surface(at.x, at.z, undefined, at.y);
  if (surf?.kind === 'water') return;
  if (surf && S.wet > 0.4) { if (wide) fx.emit('splash', at, { count: 10, scale: 0.5, alpha: 0.7, stream: true, film: true, floor: at.y }); return; }
  const loose = surf ? surf.dust : 0, c: RGB = surf && loose > 0 ? surf.color : [C.concrete[0] * 0.75, C.concrete[1] * 0.68, C.concrete[2] * 0.58];
  const alpha = (loose >= 0.6 ? 0.5 : S.indoors ? 0.22 : 0.5) * (0.6 + 0.4 * k);
  const n = many(fx, wide ? 6 + k * 6 : 2 + k * 3);
  fx.spawned.dust += n;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + fx.r(0, 0.5), v = (wide ? 1.6 + k : 1.2 + k) * fx.r(0.7, 1.2);
    const s = fx.puff(at.x + fx.sym(wide ? 0.35 : 0.12), at.y + 0.1, at.z + fx.sym(wide ? 0.35 : 0.12), at.y + 0.08, c, alpha);
    if (wide) s.vel(Math.cos(a) * v + dx * 0.6, 0.25, Math.sin(a) * v + dz * 0.6).size(0.25, 0.8 + k * 0.4);
    else s.vel(dx * v + fx.sym(0.4), 0.35, dz * v + fx.sym(0.4)).size(0.14, 0.45 + k * 0.2);
    s.life = wide ? fx.r(0.7, 1.1) : fx.r(0.4, 0.6); s.drag = 3.5; s.fadeIn = 0.08; s.wind = 0.3;
    fx.soft.spawn(s);
  }
  if (surf?.bits && (wide || k > 0.5)) for (let i = many(fx, wide ? 8 : 3); i > 0; i--) {
    const p = fx.chip(at.x + fx.sym(0.25), at.y + 0.06, at.z + fx.sym(0.25), at.y, CHIP.chunk, surf.bits, fx.r(0.025, 0.04));
    p.vel(dx * 1.2 + fx.sym(1.2), fx.r(0.9, 1.8), dz * 1.2 + fx.sym(1.2));
    p.rest = 0.3; p.life = 1; p.hit = HIT.bounce;
    fx.chips.spawn(p);
  }
}

export function paint(S: Fx, kind: Puff, where: V3, dx: number, dy: number, dz: number, k: number) {
  const fx = S.fx, eye = S.ctx.camera.position;
  let at = where;
  const x = eye.x - at.x, y = eye.y - at.y, z = eye.z - at.z, n = Math.hypot(x, y, z) || 1, h = Math.hypot(x, z) || 1;
  const side = { x: z / h, y: 0, z: -x / h };
  if (kind !== 'scuff' && kind !== 'land') {
    const f = Math.min(0.25, n * 0.2) / n;
    at = { x: at.x + x * f, y: at.y + y * f, z: at.z + z * f };
  }
  switch (kind) {
    case 'hit':
      cloud(fx, at, dx, dy, dz, 2 + k * 3, 1.8 + k * 1.4, 1.3 + k * 0.8, 0.24 + k * 0.18, 0.3 + k * 0.12);
      if (k > 0.6) streaks(fx, at, side, dx, dy, dz, 4, 2.6, 0.6, CHALK, 0.14);
      return;
    case 'counter':
      cloud(fx, at, dx, dy, dz, 4, 2.8, 1.8, 0.34, 0.36);
      streaks(fx, at, side, dx, dy, dz, 6, 3, 0.5, WARM, 0.17);
      flash(fx, at, WARM, 0.36, 0.1, 0.8);
      return;
    case 'down':
      cloud(fx, at, dx, dy, dz, 6, 3.2, 2.6, 0.42, 0.4);
      streaks(fx, at, side, dx, dy, dz, 8, 3.6, 0.5, WARM, 0.2);
      flash(fx, at, WARM, 0.4 + k * 0.15, 0.12, 0.85);
      return;
    case 'block':
      streaks(fx, at, side, -dx, dy + 0.3, -dz, 5, 2.4, 0.6, COOL, 0.14);
      cloud(fx, at, -dx, 0.2, -dz, 2, 0.8, 1.6, 0.22, 0.25, COOL);
      return;
    case 'break':
      streaks(fx, at, side, 0, 0, 0, 12, 4.2, 0, WARM, 0.24);
      cloud(fx, at, dx, dy, dz, 5, 1.8, 3, 0.38, 0.34);
      return;
    case 'slip': {
      for (let i = many(fx, 5); i > 0; i--) {
        const s = fx.s.reset().at(at.x - dx * 0.35 + fx.sym(0.15), at.y + fx.sym(0.45), at.z - dz * 0.35 + fx.sym(0.15)).color(COOL[0], COOL[1], COOL[2], 0.6).size(0.06, 0.03);
        s.vel(dx * 3, 0, dz * 3);
        s.mode = MODE.sheet; s.tile = TILE.streak; s.stretch = 8; s.life = 0.24; s.drag = 2; s.glow = light(fx); s.fadeIn = 0.15;
        fx.soft.spawn(s);
      }
      return;
    }
    case 'scuff': return ground(S, at, dx, dz, k, false);
    case 'land': return ground(S, at, dx, dz, k, true);
    default: { const never: never = kind; void never; }
  }
}

export function fightFx(S: Fx) {
  const drawn = { at: -9 };
  S.ctx.events.on('melee:puff', (e) => {
    if (!e || !Number.isFinite(e.x + e.y + e.z + e.dirX + e.dirY + e.dirZ + e.strength)) return;
    if (e.kind !== 'scuff' && e.kind !== 'land' && e.kind !== 'slip') drawn.at = S.ctx.time;
    try { paint(S, e.kind, e, e.dirX, e.dirY, e.dirZ, e.strength); } catch (err) { console.warn('[fx] fight', err); }
  });
  return drawn;
}
