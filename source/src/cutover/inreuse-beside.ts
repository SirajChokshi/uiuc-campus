import { cut, type Any } from './api.ts';

const G = globalThis as Any;

export function crossing(env: Any) {
  if (G.__door?.view) return true;
  const phase = cut.notes.doorexpo?.phase;
  if (phase === 'enter' || phase === 'out') return true;
  const swap = G.__doorgen?.swap;
  if (swap && swap.immediate === false) return true;
  return env?.inside === false;
}

export function cleared(): { data: Float32Array; count: number } | null {
  const C = G.__doorgen?.cleared;
  if (!C || C.on === false || !C.stats?.held) return null;
  const P = C.now;
  return P?.count && P.data ? P : null;
}

const num = (v: Any) => (typeof v === 'number' ? v : v === true ? 1 : 0);

export class Changes {
  private porch: Any = null;
  private sets = 0;
  private last: Any = undefined;
  private state = '';
  private near = false;
  private turns = 0;

  now(app: Any) {
    const P = app.carve?.porch ?? null;
    if (P !== this.porch) {
      this.porch = P; this.sets++; this.last = undefined; this.state = '';
      const set = P?.set, self = this;
      if (typeof set === 'function' && Object.isExtensible(P) && Object.getOwnPropertyDescriptor(P, 'set')?.writable !== false) {
        P.set = function (v: Any, ...a: Any[]) {
          if (!(v == null && self.last === null)) self.sets++;
          self.last = v ?? null;
          return set.call(this, v, ...a);
        };
      }
    }
    if (P) {
      const state = `${num(P.version ?? P.stamp ?? P.generation)}|${num(P.on)}|${num(P.ready)}`;
      if (state !== this.state) { if (this.state) this.sets++; this.state = state; }
    }
    const near = !!G.__exitview?.near;
    if (near !== this.near) { this.near = near; this.turns++; }
    return this.sets + this.turns;
  }
}
