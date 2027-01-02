import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { flue, hatch, mushroom, rtu, stackVent } from '../realism/roofwork-gear.ts';
import { Frame } from '../realism/roofwork-kit.ts';
import { MODE, SURF, shade, type Door, type MassSite, type Model, type Site, type Surf, type Wall } from './_api.ts';
import { Face, pierce, takeDoor, type Glass, type Rect } from './_optical-physics-engineering-buil-kit.ts';

const WHITE = 0xe4e4e0, LEAF = 0xc9c6bd, DEPTH = 0.16, WIDE = 2.5, NARROW = 1.3, TALL = 1.3, LOW = 1.0, HIGH = 3.9, CROWN = 5.8, MULL = 0.025;
const SILL: Surf = { c: 0xd2d0c9, s: SURF.dressed }, PAD: Surf = { c: 0xa8a59e, s: SURF.concrete };

interface Bay { s: number; w: number; door?: Door;   listed?: number; rows: Rect[]; channel: Rect;   single?: boolean;   lone?: boolean }
interface Side { w: Wall; bays: Bay[]; face: 'N' | 'E' | 'S' | 'W' }
const plans = new WeakMap<Model, Side[]>();

const facing = (w: Wall): Side['face'] => (Math.abs(w.e.nz) > 0.7 ? (w.e.nz < 0 ? 'N' : 'S') : w.e.nx > 0 ? 'E' : 'W');

function plan(m: Model): Side[] {
  return m.detail![0].walls.map((w) => {
    const face = facing(w), doors = m.doors!.filter((d) => d.wall === w), bays: Bay[] = [];
    const head = face === 'S' ? HIGH + TALL + 0.2 : CROWN - 0.02;
    const add = (s: number, wd: number, door?: Door, single = false) => {
      const s0 = s - wd / 2, s1 = s + wd / 2, rows: Rect[] = [{ s0, s1, y0: HIGH, y1: HIGH + TALL }];
      if (!door) rows.push({ s0, s1, y0: LOW, y1: LOW + TALL });
      bays.push({ s, w: wd, door, rows, single, channel: { s0, s1, y0: door ? door.ground + door.rise - m.base : -0.6, y1: head } });
    };
    const main = doors[0];
    if (face === 'N' && main) {
      add(main.s - 3.5, WIDE); add(main.s, NARROW, main);
      for (const d of [3.5, 9.4, 15.5]) add(main.s + d, WIDE);
    } else if (face === 'W') {
      for (const d of doors) {
        if (d.w > 1.4) { add(d.s, WIDE, d); continue; }
        const y = d.ground + d.rise - m.base;
        bays.push({ s: d.s, w: NARROW, door: d, rows: [], channel: { s0: d.s - NARROW / 2, s1: d.s + NARROW / 2, y0: y, y1: y + d.h + 0.08 } });
        const o: Rect = { s0: d.s - 0.2, s1: d.s + 2.6, y0: HIGH - 0.4, y1: HIGH - 0.4 + TALL };
        bays.push({ s: d.s + 1.2, w: 2.8, rows: [o], channel: o, lone: true });
      }
      add(8.4, NARROW, undefined, true);
      for (const s of [13.2, 21.2]) add(s, WIDE);
    } else if (face === 'S') for (let i = 0; i < 5; i++) add(w.e.len / 2 + (i - 2) * 4.8, WIDE);
    return { w, bays, face };
  });
}

const pane = (f: Face, r: Rect, cell: number, rows = 3) => {
  const g: Glass = { frame: WHITE, cols: 1, rows, lit: [0.2, 0.45][cell % 2], tint: 0x3a444a, fw: 0.06 };
  f.glass(r.s0, r.s1, r.y0, r.y1, f.tier === 3 ? 0.05 : -DEPTH - 0.06, g, cell);
};

