import { MODE, SURF, TRIM, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';


const WHITE: Surf = { s: SURF.plain, c: 0xf4f4f0 }, CEIL: Surf = { s: SURF.plain, c: 0xe2e0d8 };
const SHUT = 0x2f3a38, SASH = 0xc9cbc6;
const FLOOR: Surf = { s: SURF.concrete, c: 0xb4b0a8 }, BRICK: Surf = { s: SURF.brick, c: 0x9a6450 };
const BLOCK: Surf = { s: SURF.brick, c: 0xa8846c }, CAP: Surf = { s: SURF.concrete, c: 0xb49a84 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2b0 }, IRON: Surf = { s: SURF.metal, c: 0x262626 };
const SOIL: Surf = { s: SURF.plain, c: 0x4a3a2c };
const SLOPE = -7110;
const GABLES = [1049.9, 1058.65, 1067.4];
const X0 = 1043.2, ZS = -1212.75, ZM = -1222.325, K = 6.1 / (ZS - ZM);
const OUT = 3.4, KV = 0.56, FACE = 3.3, POST = 3.05, PITCH = 1.15;
const VA = 1.0, VB = 29.4;

type L3 = [number, number, number];
const quad = (k: MassSite, e: Edge, p: L3[], d: L3) =>
  k.m.faceTo(p.map(([s, y, o]) => at(e, s, y, o)), e.tx * d[0] + e.nx * d[2], d[1], e.tz * d[0] + e.nz * d[2]);
const along = (e: Edge, x: number) => (x - e.a[0]) * e.tx;
const half = (mid: boolean) => (mid ? 3.3 : 2.6);
const roofY = (eave: number, o: number) => eave - (o > 0 ? o * KV : o * K);
const rnd = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

function glass(k: MassSite, key: string, w: number, h: number, pad: number, more: Partial<Win>): number {
  const win: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h + 2 * pad, w, h, sill: pad, recess: 0.08, cols: 3, rows: 4, frameW: 0.04, barred: true, trimBits: TRIM.rail | TRIM.surround | TRIM.sill, trim: 0xf4f4f0, group: 1, shutter: SHUT, lift: 0, fit: 0, uneven: 0, band: 0, slab: undefined, base: undefined, frame: SASH, ...more };
  return k.kit.id(`carle-guest4-${key}`, win);
}

function group(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, n: number, shut: boolean, seed: number, o = 0.03) {
  const pad = 0.15, bay = w + (shut ? 1.3 : 0.4);
  const id = glass(k, `${w}x${h}x${n}${shut ? 's' : ''}`, w, h, pad, { group: n, trimBits: TRIM.rail | TRIM.surround | TRIM.sill | (shut ? TRIM.shutters : 0) });
  k.m.paint(k.detail.style.wall, id, bay).wall(e, c - bay / 2, c + bay / 2, y - pad, y + h + pad, seed * bay, 0, o);
}

function fan(k: MassSite, e: Edge, c: number, y: number, R: number) {
  const m = k.m, n = k.lod ? 8 : 16;
  const id = glass(k, 'fan', 2 * R, 2 * R, 0, { cols: 1, rows: 1, trimBits: 0, lift: 0.6 });
  const ring = (r: number, i: number, o: number): L3 => [c + r * Math.cos((i / n) * Math.PI), y + r * Math.sin((i / n) * Math.PI), o];
  m.paint(WHITE, id, 2 * R);
  const v = ([s, h, o]: L3) => m.v(...at(e, s, h, o), e.nx, 0, e.nz, s - (c - R), h - (y - R));
  const mid = v([c, y, 0.05]), first = m.nv;
  for (let i = 0; i <= n; i++) v(ring(R, i, 0.05));
  for (let i = 0; i < n; i++) m.tri(mid, first + i, first + i + 1);
  m.paint(WHITE);
  for (let i = 0; i < n; i++) quad(k, e, [ring(R, i, 0.08), ring(R + 0.12, i, 0.08), ring(R + 0.12, i + 1, 0.08), ring(R, i + 1, 0.08)], [0, 0, 1]);
  m.wall(e, c - R - 0.12, c + R + 0.12, y - 0.12, y + 0.03, 0, 0, 0.08);
  if (k.lod > 0) return;
  m.paint({ s: SURF.plain, c: SASH });
  for (const r of [0.3, 0.55, 0.78]) for (let i = 0; i < n; i++) quad(k, e, [ring(R * r, i, 0.07), ring(R * r + 0.025, i, 0.07), ring(R * r + 0.025, i + 1, 0.07), ring(R * r, i + 1, 0.07)], [0, 0, 1]);
  for (let i = 1; i < 8; i++) {
    const t = (i / 8) * Math.PI, dx = Math.cos(t), dy = Math.sin(t), o = 0.013, r0 = R * 0.3;
    quad(k, e, [[c + dx * r0 + dy * o, y + dy * r0 - dx * o, 0.07], [c + dx * R + dy * o, y + dy * R - dx * o, 0.07], [c + dx * R - dy * o, y + dy * R + dx * o, 0.07], [c + dx * r0 - dy * o, y + dy * r0 + dx * o, 0.07]], [0, 0, 1]);
  }
}

