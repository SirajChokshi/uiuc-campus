import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { BITE, SIP, grasping, placeGrasp, watchGrasp, type Grasp } from '../../characters/gameplay/extend.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Item } from '../goods.ts';
import { clearFood, hideMorsel, holdFood, serve } from '../ncol1/morsel.ts';
import { fareOf, isDrink, type Fare } from './fare.ts';
import { fareProp, loadCup, viewHand } from './fareprops.ts';

const ACCEPT = 0.55;
const ease = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
const bump = (a: number, b: number, c: number, d: number, x: number) => ease(a, b, x) * (1 - ease(c, d, x));

export const liftAt = (drink: boolean, t: number) => (drink ? bump(0.35, 1.15, 2.1, 2.9, t) : Math.max(bump(0.35, 0.95, 1.2, 1.6, t), bump(1.9, 2.4, 2.65, 3.25, t)));

type Body = PlayerService & { swimming?: boolean; wipingOut?: unknown };

export class Meal {
  private ctx: Ctx;
  private prop: THREE.Object3D | null = null;
  private hand = new THREE.Group();
  private drink = false;
  private fed = false;
  private wait = 0;
  private t = -1;
  private len = 0;
  private pending = false;
  private hooked = false;
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();

  constructor(ctx: Ctx) { this.ctx = ctx; void loadCup(ctx.assets).catch(() => {}); }

  get holding() { return !!this.prop; }
  private get P() { return this.ctx.services.player as Body; }

  private free() {
    const P = this.P;
    if (!P?.character || P.mode !== 'foot' || P.vehicle || P.dead || P.traversing || P.boarding || P.performing || P.swimming || P.wipingOut) return false;
    return !(this.ctx.services as { skate?: { riding?: boolean } }).skate?.riding;
  }

  start(i: Item) {
    const f = fareOf(i);
    if (!f || !this.ctx.scene || !this.free()) return;
    this.stop();
    this.take(f);
    this.wait = i.carry ? 0 : ACCEPT;
  }

  private take(f: Fare) {
    const fed = isDrink(f) ? null : serve(f); this.fed = !!fed;
    this.prop = fed ?? fareProp(f); this.drink = isDrink(f); this.pending = true; this.t = -1;
    if (this.hooked) return;
    this.hooked = true;
    const before = this.ctx.scene.onBeforeRender;
    this.ctx.scene.onBeforeRender = (...args) => {
      before.apply(this.ctx.scene, args);
      if (this.t >= 0 && args[2] === this.ctx.camera) this.place();
    };
  }

  stop() {
    if (!this.prop) return;
    const ch = this.P.character;
    if (this.t >= 0 && grasping(ch)) ch.oneShot?.(null);
    this.prop.removeFromParent(); this.hand.removeFromParent();
    this.prop = null; this.pending = false; this.t = -1;
    watchGrasp(null);
    clearFood();
  }

  update(dt: number) {
    if (!this.prop) return;
    const i = this.ctx.input;
    if (!this.free() || i.pressed('attack') || i.pressed('jump')) { this.stop(); return; }
    if (this.pending) {
      if (i.blocked || (this.wait -= dt) > 0) return;
      this.pending = false;
      this.len = this.P.character.oneShot?.((this.drink ? SIP : BITE) as Anim, { upper: true }) ?? 0;
      if (!(this.len > 0)) { this.stop(); return; }
      this.t = 0;
      this.prop.visible = false;
      this.ctx.scene.add(this.prop);
      watchGrasp(this.inHand);
      return;
    }
    this.t += dt;
    if (this.t >= this.len || !grasping(this.P.character)) this.stop();
  }

  private size() {
    const k = ease(0, 0.18, this.t) * (1 - ease(this.len - 0.3, this.len - 0.15, this.t));
    return this.drink ? k : k * (1 - 0.25 * ease(1.1, 1.3, this.t) - 0.3 * ease(2.55, 2.75, this.t));
  }

  private place() {
    const p = this.prop!;
    if (this.P.character.object.visible) { this.hand.visible = false; p.visible = placeGrasp(); if (!p.visible) hideMorsel(); return; }
    hideMorsel();
    if (!this.P.firstPerson || this.P.cameraShotActive) { p.visible = this.hand.visible = false; return; }
    const cam = this.ctx.camera, k = liftAt(this.drink, this.t), rise = ease(0, 0.3, this.t) * (1 - ease(this.len - 0.45, this.len - 0.15, this.t));
    cam.updateMatrixWorld();
    this.v.set(0.2 - 0.13 * k, -0.42 + 0.27 * rise + 0.02 * k, -0.45 + 0.13 * k).applyMatrix4(cam.matrixWorld);
    const look = this.q.setFromRotationMatrix(cam.matrixWorld);
    if (!this.hand.parent) { if (!this.hand.children.length) this.hand.add(viewHand()); this.ctx.scene.add(this.hand); }
    this.hand.position.copy(this.v); this.hand.quaternion.copy(look); this.hand.scale.setScalar(0.8); this.hand.visible = true;
    this.hand.updateMatrixWorld(true);
    this.e.set((this.drink ? 0.6 : 0.3) * k + (this.drink ? 0.1 : 0.4), 0.6 * (1 - k), 0.12 * (1 - k));
    p.position.copy(this.v);
    p.quaternion.setFromEuler(this.e).premultiply(look);
    p.scale.setScalar(0.8 * (this.drink ? 1 : 1 - 0.2 * ease(1.1, 1.3, this.t) - 0.25 * ease(2.55, 2.75, this.t)));
    p.visible = true;
    p.updateMatrixWorld(true);
  }

  private inHand = (g: Grasp) => {
    const p = this.prop!;
    if (this.fed && g.served) { holdFood(g.served, this.t, ease(0, 0.18, this.t) * (1 - ease(this.len - 0.3, this.len - 0.15, this.t))); return; }
    p.position.copy(g.at);
    if (this.drink) p.quaternion.copy(g.turn);
    else {
      p.quaternion.setFromEuler(this.e.set(0.2 - 0.7 * g.lift, g.yaw - 0.7 * (1 - g.lift), 0));
      p.position.add(this.v.set(-0.015, 0.015, 0.02).applyQuaternion(p.quaternion)).lerp(g.mouth, 0.45 * g.lift);
    }
    p.scale.setScalar(Math.max(0.01, this.size() * g.scale * (this.drink ? 1 : 1.1)));
    p.updateMatrixWorld(true);
  };
}
