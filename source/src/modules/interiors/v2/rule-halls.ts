
import type { XZ } from '../../../core/data.ts';
import { familyOf } from '../arch.ts';
import { isFilled } from '../fix/cores-liftfront.ts';
import type { Item, Stair } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { isGrand } from '../gen/stairs.ts';
import { curated } from '../gen/wares.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { Cut, Door, Plan, PRoom } from '../plan.ts';
import { cutOf, leavesAt, onWall, swung } from './doors-leaves.ts';
import type { Floor, Pass } from './pass.ts';
import { mountFronts, type Make } from './rule-openings-swing.ts';
import { senseOf } from './sense-type.ts';

const OWNED = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const HOMES = /^(dorm|greek|apartments|mixed_use)$/, CAMPUS = /^(academic|research|school|library|arts|union)$/;
const OTHER = /tunnel|loading|dock|back ?stage|catwalk|bridge|skywalk|court ?yard|patio|terrace|outdoor|exterior|open.air|roof|porch|breezeway|alcove|nook|lobby|reception|waiting|desk|check.?out|check.?in|window|counter|welcome|exhibit|gallery|museum|glass|spiral|dome|historic|escalator|ramp|cage|bike|bicycle/i;

export interface Hung {
  into: number;
  room: number;
  stair: boolean; flip: boolean;
  spot?: XZ;
}
const floors = new WeakMap<Plan, Map<Door, Hung>>();
export const hallDoors = (p: Plan) => floors.get(p);

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const plainRoom = (p: Plan, r: PRoom) => !r.src.home && !r.src.unit && !r.src.tenant && !r.faces && !r.look?.set && !partOf(r) && !branded(r) && !curated(p, r) && !OTHER.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`);
const isStore = (r: PRoom) => r.kind === 'storage' || r.kind === 'mechanical';
const across = (p: Plan, d: Door, r: PRoom): PRoom | undefined => p.rooms[d.a === r.i ? d.b : d.a];

export const split = (w: number) => (w <= 1.25 ? w : w / 2);

function onFlight(s: Stair, [x, z]: XZ) {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), dx = x - s.o[0], dz = z - s.o[1], u = dx * c - dz * n, v = -(dx * n + dz * c);
  return u > -s.w / 2 - 0.05 && u < s.back + s.w / 2 + 0.05 && v > -0.05 && v < s.run + s.half + 0.05;
}
function onItem(it: Item, [x, z]: XZ) {
  const dx = x - it.x, dz = z - it.z, c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  return Math.abs(dx * c - dz * s) < it.w / 2 + 0.04 && Math.abs(dx * s + dz * c) < it.d / 2 + 0.04;
}

function clash(f: Pick<Floor, 'plan' | 'stairs'>, d: Door, c: Cut, i: number, flip: boolean) {
  const p = f.plan, w = d.wall, sg = i === w.left ? 1 : -1, a0 = c.t0 + 0.05, a1 = c.t1 - 0.05, full = a1 - a0, first = split(full);
  const near = p.items.filter((it) => it.room === i && it.y < 1.8 && it.h > 0.2 && far([it.x, it.z], d.at) < full + Math.max(it.w, it.d));
  const flights = f.stairs.filter((s) => far(s.o, d.at) < s.run + s.half + s.w + s.back + full);
  const parts = [[flip ? a1 : a0, flip ? -1 : 1, first]];
  if (first < full - 0.01) parts.push([flip ? a0 : a1, flip ? 1 : -1, full - first]);
  let s = 0;
  for (const [t, dir, len] of parts) for (const a of [0.5, 1, 1.5]) for (const k of [0.4, 0.7, 1]) {
    const q = onWall(w, t + dir * Math.cos(a) * len * k, sg * (0.03 + Math.sin(a) * len * k));
    if (p.roomAt(q[0], q[1]) !== i || flights.some((o) => onFlight(o, q))) s += 3;
    for (const it of near) if (onItem(it, q)) s += it.solid ? 2 : 1;
  }
  return s;
}

export function choose(f: Pick<Floor, 'b' | 'L' | 'use' | 'tenants' | 'generated' | 'plan' | 'stairs'>): Map<Door, Hung> {
  const p = f.plan, out = new Map<Door, Hung>();
  if (OWNED.has(f.b.id)) return out;
  const type = senseOf(f).type;
  if (!HOMES.test(type) && !CAMPUS.test(type)) return out;
  if (type === 'mixed_use' && p.floor.level <= 0) return out;
  const linkIn = (r: PRoom) => p.links.find((l) => l.room === r.i);
  for (const d of p.doors) {
    const w = d.wall;
    if (d.kind !== 'door' || d.b < 0 || d.gap || w.gap || w.left < 0 || w.right < 0 || swung.has(d)) continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (!A || !B || (A.kind === 'corridor') === (B.kind === 'corridor')) continue;
    const [hall, r] = A.kind === 'corridor' ? [A, B] : [B, A];
    if ((r.kind !== 'stairs' && !isStore(r)) || !r.reached || !hall.reached || !plainRoom(p, hall) || !plainRoom(p, r)) continue;
    const c = cutOf(d);
    if (!c || c.kind !== 'door' || isFilled(c) || c.y0 > 0.05 || c.t1 - c.t0 < 0.8 || c.t1 - c.t0 > 2.4 || c.y1 < 1.95 || c.y1 > 3.1) continue;
    if (leavesAt(p, d)?.length !== 0) continue;
    let link = linkIn(r);
    if (r.kind === 'stairs') {
      if (!link || link.kind !== 'stairs' || isGrand(r) || r.area > 60 || r.doors.some((o) => o.kind === 'open')) continue;
    } else {
      if (link || r.area > 120) continue;
      for (const o of r.doors) {
        const q = across(p, o, r), l = q?.kind === 'stairs' ? linkIn(q) : undefined;
        if (l?.kind === 'stairs' && !q!.doors.some((e) => across(p, e, q!)?.kind === 'corridor')) link = l;
      }
    }
    let best = { into: r.i, flip: false, cost: Infinity };
    for (const [into, bias] of [[r.i, 0], [hall.i, 2.5]]) for (const flip of [false, true]) {
      const cost = bias + (flip ? 0.1 : 0) + clash(f, d, c, into, flip);
      if (cost < best.cost) best = { into, flip, cost };
    }
    out.set(d, { into: best.into, room: r.i, stair: !!link, flip: best.flip, spot: link?.spot });
  }
  return out;
}

const STEEL = [0x7c858c, 0x8a8478, 0x5f6f7d], WOODS = [0x6e4a30, 0x7a5234, 0x64422c];
const T = 0.045, SIGN = 0x0f7b4f, WHITE = 0xf2f2ee;

export function makeFor(doors: Map<Door, Hung>, seed: number, old: boolean, low: boolean): Make {
  return {
    split: (_d, w) => split(w),
    flip: (d) => doors.get(d)!.flip,
    wants: (d, at) => { const s = doors.get(d)!.spot; return !!s && far(s, at) < 2; },
    draw(M, d, w, h, out, main) {
      const q = doors.get(d)!, hall = q.into === q.room ? out : -out;
      drawLeaf(M, q.stair, w, h, out, hall, main, old ? WOODS[seed % 3] : STEEL[seed % 3], old ? 'wood' : 'paint', low);
    },
  };
}

function drawLeaf(M: Mesher, stair: boolean, w: number, h: number, out: number, hall: number, main: boolean, col: number, m: Mat, low: boolean) {
  const y0 = 0.01, W = w, old = m === 'wood', handle = main || W > 0.65;
  const patch = (mat: Mat, c: number, x: number, y: number, pw: number, ph: number, lift = 0.004, faces = [1, -1]) => {
    for (const f of faces) M.quad(mat, c, [x - (f * pw) / 2, y, f * (T / 2 + lift)], [f * pw, 0, 0], [0, ph, 0]);
  };
  if (stair && W >= 0.6) {
    const pw = old ? W - 0.3 : 0.24, x0 = old ? 0.15 : W - 0.14 - pw, x1 = x0 + pw, b0 = old ? 1.2 : 1.15, b1 = Math.min(h - 0.16, old ? 2.2 : 1.95);
    M.box(m, col, x0 / 2, y0, 0, x0, h, T, 'b');
    M.box(m, col, (x1 + W) / 2, y0, 0, W - x1, h, T, 'b');
    M.box(m, col, (x0 + x1) / 2, y0, 0, pw, b0 - y0, T, 'b');
    M.box(m, col, (x0 + x1) / 2, b1, 0, pw, y0 + h - b1, T);
    patch('glass', 0xffffff, (x0 + x1) / 2, b0, pw, b1 - b0, -T / 2);
    if (!low) {
      const k = 0.03, fm: Mat = old ? 'wood' : 'metal', fc = old ? shade(col, 0.8) : 0x8c9094;
      for (const x of [x0 - k / 2, x1 + k / 2]) patch(fm, fc, x, b0 - k, k, b1 - b0 + 2 * k);
      for (const y of [b0 - k, b1]) patch(fm, fc, (x0 + x1) / 2, y, pw, k);
      if (old) M.box(m, col, W / 2, (b0 + b1) / 2, 0, pw, 0.035, T * 0.8);
    }
    if (main && !old) {
      const s = Math.min(0.26, x0 - 0.1), x = x0 / 2, y = 1.5, step = (s * 0.7) / 4;
      patch('paint', SIGN, x, y, s, s, 0.006, [hall]);
      for (let i = 0; i < 4; i++) patch('paint', WHITE, x + hall * (i - 1.5) * step, y + s * 0.2, step, step * (i + 1) * 0.85, 0.01, [hall]);
    }
  } else {
    M.box(m, col, W / 2, y0, 0, W, h, T, 'b');
    if (!old && !low && W > 0.5) {
      const lw = Math.min(0.4, W - 0.24);
      patch('paint', shade(col, 0.55), W / 2, 0.38, lw, 0.3);
      for (let i = 0; i < 5; i++) patch(m, shade(col, 0.9), W / 2, 0.4 + i * 0.056, lw - 0.04, 0.03, 0.008);
    }
    if (old && !low && W > 0.35) for (const [y, ph] of [[0.22, 0.7], [1.12, h - 1.28]]) {
      patch(m, shade(col, 0.85), W / 2, y, W - 0.26, ph); patch(m, col, W / 2, y + 0.03, W - 0.32, ph - 0.06, 0.008);
    }
  }
  patch('paint', 0x2c2e30, W - 0.008, y0, 0.016, h, 0.006);
  if (!old && !low) patch('metal', 0x9a9ea2, W / 2, 0.03, W - 0.06, 0.25);
  if (!handle) return;
  if (stair && !old) {
    M.box('metal', 0x6e7276, W - 0.12, 0.95, out * (T / 2 + 0.025), 0.14, 0.09, 0.05);
    M.box('metal', 0xa8acb0, (W - 0.1) / 2, 0.97, out * (T / 2 + 0.025), W - 0.28, 0.05, 0.05);
    M.box('metal', 0xc0c2c4, W - 0.09, 0.88, -out * (T / 2 + 0.025), 0.03, 0.3, 0.05);
    return;
  }
  M.box('metal', 0xb4b6b8, W - 0.08, 0.93, 0, 0.05, 0.2, T + 0.016);
  M.box('metal', 0xb4b6b8, W - 0.13, 1.01, 0, 0.14, 0.028, T + 0.11);
}

export const pass: Pass = {
  people(f) {
    for (const d of floors.get(f.plan)?.keys() ?? []) swung.delete(d);
    const doors = choose(f);
    for (const d of doors.keys()) swung.add(d);
    floors.set(f.plan, doors);
  },
  draw(f, stage) {
    const doors = floors.get(f.plan);
    if (!doors?.size || stage.o.part) return;
    const seed = hash(f.b.id ?? '');
    mountFronts(stage, new Map([...doors].map(([d, q]) => [d, q.into])), seed, makeFor(doors, seed, (f.plan.family ?? familyOf(f.b)) === 'historic', stage.low));
  },
};