function crossGable(k: MassSite, w: Edge, c: number, mid: boolean, idx: number) {
  const south = w.nz > 0, face = south ? FACE : 0.1;
  const e = edgeAB(pt2(w, 0, face), pt2(w, w.len, face));
  const m = k.m, st = k.detail.style, eave = k.mass.y1, lod = k.lod;
  const hw = half(mid), sill = south ? roofY(eave, face) : eave, pitch = south ? PITCH : 1.0;
  const head = sill + (mid ? 2.0 : south ? 1.75 : 1.1), peak = head + hw * pitch, foot = south ? sill - 0.2 : eave - 1.0;
  const meet = (y: number) => Math.min(9.4 + face, (y - eave) / K + face + 0.2);
  const back = meet(peak), cheekBack = meet(head);
  m.paint(st.wall);
  quad(k, e, [[c - hw, foot, 0], [c + hw, foot, 0], [c + hw, head, 0], [c, peak, 0], [c - hw, head, 0]], [0, 0, 1]);
  for (const d of [-1, 1]) quad(k, e, [[c + d * hw, foot, 0], [c + d * hw, head - 0.2, -cheekBack], [c + d * hw, head, -cheekBack], [c + d * hw, head, 0]], [d, 0, 0]);
  const ov = lod === 2 ? 0 : 0.35, T = 0.1;
  for (const d of [-1, 1]) {
    const x = c + d * (hw + ov), y = head + T - ov * pitch;
    const p: L3[] = [[c, peak + T, ov], [x, y, ov], [x, y, -back], [c, peak + T, -back]];
    m.paint(st.roof, SLOPE); quad(k, e, p, [d, 1, 0]);
    if (lod === 2) continue;
    m.paint(WHITE);
    quad(k, e, [p[0], p[1], [x, y - 0.24, ov], [c, peak + T - 0.24, ov]], [0, 0, 1]);
    if (lod > 0) continue;
    quad(k, e, p.map(([s, h, o]): L3 => [s, h - 0.16, o]), [-d, -1, 0]);
    quad(k, e, [p[1], p[2], [x, y - 0.22, -back], [x, y - 0.22, ov]], [d, 0, 0]);
    const a = Math.min(x, c + d * (hw - 0.5)), b = Math.max(x, c + d * (hw - 0.5));
    m.ebox(e, a, b, y - 0.24, y, 0, ov - 0.01);
    m.wall(e, c + d * hw - (d > 0 ? 0.14 : 0), c + d * hw + (d > 0 ? 0 : 0.14), foot, y - 0.24, 0, 0, 0.02);
  }
  if (lod === 2) return;
  if (!south) quad(k, e, [[c - hw, foot, 0], [c + hw, foot, 0], [c + hw, foot, -face], [c - hw, foot, -face]], [0, -1, 0]);
  const y = south ? sill + 0.4 : eave - 0.7, n = idx * 4 + (south ? 0 : 20);
  if (mid) {
    const h = 1.7;
    group(k, e, c, y, 1.9, h, 2, false, n);
    for (const d of [-1, 1]) {
      group(k, e, c + d * 1.6, y, 0.9, h, 1, false, n + 1 + (d > 0 ? 1 : 0));
      const s = c + d * 2.32;
      m.paint({ s: SURF.plain, c: SHUT }).wall(e, s - 0.2, s + 0.2, y, y + h, 0, 0, 0.04);
      m.paint(WHITE).wall(e, c + d * 1.05 - 0.1, c + d * 1.05 + 0.1, y - 0.05, y + h + 0.05, 0, 0, 0.05);
    }
    fan(k, e, c, y + h + 0.12, 0.95);
  } else group(k, e, c, y, 2.2, 1.7, 2, true, n);
}

