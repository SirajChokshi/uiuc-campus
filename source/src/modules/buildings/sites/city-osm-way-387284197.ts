import { MODE, SURF, at, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeeece6 };
const TRIMG: Surf = { s: SURF.plain, c: 0xd6d2ca };
const COPE: Surf = { s: SURF.plain, c: 0xdcd8cf };
const STONE = 0xc6b69c;
const MORTAR = 0xa39580;
const TONES = [0xcbb99c, 0xd1c0a3, 0xc2b094, 0xd6c7ad, 0xc8b290, 0xbfb3a0].map((c): Surf => ({ s: SURF.concrete, c }));
const BLOCK: Surf = { s: SURF.glass, c: 0x7f93a6 };
const BLOCK2: Surf = { s: SURF.glass, c: 0x8a9db0 };
const JOINT: Surf = { s: SURF.plain, c: 0xb9bec2 };
const BRONZE: Surf = { s: SURF.plain, c: 0x3a2f28 };
const BLACK: Surf = { s: SURF.plain, c: 0x1c1b1a };
const RED: Surf = { s: SURF.plain, c: 0xa3222c };
const RED2: Surf = { s: SURF.plain, c: 0x7c1820 };
const LITE: Surf = { s: SURF.glass, c: 0x2c3238 };
const CONC: Surf = { s: SURF.concrete, c: 0xa9a59c };
const WALK: Surf = { s: SURF.concrete, c: 0x9a968e };
const SEAM: Surf = { s: SURF.plain, c: 0x807c74 };
const LAMP: Surf = { s: SURF.lamp, c: 0xf2dcae };

const HIGH = 0, FRONT = 1, MID = 2, ENTRY = 3, EAST = 4, GARAGE = 5;
const HX = 991.9;
type Side = 'N' | 'E' | 'S' | 'W';
const DIR: Record<Side, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

type W = [number, Side, number, number, number, number, number[]];
const TWO = [0.5], ONE: number[] = [], PIC = [0.22, 0.78], TRI = [0.34, 0.66];
const WINDOWS: W[] = [
  [HIGH, 'N', HX, HX - 1.35, 3.75, 1.25, TWO], [HIGH, 'E', 870.7, 871.5, 3.75, 1.25, ONE],
  [HIGH, 'E', 875.2, 876.6, 3.75, 1.25, TWO],
  [HIGH, 'S', 987.5, 988.9, 3.6, 1.25, TWO], [HIGH, 'S', 989.8, 991.2, 3.6, 1.25, TWO], [HIGH, 'S', 988.4, 990.2, 1.0, 1.3, TWO],
  [FRONT, 'N', 988.1, 986.85, 2.55, 1.25, TWO], [FRONT, 'E', 867.8, 868.6, 2.55, 1.25, ONE],
  [FRONT, 'N', 983.8, 985.05, 2.55, 1.25, TWO], [FRONT, 'W', 867.8, 868.6, 2.55, 1.25, ONE],
  [FRONT, 'N', 986.8, 985.0, 0.15, 1.25, TRI],
  [MID, 'S', 984.6, 986.0, 1.6, 1.25, TWO],
  [EAST, 'N', 994.12, HX + 0.1, 0.85, 1.5, PIC],
  [EAST, 'E', 873.5, 874.9, 1.0, 1.25, TWO], [EAST, 'S', 992.3, 993.7, 1.0, 1.25, TWO],
  [GARAGE, 'W', 874.0, 875.2, 1.1, 1.0, TWO], [GARAGE, 'S', 980.2, 981.5, 1.1, 1.0, TWO],
];
const BLOCKS: [number, number, number, number, number][] = [[HIGH, 989.5, 3.08, 3, 13], [ENTRY, 989.35, 0.4, 1, 10]];
const U = 0.2;

type R = [number, number, number, number];
const face = (k: MassSite, s: Side) => k.detail.walls.find((w) => w.e.nx * DIR[s][0] + w.e.nz * DIR[s][1] > 0.9)!;
const S = (e: Edge, v: number) => (Math.abs(e.tx) > 0.5 ? (v - e.a[0]) * e.tx : (v - e.a[1]) * e.tz);
const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
function bar(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, a, b, y0, y1, d, true); else flat(k, e, a, b, y0, y1, d);
}

const street = (part: number, e: Edge) => e.nz < -0.5 || part === FRONT || part === ENTRY || (part === HIGH && e.nx > 0.5);

