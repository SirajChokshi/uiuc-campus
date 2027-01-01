import { SURF, at, pt2, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type MeshBuf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const PIERS: Record<string, number[]> = {"E": [5.6, 16, 19.1, 21.9, 24.6, 30.4, 34.1, 39.9, 42, 51.1, 53.9, 56.5], "N": [5.1, 10.9, 17.1, 22.9, 27.6, 30.4, 35.1, 40.9], "W": [5.1, 10.9, 14.6, 17.4, 23.4, 29.4, 32.4, 38.4, 42.6, 45.4, 49.1, 54.9], "S": [5.12, 12.38, 19.62, 26.88, 34.12, 41.38]};
const CONC = { s: SURF.concrete, c: 0xa89c88 };
const SLAB = { s: SURF.concrete, c: 0xa39d92 };
const RAIL = 0xc4c8ca;
const T0 = 23.6, T1 = 36.6, OUT = 2.4, FL = 2.8;

function rail(k: MassSite, e: Edge, A: P3, C: P3) {
  const m = k.m, h = 0.9, len = Math.hypot(C[0] - A[0], C[2] - A[2]);
  const us = (C[0] - A[0]) / len, uo = (C[2] - A[2]) / len, nx = -uo * e.tx + us * e.nx, nz = -uo * e.tz + us * e.nz;
  const q = (t: number, up: number) => at(e, A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t + up, A[2] + (C[2] - A[2]) * t);
  const strip = (t0: number, t1: number, lo: number, hi: number) => {
    const f = [q(t0, lo), q(t1, lo), q(t1, hi), q(t0, hi)];
    m.faceTo(f, nx, 0, nz); m.faceTo(f, -nx, 0, -nz);
  };
  if (k.col) { strip(0, 1, 0, h); return; }
  if (k.lod === 2) return;
  m.paint({ s: SURF.metal, c: RAIL });
  strip(0, 1, h - 0.07, h); strip(0, 1, 0.1, 0.15);
  if (k.lod === 1) return;
  const n = Math.round(len / 0.16), w = 0.016 / len;
  for (let i = 0; i <= n; i++) strip(i / n - w, i / n + w, 0.1, h);
}

function terrace(k: MassSite) {
  const d = k.doors.find((o) => o.wall.side === 'W');
  if (!d || d.rise < 0.5) return;
  const w = d.wall, top = d.ground + d.rise + 0.01, a = T1 - FL, b = T0 + FL;
  const opt = { top, ground: d.ground, landing: OUT, tread: 0.3, rail: 'iron' as const, railColor: RAIL, color: SLAB };
    const f0 = D.steps(k, w, { ...opt, s0: T0, s1: b, rails: 'left' });
  const f1 = D.steps(k, w, { ...opt, s0: a, s1: T1, rails: 'right' });
  k.m.paint(SLAB).ebox(w.e, b, a, d.ground - 0.6, top, 0, OUT, 1);
  rail(k, w.e, [b - 0.08, top, OUT - 0.08], [a + 0.08, top, OUT - 0.08]);
  for (const [f, s] of [[f0, b - 0.08], [f1, a + 0.08]] as const) if (f) rail(k, w.e, [s, top, OUT - 0.08], [s, d.ground + 0.17, f.end]);
}


const Y0 = 12.4, Y1 = 37.8, YD = 11.4, DROP = 0.88;
const PAD = [20.2, 31.2, 2.4, 10.5];
const GATE = [31.6, 33.4];
const APRON = { s: SURF.concrete, c: 0xa9a498 };
const RUBBER = { s: SURF.gravel, c: 0x8e4a3c };
const MULCH = { s: SURF.gravel, c: 0x5e4a38 };
const IRON = { s: SURF.metal, c: 0x1c1d1f };
const paint = (c: number): Surf => ({ s: SURF.plain, c });
const POST = paint(0x2f5d46), TAN = paint(0xc9b48c), BLUE = paint(0x2f6aa3), YEL = paint(0xd9a92e), RED = paint(0xa8392c);

function frame(k: MassSite, e: Edge, F: number) {
  const m = k.m, col = !!k.col, lod = col ? 0 : k.lod;
  const P = (s: number, h: number, o: number) => at(e, s, F + h, o);
  const dir = (ds: number, dO: number): [number, number] => [e.tx * ds + e.nx * dO, e.tz * ds + e.nz * dO];
  return {
    m, col, lod, P,
    use(c: Surf) { m.paint(c); },
    ground(s: number, o: number) { const [x, z] = pt2(e, s, o); return k.groundY(x, z) - F; },
    box(s0: number, s1: number, h0: number, h1: number, o0: number, o1: number, under = false) {
      const [x, , z] = P((s0 + s1) / 2, 0, (o0 + o1) / 2);
      m.box(x, F + h0, z, s1 - s0, h1 - h0, o1 - o0, e.tx, e.tz, under ? 0 : 1);
    },
    top(s0: number, s1: number, o0: number, o1: number, h: number, h1 = h) { m.faceTo([P(s0, h, o0), P(s1, h1, o0), P(s1, h1, o1), P(s0, h, o1)], 0, 1, 0); },
    front(s0: number, s1: number, h0: number, h1: number, o: number, both = false, sign = 1) {
      const q = [P(s0, h0, o), P(s1, h0, o), P(s1, h1, o), P(s0, h1, o)];
      m.faceTo(q, e.nx * sign, 0, e.nz * sign); if (both) m.faceTo(q, -e.nx * sign, 0, -e.nz * sign);
    },
    side(s: number, o0: number, o1: number, h0: number, h1: number, both = false, sign = 1) {
      const q = [P(s, h0, o0), P(s, h0, o1), P(s, h1, o1), P(s, h1, o0)];
      m.faceTo(q, e.tx * sign, 0, e.tz * sign); if (both) m.faceTo(q, -e.tx * sign, 0, -e.tz * sign);
    },
    face(q: [number, number, number][], ds: number, dh: number, dO: number, both = false) {
      const [x, z] = dir(ds, dO), w = q.map(([s, h, o]) => P(s, h, o));
      m.faceTo(w, x, dh, z); if (both) m.faceTo(w, -x, -dh, -z);
    },
    beam(a: [number, number, number], b: [number, number, number], w: number) { m.beam(P(...a), P(...b), w); },
    cyl(s: number, o: number, h: number, r0: number, r1: number, up: number, n = 8, cap = true) { const [x, y, z] = P(s, h, o); m.cyl(x, y, z, r0, r1, up, n, cap); },
  };
}
type Fr = ReturnType<typeof frame>;

function fence(f: Fr, a: [number, number], b: [number, number], h = 1.5) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), us = (b[0] - a[0]) / len, uo = (b[1] - a[1]) / len;
  const q = (t: number, y: number): [number, number, number] => [a[0] + us * t, y, a[1] + uo * t];
  const strip = (t0: number, t1: number, y0: number, y1: number) => f.face([q(t0, y0), q(t1, y0), q(t1, y1), q(t0, y1)], -uo, 0, us, !f.col);
  if (f.col) { strip(0, len, -0.5, h); return; }
  f.use(IRON);
  if (f.lod) { strip(0, len, h - 0.1, h); strip(0, len, 0.12, 0.2); }
  else { strip(0, len, h - 0.16, h - 0.1); strip(0, len, h - 0.42, h - 0.37); strip(0, len, 0.12, 0.17); }
  const bays = Math.max(1, Math.round(len / 2.4));
  for (let i = 0; i <= bays; i++) {
    const [s, , o] = q((len * i) / bays, 0);
    if (f.lod) strip((len * i) / bays - 0.05, (len * i) / bays + 0.05, 0, h + 0.05);
    else f.box(s - 0.045, s + 0.045, 0, h + 0.06, o - 0.045, o + 0.045);
  }
  if (f.lod) return;
  const n = Math.round(len / 0.15);
  for (let i = 1; i < n; i++) { const t = (len * i) / n; strip(t - 0.014, t + 0.014, 0.08, h); }
}

