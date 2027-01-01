import { allows } from '../../../core/peaceful.ts';

export const rageAllowed = () => allows('fight');
export const callsAllowed = () => allows('police');

interface Stage { confront?(a: never): unknown; cue?(k: never, a: never): void; flash?(a: never, on: boolean | null): void }
interface Life {
  mayRage: boolean; fury?: { stage: Stage | null };
  startRage(...a: never[]): boolean;
  chase(...a: never[]): void;
  endRage(...a: never[]): void;
}

const QUIET: Stage = { confront: () => null, cue: () => {}, flash: () => {} };
const calmed = new WeakSet<object>();

export function keepCalm(life: object) {
  if (calmed.has(life)) return;
  calmed.add(life);
  const l = life as Life;
  let may = l.mayRage;
  Object.defineProperty(l, 'mayRage', { configurable: true, enumerable: true, get: () => may && rageAllowed(), set: (v: boolean) => { may = v; } });
  const start = l.startRage.bind(l), chase = l.chase.bind(l);
  l.startRage = (...a) => rageAllowed() && start(...a);
  l.chase = (...a) => { if (rageAllowed()) chase(...a); else l.endRage(...a); };
  const fury = l.fury;
  if (!fury) return;
  let stage = fury.stage;
  Object.defineProperty(fury, 'stage', { configurable: true, enumerable: true, get: () => (stage && !rageAllowed() ? QUIET : stage), set: (v: Stage | null) => { stage = v; } });
}

interface Drivers { confront(...a: never[]): Generator<unknown>; resign(...a: never[]): Generator<unknown>; report(...a: never[]): Generator<unknown> }

export function calmDrivers(people: object) {
  const d = people as Drivers, confront = d.confront.bind(d), resign = d.resign.bind(d), report = d.report.bind(d);
  d.confront = (...a) => (rageAllowed() ? confront(...a) : resign(...a));
  d.report = (...a) => (callsAllowed() ? report(...a) : (function* () {})());
}
