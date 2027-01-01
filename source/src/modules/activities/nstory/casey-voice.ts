import * as ride from '../missions/gigs/welcome.ts';
import * as L from './firstday-lines.ts';

type Line = [string, string];

export function theoFor(text: string, where: string, what: string): Line | null {
  if (text === L.CALL) return null;
  if (text === L.THEO_MAP) return ['Theo', L.THEO_MAP];
  if (text === ride.findWay(where) || text === L.findWay(where, true) || text === L.findWay(where, false)) return ['Theo', L.theoWay(where)];
  if (text === ride.takeRide(true) || text === ride.takeRide(false) || text === ride.takeRideBlind(what, where) || text === L.takeRideBlind(what, where)) return ['Theo', L.theoRide(what)];
  if (text === L.LAST) return ['Theo', L.THEO_LAST_JUNIE];
  if (text === ride.LAST) return ['Theo', L.THEO_LAST];
  if (/^Go! /.test(text) || /^Smooth! /.test(text)) return ['Theo', text];
  return null;
}

export const theoMidway = (text: string) => (text === ride.MIDWAY[1] || text === L.MIDWAY ? L.THEO_MIDWAY : text);

export function theoMapNote(note: Element | null) {
  const who = note?.querySelector('b');
  if (!note || who?.textContent !== 'Casey') return;
  who.textContent = 'Theo';
  for (const n of Array.from(note.childNodes)) if (n !== who && n.textContent) n.textContent = L.theoNote(n.textContent);
}
