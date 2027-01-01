

import type { Plant } from '../../nature/layout.ts';
import type { Copy } from '../../nature/realism/planting-beds.ts';
import { SIZE, type Kind } from '../../nature/realism/planting-grow.ts';
import { BROAD, WIDER } from '../../nature/realism/seams-plants-broad.ts';
import { Plant as Tuft, SCRUB } from '../infra/earthworks/shared.ts';
import { tuftSeat } from '../infra/earthworks/seams-plants-tufts.ts';
import type { Body, Draw } from '../infra/types.ts';
import { Grid, clamp, smooth } from '../util.ts';
import type { Creek } from './build.ts';
import type { Field } from './field.ts';
import type { Greenery } from './greenery.ts';
import { Walks } from './walks.ts';

interface Habit {
  knee: number; most: number;
  squat: number; lanky: number;
  foot: number;
  sink: number;
  shrub?: boolean;
}

const GRASS: Habit = { knee: 0.8, most: 1.1, squat: 0.8, lanky: 1.25, foot: 0.4, sink: 0.8 };
const REED: Habit = { knee: 0.7, most: 0.98, squat: 0.85, lanky: 1.3, foot: 0.4, sink: 0.8 };
const DRIFT: Habit = { knee: 0.9, most: 1.2, squat: 0.8, lanky: 1.25, foot: 0.75, sink: 0.7 };
const STAND: Habit = { ...DRIFT, foot: 0.6, sink: 0.55 };
const FLOWER: Habit = { knee: 1, most: 1.25, squat: 0.8, lanky: 1.25, foot: 0.7, sink: 0.7 };
const LEAF: Habit = { knee: 1, most: 1.25, squat: 0.8, lanky: 1.2, foot: 0.4, sink: 0.7 };
const SHRUB: Habit = { knee: 1, most: 1.45, squat: 0.8, lanky: 1.35, foot: 0.6, sink: 0.6, shrub: true };

const HABIT: Partial<Record<Kind, Habit>> = {
  fountain: GRASS, reed: REED,
  drift_marigold: DRIFT, drift_shasta: DRIFT, drift_cone: DRIFT, drift_annual: DRIFT, drift_salvia: DRIFT,
  marigold: FLOWER, shasta: FLOWER, cone: FLOWER, annual: FLOWER, salvia: FLOWER,
  hosta: LEAF, hosta_pale: LEAF, fern: LEAF,
  boxwood: SHRUB, yew: SHRUB, viburnum: SHRUB, privet: SHRUB, hydrangea: SHRUB,
};

export function ease(v: number, knee: number, most: number) {
  return v <= knee ? v : knee + (most - knee) * (1 - Math.exp((knee - v) / (most - knee)));
}

export interface Bed {
  ground(x: number, z: number, y: number): number;
  open(x: number, z: number, r: number): boolean;
  gap(x: number, z: number): number;
}

const RING = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);
const STEP = 1.3;

interface Foot { y: number; fall: number; rise: number; step: boolean; dx: number; dz: number }

function footAt(B: Bed, x: number, z: number, y: number, r: number): Foot {
  const y0 = B.ground(x, z, y), h = RING.map(([a, b]) => B.ground(x + a * r, z + b * r, y) - y0);
  let gx = 0, gz = 0, lo = 0, hi = 0, kink = 0;
  for (let i = 0; i < 8; i++) {
    gx += (h[i] * RING[i][0]) / 4; gz += (h[i] * RING[i][1]) / 4;
    lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]);
    if (i < 4) kink = Math.max(kink, Math.abs(h[i] + h[i + 4]));
  }
  const l = Math.hypot(gx, gz);
  return { y: y0, fall: -lo, rise: hi, step: (hi - lo > 0.3 && kink > 0.25) || l / r > STEP, dx: l > 1e-6 ? gx / l : 0, dz: l > 1e-6 ? gz / l : 0 };
}

export function sized(kind: Kind, wide: number, tall: number): [number, number] {
  const H = HABIT[kind];
  if (!H) return [wide, tall];
  const k = Math.sqrt(wide * tall), s = ease(k, H.knee, H.most), q = clamp(tall / wide, H.squat, H.lanky);
  const w = s / Math.sqrt(q);
  return [w, w * q];
}

interface Grown { c: Copy; H: Habit; r: number; rooted: boolean; i: number }

