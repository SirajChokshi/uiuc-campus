import { watchLock } from '../../../core/seamless/lock.ts';
import type { Ctx } from '../../../core/types.ts';
import { over } from '../peaceful-missions/over.ts';

interface Keys {
  deaf: (() => boolean) | null;
  means(id: string | number): string;
  fire(a: 'pause'): void;
  down(key: string, otherwise: string): string[];
}
interface Pad { buttons: { pressed: boolean }[] }
interface Kept { on: boolean; want: boolean; fired: boolean; pad: Set<number>; busy?: () => boolean }
const kept = new WeakMap<object, Kept>();

const keysOf = (ctx: Ctx) => (ctx.input as unknown as { controls?: Keys | null } | undefined)?.controls;

function keep(ctx: Ctx, R: Keys): Kept {
  const old = kept.get(R);
  if (old) return old;
  const k: Kept = { on: false, want: false, fired: false, pad: new Set() };
  kept.set(R, k);
  over<Keys['down']>(R, 'down', (f) => (key, otherwise) => {
    if (k.on && R.deaf?.() && R.means(key) === 'pause') k.want = true;
    return f()!.call(R, key, otherwise);
  });
  const I = ctx.input as unknown as { pollPad?: () => void; padFilter?: ((p: Pad) => Pad) | null };
  if (typeof I.pollPad === 'function') over<() => void>(I, 'pollPad', (f) => () => {
    if (!k.on || !R.deaf?.()) { f()!.call(I); return; }
    const filter = I.padFilter, now = new Set<number>();
    I.padFilter = (p) => {
      const q = filter ? filter(p) : p;
      q.buttons.forEach((b, i) => { if (b?.pressed && R.means(i) === 'pause') now.add(i); });
      return q;
    };
    try { f()!.call(I); } finally { I.padFilter = filter; }
    for (const i of now) if (!k.pad.has(i)) k.want = true;
    k.pad = now;
  });
  watchLock(ctx, (on) => {
    if (on) {
      if (k.fired && !ctx.state?.paused && !ctx.input.blocked) { k.want = true; k.on = true; }
      k.fired = false;
      return;
    }
    if (!k.on || k.busy?.()) return;
    settle(ctx, R, k);
  });
  return k;
}

function settle(ctx: Ctx, R: Keys, k: Kept) {
  const want = k.want;
  k.on = k.want = false;
  if (!want || ctx.input.blocked || ctx.state?.paused) return;
  R.fire('pause');
  k.fired = true;
}

export function keepPause(ctx: Ctx, busy?: () => boolean) {
  const I = ctx.input as unknown as { keyPressed?(c: string): boolean; pad?: Pad | null } | undefined;
  const R = keysOf(ctx);
  if (!I || !R) return () => {};
  const k = keep(ctx, R);
  if (busy) k.busy = busy;
  if (!k.on) {
    k.want = !ctx.input.blocked && !!I.keyPressed?.('Escape');
    k.pad = new Set();
    I.pad?.buttons.forEach((b, i) => { if (b?.pressed && R.means(i) === 'pause') k.pad.add(i); });
  }
  k.on = true; k.fired = false;
  return () => { if (k.on && !k.busy?.() && !R.deaf?.()) settle(ctx, R, k); };
}

export function tendPause(ctx: Ctx) {
  const R = keysOf(ctx), k = R && kept.get(R);
  if (!R || !k) return;
  k.fired = false;
  if (!k.on || !k.busy || k.busy() || R.deaf?.()) return;
  k.busy = undefined;
  settle(ctx, R, k);
}
