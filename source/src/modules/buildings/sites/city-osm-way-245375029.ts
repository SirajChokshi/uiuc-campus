import { SURF, at, edgeAB, pt2, shade, type Detail, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0eee6 };
const STONE: Surf = { s: SURF.stone, c: 0xcfc6b2 };
const DECK: Surf = { s: SURF.wood, c: 0x8d8578 };
const CEIL: Surf = { s: SURF.plain, c: 0xcfcabd };
const STEEL: Surf = { s: SURF.metal, c: 0x6e625c };
const SIDING: Surf = { s: SURF.siding, c: 0xe4e0d6 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2c2e };

const FLOOR = 0.85, HEAD = 3.35, EAVE = 3.65, RIDGE = 4.3;

const X0 = 1161.5, ZF = -474.7, XE = 1171.6, ZN = -483.4;
const OUT: XZ[] = [[X0, ZF], [1168.9, ZF], [XE, -477.4], [XE, ZN]];
const IN: XZ[] = [[1161.5, -477.2], [1166.2, -477.2], [1166.2, -476.8], [1167.6, -476.8], [1169.2, -478.4], [1169.2, ZN]];
const PLAN: XZ[] = [...OUT, ...[...IN].reverse()];
const POSTS: number[][] = [[0.12, 0.62, 2.25, 2.75, 5.05, 7.3], [0.1, 1.91, 3.72], [0.1, 2.05, 4.0, 5.88]];

const S0 = 0.3, S1 = 3.1;
const ring = (pts: XZ[]) => pts.map((p, i) => edgeAB(p, pts[(i + 1) % pts.length]));
const p3 = (p: XZ, y: number): P3 => [p[0], y, p[1]];

function flat(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, both = false) {
  k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
  if (both) k.m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);
}

