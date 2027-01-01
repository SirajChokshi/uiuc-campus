import type { XZ } from '../../core/data.ts';
import { outside, union } from './carve.ts';
import { backDoors } from './fixes/toolkit-doors.ts';
import { drawKit } from './fixes/toolkit-gable.ts';
import { drawApron } from './lead-facades/tuck-under.ts';
import { drawHall } from './gameplay/garage-fit.ts';
import { recessBack } from './drive-garages/bays.ts';
import { drawLoggia } from './fixes/loggia.ts';
import { dressCarport } from './fixes/carport-dressing.ts';
import { drawAccess } from './fixes/galleries.ts';
import { underArch } from './fixes/fv3-arch-soffits.ts';
import { curvedCanopy } from './lead-facades/curved-canopy.ts';
import { bandGaps } from './lead-facades/band-gaps.ts';
import { gableOf, heightOn, type GableEnd } from './gable.ts';
import { closedAwning } from './lead-facades/door-covers.ts';
import { at, bowArc, bowSlab, edgeAB, outAt, pt2, shade, SURF, type Cut, type MeshBuf, type P3, type Surf } from './mesh.ts';
import { drawJoined, joinLoggias } from './lead-facades/joined-loggias.ts';
import { cladLoggias, claddingOf } from './lead-facades/loggia-cladding.ts';
import type { Detail, Mass, Wall } from './model.ts';
import type { Balcony, Bow, Crest, Dormer, Fit, Gable, Lights, Panel, Portal, Shade } from './place.ts';
import { crestBack, crestFoot } from './lead-facades/crest-backs.ts';
import { clip, type Edge } from './poly.ts';
import { kitDeck, kitGuard, kitRecess, kitSlab } from './realism/fvl/balcony-kit/kit.ts';
import { MODE, type Win } from './style.ts';
import { drawGableTrim } from './lead-facades/gable-trim.ts';
import { frameGable } from './lead-facades/greenhouse-gables.ts';
import type { Mason } from './realism/brickwork.ts';
import { patioPlinth, paveRecess } from './terrainfix/basefit/floors.ts';

const S = SURF;
const plain = (c: number, s: number = S.plain): Surf => ({ c, s });
const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });

export interface Shop {
  m: MeshBuf; col: MeshBuf | null; lod: number; fine: boolean; gr: number; bw?: Mason;
  pane(e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, win: Win, mode?: number, wall?: Surf): void;
}

const q4 = (b: MeshBuf, p: P3[], n: [number, number, number]) => b.faceTo(p, n[0], n[1], n[2]);
const slab = (b: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => q4(b, [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], [0, up, 0]);
const cheek = (b: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) => q4(b, [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], [e.tx * k, 0, e.tz * k]);

function archHead(b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, depth: number, n: number, wall: Surf, reveal: Surf) {
  const hw = (s1 - s0) / 2, mid = s0 + hw, rise = Math.min(hw, (y1 - y0) * 0.4), R = (hw * hw + rise * rise) / (2 * rise), cy = y1 - R;
  const Y = (s: number) => cy + Math.sqrt(Math.max(0, R * R - (s - mid) ** 2));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, ya = Math.min(y1, Y(a)), yc = Math.min(y1, Y(c));
    q4(b.paint(wall), [at(e, a, ya), at(e, c, yc), at(e, c, y1), at(e, a, y1)], [e.nx, 0, e.nz]);
    if (depth > 0) q4(b.paint(reveal), [at(e, a, ya), at(e, c, yc), at(e, c, yc, -depth), at(e, a, ya, -depth)], underArch(e, c - a, yc - ya));
  }
}


function loft(k: Shop, q: Mass, e: Edge, p: Panel, rank: number) {
  const { from, segs } = p.loft!, b = k.m, o = (k.lod > 1 ? 0.06 : 0.015) * (1 + (rank % 4) * 0.5), lo = Math.max(from, p.y0);
  const end = p.a + p.n * p.bw, top = p.win ? Math.min(p.y1, p.base + p.rows * p.win.floorH) : p.y1;
  for (const s of segs) {
    const a = Math.max(s.s0, p.s0), z = Math.min(s.s1, p.s1);
    if (z - a < 1e-3) continue;
    const T = (x: number) => s.y0 + ((s.y1 - s.y0) * (x - s.s0)) / (s.s1 - s.s0);
    const lay = (x0: number, x1: number, y0: number, y1: number, glazed: boolean) => {
      if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
      const pts = clip<Q2>([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], (v) => T(v[0]) - v[1]);
      if (pts.length < 3) return;
      if (glazed) b.paint(p.wall, p.id, p.bw); else b.paint(p.wall, 0, k.gr);
      const i0 = b.nv;
      for (const [x, y] of pts) b.v(...at(e, x, y, o), e.nx, 0, e.nz, glazed ? x - p.a + p.bw * (p.index % 20) : x, glazed ? y - p.base : y - q.y0);
      for (let i = 1; i < pts.length - 1; i++) b.tri(i0, i0 + i, i0 + i + 1);
    };
    if (!p.win || !p.id) { lay(a, z, lo, p.y1, false); continue; }
    const y0 = Math.max(lo, p.base), x0 = Math.max(a, p.a), x1 = Math.min(z, end);
    lay(a, z, lo, Math.min(p.y1, p.base), false);
    if (top > y0) { lay(a, Math.min(z, p.a), y0, top, false); lay(Math.max(a, end), z, y0, top, false); lay(x0, x1, y0, top, true); }
    lay(a, z, Math.max(lo, top), p.y1, false);
  }
}

