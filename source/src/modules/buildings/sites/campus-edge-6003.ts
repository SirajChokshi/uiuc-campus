

import type { Site as UnloadSite } from './_api.ts';
import { at, material, mixc, MODE, shade, SURF, type City, type Detail, type Door, type Edge, type MassSite, type Model, type P3, type Reg, type Site, type Style, type Surf, type Wall, type XZ } from './_api.ts';
import type { Fit } from '../place.ts';
import { offsetRing } from '../poly.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as Rails from '../realism/mf-craft-rails.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { ALL, B, Brush, hash, L, paint as sf, R, T } from '../realism/mf-parts-core.ts';

interface Block {
  id: string;
  outer: 'E' | 'W';
  cross: 'N' | 'S';
  long: boolean;
  units: string[];
  planters?: XZ[];
}

const FLOOR_Y = 7.1;
const GROUND = 3.4, STOREY = 3.15, SILL = 0.3, WIN_H = 2.15, LOW_SILL = 0.45, LOW_H = 2.1;
const BELT = 2.86;
const TOP = 10.5, LOW_TOP = 9.95, DECK = 9.7;
const BACK = 0.3, REVEAL = 0.2;
const INNER = -0.62;
const FOOT = -3.2;
const WIDTH = [0, 0.95, 1.8, 2.65];
const DOOR_W = 1.8, DOOR_H = 2.74;

const BLACK = sf(0x26282a), CAP = sf(0x2c2e30, SURF.metal), CAPFACE = sf(0x2e3032);
const STONE = sf(0x8f877a), PLINTH = sf(0xa39e94, SURF.concrete_board), WALK = sf(0xa6a39b, SURF.concrete), JOINT = sf(0x6f695f);
const PANEL = sf(0xe4e5e1), GRID = sf(0x2a2c2e), GLOW = sf(0xffe2b8, SURF.lamp), GALV = sf(0xa9adb0, SURF.metal);
const PLANT = sf(0x8f918e, SURF.metal), GRILLE = sf(0x3a3c3d, SURF.louver), LINING = sf(0xb8b8b4, SURF.membrane);
const CEDAR = sf(0xa98458), SOIL = sf(0x4a3b2e, SURF.gravel);

type Skin = 'grey' | 'dark' | 'brick' | 'strip';
interface Skins { grey: Surf; dark: Surf; brick: Surf; strip: Surf; paver: Surf }
interface Opening { s0: number; s1: number; y0: number; y1: number; n: number; cell: number }
interface Zone { s0: number; s1: number; y0: number; y1: number; o: number; skin: Skin; holes: Opening[] }
interface Entry { s: number; floor: number; o: number; door?: Door }
interface Side { w: Wall; e: Edge; zones: Zone[]; entry?: Entry; meters?: number; spout?: number; kind: 'street' | 'court' | 'end' }
interface Plan { skins: Skins; sides: Side[]; seed: number; podium: Podium }

const plans = new WeakMap<Detail[], Plan>();
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

const GREY = 0x747d86, CHARCOAL = 0x4f5052;
const GRAIN_ACROSS = 1.3, GRAIN_ALONG = 0.05;
const skins = (): Skins => ({
  grey: material('siding_board_batten', '#747d86', sf(GREY, SURF.siding)),
  dark: sf(CHARCOAL),
  brick: material('brick_charcoal', '#45413f', sf(0x45413f, SURF.brick_charcoal)),
  strip: PANEL,
  paver: material('limestone_coursed', '#a4a5a1', sf(0xa4a5a1, SURF.stone)),
});

function bare(st: Style, wall: Surf) {
  st.wall = wall; st.exact = true; st.pattern = 'none'; st.bays = undefined;
  st.win = { ...st.win, mode: MODE.none, slab: undefined };
  st.ground = undefined; st.top = undefined; st.second = undefined; st.glass = undefined;
  st.bands = false; st.cornice = 0; st.plinthH = 0; st.baseCourse = false; st.parapet = 0;
  st.trim = CAP; st.trimGiven = false;
  st.feat = new Set(['no_sign', 'no_clutter', 'no_cornice']);
}

function windowOpts(n: number, z: Zone, sk: Skins): CW.WindowOpts {
  const brick = z.skin === 'brick';
  return {
    mount: 'open', o: z.o, depth: REVEAL, frame: BLACK, frameW: 0.085, mullion: 0.1, trim: BLACK,
    lights: Array.from({ length: n }, (_, i) => ({ bar: 0.08, stack: [{ share: 0.42, kind: i === n - 1 ? 'casement' : 'fixed' }, { share: 0.58, kind: 'fixed' }] })),
    reveal: brick ? sk.brick : BLACK, sill: 'metal', casing: brick ? 0 : 0.07,
    blinds: 0.12, blindSurf: 0x8f8d88, lit: 0.5, glass: 0x1c242b,
  };
}

const facing = (e: Edge) => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');


function spread(a: number, b: number, ns: number[]): [number, number][] {
  const used = ns.reduce((t, n) => t + WIDTH[n], 0), gap = (b - a - used) / (ns.length + 1);
  let x = a + gap;
  return ns.map((n) => { const c = x + WIDTH[n] / 2; x += WIDTH[n] + gap; return [c, n]; });
}

function layout(b: Block, w: Wall, cell: () => number): Side {
  const e = w.e, len = e.len, f = facing(e), zones: Zone[] = [];
  const holes = (cols: [number, number][], rows: number[]) => cols.flatMap(([c, n]) => rows.map((j) => {
    const y0 = j ? GROUND + (j - 1) * GROUND + SILL : LOW_SILL;
    return { s0: c - WIDTH[n] / 2, s1: c + WIDTH[n] / 2, y0, y1: y0 + (j ? WIN_H : LOW_H), n, cell: cell() };
  }));
  const zone = (s0: number, s1: number, y0: number, y1: number, o: number, skin: Skin, h: Opening[] = []) => { zones.push({ s0, s1, y0, y1, o, skin, holes: h }); };
  const up = [1, 2];

  if (f === 'E' || f === 'W') {
    const mid = len / 2, half = 1.2, m0 = mid - half, m1 = mid + half, core: [number, number][] = [[mid, 2]];
    const street = f === b.outer;
    const door: Opening = { s0: mid - DOOR_W / 2, s1: mid + DOOR_W / 2, y0: 0, y1: DOOR_H, n: 0, cell: 0 };
    const side: Side = { w, e, zones, kind: street ? 'street' : 'court', entry: { s: mid, floor: 0, o: -0.16 } };
    if (street) {
      const left = spread(0, m0, [3, 2]), right = spread(m1, len, [3, 2]);
      const cutR = (right[0][0] + right[1][0]) / 2;
      zone(0, len, 0, GROUND, 0, 'brick', [...holes([...left, ...right], [0]), door]);
      zone(0, m0, GROUND, TOP, 0, 'grey', holes(left, up));
      zone(m0, m1, GROUND, LOW_TOP, -BACK, 'dark', holes(core, up));
      zone(m1, cutR, GROUND, TOP, 0, 'grey', holes(right.slice(0, 1), up));
      zone(cutR, len, GROUND, TOP, 0, 'dark', holes(right.slice(1), up));
    } else {
      const outer = b.long ? [1, 2, 3] : [1, 3];
      const left = spread(0.5, m0, outer), right = spread(m1, len - 0.5, [...outer].reverse());
      zone(0, len, 0, BELT, 0, 'dark', [...holes([...left, ...right], [0]), door]);
      zone(0, m0, BELT, TOP, 0, 'grey', holes(left, up));
      zone(m0, m1, BELT, LOW_TOP, -BACK, 'grey', holes(core, up));
      zone(m1, len, BELT, TOP, 0, 'grey', holes(right, up));
      side.spout = (left[0][0] + WIDTH[left[0][1]] / 2 + left[1][0] - WIDTH[left[1][1]] / 2) / 2;
    }
    return side;
  }

  const flip = (b.outer === 'E') === (e.tx > 0);
  const X = (t: number) => (flip ? len - t : t);
  const span = (t0: number, t1: number): [number, number] => (flip ? [len - t1, len - t0] : [t0, t1]);
  const t0 = len * 0.5, t1 = t0 + 1.95;
  const north = f === 'N' && b.cross === 'S';
  const side: Side = { w, e, zones, kind: 'end' };
  const [o0, o1] = span(0, t0), [i0, i1] = span(t1, len), [g0, g1] = span(t0, t1);
  const oc: [number, number][] = [[X(t0 / 2), north ? 3 : 2]];
  const ic: [number, number][] = [[X((t1 + len) / 2 + (north ? 0 : -0.15)), f === 'S' && b.cross === 'N' ? 3 : 2]];
  const low = BELT;
  zone(o0, o1, 0, GROUND, 0, 'brick', holes(oc, [0]));
  zone(o0, o1, GROUND, TOP, 0, north ? 'grey' : 'dark', holes(oc, up));
  zone(g0, g1, 0, LOW_TOP, -0.22, 'strip');
  zone(i0, i1, 0, low, 0, 'dark', holes(ic, [0]));
  zone(i0, i1, low, TOP, 0, 'grey', holes(ic, up));
  if (f === b.cross) side.meters = (g0 + g1) / 2;
  return side;
}