function porch(k: MassSite) {
  const { m, lod } = k, b = k.model.base, fl = b + FLOOR, hd = b + HEAD, ev = b + EAVE, rg = b + RIDGE;
  const roof = k.detail.style.roof, brick = k.detail.style.wall;
  const runs = OUT.slice(0, -1).map((p, i) => edgeAB(p, OUT[i + 1]));
  const ends = [edgeAB(IN[0], OUT[0]), edgeAB(OUT[3], IN[5])];
  if (lod === 2) { farPorch(k); return; }
  m.paint(brick);
  for (const e of [...runs, ...ends]) m.wall(e, 0, e.len, b - 0.6, fl, 0, 0);
  m.paint(DECK).cap([PLAN], fl);
  if (lod < 2) {
    m.paint(DARK);
    if (!lod)
    for (const e of runs) for (const s of D.spaced(0.4, e.len - 0.4, 2.3)) if (!(e === runs[0] && s < S1 + 0.5)) flat(k, e, s - 0.4, s + 0.4, fl - 0.55, fl - 0.2, 0.02);
    m.paint(WHITE);
    for (const e of runs) if (lod) flat(k, e, 0, e.len, fl - 0.1, fl, 0.05); else m.relief(e, 0, e.len, fl - 0.1, fl, 0.05, true);
  }
  const st = runs[0], g = k.groundY(1163.2, -473.6);
  m.paint(DECK);
  for (let i = 0; i < 3; i++) m.ebox(st, S0, S1, g - 0.3, fl - ((fl - g) * (i + 1)) / 4, 0.3 * i, 0.3 * (i + 1), 1);
  m.paint(CEIL).cap([PLAN], ev, true);
  const o = 0.3, A: XZ = [X0 - o, ZF + o], B: XZ = [1169.02, ZF + o], C: XZ = [XE + o, -477.28], Dd: XZ = [XE + o, ZN - 0.1];
  const a2: XZ = [X0 + 0.6, -476.6], b2: XZ = [1168.2, -476.6], c2: XZ = [1169.7, -478.1], d2: XZ = [1169.7, ZN + 0.6];
  m.paint(roof);
  m.faceTo([p3(A, ev), p3(B, ev), p3(b2, rg), p3(a2, rg)], 0, 1, 0);
  m.faceTo([p3(B, ev), p3(C, ev), p3(c2, rg), p3(b2, rg)], 0, 1, 0);
  m.faceTo([p3(C, ev), p3(Dd, ev), p3(d2, rg), p3(c2, rg)], 0, 1, 0);
  m.faceTo([p3(A, ev), p3(a2, rg), p3([X0 - o, -477.2], ev)], 0, 1, 0);
  m.faceTo([p3(Dd, ev), p3(d2, rg), p3([1169.2, ZN - 0.1], ev)], 0, 1, 0);
  m.faceTo([p3(a2, rg), p3(b2, rg), p3([1167.6, -476.8], rg), p3([1166.2, -477.2], rg), p3([X0 + 0.6, -477.2], rg)], 0, 1, 0);
  m.faceTo([p3(b2, rg), p3(c2, rg), p3([1169.2, -478.4], rg), p3([1167.6, -476.8], rg)], 0, 1, 0);
  m.faceTo([p3(c2, rg), p3(d2, rg), p3([1169.2, ZN + 0.6], rg), p3([1169.2, -478.4], rg)], 0, 1, 0);
  m.paint(WHITE);
  const lip: XZ[] = [[X0 - o, -477.2], A, B, C, Dd, [1169.2, ZN - 0.1]];
  if (lod < 2) for (let i = 0; i < lip.length - 1; i++) { const e = edgeAB(lip[i], lip[i + 1]); m.wall(e, 0, e.len, ev - 0.16, ev, 0, 0); }
  if (lod < 2) m.cap([lip], ev - 0.16, true);

  const gs0 = -0.05, gs1 = 2.92, gc = (gs0 + gs1) / 2, gy = ev + 0.2, gp = ev + 1.15;
  m.paint(WHITE).faceTo([at(st, gs0 + 0.1, gy, 0.05), at(st, gs1 - 0.1, gy, 0.05), at(st, gc, gp - 0.08, 0.05)], st.nx, 0, st.nz);
  m.paint(roof);
  for (const s of [gs0 - 0.1, gs1 + 0.1]) m.faceTo([at(st, s, gy - 0.05, 0.35), at(st, gc, gp, 0.35), at(st, gc, gp, -1.9), at(st, s, gy - 0.05, -0.6)], 0, 1, 0);
  m.faceTo([at(st, gs0 - 0.1, ev + 0.02, 0.4), at(st, gs1 + 0.1, ev + 0.02, 0.4), at(st, gs1 + 0.1, gy, 0), at(st, gs0 - 0.1, gy, 0)], 0, 1, 0);
  if (lod < 2) {
    m.paint(WHITE);
    for (const s of [gs0 - 0.1, gs1 + 0.1]) m.faceTo([at(st, s, gy - 0.2, 0.36), at(st, gc, gp - 0.15, 0.36), at(st, gc, gp, 0.36), at(st, s, gy - 0.05, 0.36)], st.nx, 0, st.nz);
  }
  if (lod === 0) {
    m.paint({ s: SURF.plain, c: 0xa9a498 });
    for (let i = 0; i < 6; i++) {
      const q = (j: number, rr: number) => at(st, gc + Math.cos((j / 6) * Math.PI) * rr, gy + Math.sin((j / 6) * Math.PI) * rr, 0.07);
      m.faceTo([q(i, 0.7), q(i + 1, 0.7), q(i + 1, 0.64), q(i, 0.64)], st.nx, 0, st.nz);
    }
    for (let i = 1; i < 6; i++) {
      const t = (i / 6) * Math.PI, c = Math.cos(t), n = Math.sin(t);
      m.faceTo([at(st, gc - n * 0.025, gy, 0.07), at(st, gc + n * 0.025, gy, 0.07), at(st, gc + c * 0.65 + n * 0.025, gy + n * 0.65, 0.07), at(st, gc + c * 0.65 - n * 0.025, gy + n * 0.65, 0.07)], st.nx, 0, st.nz);
    }
  }

  m.paint(WHITE);
  const all: [Edge, number[]][] = [...runs.map((e, i): [Edge, number[]] => [e, POSTS[i]]), [ends[0], [0.05, ends[0].len - 0.12]], [ends[1], [0.12, ends[1].len - 0.05]]];
  const inset = -0.12;
  for (const [e, ps] of all) {
    const end = e === ends[0] || e === ends[1];
    if (lod === 2) flat(k, e, 0, e.len, hd, ev, inset);
    else if (lod) flat(k, e, 0, e.len, hd + 0.12, ev, inset, true);
    else m.ebox(e, 0, e.len, hd + 0.12, ev, inset - 0.07, inset + 0.07, 2);
    ps.forEach((s, i) => {
      if (end || (e !== runs[0] && i === 0)) return;
      const [x, z] = pt2(e, s, inset);
      if (lod === 2) { if (i % 2 === 0 || e !== runs[0]) flat(k, e, s - 0.08, s + 0.08, fl, hd, inset); return; }
      if (lod === 1) { flat(k, e, s - 0.08, s + 0.08, fl, hd + 0.12, inset); return; }
      m.box(x, fl, z, 0.2, 0.75, 0.2, e.tx, e.tz, 1);
      m.cyl(x, fl + 0.75, z, 0.08, 0.06, 1.35, 5, false);
      m.box(x, fl + 2.1, z, 0.17, hd - fl - 1.98, 0.17, e.tx, e.tz, 2);
      if (k.close) { m.cyl(x, fl + 0.95, z, 0.07, 0.11, 0.08, 5, false); m.cyl(x, fl + 1.03, z, 0.11, 0.07, 0.08, 5, false); }
    });
    if (lod === 2) continue;
    for (let i = 0; i + 1 < ps.length; i++) {
      const s0 = ps[i] + 0.08, s1 = ps[i + 1] - 0.08, L = s1 - s0;
      if (e === runs[0] && i === 1) {
        const c = (s0 + s1) / 2, r = L / 2, y = hd - 0.45, n = lod ? 4 : 8;
        for (let j = 0; j < n; j++) {
          const t0 = (j / n) * Math.PI, t1 = ((j + 1) / n) * Math.PI;
          const q = (t: number, rr: number) => at(e, c + Math.cos(t) * rr, y + Math.sin(t) * rr * 0.75, inset);
          const f = [q(t0, r), q(t1, r), q(t1, r - 0.09), q(t0, r - 0.09)];
          m.faceTo(f, e.nx, 0, e.nz); m.faceTo(f, -e.nx, 0, -e.nz);
        }
        continue;
      }
      const lo = hd - 0.22;
      if (lod) continue;
      flat(k, e, s0, s1, lo, lo + 0.07, inset, true);
      const n = Math.max(1, Math.round(L / 0.32));
      for (let j = 1; j < n; j++) { const s = s0 + (L * j) / n; flat(k, e, s - 0.03, s + 0.03, lo + 0.06, hd + 0.12, inset, true); }
      if (L < 1) { flat(k, e, s0, s1, lo - 0.4, lo - 0.34, inset, true); continue; }
      for (const [s, d] of [[s0, 1], [s1, -1]]) {
        if ((end && e === ends[0] && d === 1) || (e === ends[1] && d === -1)) continue;
        const f = [at(e, s, lo, inset), at(e, s + d * 0.36, lo, inset), at(e, s + d * 0.1, lo - 0.1, inset), at(e, s, lo - 0.36, inset)];
        for (const tri of [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]) { m.faceTo(tri, e.nx, 0, e.nz); m.faceTo(tri, -e.nx, 0, -e.nz); }
      }
    }
  }
}

