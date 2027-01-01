import type { CharactersService } from '../../characters/api.ts';
import { looksOf } from './retired.ts';

const seats = new WeakMap<object, { kind: string }>();
const done = new WeakSet<CharactersService>();

function seatOf(v: object): object {
  const kind = (v as { kind?: string } | null)?.kind;
  if (typeof kind !== 'string' || looksOf(kind) === kind) return v;
  let seat = seats.get(v);
  if (!seat) seats.set(v, (seat = { kind: looksOf(kind) }));
  return seat;
}

export function plainDrivers(C: CharactersService | undefined) {
  if (!C || done.has(C)) return;
  done.add(C);
  const { driver, setDriver } = C;
  if (driver) C.driver = (v, usual) => driver.call(C, seatOf(v), usual);
  if (setDriver) C.setDriver = (v, who) => setDriver.call(C, seatOf(v), who);
}
