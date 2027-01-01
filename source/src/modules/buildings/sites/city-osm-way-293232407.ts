
import { SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Wall } from './_api.ts';

const FANS = [-1197.3, -1185], CZ = 262.9, NORTH = 256.75, WEST = -1206.7, OUT = 1.9;
const LO = 0.7, HI = 4.6, BACK = 0.7;
const plain = (c: number) => ({ s: SURF.plain, c });
const SHELL = plain(0xd3d9dc), RIB = plain(0xc6ccd0), INNER = plain(0x9aa0a0), INNER2 = plain(0x7d8382), DARK = plain(0x17191a);
const BLADE = plain(0xd5d9db), HUB = plain(0xb4babd), PIPE = plain(0xe8ebec), BAND = plain(0x9da3a6), VALVE = plain(0x5d6266);
const STEEL = plain(0x8a8f92), GRATE = plain(0x6d7275), RAIL = plain(0xdcc77a), SLAT = plain(0x77766c), SLAT2 = plain(0x3a3a35);
const MOTOR = plain(0x3f4a55), FOOT = { s: SURF.concrete, c: 0xa9a7a0 };

function lathe(m: MeshBuf, cx: number, cz: number, prof: [number, number][], n: number) {
  for (let k = 0; k < prof.length - 1; k++) {
    const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l, s = m.nv;
    for (let i = 0; i <= n; i++) {
      const a = (-i / n) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      m.v(cx + x * r0, y0, cz + z * r0, x * nr, ny, z * nr, i, 0);
      m.v(cx + x * r1, y1, cz + z * r1, x * nr, ny, z * nr, i, l);
    }
    for (let i = 0; i < n; i++) m.q(s + i * 2, s + i * 2 + 2, s + i * 2 + 3, s + i * 2 + 1);
  }
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function tube(m: MeshBuf, path: P3[], r: number, n: number) {
  const s = m.nv;
  let u: P3 | null = null;
  path.forEach((p, k) => {
    const t = unit(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]));
    const ref: P3 = u ?? (Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    const v = unit(cross(t, ref));
    const w = (u = cross(v, t));
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
      const nx = w[0] * c + v[0] * d, ny = w[1] * c + v[1] * d, nz = w[2] * c + v[2] * d;
      m.v(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, i, k);
    }
  });
  for (let k = 0; k < path.length - 1; k++) for (let i = 0; i < n; i++) {
    const p = s + k * (n + 1) + i, q = p + n + 1;
    m.q(p, p + 1, q + 1, q);
  }
}

function bar(m: MeshBuf, a: P3, b: P3, w: number) {
  const t = unit(sub(b, a)), d: P3 = Math.abs(t[1]) > 0.9 ? [w / 2, 0, w / 2] : [0, w / 2, 0];
  const q: P3[] = [[a[0] - d[0], a[1] - d[1], a[2] - d[2]], [b[0] - d[0], b[1] - d[1], b[2] - d[2]], [b[0] + d[0], b[1] + d[1], b[2] + d[2]], [a[0] + d[0], a[1] + d[1], a[2] + d[2]]];
  m.face(q); m.face([...q].reverse());
}

