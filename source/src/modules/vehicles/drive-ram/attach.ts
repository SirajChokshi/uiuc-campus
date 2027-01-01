import type { Vehicle } from '../api.ts';
import type { DentBook, Dents } from '../dents.ts';
import { MOST, wornCost, wornDent } from '../durable/rules.ts';
import type { Car } from '../vehicle.ts';
import type { Blow } from '../wreck/api.ts';
import type { SavedDamage } from '../wreck/keep/saved.ts';
import type { Wreck } from '../wreck/state.ts';
import { replay, type Rams } from './index.ts';
import { rammed, savedRam } from './tag.ts';

interface Book { strike(v: Car, by: Car | undefined, force: number, x: number, z: number, y?: number): void; get(v: Car): Dents | null }
interface Saves { write(w: Wreck, spec: Car['spec']): SavedDamage; hidden(v: Vehicle): boolean; give(v: Car, s: SavedDamage): boolean }

export function attachRams(rams: Rams, book: DentBook, kept: object) {
  const B = book as unknown as Book, strike = B.strike, get = B.get;
  B.strike = (v, by, force, x, z, y = NaN) => {
    if (by && !v.spec.two && rams.pairs(v, by)) {
      const d = book.entry(v), cost = wornCost(v);
      if (rams.take(v, d, by, force, x, y, z, cost)) {
        wornDent(v);
        d.charged = cost === null ? null : Math.min(1, cost / MOST);
        return;
      }
    }
    strike.call(book, v, by, force, x, z, y);
  };
  B.get = (v) => { const d = get.call(book, v); if (d) return d; const m = book.peek(v); return m && rammed(m) ? m : null; };

  const K = kept as Saves, write = K.write, hidden = K.hidden, give = K.give;
  K.write = (w, spec) => {
    const s = write.call(kept, w, spec);
    if (w.own.ram) w.blows.forEach((b, i) => { if (s.blows[i]) s.blows[i].push(...savedRam(b)); });
    return s;
  };
  K.hidden = (v) => { if (hidden.call(kept, v)) return true; const d = book.peek(v); return !!d && rammed(d); };
  K.give = (v, s) => {
    if (!s.blows.some((b) => b[9])) return give.call(kept, v, s);
    const ok = give.call(kept, v, { ...s, blows: s.blows.filter((b) => !b[9]) });
    const w = book.peek(v)?.wreck;
    if (!ok || !w) return ok;
    const kx = v.spec.w / s.size[0], ky = v.spec.h / s.size[1], kz = v.spec.l / s.size[2];
    w.own.restoring = true;
    try {
      for (const [x, y, z, nx, nz, spread, amount, force, cost, ram] of s.blows) {
        if (!ram) continue;
        const b: Blow = { vehicle: v, x: x * kx, y: y * ky, z: z * kz, nx, nz, spread, amount, force, cost, time: rams.now - 600, at: { x: v.position.x, y: v.position.y + y, z: v.position.z } };
        replay(w, b, ram);
      }
      w.rev++;
    } finally { delete w.own.restoring; }
    return ok;
  };
}