function panel(k: Shop, q: Mass, e: Edge, p: Panel, later: Cut[], foot: number) {
  if (p.loft) {
    if (k.col) return;
    loft(k, q, e, p, p.index);
    if (p.y0 >= p.loft.from - 0.01) return;
    p = { ...p, y1: p.loft.from, loft: undefined };
  }
  if (k.col && p.depth <= 0.01) {
    if (p.depth < -0.01 && p.entered) recessCol(k.col, q, e, p, foot);
    return;
  }
  const { m } = k, deep = Math.abs(p.depth) > 0.01, o = deep ? p.depth : 0;
  if (!deep && !p.win) return;
  const grounded = q.grounded && p.y0 <= q.y0 + 0.01 && deep, y0 = grounded ? foot : p.y0;
  const face = deep ? edgeAB(pt2(e, 0, o), pt2(e, e.len, o)) : e;
  m.cuts = !deep && later.length ? { e, list: later } : deep && p.holes ? { e: face, list: p.holes } : null;
  const bare = (a: number, b: number, lo: number, hi: number) => { if (b - a > 0.005 && hi - lo > 0.005) m.paint(p.wall, 0, k.gr).wall(face, a, b, lo, hi, a, lo - q.y0); };
  if (p.win && p.id) {
    const end = p.a + p.n * p.bw, top = Math.min(p.y1, p.base + p.rows * p.win.floorH);
    bare(p.s0, p.s1, y0, p.base); bare(p.s0, p.s1, top, p.y1);
    bare(p.s0, p.a, p.base, top); bare(end, p.s1, p.base, top);
    m.paint(p.wall, p.id, p.bw).wall(face, p.a, end, p.base, top, p.bw * (p.index % 20), 0);
    if (p.glazedDoors) backDoors(m, face, p);
  } else bare(p.s0, p.s1, y0, p.y1);
  m.cuts = null;
  if (!deep) return;
  const side = p.wall, out = o > 0 ? 1 : -1, a = Math.min(0, o), b = Math.max(0, o);
  for (const buf of [k.col ?? m]) {
    buf.paint(o < 0 ? dim(side, 0.85) : side);
    cheek(buf, e, p.s0, y0, p.y1, a, b, -out); cheek(buf, e, p.s1, y0, p.y1, a, b, out);
    slab(buf, e, p.s0, p.s1, p.y1, a, b, out);
    if (!grounded) slab(buf, e, p.s0, p.s1, y0, a, b, -out);
    if (buf !== m) buf.wall(face, p.s0, p.s1, y0, p.y1, 0, 0);
    else if (grounded && o < 0 && !paveRecess(m.paint(plain(0x8a8780, S.concrete)), p, e, p.s0, p.s1, a)) slab(m, e, p.s0, p.s1, p.y0 + 0.03, a, b, 1);
  }
}

function recessCol(b: MeshBuf, q: Mass, e: Edge, p: Panel, foot: number) {
  const grounded = q.grounded && p.y0 <= q.y0 + 0.01, y0 = grounded ? foot : p.y0;
  recessBack(b, e, p, y0);
  cheek(b, e, p.s0, y0, p.y1, p.depth, 0, 1); cheek(b, e, p.s1, y0, p.y1, p.depth, 0, -1);
  slab(b, e, p.s0, p.s1, p.y1, p.depth, 0, -1);
  if (!grounded) slab(b, e, p.s0, p.s1, y0, p.depth, 0, 1);
}


function lightRail(k: Shop, f: Edge, L: number, y: number, h: number) {
  const m = k.m, far = k.lod > 0;
  const strip = (a: number, b: number, lo: number, hi: number) => {
    const P = at(f, a, lo), Q = at(f, b, lo), g = hi - lo, w = b - a;
    m.q(m.v(P[0], lo, P[2], f.nx, 0, f.nz, a, 0), m.v(Q[0], lo, Q[2], f.nx, 0, f.nz, b, 0), m.v(Q[0], hi, Q[2], f.nx, 0, f.nz, b, g), m.v(P[0], hi, P[2], f.nx, 0, f.nz, a, g));
    m.q(m.v(Q[0], lo, Q[2], -f.nx, 0, -f.nz, 0, 0), m.v(P[0], lo, P[2], -f.nx, 0, -f.nz, w, 0), m.v(P[0], hi, P[2], -f.nx, 0, -f.nz, w, g), m.v(Q[0], hi, Q[2], -f.nx, 0, -f.nz, 0, g));
  };
  const t = y + h - (far ? 0.1 : 0.06);
  strip(0, L, t, y + h);
  if (far) strip(0, L, y + h * 0.45, y + h * 0.5);
  else { strip(0, L, y + 0.1, y + 0.14); m.faceTo([at(f, 0, y + h, -0.03), at(f, L, y + h, -0.03), at(f, L, y + h, 0.03), at(f, 0, y + h, 0.03)], 0, 1, 0); }
  const posts = Math.max(1, Math.round(L / (far ? 3 : 1.6))), per = far ? 1 : Math.max(1, Math.round(L / posts / (k.fine ? 0.4 : 0.6))), n = posts * per;
  for (let i = 0; i <= n; i++) {
    const post = i % per === 0, w = far ? 0.05 : post ? 0.03 : 0.014, s = Math.min(L - w, Math.max(w, (L * i) / n));
    strip(s - w, s + w, post ? y : y + 0.14, t);
  }
}

function railing(k: Shop, e: Edge, b: Balcony, s0: number, o0: number, s1: number, o1: number, y: number) {
  if (b.rail === 'none') return;
  if (kitGuard(k.m, e, b, s0, o0, s1, o1, y)) return;
  const { m, lod } = k, L = Math.hypot(s1 - s0, o1 - o0), f = edgeAB(pt2(e, s0, o0), pt2(e, s1, o1));
  if (L < 0.2) return;
  m.paint(b.railSurf);
  if (b.rail === 'light') { lightRail(k, f, L, y, 1.04); return; }
  if (b.rail !== 'bars') { const t = b.rail === 'solid' ? 0.06 : 0.025; m.ebox(f, 0, L, y, y + 1.02, -t, t, lod ? 3 : 1); return; }
  m.ebox(f, 0, L, y + 0.98, y + 1.04, -0.03, 0.03, 0);
  if (lod === 0 && k.fine) m.ebox(f, 0, L, y + 0.1, y + 0.14, -0.02, 0.02, 1);
  const n = Math.max(1, Math.round(L / (lod ? 1.6 : k.fine ? 0.35 : 0.7)));
  for (let i = 0; i <= n; i++) { const t = (L * i) / n; m.ebox(f, t - 0.018, t + 0.018, y, y + 0.98, -0.018, 0.018, 3); }
}

