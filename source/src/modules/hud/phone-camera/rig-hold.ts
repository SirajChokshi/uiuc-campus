import * as THREE from 'three/webgpu';

type Any = (...a: any[]) => any;

export class Hooks {
  private undo: (() => void)[] = [];

  around(o: object | null | undefined, k: string, wrap: (inner: Any) => Any) {
    const m = o as Record<string, Any> | null | undefined;
    if (!m || typeof m[k] !== 'function') return;
    const own = Object.hasOwn(m, k), raw = m[k], inner: Any = (...a) => raw.apply(o, a), outer = wrap(inner);
    let on = true;
    const run: Any = (...a) => (on ? outer(...a) : raw.apply(o, a));
    m[k] = run;
    this.undo.push(() => {
      on = false;
      if (m[k] !== run) return;
      if (own) m[k] = raw; else delete m[k];
    });
  }
  add(f: (() => void) | null | undefined) { if (f) this.undo.push(f); }
  release() {
    const list = this.undo.splice(0).reverse();
    for (const f of list) { try { f(); } catch (e) { console.warn('[phone] camera', e); } }
  }
}

export class Lens {
  pos = new THREE.Vector3();
  rot = new THREE.Quaternion();
  fov = 60;
  near = 0.1;
  read(c: THREE.PerspectiveCamera) { this.pos.copy(c.position); this.rot.copy(c.quaternion); this.fov = c.fov; this.near = c.near; return this; }
  write(c: THREE.PerspectiveCamera) {
    c.position.copy(this.pos); c.quaternion.copy(this.rot);
    if (c.fov !== this.fov || c.near !== this.near) { c.fov = this.fov; c.near = this.near; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
  holds(c: THREE.PerspectiveCamera) { return c.position.equals(this.pos) && c.quaternion.equals(this.rot); }
}

export class Borrowed {
  readonly game = new Lens();
  readonly ours = new Lens();
  private cam: THREE.PerspectiveCamera;
  private on = false;
  constructor(cam: THREE.PerspectiveCamera) { this.cam = cam; }

  give() {
    if (!this.on) return;
    this.on = false;
    const c = this.cam, g = this.game, o = this.ours;
    if (!o.holds(c)) { g.pos.copy(c.position); g.rot.copy(c.quaternion); }
    if (c.fov !== o.fov) g.fov = c.fov;
    if (c.near !== o.near) g.near = c.near;
    g.write(c);
  }
  take() { if (!this.on) this.game.read(this.cam); }
  show() { this.take(); this.ours.write(this.cam); this.on = true; }
}

export class Shown {
  private list: { o: THREE.Object3D; game: boolean; ours: boolean }[] = [];

  set(o: THREE.Object3D | null | undefined, v: boolean) {
    if (!o) return;
    for (const e of this.list) if (e.o === o) { e.ours = o.visible = v; return; }
    this.list.push({ o, game: o.visible, ours: v });
    o.visible = v;
  }
  give() {
    for (const e of this.list) if (e.o.visible === e.ours) e.o.visible = e.game;
    this.list.length = 0;
  }
}