function slide(f: Fr, s: number, o: number, h: number, ds: number, dO: number, run: number, c: Surf) {
  const w = 0.32, ps = -dO, po = ds;
  const path: [number, number][] = f.lod || f.col ? [[0, h], [run, 0.3], [run + 0.5, 0.28]] : [[0, h], [run * 0.2, h - 0.12], [run * 0.75, 0.45], [run, 0.3], [run + 0.55, 0.28]];
  const q = (t: number, y: number, x: number): [number, number, number] => [s + ds * t + ps * x, y, o + dO * t + po * x];
  f.use(c);
  for (let i = 0; i + 1 < path.length; i++) {
    const [t0, y0] = path[i], [t1, y1] = path[i + 1];
    f.face([q(t0, y0, -w), q(t0, y0, w), q(t1, y1, w), q(t1, y1, -w)], ds * 0.5, 1, dO * 0.5, !f.col && !f.lod);
    if (f.col || f.lod === 2) continue;
    for (const x of [-w, w]) f.face([q(t0, y0, x), q(t1, y1, x), q(t1, y1 + 0.2, x * 1.15), q(t0, y0 + 0.2, x * 1.15)], ps * x, 0.2, po * x, true);
  }
  if (!f.col && !f.lod) { f.use(POST); const [a, , b] = q(run, 0, 0); f.box(a - 0.05, a + 0.05, 0, 0.3, b - 0.05, b + 0.05); }
}

function tower(f: Fr, s: number, o: number, h: number, open: string, roof: Surf, panel: Surf) {
  const r = 0.75, up = h + 1.95;
  if (f.col) { f.box(s - r, s + r, 0, h, o - r, o + r); return; }
  f.use(paint(0x4a4d50));
  if (f.lod === 2) f.top(s - r, s + r, o - r, o + r, h); else f.box(s - r, s + r, h - 0.12, h, o - r, o + r, !f.lod);
  f.use(POST);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const a = s + i * r, b = o + j * r;
    if (f.lod === 2) { if (i === j) f.front(a - 0.08, a + 0.08, 0, up, b, true); }
    else if (f.lod) { f.front(a - 0.06, a + 0.06, 0, up, b, true); f.side(a, b - 0.06, b + 0.06, 0, up, true); }
    else f.cyl(a, b, 0, 0.06, 0.06, up, 6, false);
  }
  f.use(roof);
  const R = r + 0.15, apex: [number, number, number] = [s, up + 0.75, o];
  const c: [number, number, number][] = [[s - R, up, o - R], [s + R, up, o - R], [s + R, up, o + R], [s - R, up, o + R]];
  const out = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < 4; i++) f.face([c[i], c[(i + 1) % 4], apex], out[i][0], 1, out[i][1]);
  if (!f.lod) f.face(c, 0, -1, 0);
  if (f.lod === 2) return;
  f.use(panel);
  if (!open.includes('n')) f.front(s - r, s + r, h + 0.1, h + 0.85, o - r, true);
  if (!open.includes('s')) f.front(s - r, s + r, h + 0.1, h + 0.85, o + r, true);
  if (!open.includes('w')) f.side(s - r, o - r, o + r, h + 0.1, h + 0.85, true);
  if (!open.includes('e')) f.side(s + r, o - r, o + r, h + 0.1, h + 0.85, true);
}