function window(k: MassSite, w: Wall, q: W) {
  const e = w.e, m = k.m, p = S(e, q[2]), r = S(e, q[3]), a = Math.max(0, Math.min(p, r)), b = Math.min(e.len, Math.max(p, r));
  const y0 = k.model.base + q[4], h = q[5], y1 = y0 + h, W = b - a, f = 0.05, i = k.lod ? 0 : 0.06;
  const c0 = a < 0.02, c1 = b > e.len - 0.02;
  const g: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: h, w: W, h, sill: 0, recess: 0.04, cols: 1, rows: 1, group: 1, trimBits: 0, frame: WHITE.c, trim: WHITE.c, frameW: 0.05, lift: 0, fit: 0, uneven: 0, barred: true, band: 0, seed: 11 + Math.round(q[2] * 7) % 50 };
  m.paint(WHITE, k.kit.id(`dov|${W.toFixed(2)}|${h}|${g.seed}`, g), W).wall(e, a, b, y0, y1, 0, 0, 0.03);
  const A = c0 ? -0.07 : a - f, B = c1 ? e.len + 0.07 : b + f;
  if (k.lod === 2) return;
  const lite = !street(q[0], e);
  m.paint(WHITE);
  if (lite) flat(k, e, A, B, y1 - i, y1 + f, 0.06); else bar(k, e, A, B, y1 - i, y1 + f, 0.07);
  bar(k, e, A, B, y0 - 0.07, y0 + i, 0.08);
  if (k.lod) { for (const t of q[6]) flat(k, e, a + t * W - 0.03, a + t * W + 0.03, y0, y1, 0.05); return; }
  if (!c0) { if (lite) flat(k, e, A, a + i, y0, y1, 0.06); else m.relief(e, A, a + i, y0, y1, 0.065); }
  if (!c1) { if (lite) flat(k, e, b - i, B, y0, y1, 0.06); else m.relief(e, b - i, B, y0, y1, 0.065); }
  for (const t of q[6]) if (lite) flat(k, e, a + t * W - 0.03, a + t * W + 0.03, y0, y1, 0.05); else m.relief(e, a + t * W - 0.03, a + t * W + 0.03, y0, y1, 0.055, true);
}

function blocks(k: MassSite, w: Wall, c: number, y: number, cols: number, rows: number) {
  const e = w.e, m = k.m, a = S(e, c) - (cols * U) / 2, b = a + cols * U, y0 = k.model.base + y, y1 = y0 + rows * U;
  if (k.lod) { m.paint(BLOCK); flat(k, e, a, b, y0, y1, 0.03); return; }
  m.paint(JOINT); flat(k, e, a - 0.03, b + 0.03, y0 - 0.03, y1 + 0.03, 0.03);
  m.paint(BLOCK); flat(k, e, a, b, y0, y1, 0.036);
  m.paint(BLOCK2);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if ((i * 7 + j * 3) % 7 < 2) flat(k, e, a + i * U, a + (i + 1) * U, y0 + j * U, y0 + (j + 1) * U, 0.04);
  m.paint(JOINT);
  for (let i = 1; i < cols; i++) flat(k, e, a + i * U - 0.014, a + i * U + 0.014, y0, y1, 0.045);
  for (let j = 1; j < rows; j++) flat(k, e, a, b, y0 + j * U - 0.014, y0 + j * U + 0.014, 0.045);
}

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

function clip(r: R, holes: R[]): R[] {
  let out = [r];
  for (const h of holes) {
    if (h[1] <= r[0] || h[0] >= r[1] || h[3] <= r[2] || h[2] >= r[3]) continue;
    out = out.flatMap(([a, b, c, d]): R[] => {
      if (h[1] <= a || h[0] >= b || h[3] <= c || h[2] >= d) return [[a, b, c, d]];
      const l = Math.max(a, h[0]), q = Math.min(b, h[1]), res: R[] = [];
      if (h[0] > a) res.push([a, h[0], c, d]);
      if (h[1] < b) res.push([h[1], b, c, d]);
      if (h[2] > c) res.push([l, q, c, h[2]]);
      if (h[3] < d) res.push([l, q, h[3], d]);
      return res;
    });
  }
  return out.filter((q) => q[1] - q[0] > 0.04 && q[3] - q[2] > 0.03);
}

