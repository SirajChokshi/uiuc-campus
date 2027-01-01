import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';


const SW: XZ[] = [[1113.5, -1144.2], [1117.7, -1138.3], [1123.1, -1133.3], [1130.5, -1130.5], [1138.3, -1128.8]];
const NE: XZ[] = [[1137.1, -1178.8], [1142.7, -1177.4], [1148.2, -1175], [1154.3, -1170.5], [1160.3, -1163.4]];
const HEAD = 8.0;
const SPAN_L = 3.6, SPAN_R = 4.2, DEEP = 0.3;
const TOP = 10.9;

const ROOF: Surf = { s: SURF.membrane, c: 0x3a3b3f }, SEAM: Surf = { s: SURF.membrane, c: 0x4a4b50 };
const STONE: Surf = { s: SURF.dressed, c: 0xcfc8ba }, CAP: Surf = { s: SURF.metal, c: 0x77746e };
const BASE: Surf = { s: SURF.concrete, c: 0xa9a398 }, FRAME: Surf = { s: SURF.metal, c: 0x3b3a38 };
const SPANDREL: Surf = { s: SURF.plain, c: 0x2c2d2f }, LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };
const LEAF: Surf = { s: SURF.foliage, c: 0x4d6238 };
const PAVE: Surf = { s: SURF.concrete, c: 0xb9b3a8 }, MULCH: Surf = { s: SURF.gravel, c: 0x4e4034 };

const C = Math.cos((33 * Math.PI) / 180), S = Math.sin((33 * Math.PI) / 180);
const W = (u: number, v: number): XZ => [1137 + u * C + v * S, -1155 + u * S - v * C];
const UV = (p: XZ): XZ => [(p[0] - 1137) * C + (p[1] + 1155) * S, (p[0] - 1137) * S - (p[1] + 1155) * C];

const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const near = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];
const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);

interface Facet { e: Edge; n0: XZ; n1: XZ; u: number; i: number; front: boolean }
function facets(line: XZ[], front: boolean): Facet[] {
  const E = line.slice(1).map((p, i) => edgeAB(line[i], p));
  const joint = (i: number): XZ => {
    const a = E[Math.max(0, i - 1)], b = E[Math.min(E.length - 1, i)], l = Math.hypot(a.nx + b.nx, a.nz + b.nz);
    return [(a.nx + b.nx) / l, (a.nz + b.nz) / l];
  };
  let u = 0;
  return E.map((e, i) => { const f = { e, n0: joint(i), n1: joint(i + 1), u, i, front }; u += e.len; return f; });
}
const FRONT = facets(SW, true), BACK = facets([...NE].reverse(), false);

function skin(k: MassSite, f: Facet, s0: number, s1: number, y0: number, y1: number, o = 0) {
  if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
  const m = k.m, e = f.e, b = k.model.base;
  const v = (s: number, y: number) => {
    const [nx, nz] = mix(f.n0, f.n1, s / e.len), l = Math.hypot(nx, nz), p = at(e, s, y, o);
    return m.v(p[0], y, p[2], nx / l, 0, nz / l, f.u + s, y - b);
  };
  m.q(v(s0, y0), v(s1, y0), v(s1, y1), v(s0, y1));
}

interface Hole { s0: number; s1: number; y0: number; y1: number }

function reveal(k: MassSite, e: Edge, h: Hole, d: number, surf: Surf) {
  k.m.paint(surf);
  cheek(k, e, h.s0, h.y0, h.y1, -d, 0, 1); cheek(k, e, h.s1, h.y0, h.y1, -d, 0, -1);
  flat(k, e, h.s0, h.s1, h.y1, -d, 0, -1); flat(k, e, h.s0, h.s1, h.y0, -d, 0, 1);
}

function around(k: MassSite, f: Facet, holes: Hole[], y0: number, y1: number) {
  const xs = [...new Set([0, f.e.len, ...holes.flatMap((h) => [h.s0, h.s1])])].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], c = (a + b) / 2;
    let y = y0;
    for (const h of holes.filter((h) => h.s0 < c && h.s1 > c).sort((p, q) => p.y0 - q.y0)) { skin(k, f, a, b, y, h.y0); y = h.y1; }
    skin(k, f, a, b, y, y1);
  }
}

