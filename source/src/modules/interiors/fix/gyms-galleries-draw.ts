import type { Polygon, XZ } from '../../../core/data.ts';
import type { BuildOpts } from '../build.ts';
import { furnish, type Item } from '../furnish.ts';
import { area, clamp, inPoly, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { Fixture, LitRoom } from '../lightmap.ts';
import type { Finish } from '../looks/stage.ts';
import { Mesher, shade, type Mat } from '../mesher.ts';
import { model } from '../models.ts';
import { trusses } from '../ornament.ts';
import { Plan, type PRoom } from '../plan.ts';
export { isEdge } from './gyms-galleries.ts';
import { galleriesOf, type Deck, type Well } from './gyms-galleries.ts';

interface Kit {
  o: BuildOpts; M: Mesher; fin: Finish[]; low: boolean;
  cap: (M: Mesher, m: Mat, col: number, p: Polygon, y: number, down?: boolean) => void;
  finish: (r: PRoom) => Finish;
}

const SLAB = 0.4, RAIL = 1.05, STEEL = 0x2c3036;

function frame(M: Mesher, a: XZ, dx: number, dz: number, n: XZ, len: number, y = 0): [number, number] {
  const same = -dz * n[0] + dx * n[1] > 0;
  M.place(a[0], y, a[1], same ? Math.atan2(-dz, dx) : Math.atan2(dz, -dx));
  return same ? [0, len] : [-len, 0];
}

function railing(M: Mesher, x0: number, x1: number, y: number, z: number, c: number, low: boolean) {
  const len = x1 - x0;
  if (len < 0.2) return;
  const mid = (x0 + x1) / 2;
  M.box('metal', c, mid, y + RAIL - 0.06, z, len, 0.06, 0.08);
  M.box('metal', c, mid, y + 0.1, z, len, 0.04, 0.04);
  for (const h of low ? [0.55] : [0.4, 0.7]) M.box('metal', shade(c, 1.3), mid, y + h, z, len, 0.025, 0.025);
  const n = Math.max(1, Math.round(len / 1.6));
  for (let i = 0; i <= n; i++) M.box('metal', c, x0 + 0.03 + ((len - 0.06) * i) / n, y, z, 0.05, RAIL - 0.06, 0.05, 'tb');
  if (!low) for (let x = x0 + 0.4; x < x1 - 0.2; x += 0.4) M.box('metal', shade(c, 1.3), x, y + 0.14, z, 0.02, RAIL - 0.2, 0.02, 'tb');
}

function deck(K: Kit, d: Deck) {
  const { M, low } = K, [x0, x1] = frame(M, d.a, d.dx, d.dz, d.n, d.len), mid = (x0 + x1) / 2, flipped = x1 === 0;
  const [ta, tb] = flipped ? [d.trim[1], d.trim[0]] : d.trim, [ea, eb] = flipped ? [d.ends[1], d.ends[0]] : d.ends;
  M.box('concrete', d.body, mid, d.y - SLAB, d.depth / 2, d.len, SLAB, d.depth);
  M.box('paint', d.seats ? 0x8e8c88 : 0x8a3b30, mid, d.y, d.depth / 2, d.len, 0.01, d.depth - 0.02, 'b');
  M.box('paint', 0x1f3a68, mid, d.y - SLAB + 0.12, d.depth + 0.005, d.len, 0.14, 0.012);
  railing(M, x0 + ta, x1 - tb, d.y, d.depth - 0.06, d.rail, low);
  if (d.seats && d.depth >= 2.4) {
    const rows = Math.min(3, Math.floor((d.depth - 1) / 0.8));
    for (let i = 0; i < rows; i++) {
      const h = 0.4 + i * 0.35, z = d.depth - 1.2 - i * 0.8, len = d.len - ta - tb - 1;
      if (len > 2) M.box('wood', 0xb08a5e, x0 + ta + 0.5 + len / 2, d.y, z, len, h, 0.8, 'b');
    }
  }
  const n = Math.max(1, Math.round(d.len / 6));
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) / n) * d.len;
    M.box('paint', shade(d.body, 0.9), x, d.y - SLAB - 0.2, d.depth / 2, 0.25, 0.2, d.depth - 0.1, 't');
    if (!low) M.rod('metal', STEEL, [x, d.y - SLAB - 0.75, 0.05], [x, d.y - SLAB - 0.15, d.depth * 0.7], 0.1);
    M.quad('glow', 0xfff0d8, [x - 0.5, d.y - SLAB - 0.01, d.depth * 0.6 - 0.1], [1, 0, 0], [0, 0, 0.2]);
  }
  for (const [open, t] of [[ea, 0], [eb, d.len]] as [boolean, number][]) {
    if (!open) continue;
    const s = t ? -0.06 : 0.06, p: XZ = [d.a[0] + d.dx * (t + s), d.a[1] + d.dz * (t + s)];
    const [u0, u1] = frame(M, p, d.n[0], d.n[1], [d.dx, d.dz], d.depth);
    railing(M, u0, u1, d.y, 0, d.rail, low);
  }
  M.place();
}

