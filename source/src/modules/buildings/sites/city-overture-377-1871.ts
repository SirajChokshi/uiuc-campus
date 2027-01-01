import { SURF, at, shade, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const FRAME: Surf = { s: SURF.plain, c: 0x3c3834 };
const WIRE: Surf = { s: SURF.plain, c: 0x1c1a18 };
const BOARD: Surf = { s: SURF.wood, c: 0x5e5242 };
const BED: Surf = { s: SURF.gravel, c: 0x4f4638 };
const PERCH: Surf = { s: SURF.wood, c: 0x6e5e4a };
const ROOF: Surf = { s: SURF.seam, c: 0x5f6368 };
const TRIM: Surf = { s: SURF.plain, c: 0xc8c4bb };

const A: XZ = [364.45, 1876.9], B: XZ = [376.85, 1864.7];
const LEN = Math.hypot(B[0] - A[0], B[1] - A[1]), UX = (B[0] - A[0]) / LEN, UZ = (B[1] - A[1]) / LEN;
const HW = 2.75, EAVE = 3.2, TOP = 4.5, BAYS = 10, SH = 1.55;
const PROF: [number, number][] = [[-HW, 0], [-HW, EAVE], [-SH, TOP], [SH, TOP], [HW, EAVE], [HW, 0]];
const roofAt = (o: number) => TOP - (Math.max(0, Math.abs(o) - SH) / (HW - SH)) * (TOP - EAVE);

const pt = (s: number, o: number, y: number): P3 => [A[0] + UX * s - UZ * o, y, A[1] + UZ * s + UX * o];
const reach = (o: number) => {
  const p = pt(0, o, 0), jx = -0.5, jz = 8.2, den = UX * jz - UZ * jx;
  return ((377.1 - p[0]) * jz - (1860.6 - p[2]) * jx) / den;
};

function wire(m: MeshBuf, a: P3, b: P3, w: number, n: P3, both = true) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  let c = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]];
  const l = (Math.hypot(c[0], c[1], c[2]) || 1) / (w / 2); c = c.map((v) => v / l);
  const q: P3[] = [[a[0] - c[0], a[1] - c[1], a[2] - c[2]], [b[0] - c[0], b[1] - c[1], b[2] - c[2]], [b[0] + c[0], b[1] + c[1], b[2] + c[2]], [a[0] + c[0], a[1] + c[1], a[2] + c[2]]];
  m.faceTo(q, n[0], n[1], n[2]);
  if (both) m.faceTo(q, -n[0], -n[1], -n[2]);
}
const lerp = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function cage(k: MassSite) {
  const m = k.m, y = k.model.base, lod = k.lod, bar = [0.09, 0.12, 0.16][lod];
  const run = reach(0), step = (run - 1.5) / BAYS, N = PROF.length - 1;
  const sec = (s: number, i: number) => pt(s, PROF[i][0], y + PROF[i][1]);
  const end = (i: number) => sec(reach(PROF[i][0]), i);
  const side: P3 = [-UZ, 0, UX], axis: P3 = [UX, 0, UZ], out: P3 = [-UX, 0, -UZ];
  const nrm = (i: number): P3 => {
    const dO = PROF[i + 1][0] - PROF[i][0], dY = PROF[i + 1][1] - PROF[i][1], l = Math.hypot(dO, dY);
    return [(side[0] * -dY) / l, dO / l, (side[2] * -dY) / l];
  };
  const member = (a: P3, b: P3, n: P3) => wire(m, a, b, bar, n);
  m.paint(BED).faceTo([pt(0, -HW, y + 0.06), pt(reach(-HW), -HW, y + 0.06), pt(reach(HW), HW, y + 0.06), pt(0, HW, y + 0.06)], 0, 1, 0);
  const j0: P3 = [377.1, y - 0.5, 1860.6], j1: P3 = [376.6, y - 0.5, 1868.8], up = (q: P3): P3 => [q[0], y + EAVE + 0.02, q[2]];
  m.paint({ s: 0, c: shade(k.model.detail![0].style.wall.c, 0.6) }).faceTo([j0, j1, up(j1), up(j0)], -1, 0, 0);
  m.paint(BOARD);
  for (const o of [-HW, HW]) {
    const c = pt(reach(o) / 2, o, 0);
    m.box(c[0], y - 0.4, c[2], reach(o), 0.95, 0.06, UX, UZ);
  }
  const c0 = pt(0, 0, 0);
  m.box(c0[0], y - 0.4, c0[2], HW * 2, 0.95, 0.06, -UZ, UX);
  m.paint(FRAME);
  for (let b = 0; b <= BAYS; b += lod === 2 ? 3 : lod === 1 ? 1 : 1) for (let i = 0; i < N; i++) {
    const nn = nrm(i), o = (p: P3): P3 => [p[0] + nn[0] * 0.03, p[1] + nn[1] * 0.03, p[2] + nn[2] * 0.03];
    wire(m, o(sec(b * step, i)), o(sec(b * step, i + 1)), bar, nn, false);
  }
  for (let i = 1; i < N; i++) member(sec(0, i), end(i), [side[0] * PROF[i][0] * 0.3, 1, side[2] * PROF[i][0] * 0.3]);
  if (lod < 2) {
    for (let i = 0; i < N; i++) member(end(i), end(i + 1), nrm(i));
    for (const o of [-HW, HW]) member(pt(0, o, y + 1.9), pt(reach(o), o, y + 1.9), side);
    for (const o of [-0.55, 0.55]) member(pt(0, o, y), pt(0, o, y + 2.2), axis);
    member(pt(0, -HW, y + 2.2), pt(0, HW, y + 2.2), axis);
  }
  m.paint(WIRE);
  const gap = [0.22, 0.7, 1.2][lod], w = gap * [0.36, 0.42, 0.5][lod];
  for (let i = 0; i < N; i++) {
    const span = Math.hypot(PROF[i + 1][0] - PROF[i][0], PROF[i + 1][1] - PROF[i][1]), n = Math.max(1, Math.round(span / gap)), nn = nrm(i);
    for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; wire(m, lerp(sec(0, i), sec(0, i + 1), t), lerp(end(i), end(i + 1), t), w, nn, lod === 0); }
    const g2 = lod === 2 ? gap * 2 : gap;
    for (let s = g2 / 2; s < run + 3; s += g2) {
      const a = Math.min(s, reach(PROF[i][0])), b = Math.min(s, reach(PROF[i + 1][0]));
      if (a === s || b === s) wire(m, sec(a, i), sec(b, i + 1), w, nn, false);
    }
  }
  for (let h = 0.55 + gap / 2; h < TOP; h += gap) {
    const o = h <= EAVE ? HW : SH + ((TOP - h) / (TOP - EAVE)) * (HW - SH);
    wire(m, pt(0.02, -o, y + h), pt(0.02, o, y + h), w, out, false);
  }
  for (let o = -HW + gap / 2; o < HW; o += gap) wire(m, pt(0.03, o, y + 0.5), pt(0.03, o, y + roofAt(o)), w, out, false);
  if (lod === 0) {
    m.paint(PERCH);
    for (let b = 1; b < BAYS; b += 3) {
      const s = (b + 0.5) * step, o = b % 2 ? -0.9 : 0.9, h = 2.2 + (b % 4) * 0.3;
      m.beam(pt(s, o, y), pt(s, o, y + h), 0.12);
      m.beam(pt(s - 0.7, o - 0.3, y + h), pt(s + 0.7, o + 0.3, y + h), 0.09);
    }
  }
}

