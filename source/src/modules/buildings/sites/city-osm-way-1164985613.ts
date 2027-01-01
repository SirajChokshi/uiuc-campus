import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';
import { blockI } from '../fixes/emblem.ts';
import { triangulate } from '../poly.ts';

const X0 = -17.8, X1 = -16.9, XM = -17.35, Z0 = 1364.4, Z1 = 1373.4, W = 9, LO = 2.8, HI = 7.7;
const POSTS = [1365.35, 1372.45];
const WEST = edgeAB([X0, Z0], [X0, Z1]), EAST = edgeAB([X1, Z1], [X1, Z0]);
const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const BODY = flat(0x1b1e24), STEEL = flat(0x202328), ORANGE = flat(0xff4a00), WHITE = flat(0xe6e8ea), LED = flat(0xe8ecf0, SURF.lamp), BLACK = flat(0x0d0e11);
const NAVY = 0x1c2c6e;

type Font = Record<string, [number, ...number[][][]]>;
const UP: Font = {
  'I': [43,[[11,0,11,100,31,100,31,0]]],
  'L': [80,[[11,0,11,100,32,100,32,17,75,17,75,0]]],
  'N': [108,[[11,0,11,100,31,100,77,34,77,100,97,100,97,0,79,0,31,69,31,0]]],
  'O': [105,[[53,-1,36,1,19,12,9,31,7,50,9,69,19,88,36,99,53,101,70,99,86,88,96,69,99,50,96,31,86,12,70,1],[53,15,63,17,70,23,75,34,77,50,75,66,70,77,63,83,53,85,43,83,35,76,30,66,29,50,30,34,35,23,43,17]]],
  'S': [96,[[49,-1,33,1,19,8,11,17,7,29,28,29,33,19,47,15,60,16,67,22,68,29,65,35,25,47,15,55,11,64,10,77,17,89,32,99,49,101,64,99,78,92,85,84,88,71,68,71,66,78,62,82,46,85,39,84,33,79,31,73,32,68,40,63,66,57,77,52,86,42,89,29,87,18,78,7,63,0]]],
  'C': [99,[[52,-1,35,2,19,13,9,32,7,51,9,70,19,88,35,99,52,101,66,99,80,92,89,79,93,67,72,67,65,80,54,85,42,83,33,74,30,62,30,39,33,27,39,19,48,15,57,16,67,23,72,35,93,35,88,19,80,8,67,1]]],
  'E': [88,[[11,0,11,100,80,100,80,83,31,83,31,59,73,59,73,42,31,42,31,17,81,17,81,0]]],
  'R': [96,[[11,0,11,100,61,100,78,93,86,81,87,65,83,52,70,42,89,0,68,0,52,39,31,39,31,0],[31,54,52,54,61,57,67,67,64,79,56,84,31,85]]],
};
const UP_LO: Font = {
  'I': [43,[[11,0,11,100,31,100,31,0]]],
  'L': [80,[[11,0,11,100,32,100,32,17,75,17,75,0]]],
  'N': [108,[[11,0,11,100,31,100,77,34,77,100,97,100,97,0,79,0,31,69,31,0]]],
  'O': [105,[[53,-1,17,15,7,50,17,84,53,101,89,84,99,50,89,15],[53,15,70,23,77,50,70,77,53,85,35,76,29,50,35,23]]],
  'S': [96,[[49,-1,19,8,7,29,28,29,44,15,67,22,65,35,22,48,11,64,19,91,49,101,75,94,88,71,68,71,48,85,35,82,32,68,77,52,89,29,80,9]]],
  'C': [99,[[52,-1,22,10,7,51,16,85,52,101,78,93,93,67,72,67,57,84,35,77,30,39,39,19,57,16,72,35,93,35,79,6]]],
  'E': [88,[[11,0,11,100,80,100,80,83,31,83,31,59,73,59,73,42,31,42,31,17,81,17,81,0]]],
  'R': [96,[[11,0,11,100,78,93,87,65,70,42,89,0,68,0,52,39,31,39,31,0],[31,54,63,58,65,78,31,85]]],
};
const IT: Font = {
  'F': [84,[[6,0,21,100,87,100,85,83,39,83,35,58,75,58,72,41,32,41,26,0]]],
  'I': [43,[[6,0,21,100,41,100,26,0]]],
  'G': [103,[[45,-1,26,3,14,14,8,32,11,62,22,82,37,95,56,101,74,100,91,87,96,67,75,67,72,77,66,82,58,84,48,82,40,75,33,63,30,33,38,19,55,17,66,25,72,38,52,38,54,52,95,52,87,0,74,0,76,13,61,2]]],
  'H': [105,[[6,0,20,100,40,100,35,60,77,60,83,100,103,100,89,0,68,0,75,43,32,43,26,0]]],
  'T': [83,[[26,0,38,82,9,82,12,100,90,100,87,82,58,82,46,0]]],
  'N': [107,[[6,0,21,100,41,100,75,34,85,100,105,100,90,0,72,0,36,69,26,0]]],
  'L': [79,[[6,0,21,100,41,100,29,17,71,17,68,0]]],
};

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const both = (k: MassSite, p: P3[], d: P3) => { k.m.faceTo(p, d[0], d[1], d[2]); k.m.faceTo(p, -d[0], -d[1], -d[2]); };

