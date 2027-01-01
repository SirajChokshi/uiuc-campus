import { MODE, SURF, TRIM, at, mixc, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';


const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function both(m: MeshBuf, p: P3[], dx: number, dy: number, dz: number) { m.faceTo(p, dx, dy, dz); m.faceTo(p, -dx, -dy, -dz); }

function sheet(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }

function textWidth(font: Record<string, number[]>, text: string, h: number) {
  let w = 0;
  for (const c of text) w += font[c]?.[0] ?? 0;
  return (w * h) / 100;
}

function lettering(m: MeshBuf, font: Record<string, number[]>, text: string, e: Edge, s: number, y: number, h: number, o: number, depth: number, face: Surf, side: Surf, up = 0) {
  const k = h / 100, rx = e.nz, rz = -e.nx, dir = rx * e.tx + rz * e.tz > 0 ? 1 : -1;
  let x0 = e.a[0] + e.tx * s, z0 = e.a[1] + e.tz * s;
  for (const c of text) {
    const g = font[c];
    if (!g) continue;
    const rings = g[1], p0 = 2 + rings;
    let n = 0;
    for (let i = 0; i < rings; i++) n += g[2 + i];
    const X = (i: number) => g[p0 + 2 * i] * k, Y = (i: number) => g[p0 + 2 * i + 1] * k;
    const P = (i: number, d: number): P3 => [x0 + rx * X(i) + e.nx * d, y + Y(i), z0 + rz * X(i) + e.nz * d];
    m.paint(face);
    const b = m.nv;
    const nl = Math.hypot(1, up);
    for (let i = 0; i < n; i++) m.v(...P(i, o + depth), e.nx / nl, up / nl, e.nz / nl, X(i), Y(i));
    for (let t = p0 + 2 * n; t < g.length; t += 3) {
      const [i, j, l] = [g[t], g[t + 1], g[t + 2]];
      if ((X(j) - X(i)) * (Y(l) - Y(i)) - (Y(j) - Y(i)) * (X(l) - X(i)) > 0) m.tri(b + i, b + j, b + l); else m.tri(b + i, b + l, b + j);
    }
    if (depth > 0) {
      m.paint(side);
      for (let r = 0, i0 = 0; r < rings; i0 += g[2 + r++]) {
        for (let q = 0; q < g[2 + r]; q++) {
          const i = i0 + q, j = i0 + ((q + 1) % g[2 + r]), dx = X(j) - X(i), dy = Y(j) - Y(i);
          m.faceTo([P(i, o), P(j, o), P(j, o + depth), P(i, o + depth)], rx * dy, -dx, rz * dy);
        }
      }
    }
    x0 += e.tx * dir * g[0] * k; z0 += e.tz * dir * g[0] * k;
  }
}

const FONT: Record<string, number[]> = {
  " ": [29,0],
  "A": [81,2,8,4,71,103,46,103,-3,-3,21,-3,31,20,53,20,54,-3,77,-3,53,41,39,41,52,74,52,56,2,9,10,10,11,8,8,9,2,2,3,4,5,6,7,5,7,0,0,1,2,0,2,10,0,10,8,8,2,4,8,4,5,8,5,0],
  "B": [72,3,11,5,5,56,103,24,103,3,-3,47,-2,58,3,68,15,73,38,65,53,76,65,79,85,72,98,36,60,40,81,56,80,58,71,53,63,27,19,32,42,50,40,52,33,48,22,2,11,12,2,16,17,20,16,2,20,2,3,20,3,4,20,4,5,20,5,6,20,6,7,7,8,9,7,9,10,7,10,0,1,2,12,1,12,13,11,2,17,11,17,18,19,20,7,0,1,13,0,13,14,15,11,18,15,18,19,15,19,7,7,0,14,7,14,15],
  "E": [67,1,12,24,103,3,-3,59,-3,64,20,29,20,33,39,65,39,69,62,38,62,41,80,75,80,80,103,10,11,0,1,2,3,1,3,4,1,4,5,5,6,7,5,7,8,5,8,9,9,10,0,9,0,1,9,1,5],
  "I": [34,1,4,24,-3,46,103,24,103,3,-3,2,3,0,2,0,1],
  "L": [63,1,6,24,103,3,-3,56,-3,61,20,29,20,46,103,4,5,0,4,0,1,4,1,2,4,2,3],
  "N": [83,1,10,24,103,3,-3,25,-3,36,55,51,-3,73,-3,95,103,73,103,61,45,46,103,8,9,0,0,1,2,0,2,3,0,3,4,0,4,5,5,6,7,5,7,8,5,8,0],
  "O": [83,2,16,10,29,-3,44,-4,60,2,73,15,83,34,88,57,88,78,81,94,70,103,54,104,39,98,26,85,16,66,10,42,11,22,17,6,46,19,36,20,32,26,32,50,42,73,48,79,59,81,68,70,67,50,60,31,13,18,19,13,19,20,13,20,21,17,18,13,17,13,14,17,14,15,17,15,0,17,0,1,17,1,2,17,2,3,3,4,5,3,5,6,3,6,7,3,7,8,8,9,10,8,10,11,8,11,12,8,12,13,8,13,21,8,21,22,8,22,23,8,23,24,16,17,3,3,8,24,3,24,25,3,25,16],
  "S": [72,1,32,27,-4,41,-4,53,0,63,9,69,21,72,36,68,50,59,58,42,66,39,70,43,78,51,81,57,78,58,68,78,68,77,92,63,103,50,104,38,100,25,89,18,77,17,61,19,52,26,45,50,32,47,23,37,19,29,23,29,34,8,34,8,10,15,1,30,31,0,30,0,1,30,1,2,30,2,3,30,3,4,4,5,6,4,6,7,4,7,8,4,8,9,12,13,14,12,14,15,12,15,16,12,16,17,12,17,18,18,19,20,18,20,21,18,21,22,18,22,23,27,28,29,27,29,30,11,12,18,26,27,30,26,30,4,10,11,18,10,18,23,25,26,4,9,10,23,9,23,24,24,25,4,24,4,9],
};
const HALO: Record<string, number[]> = {
  " ": [29,0],
  "A": [81,2,8,4,73,106,44,106,-7,-6,23,-6,33,17,50,17,51,-6,80,-6,49,58,50,44,44,44,46,50,2,10,11,2,11,8,9,10,2,2,3,4,5,6,7,5,7,0,0,1,2,0,2,8,0,8,9,9,2,4,9,4,5,9,5,0],
  "B": [72,3,10,4,4,56,106,22,106,-1,-6,47,-5,71,14,76,34,70,52,80,68,82,85,74,101,39,63,42,78,54,78,51,65,31,22,35,39,48,38,46,24,2,10,11,13,10,2,2,14,15,17,14,2,17,2,3,17,3,4,17,4,5,17,5,6,17,6,7,17,7,8,17,8,9,9,0,1,1,2,11,1,11,12,13,2,15,13,15,16,16,17,9,9,1,12,9,12,13,9,13,16],
  "E": [67,1,12,22,106,-1,-6,61,-6,67,23,33,23,35,36,67,36,73,65,41,65,44,77,78,77,84,106,10,11,0,1,2,3,1,3,4,1,4,5,5,6,7,5,7,8,9,10,0,9,0,1,1,5,8,1,8,9],
  "I": [34,1,4,27,-6,49,106,22,106,-1,-6,2,3,0,2,0,1],
  "L": [63,1,6,22,106,-1,-6,59,-6,65,23,33,23,49,106,4,5,0,4,0,1,4,1,2,4,2,3],
  "N": [83,1,10,22,106,-1,-6,27,-6,37,41,49,-6,76,-6,98,106,70,106,61,59,48,106,8,9,0,0,1,2,0,2,3,0,3,4,0,4,5,5,6,7,5,7,8,5,8,0],
  "O": [83,2,12,8,28,-6,45,-7,61,0,85,33,91,79,84,96,71,106,54,107,37,100,13,67,8,21,15,4,46,22,35,27,35,49,44,72,58,78,65,69,64,51,57,32,10,13,14,10,14,15,12,13,10,12,10,11,12,11,0,12,0,1,12,1,2,12,2,3,3,4,5,3,5,6,3,6,7,7,8,9,7,9,10,7,10,15,7,15,16,7,16,17,19,12,3,3,7,17,3,17,18,3,18,19],
  "S": [72,1,21,26,-7,55,-2,72,20,75,36,71,51,42,69,52,78,54,65,81,65,80,93,63,106,36,103,16,77,17,51,47,32,43,24,35,22,32,37,5,37,5,9,14,-2,19,20,0,19,0,1,19,1,2,19,2,3,3,4,5,6,7,8,6,8,9,6,9,10,6,10,11,6,11,12,6,12,13,16,17,18,16,18,19,5,6,13,5,13,14,15,16,19,15,19,3,3,5,14,3,14,15],
};
const LITE: Record<string, number[]> = {
  " ": [29,0],
  "A": [81,2,8,4,71,103,46,103,-3,-3,21,-3,31,20,53,20,54,-3,77,-3,53,41,39,41,52,74,52,56,2,9,10,10,11,8,8,9,2,2,3,4,5,6,7,5,7,0,0,1,2,0,2,10,0,10,8,8,2,4,8,4,5,8,5,0],
  "B": [72,3,7,4,4,56,103,24,103,3,-3,47,-2,68,15,65,53,79,85,36,60,40,81,56,80,53,63,27,19,32,42,50,40,48,22,2,7,8,2,11,12,14,11,2,14,2,3,14,3,4,14,4,5,14,5,6,6,0,1,1,2,8,1,8,9,7,2,12,7,12,13,13,14,6,6,1,9,6,9,10,10,7,13,10,13,6],
  "E": [67,1,12,24,103,3,-3,59,-3,64,20,29,20,33,39,65,39,69,62,38,62,41,80,75,80,80,103,10,11,0,1,2,3,1,3,4,1,4,5,5,6,7,5,7,8,5,8,9,9,10,0,9,0,1,9,1,5],
  "I": [34,1,4,24,-3,46,103,24,103,3,-3,2,3,0,2,0,1],
  "L": [63,1,6,24,103,3,-3,56,-3,61,20,29,20,46,103,4,5,0,4,0,1,4,1,2,4,2,3],
  "N": [83,1,10,24,103,3,-3,25,-3,36,55,51,-3,73,-3,95,103,73,103,61,45,46,103,8,9,0,0,1,2,0,2,3,0,3,4,0,4,5,5,6,7,5,7,8,5,8,0],
  "O": [83,2,8,6,29,-3,60,2,83,34,88,78,70,103,39,98,16,66,11,22,46,19,32,26,32,50,42,73,59,81,67,50,7,9,10,7,10,11,8,9,7,8,7,0,8,0,1,8,1,2,8,2,3,3,4,5,5,6,7,5,7,11,5,11,12,13,8,3,3,5,12,3,12,13],
  "S": [72,1,18,27,-4,53,0,69,21,68,50,39,70,51,81,58,68,78,68,77,92,63,103,38,100,18,77,19,52,50,32,37,19,29,34,8,34,8,10,16,17,0,16,0,1,1,2,3,5,6,7,5,7,8,5,8,9,5,9,10,5,10,11,5,11,12,14,15,16,14,16,1,4,5,12,4,12,13,13,14,1,13,1,3,13,3,4],
};
const NAME = 'ILLINOIS BASEBALL';

const FASCIA = flat(0x35373b), SEAM = flat(0x404348), EDGE = flat(0x4c4f54), DARK = flat(0x26282b), POST = flat(0x303236), SHUTTER = flat(0x45484c);
const ORANGE = flat(0xff6a1a), KEY = flat(0xe6d6c8), SIDE = flat(0x8a2e12);
const RAIL = flat(0x5a4038), HOOD = flat(0x8e9193), GREY = flat(0x9a9c9c), LIGHT = flat(0xc4c5c2), STONE = flat(0xc2b8a6, SURF.concrete);
const CEIL = flat(0x5e5b56), DESK = flat(0xd9d5cc), LAMP = flat(0xd9c8ae, SURF.lamp), BLACK = flat(0x1c1d20);

function lean(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, up: number, c0 = m.col, c1 = c0) {
  const l = Math.hypot(1, up), b = m.nv, keep = m.col;
  const put = (s: number, y: number, c: number) => { m.col = c; m.v(...at(e, s, y, o), e.nx / l, up / l, e.nz / l, s, y); };
  put(s0, y0, c0); put(s1, y0, c0); put(s1, y1, c1); put(s0, y1, c1);
  m.q(b, b + 1, b + 2, b + 3);
  m.col = keep;
}
function cheek(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * dir, 0, e.tz * dir);
}
function deck(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, dir: number) {
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, dir, 0);
}
function block(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, top = true) {
  sheet(m, e, s0, s1, y0, y1, o1); cheek(m, e, s0, y0, y1, o0, o1, -1); cheek(m, e, s1, y0, y1, o0, o1, 1);
  if (top) deck(m, e, s0, s1, y1, o0, o1, 1);
}
function tipped(m: MeshBuf, e: Edge, s: number, y: number, o: number, w: number, h: number, d: number, tip: number, grille?: Surf) {
  const c = Math.cos(tip), n = Math.sin(tip);
  const P = (i: number, j: number, q: number): P3 => at(e, s + (i * w) / 2, y + (j * h * c - q * d * n) / 2, o + (q * d * c + j * h * n) / 2);
  const F = (a: number[], b: number[], f: number[], g: number[], ds: number, dy: number, dout: number) =>
    m.faceTo([a, b, f, g].map((v) => P(v[0], v[1], v[2])), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  F([-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1], 0, c, n);
  F([-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], 0, -c, -n);
  F([-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1], -1, 0, 0);
  F([1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], 1, 0, 0);
  F([-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], 0, n, -c);
  if (grille) m.paint(grille);
  F([-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], 0, -n, c);
}

interface Front { e: Edge; a: number; b: number; y0: number; y1: number; d: number; top: number }

function enamel(k: MassSite, from: number, c: number) {
  const m = k.m, S = 60;
  const id = k.kit.id(`press-letters|${c}`, { mode: MODE.punched, floorH: S, w: S, h: 20, sill: 30, recess: 0, cols: 1, rows: 1, trim: c, trimBits: TRIM.spandrel, frame: c, frameW: 0.05, seed: 1, lit: 0, room: 0, band: 0, glass: c, group: 1, shutter: c, accent: c, lift: 0.5 });
  if (!id) return;
  for (let v = from; v < m.nv; v++) {
    const i = v * 10, j = v * 4;
    if (((m.c[j] << 16) | (m.c[j + 1] << 8) | m.c[j + 2]) !== c) continue;
    m.f[i + 6] += 10; m.f[i + 7] += 10; m.f[i + 8] = S; m.f[i + 9] = id;
  }
}

function sign(k: MassSite, f: Front) {
  const m = k.m, { e } = f, h = (0.56 * (f.b - f.a)) / textWidth(FONT, NAME, 1), y = (f.y1 + f.top) / 2 - h / 2, w = textWidth(FONT, NAME, h), s = e.len / 2 - w / 2 - 0.08;
  if (k.lod === 2) { m.paint(flat(0xc85a30)); sheet(m, e, s, s + w, y + 0.1, y + h - 0.1, 0.2); return; }
  if (k.lod === 0) lettering(m, HALO, NAME, e, s, y, h, 0.1, 0, KEY, SIDE);
  const from = m.nv;
  if (k.lod === 1) lettering(m, LITE, NAME, e, s, y, h, 0.16, 0, ORANGE, SIDE);
  else lettering(m, FONT, NAME, e, s, y, h, 0.1, 0.05, ORANGE, SIDE);
  enamel(k, from, ORANGE.c);
}

function fascia(k: MassSite, f: Front) {
  const m = k.m, { e, a, b, y1, top } = f;
  m.paint(FASCIA); sheet(m, e, a, b, y1, top, k.lod === 2 ? 0.1 : 0.05);
  if (k.lod === 2) return;
  m.paint(EDGE);
  if (k.lod === 0) {
    m.relief(e, a, b, y1 - 0.02, y1 + 0.07, 0.09); m.relief(e, a, b, top - 0.08, top + 0.02, 0.09);
    m.paint(SEAM);
    const n = 40;
    for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; sheet(m, e, s - 0.025, s + 0.025, y1 + 0.07, top - 0.08, 0.065); }
  }
}

