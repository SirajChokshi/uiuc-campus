import { SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf4f3ee };
const SHADE: Surf = { s: SURF.plain, c: 0xdedcd5 };
const CONC: Surf = { s: SURF.concrete, c: 0xa59f96 };
const RAIL: Surf = { s: SURF.metal, c: 0xeeeeea };
const BRICK: Surf = { s: SURF.brick, c: 0x8a4c3c };
const GLASS: Surf = { s: SURF.glass, c: 0x2f3a40 };

const HALF = 2.0, DEEP = 2.6, STEP = 0.85, TREAD = 0.32;
const lifted = new WeakMap<Door, number>();

function frame(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return null;
  const e = o.wall.e, y = o.ground + o.rise, g = lifted.get(o) ?? o.ground;
  const rise = Math.max(0.2, y - g), n = Math.max(2, Math.ceil(rise / 0.17));
  const dir = e.tx > 0 ? 1 : -1;
  return { o, e, y, g, rise, n, dir, s: o.s };
}

const quad = (m: MeshBuf, p: P3[], x: number, y: number, z: number) => m.faceTo(p, x, y, z);

function dentils(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o: number) {
  const n = Math.floor((s1 - s0) / 0.16);
  for (let i = 0; i < n; i++) {
    const c = s0 + ((i + 0.5) * (s1 - s0)) / n;
    m.wall(e, c - 0.04, c + 0.04, y, y + 0.1, 0, 0, o + 0.07);
    quad(m, [at(e, c - 0.04, y, o), at(e, c + 0.04, y, o), at(e, c + 0.04, y, o + 0.07), at(e, c - 0.04, y, o + 0.07)], 0, -1, 0);
    for (const d of [-1, 1]) quad(m, [at(e, c + d * 0.04, y, o), at(e, c + d * 0.04, y, o + 0.07), at(e, c + d * 0.04, y + 0.1, o + 0.07), at(e, c + d * 0.04, y + 0.1, o)], e.tx * d, 0, e.tz * d);
  }
}

function sideEdge(e: Edge, s: number, d: number, len: number): Edge {
  const a = d > 0 ? pt2(e, s, len) : pt2(e, s, 0), b = d > 0 ? pt2(e, s, 0) : pt2(e, s, len);
  const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
  return { a, b, len, tx, tz, nx: -tz, nz: tx };
}

function rail(m: MeshBuf, e: Edge, pts: [number, number, number][]) {
  m.paint(RAIL);
  for (let i = 0; i < pts.length; i++) {
    const [s, y, o] = pts[i];
    m.beam(at(e, s, y, o), at(e, s, y + 0.92, o), 0.045);
    if (i) {
      const [s0, y0, o0] = pts[i - 1];
      m.beam(at(e, s0, y0 + 0.92, o0), at(e, s, y + 0.92, o), 0.05);
      m.beam(at(e, s0, y0 + 0.45, o0), at(e, s, y + 0.45, o), 0.035);
    }
  }
}

function rampOf(k: MassSite, f: NonNullable<ReturnType<typeof frame>>) {
  const a = f.s + f.dir * (HALF + 0.1), b = a + f.dir * 4.6;
  const end = Math.min(f.g, k.groundY(...pt2(f.e, b, 1)));
  return { a, b, end, o0: 0.35, o1: 1.65 };
}