function climber(f: Fr) {
  const o = 5.6, A = 24.2, B = 27.4, ha = 1.0, hb = 1.4;
  tower(f, A, o, ha, 'we', BLUE, YEL);
  tower(f, B, o, hb, 'wse', RED, BLUE);
  const a = A + 0.75, b = B - 0.75;
  f.use(paint(0x4a4d50));
  f.face([[a, ha, o - 0.45], [b, hb, o - 0.45], [b, hb, o + 0.45], [a, ha, o + 0.45]], 0, 1, 0, !f.col);
  if (!f.col && f.lod < 2) {
    f.use(YEL);
    for (const x of [-0.45, 0.45]) {
      if (f.lod) { f.face([[a, ha + 0.1, o + x], [b, hb + 0.1, o + x], [b, hb + 0.8, o + x], [a, ha + 0.8, o + x]], 0, 0, x, true); continue; }
      f.beam([a, ha + 0.85, o + x], [b, hb + 0.85, o + x], 0.06);
      for (let i = 1; i < 8; i++) { const t = i / 8, s = a + (b - a) * t, y = ha + (hb - ha) * t; f.front(s - 0.025, s + 0.025, y, y + 0.85, o + x, true); }
    }
  }
  slide(f, A - 0.75, o, ha, -1, 0, 2.2, TAN);
  slide(f, B, o + 0.75, hb, 0, 1, 2.6, YEL);
  const s0 = B + 0.75, s1 = s0 + 1.6;
  if (f.col) { f.face([[s0, hb, o - 0.4], [s0, hb, o + 0.4], [s1, 0, o + 0.4], [s1, 0, o - 0.4]], 0.5, 1, 0); return; }
  if (f.lod) { f.use(paint(0x4a4d50)); f.face([[s0, hb, o - 0.4], [s0, hb, o + 0.4], [s1, 0.1, o + 0.4], [s1, 0.1, o - 0.4]], 0.5, 1, 0, true); }
  else {
    for (let i = 1; i < 7; i++) { const t = i / 7, s = s0 + 1.6 * t, y = hb * (1 - t); f.use(paint(0x4a4d50)); f.box(s - 0.13, s + 0.13, y - 0.04, y, o - 0.4, o + 0.4, true); }
    f.use(POST);
    for (const x of [-0.42, 0.42]) { f.beam([s0, hb - 0.05, o + x], [s1, 0, o + x], 0.07); f.beam([s0, hb + 0.8, o + x], [s1, 0.8, o + x], 0.05); f.beam([s1, 0, o + x], [s1, 0.82, o + x], 0.06); }
  }
}

function shed(f: Fr, s0: number, s1: number, o0: number, o1: number, h: number, rise: number, wall: Surf, roof: Surf, door: number) {
  const mid = (s0 + s1) / 2;
  if (f.col) { f.box(s0, s1, 0, h + rise / 2, o0, o1); return; }
  f.use(wall); f.box(s0, s1, 0, h, o0, o1);
  for (const [o, g] of [[o0, -1], [o1, 1]]) f.face([[s0, h, o], [s1, h, o], [mid, h + rise, o]], 0, 0, g);
  f.use(roof);
  for (const [s, g] of [[s0 - 0.12, -1], [s1 + 0.12, 1]]) f.face([[s, h - 0.06, o0 - 0.12], [s, h - 0.06, o1 + 0.12], [mid, h + rise + 0.03, o1 + 0.12], [mid, h + rise + 0.03, o0 - 0.12]], g, 1, 0, !f.lod);
  if (f.lod === 2) return;
  const s = door > 0 ? s1 + 0.02 : s0 - 0.02, c = (o0 + o1) / 2;
  f.use(paint(0x4b4640)); f.side(s, c - 0.5, c + 0.5, 0, h - 0.15, false, door);
}

function table(f: Fr, s: number, o: number) {
  if (f.col) { f.box(s - 0.9, s + 0.9, 0, 0.65, o - 0.4, o + 0.4); return; }
  f.use({ s: SURF.wood, c: 0x8a6a4a });
  if (f.lod) { f.top(s - 0.9, s + 0.9, o - 0.4, o + 0.4, 0.65); return; }
  f.box(s - 0.9, s + 0.9, 0.6, 0.66, o - 0.4, o + 0.4, true);
  for (const x of [-0.65, 0.65]) f.box(s - 0.9, s + 0.9, 0.36, 0.41, o + x - 0.13, o + x + 0.13, true);
  f.use(IRON);
  for (const x of [-0.65, 0.65]) { f.box(s + x - 0.03, s + x + 0.03, 0.32, 0.36, o - 0.7, o + 0.7); f.box(s + x - 0.03, s + x + 0.03, 0, 0.6, o - 0.05, o + 0.05); }
}

