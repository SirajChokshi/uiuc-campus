import { isConvex, obbLocal, obbPoint } from '../poly.ts';
import { Face, NO, type Q2 } from '../realism/brickwork-kit.ts';
import { MODE, SURF, at, shade, type Edge, type MassSite, type MeshBuf, type Detail, type P3, type Site, type Surf } from './_api.ts';

const LIME: Surf = { s: SURF.dressed, c: 0xd2c8b4 };
const DIM: Surf = { s: SURF.dressed, c: 0xb3a995 };
const RED: Surf = { s: SURF.plain, c: 0xb0121e };
const RED2: Surf = { s: SURF.plain, c: 0x7e0c16 };
const IRON: Surf = { s: SURF.metal, c: 0x26272a };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd890 };
const VOID: Surf = { s: SURF.plain, c: 0x1c1513 };
const SLAT: Surf = { s: SURF.plain, c: 0x4e3028 };
const GLASS: Surf = { s: SURF.glass, c: 0x3a424a };

const rise = (x: number, hw: number, R: number) => { const d = Math.abs(x) + (R - hw); return Math.sqrt(Math.max(0, R * R - d * d)); };
function over(s: number, sp: number, hw: number, R: number, n: number, r = 0): Q2[] {
  const c = R - hw, R2 = R + r, A = Math.acos(c / R2), out: Q2[] = [], h = Math.max(1, n >> 1);
  for (let i = 0; i <= h; i++) { const a = (A * i) / h; out.push([s + c - Math.cos(a) * R2, sp + Math.sin(a) * R2]); }
  for (let i = h - 1; i >= 0; i--) { const a = (A * i) / h; out.push([s - c + Math.cos(a) * R2, sp + Math.sin(a) * R2]); }
  return out;
}
const poly = (m: MeshBuf, e: Edge, p: Q2[], o: number, uv?: (q: Q2) => Q2) => {
  if (!uv) { m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz); return; }
  const i0 = m.nv;
  for (const q of [...p].reverse()) m.v(...at(e, q[0], q[1], o), e.nx, 0, e.nz, ...uv(q));
  for (let i = 1; i < p.length - 1; i++) m.tri(i0, i0 + i, i0 + i + 1);
};
const circle = (s: number, y: number, r: number, n: number): Q2[] => Array.from({ length: n + 1 }, (_, i): Q2 => { const a = Math.PI / 2 - (i / n) * Math.PI * 2; return [s + Math.cos(a) * r, y + Math.sin(a) * r]; });

function foil(s: number, y: number, r: number, per: number): Q2[] {
  const out: Q2[] = [], c = r * 0.5, R = r * 0.48, A = Math.PI - Math.asin((c * Math.SQRT1_2) / R);
  for (let j = 0; j < 4; j++) {
    const a = Math.PI / 2 - (j * Math.PI) / 2, cx = s + Math.cos(a) * c, cy = y + Math.sin(a) * c;
    for (let i = 0; i < per; i++) { const t = a + A - (2 * A * i) / per; out.push([cx + Math.cos(t) * R, cy + Math.sin(t) * R]); }
  }
  return out;
}
function fan(m: MeshBuf, e: Edge, c: Q2, p: Q2[], o: number) {
  const i0 = m.v(...at(e, c[0], c[1], o), e.nx, 0, e.nz, c[0], c[1]), n = p.length;
  for (const q of p) m.v(...at(e, q[0], q[1], o), e.nx, 0, e.nz, q[0], q[1]);
  for (let i = 0; i < n; i++) m.tri(i0, i0 + 1 + ((i + 1) % n), i0 + 1 + i);
}
const FLAT = NO.left | NO.right | NO.top | NO.bottom;