function balcony(k: Shop, w: Wall, b: Balcony) {
  if (b.access) { drawAccess(k, w, b, railing); kitDeck(k.m, w.e, b); return; }
  const { m, lod } = k, e = w.e, st = w.style, { s0, s1, y, h, depth: d } = b;
  if (b.kind === 'frame') {
    const t = Math.min(b.thick, (s1 - s0) / 3, h / 3);
    m.paint(b.surf).relief(e, s0, s0 + t, y, y + h, d); m.relief(e, s1 - t, s1, y, y + h, d);
    m.relief(e, s0 + t, s1 - t, y + h - t, y + h, d); m.relief(e, s0 + t, s1 - t, y, y + t, d);
    return;
  }
  const win = st.floors > 0 ? st.win : st.ground?.win ?? st.win, W = s1 - s0, c = (s0 + s1) / 2;
  const dw = Math.min(W - 0.5, Math.max(1.6, win.mode === MODE.punched ? win.w : W * 0.6)) / 2, dh = Math.min(2.3, h - 0.45);
  patioPlinth(m, b, e, lod > 0);
  if (b.kind === 'loggia') {
    const clad = claddingOf(w, b);
    if (lod > 1) { m.paint(dim(clad, 0.35)).wall(e, s0, s1, y, y + h, 0, 0); return; }
    const inner = dim(clad, 0.72), J = drawJoined(m, w, b, c, dw);
    if (J) { if (J[1] > 0.4 && dh > 1.2) k.pane(e, J[0] - J[1], J[0] + J[1], y + 0.05, y + dh, -J[2] + 0.02, win); railing(k, e, b, s0, -0.1, s1, -0.1, y); return; }
    const lined = kitRecess(m, w, b);
    if (!lined) { m.paint(inner).wall(e, s0, s1, y, y + h, s0, 0, -d);
    cheek(m, e, s0, y, y + h, -d, 0, 1); cheek(m, e, s1, y, y + h, -d, 0, -1);
    slab(m.paint(dim(b.surf, 0.9)), e, s0, s1, y, -d, 0, 1); }
    if (b.arch) { archHead(m, e, s0, s1, y, y + h, d, lod ? 6 : 12, clad, dim(b.surf, 0.7)); k.bw?.arch(m, w, s0, s1, y, y + h, clad); }
    else if (!lined) slab(m.paint(dim(b.surf, 0.7)), e, s0, s1, y + h, -d, 0, -1);
    if (dw > 0.4 && dh > 1.2) k.pane(e, c - dw, c + dw, y + 0.05, y + dh, -d + 0.02, win);
    railing(k, e, b, s0, -0.1, s1, -0.1, y);
    return;
  }
  if (b.curved) {
    const n = Math.max(6, Math.min(lod ? 8 : 14, Math.round(W / 0.5)));
    if (!kitSlab(m, w, b)) bowSlab(m.paint(b.surf), e, bowArc(s0, s1, d, n), y - 0.1, y + 0.08);
    if (lod > 1) return;
    if (dw > 0.4 && dh > 1.2) k.pane(e, c - dw, c + dw, y + 0.08, y + dh, 0.03, win);
    const r = bowArc(s0 + 0.05, s1 - 0.05, d - 0.05, n);
    for (let i = 1; i < r.length; i++) railing(k, e, b, r[i - 1][0], r[i - 1][1], r[i][0], r[i][1], y + 0.08);
    return;
  }
  if (!kitSlab(m, w, b)) m.paint(b.surf).ebox(e, s0, s1, y - 0.1, y + 0.08, 0, d);
  if (lod > 1) return;
  if (dw > 0.4 && dh > 1.2) k.pane(e, c - dw, c + dw, y + 0.08, y + dh, 0.03, win);
  railing(k, e, b, s0, d - 0.05, s1, d - 0.05, y + 0.08);
  railing(k, e, b, s0 + 0.05, 0, s0 + 0.05, d - 0.05, y + 0.08);
  railing(k, e, b, s1 - 0.05, 0, s1 - 0.05, d - 0.05, y + 0.08);
}


export function cover(k: Shop, e: Edge, s: Shade) {
  const { m, lod } = k, { s0, s1, y, depth: d, fascia: t } = s;
  let under = y, arc: XZ[] | undefined;
  if (s.kind === 'awning') {
    const fall = Math.min(0.9, d * 0.42), top = y + t + fall;
    under = y + t;
    closedAwning(m, e, s0, s1, top, under, y, d, s.surf, s.under);
  } else if (s.curved) {
    arc = bowArc(s0, s1, d, lod ? 8 : 16);
    if (!lod && !k.col) arc = curvedCanopy(m, e, s);
    else {
      bowSlab(m.paint(s.surf), e, arc, y, y + t, false);
      q4(m.paint(s.under), arc.map(([u, o]) => at(e, u, y, o)), [0, -1, 0]);
    }
  } else {
    m.paint(s.surf).ebox(e, s0, s1, y, y + t, 0, d, 1);
    slab(m.paint(s.under), e, s0, s1, y, 0, d, -1);
    if (lod === 0 && d > 1.2) {
      const n = Math.max(1, Math.round((s1 - s0) / 4));
      m.paint(plain(0xffc98a, S.lamp));
      for (let i = 0; i < n; i++) { const c = s0 + ((s1 - s0) * (i + 0.5)) / n; m.ebox(e, c - 0.5, c + 0.5, y - 0.03, y, d / 2 - 0.1, d / 2 + 0.1, 2); }
    }
  }
  const r = s.kind === 'awning' ? 0.05 : d > 4 ? 0.22 : 0.12;
  for (const p of s.posts) {
    const [x, , z] = at(e, p, 0, Math.max(r, (arc ? outAt(arc, p) : d) - r - 0.15));
    m.paint(s.postSurf).box(x, s.ground - 0.6, z, r * 2, under - s.ground + 0.6, r * 2, e.tx, e.tz, 3);
    k.col?.box(x, s.ground - 0.6, z, r * 2, under - s.ground + 0.6, r * 2, e.tx, e.tz, 3);
  }
}