function doorway(m: MeshBuf, e: Edge, s: number, y0: number, back: number, leaf: number) {
  m.paint(flat(0xc9c3b6)); block(m, e, s - 0.52, s + 0.52, y0, y0 + 1.3, back, back + 0.06);
  m.paint(flat(leaf)); sheet(m, e, s - 0.44, s + 0.44, y0, y0 + 1.22, back + 0.075);
  m.paint(flat(0x2c3236)); sheet(m, e, s - 0.12, s + 0.12, y0 + 0.6, y0 + 1.05, back + 0.09);
  m.paint(GREY); sheet(m, e, s + 0.26, s + 0.38, y0 + 0.2, y0 + 0.25, back + 0.09);
}
function monitor(m: MeshBuf, e: Edge, s: number, y: number, back: number) {
  m.paint(BLACK); block(m, e, s - 0.5, s + 0.5, y, y + 0.58, back, back + 0.1);
  m.paint(flat(0x3d4c58)); sheet(m, e, s - 0.46, s + 0.46, y + 0.04, y + 0.54, back + 0.115);
  m.paint(flat(0x6f8a6a)); sheet(m, e, s - 0.46, s + 0.46, y + 0.04, y + 0.26, back + 0.13);
}
function board(m: MeshBuf, e: Edge, s: number, y: number, back: number) {
  m.paint(GREY); block(m, e, s - 0.62, s + 0.62, y, y + 0.7, back, back + 0.04);
  m.paint(flat(0xd8d8d2)); sheet(m, e, s - 0.58, s + 0.58, y + 0.04, y + 0.66, back + 0.055);
  m.paint(flat(0x4a5a78));
  for (let j = 0; j < 4; j++) sheet(m, e, s - 0.48, s - 0.48 + 0.3 + ((j * 5) % 3) * 0.12, y + 0.5 - j * 0.11, y + 0.53 - j * 0.11, back + 0.07);
  m.paint(flat(0xa8503a)); sheet(m, e, s + 0.15, s + 0.45, y + 0.2, y + 0.5, back + 0.07);
}

