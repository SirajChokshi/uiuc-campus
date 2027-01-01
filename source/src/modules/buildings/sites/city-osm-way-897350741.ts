import { SURF, at, pt2, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const X0 = 1225, X1 = 1236.6, ZN = 535, ZS = 544.2, ZR = (ZN + ZS) / 2, MAIN = 3.9, K = MAIN / (ZR - ZN), O = 0.35;
const E0 = 1229.5, E1 = 1232.9, EC = (E0 + E1) / 2, EZ = 533.2, ER = 1.8, KE = ER / (EC - E0), EO = 0.3;
const WHITE = 0xf1efe9;
const PALE: Surf = { s: SURF.stucco, c: 0xe2d6b4 }, CAP: Surf = { s: SURF.concrete, c: 0x9a968e };
const GREEN: Surf = { s: SURF.siding, c: 0x4f6e58 };
const WALK: Surf = { s: SURF.concrete, c: 0xaaa59b }, JOINT: Surf = { s: SURF.plain, c: 0x8a867e };
const WALK_END = 523.3;

function roofs(model: Model) {
  if (model.masses.length !== 3) return;
  const of = (p: number) => model.detail?.[model.masses.findIndex((q) => q.part === p)];
  const A = of(0), B = of(2);
  if (!A || !B) return;
  const y = A.roof.eave, ye = B.roof.eave;
  const M = (x: number, z: number): P3 => [x, y + MAIN - K * Math.abs(z - ZR), z];
  const F = (x: number, z: number): P3 => [x, ye + ER - KE * Math.abs(x - EC), z];
  const eave = (a: number, b: number) => ({ rake: false, q: [M(b, ZN), M(a, ZN), M(a, ZN - O), M(b, ZN - O)] });
  A.roof = { ...A.roof, eaves: [...A.roof.eaves, eave(X0 - O, E0), eave(E1, X1 + O)] };
  const meet = (x: number) => ZN + (F(x, 0)[1] - y) / K;
  const V = F(EC, meet(EC));
  B.roof = {
    ...B.roof, walls: B.roof.walls.filter((w) => w.e.nz < 0),
    faces: [[F(E0, EZ), F(E0, meet(E0)), V, F(EC, EZ)], [F(E1, meet(E1)), F(E1, EZ), F(EC, EZ), V]],
    ridges: [[F(EC, EZ), V]],
    eaves: [...B.roof.eaves, { rake: false, q: [F(E0, EZ - EO), F(E0, ZN), F(E0 - EO, ZN), F(E0 - EO, EZ - EO)] }, { rake: false, q: [F(E1, ZN), F(E1, EZ - EO), F(E1 + EO, EZ - EO), F(E1 + EO, ZN)] }],
  };
}

function chimney(k: MassSite) {
  const m = k.m, y = k.model.base, z = 538.1, top = y + 8.8;
  m.paint(PALE);
  m.box(X0 - 0.25, y - 0.6, z, 0.6, 3.6, 1.9);
  m.box(X0 - 0.25, y + 3.0, z, 0.6, top - y - 3.0, 1.3);
  if (k.col) return;
  m.paint(CAP).box(X0 - 0.25, top, z, 0.72, 0.14, 1.42);
  if (k.lod < 2) for (const d of [-0.28, 0.28]) m.paint({ s: SURF.plain, c: 0x8a5a48 }).box(X0 - 0.25, top + 0.14, z + d, 0.22, 0.25, 0.22);
}

function peak(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9);
  if (!w) return;
  const e = w.e, c = e.len / 2, y = k.detail.roof.eave, lo = 2.5, hw = (MAIN - lo) / K;
  k.m.paint(GREEN).faceTo([at(e, c - hw, y + lo, 0.06), at(e, c + hw, y + lo, 0.06), at(e, c, y + MAIN, 0.06)], e.nx, 0, e.nz);
  if (k.lod < 2) k.m.paint({ s: SURF.plain, c: WHITE }).relief(e, c - hw, c + hw, y + lo - 0.1, y + lo + 0.04, 0.1, k.lod > 0);
}

function walk(k: MassSite, from: number) {
  if (k.lod > 1) return;
  const o = k.doors[0], e = o.wall.e, m = k.m, to = e.a[1] - WALK_END, n = Math.ceil((to - from) / (k.lod ? 5 : 1.4));
  const P = (s: number, out: number, dy = 0.05): P3 => { const [x, z] = pt2(e, o.s + s, out); return [x, k.groundY(x, z) + dy, z]; };
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
    m.paint(WALK).faceTo([P(-0.65, a), P(0.65, a), P(0.65, b), P(-0.65, b)], 0, 1, 0);
    if (k.lod) continue;
    for (const s of [-0.65, 0.65]) m.faceTo([P(s, a, -0.25), P(s, b, -0.25), P(s, b), P(s, a)], e.tx * s, 0, e.tz * s);
    if (i) m.paint(JOINT).faceTo([P(-0.65, a, 0.058), P(0.65, a, 0.058), P(0.65, a + 0.03, 0.058), P(-0.65, a + 0.03, 0.058)], 0, 1, 0);
  }
}

function entry(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const st = D.stoop(k, d, { width: 1.8, landing: 0.9, rails: 'none', color: WALK });
  if (k.col) return;
  D.entrance(k, d, { kind: 'casing', width: 0.12, color: WHITE });
  walk(k, (st?.end ?? 1.5) - 0.2);
}

export default {
  id: 'osm:way/897350741',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: (o) => o.main && o.kind === 'stoop' });
    roofs(model);
  },
  draw(k) {
    D.budget(k, [2000, 300, 100]);
    if (k.mass.part === 2) { entry(k); return; }
    if (k.mass.part === 0) {
      chimney(k); peak(k);
      D.surround(k, D.windows(k, D.wallsFacing(k, 'N'), { all: true }), { head: 'cap', casing: 0.1, color: WHITE });
    }
  },
  collide(k) {
    if (k.mass.part === 2) entry(k);
    if (k.mass.part === 0) chimney(k);
  },
} satisfies Site;
