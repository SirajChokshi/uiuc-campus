import { actorsOf, guardOne, stopActor } from './actors.ts';
import { settleCast, settleWorld } from './cast.ts';
import { safely, setRules, wrap, xz, type Loose } from './follow-rules.ts';
import { clearFlow } from './leftovers.ts';

const guarded = new WeakMap<object, Alone>();

export class Alone {
  private flow: Loose;
  private d: Loose;
  private b: Loose;
  private settle: () => void;
  private scan = 0;

  constructor(flow: Loose, d: Loose, b: Loose, settle: () => void) {
    this.flow = flow; this.d = d; this.b = b; this.settle = settle;
    setRules({ busy: () => this.busy(), me: () => xz(d.ctx.services?.player?.position) ?? xz(d.here?.()) ?? [0, 0] });
    d.ctx.events?.on?.('activity:end', () => this.sweep());
  }

  busy() { return !!this.b.run?.(); }

  sweep(all = true) {
    if (this.busy()) return;
    clearFlow(this.flow);
    settleCast();
    this.settle();
    if (!all) return;
    const S = this.d.ctx.services ?? {};
    settleWorld(S.questWorld);
    for (const a of actorsOf(S)) { guardOne(a); stopActor(a); }
  }

  tick(dt: number) {
    if (this.busy()) { this.scan = 0; return; }
    const all = (this.scan -= dt) <= 0;
    if (all) this.scan = 0.25;
    this.sweep(all);
  }
}

export const aloneOf = (flow: object) => guarded.get(flow);

export function keepAlone(flow: Loose, d: Loose, b: Loose, settle: () => void): Alone {
  const old = guarded.get(flow);
  if (old) return old;
  const alone = new Alone(flow, d, b, settle);
  guarded.set(flow, alone);
  wrap(flow, 'update', (f) => function (this: Loose, ...a: Loose[]) {
    safely(() => alone.sweep(false));
    const out = f().apply(this, a);
    safely(() => alone.tick(a[0] ?? 0));
    return out;
  });
  for (const k of ['carry', 'ended']) wrap(flow, k, (f) => function (this: Loose, ...a: Loose[]) {
    const out = f().apply(this, a);
    safely(() => alone.sweep(k === 'ended'));
    return out;
  });
  wrap(flow, 'launched', (f) => function (this: Loose, ...a: Loose[]) {
    safely(() => alone.sweep());
    return f().apply(this, a);
  });
  return alone;
}