function channel(f: Face, b: Bay, wall: Surf, n: number) {
  const c = b.channel;
  if (!b.rows.length) return;
  if (f.tier === 3) { for (const r of b.rows) if (!(f.e.nz > 0.7 && n % 5 === 2 && r.y0 === LOW)) pane(f, r, n); return; }
  const back: Surf = { c: shade(wall.c, 0.95), s: wall.s };
  if (f.tier === 2) {
    if (!b.lone) for (const [s, d] of [[c.s0, 1], [c.s1, -1]]) f.use(wall).quad([[s, c.y0, -DEPTH], [s, c.y0, 0], [s, c.y1, 0], [s, c.y1, -DEPTH]], [d, 0, 0], 0.8);
  } else if (!b.lone) f.use(wall).reveal(c.s0, c.s1, c.y0, c.y1, -DEPTH, 0, false);
  const holes: Rect[] = [...b.rows];
  if (b.door) holes.push({ s0: c.s0, s1: c.s1, y0: c.y0, y1: c.y0 + b.door.h + 0.08 });
  holes.sort((p, q) => p.y0 - q.y0);
  let y = c.y0;
  f.wall(back);
  if (!b.lone) {
    for (const r of holes) { if (r.y0 > y + 0.01) f.panel(c.s0, c.s1, y, r.y0, -DEPTH, [0.95, 0.95, 0.85, 0.85]); y = r.y1; }
    f.panel(c.s0, c.s1, y, c.y1, -DEPTH, 0.85);
  }
  b.rows.forEach((r, i) => {
    const two = !b.single, cell = n * 2 + i;
    if (f.tier === 2) { f.glass(r.s0, r.s1, r.y0, r.y1, b.lone ? -0.02 : -DEPTH - 0.02, { frame: WHITE, cols: two ? 2 : 1, rows: 3, lit: 0.25, tint: 0x3a444a, fw: 0.07 }, cell); return; }
    const g = -DEPTH - 0.06;
    f.use(b.lone ? wall : back).reveal(r.s0, r.s1, r.y0, r.y1, g - 0.01, b.lone ? 0 : -DEPTH, false);
    const units = two ? [{ ...r, s1: b.s - MULL }, { ...r, s0: b.s + MULL }] : [r];
    units.forEach((u, j) => {
      f.glass(u.s0, u.s1, u.y0, u.y1, g, { frame: WHITE, bare: true, lit: [0.2, 0.45][(cell + j) % 2], tint: 0x3a444a }, cell + j * 17);
      f.flat(WHITE).casing(u.s0, u.s1, u.y0, u.y1, 0.06, g - 0.01, g + 0.06);
      for (const [v, t] of [[0.35, 0.035], [0.67, 0.014]]) { const y = u.y0 + TALL * v; f.box(u.s0 + 0.06, u.s1 - 0.06, y - t, y + t, g, g + 0.04, 28); }
    });
    if (two) f.flat(WHITE).box(b.s - MULL, b.s + MULL, r.y0, r.y1, g - 0.01, -DEPTH + 0.01, 19);
    f.use(SILL).run(f.close ? [[-DEPTH - 0.07, r.y0 - 0.14], [0.03, r.y0 - 0.14], [0.03, r.y0 - 0.03], [-DEPTH - 0.07, r.y0 + 0.01]] : [[0.03, r.y0 - 0.14], [0.03, r.y0 - 0.03], [-DEPTH - 0.07, r.y0 + 0.01]], r.s0, r.s1, 0, -DEPTH - 0.07);
  });
}

