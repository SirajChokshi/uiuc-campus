
import { claimEntry, type EntryFit } from '../realism/mf-craft-entry2.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import { plaque } from '../realism/mf-craft-signs.ts';
import { drawPlaced, place, type WindowOpts } from '../realism/mf-craft-windows.ts';
import * as P from '../realism/mf-parts.ts';
import { site, type KitWall } from '../realism/mf-site-kit.ts';
import { SURF, type MassSite, type P3, type Surf } from './_api.ts';
import { Layout, MAT, band, corners, door, dress, groundOn, holes, joinEll, leader, light, mat, paint, pen, sideOf, type Brush, type Kind } from './_warm-air-research-house-kit.ts';

const FH = 2.95, SILL = 1.25, TOP = 6.8, CH = 3.8, ATTIC = TOP + 0.35, FL = 0.48, REC = 0.55, LAND = 1.6, B = 4, L = 1, R = 2, T = 8;
const WHITE = paint(0xf1ece0), SHADE = paint(0xd9d3c4), GREEN = paint(0x2f5a48), PIPE = paint(0x4f6b62, SURF.metal);
const base: Kind = { w: 0.95, h: 1.75, cols: 3, rows: 4, rail: [0.5], frame: 0xf1eee4, recess: 0.1, casing: 0.11, trim: WHITE, sill: 'wood', shutters: GREEN, shutterW: 0.4 };
const LOW: Kind = { ...base, head: 'cap' };
const UP: Kind = { ...base, h: 1.45 };
const PLAIN: Kind = { ...UP, shutters: undefined }, BACK: Kind = { ...LOW, shutters: undefined };
const PORCH: Kind = { w: 0.62, h: 1.9, cols: 2, rows: 5, frame: 0xf1eee4, recess: 0.1, casing: 0.08, trim: WHITE, sill: 'wood' };
const FRENCH: Kind = { ...PORCH, w: 3.1, h: 2.1, cols: 8, rows: 4 };
const RUN: Kind = { ...FRENCH, w: 3.4 };
const MIDW: Kind = { ...UP, w: 0.75, h: 1.25, shutterW: 0.36 };
const SMALL: Kind = { ...PLAIN, w: 0.7, h: 1.0, rows: 2 }, TWIN: Kind = { ...BACK, w: 1.7, cols: 6 };
const entries = new WeakMap<object, EntryFit>();
const red = () => mat('brick_soldier_stack', 0xc8684a);

function widen(k: MassSite) {
  const { f, c, nv } = k.m, b = k.model.box, S = 0.9;
  for (let v = nv - 1, miss = 0; v >= 0 && miss < 2000; v--) {
    const i = v * 10, x = f[i], z = f[i + 2];
    if (x < b.minX - 1.5 || x > b.maxX + 1.5 || z < b.minZ - 1.5 || z > b.maxZ + 1.5) { miss++; continue; }
    miss = 0;
    if (c[v * 4 + 3] !== SURF.siding || f[i + 9] !== 0) continue;
    f[i + 6] = (x + z) * S; f[i + 7] = f[i + 1] * S;
  }
}

function sash(k: Kind, seed: number, plain: boolean): WindowOpts {
  const o: WindowOpts = { plain, frame: 0xf1eee4, frameW: 0.05, muntin: 0.022, depth: 0.1, sill: false, reveal: WHITE, seed };
  const cols = k.cols ?? 3, rows = k.rows ?? 4;
  if (k.w > 2.5) return { ...o, kind: 'fixed', lights: [1, 2, 1].map((share) => ({ share, grid: [share * 2, 5] as [number, number] })) };
  if (cols === 6) return { ...o, kind: 'hung', lights: 2, upper: [3, 2], lower: [3, 2] };
  if (rows === 5) return { ...o, kind: 'casement', grid: [2, 5] };
  return { ...o, kind: 'hung', upper: [cols, rows / 2], lower: [cols, rows / 2] };
}
const bays = (L: number, c: number) => [1.45, (1.45 + c) / 2, c, (c + L - 1.45) / 2, L - 1.45];