function front(k: MassSite) {
  const door = k.doors.find((o) => o.main), w = k.detail.walls.find((q) => q.e.nz > 0.9);
  if (!door || !w) return;
  const { m } = k, e = w.e, f = new Face(m, e), near = k.lod === 0 && k.fine, far = k.lod === 2;
  f.lite = !near;
  const s = door.s, y0 = door.ground + door.rise, n = far ? 4 : near ? 12 : 6;
  const hw = door.w / 2, R = hw * 1.35, dsp = y0 + 2.15, dtop = dsp + rise(0, hw, R);
  const W = 1.15, WR = W * 1.75, sill = y0 + 4.15, sp = sill + 2.9, top = sp + rise(0, W, WR), F = W + 0.32;
  const o = far ? 0.24 : 0.2;

  const leaf: Q2[] = [[s - hw, y0], ...over(s, dsp, hw, R, n), [s + hw, y0]];
  poly(m.paint(RED), e, leaf, o + 0.01);
  if (!far) {
    if (near) f.paint(RED2).front(s - 0.02, s + 0.02, y0, dtop, o + 0.02);
    if (near) for (const g of [-1, 1]) {
      for (const d of [0.3, 0.6]) f.paint({ s: SURF.plain, c: 0x9a0f1a }).front(s + g * d - 0.01, s + g * d + 0.01, y0, dsp + rise(d, hw, R) - 0.05, o + 0.02);
      f.o0 = o; f.paint(IRON).boss(s + g * 0.22, y0 + 1.1, [[0.08, 0], [0.07, 0.04], [0.04, 0.03]], 8); f.o0 = 0;
    }
  }

  const D = far ? 0.3 : 0.4, arch = over(s, dsp, hw, R, n);
  f.paint(LIME);
  const sk = near ? NO.bottom : NO.top | NO.bottom;
  f.slab(s - F, s - hw, y0 - 0.6, sill, D, sk); f.slab(s + hw, s + F, y0 - 0.6, sill, D, sk);
  for (let i = 0; i + 1 < arch.length; i++) {
    const [a, ya] = arch[i], [b, yb] = arch[i + 1];
    f.quad([a, ya, D], [b, yb, D], [b, sill, D], [a, sill, D], 0, 0, 1);
    if (near) f.quad([a, ya, o], [b, yb, o], [b, yb, D], [a, ya, D], yb - ya, a - b, 0, 0.6, 0.85);
  }
  if (!far) {
    const path: Q2[] = [[s - hw, y0], ...arch, [s + hw, y0]];
    f.o0 = D - 0.02;
    f.paint(LIME).sweep(path, near ? [[-0.02, -0.1], [0.06, 0.02], [0.14, 0.0], [0.22, 0.06], [0.32, 0.04], [0.4, 0.1], [0.46, 0.1], [0.46, 0]] : [[0, 0.08], [0.42, 0.08]], false);
    if (near) for (const g of [-1, 1]) f.paint(DIM).boss(s + g * 0.85, sill - 0.48, [[0.27, 0], [0.24, 0.05], [0.17, 0.03], [0.01, 0.08]], 12, 4);
    f.o0 = 0;
    for (const g of [-1, 1]) f.paint(LIME).slab(g < 0 ? s - F - 0.6 : s + F, g < 0 ? s - F : s + F + 0.6, y0 - 0.6, y0 + 0.9, 0.08, near ? NO.bottom | (g < 0 ? NO.right : NO.left) : FLAT);
  }

  const H = top - sill, shape: Q2[] = [[s - W, sill], ...over(s, sp, W, WR, n), [s + W, sill]];
  const src = k.detail.style.win, go = far ? 0.12 : 0.05;
  const id = k.kit.id('emec-tracery', { ...src, mode: MODE.punched, group: 1, w: 2 * W, h: H, sill: 0.3, floorH: H + 0.6, cols: 3, rows: 6, trimBits: 0, frame: 0x3a3a3c, glass: 0x3b4650, recess: 0.1, lift: 0, band: 0, uneven: 0, base: undefined });
  if (id) { m.paint(LIME, id, 2 * W + 0.6); poly(m, e, shape, go, ([a, b]) => [a - (s - W - 0.3), b - sill + 0.3]); }
  else poly(m.paint(GLASS), e, shape, go);
  f.paint(LIME);
  const wpath: Q2[] = [[s - W, sill], ...over(s, sp, W, WR, n), [s + W, sill]];
  if (far) { f.sweep(wpath, [[0, 0.2], [0.32, 0.2]], false); return; }
  f.run(s - F - 0.06, s + F + 0.06, [[0, sill - 0.22], [D + 0.08, sill - 0.22], [D + 0.08, sill - 0.1], [0, sill + 0.02]], near ? 3 : 0);
  f.sweep(wpath, near ? [[0, 0], [0, 0.1], [0.08, 0.16], [0.14, 0.14], [0.22, 0.2], [0.32, 0.2], [0.32, 0]] : [[0, 0], [0, 0.18], [0.32, 0.18]], false);
  const lw = (2 * W) / 3, t = near ? 0.06 : 0.07, bar = go + 0.08;
  for (const g of [-1, 1]) f.slab(s + (g * lw) / 2 - t, s + (g * lw) / 2 + t, sill, sp, bar, near ? NO.top | NO.bottom : FLAT, go);
  f.slab(s - W, s + W, sp - t, sp + t, bar, near ? NO.left | NO.right : FLAT, go);
  if (near) {
    f.o0 = go;
    const thin: Q2[] = [[0, 0], [0.03, 0.07], [0.1, 0.02]];
    for (let i = -1; i <= 1; i++) f.sweep(over(s + i * lw, sp - 0.62, lw / 2 - 0.12, (lw / 2 - 0.12) * 1.6, 6), thin, false);
    const web = over(s, sp, W, WR, n);
    f.paint(LIME, 0, 0.93);
    for (let i = 0; i < n / 2; i++) { const [a, ya] = web[i], [b, yb] = web[i + 1]; f.quad([a, ya, 0.02], [2 * s - a, ya, 0.02], [2 * s - b, yb, 0.02], [b, yb, 0.02], 0, 0, 1); }
    for (const [x, y, r] of [[-0.47, 0.5, 0.4], [0.47, 0.5, 0.4], [0, 1.17, 0.34]]) {
      const cx = s + x, cy = sp + y;
      fan(m.paint(GLASS), e, [cx, cy], foil(cx, cy, r, 7), go + 0.04);
      f.paint(LIME).sweep(circle(cx, cy, r, 12), [[0, 0.02], [0.04, 0.09], [0.1, 0.02]], false, true);
    }
    f.o0 = 0;
    for (let y = y0 + 1.2, i = 0; y < sp; y += 0.7, i++) for (const g of [-1, 1]) f.slab(g < 0 ? s - F - 0.18 : s + F, g < 0 ? s - F : s + F + 0.18, y, y + 0.35, 0.06, NO.top | (g < 0 ? NO.right : NO.left));
  } else f.front(s - 0.5, s + 0.5, sp + 0.85, sp + 0.95, bar);
  for (const g of [-1, 1]) {
    const x = s + g * (F + 0.42), y = y0 + 2.3;
    if (near) m.paint(LAMP).ebox(e, x - 0.1, x + 0.1, y, y + 0.42, 0.12, 0.32, 3); else f.paint(LAMP).front(x - 0.1, x + 0.1, y, y + 0.42, 0.32);
    if (near) {
      m.paint(IRON).ebox(e, x - 0.13, x + 0.13, y + 0.42, y + 0.52, 0.09, 0.35); m.ebox(e, x - 0.12, x + 0.12, y - 0.06, y, 0.1, 0.34);
      m.ebox(e, x - 0.03, x + 0.03, y + 0.2, y + 0.26, 0, 0.12, 3);
      const [cx, , cz] = at(e, x, 0, 0.22); m.cyl(cx, y + 0.52, cz, 0.13, 0.01, 0.2, 4, false);
    }
  }
  const g = k.detail.gables?.find((q) => q.end.e.nz > 0.9), apex = g?.end.top ?? k.model.base + 11.2;
  if (near) {
    m.paint(IRON).ebox(e, s - 0.03, s + 0.03, apex - 0.1, apex + 1.0, -0.1, -0.04, 1);
    m.ebox(e, s - 0.3, s + 0.3, apex + 0.65, apex + 0.71, -0.1, -0.04);
  } else {
    f.paint(IRON).front(s - 0.04, s + 0.04, apex - 0.1, apex + 1.0, -0.04);
    f.front(s - 0.3, s + 0.3, apex + 0.64, apex + 0.72, -0.04);
  }
}

