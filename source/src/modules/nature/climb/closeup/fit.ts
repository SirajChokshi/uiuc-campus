import type { CloseLook, Part } from '../../library.ts';
import { edgeFor, resolved, uvDensity } from './density.ts';

export interface Fit {
  sharp: CloseLook;
  soft: CloseLook;
  reach: number;
}

const BARK_NEAR = 2.5;
const SLACK = 1.25, AHEAD = 2;

const edgeOf = (p: Part) => { const i = p.map.image as { width: number; height: number }; return Math.max(i.width, i.height); };

export function fitClose(now: Part[], look: CloseLook, px: number, barks?: Map<string, number>, keyOf: (t: Part['map']) => unknown = (t) => t): Fit {
  let reach = 0, bark = 512;
  for (const p of now) {
    if (p.cutout) { reach = Math.max(reach, resolved(uvDensity(p.geo, 0.5), edgeOf(p), px)); continue; }
    const k = keyOf(p.map), e = (typeof k === 'string' ? barks?.get(k) : undefined) ?? edgeFor(uvDensity(p.geo, 0.5), px, BARK_NEAR, 512, Math.min(1024, look.tex));
    if (typeof k === 'string') barks?.set(k, e);
    bark = Math.max(bark, e);
  }
  const relief = Math.min(look.relief, bark), leaf = look.leaf ?? look.relief;
  const sharp: CloseLook = { tex: look.tex, relief, leaf, bark };
  return { sharp, soft: { ...sharp, tex: 0, bark: 0 }, reach: reach * SLACK + AHEAD };
}
