import { MODE, SURF, at, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe9 };
const RED: Surf = { s: SURF.shingle, c: 0x94604f };
const CAP: Surf = { s: SURF.stone, c: 0xcfc6b2 };
const STEP: Surf = { s: SURF.brick2, c: 0xb0886e };
const FAN: Surf = { s: SURF.glass, c: 0x56646a };

const H = 1.25;

const q = (k: MassSite, p: P3[], d: P3) => k.m.faceTo(p, d[0], d[1], d[2]);
const out = (e: Edge, f = 1): P3 => [e.nx * f, 0, e.nz * f];
const along = (e: Edge, f = 1): P3 => [e.tx * f, 0, e.tz * f];
const front = (k: MassSite, e: Edge, pts: [number, number][], o: number, f = 1) => q(k, pts.map(([s, y]) => at(e, s, y, o)), out(e, f));

const seg = (x: number, hw: number, r: number) => { const R = (hw * hw + r * r) / (2 * r); return r - R + Math.sqrt(Math.max(0, R * R - x * x)); };

function glass(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols: number, rows: number) {
  const w = Math.round((s1 - s0) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20, base = k.detail.style.win;
  const win: Win = { ...base, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols, rows, trim: WHITE.c, trimBits: 0, frame: WHITE.c, frameW: 0.07, band: 0, group: 1, lift: 0.9, barred: true };
  const id = k.kit.id(`colvin${w}|${h}|${cols}|${rows}`, win);
  k.m.paint(WHITE, id, s1 - s0).wall(e, s0, s1, y0, y1, 0, 0, o);
}

function vault(k: MassSite, e: Edge, c: number, hw: number, y: number, r: number, t: number, o0: number, o1: number, n: number) {
  const m = k.m, Y = (i: number) => y + seg(-hw + (2 * hw * i) / n, hw, r), S = (i: number) => c - hw + (2 * hw * i) / n;
  for (let i = 0; i < n; i++) {
    const a = S(i), b = S(i + 1), ya = Y(i), yb = Y(i + 1);
    m.paint(RED); q(k, [at(e, a, ya + t, o0), at(e, b, yb + t, o0), at(e, b, yb + t, o1), at(e, a, ya + t, o1)], [0, 1, 0]);
    m.paint(WHITE);
    front(k, e, [[a, ya], [b, yb], [b, yb + t], [a, ya + t]], o1);
    if (k.lod < 2 && o1 > 0) q(k, [at(e, a, ya, o0), at(e, b, yb, o0), at(e, b, yb, o1), at(e, a, ya, o1)], [0, -1, 0]);
  }
}

function crown(k: MassSite, e: Edge, c: number, hw: number, wing: number, y: number, r: number, t: number, o0: number, o1: number, n: number) {
  const m = k.m;
  for (const s of [-1, 1]) {
    const a = Math.min(c + s * hw, c + s * (hw + wing)), b = a + wing;
    if (k.lod === 2) { m.paint(WHITE); front(k, e, [[a, y], [b, y], [b, y + t], [a, y + t]], o1); continue; }
    m.paint(WHITE).ebox(e, a, b, y, y + t + 0.04, o0, o1, k.lod ? 1 : 0);
    if (!k.lod) m.paint(RED).ebox(e, a - 0.05, b + 0.05, y + t + 0.04, y + t + 0.11, o0, o1 + 0.05, 1);
  }
  vault(k, e, c, hw + 0.06, y + 0.04, r, t, o0, o1, n);
}

function porch(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const { m, lod } = k, e = o.wall.e, c = o.s, f = o.ground + o.rise, D = 1.9, y = f + 2.5, n = lod === 0 ? 12 : lod === 1 ? 5 : 3;
  m.paint(STEP);
  m.ebox(e, c - 1.6, c + 1.6, o.ground - 1, f + 0.02, 0, D + 0.25, 1);
  const t = Math.max(1, Math.round(o.rise / 0.17));
  for (let i = 1; i < t && lod < 2; i++) m.ebox(e, c - 1.3, c + 1.3, o.ground - 1, f - (i * o.rise) / t, D + 0.25 + (i - 1) * 0.32, D + 0.25 + i * 0.32, 1);
  m.paint(WHITE);
  for (const s of [-1, 1]) for (const d of lod ? [D] : [D, 0.3]) {
    const x = c + s * H, [px, , pz] = at(e, x, f, d);
    if (!lod) m.cyl(px, f, pz, 0.14, 0.115, y - f, 12, false); else m.ebox(e, x - 0.13, x + 0.13, f, y, d - 0.13, d + 0.13, 3);
    if (!lod) { m.ebox(e, x - 0.19, x + 0.19, f, f + 0.2, d - 0.19, d + 0.19, 1); m.ebox(e, x - 0.19, x + 0.19, y - 0.12, y, d - 0.19, d + 0.19); }
  }
  crown(k, e, c, H - 0.25, 0.65, y, 0.55, 0.22, 0, D + 0.25, n);
  if (lod === 2) return;
  const hw = o.w / 2, W = hw + 0.14, top = f + o.h + 0.04, rise = 0.45;
  const arc = (w: number, r: number, y0: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const a = (Math.PI * i) / n; return [c + Math.cos(a) * w, y0 + Math.sin(a) * r]; });
  m.paint(WHITE);
  const outer = arc(W, rise, top), inner = arc(hw - 0.02, rise - 0.14, top + 0.06);
  front(k, e, outer, 0.16);
  const bar = (a: number, b: number, p: number, r: number, d: number) => (lod ? m.wall(e, a, b, p, r, 0, 0, d) : m.relief(e, a, b, p, r, d));
  bar(c - W, c + W, top - 0.04, top + 0.06, 0.17);
  for (const s of [-1, 1]) { const a = Math.min(c + s * hw, c + s * W); bar(a, a + 0.14, f, top, 0.16); }
  m.paint(FAN);
  front(k, e, inner, 0.17);
  if (!lod) {
    m.paint(WHITE);
    for (let i = 0; i < n; i++) q(k, [at(e, outer[i][0], outer[i][1], 0), at(e, outer[i + 1][0], outer[i + 1][1], 0), at(e, outer[i + 1][0], outer[i + 1][1], 0.16), at(e, outer[i][0], outer[i][1], 0.16)], [0, 1, 0]);
    for (const i of [3, 6, 9]) {
      const [s1, y1] = inner[i], s0 = c + (s1 - c) * 0.5;
      front(k, e, [[s0 - 0.02, top + 0.06], [s0 + 0.02, top + 0.06], [s1 + 0.02, y1], [s1 - 0.02, y1]], 0.18);
    }
  }
}

