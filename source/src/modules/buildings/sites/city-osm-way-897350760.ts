import { MODE, SURF, at, edgeAB, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const PLUM: Surf = { s: SURF.plain, c: 0x7a4a5e };
const DOOR: Surf = { s: SURF.plain, c: 0x7a4058 };
const STONE: Surf = { s: SURF.stucco, c: 0xccaa7c };
const BRICK: Surf = { s: SURF.brick, c: 0xd08a70 };
const SKIN = 0.06;
const IRON: Surf = { s: SURF.metal, c: 0x2a2a2a };

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) =>
  k.m.wall(e, s0, s1, y0, y1, s0, y0, d);

function head(c: number, r: number, y: number, rise: number, n: number): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.PI * (1 - i / n), u = Math.cos(t);
    return [c + r * u, y + rise * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.08 * Math.abs(u))];
  });
}

function entry(k: MassSite) {
  const o = k.doors[0];
  if (!o?.room || o.seat === undefined) return;
  const m = k.m, e = o.wall.e, [a, b] = o.room, c = o.s, back = o.seat;
  const wall = k.detail.style.wall, top = k.model.base + 3.0, y = o.ground + o.rise, low = y + 2.55;
  const sp = 0.13;
  m.paint({ s: wall.s, c: shade(wall.c, 0.95) }).faceTo([at(e, a, top, SKIN), at(e, b, top, SKIN), at(e, b - sp, low, back), at(e, a + sp, low, back)], e.nx, -1, e.nz);
  for (const [u, f] of [[a, 1], [b, -1]]) m.faceTo([at(e, u, o.ground - 0.6, SKIN), at(e, u + f * sp, o.ground - 0.6, back), at(e, u + f * sp, low, back), at(e, u, top, SKIN)], e.tx * f + e.nx * 0.2, 0, e.tz * f + e.nz * 0.2);
  if (k.lod < 2) for (const [u, f] of [[a, 1], [b, -1]]) for (const h of [0.8, 1.9]) {
    const Q = (t: number, hh: number) => at(e, u + f * (sp * t + 0.012), k.model.base + hh, SKIN + (back - SKIN) * t);
    m.paint(STONE).faceTo([Q(0, h), Q(1, h), Q(1, h + 0.4), Q(0, h + 0.4)], e.tx * f, 0, e.tz * f);
  }
  if (k.lod === 2) return;
  const n = k.lod ? 6 : 10, d = back + 0.22, r = 0.52, spring = y + 1.7;
  const outer = head(c, r, spring, 0.65, n);
  const shape = (pts: [number, number][], foot: number, dd: number): P3[] => [at(e, pts[0][0], foot, dd), at(e, pts[n][0], foot, dd), ...[...pts].reverse().map(([s, h]) => at(e, s, h, dd))];
  m.paint(wall).faceTo([at(e, a, y, d - 0.02), at(e, b, y, d - 0.02), at(e, b, low + 0.2, d - 0.02), at(e, a, low + 0.2, d - 0.02)], e.nx, 0, e.nz);
  m.paint({ s: SURF.plain, c: 0xc8bba6 }).faceTo(shape(head(c, r + 0.07, spring, 0.72, n), y, d - 0.01), e.nx, 0, e.nz);
  m.paint(DOOR).faceTo(shape(outer, y, d), e.nx, 0, e.nz);
  m.paint({ s: SURF.glass, c: 0x6e7478 }).faceTo(shape(head(c, r - 0.13, spring, 0.5, n), y + 0.75, d + 0.01), e.nx, 0, e.nz);
  if (k.lod) return;
  m.paint({ s: SURF.plain, c: 0xe4e0d8 });
  quad(k, e, c - r + 0.13, c + r - 0.13, y + 1.5, y + 1.55, d + 0.02);
  quad(k, e, c - r + 0.13, c + r - 0.13, y + 1.0, y + 1.04, d + 0.02);
  m.paint(IRON).ebox(e, c - 0.13, c + 0.13, top + 0.55, top + 0.63, 0.03, 0.3);
  m.paint({ s: SURF.lamp, c: 0xf0d8a0 }).ebox(e, c - 0.09, c + 0.09, top + 0.25, top + 0.55, 0.1, 0.27);
  m.paint(IRON).ebox(e, c - 0.1, c + 0.1, top + 0.2, top + 0.25, 0.09, 0.28);
  m.ebox(e, b + 0.15, b + 0.42, y + 1.1, y + 1.45, 0, 0.14);
}