function booths(k: MassSite, f: Front) {
  const m = k.m, { e, a, b, y0, y1, d } = f, near = k.lod === 0, bw = (b - a) / 4, back = -d + 0.04, drop = 0.5;
  if (k.lod === 2) {
    m.paint(flat(0x5a5650)); lean(m, e, a, b, y0, y1 - drop, 0.1, 0.6);
    m.paint(DARK); sheet(m, e, a, b, y1 - drop, y1, 0.12);
    for (let i = 1; i < 4; i++) sheet(m, e, a + i * bw - 0.2, a + i * bw + 0.2, y0, y1, 0.14);
    return;
  }
  m.paint(CEIL); deck(m, e, a, b, y1 - 0.03, -d, 0, -1);
  if (near) { m.paint(flat(0x4a4744)); deck(m, e, a, b, y0 + 0.02, -d, 0, 1); }
  m.paint(flat(0x8f897e)); cheek(m, e, a + 0.03, y0, y1, -d, -0.25, 1); m.paint(flat(0xbdb6a8)); cheek(m, e, b - 0.03, y0, y1, -d, -0.25, -1);
  for (let i = 0; i < 4; i++) {
    const s0 = a + i * bw, s1 = s0 + bw, tone = [0x8a8377, 0xa39b8c, 0x7d776d, 0xaaa292][i];
    m.paint(flat(tone)); lean(m, e, s0, s1, y0, y1, back, 0.6, shade(tone, 0.65), mixc(tone, 0xfff0d8, 0.25));
    if (near) {
      if (i === 0) { monitor(m, e, s0 + 1.1, y0 + 0.6, back); board(m, e, s0 + 2.8, y0 + 0.5, back); }
      else if (i === 1) { doorway(m, e, s0 + 1.1, y0, back, 0x6a3c2e); monitor(m, e, s0 + 2.8, y0 + 0.6, back); }
      else if (i === 2) { doorway(m, e, s0 + 1.0, y0, back, 0x4a4c4e); board(m, e, s0 + 2.7, y0 + 0.5, back); }
      else doorway(m, e, s0 + 1.3, y0, back, 0x6e675c);
    }
    m.paint(SHUTTER); lean(m, e, s0, s1, y1 - drop, y1, -0.22, 0.4, 0x3c3f43, 0x50545a);
    if (near) {
      m.paint(DARK);
      for (let j = 0; j < 4; j++) sheet(m, e, s0, s1, y1 - drop + j * 0.125, y1 - drop + j * 0.125 + (j ? 0.02 : 0.05), -0.205);
      m.paint(SHUTTER); deck(m, e, s0, s1, y1 - drop, -0.32, -0.22, -1);
    }
    const c = (s0 + s1) / 2;
    m.paint(LAMP);
    if (near) { sheet(m, e, c - 0.6, c + 0.6, y1 - drop - 0.15, y1 - drop - 0.1, -1.5); deck(m, e, c - 0.6, c + 0.6, y1 - drop - 0.15, -1.65, -1.5, -1); m.paint(GREY); for (const q of [-0.45, 0.45]) sheet(m, e, c + q - 0.01, c + q + 0.01, y1 - drop - 0.1, y1, -1.57); }
    else sheet(m, e, c - 0.8, c + 0.8, y1 - drop - 0.2, y1 - drop - 0.1, -1.5);
    if (i > 0) {
      m.paint(POST);
      if (near) block(m, e, s0 - 0.14, s0 + 0.14, y0, y1, -0.4, -0.02, false); else lean(m, e, s0 - 0.16, s0 + 0.16, y0, y1, -0.02, 0.5);
      if (i !== 2 && near) {
        m.paint(flat(0x8a8478)); cheek(m, e, s0 - 0.06, y0, y1, -d, -1.0, -1); cheek(m, e, s0 + 0.06, y0, y1, -d, -1.0, 1);
        if (near) { sheet(m, e, s0 - 0.06, s0 + 0.06, y0, y1, -1.0); m.paint(flat(0x3c4246)); for (const q of [-1, 1]) cheek(m, e, s0 + q * 0.08, y0 + 0.3, y0 + 1.3, -d + 0.3, -1.2, q); }
      }
    }
    if (!near) continue;
    for (let j = 0; j < 3; j++) {
      const s = s0 + 0.7 + j * 1.15 + ((i * 7 + j * 3) % 4) * 0.1, ch = 0.3 + ((i + j * 2) % 3) * 0.05;
      if (i === 2 && j === 2) continue;
      m.paint(flat(0x2a2b2e)); block(m, e, s - 0.2, s + 0.2, y0, y0 + ch, -1.2, -1.13);
      if ((i + j) % 3 !== 1) { m.paint(flat(0x8d9196)); sheet(m, e, s + 0.1, s + 0.44, y0 + 0.06, y0 + 0.28, -0.55); }
    }
    if (i === 2) {
      const s = s0 + 2.9;
      m.paint(BLACK); for (const [u, v] of [[-0.3, -0.2], [0.3, -0.2], [0, 0.3]]) m.beam(at(e, s + u, y0, -1.0 + v), at(e, s, y0 + 0.75, -1.0), 0.04);
      block(m, e, s - 0.13, s + 0.13, y0 + 0.75, y0 + 1.05, -1.35, -0.75);
      m.paint(flat(0x55595e)); block(m, e, s - 0.09, s + 0.09, y0 + 0.8, y0 + 0.98, -0.75, -0.55);
    }
  }
  m.paint(DESK); deck(m, e, a, b, y0 + 0.06, -0.75, 0, 1);
  if (near) { m.paint(flat(0x6a665f)); m.faceTo([at(e, a, y0, -0.75), at(e, b, y0, -0.75), at(e, b, y0 + 0.06, -0.75), at(e, a, y0 + 0.06, -0.75)], -e.nx, 0, -e.nz); }
  m.paint(STONE);
  if (near) m.ebox(e, a - 0.05, b + 0.05, y0 - 0.14, y0 + 0.05, -0.3, 0.1); else sheet(m, e, a, b, y0 - 0.14, y0 + 0.05, 0.08);
}