function arrange(b: Block, city: City, m: Model, reg: Reg) {
  const d = m.detail![0], q = m.masses[0], own = d.style.win, sk = skins();
  const plan: Plan = { skins: sk, sides: [], seed: own.seed, podium: podium(b, city) };
  bare(d.style, sk.grey); reg(d, d.style);
  d.elements = [];
  d.roof = { ...d.roof, flatY: FLOOR_Y + DECK, flat: d.roof.flat.map((p) => [offsetRing(p[0], INNER + 0.05), ...p.slice(1)]) };
  let n = Math.floor(own.seed) % 17;
  for (const w of d.walls) {
    w.style = d.style; w.bays = undefined;
    fitOf(w).cuts.push({ s0: -1, s1: w.e.len + 1, y0: q.y0 - 10, y1: q.y1 + 10 });
    fitOf(w).panels = [];
    const side = layout(b, w, () => n++);
    plan.sides.push(side);
    const en = side.entry;
    if (!en) continue;
    const door = m.doors!.find((o) => o.wall === w);
    en.door = door;
    if (door) {
      door.s = en.s; door.kind = 'store'; door.w = DOOR_W; door.h = DOOR_H; door.color = BLACK.c; door.leaf = 'glass'; door.ramp = false; door.shade = undefined; door.hood = undefined;
      door.ground = FLOOR_Y - 0.1; door.rise = 0.1;
    }
  }
  plans.set(m.detail!, plan);
}


function sweep(k: MassSite) {
  const { f, idx, c } = k.m, B0 = k.mass.box, top = FLOOR_Y + DECK;
  const inside = (i: number) => { const q = i * 10; return f[q] > B0.minX - 1.5 && f[q] < B0.maxX + 1.5 && f[q + 2] > B0.minZ - 1.5 && f[q + 2] < B0.maxZ + 1.5 && f[q + 1] > FLOOR_Y - 4 && f[q + 1] < top + 2; };
  for (let t = k.m.ni - 3, miss = 0; t >= 0 && miss < 400; t -= 3) {
    const i = idx[t];
    if (!inside(i) || !inside(idx[t + 1]) || !inside(idx[t + 2])) { miss++; continue; }
    miss = 0;
    if (Math.abs(f[i * 10 + 1] - top) < 0.005 && f[i * 10 + 4] > 0.9 && c[i * 4 + 3] === k.detail.style.deck.s) continue;
    idx[t + 1] = idx[t + 2] = i;
  }
}

let unloadHeld0: Brush | undefined;
const unloadGet0 = (): Brush => (unloadHeld0 ??= new Brush());
function pen(k: MassSite, e: Edge, y: number) {
  const g = unloadGet0();
  g.on(k.m, e); g.base = y; g.off = 0; g.col = false;
  g.lod = k.lod > 0 ? Math.min(2, k.lod) : k.fine ? 0 : 1; g.hi = g.lod === 0; g.close = g.hi && k.close;
  k.m.style = 0; k.m.bay = 0;
  return g;
}

const level = (g: Brush, s0: number, s1: number, y: number, o0: number, o1: number, up = 1, a = 1, c = a) => g.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, up, 0, a, c);
const cheek = (g: Brush, s: number, y0: number, y1: number, o0: number, o1: number, dir: number, a = 1, c = a) => g.quad([s, y0, o0, s, y1, o0, s, y1, o1, s, y0, o1], dir, 0, 0, a, c);
const rear = (g: Brush, s0: number, s1: number, y0: number, y1: number, o: number, a = 0.85) => g.quad([s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o], 0, 0, -1, a);

function windows(k: MassSite, P: Plan, S: Side) {
  const host = CW.on(k, S.w), dy = FLOOR_Y - k.model.base, seen = new Map<string, CW.WindowOpts>();
  for (const z of S.zones) for (const h of z.holes) {
    if (!h.n) continue;
    const key = `${h.n}${z.skin}${z.o}`;
    let o = seen.get(key);
    if (!o) seen.set(key, (o = windowOpts(h.n, z, P.skins)));
    CW.window(host, { s0: h.s0, s1: h.s1, y0: h.y0 + dy, y1: h.y1 + dy }, o);
  }
}

const COURSE = 0.17;
function lap(g: Brush, s0: number, s1: number, y0: number, y1: number, o: number, ao: number) {
  if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
  const m = g.m;
  if (!g.close) {
    const k = 0.09 / COURSE;
    g.use(sf(CHARCOAL)); m.style = FINISH.floor;
    const v = (s: number, y: number) => g.v(s, y, o, 0, 0, 1, ao, s * k, y * k);
    m.q(v(s0, y0), v(s1, y0), v(s1, y1), v(s0, y1));
    m.style = 0;
    return;
  }
  const fine = y1 < BELT + 0.01, run = fine ? 3.2 : 1e4;
  for (let i = Math.floor(y0 / COURSE + 1e-6); i * COURSE < y1 - 1e-4; i++) {
    const f = i * COURSE, a = Math.max(y0, f), c = Math.min(y1, f + COURSE);
    const line = fine ? Math.min(c, Math.max(a, f + COURSE - 0.016)) : c;
    const off = fine ? hash(i, 5) * run : 0;
    for (let j = Math.floor((s0 + off) / run); j * run - off < s1 - 1e-4; j++) {
      const p = Math.max(s0, j * run - off), q = Math.min(s1, (j + 1) * run - off);
      const du = hash(i, j + 7) * 9, dv = hash(i, j + 11) * 9;
      const v = (s: number, y: number, t: number) => g.v(s, y, o, 0, 0.08, 1, t, dv + s * GRAIN_ALONG, du + (y - f) * GRAIN_ACROSS);
      const dim = (y: number) => ao * (1 - (fine ? 0.3 : 0.6) * ((y - f) / COURSE));
      const tone = shade(CHARCOAL, (fine ? 1.02 : 0.94) * (0.94 + 0.12 * hash(i, j + 3)));
      if (line - a > 1e-3) { g.paint(tone, SURF.gravel); m.q(v(p, a, dim(a)), v(q, a, dim(a)), v(q, line, dim(line)), v(p, line, dim(line))); }
      if (c - line > 1e-3) { g.paint(shade(CHARCOAL, 0.55), 0); m.q(v(p, line, ao * 0.6), v(q, line, ao * 0.6), v(q, c, ao * 0.6), v(p, c, ao * 0.6)); }
    }
  }
}

function battens(g: Brush, skin: Surf, s0: number, s1: number, y0: number, y1: number, o: number, ao: number) {
  if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
  const m = g.m;
  g.use(skin); m.style = FIN.slope;
  const v = (s: number, y: number) => g.v(s, y, o, 0, 0, 1, ao, s, y);
  m.q(v(s0, y0), v(s1, y0), v(s1, y1), v(s0, y1));
  m.style = 0;
}

function cast(g: Brush, skin: Surf, a: [number, number], c: [number, number], lo: number, hi: number, ns: number, no: number, foot = lo) {
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]), m = g.m;
  if (L < 1e-3 || hi - lo < 1e-3) return;
  const ux = (c[0] - a[0]) / L, uz = (c[1] - a[1]) / L;
  if (!g.hi) { g.use(skin); g.q([a[0], foot, a[1]], [c[0], foot, c[1]], [c[0], hi, c[1]], [a[0], hi, a[1]], [ns, 0, no], 0.75, 1); return; }
  const flip = (ux * no - uz * ns) < 0;
  const n = Math.max(1, Math.round(L / (g.close ? 0.6 : 1.4))), seed = Math.round(a[0] * 3 + a[1] * 7 + g.e.a[0]);
  const H = hi - lo, rows = g.close ? [0, 0.22, 0.5, 0.8, 1] : [0, 0.4, 1];
  const slow = (x: number, k: number) => { const i = Math.floor(x), t = x - i, e = t * t * (3 - 2 * t); return hash(i, k) * (1 - e) + hash(i + 1, k) * e; };
  const first = m.nv;
  for (let i = 0; i <= n; i++) {
    const t = (L * i) / n, x = a[0] + ux * t, z = a[1] + uz * t;
    const streak = Math.max(0, slow(t * 0.9, seed) - 0.5) * 1.8, grime = 0.6 + 0.8 * slow(t * 0.6, seed + 9), patch = slow(t * 0.3, seed + 4) - 0.5;
    for (const r of rows) {
      const y = lo + H * r, down = hi - y, up = y - lo;
      const dirt = Math.min(1, Math.max(0, 1 - up / (Math.min(0.5, H * 0.6) * grime)) * 0.8 + streak * Math.max(0, 1 - down / 0.8) * 0.8);
      g.paint(mixc(shade(skin.c, 1 + patch * 0.16), 0x5f5a50, dirt * 0.65), skin.s);
      g.v(x, y, z, ns, 0, no, 1 - dirt * 0.25, (x * ux + z * uz), y);
    }
  }
  const R = rows.length;
  for (let i = 0; i < n; i++) for (let r = 0; r < R - 1; r++) {
    const p = first + i * R + r, q = p + R;
    if (flip) m.q(p, p + 1, q + 1, q); else m.q(p, q, q + 1, p + 1);
  }
  if (foot < lo - 1e-3) { g.use(sf(mixc(skin.c, 0x5f5a50, 0.45), skin.s)); g.q([a[0], foot, a[1]], [c[0], foot, c[1]], [c[0], lo, c[1]], [a[0], lo, a[1]], [ns, 0, no], 0.75); }
}