function farPorch(k: MassSite) {
  const { m } = k, b = k.model.base, fl = b + FLOOR, ev = b + EAVE, rg = b + RIDGE;
  const runs = OUT.slice(0, -1).map((p, i) => edgeAB(p, OUT[i + 1]));
  m.paint(k.detail.style.wall);
  for (const e of runs) m.wall(e, 0, e.len, b - 0.6, fl, 0, 0);
  m.paint(WHITE);
  runs.forEach((e, i) => { for (const s of i ? [] : [0.1, e.len - 0.1]) flat(k, e, s - 0.1, s + 0.1, fl, ev, -0.1); });
  m.paint(k.detail.style.roof);
  m.faceTo([p3(OUT[0], ev), p3(OUT[1], ev), p3([1167.6, -476.8], rg), p3([X0, -477.2], rg)], 0, 1, 0);
  m.faceTo([p3(OUT[1], ev), p3(OUT[2], ev), p3([1169.2, -478.4], rg), p3([1167.6, -476.8], rg)], 0, 1, 0);
  m.faceTo([p3(OUT[2], ev), p3(OUT[3], ev), p3([1169.2, ZN], rg), p3([1169.2, -478.4], rg)], 0, 1, 0);
}

function porchSolid(k: MassSite) {
  const { m } = k, b = k.model.base, fl = b + FLOOR, ev = b + EAVE;
  for (const e of ring(PLAN)) m.wall(e, 0, e.len, b - 0.6, fl, 0, 0);
  m.cap([PLAN], fl);
  m.cap([PLAN], ev, true);
  const st = edgeAB(OUT[0], OUT[1]), g = k.groundY(1163.2, -473.6);
  m.faceTo([at(st, S0, fl, 0), at(st, S1, fl, 0), at(st, S1, g, 1.1), at(st, S0, g, 1.1)], 0, 1, 0);
  OUT.slice(0, -1).forEach((p, i) => {
    const e = edgeAB(p, OUT[i + 1]);
    for (const s of POSTS[i]) { const [x, z] = pt2(e, s, -0.12); m.box(x, fl, z, 0.18, ev - fl, 0.18, 1, 0, 3); }
  });
}