const posts = () => Array.from({ length: 8 }, (_, i) => VA + 0.2 + ((VB - VA - 0.45) * i) / 7);

function veranda(k: MassSite, w: Wall) {
  const m = k.m, e = w.e, base = k.model.base, lod = k.lod, eave = k.mass.y1;
  const lip = roofY(eave, OUT), lo = lip - 0.24, P = posts();
  if (k.col) {
    for (const s of P) m.ebox(e, s - 0.14, s + 0.14, base, lo, POST - 0.14, POST + 0.14, 3);
  } else {
    m.paint(k.detail.style.roof, SLOPE);
    quad(k, e, [[VA - 0.25, eave, 0], [VB + 0.25, eave, 0], [VB + 0.25, lip, OUT], [VA - 0.25, lip, OUT]], [0, 1, 0]);
    m.paint(CEIL); quad(k, e, [[VA - 0.25, lo, 0], [VB + 0.25, lo, 0], [VB + 0.25, lo, OUT], [VA - 0.25, lo, OUT]], [0, -1, 0]);
    m.paint(WHITE).wall(e, VA - 0.25, VB + 0.25, lo, lip, 0, 0, OUT);
    for (const [s, d] of [[VA - 0.25, -1], [VB + 0.25, 1]]) {
      m.paint(lod === 2 ? WHITE : k.detail.style.wall); quad(k, e, [[s, lo, 0], [s, lo, OUT], [s, lip, OUT], [s, eave, 0]], [d, 0, 0]);
      if (lod === 2) continue;
      const f = s + d * 0.03;
      m.paint(WHITE);
      quad(k, e, [[f, eave - 0.26, 0], [f, lo, OUT], [f, lip, OUT], [f, eave, 0]], [d, 0, 0]);
      quad(k, e, [[f, lo, 0], [f, lo, OUT], [f, lo + 0.16, OUT], [f, lo + 0.16, 0]], [d, 0, 0]);
    }
    if (lod < 2) {
      m.paint(FLOOR).ebox(e, VA - 0.1, VB, base - 1, base + 0.02, 0, OUT - 0.1, 1);
      m.paint(WHITE);
      for (const s of P) {
        const [x, z] = pt2(e, s, POST);
        if (lod === 0) {
          m.cyl(x, base, z, 0.13, 0.11, lo - base, 8, false);
          m.ebox(e, s - 0.17, s + 0.17, base, base + 0.14, POST - 0.17, POST + 0.17, 1);
          m.ebox(e, s - 0.16, s + 0.16, lo - 0.1, lo, POST - 0.16, POST + 0.16, 2);
        } else m.ebox(e, s - 0.15, s + 0.15, base, lo, POST - 0.15, POST + 0.15, 3);
      }
    }
  }
  const N = P[2] + 0.7;
  D.railing(k, w, { path: [[N, base, POST], [P[3], base, POST]], kind: 'picket', h: 0.9, color: WHITE });
  if (k.col || lod > 0) return;
  const [nx, nz] = pt2(e, N, POST);
  m.paint(WHITE).box(nx, base, nz, 0.16, 1.12, 0.16);
  m.box(nx, base + 1.12, nz, 0.22, 0.05, 0.22, 1, 0, 0);
  m.cyl(nx, base + 1.17, nz, 0.05, 0.1, 0.08, 6, false); m.cyl(nx, base + 1.25, nz, 0.1, 0.04, 0.09, 6);
  for (const s of [7.2, 8.3, 22.4, 23.5]) chair(k, e, s, base + 0.02, 0.9);
}