function porchCol(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const e = o.wall.e, c = o.s, f = o.ground + o.rise, D = 2.15;
  q(k, [at(e, c - 1.6, f, 0), at(e, c + 1.6, f, 0), at(e, c + 1.6, f, D), at(e, c - 1.6, f, D)], [0, 1, 0]);
  q(k, [at(e, c - 1.3, f, D), at(e, c + 1.3, f, D), at(e, c + 1.3, o.ground - 0.05, D + 1.3), at(e, c - 1.3, o.ground - 0.05, D + 1.3)], [0, 1, 0]);
  for (const s of [-1, 1]) k.m.ebox(e, c + s * H - 0.14, c + s * H + 0.14, f, f + 2.7, 1.76, 2.04);
}

function dormer(k: MassSite, e: Edge) {
  const { m, lod, detail } = k, R = detail.roof, pitch = (R.top - R.eave) / 5.45;
  const c = e.len / 2, hw = 1.25, aw = 0.7, o = -0.7, y0 = R.eave + 0.7 * pitch - 0.1, y1 = y0 + 1.15, r = 0.42, back = -(0.7 + 1.9 / pitch), n = lod === 0 ? 8 : lod === 1 ? 4 : 2;
  m.paint(WHITE);
  const pts: [number, number][] = [[c - aw - 0.06, y1 - 0.05], [c + aw + 0.06, y1 - 0.05]];
  for (let i = 0; i <= n; i++) { const x = aw + 0.06 - ((2 * aw + 0.12) * i) / n; pts.push([c + x, y1 + 0.06 + seg(x, aw + 0.06, r)]); }
  front(k, e, pts, o);
  m.wall(e, c - hw, c + hw, y0, y1, 0, 0, o);
  for (const s of [-1, 1]) q(k, [at(e, c + s * hw, y0, o), at(e, c + s * hw, y1, o), at(e, c + s * hw, y1, back), at(e, c + s * hw, y0, back)], along(e, s));
  crown(k, e, c, aw, hw - aw + 0.12, y1, r, 0.14, back - 0.3, o + 0.15, n);
  if (lod === 2) return;
  const g = 0.5, g0 = y0 + 0.22, g1 = y1 + 0.3;
  glass(k, e, c - g, c + g, g0, g1, o + 0.02, 3, 4);
  m.paint(WHITE);
  const N = lod ? 1 : 3;
  for (const s of [-1, 1]) for (let i = 0; i < N; i++) {
    const a = g * (1 - i / N), b = g * (1 - (i + 1) / N);
    front(k, e, [[c + s * a, g1 - 0.3 + seg(a, g, 0.3)], [c + s * b, g1 - 0.3 + seg(b, g, 0.3)], [c + s * b, g1 + 0.01], [c + s * a, g1 + 0.01]], o + 0.04);
  }
  if (!lod) for (const s of [-1, 1]) m.ebox(e, c + s * (hw - 0.1) - 0.1, c + s * (hw - 0.1) + 0.1, y0, y1, o, o + 0.08, 3);
}

