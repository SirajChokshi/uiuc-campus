import type { Ctx, GameModule } from '../core/types.ts';
import type { District } from './build-bounds.ts';

export type Any = any;

export const REPLACED = ['world', 'buildings', 'nature', 'heroes', 'landmarks', 'signage', 'streetlife', 'dressing', 'decals', 'materials', 'interiors', 'homes', 'indoorlife', 'portals'];

export interface Engine {
  app: Any;
  follow(dt: number): void;
  settle(x: number, z: number): Promise<void>;
  pending(): number;
  resize(width: number, height: number): void;
  draw(target: GPUTextureView): void;
  stats(): Record<string, Any>;
}

export type StandIn = Omit<GameModule, 'name' | 'order'>;

export const cut: { engine: Engine | null; ctx: Ctx | null; notes: Record<string, Any>; district: District | null } = { engine: null, ctx: null, notes: {}, district: null };

export interface Lane {
  parts?: Record<string, StandIn>;
  modules?: string[];
  open?(ctx: Ctx): void | Promise<void>;
  start?(ctx: Ctx): void | Promise<void>;
  lateUpdate?(dt: number, ctx: Ctx): void;
  settle?(x: number, z: number): Promise<void>;
}
(globalThis as Any).__cut = cut;

export async function baked(ctx: Ctx, path: string): Promise<Response> {
  const r = await fetch(ctx.asset(`cutover/${path}`));
  if (!r.ok) throw new Error(`cutover/${path}: ${r.status}`);
  return r;
}
