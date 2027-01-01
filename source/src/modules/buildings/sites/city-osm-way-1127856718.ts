
import { SURF, at, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';

const surf = (s: number, c: number): Surf => ({ s, c });
const WALL = surf(SURF.metal_corrugated, 0x8a8883), SEAM = surf(SURF.plain, 0x7d7b77), RIB = surf(SURF.plain, 0x96948f);
const FASCIA = surf(SURF.plain, 0xcdd0d1), FRAME = surf(SURF.plain, 0xb4b8ba), MULLION = surf(SURF.plain, 0xc4c9cc);
const SOUTH = surf(SURF.panel_translucent, 0x9c9fa1), DAY = surf(SURF.panel_translucent, 0xb0b5b5), GRID = surf(SURF.plain, 0xc6c9ca);
const NORTH = [0x3a3b3e, 0x3e3f42, 0x37383b].map((c) => surf(SURF.lamp, c));
const DOORBAR = surf(SURF.plain, 0x77777a), DOORPANE = surf(SURF.glass, 0x3a444b), VENT = surf(SURF.louver, 0x8b9094);
const SILVER = surf(SURF.plain, 0xe2e5e8), STONE = surf(SURF.dressed, 0xd6cdbb), LAMP = surf(SURF.lamp, 0xfff1d6), DARK = surf(SURF.plain, 0x2e3134);

const STEPS = 28, BAYS = 5;
const EAVE = 0.5, CROWN = 1.1, OUT = 0.14;
const INSET = 2.6, DROP = -0.9;
const ROW = 0.85;

function arch(half: number, rise: number) {
  const R = (half * half + rise * rise) / (2 * rise);
  return (x: number) => 0.5 * Math.max(0, Math.sqrt(Math.max(0, R * R - x * x)) - (R - rise)) + 0.5 * rise * Math.sqrt(Math.max(0, 1 - (x / half) ** 2));
}

 
const COARSE: Record<string, [number, number[], number[], number[]]> = {
  '.': [40, [30,0,30,22,10,22,10,0], [2,3,0,2,0,1], []],
  'A': [105, [101,0,65,100,40,100,4,0,25,0,33,26,72,26,80,0,67,41,38,41,52,85], [3,9,10,3,4,5,6,7,0,6,0,1,2,3,10,9,3,5,9,5,6,1,2,10,1,10,8,8,9,6,8,6,1], []],
  'B': [105, [74,53,92,68,83,94,10,100,10,0,79,3,98,29,68,17,31,16,31,44,70,42,77,30,64,61,31,60,31,84,63,83,72,72], [4,13,14,4,8,9,7,8,4,7,4,5,7,5,6,0,1,2,3,4,14,3,14,15,13,4,9,13,9,10,11,7,6,11,6,0,2,3,15,2,15,16,12,13,10,12,10,11,12,11,0,0,2,16,0,16,12], []],
  'C': [105, [30,33,34,76,56,85,81,69,100,74,79,97,46,101,14,83,6,41,19,12,47,-1,79,3,101,27,83,34,56,15], [2,3,4,2,4,5,2,5,6,2,6,7,7,8,9,9,10,11,11,12,13,11,13,14,1,2,7,1,7,9,9,11,14,9,14,0,9,0,1], []],
  'D': [105, [79,92,10,100,10,0,76,6,99,51,66,22,31,16,31,84,66,78,78,51], [2,6,7,5,6,2,5,2,3,5,3,4,1,2,7,1,7,8,9,5,4,9,4,0,0,1,8,0,8,9], []],
  'E': [97, [91,0,91,16,31,16,31,43,84,43,84,59,31,59,31,84,88,84,88,100,10,100,10,0], [11,0,1,11,1,2,11,2,3,3,4,5,3,5,6,7,8,9,7,9,10,7,10,11,11,3,6,11,6,7], []],
  'F': [89, [83,84,83,100,10,100,10,0,31,0,31,37,82,37,82,53,31,53,31,84], [9,0,1,9,1,2,9,2,3,3,4,5,5,6,7,5,7,8,8,9,3,8,3,5], []],
  'G': [113, [30,33,35,76,57,85,83,70,102,75,90,92,57,101,19,88,6,50,19,12,57,-1,104,16,104,53,60,53,60,37,85,37,85,23,57,15], [2,3,4,2,4,5,2,5,6,2,6,7,7,8,9,9,10,11,12,13,14,12,14,15,12,15,16,1,2,7,1,7,9,11,12,16,11,16,17,0,1,9,9,11,17,9,17,0], []],
  'I': [40, [31,0,31,100,10,100,10,0], [2,3,0,2,0,1], []],
  'L': [89, [84,0,84,16,31,16,31,100,10,100,10,0], [5,0,1,5,1,2,5,2,3,5,3,4], []],
  'M': [121, [111,0,111,100,83,100,61,25,38,100,10,100,10,0,28,0,27,82,53,0,68,0,93,82,93,0], [11,12,0,11,0,1,11,1,2,11,2,3,5,6,7,5,7,8,8,9,10,10,11,3,10,3,4,4,5,8,4,8,10], []],
  'N': [105, [95,0,95,100,77,100,78,22,34,100,10,100,10,0,28,0,27,77,71,0], [8,9,0,0,1,2,0,2,3,3,4,5,5,6,7,5,7,8,5,8,0,5,0,3], []],
  'O': [113, [94,88,56,101,19,88,6,50,19,12,56,-1,91,11,107,50,78,24,51,15,32,29,27,57,38,79,62,85,78,76,86,50], [3,11,12,10,11,3,10,3,4,10,4,5,5,6,7,7,0,1,1,2,3,1,3,12,1,12,13,1,13,14,9,10,5,7,1,14,7,14,15,7,15,8,8,9,5,8,5,7], []],
  'R': [105, [102,0,75,42,95,59,94,85,73,99,10,100,10,0,31,0,31,38,55,38,78,0,67,56,31,54,31,84,64,83,76,69], [6,12,13,6,7,8,9,10,0,9,0,1,9,1,2,9,2,3,3,4,5,5,6,13,5,13,14,12,6,8,12,8,9,3,5,14,3,14,15,3,15,11,11,12,9,11,9,3], []],
  'S': [97, [81,51,29,73,48,87,89,76,80,93,49,101,15,91,14,57,71,28,49,14,24,29,4,26,14,8,70,1,91,29], [13,14,0,2,3,4,2,4,5,2,5,6,9,10,11,9,11,12,9,12,13,1,2,6,1,6,7,1,7,8,8,9,13,8,13,0,8,0,1], []],
  'T': [89, [87,84,87,100,2,100,2,84,34,84,34,0,55,0,55,84], [7,0,1,7,1,2,2,3,4,4,5,6,4,6,7,4,7,2], []],
  'X': [97, [96,0,62,53,93,100,71,100,49,65,26,100,4,100,36,53,1,0,23,0,49,40,74,0], [10,11,0,10,0,1,10,1,2,10,2,3,10,3,4,10,4,5,10,5,6,10,6,7,10,7,8,10,8,9], []],
};
let coarse = false;
const GLYPHS: Record<string, [number, number[], number[], number[]]> = {
  '.': [40, [30,0,30,22,10,22,10,0], [2,3,0,2,0,1], [4]],
  'A': [105, [101,0,65,100,40,100,4,0,25,0,33,26,72,26,80,0,67,41,38,41,52,85], [3,9,10,3,4,5,6,7,0,6,0,1,2,3,10,9,3,5,9,5,6,1,2,10,1,10,8,8,9,6,8,6,1], [8,11]],
  'B': [105, [92,45,74,53,86,58,92,68,91,84,83,94,62,100,10,100,10,0,79,3,95,14,98,29,74,21,68,17,31,16,31,44,70,42,77,30,69,64,64,61,31,60,31,84,63,83,70,79,72,72], [8,20,21,8,14,15,13,14,8,13,8,9,13,9,10,13,10,11,11,0,1,1,2,3,1,3,4,1,4,5,5,6,7,7,8,21,7,21,22,20,8,15,20,15,16,12,13,11,5,7,22,5,22,23,5,23,24,5,24,18,19,20,16,19,16,17,17,12,11,17,11,1,1,5,18,1,18,19,1,19,17], [12,18,25]],
  'C': [105, [42,18,30,33,27,57,34,76,41,82,56,85,72,81,81,69,100,74,92,88,79,97,46,101,31,97,14,83,8,68,6,41,11,25,19,12,31,3,47,-1,79,3,92,12,101,27,83,34,70,18,56,15], [6,7,8,6,8,9,6,9,10,6,10,11,6,11,12,12,13,14,12,14,15,12,15,16,12,16,17,17,18,19,17,19,20,17,20,21,21,22,23,21,23,24,21,24,25,5,6,12,17,21,25,17,25,0,17,0,1,17,1,2,4,5,12,12,17,2,12,2,3,12,3,4], [26]],
  'D': [105, [94,75,79,92,56,99,10,100,10,0,56,0,76,6,93,24,99,51,75,34,66,22,54,17,31,16,31,84,51,83,66,78,75,67,78,51], [4,12,13,11,12,4,11,4,5,11,5,6,11,6,7,7,8,0,7,0,1,1,2,3,3,4,13,3,13,14,3,14,15,10,11,7,1,3,15,1,15,16,1,16,17,9,10,7,7,1,17,7,17,9], [9,18]],
  'E': [97, [91,0,91,16,31,16,31,43,84,43,84,59,31,59,31,84,88,84,88,100,10,100,10,0], [11,0,1,11,1,2,11,2,3,3,4,5,3,5,6,7,8,9,7,9,10,7,10,11,11,3,6,11,6,7], [12]],
  'F': [89, [83,84,83,100,10,100,10,0,31,0,31,37,82,37,82,53,31,53,31,84], [9,0,1,9,1,2,9,2,3,3,4,5,5,6,7,5,7,8,8,9,3,8,3,5], [10]],
  'G': [113, [42,18,30,33,27,57,35,76,46,84,57,85,73,81,83,70,102,75,90,92,70,100,57,101,32,97,19,88,8,68,6,50,11,25,19,12,39,1,57,-1,83,3,104,16,104,53,60,53,60,37,85,37,85,23,73,17,57,15], [6,7,8,6,8,9,6,9,10,6,10,11,6,11,12,12,13,14,12,14,15,12,15,16,12,16,17,17,18,19,17,19,20,17,20,21,22,23,24,22,24,25,22,25,26,5,6,12,21,22,26,21,26,27,21,27,28,4,5,12,17,21,28,17,28,0,17,0,1,17,1,2,3,4,12,12,17,2,12,2,3], [29]],
  'I': [40, [31,0,31,100,10,100,10,0], [2,3,0,2,0,1], [4]],
  'L': [89, [84,0,84,16,31,16,31,100,10,100,10,0], [5,0,1,5,1,2,5,2,3,5,3,4], [6]],
  'M': [121, [111,0,111,100,83,100,61,25,38,100,10,100,10,0,28,0,27,82,53,0,68,0,93,82,93,0], [11,12,0,11,0,1,11,1,2,11,2,3,5,6,7,5,7,8,8,9,10,10,11,3,10,3,4,4,5,8,4,8,10], [13]],
  'N': [105, [95,0,95,100,77,100,78,22,34,100,10,100,10,0,28,0,27,77,71,0], [8,9,0,0,1,2,0,2,3,3,4,5,5,6,7,5,7,8,5,8,0,5,0,3], [10]],
  'O': [113, [105,68,94,88,81,97,56,101,32,97,19,88,8,68,6,50,11,25,19,12,32,4,56,-1,73,1,91,11,103,28,107,50,84,38,78,24,66,17,51,15,42,18,32,29,27,57,30,67,38,79,46,84,62,85,78,76,84,62,86,50], [7,22,23,7,23,24,21,22,7,21,7,8,21,8,9,21,9,10,21,10,11,11,12,13,11,13,14,11,14,15,15,0,1,15,1,2,15,2,3,3,4,5,3,5,6,3,6,7,3,7,24,3,24,25,3,25,26,3,26,27,20,21,11,15,3,27,15,27,28,15,28,29,15,29,16,15,16,17,19,20,11,11,15,17,11,17,18,11,18,19], [16,30]],
  'R': [105, [102,0,75,42,86,47,95,59,97,70,94,85,87,92,73,99,10,100,10,0,31,0,31,38,55,38,78,0,73,60,67,56,31,54,31,84,64,83,73,79,76,69], [9,16,17,9,10,11,12,13,0,12,0,1,12,1,2,12,2,3,12,3,4,12,4,5,5,6,7,5,7,8,8,9,17,8,17,18,16,9,11,16,11,12,5,8,18,5,18,19,5,19,20,5,20,14,15,16,12,12,5,14,12,14,15], [14,21]],
  'S': [97, [89,42,81,51,37,64,29,73,32,82,48,87,62,83,68,74,89,76,80,93,68,99,49,101,29,99,15,91,9,74,14,57,28,48,63,38,71,28,63,16,49,14,32,18,24,29,4,26,14,8,34,0,70,1,87,14,91,29], [27,28,0,27,0,1,6,7,8,6,8,9,6,9,10,6,10,11,6,11,12,12,13,14,12,14,15,12,15,16,21,22,23,21,23,24,21,24,25,21,25,26,26,27,1,5,6,12,20,21,26,4,5,12,19,20,26,3,4,12,3,12,16,18,19,26,18,26,1,2,3,16,2,16,17,17,18,1,17,1,2], [29]],
  'T': [89, [87,84,87,100,2,100,2,84,34,84,34,0,55,0,55,84], [7,0,1,7,1,2,2,3,4,4,5,6,4,6,7,4,7,2], [8]],
  'X': [97, [96,0,62,53,93,100,71,100,49,65,26,100,4,100,36,53,1,0,23,0,49,40,74,0], [10,11,0,10,0,1,10,1,2,10,2,3,10,3,4,10,4,5,10,5,6,10,6,7,10,7,8,10,8,9], [12]],
};

function letters(m: MeshBuf, e: Edge, text: string, s: number, y: number, cap: number, o: number, depth: number, fit = 1e9, track = 0.04) {
  const adv = (ch: string) => (GLYPHS[ch] ? GLYPHS[ch][0] / 100 : 0.36) + track;
  let w = -track;
  for (const ch of text) w += adv(ch);
  const k = Math.min(cap, fit / w);
  let x = s - (w * k) / 2;
  for (const ch of text) {
    const g = (coarse && COARSE[ch]) || GLYPHS[ch];
    if (g) {
      const [, P, T, E] = g, n = P.length / 2, i0 = m.nv;
      for (let i = 0; i < n; i++) {
        const u = x + (P[2 * i] / 100) * k, v = y + (P[2 * i + 1] / 100) * k;
        m.v(e.a[0] + e.tx * u + e.nx * o, v, e.a[1] + e.tz * u + e.nz * o, e.nx, 0, e.nz, u, v);
      }
      for (let i = 0; i < T.length; i += 3) m.tri(i0 + T[i], i0 + T[i + 1], i0 + T[i + 2]);
      if (depth > 0) {
        let a = 0;
        for (const b of E) {
          for (let i = a; i < b; i++) {
            const j = i + 1 < b ? i + 1 : a;
            const u0 = x + (P[2 * i] / 100) * k, v0 = y + (P[2 * i + 1] / 100) * k, u1 = x + (P[2 * j] / 100) * k, v1 = y + (P[2 * j + 1] / 100) * k;
            const du = u1 - u0, dv = v1 - v0, l = Math.hypot(du, dv) || 1, nu = dv / l, nv = -du / l;
            const nx = e.tx * nu, nz = e.tz * nu, q = m.nv;
            for (const [u, v, d] of [[u0, v0, o - depth], [u1, v1, o - depth], [u1, v1, o], [u0, v0, o]]) m.v(e.a[0] + e.tx * u + e.nx * d, v, e.a[1] + e.tz * u + e.nz * d, nx, nv, nz, u, v);
            m.q(q, q + 1, q + 2, q + 3);
          }
          a = b;
        }
      }
    }
    x += adv(ch) * k;
  }
}

const quad = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);