function bay(k: MassSite, e: Edge, h: Hole) {
  const m = k.m, b = k.model.base, wall = k.detail.style.wall, d = 0.25, c = (h.s0 + h.s1) / 2, hw = 0.85;
  const y0 = h.y0 + 0.55, y1 = h.y1 - 0.35, win: Win = { ...k.detail.style.win, frame: FRAME.c };
  if (k.lod === 2) { k.pane(e, c - hw, c + hw, y0, y1, 0.04, win); return; }
  if (k.lod === 1) {
    m.paint({ s: wall.s, c: shade(wall.c, 0.84) }, 0, k.gr).wall(e, h.s0, h.s1, h.y0, h.y1, h.s0, h.y0 - b, 0.04);
    m.paint(STONE).wall(e, h.s0 - 0.1, h.s1 + 0.1, h.y0 - 0.18, h.y0, 0, 0, 0.08);
    k.pane(e, c - hw, c + hw, y0, y1, 0.08, win);
    return;
  }
  reveal(k, e, h, d, { s: wall.s, c: shade(wall.c, 0.85) });
  m.paint({ s: wall.s, c: shade(wall.c, 0.9) }, 0, k.gr).wall(e, h.s0, h.s1, h.y0, h.y1, h.s0, h.y0 - b, -d);
  m.paint(STONE).ebox(e, h.s0 - 0.1, h.s1 + 0.1, h.y0 - 0.18, h.y0, -0.05, 0.1);
  m.paint({ s: wall.s, c: shade(wall.c, 0.78) }).ebox(e, h.s0 - 0.06, h.s1 + 0.06, h.y1, h.y1 + 0.24, 0, 0.04);
  k.pane(e, c - hw, c + hw, y0, y1, 0.02 - d, win);
  m.paint(STONE).ebox(e, c - hw - 0.1, c + hw + 0.1, y0 - 0.12, y0, -d, 0.1 - d);
  m.paint({ s: wall.s, c: shade(wall.c, 0.78) }).ebox(e, c - hw - 0.1, c + hw + 0.1, y1, y1 + 0.22, -d, 0.04 - d, 2);
  if (k.close) {
    m.paint(FRAME);
    m.ebox(e, c - 0.04, c + 0.04, y0, y1, -d, 0.08 - d, 3);
    m.ebox(e, c - hw, c + hw, y1 - 0.55, y1 - 0.48, -d, 0.08 - d);
  }
}

