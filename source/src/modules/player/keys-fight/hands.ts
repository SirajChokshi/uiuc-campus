import { fightsAllowed } from '../peaceful-fight/block.ts';
import type { Input } from '../../../core/input.ts';
import type { V3 } from '../../../core/physics.ts';
import { mayFight } from '../../../core/keys/peaceful-controls/index.ts';
import { ACT } from '../../../core/keys/scheme.ts';
import type { Offers } from '../brawl/lend.ts';
import { riderNear } from '../melee/riders.ts';
import { judge, type Buffer } from '../melee/rules.ts';

export const EARLY = 0.4;
const TOGETHER = 0.18;
const KEEP = 0.5;
const PATIENCE = 0.35;
const REACH = 5;

interface Foe { readonly position: V3; readonly dist: number; readonly up: boolean }
interface Threat { readonly incoming: number; readonly dist: number; readonly tier: { window: number } }

interface Side {
  readonly ctx: { readonly time: number; readonly input: Input };
  readonly me: V3;
  readonly list: readonly Foe[];
  readonly offers?: Offers;
  readonly buffer: Buffer<'attack' | 'heavy' | 'dodge'>;
  readonly guarding: boolean;
  readonly act: { k: string };
  readonly counter: number;
  readonly threat: Threat | null;
  dodged: number;
  jumpOwned: boolean;
  jump(): boolean;
}

export const inReach = (foes: readonly Foe[], me: V3) => foes.some((f) => f.up && f.dist <= REACH && Math.abs(f.position.y - me.y) < 1.5);

export const heavyAsked = (I: Input | undefined) => fightsAllowed() && !!I?.pressed?.(ACT.heavy) && !I.veto?.('attack', true);

function evading(f: Threat | null, since: number) {
  if (!f || since < 0) return false;
  const left = f.incoming;
  return left >= 0 && left <= PATIENCE && f.dist < 3.2 && !!judge(since + left, f.tier.window);
}

export class Hands {
  private age = -1;
  private held = 0;
  owed = false;

  ask(age: number) { this.age = age; }
  drop() { this.age = -1; this.held = 0; this.owed = false; }

  frame(S: Side, free: boolean, dt: number) {
    if (!mayFight()) { this.drop(); return; }
    if (!free) { if (this.age >= 0) this.age += dt; this.held = 0; return; }
    const { input: I, time: now } = S.ctx;
    if (this.age >= 0) {
      const late = this.age > EARLY;
      if (late && !I.held('jump')) this.age = -1;
      else if (late ? S.guarding : S.jump()) { if (late) S.jumpOwned = true; this.age = -1; }
      else this.age += dt;
    }
    const asked = this.owed || heavyAsked(I);
    this.owed = false;
    if (!asked && this.held <= 0) return;
    const since = now - S.dodged, waits = S.act.k === 'dodge' && S.counter <= 0 && evading(S.threat, since);
    if (asked) {
      if (!S.guarding && !inReach(S.list, S.me) && !riderNear(S.offers, S.me)) return;
      if (S.act.k === 'dodge' && since < TOGETHER && !waits) S.dodged = -9;
      this.held = KEEP;
    } else if (S.buffer.peek !== null || (this.held -= dt) <= 0 || (!S.guarding && !inReach(S.list, S.me) && !riderNear(S.offers, S.me))) { this.held = 0; return; }
    if (waits) { S.buffer.clear(); return; }
    S.buffer.put('heavy', this.held);
    this.held = 0;
  }
}

const hands = new WeakMap<object, Hands>();
export const handsOf = (input: object): Hands => { let h = hands.get(input); if (!h) hands.set(input, (h = new Hands())); return h; };

export const fightKeys = (melee: object, free: boolean, dt: number) => {
  const S = melee as Side;
  if (S.ctx.input) handsOf(S.ctx.input).frame(S, free, dt);
};