function fan(k: MassSite, cx: number, y: number) {
  const m = k.m, L = k.lod, n = [40, 18, 10][L], R = 3.95, top = y + 3.1;
  m.paint(SHELL);
  lathe(m, cx, CZ, L === 0
    ? [[R + 0.7, y - 0.05], [R + 0.42, y + 0.18], [R + 0.2, y + 0.5], [R + 0.06, y + 0.95], [R, y + 1.5], [R + 0.05, y + 2.3], [R + 0.16, top], [R + 0.16, top + 0.08], [R + 0.04, top + 0.08]]
    : L === 1 ? [[R + 0.65, y], [R + 0.1, y + 0.7], [R, y + 1.5], [R + 0.15, top]] : [[R + 0.55, y], [R + 0.1, top]], n);
  const floor = y + 0.6, fy = y + 2.1;
  m.paint(INNER);
  lathe(m, cx, CZ, L === 0 ? [[R + 0.04, top + 0.08], [R - 0.08, y + 1.5], [R - 0.08, floor]] : [[R + 0.08, top], [R - 0.08, floor]], n);
  m.paint(DARK); lathe(m, cx, CZ, [[R - 0.05, floor], [0, floor]], n);
  m.paint(STEEL); if (L < 2) m.cyl(cx, floor, CZ, 0.55, 0.5, fy - floor, L ? 6 : 10, false);
  m.paint(HUB); m.cyl(cx, fy - 0.08, CZ, 1.2, 1.2, 0.16, [20, 10, 6][L]);
  if (L === 0) {
    m.paint(BAND); m.cyl(cx, fy + 0.08, CZ, 0.45, 0.35, 0.22, 12);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const P = (r: number, h: number, o: number): P3 => [cx + c * r - s * o, h, CZ + s * r + c * o];
      m.paint(INNER2);
      m.faceTo([P(R - 0.12, y + 1.5, -0.06), P(R - 0.12, y + 1.5, 0.06), P(R, top, 0.06), P(R, top, -0.06)], -c, 0, -s);
      m.paint(RIB);
      m.faceTo([P(R + 0.03, y + 1.5, -0.05), P(R + 0.03, y + 1.5, 0.05), P(R + 0.08, y + 2.3, 0.05), P(R + 0.08, y + 2.3, -0.05)], c, 0, s);
      m.faceTo([P(R + 0.08, y + 2.3, -0.05), P(R + 0.08, y + 2.3, 0.05), P(R + 0.19, top, 0.05), P(R + 0.19, top, -0.05)], c, 0, s);
    }
    m.paint(STEEL); m.box(cx, y, CZ + R + 0.95, 1.1, 0.35, 0.9);
    m.paint(MOTOR); tube(m, [[cx, y + 0.7, CZ + R + 0.55], [cx, y + 0.7, CZ + R + 1.4]], 0.36, 10);
    m.faceTo(Array.from({ length: 10 }, (_, i): P3 => [cx + Math.cos(i * 0.6283) * 0.36, y + 0.7 + Math.sin(i * 0.6283) * 0.36, CZ + R + 1.4]), 0, 0, 1);
    m.paint(STEEL); m.beam([cx, y + 0.7, CZ + R + 0.6], [cx, y + 0.7, CZ + R], 0.14);
  }
  const blades = L === 2 ? 6 : 10, st = L === 0 ? [1.1, 1.9, 2.8, 3.75] : [1.1, 3.75];
  m.paint(BLADE);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + 0.2, c = Math.cos(a), s = Math.sin(a);
    const E = (r: number, side: number): P3 => {
      const t = (r - 1.1) / 2.65, ch = (0.5 + 0.3 * t) / 2 * side, pitch = 0.55 - 0.3 * t, o = ch * Math.cos(pitch) + 0.18 * t;
      return [cx + c * r - s * o, fy + ch * Math.sin(pitch), CZ + s * r + c * o];
    };
    for (let j = 0; j < st.length - 1; j++) {
      const q = [E(st[j], -1), E(st[j + 1], -1), E(st[j + 1], 1), E(st[j], 1)];
      m.faceTo(q, 0, 1, 0);
      if (L === 0) m.faceTo(q, 0, -1, 0);
    }
  }
}

function riser(k: MassSite, x: number, base: number) {
  const m = k.m, L = k.lod, z = NORTH - OUT, g = k.groundY(x, z), bend = 1.0, yb = base + HI + 0.1, r = 0.4, n = [16, 8, 5][L], seg = [8, 3, 1][L];
  const path: P3[] = [[x, g - 0.3, z]];
  for (let i = 0; i <= seg; i++) { const t = (i / seg) * Math.PI / 2; path.push([x, yb + Math.sin(t) * bend, z + bend - Math.cos(t) * bend]); }
  path.push([x, yb + bend, NORTH + 0.3]);
  m.paint(PIPE); tube(m, path, r, n);
  if (L === 2) return;
  m.paint(FOOT); m.cyl(x, g - 0.4, z, 0.8, 0.75, 0.75, L ? 6 : 14);
  m.paint(VALVE); m.cyl(x, g + 0.35, z, r + 0.03, r + 0.03, 1.1, n, false);
  if (L) return;
  m.paint(BAND);
  for (const h of [1.45, 2.9]) m.cyl(x, g + h, z, r + 0.07, r + 0.07, 0.12, n);
  tube(m, [[x, yb + bend, z + bend + 0.05], [x, yb + bend, z + bend + 0.17]], r + 0.07, n);
  tube(m, [[x, yb + bend, NORTH - 0.12], [x, yb + bend, NORTH + 0.1]], r + 0.16, n);
  m.paint(VALVE); m.box(x + 0.65, g + 0.8, z, 0.5, 0.4, 0.4, 1, 0, 0); m.box(x + 0.95, g + 0.7, z, 0.12, 0.6, 0.5, 1, 0, 0);
  m.paint(STEEL); m.beam([x, yb + 0.1, z], [x, yb + 0.1, NORTH + 0.1], 0.14);
}