function terrace(k: MassSite) {
  const { m, mass, lod } = k, y = mass.y1, wall = k.detail.style.wall;
  for (const w of k.detail.walls) for (const r of w.runs) {
    if (r.hide > y) continue;
    if (lod === 2) { m.paint(wall).wall(w.e, r.s0, r.s1, y, y + 0.3, 0, 0); continue; }
    m.paint(wall).ebox(w.e, r.s0, r.s1, y, y + 0.2, -0.3, 0, 3);
    m.paint(CAP).ebox(w.e, r.s0 - 0.04, r.s1 + 0.04, y + 0.2, y + 0.3, -0.34, 0.04, lod ? 1 : 0);
    for (const s of [r.s0 + 0.25, r.s1 - 0.25]) {
      m.paint(wall).ebox(w.e, s - 0.27, s + 0.27, y - 0.8, y + 0.42, -0.45, 0.06, 3);
      m.paint(CAP).ebox(w.e, s - 0.31, s + 0.31, y + 0.42, y + 0.52, -0.49, 0.1, 1);
    }
  }
}

function terraceSteps(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx > 0.9);
  if (!w || k.lod) return;
  const { m, mass } = k, e = w.e, c = e.len / 2, y = mass.y1, [x, , z] = at(e, c, 0, 1), g = k.groundY(x, z), n = 3;
  for (let i = 0; i < n; i++) {
    const top = y - ((y - g) * (i + 1)) / (n + 1);
    m.paint(k.detail.style.wall).ebox(e, c - 0.8, c + 0.8, g - 0.6, top, i * 0.32, (i + 1) * 0.32, 1);
    if (!k.lod) m.paint(CAP).ebox(e, c - 0.82, c + 0.82, top - 0.05, top + 0.01, i * 0.32, (i + 1) * 0.32 + 0.03, 1);
  }
}

function pave(k: MassSite, line: XZ[], hw: number, surf: Surf, over = 0) {
  if (k.lod === 2) return;
  const lift = (k.lod ? 0.11 : 0.07) + over, sub = k.lod ? 1 : 4, pts: XZ[] = [];
  const L = (i: number) => line[Math.max(0, Math.min(line.length - 1, i))];
  for (let i = 0; i < line.length - 1; i++) for (let j = 0; j < sub; j++) {
    const t = j / sub, [a, b, c, d] = [L(i - 1), L(i), L(i + 1), L(i + 2)];
    const f = (q: number) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
    pts.push([f(0), f(1)]);
  }
  pts.push(line[line.length - 1]);
  const G = (x: number, z0: number, dy = lift): P3 => { const z = Math.min(z0, 745.75); return [x, k.groundY(x, z) + dy, z]; };
  const rows = pts.map(([x, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    return { nx, nz, l: G(x - nx * hw, z - nz * hw), r: G(x + nx * hw, z + nz * hw) };
  });
  const low = (p: P3): P3 => [p[0], p[1] - 0.4, p[2]];
  k.m.paint(surf);
  for (let i = 0; i < rows.length - 1; i++) {
    const A = rows[i], B = rows[i + 1];
    q(k, [A.l, A.r, B.r, B.l], [0, 1, 0]);
    if (k.lod) continue;
    q(k, [low(A.l), low(B.l), B.l, A.l], [-A.nx, 0, -A.nz]);
    q(k, [low(A.r), low(B.r), B.r, A.r], [A.nx, 0, A.nz]);
  }
}

const WALK: Surf = { s: SURF.concrete, c: 0xb0aca3 };

export default {
  id: 'osm:way/406509757',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((d) => d.main);
    if (o) model.terraces = [...(model.terraces ?? []), { at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 1.6, hd: 1 }];
  },
  draw(k) {
    if (k.mass.part === 3) { terrace(k); terraceSteps(k); }
    if (k.mass.part === 2) pave(k, [[1033.4, 717.4], [1033.2, 720.5], [1031.6, 723.5], [1031.25, 725.5]], 1.7, { s: SURF.concrete, c: 0x6e6e6c });
    if (k.mass.part !== 0) return;
    porch(k);
    pave(k, [[1039.9, 727.0], [1040.1, 728.5], [1042.6, 731.4], [1046.8, 736.2], [1051.0, 740.0], [1054.2, 743.0], [1056.4, 746.3]], 0.65, WALK, 0.01);
    pave(k, [[1040.4, 728.5], [1036.6, 728.5], [1032.8, 728.8]], 0.6, WALK);
    for (const w of k.detail.walls) if (Math.abs(w.e.nz) > 0.9 && (k.lod < 2 || w.e.nz > 0)) dormer(k, w.e);
  },
  collide(k) { if (k.mass.part === 0) porchCol(k); },
} satisfies Site;
