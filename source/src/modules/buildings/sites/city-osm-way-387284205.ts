import { SURF, at, edgeAB, type Edge, type Door, type City, type MassSite, type Model, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TIMBER: Surf = { s: SURF.plain, c: 0x5a4034 };
const STONE: Surf = { s: SURF.stone, c: 0xcfc3a8 };
const KEY: Surf = { s: SURF.stone, c: 0xe2d9c2 };
const WALK: Surf = { s: SURF.concrete, c: 0xa8a49b };

type Q = [number, number];
const q = (k: MassSite, p: P3[], x: number, y: number, z: number) => k.m.faceTo(p, x, y, z);
const front = (k: MassSite, e: Edge, pts: Q[], o: number) => q(k, pts.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);

function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  if (k.lod === 0) k.m.ebox(e, s0, s1, y0, y1, o - 0.02, o + 0.05);
  else k.m.wall(e, s0, s1, y0, y1, 0, 0, o + 0.06);
}

function jetty(k: MassSite, w: Wall) {
  const p = w.fit?.panels.find((g) => g.depth > 0), bay = p && w.fit?.bows.find((b) => b.y0 > p.y0);
  if (!p || !bay) return;
  const { m, lod } = k, e = w.e, { s0, s1, y0, y1, depth: o } = p, t = 0.1, lo = y0 + 0.3, hi = y1 - 0.22, c = (bay.s0 + bay.s1) / 2;
  m.paint(TIMBER);
  if (lod === 2) { m.wall(e, s0, s1, y0 - 0.3, lo, 0, 0, o + 0.12); return; }
  m.ebox(e, s0, s1, Math.min(y0, k.mass.y0 + 2.9) - 0.12, lo, 0, o + 0.08, lod ? 1 : 0);
  m.ebox(e, bay.s0 - 0.1, bay.s1 + 0.1, bay.y1 - 0.12, bay.y1 + 0.1, o, bay.depth + 0.1, lod ? 1 : 0);
  strip(k, e, s0, s1, hi, y1, o);
  strip(k, e, c - t, c + t, lo, bay.y0, o);
  for (const s of [-1, 1]) {
    const inner = s < 0 ? bay.s0 : bay.s1, outer = s < 0 ? s0 : s1, L = Math.abs(outer - inner);
    for (let i = 0; i <= 2; i++) {
      const x = inner + s * (t + ((L - 2 * t) * i) / 2);
      strip(k, e, x - t, x + t, lo, hi, o);
    }
    const a = inner + s * t, b = outer - s * t, bw = s * 0.34;
    front(k, e, [[a, lo], [a + bw, lo], [b, hi], [b - bw, hi]], o + (lod ? 0.08 : 0.06));
  }
}

function archway(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, c = d.s, f = d.ground + d.rise, hw = d.w / 2, W = 0.26, Dp = 0.3, sp = f + d.h, n = lod === 0 ? 10 : 6;
  m.paint(k.detail.style.wall);
  for (const s of [-1, 1]) { const a = Math.min(c + s * hw, c + s * (hw + W)); m.ebox(e, a, a + W, d.ground - 0.5, sp, 0, Dp, 3); }
  if (k.col) return;
  const P = (i: number, r: number): Q => { const t = (Math.PI * i) / n; return [c + Math.cos(t) * r, sp + Math.sin(t) * r]; };
  for (let i = 0; i < n; i++) {
    const a = P(i, hw), b = P(i + 1, hw), A = P(i, hw + W), B = P(i + 1, hw + W), mid = (Math.PI * (i + 0.5)) / n, dx = Math.cos(mid);
    front(k, e, [a, A, B, b], Dp);
    q(k, [at(e, ...a, 0), at(e, ...b, 0), at(e, ...b, Dp), at(e, ...a, Dp)], -e.tx * dx, -Math.sin(mid), -e.tz * dx);
    q(k, [at(e, ...A, 0), at(e, ...B, 0), at(e, ...B, Dp), at(e, ...A, Dp)], e.tx * dx, Math.sin(mid), e.tz * dx);
  }
  m.paint({ s: SURF.plain, c: d.color });
  front(k, e, Array.from({ length: n + 1 }, (_, i) => P(i, hw)), 0.2);
  m.paint(KEY);
  const y = sp + hw, K: Q[] = [[c - 0.09, y - 0.03], [c + 0.09, y - 0.03], [c + 0.14, y + W + 0.06], [c - 0.14, y + W + 0.06]];
  front(k, e, K, Dp + 0.04);
  if (!lod) for (let i = 0; i < 4; i++) {
    const a = K[i], b = K[(i + 1) % 4], dx = (a[0] + b[0]) / 2 - c;
    q(k, [at(e, ...a, Dp), at(e, ...b, Dp), at(e, ...b, Dp + 0.04), at(e, ...a, Dp + 0.04)], e.tx * dx, (a[1] + b[1]) / 2 - (y + W / 2), e.tz * dx);
  }
}

