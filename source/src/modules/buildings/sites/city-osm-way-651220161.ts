import { MODE, SURF, at, edgeAB, pt2, type City, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Wall } from './_api.ts';
import { planRoof } from '../roof.ts';
import * as D from './_city-0-kit.ts';

const BRICK: Surf = { s: SURF.brick2, c: 0xe0b08a };
const STEEL: Surf = { s: SURF.plain, c: 0x262628 };
const EDGE: Surf = { s: SURF.plain, c: 0x4a4642 };
const WHITE: Surf = { s: SURF.plain, c: 0xeeede8 };
const WALK: Surf = { s: SURF.concrete, c: 0xb5b1a8 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xcfcac0 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };
const INFILL: Surf = { s: SURF.plain, c: 0x55585a };

const DEPTH = 1.6;
const DECK0 = 0.55, DECK1 = 26.4;
const DOORS: number[] = [4.1, 5.5, 12.5, 13.9, 20.9, 22.3];
const WINS: number[] = [2.5, 7.1, 10.9, 15.5, 19.3, 23.9];
const POSTS: number[] = [0.6, 3.4, 6.2, 9.0, 11.8, 14.6, 17.4, 20.2, 23.0, 25.8];
const ACS: number[] = [8.35, 9.65, 16.75, 18.05, 25.4];

const front = (ws: Wall[]) => ws.find((w) => w.e.nz < -0.9);
const deckOf = (w: Wall) => w.fit?.balconies.find((b) => b.access?.kind === 'gallery');
const both = (m: MeshBuf, p: P3[], x: number, z: number) => { m.faceTo(p, x, 0, z); m.faceTo(p, -x, 0, -z); };
const solid = (m: MeshBuf, e: Edge, a: number, b: number, lo: number, hi: number, o0: number, o1: number, open = 0) => { const [x, z] = pt2(e, (a + b) / 2, (o0 + o1) / 2); m.box(x, lo, z, b - a, hi - lo, o1 - o0, e.tx, e.tz, open); };
const cheek = (m: MeshBuf, e: Edge, s: number, lo: number, hi: number, o0: number, o1: number, g: number, hi1 = hi) => m.faceTo([at(e, s, lo, o0), at(e, s, lo, o1), at(e, s, hi1, o1), at(e, s, hi, o0)], e.tx * g, 0, e.tz * g);

const soffitY = (k: MassSite) => k.mass.y1 - 0.33;
function soffit(k: MassSite, e: Edge) {
  const m = k.m, y = soffitY(k), top = k.mass.y1;
  m.paint(SOFFIT).faceTo([at(e, 0, y, -0.02), at(e, e.len, y, -0.02), at(e, e.len, y, DEPTH + 0.02), at(e, 0, y, DEPTH + 0.02)], 0, -1, 0);
  m.paint(k.detail.style.wall); cheek(m, e, 0, y, top, 0, DEPTH, -1);
  if (k.lod === 2) { m.paint(WHITE).wall(e, 0, e.len, y, top, 0, 0, DEPTH); }
}