function pierced(g: Brush, z: Zone, o: number, ao: number, put = (a: number, c: number, y0: number, y1: number) => g.front(a, c, y0, y1, o, ao)) {
  const hs = [...z.holes].sort((p, q) => p.s0 - q.s0 || p.y0 - q.y0);
  let x = z.s0;
  for (let i = 0; i < hs.length;) {
    const a = hs[i].s0, c = hs[i].s1;
    put(x, a, z.y0, z.y1);
    let y = z.y0;
    for (; i < hs.length && hs[i].s0 === a; i++) { put(a, c, y, hs[i].y0); y = hs[i].y1; }
    put(a, c, y, z.y1);
    x = c;
  }
  put(x, z.s1, z.y0, z.y1);
}

function lintel(g: Brush, z: Zone, h: Opening) {
  const { s0, s1, y1, n } = h, o = z.o, cw = (s1 - s0) / n;
  if (z.skin !== 'brick' || g.lod > 1) return;
  g.use(STONE);
  if (!g.hi) { g.front(s0 - 0.15, s1 + 0.15, y1, y1 + 0.2, o + 0.03); return; }
  g.block(s0 - 0.16, s1 + 0.16, y1, y1 + 0.21, o, o + 0.025, 0.008);
  if (g.close) { g.use(JOINT); for (let i = 1; i < n; i++) g.front(s0 + i * cw - 0.006, s0 + i * cw + 0.006, y1 + 0.01, y1 + 0.2, o + 0.028); }
}

function strip(g: Brush, z: Zone) {
  const { s0, s1, y0, y1, o } = z, mid = (s0 + s1) / 2, rows = 7, step = (y1 - y0) / rows;
  g.use(PANEL).front(s0, s1, y0, y1, o, 0.95);
  if (g.lod > 1) return;
  g.use(GRID);
  const t = 0.11, f = o + 0.06;
  if (g.hi) {
    g.post(mid, t, y0, y1, f, o);
    g.post(s0 + t / 2, t, y0, y1, f, o); g.post(s1 - t / 2, t, y0, y1, f, o);
    g.rail(y0 + t / 2, t, s0 + t, s1 - t, f - 0.004, o);
    for (let i = 1; i < rows; i++) { g.rail(y0 + i * step, t, s0 + t, mid - t / 2, f - 0.004, o); g.rail(y0 + i * step, t, mid + t / 2, s1 - t, f - 0.004, o); }
  } else {
    g.front(mid - 0.07, mid + 0.07, y0, y1, f);
    for (let i = 1; i < rows; i++) g.front(s0, s1, y0 + i * step - 0.07, y0 + i * step + 0.07, f + 0.005);
  }
}

function coping(g: Brush, s0: number, s1: number, y: number, o: number, extL: boolean, extR: boolean, capL: boolean, capR: boolean) {
  const lip = 0.09, a = extL ? s0 - lip : s0, c = extR ? s1 + lip : s1, f = o + lip;
  g.use(CAPFACE);
  if (g.lod > 1) { g.front(a, c, y - 0.3, y + 0.05, f + 0.02); level(g, a, c, y + 0.05, INNER, f); return; }
  g.front(a, c, y - 0.14, y + 0.06, f);
  level(g, a, c, y + 0.06, INNER - 0.04, f);
  level(g, a, c, y - 0.14, o, f, -1, 0.6);
  rear(g, s0, s1, y - 0.1, y + 0.06, INNER - 0.04);
  if (capL) cheek(g, a, y - 0.14, y + 0.06, INNER - 0.04, f, -1);
  if (capR) cheek(g, c, y - 0.14, y + 0.06, INNER - 0.04, f, 1);
  const a2 = extL ? s0 - 0.04 : s0, c2 = extR ? s1 + 0.04 : s1;
  g.front(a2, c2, y - 0.32, y - 0.14, o + 0.04, 0.85);
  if (g.hi) level(g, a2, c2, y - 0.32, o, o + 0.04, -1, 0.6);
}

function wall(g: Brush, P: Plan, S: Side) {
  const len = S.e.len, Z = S.zones;
  const at_ = (s: number, y: number) => Z.find((z) => s > z.s0 && s < z.s1 && y > z.y0 && y < z.y1);
  for (const z of Z) {
    const skin = P.skins[z.skin], ao = z.o < 0 ? 0.9 : 1;
    if (z.skin === 'strip') strip(g, z);
    else {
      g.use(skin);
      if (z.skin === 'dark') {
        const put = (a: number, c: number, y0: number, y1: number) => lap(g, a, c, y0, y1, z.o, ao);
        if (g.hi) pierced(g, z, z.o, ao, put); else put(z.s0, z.s1, z.y0, z.y1);
      } else if (z.skin === 'grey') {
        const put = (a: number, c: number, y0: number, y1: number) => battens(g, skin, a, c, y0, y1, z.o, ao);
        if (g.hi) pierced(g, z, z.o, ao, put); else put(z.s0, z.s1, z.y0, z.y1);
      } else if (g.hi) pierced(g, z, z.o, ao); else g.front(z.s0, z.s1, z.y0, z.y1, z.o, ao);
      for (const h of z.holes) if (h.n) lintel(g, z, h);
      if (z.skin === 'grey' && g.hi) {
        g.use(sf(shade(GREY, 1.08)));
        if (z.s0 < 0.01) g.block(0, 0.07, z.y0, z.y1 - 0.3, z.o, z.o + 0.025, 0, 1, R);
        if (z.s1 > len - 0.01) g.block(len - 0.07, len, z.y0, z.y1 - 0.3, z.o, z.o + 0.025, 0, 1, L);
      }
    }
    for (const dir of [-1, 1]) {
      const s = dir < 0 ? z.s0 : z.s1;
      if (s < 0.01 || s > len - 0.01) continue;
      const probe = s + dir * 0.05;
      const cuts = [z.y0, z.y1, ...Z.filter((q) => probe > q.s0 && probe < q.s1).flatMap((q) => [q.y0, q.y1]).filter((y) => y > z.y0 && y < z.y1)].sort((p, q) => p - q);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const y0 = cuts[i], y1 = cuts[i + 1];
        if (y1 - y0 < 0.01) continue;
        const nb = at_(probe, (y0 + y1) / 2), back = nb ? nb.o : INNER;
        if (back < z.o - 0.01) { g.use(z.skin === 'dark' ? sf(CHARCOAL) : skin); cheek(g, s, y0, y1, back, z.o, dir, nb ? 0.6 : 0.85, 0.95); }
      }
    }
    const above = at_((z.s0 + z.s1) / 2, z.y1 + 0.05);
    if (above) {
      if (above.o < z.o - 0.01) { g.use(CAP); level(g, z.s0, z.s1, z.y1, above.o, z.o); }
    } else {
      g.use(LINING); rear(g, z.s0 < 0.01 ? -INNER : z.s0, z.s1 > len - 0.01 ? len + INNER : z.s1, DECK - 0.05, z.y1, INNER);
      const l = z.s0 < 0.01, r = z.s1 > len - 0.01;
      coping(g, z.s0, z.s1, z.y1, z.o, l, r, !l && z.o > -0.01, !r && z.o > -0.01);
    }
    if (g.lod > 1) continue;
    if (z.skin === 'brick' || (z.skin === 'dark' && z.y0 === 0)) {
      g.use(z.skin === 'brick' ? STONE : CAPFACE);
      for (const [a, c] of gaps(z.s0, z.s1, z.y1, z.holes)) {
        if (g.hi) g.block(a, c, z.y1 - (z.skin === 'brick' ? 0.12 : 0.05), z.y1, z.o, z.o + 0.035, 0);
        else if (z.skin === 'brick') g.front(a, c, z.y1 - 0.1, z.y1 + 0.02, z.o + 0.035);
      }
    }
  }
  const en = S.entry, runs: [number, number][] = en ? [[0, en.s - DOOR_W / 2], [en.s + DOOR_W / 2, len]] : [[0, len]];
  for (const [a, c] of runs) {
    const p = 0.06, a2 = a < 0.01 ? -p : a, c2 = c > len - 0.01 ? len + p : c;
    const bare = S.e.nz < -0.9 && S.meters === undefined;
    if (bare) cast(g, PLINTH, [a2, p], [c2, p], -1.5, 0, 0, 1, FOOT);
    g.use(PLINTH);
    if (!bare) g.front(a2, c2, FOOT, 0, p, 0.8, 1);
    if (g.lod > 1) continue;
    level(g, a2, c2, 0, -0.25, p);
    if (a > 0.01) cheek(g, a, FOOT, 0, -0.25, p, 1);
    if (c < len - 0.01) cheek(g, c, FOOT, 0, -0.25, p, -1);
    if (bare && g.close) { g.use(JOINT); for (let x = Math.ceil(a / 2.4) * 2.4; x < c - 0.1; x += 2.4) g.front(x - 0.01, x + 0.01, -1.6, 0, p + 0.006); }
  }
}