const SX0 = WEST - 2.9, SX1 = WEST - 0.6, SZ0 = 257.3, SZ1 = 263.3, LAND = 1.1;

function stair(k: MassSite, base: number) {
  const m = k.m, L = k.lod, flights = 4, rise = 10 / flights, za = SZ0 + LAND, zb = SZ1 - LAND, mid = (SX0 + SX1) / 2;
  const g = Math.min(base, k.groundY(mid, (SZ0 + SZ1) / 2));
  const line = (a: P3, b: P3, w: number) => (L === 0 ? m.beam(a, b, w) : bar(m, a, b, w * 1.6));
  m.paint(STEEL);
  for (const x of [SX0, SX1]) for (const z of [SZ0, SZ1]) {
    const h = base + (z === SZ0 ? 11.1 : 8.6);
    if (L === 2) bar(m, [x, g, z], [x, h, z], 0.25); else m.box(x, g - 0.3, z, 0.16, h - g + 0.3, 0.16);
  }
  if (L === 0) {
    m.paint(FOOT);
    for (const x of [SX0, SX1]) for (const z of [SZ0, SZ1]) m.box(x, g - 0.3, z, 0.5, 0.45, 0.5);
    m.paint(STEEL);
    for (const [z, a, b] of [[SZ1, 0, 7.5], [SZ0, 5, 10]]) {
      m.beam([SX0, base + a, z], [SX1, base + b, z], 0.08);
      m.beam([SX1, base + a, z], [SX0, base + b, z], 0.08);
    }
  }
  for (let f = 0; f < flights; f++) {
    const ya = base + f * rise, yb = ya + rise, south = f % 2 === 0, z0 = south ? za : zb, z1 = south ? zb : za;
    const x = south ? SX0 + 0.6 : SX1 - 0.6, ze = south ? SZ1 : SZ0, dir = south ? 1 : -1;
    m.paint(GRATE);
    m.box(mid, yb - 0.12, z1 + (dir * LAND) / 2, SX1 - SX0, 0.12, LAND, 1, 0, L ? 1 : 0);
    if (L === 2) {
      const q: P3[] = [[x - 0.5, ya, z0], [x + 0.5, ya, z0], [x + 0.5, yb, z1], [x - 0.5, yb, z1]];
      m.faceTo(q, 0, 1, 0); continue;
    }
    for (const d of [-0.52, 0.52]) {
      m.paint(STEEL); line([x + d, ya - 0.05, z0], [x + d, yb - 0.05, z1], 0.16);
      m.paint(RAIL); line([x + d, ya + 1.05, z0], [x + d, yb + 1.05, z1], 0.06);
      if (L === 0) {
        m.beam([x + d, ya + 0.55, z0], [x + d, yb + 0.55, z1], 0.05);
        for (const t of [0.02, 0.5, 0.98]) m.box(x + d, ya + rise * t, z0 + (z1 - z0) * t, 0.06, 1.05, 0.06);
      }
    }
    m.paint(GRATE);
    if (L === 0) for (let i = 1; i < 13; i++) m.box(x, ya + (rise * i) / 13 - 0.05, z0 + ((z1 - z0) * i) / 13, 1.0, 0.05, 0.3);
    else m.faceTo([[x - 0.5, ya, z0], [x + 0.5, ya, z0], [x + 0.5, yb, z1], [x - 0.5, yb, z1]], 0, 1, 0);
    m.paint(RAIL);
    for (const h of L ? [1.05] : [0.55, 1.05]) {
      line([SX0, yb + h, ze], [SX1, yb + h, ze], 0.06);
      line([SX0, yb + h, z1], [SX0, yb + h, ze], 0.06);
      if (f < flights - 1) line([SX1, yb + h, z1], [SX1, yb + h, ze], 0.06);
    }
  }
  m.paint(GRATE); m.box((SX1 + WEST) / 2 + 0.1, base + 10.05, SZ0 + LAND / 2, WEST - SX1 + 0.2, 0.12, LAND, 1, 0, L ? 1 : 0);
  if (L < 2) {
    m.paint(RAIL);
    for (const z of [SZ0, za]) line([SX1, base + 11.05, z], [WEST, base + 11.05, z], 0.06);
  }
}

