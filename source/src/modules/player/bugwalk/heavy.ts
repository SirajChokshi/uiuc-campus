import type { MeleeBody, MeleeOutcome } from '../melee/api.ts';
import type { Buffer, Move } from '../melee/rules.ts';
import { minded } from '../brawl/profile.ts';
import type { Spar, Sparrer } from './spar.ts';

type Press = 'attack' | 'heavy' | 'dodge';
interface Blow { finisher: boolean; counter: boolean; bonus?: boolean; paid?: boolean }
type Result = { outcome: MeleeOutcome; damage: number };

export interface Target extends Sparrer {
  readonly body: MeleeBody; readonly timid: boolean;
  readonly incoming: number;
  readonly warning: number;
  readonly fights: boolean;
  readonly sparring: Spar | null;
  unsettle(): void;
}

const TOGETHER = 0.18;
const WISE = 5;
const broken = new WeakMap<object, number>();
const cracked = new WeakSet<object>();

export class Chord {
  private hitAt = -9; private upAt = -9;
  private saving = false;
  private thrown = false;
  private calm = true;
  together = false;

  press(now: number, guarding: boolean, held: boolean, swinging: boolean, idle: boolean): Press | null {
    this.calm = now - this.hitAt > 0.5;
    this.hitAt = now; this.together = false;
    if (!guarding || !held) return 'attack';
    if (swinging) return this.thrown ? null : 'attack';
    if (this.saving && !this.calm && now - this.upAt < TOGETHER) return null;
    this.together = now - this.upAt < TOGETHER;
    if (idle || !this.saving || this.together) return this.throw();
    return 'attack';
  }
  jump(now: number, buffer: Buffer<Press>, foe: Target | null, begun = false): Press {
    this.upAt = now; this.thrown = this.together = false;
    this.saving = !!foe && foe.incoming >= 0;
    return (buffer.peek === 'attack' || begun) && !this.saving && this.calm && now - this.hitAt < 0.1 ? this.throw() : 'dodge';
  }
  private throw(): Press { this.thrown = true; return 'heavy'; }
}

export function ripostes<G extends { riposte: boolean; broke: boolean }>(f: Target, g: G | null): G | null {
  if (!g || g.riposte || g.broke || !f.sparring) return g;
  f.sparring.lesser = true;
  return { ...g, riposte: true };
}

export function strike<O extends Blow>(f: Target, m: Move, o: O, now: number, hit: (m: Move, o: O) => Result): Result & { broke?: boolean } {
  if (m.name !== 'haymaker' || f.body.officer || f.timid || !f.fights || o.paid) return hit(m, o);
  if (f.sparring?.tired || minded(f.tier)) return hit(m, o);
  const last = broken.get(f) ?? -99, wise = now - last < WISE;
  const early = f.state === 'windup' && f.incoming > f.warning * 0.45;
  const open = f.state === 'circle' || f.state === 'stagger' || f.state === 'approach';
  if (!o.counter && cracked.has(f) && f.exposed > 0 && now - last < 1.5) f.exposed = 0;
  cracked.delete(f);
  if (o.counter || f.exposed > 0) {
    return hit(f.sparring ? m : { ...m, damage: m.damage * 1.15 }, o);
  }
  if (!wise && (early || (open && (f.guarding || f.cover > 0 || f.leeway < 1)))) {
    broken.set(f, now); cracked.add(f);
    f.unsettle(); f.leeway = 2; f.cover = 0;
    const r = hit({ ...m, damage: m.damage * 0.5, poise: 0 }, { ...o, finisher: false });
    if (r.outcome !== 'stagger') return r;
    if (f.sparring) f.sparring.open(f, 1.1, 0.4); else f.exposed = 1.0;
    f.leeway = 0;
    return { ...r, broke: true };
  }
  if (open && wise && (f.sparring || now - last < 2.5)) {
    f.leeway = 0; f.cover = 1;
    return hit(m, o);
  }
  if (f.state === 'windup') f.braced = true;
  const r = hit({ ...m, damage: m.damage * 0.7, poise: m.poise * 0.6 }, o);
  if (r.outcome === 'stagger') { f.leeway = 0; if (f.sparring) broken.set(f, now); }
  return r;
}
