import type { AssetEntry } from '../../core/assets.ts';
import type { Look } from './character.ts';
import { shade, type Mat, type UV } from './mesher.ts';
import type { Face } from './ornament.ts';

const list = (v: unknown) => [v].flat().filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim().toLowerCase());
const scoped = (e: AssetEntry) => list(e.extra?.buildings).length > 0 || list(e.extra?.businesses).length > 0 || e.extra?.streamed === true;

export function wallAliases(entries: Iterable<AssetEntry>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const found = [...entries].filter((e) => e?.category === 'materials' && e.extra?.wall_aliases && !scoped(e)).sort((a, b) => a.id.localeCompare(b.id));
  for (const e of found) for (const a of list(e.extra!.wall_aliases)) out.set(a, [...(out.get(a) ?? []), e.id]);
  return out;
}

export const WALL_TILE = (name: string) => (name === 'ceramic_tile' || name === 'tile' ? 'wall_tile' : '');

export interface BandSpec {
  top: number;
  tile: number;
  pad: boolean;
  natural: number;
}
export interface Band extends BandSpec { mat: Mat; colour: number; above: number; edge: number }

const PLAIN_PAINT = 0xdcdad4;

export function bandSpec(names: string, e: AssetEntry | undefined, tile: number, natural: number): BandSpec | undefined {
  const said = e?.extra?.band_m, pad = /padded|padding/.test(names);
  if (said === 0 || said === false) return undefined;
  const set = typeof said === 'number' && said > 0 ? said : 0;
  if (!set && !pad && !/wainscot/.test(names)) return undefined;
  return { top: set || (pad ? 1.83 : tile >= 0.7 && tile <= 2 ? tile : 1.2), tile: tile > 0 ? tile : 1.2, pad, natural };
}

export function bandIn(spec: BandSpec | undefined, mat: Mat, wc: number, known: number | undefined, height: number, look: Look): Band | undefined {
  if (!spec || height < spec.top + 0.6 || look.wainscot !== undefined) return undefined;
  const face = wc !== 0xffffff || mat.endsWith(':tint') ? wc : spec.natural;
  return { ...spec, mat, colour: wc, above: (!spec.pad && (look.wc ?? known)) || PLAIN_PAINT, edge: shade(face, spec.pad ? 0.75 : 0.95) };
}

export function drawBand(F: Face, B: Band, height: number, a: number, b: number, y0: number, y1: number) {
  const sill = !B.pad && y1 < B.top - 0.01;
  const top = sill ? (y1 >= 0.5 ? y1 : 0) : B.top, k = B.pad || !top ? 1 : B.tile / top;
  const x0 = F.sg > 0 ? a : -b, end = Math.min(top, y1);
  const low = (p: number, q: number, k0 = 1, k1 = 1) => {
    const uv: UV = [x0, p * k, x0 + b - a, q * k];
    if (q > p) F.flat(B.mat, B.colour, a, b, p, q, 0, k0, k1, uv);
  };
  const foot = y0 < 0.01 ? Math.min(end, 0.6) : y0;
  low(y0, foot, 0.72, 1); low(foot, end);
  const from = Math.max(top, y0), crown = y1 > height - 0.01 && y1 - from > 0.5 ? y1 - 0.5 : y1;
  F.flat('wall_paint', B.above, a, b, from, crown, 0);
  F.flat('wall_paint', B.above, a, b, crown, y1, 0, 1, 0.8);
  if (!sill && y0 <= top && y1 >= top) F.run('paint', B.edge, a, b, top - 0.03, B.pad ? 0.04 : 0.06, B.pad ? 0.035 : 0.03);
}