function ashlar(k: MassSite, w: Wall, holes: R[], top: number, lean: boolean) {
  const e = w.e, m = k.m, base = k.model.base, J = 0.008;
  const rnd = rng(Math.round(e.a[0] * 31 + e.a[1] * 17));
  for (const r of w.runs) {
    const lo = Math.max(r.hide, Math.min(r.g0, base) - 0.05);
    if (lo > top - 0.1) continue;
    m.paint({ s: SURF.concrete, c: MORTAR }); flat(k, e, r.s0, r.s1, lo, top, 0.008);
    const put = (a: number, b: number, c: number, d: number) => {
      const t = TONES[Math.floor(rnd() * TONES.length)];
      c = Math.max(c, lo); d = Math.min(d, top);
      if (d - c < 0.04) return;
      m.paint(t);
      for (const q of clip([a + J, b - J, c + J, d - J], holes)) flat(k, e, q[0], q[1], q[2], q[3], 0.016);
    };
    for (let y = base - 0.3; y < top;) {
      const H = (lean ? [0.36, 0.44] : [0.3, 0.36, 0.42])[Math.floor(rnd() * (lean ? 2 : 3))];
      for (let x = r.s0; x < r.s1 - 0.01;) {
        let L = lean ? 1.5 + rnd() * 1.5 : 0.7 + rnd() * 1.05;
        if (r.s1 - x - L < 0.4) L = r.s1 - x;
        const kind = rnd();
        if (kind < (lean ? 0.4 : 0.6)) {
          const n = H > 0.33 && !lean ? 3 : 2, s = H / n;
          for (let i = 0; i < n; i++) put(x, x + L, y + i * s, y + (i + 1) * s);
        } else if (kind < (lean ? 0.65 : 0.88)) {
          const s = y + H * (rnd() < 0.5 ? 0.35 : 0.65);
          put(x, x + L, y, s); put(x, x + L, s, y + H);
        } else put(x, x + L, y, y + H);
        x += L;
      }
      y += H;
    }
  }
}

function pave(k: MassSite, x0: number, x1: number, z0: number) {
  const { m, lod } = k;
  if (lod === 2) return;
  const end = (x: number) => 861.0 - (x - 829.5) * (1.8 / 258.6), n = lod ? 2 : Math.round((z0 - end(x0)) / 1.6), h = lod ? 0.09 : 0.05;
  const P = (x: number, j: number, d = h, dz = 0): P3 => { const z = z0 + ((end(x) - z0) * j) / n + dz; return [x, k.groundY(x, z) + d, z]; };
  for (let j = 0; j < n; j++) {
    m.paint(WALK).faceTo([P(x0, j), P(x1, j), P(x1, j + 1), P(x0, j + 1)], 0, 1, 0);
    if (lod) continue;
    for (const [x, g] of [[x0, -1], [x1, 1]]) m.faceTo([P(x, j, -0.3), P(x, j + 1, -0.3), P(x, j + 1), P(x, j)], g, 0, 0);
    if (j) m.paint(SEAM).faceTo([P(x0, j, h + 0.01, 0.02), P(x1, j, h + 0.01, 0.02), P(x1, j, h + 0.01, -0.02), P(x0, j, h + 0.01, -0.02)], 0, 1, 0);
  }
}

function coping(k: MassSite, surf: Surf, h: number, d: number, cap: number) {
  const m = k.m, t = k.top;
  m.paint(surf);
  for (const w of k.detail.walls) for (const r of w.runs) {
    if (r.hide > t - 0.05) continue;
    const e = w.e, a = r.s0 < 0.01 ? -d : r.s0, b = r.s1 > e.len - 0.01 ? e.len + d : r.s1;
    if (k.lod === 2) { if (surf === WHITE && h > 0.15) flat(k, e, r.s0, r.s1, t - h, t, 0.04); continue; }
    if (k.lod) flat(k, e, a, b, t - h, t + 0.02, d); else m.relief(e, a, b, t - h, t + 0.02, d, d < 0.05);
    if (cap && k.lod === 0) m.faceTo([at(e, r.s0, t + 0.02, 0), at(e, r.s1, t + 0.02, 0), at(e, r.s1, t + 0.02, -cap), at(e, r.s0, t + 0.02, -cap)], 0, 1, 0);
  }
}

function landing(k: MassSite) {
  if (k.mass.part !== ENTRY) return;
  const d = k.doors.find((o) => o.main);
  if (!d) return;
  const f = d.ground + d.rise, g = k.groundY(991.1, 868.2), x0 = 990.4, x1 = HX, z0 = 868.9, z1 = 870.7;
  k.m.paint(CONC).box((x0 + x1) / 2, g - 0.6, (z0 + z1) / 2, x1 - x0, f - g + 0.6, z1 - z0);
  const n = Math.max(1, Math.round((f - g) / 0.17));
  for (let i = 1; i < n; i++) k.m.box((x0 + x1) / 2, g - 0.6, z0 - 0.32 * i + 0.16, x1 - x0, f - ((f - g) * i) / n - g + 0.6, 0.32);
}

