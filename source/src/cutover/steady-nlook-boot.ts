

import type { Any } from './api.ts';

const AGAIN = 2;
const MOST = 6000, LEAST = 500;

export class BootLight {
  private E: Any;
  private B: Any;
  private app: Any;
  private owed = false;
  private asked = false;
  private drawn: string | null = null;
  private watching = true;
  private draw0: Any;
  private watch: Any;

  constructor(engine: Any) {
    this.E = engine; this.app = engine.app; this.B = this.app.bootLight;
    const draw = (this.draw0 = engine.draw);
    if (typeof draw === 'function') engine.draw = this.watch = (target: Any) => {
      const r = draw.call(engine, target);
      if (this.watching) this.drawn = this.shown();
      return r;
    };
  }

  static of(engine: Any): BootLight | null { return typeof engine?.app?.bootLight?.prime === 'function' ? new BootLight(engine) : null; }

  get stats() { return this.B.stats; }

  prime(x: number, z: number) {
    try { this.B.prime(x, z); } catch (e) { console.warn('[steady-nlook] light not primed', e); }
  }

  async settle(most = MOST) {
    if (!this.B.wanted) { this.stop(); return; }
    const was = this.shown();
    this.owed = await this.B.settle(most);
    this.asked = true;
    this.drawn ??= was;
  }

  async show(draw: () => void) {
    if (!this.watching) return;
    if (this.asked) await this.settle(Math.max(LEAST, MOST - (this.B.stats.waited ?? 0)));
    const owed = this.asked && this.shown() !== this.drawn;
    this.stop();
    if (!owed) return;
    try {
      this.app.arrive?.land();
      for (let i = 0; i < AGAIN; i++) draw();
      this.B.stats.redrawn = true;
    } catch (e) { console.warn('[steady-nlook] light not redrawn', e); }
  }

  private stop() {
    this.owed = this.asked = this.watching = false;
    this.B.end?.();
    if (this.watch && this.E.draw === this.watch) this.E.draw = this.draw0;
  }

  private shown() {
    const S = this.app.shade?.ultra?.shared?.gi?.source, at = S?.meta?.win?.at;
    return at === undefined || !S.uniform ? '' : Array.from(S.uniform.subarray(at, at + 4)).join() + '|' + S.uniform[21];
  }
}

let held: BootLight | null = null;
export const holdBootLight = (b: BootLight | null) => { held = b; };
export const bootLight = () => held;
