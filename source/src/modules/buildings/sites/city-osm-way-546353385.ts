
import { SURF, at, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const DECK: Surf = { s: SURF.wood, c: 0xa9aaa8 };
const RIM: Surf = { s: SURF.plain, c: 0x3a3b3d };
const IRON: Surf = { s: SURF.plain, c: 0x1f2022 };
const PAVE: Surf = { s: SURF.concrete, c: 0xb4afa6 };
const PIER: Surf = { s: SURF.concrete, c: 0xa39e95 };
const JOINT: Surf = { s: SURF.plain, c: 0x8c8880 };
const GREEN = 0x24503f;
const WHITE: Surf = { s: SURF.plain, c: 0xeeece6 };
const EDGE: Surf = { s: SURF.plain, c: 0x3b3431 };
const FLOORS: Record<number, number> = { 1: 1, 4: 2 };

type RP = [number, number, number];
function rail(k: MassSite, e: Edge, pts: RP[], c: Surf, gap: number, t = 0.02, h = 1.0) {
  if (k.lod === 2 && !k.col) return;
  const m = k.m.paint(c);
  for (let i = 1; i < pts.length; i++) {
    const [s0, y0, o0] = pts[i - 1], [s1, y1, o1] = pts[i], len = Math.hypot(s1 - s0, o1 - o0);
    if (len < 0.2) continue;
    const ns = -(o1 - o0) / len, no = (s1 - s0) / len, wx = e.tx * ns + e.nx * no, wz = e.tz * ns + e.nz * no;
    const Q = (f: number, up: number, off = 0): P3 => at(e, s0 + (s1 - s0) * f + ns * off, y0 + (y1 - y0) * f + up, o0 + (o1 - o0) * f + no * off);
    const strip = (a: number, b: number, lo: number, hi: number, off = 0) => {
      const q = [Q(a, lo, off), Q(b, lo, off), Q(b, hi, off), Q(a, hi, off)];
      m.faceTo(q, wx, 0, wz); m.faceTo(q, -wx, 0, -wz);
    };
    if (k.col) { strip(0, 1, 0, h); continue; }
    if (k.lod) { strip(0, 1, h - 0.08, h); strip(0, 1, 0.1, 0.16); continue; }
    const w = t * 1.8;
    strip(0, 1, h - 0.07, h, w); strip(0, 1, h - 0.07, h, -w);
    m.faceTo([Q(0, h, w), Q(1, h, w), Q(1, h, -w), Q(0, h, -w)], 0, 1, 0);
    m.faceTo([Q(0, h - 0.07, w), Q(1, h - 0.07, w), Q(1, h - 0.07, -w), Q(0, h - 0.07, -w)], 0, -1, 0);
    strip(0, 1, 0.1, 0.15);
    const n = Math.max(1, Math.round(len / gap)), hw = t / len;
    for (let j = 0; j <= n; j++) {
      const f = j / n;
      if (j % 10 === 0 || j === n) { const s = s0 + (s1 - s0) * f, o = o0 + (o1 - o0) * f, y = y0 + (y1 - y0) * f; m.ebox(e, s - w, s + w, y, y + h, o - w, o + w, 3); }
      else strip(f - hw, f + hw, 0.15, h - 0.07);
    }
  }
}

function pave(k: MassSite, x0: number, z0: number, x1: number, z1: number, joints = false) {
  if (k.lod === 2) return;
  const m = k.m, step = k.lod ? 30 : 3;
  const nz = Math.max(1, Math.ceil((z1 - z0) / step));
  const G = (x: number, z: number, dy = 0): P3 => [x, k.groundY(x, z) + 0.06 + dy, z];
  const P = (i: number, j: number, dy = 0) => G(i ? x1 : x0, z0 + ((z1 - z0) * j) / nz, dy);
  m.paint(PAVE);
  for (let j = 0; j < nz; j++) {
    m.faceTo([P(0, j), P(1, j), P(1, j + 1), P(0, j + 1)], 0, 1, 0);
    if (k.lod) continue;
    m.faceTo([P(0, j), P(0, j + 1), P(0, j + 1, -0.3), P(0, j, -0.3)], -1, 0, 0);
    if (joints) m.faceTo([P(1, j), P(1, j + 1), P(1, j + 1, -0.3), P(1, j, -0.3)], 1, 0, 0);
  }
  if (k.lod || !joints) return;
  m.paint(JOINT);
  for (let j = 1; j < nz; j++) { const z = z0 + ((z1 - z0) * j) / nz; m.faceTo([G(x0, z, 0.01), G(x1, z, 0.01), G(x1, z + 0.03, 0.01), G(x0, z + 0.03, 0.01)], 0, 1, 0); }
}

function spout(k: MassSite, e: Edge, s: number) {
  if (k.lod) return;
  const [x, z] = pt2(e, s, 0.2), g = k.groundY(x, z);
  k.m.paint(WHITE).relief(e, s - 0.05, s + 0.05, g + 0.25, k.mass.y1, 0.1);
  k.m.beam(at(e, s, g + 0.28, 0.06), at(e, s, g + 0.08, 0.45), 0.1);
}

function boards(k: MassSite, e: Edge, c: number, y: number) {
  if (k.lod === 2) return;
  const m = k.m, w = 1.5, a = c - w / 2, b = c + w / 2, l = c - 0.55;
  m.paint(WHITE).relief(e, a, b, y, y + 1.15, 0.04);
  m.relief(e, l - 1.3, l + 1.3, y - 1.75, y - 0.65, 0.04);
  m.paint({ s: SURF.plain, c: GREEN }).wall(e, a, b, y + 0.3, y + 0.95, 0, 0, 0.05);
  if (k.lod) return;
  const put = (lines: string[], s: number, mid: number, sw: number, h: number, fg: number, bg: number) =>
    k.signs.push({ text: lines[0], lines, p: at(e, s, y + mid, 0.06), nx: e.nx, nz: e.nz, w: sw, h, fg, bg, serif: false, lit: false });
  put(['211 E Clark St.', '2 & 4 Bedrooms'], c, 0.625, w - 0.08, 0.62, 0xf4f4f0, GREEN);
  put(['217-356-8750'], c, 0.15, w - 0.08, 0.26, GREEN, 0xeeece6);
  put(['Now Leasing', 'Move In Specials'], l, -1.2, 2.5, 1.0, 0x1f5a45, 0xeeece6);
}

function build(k: MassSite) {
  const { m, mass: q } = k, n = FLOORS[q.part] ?? 0;
  const w = n ? k.detail.walls.find((x) => x.e.nx < -0.9) : undefined;
  if (w) {
    const e = w.e, c = e.len / 2, a = c - 2.0, b = c + 2.0, o = 1.6;
    for (let f = 1; f <= n; f++) {
      const y = q.y0 + f * 2.8;
      m.paint(RIM).ebox(e, a, b, y - 0.2, y - 0.03, 0, o);
      if (!k.col && k.lod < 2) m.paint(DECK).ebox(e, a + 0.03, b - 0.03, y - 0.03, y, 0, o - 0.03, 1);
      rail(k, e, [[a + 0.05, y, 0.05], [a + 0.05, y, o - 0.05], [b - 0.05, y, o - 0.05], [b - 0.05, y, 0.05]], IRON, 0.18, 0.012, 1.05);
    }
    for (const s of [a + 0.1, b - 0.1]) {
      const [x, z] = pt2(e, s, o - 0.1), g = k.groundY(x, z);
      if (k.lod < 2 || k.col) m.paint(IRON).ebox(e, s - 0.06, s + 0.06, g - 0.3, q.y0 + n * 2.8 + 1.05, o - 0.16, o - 0.04, 1);
      if (k.lod === 0 && !k.col) m.paint(PIER).cyl(x, g - 0.2, z, 0.24, 0.22, 0.48, 8);
    }
    if (!k.col) {
      const zc = e.a[1] + c;
      pave(k, -753.0, zc - 2.1, -751.3, zc + 2.1);
      if (q.part === 1) { pave(k, -754.2, -864.0, -753.0, -835.0, true); pave(k, -753.0, -848.4, -748.9, -843.6); }
      spout(k, e, e.len - 0.45);
    }
  }
  if (k.col || q.part > 2 || k.lod === 2) return;
  for (const f of k.detail.walls) {
    const e = f.e, c = e.len / 2;
    if (e.nz > -0.9) continue;
    if (q.part === 1) boards(k, e, e.len - 1.4, q.y0 + 3.6);
    if (q.part === 0) {
      m.paint(WHITE);
      for (const s of [c - 1.55, c + 1.55]) m.relief(e, s - 0.06, s + 0.06, q.y0, q.y1, 0.06, true);
      m.paint(EDGE).relief(e, 0, e.len, q.y1 - 0.12, q.y1 + 0.03, 0.08);
    } else {
      const Y = (s: number) => { const p = at(e, s, 0, -0.2); return k.detail.roof.heightAt(p[0], p[2]); };
      const d = ((Y(0.1) - Y(e.len - 0.1)) * 0.1) / (e.len - 0.2), h0 = Y(0.1) + d, h1 = Y(e.len - 0.1) - d;
      m.paint(EDGE).faceTo([at(e, 0, h0 - 0.12, 0.08), at(e, e.len, h1 - 0.12, 0.08), at(e, e.len, h1 + 0.03, 0.08), at(e, 0, h0 + 0.03, 0.08)], e.nx, 0, e.nz);
    }
  }
}

export default {
  id: 'osm:way/546353385',
  keepCorrections: true,
  draw: build,
  collide: build,
} satisfies Site;