export function tendCopies(list: readonly Copy[], B: Bed): Copy[] {
  const all: Grown[] = [];
  const kept: (Copy | undefined)[] = new Array(list.length);
  for (let i = 0; i < list.length; i++) {
    const o = list[i], H = HABIT[o.kind];
    if (!H || o.sy <= 0 || o.sx <= 0 || o.sz <= 0) { kept[i] = o; continue; }
    const c = { ...o }, [W, T] = SIZE[c.kind], wide = Math.sqrt(c.sx * c.sz), y0 = B.ground(c.x, c.z, c.y), under = y0 - c.y;
    const rooted = under > -0.12 && under < 1.2;
    let tall = c.sy, sunk = Math.max(0, under);
    if (rooted && under > 0.25) {
      tall = Math.max(0.35 * c.sy, c.sy - (under - 0.12) / T); sunk = 0.12; c.y = y0 - sunk;
    }
    let [w, t] = sized(c.kind, wide, tall);
    if (rooted && !H.shrub && w > 0.6) {
      const low = 1 - 0.2 * (1 - smooth(0.5, 2.5, B.gap(c.x, c.z)));
      w *= low; t *= low;
    }
    const stretch = clamp(c.sz / c.sx, 0.8, 1.25), q = Math.sqrt(stretch), broad = rooted ? BROAD[c.kind] : undefined;
    let r = (W * w) / 2, habit = H;
    if (broad && wide > w * 1.15) {
      const k = Math.min(w * 1.1, (wide * 1.15) / WIDER);
      c.kind = broad; c.sx = c.sz = k; c.sy = t * 1.12; r = (W * WIDER * k) / 2; habit = STAND;
    } else { c.sx = w / q; c.sz = w * q; c.sy = t; }
    if (rooted && sunk > 0) c.y = y0 - Math.min(sunk, 0.03 + 0.08 * T * t);
    all.push({ c, H: habit, r, rooted, i });
  }

  const taken = new Grid<Grown>(2);
  const crowded = (x: number, y: number, z: number, r: number, k: number) => taken.some(x, z, r + 1.5, (o) => Math.abs(o.c.y - y) < 1 && Math.hypot(o.c.x - x, o.c.z - z) < (o.r + r) * k);
  for (const p of all.sort((a, b) => b.r * b.c.sy - a.r * a.c.sy)) {
    if (p.rooted && (crowded(p.c.x, p.c.y, p.c.z, p.r, p.H.shrub ? 0.5 : p.H === STAND ? 0.3 : 0.4) || !seat(p, B))) continue;
    taken.add(p, p.c.x, p.c.z);
    kept[p.i] = p.c;
  }
  return kept.filter((c): c is Copy => !!c);
}

function seat(p: Grown, B: Bed): boolean {
  const { c, H } = p, T = SIZE[c.kind][1], reach = () => Math.max(0.1, p.r * H.foot);
  let f = footAt(B, c.x, c.z, c.y, reach());
  const sunk = clamp(f.y - c.y, 0.02, 0.2);
  if (f.step) {
    if (!H.shrub && H !== LEAF) {
      let moved = false;
      for (const d of [0.25, 0.5]) {
        const x = c.x + f.dx * d, z = c.z + f.dz * d, g = footAt(B, x, z, c.y, reach());
        if (g.step || Math.abs(g.y - f.y) > 0.35 || !B.open(x, z, p.r * 0.6)) continue;
        c.x = x; c.z = z; f = g; moved = true;
        break;
      }
      if (!moved) {
        if (f.fall > 0.6) {
          const inner = footAt(B, c.x, c.z, c.y, Math.max(0.08, reach() * 0.5));
          if (inner.fall > 0.4) return false;
        }
        scale(p, 0.75);
        f = footAt(B, c.x, c.z, c.y, reach());
      }
    }
    if (f.step) { c.y = f.y - Math.max(sunk, 0.04); return true; }
  }
  const grade = f.fall / reach();
  if (H.foot > 0.5 && H !== STAND && grade > 0.6) {
    scale(p, 1 - 0.2 * smooth(0.6, 1.1, grade));
    f = footAt(B, c.x, c.z, c.y, reach());
  }
  const down = Math.min(f.fall * H.sink, 0.3 * T * c.sy);
  c.y = f.y - Math.max(sunk, down + 0.02);
  if (down > sunk) c.sy += ((down - sunk) * (H === STAND ? 0.9 : 0.6)) / T;
  return true;
}

function scale(p: Grown, k: number) { p.c.sx *= k; p.c.sy *= k; p.c.sz *= k; p.r *= k; }

