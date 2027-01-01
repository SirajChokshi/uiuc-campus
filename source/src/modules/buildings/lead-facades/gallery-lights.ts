
import { panesOn } from '../fixes/clearance.ts';
import type { Access } from '../fixes/galleries.ts';
import { SURF, type MeshBuf, type Surf } from '../mesh.ts';
import type { Detail, Model, Wall } from '../model.ts';
import type { Balcony } from '../place.ts';
import type { Edge } from '../poly.ts';

type Deck = Extract<Access, { kind: 'gallery' }>;
interface Rect { s0: number; s1: number; y0: number; y1: number }
export interface Sconce { e: Edge; b: Balcony; s: number; y: number }

const BODY: Surf = { c: 0x2e3033, s: SURF.metal }, GLOW: Surf = { c: 0xffc98a, s: SURF.lamp };
const HALF = 0.1, TALL = 0.3;

const plans = new WeakMap<Detail[], Sconce[]>();
const over = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);

export function sconcesOf(m: Model): Sconce[] {
  if (!Array.isArray(m.b.balconies) || !m.detail) return [];
  let out = plans.get(m.detail);
  if (out) return out;
  plans.set(m.detail, (out = []));
  m.detail.forEach((d, mi) => {
    for (const w of d.walls) {
      const list = w.fit?.balconies.filter((b) => b.access);
      if (!list?.length) continue;
      const panes = panesOn(m, mi, w);
      const decks = list.filter((b) => b.access!.kind === 'gallery').sort((a, b) => a.y - b.y);
      for (const b of decks) onDeck(out, w, b, b.access as Deck, list, panes);
    }
  });
  return out;
}

function onDeck(out: Sconce[], w: Wall, b: Balcony, a: Deck, list: Balcony[], panes: Rect[]) {
  const deck = b.y + 0.06, ceil = a.roof ? a.roof.y : b.y + b.h - 0.14, head = deck + Math.min(2.05, (a.roof ? a.roof.y - deck : b.h) - 0.4);
  const y = Math.min(deck + 1.75, ceil - TALL - 0.15), mine: number[] = [];
  const free = (s: number, h: number) => s > b.s0 + 0.2 && s < b.s1 - 0.2 && h + TALL + 0.1 < ceil
    && !mine.some((k) => Math.abs(k - s) < 2.5)
    && !a.doors.some((k) => Math.abs(k - s) < 0.53 + HALF + 0.03 && h < head + 0.12)
    && !panes.some((p) => over(p.s0 - 0.1, p.s1 + 0.1, s - HALF, s + HALF) > 0 && over(p.y0 - 0.1, p.y1 + 0.12, h, h + TALL) > 0);
  const put = (spots: [number, number][]) => {
    const hit = spots.find(([s, h]) => free(s, h));
    if (!hit) return;
    mine.push(hit[0]); out.push({ e: w.e, b, s: hit[0], y: hit[1] });
  };
  const around = (c: number): [number, number][] => [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2, -2].map((k) => [c + k, y]);
  for (const k of list) {
    const t = k.access!;
    if (t.kind !== 'stair' || !t.levels.includes(b.y) || t.levels[0] === b.y) continue;
    const end = t.foot + t.dir * (t.run + (t.inline ? 0.6 : t.head / 2));
    if (end > b.s0 - 0.5 && end < b.s1 + 0.5) put(around(Math.max(b.s0 + 0.3, Math.min(b.s1 - 0.3, end))));
  }
  for (const s of a.doors) put([[s - 0.72, y], [s + 0.72, y], [s, head + 0.13]]);
  if (!a.doors.length) {
    const n = Math.max(1, Math.round((b.s1 - b.s0) / 8));
    for (let i = 0; i < n; i++) put(around(b.s0 + ((b.s1 - b.s0) * (i + 0.5)) / n));
  }
}

export function drawSconces(buf: MeshBuf, m: Model, lod: number) {
  if (lod > 1) return;
  for (const { e, s, y } of sconcesOf(m)) {
    if (lod === 0) {
      buf.paint(BODY).relief(e, s - 0.06, s + 0.06, y + 0.04, y + TALL - 0.04, 0.06);
      buf.ebox(e, s - HALF - 0.02, s + HALF + 0.02, y + TALL, y + TALL + 0.04, 0, 0.2);
    }
    buf.paint(GLOW).ebox(e, s - HALF, s + HALF, y, y + TALL, 0.05, 0.18, 2);
  }
}
