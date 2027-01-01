import type * as THREE from 'three/webgpu';
import { fadesFor, type Fades } from '../../core/popfade.ts';
import { dissolves, type Swap } from './popin/cost-fade.ts';
import { FadedIn, followPacing } from './popin/cost-shown.ts';


type Any = any;

const PATIENCE = 300;

const watched = new WeakMap<object, Handoff>();
let frame = 0, open = false;
const active = new Set<Handoff>();
const close = () => { open = false; for (const w of active) if (w.over()) w.finish(); };
let installed = false;
let fades: Fades = fadesFor(null);

export function watchDraws(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const r: Any = renderer, direct = r._renderObjectDirect;
  if (!direct || !r._objects?.get || !r._pipelines?.isReady) return;
  r._renderObjectDirect = function (object: Any, material: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) {
    const out = direct.call(r, object, material, s, cam, lights, group, clip, pass);
    if (cam !== camera || s !== scene) return out;
    if (!open) { open = true; frame++; queueMicrotask(close); }
    const w = watched.get(object);
    if (w) { const ro = r._objects.get(object, material, s, cam, lights, r._currentRenderContext, clip, pass); w.saw(!!r._pipelines.isReady(ro), object, ro); }
    return out;
  };
  installed = true;
  fades = fadesFor({ scene });
  followPacing(renderer);
}

export class Handoff {
  static get possible() { return installed; }
  readonly k: number;
  private old: THREE.Object3D;
  private next: THREE.Object3D;
  private frame = -1;
  private born = frame;
  private whole = false;
  hold = false;
  ended?: () => void;
  readonly finish: () => void;
  private fade: '' | 'fading' | 'over' = '';
  private faded: FadedIn | null = null;

  constructor(k: number, old: THREE.Object3D, next: THREE.Object3D, parent: THREE.Object3D, finish: () => void, swap?: Swap) {
    this.finish = finish; active.add(this);
    this.k = k; this.old = old; this.next = next;
    for (const m of old.children) m.castShadow = false;
    for (const m of next.children) watched.set(m, this);
    parent.add(old);
    if (!swap || !fades.on || !dissolves(swap.h, k, swap.to)) return;
    fades.swap(old, next, { keepShadows: true, done: () => { if (this.fade === 'fading') this.landed(); } });
    if (fades.busy(next)) { this.fade = 'fading'; this.faded = FadedIn.begin(); }
  }

  private landed() {
    if (!this.faded || this.faded.settle(frame)) { this.fade = 'over'; this.finish(); return; }
    this.fade = ''; this.frame = -1; this.whole = false; this.born = frame;
  }

  saw(drawn: boolean, part?: object, ro?: Any) {
    if (this.faded && part) {
      if (this.fade === 'fading') { this.faded.saw(part, ro, frame); return; }
      drawn &&= this.faded.drew(part);
    }
    if (this.frame !== frame) { this.frame = frame; this.whole = true; }
    if (!drawn) this.whole = false;
  }

  over() { if (this.hold) return false; if (this.fade) return this.fade === 'over'; return this.whole || frame > this.born + PATIENCE || frame > (this.frame < 0 ? this.born : this.frame) + 2; }

  end() {
    active.delete(this);
    if (this.fade === 'fading') { this.fade = 'over'; this.faded?.settle(frame); fades.finish(this.next); }
    this.ended?.();
    this.old.removeFromParent();
    for (const m of this.next.children) watched.delete(m);
  }
}
