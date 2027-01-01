import type { XZ } from '../../../core/data.ts';
import { M, mat, tint, type Edge, type Kit, type P2 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, arched, bar, chimney, cornice, doorway, dormer, flat, flight, glass, glow, handrail, leaves, oculus, pediment, quoins, roofA, row, sash, slab, squared, type Frame } from './_kit.ts';

const brick = mat('brick', 0x8f4d3e);
const brickD = tint(brick, 0.78);
const brickL = tint(brick, 0.93);
const trim = mat('plain', 0xd8d0bd);
const pale = mat('plain', 0xcfc6b1);
const fr = mat('plain', 0xf1efe8, { r: 0.55 });
const slate = mat('slate', 0x7a8482);
const gravel = mat('concrete', 0xa9a198);
const step = mat('concrete', 0xb5afa2);

const F1 = 2.5, F2 = 7.2, F3 = 12.5, TOP = 16.5, RISE = 7.3;
const ZN = 180, ZS = 223, P0 = 202.8, P1 = 218.5, ZC = (P0 + P1) / 2;
const WX = -111.5, WI = -95.4, EI = -58.6, EX = -42.6, PR = 0.6;

const win = { fr, sill: trim, cols: 4, rows: 5, pad: 0.1 };

function bay(k: Kit, u: number, o: { low?: boolean; mid?: 'brow' | 'flat' | 'stone' | 'none'; key?: boolean } = {}) {
  if (k.lo) {
    const far = (y: number, h: number) => k.panel(k.glassFor({ glass, lit: 0.3 }), u - 0.72, y, u + 0.72, y + h, 0.08);
    if (o.low !== false) far(F1, 2.7);
    if (o.mid !== 'none') far(F2, 3.6);
    far(F3, 1.9);
    return;
  }
  if (o.low !== false) sash(k, u, F1, 1.45, 2.7, { ...win, key: trim });
  const mid = o.mid ?? 'brow';
  if (mid === 'flat') sash(k, u, F2, 1.45, 3.6, { ...win, rows: 6 });
  else if (mid === 'brow') {
    sash(k, u, F2, 1.45, 3.5, { ...win, rows: 6 });
    if (k.hi) k.archRing(brickD, u, F2 + 3.7, 1.05, 0.28, 0.12, 0.55);
  } else if (mid === 'stone') {
    arched(k, u, F2, 1.5, 4, { ...win, ring: trim, ringT: 0.3, key: trim, rows: 6 });
    for (const s of [-1, 1]) slab(k, trim, u + s * 0.9 - 0.16, F2, u + s * 0.9 + 0.16, F2 + 3.25, 0.14);
  }
  sash(k, u, F3, 1.45, 1.9, { ...win, rows: 3, sill: null, key: o.key ? trim : null });
}

function courses(k: Kit, e: Edge, rich = false, y0 = -3) {
  k.wall(brick, e, y0, TOP);
  k.on(e, () => {
    if (y0 < 6) slab(k, trim, 0, 6.1, e.len, 6.45, 0.12);
    slab(k, trim, 0, F3 - 0.25, e.len, F3 - 0.05, 0.12);
    cornice(k, trim, 0, e.len, TOP, 0.65, 1.05, rich ? 0.9 : 0, 0.2);
  });
}
const ends = (k: Kit, e: Edge) => { quoins(k, brickL, 0, 1, 2, TOP - 1.1, 0.8, 0.95, 0.06); quoins(k, brickL, e.len, -1, 2, TOP - 1.1, 0.8, 0.95, 0.06); };

