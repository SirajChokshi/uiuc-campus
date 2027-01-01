import { SURF, isBrick, isStone, shade, type MeshBuf, type Surf } from '../../../mesh.ts';
import type { Balcony } from '../../../place.ts';
import type { Edge } from '../../../poly.ts';
import { MODE, type Style } from '../../../style.ts';
import { B, L, Pen, R, T } from '../../facades-mesh.ts';

const P = new Pen();
const CASING: Surf = { c: 0xd9d5cc, s: SURF.plain };

function surround(s0: number, s1: number, y0: number, y1: number, w: number, head: number, g: number, o: number, ao: number) {
  P.front(s0 - w, s0, y0, y1, o, ao * 0.8, ao); P.front(s1, s1 + w, y0, y1, o, ao * 0.8, ao); P.front(s0 - w, s1 + w, y1, y1 + head, o, ao);
  P.ring(s0 - w, s1 + w, y0, y1 + head, o, 0, g, false, ao * 0.9, ao * 0.6, L | R | T);
  P.ring(s0, s1, y0, y1, o, 0, g, true, ao * 0.7, ao * 0.25, L | R | T, 0.5);
}

export function patioDoor(m: MeshBuf, e: Edge, b: Balcony, st: Style, full: boolean) {
  const win = st.floors > 0 ? st.win : st.ground?.win ?? st.win, W = b.s1 - b.s0, c = (b.s0 + b.s1) / 2;
  const dw = Math.min(W - 0.5, Math.max(1.6, win.mode === MODE.punched ? win.w : W * 0.6)) / 2, dh = Math.min(2.3, b.h - 0.45);
  if (dw <= 0.4 || dh <= 1.2 || W > 8) return;
  const inside = b.kind === 'loggia', s0 = c - dw, s1 = c + dw, y0 = b.y + (inside ? 0.05 : 0.08), y1 = b.y + dh, g = inside ? 0.02 - b.depth : 0.03;
  const w = Math.min(0.12, W / 2 - dw - (inside ? 0.02 : 0.14)), head = Math.min(0.14, b.y + b.h - y1 - (inside ? 0.04 : 0.26));
  if (w < 0.05 || head < 0.05) return;
  const masonry = isBrick(st.wall.s) || isStone(st.wall.s), ao = inside ? 0.7 : 1;
  const o = g + (full ? 0.12 : 0.1), root = inside ? g - 0.02 : 0;
  const casing: Surf = masonry ? { c: win.trimBits ? win.trim : win.frame, s: win.trimBits ? SURF.dressed : SURF.plain } : { c: st.trim.c, s: SURF.plain };
  P.on(m, e).paint(casing);
  surround(s0, s1, y0, y1, w, head, root, o, ao);
  if (!inside && full) P.block(s0 - w - 0.04, s1 + w + 0.04, y1 + head - 0.05, y1 + head + 0.02, o, o + 0.06, 0, 1, L | R | T | B);
  P.paint({ c: win.frame, s: SURF.plain });
  if (full) P.post(c, 0.12, y0, y1, g + 0.05, g, ao); else P.front(c - 0.06, c + 0.06, y0, y1, g + 0.03, ao);
}

export function unitDoors(m: MeshBuf, e: Edge, b: Balcony, full: boolean) {
  const a = b.access;
  if (a?.kind !== 'gallery' || !a.doors.length) return;
  const deck = b.y + 0.06, dh = Math.min(2.05, (a.roof ? a.roof.y - deck : b.h) - 0.4), g = 0.04, top = deck + dh;
  P.on(m, e);
  for (const s of a.doors) {
    P.paint(CASING);
    surround(s - 0.45, s + 0.45, deck, top, 0.13, 0.14, 0, g + 0.09, 1);
    if (!full) continue;
    P.paint({ c: shade(a.leaf.c, 1.25), s: SURF.plain });
    for (const [p, q] of [[0.1, 0.42], [0.54, 0.9]]) P.block(s - 0.28, s + 0.28, deck + p * dh, deck + q * dh, g, g + 0.02, 0, 1, L | R | T | B, 0.4);
  }
}
