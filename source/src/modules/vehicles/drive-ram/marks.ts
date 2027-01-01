
import type { Car } from '../vehicle.ts';
import { CORNERS, type Blow } from '../wreck/api.ts';
import { slice as bendy } from '../wreck/bendy/index.ts';
import { faceOf, spanOf, type BusMarks, type Mark as BusMark } from '../wreck/bendy/marks.ts';
import type { Dent } from '../wreck/dents/book.ts';
import { isStiff, type Scuffs } from '../wreck/dents/heavy.ts';
import { slice as dents } from '../wreck/dents/index.ts';
import { fitOf, guess } from '../wreck/lamps/fit.ts';
import { slice as lamps } from '../wreck/lamps/index.ts';
import type { Lamps } from '../wreck/lamps/lamps.ts';
import { stageOf } from '../wreck/lamps/rules.ts';
import { STUFF } from '../wreck/paint/code.ts';
import { HeavyMarks } from '../wreck/paint/heavy-marks.ts';
import { KEPT, SLOT, type Stage, type Wreck } from '../wreck/state.ts';
import { hold, type RamBlow } from './tag.ts';
import { BENDY_LAMP, bendyDepth, clamp, covers, hardnessOf, LAMP, lampAgain, lampFor, scuffFor } from './rules.ts';

export interface Mark {
  b: RamBlow;
  trail: number;
  dent: (Dent & { y: number }) | null;
  bus: BusMark | null;
}

export class Rammed {
  marks: Mark[] = [];
  readonly wrote = new Float32Array(4).fill(-1);
}

export const rammedOf = (w: Wreck | null | undefined): Rammed | undefined => w?.own.ram;
export const isEnd = (b: { nx: number; nz: number }) => Math.abs(b.nz) >= Math.abs(b.nx);
export const along = (b: { x: number; z: number; nx: number; nz: number }) => (isEnd(b) ? b.x : b.z);

const nothing = (b: Blow): Blow => ({ ...b, amount: 0, cost: 0, by: undefined });
const CAR = { kind: 'sedan', spec: { l: 4.5, w: 1.8, h: 1.45, mass: 1500 } } as unknown as Car;

interface Dented { heavy: { S: Scuffs } | null }
function dented(w: Wreck, b: Blow): Scuffs | null {
  if (!w.own.dents) dents.blow!(w, nothing(b));
  return (w.own.dents as Dented).heavy?.S ?? null;
}
function painted(w: Wreck): HeavyMarks { return (w.own.paint ??= new HeavyMarks(w)); }
function lit(w: Wreck, b: Blow): Lamps | null {
  if (!w.own.lamps) lamps.blow!(w, nothing(b));
  return w.own.lamps ?? null;
}
function busOf(w: Wreck, b: Blow): BusMarks | null {
  if (!w.own.bendy) {
    if (!w.own.restoring && w.dents.any()) bendy.worn!(w, 1); else bendy.blow!(w, nothing(b));
  }
  return w.own.bendy ?? null;
}

const LIFT = 0.12;

function paint(w: Wreck, m: Mark) {
  const P = painted(w), b = m.b, end = isEnd(b);
  const { y, amount, by } = b;
  b.amount = 0.01; b.by = CAR; b.y = end ? Math.max(0.8, P.bandAt(b.z) + LIFT) : 0.6;
  P.immune = false;
  P.hit(w, b, STUFF.paint, b.ram);
  b.y = y; b.amount = amount; b.by = by;
  if (!end) {
    const half = b.spread * 0.8, k = hardnessOf(b.amount);
    const reach = Math.max(0.5, Math.abs(m.trail)), way = m.trail < 0 ? -1 : 1;
    P.rub(b.nx, b.z - way * half, b.z + way * (half + reach), way, 0.42 + 0.2 * k, STUFF.paint, b.ram, 0, false);
  }
}

function keep(w: Wreck, R: Rammed, m: Mark) {
  if (w.blows.length >= KEPT && R.marks.length) forget(w, R, R.marks[0]);
  w.keep(m.b);
  R.marks.push(m);
}

export function forget(w: Wreck, R: Rammed, m: Mark) {
  R.marks.splice(R.marks.indexOf(m), 1);
  const i = w.blows.indexOf(m.b);
  if (i >= 0) w.blows.splice(i, 1);
  const S = (w.own.dents as Dented | undefined)?.heavy?.S, B = w.own.bendy as BusMarks | undefined;
  const drop = <T>(list: T[] | undefined, q: T | null) => { const j = q && list ? list.indexOf(q) : -1; if (j >= 0) list!.splice(j, 1); };
  if (m.dent && owns(m, m.dent.amount)) drop(S?.list, m.dent);
  if (m.bus && owns(m, m.bus.amount)) drop(B?.list, m.bus);
  w.rev++;
}
const owns = (m: Mark, now: number) => Math.abs(now - drawn(m)) < 1e-4;
const dentFor = (b: Blow) => (isEnd(b) ? b.amount * 0.88 : b.amount);
const drawn = (m: Mark) => (m.bus ? bendyDepth(m.b.amount, isEnd(m.b)) : dentFor(m.b));

