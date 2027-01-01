import type { Goods, Trade, Wared } from '../gen/wares.ts';
import type { Line } from './stock-goods.ts';

export const isRepair = (text: string) => /repair/.test(text) && !/store and repair/.test(text);

export function lineOf(trade: Trade, text: string, g: Goods): Line | undefined {
  switch (trade) {
    case 'locksmith': return g === 'cartons' ? 'locks' : undefined;
    case 'music': return g === 'gear' ? 'music' : undefined;
    case 'print': return g === 'cartons' || g === 'cloth' ? 'print' : undefined;
    case 'lighting': return g === 'cartons' ? 'bulbs' : undefined;
    case 'appliances': return g === 'cartons' ? 'machines' : undefined;
    case 'hardware': return g !== 'gear' && g !== 'cartons' ? undefined : /auto|motor|car parts|engine/.test(text) ? 'auto' : /hardware|tool/.test(text) ? 'tools' : undefined;
    case 'games': if (/trading card|card shop/.test(text)) return g === 'cards' ? undefined : 'trading';
      return /comic/.test(text) ? (g === 'cards' ? undefined : 'comics') : g === 'games' && /video|retro|console/.test(text) ? 'video' : undefined;
    case 'gourmet': return g !== 'bottles' ? undefined : /refill|zero.?waste/.test(text) ? 'refill' : /\btea\b/.test(text) ? 'tea' : /coffee|roast/.test(text) ? 'coffee' : /olive|vinegar/.test(text) ? 'olive' : undefined;
    case 'gifts':
      if (/metaphys|occult|crystal|new age/.test(text)) return g === 'crafts' || g === 'candles' ? 'mystic' : undefined;
      if (g === 'crafts' && /candle/.test(text)) return 'candles';
      if (g !== 'crafts') return undefined;
      return /glasswork|art glass|blown glass/.test(text) ? 'glassart' : /adult/.test(text) ? 'beauty' : 'gifts';
    case 'furniture': return g !== 'crafts' ? undefined : /salvage|reclaim/.test(text) ? 'salvage' : 'gifts';
    case 'thrift': return g === 'crafts' ? 'gifts' : undefined;
    case 'drapes': return g === 'cloth' ? 'fabric' : undefined;
    case 'tech': return g === 'devices' && isRepair(text) ? 'spares' : undefined;
    case 'skate': return g === 'devices' ? 'gear' : undefined;
    case 'glazing': case 'flooring': return /garage|\bsheds?\b|home ?builder|pole barn|construction/.test(text) && !/glass|glazing/.test(text) ? 'builder' : undefined;
    default: return undefined;
  }
}

export function tagGoods(items: Wared[], room: number, trade: Trade, text: string) {
  let n = 0;
  for (const it of items) {
    if (it.room !== room || !it.fix?.includes('~')) continue;
    const f = it.fix.split('~');
    if (f.length !== 3) continue;
    const l = lineOf(trade, text, f[1] as Goods);
    if (l) it.fix += `~${l}`;
    it.tint = (n++ * 5 + it.tint) % 12;
  }
}
