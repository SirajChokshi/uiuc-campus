
import { layout } from '../model.ts';
import * as P from '../realism/mf-parts.ts';
import { L, R } from '../realism/mf-parts-core.ts';
import { site, type SiteKit } from '../realism/mf-site-kit.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { MODE, SURF, at, cloneStyle, material, shade, type Detail, type Edge, type MassSite, type P3, type Wall } from './_api.ts';
import { ARRIS, DEPTH, ENTRY_HALF, FALL, FLOOR, HEAD, LEAF_AT, LEAF_W, MOUTH, SILL, UP_ARRIS, WIN_AT, WIN_W, awning, courses, entry, plate, sashWindow, shopWindow } from './_bankier-apartments-front.ts';
import { BAYS, WALL_DORMERS, WEST_HALF, backWindow, boards, dormer, downspout, type Back, type Dormer } from './_bankier-apartments-house.ts';
import { GASKET, GRAIN, IRON, Pen, WHITE, colorAt, drop, laid, sf } from './_bankier-apartments-pen.ts';
import { SHINGLE, cap, caps, normalOf, shingles } from './_bankier-apartments-roof.ts';

const SOUTH_SHIFT = 0.9;
const sideOf = (e: Edge) => (e.nz < -0.9 ? 'N' : e.nx > 0.9 ? 'E' : e.nx < -0.9 ? 'W' : 'S');

interface Plan { wall: Wall; c: number; wins: [number, number][]; ups: [number, number][]; lo: number; hi: number; c0: number; c1: number; dormers: Dormer[]; backs: Map<Wall, Back[]> }
const plans = new WeakMap<Detail[], Plan>();

function refinish(k: MassSite) {
  const m = k.m, wall = k.detail.style.wall, done = new Set<number>();
  laid(m, k.mass.box, 0.5, (t) => {
    for (let j = 0; j < 3; j++) {
      const v = m.idx[t + j];
      if (m.c[v * 4 + 3] !== wall.s || done.has(v) || m.f[v * 10 + 9] !== 0) continue;
      done.add(v); m.f[v * 10 + 6] *= GRAIN; m.f[v * 10 + 7] *= GRAIN;
    }
    const v = m.idx[t];
    if (m.c[v * 4 + 3] === SURF.plain && m.f[v * 10 + 1] > k.top - 0.2 && m.f[v * 10 + 1] < k.top + 0.1 && m.f[m.idx[t + 1] * 10 + 1] > k.top - 0.2 && m.f[m.idx[t + 2] * 10 + 1] > k.top - 0.2) drop(m, t);
  });
}

function front(k: MassSite, plan: Plan) {
  const w = plan.wall, g = new Pen(k, w.e), wall = w.style.wall;
  g.fine = wall.s;
  k.castLight(g.world(plan.c, 1.9, 0.1), { color: 0xffd9a6, intensity: 1.1, range: 5 });
  plan.wins.forEach(([a, b]) => { shopWindow(g, wall, a, b); awning(g, a - 0.08, b + 0.08, false); });
  plan.ups.forEach(([a, b], i) => sashWindow(g, wall, a, b, plan.lo, plan.hi, i));
  entry(g, wall, plan.c);
  awning(g, plan.c - ENTRY_HALF - 0.08, plan.c + ENTRY_HALF + 0.08, true);
  if (k.lod > 1) return;
  courses(g, wall, plan.c0, plan.c1, plan.lo, plan.hi);
  plate(g, w.e.len - 0.25);
}

function seam(k: MassSite) {
  const strip = (z0: number, z1: number, h: number, len: number, pad: number) => {
    const p = (x: number, z: number): [number, number, number] => [x + (z + 318.3) * 0.014, k.groundY(x, z) + h, z];
    const x0 = -480.66 - pad, x1 = -480.32 + pad, n = Math.ceil((z1 - z0) / len);
    for (let i = 0; i < n; i++) { const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n; k.m.faceTo([p(x0, a), p(x1, a), p(x1, b), p(x0, b)], 0, 1, 0); }
  };
  k.m.paint(sf(0x9f998e, SURF.concrete));
  strip(-318.5, -317.55, 0.024, 0.9, 0.03);
  strip(-316.5, -313.12, 0.024, 0.7, 0.03);
  strip(-318.6, -312.9, -0.12, 3, 0.5);
}