function dentils(g: Brush, a: number, b: number, y: number, o: number, h = 0.1, d = 0.08, pitch = 0.16) {
  if (!g.hi) { g.use(SHADE).front(a, b, y - h, y, o + d * 0.5); return; }
  g.use(WHITE);
  const n = Math.max(1, Math.round((b - a) / pitch)), p = (b - a) / n;
  for (let i = 0; i < n; i++) { const x = a + (i + 0.5) * p; g.box(x - p * 0.28, x + p * 0.28, y - h, y, o, o + d, 0, g.close ? L | R | B : B); }
}
function rosette(g: Brush, x: number, y: number, r: number, o: number) {
  if (!g.close) { g.use(SHADE).disc(x, y, o, o + 0.03, r, 8); g.use(WHITE).poly([[x - r * 0.6, y], [x, y - r * 0.6], [x + r * 0.6, y], [x, y + r * 0.6]], o + 0.04); return; }
  g.use(SHADE).disc(x, y, o, o + 0.015, r, 10);
  g.use(WHITE);
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * Math.PI * 2, at = (u: number, v: number): [number, number] => [x + r * u * Math.cos(t + v), y + r * u * Math.sin(t + v)];
    g.slab([at(0.3, -0.4), at(0.65, -0.36), at(0.92, 0), at(0.65, 0.36)], o + 0.015, o + 0.04);
  }
  g.use(SHADE).disc(x, y, o + 0.035, o + 0.06, r * 0.3, 8);
}
function pickets(w: KitWall, path: P3[]) {
  const up = (p: P3, v: number): P3 => [p[0], p[1] + v, p[2]], H = 0.95;
  pen(w, (g) => {
    g.use(MAT.iron);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], len = Math.hypot(b[0] - a[0], b[2] - a[2]), ns = -(b[2] - a[2]) / len, no = (b[0] - a[0]) / len;
      if (g.hi) { g.bar(up(a, H), up(b, H), 0.05, 0.04); g.bar(up(a, 0.1), up(b, 0.1), 0.03); }
      else for (const s of [1, -1]) g.q(up(a, H - 0.04), up(b, H - 0.04), up(b, H + 0.02), up(a, H + 0.02), [ns * s, 0, no * s]);
      const n = Math.max(1, Math.round(len / (g.hi ? 0.16 : 1.2))), every = Math.max(1, Math.round(1.8 / (len / n)));
      for (let j = 0; j <= n; j++) {
        const t = j / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, o = a[2] + (b[2] - a[2]) * t;
        if (g.hi && (j % every === 0 || j === n)) g.bar([x, y, o], [x, y + H, o], 0.05);
        else if (g.close) g.bar([x, y + 0.1, o], [x, y + H, o], 0.018);
        else g.strip(x, y + 0.1, y + H, o, g.hi ? 0.025 : 0.06, ns, no);
      }
    }
  }, (g) => { for (let i = 1; i < path.length; i++) g.bar(up(path[i - 1], H / 2), up(path[i], H / 2), 0.06, H, 1, true); });
}
function cornice(w: KitWall, rich: boolean, a = 0, b = w.length) {
  const y = TOP - 0.42;
  pen(w, (g) => {
    g.use(WHITE).box(a, b, y - 0.42, y + 0.2, 0, 0.03, 0, 0);
    g.box(a - 0.04, b + 0.04, y - 0.48, y - 0.42, 0, 0.06, 0, L | R | B | T);
    g.box(a - 0.2, b + 0.2, y, y + 0.22, 0, 0.2, 0, L | R | B);
    if (rich) dentils(g, a, b, y, 0.03, 0.12, 0.1, 0.18);
    if (g.hi && rich) for (const x of P.spaced(0.7, b - 0.7, 1.3)) rosette(g, x, y - 0.27, 0.13, 0.03);
  });
}
function doorway(w: KitWall, e: EntryFit) {
  const Q = e.recess!, a = Q.s0, b = Q.s1, c = (a + b) / 2, y0 = e.floor, y1 = Q.top, pw = 0.26, d = 0.16;
  pen(w, (g) => {
    for (const x of [a - pw, b]) {
      g.use(WHITE).box(x, x + pw, y0, y1, 0, d, 0, L | R);
      if (!g.hi) continue;
      g.box(x - 0.02, x + pw + 0.02, y0, y0 + 0.25, 0, d + 0.03, 0, L | R | T);
      g.box(x - 0.03, x + pw + 0.03, y1 - 0.12, y1, 0, d + 0.04, 0, L | R | B);
      g.box(x - 0.01, x + pw + 0.01, y1 - 0.2, y1 - 0.16, 0, d + 0.015, 0, L | R | B | T);
      g.use(SHADE, 0.9);
      for (let i = 0; i < 4; i++) { const u = x + 0.04 + i * 0.05; g.front(u, u + 0.03, y0 + 0.35, y1 - 0.3, d + 0.005); }
    }
    const l = a - pw - 0.03, r = b + pw + 0.03, yc = y1 + 0.24, yt = yc + 0.14;
    g.use(WHITE).box(l, r, y1, yc, 0, d + 0.02, 0, L | R | B);
    dentils(g, l, r, yc, d + 0.02, 0.07, 0.06, 0.11);
    g.use(WHITE).box(l - 0.12, r + 0.12, yc, yt, 0, d + 0.2, 0.01);
    const hw = (r - l) / 2 + 0.12, rise = 0.62, t = 0.13, o = d + 0.2;
    g.use(paint(0xe6e0d2)).poly([[c - hw + 0.1, yt], [c + hw - 0.1, yt], [c, yt + rise - 0.04]], d);
    g.use(WHITE);
    for (const s of [-1, 1]) {
      const x = c + s * hw;
      g.slab([[x, yt], [c, yt + rise], [c, yt + rise - t], [x - s * 0.26, yt]], 0, o);
    }
    if (g.hi) {
      for (const [x, s] of [[a, 1], [b, -1]] as const) for (const [v0, v1] of [[y0 + 0.2, y0 + 0.95], [y0 + 1.15, y1 - 0.2]]) {
        const u = x + s * 0.012, p = -REC + 0.1, q = -0.1;
        g.use(SHADE).q([u, v0, p], [u, v0, q], [u, v1, q], [u, v1, p], [s, 0, 0]);
        g.use(WHITE).q([u + s * 0.01, v0 + 0.06, p + 0.05], [u + s * 0.01, v0 + 0.06, q - 0.05], [u + s * 0.01, v1 - 0.06, q - 0.05], [u + s * 0.01, v1 - 0.06, p + 0.05], [s, 0, 0]);
      }
    }
    const lo = -REC / 2, ly = y1 - 0.5;
    g.use(MAT.iron).bar([c, ly + 0.3, lo], [c, y1, lo], 0.02);
    g.cyl(c, lo, ly + 0.26, ly + 0.36, 0.12, 4, 0.02); g.cyl(c, lo, ly - 0.04, ly, 0.03, 4, 0.08);
    g.use(MAT.lamp).cyl(c, lo, ly, ly + 0.26, 0.075, 4, 0.105, false);
    if (g.hi) { g.use(MAT.iron); for (let i = 0; i < 4; i++) { const k = (i / 4) * Math.PI * 2; g.bar([c + 0.08 * Math.cos(k), ly, lo + 0.08 * Math.sin(k)], [c + 0.11 * Math.cos(k), ly + 0.26, lo + 0.11 * Math.sin(k)], 0.018); } }
  });
  Lights.wash(w, c, y1 - 0.45, -REC / 2, { intensity: 0.6, range: 2.2, back: 1.2 });
  Lights.downlight(w, c, y1 - 0.4, 0.1, { intensity: 0.7, range: 4.5, spread: 90 });
  w.castLight(c, y0 + 1.2, 1.6, { intensity: 0.8, range: 5 });
}

