
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG } from '../catalog.ts';
import { itemRect as bounds, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { clamp, inPoly, inset, overlaps, type Rect } from '../geom.ts';
import type { Choice } from '../match.ts';
import { HALF, type Plan, type PRoom } from '../plan.ts';
import { ownerOf } from '../v2/claimed.ts';

type Box = Pick<Item, 'x' | 'z' | 'y' | 'yaw' | 'w' | 'h' | 'd'>;
type Piece = Item & { fix?: string };

const DEEP = 0.1;
const TUCK = 0.3;
const LOOSE = new Set(['lamp', 'trash', 'easel', 'sink', 'signboard']);
const BULKY = new Set(['dresser', 'plant', 'bookshelf', 'wardrobe', 'washer', 'cabinet', 'shelf', 'fridge', 'stove', 'fireplace', 'bed', 'twin_bed', 'nightstand', 'lockers', 'vending', 'cooler', 'crates', 'rack', 'pillar', 'column', 'tv', 'toilet', 'shower', 'bathtub', 'stall', 'armchair', 'sofa', 'bench', 'server_rack', 'stacks', 'gondola', 'machine', 'atm', 'statue', 'aquarium']);
const SKIP = new Set(['gym', 'stands', 'garage', 'stairs', 'elevator', 'reserved']);

export function overlap(a: Box, b: Box, pad = 0): number {
  if (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) < 0.12) return 0;
  const dx = b.x - a.x, dz = b.z - a.z, far = (a.w + a.d + b.w + b.d) / 2 + pad;
  if (Math.abs(dx) > far || Math.abs(dz) > far) return 0;
  const ac = Math.cos(a.yaw), as = Math.sin(a.yaw), bc = Math.cos(b.yaw), bs = Math.sin(b.yaw);
  const reach = (c: number, s: number, i: Box, ux: number, uz: number) => (Math.abs(c * ux - s * uz) * i.w + Math.abs(s * ux + c * uz) * i.d) / 2;
  let least = Infinity;
  for (let k = 0; k < 4; k++) {
    const c = k < 2 ? ac : bc, s = k < 2 ? as : bs, ux = k % 2 ? s : c, uz = k % 2 ? c : -s;
    const o = reach(ac, as, a, ux, uz) + reach(bc, bs, b, ux, uz) + pad - Math.abs(dx * ux + dz * uz);
    if (o <= 0) return 0;
    if (o < least) least = o;
  }
  return least;
}

const stands = (i: Piece) => i.y < 0.1 && i.h >= 0.25 && !i.parts;
const loose = (i: Piece) => stands(i) && !i.solid && !i.seat && !i.fix && (LOOSE.has(i.kind) || (i.kind === 'custom' && !!i.model && i.w * i.d < 0.8));
const chair = (i: Piece) => stands(i) && !i.solid && !!i.seat && (i.kind === 'chair' || i.kind === 'office_chair' || i.kind === 'stool');
const body = (i: Piece) => stands(i) && (i.solid || !!i.seat || loose(i));
const bulky = (i: Item) => i.solid && BULKY.has(i.kind);

export function clashes(a: Item, b: Item): boolean {
  if (!body(a) || !body(b)) return false;
  if (loose(a) || loose(b)) return overlap(a, b) > DEEP;
  if ((chair(a) && bulky(b)) || (chair(b) && bulky(a))) return overlap(a, b) > DEEP + 0.02;
  return false;
}

interface Face { o: XZ; u: XZ; n: XZ; len: number; cuts: { t0: number; t1: number; y0: number }[] }
function facesOf(r: PRoom): Face[] {
  return r.walls.map((w) => {
    const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : HALF, n: XZ = [-w.dz * sg, w.dx * sg];
    return { o: [w.a[0] + n[0] * off, w.a[1] + n[1] * off], u: [w.dx, w.dz], n, len: w.len, cuts: w.cuts };
  });
}
const along = (f: Face, x: number, z: number) => (x - f.o[0]) * f.u[0] + (z - f.o[1]) * f.u[1];
const out = (f: Face, x: number, z: number) => (x - f.o[0]) * f.n[0] + (z - f.o[1]) * f.n[1];

function backing(faces: Face[], it: Item) {
  const [fx, fz] = yawForward(it.yaw);
  return faces.find((f) => {
    const t = along(f, it.x, it.z), g = out(f, it.x, it.z) - it.d / 2;
    return f.n[0] * fx + f.n[1] * fz > 0.95 && t > 0 && t < f.len && g > -0.15 && g < 0.3;
  });
}

function inside(r: PRoom, b: Box) {
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw), hw = b.w / 2, hd = b.d / 2;
  for (const [p, q] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) if (!inPoly(r.poly, b.x + p * c + q * s, b.z - p * s + q * c)) return false;
  return true;
}

