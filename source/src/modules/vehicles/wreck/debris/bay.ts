import { pace, type Steps } from '../../dooranim/steps.ts';
import { at, faceN, MeshBuilder, solid, type Mat, type P3 } from '../../mesh.ts';
import type { Model, Part } from '../../model.ts';
import { BAY_MARK } from './bits.ts';
import { clamp, mix } from './cut.ts';

export interface Lid { z0: number; z1: number; w0: number; w1: number; sweep: number; y0: number; y1: number }

const dull = (c: number, rough = 0.85, metal = 0) => solid(c, rough, metal, 0);
const RIM = dull(0x121314, 0.95), WALL = dull(0x0c0c0d, 0.95), DEEP = dull(0x080809, 0.95);
const COVER = dull(0x2a2b2e, 0.7), RIB = dull(0x34353a, 0.7), CAST = dull(0x4a4946, 0.65, 0.25), RAIL = dull(0x26272a, 0.75);
const HOSE = dull(0x141415, 0.8), TANK = dull(0x5c584c, 0.7), CAP = dull(0x6e5a1c, 0.7), RED = dull(0x4e1612, 0.7), CABLE = dull(0x6a3a14, 0.7);

function sheet(b: MeshBuilder, rows: P3[][], n: P3, m: Mat | ((i: number, j: number) => Mat)) {
  const i = rows.length >> 1, j = rows[0].length >> 1, a = Math.max(0, i - 1), c = Math.max(0, j - 1);
  const f = faceN(rows[a][c], rows[a + 1][c], rows[a + 1][c + 1], rows[a][c + 1]);
  b.grid(rows, m, { flip: f[0] * n[0] + f[1] * n[1] + f[2] * n[2] < 0, crease: -0.3 });
}

function lump(b: MeshBuilder, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat, soft = 4, seg = 16) {
  const e = 2 / soft, rings = [[1, 0], [1, 0.6], [0.93, 0.86], [0.74, 0.98], [0.4, 1.03], [0.02, 1.04]];
  const rows = rings.map(([r, t]) => {
    const row: P3[] = [];
    for (let k = 0; k <= seg; k++) {
      const a = ((k % seg) / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      row.push([x + (Math.sign(c) * Math.abs(c) ** e * r * w) / 2, y + t * h, z + (Math.sign(s) * Math.abs(s) ** e * r * d) / 2]);
    }
    return row;
  });
  const f = faceN(rows[0][0], rows[1][0], rows[1][1], rows[0][1]);
  b.grid(rows, m, { flip: f[0] < 0, closed: true, crease: -0.3 });
}

function hose(b: MeshBuilder, pts: P3[], r: number, m = HOSE) {
  const out: P3[] = [], n = pts.length;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 3; k++) {
    const t = k / 3, P = (q: number) => pts[clamp(q, 0, n - 1)];
    out.push([0, 1, 2].map((a) => {
      const p0 = P(i - 1)[a], p1 = P(i)[a], p2 = P(i + 1)[a], p3 = P(i + 2)[a];
      return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    }) as P3);
  }
  out.push(pts[n - 1]);
  b.tube(out, r, m, 6, false);
}

export const halfAt = (L: Lid, z: number) => mix(L.w0, L.w1, clamp((z - L.z0 - L.sweep) / (L.z1 - L.z0 - L.sweep), 0, 1));
const frontAt = (L: Lid, x: number) => L.z0 + L.sweep * clamp((Math.abs(x) - L.w0 * 0.45) / (L.w0 * 0.55), 0, 1);

export const DEEP_BAY = 0.15;

