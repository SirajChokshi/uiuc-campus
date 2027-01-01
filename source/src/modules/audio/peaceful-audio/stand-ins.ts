import type { SoundDef } from '../catalog.ts';
import { SOUNDS, normName, resolve } from '../library.ts';
import { friendlyNow, policeNear, rescueNear, type Friendly } from './friendly.ts';

const PLAY: Record<string, string> = {
  hit: 'impact_soft', punch: 'impact_soft', punch_heavy: 'impact_soft', kick: 'ball_kick', block: 'ball_bounce',
  hurt: 'impact_soft', grunt: 'gasp', grunt_effort: 'gasp', grunt_heavy: 'gasp', scream: 'ooh', stumble_steps: 'scuff_soft',
  police_radio: 'radio_tune', radio_static: 'radio_tune', dispatch: 'notify', wanted_clear: 'checkpoint',
};
const SPORTS: Record<string, string> = { hit: 'ball_bounce', punch: 'ball_bounce' };
const RESCUE: Record<string, string> = {
  kick: 'impact_wood', hurt: 'gasp', siren: 'siren_hilo', siren_yelp: 'siren_hilo', siren_phaser: 'siren_hilo',
  siren_chirp: 'horn_double', siren_blip: 'horn',
};
const SIRENS = /^siren(_yelp|_phaser)?$/;

const base = (n: string) => resolve(n)?.name ?? normName(n).replace(/^(sfx|snd|sound|audio|ui)_/, '');

export function standInFor(name: string, f: Friendly): string | null {
  const n = base(name);
  if (f === 'rescue' && Object.hasOwn(RESCUE, n)) return RESCUE[n];
  if (f === 'sport' && Object.hasOwn(SPORTS, n)) return SPORTS[n];
  if (Object.hasOwn(PLAY, n)) return PLAY[n];
  if (/^(melee_)/.test(n)) return f === 'sport' ? 'ball_bounce' : 'impact_soft';
  if (/(^|_)dispatch/.test(n)) return 'notify';
  return null;
}

export function standIn(name: string, at?: { x: number; z: number } | null): SoundDef | null {
  const siren = SIRENS.test(base(name));
  if (siren && policeNear(at)) return null;
  const f = friendlyNow(), n = f ? standInFor(name, f) : null;
  const s = n ?? (siren && rescueNear(at) ? 'siren_hilo' : null);
  return (s && SOUNDS.get(s)) || null;
}
