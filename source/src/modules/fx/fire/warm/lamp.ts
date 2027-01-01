import * as THREE from 'three/webgpu';
import type { FireWorld } from '../layer.ts';

type Any = any;

const STRENGTH = 0.06;
const DIM = 0.1;
const REACH = 1.5;
const RUNS = 2;
const PATIENCE = 60;

export interface EngineLamps { live: boolean; awake: () => boolean }

export function engineLamps(): EngineLamps | null {
  const cut = (globalThis as Any).__cut, app = cut?.engine?.app, night = app?.rNight;
  if (!cut?.notes?.envlink || typeof night?.lampsAwake !== 'function') return null;
  return { live: !!cut.notes.envlink.active, awake: () => !!night.on || !!night.lampsAwake() };
}

const at = new THREE.Vector3(), ahead = new THREE.Vector3();

export class LampWarm {
  private movers = false;
  private scenery = false;
  private runs = 0;
  private tries = 0;
  private engine: () => EngineLamps | null;
  constructor(engine: () => EngineLamps | null = engineLamps) { this.engine = engine; }

  get ready() { return this.movers && (this.scenery || !this.engine()?.live); }

  around(w: FireWorld, draw: () => void, skipped: () => boolean = () => false) {
    const lamp = w.lamp;
    if (!lamp || this.ready) { if (!lamp) this.movers = this.scenery = true; draw(); return; }
    const cam = w.ctx.camera;
    cam.getWorldPosition(at);
    at.addScaledVector(cam.getWorldDirection(ahead), 4);
    const backs: (() => void)[] = [];
    const lights = new Set<Any>([lamp]);
    for (const o of w.root.children as Any[]) if (o.isPointLight) lights.add(o);
    for (const l of lights) {
      if (l.parent && l.visible && l.intensity > 0.05) continue;
      backs.push(this.lend(l, w.root));
    }
    const u = w.uniforms.lights[0];
    if (u && !(u.color.value.w > 0)) {
      const a = u.at.value.clone(), c = u.color.value.clone();
      u.at.value.set(at.x, at.y, at.z, REACH);
      u.color.value.set(1, 0.42, 0.1, 0.01);
      backs.push(() => { u.at.value.copy(a); u.color.value.copy(c); });
    }
    try { draw(); } finally { for (const b of backs) b(); }
    if (skipped()) return;
    this.movers = true;
    const e = this.engine();
    if (!e) { this.scenery = true; return; }
    if (!e.live) return;
    if (e.awake()) this.runs++;
    if (this.runs >= RUNS || ++this.tries >= PATIENCE) this.scenery = true;
  }

  private lend(l: Any, root: THREE.Object3D) {
    const parent = l.parent, visible = l.visible, intensity = l.intensity, distance = l.distance, scenery = l.userData.scenery;
    const color = l.color.clone(), pos = l.position.clone();
    l.color.multiplyScalar(DIM);
    l.userData.scenery = 1;
    l.intensity = STRENGTH; l.distance = REACH; l.visible = true;
    l.position.copy(at);
    l.updateMatrixWorld(true);
    if (!parent) root.add(l);
    return () => {
      l.color.copy(color); l.position.copy(pos);
      l.intensity = intensity; l.distance = distance; l.visible = visible;
      if (scenery === undefined) delete l.userData.scenery; else l.userData.scenery = scenery;
      l.updateMatrixWorld(true);
      if (!parent) l.removeFromParent();
    };
  }
}
