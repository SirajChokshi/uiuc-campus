import * as D from './_city-0-kit.ts';
import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const BRICK: Surf = { s: SURF.brick, c: 0x9a5040 };
const WHITE: Surf = { s: SURF.siding, c: 0xecebe6 };
const CREAM: Surf = { s: SURF.stucco, c: 0xe4d8bc };
const WOOD: Surf = { s: SURF.wood, c: 0x5a3828 };
const CONC: Surf = { s: SURF.concrete, c: 0xa8a49c };
const SOFFIT: Surf = { s: SURF.plain, c: 0xcfc4ae };
const IRON: Surf = { s: SURF.plain, c: 0x2a2624 };
const X0 = 956, X1 = 960, ZW = -1219.5, ZS = -1215.9, PX = 962.3, PZ0 = -1230.0, PZ1 = -1224.8;
const CN = -1222.75, CS = -1222.05, CF = -1221.3;
const ST0 = ZW + 0.2, ST1 = ZS - 0.2;

const box = (k: MassSite, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, open = 1) => k.m.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 1, 0, open);
const post = (k: MassSite, x: number, z: number, r: number, y0: number, y1: number, open = 1) => box(k, x - r, x + r, z - r, z + r, y0, y1, open);
const floorOf = (k: MassSite) => k.model.base + 0.8;
const SOUTH: [number, number][] = [[X0 + 0.4, ZS - 0.4], [X1 - 0.4, ZS - 0.4], [X1 - 0.4, ZW + 0.4]];
const CENTRE: [number, number][] = [[PX - 0.45, PZ0 + 0.45], [PX - 0.45, PZ1 - 0.45]];

function pier(k: MassSite, x: number, z: number, surf: Surf, foot: number, top: number, head: number, r: number) {
  const m = k.m;
  m.paint(surf); post(k, x, z, r, foot, top);
  if (k.lod === 2) { m.paint(WOOD); post(k, x, z, r * 0.6, top, head, 3); return; }
  m.paint(CONC); post(k, x, z, r + 0.06, top, top + 0.1, 0);
  m.paint(WOOD);
  if (k.lod > 0) { post(k, x, z, r * 0.6, top + 0.1, head, 3); return; }
  for (const a of [-r / 2, r / 2]) for (const b of [-r / 2, r / 2]) post(k, x + a, z + b, 0.09, top + 0.1, head, 3);
}

function steps(k: MassSite, x: number, z0: number, z1: number, f: number) {
  const n = k.lod === 2 ? 1 : k.lod ? 3 : 4, g = k.groundY(x + 1.4, (z0 + z1) / 2), run = 1.3 / n;
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) box(k, x + i * run, x + (i + 1) * run, z0, z1, g - 0.4, f - ((f - g) * (i + 1)) / (n + 1));
}

function sideSteps(k: MassSite, f: number) {
  const n = k.lod === 2 ? 1 : k.lod ? 3 : 4, g = k.groundY(X1 + 0.6, PZ1 + 1.4), run = 1.2 / n;
  k.m.paint(CONC);
  for (let i = 0; i < n; i++) box(k, X1, X1 + 1.1, PZ1 + i * run, PZ1 + (i + 1) * run, g - 0.4, f - ((f - g) * (i + 1)) / (n + 1));
}

function slope(k: MassSite, q: P3[], roof: Surf, out: [number, number]) {
  const m = k.m, lo = q.map((p): P3 => [p[0], p[1] - 0.2, p[2]]);
  m.paint(roof).faceTo(q, 0, 1, 0);
  if (k.lod === 2) return;
  m.paint(SOFFIT).faceTo(lo, 0, -1, 0);
  m.paint(WOOD).faceTo([q[0], q[1], lo[1], lo[0]], out[0], 0, out[1]);
  m.faceTo([q[0], q[3], lo[3], lo[0]], 0, 0, q[0][2] > q[1][2] ? 1 : -1);
}