function below(K: Kit, w: Well): { r: PRoom; items: Item[] } | null {
  const { layout, plan } = K.o;
  const solo = { ...layout, floors: [{ level: 0, y: 0, height: clamp(w.drop + w.top, 4, 14), rooms: [{ ...w.hall, polygon: [K.o.plan.frame.polyToWorld(w.poly)[0]] }], openings: [], links: [] }] };
  const p = new Plan(solo, 0, w.b, plan.frame, [], false);
  const r = p.rooms[0];
  if (!r) return null;
  r.reached = true;
  return { r, items: furnish(p, { building: w.b.id }).items };
}

function face(M: Mesher, m: Mat, c: number, a: XZ, b: XZ, n: XZ, y0: number, y1: number, k0 = 1, k1 = k0) {
  let dx = b[0] - a[0], dz = b[1] - a[1];
  if (-dz * n[0] + dx * n[1] < 0) { a = b; dx = -dx; dz = -dz; }
  M.quad(m, c, [a[0], y0, a[1]], [dx, 0, dz], [0, y1 - y0, 0], undefined, k0, k1);
}

function lower(M: Mesher, m: Mesher, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const [mat, src] of m.bufs) {
    const dst = M.buf(mat), base = dst.n;
    for (let i = 0; i < src.pos.length; i += 3) {
      const px = src.pos[i], pz = src.pos[i + 2], qx = src.nor[i], qz = src.nor[i + 2];
      dst.pos.push(x + px * c + pz * s, y + src.pos[i + 1], z - px * s + pz * c);
      dst.nor.push(qx * c + qz * s, src.nor[i + 1], -qx * s + qz * c);
    }
    for (const v of src.uv) dst.uv.push(v);
    for (const v of src.col) dst.col.push(v);
    for (const v of src.idx) dst.idx.push(base + v);
  }
}