function belfry(k: MassSite) {
  const { m } = k, near = k.lod === 0 && k.fine, far = k.lod === 2, brick = k.detail.style.wall, y0 = k.mass.y0, top = k.top;
  for (const w of k.detail.walls) {
    const e = w.e, f = new Face(m, e), L = e.len, c = L / 2;
    f.lite = !near;
    for (const g of [-1, 1]) {
      const s = c + g * 1.75, hw = 0.62, R = hw * 1.6, sill = y0 + 1.3, sp = sill + 2.3, n = far ? 2 : near ? 8 : 4, o = far ? 0.1 : 0.04;
      const head = over(s, sp, hw, R, n);
      poly(m.paint(VOID), e, [[s - hw, sill], ...head, [s + hw, sill]], o);
      if (far) continue;
      f.paint(SLAT);
      if (!near) f.front(s - hw, s + hw, sill + 0.45, sp + 0.3, o + 0.03, 0.85, 0.75);
      else for (let y = sill + 0.45; y < sp + 0.6; y += 0.24) {
        const dy = y + 0.14 - sp, x = dy <= 0 ? hw : Math.sqrt(Math.max(0, R * R - dy * dy)) - (R - hw);
        if (x < 0.1) break;
        f.quad([s - x, y, o + 0.1], [s + x, y, o + 0.1], [s + x, y + 0.18, o], [s - x, y + 0.18, o], 0, 0.5, 1, 1, 0.6);
      }
      f.paint({ c: shade(brick.c, 0.85), s: brick.s }).front(s - hw, s + hw, sill, sill + 0.4, o + 0.03);
      f.paint(LIME).slab(s - hw - 0.12, s + hw + 0.12, sill - 0.16, sill, 0.14, near ? NO.top : FLAT);
      f.sweep(over(s, sp, hw, R, n, 0.12), near ? [[0, 0], [0.05, 0.12], [0.16, 0.04]] : [[0, 0.1], [0.16, 0.1]], false);
      if (near) for (const d of [-1, 1]) f.slab(s + d * (hw + 0.2) - 0.12, s + d * (hw + 0.2) + 0.12, sp - 0.15, sp + 0.02, 0.14, NO.top);
    }
    f.paint(LIME);
    if (near) f.run(-0.14, L + 0.14, [[0, k.mass.y1 - 0.2], [0.14, k.mass.y1 - 0.08], [0.14, k.mass.y1 + 0.04], [0, k.mass.y1 + 0.12]], 0);
    else if (!far) f.run(-0.14, L + 0.14, [[0, k.mass.y1 - 0.2], [0.14, k.mass.y1 - 0.08], [0.14, k.mass.y1 + 0.08]], 0);
    const cnt = 5, gap = 0.6, mw = (L - gap * (cnt - 1)) / (cnt - 1), h = 0.85;
    for (let i = 0; i < cnt; i++) {
      const mid = (i * L) / (cnt - 1), a = Math.max(0, mid - mw / 2), b = Math.min(L, mid + mw / 2);
      if (far) { m.paint(brick).wall(e, a, b, top, top + h, a, top); continue; }
      const inset = Math.abs(e.nx) > 0.5 ? 0.4 : 0;
      const ends = inset ? (i === 0 ? NO.left : 0) | (i === cnt - 1 ? NO.right : 0) : 0;
      f.paint(brick).slab(Math.max(a, inset), Math.min(b, L - inset), top, top + h, 0, NO.top | NO.bottom | ends, -0.4);
      const c0 = Math.max(a - 0.03, inset ? 0.43 : -0.03), c1 = Math.min(b + 0.03, L - (inset ? 0.43 : -0.03));
      f.paint(LIME).slab(c0, c1, top + h, top + h + 0.12, 0.03, near ? ends : ends | NO.bottom | NO.top, -0.43);
      if (near) {
        f.quad([c0, top + h, -0.43], [c1, top + h, -0.43], [c1, top + h + 0.12, -0.43], [c0, top + h + 0.12, -0.43], 0, 0, -1);
        if (i < cnt - 1) f.slab(b, b + gap, top, top + 0.1, 0.03, NO.left | NO.right | NO.bottom, -0.4);
      }
    }
  }
  m.style = 0;
}