function courses(k: MassSite) {
  if (k.lod === 2) return;
  const y = k.model.base;
  k.m.paint(STONE);
  for (const w of k.detail.walls) {
    const e = w.e;
    if (k.mass.part === 2 && e.nz < -0.9) continue;
    const holes: [number, number, number, number][] = [];
    for (const p of w.fit?.panels ?? []) {
      if (p.depth < 0) holes.push([p.s0, p.s1, p.y0 - 1, p.y1]);
      else if (p.win) { const c = (p.s0 + p.s1) / 2, h = p.win.w / 2 + 0.1; holes.push([c - h, c + h, p.base + p.win.sill - 0.1, p.base + p.win.sill + p.win.h + 0.5]); }
    }
    for (const r of w.runs) [0.7, 2.3, 3.9].forEach((h, i) => {
      const y0 = y + h, y1 = y0 + 0.42;
      if (y1 > k.mass.y1 || y0 < r.hide) return;
      let s = r.s0 + (i % 2) * 0.5;
      for (let j = 0; s < r.s1 - 0.3; j++) {
        const len = [2.6, 1.8, 3.0][(i + j) % 3];
        let spans: [number, number][] = [[s, Math.min(r.s1, s + len)]];
        for (const [h0, h1, g0, g1] of holes) if (g0 < y1 && g1 > y0) spans = spans.flatMap(([p, q]): [number, number][] => (q <= h0 || p >= h1 ? [[p, q]] : [[p, h0], [h1, q]]));
        for (const [p, q] of spans) if (q - p > 0.25) quad(k, e, p, q, y0, y1, 0.012);
        s += len + 0.9;
      }
    });
  }
}

function valance(k: MassSite, e: Edge, c: number, y: number, w: number) {
  const m = k.m, h = w / 2, Y = k.model.base + y;
  m.paint(PLUM);
  if (k.lod === 2) { quad(k, e, c - h, c + h, Y, Y + 0.3, 0.08); return; }
  m.relief(e, c - h, c + h, Y, Y + 0.24, 0.1, k.lod > 0);
  const P = (s: number, t: number) => at(e, c + s * h, Y + t, 0.09);
  m.faceTo([P(-1, 0.24), P(-0.7, 0.24), P(-0.8, 0.32), P(-1, 0.3)], e.nx, 0, e.nz);
  m.faceTo([P(1, 0.24), P(0.7, 0.24), P(0.8, 0.32), P(1, 0.3)], e.nx, 0, e.nz);
  m.faceTo([P(-0.7, 0.24), P(0.7, 0.24), P(0.55, 0.36), P(0.15, 0.42), P(-0.15, 0.42), P(-0.55, 0.36)], e.nx, 0, e.nz);
}