function lowGlass(k: MassSite, w: Wall, f: Fr, F: number) {
  if (f.col) return;
  const p = w.fit?.panels.find((q) => q.win && q.id && q.n === 4 && q.y0 < k.mass.y0 + 1);
  if (!p?.win) return;
  const top = p.y0 + p.win.sill + 0.06, lo = F + 0.2, h = top - lo, o = 0.09;
  const id = k.kit.id('yard-glass', { ...p.win, floorH: h, h, sill: 0, recess: 0.08, deep: false, rows: 1 });
  k.m.paint(p.wall, id, p.bw).wall(w.e, p.s0, p.s1, lo, top, p.bw, 0, o);
  f.use(SLAB);
  if (!f.lod) f.box(p.s0, p.s1, 0, 0.2, 0, o + 0.05); else f.front(p.s0, p.s1, 0, 0.2, o);
}

function landing(f: Fr, d: Door, inward: number, top: number) {
  const n = 5, r = top / n, t = 0.32, deep = 1.7;
  const outer = d.s - inward * 0.9, inner = inward > 0 ? Y0 + 0.3 : Y1 - 0.3;
  const span = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
  const end = inner + inward * (n - 1) * t;
  f.use(SLAB);
  const [a, b] = span(outer, inner);
  if (f.col || f.lod) {
    f.top(a, b, 0, deep, top);
    const foot = inner + inward * n * t;
    f.face([[inner, top, 0], [inner, top, deep], [foot, 0, deep], [foot, 0, 0]], inward * 0.5, 1, 0);
    f.face([[outer, -1, deep], [foot, -1, deep], [foot, 0, deep], [inner, top, deep], [outer, top, deep]], 0, 0, 1);
    f.side(outer, 0, deep, -1, top, false, -inward);
  } else {
    f.box(a, b, -1, top, 0, deep);
    for (let i = 1; i < n; i++) { const [p, q] = span(inner, inner + inward * i * t); f.box(p, q, -0.2, top - i * r, 0, deep); }
  }
  if (f.lod === 2) return;
  const o = deep - 0.08, x0 = outer + inward * 0.08;
  f.use({ s: SURF.metal, c: RAIL });
  const g: [number, number, number][] = [[x0, top, o], [inner, top, o], [inner, top + 0.95, o], [x0, top + 0.95, o]];
  if (f.col) { f.face(g, 0, 0, 1); f.side(x0, 0, o, top, top + 0.95); return; }
  f.front(Math.min(x0, inner), Math.max(x0, inner), top + 0.88, top + 0.95, o, true);
  f.side(x0, 0.05, o, top + 0.88, top + 0.95, true);
  f.face([[inner, top + 0.88, o], [end, r + 0.88, o], [end, r + 0.95, o], [inner, top + 0.95, o]], 0, 0, 1, true);
  if (f.lod) return;
  for (const [s, y] of [[x0, top], [inner, top], [end, r]]) f.box(s - 0.025, s + 0.025, y, y + 0.95, o - 0.025, o + 0.025);
  f.box(x0 - 0.025, x0 + 0.025, top, top + 0.95, 0.05, 0.1);
  const L = Math.abs(inner - x0), m = Math.round(L / 0.16);
  for (let i = 1; i < m; i++) { const s = x0 + (inward * L * i) / m; f.front(s - 0.015, s + 0.015, top + 0.08, top + 0.9, o, true); }
  for (let i = 1; i < 10; i++) { const p = 0.08 + ((o - 0.08) * i) / 10; f.side(x0, p - 0.015, p + 0.015, top + 0.08, top + 0.9, true); }
  for (let i = 1; i < 8; i++) { const u = i / 8, s = inner + (end - inner) * u, y = top + (r - top) * u; f.front(s - 0.015, s + 0.015, y + 0.1, y + 0.9, o, true); }
}