function gaps(a: number, c: number, y: number, hs: Opening[]): [number, number][] {
  const out: [number, number][] = [];
  for (const h of hs.filter((h) => h.y0 < y + 0.03 && h.y1 > y - 0.12).sort((p, q) => p.s0 - q.s0)) { if (h.s0 - a > 0.05) out.push([a, h.s0]); a = h.s1; }
  if (c - a > 0.05) out.push([a, c]);
  return out;
}


function sconce(g: Brush, s: number, y: number) {
  const n = g.close ? 12 : 6, o = 0.15, r = 0.06;
  g.use(BLACK);
  g.block(s - 0.05, s + 0.05, y - 0.09, y + 0.09, 0, 0.03, 0, 1, L | R | T | B);
  g.block(s - 0.025, s + 0.025, y - 0.03, y + 0.03, 0.03, o, 0, 1, L | R | T | B);
  g.use(sf(0x3a3d40)).cyl(s, o, y - 0.2, y + 0.2, r, n, r, false);
  g.use(GLOW);
  g.cyl(s, o, y - 0.225, y - 0.2, r - 0.006, n, r - 0.006, false); g.cyl(s, o, y + 0.2, y + 0.225, r - 0.006, n, r - 0.006, false);
  g.lathe(s, o, [[0, y - 0.225], [r - 0.006, y - 0.225]], n);
  g.lathe(s, o, [[r - 0.006, y + 0.225], [0, y + 0.225]], n);
}

function plaque(k: MassSite, b: Block, e: Edge, g: Brush, s: number, y: number) {
  const w = 0.21, h = 0.46, o = 0.04;
  g.use(sf(0x1b1c1d)).block(s - w, s + w, y - h, y + h, 0, o, 0.004);
  if (!g.hi) return;
  g.use(sf(0xe6e6e0));
  g.frame(s - w + 0.015, s + w - 0.015, y - h + 0.015, y + h - 0.015, 0.012, o + 0.006, o, 1, ALL, 0.012, false);
  g.front(s - 0.16, s + 0.16, y - 0.005, y + 0.007, o + 0.006);
  const on = Signs.frame(k, e, FLOOR_Y), ink = { o: o + 0.004, color: 0xffffff, style: 'flat' as const, face: 'bold' as const, on: 0x1b1c1d };
  Signs.mark(on, { kind: 'house' }, s, y + 0.34, 0.12, { o: o + 0.004, color: 0x8cc63f, color2: 0x8cc63f });
  Signs.lettering(on, 'EDGE', s, y + 0.235, { ...ink, h: 0.055, w: 0.28, track: 0.15 });
  Signs.lettering(on, b.units[0], s, y + 0.105, { ...ink, h: 0.12, w: 0.3 });
  Signs.lettering(on, b.units.slice(1), s, y - 0.215, { ...ink, h: 0.085, w: 0.33, box: 0.36, lead: 1.5, stretch: 0.8 });
}

function entrance(k: MassSite, b: Block, P: Plan, S: Side) {
  const en = S.entry!, e = S.e, a = en.s - DOOR_W / 2, c = en.s + DOOR_W / 2, y = en.floor;
  const skin = P.skins[S.kind === 'street' ? 'brick' : 'dark'];
  craftDoor(k, { e, base: FLOOR_Y, s0: a, s1: c, y0: y, y1: y + DOOR_H }, {
    kind: 'storefront', color: BLACK, frame: BLACK, leaves: 1, inside: true, sidelights: [0, 0.62], latch: 'right',
    transom: { h: 0.4 }, base: 0.08, bottom: 0.12, handle: 'bar', metal: 0x9a9ea2, o: en.o, depth: 0.1, closer: false, solid: false, threshold: false,
  });
  const g = pen(k, e, FLOOR_Y);
  if (g.hi) {
    g.use(S.kind === 'street' ? skin : sf(CHARCOAL)); g.ring(a, c, y, y + DOOR_H, 0, 0, en.o, true, 0.9, 0.55, L | R | T, 0.6);
    g.use(BLACK).front(a, c, y, y + DOOR_H, en.o - 0.01);
  }
  g.use(S.kind === 'court' ? P.skins.paver : WALK); level(g, a, c, 0, en.o, 0.3);

  const w = 1.45, y0 = y + 2.92, y1 = y0 + 0.3, D = 1.5, s0 = en.s - w, s1 = en.s + w, rim = 0.08, sof = y0 + 0.07;
  g.use(CAPFACE);
  g.block(s0, s1, y0, y1, 0, D, 0.01, 1, L | R | T, 0.85);
  if (g.lod > 1) level(g, s0, s1, y0, 0, D, -1, 0.6, 0.8);
  else {
    level(g, s0, s1, y0, D - rim, D, -1, 0.8);
    level(g, s0, s0 + rim, y0, 0, D - rim, -1, 0.8); level(g, s1 - rim, s1, y0, 0, D - rim, -1, 0.8);
    rear(g, s0 + rim, s1 - rim, y0, sof, D - rim);
    cheek(g, s0 + rim, y0, sof, 0, D - rim, 1, 0.7); cheek(g, s1 - rim, y0, sof, 0, D - rim, -1, 0.7);
    g.use(sf(0x1e2022)); level(g, s0 + rim, s1 - rim, sof, -BACK, D - rim, -1);
    if (g.hi) {
      const pitch = g.close ? 0.12 : 0.24, A = s0 + rim, C = s1 - rim, lo = sof - 0.04;
      for (let o = 0.04; o < D - rim - 0.08; o += pitch) {
        g.use(sf(0x4a4d50)); g.q([A, sof, o], [C, sof, o], [C, lo, o + 0.02], [A, lo, o + 0.02], [0, -1, -1], 0.6, 1);
        g.q([A, lo, o + 0.06], [C, lo, o + 0.06], [C, sof, o + 0.08], [A, sof, o + 0.08], [0, -1, 1], 1, 0.6);
        g.use(sf(0x7c7f82)); level(g, A, C, lo, o + 0.02, o + 0.06, -1);
      }
    }
    for (const x of [-0.7, 0.7]) {
      g.use(sf(0xffffff)).lathe(en.s + x, 0.8, [[0, sof - 0.045], [0.155, sof - 0.045]], 14);
      Lights.allDay(g.m, 0xfff0dc, 1.5);
      g.lathe(en.s + x, 0.8, [[0, sof - 0.052], [0.125, sof - 0.052]], 14);
    }
    g.use(BLACK);
    for (const x of [s0 + 0.12, s1 - 0.12]) {
      g.bar([x, y1, D - 0.12], [x, y1 + 1.25, 0], 0.03);
      if (g.hi) { g.block(x - 0.07, x + 0.07, y1 + 1.17, y1 + 1.33, 0, 0.03, 0); g.block(x - 0.05, x + 0.05, y1, y1 + 0.06, D - 0.2, D - 0.08, 0, 1, L | R | T); }
    }
  }
  const lit = Lights.frame(k, e, FLOOR_Y), glow = { color: 0xffd6a0, intensity: 1.6 };
  for (const x of [-0.7, 0.7]) Lights.downlight(lit, en.s + x, sof - 0.05, 0.8, { ...glow, intensity: 1.1, range: 6, spread: 75 });
  for (const [x, h] of [[a - 0.45, y + 2.05], [c + 0.45, y + 2.3]]) Lights.wash(lit, x, h, 0.3, { ...glow, intensity: 1.2, shape: 'both', range: 2.2, spread: 85 });
  k.castLight(at(e, en.s, FLOOR_Y + y + 2.3, 1.6), { color: 0xffdcb0, intensity: 1.6, range: 7 });
  if (g.hi) {
    sconce(g, a - 0.45, y + 2.05); sconce(g, c + 0.45, y + 2.3);
    if (g.close) {
      g.use(BLACK).block(a - 0.46, a - 0.38, y + 1.1, y + 1.24, 0, 0.035, 0.005);
      g.use(sf(0x6fae7a, SURF.lamp)).front(a - 0.43, a - 0.41, y + 1.2, y + 1.215, 0.038);
    }
  }
  plaque(k, b, e, g, c + 0.45, y + 1.5);
}