function chair(k: MassSite, e: Edge, s: number, y: number, o: number) {
  k.m.paint(WHITE);
  const hw = 0.3;
  quad(k, e, [[s - hw, y + 0.3, o], [s + hw, y + 0.3, o], [s + hw, y + 0.4, o + 0.5], [s - hw, y + 0.4, o + 0.5]], [0, 1, 0]);
  quad(k, e, [[s - hw, y + 0.3, o], [s + hw, y + 0.3, o], [s + hw, y + 0.92, o - 0.3], [s, y + 1.02, o - 0.35], [s - hw, y + 0.92, o - 0.3]], [0, 0.4, 1]);
  quad(k, e, [[s - hw, y + 0.3, o], [s + hw, y + 0.3, o], [s + hw, y + 0.92, o - 0.3], [s, y + 1.02, o - 0.35], [s - hw, y + 0.92, o - 0.3]], [0, -0.4, -1]);
  quad(k, e, [[s - hw, y + 0.3, o + 0.5], [s + hw, y + 0.3, o + 0.5], [s + hw, y + 0.4, o + 0.5], [s - hw, y + 0.4, o + 0.5]], [0, 0, 1]);
  for (const d of [-1, 1]) {
    const x = s + d * (hw + 0.05);
    quad(k, e, [[x - 0.07, y + 0.6, o - 0.12], [x + 0.07, y + 0.6, o - 0.12], [x + 0.07, y + 0.6, o + 0.6], [x - 0.07, y + 0.6, o + 0.6]], [0, 1, 0]);
    quad(k, e, [[x - 0.04, y, o + 0.5], [x + 0.04, y, o + 0.5], [x + 0.04, y + 0.6, o + 0.5], [x - 0.04, y + 0.6, o + 0.5]], [0, 0, 1]);
    for (const f of [-1, 1]) quad(k, e, [[x, y, o - 0.3], [x, y, o - 0.1], [x, y + 0.4, o + 0.5], [x, y + 0.28, o + 0.5]], [f, 0, 0]);
  }
}

function blade(k: MassSite, x: number, y: number, z: number, t: number, h: number, lean: number, wd: number) {
  const dx = Math.cos(t), dz = Math.sin(t), px = -dz * wd, pz = dx * wd, m = k.m, i = m.nv;
  m.v(x + px, y, z + pz, dx * 0.3, 0.95, dz * 0.3, x + z, y);
  m.v(x + dx * lean, y + h, z + dz * lean, dx * 0.3, 0.95, dz * 0.3, x + z, y + h);
  m.v(x - px, y, z - pz, dx * 0.3, 0.95, dz * 0.3, x + z, y);
  m.tri(i, i + 1, i + 2); m.tri(i, i + 2, i + 1);
}

function grass(k: MassSite, x: number, y: number, z: number, h: number, seed: number) {
  const m = k.m;
  m.paint({ s: SURF.foliage, c: 0x5c6c38 });
  lump(k, x, y - 0.1, z, 0.26, h * 0.32, seed);
  for (let i = 0; i < 30; i++) {
    if (i % 10 === 0) m.paint({ s: SURF.foliage, c: [0x6c7a40, 0x7a8446, 0x8a8a4c][i / 10] });
    const t = i * 2.4 + rnd(seed + i), r = 0.08 + 0.12 * rnd(seed + i + 5), q = rnd(seed + i + 9);
    blade(k, x + Math.cos(t) * r, y, z + Math.sin(t) * r, t, h * (0.45 + 0.35 * q), 0.5 - 0.3 * q, 0.035);
  }
  m.paint({ s: SURF.plain, c: 0xd8c49a });
  for (let i = 0; i < 22; i++) {
    const t = i * 2.4 + rnd(seed + i + 20), r = 0.05 + 0.22 * rnd(seed + i + 25);
    blade(k, x + Math.cos(t) * r, y + h * 0.4, z + Math.sin(t) * r, t, h * (0.4 + 0.25 * rnd(seed + i + 30)), 0.06 + 0.16 * rnd(seed + i + 40), 0.025);
  }
}

function lump(k: MassSite, x: number, y: number, z: number, r: number, h: number, seed: number) {
  const m = k.m, n = 7, i0 = m.nv;
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const t = ((i + j * 0.5) / n) * 6.283, dx = Math.cos(t), dz = Math.sin(t), q = r * (j ? 0.8 : 1) * (0.85 + 0.3 * rnd(seed + i + j * 7));
    m.v(x + dx * q, y + h * (j ? 0.7 + 0.2 * rnd(seed + i + 20) : 0.3), z + dz * q, dx * 0.8, j ? 0.75 : 0.4, dz * 0.8, x + dx * q + z, y + j * h);
  }
  m.v(x, y + h * 0.95, z, 0, 1, 0, x + z, y + h);
  for (let i = 0; i < n; i++) {
    const a = i0 + i, b = i0 + ((i + 1) % n), c = a + n, d = b + n;
    m.tri(a, c, b); m.tri(b, c, d); m.tri(c, i0 + 2 * n, d);
  }
}