function profile(c: Crest, n: number): [number, number][] {
  const curve = (f: (u: number) => number) => Array.from({ length: n + 1 }, (_, i): [number, number] => [i / n, f(i / n)]);
  switch (c.kind) {
    case 'raised': case 'railing': return [[0, 1], [1, 1]];
    case 'peaked': case 'gable': return [[0, 0], [0.5, 1], [1, 0]];
    case 'arched': return curve((u) => Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)));
    case 'curved': return curve((u) => { const x = Math.min(1, Math.max(0, (1 - Math.abs(2 * u - 1)) * 1.5)); return 0.15 + 0.85 * x * x * (3 - 2 * x); });
    case 'stepped': {
      const k = c.steps, run = Math.min(0.35, c.rise * 1.6 / (c.s1 - c.s0)) / k, left: [number, number][] = [];
      for (let i = 0; i <= k; i++) { const u = i * run, v = (i + 1) / (k + 1); left.push([u, v], [i < k ? u + run : 0.5, v]); }
      return [...left, ...left.slice(0, -1).map(([u, v]): [number, number] => [1 - u, v]).reverse()];
    }
    default: { const never: never = c.kind; return never; }
  }
}

function crest(k: Shop, q: Mass, d: Detail, w: Wall, c: Crest) {
  if (c.kind === 'railing') {
    const o = d.roof.shape === 'flat' && d.style.parapet > 0 ? -0.15 : -0.2, W = c.s1 - c.s0;
    const a = c.s0 < 0.3 ? -o : c.s0, z = W + c.s0 > w.e.len - 0.3 ? w.e.len + o : c.s1, f = edgeAB(pt2(w.e, a, o), pt2(w.e, z, o));
    if (f.len < 0.3) return;
    if (k.col) { k.col.wall(f, 0, f.len, c.y, c.y + c.rise, 0, 0); return; }
    k.m.paint(c.surf);
    lightRail(k, f, f.len, c.y, c.rise);
    return;
  }
  const { m, lod } = k, e = w.e, W = c.s1 - c.s0, pts = profile(c, lod ? 8 : 16).map(([u, v]): [number, number] => [c.s0 + u * W, c.y + v * c.rise]);
  const pitched = c.kind === 'gable' && c.back > 0, T = pitched ? c.back : 0.3, lo = Math.min(c.y, q.y1);
  const flat = d.roof.shape === 'flat';
  const buf = [k.col ?? m];
  for (const b of buf) {
    const o = pitched ? 0.02 : flat ? 0 : 0.05, base = flat ? c.y : c.y - 0.05;
    b.paint(c.surf);
    if (pitched) q4(b, [at(e, c.s0, c.y, -T), at(e, c.s1, c.y, -T), at(e, pts[1][0], pts[1][1], -T)], [-e.nx, 0, -e.nz]);
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, ya] = pts[i], [z, yz] = pts[i + 1];
      if (z - a > 1e-3) {
        if (ya - base > 1e-3 || yz - base > 1e-3) {
          b.wall(e, a, z, base, ya, a, 0, o, yz);
          if (!pitched) crestBack(b, e, a, z, crestFoot(q, d, lo, lod < 2 && !k.col), ya, yz, o - T);
        }
      }
      const out: [number, number, number] = [e.tx * (ya - yz), z - a, e.tz * (ya - yz)];
      q4(b.paint(pitched ? w.style.roof : c.cap), [at(e, a, ya, o), at(e, z, yz, o), at(e, z, yz, o - T), at(e, a, ya, o - T)], out);
      b.paint(c.surf);
    }
    if (!pitched) { cheek(b, e, c.s0, lo, pts[0][1], o - T, o, -1); cheek(b, e, c.s1, lo, pts[pts.length - 1][1], o - T, o, 1); }
  }
  if (lod > 1 || k.col) return;
  if (pitched) {
    const [A, P, B] = pts, drop = (c.rise / (W / 2)) * 0.3;
    m.paint(w.style.roof);
    for (const X of [A, B]) { const sx = X[0] + (X === A ? -0.3 : 0.3); q4(m, [at(e, sx, X[1] - drop + 0.12, 0.4), at(e, P[0], P[1] + 0.12, 0.4), at(e, P[0], P[1] + 0.12, -T), at(e, sx, X[1] - drop + 0.12, -T)], [0, 1, 0]); q4(m, [at(e, sx, X[1] - drop + 0.12, 0.4), at(e, P[0], P[1] + 0.12, 0.4), at(e, P[0], P[1] + 0.12, 0), at(e, sx, X[1] - drop + 0.12, 0)], [0, -1, 0]); }
    m.paint(c.cap);
    if (!c.gable?.kit?.rake) for (const X of [A, B]) q4(m, [at(e, X[0], X[1], 0.41), at(e, P[0], P[1], 0.41), at(e, P[0], P[1] + 0.2, 0.41), at(e, X[0], X[1] + 0.2, 0.41)], [e.nx, 0, e.nz]);
  } else if (lod === 0 && !c.gable?.kit?.rake) {
    const o = (flat ? 0 : 0.05) + 0.04;
    m.paint(c.cap);
    for (let i = 0; i < pts.length - 1; i++) { const [a, ya] = pts[i], [z, yz] = pts[i + 1]; if (z - a > 1e-3) m.wall(e, a, z, ya - 0.14, ya, 0, 0, o, yz, yz - 0.14); }
  }
  if (c.gable) gable(k, c.gable, c.surf, (pitched ? 0.02 : flat ? 0 : 0.05) + 0.03, w.style.top?.wall ?? w.style.wall);
  if (c.window && c.rise > 0.9 && W > 1.6) {
    const s = (c.s0 + c.s1) / 2, r = Math.min(0.7, c.rise * 0.28, W * 0.16), y = c.y + Math.max(r * 0.2, c.rise * 0.12);
    k.pane(e, s - r, s + r, y, y + r * 2, (flat || pitched ? 0.02 : 0.05) + 0.02, w.style.win, c.kind === 'gable' ? MODE.punched : MODE.round, c.surf);
  }
}


