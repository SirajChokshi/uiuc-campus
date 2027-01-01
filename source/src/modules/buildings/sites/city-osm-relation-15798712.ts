import { layout } from '../model.ts';
import type { Fit } from '../place.ts';
import { SURF, at, type Edge, type MassSite, type MeshBuf, type Model, type Site, type Surf, type Wall, type Win } from './_api.ts';

const LINING: Surf = { s: SURF.panel_composite, c: 0x55616c };
const STONE: Surf = { s: SURF.dressed, c: 0xd3cab7 };
const VENT: Surf = { s: SURF.louver, c: 0x5a3a30 };
const SLAT: Surf = { s: SURF.plain, c: 0x6e4638 };
const VOID: Surf = { s: SURF.plain, c: 0x1a1c1e };
const METAL: Surf = { s: SURF.metal, c: 0x2d3134 };
const ALU: Surf = { s: SURF.metal, c: 0x9aa0a4 };
const REVEAL: Surf = { s: SURF.brick, c: 0x8a5040 };
const WOOD: Surf = { s: SURF.wood, c: 0xa8653a };
const WOOD2: Surf = { s: SURF.wood, c: 0x8c5230 };
const TURF: Surf = { s: SURF.foliage, c: 0x5f8a3c };
const ORANGE: Surf = { s: SURF.plain, c: 0xe07a2c };
const BLUE: Surf = { s: SURF.plain, c: 0x2c4f9e };

type Kind = 'vent' | 'garage' | 'entry';
interface Bay { kind: Kind; s0: number; s1: number; y0: number; y1: number; win: Win }
const bays = new WeakMap<Wall, Bay[]>();

const HEAD = 3.4;
const vent = (side: 'S' | 'N', c: number) => ({ side, kind: 'vent' as Kind, c, w: 2.1, lo: 2.3, hi: HEAD });
const OPENINGS: { side: 'S' | 'N' | 'W'; kind: Kind; c: number; w: number; lo: number; hi: number }[] = [
  vent('S', -242), vent('S', -235), vent('S', -228),
  { side: 'S', kind: 'entry', c: -221.2, w: 5.4, lo: 0, hi: HEAD },
  vent('N', -248.2), vent('N', -242.3), vent('N', -221.9), vent('N', -207.9),
  { side: 'W', kind: 'garage', c: -1025.9, w: 6.4, lo: 0, hi: HEAD },
];

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, a: number, b: number, k: number) =>
  m.faceTo([at(e, s, y0, a), at(e, s, y0, b), at(e, s, y1, b), at(e, s, y1, a)], e.tx * k, 0, e.tz * k);
const slab = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, a: number, b: number, up: number) =>
  m.faceTo([at(e, s0, y, a), at(e, s1, y, a), at(e, s1, y, b), at(e, s0, y, b)], 0, up, 0);
const sideOf = (e: Edge) => (e.nz > 0.9 ? 'S' : e.nz < -0.9 ? 'N' : e.nx < -0.9 ? 'W' : 'E');

