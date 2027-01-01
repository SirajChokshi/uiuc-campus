import { carryOn } from '../play-world/story/keepsake.ts';
import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { holdOn, letGo, newHold, restOf, type Hold, type Keepsake } from '../../characters/play-story/extend.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Actor } from '../packs/story/hooks.ts';
import type { Person } from '../packs/story/person.ts';
import type { Stage } from '../packs/story/stage.ts';
import { keepsake } from './items.ts';

const UP = new THREE.Vector3(0, 1, 0);
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const FAR = 90;

export const itemIn = (words: string | undefined): Keepsake | undefined => /\b(guitar|umbrella|cards)\b/i.exec(words ?? '')?.[1].toLowerCase() as Keepsake | undefined;

type Drawn = { view?: { full?: Character | null; crowd?: number | null } | null };
const pedOf = (a: Actor | null) => (a as (Actor & { ped?: Drawn }) | null)?.ped;

class Bearer {
  x = 0; y = 0; z = 0; yaw = 0; body: Character | null = null; size = 1; shown = true;
  last: { at: THREE.Vector3; turn: THREE.Quaternion } | null = null;
}

const spot = new THREE.Vector3(), spin = new THREE.Quaternion(), from = new THREE.Vector3(), fromQ = new THREE.Quaternion();

function locate(h: Hold, b: Bearer, at: THREE.Vector3, turn: THREE.Quaternion) {
  if (h.posed) {
    h.posed = false; at.copy(h.at); turn.copy(h.turn);
    if (h.k >= 1 && !h.offer) {
      const L = (b.last ??= { at: new THREE.Vector3(), turn: new THREE.Quaternion() });
      spin.setFromAxisAngle(UP, -b.yaw);
      L.at.set(at.x - b.x, at.y - b.y, at.z - b.z).applyQuaternion(spin).divideScalar(h.scale);
      L.turn.multiplyQuaternions(spin, turn);
      b.size = h.scale;
    }
    return h.scale;
  }
  if (b.last) { at.copy(b.last.at); turn.copy(b.last.turn); } else restOf(h.kind, h.offer, at, turn);
  spin.setFromAxisAngle(UP, b.yaw);
  at.multiplyScalar(b.size).applyQuaternion(spin);
  at.x += b.x; at.y += b.y; at.z += b.z;
  turn.premultiply(spin);
  return b.size;
}

interface Source { at: THREE.Vector3; turn: THREE.Quaternion; size: number }

class Handover {
  readonly o: THREE.Group;
  private st: Stage;
  private p: Person;
  private kind: Keepsake;
  private take: Hold;
  private give: Hold | null = null;
  private src: Source | null;
  private car: Vehicle | null;
  private t = 0;
  private reach = 0;
  private wait = 0;
  private pass: number;
  private me = new Bearer();
  private them = new Bearer();
  private over = false;
  private away = 0;
  private run = (dt: number) => { this.tick(dt); return !this.over; };
  keep() { if (!this.over && this.st.world) { this.st.set.movers.delete(this.run); carryOn(this.st.world.w, this.st.world.chapter, this.p, this.o, this.run, () => this.end()); } }

  constructor(st: Stage, p: Person, kind: Keepsake, src: Source | null, car: Vehicle | null) {
    this.st = st; this.p = p; this.kind = kind; this.src = src; this.car = car;
    this.o = keepsake(kind);
    this.take = newHold(kind, false, this.live);
    const gap = st.d(p.at);
    if (!car && st.onFoot) {
      this.give = newHold(kind, true, this.live);
      this.reach = src ? 0.3 : 0;
      this.wait = src ? 0.15 : 0.3;
    }
    this.pass = car ? 0.45 : Math.min(0.8, 0.35 + Math.max(0, gap - 1.2) * 0.12);
    st.set.movers.add(this.run);
    if (!st.set.root.parent) st.ctx.scene.add(st.set.root);
    st.set.root.add(this.o);
    this.o.visible = false;
    this.bind();
  }

  private live = () => !this.over && !!this.o.parent?.parent;

  private bind() {
    const p = this.p, b = this.them, { actor, body } = p.holder, ped = pedOf(actor);
    b.body = actor ? ped?.view?.full ?? null : body;
    b.shown = !actor || !ped || !!ped.view;
    const o = b.body?.object;
    if (o) { b.x = o.position.x; b.y = o.position.y; b.z = o.position.z; b.yaw = o.rotation.y; if (!b.last) b.size = (b.body!.height || 1.78) / 1.78; }
    else { b.x = actor?.position.x ?? p.at[0]; b.y = actor?.position.y ?? p.y; b.z = actor?.position.z ?? p.at[1]; b.yaw = actor?.yaw ?? p.yaw; }
    holdOn(b.body, this.take);
    if (this.give) {
      const P = this.st.P, m = this.me, c = P.character;
      m.body = c?.object.visible && c.object.parent ? c : null;
      m.x = P.position.x; m.y = P.position.y; m.z = P.position.z;
      m.yaw = Math.atan2(m.x - b.x, m.z - b.z);
      m.size = (c?.height || 1.78) / 1.78;
      holdOn(m.body, this.give);
    }
  }

