import type { Tag } from '../../../core/physics.ts';

const DRESSED = /^[^:]+:([^:]+):\d+$/;

const SAME: Record<string, string> = {
  evergreens: 'tree', conifer: 'tree', conifers: 'tree',
  art: 'artwork', monument: 'sign', marker: 'sign', wayfinder: 'sign', wayfinding: 'sign', totem: 'sign',
  standard: 'pole', mast: 'pole', 'sail-mast': 'pole', post: 'pole', lights: 'pole', banner: 'flag',
  clock: 'sculpture', 'street-clock': 'sculpture', fire: 'fountain', swings: 'artwork',
  bar: 'table', lounge: 'table', patio: 'table', curbside: 'table', nook: 'bench', garden: 'bench',
  'curb-guard': 'hedge',
};

export function footing(t: Tag | undefined): string | undefined {
  if (t?.kind !== 'prop' || !t.id) return t?.kind;
  const kind = DRESSED.exec(t.id)?.[1];
  return kind ? (Object.hasOwn(SAME, kind) ? SAME[kind] : kind) : t.kind;
}