function well(K: Kit, w: Well, got: ReturnType<typeof below>) {
  const { M, low, o } = K, y = -w.drop, top = w.top;
  const near = K.fin[w.edges[0]?.room ?? 0];
  let f = near;
  if (got) try { f = K.finish(got.r); } catch { f = near; }
  const fm = f.floor, fc = f.fc, banded = !!K.o.surf.band(f.wall);
  const wm: Mat = banded ? 'wall_paint' : f.wall, wc = banded ? 0xd8d4ca : f.wc;
  const rm: Mat = near.roof ?? 'concrete', rc = near.rc;
  M.place();
  K.cap(M, fm, fc, w.poly, y);
  K.cap(M, rm, rc, w.poly, top, true);

  const open = (p: XZ) => w.edges.some((e) => {
    const W = e.wall, t = (p[0] - W.a[0]) * W.dx + (p[1] - W.a[1]) * W.dz, off = Math.abs(-(p[0] - W.a[0]) * W.dz + (p[1] - W.a[1]) * W.dx);
    return off < 0.6 && t > e.t0 - 0.1 && t < e.t1 + 0.1;
  });
  for (const ring of w.poly) {
    const s = area(ring) > 0 ? 1 : -1;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) continue;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, n: XZ = [-dz * s, dx * s];
      const at = (t: number, off = 0): XZ => [a[0] + dx * t + n[0] * off, a[1] + dz * t + n[1] * off];
      face(M, wm, wc, a, b, n, y, 0, 0.85, 1);
      const dado = f.wainscot ?? 0x1f3a68;
      face(M, 'paint', dado, at(0, 0.01), at(len, 0.01), n, y, y + 1.2);
      const k = Math.max(1, Math.round(len / 1));
      let from = -1;
      for (let j = 0; j <= k; j++) {
        const shut = j < k && !open(at(((j + 0.5) / k) * len));
        if (shut && from < 0) from = j;
        if (!shut && from >= 0) {
          const t0 = (from / k) * len, t1 = (j / k) * len;
          from = -1;
          face(M, wm, wc, at(t0), at(t1), n, 0, top, 1, 0.85);
          if (w.windows && t1 - t0 > 4 && top > 2.6) {
            const m = Math.floor((t1 - t0) / 4), h1 = Math.min(top - 0.6, 4.6);
            for (let q = 0; q < m; q++) {
              const c = t0 + ((q + 0.5) / m) * (t1 - t0);
              face(M, 'paint', 0x4a4a4c, at(c - 1.1, 0.01), at(c + 1.1, 0.01), n, 0.9, h1 + 0.1);
              face(M, 'sky', 0xc4d8ec, at(c - 1, 0.02), at(c + 1, 0.02), n, 1, h1);
              face(M, 'paint', 0x4a4a4c, at(c - 0.03, 0.03), at(c + 0.03, 0.03), n, 1, h1);
            }
          }
        }
      }
    }
  }
  for (const e of w.edges) {
    const W = e.wall, len = e.t1 - e.t0, a: XZ = [W.a[0] + W.dx * e.t0, W.a[1] + W.dz * e.t0];
    const [x0, x1] = frame(M, a, W.dx, W.dz, e.n, len), mid = (x0 + x1) / 2;
    M.box('concrete', 0xc8c4bc, mid, -SLAB, 0.16, len + 0.02, SLAB + 0.12, 0.36);
    railing(M, x0, x1, 0.12, 0.2, STEEL, low);
    M.place();
  }

  const b = w.box, alongX = rw(b) >= rd(b), span = alongX ? rw(b) : rd(b);
  const shell = { ...(got?.r ?? o.plan.rooms[0]), poly: w.poly, box: b, inner: b, area: rw(b) * rd(b), h: top } as PRoom;
  if (!low && span < 130) {
    const T = new Mesher();
    trusses(T, { ...shell, h: top + w.drop }, 0x3a3c40);
    lower(M, T, 0, y, 0, 0);
  }
  const nx = clamp(Math.round(rw(b) / 7), 1, 14), nz = clamp(Math.round(rd(b) / 7), 1, 14);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = b.x0 + ((i + 0.5) / nx) * rw(b), z = b.z0 + ((j + 0.5) / nz) * rd(b);
    if (!inPoly(w.poly, x, z)) continue;
    M.box('metal', 0x222222, x, top - 1.1, z, 1.4, 0.08, 0.3);
    M.quad('glow', 0xfff2dc, [x - 0.65, top - 1.105, z - 0.12], [1.3, 0, 0], [0, 0, 0.24]);
  }

  if (!got) return;
  for (const it of got.items) {
    if (it.kind === 'custom' || it.kind === 'mat' || it.y > 1.5 || it.h > w.drop + 3) continue;
    if (!inPoly(w.poly, it.x, it.z)) continue;
    const m = new Mesher();
    model(m, { ...it, tint: Math.abs(it.tint) % 12 }, o.atlas.decal, !low);
    lower(M, m, it.x, y + it.y, it.z, it.yaw);
  }
}

export function drawGalleries(K: Kit) {
  const g = galleriesOf(K.o.plan), lit: (LitRoom & { skylit: boolean })[] = [], fixtures: Fixture[] = [], plan = K.o.plan;
  let bounds: Rect = plan.bounds;
  if (!g) return { lit, fixtures, bounds };
  try {
    for (const d of g.decks) deck(K, d);
    for (const w of g.wells) {
      let got: ReturnType<typeof below> = null;
      try { got = below(K, w); } catch (err) { console.warn('[interiors] gyms hall below', err); }
      well(K, w, got);
      bounds = rectOf([[bounds.x0, bounds.z0], [bounds.x1, bounds.z1], [w.box.x0, w.box.z0], [w.box.x1, w.box.z1]]);
      lit.push({ poly: w.poly, area: 0, h: w.top + w.drop, bright: 1.15, tone: [1, 0.96, 0.9], skylit: false });
      const [x, z] = rCenter(w.box);
      fixtures.push({ x, z, room: plan.rooms.length + lit.length - 1, step: 12 });
    }
  } catch (err) { console.warn('[interiors] gyms galleries', err); }
  K.M.place();
  return { lit, fixtures, bounds };
}
