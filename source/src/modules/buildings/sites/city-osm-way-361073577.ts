import { SURF, at, edgeAB, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';


const STONE: Surf = { s: SURF.dressed, c: 0xd8d1c0 };
const WHITE: Surf = { s: SURF.plain, c: 0xf1eee6 };
const CONC: Surf = { s: SURF.concrete, c: 0xb4afa5 };
const IRON: Surf = { s: SURF.metal, c: 0x26282b };
const GLASS: Surf = { s: SURF.glass, c: 0x2c363c };
const LAMP: Surf = { s: SURF.lamp, c: 0xffc98a };
const LOUVER: Surf = { s: SURF.louver, c: 0xcfcabd };
const NAVY = 0x1f3347, CREAM = 0xf6f1e4;
const BOARD: Surf = { s: SURF.plain, c: NAVY };
const NAME = ['Stone Creek', 'Church'];

const CX = 572.65, ZN = -605.5, ZF = -603.65, WALK = -597.3;

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

function cross(k: MassSite, e: Edge, c: number, y: number, h: number) {
  const t = h * 0.075, arm = h * 0.3, yc = y + h * 0.64, m = k.m.paint(WHITE);
  if (k.lod === 2) { quad(m, e, c - t, c + t, y, y + h, 0.06); quad(m, e, c - arm, c + arm, yc - t, yc + t, 0.06); return; }
  m.ebox(e, c - t, c + t, y, y + h, 0, 0.1);
  m.ebox(e, c - arm, c - t, yc - t, yc + t, 0, 0.1);
  m.ebox(e, c + t, c + arm, yc - t, yc + t, 0, 0.1);
}

function lantern(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m;
  m.paint(LAMP).ebox(e, s - 0.08, s + 0.08, y, y + 0.3, 0.06, 0.22, 3);
  m.paint(IRON).ebox(e, s - 0.11, s + 0.11, y + 0.3, y + 0.37, 0.03, 0.25);
  m.ebox(e, s - 0.1, s + 0.1, y - 0.05, y, 0.04, 0.24);
  m.ebox(e, s - 0.04, s + 0.04, y + 0.05, y + 0.25, 0, 0.06);
}

function dropLamp(k: MassSite, d: Door) {
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf !== SURF.lamp && sf !== SURF.metal) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, o = (f[v] - e.a[0]) * e.nx + (f[v + 2] - e.a[1]) * e.nz;
      inside = Math.abs(along(e, f[v], f[v + 2]) - s) < 0.12 && f[v + 1] > y - 0.03 && f[v + 1] < y + 0.39 && o > -0.03 && o < 0.28;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
  }
}

function entrance(k: MassSite, d: Door, solid: boolean) {
  const e = d.wall.e, m = k.m, c = d.s, y = d.ground + d.rise, head = y + d.h, a = c - d.w / 2, b = c + d.w / 2;
  const jw = 0.3, dep = 0.24, top = head + 0.36;
  if (solid) { m.ebox(e, a - jw, a, y, top, 0, dep); m.ebox(e, b, b + jw, y, top, 0, dep); return; }
  if (!k.lod) dropLamp(k, d);
  m.paint(STONE);
  m.relief(e, a - jw, a, y, top, dep); m.relief(e, b, b + jw, y, top, dep);
  m.ebox(e, a - jw - 0.1, b + jw + 0.1, top, top + 0.16, 0, dep + 0.08);
  if (k.lod < 2) {
    quad(m.paint(GLASS), e, a, b, head, top, 0.06);
    m.paint(STONE).relief(e, a, b, head - 0.02, head + 0.1, 0.14);
    if (!k.lod) {
      for (let i = 1; i < 4; i++) { const s = a + (d.w * i) / 4; m.relief(e, s - 0.03, s + 0.03, head + 0.1, top, 0.1); }
      m.ebox(e, a - jw - 0.04, a + 0.01, y, y + 0.3, 0, dep + 0.04, 1);
      m.ebox(e, b - 0.01, b + jw + 0.04, y, y + 0.3, 0, dep + 0.04, 1);
      lantern(k, e, a - jw - 0.5, y + 1.65); lantern(k, e, b + jw + 0.5, y + 1.65);
    }
  }
  const w = 3.3, h = 1.0, yc = Math.min(top + 0.3 + h / 2, k.mass.y1 - 0.12 - h / 2);
  m.paint(STONE).relief(e, c - w / 2 - 0.1, c + w / 2 + 0.1, yc - h / 2 - 0.08, yc + h / 2 + 0.08, 0.08);
  quad(m.paint(BOARD), e, c - w / 2, c + w / 2, yc - h / 2, yc + h / 2, 0.09);
  if (!k.lod) k.signs.push({ text: NAME[0], lines: NAME, p: at(e, c, yc, 0.11), nx: e.nx, nz: e.nz, w, h, fg: CREAM, bg: NAVY, serif: true, lit: true });
}