function yard(k: MassSite) {
  const doors = k.doors.filter((d) => d.wall.side === 'S' && d.rise > 0.3);
  if (doors.length !== 2) return;
  const w = doors[0].wall, [p0, p1, q0, q1] = PAD;
  let F = k.mass.y0 - DROP;
  for (const s of [Y0, Y1]) for (let o = 0; o <= YD; o += 1.9) { const [x, z] = pt2(w.e, s, o); F = Math.max(F, k.groundY(x, z) + 0.08); }
  F = Math.min(F, k.mass.y0 - 0.5);
  const f = frame(k, w.e, F);
  lowGlass(k, w, f, F);
  for (const d of doors) landing(f, d, d.s < (Y0 + Y1) / 2 ? 1 : -1, d.ground + d.rise + 0.01 - F);

  const M = 9.6;
  f.use(APRON);
  if (f.col) f.top(Y0, Y1, 0, YD, 0);
  else {
    f.top(Y0, p0, 0, M, 0); f.top(p1, Y1, 0, YD, 0); f.top(p0, p1, 0, q0, 0); f.top(p0, p1, q1, YD, 0);
    f.use(RUBBER); f.top(p0, p1, q0, q1, 0);
    f.use(MULCH); f.top(Y0, p0, M, YD, 0);
  }
  f.use({ s: SURF.concrete, c: 0x8d887e });
  const curb = 0.1, th = 0.25;
  const edge = (s0: number, s1: number, o0: number, o1: number) => { if (f.lod === 2 && !f.col) return; f.box(s0, s1, -1.2, curb, o0, o1); };
  edge(Y0 - th, Y0, 0, YD + th); edge(Y1, Y1 + th, 0, YD + th);
  edge(Y0, GATE[0], YD, YD + th); edge(GATE[1], Y1, YD, YD + th);
  if (f.lod === 2 && !f.col) f.front(Y0, Y1, -0.8, 0, YD);
  else {
    const fall = Math.max(0, -f.ground((GATE[0] + GATE[1]) / 2, YD + 0.4));
    f.box(GATE[0], GATE[1], -1.2, 0, YD, YD + 0.05);
    if (fall > 0.12) f.box(GATE[0], GATE[1], -1.2, -fall / 2, YD + 0.05, YD + 0.4);
  }
  if (f.lod < 2 || f.col) {
    const c = th / 2;
    fence(f, [Y0 - c, 1.7], [Y0 - c, YD + c]);
    fence(f, [Y1 + c, 1.7], [Y1 + c, YD + c]);
    fence(f, [Y0 - c, YD + c], [GATE[0], YD + c]);
    fence(f, [GATE[1], YD + c], [Y1 + c, YD + c]);
    if (!f.lod) fence(f, [GATE[1], YD + c], [GATE[1], YD - 1.8]);
  }
  climber(f);
  shed(f, 12.8, 14.8, 5.2, 8.8, 1.9, 0.6, { s: SURF.siding, c: 0x6f6a60 }, paint(0x3c3d40), 1);
  if (f.lod < 2 || f.col) {
    shed(f, 35.4, 37.2, 8.6, 10.6, 1.3, 0.7, paint(0xc8b48e), paint(0x3f5f78), -1);
    table(f, 17.4, 7.0);
    f.use({ s: SURF.wood, c: 0x7a5c40 });
    if (f.col) f.box(33.9, 36.3, 0, 0.3, 4.6, 7.0);
    else {
      if (f.lod) f.box(33.9, 36.3, 0, 0.2, 4.6, 7.0);
      else { f.box(33.9, 36.3, 0, 0.3, 4.6, 4.75); f.box(33.9, 36.3, 0, 0.3, 6.85, 7.0); f.box(33.9, 34.05, 0, 0.3, 4.75, 6.85); f.box(36.15, 36.3, 0, 0.3, 4.75, 6.85); }
      f.use({ s: SURF.gravel, c: 0xb8a684 }); f.top(34.05, 36.15, 4.75, 6.85, 0.22);
    }
  }
  if (f.col || f.lod) return;
  for (const [x, z] of [[-1171.4, 2352.4], [-1152.5, 2352.5]]) {
    const dx = x - w.e.a[0], dz = z - w.e.a[1], s = dx * w.e.tx + dz * w.e.tz, o = dx * w.e.nx + dz * w.e.nz;
    f.use(SLAB); f.cyl(s, o, 0, 0.85, 0.85, 0.3, 12);
    f.use(MULCH); f.cyl(s, o, 0.3, 0.72, 0.72, 0.02, 12);
  }
}

function leanBody(k: MassSite) {
    if (k.index !== 0) return;
    terrace(k);
    yard(k);
    if (k.lod === 2) return;
    const y0 = k.mass.y0, top = k.mass.y1 - 0.7;
    for (const w of k.detail.walls) {
      if (w.ring || !w.side) continue;
      k.m.paint(CONC);
      for (const s of PIERS[w.side] ?? []) k.m.relief(w.e, s - 0.2, s + 0.2, w.side === 'S' ? y0 + 2.8 : y0 - 0.8, top, 0.22, k.lod > 0);
      if (k.lod === 0) {
        k.m.paint({ s: SURF.plain, c: 0x857a68 });
        for (let s = 3; s < w.e.len; s += 3) k.m.wall(w.e, s - 0.02, s + 0.02, k.mass.y1 - 0.72, k.mass.y1 - 0.03, s, 0, 1.61);
      }
    }
}



interface LeanTile { i: number; s0: number; s1: number; y0: number; y1: number; u: number; w: number; key: string; paint: number; id: number; bay: number; flat?: boolean }
const LEAN_E = 0.004;

function leanStart(k: MassSite) {
  const { f, idx } = k.m, B = k.model.box, R = 13;
  let i = k.m.ni;
  while (i >= 3) {
    const q = idx[i - 3] * 10;
    if (f[q] < B.minX - R || f[q] > B.maxX + R || f[q + 2] < B.minZ - R || f[q + 2] > B.maxZ + R) break;
    i -= 3;
  }
  return i;
}

function leanDrop(m: MeshBuf, from: number, gone: Uint8Array) {
  const idx = m.idx;
  let o = from;
  for (let i = from; i < m.ni; i += 3) {
    if (gone[(i - from) / 3]) continue;
    idx[o++] = idx[i]; idx[o++] = idx[i + 1]; idx[o++] = idx[i + 2];
  }
  m.ni = o;
}