function lobby(k: MassSite, e: Edge, h: Hole, left: boolean, door: Door | undefined) {
  const m = k.m, b = k.model.base, far = k.lod === 2, o = far ? 0.05 : -DEEP;
  const xs = door && left ? [h.s0, door.s - door.w / 2, door.s, door.s + door.w / 2, h.s1] : [0, 1, 2, 3].map((i) => h.s0 + ((h.s1 - h.s0) * i) / 3);
  const win: Win = { ...k.detail.style.win, frame: FRAME.c };
  const rows: [number, number][] = [[b, b + 2.5], [b + 2.5, b + 4.4], [b + 5.3, b + HEAD]];
  const wall = k.detail.style.wall;
  if (!far) {
    m.paint({ s: wall.s, c: shade(wall.c, 0.85) });
    if (left) cheek(k, e, h.s0, b, h.y1, o, 0, 1); else cheek(k, e, h.s1, b, h.y1, o, 0, -1);
    flat(k, e, h.s0, h.s1, h.y1, o, 0, -1);
    const c = left ? h.s1 : h.s0;
    m.paint(FRAME).ebox(e, c - 0.12, c + 0.12, b, h.y1, o - 0.1, o + 0.1, 3);
  }
  rows.forEach(([y0, y1], r) => {
    if (far) { k.pane(e, h.s0, h.s1, y0, y1, o, win); return; }
    for (let i = 0; i < xs.length - 1; i++) {
      if (r === 0 && door && left && (i === 1 || i === 2)) continue;
      k.pane(e, xs[i], xs[i + 1], y0, y1, o, win, MODE.punched);
    }
  });
  m.paint(SPANDREL).wall(e, h.s0, h.s1, b + 4.4, b + 5.3, 0, 0, o);
  m.paint(BASE).wall(e, h.s0, h.s1, h.y0, b, 0, 0, 0);
  if (far) return;
  if (k.lod === 1) {
    m.paint(FRAME);
    xs.forEach((s, i) => m.wall(e, s - 0.05, s + 0.05, door && left && i === 2 ? b + 2.5 : b, h.y1, 0, 0, o + 0.12));
    for (const y of [b + 2.5, b + 6.7]) m.wall(e, h.s0, h.s1, y - 0.05, y + 0.05, 0, 0, o + 0.1);
    const j = left ? h.s0 - 0.35 : h.s1;
    m.paint(STONE).wall(e, j, j + 0.35, h.y0, h.y1, 0, 0, 0.12);
    return;
  }
  m.paint(FRAME);
  xs.forEach((s, i) => m.ebox(e, s - 0.05, s + 0.05, door && left && i === 2 ? b + 2.5 : b, h.y1, o, o + 0.12, 3));
  m.ebox(e, h.s0, door && left ? xs[1] : h.s1, b, b + 0.12, o, o + 0.1, 1);
  if (door && left) m.ebox(e, xs[3], h.s1, b, b + 0.12, o, o + 0.1, 1);
  for (const y of [b + 2.5, b + 4.4, b + 5.3, b + 6.7, b + HEAD - 0.05]) m.ebox(e, h.s0, h.s1, y - 0.05, y + 0.05, o, o + 0.1);
  const j = left ? h.s0 - 0.35 : h.s1;
  m.paint(STONE).ebox(e, j, j + 0.35, h.y0, h.y1, 0, 0.12, 1);
  if (door && left && k.lod === 0) {
    m.paint({ s: SURF.metal, c: 0xb4b6b6 });
    const d0 = o + 0.1, a = door.s - door.w / 2, z = door.s + door.w / 2, t = b + door.h;
    for (const s of [a, door.s, z]) m.ebox(e, s - 0.06, s + 0.06, b, t, d0, d0 + 0.05, 3);
    m.ebox(e, a, z, b, b + 0.22, d0, d0 + 0.05, 1); m.ebox(e, a, z, t - 0.1, t, d0, d0 + 0.05);
    m.ebox(e, a + 0.1, z - 0.1, b + 1.0, b + 1.06, d0 + 0.05, d0 + 0.1);
  }
  if (door && k.lod === 0) {
    m.paint(LAMP);
    for (const s of [h.s0 + 1, h.s1 - 1]) flat(k, e, s - 0.15, s + 0.15, b + HEAD - 0.03, 1.6, 1.9, -1);
  }
}

function nameplate(k: MassSite) {
  if (k.lod > 0) return;
  const m = k.m, e = FRONT[2].e, c = (SPAN_R + 0.35 + e.len) / 2, y = k.model.base + 2.3, hw = 0.75, hh = 0.45;
  m.paint(STONE).relief(e, c - hw, c + hw, y - hh, y + hh, 0.06);
  k.signs.push({ text: 'The', lines: ['The', 'Forum'], p: at(e, c, y, 0.08), nx: e.nx, nz: e.nz, w: 1.2, h: 0.7, fg: 0x9a1630, bg: STONE.c, serif: false, lit: true, bare: { depth: 0.03, layers: 2, markColor: 0x9a1630, shadow: 0x6e675c } });
}

const PLANTER = 2.0;
const runsOf = (): [Edge, number, number][][] => [
  [[FRONT[0].e, 0.6, FRONT[0].e.len], [FRONT[1].e, 0, FRONT[1].e.len - SPAN_L - 0.35]],
  [[FRONT[2].e, SPAN_R + 0.35, FRONT[2].e.len], [FRONT[3].e, 0, FRONT[3].e.len - 0.6]],
];
const planterTop = (k: MassSite, run: [Edge, number, number][]) =>
  Math.min(k.model.base + 0.9, Math.max(k.model.base + 0.45, ...run.map(([q, a, z]) => k.groundY(...pt2(q, (a + z) / 2, PLANTER)) + 0.3)));

