
import { MODE, SURF, at, edgeAB, pt2, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';

const plain = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WHITE = plain(0xecebe5), SOFFIT = plain(0xd6d5cf), IRON = plain(0x2e3033), CONC = plain(0xb3afa6, SURF.concrete);
const DECK = plain(0x74777a, SURF.wood), GLASS = plain(0x46525a, SURF.glass), VOID = plain(0x4a4742);

const both = (k: MassSite, e: Edge, q: P3[]) => { k.m.faceTo(q, e.nx, 0, e.nz); k.m.faceTo(q, -e.nx, 0, -e.nz); };

const picket = (k: MassSite, e: Edge, s: number, w: number, y0: number, y1: number, d = 1) => k.m.faceTo([at(e, s - w, y0), at(e, s + w, y0), at(e, s + w, y1), at(e, s - w, y1)], e.nx * d, 0, e.nz * d);

const ground = (k: MassSite, [x, z]: XZ) => k.groundY(x, z);

function ownSteps(model: Model, o: Door) {
  const e = o.wall.e;
  model.terraces = [...(model.terraces ?? []), { at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 0.5, hd: 0.5 }];
}

function post(k: MassSite, e: Edge, s: number, o: number, w: number, y0: number, y1: number, open = 1) {
  const [x, z] = pt2(e, s, o);
  k.m.box(x, y0, z, w, y1 - y0, w, e.tx, e.tz, open);
}

function win(k: MassSite, e: Edge, W: Win, c: number, w: number, y0: number, y1: number, n = 1, grid = 0) {
  const m = k.m, gap = 0.14, all = n * w + (n - 1) * gap, a = c - all / 2, b = c + all / 2, t = 0.12;
  if (k.lod === 2) { m.paint(GLASS).wall(e, a, b, y0, y1, 0, 0, 0.05); return; }
  m.paint(WHITE);
  if (k.lod) m.wall(e, a - t, b + t, y0 - t, y1 + 0.18, 0, 0, 0.02);
  else {
    m.relief(e, a - t, a, y0, y1, 0.06); m.relief(e, b, b + t, y0, y1, 0.06);
    for (let i = 1; i < n; i++) m.relief(e, a + i * (w + gap) - gap, a + i * (w + gap), y0, y1, 0.06);
    m.relief(e, a - t, b + t, y1, y1 + 0.15, 0.06);
    m.relief(e, a - t - 0.04, b + t + 0.04, y1 + 0.15, y1 + 0.21, 0.1);
    m.relief(e, a - t - 0.04, b + t + 0.04, y0 - 0.07, y0, 0.1);
    m.relief(e, a - t, b + t, y0 - 0.18, y0 - 0.07, 0.04, true);
  }
  for (let i = 0; i < n; i++) {
    const p = a + i * (w + gap), q = p + w, mid = (y0 + y1) / 2;
    k.pane(e, p, q, y0, y1, 0.035, W, MODE.punched, WHITE);
    if (k.lod) continue;
    m.paint(WHITE).wall(e, p, q, mid - 0.03, mid + 0.03, 0, 0, 0.05);
    if (grid && k.close) {
      for (let j = 1; j < grid; j++) m.wall(e, p + (w * j) / grid - 0.015, p + (w * j) / grid + 0.015, y0, y1, 0, 0, 0.048);
      for (const f of [0.25, 0.75]) m.wall(e, p, q, y0 + (y1 - y0) * f - 0.015, y0 + (y1 - y0) * f + 0.015, 0, 0, 0.048);
    }
  }
}

function rail(k: MassSite, solid: boolean, a: XZ, ya: number, b: XZ, yb: number, h = 0.9) {
  const e = edgeAB(a, b), m = k.m;
  const band = (lo: number, hi: number): P3[] => [[a[0], ya + lo, a[1]], [b[0], yb + lo, b[1]], [b[0], yb + hi, b[1]], [a[0], ya + hi, a[1]]];
  if (solid) { both(k, e, band(0, h)); return; }
  if (k.lod === 2) return;
  m.paint(WHITE);
  if (k.lod) { both(k, e, band(h - 0.1, h)); both(k, e, band(0.1, 0.18)); return; }
  both(k, e, band(h - 0.07, h)); both(k, e, band(0.1, 0.16));
  const off = (p: XZ, y: number, d: number): P3 => [p[0] + e.nx * d, y, p[1] + e.nz * d];
  m.faceTo([off(a, ya + h, -0.05), off(b, yb + h, -0.05), off(b, yb + h, 0.05), off(a, ya + h, 0.05)], 0, 1, 0);
  const n = Math.max(1, Math.round(e.len / (k.close ? 0.17 : 0.5)));
  for (let i = 1; i < n; i++) {
    const s = (e.len * i) / n, y = ya + ((yb - ya) * i) / n;
    picket(k, e, s, 0.025, y + 0.16, y + h - 0.07);
    if (i % 2) picket(k, e, s, 0.03, y + 0.16, y + h - 0.07, -1);
  }
}

function skirt(k: MassSite, a: XZ, b: XZ, g: number, y: number) {
  const e = edgeAB(a, b), m = k.m, hi = y - 0.3;
  if (k.lod === 2) { m.paint(plain(0xbdbcb6)).wall(e, 0, e.len, g - 0.6, y, 0, 0, 0); return; }
  m.paint(WHITE).wall(e, 0, e.len, hi, y, 0, 0, 0);
  m.paint(k.lod || !k.close ? plain(0xa9a8a2) : VOID).wall(e, 0, e.len, g - 0.6, hi, 0, 0, -0.03);
  if (k.lod || !k.close) return;
  const lo = g, H = hi - lo;
  m.paint(WHITE);
  for (let s = -H; s < e.len; s += 0.24) for (const d of [1, -1]) {
    const s0 = Math.max(0, s), s1 = Math.min(e.len, s + H);
    if (s1 - s0 < 0.05) continue;
    const Y = (v: number) => (d > 0 ? lo + v - s : hi - (v - s));
    m.faceTo([at(e, s0, Y(s0) - 0.045, -0.01), at(e, s1, Y(s1) - 0.045, -0.01), at(e, s1, Y(s1) + 0.045, -0.01), at(e, s0, Y(s0) + 0.045, -0.01)], e.nx, 0, e.nz);
  }
}

function deck(k: MassSite, solid: boolean, e: Edge, s0: number, s1: number, o0: number, o1: number, g: number, y: number, sides = 7) {
  if (solid) { k.m.ebox(e, s0, s1, g - 1, y, o0, o1, 1); return; }
  k.m.paint(DECK).faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, 1, 0);
  if (!sides) { k.m.paint(WHITE).ebox(e, s0, s1, g - 0.6, y, o0, o1, 3); return; }
  const c = [pt2(e, s0, o0), pt2(e, s0, o1), pt2(e, s1, o1), pt2(e, s1, o0)];
  for (let i = 0; i < 4; i++) if (sides & (1 << i)) skirt(k, c[i], c[(i + 1) % 4], g, y);
}