const quoined = new WeakMap<Detail, Set<object>>();

function quoins(k: MassSite) {
  const on = quoined.get(k.detail);
  if (!on || k.lod || !k.fine) return;
  const q = k.mass, main = k.detail.style, ws = k.detail.walls.filter((w) => w.ring === 0), u0 = Math.max(q.y0 + (main.ground?.h ?? 0), q.y0 + main.plinthH);
  const f = new Face(k.m, ws[0].e);
  f.paint(main.trim);
  ws.forEach((w, i) => {
    const nx = ws[(i + 1) % ws.length];
    if ((!on.has(w.style) && !on.has(nx.style)) || !isConvex(w.e, nx.e) || w.e.len < 4 || nx.e.len < 4 || w.runs[w.runs.length - 1].hide > q.y0) return;
    const L = w.e.len;
    f.on(k.m, w.e);
    for (let y = u0, j = 0; y < q.y1 - 1; y += 0.45, j++) f.slab(L - (j % 2 ? 0.4 : 0.7), L + 0.05, y, y + 0.4, 0.05, y > k.model.base + 2 ? NO.top : 0);
    f.on(k.m, nx.e);
    for (let y = u0, j = 0; y < q.y1 - 1; y += 0.45, j++) f.slab(0, j % 2 ? 0.7 : 0.4, y, y + 0.4, 0.05, NO.left | (y > k.model.base + 2 ? NO.top : 0));
  });
}