const WALK0 = -2.2, WALK1 = 3.25, V0 = -31.6, V1 = -35.2, V2 = -40.1, KERB = 0.35, LIP = 0.45;
const HOLD = -29.1, HOLD_L = -3.95, HOLD_R = 5.2;
function landing(k: MassSite, solid: boolean) {
  const m = k.m, b = k.model.base, A = FRONT[1].e, B = FRONT[2].e, top = b + 0.01;
  const G = (u: number, v: number) => k.groundY(...W(u, v));
  const sa = A.len - SPAN_L - 0.35, sb = SPAN_R + 0.35;
  const left: XZ[] = [UV(pt2(A, sa, PLANTER)), [HOLD_L, HOLD], mix([HOLD_L, HOLD], [WALK0, V0], 0.5), [WALK0, V0]], right: XZ[] = [UV(pt2(B, sb, PLANTER)), [HOLD_R, HOLD], mix([HOLD_R, HOLD], [WALK1, V0], 0.5), [WALK1, V0]];
  const ring: XZ[] = [pt2(A, sa, -DEEP), pt2(A, A.len, -DEEP), pt2(B, sb, -DEEP), W(...right[0]), W(...right[1]), W(...left[1]), W(...left[0])];
  m.paint(PAVE).cap([ring], top);
  const rows = new Map<number, [number, number]>();
  const Y = (u: number, v: number) => {
    if (v >= HOLD) return top;
    let r = rows.get(v);
    if (!r) {
      const g0 = G(WALK0, v), g1 = G(WALK1, v), tilt = (g1 - g0) / (WALK1 - WALK0);
      const t = (HOLD - v) / (HOLD - V2), lift = 0.06 - 0.03 * Math.max(0, (t - 0.6) / 0.4);
      const over = Math.max(0, ...[HOLD_L, (WALK0 + WALK1) / 2, HOLD_R].map((q) => G(q, v) - (g0 + tilt * (q - WALK0)))) + lift;
      rows.set(v, (r = [g0 + over, tilt]));
    }
    return Math.max(top, r[0] + r[1] * (u - WALK0));
  };
  const n = !solid && k.lod > 0 ? 3 : 6, vs = Array.from({ length: n + 1 }, (_, i) => V0 + ((V1 - V0) * i) / n);
  const Q = (u: number, v: number, dy = 0): P3 => P(W(u, v), Y(u, v) + dy);
  const strip = (a: number, z: number) => m.faceTo([Q(WALK0, a), Q(WALK1, a), Q(WALK1, z), Q(WALK0, z)], 0, 1, 0);
  for (let i = 1; i < 3; i++) m.faceTo([Q(...left[i]), Q(...right[i]), Q(...right[i + 1]), Q(...left[i + 1])], 0, 1, 0);
  for (let i = 0; i < n; i++) strip(vs[i], vs[i + 1]);

  const runs = runsOf();
  const kerbs: [XZ[], number, number][] = [[left, WALK0, -1], [right, WALK1, 1]];
  kerbs.forEach(([lead, w, d], side) => {
    const high = planterTop(k, runs[side]) + 0.08 - top;
    const path: XZ[] = [...lead, ...vs.slice(1).map((v): XZ => [w, v])];
    const lip = (i: number) => (i === 0 ? high : LIP);
    const norm = (i: number): XZ => { const du = path[i + 1][0] - path[i][0], dv = path[i + 1][1] - path[i][1], l = Math.hypot(du, dv); return [(-dv / l) * d, (du / l) * d]; };
    const off = path.map((_, i): XZ => {
      const p = norm(Math.max(0, i - 1)), q = norm(Math.min(path.length - 2, i)), f = 1 / (1 + p[0] * q[0] + p[1] * q[1]);
      return [(p[0] + q[0]) * f, (p[1] + q[1]) * f];
    });
    const J = (i: number, s: number, dy: number) => P(W(path[i][0] + off[i][0] * s, path[i][1] + off[i][1] * s), Y(...path[i]) + dy);
    for (let i = 0; i < path.length - 1; i++) {
      const [nu, nv] = norm(i), nx = nu * C + nv * S, nz = nu * S - nv * C;
      m.paint(k.detail.style.wall);
      m.faceTo([J(i, KERB, -1.5), J(i + 1, KERB, -1.5), J(i + 1, KERB, lip(i + 1)), J(i, KERB, lip(i))], nx, 0, nz);
      m.faceTo([J(i, 0, -0.1), J(i + 1, 0, -0.1), J(i + 1, 0, lip(i + 1)), J(i, 0, lip(i))], -nx, 0, -nz);
      m.paint(STONE).faceTo([J(i, 0, lip(i)), J(i, KERB, lip(i)), J(i + 1, KERB, lip(i + 1)), J(i + 1, 0, lip(i + 1))], 0, 1, 0);
    }
    const e = path.length - 1;
    m.paint(k.detail.style.wall).faceTo([J(e, 0, -1), J(e, KERB, -1), J(e, KERB, LIP), J(e, 0, LIP)], -S, 0, C);
    if (solid || k.lod > 0) return;
    m.paint(FRAME);
    const R = (i: number, dy: number) => J(i, KERB / 2, lip(i) + dy);
    const stops = [0, 1, 3, 5, 7, e];
    stops.forEach((i, j) => {
      m.beam(R(i, 0), R(i, 0.5), 0.05);
      if (j) m.beam(R(stops[j - 1], 0.5), R(i, 0.5), 0.05);
    });
  });
  if (solid || k.lod > 0) return;
  m.paint(PAVE);
  for (let i = 0; i < 5; i++) strip(V1 + ((V2 - V1) * i) / 5, V1 + ((V2 - V1) * (i + 1)) / 5);
}

