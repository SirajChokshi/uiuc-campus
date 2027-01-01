import type { Model } from '../authored.ts';
import { likeness, sameShade } from '../kit/cast.ts';
import type { KitLook } from '../kit/format.ts';

interface Worn { model: Model | null; kit?: KitLook }
interface Mate { key: string; form: () => Worn; spot: () => { x: number; z: number; on: boolean } | null; live: () => boolean }

const NEAR = 20;
const LATELY = 6;

export class Crew {
  private worn = new Map<number, Mate>();
  private drivers: { key: string; form: Worn }[] = [];

  join(slot: number, key: string, form: () => Worn, spot: Mate['spot'], live: () => boolean) { this.worn.set(slot, { key, form, spot, live }); }
  drop(slot: number) { this.worn.delete(slot); }
  drove(key: string, form: Worn) {
    this.drivers = this.drivers.filter((d) => d.key !== key);
    this.drivers.push({ key, form });
    if (this.drivers.length > LATELY * 2) this.drivers.shift();
  }

  near(key: string, x: number, z: number) {
    const out: [Worn, number][] = [];
    for (const [slot, m] of this.worn) {
      if (!m.live()) { this.worn.delete(slot); continue; }
      const s = m.key !== key && m.spot();
      if (!s || !s.on) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < NEAR) out.push([m.form(), 1.2 - d / NEAR]);
    }
    return out;
  }
  lately(key: string) {
    const l = this.drivers.filter((d) => d.key !== key).slice(-LATELY);
    return l.map((d, i): [Worn, number] => [d.form, 0.4 + (0.8 * (i + 1)) / l.length]);
  }
}

export const twinned = (m: Model, near: [Worn, number][], least = 0) => !m.kit && near.some(([o, w]) => o.model === m && w >= least);

export function rarest<T extends Model>(list: readonly T[], first: T, near: [Worn, number][]): T {
  let best = first, low = Infinity;
  for (const m of [first, ...list]) {
    let n = 0;
    for (const [o, w] of near) if (o.model === m) n += w;
    if (n < low - 1e-6) { low = n; best = m; }
  }
  return best;
}

export function unlike(m: Model, first: KitLook, near: [Worn, number][], draw: (variant: number) => KitLook) {
  const others = near.filter(([o]) => o.kit);
  if (!others.length) return first;
  const cost = (k: KitLook) => {
    let t = 0;
    for (const [o, w] of others) {
      const l = likeness(k, o.kit!), face = o.model === m && o.kit!.parts.head === k.parts.head && o.kit!.parts.hair === k.parts.hair ? 0.3 : 0;
      t += w * (l * l + 0.3 * sameShade(k, o.kit!) + face);
    }
    return t;
  };
  let best = first, low = cost(first);
  for (let v = 1; v < 6 && low > 0.1; v++) {
    const k = draw(v), c = cost(k) + 0.02;
    if (c < low) { low = c; best = k; }
  }
  return best;
}