function flare(k: MassSite, e: Edge) {
  const { m, lod, detail } = k, y = k.mass.y1, slope = (detail.roof.top - y) / (e.len / 2), back = -1.25, o1 = 0.27;
  for (const s of [-1, 1]) {
    const c = s < 0 ? 0 : e.len, A = c - s * 0.6, ya = y + 0.6 * slope + 0.03, B = c + s * 0.5, yb = y - 0.3;
    const p: P3[] = [at(e, A, ya, back), at(e, B, yb, back), at(e, B, yb, o1), at(e, A, ya, o1)];
    m.paint(detail.style.roof); q(k, p, e.tx * s, 1, e.tz * s);
    if (lod === 2) continue;
    const u = p.map(([x, h, z]): P3 => [x, h - 0.12, z]);
    m.paint(TIMBER);
    q(k, u, 0, -1, 0);
    q(k, [p[2], p[3], u[3], u[2]], e.nx, 0, e.nz);
    q(k, [p[1], p[2], u[2], u[1]], e.tx * s, 0, e.tz * s);
    m.paint(detail.style.wall);
    const C: Q = [c + s * 0.4, yb - 0.06], E: Q = [c, y - 0.6], T0: Q = [c, y + 0.5];
    front(k, e, [E, C, [C[0], yb - 0.02], [A, ya - 0.08], T0], 0);
    q(k, [at(e, ...E, back), at(e, ...C, back), at(e, ...C, 0), at(e, ...E, 0)], e.tx * s, -1, e.tz * s);
  }
}

function walk(k: MassSite, d: Door) {
  const e = d.wall.e, n = k.lod ? 2 : 5;
  const G = (s: number, o: number, dy = k.lod ? 0.12 : 0.06): P3 => { const [x, , z] = at(e, d.s + s, 0, o); return [x, k.groundY(x, z) + dy, z]; };
  k.m.paint(WALK);
  for (let i = 0; i < n; i++) {
    const a = 1 + (9.1 * i) / n, b = 1 + (9.1 * (i + 1)) / n;
    q(k, [G(-0.65, a), G(0.65, a), G(0.65, b), G(-0.65, b)], 0, 1, 0);
    if (!k.lod) for (const s of [-1, 1]) q(k, [G(s * 0.65, a, -0.3), G(s * 0.65, b, -0.3), G(s * 0.65, b), G(s * 0.65, a)], e.tx * s, 0, e.tz * s);
  }
}

function westSide(model: Model) {
  const i = model.masses.findIndex((q) => q.part === 0), j = model.masses.findIndex((q) => q.part === 1);
  if (i < 0 || j < 0 || !model.detail) return undefined;
  const west = (n: number) => model.detail![n].walls.find((w) => !w.ring && w.e.nx < -0.99);
  const a = west(i), b = west(j);
  if (!a || !b || Math.abs(a.e.a[0] - b.e.a[0]) > 0.05 || b.e.b[1] <= a.e.b[1]) return undefined;
  return { i, j, a, b };
}

const FOOT = 0.6;
const WEST = new WeakMap<Wall, number>();