function fireEscape(k: MassSite, solid = false) {
  const { m, lod } = k, b = k.model.base, far = lod === 2;
  const e = edgeAB([BX0, -485.1], [BX0 + 6, -485.1]);
  const A = (s: number, y: number, n: number) => at(e, s, y, -n);
  const both = (f: P3[], x: number, y: number, z: number) => { m.faceTo(f, x, y, z); m.faceTo(f, -x, -y, -z); };
  const box = (s0: number, s1: number, y0: number, y1: number, n0: number, n1: number, open = 0) => m.ebox(e, s0, s1, y0, y1, -n1, -n0, open);
  const g = k.groundY(1173.5, -486), top = b + 7.1, step = (top - g) / 3, y2 = top - step, y1 = top - 2 * step;
  const W0 = 0.9, W1 = 1.75, E0 = 3.35, E1 = 4.2, MID = 1.0, N = 2.0;
  m.paint(STEEL);
  const decks = [[0, E1, 0.1, MID, top], [E0, E1, MID, N, top], [W0, W1, 0, N, y2], [E0, E1, 0, N, y1]];
  for (const [s0, s1, n0, n1, y] of decks) {
    if (far) continue;
    if (lod && !solid) { both([A(s0, y, n0), A(s1, y, n0), A(s1, y, n1), A(s0, y, n1)], 0, 1, 0); both([A(s0, y - 0.2, n0), A(s1, y - 0.2, n0), A(s1, y, n0), A(s0, y, n0)], 0, 0, 1); continue; }
    box(s0, s1, y - 0.14, y, n0, n1);
  }
  for (const s of [W0 + 0.07, E1 - 0.07]) for (const n of [0.07, N - 0.07]) {
    if (far) continue;
    if (lod && !solid) { both([A(s - 0.08, g - 0.3, n), A(s + 0.08, g - 0.3, n), A(s + 0.08, top + 1, n), A(s - 0.08, top + 1, n)], 0, 0, 1); both([A(s, g - 0.3, n - 0.08), A(s, g - 0.3, n + 0.08), A(s, top + 1, n + 0.08), A(s, top + 1, n - 0.08)], 1, 0, 0); continue; }
    box(s - 0.07, s + 0.07, g - 0.3, top + (solid ? 0 : 1.0), n - 0.07, n + 0.07, 1);
  }
  const flights = [[E0, top, W1, y2, MID, N], [W1, y2, E0, y1, 0.05, MID], [E0, y1, W0 + 0.3, g, MID, N]];
  if (solid) {
    for (const [s0, a, s1, c, n0, n1] of flights) m.faceTo([A(s0, a, n0), A(s1, c, n0), A(s1, c, n1), A(s0, a, n1)], 0, 1, 0);
    return;
  }
  const ge = edgeAB([BX0, -483.4], [BX0, -488]);
  if (!far) {
    m.paint(WHITE).wall(ge, 1.8, 2.8, top, top + 2.0, 0, 0, 0.06);
    m.paint({ s: SURF.plain, c: 0xcfcac0 }).wall(ge, 1.9, 2.7, top, top + 1.9, 0, 0, 0.08);
    m.paint({ s: SURF.glass, c: 0x3a4448 }).wall(ge, 2.05, 2.55, top + 1.1, top + 1.7, 0, 0, 0.1);
  }
  m.paint(STEEL);
  const bar = (s0: number, a: number, s1: number, c: number, n: number, t: number) => both([A(s0, a, n), A(s1, c, n), A(s1, c + t, n), A(s0, a + t, n)], 0, 0, 1);
  for (const [s0, a, s1, c, n0, n1] of flights) {
    const slope = [A(s0, a, n0), A(s1, c, n0), A(s1, c, n1), A(s0, a, n1)];
    if (far) continue;
    if (lod) m.faceTo(slope, 0, 1, 0);
    else for (let i = 0; i < 8; i++) {
      const u = s0 + ((s1 - s0) * i) / 8, v = s0 + ((s1 - s0) * (i + 1)) / 8, y = a + ((c - a) * (i + 0.5)) / 8;
      both([A(u, y, n0), A(v, y, n0), A(v, y, n1), A(u, y, n1)], 0, 1, 0);
    }
    for (const n of [n0, n1]) {
      if (lod && n === MID) continue;
      bar(s0, a - 0.2, s1, c - 0.2, n, 0.24);
      bar(s0, a + 0.9, s1, c + 0.9, n, 0.07);
      if (!lod) for (const t of [0.03, 0.5, 0.97]) { const s = s0 + (s1 - s0) * t, y = a + (c - a) * t; flat(k, e, s - 0.03, s + 0.03, y, y + 0.92, -n, true); }
    }
  }
  if (far) return;
  if (!lod) for (const [a, c] of [[g, y1], [y1, y2], [y2, top]]) {
    both([A(E1, a, 0.1), A(E1, a + 0.06, 0.1), A(E1, c, N - 0.1), A(E1, c - 0.06, N - 0.1)], 1, 0, 0);
  }
  const rail = (s0: number, n0: number, s1: number, n1: number, y: number) => {
    const q = edgeAB(pt2(e, s0, -n0), pt2(e, s1, -n1));
    if (lod && y < top) return;
    flat(k, q, 0, q.len, y + 0.95, y + 1.03, 0, true);
    if (lod) return;
    if (y === top) flat(k, q, 0, q.len, y + 0.5, y + 0.55, 0, true);
    const c = Math.max(1, Math.round(q.len / 0.6));
    for (let i = 0; i <= c; i++) { const s = (q.len * i) / c; flat(k, q, s - 0.025, s + 0.025, y, y + 0.95, 0, true); }
  };
  rail(0.1, 0.1, E1, 0.1, top); rail(E1, 0.1, E1, N, top); rail(E0, N, E1, N, top); rail(0.1, MID, E0, MID, top);
  rail(W0, 0, W0, N, y2); rail(W0, 0, W1, 0, y2); rail(W0, N, W1, N, y2);
  rail(E1, 0, E1, N, y1); rail(E0, 0, E1, 0, y1); rail(E0, N, E1, N, y1);
}

function sash(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, n = 1, arch = false, rows = 2) {
  const { m, lod } = k;
  if (lod === 2) return;
  const sw = w / n;
  const win: Win = { ...k.model.detail![0].style.win, mode: 1, floorH: h + 0.4, w: sw, h, sill: 0.2, recess: 0.06, cols: 1, rows, barred: true, trimBits: 0, frame: WHITE.c, frameW: 0.07, group: 1, uneven: 0, lift: h < 1.6 ? 0.9 : 0.25 };
  m.paint(WHITE, k.kit.id(`sutton|${sw.toFixed(2)}|${h.toFixed(2)}|${rows}`, win), sw).wall(e, c - w / 2, c + w / 2, y, y + h, 0, 0.2, 0.03);
  if (lod) return;
  m.paint(WHITE);
  if (!arch) { m.paint(STONE).wall(e, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.16, y, 0, 0, 0.05); return; }
  for (let i = 0; i <= n; i++) { const s = c - w / 2 + i * sw; m.wall(e, s - 0.05, s + 0.05, y - 0.04, y + h + 0.05, 0, 0, 0.05); }
  m.wall(e, c - w / 2, c + w / 2, y + h - 0.04, y + h + 0.05, 0, 0, 0.05);
  m.paint(STONE).relief(e, c - w / 2 - 0.1, c + w / 2 + 0.1, y - 0.16, y, 0.1, true);
  if (arch) head(k, e, c, y + h + 0.04, w / 2 + 0.1);
}