function end(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, r = k.detail.roof, eave = r.eave, half = e.len / 2, far = k.lod === 2, north = e.nz < 0;
  const top = (s: number) => { const p = at(e, Math.min(e.len, Math.max(0, s)), 0); return r.heightAt(p[0], p[2]); };
  const under = (s: number) => top(s) - (EAVE + (CROWN - EAVE) * Math.sin((Math.PI * Math.min(e.len, Math.max(0, s))) / e.len));
  const n = [STEPS, 14, 6][k.lod], o = far ? 0.1 : 0.04, fo = far ? 0.2 : OUT;
  const a = INSET, b = e.len - INSET, sill = eave - DROP;
  const strip = (p: number, q: number, l0: number, l1: number, h0: number, h1: number, d: number) => m.wall(e, p, q, l0, h0, p, l0, d, h1, l1);
  const reach = (y: number) => {
    let l = a, h = half;
    if (under(a) >= y) return a;
    for (let i = 0; i < 14; i++) { const c = (l + h) / 2; if (under(c) < y) l = c; else h = c; }
    return Math.max(a, l - 0.05);
  };

  const cuts = [a];
  for (let i = 1; i < n; i++) { const s = (e.len * i) / n; if (s > a + 0.1 && s < b - 0.1) cuts.push(s); }
  cuts.push(b);
  const cols = k.lod ? 18 : 28;
  if (north && !k.lod) {
    for (let i = 0; i < cols; i++) {
      const p = a + ((b - a) * i) / cols, q = a + ((b - a) * (i + 1)) / cols;
      m.paint(NORTH[(i * 7 + (i >> 2)) % 3]); strip(p, q, sill, sill, under(p) + 0.08, under(q) + 0.08, o);
    }
  } else {
    m.paint(north ? NORTH[0] : SOUTH);
    const v0 = m.nv;
    for (const [s, y] of [[a, sill], [b, sill], ...cuts.slice().reverse().map((s) => [s, under(s) + 0.08])]) m.v(e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o, e.nx, 0, e.nz, s - a, y - sill);
    for (let i = 1; i <= cuts.length; i++) m.tri(v0, v0 + i, v0 + i + 1);
  }

  m.paint(FASCIA);
  const ext = far ? 0 : 0.1;
  for (let i = 0; i < n; i++) {
    const c0 = (e.len * i) / n, c1 = (e.len * (i + 1)) / n, p = i ? c0 : -ext, q = i < n - 1 ? c1 : e.len + ext;
    const l0 = under(c0), l1 = under(c1), h0 = top(c0) + 0.05, h1 = top(c1) + 0.05;
    strip(p, q, l0, l1, h0, h1, fo);
    if (k.lod) continue;
    m.faceTo([at(e, p, l0, 0), at(e, q, l1, 0), at(e, q, l1, fo), at(e, p, l0, fo)], 0, -1, 0);
    m.faceTo([at(e, p, h0, -0.05), at(e, q, h1, -0.05), at(e, q, h1, fo), at(e, p, h0, fo)], 0, 1, 0);
  }
  const bar = north ? MULLION : GRID;
  if (far) {
    const y = sill + ROW, l = reach(y);
    m.paint(bar); quad(m, e, l, e.len - l, y - 0.08, y + 0.08, o + 0.05);
    return;
  }
  m.paint(VENT);
  quad(m, e, half - 3.5, half + 3.5, under(half) + 0.35, under(half) + 0.72, fo + 0.02);
  m.paint(FRAME);
  if (k.lod) quad(m, e, a - 0.08, b + 0.08, sill - 0.12, sill + 0.04, o + 0.1); else m.relief(e, a - 0.08, b + 0.08, sill - 0.12, sill + 0.04, o + 0.1, false);
  for (const s of [a, b]) m.relief(e, s - 0.06, s + 0.06, sill, under(s) + 0.05, o + 0.06, true);
  const t = k.lod ? 0.055 : 0.04;
  m.paint(bar);
  for (let i = 1; i < cols; i++) { const s = a + ((b - a) * i) / cols; quad(m, e, s - t, s + t, sill, under(s) + 0.05, o + 0.05); }
  for (let y = sill + ROW; y < under(half) - 0.25; y += ROW) {
    const l = reach(y), g = y < sill + ROW * 1.5 ? t * 1.6 : t;
    quad(m, e, l, e.len - l, y - g, y + g, o + 0.058);
  }
}