const AXIS_X = -1558.9, AXIS_Z = -206.4;
const EAST_WALK = -1540.2, EAST_HEAD = -1541.1, EAST_WALL = -1537.9, WEST_WALK = -1578.0;
const SOUTH_WALK = -177.0, SOUTH_WALL = -174.3;
const TREAD = 0.28, RISER = 0.172, BANK_TOP = -0.4, BANK_LIP = 0.42, WALL_T = 0.22;
const WORLD: Edge = { a: [0, 0], b: [1, 0], len: 1, tx: 1, tz: 0, nx: 0, nz: 1 };
const MULCH = sf(0x45372c, SURF.gravel), TURF = sf(0x5a6c38, SURF.foliage), HOLD = sf(0x9c978d, SURF.concrete_board), EDGING = sf(0x2a2b2a);
const BED = 0.42;

type Rect = [number, number, number, number];
interface Flight { x: number; z: number; dx: number; dz: number; w: number; low: number; n: number; run: number; ramp?: boolean; rails: [boolean, boolean]; cheeks: [boolean, boolean] }
interface Bank { a: XZ; b: XZ; dx: number; dz: number; d: number;   flare: [number, number]; ends: [boolean, boolean];   open?: boolean }
interface Podium { pavers: Rect[]; walks: Rect[]; skirts: [XZ, XZ][]; guards: XZ[][]; flights: Flight[]; banks: Bank[] }

function joined(city: City, id: string) {
  const n = city.models.get(id);
  return !!n && Math.abs(n.base + n.b.height - (FLOOR_Y + DECK)) < 0.03;
}

function podium(b: Block, city: City): Podium {
  const P: Podium = { pavers: [], walks: [], skirts: [], guards: [], flights: [], banks: [] };
  const g = (x: number, z: number) => city.groundY(x, z) - FLOOR_Y;
  const flight = (x: number, z: number, dx: number, dz: number, w: number, more: Partial<Flight> = {}) => {
    let low = g(x + dx * 2, z + dz * 2), n = 2;
    for (let i = 0; i < 2; i++) { n = Math.max(2, Math.ceil(-low / RISER)); low = g(x + dx * n * TREAD, z + dz * n * TREAD); }
    n = Math.max(2, Math.ceil(-low / RISER));
    P.flights.push({ x, z, dx, dz, w, low, n, run: (n - 1) * TREAD, rails: [true, true], cheeks: [true, true], ...more });
  };
  const ramp = (x: number, z: number, dx: number, dz: number, w: number, run: number) =>
    P.flights.push({ x, z, dx, dz, w, low: g(x + dx * run, z + dz * run), n: 0, run, ramp: true, rails: [true, true], cheeks: [true, true] });
  const bank = (a: XZ, c: XZ, dx: number, dz: number, d: number, flare: [number, number] = [0, 0], ends: [boolean, boolean] = [true, true], open = false) => P.banks.push({ a, b: c, dx, dz, d, flare, ends, open });
  const edge = (a: XZ, c: XZ, rail = true) => { P.skirts.push([a, c]); if (rail) P.guards.push([a, c]); };
  const seam = (other: string, a: XZ, c: XZ, dx: number, dz: number, at: number) => {
    if (joined(city, other)) return;
    P.skirts.push([a, c]);
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]), p = (t: number): XZ => [a[0] + ((c[0] - a[0]) * t) / L, a[1] + ((c[1] - a[1]) * t) / L];
    P.guards.push([a, p(at - 1)], [p(at + 1), c]);
    const [x, z] = p(at);
    flight(x, z, dx, dz, 2);
  };
  const NE = 'osm:way/1290307406', NW = 'osm:way/618536003', SE = 'osm:way/1290307408', SW = 'osm:way/1290307407';
  const half = 1.3, D = EAST_WALL - EAST_WALK;

  if (b.id === NE) {
    const N = -227.95;
    P.pavers.push([AXIS_X, -227.9, -1554.8, AXIS_Z], [-1554.8, -210.7, -1542.9, AXIS_Z]);
    P.walks.push([-1543.2, N, EAST_HEAD, -210.7], [-1542.9, -210.7, EAST_HEAD, AXIS_Z], [EAST_HEAD, N + 1.8, EAST_WALK, AXIS_Z - half - 0.2]);
    edge([-1555.1, -227.9], [AXIS_X, -227.9]);
    edge([EAST_HEAD, N], [-1543.1, N]);
    flight(EAST_HEAD, N + 0.95, 1, 0, 1.5, { cheeks: [false, true] });
    bank([EAST_WALK, N + 1.8], [EAST_WALK, AXIS_Z - half - 0.2], 1, 0, D);
    flight(EAST_HEAD, AXIS_Z - half / 2, 1, 0, half, { rails: [false, true], cheeks: [false, true] });
    seam(NW, [AXIS_X, -227.9], [AXIS_X, AXIS_Z], -1, 0, 8.8);
    seam(SE, [AXIS_X, AXIS_Z], [EAST_HEAD, AXIS_Z], 0, 1, 2);
  } else if (b.id === SE) {
    const S = -179.0, W = -1554.7, turn = -1553.6;
    P.pavers.push([AXIS_X, AXIS_Z, -1554.5, S], [-1554.5, AXIS_Z, -1543.4, -202.2]);
    P.walks.push([-1543.4, AXIS_Z, EAST_HEAD, -202.2], [-1543.6, -202.2, EAST_HEAD, SOUTH_WALK], [EAST_HEAD, AXIS_Z + half + 0.2, EAST_WALK, SOUTH_WALK], [turn, -179.3, -1543.6, SOUTH_WALK]);
    flight(EAST_HEAD, AXIS_Z + half / 2, 1, 0, half, { rails: [true, false], cheeks: [true, false] });
    const dS = SOUTH_WALL - SOUTH_WALK;
    bank([EAST_WALK, AXIS_Z + half + 0.2], [EAST_WALK, SOUTH_WALK], 1, 0, D, [0, dS + 0.03], [true, false]);
    bank([EAST_WALK, SOUTH_WALK], [turn + 1.9, SOUTH_WALK], 0, 1, dS, [D + 0.03, 0], [false, true]);
    flight(turn + 0.85, SOUTH_WALK, 0, 1, 1.6);
    edge([turn, SOUTH_WALK], [turn, S]);
    flight(AXIS_X + 1.2, S, 0, 1, 2.4, { rails: [false, true], cheeks: [false, true] });
    edge([W, S], [AXIS_X + 2.4, S]);
    seam(SW, [AXIS_X, AXIS_Z], [AXIS_X, S], -1, 0, 2.2);
    seam(NE, [AXIS_X, AXIS_Z], [EAST_HEAD, AXIS_Z], 0, -1, 2);
  } else if (b.id === NW) {
    const N = -227.6, E = -227.9;
    P.pavers.push([-1563.0, E, AXIS_X, AXIS_Z], [-1575.2, -210.4, -1563.0, AXIS_Z]);
    P.walks.push([WEST_WALK, N, -1574.9, -210.4], [WEST_WALK, -210.4, -1575.2, AXIS_Z]);
    edge([AXIS_X, E], [-1562.7, E]);
    edge([-1575.1, N], [WEST_WALK, N], false);
    const rx = WEST_WALK - 1.6, top = -208.4;
    P.walks.push([rx, top, WEST_WALK, AXIS_Z]);
    edge([rx, AXIS_Z], [rx, top]);
    ramp(rx + 0.8, top, 0, -1, 1.5, 8);
    const bed = top - 9.3;
    edge([WEST_WALK, top], [WEST_WALK, bed], false);
    P.guards.push([[WEST_WALK, top], [WEST_WALK, bed]]);
    bank([WEST_WALK, bed], [WEST_WALK, N], -1, 0, 2.4, [0, 0], [true, false], true);
    bank([WEST_WALK, N], [-1575.1, N], 0, -1, 1.2, [0, 0], [false, true], true);
    seam(NE, [AXIS_X, E], [AXIS_X, AXIS_Z], 1, 0, 8.7);
    seam(SW, [rx, AXIS_Z], [AXIS_X, AXIS_Z], 0, 1, 18.4);
    if (joined(city, SW)) edge([rx, AXIS_Z], [WEST_WALK, AXIS_Z]);
  }
  return P;
}

const frameOf = (x: number, z: number, dx: number, dz: number): Edge => ({ a: [x, z], b: [x + dz, z - dx], len: 1, tx: dz, tz: -dx, nx: dx, nz: dz });

function pavers(g: Brush, skin: Surf, [x0, z0, x1, z1]: Rect) {
  g.use(skin);
  const v = (x: number, z: number) => g.v(x, 0, z, 0, 1, 0, 1, z + 300, x + 1600);
  g.m.q(v(x0, z0), v(x0, z1), v(x1, z1), v(x1, z0));
}

