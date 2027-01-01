
import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const PLUM: Surf = { s: SURF.metal, c: 0x74365a };
const SEAM: Surf = { s: SURF.seam, c: 0x7a3a5e };
const RIB: Surf = { s: SURF.metal, c: 0x622c4a };
const WHITE: Surf = { s: SURF.plain, c: 0xe4e4e0 };
const GLASS: Surf = { s: SURF.glass, c: 0x3e4a52 };
const MAROON = 0x8e1f3a;
const RED: Surf = { s: SURF.plain, c: MAROON };
const INK: Surf = { s: SURF.plain, c: 0xf4f2ee };
const CASE: Surf = { s: SURF.plain, c: 0xd8d2c6 };
const BLOCK: Surf = { s: SURF.block, c: 0xc9c8c0 };
const DARK: Surf = { s: SURF.plain, c: 0x2e2e30 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff4e0 };
const TOOL: Surf = { s: SURF.metal, c: 0xa3262a };
const STEEL: Surf = { s: SURF.metal, c: 0x8c9094 };
const YELLOW: Surf = { s: SURF.plain, c: 0xe0b020 };

const quad = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, 0, 0, o);

function glazed(k: MassSite, e: Edge, a: number, b: number, y: number, h: number) {
  const w = b - a, o = 0.12, m = k.m;
  m.paint(GLASS); quad(k, e, a, b, y, y + h, o);
  m.paint(WHITE);
  if (k.lod === 2) return;
  if (k.lod === 1) {
    for (let j = 1; j < 6; j++) { const t = y + (h * j) / 6; quad(k, e, a, b, t - 0.05, t + 0.05, o + 0.03); }
    for (let i = 1; i < 3; i++) { const s = a + (w * i) / 3; quad(k, e, s - 0.05, s + 0.05, y, y + h, o + 0.04); }
    return;
  }
  for (let i = 0; i <= 3; i++) { const s = a + (w * i) / 3, t = i % 3 ? 0.035 : 0.06; m.ebox(e, s - t, s + t, y, y + h, 0.08, o + 0.03); }
  for (let j = 0; j <= 6; j++) { const t = y + (h * j) / 6, r = j % 6 ? 0.035 : 0.07; m.ebox(e, a, b, t - r, t + r, 0.08, o + 0.035); }
}

function mansard(k: MassSite, e: Edge, y0: number, y1: number, d: number, cheeks: boolean) {
  const m = k.m, a = 0, b = e.len, top = k.top, y2 = top + 0.02, t = 0.04;
  const P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  m.paint(PLUM);
  quad(k, e, a, b, y0, y1, d);
  m.faceTo([P(a, y0, 0), P(b, y0, 0), P(b, y0, d), P(a, y0, d)], 0, -1, 0);
  m.paint(SEAM).faceTo([P(a, y1, d), P(b, y1, d), P(b, y2, t), P(a, y2, t)], e.nx, 0.6, e.nz);
  m.paint(PLUM);
  if (k.lod === 2) quad(k, e, a, b, y2, y2 + 0.28, t);
  else m.ebox(e, a, b, y2 - 0.12, y2 + 0.28, -0.35, t + 0.05);
  for (const [s, q] of [[a, -1], [b, 1]] as const) {
    const nx = e.tx * q, nz = e.tz * q;
    if (cheeks) {
      const c = s + q * 0.03;
      m.paint(k.detail.style.wall).faceTo([P(s, y0, 0), P(s, y0, d), P(s, y1, d), P(s, y2, t), P(s, y2, 0)], nx, 0, nz);
      m.paint(PLUM);
      m.faceTo([P(c, y0, d - 0.22), P(c, y0, d), P(c, y1, d), P(c, y1 - 0.1, d - 0.22)], nx, 0, nz);
      m.faceTo([P(c, y1 - 0.1, d - 0.22), P(c, y1, d), P(c, y2, t), P(c, y2, 0), P(c, y2 - 0.28, 0)], nx, 0, nz);
    } else m.paint(PLUM).faceTo([P(s, y0, 0), P(s, y0, d), P(s, y1, d), P(s, y2, t), P(s, y2, 0)], nx, 0, nz);
  }
  if (k.lod) return;
  m.paint(RIB);
  const n = Math.round((b - a) / 0.55);
  for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; m.beam(P(s, y1, d + 0.02), P(s, y2 - 0.1, t + 0.08), 0.04); }
  m.paint(PLUM).ebox(e, a - 0.01, b + 0.01, y1 - 0.06, y1 + 0.03, d - 0.1, d + 0.04);
}

