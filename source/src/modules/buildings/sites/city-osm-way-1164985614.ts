import { SURF, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const CX = -15.45, CZ = 1359.2, DECK = 9.3, ROOF = 11.95, THICK = 0.32;
const LEVELS = [0, 1.6, 2.93, 4.26, 5.59, 6.92];
const RUN = 0.95, END = 1.9, IN = 0.36, OUT = 1.36;
const DX = 1.95, DZ0 = -1.1, DZ1 = 2.0, FENCE = 2.5, RAILH = 1.05;
const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const STEEL = flat(0x4c5354), DARK = flat(0x3a4041), RAIL = flat(0x535a5b), BLACK = flat(0x1d1f21);

const P = (x: number, y: number, z: number): P3 => [CX + x, y, CZ + z];
const up = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
const mix = (a: P3, b: P3, t: number, h = 0): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
const span = (a: P3, b: P3) => Math.hypot(b[0] - a[0], b[2] - a[2]);

function both(m: MeshBuf, p: P3[], x: number, y: number, z: number) { m.faceTo(p, x, y, z); m.faceTo(p, -x, -y, -z); }

function band(m: MeshBuf, a: P3, b: P3, h0: number, h1: number) { both(m, [up(a, h0), up(b, h0), up(b, h1), up(a, h1)], a[2] - b[2], 0, b[0] - a[0]); }

function bar(m: MeshBuf, a: P3, h: number, w: number, dx: number, dz: number) {
  const l = (Math.hypot(dx, dz) || 1) * 2 / w, x = dx / l, z = dz / l;
  both(m, [[a[0] - x, a[1], a[2] - z], [a[0] + x, a[1], a[2] + z], [a[0] + x, a[1] + h, a[2] + z], [a[0] - x, a[1] + h, a[2] - z]], -z, 0, x);
}

function slab(m: MeshBuf, x0: number, x1: number, z0: number, z1: number, y: number, t: number, open = 0) {
  m.box(CX + (x0 + x1) / 2, y - t, CZ + (z0 + z1) / 2, Math.abs(x1 - x0), t, Math.abs(z1 - z0), 1, 0, open);
}

function post(k: MassSite, a: P3, h: number, w = 0.06) { bar(k.m, a, h, k.lod ? w * 1.8 : w * 1.3, 1, 0.8); }

function guard(k: MassSite, path: P3[], gap = 0.2, h = RAILH, posts = true) {
  const m = k.m, near = k.lod === 0;
  m.paint(RAIL);
  path.forEach((a, i) => {
    const b = path[i + 1];
    if (posts && (b || i === 0) && (near || i % 2 === 0)) post(k, a, h + 0.02);
    if (!b) return;
    if (!near) { band(m, a, b, h - 0.12, h); return; }
    if (span(a, b) > 1.2) m.beam(up(a, h), up(b, h), 0.05); else band(m, a, b, h - 0.04, h + 0.02);
    band(m, a, b, 0.08, 0.12);
    const n = Math.max(1, Math.round(span(a, b) / (k.fine ? gap : gap * 2)));
    for (let j = 1; j < n; j++) bar(m, mix(a, b, j / n, 0.1), h - 0.1, 0.03, b[0] - a[0], b[2] - a[2]);
  });
}

function stair(k: MassSite, B: number) {
  const m = k.m, near = k.lod === 0;
  for (let i = 0; i < LEVELS.length - 1; i++) {
    const s = i % 2 ? -1 : 1, y0 = B + LEVELS[i], y1 = B + LEVELS[i + 1], rise = y1 - y0;
    const z0 = s * RUN, z1 = -s * RUN, xi = s * IN, xo = s * OUT;
    m.paint(STEEL);
    for (const x of near ? [xi, xo] : [xo]) band(m, P(x, y0, z0), P(x, y1, z1), -0.2, 0.12);
    if (near) {
      const n = 7;
      m.paint(DARK);
      for (let j = 1; j < n; j++) {
        const za = z0 + ((z1 - z0) * (j - 0.5)) / n, zb = z0 + ((z1 - z0) * (j + 0.5)) / n, y = y0 + (rise * j) / n;
        both(m, [P(xi, y - 0.05, za), P(xo, y - 0.05, za), P(xo, y + 0.03, zb), P(xi, y + 0.03, zb)], 0, 1, 0);
      }
    } else { m.paint(DARK); both(m, [P(xi, y0, z0), P(xo, y0, z0), P(xo, y1, z1), P(xi, y1, z1)], 0, 1, 0); }
    const ze = -s * END;
    m.paint(STEEL); slab(m, -OUT, OUT, z1, ze, y1, 0.24);
    if (near) {
      m.paint(DARK);
      band(m, P(0, y1 - 0.24, 0), P(0, y1 - 0.24, -s * (END - 0.15)), -0.16, 0);
      m.beam(P(0, y1 - 1.0, 0), P(0, y1 - 0.36, -s * 1.2), 0.1);
    }
    const r = OUT - 0.03, e = -s * (END - 0.03);
    guard(k, [P(s * r, y0, z0), P(s * r, y1, z1), P(s * r, y1, e), P(-s * r, y1, e), P(-s * r, y1, z1)], 0.26);
    if (near) {
      const a = P(xi, y0, z0), b = P(xi, y1, z1);
      band(m, a, b, RAILH - 0.05, RAILH); band(m, a, b, 0.5, 0.55);
      for (const t of [0, 0.25, 0.5, 0.75, 1]) bar(m, mix(a, b, t), RAILH, 0.04, 0, 1);
      if (i < LEVELS.length - 2) for (const h of [0.55, RAILH]) band(m, b, P(-xi, y1, z1), h - 0.05, h);
    }
    if (i === LEVELS.length - 2) guard(k, [P(xi, y1, z1), P(-s * r, y1, z1)], 0.2, RAILH, false);
  }
}

function ladder(k: MassSite, B: number) {
  const m = k.m, near = k.lod === 0, y0 = B + LEVELS[LEVELS.length - 1], top = B + DECK, y1 = top + 2.0;
  const x0 = -1.3, x1 = -0.4, z0 = -END + 0.03, z1 = DZ0 + 0.03, zl = DZ0 - 0.12;
  m.paint(RAIL);
  for (const x of [x0, x1]) for (const z of [z0, z1]) post(k, P(x, y0, z), y1 - y0, 0.07);
  const ring = [P(x0, 0, z1), P(x0, 0, z0), P(x1, 0, z0), P(x1, 0, z1)];
  for (let i = 0; i < 3; i++) {
    const a = ring[i], b = ring[i + 1];
    for (const y of near ? [y0 + 2.0, top, y1] : [top, y1]) band(m, a, b, y - 0.06, y);
    const foot = i === 2 ? y0 + 2.0 : y0 + RAILH, n = near ? 4 : 2;
    for (let j = 1; j < n; j++) bar(m, mix(a, b, j / n, foot), y1 - foot, near ? 0.035 : 0.07, b[0] - a[0], b[2] - a[2]);
  }
  if (!near) return;
  band(m, P(x0, y1, z1), P(x1, y1, z1), -0.06, 0);
  m.paint(DARK);
  for (const x of [-1.08, -0.62]) m.box(CX + x, y0, CZ + zl, 0.05, top + 1.1 - y0, 0.06, 1, 0, 3);
  for (let y = y0 + 0.3; y < top + 0.05; y += 0.3) band(m, P(-1.08, y, zl), P(-0.62, y, zl), -0.03, 0.03);
}

function fence(k: MassSite, g: number) {
  const m = k.m, near = k.lod === 0, F = FENCE, H = 2.45;
  const run = (a: P3, b: P3, lo = 0.15, hi = H) => {
    band(m, a, b, lo + 0.1, lo + 0.16); band(m, a, b, hi - 0.3, hi - 0.24);
    const n = Math.max(1, Math.round(span(a, b) / (near ? (k.fine ? 0.32 : 0.5) : 1.2)));
    for (let j = 0; j < n; j++) bar(m, mix(a, b, (j + 0.5) / n, lo), hi - lo, near ? 0.035 : 0.1, b[0] - a[0], b[2] - a[2]);
  };
  const pole = (x: number, z: number, w = 0.1) => m.box(CX + x, g - 0.3, CZ + z, w, H + 0.4, w, 1, 0, near ? 1 : 3);
  m.paint(BLACK);
  const c = [P(-F, g, -F), P(F, g, -F), P(F, g, F), P(-F, g, F)];
  for (let i = 0; i < 3; i++) run(c[i], c[(i + 1) % 4]);
  for (const [x, z] of [[-F, -F], [F, -F], [F, F], [-F, F]]) pole(x, z);
  if (near) { pole(0, -F); pole(F, 0); pole(0, F); }
  const g0 = 0.4, g1 = 1.8;
  run(P(-F, g, -F), P(-F, g, g0)); run(P(-F, g, g1), P(-F, g, F));
  if (near) pole(-F, -1.05);
  pole(-F, g0, 0.14); pole(-F, g1, 0.14);
  slab(m, -F - 0.06, -F + 0.06, g0, g1, g + H + 0.1, 0.12);
  const hinge = P(-F, g, g1 - 0.13), tip = P(-F, g, g0 + 0.13);
  run(hinge, tip, 0.15, H - 0.1);
  for (const p of [hinge, tip]) m.box(p[0], g + 0.12, p[2], 0.07, H - 0.2, 0.07, 1, 0, 3);
  if (near) {
    band(m, mix(hinge, tip, 0, 0.3), mix(hinge, tip, 1, H - 0.4), -0.04, 0.04);
    for (const h of [0.6, 1.9]) m.box(CX - F, g + h, CZ + g1 - 0.07, 0.1, 0.12, 0.12, 1, 0, 0);
    m.paint(flat(0x8a8d8c)).box(CX - F - 0.06, g + 1.05, CZ + g0 + 0.08, 0.08, 0.14, 0.24, 1, 0, 0);
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, B = k.model.base, near = k.lod === 0, top = B + DECK, g = k.groundY(CX, CZ);
  m.paint(STEEL).box(CX, g - 0.5, CZ, 0.5, B + ROOF - g + 0.5, 0.5, 1, 0, 3);
  m.paint(DARK); slab(m, -2.15, 2.15, -2.2, 2.2, B + ROOF + 0.18, 0.18);
  if (k.lod === 2) {
    m.paint(STEEL);
    for (let i = 0; i < LEVELS.length - 1; i++) {
      const s = i % 2 ? -1 : 1, y0 = B + LEVELS[i], y1 = B + LEVELS[i + 1];
      band(m, P(s, y0, s * RUN), P(s, y1, -s * RUN), -0.25, 0.45);
      band(m, P(s, y1, -s * RUN), P(s, y1, -s * END), -0.25, 0.5);
    }
    m.paint(RAIL);
    for (const z of [-END, DZ0]) band(m, P(-0.85, B + LEVELS[5], z - 0.08), P(-0.85, B + LEVELS[5], z + 0.08), 0, DECK + 2 - LEVELS[5]);
    band(m, P(-DX, top, DZ0), P(-DX, top, DZ1), 0.8, 1.05); band(m, P(DX, top, DZ0), P(DX, top, DZ1), 0.8, 1.05);
    return;
  }
  stair(k, B);
  ladder(k, B);
  const r = DX - 0.04, a = DZ0 + 0.04, b = DZ1 - 0.04;
  guard(k, [P(-0.4, top, a), P(r, top, a), P(r, top, b), P(-r, top, b), P(-r, top, a), P(-1.3, top, a)], 0.22, 1.07);
  if (near) {
    m.paint(DARK);
    slab(m, -0.12, 0.12, DZ0 + 0.1, DZ1 - 0.1, top - THICK, 0.2, 2);
    for (const z of [-0.6, 1.3]) slab(m, -1.4, 1.4, z - 0.08, z + 0.08, top - THICK, 0.16, 2);
    m.beam(P(0, top - 1.3, 0), P(0, top - THICK - 0.15, 1.3), 0.14);
    slab(m, -0.1, 0.1, -1.8, 1.8, B + ROOF, 0.2, 2); slab(m, -1.6, 1.6, -0.1, 0.1, B + ROOF, 0.2, 2);
    const cx = CX - 0.9, cz = CZ + 1.2;
    m.paint(BLACK);
    for (let i = 0; i < 3; i++) { const t = i * 2.1; m.beam([cx + Math.cos(t) * 0.3, top, cz + Math.sin(t) * 0.3], [cx, top + 1.35, cz], 0.03); }
    m.box(cx, top + 1.35, cz, 0.45, 0.22, 0.2, 1, 0, 0);
    m.paint(flat(0xa9a69e, SURF.concrete)).box(CX, g - 0.4, CZ, 4.7, 0.45, 4.7);
    m.paint(flat(0x6c706e)); slab(m, -2.2, -1.65, -2.1, -1.4, g + 1.3, 1.3, 1);
  }
  fence(k, g);
}

export default {
  id: 'osm:way/1164985614',
  style(st) { st.wall = STEEL; st.trim = STEEL; st.deck = DARK; st.roof = DARK; st.parapet = 0; st.cornice = 0; st.overhang = 0; },
  draw,
  collide(k) {
    if (k.index !== 0) return;
    k.m.box(CX, k.model.base - 1, CZ, FENCE * 2, 3.4, FENCE * 2);
  },
} satisfies Site;