function doorcase(k: Kit, u: number, g: number) {
  const y = Math.max(1.6, g + 0.6), end = flight(k, step, u, 3, y, g, 1.2);
  leaves(k, u, y, 1.7, 2.9, fr, 2, 0.3);
  if (k.lo) return;
  for (const s of [-1, 1]) { k.box(trim, u + s * 1.15 - 0.22, y, 0, u + s * 1.15 + 0.22, y + 3.1, 0.4, 'nb'); handrail(k, u + s * 1.4, y, 1.2, g, end); }
  k.box(trim, u - 1.6, y + 3.1, 0, u + 1.6, y + 3.6, 0.5, 'n');
  k.extrude(trim, [[u - 1.7, y + 3.6], [u + 1.7, y + 3.6], [u, y + 4.6]], 0, 0.55);
  if (k.hi) flat(k, pale, [[u - 1.1, y + 3.72], [u + 1.1, y + 3.72], [u, y + 4.35]], 0.57);
}

function front(k: Kit, f: Frame, e: Edge, n: number, o: { m?: number; quoin?: boolean; garden?: boolean } = {}) {
  courses(k, e, !!(o.quoin || o.garden));
  const m = o.m ?? 1.1, p = (e.len - 2 * m) / n, us = row(m, e.len - m, n);
  const doors = f.along(e, 4).map((d) => us.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a)));
  k.on(e, () => {
    if (o.quoin) ends(k, e);
    for (const u of doors) {
      const g = f.g(e, u, 3);
      if (o.garden) doorcase(k, u, g); else if (k.lo) leaves(k, u, g, 1.6, 2.5); else doorway(k, u, g, trim, 1.6, 2.5);
    }
    for (const u of us) {
      const d = doors.includes(u);
      bay(k, u, { low: !d, mid: d && o.garden ? 'stone' : 'brow' });
    }
  });
}

function portal(k: Kit, f: Frame, e: Edge) {
  const c = e.len / 2, g = f.g(e, c, 5), y = Math.min(1.85, g + 0.95), d = 1, w = 2.3, h = 4.2;
  k.on(e, () => {
    const end = flight(k, step, c, 4.4, y, g, d + 0.9);
    k.at(0, y, 0, 0, () => k.arcade(trim, c - 2.35, c + 2.35, 0, h + 0.75, [[c, w, h]], d));
    k.box(pale, c - 2.35, -3, 0, c + 2.35, y, d, 'nb');
    k.box(trim, c - 2.6, y + h + 0.75, 0, c + 2.6, y + h + 1.1, d + 0.3, 'n');
    k.archPanel(tint(pale, 0.7), c, y, w, h, 0.15);
    for (const s of [-1, 1]) k.solid(c + s * 1.15, -3, 0, c + s * 2.35, y + h, d);
    k.archPanel(glow, c, y, w - 0.3, h - 0.2, 0.2);
    if (k.lo) { const s0 = Math.max(y + h + 1.5, 7.7); k.panel(k.glassFor({ glass, lit: 0.3 }), c - 0.75, s0 + 0.1, c + 0.75, 10.8, 0.1); return; }
    leaves(k, c, y, 1.9, 2.6, fr, 2, 0.3, 0.24);
    k.box(trim, c - 0.22, y + h - 0.25, d, c + 0.22, y + h + 0.25, d + 0.3, 'n');
    k.box(trim, c - 2.35, y + h + 0.25, d, c + 2.35, y + h + 0.75, d + 0.3, 'nt');
    k.sign({ text: 'GREGORY  HALL', fg: 0x6f6858, font: 'serif' }, c, y + h + 0.5, 3.8, 0.36, d + 0.33);
    if (k.hi) {
      k.at(0, 0, d, 0, () => k.archRing(pale, c, y + h - w / 2, w / 2, 0.6, 0.1));
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++) k.box(pale, c + s * 1.25, y + 0.1 + i * 0.6, d, c + s * 2.3, y + 0.58 + i * 0.6, d + 0.07, 'n');
        k.box(pale, c + s * 1.95 - 0.2, y + h - 0.4, d, c + s * 1.95 + 0.2, y + h + 0.25, d + 0.25, 'nt');
        handrail(k, c + s * 2.05, y, d + 0.9, g, end);
      }
      for (let i = 1; i < 6; i++) { const a = (Math.PI * i) / 6; bar(k, fr, [c, y + h - 1.15], [c + Math.cos(a), y + h - 1.15 + Math.sin(a)], 0.03, 0.26); }
      k.cbox(M.lamp, c, y + 3, 0.6, 0.28, 0.4, 0.28);
    }
    k.light([c, y + 3, 1.6]);
    const b = y + h + 1.1, t = 10.9;
    const s0 = Math.max(b + 0.4, 7.7);
    k.box(trim, c - 1.7, b, 0, c + 1.7, s0, 0.4, 'nb');
    sash(k, c, s0 + 0.1, 1.5, t - s0 - 0.2, { ...win, sill: null, rows: 5 });
    for (const s of [-1, 1]) {
      k.box(trim, c + s * 0.8, s0, 0, c + s * 1.25, t, 0.3, 'nb');
      const q: P2[] = Array.from({ length: 7 }, (_, i) => { const a = i / 6; return [c + s * (1.5 - 1.1 * a), t + 0.35 + 0.9 * a ** 1.5]; });
      const o: P2[] = [...q, ...q.map(([x, yy]): P2 => [x, yy + 0.28]).reverse()];
      k.extrude(trim, o, 0, 0.4);
    }
    k.box(trim, c - 1.55, t, 0, c + 1.55, t + 0.38, 0.45, 'n');
    if (k.hi) k.lathe(trim, c, t + 0.38, 0.25, [[0.15, 0], [0.1, 0.2], [0.22, 0.5], [0.12, 0.8], [0, 1.1]], 8);
  });
}

