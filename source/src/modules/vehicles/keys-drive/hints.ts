import { key, reach, type Named } from '../../../core/keys/prompt.ts';
import type { Act } from '../../../core/keys/scheme.ts';

interface Keys { controls?: unknown; usingPad?: boolean }

export const schemed = (i: Keys | null | undefined) => !!i?.controls;

export const driveKey = (n: Named) => key(n, 'drive');

export function strip(i: Keys, list: [Act, string][]) {
  return list.filter(([a]) => reach(a, 'drive', !!i.usingPad)).map(([a, what]) => `${driveKey(a)}: ${what}`).join(' · ');
}

export function firstDrive(i: Keys, v: { kind: string; name?: string; spec: { emergency?: boolean } }) {
  const cart = v.kind === 'hatchback' && /\bcart\b/i.test(v.name ?? '');
  const list: [Act, string][] = [['jump', 'handbrake'], ['sprint', 'boost'], ['horn', v.spec.emergency ? 'siren' : 'horn']];
  if (!cart) list.push(['radio', 'radio']);
  list.push(['lights', 'lights']);
  return strip(i, list);
}

export function firstRide(i: Keys, kind: string, p: { hop: number; motor: boolean }) {
  if (!p.hop) return strip(i, [['jump', 'skid'], ['sprint', 'boost'], ['horn', 'horn'], ['lights', 'lights']]);
  return strip(i, [['jump', 'hop'], ['sprint', p.motor ? 'boost' : 'sprint'], ['interact', 'skid'], ['horn', kind === 'bike' ? 'bell' : 'beep']]);
}

export const winded = () => `Out of breath. Ease off ${driveKey('sprint')} to recover.`;

export const wipedOut = () => `Wiped out! Hold ${driveKey('jump')} to get back on faster.`;

export function disabledText(wrecked: boolean, two: boolean) {
  if (wrecked) return `Vehicle wrecked. Press ${driveKey('vehicle')} to get ${two ? 'off' : 'out'}.`;
  if (two) return `Too deep to ride. Press ${driveKey('unstick')} to get back to shore.`;
  return `Engine flooded. Press ${driveKey('unstick')} to tow it out, or press ${driveKey('vehicle')} to get out.`;
}

export const flippedText = (rock: boolean) => `Press ${driveKey('unstick')} to flip the vehicle${rock ? ', or steer left and right to rock it over' : ''}`;
