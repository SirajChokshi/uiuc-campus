import * as THREE from 'three/webgpu';
import { keptLook } from '../people-pdata9/persona.ts';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';

type N = any;
const T: N = TSL;

function cloneMaterial<M extends THREE.Material>(src: M): M {
  const c = src.clone() as M;
  const from = src as unknown as Record<string, unknown>, to = c as unknown as Record<string, unknown>;
  for (const k of Object.keys(from)) if (!(k in to) && k !== '_listeners') to[k] = from[k];
  return c;
}

const WHOLE = new THREE.Vector2(1, 0);
const MOST = 4;

const state = T.uniform(new THREE.Vector2(1, 0)).onObjectUpdate(({ object }: { object?: THREE.Object3D }) => (object?.userData.doorFade as THREE.Vector2 | undefined) ?? WHOLE);

const depth = T.modelWorldMatrixInverse.mul(T.vec4(T.positionWorld, 1)).z;
const ahead = T.clamp(depth.mul(state.y).mul(2), -1, 1);
const mask = T.interleavedGradientNoise(T.screenCoordinate.xy).lessThan(state.x.add(ahead.mul(T.sin(state.x.mul(Math.PI))).mul(0.3)));


interface Ghost {
  c: Character;
  fade: THREE.Vector2;
  wait: number;
  ready: boolean;
  ending: boolean;
  meshes: Set<THREE.Mesh>;
  source: Map<THREE.Mesh, THREE.Material>;
}

export class Fader {
  private ctx: Ctx;
  private ghosts = new Map<Agent, Ghost>();
  private spare: Character[] = [];
  private faded = new Map<THREE.Material, THREE.Material | null>();
  private hooked = false;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  bodyOf(a: Agent) { return this.ghosts.get(a)?.c ?? null; }

  show(a: Agent, alpha: number, dt: number, sweep = 0): boolean | null {
    let g = this.ghosts.get(a);
    if (!g) {
      const made = this.make(a);
      if (!made) return null;
      g = made;
    }
    g.ending = false;
    if (!g.ready && (g.wait += dt) > 0.5) g.ready = true;
    const ready = g.ready;
    g.fade.set(ready ? alpha : 0, sweep);
    this.pose(g, a, dt);
    this.dress(g);
    return ready;
  }

  end(a: Agent, hold: boolean) {
    const g = this.ghosts.get(a);
    if (!g) return;
    if (!hold) { this.drop(a); return; }
    g.fade.set(1, 0); g.ending = true; g.wait = 0.5;
    this.undress(g);
  }

  drop(a: Agent) {
    const g = this.ghosts.get(a);
    if (!g) return;
    this.undress(g);
    this.ghosts.delete(a);
    g.c.object.removeFromParent();
    if (this.spare.length < 2) this.spare.push(g.c); else g.c.dispose();
  }

  update(dt: number, drawn: (a: Agent) => boolean, active: (a: Agent) => boolean) {
    if (!this.ghosts.size) return;
    for (const [a, g] of this.ghosts) {
      if (!a.alive || (!g.ending && !active(a))) this.drop(a);
      else if (g.ending) { if ((g.wait -= dt) <= 0 || drawn(a)) this.drop(a); else this.pose(g, a, dt); }
    }
  }

  private make(a: Agent): Ghost | null {
    const ch = this.ctx.services.characters;
    if (!ch || this.ghosts.size >= MOST) return null;
    let c = this.spare.pop();
    const look = keptLook(a);
    if (c) c.setAppearance(look); else c = ch.create(look);
    if (!c?.object) return null;
    c.lookAt?.(null); c.oneShot?.(null);
    c.play(a.anim, a.speed);
    c.update(1.5);
    const g: Ghost = { c, fade: new THREE.Vector2(1, 0), wait: 0, ready: !!this.ctx.config.capture, ending: false, meshes: new Set(), source: new Map() };
    this.pose(g, a, 0);
    this.ctx.scene.add(c.object);
    this.ghosts.set(a, g);
    this.hook();
    return g;
  }

  private hook() {
    if (this.hooked) return;
    this.hooked = true;
    const scene = this.ctx.scene, before = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      before.apply(scene, args);
      if (this.ghosts.size) for (const g of this.ghosts.values()) if (!g.ending) this.dress(g);
    };
  }

  private pose(g: Ghost, a: Agent, dt: number) {
    const o = g.c.object, p = a.position;
    o.position.set(p.x, p.y, p.z); o.rotation.y = a.yaw;
    if (dt > 0) { g.c.play(a.anim, a.speed); g.c.update(dt); }
  }

  private dress(g: Ghost) {
    g.c.object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      let src = g.source.get(m);
      if (!src) {
        src = m.material as THREE.Material;
        const f = Array.isArray(src) ? null : this.fadeOf(src);
        if (!f) {
          m.visible = g.fade.x > 0.5;
          g.meshes.add(m);
          return;
        }
        g.source.set(m, src);
        m.material = f;
        let calls = 0;
        m.onBeforeRender = (r) => { calls = (r.info.render as N).drawCalls; };
        m.onAfterRender = (r, _s, cam) => { if (cam === this.ctx.camera && (r.info.render as N).drawCalls > calls) g.ready = true; };
      }
      m.castShadow = false;
      m.userData.doorFade = g.fade;
    });
  }

  private undress(g: Ghost) {
    const none = THREE.Object3D.prototype;
    for (const [m, src] of g.source) { m.material = src; delete m.userData.doorFade; m.onBeforeRender = none.onBeforeRender; m.onAfterRender = none.onAfterRender; }
    for (const m of g.meshes) m.visible = true;
    g.source.clear(); g.meshes.clear();
  }

  private fadeOf(src: THREE.Material): THREE.Material | null {
    let f = this.faded.get(src);
    if (f !== undefined) return f;
    const s = src as THREE.MeshStandardNodeMaterial;
    f = null;
    if (s.isNodeMaterial && !s.transparent) {
      try {
        const c = cloneMaterial(s);
        c.maskNode = s.maskNode ? (s.maskNode as N).and(mask) : mask;
        f = c;
        src.addEventListener('dispose', () => { this.faded.delete(src); c.dispose(); });
      } catch (e) { console.warn('[doorways] fade', e); }
    }
    this.faded.set(src, f);
    return f;
  }
}