function openBay(k: MassSite) {
  const m = k.m;
  for (const h of k.detail.hollows ?? []) {
    const f = h.floor, top = h.top;
    h.sides.forEach((sd, i) => {
      const e = sd.e, a = sd.s0, b = sd.s1, c = (a + b) / 2;
      m.paint(BLOCK); m.wall(e, a, b, f - 0.2, top, 0, f, 0.03);
      if (k.lod === 2) return;
      m.paint(RED); quad(k, e, a, b, f + 2.35, f + 2.7, 0.05);
      if (k.lod) { m.paint(TOOL); quad(k, e, c - 1, c + 1, f, f + 1.1, 0.2); return; }
      m.paint(DARK); quad(k, e, a, b, f - 0.2, f + 0.2, 0.05);
      m.paint(STEEL);
      for (const s of [a + 0.12, b - 0.22]) m.relief(e, s, s + 0.1, f, top, 0.12);
      if (i === 0) {
        m.paint(TOOL).relief(e, c - 1.1, c + 1.1, f, f + 1.05, 0.28);
        m.paint(STEEL).relief(e, c - 1.13, c + 1.13, f + 1.05, f + 1.1, 0.3);
        m.paint(DARK);
        for (let j = 1; j < 5; j++) quad(k, e, c - 1.05, c + 1.05, f + 0.2 * j, f + 0.2 * j + 0.025, 0.29);
        quad(k, e, c - 0.015, c + 0.015, f + 0.05, f + 1.0, 0.29);
        m.paint({ s: SURF.wood, c: 0x8a7050 }).relief(e, c - 1.1, c + 1.1, f + 1.3, f + 2.15, 0.06);
        m.paint(DARK);
        for (let j = 0; j < 7; j++) { const s = c - 0.9 + j * 0.3; quad(k, e, s, s + 0.06, f + 1.5 + (j % 3) * 0.08, f + 1.95, 0.07); }
        for (const s of [c - 2.3, c + 2.3]) {
          m.paint(STEEL).relief(e, s - 0.08, s + 0.08, f + 1.2, f + 2.1, 0.1);
          m.paint(YELLOW); disc(k, e, s, f + 1.7, 0.3, 0.24, 10);
          m.paint(DARK); disc(k, e, s, f + 1.7, 0.2, 0.25, 10);
          m.paint(DARK).ebox(e, s - 0.04, s + 0.04, f + 1.45, f + 1.95, 0.1, 0.23);
        }
      } else {
        m.paint(STEEL);
        for (const s of [c - 1.6, c - 0.03, c + 1.54]) m.relief(e, s, s + 0.06, f, f + 2.1, 0.26);
        for (let j = 0; j < 4; j++) {
          const y = f + 0.25 + j * 0.55;
          m.paint(STEEL).relief(e, c - 1.6, c + 1.6, y, y + 0.05, 0.26);
          for (let n = 0; n < 6; n++) {
            const s = c - 1.45 + n * 0.5;
            m.paint({ s: SURF.plain, c: [0xd8a820, 0x2c4c8a, 0xa82a2a, 0x3a3a3c][(n + j) % 4] });
            m.relief(e, s, s + 0.38, y + 0.05, y + 0.38, 0.22, true);
          }
        }
        m.paint(DARK).relief(e, c + 2.0, c + 3.1, f + 1.1, f + 2.1, 0.07);
        m.paint(YELLOW); quad(k, e, c + 2.05, c + 3.05, f + 1.85, f + 2.05, 0.08);
        m.paint(INK);
        for (let j = 0; j < 4; j++) quad(k, e, c + 2.12, c + 2.95 - (j % 2) * 0.2, f + 1.25 + j * 0.14, f + 1.3 + j * 0.14, 0.08);
      }
    });
    const [p, q] = h.sides;
    if (p && q && k.lod < 2) {
      const A = at(p.e, p.s0, top - 0.03), B = at(p.e, p.s1, top - 0.03), C = at(q.e, q.s0, top - 0.03), D = at(q.e, q.s1, top - 0.03);
      m.paint({ s: SURF.plain, c: 0xa4a4a0 }).faceTo([A, B, C, D], 0, -1, 0);
      const cx = (A[0] + C[0]) / 2, cz = (A[2] + C[2]) / 2, hl = Math.abs(A[0] - C[0]) / 2, hw = Math.abs(A[2] - C[2]) / 2;
      const G = (x: number, z: number, d: number): P3 => [cx + x, k.groundY(cx + x, cz + z) + d, cz + z];
      const flat = (x0: number, x1: number, z0: number, z1: number, d: number) => m.faceTo([G(x0, z0, d), G(x1, z0, d), G(x1, z1, d), G(x0, z1, d)], 0, 1, 0);
      m.paint({ s: SURF.concrete, c: 0x9c9a94 }); flat(-hl, hl, -hw, hw, 0.05);
      m.paint(YELLOW); flat(-2.75, 2.75, -0.6, 0.6, 0.065);
      m.paint({ s: SURF.plain, c: 0x1c1c1e }); flat(-2.6, 2.6, -0.45, 0.45, 0.08);
      m.paint(LAMP);
      for (const dz of [-0.85, 0.85]) {
        if (k.lod) m.faceTo([[cx - 2.8, top - 0.06, cz + dz - 0.1], [cx + 2.8, top - 0.06, cz + dz - 0.1], [cx + 2.8, top - 0.06, cz + dz + 0.1], [cx - 2.8, top - 0.06, cz + dz + 0.1]], 0, -1, 0);
        else for (const dx of [-2.1, 0, 2.1]) m.box(cx + dx, top - 0.12, cz + dz, 1.5, 0.09, 0.2, 1, 0, 2);
      }
      if (!k.lod) {
        m.paint(STEEL);
        for (let x = -2.4; x < 2.5; x += 0.4) flat(x, x + 0.06, -0.45, 0.45, 0.09);
        for (const dz of [-hw + 0.2, hw - 0.2]) m.box(cx, top - 0.4, cz + dz, 2 * hl - 0.3, 0.08, 0.08, 1, 0, 0);
        for (const dz of [-0.3, 0.3]) m.paint(YELLOW).box(cx + 1.1, top - 0.33, cz + dz, 0.4, 0.3, 0.18, 1, 0, 2);
      }
    }
  }
  for (const w of k.detail.walls) for (const p of w.fit?.portals ?? []) {
    const e = w.e, g = k.mass.y0;
    m.paint(WHITE);
    if (k.lod) {
      if (k.lod === 2) continue;
      quad(k, e, p.s0 - 0.1, p.s0, g, p.top, 0.1); quad(k, e, p.s1, p.s1 + 0.1, g, p.top, 0.1); quad(k, e, p.s0 - 0.1, p.s1 + 0.1, p.top - 0.3, p.top + 0.1, 0.1);
      continue;
    }
    m.relief(e, p.s0 - 0.12, p.s0, g - 0.2, p.top, 0.14);
    m.relief(e, p.s1, p.s1 + 0.12, g - 0.2, p.top, 0.14);
    m.relief(e, p.s0 - 0.12, p.s1 + 0.12, p.top, Math.max(p.top + 0.14, e.nx > 0 ? g + 3.68 : 0), 0.14);
    m.ebox(e, p.s0, p.s1, p.top - 0.32, p.top, -0.2, -0.12);
    m.paint(GLASS);
    for (let i = 0; i < 3; i++) { const s = p.s0 + ((p.s1 - p.s0) * i) / 3, r = p.s0 + ((p.s1 - p.s0) * (i + 1)) / 3; quad(k, e, s + 0.07, r - 0.07, p.top - 0.25, p.top - 0.05, -0.11); }
  }
}

