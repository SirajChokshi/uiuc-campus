
import type * as THREE from 'three/webgpu';
import type { Anim } from '../api.ts';
import type { Animator } from '../motion.ts';
import { Owed } from '../popin/crowdpace.ts';

export interface Paced { fed?: number; d: number; rests?: boolean; owed?: Owed | null; m: { anim?: Animator } }

export const PACE: readonly (readonly [number, number])[] = [[45, 0], [90, 1 / 30], [150, 1 / 20]];
export const FARTHEST = 1 / 15;
const AWAY = 0.15;

export const everyAt = (d: number) => {
  for (let i = 0; i < PACE.length; i++) if (d < PACE[i][0]) return PACE[i][1];
  return FARTHEST;
};

const heldElsewhere = () => !!(globalThis as { __mv?: { on?(lane: string): boolean } }).__mv?.on?.('far');

export class FarPace {
  private clock = 0;
  private turn = 0;
  private drawn = new Int32Array(0);
  private asked: (Anim | null)[] = [];
  private aside = heldElsewhere();

  take(w: Paced, r: number) {
    if (w.rests === undefined) return;
    this.claim(w);
    if (r < this.drawn.length) this.drawn[r] = 0;
  }

  private claim(w: Paced) {
    if (this.aside) { w.owed?.pay(w.m.anim!); w.rests = false; }
    else { w.owed ??= new Owed(); w.rests = true; }
  }

  step(list: readonly Paced[], dt: number, cam: THREE.Camera, rows: number, all: readonly (Paced | undefined)[]) {
    const aside = heldElsewhere();
    if (aside !== this.aside) {
      this.aside = aside;
      for (const w of all) if (w && w.fed !== undefined && w.rests !== undefined) this.claim(w);
    }
    if (aside) return;
    if (this.drawn.length < rows) { this.drawn = new Int32Array(rows); this.asked = new Array(rows).fill(null); }
    const was = this.clock, now = (this.clock += dt), last = this.turn, turn = ++this.turn;
    const f = cam.projectionMatrix.elements[5], zoom = (cam as THREE.PerspectiveCamera).isPerspectiveCamera && f > 0 ? Math.min(1, 1.732 / f) : 1;
    for (let k = 0; k < list.length; k++) {
      const w = list[k], r = w.fed;
      if (r === undefined || !w.rests || !w.owed) continue;
      const o = w.owed, due = this.drawn[r] !== last || o.dt > AWAY || (o.anim !== null && o.anim !== this.asked[r]);
      this.drawn[r] = turn;
      if (!due) {
        const every = everyAt(w.d * zoom);
        if (every > 0) {
          const off = ((r * 0.618034) % 1) * every;
          if (Math.floor((now + off) / every) === Math.floor((was + off) / every)) continue;
        }
      }
      if (o.anim !== null) this.asked[r] = o.anim;
      o.pay(w.m.anim!);
    }
  }
}