function walkSlab(g: Brush, [x0, z0, x1, z1]: Rect) {
  g.use(WALK); level(g, x0, x1, 0, z0, z1);
  if (!g.close) return;
  g.use(sf(0x8f8c85));
  if (z1 - z0 > x1 - x0) for (let z = Math.ceil(z0 / 1.5) * 1.5; z < z1; z += 1.5) level(g, x0, x1, 0.006, z - 0.012, z + 0.012);
  else for (let x = Math.ceil(x0 / 1.5) * 1.5; x < x1; x += 1.5) level(g, x - 0.012, x + 0.012, 0.006, z0, z1);
}

function skirt(k: MassSite, g: Brush, [a, c]: [XZ, XZ]) {
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]), nx = (c[1] - a[1]) / L, nz = (a[0] - c[0]) / L;
  const lo = Math.min(-0.3, k.groundY((a[0] + c[0]) / 2, (a[1] + c[1]) / 2) - FLOOR_Y - 0.1);
  cast(g, PLINTH, a, c, lo, 0, nx, nz, FOOT);
  g.use(PLINTH);
  g.q([a[0], FOOT, a[1]], [c[0], FOOT, c[1]], [c[0], 0, c[1]], [a[0], 0, a[1]], [-nx, 0, -nz], 0.8, 1);
}

function drawFlight(k: MassSite, F: Flight) {
  const e = frameOf(F.x, F.z, F.dx, F.dz), g = pen(k, e, FLOOR_Y), h = F.w / 2;
  const rise = -F.low / Math.max(1, F.n);
  g.use(WALK);
  if (F.ramp || g.lod > 0) {
    g.q([-h, 0, 0], [h, 0, 0], [h, F.low, F.run], [-h, F.low, F.run], [0, 1, 0.3]);
    for (const d of [-1, 1]) g.q([d * h, FOOT, 0], [d * h, FOOT, F.run], [d * h, F.low, F.run], [d * h, 0, 0], [d, 0, 0], 0.8, 1);
  } else {
    g.front(-h, h, -rise, 0, 0, 0.75, 0.95);
    for (let i = 1; i < F.n; i++) {
      const o = (i - 1) * TREAD, y = -i * rise;
      g.use(WALK); level(g, -h, h, y, o, o + TREAD);
      g.front(-h, h, i === F.n - 1 ? FOOT : y - rise, y, o + TREAD, 0.75, 0.95);
      if (g.close) { g.use(WALK, 1.06); g.block(-h, h, y - 0.03, y, o + TREAD, o + TREAD + 0.02, 0, 1, T | B); g.use(WALK); }
      cheek(g, -h, FOOT, y, o, o + TREAD, -1, 0.85); cheek(g, h, FOOT, y, o, o + TREAD, 1, 0.85);
    }
  }
  if (g.lod < 2) for (const i of [0, 1]) if (F.cheeks[i]) {
    const d = i ? 1 : -1, s0 = d < 0 ? -h - 0.2 : h, s1 = s0 + 0.2, y0 = 0.06, y1 = F.low + (F.ramp ? 0.08 : 0.22);
    g.use(HOLD);
    g.q([s0, y0, 0], [s1, y0, 0], [s1, y1, F.run], [s0, y1, F.run], [0, 1, 0.3]);
    for (const [s, n] of [[s0, -1], [s1, 1]]) { g.q([s, FOOT, 0], [s, FOOT, F.run], [s, F.low, F.run], [s, F.low, 0], [n, 0, 0], 0.7); g.q([s, F.low, 0], [s, F.low, F.run], [s, y1, F.run], [s, y0, 0], [n, 0, 0], 0.7, 1); }
    g.front(s0, s1, FOOT, y1, F.run, 0.85, 1);
  }
  const host = Rails.frame(k, e, { base: FLOOR_Y });
  for (const i of [0, 1]) if (F.rails[i]) {
    const s = (i ? 1 : -1) * (h - 0.08);
    Rails.handrail(host, [[s, 0, 0], [s, F.ramp ? F.low : F.low + rise, F.run]], { fill: g.hi ? 'picket' : 'mid', ext: [0.15, 0.2], ends: 'down' });
  }
}

const bankY = (t: number, low: number) => BANK_TOP + (low - BANK_TOP) * (t * t * (3 - 2 * t) * 0.5 + t * 0.5);

const lowOf = (B: Bank, ground: number) => (B.open ? ground + 0.02 : Math.min(-0.5, ground + BANK_LIP - 0.08));
const OPEN_TOP = -0.05, OPEN_BED = 0.14;
const topOf = (B: Bank) => (B.open ? OPEN_TOP : BANK_TOP);
function soilOf(B: Bank, t: number, low: number) {
  if (!B.open) return bankY(t, low);
  const k = Math.max(0, (t - BED) / (1 - BED)), f = t < BED ? (OPEN_BED * t) / BED : OPEN_BED + (1 - OPEN_BED) * (k * k * (3 - 2 * k) * 0.5 + k * 0.5);
  return OPEN_TOP + (low - OPEN_TOP) * f;
}
const openRows = (g: Brush) => (g.lod > 1 ? [0, BED, 1] : [0, BED, 0.7, 1]);

function turf(g: Brush, a: P3, b: P3, c: P3, d: P3, n: P3) {
  const v = ([x, y, z]: P3) => {
    const h = hash(Math.round(x * 4), Math.round(z * 4)), w = hash(Math.round(x * 4) + 7, Math.round(z * 4));
    g.paint(mixc(shade(TURF.c, 0.86 + 0.28 * h), 0x7a7a40, w * 0.4), TURF.s);
    return g.v(x, y, z, n[0], n[1], n[2], 1, x, z);
  };
  const A = v(a), B = v(b), C = v(c), D = v(d);
  if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0) g.m.q(A, B, C, D); else g.m.q(A, D, C, B);
}

function turnOf(k: MassSite, [x, z]: XZ, A: Bank, B: Bank, n: number) {
  return (i: number, t: number): P3 => {
    const w = (i / n) * Math.PI / 2, p = Math.cos(w) * A.d, q = Math.sin(w) * B.d, dx = A.dx * p + B.dx * q, dz = A.dz * p + B.dz * q;
    return [x + dx * t, soilOf(A, t, lowOf(A, k.groundY(x + dx, z + dz) - FLOOR_Y)), z + dz * t];
  };
}

function turn(k: MassSite, [x, z]: XZ, A: Bank, B: Bank) {
  const g = pen(k, WORLD, FLOOR_Y), n = g.hi ? 6 : 2, rows = openRows(g), P = turnOf(k, [x, z], A, B, n);
  for (let i = 0; i < n; i++) for (let r = 0; r + 1 < rows.length; r++) {
    const a = P(i, rows[r]), b = P(i + 1, Math.max(rows[r], 0.01)), c = P(i + 1, rows[r + 1]), d = P(i, rows[r + 1]);
    if (g.hi && rows[r] >= BED) turf(g, a, b, c, d, [0, 1, 0]);
    else { g.use(rows[r] < BED ? MULCH : TURF); g.q(a, b, c, d, [0, 1, 0]); }
  }
}