function leanWalls(k: MassSite, from: number, gone: Uint8Array) {
  const m = k.m, E = LEAN_E;
  if (m.facade) return;
  const walls = k.detail.walls.filter((w) => w.fit?.cuts.length && !w.arc);
  if (!walls.length) return;
  const lists: LeanTile[][] = walls.map(() => []);
  const f = m.f, idx = m.idx, c = m.c;
  const niches = walls.flatMap((w, j) => w.fit!.panels.filter((p) => p.depth < -0.01 && p.depth > -0.3 && !p.entered && !p.win).map((p) => ({ j, e: w.e, p })));
  if (niches.length) for (let i = from; i < m.ni; i += 3) {
    const A = idx[i] * 10;
    for (const { j, e, p } of niches) {
      let ok = true, deep = false;
      for (let h = 0; h < 3 && ok; h++) {
        const q = idx[i + h] * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
        ok = s > p.s0 - E && s < p.s1 + E && o > p.depth - E && o < E && f[q + 1] > p.y0 - E && f[q + 1] < p.y1 + E;
        if (o < p.depth + E) deep = true;
      }
      if (!ok || !deep) continue;
      gone[(i - from) / 3] = 1;
      if (Math.abs(f[A + 3] - e.nx) < 1e-3 && Math.abs(f[A + 5] - e.nz) < 1e-3 && idx[i + 2] === idx[i] + 2) {
        const v = idx[i], C = A + 20, s0 = (f[A] - e.a[0]) * e.tx + (f[A + 2] - e.a[1]) * e.tz, s1 = (f[C] - e.a[0]) * e.tx + (f[C + 2] - e.a[1]) * e.tz;
        const paint = ((c[v * 4] << 16) | (c[v * 4 + 1] << 8) | c[v * 4 + 2]) * 256 + c[v * 4 + 3];
        lists[j].push({ i, s0, s1, y0: f[A + 1], y1: f[C + 1], u: f[A + 6] - s0, w: f[A + 7] - f[A + 1], paint, id: 0, bay: f[A + 8], key: `${paint}`, flat: true });
      }
      break;
    }
  }
  for (let i = from; i + 6 <= m.ni; i += 3) {
    const v = idx[i];
    if (gone[(i - from) / 3]) continue;
    if (idx[i + 1] !== v + 1 || idx[i + 2] !== v + 2 || idx[i + 3] !== v || idx[i + 4] !== v + 2 || idx[i + 5] !== v + 3) continue;
    i += 3;
    const A = v * 10, C = A + 20;
    if (f[A + 4] !== 0 || f[A + 9] < 0 || f[A + 1] !== f[A + 11] || f[C + 1] !== f[C + 11]) continue;
    for (let j = 0; j < walls.length; j++) {
      const e = walls[j].e;
      if (Math.abs(f[A + 3] - e.nx) > 1e-3 || Math.abs(f[A + 5] - e.nz) > 1e-3) continue;
      const dx = f[A] - e.a[0], dz = f[A + 2] - e.a[1];
      if (Math.abs(dx * e.nx + dz * e.nz) > E) continue;
      const s0 = dx * e.tx + dz * e.tz, s1 = (f[C] - e.a[0]) * e.tx + (f[C + 2] - e.a[1]) * e.tz, y0 = f[A + 1], y1 = f[C + 1];
      if (s0 < -E || s1 > e.len + E || s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || y1 > k.top + E) continue;
      if (Math.abs(f[C + 6] - f[A + 6] - (s1 - s0)) > 0.02 || Math.abs(f[C + 7] - f[A + 7] - (y1 - y0)) > 0.02) continue;
      const p = v * 4, id = f[A + 9], paint = ((c[p] << 16) | (c[p + 1] << 8) | c[p + 2]) * 256 + c[p + 3], u = f[A + 6] - s0, w = f[A + 7] - y0;
      lists[j].push({ i: i - 3, s0, s1, y0, y1, u, w, paint, id, bay: f[A + 8], key: id ? `${paint},${id},${f[A + 8]},${Math.round(u * 50)},${Math.round(w * 50)}` : `${paint}` });
      break;
    }
  }
  const axis = (a: number[]) => { a.sort((p, q) => p - q); const o: number[] = []; for (const x of a) if (!o.length || x - o[o.length - 1] > E) o.push(x); return o; };
  const find = (a: number[], x: number) => { let lo = 0, hi = a.length - 1; while (lo < hi) { const h = (lo + hi) >> 1; if (a[h] < x - E) lo = h + 1; else hi = h; } return lo; };
  const put = (w: Wall, t: LeanTile, s0: number, s1: number, y0: number, y1: number) => m.paint({ c: Math.floor(t.paint / 256), s: t.paint % 256 }, t.id, t.bay).wall(w.e, s0, s1, y0, y1, s0 + t.u, y0 + t.w);
  walls.forEach((w, j) => {
    const L = lists[j], keep = () => { for (const t of L) if (t.flat) put(w, t, t.s0, t.s1, t.y0, t.y1); };
    if (L.length < 3) return keep();
    const xs = axis(L.flatMap((t) => [t.s0, t.s1])), ys = axis(L.flatMap((t) => [t.y0, t.y1])), nx = xs.length - 1, ny = ys.length - 1;
    if (nx < 1 || ny < 1 || nx * ny > 20000) return keep();
    const G: (LeanTile | undefined)[] = new Array(nx * ny);
    for (const t of L) {
      const a = find(xs, t.s0), b = find(xs, t.s1), p = find(ys, t.y0), q = find(ys, t.y1);
      for (let y = p; y < q; y++) for (let x = a; x < b; x++) { if (G[y * nx + x]) return keep(); G[y * nx + x] = t; }
    }
    const lay = (up: boolean) => {
      const used = new Uint8Array(nx * ny), out: [number, number, number, number, LeanTile][] = [];
      const N1 = up ? ny : nx, N2 = up ? nx : ny, cell = (a: number, b: number) => (up ? a * nx + b : b * nx + a);
      for (let b = 0; b < N2; b++) for (let a = 0; a < N1; a++) {
        const t = G[cell(a, b)];
        if (!t || used[cell(a, b)]) continue;
        const same = (a2: number, b2: number) => { const h = cell(a2, b2); return !used[h] && G[h]?.key === t.key; };
        let a1 = a + 1; while (a1 < N1 && same(a1, b)) a1++;
        let b1 = b + 1;
        grow: while (b1 < N2) { for (let h = a; h < a1; h++) if (!same(h, b1)) break grow; b1++; }
        for (let y = b; y < b1; y++) for (let x = a; x < a1; x++) used[cell(x, y)] = 1;
        out.push(up ? [b, b1, a, a1, t] : [a, a1, b, b1, t]);
      }
      return out;
    };
    const one = lay(false), two = lay(true), best = two.length < one.length ? two : one;
    if (best.length >= L.length) return keep();
    for (const t of L) { gone[(t.i - from) / 3] = 1; gone[(t.i - from) / 3 + 1] = 1; }
    for (const [a, b, p, q, t] of best) put(w, t, xs[a], xs[b], ys[p], ys[q]);
  });
}