function head(k: MassSite, e: Edge, c: number, y: number, hw: number) {
  const wall = k.detail.style.wall, n = 4;
  k.m.paint({ s: wall.s, c: shade(wall.c, 0.82) });
  for (let i = 0; i < n; i++) {
    const u0 = -1 + (2 * i) / n, u1 = -1 + (2 * (i + 1)) / n, r0 = 0.14 * (1 - u0 * u0), r1 = 0.14 * (1 - u1 * u1);
    k.m.wall(e, c + u0 * hw, c + u1 * hw, y + r0 - 0.04, y + r0 + 0.2, 0, 0, 0.04, y + r1 + 0.2, y + r1 - 0.04);
  }
}

function bay(k: MassSite) {
  const { m, lod } = k, b = k.model.base, top = b + 7.0;
  if (lod === 2) return;
  const S = edgeAB([1169.4, -483.4], [BX0, -484.6]), C = edgeAB([BX0, -484.6], [BX0, -486.8]), Nn = edgeAB([BX0, -486.8], [1169.4, -488]);
  for (const e of [S, Nn]) { sash(k, e, e.len / 2, b + 1.35, 0.85, 1.75, 1, true); sash(k, e, e.len / 2, b + 4.75, 0.85, 1.7, 1, true); }
  sash(k, C, C.len / 2, b + 1.35, 1.3, 1.8, 1, true, 1);
  sash(k, C, C.len / 2, b + 4.75, 0.95, 1.7, 1, true);
  m.paint(WHITE);
  for (const [z, d] of [[-483.4, -1], [-488, 1]]) {
    const cz = z, cx = BX0;
    m.faceTo([[1169.4, top, cz], [cx, top, cz], [cx, top, cz + d * 1.2]], 0, -1, 0);
    for (const e of [d < 0 ? edgeAB([1169.4, cz], [cx, cz]) : edgeAB([cx, cz], [1169.4, cz]), d < 0 ? edgeAB([cx, cz], [cx, cz + d * 1.2]) : edgeAB([cx, cz + d * 1.2], [cx, cz])]) {
      const corner = (e.nz > 0.5 || e.nx > 0.5 && d > 0) ? e.len : 0, dir = corner ? -1 : 1;
      flat(k, e, 0, e.len, top - 0.25, top, 0, true);
      if (lod) continue;
      const wallEnd = corner ? 0 : e.len, f = [at(e, wallEnd, top - 0.25, 0), at(e, wallEnd - dir * 0.75, top - 0.25, 0), at(e, wallEnd - dir * 0.25, top - 0.45, 0), at(e, wallEnd, top - 0.95, 0)];
      for (const t of [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]) { m.faceTo(t, e.nx, 0, e.nz); m.faceTo(t, -e.nx, 0, -e.nz); }
    }
    if (!lod) { m.box(cx, top - 0.6, cz, 0.16, 0.6, 0.16, 1, 0, 2); m.cyl(cx, top - 0.8, cz, 0.02, 0.09, 0.2, 6, false); }
  }
  const W = edgeAB([WX, -488], [WX, -483.4]);
  sash(k, W, 2.3, b + 7.5, 1.3, 1.2, 2);
}

const WEST: number[][] = [
  [1.0, 3.3, 0.9, 1.9, 1],
  [3.2, 1.75, 1.7, 1.6, 2], [4.9, 1.75, 0.8, 1.6, 1], [6.2, 1.4, 0.85, 1.95, 1], [7.4, 2.65, 0.45, 0.6, 1], [8.3, 2.65, 0.45, 0.6, 1], [10.9, 1.4, 0.85, 1.95, 1],
  [3.2, 4.8, 1.7, 1.6, 2], [4.9, 4.8, 0.8, 1.6, 1], [6.2, 4.8, 0.8, 1.6, 1], [7.6, 4.8, 0.8, 1.6, 1], [9.4, 4.8, 0.8, 1.6, 1], [11.6, 4.8, 1.0, 1.3, 1],
];

function westWall(k: MassSite) {
  const { m, lod } = k, b = k.model.base, e = edgeAB([WX, NZ], [WX, -478]);
  if (lod === 2) return;
  for (const [c, y, w, h, n] of WEST) if (!lod || w > 0.5) sash(k, e, c, b + y, w, h, n);
  const c = 11.6, y = b + 6.15, R = 0.55;
  const fan = (r: number, o: number) => m.faceTo(Array.from({ length: 7 }, (_, i) => at(e, c + Math.cos((i / 6) * Math.PI) * r, y + Math.sin((i / 6) * Math.PI) * r, o)), e.nx, 0, e.nz);
  m.paint(WHITE); fan(R, 0.04);
  m.paint({ s: SURF.glass, c: 0x4a4a52 }); fan(R - 0.1, 0.06);
  if (lod) return;
  for (const [s, w] of [[3.2, 1.5], [4.9, 0.7], [6.2, 0.7], [7.85, 1.2], [11.0, 0.7]]) {
    m.paint(WHITE).wall(e, s - w / 2 - 0.06, s + w / 2 + 0.06, b + 0.2, b + 0.95, 0, 0, 0.09);
    m.paint({ s: SURF.glass, c: 0x3a4448 }).wall(e, s - w / 2, s + w / 2, b + 0.26, b + 0.9, 0, 0, 0.11);
  }
}