function pavilion(k: Kit, f: Frame, e: Edge, main: boolean) {
  const c = e.len / 2, us = row(0.7, e.len - 0.7, 5);
  f.take(...e.mid, 4);
  courses(k, e, true);
  for (const s of main ? [N(WX - PR, WX, P0), S(WX - PR, WX, P1)] : [N(EX, EX + PR, P0), S(EX, EX + PR, P1)]) k.wall(brick, s, -3, TOP);
  if (main) portal(k, f, e);
  k.on(e, () => {
    ends(k, e);
    us.forEach((u, i) => {
      if (i !== 2) bay(k, u, { mid: i === 1 || i === 3 ? 'flat' : 'brow', key: true });
      else if (main) bay(k, u, { low: false, mid: 'none', key: true });
      else {
        bay(k, u, { low: false, mid: 'stone' });
        const g = f.g(e, u, 4);
        doorcase(k, u, g);
      }
    });
    pediment(k, c, e.len, TOP, RISE, brick, trim, { t: 0.75, d: 0.6, over: 0.6 });
    arched(k, c, TOP + 1, 1.6, 2.6, { ...win, rise: 0.35, ring: brickD, key: trim, rows: 4 });
    if (k.mid) for (const s of [-1, 1]) oculus(k, c + s * 3.1, TOP + 1.8, 0.55, trim, fr);
  });
}