function drawBank(k: MassSite, B: Bank) {
  const g = pen(k, WORLD, FLOOR_Y);
  const L = Math.hypot(B.b[0] - B.a[0], B.b[1] - B.a[1]), ux = (B.b[0] - B.a[0]) / L, uz = (B.b[1] - B.a[1]) / L;
  const ground = (x: number, z: number) => k.groundY(x, z) - FLOOR_Y;
  const at = (u: number, t: number): XZ => {
    const s = -B.flare[0] * t + u * (L + (B.flare[0] + B.flare[1]) * t);
    return [B.a[0] + ux * s + B.dx * B.d * t, B.a[1] + uz * s + B.dz * B.d * t];
  };
  const n = g.lod > 1 ? 1 : Math.max(1, Math.round(L / 4.5));
  const rows = B.open ? openRows(g) : g.lod > 1 ? [0, 1] : g.hi ? [0, BED * 0.5, BED, 0.7, 1] : [0, BED, 1];
  const tops: number[] = [], soil: number[] = [];
  for (let i = 0; i <= n; i++) { const [x, z] = at(i / n, 1); soil.push(lowOf(B, ground(x, z))); }
  for (let i = 0; i < n; i++) tops.push(Math.ceil((Math.max(soil[i], soil[i + 1]) + 0.04) / 0.1 - 0.3) * 0.1);
  const inner = B.open ? 1 : (B.d - WALL_T) / B.d, up: P3 = [B.dx * 0.3, 1, B.dz * 0.3];
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, top = tops[i];
    const P = (u: number, t: number, lift = 0): P3 => { const [x, z] = at(u, t * inner); return [x, soilOf(B, t, soil[u === u0 ? i : i + 1]) + lift, z]; };
    for (let r = 0; r + 1 < rows.length; r++) {
      g.use(rows[r] < BED && (B.open || g.lod < 2) ? MULCH : TURF);
      if (g.hi && rows[r] >= BED) {
        const cells = g.close ? Math.max(1, Math.round(L / n / 1.5)) : 1;
        const Q = (w: number, t: number): P3 => { const [x, z] = at(u0 + (u1 - u0) * w, t * inner); return [x, soilOf(B, t, soil[i] + (soil[i + 1] - soil[i]) * w), z]; };
        for (let c = 0; c < cells; c++) turf(g, Q(c / cells, rows[r]), Q((c + 1) / cells, rows[r]), Q((c + 1) / cells, rows[r + 1]), Q(c / cells, rows[r + 1]), up);
        continue;
      }
      g.q(P(u0, rows[r]), P(u1, rows[r]), P(u1, rows[r + 1]), P(u0, rows[r + 1]), up);
    }
    if (g.close) {
      g.use(EDGING);
      g.q(P(u0, BED, -0.02), P(u1, BED, -0.02), P(u1, BED, 0.035), P(u0, BED, 0.035), [B.dx, 0, B.dz]);
      g.q(P(u0, BED, 0.035), P(u1, BED, 0.035), P(u1, BED + 0.012, 0.035), P(u0, BED + 0.012, 0.035), up);
    }
    if (B.open) continue;
    const A = at(u0, 1), C = at(u1, 1), a = at(u0, inner), c = at(u1, inner), ch = g.hi ? 0.025 : 0;
    const A2: XZ = [A[0] - B.dx * ch, A[1] - B.dz * ch], C2: XZ = [C[0] - B.dx * ch, C[1] - B.dz * ch];
    cast(g, HOLD, A, C, Math.min(soil[i], soil[i + 1]) - BANK_LIP, top - ch, B.dx, B.dz, FOOT);
    g.use(HOLD, 1.04);
    if (ch) g.q([A[0], top - ch, A[1]], [C[0], top - ch, C[1]], [C2[0], top, C2[1]], [A2[0], top, A2[1]], [B.dx, 1, B.dz]);
    g.q([a[0], top, a[1]], [c[0], top, c[1]], [C2[0], top, C2[1]], [A2[0], top, A2[1]], [0, 1, 0]);
    g.use(HOLD);
    if (g.lod < 2) {
      g.q([a[0], soil[i] - 0.05, a[1]], [c[0], soil[i + 1] - 0.05, c[1]], [c[0], top, c[1]], [a[0], top, a[1]], [-B.dx, 0, -B.dz], 0.8);
      if (i && tops[i - 1] !== top) {
        const d = top > tops[i - 1] ? -1 : 1, lo = Math.min(top, tops[i - 1]) - ch, hi = Math.max(top, tops[i - 1]);
        g.q([a[0], lo, a[1]], [A[0], lo, A[1]], [A[0], hi, A[1]], [a[0], hi, a[1]], [ux * d, 0, uz * d]);
      }
    }
    if (g.close) {
      g.use(JOINT);
      for (let s = 2.2; s < L / n - 0.3; s += 2.2) {
        const [x, z] = at(u0 + s / L, 1), X = x + B.dx * 0.006, Z = z + B.dz * 0.006;
        g.q([X - ux * 0.01, top - 1.2, Z - uz * 0.01], [X + ux * 0.01, top - 1.2, Z + uz * 0.01], [X + ux * 0.01, top - ch, Z + uz * 0.01], [X - ux * 0.01, top - ch, Z - uz * 0.01], [B.dx, 0, B.dz]);
      }
    }
  }
  cast(g, PLINTH, B.a, B.b, topOf(B) - 0.1, 0, B.dx, B.dz);
  g.use(HOLD);
  for (const i of [0, 1]) if (B.ends[i]) {
    const d = i ? 1 : -1, A = at(i, 0), C = at(i, 1), top = B.open ? soil[i ? n : 0] : tops[i ? n - 1 : 0];
    if (B.open) {
      for (let r = 0; r + 1 < rows.length; r++) {
        const a = at(i, rows[r]), c = at(i, rows[r + 1]);
        g.q([a[0], FOOT, a[1]], [c[0], FOOT, c[1]], [c[0], soilOf(B, rows[r + 1], top), c[1]], [a[0], soilOf(B, rows[r], top), a[1]], [ux * d, 0, uz * d], 0.8, 1);
      }
      continue;
    }
    g.q([A[0], FOOT, A[1]], [C[0], FOOT, C[1]], [C[0], top, C[1]], [A[0], BANK_TOP, A[1]], [ux * d, 0, uz * d], 0.8, 1);
  }
}

function* drawPodium(k: MassSite, P: Podium, paver: Surf) {
  const g = pen(k, WORLD, FLOOR_Y);
  for (const r of P.pavers) pavers(g, paver, r);
  for (const r of P.walks) walkSlab(g, r);
  for (const s of P.skirts) skirt(k, g, s);
  if (k.model.id === 'osm:way/1290307406' && g.lod < 2) {
    const z = -233.4;
    for (let x = -1559; x < -1540; x += 3.8) {
      const y = k.groundY(x + 1.9, z) - FLOOR_Y;
      g.use(HOLD).cube(x, x + 3.8, y - 0.3, y + 0.14, z - 0.08, z + 0.08, 0.015, T);
    }
  }
  yield;
  for (const B of P.banks) drawBank(k, B);
  if (P.banks[0]?.open) turn(k, P.banks[0].b, P.banks[0], P.banks[1]);
  yield;
  for (const F of P.flights) drawFlight(k, F);
  const host = Rails.frame(k, WORLD, { base: FLOOR_Y });
  for (const path of P.guards) Rails.guard(host, path.map(([x, z]): P3 => [x, 0, z]), { kind: 'picket', h: 1.05, gap: k.lod > 0 ? 0.6 : undefined });
}

function solidPodium(k: MassSite, P: Podium) {
  const g = pen(k, WORLD, FLOOR_Y);
  for (const [x0, z0, x1, z1] of [...P.pavers, ...P.walks]) g.solid(x0, x1, FOOT, 0, z0, z1);
  const rows = [0, BED, 0.7, 1];
  for (const B of P.banks) {
    const c: XZ = [B.a[0] + B.dx * B.d, B.a[1] + B.dz * B.d], d: XZ = [B.b[0] + B.dx * B.d, B.b[1] + B.dz * B.d];
    if (B.open) {
      const L = Math.hypot(B.b[0] - B.a[0], B.b[1] - B.a[1]), ux = (B.b[0] - B.a[0]) / L, uz = (B.b[1] - B.a[1]) / L;
      const la = lowOf(B, k.groundY(c[0], c[1]) - FLOOR_Y), lb = lowOf(B, k.groundY(d[0], d[1]) - FLOOR_Y);
      const Q = (e: XZ, low: number, t: number): P3 => [e[0] + B.dx * B.d * t, soilOf(B, t, low), e[1] + B.dz * B.d * t];
      for (let r = 0; r + 1 < rows.length; r++) {
        const t0 = rows[r], t1 = rows[r + 1];
        g.q(Q(B.a, la, t0), Q(B.b, lb, t0), Q(B.b, lb, t1), Q(B.a, la, t1), [0, 1, 0]);
        for (const i of [0, 1]) if (B.ends[i]) {
          const e = i ? B.b : B.a, low = i ? lb : la, s = i ? 1 : -1, a = Q(e, low, t0), b = Q(e, low, t1);
          g.q([a[0], FOOT, a[2]], [b[0], FOOT, b[2]], b, a, [ux * s, 0, uz * s]);
        }
      }
      continue;
    }
    const lo = (p: XZ) => (B.open ? 0 : BANK_LIP) + k.groundY(p[0], p[1]) - FLOOR_Y;
    g.q([B.a[0], BANK_TOP, B.a[1]], [B.b[0], BANK_TOP, B.b[1]], [d[0], lo(d), d[1]], [c[0], lo(c), c[1]], [0, 1, 0]);
    if (!B.open) g.q([c[0], FOOT, c[1]], [d[0], FOOT, d[1]], [d[0], lo(d), d[1]], [c[0], lo(c), c[1]], [B.dx, 0, B.dz]);
  }
  if (P.banks[0]?.open) {
    const Q = turnOf(k, P.banks[0].b, P.banks[0], P.banks[1], 4);
    for (let i = 0; i < 4; i++) for (let r = 0; r + 1 < rows.length; r++) g.q(Q(i, rows[r]), Q(i + 1, rows[r]), Q(i + 1, rows[r + 1]), Q(i, rows[r + 1]), [0, 1, 0]);
  }
  for (const F of P.flights) {
    const f = pen(k, frameOf(F.x, F.z, F.dx, F.dz), FLOOR_Y), h = F.w / 2;
    f.ramp(-h, h, 0, F.low, 0, F.run + (F.ramp ? 0 : TREAD / 2));
  }
  const host = Rails.frame(k, WORLD, { base: FLOOR_Y, solid: true });
  for (const path of P.guards) Rails.guard(host, path.map(([x, z]): P3 => [x, 0, z]), { kind: 'picket', h: 1.05 });
}


