import type { XZ } from '../../../../../../core/data.ts';
import type { Figure } from '../../../../packs/jobs/shift.ts';
import type { Ctx } from '../../../../../../core/types.ts';

interface Held { alive?: boolean; seized?: boolean }

export function atEase(f: Figure, ctx?: Ctx) {
  if (f.moving) return false;
  const p = (ctx?.services as { real?: { find?(c: unknown): Held | null } } | undefined)?.real?.find?.(f.ch);
  return !(p && p.alive !== false && p.seized);
}

export function rejoice(f: Figure | null, crew: XZ) {
  if (!f) return;
  f.callOff();
  f.after(0.2, () => {
    if (f.moving) return;
    f.face(crew); f.play('cheer');
    f.after(6, () => { if (!f.moving) f.play('idle'); });
  });
}
