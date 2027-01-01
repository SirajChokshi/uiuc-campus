import { borrowed, mayBorrow, type Borrowable } from '../peaceful-borrow/borrow.ts';
import { borrowBlame } from '../peaceful-theft/borrow.ts';

interface Told { vehicle?: unknown; activity?: unknown; offence?: { vehicle?: unknown; activity?: unknown }; text?: string; kind?: string; cause?: string }

let near: () => boolean = () => false, playing: () => boolean = () => false;
export const watchBorrowNear = (f: () => boolean, p: () => boolean) => { near = f; playing = p; };

const ride = (v: unknown) => !!v && typeof v === 'object' && (borrowed(v) || mayBorrow(v as Borrowable));

export function borrowEvent(name: string, told: object): boolean {
  const e = told as Told;
  switch (name) {
    case 'vehicle:locked': return ride(e.vehicle) && (e.vehicle as Borrowable).owner !== 'activities';
    case 'vehicle:glass-shatter': return e.cause !== 'crash' && ride(e.vehicle);
    case 'real:offence': return !e.activity && borrowed(e.vehicle as object | undefined);
    case 'real:verdict': return !!e.offence && !e.offence.activity && borrowed(e.offence.vehicle as object | undefined);
    case 'ped:say': return !playing() && borrowBlame(e.text, near());
    default: return false;
  }
}