function arrange(city: { addStyle(w: Win): number }, model: Model) {
  const ids = new Map<string, number>();
  const idOf = (w: Win) => { const k = `${w.w}|${w.h}|${w.sill}|${w.floorH}|${w.trimBits}`; if (!ids.has(k)) ids.set(k, city.addStyle(w)); return ids.get(k)!; };
  model.detail!.forEach((d, mi) => {
    const q = model.masses[mi];
    if (q.part > 1) return;
    for (const w of d.walls) {
      const st = w.style, g = st.ground, e = w.e;
      if (w.ring || e.len < 5) continue;
      const fit = fitOf(w), old = [...fit.cuts], u0 = q.y0 + (g?.h ?? 0), uy = u0 + st.floors * st.floorH;
      const tiers = [{ y: u0, rows: st.floors, win: st.win, wall: st.wall }];
      if (st.top) tiers.push({ y: uy, rows: Math.round(st.top.h / st.top.win.floorH), win: st.top.win, wall: st.top.wall });
      for (const r of w.runs) {
        if (r.clear < 3 || r.hide > u0 + 0.1) continue;
        const [n, bw, a] = layout(r.s0, r.s1, st.bay, st.margin, st.win);
        for (let i = 1; i < n && bw > 2.8; i += 3) {
          const s0 = a + i * bw, s1 = s0 + bw;
          for (const t of tiers) {
            const y1 = t.y + t.rows * t.win.floorH, hit = old.filter((c) => c.s0 < s1 - 0.2 && c.s1 > s0 + 0.2 && c.y0 < y1 - 0.2 && c.y1 > t.y + 0.2);
            if (t.rows < 1 || hit.some((c) => !c.coat || c.blank)) continue;
            const win: Win = { ...t.win, w: 1.9, group: 1, cols: 2, rows: 1, barred: true };
            fit.cuts.push({ s0, s1, y0: t.y, y1 });
            fit.panels.push({ src: {}, index: i + w.i, s0, s1, y0: t.y, y1, wall: hit[0]?.coat ?? t.wall, depth: 0, win, id: idOf(win), rows: t.rows, n: 1, bw, a: s0, base: t.y, pattern: 'punched', blank: false });
          }
        }
      }
      if (q.part !== 0) continue;
      const list: Bay[] = [], side = sideOf(e);
      bays.set(w, list);
      for (const o of OPENINGS) {
        if (o.side !== side) continue;
        const c = side === 'W' ? (o.c - e.a[1]) / e.tz : (o.c - e.a[0]) / e.tx, s0 = c - o.w / 2, s1 = c + o.w / 2;
        const r = w.runs.find((u) => s0 > u.s0 + 0.3 && s1 < u.s1 - 0.3 && u.hide < q.y0);
        if (!r || w.taken.some(([p, t]) => p < s1 && t > s0)) continue;
        const y0 = o.lo ? q.y0 + o.lo : Math.max(q.y0, r.g1) + 0.04, y1 = q.y0 + o.hi;
        fit.cuts.push({ s0, s1, y0, y1 });
        list.push({ kind: o.kind, s0, s1, y0, y1, win: st.win });
      }
    }
  });
}

function reveal(m: MeshBuf, e: Edge, b: Bay, D: number, side: Surf, floor: Surf) {
  const { s0, s1, y0, y1 } = b;
  m.paint(side);
  cheek(m, e, s0, y0, y1, D, 0, 1); cheek(m, e, s1, y0, y1, D, 0, -1);
  slab(m, e, s0, s1, y1, D, 0, -1); slab(m.paint(floor), e, s0, s1, y0, D, 0, 1);
}

function louvre(k: MassSite, e: Edge, b: Bay) {
  const { m, lod } = k, { s0, s1, y0, y1 } = b, D = lod > 1 ? 0 : -0.16;
  quad(m.paint(lod ? VENT : VOID), e, s0, s1, y0, y1, D);
  if (lod > 1) return;
  reveal(m, e, b, D, SLAT, STONE);
  if (lod) return;
  m.paint(SLAT);
  for (let y = y0 + 0.06; y < y1 - 0.1; y += 0.17) {
    m.faceTo([at(e, s0, y, -0.03), at(e, s1, y, -0.03), at(e, s1, y + 0.11, -0.14), at(e, s0, y + 0.11, -0.14)], e.nx, 0.8, e.nz);
  }
  const c = (s0 + s1) / 2;
  m.ebox(e, c - 0.03, c + 0.03, y0, y1, -0.14, -0.02, 3);
  m.paint(STONE).relief(e, s0 - 0.08, s1 + 0.08, y0 - 0.1, y0, 0.05);
}

