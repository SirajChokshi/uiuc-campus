import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const WHITE = sf(SURF.plain, 0xe9e8e3), GALV = sf(SURF.plain, 0xa3a8ab), DARK = sf(SURF.plain, 0x34373a), STEEL = sf(SURF.plain, 0x80858a);
const ground = (k: MassSite, e: Edge, s: number) => { const p = at(e, s, 0, 0.5); return k.groundY(p[0], p[2]); };
function clear(k: MassSite, w: Wall, s0: number, s1: number, gap = 0.35): [number, number][] {
  const out: [number, number][] = [];
  let s = s0;
  for (const o of k.doors.filter((d) => d.wall === w).sort((a, b) => a.s - b.s)) {
    const a = o.s - o.w / 2 - gap, b = o.s + o.w / 2 + gap;
    if (b < s || a > s1) continue;
    if (a - s > 0.5) out.push([s, a]);
    s = Math.max(s, b);
  }
  if (s1 - s > 0.5) out.push([s, s1]);
  return out;
}
function disc(k: MassSite, e: Edge, s: number, y: number, r: number, o: number, n = 12) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; p.push(at(e, s + Math.cos(t) * r, y + Math.sin(t) * r, o)); }
  k.m.faceTo(p, e.nx, 0, e.nz);
}
function fan(k: MassSite, e: Edge, s: number, y: number, r = 0.42) {
  if (k.lod === 2) return;
  k.m.paint(GALV);
  if (k.lod) { k.m.paint(sf(SURF.plain, 0x55595c)).wall(e, s - r * 0.85, s + r * 0.85, y - r * 0.85, y + r * 0.85, 0, 0, 0.1); return; }
  k.m.relief(e, s - r, s + r, y - r, y + r, 0.25);
  k.m.paint(DARK); disc(k, e, s, y, r * 0.8, 0.26);
  k.m.paint(STEEL);
  for (const d of [-0.45, -0.15, 0.15, 0.45]) { const h = Math.sqrt(0.64 - d * d) * r; k.m.wall(e, s - h, s + h, y + d * r - 0.025, y + d * r + 0.025, 0, 0, 0.275); }
}
function vent(k: MassSite, x: number, z: number) {
  if (k.lod === 2) return;
  const y = k.detail.roof.heightAt(x, z), n = k.lod ? 4 : 10;
  k.m.paint(GALV).cyl(x, y - 0.3, z, 0.26, 0.26, 0.75, n, false);
  if (k.lod) { cone(k, x, y + 0.45, z, 0.5, 0.3, n); return; }
  k.m.cyl(x, y + 0.45, z, 0.45, 0.06, 0.28, n, false);
  if (!k.lod) k.m.paint(DARK).cyl(x, y + 0.33, z, 0.28, 0.28, 0.12, n, false);
}
function cone(k: MassSite, x: number, y: number, z: number, r: number, h: number, n: number) {
  const m = k.m, s = m.nv, kk = r / h, l = Math.hypot(1, kk);
  for (let i = 0; i < n; i++) {
    const a = (-i / n) * Math.PI * 2, b = (-(i + 1) / n) * Math.PI * 2, c = (a + b) / 2;
    m.v(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) / l, kk / l, Math.sin(a) / l, 0, 0);
    m.v(x + Math.cos(b) * r, y, z + Math.sin(b) * r, Math.cos(b) / l, kk / l, Math.sin(b) / l, 1, 0);
    m.v(x, y + h, z, Math.cos(c) / l, kk / l, Math.sin(c) / l, 0.5, 1);
    const q = s + i * 3;
    if (h > 0) m.tri(q, q + 1, q + 2); else m.tri(q + 1, q, q + 2);
  }
}
function post(k: MassSite, x: number, z: number, y0: number, y1: number, w: number, d: number) {
  const q: P3[] = [[x - w, y0, z - d], [x + w, y0, z + d], [x + w, y1, z + d], [x - w, y1, z - d]];
  k.m.face(q); k.m.face(q.reverse());
}
function bin(k: MassSite, x: number, z: number, to: P3, r = 1.15, col = false) {
  const m = k.m, g = k.groundY(x, z);
  if (col) { m.cyl(x, g - 0.5, z, r, r, 5, 6); return; }
  if (k.lod === 2) {
    m.paint(GALV).cyl(x, g + 1.6, z, r, r, 2.7, 4, false);
    cone(k, x, g + 4.3, z, r, 0.9, 4);
    m.paint(STEEL).cyl(x, g - 0.5, z, r * 0.7, r * 0.7, 2.2, 3, false);
    return;
  }
  if (k.lod) {
    const l = r * 0.68;
    m.paint(GALV).cyl(x, g + 2.1, z, r, r, 2.2, 7, false);
    m.paint(sf(SURF.plain, 0xb9bdc0)); cone(k, x, g + 4.3, z, r + 0.03, 0.85, 7);
    m.paint(sf(SURF.plain, 0x9a9fa2)); cone(k, x, g + 2.1, z, r, -1.35, 7);
    m.paint(STEEL);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) post(k, x + a * l, z + b * l, g - 0.5, g + 2.3, 0.06, -a * b * 0.06);
    const len = Math.hypot(to[0] - x, to[2] - z) || 1, px = ((to[2] - z) / len) * 0.07, pz = ((x - to[0]) / len) * 0.07;
    const q: P3[] = [[x - px, g + 0.82, z - pz], [to[0] - px, to[1] - 0.08, to[2] - pz], [to[0] + px, to[1] + 0.08, to[2] + pz], [x + px, g + 0.98, z + pz]];
    m.paint(GALV).face(q); m.face(q.reverse());
    return;
  }
  const n = 12;
  m.paint(GALV).cyl(x, g + 2.1, z, r, r, 2.2, n, false);
  m.paint(sf(SURF.plain, 0xb9bdc0)).cyl(x, g + 4.3, z, r + 0.03, 0.28, 0.75, n, true);
  m.paint(sf(SURF.plain, 0x9a9fa2)).cyl(x, g + 0.85, z, 0.18, r, 1.25, n, false);
  const l = r * 0.68;
  m.paint(STEEL);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.box(x + a * l, g - 0.5, z + b * l, 0.1, 2.8, 0.1, 1, 0, 3);
  m.paint(GALV).beam([x, g + 0.9, z], to, 0.14);
  m.paint(sf(SURF.concrete, 0xa9a69d)).box(x, g - 0.6, z, r * 2.3, 0.72, r * 2.3);
  m.paint(sf(SURF.plain, 0x92979a));
  for (const h of [2.8, 3.55]) m.cyl(x, g + h, z, r + 0.02, r + 0.02, 0.06, n, false);
  m.paint(STEEL);
  for (const [a, b, c, d] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) m.beam([x + a * l, g + 0.2, z + b * l], [x + c * l, g + 1.9, z + d * l], 0.04);
}
function corners(k: MassSite, w: Wall, c: Surf = WHITE) {
  if (k.lod) return;
  const e = w.e, y = k.mass.y1;
  k.m.paint(c);
  for (const r of w.runs) {
    if (r.hide > y - 1) continue;
    if (r.s0 < 0.05) k.m.relief(e, 0, 0.14, k.mass.foot - 0.3, y, 0.03);
    if (r.s1 > e.len - 0.05) k.m.relief(e, e.len - 0.14, e.len, k.mass.foot - 0.3, y, 0.03);
  }
}