function door(f: Face, b: Bay, d: Door, wall: Surf) {
  const c = b.channel, y = c.y0, top = y + d.h, a = d.s - d.w / 2, z = d.s + d.w / 2, o = -DEPTH - 0.12;
  if (f.tier === 3) { const h = (b.listed ?? d.w) / 2; f.flat(0xa9a7a0).panel(d.s - h, d.s + h, y, top, 0.05); return; }
  if (a > c.s0 + 0.01) {
    f.wall({ c: shade(wall.c, 0.95), s: wall.s });
    for (const [s0, s1] of [[c.s0, a], [z, c.s1]]) f.panel(s0, s1, y, top + 0.08, -DEPTH);
  }
  craftDoor(f.k, { e: f.e, s0: a, s1: z, y0: y, y1: top + 0.08 }, { kind: 'steel', color: LEAF, frame: 0x8a8984, inside: true, leaves: d.w > 1.4 ? 2 : 1, layout: [{ h: 0.3, glass: true }, { h: 0.7, flush: true }], stile: 0.28, handle: 'lever', kick: true, closer: true, o });
  f.use(wall, 0.9).reveal(a, z, y, top + 0.08, o - 0.02, -DEPTH, false);
  if (!b.rows.length) f.reveal(c.s0, c.s1, y, top + 0.08, -DEPTH, 0, false);
  f.enamel(0x8a8984).panel(a, z, y, top + 0.08, o - 0.02);
  f.use(PAD).mass(c.s0 - 0.2, c.s1 + 0.2, y - 0.6, y + 0.01, o, 0.5, 17);
  if (!f.near) return;
  const back = b.rows.length ? -DEPTH : 0;
  f.enamel(0x3b3a38).box(d.s - 0.17, d.s + 0.17, top + 0.45, top + 0.72, back, back + 0.18, 16, 0.9, 0.02);
  f.glow().box(d.s - 0.14, d.s + 0.14, top + 0.42, top + 0.56, back, back + 0.19, 18);
  if (d.main) {
    const on = Signs.frame(f.k, f.e);
    f.enamel(0x2b2a28).box(c.s1 + 0.3, c.s1 + 0.42, y + 1.05, y + 1.23, 0, 0.04);
    f.k.castLight(f.P(d.s, top + 0.4, 0.9), { color: 0xffe2b8, intensity: 1.6, range: 9 });
    Signs.board(on, { text: [{ text: 'Optical Physics', face: 'bold' }, { text: 'Engineering Building', face: 'bold' }, { text: '607 E. Healey St.', face: 'sans', size: 0.7 }],
      bg: 0x1b1b1c, fg: 0xf2f0ea, head: { text: 'University of Illinois', bg: 0x1d3f8f, fg: 0xffffff, h: 0.22, face: 'bold' } }, c.s0 - 0.8, y + 1.6, 1.2, 0.66, { frame: 0x2a2c2f, depth: 0.03 });
  } else if (d.w > 1.4) f.k.castLight(f.P(d.s, top + 0.4, 0.9), { color: 0xffe2b8, intensity: 1.2, range: 8 });
}