function ribs(k: MassSite) {
  if (k.lod) return;
  const m = k.m, R = k.detail.roof, y = k.model.base + 0.2;
  m.paint({ s: 0, c: shade(k.detail.style.wall.c, 0.8) });
  for (const w of k.detail.walls) {
    const e = w.e;
    if (e.nx > 0.3 && e.nz < -0.3) continue;
    const n = Math.round(e.len / 0.45);
    for (let i = 1; i < n; i++) {
      const s = (i * e.len) / n;
      if (k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < d.w / 2 + 0.2)) continue;
      const p = at(e, s, 0, -0.05), top = R.heightAt(p[0], p[2]) - 0.05;
      m.wall(e, s - 0.035, s + 0.035, y, top, 0, 0, 0.03);
    }
  }
}

function hood(k: MassSite) {
  const o = k.doors.find((d) => d.wall.e.nx > 0.3 && d.wall.e.nz > 0.3);
  if (!o || k.lod === 2) return;
  const m = k.m, e = o.wall.e, y = o.ground + o.rise + o.h + 0.25, hw = 0.85, D = 1.1, R = 0.6;
  const p = (s: number, h: number, d: number) => at(e, o!.s + s, y + h, d);
  for (const sx of [-1, 1]) {
    const q = [p(0, R, 0), p(0, R, D), p(sx * hw, 0, D), p(sx * hw, 0, 0)];
    m.paint(ROOF).faceTo(q, e.tx * sx, 1, e.tz * sx);
    m.paint(TRIM).faceTo(q.map((v): P3 => [v[0], v[1] - 0.06, v[2]]), -e.tx * sx, -1, -e.tz * sx);
    if (k.lod === 0) { m.beam(p(sx * 0.75, -0.8, 0), p(sx * 0.75, 0.1, 0.8), 0.1); m.beam(p(sx * 0.75, 0.08, 0), p(sx * 0.75, 0.08, 0.95), 0.1); }
  }
  m.paint(TRIM).faceTo([p(-hw, 0, D - 0.12), p(hw, 0, D - 0.12), p(0, R, D - 0.12)], e.nx, 0, e.nz);
}

export default {
  id: 'overture:377_1871',
  arrange(_city, model) {
    const i = model.masses.findIndex((q) => q.part === 1);
    if (i < 0) return;
    const d = model.detail![i];
    model.doors = model.doors!.filter((o) => o.mass !== i);
    for (const w of d.walls) { w.runs = []; w.fit = undefined; w.style.plinthH = 0; }
    d.style.plinthH = 0; d.style.bands = false; d.style.feat = new Set(['no_clutter']);
    d.gables = undefined;
    d.elements = [];
    d.style.parapet = 0;
    d.style.cornice = 0;
    d.roof = { ...d.roof, faces: [], walls: [], flat: [], grid: undefined, eaves: [], ridges: [], slab: undefined, backs: undefined, glazing: undefined };
  },
  draw(k) {
    if (k.mass.part === 1) cage(k); else { hood(k); ribs(k); }
  },
} satisfies Site;