function dormer(k: MassSite, e: Edge, c: number) {
  const m = k.m, y = k.model.base, h = 0.7, y0 = y + 4.1, y1 = y + 6.1, pk = y1 + 0.55, d = 0.12, back = -2.6;
  const wall = k.detail.style.wall;
  m.paint(wall);
  quad(k, e, c - h, c + h, y0, y1, d);
  m.faceTo([at(e, c - h, y1, d), at(e, c + h, y1, d), at(e, c, pk, d)], e.nx, 0, e.nz);
  for (const s of [-1, 1]) {
    m.paint(wall).faceTo([at(e, c + s * h, y0, d), at(e, c + s * h, y0, back), at(e, c + s * h, y1, back), at(e, c + s * h, y1, d)], e.tx * s, 0, e.tz * s);
    const q = [at(e, c + s * (h + 0.12), y1 - 0.08, d + 0.15), at(e, c, pk + 0.03, d + 0.15), at(e, c, pk + 0.03, back), at(e, c + s * (h + 0.12), y1 - 0.08, back)];
    m.paint(k.detail.style.roof).faceTo(q, e.tx * s, 1, e.tz * s);
    if (k.lod < 2) m.paint(PLUM).faceTo(q, 0, -1, 0);
  }
  m.paint(PLUM);
  if (k.lod === 2) { quad(k, e, c - 0.55, c + 0.55, y0, y1 - 0.05, d + 0.03); return; }
  m.ebox(e, c - 0.55, c + 0.55, y0, y1 - 0.05, d, d + 0.04);
  const win = { ...k.detail.style.win, frame: PLUM.c };
  k.pane(e, c - 0.45, c + 0.45, y0 + 0.1, y1 - 0.15, d + 0.05, win, MODE.punched);
  if (k.lod) return;
  m.paint(PLUM);
  quad(k, e, c - 0.02, c + 0.02, y0 + 0.1, y1 - 0.15, d + 0.06);
  for (const t of [0.7, 1.3]) quad(k, e, c - 0.45, c + 0.45, y0 + t, y0 + t + 0.04, d + 0.06);
  m.ebox(e, c - 0.65, c + 0.65, y0 - 0.1, y0 + 0.02, 0, d + 0.12);
  for (const s of [-0.5, 0.5]) m.ebox(e, c + s - 0.06, c + s + 0.06, y0 - 0.3, y0 - 0.1, 0, d + 0.08);
}

function shoulders(k: MassSite) {
  const y0 = k.model.base + 4.8, y1 = y0 + 0.9;
  const lo: P3[] = [[1276.2, y0, 538.7], [1277.5, y0, 538.7], [1277.5, y0, 540.5], [1276.2, y0, 540.5]];
  const hi: P3[] = [[1276.3, y1, 539.1], [1277.2, y1, 539.1], [1277.2, y1, 540.1], [1276.3, y1, 540.1]];
  k.m.paint(k.detail.style.wall);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.m.faceTo([lo[i], lo[j], hi[j], hi[i]], (lo[i][0] + lo[j][0]) / 2 - 1276.85, 0.5, (lo[i][2] + lo[j][2]) / 2 - 539.6);
  }
}

const NORTH = edgeAB([1276.8, 535.6], [1273.2, 535.6]);
const EAST = edgeAB([1276.9, 545.7], [1276.9, 541.9]);
const GABLE = edgeAB([1273.4, 535.5], [1266.8, 535.5]);
const ENTRY = edgeAB([1271.2, 534.4], [1266.3, 534.4]);
const C = 1.95, PEAK = 6.6, BEND = 1.4, MOUTH = 0.8;
const SLOPE: Record<number, { run: number; over: number; drop: number }> = { [-1]: { run: 1.95, over: 0.12, drop: 3.85 }, 1: { run: 2.95, over: 0.4, drop: 3.7 } };
const flare = (s: number, u: number) => { const { run, over, drop } = SLOPE[s], t = u / (run + over); return PEAK - drop * (1 - Math.pow(1 - t, BEND)); };
const reach = (s: number, h: number) => { const { run, over, drop } = SLOPE[s], q = Math.min(1, Math.max(0, (PEAK - h) / drop)); return Math.min(run, (run + over) * (1 - Math.pow(1 - q, 1 / BEND))); };

