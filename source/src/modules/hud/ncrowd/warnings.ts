import type { Callout } from '../nhome/pursuit.ts';

const KNOWN: Record<string, [string, string, number]> = {
  'Roadblock! Find the gap': ['Roadblock!', 'Find the gap', 0],
  'Chicane ahead! Slow down': ['Chicane ahead!', 'Slow down', 0],
  'Stop strip ahead! Avoid it': ['Stop strip ahead!', 'Avoid it', 0],
  'Cruiser cutting in! Go round it': ['Cruiser cutting in!', 'Go round it', 2],
};

export const lasting = (warn: string | undefined) => (warn && /^Flat tyres \d+s$/.test(warn) ? warn : null);

export function warning(warn: string): Callout | null {
  const k = KNOWN[warn];
  if (k) return { id: warn, title: k[0], hint: k[1], key: null, side: k[2], tone: 'danger', fuse: null };
  const grab = /^Grab coming! Steer (left|right) or (hop|brake)$/.exec(warn);
  if (!grab) return null;
  return { id: warn, title: 'Grab coming!', hint: `Steer ${grab[1]} or ${grab[2]}`, key: grab[2] === 'hop' ? 'jump' : null, side: grab[1] === 'right' ? 1 : -1, tone: 'danger', fuse: null };
}