function roof(k: MassSite, f: Front) {
  const m = k.m, { e } = f, top = k.mass.y1, near = k.lod === 0, o = -0.45, ry = top + 1.2, r0 = 0.5, r1 = e.len - 0.5;
  for (const s of [8.6, 14.2]) {
    m.paint(HOOD);
    if (k.lod === 2) { m.ebox(e, s - 0.4, s + 0.4, top, top + 0.6, -1.8, -1.1, 1); continue; }
    const n = near ? 5 : 2, R = 0.42, c = -1.4, hw = 0.4, foot = top + 0.2;
    const P = (q: number, i: number): P3 => { const t = (Math.PI * i) / n; return at(e, q, foot + Math.sin(t) * R, c + Math.cos(t) * R); };
    for (let i = 0; i < n; i++) { const t = (Math.PI * (i + 0.5)) / n; m.faceTo([P(s - hw, i), P(s + hw, i), P(s + hw, i + 1), P(s - hw, i + 1)], e.nx * Math.cos(t), Math.sin(t), e.nz * Math.cos(t)); }
    sheet(m, e, s - hw, s + hw, top, foot, c + R);
    m.faceTo([at(e, s - hw, top, c - R), at(e, s + hw, top, c - R), at(e, s + hw, foot, c - R), at(e, s - hw, foot, c - R)], -e.nx, 0, -e.nz);
    m.paint(flat(0x7c7f81));
    for (const q of [-1, 1]) m.faceTo([at(e, s + q * hw, top, c + R), ...Array.from({ length: n + 1 }, (_, i) => P(s + q * hw, i)), at(e, s + q * hw, top, c - R)], e.tx * q, 0, e.tz * q);
  }
  if (k.lod === 2) return;
  if (near) {
    m.paint(LIGHT); m.ebox(e, 9.6, 11.0, top, top + 0.8, -4.6, -3.7, 1);
    m.paint(GREY); m.ebox(e, 11.0, 12.6, top, top + 0.4, -4.35, -3.95, 1);
    m.ebox(e, 2.5, 14.5, top, top + 0.18, -2.75, -2.55, 1);
    m.paint(DARK); deck(m, e, 9.9, 10.7, top + 0.82, -4.45, -3.85, 1);
    m.paint(GREY); m.ebox(e, 5.2, 6.2, top, top + 0.35, -4.4, -3.4, 1);
  }
  m.paint(RAIL);
  if (near) m.ebox(e, r0, r1, ry - 0.07, ry, o - 0.035, o + 0.035);
  else both(m, [at(e, r0, ry - 0.1, o), at(e, r1, ry - 0.1, o), at(e, r1, ry, o), at(e, r0, ry, o)], e.nx, 0, e.nz);
  const n = near ? 9 : 5;
  for (let i = 0; i <= n; i++) {
    const s = r0 + ((r1 - r0) * i) / n;
    if (near) m.ebox(e, s - 0.035, s + 0.035, top, ry, o - 0.035, o + 0.035, 3);
    else both(m, [at(e, s - 0.05, top, o), at(e, s + 0.05, top, o), at(e, s + 0.05, ry, o), at(e, s - 0.05, ry, o)], e.nx, 0, e.nz);
  }
  for (const s of [r0, r1]) {
    if (near) {
      m.ebox(e, s - 0.035, s + 0.035, ry - 0.07, ry, -3, o);
      m.ebox(e, s - 0.035, s + 0.035, top, ry, -3, -2.93, 3);
      m.beam(at(e, s, top, -1.3), at(e, s, ry - 0.05, o), 0.05);
    } else both(m, [at(e, s, ry - 0.1, -3), at(e, s, ry - 0.1, o), at(e, s, ry, o), at(e, s, ry, -3)], e.tx, 0, e.tz);
  }
  for (const s of [1.5, 6.6, 11.0, 15.6]) {
    m.paint(DARK);
    if (near) tipped(m, e, s, ry - 0.32, o + 0.2, 0.75, 0.42, 0.45, 0.45, flat(0x45484c));
    else sheet(m, e, s - 0.37, s + 0.37, ry - 0.52, ry - 0.12, o + 0.4);
  }
  for (const [s, h, w] of [[9.6, 0.3, 0.22], [10.6, 0.5, 0.22], [14.6, 0.55, 0.15], [16.3, 0.55, 0.15]]) {
    m.paint(POST);
    if (near) { m.ebox(e, s - 0.03, s + 0.03, top, ry + h, o - 0.25, o - 0.19, 3); m.paint(flat(0x4a4d51)); m.ebox(e, s - w, s + w, ry + h - 0.2, ry + h + 0.25, o - 0.19, o - 0.12); }
    else sheet(m, e, s - w, s + w, ry - 0.05, ry + h + 0.25, o - 0.15);
  }
}