const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function lump(k: MassSite, x: number, y: number, z: number, r: number, h: number, seed: number) {
  const m = k.m, n = 6, i0 = m.nv;
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const t = ((i + j * 0.5) / n) * 6.283, dx = Math.cos(t), dz = Math.sin(t), q = r * (j ? 0.75 : 1) * (0.75 + 0.5 * rnd(seed + i + j * 7));
    m.v(x + dx * q, y + h * (j ? 0.7 + 0.2 * rnd(seed + i + 20) : 0.25), z + dz * q, dx * 0.8, j ? 0.75 : 0.4, dz * 0.8, x + dx * q + z, y + j * h);
  }
  m.v(x, y + h, z, 0, 1, 0, x + z, y + h);
  for (let i = 0; i < n; i++) {
    const a = i0 + i, b = i0 + ((i + 1) % n), c = a + n, d = b + n;
    m.tri(a, c, b); m.tri(b, c, d); m.tri(c, i0 + 2 * n, d);
  }
}

function planters(k: MassSite, solid: boolean) {
  const m = k.m, b = k.model.base, wall = k.detail.style.wall, D = PLANTER;
  for (const run of runsOf()) run.forEach(([e, s0, s1], i) => {
    const top = planterTop(k, run);
    const ext0 = i === 1 ? -0.4 : 0, ext1 = i === 0 ? 0.4 : 0;
    m.paint(wall).wall(e, s0 + ext0, s1 + ext1, b - 2, top, s0, -2, D);
    m.paint(STONE); flat(k, e, s0 + ext0, s1 + ext1, top + 0.08, D - 0.35, D + 0.05, 1);
    m.wall(e, s0 + ext0, s1 + ext1, top, top + 0.08, 0, 0, D + 0.05);
    m.paint(wall);
    if (i === 0) cheek(k, e, s0, b - 2, top + 0.08, 0, D, -1); else cheek(k, e, s1, b - 2, top + 0.08, 0, D, 1);
    m.paint(solid || k.lod > 0 ? LEAF : MULCH); flat(k, e, s0 + ext0, s1 + ext1, top - 0.05, 0, D - 0.35, 1);
    if (solid || k.lod > 0) return;
    m.paint({ s: SURF.concrete, c: 0x8c877e });
    m.faceTo([at(e, s0, top - 0.1, D - 0.35), at(e, s1, top - 0.1, D - 0.35), at(e, s1, top + 0.08, D - 0.35), at(e, s0, top + 0.08, D - 0.35)], -e.nx, 0, -e.nz);
    for (let s = s0 + 0.6, j = 0; s < s1 - 0.4; s += 0.75, j++) {
      const seed = Math.round(s * 13 + e.len * 7);
      for (let q = 0; q < 3; q++) {
        const [x, z] = pt2(e, s + (q - 1) * 0.3, 0.55 + rnd(seed + q) * 0.6), r = 0.34 + 0.14 * rnd(seed + q + 5);
        m.paint({ s: SURF.foliage, c: [0x4c6636, 0x425e34, 0x566e3a][(j + q) % 3] });
        lump(k, x, top - 0.2, z, r, r * (1.3 + 0.5 * rnd(seed + q + 9)), seed + q * 31);
      }
    }
  });
}

