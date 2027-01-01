
import type { Vector3 } from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { FloorLight } from '../../hero-daylight.ts';
import type { HeroLevel, HeroSpec } from '../../hero-spec.ts';

export interface Field { floors: readonly FloorLight[]; fill: number; exp: number }
export interface Lit { readonly first?: Lit | null; readonly rig?: { day: { value: Vector3 } } }
export function fieldOf(l: Lit): Field | null {
  const o = (l.first ?? l) as unknown as { floors?: readonly FloorLight[]; fillE?: number; exp?: number };
  return o.floors ? { floors: o.floors, fill: o.fillE ?? 0, exp: o.exp ?? 1 } : null;
}
export interface Visit { spec: HeroSpec; listed: unknown; light: Lit; here: () => HeroLevel | null }
interface Book { shown: Visit[]; left: ((v: Visit) => void) | null }

const books = new WeakMap<Ctx, Book>();
export function bookOf(ctx: Ctx): Book {
  let b = books.get(ctx);
  if (!b) books.set(ctx, (b = { shown: [], left: null }));
  return b;
}

export function occupied(ctx: Ctx): Visit | null {
  const list = bookOf(ctx).shown;
  for (let i = list.length - 1; i >= 0; i--) if (list[i].here()) return list[i];
  return null;
}

export function groundPeople(ctx: Ctx, spec: HeroSpec, raw: unknown, light: Lit | null, here: () => HeroLevel | null): () => void {
  if (!light) return () => {};
  const b = bookOf(ctx), v: Visit = { spec, listed: (raw as { lights?: unknown } | undefined)?.lights, light, here };
  b.shown.push(v);
  return () => {
    const i = b.shown.indexOf(v);
    if (i < 0) return;
    b.shown.splice(i, 1);
    b.left?.(v);
  };
}
