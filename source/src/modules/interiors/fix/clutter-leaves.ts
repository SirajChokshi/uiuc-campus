
import type { XZ } from '../../../core/data.ts';
import { leavesAt } from '../v2/doors-leaves.ts';
import type { Trim } from '../arch.ts';
import type { Item } from '../furnish.ts';
import { inPoly } from '../geom.ts';
import type { Buf, Mat, Mesher } from '../mesher.ts';
import { HALF, type Cut, type Plan, type Wall } from '../plan.ts';

const BOX = 72;

function cuts(it: Item, a: XZ, b: XZ, inset: number) {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  const loc = (p: XZ): XZ => { const x = p[0] - it.x, z = p[1] - it.z; return [x * c - z * s, x * s + z * c]; };
  const p = loc(a), q = loc(b), half = [it.w / 2 - inset, it.d / 2 - inset];
  let lo = 0, hi = 1;
  for (let k = 0; k < 2; k++) {
    if (half[k] <= 0) return false;
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-9) { if (Math.abs(p[k]) > half[k]) return false; continue; }
    const u = (-half[k] - p[k]) / d, v = (half[k] - p[k]) / d;
    lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v));
    if (lo >= hi) return false;
  }
  return true;
}

interface Drawn { buf: Buf; i: number; x: number; z: number; y: number; h: number }
const cell = (x: number, z: number) => Math.round(x * 4) * 100003 + Math.round(z * 4);

function drawn(M: Mesher) {
  const map = new Map<number, Drawn[]>();
  for (const m of ['wood', 'paint', 'metal', 'gloss'] as Mat[]) {
    const buf = M.bufs.get(m);
    if (!buf) continue;
    const P = buf.pos;
    for (let i = 0; i + BOX <= P.length; i += 12) {
      const top = P[i + 1], y = P[i + 13], h = top - y;
      const leaf = (m === 'wood' || m === 'paint') && Math.abs(y - 0.01) < 1e-6 && h > 1.2;
      const knob = m === 'metal' && Math.abs(y - 1) < 1e-6 && Math.abs(h - 0.03) < 1e-6;
      const pane = m === 'gloss' && Math.abs(y - 1.2) < 1e-6 && Math.abs(h - 0.7) < 1e-6;
      if ((!leaf && !knob && !pane) || Math.abs(P[i + 7] - top) > 1e-6) continue;
      const d = { buf, i, x: (P[i] + P[i + 6]) / 2, z: (P[i + 2] + P[i + 8]) / 2, y, h };
      const k = cell(d.x, d.z), l = map.get(k);
      if (l) l.push(d); else map.set(k, [d]);
      i += BOX - 12;
    }
  }
  return (p: XZ, y: number) => {
    for (const dx of [-0.13, 0.13]) for (const dz of [-0.13, 0.13]) {
      const f = map.get(cell(p[0] + dx, p[1] + dz))?.find((d) => Math.abs(d.y - y) < 1e-6 && Math.hypot(d.x - p[0], d.z - p[1]) < 0.01);
      if (f) return f;
    }
    return undefined;
  };
}

export interface Rehung { room: number; at: XZ; hit: Item; did: 'swap' | 'drop' | 'clear' }

export function clearLeaves(plan: Plan, M: Mesher, trim?: Trim, log?: Rehung[]) {
  if (plan.rooms.some((r) => r.kind === 'reserved')) return;
  const by = plan.rooms.map((): Item[] => []);
  for (const it of plan.items) if (it.h > 0.3 && it.y < 1.9 && !it.parts && (it.solid || it.seat || it.y > 0.3 || it.kind === 'lamp' || it.kind === 'sink' || it.kind === 'trash')) by[it.room]?.push(it);
  const kit = new Map<number, { it: Item; list: Item[] }[]>();
  for (const list of trim?.placed.values() ?? []) for (const it of list) if (it.y === 0.01 && it.h > 1.2) {
    const l = kit.get(it.room);
    if (l) l.push({ it, list }); else kit.set(it.room, [{ it, list }]);
  }
  let find: ReturnType<typeof drawn> | undefined;
  const gone = new Set<Item>();

  for (const d of plan.doors) {
    if (leavesAt(plan, d)) continue;
    const r = plan.rooms[d.a], w: Wall = d.wall, items = by[d.a];
    if (!r || !items?.length || d.kind === 'exit' || r.kind === 'stairs' || r.kind === 'elevator' || w.left < 0 || w.right < 0) continue;
    const near = items.filter((it) => !gone.has(it) && Math.hypot(it.x - d.at[0], it.z - d.at[1]) < d.w / 2 + 1.3 + Math.max(it.w, it.d) / 2);
    if (!near.length) continue;
    const mid = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, c: Cut | undefined = w.cuts.find((q) => Math.abs((q.t0 + q.t1) / 2 - mid) < 0.05);
    if (!c) continue;
    const cw = c.t1 - c.t0, n = cw > 1.9 ? 2 : 1, lw = Math.min((cw - 0.12) / n, 1.1), sg = r.i === w.left ? 1 : -1;
    const at = (t: number, o: number): XZ => [w.a[0] + w.dx * t - w.dz * sg * (HALF + o), w.a[1] + w.dz * t + w.dx * sg * (HALF + o)];
    const jamb = (j: number) => (j ? c.t1 - 0.04 : c.t0 + 0.04);
    const hits = (j: number, inset: number) => near.find((it) => cuts(it, at(jamb(j), 0.05), at(jamb(j), lw), inset));
    for (let i = 0; i < n; i++) {
      const hit = hits(i, 0.03);
      if (!hit) continue;
      const x = jamb(i), m = at(x, lw / 2);
      const k = kit.get(r.i)?.find(({ it }) => Math.hypot(it.x - m[0], it.z - m[1]) < 0.08);
      let boxes: Drawn[] = [];
      if (!k) {
        find ??= drawn(M);
        const leaf = find(m, 0.01);
        if (!leaf) continue;
        boxes = [leaf, find(at(x, lw - 0.1), 1), find(m, 1.2)].filter((b): b is Drawn => !!b);
      }
      const swap = n === 1 && inPoly(r.poly, ...at(jamb(1), lw)) && inPoly(r.poly, ...at(jamb(1), lw / 2)) && !hits(1, -0.05);
      if (!swap) {
        const all = near.filter((it) => cuts(it, at(x, 0.05), at(x, lw), 0.03));
        if (all.every((it) => !it.solid && (it.kind === 'trash' || it.kind === 'lamp'))) { for (const it of all) gone.add(it); log?.push({ room: r.i, at: m, hit, did: 'clear' }); continue; }
      }
      if (k) {
        if (swap) { const o = Math.min(0.06, k.it.d / 2), [px, pz] = at(jamb(1) - o, lw / 2); k.it.x = px; k.it.z = pz; }
        else k.list.splice(k.list.indexOf(k.it), 1);
      } else for (const { buf, i: s } of boxes) {
        const P = buf.pos, x0 = P[s], y0 = P[s + 1], z0 = P[s + 2], dt = jamb(1) - x;
        for (let v = s; v < s + BOX; v += 3) {
          if (swap) { P[v] += w.dx * dt; P[v + 2] += w.dz * dt; } else { P[v] = x0; P[v + 1] = y0; P[v + 2] = z0; }
        }
      }
      log?.push({ room: r.i, at: m, hit, did: swap ? 'swap' : 'drop' });
    }
  }
  if (gone.size) plan.items = plan.items.filter((it) => !gone.has(it));
}