function ramp(k: MassSite, solid: boolean, a: XZ, ya: number, b: XZ, yb: number, w = 1.2) {
  const e = edgeAB(a, b), m = k.m, L = pt2(e, 0, -w / 2), R = pt2(e, 0, w / 2), L2 = pt2(e, e.len, -w / 2), R2 = pt2(e, e.len, w / 2);
  const P = (p: XZ, y: number): P3 => [p[0], y, p[1]];
  m.paint(DECK).faceTo([P(L, ya), P(R, ya), P(R2, yb), P(L2, yb)], 0, 1, 0);
  m.paint(WHITE);
  for (const [p, q, d] of [[L, L2, -1], [R, R2, 1]] as [XZ, XZ, number][]) {
    m.faceTo([P(p, solid ? ya - 2 : ya - 0.25), P(q, solid ? yb - 2 : yb - 0.25), P(q, yb), P(p, ya)], e.nx * d, 0, e.nz * d);
    const u = pt2(e, 0, (d * w) / 2 - d * 0.04), v = pt2(e, e.len, (d * w) / 2 - d * 0.04);
    rail(k, solid, u, ya, v, yb);
    if (solid || k.lod) continue;
    const n = Math.ceil(e.len / 3);
    m.paint(WHITE);
    for (let i = 0; i <= n; i++) { const s = (e.len * i) / n, y = ya + ((yb - ya) * i) / n; post(k, e, s, (d * w) / 2 - d * 0.04, 0.1, y - 1.2, y + 0.98); }
  }
}