function leanPlant(k: MassSite, from: number, end: number, gone: Uint8Array) {
  const m = k.m, { ux, uz } = k.detail.roof.box;
  type U = { a0: number; a1: number; b0: number; b1: number; y0: number; y1: number; col: number; tris: number[] };
  const units: U[] = [];
  let U: U | undefined;
  for (let i = from; i < end; i += 3) {
    const f = m.f, v = m.idx[i], id = f[v * 10 + 9];
    if (id > -7101 || id < -7104 || gone[(i - from) / 3]) { U = undefined; continue; }
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let j = 0; j < 3; j++) {
      const q = m.idx[i + j] * 10, a = f[q] * ux + f[q + 2] * uz, b = f[q + 2] * ux - f[q] * uz;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); y0 = Math.min(y0, f[q + 1]); y1 = Math.max(y1, f[q + 1]);
    }
    if (!U || a0 > U.a1 + 0.1 || a1 < U.a0 - 0.1 || b0 > U.b1 + 0.1 || b1 < U.b0 - 0.1) { U = { a0, a1, b0, b1, y0, y1, col: -1, tris: [] }; units.push(U); }
    U.a0 = Math.min(U.a0, a0); U.a1 = Math.max(U.a1, a1); U.b0 = Math.min(U.b0, b0); U.b1 = Math.max(U.b1, b1); U.y0 = Math.min(U.y0, y0); U.y1 = Math.max(U.y1, y1);
    if (U.col < 0 && id === -7101 && f[v * 10 + 4] > 0.9) U.col = (m.c[v * 4] << 16) | (m.c[v * 4 + 1] << 8) | m.c[v * 4 + 2];
    U.tris.push(i);
  }
  for (let i = 0; i < units.length; i++) for (let j = i + 1; j < units.length; j++) {
    const p = units[i], q = units[j];
    if (q.a0 > p.a1 + 0.1 || q.a1 < p.a0 - 0.1 || q.b0 > p.b1 + 0.1 || q.b1 < p.b0 - 0.1 || q.y0 > p.y1 || q.y1 < p.y0) continue;
    p.a0 = Math.min(p.a0, q.a0); p.a1 = Math.max(p.a1, q.a1); p.b0 = Math.min(p.b0, q.b0); p.b1 = Math.max(p.b1, q.b1); p.y0 = Math.min(p.y0, q.y0); p.y1 = Math.max(p.y1, q.y1);
    if (p.col < 0) p.col = q.col;
    p.tris.push(...q.tris); units.splice(j, 1); j = i;
  }
  for (const u of units) {
    if (u.col < 0 || u.tris.length <= 10 || u.a1 - u.a0 > 8 || u.b1 - u.b0 > 8) continue;
    for (const i of u.tris) gone[(i - from) / 3] = 1;
    const a = (u.a0 + u.a1) / 2, b = (u.b0 + u.b1) / 2;
    m.paint({ s: 0, c: u.col }, -7101).box(a * ux - b * uz, u.y0, a * uz + b * ux, u.a1 - u.a0, u.y1 - u.y0 - (k.lod === 1 ? 0.06 : 0), u.b1 - u.b0, ux, uz);
  }
}

