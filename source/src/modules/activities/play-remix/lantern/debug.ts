import type { Ctx } from '../../../../core/types.ts';
import type { Forced } from './layout.ts';
import { DEEDS, NIGHTS, type Deed } from './nights.ts';

export type Style = 'wise' | 'greedy' | 'stingy' | 'rush';
export interface Ask extends Forced { style?: Style }

let asked: Ask | null = null;
const page = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);

export function parse(q: string, style?: string | null): Ask {
  const out: Ask = {};
  for (const w of q.split(':')) {
    if (NIGHTS.some((n) => n.id === w)) out.night = w;
    else if (DEEDS.includes(w as Deed)) out.deed = w as Deed;
  }
  if (style === 'wise' || style === 'greedy' || style === 'stingy' || style === 'rush') out.style = style;
  return out;
}
export function force(a: Ask | null) { asked = a; }
export function forced(): Ask {
  if (asked) return asked;
  const p = page()?.config?.params;
  return p ? parse(p.get('lantern') ?? '', p.get('lanternplay')) : {};
}

export function expose() {
  if (typeof window === 'undefined') return;
  (window as unknown as { lanternDebug: unknown }).lanternDebug = {
    nights: NIGHTS.map((n) => n.id), deeds: DEEDS,
    start(q = '', style?: string) {
      const A = page()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      force(parse(q, style));
      A.start('explore-lantern');
      setTimeout(() => force(null), 15000);
    },
  };
}