function flanks(k: MassSite) {
  const y = k.top, ws = k.detail.walls.filter((w) => w.ring === 0), deck = k.mass.y1 - k.model.base, top = y - k.model.base;
  const open = (w: Wall, s: number) => w.runs.some((r) => r.hide <= y - 0.3 && r.s0 <= s + 0.05 && r.s1 >= s - 0.05);
  for (const [i, w] of ws.entries()) {
    const g = new Pen(k, w.e), prev = ws[(i + ws.length - 1) % ws.length], next = ws[(i + 1) % ws.length];
    g.fine = w.style.wall.s;
    for (const r of w.runs) {
      if (r.hide > y - 0.3) {
        const a = r.s0 - (r.s0 < 0.05 && !open(prev, prev.e.len) ? 0.42 : 0), b = r.s1 + (r.s1 > w.e.len - 0.05 && !open(next, 0) ? 0.42 : 0);
        g.use(k.detail.style.deck, 0.9);
        g.quad([a, deck, -0.39, b, deck, -0.39, b, top + 0.06, -0.39, a, top + 0.06, -0.39], 0, 0, -1, 0.6, 0.9);
        g.flat(a, b, top + 0.06, -0.39, 0.12, 1, 0.9);
        g.side(a, deck, top + 0.06, -0.39, 0.12, -1, 0.8); g.side(b, deck, top + 0.06, -0.39, 0.12, 1, 0.8);
        continue;
      }
      const m0 = r.s0 < 0.05 && open(prev, prev.e.len) ? 1 : 0, m1 = r.s1 > w.e.len - 0.05 && open(next, 0) ? 1 : 0;
      g.use(WHITE).band(r.s0, r.s1, top - 0.2, top + 0.05, 0.06, -0.38, false, m0, m1);
      if (!k.lod) {
        g.quad([r.s0 + m0 * 0.38, deck, -0.38, r.s1 - m1 * 0.38, deck, -0.38, r.s1 - m1 * 0.38, top + 0.05, -0.38, r.s0 + m0 * 0.38, top + 0.05, -0.38], 0, 0, -1, 0.7, 0.9);
        for (const [s, d, m] of [[r.s0, -1, m0], [r.s1, 1, m1]]) if (!m) g.face([[s, deck, 0], [s, top - 0.235, 0], [s, top - 0.2, 0.06], [s, top + 0.05, 0.06], [s, top + 0.05, -0.38], [s, deck, -0.38]], [d, 0, 0], 0.9);
      }
      if (!g.close) continue;
      g.use(WHITE, 0.95);
      const n = Math.floor((r.s1 - r.s0) / 3);
      for (let j = 1; j <= n; j++) { const s = r.s0 + ((r.s1 - r.s0) * j) / (n + 1); g.front(s - 0.04, s + 0.04, top - 0.2, top + 0.05, 0.066); }
    }
  }
  const w = ws.find((q) => q.e.nz > 0.9);
  if (!w || k.lod) return;
  const g = new Pen(k, w.e), on = (x: number, z: number): [number, number] => [(x - w.e.a[0]) * w.e.tx + (z - w.e.a[1]) * w.e.tz, (x - w.e.a[0]) * w.e.nx + (z - w.e.a[1]) * w.e.nz];
  for (const [x, z] of [[-492.3, -322.3], [-485.8, -322.0], [-480.2, -322.4]]) {
    const [s, o] = on(x, z);
    g.use(sf(0x6d6862, SURF.metal)).lathe(s, o, [[0.3, deck], [0.3, deck + 0.03], [0.14, deck + 0.05], [0.14, deck + 0.16], [0.24, deck + 0.18], [0.22, deck + 0.26], [0, deck + 0.32]], 8);
  }
  const [s0, o0] = on(-493.8, -324.6), [s1, o1] = on(-491.05, -327.7);
  g.use(sf(0x5a5652, SURF.membrane)).flat(s0, s1, deck + 0.02, o0, o1, 1);
}