function overhead(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, o = (d.seat ?? 0) + 0.12;
  m.paint(DOORBAR);
  quad(m, e, a, b, y, y + d.h, o);
  if (k.lod) { m.paint(DOORPANE); quad(m, e, a + 0.1, b - 0.1, y + 0.3, y + d.h - 0.1, o + 0.03); return; }
  const C = 5, R = 5, t = 0.045, cw = (b - a - 0.1) / C, rh = (d.h - 0.35) / R;
  m.paint(DOORPANE);
  for (let i = 0; i < C; i++) for (let j = 0; j < R; j++) {
    const s = a + 0.05 + i * cw, v = y + 0.3 + j * rh;
    quad(m, e, s + t, s + cw - t, v + t, v + rh - t, o + 0.015);
  }
}

function side(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, eave = k.detail.roof.eave, L = e.len, bay = L / BAYS, far = k.lod === 2;
  const y0 = eave - 2.0, y1 = eave - 0.85, a = 1.0, b = L - 1.0;
  m.paint(FASCIA);
  if (k.lod) quad(m, e, far ? 0 : -0.1, far ? L : L + 0.1, eave - EAVE, eave + 0.05, far ? 0.15 : 0.1); else m.ebox(e, -0.1, L + 0.1, eave - EAVE, eave + 0.05, 0, 0.1);
  m.paint(DAY).wall(e, a, b, y0, y1, 0, 0, far ? 0.1 : 0.04);
  if (far) return;
  m.paint(FRAME);
  if (k.lod) {
    quad(m, e, a - 0.06, b + 0.06, y0 - 0.1, y0 + 0.02, 0.1);
    quad(m, e, a - 0.06, b + 0.06, y1 - 0.02, y1 + 0.08, 0.1);
  } else {
    m.relief(e, a - 0.06, b + 0.06, y0 - 0.08, y0 + 0.02, 0.11, false);
    m.relief(e, a - 0.06, b + 0.06, y1 - 0.02, y1 + 0.06, 0.09, false);
    for (const s of [a, b]) m.relief(e, s - 0.05, s + 0.05, y0, y1, 0.08, false);
  }
  const cols = Math.round((b - a) / (k.lod ? 1.5 : 0.75)), t = k.lod ? 0.035 : 0.018;
  m.paint(GRID);
  for (let i = 1; i < cols; i++) { const s = a + ((b - a) * i) / cols; quad(m, e, s - t, s + t, y0, y1, 0.075); }
  for (const f of k.lod ? [0.5] : [1 / 3, 2 / 3]) { const y = y0 + (y1 - y0) * f; quad(m, e, a, b, y - t, y + t, 0.08); }
  const foot = k.model.base - 0.3;
  for (let i = 1; i < BAYS; i++) {
    const s = i * bay;
    if (k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < d.w / 2 + 0.3)) continue;
    m.paint(RIB);
    if (k.lod) quad(m, e, s - 0.12, s + 0.12, foot, y0 - 0.1, 0.06); else m.relief(e, s - 0.12, s + 0.12, foot, y0 - 0.08, 0.05, false);
    if (!k.lod) m.paint(FRAME).ebox(e, s + 0.2, s + 0.3, k.model.base + 0.15, y0 - 0.08, 0.02, 0.12, 2);
  }
  for (const d of k.doors) if (d.wall === w && d.leaf === 'overhead') overhead(k, d);
}

