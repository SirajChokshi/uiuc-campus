import { cut, type Any, type Lane } from './api.ts';
import { Setback } from './shellfix.ts';

const G = globalThis as Any;
let B: Setback | null = null, off = false;

export const lane: Lane = {
  open(ctx) { off = ctx.config.params.get('shellfix') === 'off'; },
  lateUpdate() {
    const I = G.__inlight, app = (cut.engine as Any)?.app;
    if (B || !I?.dev || typeof I.late !== 'function' || !app?.carve?.porch) return;
    B = G.__shellfix = new Setback(I.dev);
    B.on = !off;
    cut.notes.shellfix = B.stats;
    void B.prepare();
    B.join(I, () => app.carve.porch.shield ?? null);
  },
};
