import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TRIM: Surf = { s: SURF.plain, c: 0x8b9094 };
const FRAME: Surf = { s: SURF.plain, c: 0x6f7579 };
const SLAB: Surf = { s: SURF.concrete, c: 0xb0aca3 };
const GALV: Surf = { s: SURF.metal, c: 0xa9acad };
const DARK: Surf = { s: SURF.plain, c: 0x3b3d3f };

const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const ground = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };

function pad(k: MassSite, e: Edge, s0: number, s1: number, o1: number) {
  const n = Math.max(1, Math.round((s1 - s0) / 2.5)), rows = Math.max(1, Math.round(o1 / 2.5));
  const P = (i: number, j: number): P3 => { const s = s0 + ((s1 - s0) * i) / n, o = (o1 * j) / rows; return at(e, s, ground(k, e, s, o) + 0.05, o); };
  k.m.paint(SLAB);
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function door(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, a = d.s - d.w / 2, b = d.s + d.w / 2, g = d.ground + d.rise, h = g + d.h, big = d.leaf === 'overhead';
  const w = big ? 0.22 : 0.14;
  m.paint(FRAME);
  if (k.lod) { flat(k, e, a - w, b + w, g, h + w, 0.06); return; }
  m.relief(e, a - w, a, g - 0.4, h + w, 0.2); m.relief(e, b, b + w, g - 0.4, h + w, 0.2); m.relief(e, a, b, h, h + w, 0.2);
  if (big) {
    m.paint({ s: SURF.plain, c: shade(d.color, 0.78) });
    for (let y = g + 0.6; y < h - 0.2; y += 0.6) flat(k, e, a, b, y, y + 0.05, 0.11);
    pad(k, e, a - 0.6, b + 0.6, 3.5);
  } else {
    m.paint(GALV).ebox(e, b - 0.2, b - 0.12, g + 0.95, g + 1.05, 0.1, 0.17);
    pad(k, e, a - 0.5, b + 0.5, 1.6);
  }
  const y = Math.min(h + w + 0.2, k.mass.y1 - 0.55);
  m.paint(DARK).relief(e, d.s - 0.2, d.s + 0.2, y, y + 0.24, 0.22);
  m.paint({ s: SURF.lamp, c: 0xfff0d8 }); flat(k, e, d.s - 0.15, d.s + 0.15, y + 0.03, y + 0.14, 0.23);
}

function edges(k: MassSite) {
  const m = k.m.paint(TRIM), R = k.detail.roof;
  for (const v of R.eaves) {
    if (v.inner) continue;
    const [i, , p, q] = v.q, ex = p[0] - q[0], ez = p[2] - q[2], l = Math.hypot(ex, ez) || 1;
    const sg = (-ez * (q[0] - i[0]) + ex * (q[2] - i[2])) < 0 ? -1 : 1, ox = ((-ez / l) * sg) * 0.06, oz = ((ex / l) * sg) * 0.06;
    const d = v.rake ? 0.32 : 0.28, A: P3 = [q[0] + ox, q[1] + 0.03, q[2] + oz], B: P3 = [p[0] + ox, p[1] + 0.03, p[2] + oz];
    const C: P3 = [B[0], B[1] - d, B[2]], D: P3 = [A[0], A[1] - d, A[2]];
    m.faceTo([A, B, C, D], ox, 0, oz);
    if (k.lod) continue;
    m.faceTo([[q[0], A[1], q[2]], [p[0], B[1], p[2]], B, A], 0, 1, 0);
    m.faceTo([D, C, [p[0], C[1], p[2]], [q[0], D[1], q[2]]], 0, -1, 0);
  }
}

function walls(k: MassSite) {
  const m = k.m, R = k.detail.roof, top = k.mass.y1;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const r of w.runs) {
      if (r.hide > k.mass.y0 + 0.5) continue;
      m.paint(TRIM);
      if (r.s0 < 0.1) m.relief(e, -0.04, 0.18, k.mass.y0 + 0.3, top - 0.1, 0.04);
      if (r.s1 > e.len - 0.1) m.relief(e, e.len - 0.18, e.len + 0.04, k.mass.y0 + 0.3, top - 0.1, 0.04);
      const len = r.s1 - r.s0, [x, z] = pt2(e, r.s0 + len / 2, -0.4);
      if (len < 8 || R.heightAt(x, z) > top + 0.3) continue;
      const n = Math.max(1, Math.round(len / 15));
      for (let i = 0; i <= n; i++) {
        const s = r.s0 + 0.6 + ((len - 1.2) * i) / n;
        if (k.mass.kind === 'addition' && i === 0) continue;
        if (k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < d.w / 2 + 0.6)) continue;
        const g = ground(k, e, s, 0.1);
        m.paint(TRIM).ebox(e, s - 0.06, s + 0.06, g + 0.25, top - 0.25, 0.03, 0.14, 3);
        m.beam(at(e, s, g + 0.28, 0.09), at(e, s, g + 0.08, 0.42), 0.11);
      }
    }
  }
}

