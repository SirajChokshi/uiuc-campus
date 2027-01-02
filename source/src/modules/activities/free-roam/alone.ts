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
  private swept = false;

  constructor(flow: Loose, d: Loose, b: Loose, settle: () => void) {
    this.flow = flow; this.d = d; this.b = b; this.settle = settle;
    setRules({ busy: () => this.busy(), me: () => xz(d.ctx.services?.player?.position) ?? xz(d.here?.()) ?? [0, 0] });
    d.ctx.events?.on?.('activity:end', () => this.sweep());
  }

  busy() { return !!this.b.run?.(); }

  sweep(all = true) {
    if (this.busy()) return;
    clearFlow(this.flow, all);
    settleCast();
    this.settle();
    if (!all) return;
    const S = this.d.ctx.services ?? {};
    settleWorld(S.questWorld);
    for (const a of actorsOf(S)) { guardOne(a); stopActor(a); }
  }

  tick(dt: number) {
    if (this.busy()) { this.scan = 0; this.swept = false; return; }
    const all = (this.scan -= dt) <= 0;
    if (all) this.scan = 0.25;
    this.sweep(all);
    this.swept = true;
  }

  before() {
    if (this.busy()) { this.swept = false; return; }
    if (!this.swept) this.sweep(false);
  }

  carried() {
    this.sweep(false);
    this.swept = !this.busy();
  }
}

export const aloneOf = (flow: object) => guarded.get(flow);

export function keepAlone(flow: Loose, d: Loose, b: Loose, settle: () => void): Alone {
  const old = guarded.get(flow);
  if (old) return old;
  const alone = new Alone(flow, d, b, settle);
  guarded.set(flow, alone);
  wrap(flow, 'update', (f) => function (this: Loose, ...a: Loose[]) {
    safely(() => alone.before());
    const out = f().apply(this, a);
    safely(() => alone.tick(a[0] ?? 0));
    return out;
  });
  for (const k of ['carry', 'ended']) wrap(flow, k, (f) => function (this: Loose, ...a: Loose[]) {
    const out = f().apply(this, a);
    safely(() => (k === 'ended' ? alone.sweep(true) : alone.carried()));
    return out;
  });
  wrap(flow, 'launched', (f) => function (this: Loose, ...a: Loose[]) {
    safely(() => alone.sweep());
    return f().apply(this, a);
  });
  return alone;
}