function joined(plan: Plan, added: number[]) {
  if (!added.length) return true;
  const g = plan.grid, W = g.w, m = Math.ceil(2.5 / g.cell);
  let i0 = W, i1 = 0, j0 = g.h, j1 = 0;
  for (const k of added) { const i = k % W, j = (k - i) / W; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
  const a0 = Math.max(0, i0 - m), a1 = Math.min(W - 1, i1 + m), b0 = Math.max(0, j0 - m), b1 = Math.min(g.h - 1, j1 + m), w = a1 - a0 + 1;
  const open = (k: number) => !!plan.reach[k] && !plan.block[k];
  const rim: number[] = [];
  for (let j = Math.max(b0, j0 - 1); j <= Math.min(b1, j1 + 1); j++) for (let i = Math.max(a0, i0 - 1); i <= Math.min(a1, i1 + 1); i++) if (open(j * W + i)) rim.push(j * W + i);
  if (!rim.length) return true;
  const seen = new Uint8Array(w * (b1 - b0 + 1)), at = (k: number) => (Math.floor(k / W) - b0) * w + (k % W) - a0, q = [rim[0]];
  seen[at(rim[0])] = 1;
  for (let h = 0; h < q.length; h++) for (const k of [q[h] - 1, q[h] + 1, q[h] - W, q[h] + W]) {
    const i = k % W, j = (k - i) / W;
    if (i < a0 || i > a1 || j < b0 || j > b1 || seen[at(k)] || !open(k)) continue;
    seen[at(k)] = 1; q.push(k);
  }
  return rim.every((k) => seen[at(k)]);
}

export function pullApart(plan: Plan, npcs: Npc[] = [], keep: XZ[] = [], chosen?: Map<string, Choice>) {
  if (plan.rooms.some((r) => r.kind === 'reserved')) return;
  const by = plan.rooms.map((): Item[] => []);
  for (const it of plan.items) if (it.h >= 0.25) by[it.room]?.push(it);
  const gone = new Set<Item>();
  const left: Rect[] = [];
  const busy = [...keep, ...plan.exits.map((e) => e.spot), ...plan.links.map((l) => l.spot)];

  by.forEach((items, i) => {
    const r = plan.rooms[i];
    if (items.length < 2 || ownerOf(plan, i) || SKIP.has(r.kind) || Array.isArray(r.src.furniture) || r.src.kind === 'stage') return;
    const movers = items.filter((it) => loose(it) || chair(it));
    if (!movers.length) return;
    const all = items.filter(body);
    const hits = (it: Item) => all.filter((o) => o !== it && !gone.has(o) && clashes(it, o));
    let faces: Face[] | undefined, zones: Rect[] | undefined;

    const free = (it: Item, b: Box, pad = 0.04) => {
      if (!inside(r, b)) return false;
      zones ??= r.doors.filter((d) => d.kind !== 'window').map((d) => approach(d, r.i, d.gap + 1.1));
      const box = bounds(b);
      if (zones.some((z) => overlaps(z, box))) return false;
      for (const p of busy) if (Math.hypot(p[0] - b.x, p[1] - b.z) < 0.9) return false;
      if (npcs.some((n) => n.role !== 'sit' && n.room === i && Math.hypot(n.x - b.x, n.z - b.z) < 0.6)) return false;
      return !items.some((o) => o !== it && !gone.has(o) && (body(o) || o.y >= 0.1) && overlap(b, o, pad) > 0);
    };

    const place = (it: Item, b: Box) => {
      if (it.solid) {
        const added: number[] = [];
        plan.grid.forRect(inset(bounds(b), -0.3), (k) => { if (!plan.block[k] && plan.cellRoom[k] >= 0 && !plan.lanes.has(k)) { plan.block[k] = 2; added.push(k); } });
        const ok = !added.includes(plan.grid.idx(r.spot[0], r.spot[1])) && !plan.starts().some((k) => added.includes(k)) && joined(plan, added);
        for (const k of added) plan.block[k] = 0;
        if (!ok) return false;
        for (const k of added) plan.block[k] = 2;
        left.push(inset(bounds(it), -0.3));
      }
      for (const n of npcs) if (n.role === 'sit' && n.x === it.x && n.z === it.z) { n.x = b.x; n.z = b.z; }
      it.x = b.x; it.z = b.z; it.yaw = b.yaw;
      return true;
    };

    const relocate = (it: Item) => {
      faces ??= facesOf(r);
      const c = it.model ? chosen?.get(it.model) : undefined;
      const fixed = it.kind === 'sink' || !!c?.lift || !!CATALOG[it.kind]?.flush;
      const back = backing(faces, it), open = !fixed && !['trash', 'lamp', 'plant'].includes(it.kind) && !back;
      const spots: { b: Box; cost: number }[] = [];
      const far = fixed ? 6 : 3;
      if (!open) {
        const gap = fixed ? 0.01 : back ? clamp(out(back, it.x, it.z) - it.d / 2, 0.02, 0.25) : 0.08;
        for (const f of faces) {
          if (f.len < it.w + 0.2 || Math.abs(out(f, it.x, it.z)) > far) continue;
          const t0 = along(f, it.x, it.z), yaw = yawFromDir(f.n[0], f.n[1]), o = gap + it.d / 2;
          for (let t = Math.max(it.w / 2 + 0.1, t0 - far); t <= Math.min(f.len - it.w / 2 - 0.1, t0 + far); t += 0.15) {
            if (f.cuts.some((q) => (q.y0 < 0.1 || fixed) && q.t0 < t + it.w / 2 + 0.1 && q.t1 > t - it.w / 2 - 0.1)) continue;
            const x = f.o[0] + f.u[0] * t + f.n[0] * o, z = f.o[1] + f.u[1] * t + f.n[1] * o, cost = Math.hypot(x - it.x, z - it.z);
            if (cost <= far) spots.push({ b: { ...it, x, z, yaw }, cost: cost + (it.kind === 'lamp' ? 0.5 : 0) });
          }
        }
        if (it.kind === 'lamp') for (const o of all) {
          if ((o.kind !== 'sofa' && o.kind !== 'armchair') || Math.hypot(o.x - it.x, o.z - it.z) > 4) continue;
          const c = Math.cos(o.yaw), s = Math.sin(o.yaw), v = o.d / 2 - it.d / 2 - 0.05;
          for (const k of [-1, 1]) {
            const u = k * (o.w / 2 + it.w / 2 + 0.08), x = o.x + u * c + v * s, z = o.z - u * s + v * c, cost = Math.hypot(x - it.x, z - it.z);
            if (cost <= far) spots.push({ b: { ...it, x, z }, cost });
          }
        }
      } else {
        for (let d = 0.15; d <= 1.5; d += 0.15) for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          spots.push({ b: { ...it, x: it.x + Math.cos(a) * d, z: it.z + Math.sin(a) * d }, cost: d });
        }
      }
      spots.sort((p, q) => p.cost - q.cost);
      let tries = 0;
      for (const { b } of spots) {
        if (!free(it, b)) continue;
        if (!open) {
          const [fx, fz] = yawForward(b.yaw), deep = fixed ? 0.5 : 1, front = { ...b, y: 0, h: 1.5, x: b.x + fx * (b.d / 2 + deep / 2), z: b.z + fz * (b.d / 2 + deep / 2), d: deep, w: b.w * 0.8 };
          if (all.some((o) => o !== it && !gone.has(o) && overlap(front, o) > 0) || (!fixed && !inside(r, front))) continue;
        }
        if (place(it, b)) return true;
        if (++tries > 3) break;
      }
      return false;
    };
    const drop = (it: Item) => {
      gone.add(it);
      if (it.solid) left.push(inset(bounds(it), -0.3));
      const k = npcs.findIndex((n) => n.role === 'sit' && n.x === it.x && n.z === it.z);
      if (k >= 0) npcs.splice(k, 1);
    };

    for (const it of movers) {
      if (!loose(it)) continue;
      const bad = hits(it);
      if (!bad.length) continue;
      if (bad.some((o) => it.kind === 'sink' && (o.kind === 'vanity' || o.kind === 'sink')) || !relocate(it)) drop(it);
    }

    for (const it of movers) {
      if (!chair(it)) continue;
      let bad = hits(it);
      if (!bad.length) continue;
      const [fx, fz] = yawForward(it.yaw), c = Math.cos(it.yaw), s = Math.sin(it.yaw);
      const hosts = all.filter((o) => o.solid && !bulky(o) && overlap(o, it, 0.5) > 0);
      const nudge = (steps: number[]) => {
        for (const d of steps) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0.7, 0.7], [-0.7, 0.7], [0, -1]]) {
          const b = { ...it, x: it.x + (c * u + fx * v) * d, z: it.z + (-s * u + fz * v) * d };
          if (!inside(r, b)) continue;
          if (all.some((o) => o !== it && !gone.has(o) && overlap(b, o) > (hosts.includes(o) ? Math.max(TUCK, overlap(it, o)) : 0.04))) continue;
          return place(it, b);
        }
        return false;
      };
      if (nudge([0.08, 0.16])) continue;
      for (const o of bad) if (o.kind === 'plant' && !relocate(o)) drop(o);
      bad = hits(it);
      if (bad.length && !nudge([0.24, 0.32])) drop(it);
    }
  });

  if (gone.size) plan.items = plan.items.filter((it) => !gone.has(it));
  if (left.length) {
    const freed = new Set<number>();
    for (const q of left) plan.grid.forRect(q, (k) => { if (plan.block[k] === 2) { plan.block[k] = 0; freed.add(k); } });
    for (const it of plan.items) if (it.solid) {
      const q = inset(bounds(it), -0.3);
      if (left.some((l) => overlaps(inset(l, -1), q))) plan.grid.forRect(q, (k) => { if (freed.has(k)) plan.block[k] = 2; });
    }
    plan.reach = plan.flood(plan.starts());
  }
}
