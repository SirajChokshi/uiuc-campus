import type { Appearance } from '../../../characters/api.ts';
import type { ActorOptions } from '../../../pedestrians/api.ts';
import type { ActivityInfo } from '../../api.ts';
import type { Role } from '../api.ts';

export function sourceOf(a: ActivityInfo | null) {
  if (!a) return '';
  if (a.kind === 'story') return 'story';
  const pack = (a as { pack?: boolean }).pack ? /^([a-z]+)/.exec(a.id)?.[1] : undefined;
  return pack ?? 'missions';
}

const CROWDS = new Set(['pastimes', 'quadlife', 'racing']);
export const PARLOUR = new Set(['insidegym', 'insidenight', 'insideunion', 'nprompt']);

export const stagedFoe = (o: ActorOptions) => o.invulnerable === false && o.crime === false;

export function roleOf(o: ActorOptions, a: ActivityInfo | null, fixed: boolean, from = ''): Role {
  if (stagedFoe(o) || /thief|robber|suspect|prankster/i.test(o.name ?? '')) return 'foe';
  if (!a) return 'host';
  if (from === 'ncol2' && !o.name) return 'extra';
  if (a.kind === 'sparring') return /coach/i.test(o.name ?? '') ? 'host' : 'extra';
  if ((fixed && /race/.test(a.kind)) || /time_trial|parade/.test(a.kind)) return 'extra';
  if (fixed && from === 'missions' && a.kind === 'intro' && o.greet === false && o.anim === 'cheer') return 'extra';
  if (/\b(guest|fan|spectator|bystander|onlooker|crowd)s?\b/i.test(o.name ?? '')) return 'extra';
  return 'client';
}

export function bodyRole(from: string, a: ActivityInfo | null): Role {
  if (CROWDS.has(from)) return 'extra';
  if (from === 'insidegym') return 'ally';
  return a || from === 'encounters' ? 'client' : 'host';
}

export const standIn = (look: Appearance | undefined, hero?: boolean) => !!hero || look?.outfit === 'player';
