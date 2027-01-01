import * as THREE from 'three/webgpu';
import { wakeMatrix } from '../../../core/matrices.ts';
import type { Steps } from '../hero-pace.ts';
import type { Seat } from './walkin-dh-open-leaf.ts';
import { before, hingeAt, refitOf, type Refit } from './walkin-dh-frame-leaf.ts';
import type { Raised } from './walkin-dh-open-lift.ts';
import { dropRest, follow, piece, rest, triCount } from './walkin-leaf-cut.ts';
import type { Found } from './walkin-leaf-find.ts';
import { untrimmed, worldOf, type Source } from './walkin-leaf-near.ts';
import type { Skin } from './walkin-leaf-skin.ts';
import { TURN } from './walkin-leaf-sweep.ts';

interface Cut { src: THREE.Mesh; was: THREE.BufferGeometry; now: THREE.BufferGeometry | null; shown: boolean; cut: boolean }
export interface Paced { drew(o: object): boolean; waited(o: object): boolean }
const PATIENCE = 6;
interface Twin { m: THREE.Mesh; src: THREE.Mesh; leaf: number; own: boolean; rest: THREE.Matrix4; back: THREE.Matrix4 }

const M = new THREE.Matrix4(), T = new THREE.Matrix4(), N = new THREE.Matrix4();

function twinOf(src: THREE.Mesh, g: THREE.BufferGeometry, moves: boolean) {
  const m = new THREE.Mesh(g, src.material);
  m.name = `${moves ? 'walkin-leaf' : 'leaf-rest'}:${src.name}`;
  m.userData = { ...src.userData, ...(moves ? { walkinLeaf: true } : { walkinRest: true }), noOcclude: true };
  m.castShadow = src.castShadow; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder;
  m.layers.mask = src.layers.mask; m.frustumCulled = src.frustumCulled;
  m.customDepthMaterial = src.customDepthMaterial; m.customDistanceMaterial = src.customDistanceMaterial;
  m.matrixAutoUpdate = false; m.matrix.copy(src.matrix); m.matrixWorld.copy(src.matrixWorld);
  m.raycast = () => {};
  return m;
}

export class Rig {
  readonly F: Found;
  private cuts: Cut[] = [];
  private twins: Twin[] = [];
  private on = false;
  private dead = false;
  skin: Skin | null = null;
  private dressed = false;
  private paced: Paced | undefined; private waited = 0;
  side = 1;
  k = 0;
  readonly turnIn: number[]; readonly turnOut: number[];
  seat: Seat | null = null;
  private fit: Refit | null = null;
  raised: Raised | null = null;
  private plain: { cuts: Cut[]; twins: Twin[] } | null = null;

  get open() { return this.on && (!this.raised || this.k > 0); }

  lift(R: Raised | null) {
    if (R === this.raised || this.on || this.dead) { if (R !== this.raised) for (const c of R?.cuts ?? []) c.g.dispose(); return; }
    if (this.plain) {
      for (const c of this.cuts) if (c.now && !this.plain.cuts.some((q) => q.now === c.now)) dropRest(c.now);
      for (const t of this.twins) if (!this.plain.twins.includes(t)) t.m.geometry.dispose();
      ({ cuts: this.cuts, twins: this.twins } = this.plain); this.plain = null;
    }
    this.raised = R;
    if (!R) return;
    this.plain = { cuts: this.cuts, twins: this.twins };
    const gone = new Map<THREE.Mesh, Set<number>>();
    for (const [S, g] of this.F.gone) gone.set(S.mesh, g);
    const by = new Map(R.cuts.map((c) => [c.src.mesh, c]));
    this.cuts = this.cuts.filter((c) => !by.has(c.src));
    this.twins = this.twins.filter((t) => t.leaf >= 0 || !by.has(t.src));
    for (const c of R.cuts) {
      const src = c.src.mesh, all = new Set([...(gone.get(src) ?? []), ...c.gone]);
      this.cuts.push({ src, was: c.src.g, now: all.size >= triCount(c.src.g) ? null : rest(c.src.g, all), shown: true, cut: false });
      if (src.matrixAutoUpdate) src.updateMatrix();
      this.twins.push({ m: twinOf(src, c.g, false), src, leaf: -1, own: true, rest: src.matrix.clone(), back: src.parent!.matrixWorld.clone().invert() });
    }
  }

  constructor(F: Found) { this.F = F; this.turnIn = F.leaves.map((l) => l.turnIn ?? TURN); this.turnOut = F.leaves.map((l) => l.turnOut ?? TURN); }

  static *build(F: Found): Steps<Rig> {
    const R = new Rig(F), whole = new Set<Source>();
    for (const [S, gone] of F.gone) {
      const all = gone.size >= triCount(S.g);
      const mine = F.shares.filter((s) => s.src === S);
      if (all && mine.length === 1 && mine[0].leaf >= 0 && !mine[0].cut.length && !mine[0].backs.length) whole.add(S);
      R.cuts.push({ src: S.mesh, was: S.g, now: all ? null : rest(S.g, gone), shown: true, cut: false });
      yield;
    }
    for (const s of F.shares) {
      const src = s.src.mesh, own = !whole.has(s.src);
      const g = own ? piece(s.src.g, s.tris, s.cut, s.backs, s.cutBacks) : s.src.g;
      if (src.matrixAutoUpdate) src.updateMatrix();
      R.twins.push({ m: twinOf(src, g, s.leaf >= 0), src, leaf: s.leaf, own, rest: src.matrix.clone(), back: src.parent!.matrixWorld.clone().invert() });
      yield;
    }
    return R;
  }

