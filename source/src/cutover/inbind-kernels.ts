import type { Any } from './api.ts';
import { sideTurn } from '../core/seamless/ldqtside-hold.ts';



const EASE = 2, LEAST = 50;
const PATIENCE = 4000, YIELD = 1500;

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const within = (p: Promise<unknown>, ms: number) => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p.catch(() => {}), new Promise<void>((ok) => { t = setTimeout(ok, ms); })]).finally(() => clearTimeout(t));
};

export class Kernels {
  readonly stats = { kernels: 0, kernelMs: 0 };
  private todo: (() => Promise<void>)[] = [];
  private begun = false;
  private rushed = false;
  private calm: () => boolean;

  constructor(calm: () => boolean = () => true) { this.calm = calm; }

  begin(M: Any = (globalThis as Any).__inmask): boolean {
    if (this.begun) return true;
    const C = M?.cover, E = C?.app?.inmask;
    if (!C) return false;
    this.begun = true;
    try {
      if (E && !E.ready && typeof E.prepare === 'function' && (M.on?.cull || M.on?.tris)) this.catch(C.app.device, () => E.prepare());
      if (M.on?.skip && !C.asked && typeof C.prepare === 'function') this.catch(C.dev, () => C.prepare());
    } catch (e) { console.warn('[inbind] could not prepare kernels ahead', e); }
    if (this.todo.length) void this.run();
    return true;
  }

  rush() { if (!this.begun) return; this.rushed = true; for (const f of this.todo.splice(0)) void f(); }

  private catch(dev: Any, f: () => void) {
    const make = dev?.createComputePipelineAsync;
    if (typeof make !== 'function') return;
    const own = Object.hasOwn(dev, 'createComputePipelineAsync');
    dev.createComputePipelineAsync = (d: Any) => new Promise((ok, no) => {
      this.todo.push(async () => {
        const t0 = performance.now();
        try {
          const p = await make.call(dev, d);
          ok(p);
          if (this.rushed) return;
          const enc = dev.createCommandEncoder({ label: 'inbind.bind' }), pass = enc.beginComputePass({ label: 'inbind.bind' });
          pass.setPipeline(p); pass.end();
          dev.queue.submit([enc.finish()]);
          await within(dev.queue.onSubmittedWorkDone(), PATIENCE);
          this.stats.kernels++; this.stats.kernelMs += Math.round(performance.now() - t0);
        } catch (e) { no(e); }
      });
    });
    try { f(); } finally { if (own) dev.createComputePipelineAsync = make; else delete dev.createComputePipelineAsync; }
  }

  private async run() {
    while (this.todo.length) {
      if (!this.rushed) await sideTurn('indoor');
      const w0 = performance.now();
      while (!this.rushed && !this.calm() && performance.now() - w0 < YIELD) await nap(100);
      const f = this.todo.shift();
      if (!f) return;
      const t0 = performance.now();
      await within(f(), PATIENCE);
      await nap(Math.max(LEAST, Math.min(1000, performance.now() - t0) * EASE));
    }
  }
}