const arrays = new WeakMap<Detail, [number, number, number][]>();
const SOLAR: Surf = { c: 0x414752, s: SURF.solar }, RACK: Surf = { c: 0x9da1a5, s: SURF.metal };

function solar(k: MassSite) {
  const runs = arrays.get(k.detail);
  if (!runs || k.lod > 1) return;
  const { m } = k, R = k.detail.roof, o = R.box, y = R.skirt === 'all' ? R.flatY : k.mass.y1;
  for (const [a0, a1, b] of runs) {
    const P = (a: number, j: number, h: number): P3 => { const [x, z] = obbPoint(o, a, b + j); return [x, y + h, z]; };
    const q = [P(a0, -0.9, 0.9), P(a1, -0.9, 0.9), P(a1, 0.9, 0.3), P(a0, 0.9, 0.3)];
    m.paint(SOLAR).faceTo(q, 0, 1, 0);
    if (k.lod) continue;
    const low = (p: P3): P3 => [p[0], p[1] - 0.05, p[2]], [cx, cz] = obbPoint(o, (a0 + a1) / 2, b);
    m.paint(RACK);
    for (let i = 0; i < 4; i++) { const A = q[i], B = q[(i + 1) & 3]; m.faceTo([A, B, low(B), low(A)], (A[0] + B[0]) / 2 - cx, 0, (A[2] + B[2]) / 2 - cz); }
    for (let a = a0 + 2; a < a1 - 0.5; a += 2) m.faceTo([P(a - 0.015, -0.9, 0.912), P(a + 0.015, -0.9, 0.912), P(a + 0.015, 0.9, 0.312), P(a - 0.015, 0.9, 0.312)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/284332673',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.detail ?? []) {
      const el = d.elements;
      if (el?.length && el.every((x) => x.kind === 'solar' && x.at)) {
        const at0 = el.map((x) => obbLocal(d.roof.box, x.at!)).sort((p, q) => Math.round(p[1] * 10) - Math.round(q[1] * 10) || p[0] - q[0]), runs: [number, number, number][] = [];
        for (const [a, b] of at0) { const r = runs[runs.length - 1]; if (r && Math.abs(r[2] - b) < 0.05 && a - 2 - r[1] < 0.5) r[1] = a + 2; else runs.push([a - 2, a + 2, b]); }
        arrays.set(d, runs); d.elements = [];
      }
      const on = new Set<object>();
      for (const st of [d.style, ...d.ids.keys(), ...d.walls.map((w) => w.style)]) if (st.feat.has('quoins')) on.add(st);
      if (!on.size) continue;
      for (const st of on as Set<typeof d.style>) { st.feat = new Set(st.feat); st.feat.delete('quoins'); }
      quoined.set(d, on);
    }
  },
  draw(k) {
    quoins(k); solar(k);
    if (k.mass.part === 11) front(k);
    else if (k.mass.part === 15) belfry(k);
  },
} satisfies Site;
