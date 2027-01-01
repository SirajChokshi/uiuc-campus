import { MODE, SURF, at, type City, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Win } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xefeee8 };
const DARK: Surf = { s: SURF.plain, c: 0x3c4248 };
const PAD = 0.3;
type Q = [number, number];
interface Light { id: number; w: number; h: number }

const lights = new WeakMap<Model, { arch: Light; side: Light }>();

function light(city: City, src: Win, w: number, h: number, o: Partial<Win>): Light {
  const win: Win = { ...src, deep: undefined, splay: undefined, slab: undefined, group: 1, band: 0, lift: 0, uneven: 0, fit: 0, trimBits: 0, recess: 0.08, ...o, w, h, sill: PAD, floorH: h + 2 * PAD, base: undefined };
  return { id: city.addStyle(win), w, h };
}

function glaze(k: MassSite, e: Edge, L: Light, s0: number, y0: number, d: number, outline: Q[], wall: Surf) {
  const m = k.m.paint(wall, L.id, L.w), i0 = m.nv;
  for (const [s, y] of outline) m.v(...at(e, s, y, d), e.nx, 0, e.nz, s - s0, y - y0 + PAD);
  for (let i = 1; i < outline.length - 1; i++) m.tri(i0, i0 + i, i0 + i + 1);
}

const flat = (k: MassSite, e: Edge, pts: Q[], d: number) => k.m.faceTo(pts.map(([s, y]) => at(e, s, y, d)), e.nx, 0, e.nz);

function strip(k: MassSite, e: Edge, inner: Q[], outer: Q[], d: number, t: number) {
  const m = k.m, P = (q: Q, o: number): P3 => at(e, q[0], q[1], o);
  for (let i = 0; i < inner.length - 1; i++) {
    const a = inner[i], b = inner[i + 1], c = outer[i + 1], f = outer[i];
    m.faceTo([P(a, d + t), P(b, d + t), P(c, d + t), P(f, d + t)], e.nx, 0, e.nz);
    if (k.lod) continue;
    const ds = a[0] - f[0], dy = a[1] - f[1];
    m.faceTo([P(a, d), P(b, d), P(b, d + t), P(a, d + t)], e.tx * ds, dy, e.tz * ds);
    m.faceTo([P(f, d), P(c, d), P(c, d + t), P(f, d + t)], -e.tx * ds, -dy, -e.tz * ds);
  }
}

function rake(k: MassSite, e: Edge, a: Q, b: Q, d0: number, d1: number, th: number) {
  const m = k.m, P = (q: Q, o: number, dy = 0): P3 => at(e, q[0], q[1] + dy, o);
  m.faceTo([P(a, d1), P(b, d1), P(b, d1, -th), P(a, d1, -th)], e.nx, 0, e.nz);
  if (k.lod < 2) m.faceTo([P(a, d0, -th), P(b, d0, -th), P(b, d1, -th), P(a, d1, -th)], 0, -1, 0);
}