  private tick(dt: number) {
    const p = this.p;
    if ((p.retired && p.away) || p.seat) { this.end(); return; }
    this.t += dt;
    const go = this.reach + this.wait, land = go + this.pass;
    this.take.k = smooth((this.t - go + 0.1) / (this.pass + 0.1));
    this.take.t = Math.max(0, this.t - land);
    if (this.give) {
      this.give.k = smooth(this.t / Math.max(0.2, this.reach)) * (1 - smooth((this.t - go - 0.1) / 0.35));
      if (this.t > go + 0.5) { letGo(this.give); this.give = null; }
    }
    if (p.climbing && (this.away += dt) > 0.3) { this.end(); return; }
    this.bind();
  }

  private window(out: THREE.Vector3) {
    const v = this.car!, b = this.them, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const side = (b.x - v.position.x) * c - (b.z - v.position.z) * s >= 0 ? 1 : -1, w = side * v.size.x * 0.45;
    return out.set(v.position.x + w * c, v.position.y + Math.min(1.1, v.size.y * 0.7), v.position.z - w * s);
  }

  place(ctx: Ctx) {
    if (!this.live()) { this.end(); return; }
    const o = this.o, b = this.them, cam = ctx.camera.position;
    let size = locate(this.take, b, spot, o.quaternion);
    o.position.copy(spot);
    const go = this.reach + this.wait;
    if (this.t < go + this.pass) {
      let k0 = size;
      if (this.give) k0 = locate(this.give, this.me, from, fromQ);
      else if (this.car) { this.window(from); fromQ.copy(o.quaternion); }
      else if (this.src) { from.copy(this.src.at); fromQ.copy(this.src.turn); k0 = this.src.size; }
      if (this.t < go) {
        o.position.copy(from); o.quaternion.copy(fromQ); size = k0;
        if (this.src && this.give) {
          const e = smooth(this.t / this.reach);
          o.position.lerpVectors(this.src.at, from, e); o.position.y += Math.sin(e * Math.PI) * 0.25;
          o.quaternion.slerpQuaternions(this.src.turn, fromQ, e);
          size = this.src.size + (k0 - this.src.size) * e;
        } else if (!this.src) size *= smooth(this.t / 0.2);
      } else {
        const u = (this.t - go) / this.pass, e = smooth(u);
        o.position.lerpVectors(from, spot, e);
        o.position.y += Math.sin(u * Math.PI) * Math.min(0.4, 0.08 + from.distanceTo(spot) * 0.08);
        o.quaternion.slerp(fromQ, 1 - e);
        size = (k0 + (size - k0) * e) * (this.car ? 0.3 + 0.7 * smooth(u * 2) : 1);
      }
    } else if (this.give) this.give.posed = false;
    o.scale.setScalar(Math.max(0.01, size * (1 - smooth(this.away / 0.3))));
    if (this.kind === 'umbrella') {
      const open = smooth((this.take.t - 0.1) / 0.35), c = o.children[1];
      c.scale.set(0.1 + 0.9 * open, 2 - open, 0.1 + 0.9 * open);
    }
    o.visible = b.shown && Math.hypot(cam.x - b.x, cam.z - b.z) < FAR;
    o.updateMatrixWorld(true);
  }

  end() {
    if (this.over) return;
    this.over = true;
    letGo(this.take); if (this.give) letGo(this.give);
    this.o.removeFromParent();
    held.delete(this.p);
    active.delete(this);
  }
}

const held = new Map<Person, Handover>();
const active = new Set<Handover>();
const hooked = new WeakSet<object>();

function hook(ctx: Ctx) {
  const scene = ctx.scene;
  if (hooked.has(scene)) return;
  hooked.add(scene);
  const before = scene.onBeforeRender;
  scene.onBeforeRender = function (...args) {
    before.apply(this, args);
    if (active.size && args[2] === ctx.camera) for (const h of active) h.place(ctx);
  };
}

export const holding = (p: Person): THREE.Object3D | null => held.get(p)?.o ?? null;

export function passOn(st: Stage, p: Person | undefined, kind: Keepsake | undefined, from?: { lying?: { o: THREE.Object3D }; car?: Vehicle | null }): boolean {
  if (!p || !kind || !p.holder || !st.ctx.scene || !st.ctx.services.characters || p.seat || p.retired) return false;
  if (held.has(p)) return true;
  let src: Source | null = null;
  const lying = from?.lying;
  if (lying) {
    st.set.props = st.set.props.filter((q) => q.o !== lying.o);
    lying.o.removeFromParent();
  }
  if (lying?.o.visible) {
    const o = lying.o, size = o.scale.x;
    src = { at: new THREE.Vector3(0, 0.38 * size, -0.04 * size).applyQuaternion(o.quaternion).add(o.position), turn: o.quaternion.clone(), size: size * 1.1 };
  }
  hook(st.ctx);
  const h = new Handover(st, p, kind, src, from?.car ?? null);
  held.set(p, h); active.add(h);
  if (st.world) st.s.cleanup(() => h.keep());
  return true;
}