function northWall(k: MassSite) {
  const b = k.model.base, e = edgeAB([EX, NZ], [WX, NZ]);
  sash(k, e, 1.8, b + 4.8, 1.7, 1.6, 2); sash(k, e, 5.8, b + 4.8, 0.9, 1.6); sash(k, e, 9.8, b + 4.8, 1.7, 1.6, 2);
  sash(k, e, 1.6, b + 1.35, 0.9, 1.7); sash(k, e, 4.4, b + 1.35, 0.9, 1.7);
}

function heads(k: MassSite) {
  if (k.lod > 0) return;
  const { m } = k, b = k.model.base;
  for (const w of D.windows(k, k.detail.walls)) {
    if (w.height < 1 || (k.mass.part === 0 && w.wall.e.nz < -0.9)) continue;
    const e = w.wall.e, shingled = k.mass.part === 2 && w.y0 > b + 6.9;
    m.paint(shingled ? WHITE : STONE).relief(e, w.s0 - 0.1, w.s1 + 0.1, w.y0 - 0.16, w.y0, 0.1, k.mass.part === 0);
    if (shingled || k.mass.part === 0 || w.wall.e.nx < -0.9) continue;
    head(k, e, w.s, w.y0 + w.height, w.width / 2 + 0.1);
  }
}

function courses(k: MassSite) {
  const { m, lod } = k, b = k.model.base, top = k.mass.y1, p = k.mass.part;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const r of w.runs) {
      if (r.hide >= top - 0.1) continue;
      if (p !== 2 && p !== 4 && !(p === 0 && e.nz > 0.9 && e.a[1] < -480)) {
        m.paint(WHITE);
        if (lod === 2) continue;
        const f0 = p === 3 ? top - 0.3 : top - 0.5;
        if (lod) flat(k, e, r.s0, r.s1, f0, top, 0.04); else m.relief(e, r.s0, r.s1, f0, top, 0.05);
      }
      if (!lod && p !== 4 && p !== 3 && r.hide < b + 0.9) {
        m.paint(STONE);
        const cuts: [number, number][] = k.doors.filter((d) => d.wall === w).map((d) => [d.s - 0.65, d.s + 0.65]);
        if (p === 2 && e.nz > 0.9) cuts.push([X0 - e.a[0], 99]);
        if (p === 0 && e.nx > 0.9) cuts.push([-1, e.a[1] - ZN]);
        if (p === 0 && e.nz < -0.9) cuts.push([5.9, 99]);
        cuts.sort((x, y) => x[0] - y[0]);
        let s = r.s0;
        for (const [c0, c1] of [...cuts, [r.s1, r.s1]]) {
          const end = Math.min(r.s1, c0);
          if (end - s > 0.2) { if (lod) flat(k, e, s, end, b + 0.95, b + 1.15, 0.04); else m.relief(e, s, end, b + 0.95, b + 1.15, 0.06, true); }
          s = Math.max(s, c1);
        }
      }
    }
  }
  if (p === 2 && lod < 2) {
    const e = edgeAB([WX, FZ], [PX, FZ]);
    m.paint(WHITE).relief(e, 4.75, 5.85, b + 2.7, b + 3.12, 0.05, true);
    m.paint({ s: SURF.glass, c: 0x3a4448 }).wall(e, 4.82, 5.78, b + 2.76, b + 3.06, 0, 0, 0.07);
    const xAt = (y: number) => WX + (y - LOW) / KW;
    m.paint(WHITE).faceTo([[xAt(6.7), b + 6.7, FZ + 0.05], [PX, b + 6.7, FZ + 0.05], [PX, b + 7.3, FZ + 0.05], [xAt(7.3), b + 7.3, FZ + 0.05]], 0, 0, 1);
    if (!lod) m.relief(e, xAt(7.0) - WX, PX - WX, b + 6.98, b + 7.08, 0.1, true);
  }
}

const BX0 = 1170.6, WX = 1157.6, EX = 1169.2, PX = 1166.2, FZ = -477.2, NZ = -491.8, BACK = -485.7;
const LOW = 3.2, PEAK = 10.7, RX = WX + 0.586 * (EX - WX), KW = (PEAK - LOW) / (RX - WX), KE = (PEAK - LOW) / (EX - RX);
const slide = (x: number) => (x < RX ? LOW + (x - WX) * KW : PEAK - (x - RX) * KE);
const PAV: XZ[] = [[PX, -476.8], [1167.6, -476.8], [EX, -478.4], [EX, -483.4], [PX, -483.4]];

