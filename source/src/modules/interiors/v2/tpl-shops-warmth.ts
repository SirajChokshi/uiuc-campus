import type { Look } from '../character.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { PRoom } from '../plan.ts';
import type { Tone } from './pass.ts';

const CREAM = 0xeee6d8, OAK = 0x8a6444, DARK = 0x4a3426;
const room = (wc: number, more: Look = {}): Look => ({ floor: 'hardwood', wall: 'painted_plaster', wc, ceiling: 'painted_plaster', cc: 0xeee8dc, trim: CREAM, frame: CREAM, wainscot: 0, lamp: 'pendant', ...more });
const dado = (c: number): Look => ({ wainscot: c, rail: c, trim: c });

const LOOKS: [RegExp, number, Look[]][] = [
  [/barbershop/, 0.9, [room(0x6e8274, dado(DARK)), room(0xb8a088, dado(0x3e4c46)), room(0x8a9aa0, dado(DARK))]],
  [/salon and spa/, 0.9, [room(0xc8b49c, { ...dado(OAK), drape: 0xa89a80 }), room(0xb4bca8, { ...dado(OAK), drape: 0x8a7a64 })]],
  [/^spa$/, 1, [room(0xc4b8a0, { ...dado(OAK), lamp: 'drum', drape: 0xa89878 }), room(0xaeb8a4, { ...dado(OAK), lamp: 'drum', drape: 0x8a8068 })]],
  [/tattoo/, 0.9, [room(0x8a6e68, dado(0x3a3030)), room(0x6a7a78, dado(0x3a3030))]],
  [/salon/, 0.85, [room(0xdcc0b0, dado(CREAM)), room(0xbcc4b0, dado(CREAM)), room(0xd8c8ac, { ...dado(OAK), lamp: 'drum' }), room(0xc8b8c0, dado(CREAM))]],
  [/salvage/, 0.9, [{ wall: 'brick', wc: 0x9a6a54, ceiling: 'wood_beam', trim: DARK, lamp: 'pendant' }]],
  [/antique|metaphysical|tobacconist|rug store|record store|music store|bookstore|yarn|candle|gift shop|hat shop|refillery|coffee and tea|specialty food|comic|game store|florist|plant shop|thrift/, 0.85, [
    room(0xdccdb0), room(0xbcc4ac, { lamp: 'drum' }), room(0xd4bcaa), room(0xc8c0a8, dado(OAK)),
  ]],
];

const saturated = (c: number) => { const v = [c >> 16, (c >> 8) & 255, c & 255]; return Math.max(...v) - Math.min(...v) > 50; };
const described = (r: PRoom) => !!r.src.space && !r.src.space.derived;
const looksFor = (type: string) => LOOKS.find(([re]) => re.test(type));

export function warmer(r: PRoom, type: string, fin: Finish, finishFor: Stage['finishFor']): Finish | undefined {
  const found = looksFor(type);
  if (!found || described(r) || fin.ceil === 'sky' || fin.look.classic) return undefined;
  const l = found[2], key = String(r.src.tenant ?? r.src.name ?? r.src.id), look = l[[...key].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 997, 3) % l.length];
  const s = r.src, own: Look = { ...fin.look, ...look };
  delete own.weave;
  if (s.floorMaterial) delete own.floor;
  if (s.wallMaterial || s.wallColor) { delete own.wall; delete own.wc; delete own.wainscot; delete own.rail; }
  if (s.ceilingMaterial || s.space?.ceilingShape || fin.ceil === 'coffer' || fin.ceil === 'dome') { delete own.ceiling; delete own.cc; }
  if (own.ceiling === 'wood_beam' && r.h < 2.8) own.ceiling = 'painted_plaster';
  if (r.kind === 'salon') delete own.accent;
  if (Array.isArray(s.furnishings) && s.furnishings.some((q) => q?.item === 'chandelier') && r.h >= 3) own.lamp = 'chandelier';
  if (r.kind === 'shop' && type !== 'salvage' && saturated(fin.wc)) { delete own.wall; delete own.wc; delete own.wainscot; delete own.rail; }
  const out = finishFor(r, own);
  return own.ceiling ? out : { ...out, ceil: fin.ceil, roof: fin.roof, rc: fin.rc, deep: fin.deep };
}

export function warmthOf(r: PRoom, type: string): { kelvin: number; level: number; pool: number } | undefined {
  if (described(r) || r.src.space?.light || (r.kind !== 'salon' && r.kind !== 'shop')) return undefined;
  const w = looksFor(type)?.[1];
  return w ? { kelvin: Math.round(5600 - w * 2900), level: 1.12, pool: 0.8 } : { kelvin: 3500, level: 1.12, pool: 0.7 };
}

export function lamplight(r: PRoom, type: string, tone: Tone): Tone | undefined {
  const l = warmthOf(r, type);
  if (!l) return undefined;
  const w = (5600 - l.kelvin) / 2900, g = 0.93 - w * 0.13, b = 0.86 - w * 0.3, k = 0.9 / (0.2126 + 0.7152 * g + 0.0722 * b);
  return { col: tone.col.clone().setRGB(k, g * k, b * k), power: Math.max(tone.power, l.level) };
}