function patch(k: MassSite, u0: number, u1: number, h: number, t: number, j: number, lean = 0) {
  const e = ENTRY, y = k.model.base + h, d = SKIN + 0.012;
  const l = Math.max(u0, -reach(-1, h + t + 0.1)), r = Math.min(u1, reach(1, h + t + 0.1));
  if (r - l < 0.3) return;
  const n = k.lod ? 1 : Math.max(2, Math.round((r - l) / 0.45)), w = (r - l) / n;
  const wob = (i: number, q: number) => (k.lod ? 0 : [0, 0.05, 0.02, -0.04, 0.03, -0.02][(i * 5 + j + q) % 6]);
  const top = (i: number) => y + t + lean * (i / n - 0.5) + wob(i, 3);
  for (let i = 0; i < n; i++) {
    const p = C + l + i * w, q = p + w;
    k.m.faceTo([at(e, p, y + wob(i, 0), d), at(e, q, y + wob(i + 1, 0), d), at(e, q, top(i + 1), d), at(e, p, top(i), d)], e.nx, 0, e.nz);
  }
}

function swept(k: MassSite) {
  const m = k.m, e = ENTRY, y = k.model.base, wall = k.detail.style.wall, roof = k.model.detail![0].style.roof;
  const front = 0.32, house = -1.25;
  for (const s of [-1, 1]) {
    const { run, over } = SLOPE[s], n = [6, 3, 2][k.lod];
    const us = [0, ...(k.lod ? [] : [MOUTH / 2]), MOUTH, ...Array.from({ length: k.lod === 2 ? 1 : n }, (_, i) => MOUTH + ((run - MOUTH) * (i + 1)) / (k.lod === 2 ? 1 : n)), ...(k.lod === 2 ? [] : [run + over / 2]), run + over];
    const P = (u: number, o: number, lift = 0) => at(e, C + s * u, y + flare(s, u) + lift, o);
    for (let i = 0; i + 1 < us.length; i++) {
      const a = us[i], b = us[i + 1];
      if (b <= run + 1e-6) {
        const foot = y + (b <= MOUTH + 1e-6 ? 3.0 : -1.2);
        m.paint(wall).faceTo([at(e, C + s * a, foot, SKIN), at(e, C + s * b, foot, SKIN), P(b, SKIN, 0.05), P(a, SKIN, 0.05)], e.nx, 0, e.nz);
      }
      const back = b > run + 1e-6 ? house : -4.2;
      m.paint(roof).faceTo([P(a, front, 0.14), P(b, front, 0.14), P(b, back, 0.14), P(a, back, 0.14)], e.tx * s, 1, e.tz * s);
      if (k.lod === 2) continue;
      m.paint({ s: SURF.plain, c: 0x4a4642 }).faceTo([P(a, front), P(b, front), P(b, front, 0.14), P(a, front, 0.14)], e.nx, 0, e.nz);
      m.paint({ s: SURF.plain, c: 0x5a504a }).faceTo([P(a, front), P(b, front), P(b, -1.3), P(a, -1.3)], 0, -1, 0);
      if (b > run + 1e-6) m.paint({ s: SURF.plain, c: 0x4a4642 }).faceTo([P(a, back), P(b, back), P(b, back, 0.14), P(a, back, 0.14)], -e.nx, 0, -e.nz);
    }
    m.paint(wall).faceTo([at(e, C + s * run, y + 2.8, SKIN), at(e, C + s * run, y + 2.8, -4.2), P(run, -4.2, 0.05), P(run, SKIN, 0.05)], e.tx * s, 0, e.tz * s);
  }
  if (k.lod === 2) return;
  m.paint(STONE);
  for (const s of [-1, 1]) {
    const Q = (u: number, h: number) => at(e, C + s * u, y + h, SKIN + 0.012), far = Math.min(SLOPE[s].run - 0.1, 1.85);
    const hi = (u: number, h: number) => Q(u, Math.min(h, flare(s, u) - 0.12));
    m.faceTo([Q(MOUTH, 2.7), Q(1.3, 2.75), hi(1.3, 3.45), hi(MOUTH, 3.7)], e.nx, 0, e.nz);
    m.faceTo([Q(1.3, 2.85), Q(far, 2.8), hi(far, 3.25), hi(1.3, 3.35)], e.nx, 0, e.nz);
  }
  patch(k, 1.4, 2.8, 1.05, 0.55, 2, 0.1);
  patch(k, -1.85, -1.1, 1.4, 0.45, 5);
  patch(k, -0.8, 0.6, 4.3, 0.45, 1, -0.1);
  m.paint(BRICK);
  quad(k, e, 0, C - MOUTH, y - 0.8, y + 0.3, SKIN + 0.015);
  quad(k, e, 0, 0.7, y + 0.3, y + 0.48, SKIN + 0.015);
}

