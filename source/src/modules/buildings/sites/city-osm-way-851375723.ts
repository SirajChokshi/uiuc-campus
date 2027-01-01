
import { MODE, SURF, edgeAB, pt2, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const XB = -1643.8, ZB0 = 750.1, ZB1 = 757.3, DEEP = 2.3, DECK = 0.5;
const BAY = edgeAB([XB, ZB0], [XB, ZB1]);
const DARK: Surf = { s: SURF.plain, c: 0x3b4144 };
const BOARDS: Surf = { s: SURF.wood, c: 0x8d877c };
const TILE: Surf = { s: SURF.concrete, c: 0xb09a86 };
const WHITE: Surf = { s: SURF.plain, c: 0xeeeeea };
const METAL: Surf = { s: SURF.louver, c: 0x8e8c86 };

function bar(k: MassSite, e: Edge, s0: number, s1: number, h0: number, h1: number) {
  const y = k.model.base;
  k.m.paint(DARK);
  if (k.lod === 0) k.m.relief(e, s0, s1, y + h0, y + h1, 0.08);
  else k.m.wall(e, s0, s1, y + h0, y + h1, 0, 0, 0.07);
}

function glazing(k: MassSite, cuts: number[], h0: number, h1: number) {
  const y = k.model.base, win = { ...k.detail.style.win, frame: DARK.c }, a = cuts[0], b = cuts[cuts.length - 1];
  if (k.lod === 2) { k.pane(BAY, a, b, y + h0, y + h1, 0.03, win, MODE.ribbon); return; }
  for (let i = 0; i + 1 < cuts.length; i++) k.pane(BAY, cuts[i], cuts[i + 1], y + h0, y + h1, 0.03, win, MODE.punched);
  for (const s of cuts) bar(k, BAY, s - 0.05, s + 0.05, h0 - 0.05, h1 + 0.05);
  bar(k, BAY, a - 0.05, b + 0.05, h1 - 0.05, h1 + 0.05);
  bar(k, BAY, a - 0.05, b + 0.05, h0 - 0.05, h0 + 0.05);
}

function deck(k: MassSite) {
  const y = k.model.base, L = BAY.len, d = DEEP - 0.08;
  k.m.paint(BOARDS).ebox(BAY, 0, L, y - 0.8, y + DECK, 0, DEEP, 1);
  if (k.lod < 2 || k.col) k.m.ebox(BAY, L, L + 0.32, y - 0.8, y + DECK - 0.14, 0.05, 1.1, 1);
  const w = k.detail.walls.find((q) => q.e.nx < -0.9);
  if (w) D.railing(k, w, { path: [[0.08, y + DECK, 0.05], [0.08, y + DECK, d], [L - 0.08, y + DECK, d], [L - 0.08, y + DECK, 1.15]], kind: 'picket', h: 0.9, pitch: 2.4, color: WHITE });
}

function entry(k: MassSite) {
  const o = k.model.doors?.find((q) => q.main);
  if (!o?.seat || !o.room) return;
  const e = o.wall.e, top = o.ground + o.rise, [a, b] = o.room;
  k.m.paint(TILE).ebox(e, a, b, o.ground - 0.8, top, o.seat, 0.05, 1);
  if (k.col) return;
  if (k.lod < 2) k.m.ebox(e, a, b, o.ground - 0.8, (top + o.ground) / 2, 0.05, 0.4, 1);
  if (k.lod === 0) {
    const [x, z] = pt2(e, b + 1.0, 0.55), g = k.groundY(x, z);
    k.m.paint(METAL).box(x, g - 0.1, z, 0.8, 0.85, 0.7);
  }
}

export default {
  id: 'osm:way/851375723',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((d) => d.main);
    if (o?.seat) (model.terraces ??= []).push({ at: pt2(o.wall.e, o.s, 1), tx: 1, tz: 0, hw: 1, hd: 1 });
  },
  draw(k) {
    if (k.mass.part === 0) entry(k);
    if (k.mass.part !== 1) return;
    glazing(k, [0.6, 2.0, 3.4], DECK + 0.05, 2.6);
    glazing(k, [3.9, 4.6, 5.9, 6.6], 1.1, 2.6);
    deck(k);
  },
  collide(k) {
    if (k.mass.part === 0) entry(k);
    if (k.mass.part === 1) deck(k);
  },
} satisfies Site;