type Q2 = [number, number];
function lightsOn(b: MeshBuf, e: Edge, L: Lights, o: number, slices: { a: number; z: number; top0: number; top1: number; lo: number; hi?: number; surf: Surf }[]) {
  const end = L.a + L.n * L.bw;
  for (const k of slices) {
    const top = Math.min(L.y + L.win.floorH, k.hi ?? Infinity);
    const a = Math.max(k.a, L.a), z = Math.min(k.z, end), lo = Math.max(k.lo, L.y);
    if (z - a < 1e-3 || lo >= top) continue;
    const T = (s: number) => k.top0 + ((k.top1 - k.top0) * (s - k.a)) / (k.z - k.a);
    const p = clip<Q2>(clip([[a, L.y], [z, L.y], [z, top], [a, top]], (q) => q[1] - lo), (q) => T(q[0]) - q[1]);
    if (p.length < 3) continue;
    b.paint(k.surf, L.id, L.bw);
    const i0 = b.nv;
    for (const [s, y] of p) b.v(...at(e, s, y, o), e.nx, 0, e.nz, s - L.a, y - L.y);
    for (let i = 1; i < p.length - 1; i++) b.tri(i0, i0 + i, i0 + i + 1);
  }
}

function timbering(b: MeshBuf, g: GableEnd, c: number, L: Lights | undefined, o: number, band?: [number, number], cross = false, reach = false) {
  const e = g.e, y = band?.[0] ?? g.base, cap = band?.[1] ?? Infinity, H = Math.min(g.top, cap) - y, W = g.s1 - g.s0;
  if (H < (band ? 0.8 : 1.2) || W < 2) return;
  b.paint(plain(c));
  const bar = (a: number, z: number, lo: number, hi: number) => { if (hi - lo > 0.05 && z - a > 0.05) b.ebox(e, a, z, lo, hi, o, o + 0.05, 0); };
  const holes: [number, number, number, number][] = L ? Array.from({ length: L.n }, (_, i) => { const m = L.a + (i + 0.5) * L.bw; return [m - L.win.w / 2 - 0.1, m + L.win.w / 2 + 0.1, L.y + L.win.sill - 0.1, L.y + L.win.sill + L.win.h + 0.1]; }) : [];
  const rail = (r: number) => {
    let a = g.apex, z = g.apex;
    while (a > g.s0 && heightOn(g, a - 0.1) > r + 0.2) a -= 0.1;
    while (z < g.s1 && heightOn(g, z + 0.1) > r + 0.2) z += 0.1;
    for (const [p, q] of outside(a, z, union(holes.filter((h) => h[2] < r + 0.16 && h[3] > r).map((h): [number, number] => [h[0], h[1]])))) bar(p, q, r, r + 0.16);
  };
  rail(y);
  const inner = H > 4 ? y + Math.min(H * 0.6, L ? Math.max(H * 0.6, L.y + L.win.sill + L.win.h + 0.2 - y) : H * 0.6) : undefined;
  if (cap < g.top - 0.2) rail(cap - 0.16);
  const lines = [y, cap > g.top ? g.top : cap - 0.16];
  if (cross) {
    const rows = Math.max(1, Math.round(H / 1.6));
    for (let i = 1; i < rows; i++) { const r = y + (H * i) / rows; rail(r); lines.splice(i, 0, r); }
  } else if (inner !== undefined) rail(inner);
  const step = cross ? Math.max(1.4, W / 20) : Math.max(0.8, W / 30), k = Math.floor((reach ? Math.max(g.apex - g.s0, g.s1 - g.apex) : W / 2) / step);
  if (cross) {
    const brace = (a: number, p: number, z: number, q: number, d: number) => { const l = Math.hypot(z - a, q - p), u = (-(q - p) / l) * 0.06, v = ((z - a) / l) * 0.06; q4(b, [at(e, a - u, p - v, d), at(e, z - u, q - v, d), at(e, z + u, q + v, d), at(e, a + u, p + v, d)], [e.nx, 0, e.nz]); };
    for (let i = -k - 1; i <= k + 1; i++) for (let j = 0; j < lines.length - 1; j++) {
      const a = g.apex + i * step + 0.08, z = a + step - 0.16, lo = lines[j] + 0.16;
      if (a < g.s0 || z > g.s1) continue;
      const hi = Math.min(lines[j + 1], heightOn(g, a) - 0.1, heightOn(g, z) - 0.1);
      if (hi - lo < 0.6 || holes.some((h) => h[0] < z && h[1] > a && h[2] < hi && h[3] > lo)) continue;
      brace(a, lo, z, hi, o + 0.03); brace(a, hi, z, lo, o + 0.035);
    }
  }
  for (let i = -k; i <= k; i++) {
    const s = g.apex + i * step, top = Math.min(cap - (cap < g.top - 0.2 ? 0.16 : 0), Math.min(heightOn(g, s - 0.08), heightOn(g, s + 0.08)) - 0.08);
    if (top < y + 0.6) continue;
    for (const [p, q] of outside(y + 0.16, top, union(holes.filter((h) => h[0] < s + 0.1 && h[1] > s - 0.1).map((h): [number, number] => [h[2], h[3]])))) if (q - p > 0.2) bar(s - 0.08, s + 0.08, p, q);
  }
  for (const h of holes) {
    if (band && (h[3] < y || h[2] > cap)) continue;
    if (h[3] + 0.14 < heightOn(g, h[0]) && h[3] + 0.14 < heightOn(g, h[1])) bar(h[0] - 0.1, h[1] + 0.1, h[3], h[3] + 0.14);
    if (h[2] - 0.14 > y) bar(h[0] - 0.1, h[1] + 0.1, h[2] - 0.14, h[2]);
    for (const s of [h[0] - 0.14, h[1]]) bar(s, s + 0.14, Math.max(y, h[2]), Math.min(h[3], heightOn(g, s) - 0.08));
  }
}

