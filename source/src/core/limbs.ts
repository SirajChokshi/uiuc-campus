import * as THREE from 'three/webgpu';


export const DRAWN = 0, GROUPED = 1, LINK = 2, FOREIGN = 3;

type Linked = THREE.Object3D & { _limb?: Limb; isClippingGroup?: boolean; isBundleGroup?: boolean };
const LEAF: readonly Limb[] = [];

export class Limb {
  o: THREE.Object3D;
  layers: THREE.Layers;
  kind: number;
  kids: readonly Limb[] = LEAF;
  up: Limb | null = null;
  live = false;
  private moved: boolean;
  private owed = false;

  private constructor(o: THREE.Object3D, kind: number) { this.o = o; this.layers = o.layers; this.kind = kind; this.moved = kind !== FOREIGN; }

  static follow(scene: THREE.Object3D) {
    hook();
    const l = ((scene as Linked)._limb ??= new Limb(scene, LINK));
    l.live = true;
    return l;
  }

  sync() { this.refresh(); return this.kids; }

  changed() {
    if (this.moved || this.kind === FOREIGN) return;
    this.moved = true;
    for (let u = this.up; u !== null && !u.owed && !u.moved; u = u.up) u.owed = true;
  }

  private get bare() { return this.kids.length === 0 && (this.kind === GROUPED || this.kind === LINK); }

  private refresh() {
    if (this.moved) { this.relink(); return; }
    if (!this.owed) return;
    this.owed = false;
    const K = this.kids;
    for (let i = 0; i < K.length; i++) {
      const k = K[i];
      if (!k.moved && !k.owed) continue;
      k.refresh();
      if (k.bare) { this.relink(); return; }
    }
  }

  private relink() {
    const ch = this.o.children as Linked[], was = this.kids;
    let out: Limb[] | null = null;
    this.moved = this.owed = false;
    for (let i = 0; i < ch.length; i++) {
      const k = Limb.of(ch[i]);
      if (k === null) continue;
      k.up = this; k.live = true;
      (out ??= []).push(k);
    }
    for (let i = 0; i < was.length; i++) { const k = was[i]; if (k.up === this && (k.o.parent !== this.o || k.bare)) k.drop(); }
    this.kids = out ?? LEAF;
  }

  private drop() {
    const was = this.kids;
    for (let i = 0; i < was.length; i++) if (was[i].up === this) was[i].drop();
    this.kids = LEAF; this.up = null; this.live = false; this.owed = false; this.moved = this.kind !== FOREIGN;
  }

  private static of(o: Linked): Limb | null {
    let l = o._limb;
    if (l === undefined) {
      const kind = kindOf(o);
      if ((kind === GROUPED || kind === LINK) && o.children.length === 0) return null;
      l = new Limb(o, kind);
    } else if (l.up !== null && l.up.o !== o.parent) l.drop();
    l.refresh();
    if (l.bare) { l.drop(); return null; }
    o._limb = l;
    return l;
  }
}

function kindOf(o: Linked) {
  const t = o.type;
  if (t === 'Mesh') return DRAWN;
  if (t === 'Group') return o.isClippingGroup || o.isBundleGroup ? FOREIGN : GROUPED;
  return t === 'Object3D' || t === 'Bone' ? LINK : FOREIGN;
}

function changed(o: THREE.Object3D) {
  for (let n = o as Linked | null; n; n = n.parent) {
    const l = n._limb;
    if (l !== undefined && l.live) { l.changed(); return; }
  }
}

let hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  const P = THREE.Object3D.prototype as unknown as Record<string, (...a: THREE.Object3D[]) => THREE.Object3D>;
  for (const k of ['add', 'remove', 'attach']) {
    const was = P[k];
    P[k] = function (this: THREE.Object3D, a: THREE.Object3D) {
      const r = arguments.length === 1 ? was.call(this, a) : was.apply(this, arguments as unknown as THREE.Object3D[]);
      changed(this);
      return r;
    };
  }
}