function wing(k: MassSite) {
  const m = k.m, B = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nz < -0.9 && k.lod < 2) {
      const mid = e.len / 2, o = k.lod ? 0.08 : 0.07, d = k.lod ? 0 : 0.07;
      m.paint(SILVER);
      coarse = k.lod > 0;
      letters(m, e, 'REX AND ALICE A. MARTIN', mid, B + 2.35, 0.45, o, d, 9.6);
      letters(m, e, 'SOFTBALL TRAINING CENTER', mid, B + 1.75, 0.36, o, d, 8.6);
      if (k.lod) continue;
      for (const s of [mid - 4.5, mid - 1.5, mid + 1.5, mid + 4.5]) {
        m.paint(DARK).ebox(e, s - 0.2, s + 0.2, B + 3.3, B + 3.4, 0, 0.22);
        m.paint(LAMP).ebox(e, s - 0.16, s + 0.16, B + 3.28, B + 3.3, 0.04, 0.2, 2);
      }
    }
    if (k.lod < 2 && e.nz < 0.5) {
      m.paint(STONE);
      const gaps = (w.fit?.panels ?? []).map((p) => [p.s0, p.s1]);
      for (const r of w.runs) {
        if (r.hide > B + 0.5) continue;
        let s = r.s0;
        for (const [g0, g1] of [...gaps, [r.s1, r.s1]].sort((p, q) => p[0] - q[0])) {
          if (Math.min(g0, r.s1) - s > 0.1) m.relief(e, s, Math.min(g0, r.s1), B - 0.4, B + 0.45, 0.05, k.lod > 0);
          s = Math.max(s, g1);
        }
      }
    }
  }
}

