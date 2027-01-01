import { MODE, SURF, at, type City, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';

type Fit = NonNullable<Wall['fit']>;
const sf = (s: number, c: number): Surf => ({ s, c });
const BROWN = sf(SURF.plain, 0x4a352c), CONC = sf(SURF.concrete, 0xb4afa4), STONE = sf(SURF.plain, 0x4a352c), GLASS = sf(SURF.glass, 0x3c4a52), ROOF = sf(SURF.shingle, 0x8e9094);
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

const WINS: [string, number, number, number, number][] = [
  ['E', 2452.6, 2, 0.95, 4], ['E', 2456.8, 2, 0.95, 4], ['E', 2461.3, 2, 0.95, 4],
  ['N', -983.5, 1, 0.95, 4], ['N', -987.3, 1, 0.7, 4], ['N', -988.55, 1, 1.5, 1], ['N', -989.8, 1, 0.7, 4],
  ['W', 2461.2, 2, 0.95, 4], ['W', 2464.1, 2, 0.95, 4],
  ['S', -989.3, 2, 0.95, 4], ['S', -984.8, 1, 0.95, 2],
];

const faceOf = (e: Edge) => (Math.abs(e.nx) > 0.7 ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');
const sAt = (e: Edge, v: number) => (Math.abs(e.nx) > 0.7 ? along(e, e.a[0], v) : along(e, v, e.a[1]));
interface Opening { e: Edge; s0: number; s1: number; y0: number; y1: number }
const laid = new WeakMap<Model, Opening[]>();

function arrange(city: City, model: Model) {
  const det = model.detail![0], like = det.style.win, y0 = model.base + 1.0, h = 1.75, out: Opening[] = [];
  const ids = new Map<string, [Win, number]>();
  const put = (w: Wall, c: number, n: number, lw: number, rows: number) => {
    const key = `${lw}/${rows}`, bw = lw + 0.12, pad = 0.1;
    let hit = ids.get(key);
    if (!hit) {
      const win: Win = { ...like, deep: undefined, splay: undefined, slab: undefined, keep: undefined, mode: MODE.punched, floorH: h + 2 * pad, w: lw, h, sill: pad, recess: 0.12, cols: 1, rows, trim: BROWN.c, trimBits: 0, frame: 0xe2ded4, frameW: 0.06, band: 0, glass: 0x46525a, group: 1, lift: 0, uneven: 0, fit: 1, barred: true, base: model.base };
      ids.set(key, (hit = [win, city.addStyle(win)]));
    }
    const f = fitOf(w), s0 = c - (n * bw) / 2, s1 = c + (n * bw) / 2;
    f.cuts.push({ s0, s1, y0: y0 - pad, y1: y0 + h + pad });
    f.panels.push({ src: {}, index: out.length, s0, s1, y0: y0 - pad, y1: y0 + h + pad, wall: w.style.wall, depth: 0, win: hit[0], id: hit[1], rows: 1, n, bw, a: s0, base: y0 - pad, pattern: 'punched', blank: false });
    out.push({ e: w.e, s0: s0 + 0.06, s1: s1 - 0.06, y0, y1: y0 + h });
  };
  for (const w of det.walls) {
    const face = faceOf(w.e);
    for (const [f, v, n, lw, rows] of WINS) if (f === face) put(w, sAt(w.e, v), n, lw, rows);
  }
  laid.set(model, out);
}

const WALK: XZ[] = [[-991.5, 2455.5], [-995.5, 2455.6], [-997.5, 2456.4], [-999.5, 2458.4], [-1001.5, 2459.6], [-1003.2, 2459.9]];
const NORTH: XZ[] = [[-985.6, 2451], [-985.6, 2449.4], [-978.5, 2449.4], [-977.4, 2450.8]];

function walk(k: MassSite, path: XZ[], hw: number) {
  const pts: XZ[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b] = [path[i], path[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (k.lod ? 6 : 1.5)));
    for (let j = 0; j < n; j++) pts.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
  }
  pts.push(path[path.length - 1]);
  const side = pts.map((p, i): [P3, P3] => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ox = (-(b[1] - a[1]) / l) * hw, oz = ((b[0] - a[0]) / l) * hw;
    const P = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.07, z];
    return [P(p[0] + ox, p[1] + oz), P(p[0] - ox, p[1] - oz)];
  });
  k.m.paint(CONC);
  for (let i = 0; i < side.length - 1; i++) {
    const [a, b] = side[i], [c, d] = side[i + 1];
    k.m.faceTo([a, c, d, b], 0, 1, 0);
    if (!k.lod) for (const [p, q, r] of [[a, c, b], [b, d, a]]) k.m.faceTo([p, q, [q[0], q[1] - 0.4, q[2]], [p[0], p[1] - 0.4, p[2]]], p[0] - r[0], 0, p[2] - r[2]);
  }
}

