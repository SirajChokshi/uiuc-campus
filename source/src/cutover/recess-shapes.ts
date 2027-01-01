import type { Building } from '../core/data.ts';
import type { Ctx } from '../core/types.ts';

export const fuel: { load?: (ctx: Ctx) => Promise<void> } = {};

type Solid = (x: number, y: number, z: number) => Building | null;
export type Wrap = (solid: Solid) => Solid;

export function watchShapes(guard: { useGenerated(solid: Solid): void }): (wrap: Wrap) => boolean {
  const use = guard.useGenerated.bind(guard);
  let solid: Solid | null = null, wrap: Wrap = (s) => s;
  guard.useGenerated = (s) => { solid = s; use(wrap(s)); };
  return (w) => {
    wrap = w;
    if (solid) use(w(solid));
    return !!solid;
  };
}