export function* bay(m: Model, L: Lid, top: (x: number, z: number) => number, lod: number): Steps<Part> {
  const b = new MeshBuilder(Math.max(1, lod)), deep = DEEP_BAY, len = L.z1 - L.z0;
  b.rig = [0, BAY_MARK, 0, 0];
  const slope = (z: number) => mix(L.y0, L.y1, (z - L.z0) / len);
  const skin = (x: number, z: number) => {
    let s = 0, n = 0;
    for (const [dx, dz] of [[0, 0], [0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]]) { const h = top(x + dx, z + dz); if (h > 0) { s += clamp(h, slope(z) - 0.1, slope(z) + 0.07); n++; } }
    return n ? s / n : slope(z) - 0.02;
  };

  const lie = (z: number) => (skin(-0.25, z) + skin(0, z) + skin(0.25, z)) / 3;
  const f0 = L.z0 + 0.1, f1 = L.z1 - 0.1, a0 = lie(f0), a1 = Math.max(lie(f1), a0), deck = (z: number) => mix(a0, a1, (z - f0) / (f1 - f0));

  const NU = lod ? 12 : 18, NV = lod ? 10 : 14, rows: P3[][] = [], dip: number[][] = [];
  const crowd = (t: number) => { const u = t * 2 - 1; return Math.sign(u) * (1 - (1 - Math.abs(u)) ** 1.5); };
  for (let i = 0; i <= NV; i++) {
    const row: P3[] = [], dr: number[] = [], v = (crowd(i / NV) + 1) / 2;
    for (let j = 0; j <= NU; j++) {
      const u = crowd(j / NU), zf = frontAt(L, u * L.w0), z = mix(zf, L.z1, v), hw = halfAt(L, z), x = u * hw;
      const edge = Math.min((1 - Math.abs(u)) * hw, z - zf, L.z1 - z), k = clamp((edge - 0.02) / 0.16, 0, 1), s = k * k * (3 - 2 * k);
      row.push([x * 1.01, mix(skin(x, z) - 0.012, Math.min(deck(z) - deep, skin(x, z) - 0.05), s), z]);
      dr.push(s);
    }
    rows.push(row); dip.push(dr);
    if (i % pace(6) === 0) yield;
  }
  sheet(b, rows, [0, 1, 0], (i, j) => { const s = dip[i][j] + dip[i + 1][j + 1]; return s < 0.3 ? RIM : s < 1.8 ? WALL : DEEP; });
  const shell = b.count;
  yield;

  const cz = (L.z0 + L.z1) / 2, w = L.w0 - 0.06, H = deep - 0.02, tilt = -Math.atan((a1 - a0) / (f1 - f0));
  const seg = lod ? 10 : 16;
  b.with(at(0, deck(cz) - deep - 0.01, cz, tilt), () => {
    lump(b, 0, 0, len / 2 - 0.1, L.w1 * 1.8, H * 0.95, 0.16, RAIL, 8, seg);
    const rail: P3[] = [];
    for (let i = -4; i <= 4; i++) { const x = (i / 4) * w; rail.push([x, H * 0.75, frontAt(L, x) - cz + 0.1]); }
    hose(b, rail, 0.03, RAIL);
    if (m.electric) {
      lump(b, 0, 0, 0.04, w * 1.5, H * 0.8, len * 0.62, COVER, 5, seg);
      lump(b, 0, H * 0.7, 0.04, w * 0.9, H * 0.2, len * 0.36, DEEP, 5, seg);
      hose(b, [[w * 0.7, H * 0.4, -len * 0.2], [w * 0.82, H * 0.6, 0], [w * 0.78, H * 0.5, len * 0.3]], 0.014, CABLE);
      return;
    }
    const ew = Math.min(0.58, w * 1.05), el = Math.min(0.44, len * 0.48), ex = 0.03, ez = 0.05;
    lump(b, ex, 0, ez, ew, H * 0.7, el, CAST, 4, seg);
    lump(b, ex, H * 0.6, ez + 0.02, ew * 0.9, H * 0.42, el * 0.82, COVER, 4.5, seg);
    for (let i = -1; i <= 1; i++) hose(b, [[ex + i * ew * 0.16, H * 1.02, ez - el * 0.22], [ex + i * ew * 0.16, H * 1.04, ez + 0.02], [ex + i * ew * 0.16, H * 1.02, ez + el * 0.26]], 0.011, RIB);
    lump(b, ex + ew * 0.3, H * 0.95, ez - el * 0.18, 0.05, 0.025, 0.05, CAP, 2, 8);
    for (let i = 0; i < 4; i++) {
      const x = ex + (i - 1.5) * ew * 0.19;
      hose(b, [[x, H * 0.8, ez - el * 0.3], [x, H * 0.78, ez - el * 0.58], [x, H * 0.4, ez - el * 0.7]], 0.024, COVER);
    }
    lump(b, ex, H * 0.15, ez - el * 0.7, ew * 0.85, H * 0.4, 0.1, COVER, 3, seg);
    const sx = (ew / 2 + w) / 2 + 0.01, sw = clamp(w - ew / 2 - 0.08, 0.11, 0.22);
    lump(b, -sx, 0, -len * 0.06, sw, H * 0.8, 0.25, HOSE, 6, seg);
    lump(b, -sx, H * 0.78, -len * 0.06 - 0.08, 0.05, 0.03, 0.05, RED, 2.5, 8);
    lump(b, sx + 0.03, 0, -len * 0.1, sw * 1.1, H * 0.85, 0.27, COVER, 3.5, seg);
    hose(b, [[sx, H * 0.7, -len * 0.1], [(sx + ew / 2) / 2 + 0.02, H * 0.9, -0.04], [ew / 2 - 0.02, H * 0.75, 0.02]], 0.032);
    hose(b, [[-sx, H * 0.5, -len * 0.06 - 0.1], [-sx * 0.7, H * 0.6, -len * 0.3], [-ew * 0.3, H * 0.5, ez - el * 0.5]], 0.018);
    hose(b, [[ex - ew * 0.3, H * 0.5, ez + el * 0.4], [ex - ew * 0.2, H * 0.65, len * 0.34], [ex + ew * 0.3, H * 0.5, len * 0.36]], 0.016);
    lump(b, -sx, 0, len * 0.24, sw * 0.8, H * 0.7, 0.14, TANK, 2.6, seg);
    lump(b, sx + 0.02, 0, len * 0.22, sw * 0.7, H * 0.75, 0.12, TANK, 2.4, 10);
    for (const s of [-1, 1]) lump(b, s * (L.w1 - 0.2), 0, len * 0.33, 0.17, H * 0.95, 0.17, RAIL, 2, 12);
  });
  yield;

  for (let i = 0; i < b.count; i++) {
    const x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2];
    const up = clamp((y - (deck(z) - deep)) / deep, 0, 1), face = 0.5 + 0.5 * clamp(b.nrm[i * 3 + 1], 0, 1);
    const grime = 0.9 + 0.1 * Math.sin(x * 23 + z * 17) * Math.sin(z * 29 - x * 11);
    const k = (i < shell ? 0.45 : 0.45 + 0.55 * up) * face * grime;
    for (let c = 0; c < 3; c++) b.col[i * 3 + c] *= k;
  }
  return { geo: b.build(), skin: null };
}
