import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Reuse, type Folded } from './inreuse.ts';

const handoff = Object.values(import.meta.glob<{ handoffWGSL?: Folded['wgsl']; MATTE?: number }>('./inroom-handoff.ts', { eager: true }))[0];
const room = Object.values(import.meta.glob<{ inroom?: { on: { gloss?: boolean } } }>('./inroom.ts', { eager: true }))[0]?.inroom;

const pits = Object.values(import.meta.glob<{ pitsWGSL?: (names: string[], gbuf: boolean) => string }>('./doorgen-pits.ts', { eager: true }))[0]?.pitsWGSL;

let ctx: Ctx | null = null, asked = false, every = 0;

function join() {
  const I = (globalThis as Any).__inlight;
  if (asked || !I || !ctx) return;
  asked = true;
  const folded = handoff?.handoffWGSL ? { wgsl: handoff.handoffWGSL, matte: () => (room?.on.gloss ? handoff.MATTE ?? 0.7 : 0.5) } : null;
  void Reuse.attach(ctx, I, folded, pits).then((R) => {
    if (!R) return;
    if (ctx?.config.params.get('inreuse.spread') === '0') R.spread = false;
    if (ctx?.config.params.get('inreuse.exit') === '0') R.easing = false;
    if (every) { R.every = R.rest = R.tune.every = every; }
    cut.notes.inreuse = R.stats;
    (globalThis as Any).__inreuse = R;
  });
}

export const lane: Lane = {
  start(c) {
    const q = c.config.params.get('inreuse');
    if (q === 'off' || q === '0' || q === '1' || (c.config.capture && q === null)) return;
    every = Math.min(8, Math.max(0, Number(q) || 0));
    ctx = c;
    join();
  },
  lateUpdate() { if (!asked) join(); },
};