function portico(k: MassSite) {
  const f = frame(k);
  if (!f) return;
  const { m, lod } = k, { e, s, y, g, rise, n, dir, o } = f;
  const near = lod === 0 && k.fine;
  const a = s - HALF, b = s + HALF;
  m.paint(CONC).ebox(e, a - 0.1, b + 0.1, g - 1, y, 0, DEEP + 0.1, 1);
  const out = DEEP + 0.1 + (n - 1) * TREAD;
  if (lod === 0) for (let i = 1; i < n; i++) m.ebox(e, s - STEP, s + STEP, g - 1, y - (rise * i) / n, DEEP + 0.1 + (i - 1) * TREAD, DEEP + 0.1 + i * TREAD, 1);
  else if (lod === 1) quad(m, [at(e, s - STEP, y, DEEP + 0.1), at(e, s + STEP, y, DEEP + 0.1), at(e, s + STEP, g, out), at(e, s - STEP, g, out)], 0, 1, 0);
  const R = rampOf(k, f);
  if (lod < 2) {
    const p = (t: number, yy: number, oo: number) => at(e, t, yy, oo);
    quad(m, [p(R.a, y, R.o0), p(R.b, R.end, R.o0), p(R.b, R.end, R.o1), p(R.a, y, R.o1)], 0, 1, 0);
    quad(m, [p(R.a, R.end - 1, R.o1), p(R.b, R.end - 1, R.o1), p(R.b, R.end, R.o1), p(R.a, y, R.o1)], e.nx, 0, e.nz);
    quad(m, [p(R.a, R.end - 1, R.o0), p(R.b, R.end - 1, R.o0), p(R.b, R.end, R.o0), p(R.a, y, R.o0)], -e.nx, 0, -e.nz);
  }
  const top = k.top, ceil = top - 0.62, po = DEEP - 0.22;
  for (const d of [-1, 1]) {
    const c = s + d * (HALF - 0.2);
    m.paint(WHITE).ebox(e, c - 0.17, c + 0.17, y, ceil, po - 0.17, po + 0.17, 3);
    if (lod === 0) {
      m.ebox(e, c - 0.21, c + 0.21, y, y + 0.22, po - 0.21, po + 0.21, 1);
      m.ebox(e, c - 0.22, c + 0.22, ceil - 0.12, ceil, po - 0.22, po + 0.22, 2);
      m.ebox(e, c - 0.19, c + 0.19, ceil - 0.2, ceil - 0.12, po - 0.19, po + 0.19, 2);
      m.relief(e, c - 0.17, c + 0.17, y, ceil, 0.06);
    }
  }
  m.paint(WHITE).ebox(e, a, b, ceil, top - 0.12, 0, DEEP, 2);
  m.paint(WHITE).ebox(e, a - 0.28, b + 0.28, top - 0.12, top + 0.04, 0, DEEP + 0.28, 0);
  if (lod === 0) {
    m.paint(SHADE).ebox(e, a - 0.03, b + 0.03, ceil + 0.14, ceil + 0.18, 0, DEEP + 0.03, 0);
    m.paint(WHITE).ebox(e, a - 0.12, b + 0.12, top - 0.18, top - 0.12, 0, DEEP + 0.12, 2);
  }
  if (near) {
    m.paint(WHITE);
    dentils(m, e, a, b, top - 0.28, DEEP);
    for (const d of [-1, 1]) dentils(m, sideEdge(e, s + d * HALF, d, DEEP), 0.3, DEEP - 0.1, top - 0.28, 0);
  }
  const hw = HALF + 0.3, pr = 1.05, y0 = top + 0.04, front = DEEP + 0.3, back = -3.2;
  const roof = k.detail.style.roof;
  for (const d of [-1, 1]) {
    m.paint(roof);
    quad(m, [at(e, s + d * hw, y0, back), at(e, s + d * hw, y0, front), at(e, s, y0 + pr, front), at(e, s, y0 + pr, back)], e.tx * d, 2, e.tz * d);
    if (lod < 2) {
      m.paint(WHITE);
      quad(m, [at(e, s + d * hw, y0, DEEP), at(e, s + d * hw, y0, front), at(e, s, y0 + pr, front), at(e, s, y0 + pr, DEEP)], -e.tx * d, -2, -e.tz * d);
      const t = 0.16;
      quad(m, [at(e, s + d * hw, y0, front), at(e, s, y0 + pr, front), at(e, s, y0 + pr - t, front), at(e, s + d * (hw - 0.3), y0 - 0.02, front)], e.nx, 0, e.nz);
    }
  }
  m.paint(lod === 0 ? SHADE : WHITE);
  quad(m, [at(e, a - 0.2, y0, DEEP + 0.02), at(e, b + 0.2, y0, DEEP + 0.02), at(e, s, y0 + pr - 0.02, DEEP + 0.02)], e.nx, 0, e.nz);
  if (near) {
    m.paint(WHITE);
    const cnt = 13;
    for (const d of [-1, 1]) for (let i = 1; i < cnt; i++) {
      const u = (i / cnt) * (HALF + 0.05), yy = y0 + pr * (1 - u / hw) - 0.2;
      if (yy - 0.1 < y0) break;
      m.ebox(e, s + d * u - 0.04, s + d * u + 0.04, yy - 0.1, yy + 0.04, DEEP + 0.02, DEEP + 0.1, 2);
    }
  }
  if (lod === 2) return;
  const dw = o.w / 2, dh = y + o.h;
  m.paint(WHITE).relief(e, s - dw - 0.5, s + dw + 0.5, y, dh + 0.14, 0.06);
  m.relief(e, s - dw - 0.56, s + dw + 0.56, dh + 0.14, dh + 0.24, 0.12);
  for (const d of [-1, 1]) {
    const c = s + d * (dw + 0.27);
    m.paint(GLASS).wall(e, c - 0.1, c + 0.1, y + 0.85, dh - 0.05, 0, 0, 0.075);
    if (near) { m.paint(WHITE); for (let i = 1; i < 5; i++) { const yy = y + 0.85 + ((dh - 0.9 - y) * i) / 5; m.wall(e, c - 0.1, c + 0.1, yy - 0.015, yy + 0.015, 0, 0, 0.085); } }
  }
  if (near) {
    const g0 = s - dw + 0.17, g1 = s + dw - 0.17, h0 = y + 0.85, h1 = dh - 0.16;
    m.paint(GLASS).wall(e, g0, g1, h0, h1, 0, 0, 0.12);
    m.paint(WHITE);
    for (let i = 1; i < 3; i++) { const c = g0 + ((g1 - g0) * i) / 3; m.wall(e, c - 0.015, c + 0.015, h0, h1, 0, 0, 0.13); }
    for (let i = 1; i < 5; i++) { const yy = h0 + ((h1 - h0) * i) / 5; m.wall(e, g0, g1, yy - 0.015, yy + 0.015, 0, 0, 0.13); }
    m.paint({ s: SURF.lamp, c: 0xffe2b0 }).ebox(e, s - 0.14, s + 0.14, ceil - 0.1, ceil, 1.2, 1.48, 2);
    for (const d of [-1, 1]) rail(m, e, [[s + d * (STEP - 0.06), y, DEEP - 0.3], [s + d * (STEP - 0.06), y, DEEP + 0.1], [s + d * (STEP - 0.06), g + rise / n, out - 0.15]]);
    for (const oo of [R.o0 + 0.05, R.o1 - 0.05]) rail(m, e, [0, 0.25, 0.5, 0.75, 1].map((t): [number, number, number] => [R.a + (R.b - R.a) * t, y + (R.end - y) * t, oo]));
    k.signs.push({ text: '303', p: at(e, s + dir * (HALF - 0.2), y + 2.0, po + 0.18), nx: e.nx, nz: e.nz, w: 0.3, h: 0.16, fg: 0x222222, bg: WHITE.c, serif: false, lit: false });
  }
}