function stripCaps(k: MassSite) {
  const m = k.m, R0 = k.detail.roof, tones = [shade(SHINGLE.c, 1.05), shade(SHINGLE.c, 0.95)];
  laid(m, k.mass.box, 1, (t) => {
    const v = m.idx[t];
    if (m.f[v * 10 + 9] !== FIN.enamel || m.c[v * 4 + 3] !== SURF.plain) return;
    const c = colorAt(m, v);
    const r = c >> 16, b = c & 255, g = (c >> 8) & 255;
    if (tones.some((q) => { const f = r / (q >> 16); return f > 0.4 && f < 1.02 && Math.abs(((q >> 8) & 255) * f - g) < 2.5 && Math.abs((q & 255) * f - b) < 2.5; })
      && [0, 1, 2].some((j) => m.f[m.idx[t + j] * 10 + 1] > R0.eave + 0.5)) drop(m, t);
  });
}

function* house(k: MassSite, plan: Plan) {
  const lap = material('siding_fiber_cement_lap', '#e6e2d8', sf(0xe6e2d8, SURF.siding));
  if (k.lod === 0 && k.fine) {
    const R0 = k.detail.roof;
    stripCaps(k);
    for (const f of R0.faces) {
      const south = f.every((p) => p[2] > -329.1);
      shingles(k.m, f, k.close && south ? 5 : 0);
    }
    for (const { q } of R0.eaves) {
      shingles(k.m, q);
      const n = normalOf(q);
      const corner = (p: P3) => Math.abs(Math.abs(p[0] + 485.8) - 5.2) < 0.05 && Math.abs(Math.abs(p[2] + 330.25) - 4.85) < 0.05;
      if (corner(q[0])) cap(k.m, q[0], q[3], q[1], q[2], n);
      if (corner(q[1])) cap(k.m, q[1], q[2], q[0], q[3], n);
    }
    for (const f of R0.faces) caps(k.m, f);
  }
  yield;
  for (const D of plan.dormers) dormer(k, D, lap);
  yield;
  for (const [wall, list] of plan.backs) {
    const g = new Pen(k, wall.e), side = sideOf(wall.e);
    for (const b of list) backWindow(g, b);
    if (k.lod > 1) continue;
    const end = wall.runs[0].s1, whole = end > wall.e.len - 0.1, eave = k.detail.roof.eave - g.base - 0.5;
    if (g.close) {
      if (side in WALL_DORMERS) {
        const a = WALL_DORMERS[side] - WEST_HALF, b = WALL_DORMERS[side] + WEST_HALF;
        boards(g, 0.08, a, list, 0.54, eave); boards(g, a, b, list, 0.54, eave + 1.6); boards(g, b, end, list, 0.54, eave);
      } else boards(g, 0.08, end - 0.08, list, 0.54, eave);
    }
    if (side === 'N') downspout(g, 10.1);
    if (side === 'E') downspout(g, 9.4);
    if (side === 'W') downspout(g, 6.8);
    g.use(WHITE);
    g.block(-0.04, 0.11, 0.5, eave, 0, 0.04, 0, 1, L);
    if (whole) g.block(end - 0.11, end + 0.04, 0.5, eave, 0, 0.04, 0, 1, R);
  }
  if (k.lod) return;
  const w = k.detail.walls.find((q) => q.e.nz > 0.9);
  if (!w) return;
  const g = new Pen(k, w.e);
  for (const [x, z] of [[-489.0, -327.2], [-482.3, -327.0]]) {
    const y = k.detail.roof.heightAt(x, z) - g.base, s = x - w.e.a[0], o = z - w.e.a[1];
    g.use(sf(0x3c3a38)).lathe(s, o, [[0.17, y - 0.2], [0.07, y + 0.12], [0.06, y + 0.16]], 8);
    g.use(WHITE).lathe(s, o, [[0.045, y + 0.1], [0.045, y + 0.45], [0.035, y + 0.45]], 8);
    g.use(GASKET).lathe(s, o, [[0.036, y + 0.44], [0, y + 0.44]], 8);
  }
  const top = k.detail.roof.top - g.base, s = -485.8 - w.e.a[0], o = -330.4 - w.e.a[1];
  g.use(sf(0xa9abaa, SURF.metal)).bar([s, top, o], [s, top + 1.8, o], 0.04);
  for (const [dx, dz] of [[0.5, 0], [-0.25, 0.43], [-0.25, -0.43]]) g.bar([s + dx, top, o + dz], [s, top + 0.8, o], 0.025);
}