export function gable(k: Shop, G: Gable, surf: Surf, o = 0.03, under: Surf = surf) {
  const g = G.end, L = G.lights;
  if (k.col) return;
  const band = G.timber !== undefined && !L?.fill ? G.band : undefined;
  if (band && G.infill) {
    k.m.paint(G.infill);
    for (const s of g.segs) {
      const T = (x: number) => s.y0 + ((s.y1 - s.y0) * (x - s.s0)) / (s.s1 - s.s0);
      const p = clip<Q2>([[s.s0, band[0]], [s.s1, band[0]], [s.s1, band[1]], [s.s0, band[1]]], (v) => T(v[0]) - v[1]);
      if (p.length >= 3) q4(k.m, p.map(([x, y]) => at(g.e, x, y, o * 0.6)), [g.e.nx, 0, g.e.nz]);
    }
  }
  if (G.kit) drawKit(k, g, G.kit, o);
  if (L?.id && !G.kit?.sheet) {
    let slices: Parameters<typeof lightsOn>[4] = g.segs.map((s) => ({ a: s.s0, z: s.s1, top0: s.y0, top1: s.y1, lo: g.base, surf }));
    if (band && G.infill) slices = slices.flatMap((s) => [{ ...s, hi: band[0] }, { ...s, lo: band[0], hi: band[1], surf: G.infill! }, { ...s, lo: band[1] }]);
    if (L.y + L.win.sill < g.base - 0.05) slices.push({ a: g.s0, z: g.s1, top0: g.base, top1: g.base, lo: L.y, surf: under });
    lightsOn(k.m, g.e, L, o, slices);
    if (k.lod < 2) frameGable(k.m, G, o);
  }
  if (G.timber !== undefined && k.lod < 2 && !L?.fill) timbering(k.m, g, G.timber, L, band && k.lod < 2 ? o : o - 0.02, band, G.cross, G.reach);
}


function dormer(k: Shop, d: Detail, w: Wall, D: Dormer) {
  const b = k.col ?? k.m, { lod } = k, { s0, s1, inset, y, head, rise, slope, back } = D;
  const front = inset ? 0 : 0.02, e = edgeAB(pt2(w.e, 0, front - inset), pt2(w.e, w.e.len, front - inset));
  const T = back - inset + front, W = s1 - s0, c = (s0 + s1) / 2, roof = d.style.roof, trim = w.style.trim;
  const foot = inset ? y - 0.6 : y - 0.02, rear = head + slope * T;
  b.paint(D.surf);
  b.wall(e, s0, s1, foot, head, s0, foot - y);
  q4(b, [at(e, s0, rear, -T), at(e, s1, rear, -T), at(e, s1, foot, -T), at(e, s0, foot, -T)], [-e.nx, 0, -e.nz]);
  for (const [s, sg] of [[s0, -1], [s1, 1]] as const) q4(b, [at(e, s, foot, 0), at(e, s, foot, -T), at(e, s, rear, -T), at(e, s, head, 0)], [e.tx * sg, 0, e.tz * sg]);
  const ov = Math.min(0.2, W * 0.08), E = (s: number, h: number, o: number) => at(e, s, h, o);
  let cap: Q2[] | undefined;
  switch (D.kind) {
    case 'gabled': case 'wall': {
      cap = [[s0, head], [c, head + rise], [s1, head]];
      const drop = (rise / (W / 2)) * ov;
      b.paint(roof);
      for (const [s, sg] of [[s0, -1], [s1, 1]] as const) {
        b.paint(roof);
        q4(b, [E(s, head, 0), E(c, head + rise, 0), E(c, head + rise, -T), E(s, head, -T)], [0, 1, 0]);
        if (!k.col && lod < 2) {
          const x = s + sg * ov, yy = head - drop;
          q4(b.paint(roof), [E(x, yy + 0.06, ov * 1.3), E(c, head + rise + 0.06, ov * 1.3), E(c, head + rise + 0.06, -T), E(x, yy + 0.06, -T)], [0, 1, 0]);
          q4(b.paint(trim), [E(x, yy - 0.06, ov * 1.3), E(c, head + rise - 0.06, ov * 1.3), E(c, head + rise - 0.06, 0), E(x, yy - 0.06, 0)], [0, -1, 0]);
          q4(b, [E(x, yy - 0.06, ov * 1.3), E(c, head + rise - 0.06, ov * 1.3), E(c, head + rise + 0.08, ov * 1.3), E(x, yy + 0.08, ov * 1.3)], [e.nx, 0, e.nz]);
        }
      }
      break;
    }
    case 'arched': {
      const n = lod ? 6 : 12;
      cap = Array.from({ length: n + 1 }, (_, i): Q2 => { const t = (i / n) * Math.PI; return [c - (Math.cos(t) * W) / 2, head + Math.sin(t) * rise]; });
      for (let i = 0; i < n; i++) {
        const [a, ya] = cap[i], [z, yz] = cap[i + 1], f = (s: number) => c + (s - c) * (1 + ov / W);
        q4(b.paint(roof), [E(f(a), ya + 0.03, ov), E(f(z), yz + 0.03, ov), E(f(z), yz + 0.03, -T), E(f(a), ya + 0.03, -T)], [e.tx * (ya - yz), z - a, e.tz * (ya - yz)]);
        if (!k.col && !lod) {
          q4(b.paint(trim), [E(f(a), ya + 0.05, ov), E(f(z), yz + 0.05, ov), E(z, yz - 0.08, ov), E(a, ya - 0.08, ov)], [e.nx, 0, e.nz]);
          q4(b, [E(f(a), ya, ov), E(f(z), yz, ov), E(f(z), yz, 0), E(f(a), ya, 0)], [-e.tx * (ya - yz), a - z, -e.tz * (ya - yz)]);
        }
      }
      break;
    }
    case 'hipped': {
      const r = -Math.min(T * 0.8, W / 2), A = E(s0 - ov, head, ov), B = E(s1 + ov, head, ov), P = E(c, head + rise, r), Q = E(c, head + rise, -T);
      b.paint(roof);
      q4(b, [A, B, P], [e.nx, 1, e.nz]);
      q4(b, [A, P, Q, E(s0 - ov, head, -T)], [0, 1, 0]); q4(b, [B, P, Q, E(s1 + ov, head, -T)], [0, 1, 0]);
      if (!k.col) { slab(b.paint(trim), e, s0 - ov, s1 + ov, head, ov, -T, -1); if (!lod) b.wall(e, s0 - ov, s1 + ov, head - 0.12, head, 0, 0, ov); }
      q4(b.paint(D.surf), [E(s0, head, -T), E(s1, head, -T), Q], [-e.nx, 0, -e.nz]);
      break;
    }
    case 'shed': case 'flat': {
      const lo = head - slope * ov, th = 0.14;
      b.paint(roof);
      q4(b, [E(s0 - ov, lo + th, ov), E(s1 + ov, lo + th, ov), E(s1 + ov, rear + th, -T), E(s0 - ov, rear + th, -T)], [0, 1, 0]);
      if (!k.col) {
        q4(b.paint(trim), [E(s0 - ov, lo, ov), E(s1 + ov, lo, ov), E(s1 + ov, rear, -T), E(s0 - ov, rear, -T)], [0, -1, 0]);
        b.wall(e, s0 - ov, s1 + ov, lo, lo + th, 0, 0, ov);
        for (const [s, sg] of [[s0 - ov, -1], [s1 + ov, 1]] as const) q4(b, [E(s, lo, ov), E(s, rear, -T), E(s, rear + th, -T), E(s, lo + th, ov)], [e.tx * sg, 0, e.tz * sg]);
      }
      break;
    }
    default: { const never: never = D.kind; void never; }
  }
  if (cap) {
    b.paint(D.surf);
    q4(b, cap.map(([s, h]) => E(s, h, 0)), [e.nx, 0, e.nz]);
    q4(b, cap.map(([s, h]) => E(s, h, -T)), [-e.nx, 0, -e.nz]);
  }
  if (k.col) return;
  const L = D.lights;
  if (L?.id) {
    const sl = [{ a: s0, z: s1, top0: Math.min(head, L.y + L.win.floorH), top1: Math.min(head, L.y + L.win.floorH), lo: inset ? y - 0.3 : y, surf: D.surf }];
    if (!inset) sl.push({ a: s0, z: s1, top0: y, top1: y, lo: L.y, surf: w.style.top?.wall ?? w.style.wall });
    lightsOn(b, e, L, 0.02, sl);
  }
  if (D.timber !== undefined && lod < 2) {
    timbering(b, gableOf(e, y, [[[s0, y], [s1, y], [s1, head], [s0, head]]]), D.timber, L, 0);
    if (cap) timbering(b, gableOf(e, head, [cap]), D.timber, undefined, 0);
  }
}


