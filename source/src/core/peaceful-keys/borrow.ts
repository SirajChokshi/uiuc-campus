import { borrowed, borrowLabel, borrowing, type Borrowable } from '../peaceful-borrow/borrow.ts';
import { watchBorrowNear } from '../peaceful-events/borrow.ts';
import { watchBorrowPurse } from '../peaceful-theft/ledger.ts';

interface Offer { action?: string; at?: unknown; label: string | (() => string); rough?: unknown; theft?: unknown }
interface Ride extends Borrowable { owner: string; driver: string; name?: string; position: { x: number; z: number } }
interface Fleet { offered?: Ride | null; target?: Ride | null; current?: Ride | null; promptAt?: unknown; own?: { is?(v: Ride): boolean } | null; life?: { offered?: Ride | null; label?(v: Ride): string } }

const BOARD = /^(?:Drive|Ride|Flip over and drive)\b/;
const PASSENGER = /^(?:Ride (?:this )?Veo|Ride the bus|Drive your car)\b/;
const marked = new WeakSet<object>();

let fleet: () => Fleet | null | undefined = () => null, may: (v: Ride) => boolean = () => false;
let last: Ride | null = null;

let playing = () => false;
export const borrowPlaying = () => playing();
export function watchBorrow(f: () => Fleet | null | undefined, m: (v: Ride) => boolean, p: () => boolean = () => false) { fleet = f; may = m; last = null; playing = p; watchBorrowNear(borrowNear, p); watchBorrowPurse(borrowNear, borrowDriven); }

function offered() {
  const F = fleet();
  if (!F || F.current) return null;
  const v = F.offered ?? F.target ?? F.life?.offered ?? null;
  if (v) last = v;
  return v;
}

const ownLabel = (v: Ride, label: string) => BOARD.test(label) && (label === borrowLabel(v, v.name ?? '') || label === fleet()?.life?.label?.(v));

export function borrowOffer(label: string, action?: string): boolean | null {
  if (!borrowing() || action !== 'vehicle' || !BOARD.test(label) || PASSENGER.test(label)) return null;
  const v = offered();
  if (!v) return null;
  if (!may(v)) return false;
  return ownLabel(v, label) ? true : null;
}

export const borrowable = (v: Ride | null | undefined) => !!v && borrowing() && (borrowed(v) || may(v));

export function markBorrow(all: Iterable<Offer>) {
  const F = fleet();
  if (!borrowing() || !F?.promptAt) return;
  for (const i of all) {
    if (marked.has(i) || i.action !== 'vehicle' || i.at !== F.promptAt || !Object.isExtensible(i)) continue;
    const d = Object.getOwnPropertyDescriptor(i, 'rough');
    if (d?.configurable === false || d?.get) continue;
    marked.add(i);
    let rough = i.rough;
    const read = () => {
      const r = typeof rough === 'function' ? (rough as () => unknown)() : rough;
      const t = typeof i.theft === 'function' ? (i.theft as () => unknown)() : i.theft;
      if (r || t === true) return r;
      const v = offered();
      if (!v) return r;
      if (!may(v)) return 'theft';
      const label = String((typeof i.label === 'function' ? i.label() : i.label) ?? '');
      return ownLabel(v, label) ? false : r;
    };
    Object.defineProperty(i, 'rough', { configurable: true, enumerable: true, get: () => read, set: (r) => { rough = r; } });
  }
}

export function borrowRefused(i: Offer | undefined, label: string) {
  if (!borrowing() || !i || !marked.has(i) || !BOARD.test(label)) return false;
  const v = offered() ?? last;
  return !!v && v.driver !== 'player' && !may(v);
}

export function borrowNear() {
  if (!borrowing()) return false;
  const F = fleet();
  if (!F) return false;
  return F.current ? borrowed(F.current) : !!F.offered && may(F.offered) && !F.own?.is?.(F.offered);
}

export const borrowDriven = () => borrowed(fleet()?.current);