function walk(k: MassSite, x: number, z0: number, z1: number, w0: number, w1: number, taper: number) {
  const m = k.m.paint(CONC), n = k.lod ? 2 : 5;
  const zs = [z0, z0 + taper, ...Array.from({ length: n }, (_, i) => z0 + taper + ((z1 - z0 - taper) * (i + 1)) / n)];
  const row = (z: number, i: number): [P3, P3] => { const h = (i ? w1 : w0) / 2; return [[x - h, k.groundY(x - h, z) + 0.05, z], [x + h, k.groundY(x + h, z) + 0.05, z]]; };
  for (let i = 0; i + 1 < zs.length; i++) { const [p, q] = row(zs[i], i), [r, s] = row(zs[i + 1], i + 1); m.faceTo([p, q, s, r], 0, 1, 0); }
}

function vent(k: MassSite, e: Edge, c: number, y: number) {
  const n = k.lod ? 8 : 12, m = k.m;
  const ring = (r: number, o: number): P3[] => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; return at(e, c + Math.cos(t) * r, y + Math.sin(t) * r, o); });
  m.paint(STONE).faceTo(ring(0.5, 0.05), e.nx, 0, e.nz);
  m.paint(LOUVER).faceTo(ring(0.38, 0.07), e.nx, 0, e.nz);
}

function dress(k: MassSite, walls: Wall[]) {
  const b = k.model.base;
  D.eaves(k, walls, { frieze: 0.22, color: WHITE });
  for (const w of walls) {
    const seen = w.e.nz > 0.9 || w.e.nx < -0.9;
    D.surround(k, D.windows(k, w), seen
      ? { sill: { kind: 'stone', h: 0.14, d: 0.14 }, head: { kind: 'keystone', h: 0.26, d: 0.1 }, casing: { width: 0.14, d: 0.08 }, color: STONE }
      : { sill: 'stone', head: 'stone', casing: false, color: STONE });
    if (w.e.nx < -0.9) D.pilasters(k, w, { at: D.piers(k, w).slice(1, -1), y0: b + 0.55, y1: k.mass.y1 - 0.45, width: 0.5, d: 0.18, kind: 'brick' });
  }
  D.course(k, walls, { y: b + 1.0, h: 0.14, d: 0.06, color: STONE });
}

export default {
  id: 'osm:way/361073577',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', noSign: true }); },
  draw(k) {
    const part = k.mass.part, b = k.model.base, walls = D.outerWalls(k, { min: 1 });
    if (part === 2) {
      const d = D.mainDoor(k); if (!d) return;
      entrance(k, d, false);
      const f = D.stoop(k, d, { width: 3.4, landing: 1.3, rails: 'both', rail: 'iron', color: CONC });
      if (k.lod < 2) walk(k, CX, ZF + (f?.end ?? 1.6) - 0.1, WALK, 3.2, 1.8, 1.0);
      D.eaves(k, walls.filter((w) => Math.abs(w.e.nx) > 0.9), { frieze: 0.18, color: WHITE });
      return;
    }
    for (const d of k.doors) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.16, color: STONE });
    if (part === 0) cross(k, edgeAB([CX - 1, ZN], [CX + 1, ZN]), 1, b + 6.05, 1.45);
    dress(k, walls);
    if (k.lod === 2) return;
    if (part === 0) vent(k, edgeAB([CX + 1, -624], [CX - 1, -624]), 1, b + 6.3);
    if (part === 1) vent(k, edgeAB([587, -617.7], [587, -619.7]), 1, b + 6.1);
  },
  collide(k) {
    if (k.mass.part !== 2) return;
    const d = D.mainDoor(k); if (!d) return;
    entrance(k, d, true);
    D.stoop(k, d, { width: 3.4, landing: 1.3, rails: 'both', rail: 'iron' });
  },
} satisfies Site;