function garage(k: MassSite, e: Edge, b: Bay) {
  const { m, lod } = k, { s0, s1, y0, y1 } = b, D = lod > 1 ? 0 : -2.4, c = (s0 + s1) / 2;
  quad(m.paint(VOID), e, s0, s1, y0, y1, D);
  if (lod > 1) return;
  reveal(m, e, b, D, { s: SURF.concrete, c: 0x55534f }, { s: SURF.concrete, c: 0x77746e });
  m.paint(STONE).relief(e, s0 - 0.3, s0, y0, y1, 0.06, lod > 0); m.relief(e, s1, s1 + 0.3, y0, y1, 0.06, lod > 0);
  const G = -0.35, top = y0 + 2.5;
  m.paint(METAL);
  for (const y of [y0 + 0.12, y0 + 1.3, top]) m.ebox(e, s0, s1, y, y + 0.1, G - 0.06, G, 3);
  m.paint({ s: SURF.concrete, c: 0xa8a49c }).ebox(e, c - 0.4, c + 0.4, y0, y0 + 0.15, -2.2, -0.05, 1);
  m.paint({ s: SURF.plain, c: 0xd8b020 }).ebox(e, c - 0.12, c + 0.12, y0 + 0.15, y0 + 1.1, -0.2, -0.06, 1);
  if (lod) return;
  m.paint(METAL);
  for (let s = s0 + 0.2; s < s1 - 0.1; s += 0.24) quad(m, e, s - 0.025, s + 0.025, y0 + 0.15, top, G - 0.03);
  quad(m.paint({ s: SURF.lamp, c: 0xe8e4d8 }), e, c - 1.8, c - 1.2, y1 - 0.25, y1 - 0.15, D + 0.02);
  quad(m, e, c + 1.2, c + 1.8, y1 - 0.25, y1 - 0.15, D + 0.02);
}

function entry(k: MassSite, e: Edge, b: Bay) {
  const { m, lod } = k, { s0, s1, y0, y1 } = b, D = lod > 1 ? 0 : -1.8, c = (s0 + s1) / 2;
  k.pane(e, s0, s1, y0, y1, D, { ...b.win, frame: ALU.c });
  if (lod > 1) return;
  reveal(m, e, b, D, REVEAL, { s: SURF.concrete, c: 0x9c988f });
  m.paint(ALU);
  for (const s of [s0 + 0.05, c - 1, c, c + 1, s1 - 0.05]) m.ebox(e, s - 0.05, s + 0.05, y0, y1, D, D + 0.06, 3);
  m.ebox(e, s0, s1, y0 + 2.4, y0 + 2.5, D, D + 0.06, 0);
  if (lod) return;
  for (const s of [c - 0.15, c + 0.15]) m.ebox(e, s - 0.02, s + 0.02, y0 + 0.9, y0 + 1.3, D + 0.06, D + 0.12);
}

function lining(k: MassSite, w: Wall) {
  const { m } = k, e = w.e;
  if (k.lod > 1) return;
  for (const b of w.fit?.balconies ?? []) {
    if (b.kind !== 'loggia') continue;
    const D = -b.depth + 0.01, t = b.y + b.h, c = (b.s0 + b.s1) / 2, dw = 0.8, dh = Math.min(2.3, b.h - 0.45);
    m.paint(LINING);
    quad(m, e, b.s0, c - dw, b.y, t, D); quad(m, e, c + dw, b.s1, b.y, t, D); quad(m, e, c - dw, c + dw, b.y + dh, t, D);
    cheek(m, e, b.s0 + 0.01, b.y, t, -b.depth, 0, 1); cheek(m, e, b.s1 - 0.01, b.y, t, -b.depth, 0, -1);
  }
}

function terrace(k: MassSite) {
  const m = k.m, y = k.mass.y1, z = -1000.6, x0 = -216, x1 = -206, H = 3.6;
  m.paint(TURF).box(-213, y, -1000.2, 15, 0.04, 4.4);
  m.paint(ORANGE).box(-219.5, y, -1000.2, 1.8, 0.06, 4.4);
  m.paint(BLUE).box(-206.5, y, -1000.2, 1.8, 0.06, 4.4);
  m.paint(WOOD);
  for (const x of [x0, (x0 + x1) / 2, x1]) m.box(x, y, z, 0.9, H, 0.7);
  m.paint(WOOD2).box((x0 + x1) / 2, y + H, z, x1 - x0 + 0.9, 0.55, 0.7, 1, 0, 0);
}

const DRAW: Record<Kind, (k: MassSite, e: Edge, b: Bay) => void> = { vent: louvre, garage, entry };

export default {
  id: 'osm:relation/15798712',
  keepCorrections: true,
  arrange,
  draw(k) {
    if (k.mass.part > 1) return;
    for (const w of k.detail.walls) {
      for (const b of bays.get(w) ?? []) DRAW[b.kind](k, w.e, b);
      lining(k, w);
    }
    if (k.mass.part === 0) terrace(k);
  },
} satisfies Site;