export function tendPlants(list: Plant[], B: Bed) {
  for (const p of list) {
    if (p.kind === 'hedge' || p.kind === 'cover') continue;
    const r = clamp(p.sx * 0.2, 0.1, 0.35), f = footAt(B, p.x, p.z, p.y, r);
    if (f.step || p.y - f.y > 0.12 || f.y - p.y > 0.8) continue;
    p.y = Math.min(p.y, f.y - Math.min(0.25, f.fall * 0.8) - 0.02);
  }
}

export function bedOf(F: Field, built: readonly Creek[], bodies: readonly Body[]): Bed {
  const M = built[0].M, walks = new Walks();
  for (const c of built) if (c.walks.any) walks.join(c.walks);
  const solid = new Grid<Exclude<Body, { type: 'mesh' }>>(4);
  for (const b of bodies) {
    if (b.type === 'mesh') continue;
    const r = b.type === 'post' ? b.r : Math.hypot(b.w, b.d) / 2;
    solid.add(b, b.x - r, b.z - r, b.x + r, b.z + r);
  }
  const base = (x: number, z: number) => { const y = F.bed(x, z); return y === y ? y : M.t.at(x, z); };
  const owner = (x: number, z: number) => built.find((c) => x > c.bounds.minX - 30 && x < c.bounds.maxX + 30 && z > c.bounds.minZ - 30 && z < c.bounds.maxZ + 30) ?? built[0];
  return {
    ground(x, z, y) {
      const g = base(x, z);
      if (!walks.any) return g;
      const w = walks.at(x, z, g, y);
      return w === w && Math.abs(w - y) < Math.abs(g - y) ? w : g;
    },
    gap: (x, z) => built[0].wayGap(x, z, 3),
    open(x, z, r) {
      const g = base(x, z);
      if (built[0].onWay(x, z, r * 0.5 + 0.2) || M.F.inBuilding(x, z, r) || walks.near(x, z, r * 0.5, g + 0.1)) return false;
      if (solid.some(x, z, r, (b) => {
        if (b.y > g + 1 || b.y + b.h < g + 0.1) return false;
        const dx = x - b.x, dz = z - b.z;
        if (b.type === 'post') return Math.hypot(dx, dz) < b.r + r * 0.6;
        const cs = Math.cos(b.yaw), sn = Math.sin(b.yaw);
        return Math.abs(dx * cs - dz * sn) < b.w / 2 + r * 0.6 && Math.abs(dx * sn + dz * cs) < b.d / 2 + r * 0.6;
      })) return false;
      const q = F.patchAt(x, z);
      if (q || F.has(x, z)) {
        if (q?.spec.key && !/grass|dirt|mulch|soil/.test(q.spec.key)) return false;
        if (!q) { F.floor(x, z); if (F.key !== 'grass') return false; }
        return g > owner(x, z).water(x, z) + 0.1;
      }
      const zn = M.zones.at(x, z);
      return !(zn && (zn.water || zn.hard));
    },
  };
}

export function rootTufts(draw: Draw, B: Bed): Draw {
  return (o) => {
    let k: ReturnType<typeof o.own> | undefined, from = 0;
    draw({ ...o, own: (name) => { const m = o.own(name); if (name === SCRUB && !k) { k = m; from = m.n; } return m; } });
    if (!k) return;
    const P = k.pos;
    for (let i = from; i < k.n; i++) {
      if (k.col[i * 4] >= Tuft.Bramble) continue;
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], g = B.ground(x, z, y);
      if (y - g > 0.05 || g - y > 0.3) continue;
      const h = k.uv[i * 2 + 1], wide = (k.col[i * 4 + 1] / 255) * 2.4;
      const [foot, tall] = tuftSeat((u, v) => B.ground(u, v, y), x, g, z, h, wide, Math.max(0.04, g - y));
      if (foot > y - 0.01) continue;
      P[i * 3 + 1] = foot; k.uv[i * 2 + 1] = tall;
      k.col[i * 4 + 1] = Math.round((k.col[i * 4 + 1] * h) / tall);
    }
  };
}

export function tendCreek(G: Greenery, F: Field, built: readonly Creek[], bodies: readonly Body[], jobs: Iterable<{ part: string; draw: Draw }[]>) {
  if (!built.length) return;
  const B = bedOf(F, built, bodies);
  G.copies = tendCopies(G.copies, B);
  tendPlants(G.plants, B);
  for (const l of jobs) for (const j of l) if (j.part === 'creek') j.draw = rootTufts(j.draw, B);
}