function trim(k: MassSite) {
  const { m, lod } = k;
  if (lod === 2) return;
  const top = k.top, near = lod === 0 && k.fine;
  for (const w of k.detail.walls) {
    const e = w.e;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win || !near) continue;
      const c = p.a + p.bw / 2, y0 = p.base + p.win.sill;
      m.paint(WHITE).relief(e, c - 0.06, c + 0.06, y0, y0 + p.win.h, 0.03);
    }
    for (const r of w.runs) {
      if (r.hide > k.mass.y0 + 1 || r.s1 - r.s0 < 0.8) continue;
      const gable = k.mass.part === 0 ? Math.abs(e.nx) > 0.7 : Math.abs(e.nz) > 0.7;
      m.paint(WHITE).relief(e, r.s0, r.s1, top - 0.62, top - 0.05, 0.04, true);
      if (lod) continue;
      m.paint({ s: SURF.plain, c: shade(WHITE.c, 0.93) }).relief(e, r.s0, r.s1, top - 0.66, top - 0.6, 0.07, true);
      m.paint(WHITE);
      if (!gable) {
        m.relief(e, r.s0 - 0.05, r.s1 + 0.05, top - 0.2, top - 0.02, 0.16);
        if (near) dentils(m, e, r.s0 + 0.1, r.s1 - 0.1, top - 0.3, 0.04);
      } else {
        for (const [c0, c1] of [[r.s0 - 0.3, r.s0 + 0.8], [r.s1 - 0.8, r.s1 + 0.3]]) {
          m.ebox(e, c0, c1, top - 0.2, top + 0.02, -0.05, 0.3);
          m.ebox(e, c0 + 0.1, c1 - 0.1, top - 0.3, top - 0.2, 0, 0.14, 2);
        }
      }
      for (const c of [r.s0, r.s1 - 0.24]) m.relief(e, c, c + 0.24, k.mass.y0 + 0.45, top - 0.66, 0.035, true);
    }
  }
}