const model: Model = {
  key: 'gregory_hall', name: 'Gregory Hall', ids: ['osm:way/49898797'], match: /(?!)/,
  ref: [-112.1, 179.4, -42.1, 223.5], height: TOP, view: [-1, 0.4], ownCollision: true,
  doorStyle: { trim },
  build(k, s) {
    squared(k, s, -77, 201, 0, (f) => {
      const ring: XZ[] = [[WX, ZN], [WI, ZN], [WI, P0], [EI, P0], [EI, ZN], [EX, ZN], [EX, P0], [EX + PR, P0], [EX + PR, P1], [EX, P1], [EX, ZS], [EI, ZS], [EI, P1], [WI, P1], [WI, ZS], [WX, ZS], [WX, P1], [WX - PR, P1], [WX - PR, P0], [WX, P0]];
      k.solidPrism(ring, -3, TOP);
      pavilion(k, f, W(WX - PR, P0, P1), true);
      pavilion(k, f, E(EX + PR, P0, P1), false);
      const ww = W(WX, ZN, P0), ee = E(EX, ZN, P0), wi = E(WI, ZN, P0), ei = W(EI, ZN, P0), garden = S(WI, EI, P1);
      front(k, f, ww, 6, { quoin: true }); front(k, f, ee, 6, { quoin: true });
      front(k, f, garden, 11, { m: 0.9, garden: true });
      front(k, f, wi, 5); front(k, f, ei, 5);
      for (const [a, b] of [[WX, WI], [EI, EX]]) {
        const so = S(a, b, ZS), no = N(a, b, ZN);
        front(k, f, so, 3, { m: 1.8, quoin: true }); front(k, f, no, 3, { m: 1.8 });
        for (const e of [so, no]) k.on(e, () => dormer(k, fr, slate, e.len / 2, TOP + 1.3, -1.5, 2.2, 2.1, 3.2, true));
        k.hip(slate, a, ZN, b, ZS, TOP - 0.3, RISE + 0.3, 0.6);
      }
      for (const e of [W(WX, P1, ZS), E(EX, P1, ZS), E(WI, P1, ZS), W(EI, P1, ZS)]) front(k, f, e, 1, { m: 0.5 });
      roofA(k, slate, 'x', WX - PR - 0.5, EX + PR + 0.5, P0 - 0.6, P1 + 0.6, TOP + 0.25 - 0.55, TOP + RISE + 0.3, ZC);

      for (const e of [ww, ee, wi, ei]) k.on(e, () => { for (const z of [188.5, 195, 201]) dormer(k, fr, slate, e.u(e.a[0], z), TOP + 1.3, -1.5, 1.8, 2, 3.2, true); });
      k.on(garden, () => { for (const x of [-92.4, -88.2, -81.6, -77, -72, -66.8, -61.8]) dormer(k, fr, slate, x - WI, TOP + 1.0, -1.2, 1.5, 1.8, 3, true); });
      for (const [x, z, t] of [[-102.9, 189.3, 26.6], [-95.7, 214.3, 26.8], [-84.8, 214.5, 26.8], [-57.2, 215.1, 26.6]]) chimney(k, brick, trim, x, z, 18, t, 2, 1.4);
      k.box(pale, -82.5, 17, 203.6, -71.5, 23.2, 208.5, 'bs', mat('plain', 0xd8d8d8));

      const a0 = -85.7, a1 = -68.2, ah = 12;
      k.box(brick, a0, -3, 181, a1, ah, P0, 'bs', gravel);
      k.solid(a0, -3, 181, a1, ah, P0);
      if (k.mid) { k.hvac(-79.5, ah, 185, 2.6, 2.4, 1.8); k.hvac(-74, ah, 186, 2.6, 2.4, 1.8); }
      for (const e of [W(a0, 181, P0), N(a0, a1, 181), E(a1, 181, P0)]) k.on(e, () => {
        cornice(k, trim, 0, e.len, ah + 0.2, 0.4, 0.9, 0, 0.4);
        slab(k, pale, 0, -3, e.len, 1, 0.1);
        for (const u of f.along(e)) doorway(k, u, f.g(e, u), trim, 1.5, 2.4);
        if (k.hi && e.side === 'N') for (const u of row(1, e.len - 1, 5)) k.box(brick, u - 0.5, 1, 0, u + 0.5, ah - 0.7, 0.2, 'nbt');
      });
      front(k, f, N(a1, EI, P0), 2, { m: 1.4 }); front(k, f, N(WI, a0, P0), 2, { m: 1.4 });
      const above = N(a0, a1, P0);
      courses(k, above, false, ah);
      k.on(above, () => { for (const u of row(0.5, above.len - 0.5, 5)) sash(k, u, F3, 1.45, 1.9, { ...win, rows: 3, sill: null }); });
    });
  },
};
export default model;