function enclosure(k: MassSite, e: Edge) {
  const m = k.m, L = e.len, base = k.model.base, foot = base - 0.6, hi = soffitY(k), eave = k.mass.y1, a = DECK1, f = DEPTH;
  const run = 4.0, low = base + 2.4, s = L + 0.04;
  m.paint(BRICK);
  cheek(m, e, s, foot, eave, f, 0, 1);
  cheek(m, e, s, foot, eave, 0, -run, 1, low);
  cheek(m, e, a, foot, hi, 0, f, -1);
  m.faceTo([at(e, L, foot, -run), at(e, s, foot, -run), at(e, s, low, -run), at(e, L, low, -run)], -e.nx, 0, -e.nz);
  const d = k.doors.find((q) => q.s > DECK1);
  if (!d || k.lod === 2) m.wall(e, a, s, foot, hi, 0, 0, f);
  else {
    const c = d.s, r = 0.68, o = f - 0.3, y0 = d.ground + d.rise, spring = y0 + d.h + 0.12, n = k.lod ? 4 : 12;
    const X = (i: number) => c - r * Math.cos((i / n) * Math.PI), Y = (i: number) => spring + 0.32 * Math.sin((i / n) * Math.PI);
    m.wall(e, a, c - r, foot, hi, 0, 0, f); m.wall(e, c + r, s, foot, hi, 0, 0, f);
    for (let i = 0; i < n; i++) {
      m.wall(e, X(i), X(i + 1), Y(i), hi, 0, 0, f, hi, Y(i + 1));
      m.faceTo([at(e, X(i), Y(i), o), at(e, X(i + 1), Y(i + 1), o), at(e, X(i + 1), Y(i + 1), f), at(e, X(i), Y(i), f)], 0, -1, 0);
    }
    cheek(m, e, c - r, foot, spring, o, f, 1); cheek(m, e, c + r, foot, spring, o, f, -1);
    m.paint(WALK); solid(m, e, c - r - 0.1, c + r + 0.1, foot, Math.max(y0, base) + 0.03, o, f + 0.4, 1);
    if (!k.lod) {
      const g = edgeAB(pt2(e, 0, o), pt2(e, L, o));
      m.paint(LAMP).relief(g, c - 0.08, c + 0.08, y0 + d.h + 0.14, y0 + d.h + 0.3, 0.08);
      m.paint(WHITE).relief(g, c - d.w / 2 - 0.07, c + d.w / 2 + 0.07, y0 + d.h, y0 + d.h + 0.07, 0.06, true);
    }
  }
  m.paint(WHITE);
  const u = s + 0.1;
  m.faceTo([at(e, u, eave - 0.16, 0), at(e, u, low - 0.12, -run), at(e, u, low + 0.08, -run), at(e, u, eave + 0.04, 0)], e.tx, 0, e.tz);
  m.faceTo([at(e, L - 0.02, eave + 0.04, 0), at(e, u, eave + 0.04, 0), at(e, u, low + 0.08, -run), at(e, L - 0.02, low + 0.08, -run)], 0, 1, 0);
  if (k.lod < 2) solid(m, e, L - 0.22, L - 0.13, base, hi, f + 0.02, f + 0.1, 3);
}

function window(k: MassSite, e: Edge, s: number, y: number) {
  const m = k.m, a = s - 0.42, b = s + 0.42, lo = y + 0.55, hi = y + 2.15, mid = lo + 0.45;
  k.pane(e, a, b, mid, hi, 0.03, k.detail.style.win, MODE.punched);
  if (k.lod === 2) return;
  m.paint(INFILL).wall(e, a, b, lo, mid, 0, 0, 0.03);
  if (k.lod) return;
  m.paint(WHITE);
  m.wall(e, a, b, mid - 0.03, mid + 0.03, 0, 0, 0.04); m.wall(e, a, b, mid + 0.56, mid + 0.61, 0, 0, 0.04);
  m.relief(e, a - 0.08, b + 0.08, lo - 0.06, lo, 0.08, true);
  m.relief(e, a - 0.06, a, lo, hi, 0.06, true); m.relief(e, b, b + 0.06, lo, hi, 0.06, true); m.relief(e, a - 0.06, b + 0.06, hi, hi + 0.07, 0.07, true);
}

function ac(m: MeshBuf, e: Edge, s: number, y: number) {
  m.paint({ s: SURF.plain, c: 0xc9c7c0 }).relief(e, s - 0.3, s + 0.3, y + 1.8, y + 2.18, 0.3);
  m.paint({ s: SURF.louver, c: 0x8d8c88 }).wall(e, s - 0.26, s + 0.26, y + 1.84, y + 2.14, 0, 0, 0.305);
}

