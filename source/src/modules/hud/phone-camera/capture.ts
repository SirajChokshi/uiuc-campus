import type { App } from '../app.ts';
import { encodeCanvas, free, FULL } from '../phone-photos/library-encode.ts';
import { nextFrame, tapOf, type Around, type Patience } from './capture-hook.ts';
import { develop, grab, type Raw } from './capture-read.ts';
import type { Capture, MakeCapture, Shot } from './types.ts';

const LIVE: Patience = { ms: 5000, tries: 12 };
const STEPPED: Patience = { ms: 30000, tries: 4 };
const ENCODE_MS = 15000;

export interface Extras {
  around?: Around;
  aim?(): readonly [number, number] | undefined;
}
export interface FrameCapture extends Capture {
  take(s: Shot, x?: Extras): Promise<Blob | null>;
}

export const frameCapture = (hud: App): FrameCapture => {
  const { ctx } = hud, tap = tapOf(ctx);
  const stepped = ctx.config.capture || ctx.config.params.get('perf') === 'manual';
  return {
    async take(s: Shot, x: Extras = {}) {
      let c: HTMLCanvasElement | null = null, timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const raw = await nextFrame<Raw>(tap, () => grab(ctx, s, FULL.side, x.aim?.()), stepped ? STEPPED : LIVE, x.around);
        if (!raw) { console.warn('[phone] no frame to photograph'); return null; }
        c = develop(raw, s);
        const done = encodeCanvas(c);
        const late = new Promise<null>((ok) => { timer = setTimeout(() => ok(null), ENCODE_MS); });
        const pic = await Promise.race([done, late]);
        if (!pic) { const held = c; c = null; done.catch(() => {}).finally(() => free(held)); return null; }
        return pic.full;
      } catch (e) { console.warn('[phone] photo not taken', e); return null; }
      finally { clearTimeout(timer); if (c) free(c); }
    },
  };
};
export const makeCapture: MakeCapture = frameCapture;
