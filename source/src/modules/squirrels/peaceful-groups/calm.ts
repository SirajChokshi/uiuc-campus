import { allows } from '../../../core/peaceful.ts';
import { Flock } from '../../nature/birds/flock.ts';

let swinging = false, hushed = false;
const kept = new WeakSet<object>();

export const maySwat = () => allows('fight') && allows('harm');
export const mayStartle = () => !swinging || maySwat();

export function calmAnimals(events: { emit(name: never, payload: never): void }) {
  if (maySwat() || kept.has(events)) return;
  kept.add(events);
  const emit = events.emit.bind(events);
  events.emit = (name, payload) => {
    const was = swinging;
    swinging = (name as string) === 'player:attack';
    try { emit(name, payload); } finally { swinging = was; }
  };
  if (hushed) return;
  hushed = true;
  const startle = Flock.prototype.startle;
  Flock.prototype.startle = function (x, z, r) { if (mayStartle()) startle.call(this, x, z, r); };
}

