
import { MODE, SURF, TRIM, at, edgeAB, pt2, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';

const LOBBY = 5, ENTRY = 6, STAIR = 7, SHOP = 8;
const CANOPY = 3.5, CANOPY_T = 0.28, CANOPY_D = 4.4, CANOPY_W = 6.0;
const WEST = 3.6, WEST_T = 0.26, WEST_D = 2.6;
const ROW = 0.66;
const SPLIT = [0.4, 0.6];

const STONE: Surf = { s: SURF.dressed, c: 0xd9d3c6 };
const FRAME: Surf = { s: SURF.plain, c: 0xe0e2e0 };
const ALU: Surf = { s: SURF.plain, c: 0xc9cdcf };
const WHITE: Surf = { s: SURF.plain, c: 0xdfe1e0 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xc6c8c8 };
const RIB: Surf = { s: SURF.plain, c: 0xa4a8aa };
const ROD: Surf = { s: SURF.plain, c: 0xb8bcbe };
const APRON: Surf = { s: SURF.plain, c: 0x85898b };
const DECK: Surf = { s: SURF.plain, c: 0x4a5868 };
const SCREEN: Surf = { s: SURF.seam, c: 0xa9adae };
const UNIT: Surf = { s: SURF.plain, c: 0xb9bcbc };
const FAN: Surf = { s: SURF.plain, c: 0x2c2e2e };
const GLASS = 0x1c2c4c, LOW_GLASS = 0x24324a;
const PAVE: Surf = { s: SURF.concrete, c: 0xa8a49a };
const OPEN_SKY = 40, LOW_SKY = 22;

type Panel = NonNullable<Wall['fit']>['panels'][number];
const grid = (p: Panel) => (Array.isArray(p.src.muntins) ? (p.src.muntins as number[]) : [1, 1]);
const kindOf = (p: Panel) => grid(p)[1];
const isWindow = (p: Panel) => kindOf(p) < LOBBY;
const panelsOf = (w: Wall) => (w.fit?.panels ?? []).filter((p) => p.win);

const quad = (k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, o: number) => k.m.wall(e, a, b, lo, hi, a, lo, o);
const flat = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);

function ledge(k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, d: number) {
  quad(k, e, a, b, lo, hi, d);
  if (k.lod) return;
  flat(k, e, a, b, hi, 0, d, 1);
  const foot = lo - d * 0.8;
  k.m.faceTo([at(e, a, foot, 0), at(e, b, foot, 0), at(e, b, lo, d), at(e, a, lo, d)], e.nx, -1, e.nz);
  if (k.close) for (const [s, q] of [[a, -1], [b, 1]]) k.m.faceTo([at(e, s, foot, 0), at(e, s, lo, d), at(e, s, hi, d), at(e, s, hi, 0)], e.tx * q, 0, e.tz * q);
}

