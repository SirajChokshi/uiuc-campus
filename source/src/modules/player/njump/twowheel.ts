import type { Tag } from '../../../core/physics.ts';

export function twoWheeler(t: Tag | undefined) {
  if (t?.kind !== 'vehicle') return false;
  const kind = (t.ref as { kind?: string } | undefined)?.kind;
  return kind === 'bike' || kind === 'scooter';
}