function fittings(f: Face, side: Side) {
  if (!f.near) return;
  if (side.face === 'W') {
    const north = side.bays.find((b) => !b.rows.length), wide = side.bays.find((b) => b.door && b.rows.length);
    const s = (north?.s ?? 1.6) - 0.9, y = 4.7, r = 0.2;
    f.flat(0x2a2a2a).slab([[s, y - 0.44], [s + 0.44, y], [s, y + 0.44], [s - 0.44, y]], 0, 0.012, false);
    ([[0, 0.2, 0xb8342c], [0.2, 0, 0xd9b52a], [0, -0.2, 0xe8e6e0], [-0.2, 0, 0x2f5d9a]] as const).forEach(([ds, dy, c]) => {
      f.flat(c).slab([[s + ds, y + dy - r], [s + ds + r, y + dy], [s + ds, y + dy + r], [s + ds - r, y + dy]], 0, 0.022, false);
    });
    if (north) {
      const l = north.channel.s1 + 0.7, y1 = north.channel.y0 + 1.3;
      f.enamel(0x9a9b98).box(l, l + 1.3, y1, y1 + 1.0, 0, 0.05);
      f.enamel(0x8c8d8a).f.louvres(l + 0.06, y1 + 0.06, l + 1.24, y1 + 0.94, 0.055);
      const p0 = l + 1.6, p1 = (wide?.channel.s0 ?? 16) - 0.4, py = f.ground((p0 + p1) / 2) + 0.45;
      f.enamel(0x8f8a7c).pipe([[p0, py, 0], [p0, py, 0.15], [p1, py, 0.15], [p1, py, 0]], 0.05);
    }
    const g = 18.95, y0 = f.ground(g);
    f.enamel(0x8f8a7c).pipe([[g, y0 - 0.2, 0.25], [g, y0 + 0.9, 0.25], [g + 0.5, y0 + 0.9, 0.25], [g + 0.5, y0 + 1.5, 0.25], [g + 0.5, y0 + 1.5, 0]], 0.03);
    f.enamel(0x9a9c98).box(g + 0.1, g + 0.4, y0 + 0.55, y0 + 0.95, 0.12, 0.38, 0);
  }
  if (side.face === 'S') {
    const s = f.len / 2 + 2.4, y0 = f.ground(s);
    f.enamel(0x8e9193).box(s - 0.3, s + 0.3, y0 + 1.0, y0 + 1.8, 0, 0.22, 16, 0.9, 0.01);
    f.enamel(0x9c9fa1).box(s - 0.26, s + 0.26, y0 + 1.04, y0 + 1.76, 0.22, 0.235);
    f.enamel(0x2e2e30).box(s + 0.3, s + 0.34, y0 + 1.35, y0 + 1.6, 0.08, 0.14);
    f.zinc();
    for (const d of [-0.18, 0, 0.18]) f.pipe([[s + d, y0 + 1.8, 0.06], [s + d, 5.2, 0.06], [s + d, 5.2, 0]], 0.025, 5);
    f.pipe([[s, y0 + 1.0, 0.08], [s, y0 - 0.2, 0.08]], 0.04, 5);
  }
  if (side.face === 'E') {
    for (const s of [6, 15]) {
      f.enamel(0xb9b8b2).box(s - 0.5, s + 0.5, 4.2, 5.0, 0, 0.05);
      f.f.louvres(s - 0.44, 4.26, s + 0.44, 4.94, 0.055);
    }
  }
}

function roof(k: MassSite) {
  if (k.lod > 1) return;
  const at = (x: number, z: number) => { const f = new Frame(k.m, x, k.mass.y1, z); f.lite = k.lod > 0; return f; };
  const deck = k.detail.style.deck;
  mushroom(at(-193, -430), 0.45);
  mushroom(at(-193, -414.5), 0.45);
  rtu(at(-188.5, -424.8), 1.8, 0.9, 1.3, deck, 0, 0.37, 0xa9aaa6);
  if (k.lod) return;
  hatch(at(-200.5, -419), deck);
  flue(at(-186, -424.5), 1.0, 0.12);
  for (const [x, z] of [[-201, -428], [-197, -421], [-190, -419], [-203, -416]]) stackVent(at(x, z), 0.5);
}

export default {
  id: 'osm:way/562609204',
  style(st) {
    st.win = { ...st.win, mode: MODE.none };
    st.plinthH = 0; st.cornice = 0; st.bands = false;
  },
  arrange(_, m) {
    for (const d of m.doors!) {
      takeDoor(d, 0.04, LEAF);
      d.seat = -DEPTH - 0.25;
    }
    const p = plan(m);
    for (const s of p) for (const b of s.bays) {
      pierce(s.w, m.base, b.channel);
      if (b.door && b.channel.s1 - b.channel.s0 <= NARROW + 0.01) { b.listed = b.door.w; b.door.w = b.channel.s1 - b.channel.s0; }
    }
    plans.set(m, p);
  },
  *draw(k) {
    let n = 0;
    for (const s of plans.get(k.model) ?? []) {
      const f = new Face(k, s.w.e);
      for (const b of s.bays) { channel(f, b, s.w.style.wall, n++); if (b.door) door(f, b, b.door, s.w.style.wall); }
      fittings(f, s);
      yield;
    }
    roof(k);
  },
} satisfies Site;