function door(k: MassSite, d: Door, holes: R[]) {
  const e = d.wall.e, m = k.m, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, t = y + d.h;
  holes.push([a - 0.08, b + 0.08, y - 1, t + 0.08]);
  if (k.lod) return;
  m.paint(BLACK);
  m.relief(e, a - 0.08, a, y, t, 0.17); m.relief(e, b, b + 0.08, y, t, 0.17); m.relief(e, a - 0.08, b + 0.08, t, t + 0.08, 0.17);
  m.paint(BRONZE).ebox(e, d.s - 0.07, d.s + 0.07, t + 0.12, t + 0.3, 0, 0.12);
  m.paint(LAMP); flat(k, e, d.s - 0.05, d.s + 0.05, t + 0.14, t + 0.28, 0.125);
}

function garage(k: MassSite, d: Door, holes: R[]) {
  const e = d.wall.e, m = k.m, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, t = y + d.h, c = d.s;
  holes.push([a - 0.05, b + 0.05, y - 1, k.top + 1]);
  m.paint(WHITE); bar(k, e, c - 0.1, c + 0.1, y - 0.1, t, 0.16);
  if (k.lod === 2) return;
  m.paint(RED); flat(k, e, a, b, y - 0.1, t, 0.11);
  m.paint(TRIMG); flat(k, e, a - 0.1, b + 0.1, t, k.top - 0.1, 0.03);
  flat(k, e, a - 0.1, a, y - 0.3, t, 0.03); flat(k, e, b, b + 0.1, y - 0.3, t, 0.03);
  m.paint(WHITE);
  if (k.lod) flat(k, e, 0, e.len, k.top - 0.36, k.top - 0.1, 0.05);
  else m.relief(e, -0.06, e.len + 0.06, k.top - 0.36, k.top - 0.18, 0.13);
  for (const [p, q] of [[a, c - 0.1], [c + 0.1, b]]) {
    const mid = (p + q) / 2;
    m.paint(LITE); flat(k, e, mid - 0.15, mid + 0.15, t - 0.95, t - 0.55, 0.12);
    if (k.lod) continue;
    m.paint(RED2);
    for (let h = y + 0.52; h < t - 0.2; h += 0.52) if (Math.abs(h - (t - 0.75)) > 0.25) flat(k, e, p, q, h, h + 0.025, 0.115);
  }
}

function draw(k: MassSite) {
  const { m, lod } = k, part = k.mass.part, base = k.model.base;
  const holes = new Map<Wall, R[]>();
  const H = (w: Wall) => { let h = holes.get(w); if (!h) holes.set(w, (h = [])); return h; };
  for (const q of WINDOWS) if (q[0] === part) { const w = face(k, q[1]); window(k, w, q); }
  for (const q of BLOCKS) if (q[0] === part) { const w = face(k, 'N'); blocks(k, w, q[1], q[2], q[3], q[4]); }
  for (const d of k.doors) d.main ? door(k, d, H(d.wall)) : garage(k, d, H(d.wall));
  landing(k);
  if (part === ENTRY) pave(k, 990.55, 991.75, 868.5);
  if (part === GARAGE) pave(k, 978.2, 983.5, 870.4);

  if (lod === 0) {
    m.paint(WHITE);
    const post = (x: number, z: number, y: number) => m.cyl(x, base + y, z, 0.085, 0.085, 1.25, 8, false);
    if (part === HIGH) post(HX, 870.7, 3.75);
    if (part === FRONT) { post(988.1, 867.8, 2.55); post(983.8, 867.8, 2.55); }
  }

  if (part === GARAGE) coping(k, WHITE, 0.2, 0.18, 0.2);
  else if (part === ENTRY) coping(k, WHITE, 0.12, 0.06, 0.15);
  else coping(k, COPE, 0.09, 0.04, 0.18);

  if (lod === 0) for (const w of k.detail.walls) ashlar(k, w, H(w), k.top - 0.08, !street(part, w.e));

  if (part === ENTRY && lod < 2) {
    const e = face(k, 'N').e, s = S(e, 990.05);
    m.paint(BRONZE);
    if (lod) flat(k, e, s - 0.04, s + 0.04, base - 0.1, k.top, 0.06);
    else { m.relief(e, s - 0.04, s + 0.04, base - 0.2, k.top - 0.1, 0.1); m.ebox(e, s - 0.1, s + 0.1, k.top - 0.2, k.top, 0, 0.16); }
  }
  if (part === HIGH && lod < 2) {
    m.paint({ s: SURF.plain, c: 0x6f6a62 }).box(988.3, k.top, 873.8, 0.5, 0.45, 0.5);
  }
}

export default {
  id: 'osm:way/387284197',
  style(st) {
    st.wall = { s: SURF.concrete, c: STONE };
    st.trimGiven = false;
    st.bands = false; st.cornice = 0; st.plinthH = 0;
  },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSteps: true, cornice: true, bands: true, noSign: true });
    for (const o of model.doors ?? []) if (o.main) o.kind = 'store';
  },
  draw, collide: landing,
} satisfies Site;