const BOARD = sf(SURF.plain, 0x1f2a44), INK = sf(SURF.plain, 0xf2f0ea), ORANGE = sf(SURF.plain, 0xd8602a);
const NAME = [-1148,0,-1080,204,-1080,204,-1012,0,-1124,68,-1035,68,-808,170,-842,204,-842,204,-910,204,-910,204,-944,170,-944,170,-944,136,-944,136,-910,102,-910,102,-842,102,-842,102,-808,68,-808,68,-808,34,-808,34,-842,0,-842,0,-910,0,-910,0,-944,34,-740,0,-740,204,-604,0,-604,204,-740,102,-604,102,-536,204,-400,204,-468,204,-468,0,-298,0,-230,0,-230,0,-196,34,-196,34,-196,170,-196,170,-230,204,-230,204,-298,204,-298,204,-332,170,-332,170,-332,34,-332,34,-298,0,-128,0,-128,204,-128,204,8,0,8,0,8,204,196,204,230,0,230,0,264,136,264,136,298,0,298,0,332,204,434,0,502,0,502,0,536,34,536,34,536,170,536,170,502,204,502,204,434,204,434,204,400,170,400,170,400,34,400,34,434,0,638,0,706,0,706,0,740,34,740,34,740,170,740,170,706,204,706,204,638,204,638,204,604,170,604,170,604,34,604,34,638,0,808,0,808,204,808,204,893,204,893,204,944,153,944,153,944,51,944,51,893,0,893,0,808,0,1148,170,1114,204,1114,204,1046,204,1046,204,1012,170,1012,170,1012,136,1012,136,1046,102,1046,102,1114,102,1114,102,1148,68,1148,68,1148,34,1148,34,1114,0,1114,0,1046,0,1046,0,1012,34];
const USE = [-955,156,-955,0,-955,0,-851,0,-696,0,-800,0,-800,0,-800,156,-800,156,-696,156,-800,78,-721,78,-644,0,-592,156,-592,156,-540,0,-625,52,-558,52,-384,130,-410,156,-410,156,-461,156,-461,156,-488,130,-488,130,-488,104,-488,104,-461,78,-461,78,-410,78,-410,78,-384,52,-384,52,-384,26,-384,26,-410,0,-410,0,-461,0,-461,0,-488,26,-318,0,-318,156,-254,0,-254,156,-254,156,-150,0,-150,0,-150,156,6,130,-20,156,-20,156,-72,156,-72,156,-97,130,-97,130,-97,26,-97,26,-72,0,-72,0,-20,0,-20,0,6,26,6,26,6,78,6,78,-46,78,176,0,227,0,227,0,254,26,254,26,254,130,254,130,227,156,227,156,176,156,176,156,150,130,150,130,150,26,150,26,176,0,306,0,306,156,306,156,410,156,306,78,384,78,461,0,461,156,461,156,566,156,461,78,540,78,630,0,630,156,800,130,774,156,774,156,721,156,721,156,696,130,696,130,696,26,696,26,721,0,721,0,774,0,774,0,800,26,955,0,851,0,851,0,851,156,851,156,955,156,851,78,930,78];
function letter(k: MassSite, e: Edge, c: number, y: number, L: number[], h: number) {
  for (let i = 0; i < L.length; i += 4) {
    const x0 = c + L[i] / 1000, y0 = y + L[i + 1] / 1000, x1 = c + L[i + 2] / 1000, y1 = y + L[i + 3] / 1000, l = Math.hypot(x1 - x0, y1 - y0);
    const ux = ((x1 - x0) / l) * h, uy = ((y1 - y0) / l) * h, o = 0.08;
    k.m.faceTo([at(e, x0 - ux + uy, y0 - uy - ux, o), at(e, x1 + ux + uy, y1 + uy - ux, o), at(e, x1 + ux - uy, y1 + uy + ux, o), at(e, x0 - ux - uy, y0 - uy + ux, o)], e.nx, 0, e.nz);
  }
}