  get draws() { return this.twins.length - this.cuts.filter((c) => !c.now).length; }
  get hung() { return this.on; }

  hang(paced?: Paced) {
    if (this.on) return true;
    if (this.dead || this.cuts.some((c) => c.src.geometry !== c.was || !c.src.parent || !c.src.visible)) return false;
    this.paced = paced; this.waited = 0;
    for (const c of this.cuts) { c.shown = c.src.visible; this.trim(c); }
    for (const t of this.twins) {
      t.m.material = t.src.material; t.m.layers.mask = t.src.layers.mask; t.m.renderOrder = t.src.renderOrder;
      t.m.castShadow = t.src.castShadow; t.m.receiveShadow = t.src.receiveShadow;
      t.rest.copy(t.src.matrix); t.back.copy(t.src.parent!.matrixWorld).invert();
      t.m.matrix.copy(t.rest); t.m.matrixWorldNeedsUpdate = true; wakeMatrix(t.m);
      t.src.parent!.add(t.m);
    }
    this.on = true;
    if (this.raised) this.pose(0);
    return true;
  }

  pose(k: number) {
    if (!this.on) return;
    const F = this.F;
    this.k = k;
    this.sync();
    const R = (this.fit = k > 0 ? refitOf(F, this.seat) : null);
    for (let l = -1; l < F.leaves.length; l++) {
      if (l < 0) M.identity(); else if (R) { this.move(l, k, M); M.multiply(before(F, R, l, N)); } else { this.move(l, k, M); const S = this.seat; if (S?.dy) { const y = F.f.y + Math.min(F.y0, 0); M.premultiply(T.makeScale(1, S.k, 1).setPosition(0, y + S.dy - y * S.k, 0)); } }
      for (const t of this.twins) {
        if (t.leaf !== l) continue;
        if (t.m.material !== t.src.material) t.m.material = t.src.material;
        if (l < 0) continue;
        t.m.matrix.multiplyMatrices(t.src.parent!.matrixWorld, t.rest).premultiply(M).premultiply(t.back);
        t.m.matrixWorldNeedsUpdate = true; wakeMatrix(t.m);
      }
    }
    if (this.skin || this.dressed) this.dress();
  }

  private dress() {
    const on = !!this.skin?.live;
    if (on !== this.dressed) { this.dressed = on; this.skin?.show(on); for (const t of this.twins) if (t.leaf >= 0) t.m.visible = !on; }
    if (on) this.skin!.pose(this.side, this.side < 0 ? this.turnIn : this.turnOut, this.k, M);
  }

  private trim(c: Cut) { c.cut = true; if (c.now) { follow(c.now); c.src.geometry = c.now; untrimmed.set(c.src, c.was); } else c.src.visible = false; }
  private untrim(c: Cut) {
    if (!c.cut) return;
    c.cut = false; untrimmed.delete(c.src);
    if (!c.now) c.src.visible = c.shown; else if (c.src.geometry === c.now) c.src.geometry = c.was;
  }

  sync() {
    if (!this.on) return;
    for (const t of this.twins) if (t.m.material !== t.src.material) t.m.material = t.src.material;
    for (const c of this.cuts) if (c.cut && c.now) follow(c.now);
    if (this.skin && this.skin.live !== this.dressed) this.dress();
    const P = this.paced;
    if (!P) return;
    const late = ++this.waited <= PATIENCE;
    let all = true;
    for (const c of this.cuts) {
      const held = late && P.drew(c.src) && this.twins.some((t) => t.src === c.src && P.waited(t.m));
      if (held) { this.untrim(c); all = false; } else if (!c.cut) this.trim(c);
    }
    if (all && (!late || this.twins.every((t) => P.drew(t.m)))) this.paced = undefined;
  }

  private move(l: number, k: number, out: THREE.Matrix4) {
    const F = this.F, L = F.leaves[l], f = F.f, R = this.fit, w = (L.s1 - L.s0) * (R?.k ?? 1);
    if (F.kind === 'slide') {
      const run = L.side * w * 0.92 * k, step = -Math.min(1, k * 6) * (F.half * 2 + 0.03);
      return out.makeTranslation(-f.nz * run + f.nx * step, 0, f.nx * run + f.nz * step);
    }
    const h = worldOf(f, R ? hingeAt(F, R, l) : L.side < 0 ? L.s0 : L.s1, 0, F.a + this.side * F.half);
    const ux = -f.nz * -L.side, uz = f.nx * -L.side;
    const dir = Math.sign(uz * f.nx - ux * f.nz) * this.side;
    return out.makeTranslation(h.x, 0, h.z).multiply(T.makeRotationY(dir * (this.side < 0 ? this.turnIn[l] : this.turnOut[l]) * k)).multiply(T.makeTranslation(-h.x, 0, -h.z));
  }

  drop() {
    if (!this.on) return;
    this.on = false; this.k = 0;
    if (this.dressed) { this.dressed = false; this.skin?.show(false); for (const t of this.twins) t.m.visible = true; }
    for (const t of this.twins) t.m.removeFromParent();
    for (const c of this.cuts) this.untrim(c);
  }

  dispose() {
    this.drop();
    this.lift(null);
    if (this.dead) return;
    this.dead = true;
    this.skin?.dispose(); this.skin = null;
    for (const c of this.cuts) if (c.now) dropRest(c.now);
    for (const t of this.twins) if (t.own) t.m.geometry.dispose();
    this.cuts = []; this.twins = [];
  }
}