const BINS: [number, number, 'E' | 'N' | 'S'][][] = [
  [[-836.5, 1898.6, 'E']],
  [[-839.3, 1925.0, 'E'], [-839.3, 1933.8, 'E']],
  [[-837.6, 1961.7, 'S']],
  [[-837.2, 1969.5, 'N'], [-833.0, 1979.3, 'E']],
  [[-834.4, 1994.8, 'E'], [-834.4, 2002.4, 'E']],
  [[-835.0, 2014.8, 'N'], [-835.0, 2032.6, 'S']],
];
const FANS = [[0.45], [0.4], [0.3, 0.75], [0.12, 0.32, 0.62, 0.82], [0.45, 0.78], [0.62, 0.8]];
const FOOT = sf(SURF.concrete, 0xa8a59c);

function bins(k: MassSite, col = false) {
  const b = k.mass.box, y = k.mass.y1 - 0.5;
  for (const [x, z, side] of BINS[k.mass.part] ?? []) {
    const to: P3 = side === 'E' ? [b.maxX - 0.05, y, z] : [x, y, side === 'N' ? b.minZ + 0.05 : b.maxZ - 0.05];
    bin(k, x, z, to, 1.15, col);
  }
}

function duct(k: MassSite, col = false) {
  if (k.mass.part !== 1) return;
  const x = -840.3, z = 1927.6, g = k.groundY(x, z);
  if (col) { k.m.box(x, g - 0.5, z, 1.6, 3.5, 1.6); return; }
  k.m.paint(sf(SURF.plain, 0xd2d3d0)).box(x, g - 0.5, z, 1.6, 3.4, 1.6);
  if (k.lod === 2) return;
  k.m.paint(GALV).box(x - 0.7, g + 1.6, z, 1.0, 1.0, 1.2, 1, 0, 0);
  k.m.box(x + 0.2, g + 2.9, z, 0.7, 1.8, 0.7);
  if (!k.lod) k.m.box(x + 0.2, g + 4.7, z, 1.0, 0.12, 1.0, 1, 0, 0);
}

export default {
  id: 'osm:way/1276521987',
  draw(k) {
    const m = k.m, top = k.mass.y1, i = k.mass.part, wing = i < 6;
    bins(k); duct(k);
    if (wing) {
      const b = k.mass.box;
      vent(k, i === 3 ? -859.2 : b.minX + 3, (b.minZ + b.maxZ) / 2);
    }
    for (const w of k.detail.walls) {
      const e = w.e;
      for (const r of w.runs) {
        if (r.hide > k.model.base - 1) continue;
        if (k.lod < 2) {
          m.paint(FOOT);
          for (const [s0, s1] of clear(k, w, r.s0, r.s1, 0.15)) {
            const g0 = ground(k, e, s0) + 0.35, g1 = ground(k, e, s1) + 0.35;
            m.wall(e, s0, s1, k.mass.foot - 0.5, g0, 0, 0, k.lod ? 0.06 : 0.025, g1);
          }
        }
        if (!wing) continue;
        if (e.nz > 0.9) for (const t of FANS[i]) {
          const s = e.len * t;
          if (s > r.s0 + 0.8 && s < r.s1 - 0.8) fan(k, e, s, top - 1.25);
        }
        if (e.nx > 0.9) {
          const s = e.len * 0.82;
          if (!k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < 1.4)) fan(k, e, s, top - 1.2, 0.38);
        }
        if (!k.lod && Math.abs(e.nz) > 0.9 && r.s1 - r.s0 > 6) {
          m.paint(WHITE);
          for (const s of [r.s0 + 0.35, r.s1 - 0.35]) m.relief(e, s - 0.05, s + 0.05, k.mass.foot - 0.3, top, 0.09);
        }
      }
      corners(k, w);
    }
  },
  collide(k) { bins(k, true); duct(k, true); },
} satisfies Site;
