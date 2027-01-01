import type { Any } from './api.ts';
import { upscaledIndoors } from './upindoor.ts';



export const EVERY = 0.2;
const MOST = 0.25;
const PAUSE = 0.5;

export class Pace {
  private owed = 0;
  private on = false;
  private gap = 0;

  rest(dt = Infinity) {
    if (this.on && (this.gap += Math.max(0, dt)) > PAUSE) { this.on = false; this.owed = this.gap = 0; }
  }

  next(dt: number, every = EVERY, now = false): number {
    this.owed += Math.max(0, dt) + this.gap; this.gap = 0;
    if (this.on && !now && this.owed < Math.min(every, MOST) - 1e-4) return -1;
    const t = Math.min(this.owed, MOST);
    this.on = true; this.owed = 0;
    return t;
  }
}

const nothing: Any = new Proxy(function () {}, { get: (_, k) => (k === 'then' ? undefined : nothing), apply: () => nothing });

export function metering(pass: Any, stats: { dropped: number }) {
  let done = false;
  return {
    setPipeline: (p: Any) => { if (!done) pass.setPipeline(p); },
    setBindGroup: (...a: Any[]) => { if (!done) pass.setBindGroup(...a); },
    dispatchWorkgroups: (x: number, y = 1, z = 1) => {
      if (done) { stats.dropped++; return; }
      pass.dispatchWorkgroups(x, y, z);
      done = x === 1 && y === 1 && z === 1;
    },
    end: () => pass.end(),
  };
}

export class Warmer {
  readonly stats = { runs: 0, skipped: 0, dropped: 0 };
  readonly pace = new Pace();
  private app: Any;
  private every = -1;
  private tail: Any = null;
  private frame: Any = null;
  private was = 0;
  private hooked = false;

  constructor(app: Any) { this.app = app; }

  get usable() {
    const app = this.app, H = app?.hooks;
    return !!app?.shade?.ultra?.shared?.rPost && !upscaledIndoors(app) && typeof H?.tail === 'function' && typeof H.run === 'function';
  }

  arm(every = EVERY) {
    if (!(every > 0) || !this.usable) return false;
    this.hook();
    this.every = every;
    return true;
  }

  done() {
    if (this.frame) { this.frame.dt = this.was; this.frame = null; }
    if (this.every < 0) this.pace.rest(this.app?.frame?.dt ?? 0);
    this.every = -1; this.tail = null;
  }

  private hook() {
    if (this.hooked) return;
    this.hooked = true;
    const app = this.app, H = app.hooks, tail = H.tail, run = H.run, self = this;
    H.tail = function (enc: GPUCommandEncoder) {
      const T = tail.call(this, enc);
      if (self.every > 0) self.tail = T;
      return T;
    };
    H.run = function (k: string, enc: Any, f: Any, ...a: Any[]) {
      const solo = k === 'late' && self.every > 0 && self.tail ? app.solo : null, late = solo?.late;
      if (!late) return run.call(this, k, enc, f, ...a);
      const T = self.tail, F = f ?? app.frame, X = app.shade.ultra, S = X.shared;
      self.tail = null;
      const now = !!(S.rEnv?.snap || S.rTemporal?.reset || app.arrive?.settling || X.U?.[X.AT?.post + 1] > 0.5);
      const dt = self.pace.next(F.dt || 0, self.every, now);
      if (dt < 0) {
        solo.late = (h: Any) => { late(h); if (!app.solo) { app.solo = solo; self.stats.skipped++; } };
        try { return run.call(this, k, enc, f, ...a); } finally { solo.late = late; }
      }
      const r = run.call(this, k, enc, f, ...a);
      if (!app.solo) self.thin(T, F, dt);
      return r;
    };
  }

  private thin(T: Any, f: Any, dt: number) {
    const stats = this.stats;
    stats.runs++;
    this.frame = f; this.was = f.dt; f.dt = dt;
    const compute = T.beginComputePass;
    T.beginComputePass = (d: Any) => (d?.label === 'rpost.prepare' ? metering(compute(d), stats) : compute(d));
    T.beginRenderPass = () => { stats.dropped++; return nothing; };
  }
}