function fittings(g: Brush, P: Plan, S: Side) {
  if (!g.hi) return;
  if (S.meters !== undefined) {
    const s = S.meters - 0.2, o = -0.22, grey = sf(0xb0b4b6), cx = s + 0.72;
    g.use(grey, 0.92).block(s - 0.09, s + 0.09, 0.4, 2.4, o, o + 0.16, 0.01);
    g.use(grey).block(cx - 0.15, cx + 0.15, 0.7, 2.4, o, o + 0.28, 0.012);
    g.block(s + 0.09, cx - 0.15, 2.22, 2.4, o, o + 0.16, 0.008);
    g.use(grey, 0.85).block(cx - 0.17, cx + 0.17, 2.4, 2.44, o, o + 0.31, 0);
    if (g.close) {
      g.use(sf(0x5d6163)).frame(cx - 0.12, cx + 0.12, 0.75, 2.35, 0.01, o + 0.284, o + 0.28, 1, ALL, 0.01, false);
      g.front(cx - 0.12, cx + 0.12, 1.6, 1.61, o + 0.284);
      for (let i = 0; i < 4; i++) g.front(cx - 0.07, cx + 0.07, 0.9 + i * 0.05, 0.915 + i * 0.05, o + 0.284);
      g.block(cx - 0.1, cx - 0.08, 1.35, 1.5, o + 0.28, o + 0.31, 0);
      g.use(sf(0xc8a020)).front(cx - 0.05, cx + 0.05, 1.95, 2.05, o + 0.284);
    }
    g.use(grey, 0.9);
    for (const x of [cx - 0.07, cx + 0.07, s]) g.cyl(x, o + 0.1, 0, x === s ? 0.4 : 0.7, 0.035, 6, 0.035, false);
    g.cyl(cx, o + 0.1, 2.44, 2.8, 0.04, 6, 0.04, false);
    for (const [dx, y0, n] of [[-0.24, 0.55, 6], [0.24, 0.71, 5]]) {
      const x = s + dx;
      g.use(grey).block(x - 0.14, x + 0.14, y0 - 0.15, y0 + (n - 1) * 0.3 + 0.15, o, o + 0.2, 0.008);
      for (let j = 0; j < n; j++) {
        const y = y0 + j * 0.3, f = o + 0.2;
        if (!g.close) { g.use(sf(0x9fb0b8)).disc(x, y, f, f + 0.1, 0.085, 6); continue; }
        g.use(sf(0x5c6166)).disc(x, y, f, f + 0.03, 0.105, 10);
        g.use(sf(0xc9cfd0)).disc(x, y, f + 0.03, f + 0.07, 0.08, 10);
        g.use(sf(0x2e3234)).front(x - 0.04, x + 0.04, y + 0.005, y + 0.035, f + 0.074);
        g.use(sf(0x8fa4ae, SURF.glass));
        for (let i = 0; i < 10; i++) {
          const p = (i / 10) * 6.2832, q = ((i + 1) / 10) * 6.2832, R = (t: number, r: number, d: number): P3 => [x + Math.cos(t) * r, y + Math.sin(t) * r, f + d];
          g.q(R(p, 0.088, 0.03), R(q, 0.088, 0.03), R(q, 0.07, 0.12), R(p, 0.07, 0.12), [Math.cos(p), Math.sin(p), 0.3]);
        }
      }
    }
  }
  const st = S.zones.find((z) => z.skin === 'strip');
  if (st) for (const [i, side] of [[2, -1], [4, 1], [5, -1]]) {
    const x = (st.s0 + st.s1) / 2 + side * 0.45, y = ((i + 0.72) * LOW_TOP) / 7;
    g.use(sf(0x55595c));
    g.block(x - 0.09, x + 0.09, y - 0.09, y + 0.09, st.o, st.o + 0.07, 0.01);
    if (g.close) { g.use(sf(0x2a2c2e)); for (const d of [-0.04, 0, 0.04]) g.front(x - 0.065, x + 0.065, y + d - 0.008, y + d + 0.008, st.o + 0.073); }
  }
  if (S.spout !== undefined) {
    const s = S.spout;
    g.use(sf(0x5f676e)).block(s - 0.18, s + 0.18, TOP - 0.8, TOP - 0.48, 0, 0.22, 0.01);
    g.post(s, 0.09, -0.4, TOP - 0.8, 0.12, 0.03);
  }
  if (!g.close) return;
  for (const z of S.zones) if ((z.skin === 'grey' || z.skin === 'dark') && z.o === 0) for (const h of z.holes) {
    if (!h.n || h.s1 + 0.45 > z.s1 || h.y1 + 0.3 > z.y1 || hash(h.cell, P.seed) < 0.35) continue;
    const x = h.s1 + 0.28, y = h.y1 + 0.12;
    g.use(z.skin === 'grey' ? sf(0x7c858c) : sf(0x6a6c6c));
    g.cheek([[0, y - 0.07], [0.08, y - 0.07], [0.03, y + 0.07], [0, y + 0.07]], x - 0.07, x + 0.07);
  }
}

function roof(g: Brush, b: Block, P: Plan, S: Side) {
  const len = S.e.len, wid = P.sides.find((q) => q.kind === 'end')!.e.len;
  const groups: [number, number][] = b.long ? [[4.5, 4.2], [10, 7.2], [13.5, 7.2], [19, 4.2]] : [[5, 3], [5, wid - 3], [12.5, 3], [12.5, wid - 3]];
  for (const [s, o] of groups) {
    g.use(sf(0x55575a)).cube(s - 1.4, s + 1.4, DECK - 0.05, DECK + 0.12, -o - 0.5, -o + 0.5, 0, L | R | T);
    if (!g.hi) { g.use(PLANT).cube(s - 1.28, s + 1.28, DECK + 0.12, DECK + 0.85, -o - 0.38, -o + 0.38, 0, L | R | T); continue; }
    for (let i = -1; i <= 1; i++) {
      const x = s + i * 0.9;
      g.use(PLANT).cube(x - 0.38, x + 0.38, DECK + 0.12, DECK + 0.85, -o - 0.38, -o + 0.38, 0, L | R | T);
      if (g.hi) {
        g.use(GRILLE).front(x - 0.3, x + 0.3, DECK + 0.2, DECK + 0.75, -o + 0.385);
        rear(g, x - 0.3, x + 0.3, DECK + 0.2, DECK + 0.75, -o - 0.385);
        g.use(sf(0x2a2b2c)).lathe(x, -o, [[0.28, DECK + 0.86], [0, DECK + 0.86]], 8);
      }
    }
  }
  g.use(GALV, 0.8).cube(len / 2 - 0.6, len / 2 + 0.6, DECK - 0.05, DECK + 0.4, -2.6, -1.4, 0.02, L | R | T);
}

function planter(k: MassSite, [x, z]: XZ) {
  const y = FLOOR_Y, e: Edge = { a: [x, z], b: [x + 1, z], len: 1, tx: 1, tz: 0, nx: 0, nz: 1 };
  const g = pen(k, e, y), h = 0.8, t = 0.07;
  g.use(sf(0x3c3f41)).cube(-h + t, h - t, 0, 0.1, -h + t, h - t, 0, L | R, 0.6);
  g.use(sf(0x6c7072)).cube(-h, h, 0.1, 0.56, -h, h, 0, L | R | B);
  g.use(SOIL); level(g, -h, h, 0.57, -h, h);
  g.use(CEDAR);
  for (const d of [-1, 1]) {
    g.cube(-h - 0.03, h + 0.03, 0.56, 0.63, d * (h - 0.04) - 0.07, d * (h - 0.04) + 0.07, 0.008, ALL);
    g.cube(d * (h - 0.04) - 0.07, d * (h - 0.04) + 0.07, 0.56, 0.63, -h + 0.11, h - 0.11, 0.008, T | B);
  }
}

function block(b: Block): Site {
  return {
    id: b.id,
    arrange: (city, m, reg) => arrange(b, city, m, reg),
    *draw(k) {
      const P = plans.get(k.model.detail!);
      if (!P) return;
      sweep(k);
      for (const S of P.sides) {
        wall(pen(k, S.e, FLOOR_Y), P, S);
        windows(k, P, S);
        if (S.entry) entrance(k, b, P, S);
        fittings(pen(k, S.e, FLOOR_Y), P, S);
        yield;
      }
      const west = P.sides.find((S) => facing(S.e) === 'W');
      if (west && k.lod < 2) roof(pen(k, west.e, FLOOR_Y), b, P, west);
      yield* drawPodium(k, P.podium, P.skins.paver);
      if (k.lod < 2) for (const p of b.planters ?? []) planter(k, p);
    },
    collide(k) {
      const P = plans.get(k.model.detail!);
      if (!P) return;
      solidPodium(k, P.podium);
      for (const [x, z] of b.planters ?? []) k.m.box(x, FLOOR_Y, z, 1.7, 0.8, 1.7);
    },
  };
}

const unloadMade = () => (block({ id: 'osm:way/618536003', outer: 'W', cross: 'S', long: false, units: ['609', '105-108', '205-208', '305-308'], planters: [[-1560.8, -226.3]] })) as Partial<UnloadSite>;
export default {
  id: 'osm:way/618536003',
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
} satisfies UnloadSite;
