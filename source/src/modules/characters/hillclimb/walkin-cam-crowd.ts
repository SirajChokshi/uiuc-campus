
import * as THREE from 'three/webgpu';
import { sides } from '../../../core/hillclimb/walkin-cam-sides.ts';
import { Hooks, link } from '../../../core/hillclimb/walkin-hooks.ts';
import type { Ctx } from '../../../core/types.ts';
import { Contact } from '../crowds/contact.ts';
import type { Crowds } from '../crowds/index.ts';
import { Flock } from '../crowds/mass.ts';
import type { SeatFloor } from '../lanes/floor/seated.ts';
import type { Apart } from '../popin/misc.ts';

const SHADOWS = 128;

type Open = { [K in keyof Crowds]: Crowds[K] } & { flock: Flock | null; apart: Apart | null; contact: Contact; root: THREE.Group };
export const crowdsOf = (ctx: Ctx) => (ctx.services.characters?.drawn?.()?.crowds as Open | null | undefined) ?? null;
interface Lent { near?: { busy?: THREE.Group[] } | null }

function follow<K extends 'drawIn' | 'end'>(H: Hooks, C: Open, k: K, make: (was: Open[K]) => Open[K]) {
  const own = Object.hasOwn(C, k), was = C[k], up = Object.getPrototypeOf(C) as Open;
  const L = { under: was, own };
  const now = ((...a: unknown[]) => ((L.own ? L.under : up[k]) as (...a: unknown[]) => unknown).apply(C, a)) as Open[K];
  const mine = make(now);
  link(mine, L);
  H.put(C, k, mine);
}

export type Within = (x: number, y: number, z: number) => boolean;

export class Split {
  readonly root = new THREE.Group();
  private C: Open;
  private ctx: Ctx;
  private inner = new THREE.Group();
  private flock: Flock;
  private contact: Contact;
  private hooks = new Hooks();
  private within: Within = () => false;
  private before: () => void = () => {};
  private crowd: () => object | null | undefined = () => null;
  private now = false;
  private moved: [THREE.Group, THREE.Object3D][] = [];
  count = 0;

  static of(ctx: Ctx) {
    const C = crowdsOf(ctx);
    return C?.mass && C.flock && C.contact && typeof C.drawIn === 'function' ? new Split(ctx, C) : null;
  }

  constructor(ctx: Ctx, C: Open) {
    this.ctx = ctx; this.C = C;
    this.root.name = 'crowd:inside'; this.inner.name = 'crowd';
    this.root.add(this.inner);
    this.flock = new Flock(C.mass!, this.inner, C.shadows);
    const seat = (C.contact as unknown as { seat?: SeatFloor | null }).seat ?? null;
    this.contact = new Contact(this.inner, SHADOWS, seat);
  }

  get on() { return this.hooks.on; }

  start(within: Within, before?: () => void, crowd?: () => object | null | undefined) {
    this.within = within;
    if (before) this.before = before;
    if (crowd) this.crowd = crowd;
    if (this.hooks.on) return;
    const C = this.C, H = this.hooks;
    H.wrap(C, 'begin', (begin) => (cam) => {
      begin(cam);
      this.giveBack();
      this.flock.begin(); this.count = 0;
      this.turn(sides.split);
      if (this.now) this.before();
    });
    follow(H, C, 'end', (end) => () => {
      end();
      this.flock.end(); this.contact.end();
      if (this.now) this.borrow();
    });
    follow(H, C, 'drawIn', (draw) => (f, m, e, d, seen, full, was, x = 0, y = 0, z = 0, yaw, live, own) => {
      if (!this.now) return draw(f, m, e, d, seen, full, was, x, y, z, yaw, live, own);
      const w = f.world.elements;
      if (!this.within(w[0] * x + w[4] * y + w[8] * z + w[12], w[1] * x + w[5] * y + w[9] * z + w[13], w[2] * x + w[6] * y + w[10] * z + w[14])) return draw(f, m, e, d, seen, full, was, x, y, z, yaw, live, own);
      if (!full) this.count++;
      const flock = C.flock, contact = C.contact, apart = C.apart;
      C.flock = this.flock; C.contact = this.contact; C.apart = null;
      try { return draw(f, m, e, d, seen, full, was, x, y, z, yaw, live, own); } finally { C.flock = flock; C.contact = contact; C.apart = apart; }
    });
    H.wrap(C, 'ground', (ground) => (m, x, y, z, d, casts, k) => {
      if (!this.now || !this.within(x, y, z)) { ground(m, x, y, z, d, casts, k); return; }
      const contact = C.contact;
      C.contact = this.contact;
      try { ground(m, x, y, z, d, casts, k); } finally { C.contact = contact; }
    });
  }

  private turn(on: boolean) {
    this.now = on;
    sides.among = on ? this.within : null;
    if (on === !!this.root.parent) return;
    if (on) { this.ctx.scene.add(this.root); this.root.updateMatrixWorld(true); } else this.root.removeFromParent();
    sides.claim(this.root, on); sides.leave(on ? this.C.root : null);
  }

  private borrow() {
    for (const g of (this.crowd() as Lent | null | undefined)?.near?.busy ?? []) {
      const e = g.matrixWorld.elements, from = g.parent;
      if (!from || !this.within(e[12], e[13], e[14]) || Math.abs(e[12] - g.position.x) + Math.abs(e[14] - g.position.z) > 0.01) continue;
      this.moved.push([g, from]);
      this.inner.add(g);
    }
  }
  private giveBack() {
    for (const [g, from] of this.moved) if (g.parent === this.inner) from.add(g);
    this.moved.length = 0;
  }

  stop() {
    if (!this.hooks.on) return;
    this.hooks.off();
    this.giveBack();
    this.turn(false);
    this.count = 0;
  }
}