function reshape(model: Model) {
  const b = model.base, of = (p: number): Detail | undefined => model.detail?.[model.masses.findIndex((q) => q.part === p)];
  const P = (x: number, y: number, z: number): P3 => [x, b + y, z];
  const strip = (a: P3, c: P3, ox: number, oz: number, drop: number, rake = false) => ({ q: [a, c, [c[0] + ox, c[1] - drop, c[2] + oz], [a[0] + ox, a[1] - drop, a[2] + oz]] as P3[], rake });
  const main = of(0), cross = of(1), cat = of(2), pav = of(3);
  if (cross) {
    const h = 7.0, t = 10.5, z0 = -483.4, z1 = -488, zc = -485.7, surf = cross.gables?.find((g) => g.surf)?.surf ?? { s: SURF.shingle, c: 0xece9e2 };
    const ee = edgeAB([BX0, z0], [BX0, z1]), we = edgeAB([WX, z1], [WX, z0]);
    cross.gables = undefined;
    cross.roof = { ...cross.roof, top: b + t, ridges: [[P(WX, t, zc), P(BX0, t, zc)]],
      faces: [[P(WX, h, z0), P(BX0, h, z0), P(BX0, t, zc), P(WX, t, zc)], [P(BX0, h, z1), P(WX, h, z1), P(WX, t, zc), P(BX0, t, zc)]],
      walls: [{ e: ee, pts: [P(BX0, h, z0), P(BX0, h, z1), P(BX0, t, zc)], surf }, { e: we, pts: [P(WX, h, z1), P(WX, h, z0), P(WX, t, zc)], surf }],
      eaves: [strip(P(BX0, h, z0), P(BX0, t, zc), 0.4, 0, 0, true), strip(P(BX0, t, zc), P(BX0, h, z1), 0.4, 0, 0, true), strip(P(WX, h, z1), P(WX, t, zc), -0.4, 0, 0, true), strip(P(WX, t, zc), P(WX, h, z0), -0.4, 0, 0, true),
        strip(P(EX, h, z0), P(BX0, h, z0), 0, 0.3, 0.25), strip(P(BX0, h, z1), P(EX, h, z1), 0, -0.3, 0.25)],
      heightAt: (_x, z) => b + h + (t - h) * Math.max(0, 1 - Math.abs(z - zc) / 2.3) };
  }
  if (main) {
    const h = 7.0, t = 10.3, cx = (WX + EX) / 2, z0 = -478.0, r0 = z0 - 5.0, r1 = NZ + 5.0;
    const c = [P(WX, h, z0), P(EX, h, z0), P(EX, h, NZ), P(WX, h, NZ)], r = [P(cx, t, r0), P(cx, t, r1)];
    main.roof = { ...main.roof, top: b + t, ridges: [[r[0], r[1]]],
      faces: [[c[0], c[1], r[0]], [c[1], c[2], r[1], r[0]], [c[2], c[3], r[1]], [c[3], c[0], r[0], r[1]]],
      eaves: [strip(P(WX, h, z0), P(1159.4, h, z0), 0, 0.35, 0.2), strip(c[2], c[3], 0, -0.4, 0.22), strip(P(EX, h, -488), P(EX, h, NZ), 0.4, 0, 0.22), strip(P(WX, h, NZ), P(WX, h, -488), -0.4, 0, 0.22), strip(P(WX, h, -483.4), P(WX, h, z0), -0.4, 0, 0.22)],
      heightAt: (x, z) => b + h + (t - h) * Math.max(0, Math.min(1, Math.min(x - WX, EX - x) / 5.8, Math.min(z0 - z, z - NZ) / 5)) };
  }
  if (cat) {
    const xe = PX + 0.6, fe = edgeAB([WX, FZ], [EX, FZ]), be = edgeAB([EX, BACK], [WX, BACK]);
    const L = (x: number, z: number) => P(x, slide(x), z);
    cat.roof = { ...cat.roof, ridges: [[L(RX, BACK), L(RX, FZ)]],
      faces: [[L(WX, FZ), L(RX, FZ), L(RX, BACK), L(WX, BACK)], [L(RX, FZ), L(xe, FZ), L(xe, BACK), L(RX, BACK)]],
      walls: [{ e: fe, pts: [P(WX, LOW, FZ), P(RX, LOW, FZ), L(RX, FZ)] }, { e: fe, pts: [P(RX, LOW, FZ), P(xe, LOW, FZ), L(xe, FZ), L(RX, FZ)] },
        { e: be, pts: [P(xe, 6.9, BACK), P(RX, 6.9, BACK), L(RX, BACK), L(xe, BACK)] }, { e: be, pts: [P(RX, 6.9, BACK), P(WX + (6.9 - LOW) / KW, 6.9, BACK), L(RX, BACK)] }],
      eaves: [strip(L(WX - 0.3, FZ), L(RX, FZ), 0, 0.35, 0, true), strip(L(RX, FZ), L(PX, FZ), 0, 0.35, 0, true), strip(L(WX, -478.0), L(WX, FZ), -0.3, 0, 0.3 * KW)] };
  }
  if (pav) {
    const h = 7.0, apex = P(1167.3, 10.0, -479.4), apex2 = P(1167.3, 10.0, -480.6);
    const c = PAV.map(([x, z]) => P(x, h, z));
    pav.roof = { ...pav.roof, top: apex[1], ridges: [[apex, apex2]], walls: [],
      faces: [[c[0], c[1], apex], [c[1], c[2], apex], [c[2], c[3], apex2, apex], [c[3], c[4], apex2], [c[4], c[0], apex, apex2]],
      eaves: [strip(c[0], c[1], 0, 0.35, 0.15), strip(c[1], c[2], 0.25, 0.25, 0.15), strip(c[2], c[3], 0.35, 0, 0.15)] };
  }
}