function stairs(k: MassSite, solid: boolean, e: Edge, s0: number, s1: number, o0: number, y: number, g: number, S: Surf = CONC) {
  const n = Math.max(2, Math.round((y - g) / 0.17)), r = (y - g) / n, t = 0.32, end = o0 + n * t, m = k.m;
  const slope: P3[] = [at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, g, end), at(e, s0, g, end)];
  m.paint(S);
  if (solid || k.lod) {
    m.faceTo(slope, 0, 1, 0);
    if (solid || k.lod < 2) for (const [s, d] of [[s0, -1], [s1, 1]]) m.faceTo([at(e, s, g - 0.5, o0), at(e, s, g - 0.5, end), at(e, s, g, end), at(e, s, y, o0)], e.tx * d, 0, e.tz * d);
  } else for (let i = 1; i < n; i++) m.ebox(e, s0, s1, g - 0.5, y - i * r, o0 + (i - 1) * t, o0 + i * t, 1);
  for (const s of [s0 + 0.05, s1 - 0.05]) {
    rail(k, solid, pt2(e, s, o0), y, pt2(e, s, end - t / 2), g + r / 2);
    if (!solid && !k.lod) { m.paint(WHITE); post(k, e, s, end - t / 2, 0.12, g, g + r / 2 + 1); }
  }
  return end;
}

function slab(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, y: number, h = 0.26) {
  k.m.paint(WHITE).ebox(e, s0, s1, y, y + h, o0, o1, 3);
  if (k.lod === 2) return;
  k.m.paint(SOFFIT).faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, -1, 0);
}

function hip(k: MassSite, e: Edge, R: Surf, s0: number, s1: number, o0: number, o1: number, y: number, rise: number, left = true, right = true) {
  const i = Math.min((o1 - o0) * 0.8, (s1 - s0) / 2.2), a = left ? s0 + i : s0, b = right ? s1 - i : s1, m = k.m.paint(R);
  m.faceTo([at(e, s0, y, o1), at(e, s1, y, o1), at(e, b, y + rise, o0), at(e, a, y + rise, o0)], 0, 1, 0);
  if (left) m.faceTo([at(e, s0, y, o1), at(e, a, y + rise, o0), at(e, s0, y, o0)], 0, 1, 0);
  if (right) m.faceTo([at(e, s1, y, o1), at(e, b, y + rise, o0), at(e, s1, y, o0)], 0, 1, 0);
}

function walk(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number, S: Surf = CONC) {
  if (k.lod === 2) return;
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  const ns = k.lod ? 1 : Math.ceil((s1 - s0) / 4), no = k.lod ? 1 : Math.ceil((o1 - o0) / 4);
  k.m.paint(S);
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) {
    const a = s0 + ((s1 - s0) * i) / ns, b = s0 + ((s1 - s0) * (i + 1)) / ns, c = o0 + ((o1 - o0) * j) / no, d = o0 + ((o1 - o0) * (j + 1)) / no;
    k.m.faceTo([P(a, c), P(b, c), P(b, d), P(a, d)], 0, 1, 0);
  }
}

