import { allows } from '../../../core/peaceful.ts';
import { calmAccusers } from '../../activities/casey-hostile/accuse.ts';

type Any = (...a: any[]) => any;
type Bag = Record<string, any>;

export const temperRefused = { rage: 0, confront: 0 };
const rageAllowed = () => allows('fight');
const noRage = () => { if (rageAllowed()) return false; temperRefused.rage++; return true; };
const noConfront = () => { if (rageAllowed()) return false; temperRefused.confront++; return true; };
const quiet = function* () {};

function hold(o: Bag, k: string, read: (v: any) => any) {
  const was = Object.getOwnPropertyDescriptor(o, k);
  if (!was || !('value' in was)) return;
  let v = was.value;
  Object.defineProperty(o, k, { configurable: true, enumerable: true, get: () => read(v), set: (n) => { v = n; } });
}

export function calmTemper(life: object) {
  const l = life as Bag, { startRage, canRage, chase, update } = l;
  l.startRage = function (this: Bag, ...a: unknown[]) { return !noRage() && startRage.apply(this, a); };
  l.canRage = function (this: Bag, ...a: unknown[]) { return rageAllowed() && canRage.apply(this, a); };
  l.chase = function (this: Bag, ...a: unknown[]) { if (rageAllowed()) chase.apply(this, a); else this.endRage(...a); };
  l.update = function (this: Bag, ...a: unknown[]) {
    hold(this, 'mayRage', (v) => v && rageAllowed());
    if (this.fury) hold(this.fury, 'stage', (v) => (rageAllowed() ? v : null));
    if (!rageAllowed() && this.rager?.mood) this.endRage(this.rager, this.rager.mood);
    return update.apply(this, a);
  };
}

const known = new Set(['jacked', 'abandon', 'alight']);

export function calmOwners(owners: object) {
  const o = owners as Bag, { confront, spawn, report } = o;
  let inside = 0;
  for (const k of known) {
    const f: Any = o[k];
    o[k] = function (this: Bag, ...a: unknown[]) { inside++; try { return f.apply(this, a); } finally { inside--; } };
  }
  o.spawn = function (this: Bag, ...a: unknown[]) { if (!inside && noConfront()) return; return spawn.apply(this, a); };
  o.confront = function (this: Bag, ...a: unknown[]) { return noConfront() ? this.resign(...a) : confront.apply(this, a); };
  o.report = function (this: Bag, ...a: unknown[]) { return allows('police') ? report.apply(this, a) : quiet(); };
  calmAccusers(o);
}