function posts(k: MassSite, e: Edge) {
  k.m.paint(STEEL);
  for (const s of POSTS) solid(k.m, e, s - 0.05, s + 0.05, k.model.base - 0.5, soffitY(k), DEPTH - 0.12, DEPTH - 0.02, 3);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const w = front(k.detail.walls), b = w && deckOf(w);
  if (!w || !b) return;
  const m = k.m, e = w.e, lod = k.lod, base = k.model.base, deck = b.y + 0.06;
  soffit(k, e);
  enclosure(k, e);
  for (const s of WINS) { window(k, e, s, base); window(k, e, s, deck); }
  m.paint(EDGE);
  if (lod === 2) {
    m.wall(e, b.s0, b.s1, b.y - 0.18, deck + 0.01, 0, 0, DEPTH + 0.02);
    m.paint(STEEL);
    for (const s of POSTS) m.wall(e, s - 0.06, s + 0.06, base - 0.5, soffitY(k), 0, 0, DEPTH - 0.07);
    return;
  }
  solid(m, e, b.s0, b.s1, b.y - 0.18, deck + 0.01, DEPTH - 0.12, DEPTH + 0.02);
  posts(k, e);
  m.paint(WALK);
  const n = lod ? 2 : 8, G = (s: number) => Math.max(base, k.groundY(...pt2(e, s, DEPTH))) + 0.04;
  for (let i = 0; i < n; i++) {
    const p = DECK0 + ((DECK1 - DECK0) * i) / n, q = DECK0 + ((DECK1 - DECK0) * (i + 1)) / n, yp = G(p), yq = G(q);
    m.faceTo([at(e, p, yp, 0), at(e, q, yq, 0), at(e, q, yq, DEPTH + 0.1), at(e, p, yp, DEPTH + 0.1)], 0, 1, 0);
    m.wall(e, p, q, yp - 0.6, yp, 0, 0, DEPTH + 0.1, yq, yq - 0.6);
  }
  cheek(m, e, DECK0, G(DECK0) - 0.6, G(DECK0), 0, DEPTH + 0.1, -1);
  m.paint(STEEL);
  const o = DEPTH - 0.07;
  for (const [h, t] of [[1.0, 0.045], [0.68, 0.025], [0.36, 0.025]]) {
    if (lod === 0 && h === 1.0) solid(m, e, b.s0, b.s1, deck + h - t, deck + h, o - 0.025, o + 0.025);
    else both(m, [at(e, b.s0, deck + h - t, o), at(e, b.s1, deck + h - t, o), at(e, b.s1, deck + h, o), at(e, b.s0, deck + h, o)], e.nx, e.nz);
    both(m, [at(e, POSTS[0], deck + h - t, 0), at(e, POSTS[0], deck + h - t, o), at(e, POSTS[0], deck + h, o), at(e, POSTS[0], deck + h, 0)], e.tx, e.tz);
  }
  const rear = k.detail.walls.filter((q) => q.e.nz > 0.9);
  D.surround(k, D.windows(k, rear), { sill: 'wood', head: false, casing: 0.06, color: WHITE });
  if (lod) return;
  for (const s of ACS) { ac(m, e, s, base); ac(m, e, s, deck); }
  m.paint(LAMP);
  DOORS.forEach((c) => { for (const y of [base, deck]) m.relief(e, c - 0.08, c + 0.08, y + 2.14, y + 2.28, 0.08); });
}

function arrange(city: City, model: Model) {
  D.prepare(city, model, undefined, { doors: 'none', noSign: true });
  const det = model.detail![0], q = model.masses[0], full = planRoof(model.poly, q.roofIn, q.y1, 0.4, det.style.pitch);
  const gable = det.roof.walls[0]?.surf;
  if (gable) for (const g of full.walls) g.surf = gable;
  det.roof = full;
  const w = front(model.detail![0].walls), b = w && deckOf(w);
  if (!w || !b || b.access?.kind !== 'gallery') return;
  const a = b.access;
  b.s0 = DECK0; b.s1 = DECK1; b.depth = DEPTH;
  a.gaps = []; a.ends = [false, false]; a.doors = DOORS; a.leaf = { s: SURF.door, c: 0xebe9e2 };
  model.columns = (model.columns ?? []).filter((c) => c.wall !== w);
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const w = front(k.detail.walls);
  if (!w) return;
  const e = w.e, foot = k.model.base - 0.6, hi = soffitY(k), c = k.doors.find((q) => q.s > DECK1)?.s ?? 27.6;
  posts(k, e);
  solid(k.m, e, DECK1, c - 0.68, foot, hi, 0, DEPTH, 3);
  solid(k.m, e, c + 0.68, e.len, foot, hi, 0, DEPTH, 3);
}

export default { id: 'osm:way/651220161', keepCorrections: true, arrange, draw, collide } satisfies Site;