function disc(k: MassSite, e: Edge, s: number, y: number, r: number, o: number, n = 20) {
  const pts: P3[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push(at(e, s + Math.cos(a) * r, y + Math.sin(a) * r, o)); }
  k.m.faceTo(pts, e.nx, 0, e.nz);
}

function cabinet(k: MassSite, e: Edge) {
  const m = k.m, c = e.len - 1.9, hw = 1.5, y0 = k.mass.y0 + 2.7, y1 = y0 + 2.8, d = 0.3;
  m.paint(CASE).ebox(e, c - hw, c + hw, y0, y1, 0, d);
  m.paint(RED); quad(k, e, c - hw + 0.08, c + hw - 0.08, y0 + 0.08, y1 - 0.08, d + 0.015);
  if (k.lod === 2) return;
  const ey = y1 - 0.95, r = 0.62, n = k.lod ? 10 : 20;
  m.paint(INK); disc(k, e, c, ey, r, d + 0.03, n);
  m.paint(RED); disc(k, e, c, ey, r - 0.06, d + 0.04, n);
  m.paint(INK);
  const F = (pts: [number, number][]) => m.faceTo(pts.map(([u, v]) => at(e, c + u * r, ey + v * r, d + 0.05)), e.nx, 0, e.nz);
  F([[-0.12, -0.25], [0.14, -0.25], [0.24, 0.6], [-0.02, 0.6]]);
  F([[-0.5, -0.3], [-0.3, -0.58], [0.0, -0.58], [0.14, -0.25], [-0.2, -0.3]]);
  F([[-0.56, -0.12], [-0.5, -0.3], [-0.2, -0.3], [-0.22, -0.05]]);
  F([[0.3, -0.22], [0.66, 0.05], [0.36, 0.32]]);
  if (k.lod) { quad(k, e, c - 1.2, c + 1.2, y0 + 0.5, y0 + 0.9, d + 0.03); return; }
  k.signs.push({ text: 'jiffy lube', p: at(e, c, y0 + 0.68, d + 0.03), nx: e.nx, nz: e.nz, w: 2.8, h: 0.62, fg: 0xffffff, bg: MAROON, serif: false, lit: true });
}

