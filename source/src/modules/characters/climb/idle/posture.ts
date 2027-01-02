import { Vector3 } from 'three/webgpu';
import type { Baked } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { clamp } from '../../motionfx/pose.ts';
import { HIPS, Rig, clav, fore, hand, sx, upper } from '../../rig.ts';
import { hangOf, spare } from './ahead.ts';
import type { Link } from './link.ts';
import { Glide } from './plan.ts';

export type Posture = 'hang' | 'hip' | 'hips' | 'behind' | 'cross';
const ORDER: Posture[] = ['hip', 'behind', 'cross', 'hips'];

const at = new Vector3(), pole = new Vector3(), palm = new Vector3(), point = new Vector3();
const folded = new WeakMap<Baked, boolean>();

function folds(c: Baked | undefined, R: Rig) {
  if (!c?.clip.pose || !c.clip.loop) return false;
  let f = folded.get(c);
  if (f === undefined) { const P = spare(R); c.clip.pose(P.reset(), 0.3); folded.set(c, (f = hangOf(P.fk()) < 0.8)); }
  return f;
}

function off(S: Rig, out: Vector3, x: number, y: number, z: number) { return out.set(x, y, z).applyQuaternion(S.world[HIPS]).add(S.at[HIPS]); }
function aim(S: Rig, out: Vector3, x: number, y: number, z: number) { return out.set(x, y, z).applyQuaternion(S.world[HIPS]); }

export class Postures {
  now: Posture = 'hang';
  readonly held = new Glide();
  private fwd = [new Glide(), new Glide()]; private out = [new Glide(), new Glide()]; private bend = [new Glide(), new Glide()];
  private drift = [0, 0];
  private wait = 0; private age = 0; private leaving = false; private side = 0; private deck: Posture[] = []; private last: Posture = 'hang';
  private r: number;
  private S: Rig | null = null; private C: Rig | null = null; private canFold = true;

  constructor(seed: number) {
    this.r = (Math.floor(Math.abs(seed) * 2 ** 30) % 2147483646) + 7;
    for (let i = 0; i < 5; i++) this.rand();
    this.begin();
  }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }
  private span(a: number, b: number) { return a + (b - a) * this.rand(); }

  begin() {
    this.now = 'hang'; this.held.set(0); this.leaving = false; this.age = 0;
    this.wait = this.span(1, 2.2);
    for (let s = 0; s < 2; s++) { this.fwd[s].set(0); this.out[s].set(0); this.bend[s].set(0); this.drift[s] = this.span(0.1, 0.8); }
  }
  forget() { this.now = 'hang'; this.held.set(0); this.leaving = false; this.wait = this.span(1.2, 2.5); }

  update(dt: number, weight: number, soon: number) {
    for (let s = 0; s < 2; s++) {
      if ((this.drift[s] -= dt) <= 0) {
        const d = this.span(1.2, 2.4);
        this.fwd[s].go(this.span(-0.12, 0.12), d); this.out[s].go(this.span(0, 0.09), d); this.bend[s].go(this.span(0, 0.35), d * 1.2);
        this.drift[s] = d + this.span(0.5, 2.8);
      }
      this.fwd[s].step(dt); this.out[s].step(dt); this.bend[s].step(dt);
    }
    this.held.step(dt);
    if (this.now !== 'hang') {
      this.age += dt;
      if (this.leaving) { if (this.held.x <= 0) { this.now = 'hang'; this.leaving = false; } return; }
      if ((this.wait -= dt) <= 0 || soon < 2) { this.leaving = true; const d = Math.min(1.6, Math.max(0.6, soon - 0.2)); this.held.go(0, d); this.wait = d + this.span(2, 4); }
      return;
    }
    if ((this.wait -= dt) > 0) return;
    if (soon < 5) { this.wait = 1; return; }
    if (!this.deck.length) {
      this.deck = ORDER.filter((p) => p !== 'cross' || this.canFold);
      for (let i = this.deck.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [this.deck[i], this.deck[j]] = [this.deck[j], this.deck[i]]; }
      if (this.deck[this.deck.length - 1] === this.last) this.deck.unshift(this.deck.pop()!);
    }
    this.take(this.deck.pop()!, Math.abs(weight) > 0.1 ? (weight > 0 ? 1 : 0) : this.rand() < 0.5 ? 0 : 1);
  }

  take(p: Posture, side: number) {
    this.now = this.last = p; this.side = side; this.age = 0; this.leaving = false;
    this.held.go(1, this.span(1.3, 1.8));
    this.wait = this.span(4, 7);
  }

  ask(a: Animator, R: Rig, L: Link, k: number, left: number) {
    const S = (this.S ??= new Rig(R.rest.flatMap((p) => p.toArray())));
    if (this.now !== 'hang') S.copy(R).fk();
    const x = a.clip('idle4');
    this.canFold = folds(x, R);
    const cross = this.now === 'cross' && this.canFold ? x : undefined;
    for (let s = 0; s < 2; s++) {
      const A = L.arms[s], c0 = clav(s), show = k * left;
      A.swing = this.fwd[s].x * show; A.lift = this.out[s].x * show; A.bend = this.bend[s].x * show;
      const uses = this.now !== 'hang' && (this.now !== 'hip' || s === this.side) && (this.now !== 'cross' || !!cross);
      const lag = s === this.side ? 0 : 0.22;
      const w = uses ? clamp((this.held.x - lag) / (1 - lag)) : 0;
      if (w <= 0.001) { A.k = A.via = 0; A.left = 1; continue; }
      this.pose(S, s, cross);
      for (let i = 0; i < 5; i++) A.q[i].copy(S.local[c0 + i]);
      A.k = w; A.via = this.now === 'cross' ? 1 : 0; A.left = left;
    }
  }

  private pose(S: Rig, s: number, cross: Baked | undefined) {
    const g = sx(s), c0 = clav(s);
    const len = S.len(upper(s), fore(s)) + S.len(fore(s), hand(s)), u = len / 0.5;
    switch (this.now) {
      case 'hip': case 'hips': {
        const lead = s === this.side ? 1 : 0;
        off(S, at, g * 0.235 * u, (0.11 + 0.025 * lead) * u, -(0.04 + 0.03 * lead) * u);
        S.arm(s, at, aim(S, pole, g, 0.05, 0.5), aim(S, palm, -g, -0.2, 0.2), aim(S, point, -g * 0.35, -0.8, -0.8));
        break;
      }
      case 'behind':
        off(S, at, g * 0.09 * u, (s === this.side ? 0.05 : 0.01) * u, (s === this.side ? 0.21 : 0.18) * u);
        S.arm(s, at, aim(S, pole, g * 0.6, -0.2, 1), aim(S, palm, 0, 0, 1), aim(S, point, -g, -0.7, 0));
        break;
      case 'cross': {
        const C = (this.C ??= new Rig(S.rest.flatMap((p) => p.toArray()))), d = cross!.clip.dur;
        cross!.clip.pose(C.reset(), (this.age % d) / d);
        for (let i = 0; i < 5; i++) S.local[c0 + i].copy(C.local[c0 + i]);
        break;
      }
      case 'hang': break;
      default: { const never: never = this.now; return never; }
    }
    S.fk(c0);
  }
}