function leanDraw(k: MassSite, body: (k: MassSite) => void, thin: number) {
  const m = k.m, P = Object.getPrototypeOf(m) as MeshBuf, own = m as unknown as Record<string, unknown>;
  const both = (q: P3[], x: number, y: number, z: number) => { m.faceTo(q, x, y, z); m.faceTo(q, -x, -y, -z); };
  own.box = (cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, ux = 1, uz = 0, open = 1) => {
    const d = [sx, sy, sz], big = Math.max(sx, sy, sz), mid = sx + sy + sz - big - Math.min(sx, sy, sz), y1 = y0 + sy;
    const Q = (a: number, y: number, b: number): P3 => [cx + ux * a - uz * b, y, cz + uz * a + ux * b];
    if (mid <= thin && big >= 3 * mid) {
      if (big === sy) {
        const r = mid * 0.62, R = (i: number, y: number): P3 => Q(Math.cos(i * 2.0944) * r, y, Math.sin(i * 2.0944) * r);
        for (let i = 0; i < 3; i++) { const o = Q(Math.cos((i + 0.5) * 2.0944), 0, Math.sin((i + 0.5) * 2.0944)); m.faceTo([R(i, y0), R(i + 1, y0), R(i + 1, y1), R(i, y1)], o[0] - cx, 0, o[2] - cz); }
      } else if (big === sx) both([Q(-sx / 2, y0, 0), Q(sx / 2, y0, 0), Q(sx / 2, y1, 0), Q(-sx / 2, y1, 0)], -uz, 0, ux);
      else both([Q(0, y0, -sz / 2), Q(0, y0, sz / 2), Q(0, y1, sz / 2), Q(0, y1, -sz / 2)], ux, 0, uz);
      return;
    }
    if (big >= 4 * mid && mid <= thin * 2.5) {
      const ax = d.indexOf(big);
      const F = (q: P3[], x: number, y: number, z: number) => m.faceTo(q, ux * x - uz * z, y, uz * x + ux * z);
      const hx = sx / 2, hz = sz / 2;
      for (const s of [-1, 1]) {
        if (ax !== 0) F([Q(s * hx, y0, -hz), Q(s * hx, y0, hz), Q(s * hx, y1, hz), Q(s * hx, y1, -hz)], s, 0, 0);
        if (ax !== 2) F([Q(-hx, y0, s * hz), Q(hx, y0, s * hz), Q(hx, y1, s * hz), Q(-hx, y1, s * hz)], 0, 0, s);
        if (ax !== 1 && !(open & (s > 0 ? 2 : 1))) { const y = s > 0 ? y1 : y0; F([Q(-hx, y, -hz), Q(hx, y, -hz), Q(hx, y, hz), Q(-hx, y, hz)], 0, s, 0); }
      }
      return;
    }
    P.box.call(m, cx, y0, cz, sx, sy, sz, ux, uz, open);
  };
  own.beam = (a: P3, b: P3, w: number) => {
    if (w > thin * 1.5) { P.beam.call(m, a, b, w); return; }
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), h = w / 2;
    if (l < 0.05) { m.box(a[0], Math.min(a[1], b[1]), a[2], w, Math.abs(b[1] - a[1]), w, 1, 0, 3); return; }
    both([[a[0], a[1] - h, a[2]], [b[0], b[1] - h, b[2]], [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]]], -dz / l, 0, dx / l);
  };
  own.cyl = (cx: number, y0: number, cz: number, r0: number, r1: number, h: number, n = 8, top = true) => {
    const r = Math.max(r0, r1), s = Math.min(n, r < 0.2 ? 3 : r < 0.8 ? 4 : 6), g = s < n ? 1 + 0.5 / (s * s) * 2 : 1;
    P.cyl.call(m, cx, y0, cz, r0 * g, r1 * g, h, s, top && r1 > 0.2);
  };
  own.relief = (e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lite = false) => {
    if (d <= 0.12 || Math.min(s1 - s0, y1 - y0) <= thin) m.wall(e, s0, s1, y0, y1, s0, y0, d); else P.relief.call(m, e, s0, s1, y0, y1, d, lite);
  };
  try { body(k); } finally { for (const n of ['box', 'beam', 'cyl', 'relief']) delete own[n]; }
}

function lean(k: MassSite, body: (k: MassSite) => void) {
  if (k.lod === 0 || k.col) { body(k); return; }
  const m = k.m, from = leanStart(k), end = m.ni, gone = new Uint8Array((end - from) / 3);
  leanWalls(k, from, gone);
  leanPlant(k, from, end, gone);
  leanDrop(m, from, gone);
  leanDraw(k, body, k.lod === 2 ? 0.4 : 0.16);
}

export default {
  id: 'osm:relation/8128904',
  keepCorrections: true,
  arrange(_city, model) {

    const south = model.doors?.filter((o) => o.wall.side === 'S' && o.rise > 0.3) ?? [];
    for (const d of model.doors ?? []) if (d.wall.side === 'W' || (south.length === 2 && south.includes(d)))
      model.terraces = [...(model.terraces ?? []), { at: pt2(d.wall.e, d.s, 1), tx: d.wall.e.tx, tz: d.wall.e.tz, hw: 3, hd: 2 }];
  },
  draw(k) { lean(k, leanBody); },
  collide(k) { if (k.index === 0) { terrace(k); yard(k); } },
} satisfies Site;