function dropDoor(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, seat = d.seat ?? 0, y = d.ground + d.rise;
  const s0 = d.s - d.w / 2 - 0.2, s1 = d.s + d.w / 2 + 0.6, [cx, cz] = pt2(e, d.s, seat), R = d.w + 1;
  const hit = (i: number) => {
    const v = i * 10, h = m.f[v + 1] - y;
    if (h < -0.02 || h > d.h + 0.2) return false;
    const x = m.f[v] - e.a[0], z = m.f[v + 2] - e.a[1], u = x * e.tx + z * e.tz, o = x * e.nx + z * e.nz - seat;
    return u > s0 && u < s1 && o > -0.02 && o < 0.27 && m.c[i * 4 + 3] !== SURF.concrete;
  };
  for (let t = 0; t < m.ni; t += 3) {
    const v = m.idx[t] * 10;
    if (Math.abs(m.f[v] - cx) > R || Math.abs(m.f[v + 2] - cz) > R) continue;
    if (hit(m.idx[t]) && hit(m.idx[t + 1]) && hit(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = m.idx[t];
  }
}

function doors(k: MassSite, e: Edge, c: number, w: number, y: number, h: number, g: number) {
  const a = c - w / 2, b = c + w / 2, o = g + 0.07, t = 0.09;
  k.m.paint(ALU);
  if (k.lod) { quad(k, e, c - 0.08, c + 0.08, y, y + h, o); quad(k, e, a, b, y + h - 0.06, y + h + 0.06, o); return; }
  const put = (s0: number, s1: number, lo: number, hi: number) => (k.close ? k.m.ebox(e, s0, s1, lo, hi, g, o) : quad(k, e, s0, s1, lo, hi, o));
  put(a - 0.04, a + t, y, y + h); put(b - t, b + 0.04, y, y + h); put(c - t, c + t, y, y + h);
  put(a - 0.04, b + 0.04, y + h - t, y + h + 0.06);
  put(a, b, y, y + 0.24);
  if (k.close) for (const q of [-1, 1]) k.m.paint({ s: SURF.plain, c: 0x8a8e90 }).ebox(e, c + q * 0.17 - 0.02, c + q * 0.17 + 0.02, y + 0.85, y + 1.45, o, o + 0.06);
}

function bars(k: MassSite, e: Edge, a: number, b: number, lo: number, hi: number, xs: number[], ys: number[], g: number, rim = 0.09) {
  const hw = k.lod ? 0.055 : 0.042;
  k.m.paint(FRAME);
  for (const x of xs) quad(k, e, x - hw, x + hw, lo, hi, g);
  for (const y of ys) quad(k, e, a, b, y - hw, y + hw, g - 0.005);
  if (k.lod) return;
  quad(k, e, a, a + rim, lo, hi, g + 0.005); quad(k, e, b - rim, b, lo, hi, g + 0.005);
  quad(k, e, a + rim, b - rim, hi - rim, hi, g + 0.005);
}
const even = (lo: number, hi: number, n: number) => Array.from({ length: Math.max(0, n - 1) }, (_, i) => lo + ((hi - lo) * (i + 1)) / n);

function windows(k: MassSite, w: Wall, p: Panel) {
  const e = w.e, win = p.win!, y0 = p.base + win.sill, y1 = y0 + win.h, low = y0 < k.model.base + 2;
  for (let i = 0; i < p.n; i++) {
    const c = p.a + (i + 0.5) * p.bw, a = c - win.w / 2 - 0.06, b = c + win.w / 2 + 0.06;
    k.m.paint(STONE);
    ledge(k, e, a, b, y1, y1 + 0.27, 0.05);
    ledge(k, e, a, b, y0 - 0.22, y0, 0.08);
    if (low) { k.m.paint(APRON); quad(k, e, a + 0.04, b - 0.04, k.model.base - 0.4, y0 - 0.2, 0.02); }
  }
}

function lobby(k: MassSite, w: Wall, p: Panel) {
  const e = w.e, a = p.s0, b = p.s1, kind = kindOf(p), base = k.model.base;
  const xs = kind === STAIR ? [] : SPLIT.map((f) => a + (b - a) * f);
  if (kind === ENTRY) {
    const d = k.doors.find((q) => q.wall === w && q.s > a && q.s < b);
    if (!d) return;
    const y = d.ground + d.rise, head = y + d.h, top = base + CANOPY, g = p.depth + 0.04, l = d.s - d.w / 2, r = d.s + d.w / 2;
    bars(k, e, a, b, y, top, xs.filter((x) => x < l - 0.1 || x > r + 0.1), [], g, 0.12);
    const hw = k.lod ? 0.055 : 0.042;
    for (const x of xs) if (x > l - 0.1 && x < r + 0.1) quad(k, e, x - hw, x + hw, head, top, g);
    for (const h of [y + 0.8, y + 1.6]) { quad(k, e, a, l, h - hw, h + hw, g - 0.005); quad(k, e, r, b, h - hw, h + hw, g - 0.005); }
    quad(k, e, a, b, head - hw, head + hw, g - 0.005);
    quad(k, e, a, b, y, y + 0.14, g);
    doors(k, e, d.s, d.w, y, d.h, p.depth);
    return;
  }
  const lo = kind === LOBBY ? base + CANOPY + CANOPY_T : p.y0 + 2.4, hi = p.y1;
  bars(k, e, a, b, kind === LOBBY ? lo : p.y0, hi, xs, even(lo, hi, Math.round((hi - lo) / ROW)), 0.04);
  if (kind === STAIR) {
    quad(k, e, a, b, lo - 0.05, lo + 0.05, 0.045);
    doors(k, e, (a + b) / 2, b - a - 0.2, p.y0, 2.4, 0);
  }
}

function shop(k: MassSite, w: Wall, p: Panel) {
  const e = w.e, a = p.s0, b = p.s1, top = p.y1, y = p.y0, g = 0.04, rail = y + 2.45, knee = y + 0.65;
  const d = k.doors.find((q) => q.wall === w && q.s > a && q.s < b);
  const n = Math.max(2, Math.round((b - a) / 1.25));
  if (d) {
    const l = d.s - d.w / 2, r = d.s + d.w / 2, foot = d.ground + d.rise, head = foot + d.h;
    bars(k, e, a, b, foot, top, [l, r, ...even(r, b, Math.round((b - r) / 1.25))], [head], g);
    quad(k, e, d.s - 0.03, d.s + 0.03, head, top, g);
    k.m.paint(APRON); quad(k, e, a, l, y - 0.4, knee, 0.02); quad(k, e, r, b, y - 0.4, knee, 0.02);
    k.m.paint(FRAME); quad(k, e, a, l, knee - 0.04, knee + 0.04, g); quad(k, e, r, b, knee - 0.04, knee + 0.04, g);
    doors(k, e, d.s, d.w, foot, d.h, 0);
    return;
  }
  bars(k, e, a, b, knee, top, even(a, b, n), [rail], g);
  quad(k, e, a, b, knee - 0.04, knee + 0.05, g);
  k.m.paint(APRON); quad(k, e, a, b, y - 0.4, knee, 0.02);
  if (k.close) { k.m.paint(RIB); quad(k, e, a, b, y + 0.32, y + 0.35, 0.03); }
}


function pave(k: MassSite, e: Edge, a: number, b: number, o0: number, o1: number, lip = true) {
  if (k.col || k.lod > 1) return;
  const m = k.m, lift = k.lod ? 0.08 : 0.05, n = k.lod ? 1 : Math.ceil((o1 - o0) / 2);
  const G = (s: number, o: number, l = lift): P3 => { const [x, z] = pt2(e, s, Math.max(o, 0.3)); return at(e, s, k.groundY(x, z) + l, o); };
  m.paint(PAVE);
  for (let j = 0; j < n; j++) {
    const p = o0 + ((o1 - o0) * j) / n, q = o0 + ((o1 - o0) * (j + 1)) / n;
    m.faceTo([G(a, p), G(b, p), G(b, q), G(a, q)], 0, 1, 0);
    if (k.lod) continue;
    for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([G(s, p), G(s + d * 0.2, p, -0.06), G(s + d * 0.2, q, -0.06), G(s, q)], 0, 1, 0);
  }
  if (lip && !k.lod) m.faceTo([G(a, o1), G(b, o1), G(b, o1 + 0.25, -0.04), G(a, o1 + 0.25, -0.04)], 0, 1, 0);
}

function porch(k: MassSite, e: Edge, c: number, back: number) {
  const m = k.m, y = k.model.base + CANOPY, a = c - CANOPY_W / 2, b = c + CANOPY_W / 2, D = CANOPY_D, po = D - 0.3;
  const posts = [a + 0.35, b - 0.35];
  const foot = (s: number) => { const [x, z] = pt2(e, s, po); return k.groundY(x, z) - 0.4; };
  if (k.col) { for (const s of posts) m.ebox(e, s - 0.1, s + 0.1, foot(s), y, po - 0.1, po + 0.1, 3); return; }
  m.paint(WHITE);
  if (k.lod > 1) {
    flat(k, e, a, b, y + CANOPY_T, 0, D, 1); flat(k, e, a, b, y, 0, D, -1); quad(k, e, a, b, y, y + CANOPY_T, D);
    for (const s of posts) quad(k, e, s - 0.12, s + 0.12, foot(s), y, po);
    return;
  }
  m.ebox(e, a, b, y, y + CANOPY_T, back, D, 1);
  for (const s of posts) m.ebox(e, s - 0.1, s + 0.1, foot(s), y, po - 0.1, po + 0.1, 3);
  m.paint(SOFFIT); flat(k, e, a, b, y, back, D, -1);
  m.paint(WHITE);
  const low = y - 0.45;
  m.ebox(e, posts[0], posts[1], low, low + 0.22, po - 0.09, po + 0.09);
  for (const s of posts) m.ebox(e, s - 0.09, s + 0.09, low, low + 0.22, 0, po);
  if (k.lod) return;
  for (const s of [c - 1.2, c + 1.2]) m.ebox(e, s - 0.08, s + 0.08, low + 0.22, y, po - 0.08, po + 0.08, 3);
  m.paint(RIB);
  for (const s of even(a, b, 6)) flat(k, e, s - 0.03, s + 0.03, y + CANOPY_T + 0.01, back, D, 1);
  if (k.close) for (const s of even(a, b, 12)) flat(k, e, s - 0.025, s + 0.025, y - 0.01, back, D, -1);
  m.paint({ s: SURF.lamp, c: 0xffe2b0 });
  for (const s of [c - 1.4, c + 1.4]) m.ebox(e, s - 0.3, s + 0.3, y - 0.03, y, 1.9, 2.1, 2);
}

function arcade(k: MassSite, e: Edge) {
  const m = k.m, y = k.model.base + WEST, top = y + WEST_T, a = 0, b = e.len, D = WEST_D, rim = 0.18;
  if (k.col) return;
  m.paint(WHITE);
  if (k.lod > 1) {
    quad(k, e, a, b, y, top, D); flat(k, e, a, b, y, 0, D, -1);
    m.paint(DECK); flat(k, e, a, b, top, 0, D, 1);
    return;
  }
  m.ebox(e, a, b, y, top, 0, D, 1);
  m.paint(SOFFIT); flat(k, e, a, b, y, 0, D, -1);
  m.paint(DECK); flat(k, e, a + rim, b - rim, top + 0.02, 0.1, D - rim, 1);
  m.paint(ROD);
  const n = 20;
  for (const s of even(a, b, n)) flat(k, e, s - 0.04, s + 0.04, top + 0.035, 0.1, D - rim, 1);
  if (k.lod) return;
  flat(k, e, a + rim, b - rim, top + 0.04, D / 2 - 0.04, D / 2 + 0.04, 1);
  m.paint(RIB);
  for (const s of even(a, b, k.close ? 60 : 24)) flat(k, e, s - 0.03, s + 0.03, y - 0.015, 0, D, -1);
  m.paint({ s: SURF.lamp, c: 0xffe2b0 });
  for (let i = 0; i < 8; i++) { const s = ((i + 0.5) * b) / 8; m.ebox(e, s - 0.25, s + 0.25, y - 0.03, y, D / 2 - 0.1, D / 2 + 0.1, 2); }
  m.paint(ROD);
  for (let i = 0; i < 8; i++) {
    const s = 1.6 + ((b - 3.2) * i) / 7, anchor = at(e, s, top + 0.95, 0.05);
    for (const q of [-1, 1]) m.beam(anchor, at(e, s + q * 1.1, top, D - 0.12), 0.05);
    if (k.close) m.ebox(e, s - 0.1, s + 0.1, top + 0.85, top + 1.05, 0, 0.06);
  }
}


function roof(k: MassSite) {
  const m = k.m, y = k.mass.y1, x0 = -883.2, x1 = -878.4, z0 = 1653.6, z1 = 1661.4, lo = y + 0.45, hi = y + 2.5, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const ring: [number, number][] = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];
  if (k.col) { m.box(cx, y, cz, x1 - x0, 2.5, z1 - z0, 1, 0, 1); return; }
  for (let i = 0; i < 4; i++) {
    const e = edgeAB(ring[i], ring[(i + 1) % 4]);
    m.paint(SCREEN);
    if (k.lod > 1) { quad(k, e, 0, e.len, y, hi, 0); m.faceTo([at(e, 0, y, -0.05), at(e, e.len, y, -0.05), at(e, e.len, hi, -0.05), at(e, 0, hi, -0.05)], -e.nx, 0, -e.nz); continue; }
    m.ebox(e, -0.05, e.len + 0.05, lo, hi, -0.05, 0.05);
    if (k.lod) continue;
    m.paint(RIB).ebox(e, -0.08, e.len + 0.08, hi - 0.06, hi + 0.04, -0.08, 0.08);
    for (const s of [0.1, ...even(0, e.len, Math.round(e.len / 2.5))]) m.ebox(e, s - 0.06, s + 0.06, y, lo, -0.06, 0.06, 3);
  }
  m.paint(UNIT).box(cx - 0.4, y, cz, 2.4, 1.7, 5.6, 1, 0, 1);
  if (k.lod > 1) return;
  m.paint(FAN);
  for (const d of [-1.2, 0, 1.2]) m.cyl(cx - 0.4, y + 1.7, cz + d, 0.45, 0.45, 0.1, k.lod ? 6 : 10);
  for (const [x, z] of [[-875.6, 1661.2], [-875.6, 1662.8], [-856.8, 1657.2]]) {
    m.paint(UNIT).box(x, y, z, 1.1, 1.0, 1.1, 1, 0, 1);
    if (!k.lod) m.paint(FAN).cyl(x, y + 1.0, z, 0.38, 0.38, 0.05, 8);
  }
  if (k.lod) return;
  m.paint(RIB);
  for (const [x, z] of [[-872.6, 1656.8], [-865, 1657], [-890.8, 1657.2], [-890, 1666], [-860, 1648]]) m.cyl(x, y, z, 0.2, 0.2, 0.5, 6);
}


function distant(k: MassSite) {
  const swap = new Map<number, number>();
  for (const w of k.detail.walls) for (const p of panelsOf(w)) {
    if (swap.has(p.id)) continue;
    const win = p.win!, kind = kindOf(p);
    const far: Win = isWindow(p) ? { ...win, trimBits: TRIM.sill | TRIM.lintel } : { ...win, cols: kind === STAIR ? 1 : kind === SHOP ? 4 : 3, rows: Math.max(1, Math.round(win.h / (kind === SHOP ? 1.6 : ROW))) };
    const id = k.kit.id(`mpb-far|${p.id}`, far);
    if (id !== p.id) swap.set(p.id, id);
  }
  const f = k.m.f;
  for (let i = k.m.nv * 10 - 1; i >= 9 && swap.size; i -= 10) { const id = swap.get(f[i]); if (id) f[i] = id; }
}

function build(k: MassSite) {
  roof(k);
  if (!k.col && k.lod > 1) { distant(k); }
  if (!k.col && k.lod < 2) for (const d of k.doors) dropDoor(k, d);
  for (const w of k.detail.walls) {
    const ps = panelsOf(w);
    if (ps.some((p) => kindOf(p) === SHOP)) arcade(k, w.e);
    for (const p of ps) {
      const kind = kindOf(p);
      const c = (p.s0 + p.s1) / 2;
      if (kind === ENTRY) {
        porch(k, w.e, c, p.depth);
        pave(k, w.e, c - 3.1, c + 3.1, p.depth, w.e.nz > 0 ? 2.9 : CANOPY_D + 0.3, w.e.nz > 0);
        if (w.e.nz < 0) pave(k, w.e, c - 1.3, c + 1.3, CANOPY_D + 0.3, 12.2);
      }
      if (kind === STAIR) pave(k, w.e, c - 1.1, c + 1.1, 0, 4.0);
      if (k.col || k.lod > 1) continue;
      if (isWindow(p)) windows(k, w, p);
      else if (kind === SHOP) shop(k, w, p);
      else lobby(k, w, p);
    }
  }
}

export default {
  id: 'osm:way/906289679',
  keepCorrections: true,
  arrange(city, model) {
    for (const d of model.detail!) for (const w of d.walls) {
      if (!w.fit) continue;
      w.fit.cuts = w.fit.cuts.filter((c) => !c.blank);
      for (const p of panelsOf(w)) {
        const H = p.y1 - p.y0, L = p.s1 - p.s0, [cols, rows] = grid(p), up = p.y0 > model.base + 3;
        const common = { floorH: H, trimBits: 0, frame: FRAME.c, group: 1, band: 0, seed: 31, trim: STONE.c, mode: MODE.curtain };
        let win: Win;
        if (isWindow(p)) {
          win = { ...p.win!, ...common, cols, rows, barred: true, frameW: 0.075, lift: -2, h: H - 0.2, sill: 0.1, recess: 0.16, deep: true, glass: GLASS, lit: 1.3, seed: 31 + 7 * Math.round((p.y0 - model.base) / 4) + w.i, base: model.base - (up ? OPEN_SKY : LOW_SKY) };
        } else {
          const tall = rows === LOBBY || rows === STAIR;
          p.n = 1; p.bw = L; p.a = p.s0; p.holes = undefined;
          win = { ...p.win!, ...common, cols: 1, rows: 1, frameW: 0.04, w: L, h: H, sill: 0, lift: 0, recess: 0.05, deep: undefined, glass: tall ? GLASS : LOW_GLASS, lit: rows === STAIR ? 0.8 : 2, base: model.base - (tall ? OPEN_SKY : 0) };
        }
        p.rows = 1; p.base = p.y0; p.win = win; p.id = city.addStyle(win);
      }
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