function garage(k: MassSite) {
  const w = k.detail.walls.find((x) => x.e.nz > 0.9);
  if (!w) return;
  const { m, lod } = k, e = w.e, L = e.len, st = k.detail.style, y0 = k.mass.y0, eave = k.mass.y1;
  const P = (s: number, y: number, d: number): P3 => at(e, s, y, d);
  const shake: Surf = k.detail.roof.walls.find((x) => x.e.nz > 0.9)?.surf ?? st.wall;
  const head = Math.max(y0 + 2.2, ...k.doors.map((o) => o.ground + o.h));

  const lo = head + 0.2, hi = lo + 0.75, out = 1.0, a = -0.2, b = L + 0.2;
  m.paint(st.roof).faceTo([P(a, lo + 0.14, out), P(b, lo + 0.14, out), P(b - 0.35, hi, 0), P(a + 0.35, hi, 0)], 0, 1, 0);
  for (const [s, f] of [[a, 1], [b, -1]]) m.faceTo([P(s, lo + 0.14, out), P(s, lo + 0.14, 0), P(s + f * 0.35, hi, 0)], 0, 1, 0);
  m.paint(WHITE).ebox(e, a, b, lo, lo + 0.14, 0, out, 2);

  const g0 = 2.25, g1 = L - 0.2, mid = (g0 + g1) / 2, half = (g1 - g0) / 2, rise = half * 1.02, d = 0.45, foot = hi - 0.3;
  const pitch = rise / half, ov = 0.28, fr = d + 0.32;
  m.paint(shake);
  flat(k, e, [[g0, foot], [g1, foot], [g1, eave], [mid, eave + rise], [g0, eave]], d);
  for (const [s, f] of [[g0, -1], [g1, 1]]) m.faceTo([P(s, foot, 0), P(s, foot, d), P(s, eave, d), P(s, eave, 0)], e.tx * f, 0, e.tz * f);
  const l: Q = [g0 - ov, eave - ov * pitch + 0.12], r: Q = [g1 + ov, eave - ov * pitch + 0.12], t: Q = [mid, eave + rise + 0.12];
  const mp = (k.detail.roof.top - eave) / (L / 2), sx = Math.min(mid, Math.max(l[0], (mp * L + eave - t[1] + pitch * mid) / (mp + pitch)));
  const x: Q = [sx, t[1] - (mid - sx) * pitch - 0.02];
  m.paint(st.roof);
  m.faceTo([P(l[0], l[1], fr), P(t[0], t[1], fr), P(t[0], t[1], 0), P(l[0], l[1], 0)], 0, 1, 0);
  m.faceTo([P(t[0], t[1], 0), P(t[0], t[1], -2), P(x[0], x[1], -2), P(x[0], x[1], 0)], 0, 1, 0);
  m.faceTo([P(r[0], r[1], fr), P(t[0], t[1], fr), P(t[0], t[1], -2), P(r[0], r[1], -2)], 0, 1, 0);
  m.paint(WHITE);
  rake(k, e, l, t, 0, fr, 0.24); rake(k, e, t, r, -0.4, fr, 0.24);
  if (lod < 2) {
    for (const [s, f] of [[g0, 1], [g1, -1], [0, 1]] as Q[]) {
      const dd = s === 0 ? 0 : d, p = Math.min(s - f * 0.3, s + f * 0.6), q = Math.max(s - f * 0.3, s + f * 0.6);
      m.paint(WHITE).ebox(e, p, q, eave - 0.32, eave - 0.1, dd - 0.3, dd + 0.36, 2);
      m.paint(st.roof).faceTo([P(p - 0.05, eave - 0.1, dd + 0.4), P(q + 0.05, eave - 0.1, dd + 0.4), P(q + 0.05, eave + 0.12, dd - 0.1), P(p - 0.05, eave + 0.12, dd - 0.1)], 0, 1, 0);
    }
  }
  if (lod === 0) {
    m.paint(WHITE);
    for (const s of [g0, g1 - 0.16]) m.ebox(e, s, s + 0.16, hi - 0.2, eave - 0.32, d, d + 0.04, 3);
    m.relief(e, 0, 0.16, hi - 0.2, eave - 0.32, 0.04);
  }

  const A = lights.get(k.model)?.arch;
  if (!A) return;
  const R = A.w / 2, sill = hi + 0.75, spring = sill + A.h - R, n = lod ? 6 : 12;
  const arc = (rr: number): Q[] => Array.from({ length: n + 1 }, (_, i) => { const u = (Math.PI * i) / n; return [mid + Math.cos(u) * rr, spring + Math.sin(u) * rr] as Q; });
  const inner: Q[] = [[mid - R, sill], [mid + R, sill], ...arc(R)];
  glaze(k, e, A, mid - R, sill, d + 0.02, inner, shake);
  const c = 0.17;
  m.paint(WHITE);
  strip(k, e, [[mid + R, sill], ...arc(R), [mid - R, sill]], [[mid + R + c, sill], ...arc(R + c), [mid - R - c, sill]], d, 0.1);
  if (lod < 2) m.ebox(e, mid - R - c - 0.05, mid + R + c + 0.05, sill - 0.14, sill, d, d + 0.16);
  if (lod === 0) {
    const bar = (p: Q, q: Q, wd: number) => {
      const ds = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(ds, dy), ns = (-dy / len) * wd, ny = (ds / len) * wd;
      flat(k, e, [[p[0] + ns, p[1] + ny], [q[0] + ns, q[1] + ny], [q[0] - ns, q[1] - ny], [p[0] - ns, p[1] - ny]], d + 0.05);
    };
    bar([mid - R, spring], [mid + R, spring], 0.05);
    bar([mid, sill], [mid, spring], 0.05);
    for (const f of [-0.5, 0.5]) bar([mid + f * R, sill], [mid + f * R, spring], 0.018);
    for (let i = 1; i < 3; i++) { const y = sill + ((spring - sill) * i) / 3; bar([mid - R, y], [mid + R, y], 0.018); }
    for (let i = 1; i < 4; i++) { const u = (Math.PI * i) / 4; bar([mid + Math.cos(u) * R * 0.45, spring + Math.sin(u) * R * 0.45], [mid + Math.cos(u) * R, spring + Math.sin(u) * R], 0.02); }
    strip(k, e, arc(R * 0.43), arc(R * 0.48), d, 0.05);
  }
}

function entry(k: MassSite) {
  const o = k.doors.find((x) => x.main), S = lights.get(k.model)?.side;
  if (!o || !S || k.lod === 2) return;
  const { m } = k, e = o.wall.e, y = o.ground + o.rise, top = y + o.h, half = o.w / 2;
  m.paint(DARK).relief(e, o.s - half - 0.1, o.s + half + 0.1, y, top + 0.1, 0.16);
  const a = o.s - 0.46, b = o.s + 0.46;
  m.paint({ s: SURF.door, c: 0xd9d6cf });
  m.q(m.v(...at(e, a, y, 0.17), e.nx, 0, e.nz, 0, 0), m.v(...at(e, b, y, 0.17), e.nx, 0, e.nz, 1, 0), m.v(...at(e, b, top - 0.05, 0.17), e.nx, 0, e.nz, 1, 1), m.v(...at(e, a, top - 0.05, 0.17), e.nx, 0, e.nz, 0, 1));
  for (const p of [a - 0.08 - S.w, b + 0.08]) {
    const yb = top - 0.05 - S.h;
    glaze(k, e, S, p, yb, 0.17, [[p, yb], [p + S.w, yb], [p + S.w, yb + S.h], [p, yb + S.h]], DARK);
  }
  if (k.lod === 0) m.paint({ s: SURF.metal, c: 0x2a2a2a }).ebox(e, b - 0.14, b - 0.08, y + 0.95, y + 1.12, 0.17, 0.22);
}

export default {
  id: 'osm:way/1563933527',
  keepCorrections: true,
  arrange(city, model) {
    const src = model.detail![0].style.win;
    lights.set(model, {
      arch: light(city, src, 1.9, 2.4, { mode: MODE.punched, cols: 1, rows: 1, frameW: 0.03, barred: true, seed: src.seed + 41 }),
      side: light(city, src, 0.2, 1.7, { mode: MODE.punched, cols: 1, rows: 1, frame: DARK.c, frameW: 0.03, barred: true }),
    });
  },
  draw(k) {
    if (k.mass.part === 1) garage(k);
    else if (k.mass.part === 0) entry(k);
  },
} satisfies Site;