function clearWest(city: City, model: Model) {
  const W = westSide(model);
  if (!W) return;
  for (const w of [W.a, W.b]) {
    const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
    fit.cuts = [{ s0: 0, s1: w.e.len, y0: model.masses[W.i].y0 + FOOT, y1: 1e4 }];
  }
  const g = W.a.style.win;
  if (g.mode && g.sill > FOOT + 0.05) WEST.set(W.a, city.addStyle({ ...g, floorH: g.floorH - FOOT, sill: g.sill - FOOT }));
  const d = model.detail![W.j], R = d.roof, x = W.a.e.a[0], z = W.b.e.a[1];
  const tuck = (p: P3): P3 => (Math.abs(p[0] - x) < 0.02 && Math.abs(p[2] - z) < 0.02 ? [p[0] + 0.12, p[1] + (0.12 * (R.top - R.eave)) / ((model.masses[W.j].box.maxX - x) / 2), p[2]] : p);
  d.roof = { ...R, faces: R.faces.map((f) => f.map(tuck)), walls: R.walls.filter((g) => g.e.nz > -0.9) };
  if (d.gables) d.gables = d.gables.filter((g) => g.end.e.nz > -0.9);
}

function westWall(k: MassSite) {
  const W = westSide(k.model);
  if (!W) return;
  const { m, mass } = k, st = W.a.style, e = edgeAB(W.a.e.a, W.b.e.b), low = k.model.masses[W.j].y1, L = W.a.e.len;
  const id = WEST.get(W.a) ?? 0, fh = st.win.floorH;
  for (let f = 0; f < 2; f++) {
    const y = mass.y0 + f * fh;
    if (f) m.paint(st.wall, 0, k.gr).wall(e, 0, L, y, y + FOOT, 0, y - mass.y0);
    m.paint(st.wall, id, id ? L / 2 : k.gr).wall(e, 0, L, y + FOOT, y + fh, 0, 0);
  }
  m.paint(st.wall, 0, k.gr).wall(e, L, e.len, mass.y0 + FOOT, low, L, FOOT);
}

function build(k: MassSite) {
  if (!k.col && k.mass.part === 0) westWall(k);
  const d = D.mainDoor(k);
  if (d && (k.col || k.lod < 2)) {
    D.stoop(k, d, { width: 1.9, rails: 'none', color: STONE });
    archway(k, d);
    if (!k.col) walk(k, d);
  }
  if (d && !k.col) flare(k, d.wall.e);
  if (!k.col) for (const w of D.wallsFacing(k, 'S')) jetty(k, w);
  if (k.col || k.lod === 2) return;
  for (const w of D.wallsFacing(k, 'S')) {
    if (!k.lod) for (const b of w.fit?.bows ?? []) {
      k.m.paint(TIMBER);
      for (const L of b.faces) {
        if (!L || L.n < 2) continue;
        const y0 = L.y + L.win.sill, y1 = y0 + L.win.h;
        for (let i = 0; i < L.n; i++) { const x = b.s0 + L.a + (i + 0.5) * L.bw; k.m.wall(w.e, x - 0.04, x + 0.04, y0, y1, 0, 0, b.depth + 0.02); }
        if (b.y0 < k.mass.y0 + 1) k.m.ebox(w.e, b.s0, b.s1, y1 - 0.5, y1 - 0.4, b.depth - 0.05, b.depth + 0.04);
      }
    }
    if (k.mass.part !== 1) continue;
    const p = w.fit?.panels.find((q) => q.win);
    if (!p?.win) continue;
    const e = w.e, c = (p.s0 + p.s1) / 2, hw = p.win.w / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h;
    k.m.paint(TIMBER);
    for (const s of [-1, 1]) { const a = c + s * (hw + 0.06), b = c + s * (hw + 0.6); strip(k, e, Math.min(a, b), Math.max(a, b), y0, y1, 0.02); }
    strip(k, e, c - hw - 0.1, c + hw + 0.1, y1, y1 + 0.14, 0.02);
    k.m.ebox(e, c - hw - 0.08, c + hw + 0.08, y0 - 0.34, y0 - 0.04, 0, 0.34);
    if (!k.lod) for (const s of [-1, 1]) k.m.ebox(e, c + s * hw * 0.7 - 0.06, c + s * hw * 0.7 + 0.06, y0 - 0.55, y0 - 0.34, 0, 0.22);
  }
}

export default {
  id: 'osm:way/387284205',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true }); clearWest(city, model); },
  draw: build,
  collide: build,
} satisfies Site;