export default {
  id: 'osm:way/617099607',
  keepCorrections: true,
  draw(k) {
    const g = k.mass.y0, m = k.m;
    if (k.mass.part === 0) {
      for (const w of k.detail.walls) {
        const e = w.e;
        if (e.nx > 0.9) { mansard(k, e, g + 4.55, g + 5.05, 0.85, true); }
        if (e.nz > 0.9) { cabinet(k, e); }
      }
      return;
    }
    if (k.mass.part !== 1) return;
    for (const o of k.doors) {
      const e = o.wall.e, y = o.ground + o.rise;
      if (o.leaf === 'overhead') {
        glazed(k, e, o.s - o.w / 2, o.s + o.w / 2, y, o.h);
        if (!k.lod) { const s = o.s + (e.nx > 0 ? -1 : 1) * (o.w / 2 + 0.22); m.paint(RED).relief(e, s - 0.14, s + 0.14, y + 1.5, y + 1.9, 0.04); }
      } else if (!k.lod) {
        m.paint(GLASS); quad(k, e, o.s - 0.28, o.s + 0.28, y + 1.2, y + 1.95, 0.12);
        m.paint(DARK).ebox(e, o.s - 0.15, o.s + 0.15, y + 2.6, y + 2.85, 0, 0.18);
        m.paint(LAMP); quad(k, e, o.s - 0.12, o.s + 0.12, y + 2.62, y + 2.78, 0.19);
      }
    }
    for (const w of k.detail.walls) {
      if (w.e.nx > 0.9 && w.e.len > 8) mansard(k, w.e, g + 3.68, g + 4.35, 0.95, false);
      if (w.e.nx < -0.9 && !k.lod) for (const o of k.doors) if (o.wall === w && o.leaf === 'overhead') {
        const y = o.ground + o.rise + o.h + 0.5;
        m.paint(DARK).ebox(w.e, o.s - 0.2, o.s + 0.2, y, y + 0.3, 0, 0.22);
        m.paint(LAMP); quad(k, w.e, o.s - 0.16, o.s + 0.16, y + 0.02, y + 0.2, 0.23);
      }
    }
    openBay(k);
  },
} satisfies Site;
