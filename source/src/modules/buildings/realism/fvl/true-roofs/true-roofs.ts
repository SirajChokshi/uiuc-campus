
import type { Building, Roof } from '../../../../../core/data.ts';
import { seenRoofs } from '../../../fixes/signroof.ts';
import { SURF, type Surf } from '../../../mesh.ts';
import { owned } from '../../../sites/_owned.ts';

export interface TrueRoof {
  shape: Roof['shape']; was: string; color: string;
  s?: number;
  keep?: true;
}

export const TRUE_ROOFS: Readonly<Record<string, TrueRoof>> = {
  'osm:way/546416060': { shape: 'gabled', was: 'roof_shingle', color: '#62806f', s: SURF.seam },
  'osm:way/275864982': { shape: 'gabled', was: 'roof_slate', color: '#b3b5b6', s: SURF.seam },
  'osm:relation/19072544': { shape: 'flat', was: 'roof_metal', color: '#e4e3e2', s: SURF.membrane },
  'osm:way/1110810757': { shape: 'gabled', was: 'roof_shingle', color: '#a8393c', s: SURF.plain },
  'osm:way/1373411256': { shape: 'flat', was: 'membrane_white', color: '#b9bac2', s: SURF.concrete },
  'osm:way/617012531': { shape: 'hipped', was: 'membrane_white', color: '#b8c0c7', s: SURF.shingle },
  'curide:springfield-third-nw': { shape: 'flat', was: 'membrane_white', color: '#afb0b1', keep: true },
};

const entry = (id: string) => (Object.hasOwn(TRUE_ROOFS, id) ? TRUE_ROOFS[id] : undefined);

export function trueRoof(b: Building, roof: Roof | undefined): TrueRoof | undefined {
  const t = entry(b.id);
  if (!t || !roof || roof.skirt || roof.shape !== t.shape || roof.material !== t.was || roof.color !== t.color) return undefined;
  const p = b.provenance;
  if (!p || p.status === 'fixture' || owned(b.id)) return undefined;
  if (p.overridden?.some((k) => k === 'roof' || k === 'roof.material' || k === 'roof.color' || k === 'parts')) return undefined;
  return t;
}

export function tonedRoof(b: Building, roof: Roof | undefined, c: number, toned: number): number {
  if (!trueRoof(b, roof)?.keep) return toned;
  const near = (a: number) => [16, 8, 0].every((s) => Math.abs(((a >> s) & 255) - ((toned >> s) & 255)) <= 6);
  return seenRoofs().get(b.id)?.some((e) => near(e.was)) ? toned : c;
}

export function trueSurface(b: Building, roof: Roof | undefined, now: Surf): Surf {
  const s = trueRoof(b, roof)?.s;
  return s === undefined || s === now.s ? now : { s, c: now.c };
}