function bow(k: Shop, d: Detail, w: Wall, B: Bow, foot: number) {
  const b = k.col ?? k.m, e = w.e, y0 = B.grounded ? Math.min(B.y0, foot) : B.y0, pts = B.outline.map(([s, o]) => pt2(e, s, o));
  const flat = (y: number) => B.outline.map(([s, o]) => at(e, s, y, o));
  for (let i = 1; i < pts.length; i++) {
    const f = edgeAB(pts[i - 1], pts[i]), L = B.faces[i - 1];
    const bare = (a: number, z: number, lo: number, hi: number) => { if (z - a > 0.005 && hi - lo > 0.005) b.paint(B.surf, 0, k.gr).wall(f, a, z, lo, hi, a, lo - B.y0); };
    if (k.col || !L?.id) { bare(0, f.len, y0, B.y1); continue; }
    const end = L.a + L.n * L.bw, top = L.y + L.win.floorH * B.rows;
    bare(0, f.len, y0, L.y); bare(0, L.a, L.y, top); bare(end, f.len, L.y, top); bare(0, f.len, top, B.y1);
    b.paint(B.surf, L.id, L.bw).wall(f, L.a, end, L.y, top, (i % 7) * L.bw, 0);
  }
  if (!B.grounded) q4(b.paint(dim(B.surf, 0.8)), flat(y0), [0, -1, 0]);
  const c = (B.s0 + B.s1) / 2, k1 = (B.s1 - B.s0 + 0.3) / (B.s1 - B.s0);
  const rim: XZ[] = B.outline.map(([s, o]): XZ => [c + (s - c) * k1, o * (1 + 0.15 / B.depth)]);
  if (!k.col && k.lod < 2) bowSlab(b.paint(w.style.trim), e, rim, B.y1 - 0.05, B.y1 + 0.1);
  const y = B.y1 + (k.col || k.lod > 1 ? 0 : 0.1), R = k.col || k.lod > 1 ? B.outline : rim;
  if (!B.lift) { q4(b.paint(plain(d.style.roof.c, S.concrete)), R.map(([s, o]) => at(e, s, y, o)), [0, 1, 0]); return; }
  const hw = (B.s1 - B.s0) / 2, cutIn = B.kind === 'bow' ? hw : Math.min(hw, B.depth);
  const up = (s: number) => at(e, c + ((s - c) * (hw - cutIn)) / hw, y + B.lift, 0);
  b.paint(d.style.roof);
  for (let i = 1; i < R.length; i++) { const [a, o0] = R[i - 1], [z, o1] = R[i]; q4(b, [at(e, a, y, o0), at(e, z, y, o1), up(z), up(a)], [0, 1, 0]); }
}