function chimneys(k: MassSite) {
  const f = frame(k);
  if (!f) return;
  const { m } = k, { e, s } = f, peak = k.detail.roof.top, o = -5.6;
  for (const d of [-1, 1]) {
    const c = s + d * 2.7;
    m.paint(BRICK).ebox(e, c - 0.36, c + 0.36, peak - 1.2, peak + 1.5, o - 0.3, o + 0.3, 1);
    if (k.lod < 2) {
      m.paint({ s: SURF.metal, c: 0xb9bcbc }).ebox(e, c - 0.4, c + 0.4, peak - 0.6, peak + 0.12, o - 0.34, o + 0.34, 1);
      m.paint({ s: SURF.brick, c: 0x7a4335 }).ebox(e, c - 0.41, c + 0.41, peak + 1.3, peak + 1.45, o - 0.35, o + 0.35);
    }
  }
}

export default {
  id: 'osm:way/402079648',
  keepCorrections: true,
  arrange(_city, model) {
    for (const o of model.doors ?? []) {
      if (!o.main || lifted.has(o)) continue;
      lifted.set(o, o.ground);
      o.ground += o.rise; o.rise = 0; o.ramp = false; o.kind = 'flush';
    }
  },
  draw(k) {
    trim(k);
    if (k.mass.part === 0) { portico(k); chimneys(k); }
  },
  collide(k) {
    const f = frame(k);
    if (!f) return;
    const { m } = k, { e, s, y, g, n } = f, out = DEEP + 0.1 + n * TREAD;
    m.ebox(e, s - HALF - 0.1, s + HALF + 0.1, g - 1, y, 0, DEEP + 0.1, 1);
    quad(m, [at(e, s - STEP, y, DEEP + 0.1), at(e, s + STEP, y, DEEP + 0.1), at(e, s + STEP, g, out), at(e, s - STEP, g, out)], 0, 1, 0);
    for (const d of [-1, 1]) {
      const c = s + d * (HALF - 0.2);
      m.ebox(e, c - 0.17, c + 0.17, y, k.top - 0.6, DEEP - 0.39, DEEP - 0.05, 3);
    }
    const R = rampOf(k, f);
    quad(m, [at(e, R.a, y, R.o0), at(e, R.b, R.end, R.o0), at(e, R.b, R.end, R.o1), at(e, R.a, y, R.o1)], 0, 1, 0);
  },
} satisfies Site;