function fittings(k: SiteKit) {
  if (k.raw.col) return;
  const block = k.masses.find((m) => m.part === 0);
  if (!block) return;
  for (const [x, z] of [[-493.0, -325.6], [-492.2, -326.9]]) {
    P.condenser(k, x, z, { y: block.top, width: 0.8, h: 0.8 });
    k.beam(IRON, [x + 0.4, block.top + 0.2, z], [-491, block.top + 0.2, z], 0.06);
  }
}

export default site({
  id: 'osm:way/556585157',

  arrange(_city, model, reg) {
    const mi = model.masses.findIndex((q) => q.part === 0), d = model.detail?.[mi];
    const w = d?.walls.find((q) => q.e.nz > 0.9 && q.e.len > 12), recess = w?.fit?.panels.find((p) => p.entered);
    if (!d || !w || !recess || !w.style.ground || w.taken.length) return;
    const c = w.e.len / 2, Y = model.base;
    const st = cloneStyle(w.style), up = st.win;
    st.ground!.win = { ...st.ground!.win, mode: MODE.none };
    st.win = { ...st.win, mode: MODE.none };
    reg(d, st);
    if (d.style === w.style) d.style = st;
    else { d.style = cloneStyle(d.style); d.style.ground!.win = { ...d.style.ground!.win, mode: MODE.none }; }
    w.style = st;
    model.b = { ...model.b, yearBuilt: 2022 };
    const [n, bw, a] = layout(0, w.e.len, st.bay, st.margin, up, w.bays && w.bays > 0 ? w.bays : 0);
    const lo = st.ground!.h + up.sill, hi = lo + up.h, wins: [number, number][] = [-1, 1].map((k) => [c + k * WIN_AT - WIN_W / 2, c + k * WIN_AT + WIN_W / 2]);
    const ups: [number, number][] = Array.from({ length: n }, (_, i) => [a + (i + 0.5) * bw - up.w / 2, a + (i + 0.5) * bw + up.w / 2]);
    const dormers: Dormer[] = [], backs = new Map<Wall, Back[]>();
    plans.set(model.detail!, { wall: w, c, wins, ups, lo, hi, c0: a + (bw - up.w) / 2, c1: a + n * bw - (bw - up.w) / 2, dormers, backs });
    w.fit!.cuts = [
      { s0: c - ENTRY_HALF - ARRIS, s1: c + ENTRY_HALF + ARRIS, y0: -1e4, y1: Y + MOUTH + ARRIS },
      ...wins.map(([s0, s1]) => ({ s0: s0 - ARRIS, s1: s1 + ARRIS, y0: Y + SILL - FALL - ARRIS, y1: Y + HEAD + ARRIS })),
      ...ups.map(([s0, s1]) => ({ s0: s0 - UP_ARRIS, s1: s1 + UP_ARRIS, y0: Y + lo - UP_ARRIS, y1: Y + hi + UP_ARRIS })),
    ];
    Object.assign(recess, { s0: c - ENTRY_HALF - 0.02, s1: c + ENTRY_HALF + 0.02, y1: Y + MOUTH + ARRIS + 0.04, depth: -DEPTH - 0.15 });
    recess.holes = [{ s0: recess.s0 - 1, s1: recess.s1 + 1, y0: -1e4, y1: 1e4 }];

    for (const o of model.doors ?? []) if (o.wall === w) Object.assign(o, { s: c + LEAF_AT, w: LEAF_W, kind: 'store', seat: -DEPTH - 0.7, rise: FLOOR });

    const hi2 = model.masses.findIndex((q) => q.part === 1), h = model.detail![hi2];
    if (!h) return;
    const eaves = h.roof.eaves, east = eaves.find((q) => Math.abs(q.q[0][0] + 480.6) < 0.05 && Math.abs(q.q[1][0] + 480.6) < 0.05), west = eaves.find((q) => Math.abs(q.q[0][0] + 491) < 0.05 && Math.abs(q.q[1][0] + 491) < 0.05);
    if (eaves.length === 3 && east && west) h.roof.eaves = [...eaves, { q: [west.q[1], east.q[0], east.q[3], west.q[2]], rake: false }];
    const blank = (st0: typeof st) => {
      const bare = cloneStyle(st0);
      bare.win = { ...bare.win, mode: MODE.none };
      if (bare.ground) bare.ground.win = { ...bare.ground.win, mode: MODE.none };
      reg(h, bare);
      return bare;
    };
    const was = h.style, bare = blank(was);
    h.style = bare;
    for (const q of h.walls) {
      q.style = q.style === was ? bare : blank(q.style);
      const bays = BAYS[sideOf(q.e)];
      if (!bays) continue;
      const list = bays.map(([m, bw0, y0, y1, n0]): Back => ({ s0: m - bw0 / 2, s1: m + bw0 / 2, y0, y1, n: n0 }));
      backs.set(q, list);
    }
    for (const q of h.walls) {
      const side = sideOf(q.e), walled = side in WALL_DORMERS, D = q.fit?.dormers[0];
      if (!D && !walled) continue;
      const front = q.e.nz > 0.9, m = front ? (D!.s0 + D!.s1) / 2 + SOUTH_SHIFT : WALL_DORMERS[side];
      const H = (inset: number) => { const [x, , z] = at(q.e, m, 0, -inset); return h.roof.heightAt(x, z); };
      const inset = front ? 0.1 : 0, pitch = H(1.1) - H(0.1);
      if (pitch > 0.3) dormers.push({ wall: q, c: m, half: front ? 1.25 : WEST_HALF, o: -inset, foot: (front ? H(inset) : h.roof.eave) - Y, head: (front ? H(inset) + 1.5 : h.roof.eave + 1.1) - Y, pitch, front });
      q.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
      const eave = side === 'E' ? east : west;
      if (!front && eave) {
        q.fit.crossings = [...q.fit.crossings, [m - WEST_HALF, m + WEST_HALF]];
        const [p, r, u, v] = eave.q, za = q.e.a[1] + (m - WEST_HALF) * q.e.tz, zb = q.e.a[1] + (m + WEST_HALF) * q.e.tz;
        const to = (a: P3, z: number): P3 => [a[0], a[1], z];
        h.roof.eaves = h.roof.eaves.flatMap((e) => (e === eave ? [{ ...e, q: [p, to(r, za), to(u, za), v] }, { ...e, q: [to(p, zb), r, u, to(v, zb)] }] : [e]));
      }
      q.fit.dormers = [];
    }
    h.style.roof = { c: SHINGLE.c, s: SURF.membrane };
    for (const q of h.walls) {
      q.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] };
      q.fit.cuts = [...q.fit.cuts, { s0: 0, s1: q.e.len, y0: 900, y1: 901 }];
    }
  },

  *draw(k) {
    const plan = plans.get(k.model.detail!);
    if (!plan) return;
    if (k.mass.part === 0) {
      if (k.lod < 2) refinish(k);
      front(k, plan);
      yield;
      if (k.lod < 2) seam(k);
      if (k.lod < 2) flanks(k);
    } else if (k.mass.part === 1) yield* house(k, plan);
  },

  build(k) {
    const plan = plans.get(k.raw.model.detail!);
    if (plan) fittings(k);
  },
});