function end(k: MassSite, list: Facet[]) {
  const m = k.m, b = k.model.base, wall = k.detail.style.wall, foot = b - 2.5, top = b + TOP;
  const door = k.doors.find((o) => o.main);
  for (const f of list) {
    const e = f.e, holes: Hole[] = [];
    let entry: Hole | undefined;
    if (f.front && f.i === 1) entry = { s0: e.len - SPAN_L, s1: e.len, y0: foot, y1: b + HEAD };
    if (f.front && f.i === 2) entry = { s0: 0, s1: SPAN_R, y0: foot, y1: b + HEAD };
    if (entry) holes.push(entry);
    const a = entry && f.i === 2 ? entry.s1 + 0.35 : 0, z = entry && f.i === 1 ? entry.s0 - 0.35 : e.len;
    const n = z - a > 8.5 ? 2 : 1, bw = (z - a) / n, slots: Hole[] = [];
    for (let i = 0; i < n; i++) {
      const c = a + (i + 0.5) * bw, hw = Math.min(1.7, bw / 2 - 0.6);
      for (const y of f.front && f.i === 2 ? [5.9] : [1.1, 5.9]) slots.push({ s0: c - hw, s1: c + hw, y0: b + y, y1: b + y + 3.1 });
    }
    m.paint(wall, 0, k.gr);
    around(k, f, k.lod === 2 ? [] : k.lod === 1 ? holes : [...holes, ...slots], foot, top);
    if (k.lod < 2) {
      m.paint(BASE);
      skin(k, f, f.front && f.i === 2 ? SPAN_R : 0, f.front && f.i === 1 ? e.len - SPAN_L : e.len, foot, b + 0.6, 0.07);
      m.paint(BASE); flat(k, e, f.front && f.i === 2 ? SPAN_R : 0, f.front && f.i === 1 ? e.len - SPAN_L : e.len, b + 0.6, 0, 0.07, 1);
    }
    for (const h of slots) bay(k, e, h);
    if (entry) lobby(k, e, entry, f.i === 1, door);
  }
}

const RING: XZ[] = [...SW, ...[...NE].reverse()];

function roof(k: MassSite) {
  const m = k.m, y = k.model.base + TOP;
  m.paint(ROOF).cap([RING], y);
  if (k.col || k.lod > 0) return;
  m.paint(SEAM);
  for (const u of [-8, 9]) m.faceTo([P(W(u - 0.12, -22), y + 0.03), P(W(u + 0.12, -22), y + 0.03), P(W(u + 0.12, 20), y + 0.03), P(W(u - 0.12, 20), y + 0.03)], 0, 1, 0);
  m.paint({ s: SURF.membrane, c: 0x55565a });
  for (const u of [-8, 9]) for (const v of [-18, -4, 4, 16]) { const [x, z] = W(u, v); m.box(x, y, z, 0.9, 0.25, 0.9, C, S); }
}

function sides(k: MassSite) {
  const m = k.m, b = k.model.base, wall = k.detail.style.wall, top = b + TOP;
  for (const e of [edgeAB(SW[4], NE[4]), edgeAB(NE[0], SW[0])]) {
    const runs = k.detail.walls.find((w) => near(w.e.a, e.a) && near(w.e.b, e.b))?.runs ?? [];
    for (const r of runs) {
      const lo = r.hide > b ? r.hide - 0.1 : b - 2.5;
      m.paint(wall, 0, k.gr).wall(e, r.s0, r.s1, lo, top, r.s0, lo - b);
      if (k.lod === 2) continue;
      if (r.hide < b) { if (r.s1 - r.s0 > 0.3) m.paint(BASE).ebox(e, r.s0, r.s1, b - 2.5, b + 0.6, 0, 0.07, 1); continue; }
      const L = r.s1 - r.s0;
      if (L < 10) continue;
      m.paint(wall, 0, k.gr);
      for (let i = 1; i < 6; i++) {
        const s = r.s0 + (i * L) / 6;
        if (k.lod === 0) m.ebox(e, s - 0.35, s + 0.35, r.hide, top - 0.6, 0, 0.25, 3);
        else m.wall(e, s - 0.35, s + 0.35, r.hide, top - 0.6, s, 0, 0.2);
      }
    }
  }
}