function shrub(k: MassSite, x: number, y: number, z: number, r: number, seed: number, c: number, tip: number) {
  const m = k.m;
  m.paint({ s: SURF.foliage, c });
  lump(k, x, y - 0.15, z, r * 0.9, r * 1.45, seed);
  lump(k, x + r * 0.6, y - 0.12, z + r * 0.15, r * 0.7, r * 1.05, seed + 50);
  lump(k, x - r * 0.55, y - 0.12, z - r * 0.05, r * 0.75, r * 1.2, seed + 90);
  m.paint({ s: SURF.foliage, c: tip });
  for (let i = 0; i < 8; i++) {
    const t = i * 2.4 + rnd(seed + i), q = r * (0.3 + 0.5 * rnd(seed + i + 7));
    blade(k, x + Math.cos(t) * q, y + r * 0.45, z + Math.sin(t) * q * 0.7, t, r * (0.5 + 0.35 * rnd(seed + i + 3)), r * 0.45, 0.09);
  }
}

function planters(k: MassSite, e: Edge) {
  const m = k.m, base = k.model.base, L = e.len, door = L / 2, o0 = OUT - 0.1, o1 = OUT + 1.05, top = base + 0.35;
  for (const [a, b] of [[-0.6, posts()[2]], [door + 1.7, L]]) {
    if (k.col) { m.ebox(e, a, b, base - 1, top, o0, o1, 1); continue; }
    if (k.lod === 2) continue;
    m.paint(BLOCK).ebox(e, a, b, base - 1, top, o0, o1, 3);
    m.paint(k.lod ? { s: SURF.foliage, c: 0x4f6234 } : SOIL);
    quad(k, e, [[a, top - 0.05, o0], [b, top - 0.05, o0], [b, top - 0.05, o1], [a, top - 0.05, o1]], [0, 1, 0]);
    if (k.lod > 0) continue;
    m.paint(CAP).ebox(e, a - 0.03, b + 0.03, top, top + 0.08, o1 - 0.26, o1 + 0.03, 1);
    let i = 0;
    for (let s = a + 0.5; s < b - 0.4; s += 0.95, i++) {
      const seed = Math.round(s * 10), [x, z] = pt2(e, s, o0 + 0.45 + 0.15 * rnd(seed));
      if (s < 4.2 || i % 5 === 2) grass(k, x, top - 0.05, z, s < 4.2 ? 1.45 : 1.2, seed);
      else shrub(k, x, top - 0.05, z, 0.42 + 0.15 * rnd(seed + 1), seed, ...([[0x4a6232, 0x6a823e], [0x5e4a2c, 0xa0603a], [0x4f6a34, 0x627a3c], [0x52663a, 0x6e7a44], [0x445c32, 0x58703a]][i % 5] as [number, number]));
    }
  }
  if (k.col || k.lod === 2) return;
  const a = posts()[2], b = door + 1.7, G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  m.paint(FLOOR);
  m.faceTo([at(e, a, base + 0.02, o0), at(e, b, base + 0.02, o0), G(b, o1), G(a, o1)], 0, 1, 0);
}

function lantern(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m, [x, z] = pt2(e, s, 0.2);
  m.paint(IRON).ebox(e, s - 0.03, s + 0.03, y + 0.12, y + 0.18, 0, 0.14, 3);
  m.paint({ s: SURF.lamp, c: 0xd8c8a8 }).cyl(x, y, z, 0.07, 0.11, 0.3, 6, false);
  m.paint(IRON).cyl(x, y + 0.3, z, 0.14, 0.02, 0.14, 6, false);
  m.cyl(x, y - 0.08, z, 0.02, 0.08, 0.08, 6, false);
}

