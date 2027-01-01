import { sliceName } from '../../../core/keys/keys-text/phrase.ts';
import { controlName, fill, key, now, pressKey, reachNow, type Named } from '../../../core/keys/prompt.ts';

interface Tip { act?: Named; title: string; text: string; pad?: string }

const TIPS: Tip[] = [
  { act: 'map', title: 'Find your way', text: 'Open the map to search for any building or shop, set a waypoint or travel there.' },
  { act: 'phone', title: 'Earn some cash', text: 'Your phone lists deliveries, races, tours and photo hunts around campus.' },
  { title: 'Look around', text: 'Click the view to capture the mouse. Explore campus to find its stories.', pad: 'Use the right stick to look around. Explore campus to find its stories.' },
  { act: 'interact', title: 'Ride the bus', text: `Walk up to an MTD stop for arrivals, then board with ${key('vehicle', 'foot')}. The ride is free.` },
  { act: 'wheel', title: 'More at hand', text: `${pressKey('wheel', 'foot')} to open the action wheel for your garage, a slower walk and more.` },
  { act: 'skateboard', title: 'Skate across campus', text: `${pressKey('skateboard', 'foot')} to hop on your skateboard and ${pressKey('vehicle', 'skate')} to get off.` },
  { title: 'Head home', text: 'The Homes tab on your phone takes you back to rest and change clothes.' },
  { act: 'unstick', title: 'Stuck?', text: '' },
];

function stuck(pad: boolean) {
  const r = reachNow('unstick', 'foot', pad, '');
  if (!r) return 'When you are stuck, the game offers a way out.';
  return r.how === 'wheel' ? `Hold ${r.name} and choose ${sliceName('unstick', 'foot')} on the action wheel to get clear.` : `Press ${r.name} on foot or in a car to get clear.`;
}

function padIn() {
  if (now.live) return now.pad;
  try { return [...(navigator.getGamepads?.() ?? [])].some((p) => p?.connected && p.mapping === 'standard'); } catch { return false; }
}

export function bootTip(n: number, pad = padIn()): [string, string, string] {
  const t = TIPS[((n % TIPS.length) + TIPS.length) % TIPS.length];
  const cap = !t.act ? '' : t.act === 'unstick' ? reachNow('unstick', 'foot', pad, '')?.name ?? '' : controlName(t.act, 'foot', pad);
  const body = t.act === 'unstick' ? stuck(pad) : fill((pad && t.pad) || t.text, 'foot', pad);
  return [cap, t.title, body];
}
