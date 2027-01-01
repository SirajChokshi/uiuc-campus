
import { SURF, type Surf } from '../mesh.ts';
import type { Mass, Wall } from '../model.ts';
import type { Balcony } from '../place.ts';

const clads = new WeakMap<Balcony, Surf>();

function around(q: Mass, w: Wall, b: Balcony): Surf {
  const st = w.style, g = st.ground, u0 = q.y0 + (g?.h ?? 0), uy = u0 + st.floors * st.floorH, mid = b.y + b.h / 2;
  let out = st.wall;
  if (g && mid < u0 && g.glass === undefined && (!g.frontOnly || w.front)) out = g.wall;
  else if (st.top && mid > uy && st.top.glass === undefined) out = st.top.wall;
  const A = (b.s1 - b.s0) * b.h;
  for (const p of w.fit?.panels ?? []) {
    if (Math.abs(p.depth) > 0.01 || p.glass !== undefined || p.wall.s === SURF.glass) continue;
    const cover = Math.max(0, Math.min(p.s1, b.s1) - Math.max(p.s0, b.s0)) * Math.max(0, Math.min(p.y1, b.y + b.h) - Math.max(p.y0, b.y));
    if (cover > A * 0.6) out = p.wall;
  }
  return out;
}

export function cladLoggias(q: Mass, w: Wall) {
  for (const b of w.fit!.balconies) if (b.kind === 'loggia' && !b.access && !clads.has(b)) clads.set(b, around(q, w, b));
}

export const claddingOf = (w: Wall, b: Balcony): Surf => clads.get(b) ?? w.style.wall;