function southPorch(k: MassSite) {
  const m = k.m, f = floorOf(k), y = k.model.base + 3.3, g = k.model.base - 0.6;
  m.paint(BRICK); box(k, X0, X1, ZW, ZS, g, k.lod === 2 ? f : f - 0.08, k.lod === 2 ? 1 : 3);
  if (k.lod < 2) { m.paint(CONC); box(k, X0, X1, ZW, ZS, f - 0.08, f); }
  for (const [x, z] of k.lod === 2 ? SOUTH.slice(0, 2) : SOUTH) pier(k, x, z, BRICK, g, f + 1.2, y, 0.36);
  if (k.lod < 2) { m.paint(BRICK); box(k, X0 + 0.7, X1 - 0.7, ZS - 0.5, ZS - 0.25, f, f + 0.8); }
  if (k.lod < 2) steps(k, X1, ST0, ST1, f);
  if (k.lod < 2) { m.paint(BRICK); for (const z of [ZW, ST1]) box(k, X1, X1 + 1.3, z, z + 0.2, g, f - 0.1); }
}

function centrePorch(k: MassSite) {
  const m = k.m, f = floorOf(k), g = k.model.base - 0.6, y = k.mass.y1 - 0.2, zm = (PZ0 + PZ1) / 2, hw = zm - PZ0, rise = 1.3, pitch = rise / hw, xe = PX + 0.6, o = 0.5;
  if (k.lod === 2) {
    m.paint(WHITE); box(k, X1, PX, PZ0, PZ1, g, f + 0.9);
    for (const d of [-1, 1]) slope(k, [[xe, y - o * pitch, zm + d * (hw + o)], [xe, y + rise, zm], [X1 - 3.2, y + rise, zm], [X1 - 0.6, y - o * pitch, zm + d * (hw + o)]], k.detail.style.roof, [1, 0]);
    m.paint(CREAM).faceTo([[PX, y, PZ0], [PX, y, PZ1], [PX, y + rise, zm]], 1, 0, 0);
    m.paint(WOOD).faceTo([[PX + 0.05, y - 0.35, PZ0], [PX + 0.05, y - 0.35, PZ1], [PX + 0.05, y, PZ1], [PX + 0.05, y, PZ0]], 1, 0, 0);
    return;
  }
  m.paint(WHITE); box(k, X1, PX, PZ0, PZ1, g, f);
  box(k, PX - 0.35, PX - 0.1, PZ0 + 0.8, PZ1 - 0.8, f, f + 0.8);
  if (k.lod < 2) box(k, X1 + 1.1, X1 + 1.3, PZ1, PZ1 + 1.2, g, f + 0.15);
  if (k.lod < 2) { box(k, X1, PX - 0.8, PZ0 + 0.1, PZ0 + 0.3, f, f + 0.8); box(k, X1 + 1.3, PX - 0.8, PZ1 - 0.3, PZ1 - 0.1, f, f + 0.8); }
  if (k.lod < 2) sideSteps(k, f);
  for (const [x, z] of CENTRE) pier(k, x, z, WHITE, g, f + 1.3, y - 0.35, 0.5);
  for (const d of [-1, 1]) {
    const ze = zm + d * (hw + o), ye = y - o * pitch;
    slope(k, [[xe, ye, ze], [xe, y + rise, zm], [X1 - 3.2, y + rise, zm], [X1 - 0.6, ye, ze]], k.detail.style.roof, [1, 0]);
  }
  m.paint(CREAM).faceTo([[PX, y, PZ0], [PX, y, PZ1], [PX, y + rise, zm]], 1, 0, 0);
  m.paint(WOOD);
  box(k, PX - 0.6, PX + 0.05, PZ0 - 0.1, PZ1 + 0.1, y - 0.35, y, 0);
  for (const z of [PZ0 + 0.3, PZ1 - 0.3]) box(k, X1, PX, z - 0.15, z + 0.15, y - 0.35, y, 0);
  if (k.lod === 0) for (const t of [-0.6, 0, 0.6]) { const z = zm + t * hw, h = y + rise * (1 - Math.abs(t)) - 0.4; box(k, PX, xe, z - 0.08, z + 0.08, h, h + 0.2, 0); }
  m.paint(CREAM).faceTo([[PX - 0.2, y, PZ0], [PX - 0.2, y, PZ1], [PX - 0.2, y + rise, zm]], -1, 0, 0);
  if (k.lod > 0) return;
  m.paint(IRON); m.beam([X1 + 0.08, f + 0.9, PZ1 - 0.3], [X1 + 0.08, f + 0.2, PZ1 + 1.1], 0.05);
}