function dormer(k: MassSite, e: Edge, y0: number, y1: number, back: number, wall: Surf) {
  const { m, lod } = k, L = e.len, roof = k.detail.style.roof;
  m.paint(wall);
  m.wall(e, 0, L, y0, y1, 0, 0);
  m.faceTo([at(e, 0, y0, 0), at(e, 0, y1, 0), at(e, 0, y1, -back)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, L, y0, 0), at(e, L, y1, 0), at(e, L, y1, -back)], e.tx, 0, e.tz);
  m.paint(roof);
  const o = 0.15, r = at(e, L / 2, y1 + 0.6, -0.6), r2 = at(e, L / 2, y1 + 0.6, -back - 0.5);
  m.faceTo([at(e, -o, y1, o), at(e, L + o, y1, o), r], 0, 1, 0);
  m.faceTo([at(e, -o, y1, o), r, r2, at(e, -o, y1, -back)], 0, 1, 0);
  m.faceTo([at(e, L + o, y1, o), r, r2, at(e, L + o, y1, -back)], 0, 1, 0);
  if (lod === 2) return;
  m.paint(WHITE).wall(e, -o, L + o, y1 - 0.1, y1, 0, 0, o);
  k.pane(e, 0.28, L - 0.28, y1 - 1.2, y1 - 0.2, 0.03, { ...k.detail.style.win, frame: WHITE.c });
}

function shed(k: MassSite, e: Edge, y0: number, y1: number, back: number) {
  const { m, lod } = k, L = e.len, up = y1 + 0.35;
  if (lod === 2) return;
  m.paint(SIDING);
  m.wall(e, 0, L, y0, y1, 0, 0);
  m.faceTo([at(e, 0, y0, 0), at(e, 0, y1, 0), at(e, 0, up, -back), at(e, 0, y0, -back)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, L, y0, 0), at(e, L, y1, 0), at(e, L, up, -back), at(e, L, y0, -back)], e.tx, 0, e.tz);
  m.paint(k.detail.style.roof).faceTo([at(e, -0.12, y1, 0.15), at(e, L + 0.12, y1, 0.15), at(e, L + 0.12, up, -back), at(e, -0.12, up, -back)], 0, 1, 0);
  m.paint(WHITE).wall(e, -0.12, L + 0.12, y1 - 0.12, y1, 0, 0, 0.15);
  sash(k, e, L / 2, y1 - 1.25, 0.75, 1.0);
}

function towerBand(k: MassSite) {
  if (k.lod === 2) return;
  const { m } = k, b = k.model.base, e = edgeAB([1159.4, -478], [1163.6, -478]);
  const end = WX + (7.0 - LOW) / KW - 1159.4 + 0.3;
  m.paint(WHITE);
  if (k.lod) flat(k, e, 0, end, b + 6.5, b + 7.1, 0.05); else m.relief(e, 0, end, b + 6.5, b + 7.1, 0.08);
  m.paint(k.detail.style.roof).faceTo([at(e, 0, b + 7.1, 0.3), at(e, end, b + 7.1, 0.3), at(e, end, b + 7.3, 0), at(e, 0, b + 7.3, 0)], 0, 1, 0);
}

export default {
  id: 'osm:way/245375029',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.doors ?? []) if (d.main || (d.wall.e.nx > 0.9 && pt2(d.wall.e, d.s)[1] > ZN)) { d.ground = model.base + FLOOR; d.rise = 0; d.kind = 'flush'; }
    reshape(model);
  },
  draw(k) {
    const p = k.mass.part;
    if (p === 0) {
      porch(k);
      westWall(k); northWall(k);
      shed(k, edgeAB([1158.1, -478.8], [1159.4, -478.8]), k.model.base + 7.0, k.model.base + 8.6, 2.4);
      k.m.paint({ s: SURF.stucco, c: 0xa89a88 });
      if (k.lod < 2) k.m.box(1164.0, k.model.base + 9, -482.0, 0.7, 3.0, 0.7, 1, 0, 1);
      if (k.lod < 2) k.m.paint(STONE).box(1164.0, k.model.base + 12.0, -482.0, 0.82, 0.12, 0.82);
    }
    if (p === 1) { fireEscape(k); bay(k); shed(k, edgeAB([1158.6, -483.8], [1158.6, -482.2]), k.model.base + 7.2, k.model.base + 9.0, 2.0); }
    const b = k.model.base;
    if (p === 3 && k.lod < 2) {
      dormer(k, edgeAB([1166.65, -477.4], [1167.95, -477.4]), b + 7.3, b + 9.0, 1.5, { s: SURF.shingle, c: 0x6e4c3c });
      dormer(k, edgeAB([1168.6, -480.6], [1168.6, -482.0]), b + 7.3, b + 9.0, 1.5, { s: SURF.siding, c: 0xe4e0d6 });
    }
    if (p === 4) towerBand(k);
    if (p === 4 && k.lod < 2) D.cornice(k, k.detail.walls, { kind: 'modillion', h: 0.4, d: 0.4, pitch: 0.5, color: WHITE });
    if (p === 3 && k.lod === 0) D.cornice(k, D.outerWalls(k), { kind: 'classic', h: 0.3, d: 0.25, color: WHITE });
    if (p <= 4) { courses(k); heads(k); }
  },
  collide(k) {
    if (k.mass.part === 0) porchSolid(k);
    if (k.mass.part === 1) fireEscape(k, true);
  },
} satisfies Site;
