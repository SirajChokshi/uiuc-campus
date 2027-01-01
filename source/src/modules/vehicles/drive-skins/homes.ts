


type Any = any;
type Pixels = { width: number; height: number };

export interface Lodger { source: { data: Any }; textures: unknown[]; level: Any; size: Pixels }
export interface Room {
  images: Any[]; state: 'ready' | 'away' | 'sent' | 'gone'; wanted: number; waking: boolean; late: boolean; retry: number; woke: number;
  homes?: Room[];
  users?: number;
}
export interface Keeper {
  now: number;
  rests: boolean;
  idle: Set<Any>;
  away(by: number): void;
  early: { offer(l: Any, now: number): void; forget(l: Any): void } | null;
}

const fresh = (now: number): Room => ({ images: [], state: 'ready', wanted: now, waking: false, late: false, retry: -Infinity, woke: 0 });

export function lodge(k: Keeper, i: Lodger, l: Room, spare: Pixels): boolean | 'kept' {
  let h: Room = i.level, kept = false;
  const { now } = k;
  const fill = () => { i.source.data = spare; kept = true; h.state = 'ready'; };
  if (h.users === undefined) {
    if (h.state === 'gone' || i.textures.length !== 1) return false;
    const o = h;
    h = { ...fresh(now), images: [i], state: o.state, users: 1 };
    o.images = o.images.filter((x) => x !== i);
    (o.homes ??= []).push(h);
    i.level = h;
    if (o.state === 'away') fill();
    else if (o.state === 'ready' && i.source.data === i.size) {
      k.early?.forget({ images: [i] });
      h.state = 'sent';
    }
    if (h.state === 'ready' && k.rests) k.idle.add(h);
  } else if (h.state === 'away') {
    fill(); k.away(-1); k.idle.add(h);
  }
  h.users!++;
  h.wanted = now;
  if (h.state === 'ready') k.early?.offer(h, now);
  (l.homes ??= []).push(h);
  return kept ? 'kept' : true;
}
