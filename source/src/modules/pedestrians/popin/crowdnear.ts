
import type * as THREE from 'three/webgpu';
import { fadesFor, type Fades } from '../../../core/popfade.ts';
import type { Fading, Held } from '../../../core/popfade-gpu.ts';
import type { Ctx } from '../../../core/types.ts';

export const OUT = 0.3, IN = 0.35;
const HOLD = 0.4;
const PATIENCE = 0.35;
const MOST = 4;

interface Body { object: THREE.Object3D }
interface Walker { view: unknown; alive?: boolean }
interface Entry {
  a: Walker; c: Body;
  hide: boolean;
  owed: boolean; fading: boolean;
  held: Held | null;
  t: number; waited: number; seen: number;
}

const bodyOf = (a: Walker) => (a.view as { full: Body | null } | null)?.full ?? null;

const shareOf = (h: Held) => (h.waiting ? (h.arriving ? 0 : 1) : 1 - Math.abs(h.code));

function firstHeld(o: THREE.Object3D): Held | null {
  const h = (o as Fading)._fade;
  if (h) return h;
  for (const c of o.children) { const k = firstHeld(c); if (k) return k; }
  return null;
}
function covers(o: THREE.Object3D, h: Held | null): boolean {
  if ((o as THREE.Mesh).isMesh && o.visible && (o as Fading)._fade !== h) return false;
  for (const c of o.children) if (!covers(c, h)) return false;
  return true;
}
function plainLayers(o: THREE.Object3D) {
  const m = (o as THREE.Mesh).material as THREE.Material | undefined;
  if (m?.transparent && m.userData.popfade === undefined) m.userData.popfade = false;
  for (const c of o.children) plainLayers(c);
}
function unlight(o: THREE.Object3D) {
  o.castShadow = false;
  for (const c of o.children) unlight(c);
}

export class NearFades {
  private fades: Fades;
  private ctx: Pick<Ctx, 'scene' | 'camera'>;
  private live = new Map<Walker, Entry>();
  private frame = 0;
  private moving = 0;
  private hooked = false;

  constructor(ctx: Pick<Ctx, 'scene' | 'camera'>, fades: Fades = fadesFor(ctx)) { this.ctx = ctx; this.fades = fades; }

  get any() { return this.live.size > 0; }

  hides(a: Walker, c: Body) { const e = this.live.get(a); return !!e && e.c === c && e.hide; }

  begin() { this.frame++; }

  keep(a: Walker, c: Body, hide: boolean, dt: number) {
    let e = this.live.get(a);
    if (e && e.c !== c) { this.drop(e); e = undefined; }
    if (!e) {
      if (!hide) { c.object.visible = true; return; }
      this.live.set(a, (e = { a, c, hide: false, owed: false, fading: false, held: null, t: 0, waited: 0, seen: 0 }));
      this.go(e, true);
    }
    e.seen = this.frame; e.t += dt;
    if (!e.owed && !e.fading && hide !== e.hide && (hide || e.t >= HOLD)) this.go(e, hide);
    if (e.fading && e.held?.waiting && (e.waited += dt) > PATIENCE) this.fades.finish(c.object);
    if (!e.owed && !e.fading && !e.hide) { this.live.delete(a); c.object.visible = true; return; }
    c.object.visible = e.owed || e.fading || !e.hide;
  }

  end(dt: number) {
    if (!this.live.size) return;
    for (const e of this.live.values()) {
      if (e.seen === this.frame) continue;
      if (e.a.alive === false || bodyOf(e.a) !== e.c || !e.c.object.parent) this.drop(e);
      else this.keep(e.a, e.c, false, dt);
    }
  }

  private go(e: Entry, hide: boolean) {
    e.hide = hide; e.t = e.waited = 0;
    if (!this.fades.on || this.moving >= MOST) return;
    e.owed = true; this.moving++;
    this.hook();
  }

  private drop(e: Entry) {
    this.live.delete(e.a);
    if (e.owed || e.fading) this.moving--;
    const fading = e.fading;
    e.owed = e.fading = false; e.held = null;
    if (fading) this.fades.finish(e.c.object);
  }

  private hook() {
    if (this.hooked) return;
    this.hooked = true;
    const scene = this.ctx.scene, before = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      before.apply(scene, args);
      if (this.moving && args[2] === this.ctx.camera) this.draw();
    };
  }

  private draw() {
    for (const e of this.live.values()) {
      const o = e.c.object;
      if (!e.owed && !e.fading) continue;
      if (!o.parent || bodyOf(e.a) !== e.c) { this.drop(e); continue; }
      if (e.fading && !covers(o, e.held)) {
        const again = !e.hide && !!e.held?.waiting;
        if (again) { e.fading = false; e.owed = true; }
        this.fades.finish(o);
      }
      if (e.owed) this.start(e);
      if (e.fading && e.held && shareOf(e.held) < 0.5) unlight(o);
    }
  }

  private start(e: Entry) {
    const o = e.c.object, hide = e.hide;
    e.owed = false; e.fading = true; e.held = null;
    plainLayers(o);
    const opts = {
      seconds: hide ? OUT : IN, keepShadows: true, covers: true,
      done: () => {
        if (!e.fading) return;
        e.fading = false; e.held = null; this.moving--;
        o.visible = !hide;
      },
    };
    if (hide) this.fades.vanish(o, opts); else this.fades.appear(o, opts);
    if (e.fading) e.held = firstHeld(o);
  }
}