const cut = new Map<number[][], { rings: XZ[][]; tris: XZ[][] }>();
function shape(poly: number[][]) {
  let hit = cut.get(poly);
  if (!hit) {
    const rings = poly.map((r) => { const out: XZ[] = []; for (let i = 0; i < r.length; i += 2) out.push([r[i], r[i + 1]]); return out; });
    cut.set(poly, (hit = { rings, tris: triangulate(rings) }));
  }
  return hit;
}

function letters(k: MassSite, f: Font, text: string, e: Edge, s: number, y: number, w: number, h: number, o: number, depth = 0, back = false) {
  let adv = 0;
  for (const ch of text) adv += ch === ' ' ? 35 : f[ch][0];
  const sx = w / adv, sy = h / 100;
  let x = s - w / 2;
  const face = k.m.col, surf = k.m.surf;
  for (const ch of text) {
    if (ch === ' ') { x += 35 * sx; continue; }
    const [a, ...polys] = f[ch];
    for (const poly of polys) {
      const { rings, tris } = shape(poly), P = (q: XZ, d: number) => at(e, x + q[0] * sx, y + q[1] * sy, d);
      k.m.paint({ s: surf, c: face });
      for (const t of tris) k.m.faceTo(t.map((q) => P(q, o)), e.nx, 0, e.nz);
      if (back) { k.m.paint(BODY); for (const t of tris) k.m.faceTo(t.map((q) => P(q, o - depth)), -e.nx, 0, -e.nz); }
      if (depth) {
        k.m.paint(flat(0x6a2a12));
        for (const r of rings) for (let i = 0; i < r.length; i++) {
          const A = r[i], B = r[(i + 1) % r.length], du = B[0] - A[0], dv = B[1] - A[1];
          k.m.faceTo([P(A, o), P(B, o), P(B, o - depth), P(A, o - depth)], -e.tx * dv, du, -e.tz * dv);
        }
      }
    }
    x += a * sx;
  }
}

function crest(k: MassSite, e: Edge, s: number, y: number, h: number, o: number, grow: number, depth = 0) {
  const c = blockI(grow), P = (u: number, v: number, d = o) => at(e, s + u * h, y + v * h, d);
  for (let i = 0; i + 1 < c.length; i++) {
    const [a, v0] = c[i], [b, v1] = c[i + 1];
    if (v1 - v0 < 1e-6) continue;
    k.m.faceTo([P(-a, v0), P(a, v0), P(b, v1), P(-b, v1)], e.nx, 0, e.nz);
  }
  if (!depth) return;
  for (const side of [1, -1]) for (let i = 0; i + 1 < c.length; i++) {
    const [a, v0] = c[i], [b, v1] = c[i + 1], du = (b - a) * side, dv = v1 - v0;
    k.m.faceTo([P(a * side, v0), P(b * side, v1), P(b * side, v1, o - depth), P(a * side, v0, o - depth)], e.tx * dv * side, -du * side, e.tz * dv * side);
  }
  for (const [i, d] of [[0, -1], [7, 1]]) { const [a, v] = c[i]; k.m.faceTo([P(-a, v), P(a, v), P(a, v, o - depth), P(-a, v, o - depth)], 0, d, 0); }
}

const SEG: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 4: 'fgbc', 5: 'afgcd' };
function digit(k: MassSite, ch: string, s: number, y: number, w: number, h: number, o: number) {
  const t = h * 0.13, m = y + h / 2, on = SEG[ch];
  const bar = (id: string, a: number, b: number, c: number, d: number) => { if (on.includes(id)) quad(k, WEST, a, b, c, d, o); };
  if (ch === '1') { quad(k, WEST, s + w / 2 - t / 2, s + w / 2 + t / 2, y, y + h, o); return; }
  bar('a', s, s + w, y + h - t, y + h); bar('g', s, s + w, m - t / 2, m + t / 2); bar('d', s, s + w, y, y + t);
  bar('f', s, s + t, m + t / 2, y + h - t); bar('b', s + w - t, s + w, m + t / 2, y + h - t);
  bar('e', s, s + t, y + t, m - t / 2); bar('c', s + w - t, s + w, y + t, m - t / 2);
}

