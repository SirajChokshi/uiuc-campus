import type { Input } from '../../../core/input.ts';
import type { Router } from '../../../core/keys/router.ts';
import { ACT, type Act } from '../../../core/keys/scheme.ts';
import { peacefulDesk, peacefulWay } from '../peaceful-offers/hooks.ts';
import { addSlices, type Slice } from '../../../core/keys/wheel.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Hint } from '../missions/cards.ts';
import { actOf, answerable, isAnswer, ownerOf, settle, type Answer, type Asked } from './hints.ts';

export interface Loop {
  guided: boolean; going: boolean; boundLabel: string; boundPrio?: number;
  b: { run(): unknown; free(): boolean };
  d: { car(): { kind: string; speed: number } | null };
  show(): void;
}
export type Card = 'offer' | 'result';

export const SLOW = 4, FAST = 7;
const ARM = 0.4;

interface Way { slice(): { label: string; detail?: string } | null; run(): void }

export class Desk {
  private ctx: Ctx;
  private R: Router;
  private f: Loop;
  private cards: Record<Card, readonly Asked[]> = { offer: [], result: [] };
  private owner: Act | '' = '';
  private held = 0;
  private slow = true;
  private drop: () => void;

  constructor(ctx: Ctx, f: Loop) {
    this.ctx = ctx; this.R = ctx.input.controls!; this.f = f;
    desks.set(this.R, this);
    this.drop = addSlices((c, page) => (page === 'actions' && c !== 'game' ? this.slices() : []));
  }
  end() { this.drop(); desks.delete(this.R); }

  private slices(): Slice[] {
    if (!this.free()) return [];
    const out: Slice[] = [];
    for (const [a, w] of ways.get(this.R) ?? []) {
      const s = w.slice();
      if (s) out.push({ id: a, ...s, short: a === 'swap' ? 'Swap' : 'Talent', icon: a === 'swap' ? 'swap' : 'gem', color: '#f7bb45', order: a === 'swap' ? 5 : 6, run: () => { if (this.free()) w.run(); } });
    }
    return out;
  }

  private free() { const f = this.f; return !f.going && !f.b.run() && f.b.free(); }

  private other(): Act | '' {
    const o = this.R.offered;
    if (o && !isAnswer(o)) return o;
    return this.ctx.interactions?.active?.some((p) => p.action === 'unstick') ? 'unstick' : '';
  }

  private may() {
    const c = this.R.context;
    if (!answerable(c) || !this.free()) return false;
    if (c !== 'drive') return true;
    const v = Math.abs(this.f.d.car()?.speed ?? 0);
    this.slow = this.slow ? v < FAST : v < SLOW;
    return this.slow;
  }

  private judge() {
    const pad = !!this.ctx.input.usingPad, other = this.other();
    const asked = this.may() ? [...this.cards.result, ...this.cards.offer].map((h) => actOf(h.key, pad)) : [];
    const top = ownerOf(asked, other);
    if (top !== this.owner) { this.owner = top; this.held = 0; }
    if (isAnswer(top)) this.R.offer(top);
    return top;
  }

  show(which: Card, list: readonly Asked[] | undefined): Hint[] {
    this.cards[which] = list ?? [];
    const owner = this.judge();
    if (!list?.length) return [];
    return settle(list, { context: this.R.context, pad: !!this.ctx.input.usingPad, owner, taken: which === 'offer' && this.taken() });
  }

  private taken() {
    const I = this.ctx.interactions, car = this.f.d.car();
    if (I?.withheld) return true;
    if (car && (car.kind === 'bike' || car.kind === 'scooter') && Math.abs(car.speed) > 2.5) return true;
    const p = I?.active?.find((q) => q.action === 'interact');
    return !!p && !!this.f.boundLabel && p.label !== this.f.boundLabel && (this.f.boundPrio ?? -Infinity) <= (p.item?.priority ?? 0);
  }

  tick(dt: number) {
    if (isAnswer(this.judge())) this.held += dt;
  }

  answered(a: Answer) { return this.owner === a && this.held >= ARM && this.ctx.input.pressed(ACT[a]); }
}

peacefulDesk(Desk.prototype);
const desks = new WeakMap<Router, Desk>();
export const deskOf = (input: Input | undefined) => (input?.controls ? desks.get(input.controls) : undefined);

export const answered = (input: Input, a: Answer) => deskOf(input)?.answered(a) ?? false;
const ways = new WeakMap<Router, Map<Answer, Way>>();
export function offerWay(input: Input | undefined, a: Answer, w: Way) {
  const R = input?.controls;
  if (!R) return;
  let m = ways.get(R);
  if (!m) ways.set(R, (m = new Map()));
  m.set(a, peacefulWay(a, w));
}