function escape(w: KitWall, c: number) {
  const y = ATTIC, h = 1.2, hw = 0.4, sw = 0.3, gap = 0.12, out = hw + gap + sw, lx = hw + gap + sw / 2;
  const arch = (rad: number, n: number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => [c + rad * Math.cos((i / n) * Math.PI), y + h + rad * Math.sin((i / n) * Math.PI)]);
  pen(w, (g) => {
    const n = g.hi ? 8 : 4;
    g.use(WHITE).front(c - out - 0.1, c + out + 0.1, y, y + h, 0.025);
    if (g.lod > 1) { g.use(MAT.glass).front(c - hw, c + hw, y, y + h + 0.2, 0.05); return; }
    g.sheet([[c - hw - 0.1, y + h], [c + hw + 0.1, y + h], ...arch(hw + 0.1, n).slice(1, -1)], 0.03);
    g.box(c - out - 0.16, c + out + 0.16, y + h, y + h + 0.1, 0, 0.1, 0);
    if (g.hi) g.box(c - out - 0.14, c + out + 0.14, y - 0.07, y, 0, 0.08, 0);
    g.use(MAT.glass).sheet([[c - hw, y], [c + hw, y], ...arch(hw, n)], 0.04);
    for (const s of [-1, 1]) g.front(c + s * lx - sw / 2, c + s * lx + sw / 2, y + 0.06, y + h - 0.08, 0.04);
    g.use(WHITE);
    if (g.hi) {
      for (const x of [-hw / 3, hw / 3]) g.front(c + x - 0.014, c + x + 0.014, y, y + h + hw * 0.9, 0.05);
      for (let i = 1; i <= 4; i++) g.front(c - hw, c + hw, y + (i * h) / 4 - 0.014, y + (i * h) / 4 + 0.014, 0.052);
      for (const s of [-1, 1]) for (let i = 1; i < 4; i++) g.front(c + s * lx - sw / 2, c + s * lx + sw / 2, y + (i * h) / 4 - 0.014, y + (i * h) / 4 + 0.014, 0.05);
    } else g.front(c - hw, c + hw, y + h / 2 - 0.03, y + h / 2 + 0.03, 0.05);
    const a = c - 0.95, b = c + 0.35, f = y - 0.1, o = 0.85, t = 0.045, H = 1.0;
    g.use(paint(0xd8d2c2, SURF.metal)).cube(a, b, f - 0.05, f, 0, o, 0);
    for (const x of [a, b]) {
      g.bar([x, f, o], [x, f + H, o], t); g.bar([x, f + H, 0], [x, f + H, o], t);
      if (g.hi) { g.bar([x, f + H / 2, 0], [x, f + H / 2, o], t); g.bar([x, f - 0.5, 0], [x, f - 0.04, o - 0.1], t); }
    }
    g.bar([a, f + H, o], [b, f + H, o], t); g.bar([a, f + H / 2, o], [b, f + H / 2, o], t);
    const l0 = a + 0.1, l1 = a + 0.55, foot = 3.5, lo = o + 0.04;
    for (const x of [l0, l1]) g.bar([x, foot, lo], [x, f + H, lo], t);
    for (let v = foot + 0.3; v < f; v += g.hi ? 0.3 : 0.9) g.bar([l0, v, lo], [l1, v, lo], 0.03);
  });
}