function sign(k: MassSite, e: Edge, s: number, y: number, w: number, h: number, o: number, text: string, fg: number, bg: number, lit: boolean, font?: string) {
  const lines = text.split('/');
  k.signs.push({ text: lines[0], ...(lines.length > 1 ? { lines } : {}), ...(font ? { font } : {}), p: at(e, s, y, o), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit });
}

function bar(k: MassSite, e: Edge, a: XZ, b: XZ, w: number) {
  if (k.lod === 0) { k.m.beam(at(e, a[0], a[1]), at(e, b[0], b[1]), w); return; }
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (-(b[1] - a[1]) / l) * w * 0.6, v = ((b[0] - a[0]) / l) * w * 0.6;
  both(k, [at(e, a[0] - u, a[1] - v), at(e, b[0] - u, b[1] - v), at(e, b[0] + u, b[1] + v), at(e, a[0] + u, a[1] + v)], [e.nx, 0, e.nz]);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, B = k.model.base, near = k.lod === 0, mid = k.lod === 1, far = k.lod === 2;
  const y0 = B + LO, y1 = B + HI, g = k.groundY(XM, (Z0 + Z1) / 2);
  const o = far ? 0.12 : mid ? 0.05 : 0.02;

  m.paint(STEEL);
  for (const z of POSTS) m.box(XM, g - 0.5, z, 0.36, y0 - g + 0.55, 0.36, 1, 0, 3);
  if (!far) {
    m.box(XM, g - 0.3, 1368.9, 0.14, y0 - g + 0.35, 0.14, 1, 0, 3);
    m.paint(flat(0xc4c1ba, SURF.concrete)).box(XM, g - 0.4, 1368.9, 4.4, 0.48, 12.4);
    m.paint(flat(0xc9cbcc)).box(XM + 0.2, g + 1.3, 1368.9, 0.22, 0.7, 0.55, 1, 0, 0);
    m.paint(flat(0x74777a)).box(XM + 0.5, g, 1369.5, 0.7, 0.95, 0.8);
    m.paint(flat(0x2c2f33)).cyl(XM + 0.3, g + 0.05, 1373.3, 0.3, 0.33, 1.05, near ? 10 : 6);
    if (near) {
      m.paint(flat(0x6f7275)).box(XM + 0.15, g, 1368.9, 0.3, 1.1, 0.5);
      m.paint(STEEL); for (const z of POSTS) m.box(XM, g + 0.05, z, 0.56, 0.08, 0.56);
    }
  }

  const s0 = 0.15, s1 = W - 0.15, v0 = y0 + 0.95, v1 = y1 - 0.12, r0 = y0 + 0.1, r1 = y0 + 0.85;
  m.paint(flat(NAVY)); quad(k, WEST, s0, s1, v0, v1, o);
  if (!far) {
    sign(k, WEST, W / 2, (v0 + v1) / 2, s1 - s0, v1 - v0, o + 0.02, 'WELCOME TO/DEMIRJIAN/PARK', 0xf4f4f4, NAVY, true);
    m.paint(BLACK); quad(k, WEST, s0, s1, r0, r1, o);
    m.paint(WHITE);
    quad(k, WEST, s0, s1, y0 + 0.03, r0, o + 0.005); quad(k, WEST, s0, s1, r1, r1 + 0.05, o + 0.005);
    for (const s of [2.9, 6.1]) quad(k, WEST, s - 0.03, s + 0.03, r0, r1, o + 0.005);
    sign(k, WEST, 1.15, (r0 + r1) / 2, 1.7, 0.5, o + 0.02, 'ILLINI', 0xf0f2f4, 0x0d0e11, true, 'condensed');
    sign(k, WEST, 7.9, (r0 + r1) / 2, 1.6, 0.5, o + 0.02, 'GUEST', 0xf0f2f4, 0x0d0e11, true, 'condensed');
    m.paint(LED);
    const dy = r0 + 0.12, dh = 0.5, dw = 0.28, d = o + 0.01;
    digit(k, '2', 2.35, dy, dw, dh, d); digit(k, '1', 6.5, dy, dw, dh, d);
    digit(k, '4', 3.75, dy, dw, dh, d); digit(k, '5', 4.12, dy, dw, dh, d); digit(k, '0', 4.66, dy, dw, dh, d); digit(k, '0', 5.03, dy, dw, dh, d);
    for (const t of [0.3, 0.7]) quad(k, WEST, 4.5, 4.57, dy + dh * t - 0.035, dy + dh * t + 0.035, d);
  } else {
    m.paint(WHITE); quad(k, WEST, 1.5, 7.5, v0 + 1.4, v0 + 2.4, o + 0.1); quad(k, WEST, s0, s1, r0 + 0.2, r0 + 0.5, o);
  }

  const T = edgeAB([X0 + 0.3, Z0], [X0 + 0.3, Z1]), arch = (s: number) => y1 + 0.55 + 1.0 * (1 - ((s - W / 2) / 4.4) ** 2);
  const foot = y1 + 0.15;
  m.paint(STEEL);
  if (far) {
    for (const [a, b] of [[0.2, 3.3], [5.7, 8.8]]) { m.paint(ORANGE); both(k, [at(T, a, y1 + 0.3), at(T, b, y1 + 0.3), at(T, b, y1 + 0.9), at(T, a, y1 + 0.9)], [1, 0, 0]); }
    m.paint(BODY).box(XM, y1, 1368.9, 0.6, 1.0, 2.2, 1, 0, 1);
    m.paint(ORANGE); both(k, [[XM, y1 + 1.1, 1368.5], [XM, y1 + 1.1, 1369.3], [XM, y1 + 2.2, 1369.3], [XM, y1 + 2.2, 1368.5]], [1, 0, 0]);
  } else {
    const n = near ? 10 : 6, A = 0.15, Z = W - 0.15, S = (i: number) => A + ((Z - A) * i) / n;
    bar(k, T, [A, foot], [Z, foot], 0.08);
    for (let i = 0; i <= n; i++) {
      const s = S(i);
      if (i < n) bar(k, T, [s, arch(s)], [S(i + 1), arch(S(i + 1))], 0.08);
      if (i === 0 || i === n || (near ? i % 3 === 0 || i === 7 : i % 2 === 0)) bar(k, T, [s, i === 0 || i === n ? y1 : foot], [s, arch(s)], 0.07);
      if (near && i < n && i % 2 === 1) { const c = (s + S(i + 1)) / 2; bar(k, T, [s, foot], [c, arch(c)], 0.06); bar(k, T, [S(i + 1), foot], [c, arch(c)], 0.06); }
    }
    if (near) for (const s of [3.5, 5.5]) m.box(XM, y1, Z0 + s, 0.2, 0.3, 0.15, 1, 0, 3);
    m.paint(BODY).box(XM, y1 + 0.15, 1368.9, 0.7, 0.9, 2.2, 1, 0, 0);
    m.paint(STEEL).box(XM, y1 + 1.0, 1368.9, 0.12, 0.6, 0.3, 1, 0, 3);
    const f = near ? UP : UP_LO, dep = near ? 0.1 : 0;
    m.paint(ORANGE); letters(k, f, 'ILLINOIS', T, 1.72, y1 + 0.26, 3.2, 0.74, 0.16, dep, true);
    m.paint(ORANGE); letters(k, f, 'SOCCER', T, 7.28, y1 + 0.26, 3.15, 0.74, 0.16, dep, true);
    const cy = y1 + 1.62, ch = 1.05;
    for (const [e, front] of [[edgeAB([XM - 0.12, Z0], [XM - 0.12, Z1]), true], [edgeAB([XM + 0.12, Z1], [XM + 0.12, Z0]), false]] as [Edge, boolean][]) {
      m.paint(WHITE); crest(k, e, W / 2, cy, ch, 0, 0.05);
      m.paint(ORANGE); crest(k, e, W / 2, cy, ch, 0.02, 0);
      if (front && near) { m.paint(BODY); crest(k, e, W / 2, cy, ch, -0.001, 0.05, 0.24); }
    }
  }

  m.paint(ORANGE);
  if (far) { quad(k, EAST, 0.6, 8.4, y0 + 1.3, y0 + 2.1, o); return; }
  if (near) letters(k, IT, 'FIGHTING ILLINI', EAST, W / 2, y0 + 1.25, 8.1, 0.95, o);
  else sign(k, EAST, W / 2, y0 + 1.72, 8.4, 1.4, o + 0.02, 'FIGHTING ILLINI', 0xf2621c, 0x1b1e24, false);
  sign(k, EAST, W / 2, y0 + 2.75, 3.8, 0.62, o + 0.02, 'HOME OF THE', 0xeeeeee, 0x1b1e24, false);
  if (near) {
    m.paint(flat(0x0e1013));
    for (const e of [edgeAB([X1, Z0], [X0, Z0]), edgeAB([X0, Z1], [X1, Z1])]) for (let y = y0 + 0.6; y < y1 - 0.2; y += 0.6) quad(k, e, 0.08, e.len - 0.08, y, y + 0.04, 0.01);
  }
}

export default {
  id: 'osm:way/1164985613',
  style(st) { st.wall = BODY; st.trim = BODY; st.deck = BODY; st.roof = BODY; st.parapet = 0; st.cornice = 0; },
  draw,
  collide(k) {
    if (k.index !== 0) return;
    const B = k.model.base;
    for (const z of POSTS) k.m.box(XM, B - 1, z, 0.4, LO + 1, 0.4);
    k.m.box(XM + 0.4, B - 1, 1369.3, 0.9, 2.1, 1.3);
    k.m.box(XM + 0.3, B - 1, 1373.3, 0.6, 2.1, 0.6);
  },
} satisfies Site;
