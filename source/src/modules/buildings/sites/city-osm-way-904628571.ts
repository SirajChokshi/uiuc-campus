import { MODE, SURF, TRIM, type City, type Edge, type MassSite, type Model, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const BLUE: Surf = { s: SURF.plain, c: 0x8aa6c6 }, WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };
const PAD = 0.3, SILL = 1.15, HIGH = 1.7, POST = 0.24, PAIR = [0.85, 1.85, 1.2];
interface Light { id: number; w: number }
const lights = new WeakMap<Model, { west: Light; north: Light; pair: Light }>();

function light(city: City, src: Win, w: number, h = HIGH): Light {
  const win: Win = { ...src, deep: undefined, splay: undefined, slab: undefined, mode: MODE.punched, group: 1, band: 0, lift: 0, uneven: 0, fit: 0, trimBits: TRIM.rail,
    recess: 0.06, cols: 1, rows: 2, barred: true, frame: 0xf2f0ea, frameW: 0.05, w, h, sill: PAD, floorH: h + 2 * PAD, base: undefined };
  return { id: city.addStyle(win), w };
}

const spans = (a: number, b: number, n: number): [number, number][] => {
  const w = (b - a - POST * (n + 1)) / n;
  return Array.from({ length: n }, (_, i) => [a + POST + i * (w + POST), a + POST + i * (w + POST) + w]);
};
const WEST = 2.8, HALF = 0.6;

function glaze(k: MassSite, e: Edge, L: Light, a: number, b: number) {
  const { m, lod } = k, y0 = k.mass.y0 + SILL, y1 = y0 + HIGH, c = 0.08;
  m.paint(BLUE).relief(e, a - c, b + c, y0 - c, y1 + c, 0.04, true);
  m.paint(k.detail.style.wall, L.id, L.w).wall(e, a, b, y0, y1, 0, PAD, lod === 2 ? 0.08 : 0.05);
}

function porch(k: MassSite) {
  const L = lights.get(k.model), door = D.mainDoor(k);
  if (!L || !door) return;
  const { m, lod, mass } = k, y0 = mass.y0 + SILL, y1 = y0 + HIGH;
  for (const w of k.detail.walls) {
    const e = w.e, west = e.nx < -0.9, north = e.nz < -0.9;
    if (!west && !north) continue;
    const end = west ? WEST : e.len;
    const runs = west ? spans(0, WEST, 2) : [...spans(0, door.s - HALF + POST, 1), ...spans(door.s + HALF - POST, e.len, 1)];
    for (const [a, b] of runs) glaze(k, e, west ? L.west : L.north, a, b);
    if (lod === 2) continue;
    m.paint(BLUE);
    m.relief(e, 0, end, y1 + 0.08, y1 + 0.2, 0.07, lod > 0);
    m.relief(e, 0, end, mass.y1 - 0.16, mass.y1, 0.05, true);
    const cut: [number, number][] = north ? [[0, door.s - HALF], [door.s + HALF, end]] : [[0, end]];
    for (const [a, b] of cut) m.relief(e, a, b, y0 - 0.18, y0 - 0.08, 0.09, lod > 0);
    m.paint(WHITE);
    for (const s of west ? [0] : [0, end - 0.16]) m.relief(e, s, s + 0.16, mass.y0 + 0.5, y1 + 0.08, 0.03, true);
  }
}

function pair(k: MassSite) {
  const L = lights.get(k.model)?.pair, w = k.detail.walls.find((x) => x.e.nx < -0.9);
  if (!L || !w) return;
  const { m, lod } = k, e = w.e, [pw, ph, ps] = PAIR, mid = e.len / 2, y0 = k.mass.y0 + ps, y1 = y0 + ph, a = mid - pw - 0.06, b = mid + pw + 0.06;
  m.paint(WHITE).relief(e, a - 0.1, b + 0.1, y0 - 0.1, y1 + 0.12, 0.04, true);
  for (const s of [a, mid + 0.06]) m.paint(k.detail.style.wall, L.id, L.w).wall(e, s, s + pw, y0, y1, 0, PAD, lod === 2 ? 0.08 : 0.05);
  if (lod < 2) {
    m.paint(WHITE).relief(e, a - 0.16, b + 0.16, y0 - 0.16, y0 - 0.08, 0.1, lod > 0);
    m.relief(e, a - 0.16, b + 0.16, y1 + 0.1, y1 + 0.2, 0.1, lod > 0);
  }
  m.paint({ s: SURF.plain, c: 0x5f86b8 });
  for (const s of [a - 0.62, b + 0.12]) m.relief(e, s, s + 0.5, y0 - 0.05, y1 + 0.05, 0.05, lod > 0);
}

function stoop(k: MassSite) {
  const door = D.mainDoor(k);
  if (door) D.stoop(k, door, { width: 1.5, landing: 0.8, rails: 'both', rail: 'bars', railColor: BLUE, color: '#8d9aa8' });
}

export default {
  id: 'osm:way/904628571',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { trim: true });
    const wing = model.detail![model.masses.findIndex((q) => q.part === 2)];
    if (wing) wing.roof = { ...wing.roof, eaves: wing.roof.eaves.filter((v) => v.rake || v.q[2][2] > v.q[0][2]) };
    const src = model.detail![0].style.win, door = model.doors?.find((o) => o.main);
    if (!door) return;
    const [a, b] = spans(0, WEST, 2)[0], [p, q] = spans(0, door.s - HALF + POST, 1)[0];
    lights.set(model, { west: light(city, src, b - a), north: light(city, src, q - p), pair: light(city, src, PAIR[0], PAIR[1]) });
  },
  draw(k) {
    const all = D.outerWalls(k);
    if (k.mass.part === 3) {
      stoop(k);
      D.entrance(k, D.mainDoor(k), { kind: 'casing', width: 0.1, color: BLUE });
      porch(k);
      return;
    }
    if (k.mass.part === 0 && k.lod < 2) {
      const y = k.mass.y0;
      k.m.paint({ s: SURF.brick, c: 0x9a6a55 }).box(1339.2, y + 4.5, 147.2, 0.6, 2.9, 0.55, 1, 0, 3);
      k.m.paint({ s: SURF.concrete, c: 0x8a8680 }).box(1339.2, y + 7.4, 147.2, 0.7, 0.1, 0.65);
    }
    if (k.mass.part === 2) pair(k);
    D.eaves(k, all, { frieze: 0.18 });
    D.surround(k, D.windows(k, all), { head: false, casing: 0.1 });
  },
  collide: stoop,
} satisfies Site;