function chimney(k: MassSite) {
  const m = k.m, y = k.mass.y1, g = k.model.base - 0.6, x = X1 + 0.7, lo = y - 1.3, hi = y - 0.4;
  m.paint(BRICK);
  box(k, X1, x, CN, CF, g, lo, 3);
  box(k, X1, x, CN, CS, lo, y + 2.7, 1);
  m.faceTo([[x, lo, CS], [x, lo, CF], [x, hi, CS]], 1, 0, 0);
  m.faceTo([[X1, lo, CF], [x, lo, CF], [x, hi, CS], [X1, hi, CS]], 0, 1, 1);
  if (k.lod < 2) { m.paint(CONC); box(k, X1 - 0.05, x + 0.05, CN - 0.05, CS + 0.05, y + 2.7, y + 2.82, 0); }
}

function garage(k: MassSite) {
  const m = k.m;
  for (const o of k.doors) {
    const e = o.wall.e, a = o.s - o.w / 2, y = o.ground, n = k.lod ? 3 : 6, p = o.w / n, mid = y + o.h * 0.5;
    const q = (s0: number, s1: number, y0: number, y1: number, d: number) => m.wall(e, s0, s1, y0, y1, 0, 0, d);
    m.paint({ s: SURF.plain, c: 0x7a5a44 }); q(a - 0.1, a + o.w + 0.1, y, y + o.h + 0.1, 0.13);
    if (k.lod === 2) continue;
    for (let i = 0; i < n; i++) {
      const s = a + i * p + 0.08, t = a + (i + 1) * p - 0.08;
      m.paint({ s: SURF.plain, c: 0xe8e4da }); q(s, t, y + 0.18, mid - 0.08, 0.15);
      m.paint({ s: SURF.glass, c: 0x3a4550 }); q(s, t, mid + 0.08, y + o.h - 0.12, 0.15);
    }
  }
}

function trim(k: MassSite) {
  D.eaves(k, D.wallsFacing(k, 'E'), { brackets: 'knee', pitch: 2.4, bracketColor: WOOD });
  if (k.mass.part === 0) D.surround(k, D.windows(k, D.wallsFacing(k, 'E')), { head: 'cap', casing: 0.1, color: WOOD });
}

export default {
  id: 'osm:way/402079664',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all' });
    const f = model.base + 0.8;
    for (const o of model.doors ?? []) {
      if (o.kind === 'garage') continue;
      o.rise = f - o.ground;
      if (o.main && o.wall.e.nx > 0.9) {
        o.s = (ZS - ZW) / 2; o.seat = X0 - X1;
        const fit = o.wall.fit;
        if (fit) fit.cuts = fit.cuts.filter((c) => !(c.coat && c.s0 < 6));
      }
    }
    model.terraces = [...(model.terraces ?? []), { at: [959, -1217.7], tx: 1, tz: 0, hw: 3, hd: 1.7, top: f }, { at: [961.1, (PZ0 + PZ1) / 2], tx: 1, tz: 0, hw: 1.2, hd: 2.6, top: f }];
  },
  draw(k) {
    if (k.mass.part === 1) garage(k);
    if (k.mass.part === 0) { southPorch(k); centrePorch(k); chimney(k); }
    trim(k);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const f = floorOf(k), g = k.model.base - 0.6, y = k.mass.y1;
    box(k, X0, X1, ZW, ZS, g, f);
    box(k, X1, PX, PZ0, PZ1, g, f);
    steps(k, X1, ST0, ST1, f);
    sideSteps(k, f);
    for (const [x, z] of SOUTH) post(k, x, z, 0.36, g, y);
    for (const [x, z] of CENTRE) post(k, x, z, 0.45, g, y);
    box(k, X0 + 0.7, X1 - 0.7, ZS - 0.5, ZS - 0.25, f, f + 0.8);
    box(k, PX - 0.35, PX - 0.1, PZ0 + 0.8, PZ1 - 0.8, f, f + 0.8);
    box(k, X1 + 1.1, X1 + 1.3, PZ1, PZ1 + 1.2, g, f + 0.15);
    box(k, X1, X1 + 0.7, CN, CF, g, y);
  },
} satisfies Site;
