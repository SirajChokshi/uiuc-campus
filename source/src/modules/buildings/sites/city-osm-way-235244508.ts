import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const WHITE = sf(SURF.plain, 0xe9e8e3), GALV = sf(SURF.plain, 0xa3a8ab), DARK = sf(SURF.plain, 0x34373a), STEEL = sf(SURF.plain, 0x80858a);
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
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
function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d = 0.04) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else k.m.wall(e, s0, s1, y0, y1, 0, 0, d + 0.04);
}
function disc(k: MassSite, e: Edge, s: number, y: number, r: number, o: number, n = 12) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; p.push(at(e, s + Math.cos(t) * r, y + Math.sin(t) * r, o)); }
  k.m.faceTo(p, e.nx, 0, e.nz);
}
function fan(k: MassSite, e: Edge, s: number, y: number, r = 0.42) {
  if (k.lod === 2) return;
  k.m.paint(GALV);
  if (k.lod) { k.m.wall(e, s - r, s + r, y - r, y + r, 0, 0, 0.1); k.m.paint(DARK).wall(e, s - r * 0.65, s + r * 0.65, y - r * 0.65, y + r * 0.65, 0, 0, 0.16); return; }
  k.m.relief(e, s - r, s + r, y - r, y + r, 0.25);
  k.m.paint(DARK); disc(k, e, s, y, r * 0.8, 0.26);
  k.m.paint(STEEL);
  for (const d of [-0.45, -0.15, 0.15, 0.45]) { const h = Math.sqrt(0.64 - d * d) * r; k.m.wall(e, s - h, s + h, y + d * r - 0.025, y + d * r + 0.025, 0, 0, 0.275); }
}
function curtain(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number) {
  k.m.paint(sf(SURF.plain, 0x9a9d9c));
  strip(k, e, s0, s1, y0, y1, 0.03);
  if (k.lod) return;
  const n = Math.max(1, Math.round((s1 - s0) / 3));
  k.m.paint(WHITE);
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.m.relief(e, s - 0.08, s + 0.08, y0 - 0.05, y1 + 0.05, 0.07); }
  k.m.relief(e, s0, s1, y1, y1 + 0.1, 0.1);
  k.m.paint(sf(SURF.plain, 0x7c7f80)).relief(e, s0, s1, y0, y0 + 0.14, 0.09);
}
function vent(k: MassSite, x: number, z: number) {
  if (k.lod === 2) return;
  const y = k.detail.roof.heightAt(x, z), n = k.lod ? 5 : 10;
  k.m.paint(GALV).cyl(x, y - 0.3, z, 0.26, 0.26, 0.75, n, false);
  k.m.cyl(x, y + 0.45, z, 0.45, 0.06, 0.28, n, false);
  if (!k.lod) k.m.paint(DARK).cyl(x, y + 0.33, z, 0.28, 0.28, 0.12, n, false);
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
function slab(k: MassSite, e: Edge, s0: number, s1: number, h: number, c: Surf) {
  const g = ground(k, e, (s0 + s1) / 2);
  k.m.paint(c); strip(k, e, s0, s1, g - 0.4, g + h, 0.06);
  if (k.lod) return;
  k.m.paint(WHITE);
  for (const s of [s0, s1]) k.m.relief(e, s - 0.07, s + 0.07, g - 0.4, g + h, 0.09);
  k.m.relief(e, s0 - 0.07, s1 + 0.07, g + h - 0.05, g + h + 0.1, 0.1);
}

export default {
  id: 'osm:way/235244508',
  draw(k) {
    const top = k.mass.y1, b = k.mass.box, z = (b.minZ + b.maxZ) / 2;
    for (const t of [0.28, 0.54, 0.78]) vent(k, b.minX + (b.maxX - b.minX) * t, z);
    for (const w of k.detail.walls) {
      const e = w.e;
      corners(k, w);
      if (Math.abs(e.nz) > 0.9) for (const [s0, s1] of clear(k, w, 0.8, e.len - 0.8, 0.5)) curtain(k, e, s0, s1, top - 1.9, top - 0.6);
      else {
        slab(k, e, e.len / 2 - 0.6, e.len / 2 + 0.6, 2.1, sf(SURF.plain, 0xc2c5c3));
        fan(k, e, 2.3, top - 1.3, 0.5); fan(k, e, e.len - 2.3, top - 1.3, 0.5);
      }
    }
  },
} satisfies Site;