export default site({
  id: 'osm:way/557571009',
  far: true,
  style(st) { st.plinthH = 0; st.cornice = 0; st.bands = false; st.parapet = 0; },
  arrange(city, m) {
    const lay = new Layout(city, m, 0xf1eee4), BRICK = mat('brick_red', 0x9a4a36);
    let n = 0;
    if (m.detail!.length > 2) joinEll(m, 0, 2);
    lay.hand = (w, h) => { const sd = sideOf(w.e); place(m, w, h, sash(h.kind, ++n, sd === 'N' || (sd !== 'S' && !h.kind.shutters))); };
    for (const o of m.doors ?? []) {
      o.kind = 'flush'; o.ramp = false;
      if (sideOf(o.wall.e) !== 'S') continue;
      const R0 = red();
      const fit = claimEntry(m, o, { floor: FL, manner: 'classic', trim: WHITE, lamps: false,
        door: { kind: 'panel', color: 0xe8dcc0, frame: WHITE, width: 1.05, height: 2.2, transom: { h: 0.3, lights: 4 }, handle: 'knob', casing: 'none' },
        recess: { depth: REC, width: 1.3, height: 2.62, lining: WHITE, back: WHITE, soffit: WHITE, floor: R0 },
        steps: { width: 1.88, landing: LAND, risers: 3, tread: 0.34, surf: R0, riserSurf: R0, noseSurf: R0, sideSurf: R0, nose: 0, noseH: 0.03, joints: 0, rails: { sides: 'right', kind: 'picket', surf: MAT.iron } } });
      if (fit) entries.set(m.detail!, fit);
    }
    for (const f of [...lay.walls(0), ...lay.walls(2)]) {
      f.coat(0, f.L, BRICK, -1e4, 0.55).dry();
      const plain = f.mass === 2 || f.side === 'N' || f.side === 'W';
      const pair = (c: number) => { f.col(c, SILL, plain ? BACK : LOW, 1, 2.6, undefined, plain ? '' : 'low'); f.col(c, SILL + FH, plain ? PLAIN : UP, 1, 2.6); };
      if (f.mass === 2) {
        if (f.side === 'N') { pair(1.6); pair(f.L - 1.6); }
        else if (f.side === 'W') pair(f.L / 2);
        else f.col(f.doors[0]?.s ?? f.L / 2, SILL + FH, PLAIN, 1, 2.6);
      } else if (f.side === 'S') { const c = f.doors[0]?.s ?? f.L / 2; bays(f.L, c).forEach((x, i) => { if (i === 2) f.col(x, SILL + FH + 0.2, MIDW, 1, 2.6); else pair(x); }); }
      else if (f.side === 'E') for (const x of [1.45, f.L - 1.45]) { f.col(x, SILL, { ...LOW, shutterW: 0.34 }, 1, 2.6, undefined, 'low'); f.col(x, SILL + FH, { ...UP, shutterW: 0.34 }, 1, 2.6); }
      else if (f.side === 'W') for (const x of [f.L / 2 - 1.5, f.L / 2 + 1.5]) f.col(x, SILL + FH, UP, 1, 2.6, undefined, 'over');
      else { f.col(1.5, SILL + 0.3, { ...TWIN, h: 1.45 }, 1, 2.6); f.col(1.5, SILL + FH, PLAIN, 1, 2.6); f.col(4.9, SILL + FH + 0.45, SMALL, 1, 2.6); f.col(4.9, SILL + 0.6, SMALL, 1, 2.6); }
      f.done();
    }
    for (const f of lay.walls(1)) {
      f.coat(0, f.L, BRICK, -1e4, 0.55);
      if (f.side === 'S') f.col(f.L / 2, 0.9, FRENCH, 1, 2.6);
      else if (f.side === 'W') f.col(f.L / 2, 0.9, RUN, 1, 2.6);
      else f.row(0.3, f.L - 0.3, 2, 1.1, PORCH, 1, 2.6);
      f.done();
    }
  },
  draw(k) { widen(k); drawPlaced(k); },
  build(k) {
    const east = k.wall('E', 0), south = k.wall('S', 0), BRICK = mat('brick_red', 0x9a4a36);
    if (east) {
      const peak = TOP + 5.2;
      pen(east, (g) => {
        g.use(BRICK);
        g.slab([[CH - 0.95, -0.6], [CH + 0.95, -0.6], [CH + 0.95, 3.0], [CH + 0.55, 3.8], [CH + 0.55, peak], [CH - 0.55, peak], [CH - 0.55, 3.8], [CH - 0.95, 3.0]], -0.5, 0.6, true);
        if (k.lod === 2) return;
        g.use(BRICK, 0.92).cube(CH - 0.63, CH + 0.63, peak - 0.35, peak - 0.15, -0.58, 0.68, 0.01);
        g.use(MAT.concrete).cube(CH - 0.6, CH + 0.6, peak, peak + 0.1, -0.55, 0.65, 0.01);
        g.use(paint(0x8a5a44)).cube(CH - 0.25, CH + 0.25, peak + 0.1, peak + 0.35, -0.15, 0.25, 0.01);
        if (!g.close) return;
        g.use(WHITE);
        const a = CH - 0.5, b = CH + 0.5, o = 0.66;
        for (let i = 0; i <= 5; i++) g.post(a + i * 0.2, i % 5 ? 0.035 : 0.07, 0.3, 2.4 + Math.sqrt(Math.max(0, 0.25 - (i * 0.2 - 0.5) ** 2)), o, 0.6, 1, true);
        for (let y = 0.4; y < 2.5; y += 0.22) g.rail(y, 0.035, a, b, o + 0.01, 0.62, 1, true);
        for (let i = 0; i < 8; i++) {
          const p = (i / 8) * Math.PI, q = ((i + 1) / 8) * Math.PI;
          g.bar([CH + 0.5 * Math.cos(p), 2.4 + 0.5 * Math.sin(p), o], [CH + 0.5 * Math.cos(q), 2.4 + 0.5 * Math.sin(q), o], 0.05, 0.07);
        }
      }, (g) => g.solid(CH - 0.95, CH + 0.95, -0.6, 3, 0, 0.6));
    }
    const west = k.wall('W', 0);
    if (west) escape(west, west.length / 2);
    if (k.lod === 2) return;
    for (const w of k.walls) {
      const side = sideOf(w.raw.e), ell = w.mass === 2, eave = (side === 'S' || side === 'N') !== ell;
      if (side === 'S' || (k.close && side === 'E' && !ell)) dress(w);
      else if (side === 'W' && w.mass === 0) dress(w, (h) => h.tag === 'over');
      if (k.close || (k.lod === 0 && side === 'S')) { corners(w, WHITE, 0.7, w.top, 0.16); band(w, WHITE, 0.55, 0.72, 0.04); }
      if (w.mass !== 1) {
        if (k.lod && side !== 'S') continue;
        for (const h of holes(w)) if (h.tag === 'low') pen(w, (g) => { g.use(WHITE).box(h.s0 - 0.14, h.s1 + 0.14, h.y1 + 0.16, h.y1 + 0.3, 0, 0.06, 0.01); g.box(h.s0 - 0.22, h.s1 + 0.22, h.y1 + 0.3, h.y1 + 0.38, 0, 0.14, 0.015); });
        if (side === 'N' && !ell) { P.meter(w, 3.3, 1.5, { kind: 'electric', count: 2 }); P.conduit(w, [[3.3, 1.8], [3.3, TOP - 0.9]], { r: 0.03, box: true }); }
        if (eave) {
          cornice(w, side === 'S', w.runs[0]?.s0 ?? 0, w.runs[w.runs.length - 1]?.s1 ?? w.length);
          if (side === 'S') for (const x of [0.22, w.length - 0.22]) leader(w, x, PIPE, 0.4, 0);
          else leader(w, ell && side === 'E' ? w.length - 0.22 : 0.22, PIPE, 0.4, 0);
        }
      } else {
        if (k.lod === 0) P.cornice(w, { kind: 'plain', y: w.top + 0.05, h: 0.35, d: 0.25, surf: WHITE });
        pen(w, (g) => {
          g.use(WHITE);
          for (const h of holes(w)) if (h.kind.w > 2) for (const t of [0.25, 0.75]) g.box(h.s0 + h.kind.w * t - 0.07, h.s0 + h.kind.w * t + 0.07, h.y0, h.y1, -0.1, 0.03, 0);
        });
        pen(w, (g) => {
          const y = w.top + 0.05, o = -0.12, a = side === 'N' ? 0 : 0.12, b = side === 'S' ? w.length : w.length - 0.12, n = Math.max(1, Math.round((b - a) / 1.9)), L = (b - a) / n;
          g.use(WHITE);
          g.cube(a, b, y + 0.82, y + 0.89, o - 0.06, o + 0.06, 0.01); g.cube(a, b, y + 0.1, y + 0.16, o - 0.04, o + 0.04, 0);
          for (let i = 0; i <= n; i++) {
            const x = a + L * i;
            g.cube(x - 0.07, x + 0.07, y, y + 0.95, o - 0.07, o + 0.07, 0.01);
            if (g.hi && (side !== 'W' || (i > 0 && i < n))) {
              if (g.close) g.cube(x - 0.1, x + 0.1, y + 0.95, y + 1.0, o - 0.1, o + 0.1, 0.01);
              if (g.close) g.lathe(x, o, [[0.05, y + 1.0], [0.03, y + 1.05], [0.09, y + 1.14], [0.08, y + 1.2], [0.03, y + 1.25], [0.035, y + 1.3], [0, y + 1.34]], 8); 
            }
            if (i === n || !g.close) continue;
            const m = Math.round(L / 0.6), u = (L - 0.14) / m;
            for (let j = 0; j < m; j++) {
              const p = x + 0.07 + j * u, q = p + u;
              const c = (p + q) / 2;
              g.bar([p, y + 0.16, o], [p, y + 0.5, o], 0.03); g.bar([p, y + 0.5, o], [c, y + 0.82, o], 0.03); g.bar([q, y + 0.5, o], [c, y + 0.82, o], 0.03);
              if (g.close && j < m - 1) { g.bar([c, y + 0.5, o], [q, y + 0.82, o], 0.025); g.bar([c + u, y + 0.5, o], [q, y + 0.82, o], 0.025); }
            }
          }
        });
      }
    }
    for (const { wall: w, door: d } of k.doors) if (!d.main) { door(w, d, { frame: WHITE, leaf: paint(0xe6dcc2) }); P.stoop(w, d, { width: 2.0, landing: 1.25, rails: 'none' }); light(w, d.s, d.y1 + 0.4); }
    const e = entries.get(k.raw.model.detail!);
    if (south && e?.recess && e.steps) {
      const w = south, d = { s: (e.s0 + e.s1) / 2 };
      doorway(w, e);
      const top = e.floor, a = e.steps.s0, end = -2.0, o0 = 0.25, o1 = 1.55, turn = -3.4, far = 8.6;
      const g1 = groundOn(k, w, (end + turn) / 2, far), g0 = Math.max(g1, groundOn(k, w, end, 1)) + 0.22;
      const yAt = (x: number) => g0 + ((top - g0) * (x - end)) / (a - end);
      const deckQ: P3[][] = [
        [[end, g0, o0], [a, top, o0], [a, top, o1], [end, g0, o1]],
        [[turn, g0, o0], [end, g0, o0], [end, g0, o1], [turn, g0, o1]],
        [[turn, g0, o1], [end, g0, o1], [end, g1, far], [turn, g1, far]],
      ];
      const lo = g1 - 0.5, sideQ: [P3, P3, P3][] = [[[end, g0, o1], [a, top, o1], [0, 0, 1]], [[turn, g0, o0], [end, g0, o0], [0, 0, -1]], [[end, g0, o0], [a, top, o0], [0, 0, -1]], [[turn, g0, o0], [turn, g0, o1], [-1, 0, 0]], [[turn, g0, o1], [turn, g1, far], [-1, 0, 0]], [[end, g0, o1], [end, g1, far], [1, 0, 0]]];
      const ramp = (g: Brush) => {
        g.use(MAT.concrete);
        for (const [p, q, u, v] of deckQ) g.q(p, q, u, v, [0, 1, 0]);
        for (const [p, q, n] of sideQ) g.q([p[0], lo, p[2]], [q[0], lo, q[2]], q, p, n);
      };
      pen(w, ramp, ramp);
      const guard = (path: P3[]) => pickets(w, path);
      guard([[end - 0.06, g1, far], [end - 0.06, g0, o1 - 0.06], [a, top, o1 - 0.06]]);
      guard([[turn + 0.06, g1, far], [turn + 0.06, g0, o0 + 0.06], [end, g0, o0 + 0.06], [a - 0.3, yAt(a - 0.3), o0 + 0.06]]);
      plaque(w, '1108 Stoughton', d.s - 2.6, yAt(d.s - 2.6) + 0.7, { w: 1.1, h: 0.22, o: o1 + 0.02, bg: '#3e3a36', fg: '#f2efe6', over: true });
    }
    if (south && k.lod === 0) {
      const x = (e ? (e.s0 + e.s1) / 2 : 7) + 2.4, o = 4.6, y = groundOn(k, south, x, o);
      pen(south, (g) => {
        g.use(MAT.iron).cyl(x, o, y - 0.2, y + 0.4, 0.1, 8, 0.07); g.cyl(x, o, y + 0.4, y + 2.2, 0.045, 8);
        g.cyl(x, o, y + 2.15, y + 2.22, 0.06, 6, 0.12);
        g.use(MAT.lamp).cyl(x, o, y + 2.22, y + 2.6, 0.1, 6, 0.16);
        g.use(MAT.iron).cyl(x, o, y + 2.6, y + 2.78, 0.21, 6, 0.03);
        g.ball(x, y + 2.82, o, 0.04, 6);
        if (g.close) for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2; g.bar([x + 0.105 * Math.cos(t), y + 2.22, o + 0.105 * Math.sin(t)], [x + 0.165 * Math.cos(t), y + 2.6, o + 0.165 * Math.sin(t)], 0.018); }
      }, (g) => g.solid(x - 0.08, x + 0.08, y, y + 2.5, o - 0.08, o + 0.08));
      south.castLight(x, y + 2.4, o + 0.3, { intensity: 1.5, range: 8 });
    }
  },
});