function sides(k: MassSite, f: Front) {
  const m = k.m, B = k.model.base, top = k.top, near = k.lod === 0, brick = k.detail.style.wall;
  const course: Surf = { s: brick.s, c: shade(brick.c, 0.8) }, groove = flat(shade(brick.c, 0.55));
  for (const w of k.detail.walls) {
    const q = w.e;
    if (q === f.e) continue;
    if (near) { m.paint(DARK); sheet(m, q, 0, q.len, top - 0.2, top, 0.04); }
    for (const h of [2.2, 3.0, 3.8]) {
      const y = B + h;
      if (near) { m.paint(course).relief(q, -0.05, q.len + 0.05, y, y + 0.16, 0.06); m.paint(groove); sheet(m, q, 0, q.len, y - 0.07, y, 0.03); }
      else if (q.len < 10) { m.paint(groove); sheet(m, q, 0, q.len, y - 0.04, y + 0.14, 0.06); }
    }
    if (!near || q.len > 10) continue;
    const se = q.nx > 0, S = (t: number) => (se ? q.len - t : t);
    const box = (t0: number, t1: number, y0: number, y1: number, d: number) => m.relief(q, Math.min(S(t0), S(t1)), Math.max(S(t0), S(t1)), B + y0, B + y1, d);
    const line = (t0: number, t1: number, y0: number, y1: number, d: number) => sheet(m, q, Math.min(S(t0), S(t1)), Math.max(S(t0), S(t1)), B + y0, B + y1, d);
    m.paint(LIGHT); box(0.8, 1.35, 4.55, 5.2, 0.22); box(2.95, 3.45, 4.2, 4.9, 0.22);
    m.paint(GREY);
    for (const t of [3.07, 3.2, 3.33]) line(t - 0.025, t + 0.025, 0.6, 4.2, 0.09);
    if (se) {
      for (const t of [1.75, 1.9]) line(t - 0.025, t + 0.025, 4.5, top - B + 0.05, 0.09);
      m.paint(DARK); tipped(m, q, S(2.4), B + 5.35, 0.25, 0.4, 0.7, 0.35, 0.3, flat(0x45484c));
      m.paint(DARK); tipped(m, q, S(2.4), B + 4.5, 0.25, 0.45, 0.3, 0.3, 0.5, LAMP);
      m.paint(flat(0xeeeeea)); line(1.05, 1.37, 2.5, 2.95, 0.04);
      m.paint(flat(0x1f4fa0)); line(1.11, 1.31, 2.56, 2.78, 0.06);
    } else { m.paint(DARK); tipped(m, q, S(2.4), B + 5.3, 0.25, 0.4, 0.7, 0.35, 0.3, flat(0x45484c)); }
  }
}

export default {
  id: 'osm:way/856838412',
  keepCorrections: true,
  draw(k) {
    const front = k.detail.walls.find((w) => w.e.nx > 0.5 && w.e.nz < -0.5);
    const p = front?.fit?.panels.find((q) => q.depth < -1);
    if (!front || !p) return;
    const f: Front = { e: front.e, a: p.s0, b: p.s1, y0: p.y0, y1: p.y1, d: -p.depth, top: k.top };
    fascia(k, f); sign(k, f); booths(k, f); roof(k, f);
    if (k.lod < 2) sides(k, f);
  },
} satisfies Site;