function fence(k: MassSite, solid: boolean, path: XZ[], h = 1.2) {
  if (!solid && k.lod) return;
  const m = k.m.paint(IRON);
  for (let j = 0; j + 1 < path.length; j++) {
    const r = edgeAB(path[j], path[j + 1]), seg = Math.ceil(r.len / 2.4);
    for (let i = 0; i <= seg; i++) {
      const a = (r.len * i) / seg, [x, z] = pt2(r, a), y = k.groundY(x, z);
      if (!solid && (i || !j)) m.box(x, y - 0.2, z, 0.07, h + 0.28, 0.07, r.tx, r.tz, 1);
      if (i === seg) break;
      const b = (r.len * (i + 1)) / seg, [x2, z2] = pt2(r, b), y2 = k.groundY(x2, z2);
      const band = (lo: number, hi: number): P3[] => [at(r, a, y + lo), at(r, b, y2 + lo), at(r, b, y2 + hi), at(r, a, y + hi)];
      if (solid) { both(k, r, band(-0.3, h)); continue; }
      both(k, r, band(0.12, 0.16)); both(k, r, band(h - 0.2, h - 0.16));
      const n = Math.round((b - a) / (k.close ? 0.16 : 0.5));
      for (let q = 1; q < n; q++) {
        const s = a + ((b - a) * q) / n, v = y + ((y2 - y) * q) / n;
        picket(k, r, s, 0.014, v + 0.05, v + h - 0.05);
        if (q % 3 === 0) picket(k, r, s, 0.02, v + 0.05, v + h - 0.05, -1);
      }
    }
  }
}

function boards(k: MassSite, frieze = 0.25) {
  if (k.lod) return;
  for (const w of k.detail.walls) for (const r of w.runs) {
    const e = w.e, y0 = Math.max(k.mass.y0 + k.detail.style.plinthH, r.hide);
    if (y0 > k.top - 1) continue;
    k.m.paint(WHITE);
    if (r.s0 < 0.05) k.m.wall(e, 0, 0.14, y0, k.top, 0, 0, 0.015);
    if (r.s1 > e.len - 0.05) k.m.wall(e, e.len - 0.14, e.len, y0, k.top, 0, 0, 0.015);
    if (frieze) k.m.wall(e, r.s0, r.s1, k.top - frieze, k.top, 0, 0, 0.02);
  }
}

const DEPTH = 2.7, WEST = -2.0, BACK = -7.2;

