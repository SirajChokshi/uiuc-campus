import type { Any, Engine } from './api.ts';





const FAR = 20;
const APART = 160;
const STRAY = 10, PATIENCE = 10;

interface Spot { x: number; z: number }
interface Ahead extends Spot { y: number; from: Spot; left: number; busy: boolean }
const gap = (a: Spot, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

export class Focus {
  readonly stats = { kept: 0, joined: 0 };
  private ahead: Ahead | null = null;
  private player: () => Spot | null | undefined;

  constructor(e: Engine, player: () => Spot | null | undefined) {
    this.player = player;
    const app: Any = e.app, L = app?.loader;
    if (!app?.roam || typeof L?.update !== 'function' || typeof L.pending !== 'function') return;
    const settle = e.settle, update = L.update, pending = L.pending;
    e.settle = (x, z) => {
      const p = player();
      const a: Ahead | null = (this.ahead = p && gap(p, x, z) > FAR ? { x, z, y: app.frame.car[1], from: { x: p.x, z: p.z }, left: PATIENCE, busy: true } : null);
      if (!a) return settle.call(e, x, z);
      this.stats.kept++;
      return settle.call(e, x, z).finally(() => { a.busy = false; });
    };
    const there = <T>(f: () => T): T => {
      const a = this.ahead;
      if (!a) return f();
      const c = app.frame.car, v = app.frame.eye, was = [c[0], c[1], c[2], v[0], v[1], v[2]];
      c[0] = v[0] = a.x; c[1] = a.y; c[2] = v[2] = a.z; v[1] = a.y + 2.5;
      try { return f(); } finally { c[0] = was[0]; c[1] = was[1]; c[2] = was[2]; v[0] = was[3]; v[1] = was[4]; v[2] = was[5]; }
    };
    const ready = L.ready, self = this;
    if (typeof ready === 'function') L.ready = function (f: Any = app.frame, ...rest: Any[]) {
      const c = f?.car, v = f?.eye;
      if (app.roam.anchored && c && v && Math.hypot(c[0] - v[0], c[2] - v[2]) >= APART) {
        const eye = Float32Array.from([c[0], c[1] + 2.5, c[2]]);
        self.stats.joined++;
        f = { ...f, eye };
      }
      return ready.call(this, f, ...rest);
    };
    L.update = function (f: Any) { return f === app.frame ? there(() => update.call(this, f)) : update.call(this, f); };
    L.pending = function () { return there(() => pending.call(this)); };
  }

  tick(dt: number) {
    const a = this.ahead, p = a && this.player();
    if (!a || !p) return;
    if (!a.busy) a.left -= dt;
    if (gap(a.from, p.x, p.z) > STRAY || a.left <= 0) this.ahead = null;
  }
}