function dress(k: MassSite, front: Wall) {
  const door = D.mainDoor(k), e = front.e, base = k.model.base, m = k.m;
  if (door && k.lod < 2) {
    const y = door.ground + door.rise, hw = door.w / 2, c = door.s, top = y + door.h;
    const id = glass(k, 'side', 0.24, 1.8, 0, { cols: 1, rows: 1, trimBits: 0, lift: 0.3, lit: 0.8 });
    m.paint(WHITE).wall(e, c - hw - 0.5, c - hw, y, top, 0, 0, 0.03); m.wall(e, c + hw, c + hw + 0.5, y, top, 0, 0, 0.03);
    m.paint(WHITE, id, 0.24);
    for (const s of [c - hw - 0.36, c + hw + 0.12]) m.wall(e, s, s + 0.24, y + 0.4, y + 2.2, 0, 0, 0.05);
    if (k.lod === 0) {
      m.paint(WHITE).relief(e, c - hw - 0.56, c + hw + 0.56, top + 0.12, top + 0.26, 0.2);
      for (const d of [-1, 1]) m.relief(e, c + d * (hw + 0.5) - 0.06, c + d * (hw + 0.5) + 0.06, y, top + 0.12, 0.1);
      for (const d of [-1, 1]) lantern(k, e, c + d * (hw + 0.78), y + 1.85);
    }
  }
  const low = (o: { y0: number }) => o.y0 < base + 2;
  const wins = D.windows(k, front, { where: low });
  D.surround(k, wins, { head: false, casing: false, sill: 'wood', color: WHITE });
  if (k.lod > 0) return;
  for (let i = 1; i < wins.length; i++) {
    const gap = wins[i].s0 - wins[i - 1].s1;
    if (gap < 4) lantern(k, e, wins[i - 1].s1 + gap / 2, base + 1.85);
  }
  m.paint(WHITE);
  for (const s of [0.1, e.len - 0.1]) m.ebox(e, s - 0.05, s + 0.05, base - 0.2, k.mass.y1 - 0.1, 0.02, 0.12, 3);
}

export default {
  id: 'osm:way/286198547',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSign: true, noLamp: true, noSteps: true });
    const d = model.detail![0], R = d.roof;
    d.style.arch = 'house';
    const mix = (u: P3, w: P3, t: number): P3 => [u[0] + (w[0] - u[0]) * t, u[1] + (w[1] - u[1]) * t, u[2] + (w[2] - u[2]) * t];
    R.eaves = R.eaves.flatMap((v) => {
      const [A, B, C, E] = v.q;
      if (v.rake) return [v];
      const hw = half(false), cuts = C[2] > A[2] ? [-1e9, X0 + VA - 0.25, X0 + VB + 0.25, 1e9] : [-1e9, ...GABLES.flatMap((x) => [x - hw, x + hw]), 1e9];
      const out: typeof R.eaves = [];
      for (let i = 0; i < cuts.length; i += 2) {
        const t = (x: number) => Math.min(1, Math.max(0, (x - A[0]) / (B[0] - A[0])));
        const [t0, t1] = [t(cuts[i]), t(cuts[i + 1])].sort((p, q) => p - q);
        if (t1 - t0 > 0.005) out.push({ ...v, q: [mix(A, B, t0), mix(A, B, t1), mix(E, C, t1), mix(E, C, t0)] });
      }
      return out;
    });
  },
  draw(k) {
    D.budget(k, [4000, 700, 200]);
    const front = k.detail.walls.find((w) => w.e.nz > 0.9);
    for (const w of k.detail.walls) {
      if (Math.abs(w.e.nz) < 0.9) continue;
      GABLES.forEach((x, i) => crossGable(k, w.e, along(w.e, x), w.e.nz > 0 && i === 1, i));
    }
    if (front) { veranda(k, front); planters(k, front.e); dress(k, front); }
    if (k.lod < 2) {
      const y = k.detail.roof.heightAt(1062.9, -1225.5);
      k.m.paint(BRICK).box(1062.9, y - 1, -1225.5, 0.8, 3.0, 0.8);
      k.m.paint(FLOOR).box(1062.9, y + 2.0, -1225.5, 0.95, 0.12, 0.95, 1, 0, 0);
    }
  },
  collide(k) {
    const front = k.detail.walls.find((w) => w.e.nz > 0.9);
    if (front) { veranda(k, front); planters(k, front.e); }
  },
} satisfies Site;
