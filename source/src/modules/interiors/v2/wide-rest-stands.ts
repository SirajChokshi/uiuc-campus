import type { XZ } from '../../../core/data.ts';
import { galleriesOf } from '../fix/gyms-galleries.ts';
import type { Item, Npc } from '../furnish.ts';
import type { Wared } from '../gen/wares.ts';
import { clamp, inPoly, rCenter, rd, rw } from '../geom.ts';
import type { PRoom, Wall } from '../plan.ts';
import { dist, doomed, square } from './fill-floor.ts';
import type { Floor, Laid } from './pass.ts';
import { kept } from './stock-fill.ts';
import { Room, add, dot, pos, r2, turn } from './wide-rest-kit.ts';

interface Outlook { a: XZ; b: XZ; n: XZ; len: number }
function outlooks(f: Floor, r: PRoom): Outlook[] {
  const out: Outlook[] = [];
  const on = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
  for (const w of galleriesOf(f.plan)?.wells ?? []) for (const e of w.edges) if (e.room === r.i) out.push({ a: on(e.wall, e.t0), b: on(e.wall, e.t1), n: e.n, len: e.t1 - e.t0 });
  for (const w of r.walls) {
    const left = w.left === r.i, o = f.plan.rooms[left ? w.right : w.left];
    if (o?.kind !== 'gym' || o.area <= 150) continue;
    for (const c of w.cuts) if (c.kind === 'open' && c.t1 - c.t0 >= 4) out.push({ a: on(w, c.t0), b: on(w, c.t1), n: left ? [w.dz, -w.dx] : [-w.dz, w.dx], len: c.t1 - c.t0 });
  }
  return out;
}

export function stand(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  if (r.area < 20 || r.area > 800 || f.use === 'stadium' || kept(f) || Array.isArray(r.src.furniture) || r.src.space || (f.opts.density ?? 1) < 0.8) return undefined;
  const items = laid.items as Wared[], seats = items.filter((i) => i.kind === 'bleachers' || i.kind === 'seat_row');
  if (seats.reduce((s, i) => s + i.w * Math.max(i.d, 1), 0) > r.area * 0.2) return undefined;
  const views = outlooks(f, r), main = views.reduce<Outlook | undefined>((m, v) => (!m || v.len > m.len ? v : m), undefined);
  if (!main || main.len < 4) return undefined;
  const b = r.inner, c = rCenter(b), F = square(main.n);
  if (dot(F, main.n) < 0.95) return undefined;
  const L = F[0] ? rd(b) : rw(b), D = F[0] ? rw(b) : rd(b);
  if (D < 1.9 || L < 4) return undefined;
  const keep = items.filter((i) => !seats.includes(i));
  const R = new Room(f, r, keep, f.use === 'arena' ? 0x8a6444 : 0x2a4a7a);
  const ways: { p: XZ; k: number }[] = [
    ...r.doors.filter((d) => d.kind !== 'window').map((d) => ({ p: d.at, k: Math.min(d.w, 2.4) / 2 + 1.0 })),
    ...f.plan.exits.filter((e) => e.door.a === r.i).map((e) => ({ p: e.spot, k: 1.6 })),
    ...f.plan.links.filter((l) => l.room === r.i).flatMap((l) => [{ p: l.spot, k: 2 }, { p: l.at, k: 2.5 }]),
    ...f.stairs.filter((s) => s.link.room === r.i).map((s) => ({ p: s.o, k: s.run + s.half + 1 })),
    ...f.keep.filter((p) => inPoly(r.poly, p[0], p[1])).map((p) => ({ p, k: 1.2 })),
    ...keep.filter((i) => i.solid).map((i) => ({ p: pos(i), k: Math.max(i.w, i.d) / 2 + 0.8 })),
  ];
  const behind = r.doors.filter((d) => d.kind !== 'window').reduce((s, d) => s + dot([d.at[0] - c[0], d.at[1] - c[1]], F) * Math.min(d.w, 10), 0) < 0;
  const walk = D < 2.6 ? 1.15 : 1.4, rows = clamp(Math.floor((D - walk - 0.1) / 0.75), 1, 6), deep = rows * 0.75;
  const k = (behind ? 1 : -1) * (D / 2 - deep / 2 - 0.1);
  const h = r2(0.45 + Math.min(0.3, (r.h - 2.4) / Math.max(1, rows)) * (rows - 1));
  const spans = views.filter((v) => dot(v.n, F) > 0.95).map((v) => { const s = (p: XZ) => dot([p[0] - c[0], p[1] - c[1]], turn(F)); return [Math.min(s(v.a), s(v.b)) - 3, Math.max(s(v.a), s(v.b)) + 3]; });
  const free = (u: number) => {
    if (!spans.some(([u0, u1]) => u >= u0 && u <= u1)) return false;
    for (const o of [-deep / 2, 0, deep / 2]) {
      const p = add(c, F, k + o, u);
      if (!inPoly(r.poly, p[0], p[1]) || ways.some((w) => dist(w.p, p) < w.k)) return false;
    }
    return true;
  };
  const out: Item[] = [], npcs: Npc[] = [];
  const block = (u0: number, u1: number) => {
    const len = u1 - u0;
    if (len < 2.5) return;
    const n = Math.ceil(len / 9), w = (len - (n - 1) * 1.2) / n;
    for (let i = 0; i < n; i++) {
      const p = add(c, F, k, u0 + w / 2 + i * (w + 1.2));
      const wide = Math.floor(w * 10) / 10, front = add(p, F, (deep - 0.75) / 2), it = R.put(R.own('bleacher', [wide, 0.45, 0.75]), front, F, 0);
      it.solid = true; it.seat = true;
      out.push(it);
      if (rows > 1) { const up = R.put(R.own('bleacher', [wide, h, deep - 0.75], 'raised'), add(p, F, -0.375), F, 0); up.solid = true; out.push(up); }
      if (i % 2 === 0 && npcs.length < 3) { const q = add(front, F, -0.15, w * 0.2); npcs.push({ x: q[0], z: q[1], yaw: it.yaw, role: 'sit', room: r.i }); }
    }
  };
  let from: number | undefined;
  for (let u = -L / 2 + 0.3; u <= L / 2 - 0.3 + 0.01; u += 0.5) {
    const ok = free(u);
    if (ok && from === undefined) from = u;
    if (!ok && from !== undefined) { block(from, u - 0.5); from = undefined; }
  }
  if (from !== undefined) block(from, L / 2 - 0.3);
  if (out.reduce((s, i) => s + (i.seat ? i.w : 0), 0) < Math.min(L * 0.35, 12)) return undefined;
  const all = [...keep, ...out];
  if (doomed(f, r, all)) return undefined;
  return { items: all, npcs };
}
