import type { XZ } from '../../../core/data.ts';
import type { Finish } from '../looks/stage.ts';
import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';
import { Face, panelling, woody } from '../ornament.ts';
import { HALF, type PRoom, type Plan, type Wall } from '../plan.ts';
import { drawBand, type Band } from '../wall-finishes.ts';

interface End {
  lap: number;
  outer: number;
  bare: boolean;
  room: number;
}
export interface Corners {
  lap(w: Wall, p: XZ): number;
  from(w: Wall, sg: number): number;
  to(w: Wall, sg: number): number;
  ends: Map<Wall, [End | undefined, End | undefined]>;
}

const away = (w: Wall, p: XZ): XZ => (w.a === p ? [w.dx, w.dz] : [-w.dx, -w.dz]);
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];

export function corners(plan: Plan, openEnds: Set<XZ>): Corners {
  const ends = new Map<Wall, [End | undefined, End | undefined]>();
  const at = new Map<XZ, Wall[]>();
  for (const w of plan.walls) for (const p of [w.a, w.b]) if (openEnds.has(p)) (at.get(p) ?? at.set(p, []).get(p)!).push(w);
  const shut = (i: number) => i >= 0 && plan.rooms[i].kind === 'reserved';
  const inner = (w: Wall) => w.left >= 0 && w.right >= 0 && !shut(w.left) && !shut(w.right);
  const solidAt = (w: Wall, p: XZ) => !w.cuts.some((c) => c.y0 < 0.1 && (w.a === p ? c.t0 < 0.01 : c.t1 > w.len - 0.01));
  for (const [p, list] of at) {
    const solid = list.filter((w) => solidAt(w, p));
    for (const w of solid) {
      if (!inner(w)) continue;
      const u = away(w, p), rest = solid.filter((o) => o !== w);
      if (rest.some((o) => dot(u, away(o, p)) < -0.9)) continue;
      const look = plan.roomAt(p[0] - u[0] * 0.2, p[1] - u[1] * 0.2);
      const e: End = { lap: 0, outer: 0, bare: true, room: look >= 0 && !shut(look) ? look : w.left };
      if (rest.length === 1 && inner(rest[0])) {
        const v = away(rest[0], p), d = dot(u, v);
        if (Math.abs(d) < 0.1) {
          e.lap = HALF; e.bare = false;
          e.outer = -w.dz * v[0] + w.dx * v[1] > 0 ? -1 : 1;
        }
      } else if (rest.length && rest.some((o) => !inner(o))) continue;
      const pair = ends.get(w) ?? ends.set(w, [undefined, undefined]).get(w)!;
      pair[w.a === p ? 0 : 1] = e;
    }
  }
  const end = (w: Wall, i: number) => ends.get(w)?.[i];
  return {
    ends,
    lap: (w, p) => end(w, w.a === p ? 0 : 1)?.lap ?? 0,
    from: (w, sg) => { const e = end(w, 0); return !e ? HALF : e.outer === sg ? -e.lap : e.outer ? HALF : 0; },
    to: (w, sg) => { const e = end(w, 1); return w.len - (!e ? HALF : e.outer === sg ? -e.lap : e.outer ? HALF : 0); },
  };
}

export function capEnds(M: Mesher, plan: Plan, C: Corners, fin: Finish[], bandOf: (r: PRoom, f: Finish) => Band | undefined) {
  for (const [w, pair] of C.ends) pair.forEach((e, i) => {
    if (!e?.bare) return;
    const p = i ? w.b : w.a, u = away(w, p), n: XZ = [-u[0], -u[1]], r = plan.rooms[e.room], f = fin[e.room];
    const x = p[0] + n[0] * e.lap, z = p[1] + n[1] * e.lap;
    M.place(x, 0, z, Math.atan2(n[0], n[1]));
    const F = new Face(M, 0, 1), R = Math.min(r.h, Math.max(plan.rooms[w.left].h, plan.rooms[w.right].h)), band = bandOf(r, f), a = -HALF, b = HALF;
    if (band) drawBand(F, band, R, a, b, 0, R);
    else { F.flat(f.wall, f.wc, a, b, 0, 0.6, 0, 0.72, 1); F.flat(f.wall, f.wc, a, b, 0.6, R - 0.5, 0); F.flat(f.wall, f.wc, a, b, R - 0.5, R, 0, 1, 0.8); }
    F.bar(f.look.trim !== undefined && woody(f.trim) ? 'wood' : 'paint', f.trim, a, b, 0, f.look.trim !== undefined ? 0.16 : 0.11, 0.016);
    if (!band && f.wainscot && f.look.wainscot) panelling(F, a, b, f.wainscot);
    else if (!band && f.wainscot) {
      const m: Mat = (f.wainscot >> 16) - (f.wainscot & 255) > 40 ? 'wood' : 'paint';
      F.flat(m, f.wainscot, a, b, 0.1, 0.95, 0.004); F.bar(m, shade(f.wainscot, 1.1), a, b, 0.95, 0.04, 0.03);
    }
  });
  M.place();
}

const SINK = 0.003, WIDE = 0.12;
export function seams(plan: Plan) {
  const out: { w: Wall; t0: number; t1: number; top: boolean }[] = [];
  for (const w of plan.walls) {
    if (w.left < 0 || w.right < 0 || w.gap) continue;
    const A = plan.rooms[w.left], B = plan.rooms[w.right];
    if (A.kind === 'reserved' || B.kind === 'reserved') continue;
    for (const c of w.cuts) if (c.y0 < 0.1) out.push({ w, t0: c.t0, t1: c.t1, top: Math.abs(A.h - B.h) < 0.01 && c.y1 > A.h - 0.01 });
  }
  return out;
}

export function backSeams(M: Mesher, plan: Plan, fin: Finish[]) {
  M.place();
  const strip = (w: Wall, t0: number, t1: number, y: number, m: Mat, col: number, down: boolean, turned = false) => {
    const b = M.buf(m), c = rgb(col), base = b.n;
    for (const [t, o] of [[t0, WIDE], [t1, WIDE], [t1, -WIDE], [t0, -WIDE]]) {
      const x = w.a[0] + w.dx * t - w.dz * o, z = w.a[1] + w.dz * t + w.dx * o;
      M.vert(b, x, y, z, 0, down ? -1 : 1, 0, turned ? (x + z) * 0.7071 : x, turned ? (x - z) * 0.7071 : -z, c);
    }
    if (down) b.idx.push(base, base + 2, base + 1, base, base + 3, base + 2); else b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const { w, t0, t1, top } of seams(plan)) {
    const r = plan.rooms[plan.rooms[w.left].area >= plan.rooms[w.right].area ? w.left : w.right], f = fin[r.i];
    strip(w, t0, t1, -SINK, f.floor, f.fc, false, f.turned);
    if (top && f.ceil !== 'sky' && !r.src.space?.ceilingShape) strip(w, t0, t1, r.h + SINK, f.roof ?? (f.ceil === 'tile' ? 'ceiling_tile' : f.ceil === 'open' ? 'concrete' : 'wall_paint'), f.rc, true);
  }
}
