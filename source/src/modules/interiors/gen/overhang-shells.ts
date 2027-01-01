
import type { Building } from '../../../core/data.ts';
import { Frame2, type Rect } from '../geom.ts';
import { unpackEnvelope, type Envelope, type PackedEnvelope } from './shellfit-envelope.ts';

export interface PackedCover { of: string; at: [number, number, number]; r: number[][]; e?: PackedEnvelope }
export interface Cover {   modelled?: boolean; frame: Frame2; regions: { top: number; rects: Rect[] }[] }

export interface Outside {
  asset?(path: string): string;
  data?: { manifest?: { fixture?: boolean } };
  services: {
    buildings?: unknown;
    heroes?: { get(id: string): { id: string; ownsCollision?: boolean; spec?: { collision?: string } } | undefined };
    landmarks?: { get(key: string): { key: string } | undefined; buildings?(key: string): readonly string[] };
  };
  assets?: { entries?: { get(id: string): { extra?: Record<string, unknown> } | undefined } };
}

export const heroKey = (id: string, revision: unknown) => `${id}@${typeof revision === 'string' ? revision : ''}`;

export function exteriorOf(ctx: Outside, id: string): string | null {
  const S = ctx.services, h = S.heroes?.get?.(id);
  if (h && (h.ownsCollision ?? h.spec?.collision === 'own')) return heroKey(h.id, ctx.assets?.entries?.get(h.id)?.extra?.revision);
  const lm = S.landmarks?.get?.(id);
  if (lm && (S.landmarks!.buildings?.(lm.key) ?? [id]).includes(id)) return lm.key;
  return S.buildings ? '' : null;
}

export function unpackCover(p: PackedCover): Cover {
  return {
    modelled: p.of !== '',
    frame: new Frame2(...p.at),
    regions: p.r.map(([top, ...q]) => {
      const rects: Rect[] = [];
      for (let i = 0; i + 3 < q.length; i += 4) rects.push({ x0: q[i] / 10, z0: q[i + 1] / 10, x1: q[i + 2] / 10, z1: q[i + 3] / 10 });
      return { top: top / 10, rects };
    }),
  };
}

export type CoverTable = Record<string, PackedCover[]>;
export const TABLE = 'modules/interiors/overhangs.json';
let table: Promise<CoverTable> | null = null;
export const useCovers = (t: CoverTable | null) => { table = t && Promise.resolve(t); };

export async function coverOf(ctx: Outside, b: Building): Promise<Cover | null> {
  const hit = await measured(ctx, b);
  return hit ? unpackCover(hit) : null;
}

export async function envelopeOf(ctx: Outside, b: Building): Promise<Envelope | null> {
  const h = ctx.services?.heroes?.get?.(b.id);
  if (!h) return null;
  const rev = ctx.assets?.entries?.get(h.id)?.extra?.revision;
  const hit = await measured(ctx, b, typeof rev === 'number' && exteriorOf(ctx, b.id) === heroKey(h.id, rev) ? `${h.id}@${rev}` : undefined);
  return hit?.e ? unpackEnvelope(hit.e) : null;
}

async function measured(ctx: Outside, b: Building, named?: string) {
  if (ctx.data?.manifest?.fixture || !ctx.asset) return null;
  const url = ctx.asset(TABLE);
  const t = await (table ??= fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<CoverTable>; }).catch((err) => { table = null; console.warn('[interiors] no overhang measurements', err); return {} as CoverTable; }));
  const list = t[b.id];
  if (!list) return null;
  const key = named ?? exteriorOf(ctx, b.id);
  return list.find((p) => p.of === key) ?? null;
}
