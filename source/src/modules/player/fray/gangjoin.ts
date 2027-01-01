import { peacefulStarts } from '../peaceful-start/start.ts';
import type { MeleeBody } from '../melee/api.ts';
import { clamp, type Move } from '../melee/rules.ts';
import type { Foe } from '../melee/foe.ts';
import type { Field, MakePart, Part } from './api.ts';

export const MOST = 4;
const HEALTH = [1, 1, 1, 0.95], HARM = [1, 0.95, 0.95, 0.95];
const QUICK = 6, SLOW = 16;
const TICK = 0.25;

export type Recruit = object;
export interface Muster {
  begin(): void;
  rally(who: Recruit): void;
  tick(age: number, room: number): number;
  halt(): void;
  shaken(who: Recruit): void;
  nerve(who: Recruit): number;
  yields(who: Recruit): void;
  quit(who: Recruit, run: boolean): void;
}

function musterOf(body: MeleeBody) {
  const b = body as MeleeBody & { a?: Recruit; sim?: { crowd?: { muster?: Muster } }; scripted?: boolean };
  const muster = b.sim?.crowd?.muster;
  return muster && b.a && b.scripted === false ? { muster, who: b.a } : null;
}

export function shock(fought: number, heavy: boolean, size: number) {
  return (0.42 - 0.06 * clamp(size - 2, 0, 2)) + 0.35 * clamp((SLOW - fought) / (SLOW - QUICK), 0, 1) + (heavy ? 0.3 : 0);
}

interface Member { f: Foe; who: Recruit; since: number; nerve: number; heavy: boolean; leave: number; run: boolean; rallied: boolean }

export class Morale {
  value = 0.7;
  size = 0;
  broken = false;
  since = 99;
  join(nerve: number, n: number) {
    if (n === 1) this.value = 0.55 + nerve * 0.3;
    else this.value = Math.min(1.1, this.value + nerve * 0.25 - 0.03);
    this.size = Math.max(this.size, n);
  }
  get low() { return this.size > 1 && this.value < 0.35; }
  lose(k: number) {
    this.value -= k;
    if (this.size > 1 && this.value <= 0) this.broken = true;
    return this.broken;
  }
  gain(k: number) { if (!this.broken) this.value = Math.min(1.1, this.value + k); }
}

class Gang implements Part {
  private X: Field;
  private muster: Muster | null = null;
  private side: Member[] = [];
  private m = new Morale();
  private age = 0; private wait = 0; private joinedN = 0;
  private fell: Member | null = null;
  constructor(X: Field) { this.X = X; }

  private of(f: Foe) { return this.side.find((s) => s.f === f); }
  private get mixed() { return this.X.foes.some((f) => f.scripted || f.body.officer); }

  profile: Part['profile'] = (w, p) => {
    if (!p || w.scripted || w.body.officer || !this.side.length || !musterOf(w.body)) return p;
    const i = Math.min(MOST - 1, Math.max(this.side.length, Math.min(this.joinedN, 2)));
    p.tier.health = Math.round(p.tier.health * HEALTH[i]);
    p.tier.damage *= HARM[i];
    return p;
  };

  joined(f: Foe) {
    if (!peacefulStarts() || f.scripted || f.timid || f.civilian || f.body.officer) return;
    const got = musterOf(f.body);
    if (!got) return;
    if (!this.side.length) { this.muster = got.muster; this.m = new Morale(); this.age = 0; this.wait = 0; this.joinedN = 0; got.muster.begin(); }
    const s: Member = { f, who: got.who, since: this.age, nerve: got.muster.nerve(got.who), heavy: false, leave: -1, run: false, rallied: false };
    this.side.push(s); this.joinedN++;
    if (this.m.broken) { this.rout(s, 0.3, true); return; }
    this.m.join(s.nerve, this.side.length);
  }

  struck(f: Foe, mv: Move, r: { outcome: string; damage: number }) {
    const s = this.of(f);
    if (!s || this.m.broken) return;
    s.heavy = mv.name === 'haymaker' || (!!mv.heavy && Math.max(r.damage, mv.damage) > f.maxHealth * 0.15);
    if (this.m.size < 2) return;
    const k = (r.damage / f.maxHealth) * 0.1 + (r.outcome === 'knockdown' ? 0.03 : 0);
    this.m.value = Math.max(Math.min(this.m.value, 0.05), this.m.value - k);
  }

  private rout(s: Member, wait: number, run: boolean) {
    s.leave = wait; s.run = run;
    s.f.passive = true; s.f.guarding = false;
    s.f.unsettle();
  }

  threw: Part['threw'] = (f, _m, went, again) => {
    if (!this.of(f)) return again;
    if (this.m.broken) return false;
    if (went === 'hit' && this.m.size > 1) this.m.gain(0.04);
    return again;
  };

  ended(f: Foe, why: string) {
    const s = this.of(f);
    if (!s) return;
    this.side.splice(this.side.indexOf(s), 1);
    const M = this.muster!;
    if (!this.side.length) { M.halt(); return; }
    if (why !== 'ko' || this.m.broken) return;
    this.m.since = 0;
    const k = shock(this.age - s.since, s.heavy, this.m.size);
    if (this.m.lose(k)) {
      M.halt();
      const order = this.side.slice().sort((a, b) => a.nerve - b.nerve);
      order.forEach((o, i) => this.rout(o, 0.5 + i * 0.45, o.nerve < 0.6 || k >= 0.95));
      return;
    }
    if (this.m.low) this.fell = this.side[0];
  }

  tick(dt: number) {
    if (!this.side.length) return;
    const M = this.muster!;
    if (!peacefulStarts()) { M.halt(); return; }
    this.age += dt; this.m.since += dt;
    if (this.m.broken) {
      for (const s of this.side.slice()) {
        s.leave -= dt;
        s.f.unsettle();
        if (s.leave > 0 && s.f.state !== 'approach') continue;
        if (!s.f.up || s.f.state === 'stagger' || s.f.state === 'strike') continue;
        M.yields(s.who);
        this.X.end(s.f, 'gave_up');
        M.quit(s.who, s.run);
      }
      return;
    }
    if ((this.wait -= dt) > 0) return;
    this.wait = TICK;
    if (this.fell) { if (this.side.includes(this.fell)) M.shaken(this.fell.who); this.fell = null; }
    if (this.mixed || this.X.inside || this.m.since < 99 || this.joinedN >= MOST + 1) { M.halt(); return; }
    for (const s of this.side) if (!s.rallied && this.age - s.since > 0.1) { s.rallied = true; M.rally(s.who); }
    M.tick(this.age, MOST - this.X.foes.length);
  }
}

export const gangJoin: MakePart = (field) => new Gang(field);