function porch(k: MassSite, o: Door, solid: boolean) {
  const e = o.wall.e, m = k.m, g = o.ground, y = g + o.rise + 0.01, c = o.s, B = e.len + 0.15, A = WEST;
  const P = (s: number, d: number) => pt2(e, s, d);
  const po = DEPTH - 0.25, posts = [A + 0.25, 0.2, c - 1.3, c + 1.3, B - 0.25];
  const ceil = y + 2.35;
  deck(k, solid, e, A, B, 0, DEPTH, g, y);
  deck(k, solid, e, A, 0, BACK, 0, g, y, 9);
  stairs(k, solid, e, c - 1.05, c + 1.05, DEPTH, y, g);
  const R = (s0: number, d0: number, s1: number, d1: number) => rail(k, solid, P(s0, d0), y, P(s1, d1), y);
  R(posts[0], po, posts[2], po); R(posts[3], po, posts[4], po); R(posts[4], po, posts[4], 0);
  R(posts[0], po, posts[0], -4.6); R(posts[0], -6.0, posts[0], BACK + 0.2);
  deck(k, solid, e, A - 1.3, A, -6.0, -4.6, g, y, 0);
  const end = P(A - 0.65, 2.6);
  ramp(k, solid, P(A - 0.65, -4.6), y, end, ground(k, end) + 0.05, 1.3);
  rail(k, solid, P(A - 1.26, -5.96), y, P(A, -5.96), y); rail(k, solid, P(A - 1.26, -5.96), y, P(A - 1.26, -4.6), y);
  for (const s of posts) {
    if (solid) { post(k, e, s, po, 0.45, y, ceil, 3); continue; }
    m.paint(WHITE);
    if (k.lod) { if (k.lod === 1 || s === posts[0] || s === posts[4]) post(k, e, s, po, 0.3, y, ceil, 3); continue; }
    post(k, e, s, po, 0.48, g - 0.4, y + 1.0, 1);
    post(k, e, s, po, 0.56, y + 1.0, y + 1.06, 0);
    post(k, e, s, po, 0.34, y + 1.06, y + 1.18, 1);
    post(k, e, s, po, 0.26, y + 1.18, ceil, 3);
    post(k, e, s, po, 0.32, ceil - 0.12, ceil, 2);
  }
  if (solid) return;
  m.paint(WHITE); post(k, e, posts[0], -4.6, 0.14, y, y + 1);
  if (!k.lod) { post(k, e, posts[0], BACK + 0.2, 0.24, y, ceil, 3); post(k, e, posts[0], -1.6, 0.24, y, ceil, 3); }
  const roof = k.detail.style.roof, top = ceil + 0.28;
  slab(k, e, A - 0.2, B + 0.2, 0, DEPTH + 0.2, ceil, 0.28);
  slab(k, e, A - 0.2, 0, BACK, 0, ceil, 0.28);
  hip(k, e, roof, A - 0.25, B + 0.25, 0, DEPTH + 0.25, top, 0.95);
  const side = edgeAB(P(0, BACK), P(0, 0));
  hip(k, side, roof, 0, side.len, 0, -A + 0.25, top, 0.6, true, false);
  walk(k, e, c - 0.7, c + 0.7, DEPTH + 0.8, 9.25);
  walk(k, e, A - 1.25, A - 0.05, 2.5, 4.6); walk(k, e, A - 0.05, c - 0.7, 3.5, 4.6);
}

function yard(k: MassSite, o: Door, solid: boolean) {
  const e = o.wall.e, c = o.s, F = 8.6, P = (s: number, d: number) => pt2(e, s, d);
  fence(k, solid, [P(-4.6, F - 1.5), P(-4.6, F), P(c - 1.05, F), P(c - 1.05, F - 2.2)]);
  fence(k, solid, [P(c + 1.05, F - 2.2), P(c + 1.05, F), P(e.len + 0.6, F)]);
}

export default {
  id: 'osm:way/597408645',
  style(st) { st.bands = false; },
  arrange(_city, model) {
    const o = model.doors?.find((d) => d.main);
    if (!o?.cols) return;
    const y = o.ground + o.rise;
    o.cols.at = [0.2, o.s - 1.3, o.s + 1.3, o.wall.e.len - 0.1];
    o.cols.out = DEPTH - 0.25; o.cols.h = 2.3; o.cols.r = 0.1;
    o.fit = { ceiling: y + 2.35, beam: 0.28, pitch: 0.95, gable: 0, deck: true };
    ownSteps(model, o);
  },
  draw(k) {
    if (k.mass.part !== 0) return;
    const o = k.doors.find((d) => d.main);
    if (!o) return;
    const e = o.wall.e, y = o.ground + o.rise, W = k.detail.style.win;
    for (const d of [-2.9, 2.9]) win(k, e, W, o.s + d, 1.15, y + 0.7, y + 2.15);
    for (const d of [-3.1, 0, 3.1]) win(k, e, W, e.len / 2 + d, 0.9, k.top - 1.9, k.top - 0.5);
    boards(k, 0.22);
    porch(k, o, false); yard(k, o, false);
  },
  collide(k) {
    const o = k.mass.part === 0 && k.doors.find((d) => d.main);
    if (o) { porch(k, o, true); yard(k, o, true); }
  },
} satisfies Site;
