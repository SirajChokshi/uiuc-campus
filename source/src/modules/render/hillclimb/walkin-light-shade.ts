
import type * as THREE from 'three/webgpu';
import type { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { Stagger } from './walkin-light-ease.ts';

type N = any;
const NEAR = 400;
const GUARD = 120;
const BRIDGE = 1.4;

export class ShadePace {
  private cs: N;
  private stagger = new Stagger();
  private drawn = new Set<number>();
  private guard = 0;
  private live: () => boolean;
  private jumped: () => boolean;

  muted: Set<object> | null = null;
  private hooked: Hooks | null = null;

  constructor(cs: N, live: () => boolean, jumped: () => boolean) {
    this.cs = cs; this.live = live; this.jumped = jumped;
  }

  hook(H: Hooks) {
    const cs = this.cs;
    if (!cs?.schedule) return;
    const schedule = cs.schedule.bind(cs);
    H.put(cs, 'schedule', (l: THREE.Light, v: THREE.Camera) => {
      if (this.jumped()) { this.cut(); schedule(l, v); return; }
      if (!this.guard && !this.stagger.busy && !this.live()) { schedule(l, v); return; }
      if (cs.dirty) { cs.dirty = false; this.ask(); }
      this.widen(v);
      const i = this.stagger.next((j) => this.drawn.has(j));
      if (i >= 0) cs.redraw(i);
      schedule(l, v);
      for (let j = 1; j < cs.due.length; j++) if (cs.due[j]) this.drawn.add(j);
      if (this.guard > 0) this.guard--;
    });
  }

  private widen(v: THREE.Camera) {
    const cs = this.cs, e = v.projectionMatrix.elements, view = 1 / (e[0] * e[0]) + 1 / (e[5] * e[5]);
    if (!cs.soft || !(cs.spread > 0) || !(view > cs.spread + 1e-6) || !cs.slots) return;
    const next = 1.1 ** Math.ceil(Math.log(view * 1.0005) / Math.log(1.1));
    if (next > cs.spread * BRIDGE) return;
    cs.spread = next;
    for (let i = 1; i < cs.slots.length; i++) if (cs.slots[i].valid) cs.slots[i].fov = next;
    this.drawn.clear(); this.stagger.ask(cs.splits.length);
  }

  ask() {
    const cs = this.cs;
    if (!cs) return;
    let most = 1;
    cs.splits.forEach((s: number, i: number) => { if (s <= NEAR) most = Math.max(most, i); });
    this.drawn.clear(); this.stagger.ask(cs.splits.length, most);
    this.guard = GUARD;
  }

  cut() { this.stagger.clear(); this.guard = 0; this.drawn.clear(); }
}