function draw(k: MassSite) {
  if (k.index) return;
  const m = k.m, d = k.doors.find((o) => o.main) ?? k.doors[0];
  if (d) {
    const e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, sl = a - 0.62;
    if (k.lod < 2) {
      m.paint(BROWN).wall(e, sl - 0.1, a, y, y + d.h + 0.12, 0, 0, 0.06);
      m.paint(GLASS).wall(e, sl, a - 0.14, y + 0.35, y + d.h - 0.04, 0, 0, 0.09);
    }
    const c0 = sl - 0.5, c1 = b + 0.55, cy = y + d.h + 0.3;
    m.paint(BROWN).ebox(e, c0, c1, cy, cy + 0.22, 0, 1.4, k.lod === 2 ? 2 : 0);
    if (k.lod < 2) {
      m.paint(ROOF).faceTo([at(e, c0, cy + 0.23, 0), at(e, c1, cy + 0.23, 0), at(e, c1, cy + 0.23, 1.4), at(e, c0, cy + 0.23, 1.4)], 0, 1, 0);
      m.paint(STONE).faceTo([at(e, c0 + 0.08, cy - 0.01, 0), at(e, c1 - 0.08, cy - 0.01, 0), at(e, c1 - 0.08, cy - 0.01, 1.32), at(e, c0 + 0.08, cy - 0.01, 1.32)], 0, -1, 0);
    }
    if (!k.lod) { m.paint(BROWN); for (const s of [c0 + 0.2, c1 - 0.2]) m.beam(at(e, s, cy + 0.2, 1.25), at(e, s, cy + 0.75, 0.02), 0.04); }
  }
  if (k.lod === 2) return;
  const west = k.detail.walls.find((w) => w.e.nx < -0.7)?.e;
  if (west) {
    const c = sAt(west, 2458.3), y = k.model.base + 1.45;
    m.paint(BOARD).ebox(west, c - 1.35, c + 1.35, y, y + 0.9, 0, 0.06);
    m.paint(ORANGE).wall(west, c - 1.35, c + 1.35, y + 0.8, y + 0.9, 0, 0, 0.08);
    if (!k.lod) { m.paint(INK); letter(k, west, c, y + 0.47, NAME, 0.019); letter(k, west, c, y + 0.16, USE, 0.015); }
  }
  walk(k, WALK, 0.85);
  if (!k.lod) walk(k, NORTH, 0.7);
  for (const o of laid.get(k.model) ?? []) {
    if (k.lod) { m.paint(STONE).wall(o.e, o.s0 - 0.1, o.s1 + 0.1, o.y0 - 0.14, o.y0 - 0.02, 0, 0, 0.06); continue; }
    m.paint(STONE).relief(o.e, o.s0 - 0.1, o.s1 + 0.1, o.y0 - 0.14, o.y0 - 0.02, 0.08);
    m.paint(BROWN).relief(o.e, o.s0 - 0.08, o.s1 + 0.08, o.y1 + 0.02, o.y1 + 0.14, 0.05, true);
    m.relief(o.e, o.s0 - 0.08, o.s0, o.y0 - 0.02, o.y1 + 0.02, 0.05, true); m.relief(o.e, o.s1, o.s1 + 0.08, o.y0 - 0.02, o.y1 + 0.02, 0.05, true);
  }
}

export default {
  id: 'osm:way/234138336',
  style(st) { st.cornice = 0; st.bands = false; },
  arrange,
  draw,
} satisfies Site;