function fascia(k: MassSite) {
  const m = k.m, y = k.model.base + TOP, N = RING.length;
  const E = RING.map((p, i) => edgeAB(p, RING[(i + 1) % N]));
  const off = (i: number, d: number, dy: number): P3 => {
    i = (i + N) % N;
    const a = E[(i + N - 1) % N], c = E[i], t = d / Math.max(0.35, 1 + a.nx * c.nx + a.nz * c.nz), p = RING[i];
    return [p[0] + (a.nx + c.nx) * t, y + dy, p[1] + (a.nz + c.nz) * t];
  };
  const band = (surf: Surf, prof: [number, number][]) => {
    m.paint(surf);
    for (let i = 0; i < N; i++) for (let j = 0; j < prof.length - 1; j++) {
      const [d0, y0] = prof[j], [d1, y1] = prof[j + 1], e = E[i];
      const out = y1 - y0, up = d0 - d1;
      m.faceTo([off(i, d0, y0), off(i + 1, d0, y0), off(i + 1, d1, y1), off(i, d1, y1)], e.nx * out, up, e.nz * out);
    }
  };
  if (k.lod === 2) { band(STONE, [[0.08, -0.5], [0.08, 0.1]]); return; }
  if (k.lod === 1) { band(STONE, [[0.18, -0.6], [0.18, 0.1], [-0.3, 0.1]]); return; }
  band(STONE, [[0, -0.5], [0.18, -0.5], [0.18, -0.08]]);
  band({ s: STONE.s, c: shade(STONE.c, 0.8) }, [[0, -0.64], [0.12, -0.64], [0.12, -0.5]]);
  band(CAP, [[0.18, -0.08], [0.22, -0.08], [0.22, 0.1], [-0.3, 0.1], [-0.3, -0.05]]);
}

function rooftop(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, y = k.model.base + TOP;
  const box = (u: number, v: number, w: number, d: number, y0: number, h: number) => { const [x, z] = W(u, v); m.box(x, y0, z, w, h, d, C, S); };
  m.paint(STONE); box(0.6, -10, 3.2, 3.2, y, 0.4);
  m.paint({ s: SURF.glass, c: 0x4a5560 }); box(0.6, -10, 2.7, 2.7, y + 0.4, 0.1);
  if (k.lod === 0) { m.paint(STONE); box(0.6, -10, 0.1, 2.8, y + 0.4, 0.14); box(0.6, -10, 2.8, 0.1, y + 0.4, 0.14); }
  const [x, z] = W(-7.5, -9);
  m.paint(CAP).cyl(x, y, z, 0.3, 0.3, 1.0, 8);
  m.paint({ s: SURF.metal, c: 0x9a9894 }); box(6.5, 14, 1.0, 1.4, y, 0.5);
}

function wing(k: MassSite) {
  if (k.lod === 2) return;
  const walls = D.outerWalls(k, { min: 2 }), b = k.model.base;
  D.cornice(k, walls, { kind: 'modern', h: 0.4, d: 0.12, color: STONE });
  if (k.mass.kind === 'addition') { D.course(k, walls, { y: b + 6.0, h: 0.3, d: 0.1, color: STONE }); return; }
  D.surround(k, D.windows(k, walls), { sill: { kind: 'stone', color: STONE }, head: { kind: 'stone', color: STONE }, casing: false });
  for (const w of walls) if (w.e.len > 20) D.pilasters(k, w, { at: D.piers(k, w), kind: 'brick', width: 0.6, d: 0.22, y1: k.top - 0.36 });
  for (const o of k.doors) D.hood(k, o, { kind: 'canopy', depth: 0.9, roof: CAP });
}

export default {
  id: 'osm:way/724636543',
  style(st, { mass }) {
    st.feat = new Set([...st.feat, 'no_sign']);
    if (mass.kind === 'main') { st.parapet = 0; st.cornice = 0; st.bands = false; st.plinthH = 0; st.ground = undefined; st.win = { ...st.win, mode: MODE.none }; }
  },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', trim: true, noSign: true });
    model.masses.forEach((q, i) => {
      if (q.kind !== 'main') return;
      const d = model.detail![i];
      d.roof.slab = { strips: [], depth: 0, y0: q.y1, y1: q.y1, side: d.style.wall, under: d.style.wall };
      for (const w of d.walls) fitOf(w).cuts.push({ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 });
    });
    const o = model.doors?.find((o) => o.main);
    if (o) {
      o.kind = 'store'; o.seat = -DEEP + 0.01;
      const e = o.wall.e;
      model.terraces = [...(model.terraces ?? []), { at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 3, hd: 3 }];
    }
  },
  draw(k) {
    if (k.mass.kind !== 'main') { wing(k); return; }
    roof(k); sides(k); end(k, FRONT); end(k, BACK); fascia(k); rooftop(k); nameplate(k);
    if (k.lod < 2) { landing(k, false); planters(k, false); }
  },
  collide(k) {
    if (k.mass.kind !== 'main') return;
    landing(k, true); planters(k, true);
  },
} satisfies Site;