function bands(k: Shop, q: Mass, w: Wall, fit: Fit, doors: { s: number; w: number; lo: number; hi: number }[]) {
  const e = w.e;
  for (const B of fit.bands) {
    if (B.depth <= 0.005) continue;
    const mid = (B.y0 + B.y1) / 2;
    const gaps = union([...bandGaps(fit, B), ...doors.filter((o) => o.lo < mid && o.hi > mid).map((o): [number, number] => [o.s - o.w / 2 - 0.1, o.s + o.w / 2 + 0.1]), ...w.taken.filter(() => B.y0 < q.y0 + 4).map((t): [number, number] => [t[0], t[1]])]);
    k.m.paint(B.surf, 0, k.gr);
    for (const [a, z] of outside(B.s0, B.s1, gaps)) {
      if (z - a < 0.05) continue;
      const p = a < 0.01 ? -B.depth : a, r = z > e.len - 0.01 ? e.len + B.depth : z;
      if (k.lod > 1) k.m.wall(e, a, z, B.y0, B.y1, a, B.y0 - q.y0, B.depth);
      else if (k.bw?.band(k.m, q, w, B, p, r)) k.m.paint(B.surf, 0, k.gr);
      else k.m.relief(e, p, r, B.y0, B.y1, B.depth, k.lod === 1);
    }
  }
}


function portal(k: Shop, w: Wall, p: Portal, floor: number) {
  const { m, lod } = k, e = w.e;
  const H = p.top - floor;
  if (p.arch && H > 2.6) archHead(m, e, p.s0, p.s1, floor + 1.2, p.top, p.vault, lod ? 6 : 12, w.style.ground?.wall ?? w.style.wall, dim(w.style.wall, 0.75));
  else if (p.trim && lod === 0) m.paint(w.style.trim).relief(e, p.s0 - 0.2, p.s1 + 0.2, p.top, p.top + 0.3, 0.06);
}

function pave(b: MeshBuf, a: XZ, c: XZ, e: XZ, ground: (x: number, z: number) => number, depth: number) {
  const len = (p: XZ, q: XZ) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2, ab = len(a, c), bc = len(c, e), ca = len(e, a);
  if (depth < 10 && Math.max(ab, bc, ca) > 16) {
    if (bc >= ab && bc >= ca) [a, c, e] = [c, e, a]; else if (ca >= ab && ca >= bc) [a, c, e] = [e, a, c];
    const mid: XZ = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    pave(b, a, mid, e, ground, depth + 1); pave(b, mid, c, e, ground, depth + 1);
    return;
  }
  q4(b, [a, c, e].map(([x, z]): P3 => [x, ground(x, z) + 0.06, z]), [0, 1, 0]);
}

export function hollows(k: Shop, q: Mass, d: Detail, foot: number) {
  for (const h of d.hollows ?? []) for (const b of [k.col ?? k.m]) {
    if (h.hall) { drawHall(b, h, Math.min(foot, q.y0), !!k.col, k.lod); continue; }
    const g = d.style.ground ?? d.style, wall: Surf = g.glass !== undefined ? plain(0x8f8b84, S.concrete) : g.wall;
    b.paint(h.dark ? plain(0x1c1d1f, S.concrete) : dim(wall, 0.8), 0, k.gr);
    for (const l of h.sides) b.wall(l.e, l.s0, l.s1, Math.min(foot, q.y0), h.top, l.s0, 0);
    b.paint(plain(h.dark ? 0x161718 : 0x77746e, S.concrete));
    for (const r of h.roof) q4(b, r.map(([x, z]): P3 => [x, h.top, z]), [0, -1, 0]);
    if (b === k.m && !h.road) {
      b.paint(plain(h.dark ? 0x2c2d2f : 0x55575a, S.concrete));
      for (const r of h.roof) for (let i = 1; i < r.length - 1; i++) pave(b, r[0], r[i], r[i + 1], h.ground, 0);
      drawApron(b, h.pieces, h.ground, k.lod);
    }
    b.paint(h.postSurf);
    for (const [x, z] of h.posts) b.box(x, foot, z, 0.35, h.top - foot, 0.35, d.roof.box.ux, d.roof.box.uz, 3);
    dressCarport(k, h);
  }
}


export function gapsAt(w: Wall, y: number, margin = 0.15): [number, number][] | undefined {
  const cuts = w.fit?.cuts.filter((c) => !c.coat && c.y0 - margin < y && c.y1 + margin > y);
  return cuts?.length ? cuts.map((c) => [c.s0 / w.e.len, c.s1 / w.e.len]) : undefined;
}

export function fittings(k: Shop, q: Mass, d: Detail, w: Wall, fit: Fit, foot: number, doors: { s: number; w: number; lo: number; hi: number }[] = []) {
  for (const p of fit.panels) {
    if (p.depth < 0 && drawLoggia(k.m, k.col, q, w.e, p, foot, k.gr)) continue;
    const i = fit.cuts.findIndex((c) => c.s0 === p.s0 && c.s1 === p.s1 && c.y1 === (p.loft?.from ?? p.y1) && !c.coat);
    panel(k, q, w.e, p, i < 0 ? [] : fit.cuts.slice(i + 1), foot);
  }
  for (const D of fit.dormers) dormer(k, d, w, D);
  for (const B of fit.bows) bow(k, d, w, B, foot);
  if (k.col) { for (const b of fit.balconies) if (b.access) balcony(k, w, b); for (const s of fit.shades) cover(k, w.e, s); for (const c of fit.crests) crest(k, q, d, w, c); return; }
  if (fit.bands.length) bands(k, q, w, fit, doors);
  if (fit.balconies.length) { cladLoggias(q, w); if (k.lod < 2) joinLoggias(d); }
  for (const b of fit.balconies) if (k.lod < 2 || b.kind !== 'balcony' || b.access) balcony(k, w, b);
  for (const s of fit.shades) cover(k, w.e, s);
  for (const c of fit.crests) crest(k, q, d, w, c);
  drawGableTrim(k.m, w.e, fit, k.lod, k.gr);
  for (const p of fit.portals) if (w.runs.some((r) => r.s1 > p.s0 + 0.1 && r.s0 < p.s1 - 0.1 && r.hide < p.top - 1)) { const fl = d.hollows?.find((h) => h.top === p.top)?.floor ?? q.y0; portal(k, w, p, fl); if (p.arch && p.top - fl > 2.6) k.bw?.arch(k.m, w, p.s0, p.s1, fl + 1.2, p.top); }
}