function intake(k: MassSite, w: Wall, base: number) {
  const m = k.m, e = w.e, L = k.lod, p = w.fit?.panels[0];
  if (!p) return;
  const back = -p.depth, s0 = p.s0, s1 = p.s1, y0 = base + LO, y1 = base + HI;
  if (L === 2) return;
  const rows = L ? 5 : 8, step = (y1 - y0) / rows;
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * step;
    m.paint(SLAT); m.faceTo([at(e, s0, y, -0.08), at(e, s1, y, -0.08), at(e, s1, y + step * 1.15, -back + 0.05), at(e, s0, y + step * 1.15, -back + 0.05)], e.nx, 1, e.nz);
    if (L === 0) {
      m.wall(e, s0, s1, y - 0.09, y, 0, 0, -0.08); m.paint(SLAT2);
      m.faceTo([at(e, s0, y - 0.09, -0.08), at(e, s1, y - 0.09, -0.08), at(e, s1, y + step * 1.1, -back + 0.05), at(e, s0, y + step * 1.1, -back + 0.05)], -e.nx, -1, -e.nz);
    }
  }
  m.paint(SLAT2);
  const bays = 10;
  for (let i = 1; i < bays; i++) {
    const s = s0 + ((s1 - s0) * i) / bays;
    if (L) m.wall(e, s - 0.06, s + 0.06, y0, y1, 0, 0, -0.04); else m.ebox(e, s - 0.06, s + 0.06, y0, y1, -0.25, -0.03, 3);
  }
  if (L === 0) {
    m.paint(FOOT); m.relief(e, s0 - 0.1, s1 + 0.1, base - 0.5, y0, 0.35);
    m.paint(RIB); m.relief(e, s0, s1, y1, y1 + 0.2, 0.12);
  }
}

function casing(k: MassSite, w: Wall, base: number) {
  const m = k.m, e: Edge = w.e, long = Math.abs(e.nz) > 0.7, n = Math.round(e.len / 1.9), from = base + (long ? HI + 0.2 : LO);
  m.paint(RIB);
  for (let i = 1; i < n; i++) {
    const s = (e.len * i) / n, door = k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < 0.9);
    m.relief(e, s - 0.04, s + 0.04, door ? base + 2.6 : from, base + 9.75, 0.025, true);
  }
  m.relief(e, -0.05, 0.25, base + LO, base + 9.75, 0.05); m.relief(e, e.len - 0.25, e.len + 0.05, base + LO, base + 9.75, 0.05);
}

function services(k: MassSite, base: number) {
  const m = k.m, L = k.lod, x = WEST - 0.35, n = L ? 5 : 10;
  m.paint(PIPE);
  for (const [z, r] of [[267.4, 0.16], [268.1, 0.11]]) {
    const g = k.groundY(x, z);
    tube(m, [[x, g - 0.2, z], [x, base + 8.6, z], [x + 0.1, base + 8.85, z], [WEST + 0.2, base + 8.95, z]], r, n);
    if (L === 0) {
      m.paint(STEEL);
      for (const h of [2, 5, 8]) m.beam([x, base + h, z], [WEST, base + h, z], 0.08);
      m.paint(PIPE);
    }
  }
  if (L) return;
  m.paint(STEEL); m.box(WEST - 0.2, base + 1.0, 266.2, 0.4, 1.3, 1.0, 1, 0, 0);
  m.paint(GRATE); m.box(WEST - 0.08, base - 0.2, 266.2, 0.1, 1.2, 0.1); m.box(WEST - 0.08, base + 2.3, 266.2, 0.1, 7.6, 0.1);
  m.paint(BAND); m.box(WEST - 0.41, base + 1.1, 266.2, 0.03, 1.1, 0.03);
}

export default {
  id: 'osm:way/293232407',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const base = k.mass.y1 - 10;
    for (const x of FANS) { fan(k, x, k.mass.y1); riser(k, x, base); }
    stair(k, base);
    for (const w of k.detail.walls) {
      intake(k, w, base);
      if (k.lod === 0) casing(k, w, base);
    }
    if (k.lod < 2) services(k, base);
  },
  collide(k) {
    if (k.index !== 0) return;
    const y = k.mass.y1 - 11;
    for (const x of FANS) k.m.box(x, y, NORTH - OUT, 1.3, 4, 1.3);
    k.m.box((SX0 + SX1) / 2, y, (SZ0 + SZ1) / 2, SX1 - SX0, 4, SZ1 - SZ0);
  },
} satisfies Site;
