import { Hooks } from './walkin-hooks.ts';

export interface Pacer {
  pace(name: string, dt: number, late: boolean, run: (dt: number) => void): boolean;
  keeps(root: string): boolean;
}

const hooks = new Hooks(), arm: (() => void)[] = [];
let now: Pacer | null = null;
export const pacer = {
  get now() { return now; },
  set now(p: Pacer | null) {
    now = p;
    if (p && !hooks.on) for (const f of arm) f();
    else if (!p) hooks.off();
  },
};

interface Ticking<C> { name: string; update?(dt: number, ctx: C): void; lateUpdate?(dt: number, ctx: C): void }
type Raw = { update?: (dt: number, c: never) => void; lateUpdate?: (dt: number, c: never) => void };
const HELD = ['vehicles', 'traffic', 'streetlife'];
const raw = new WeakMap<object, Raw>();

export function beforeHold<C>(modules: Ticking<C>[]) {
  for (const m of modules) if (HELD.includes(m.name)) raw.set(m, { update: m.update?.bind(m) as Raw['update'], lateUpdate: m.lateUpdate?.bind(m) as Raw['lateUpdate'] });
}

export function afterHold<C>(modules: Ticking<C>[]) {
  hooks.off(); arm.length = 0;
  for (const m of modules) {
    const r = raw.get(m);
    if (!r) continue;
    for (const k of ['update', 'lateUpdate'] as const) {
      const inner = r[k] as ((dt: number, c: C) => void) | undefined;
      if (!inner || !m[k]) continue;
      let ctx: C;
      const run = (dt: number) => inner(dt, ctx), late = k === 'lateUpdate';
      arm.push(() => hooks.wrap(m, k, (outer) => (dt, c) => {
        const p = now;
        if (p !== null) { ctx = c; if (p.pace(m.name, dt, late, run)) return; }
        outer!(dt, c);
      }));
    }
  }
}

export const keepsRoot = (name: string) => pacer.now !== null && pacer.now.keeps(name);