export function lay(w: Wreck, b: RamBlow, trail: number): Mark {
  hold(w.dents);
  const R: Rammed = (w.own.ram ??= new Rammed());
  const m: Mark = { b, trail, dent: null, bus: null };
  keep(w, R, m);
  if (w.car.trailer) {
    const B = busOf(w, b);
    if (B) {
      const face = faceOf(b.nx, b.nz), end = isEnd(b);
      let u = along(b);
      if (!end) { const [lo, hi] = spanOf(B.B, u); u = clamp(u, lo, hi); }
      const had = B.list.find((q) => q.face === face && Math.abs(q.u - u) < 0.6), amount = bendyDepth(b.amount, end);
      if (had) { had.amount = Math.max(had.amount, amount); if (!had.tint) had.tint = Math.max(1, b.ram); }
      else {
        m.bus = { face, u, spread: b.spread, amount, trail: end ? 0 : Math.max(0.6, Math.abs(trail)), tint: Math.max(1, b.ram) };
        B.list.push(m.bus);
      }
    }
  } else {
    const S = dented(w, b);
    if (S) {
      const had = S.list.find((q) => q.nx === b.nx && q.nz === b.nz && Math.abs(along(q) - along(b)) < 0.6);
      if (had) had.amount = Math.max(had.amount, dentFor(b));
      else S.list.push((m.dent = { x: b.x, z: b.z, y: b.y, nx: b.nx, nz: b.nz, spread: b.spread, amount: dentFor(b) }));
    }
    paint(w, m);
    lit(w, b);
  }
  w.packBlows();
  return m;
}

export function deepen(w: Wreck, m: Mark, amount: number, colour: number, trail: number) {
  const b = m.b, own = m.dent ?? m.bus, mine = !!own && owns(m, own.amount);
  b.amount = amount; b.ram = colour;
  if (Math.abs(trail) > Math.abs(m.trail)) m.trail = trail;
  if (own && mine) {
    own.amount = drawn(m);
    if (m.bus) { m.bus.tint = Math.max(1, colour); if (!isEnd(b)) m.bus.trail = Math.max(m.bus.trail, Math.abs(m.trail)); }
  }
  if (!w.car.trailer) paint(w, m);
  w.rev++; w.packBlows();
}

export function lampHit(v: Car, x: number, z: number, nx: number, nz: number, wide: number) {
  const s = v.spec, hw = s.w / 2, hl = s.l / 2, M = v.model;
  const fits = M?.head && M.tail ? fitOf(M) : [guess([s.w * 0.36, 0.9, -hl]), guess([s.w * 0.36, 0.9, hl])];
  let best = -1, cover = 0;
  const end = Math.abs(nz) >= Math.abs(nx);
  for (let i = 0; i < 4; i++) {
    const f = fits[i >> 1], side = i & 1 ? 1 : -1, fore = i < 2 ? -1 : 1;
    if (f.y0 > 1.7) continue;
    let c = 0;
    if (end) {
      if (fore === Math.sign(nz)) c = Math.min(covers((side * (f.x0 + f.x1)) / 2 - x, (f.x1 - f.x0) / 2, wide), 0.5 + 1.2 * Math.max(0, x * side));
    }
    else if (side === Math.sign(nx)) c = 0.8 * covers(Math.max(0, hl - fore * z - 0.3), 0.15, wide * 0.8) * (hw - f.x1 < 0.6 ? 1 : 0);
    if (c > cover) { cover = c; best = i; }
  }
  return { i: best, cover };
}

export function strikeLamp(w: Wreck, b: Blow, x: number, z: number, nx: number, nz: number, wide: number, k: number, stage: Stage) {
  const v = w.car, { i, cover } = lampHit(v, x, z, nx, nz, wide);
  if (i < 0) return;
  const L = v.trailer ? BENDY_LAMP : LAMP, was = w.lamps[i], now = lampAgain(was, lampFor(k, cover, L), L);
  if (now <= was) return;
  w.rev++;
  if (v.trailer) {
    const B = busOf(w, b);
    w.lamps[i] = now; B?.sync(w.lamps);
    if (was < L.dead && now >= L.dead && !w.own.restoring) stage.tell(v, `lamp:${CORNERS[i]}`, 'broken');
    return;
  }
  const l = lit(w, b);
  if (!l) return;
  w.lamps[i] = now;
  lamps.blow!(w, nothing(b));
  const s = stageOf(w.lamps[i]);
  if (s > stageOf(was)) l.broke?.(l, i, s);
}

export function finish(w: Wreck, R: Rammed) {
  const d = w.data, o0 = SLOT.blows * 4;
  if (w.car.trailer || !isStiff(d)) return;
  for (let i = 0; i < 4; i++) {
    const o = o0 + i * 4, a = d[o + 2];
    if (a <= 0 || a === R.wrote[i]) continue;
    R.wrote[i] = -1;
    for (let j = 0; j < R.marks.length; j++) {
      const m = R.marks[j], q = m.dent;
      if (!q || Math.fround(q.amount) !== a || !owns(m, q.amount)) continue;
      if (Math.abs((q.nz ? q.x - d[o] : q.z - d[o + 1])) > 0.01) continue;
      d[o + 2] = R.wrote[i] = scuffFor(m.b.amount);
      break;
    }
  }
}