export default {
  id: 'osm:way/1127856718',
  keepCorrections: true,
  style(st, { mass }) {
    if (mass.part === 1) return;
    st.wall = { ...WALL };
    st.trim = { ...RIB };
  },
  arrange(_city, model) {
    const d = model.detail![model.masses.findIndex((q) => q.part === 0)], r = d.roof;
    const { cx, cz, ux, uz, hl, hw } = r.box, f = arch(hw, r.top - r.eave);
    const heightAt = (x: number, z: number) => r.eave + f(-(x - cx) * uz + (z - cz) * ux);
    const P = (a: number, b: number): P3 => [cx + ux * a - uz * b, r.eave + f(b), cz + uz * a + ux * b];
    const faces: P3[][] = [];
    for (let j = 0; j < STEPS; j++) {
      const b0 = -hw + (2 * hw * j) / STEPS, b1 = -hw + (2 * hw * (j + 1)) / STEPS;
      faces.push([P(-hl, b0), P(hl, b0), P(hl, b1), P(-hl, b1)]);
    }
    const walls: typeof r.walls = [];
    for (const w of d.walls) {
      const e = w.e;
      if (Math.abs(e.nx * ux + e.nz * uz) < 0.9) continue;
      const pts: P3[] = [at(e, 0, r.eave), at(e, e.len, r.eave)];
      for (let j = STEPS - 1; j > 0; j--) { const A = at(e, (e.len * j) / STEPS, r.eave); pts.push([A[0], heightAt(A[0], A[2]), A[2]]); }
      walls.push({ e, pts });
      if (w.fit) w.fit.crossings = [];
    }
    d.gables = undefined;
    d.roof = { ...r, faces, walls, heightAt };
  },
  draw(k) {
    if (k.mass.part === 1) { wing(k); return; }
    if (k.mass.part !== 0) return;
    const { ux, uz } = k.detail.roof.box;
    for (const w of k.detail.walls) {
      if (Math.abs(w.e.nx * ux + w.e.nz * uz) >= 0.9) end(k, w); else side(k, w);
    }
  },
} satisfies Site;