function walk(k: MassSite) {
  if (k.lod === 2) return;
  const n = k.lod ? 3 : 10, z0 = 522.6, z1 = 534.6, x = 1269.25;
  const P = (dx: number, i: number): P3 => { const z = z0 + ((z1 - z0) * i) / n; return [x + dx, k.groundY(x + dx, z) + 0.07, z]; };
  k.m.paint({ s: SURF.brick, c: 0x8c7464 });
  for (let i = 0; i < n; i++) k.m.faceTo([P(-0.65, i), P(0.65, i), P(0.65, i + 1), P(-0.65, i + 1)], 0, 1, 0);
}

function spouts(k: MassSite) {
  if (k.lod) return;
  const y = k.model.base;
  k.m.paint({ s: SURF.metal, c: 0x7c8488 });
  for (const s of [0.25, 3.3]) k.m.beam(at(NORTH, s, y - 0.2, 0.07), at(NORTH, s, y + 4.95, 0.07), 0.08);
}

function underGable(k: MassSite) {
  const m = k.m, e = GABLE, y = k.model.base, c = 0.85, h = 0.58, y0 = y + 3.65, y1 = y + 4.72;
  m.paint(PLUM);
  if (k.lod === 2) { quad(k, e, 0, e.len, y + 4.8, y + 5.0, 0.06); return; }
  m.relief(e, 0, e.len, y + 4.8, y + 5.0, 0.07, k.lod > 0);
  m.ebox(e, c - h - 0.08, c + h + 0.08, y0 - 0.06, y1 + 0.08, 0, 0.04);
  const win = { ...k.detail.style.win, frame: PLUM.c };
  k.pane(e, c - h, c + h, y0, y1, 0.05, win, MODE.punched);
  m.paint({ s: SURF.brick, c: 0x8a5444 }).relief(e, c - h - 0.1, c + h + 0.1, y0 - 0.18, y0 - 0.06, 0.1, k.lod > 0);
  if (k.lod) return;
  m.paint(PLUM);
  quad(k, e, c - 0.05, c + 0.05, y0, y1, 0.06);
  quad(k, e, c - h, c + h, (y0 + y1) / 2, (y0 + y1) / 2 + 0.03, 0.06);
  for (const t of [-h / 2, h / 2]) quad(k, e, c + t, c + t + 0.03, y0, y1, 0.06);
  for (let s = 0.1; s < e.len - 0.1; s += 0.16) quad(k, e, s, s + 0.08, y + 4.98, y + 5.06, 0.1);
}

export default {
  id: 'osm:way/897350760',
  keepCorrections: true,
  style(st, { mass }) {
    if (mass.part === 2) st.parapet = 0;
    st.feat = new Set([...st.feat].filter((f) => f !== 'timber'));
    st.bands = false;
  },
  arrange(_city, model) {
    for (const o of model.doors ?? []) o.rise = Math.min(o.rise, 0.12);
    model.b = { ...model.b, yearBuilt: 2005 };
  },
  draw(k) {
    const p = k.mass.part;
    if (p < 4 && p !== 1) courses(k);
    if (p === 2) { entry(k); swept(k); walk(k); }
    else if (p === 4) shoulders(k);
    else if (p === 0) { valance(k, NORTH, 1.9, 2.6, 2.8); dormer(k, NORTH, 1.9); spouts(k); }
    else if (p === 3) valance(k, EAST, 1.9, 2.5, 3.0);
    else if (p === 1) underGable(k);
  },
} satisfies Site;