const VENTS = [0.08, 0.157, 0.233, 0.31, 0.387, 0.463, 0.54, 0.617];

function vents(k: MassSite) {
  const m = k.m, r = k.detail.roof.ridges[0];
  if (!r) return;
  const [p, q] = r[0][0] + r[0][2] < r[1][0] + r[1][2] ? r : [r[1], r[0]];
  const e = edgeAB([p[0], p[2]], [q[0], q[2]]), y = p[1];
  for (const t of VENTS) {
    const s = t * e.len;
    if (k.lod) { m.paint({ s: SURF.plain, c: 0x8e9396 }).ebox(e, s - 0.65, s + 0.65, y - 0.1, y + 0.55, -0.35, 0.35, 1); continue; }
    m.paint({ s: SURF.louver, c: 0x6c7174 }).ebox(e, s - 0.6, s + 0.6, y - 0.15, y + 0.45, -0.32, 0.32, 3);
    m.paint({ s: SURF.plain, c: 0xaeb2b4 }).ebox(e, s - 0.7, s + 0.7, y + 0.45, y + 0.56, -0.42, 0.42);
  }
}

const UNIT: Surf = { s: SURF.plain, c: 0xd4d6d4 };
const north = (k: MassSite) => k.mass.part === 0 ? k.detail.walls.find((w) => w.e.nz < -0.9)?.e : undefined;

function lights(k: MassSite) {
  const m = k.m, R = k.detail.roof, r = R.ridges[0];
  if (!r) return;
  const [p, q] = r[0][0] < r[1][0] ? r : [r[1], r[0]], e = edgeAB([p[0], p[2]], [q[0], q[2]]);
  for (const t of [0.13, 0.245, 0.4, 0.56, 0.715, 0.87]) {
    const s = t * e.len, P = (ds: number, o: number, up: number): P3 => { const [x, z] = pt2(e, s + ds, o); return [x, R.heightAt(x, z) + up, z]; };
    if (!k.lod) m.paint({ s: SURF.plain, c: 0x7f8486 }).faceTo([P(-0.65, 3.35, 0.04), P(0.65, 3.35, 0.04), P(0.65, 6.65, 0.04), P(-0.65, 6.65, 0.04)], 0, 1, 0);
    m.paint({ s: SURF.plain, c: 0xfbfbf6 }).faceTo([P(-0.5, 3.5, 0.08), P(0.5, 3.5, 0.08), P(0.5, 6.5, 0.08), P(-0.5, 6.5, 0.08)], 0, 1, 0);
  }
  const [x, z] = pt2(e, 0.855 * e.len, -5.2), y = R.heightAt(x, z);
  m.paint(GALV).cyl(x, y - 0.2, z, 0.2, 0.2, 1.3, k.lod ? 6 : 10, !!k.lod);
  if (k.lod) return;
  m.cyl(x, y + 1.1, z, 0.1, 0.1, 0.15, 6, false);
  m.cyl(x, y + 1.25, z, 0.36, 0.02, 0.22, 10, false);
}

function plant(k: MassSite, e: Edge, solid = false) {
  const m = k.m, g = ground(k, e, 7.5, 2.2) + 0.05;
  m.paint(UNIT).ebox(e, 4.3, 10.6, g + 0.15, g + 1.75, 1.2, 2.6, 1);
  m.ebox(e, 5.0, 7.4, g + 1.75, g + 2.15, 1.3, 2.6, 1);
  m.paint({ s: SURF.metal, c: 0xb9bcbd });
  for (const s of [8.4, 9.8]) m.ebox(e, s - 0.4, s + 0.4, g + 0.6, g + 1.4, 0, 1.2, 0);
  if (solid || k.lod) return;
  m.paint(DARK);
  for (const s of [5.6, 6.8]) { const [x, z] = pt2(e, s, 1.95); m.cyl(x, g + 2.15, z, 0.45, 0.45, 0.02, 12); }
  for (const s of [5.9, 7.5, 9.1]) flat(k, e, s - 0.02, s + 0.02, g + 0.15, g + 1.75, 2.61);
  m.paint({ s: SURF.louver, c: 0x8d9296 });
  flat(k, e, 9.3, 10.4, g + 0.5, g + 1.5, 2.61); flat(k, e, 4.5, 5.7, g + 0.5, g + 1.5, 2.61);
  m.paint(GALV).ebox(e, 4.25, 10.65, g - 0.3, g + 0.15, 1.2, 2.6, 3);
  pad(k, e, 3.4, 11.2, 3.8);
}

export default {
  id: 'osm:way/821820308',
  keepCorrections: true,
  arrange(_city, model) {
    model.b = { ...model.b, yearBuilt: 2022 };
  },
  draw(k) {
    if (k.mass.part === 0 && k.lod < 2) { vents(k); lights(k); }
    const n = north(k);
    if (n && k.lod < 2) plant(k, n);
    if (k.lod === 2) return;
    edges(k);
    for (const d of k.doors) door(k, d);
    if (!k.lod) walls(k);
  },
  collide(k) { const n = north(k); if (n) plant(k, n, true); },
} satisfies Site;
