import { over } from '../peaceful-missions/over.ts';
import { hushed } from './arrival.ts';

interface Manager { host: { ctx: object }; live: unknown; forced?: string; roaming(): boolean }
const held = new WeakSet<object>();

export function holdEncounters(proto: object) {
  if (held.has(proto)) return;
  held.add(proto);
  over<Manager['roaming']>(proto, 'roaming', (f) => function (this: Manager) {
    if (!this.live && !this.forced && hushed(this.host?.ctx)) return false;
    return f()!.call(this);
  });
}
