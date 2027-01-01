import * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import type {} from '../audio/api.ts';
import type {} from '../dressing/api.ts';
import type { Breakable, PropBroken } from './api.ts';
import type { Arena } from './arena.ts';
import { buildItem, type SignQuad } from './build-props.ts';
import { quenchedColours } from './douse.ts';
import { carriers } from './lamp-release.ts';
import type { Library } from './library.ts';
import { buildBarrier } from './build-props.ts';
import { Gaps, baysOf, canLift, copiedBays, drawnBy, type Batches } from './loose-fence.ts';
import { Mesh, type MeshData } from './mesh.ts';
import type { Model } from './model.ts';
import type { Barrier, Item } from './props.ts';
import type { Civic } from './realism/civic.ts';
import { itemSpec, marksOf } from './realism/civic-models.ts';
import type { Labels, SignAtlas } from './signs.ts';
import { StandIn } from './standin.ts';
import { Topple, type Fallen, type Hull, type Piece, type Stage } from './topple.ts';

type Folded = { arena: Arena; pos: Float32Array; open: (() => void)[] };

interface Parts { M: Model; lib: Library; labels: Labels; atlas: SignAtlas; solid: Arena; signs: Arena; civic?: Civic; trails?: { baked: Batches } }

function local(d: MeshData, inv: THREE.Matrix4, out: boolean) {
  const g = new THREE.BufferGeometry(), n = new THREE.Matrix3().getNormalMatrix(inv), v = new THREE.Vector3(), count = d.pos.length / 3;
  const pos = new Float32Array(d.pos.length), nor = new Float32Array(d.pos.length);
  for (let i = 0; i < count; i++) {
    v.fromArray(d.pos, i * 3).applyMatrix4(inv).toArray(pos, i * 3);
    v.set(d.nor[i * 3], d.nor[i * 3 + 1], d.nor[i * 3 + 2]).applyMatrix3(n).normalize().toArray(nor, i * 3);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('wcol', new THREE.BufferAttribute(out ? quenchedColours(d.col) : d.col, 4, true));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

const knockOf = (p: Breakable) => (p.material === 'metal' ? (p.post ? 'hit_pole' : 'hit_hollow') : p.material === 'stone' ? 'hit_mass' : 'hit_plastic');

function slice(M: Model, b: Barrier, [a, c]: [XZ, XZ]) {
  const m = new Mesh(M.t);
  buildBarrier(m, M.t, { ...b, pts: [a, c] });
  return m.data();
}

function fold(list: Folded[]) { for (const r of list) { const open = r.arena.fold(r.pos); if (open) r.open.push(open); } }

export class ToppleView implements Stage {
  topple: Topple;
  private ctx: Ctx; private w: Parts;
  private root = new THREE.Group();
  private drawn: Set<Item | Barrier>;
  private gaps: Gaps | undefined;
  private folded = new Set<Folded[]>();
  private fresh = false;
  private writing = new Set<() => void>();
  private frustum = new THREE.Frustum(); private clip = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 3);
  private framed = false;
  private carries?: (it: Item) => boolean;
  douse?: (it: Item, out: boolean) => void;

  constructor(ctx: Ctx, w: Parts) {
    this.ctx = ctx; this.w = w;
    const all = [...w.M.F.items, ...w.M.F.barriers];
    this.drawn = new Set(w.lib.drawn.map((i) => all[i]).filter(Boolean));
    if (w.trails) this.gaps = new Gaps(w.trails.baked);
    this.root.name = 'world.loose';
    ctx.scene.add(this.root);
    this.topple = new Topple(ctx.physics, this);
  }

  model(o: Item | Barrier) {
    if (o.kind === 'post_lamp' && (this.carries ??= carriers(this.w.M.F))(o as Item)) return '';
    if (this.drawn.has(o)) return this.w.lib.modelOf(o);
    return 'pts' in o && !canLift(this.w.M, o, !!this.gaps) ? '' : undefined;
  }

  panels(b: Barrier) {
    return this.drawn.has(b) ? copiedBays(b, this.w.lib.copiesOf(b).map((c) => c.o)) : baysOf(this.w.M, b);
  }
  holds(o: Item) { return o.kind === 'post_lamp' && !!this.ctx.services.dressing?.near(o.x, o.z, 0.3).some((d) => /banner|basket/.test(d.kind)); }

  striker() { const p = this.ctx.services.player; return p?.mode === 'drive' ? p.vehicle : null; }

  take(p: Piece): Fallen {
    const { lib, labels, atlas, solid, signs, M } = this.w;
    const view = new THREE.Group(), inner = new THREE.Group();
    view.name = 'world.loose';
    const frame = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y, p.z), inv = frame.clone().invert();
    inv.decompose(inner.position, inner.quaternion, inner.scale);
    view.add(inner);
    const undo: (() => void)[] = [], box = new THREE.Box3();
    const lamp = p.kind === 'post_lamp';
    const baked = (d: MeshData, mat: THREE.Material, shadow: boolean) => {
      const g = local(d, inv, lamp && mat === solid.mesh.material), o = new THREE.Mesh(g, mat);
      o.receiveShadow = true; o.castShadow = shadow && this.ctx.renderer.shadowMap.enabled; o.name = 'world.loose';
      view.add(o); box.union(g.boundingBox!);
      undo.push(() => g.dispose());
    };
    const faces = (quads: SignQuad[]) => {
      const d = quads.length ? atlas.data(quads) : null;
      if (d) undo.push(() => atlas.release(d));
      return d;
    };

    if (this.drawn.has(p.owner)) {
      const copies = lib.copiesOf(p.owner).filter(({ o }) => !p.span || Math.hypot(o.x - p.x, o.z - p.z) < 0.05);
      for (const c of copies) {
        const copy = new StandIn(c, inner);
        copy.measure(inv, box); lib.hide(c, true);
        const drop = lib.loose.watch(copy);
        undo.push(() => { drop(); lib.hide(c, false); });
      }
      let n = 0;
      const write = () => {
        const quads = lib.loose.labels(p.owner);
        if (quads.length === n) return;
        const more = quads.slice(n), d = faces(more);
        n = quads.length;
        if (d) { baked(d, atlas.mat, false); labels.hide(more, true); undo.push(() => labels.hide(more, false)); }
      };
      write(); this.writing.add(write); undo.push(() => this.writing.delete(write));
    } else if (p.span && this.gaps && drawnBy(M, (p.owner as unknown as Barrier))) {
      const bay = this.gaps.take(M, (p.owner as unknown as Barrier), p.span, this.ctx.renderer.shadowMap.enabled);
      for (const m of bay.meshes) { inner.add(m); box.union(m.geometry.boundingBox!.clone().applyMatrix4(inv)); }
      undo.push(bay.free);
    } else {
      const it = p.owner, loose = p.span ? null : this.w.civic?.detach(it, lamp), quads: SignQuad[] = [];
      let body: MeshData | null = null;
      if (p.span) body = slice(M, (p.owner as unknown as Barrier), p.span);
      else if (loose) {
        marksOf(itemSpec(it), it, quads, []);
        view.add(loose.mesh); box.union(loose.mesh.geometry.boundingBox!); undo.push(loose.free);
      } else { const m = new Mesh(M.t); buildItem(m, quads, it, 0); body = m.data(); }
      const f: Folded[] = [];
      for (const [d, arena] of [[body, solid], [faces(quads), signs]] as const) if (d) {
        baked(d, arena.mesh.material as THREE.Material, arena === solid);
        f.push({ arena, pos: d.pos, open: [] });
      }
      fold(f); this.folded.add(f);
      undo.push(() => { this.folded.delete(f); for (const r of f) for (const open of r.open) open(); });
    }
    this.root.add(view);
    const douse = this.douse;
    if (douse && lamp) { douse(p.owner, true); undo.push(() => douse(p.owner, false)); }

    let hull: Hull | undefined;
    if (!box.isEmpty()) {
      const lo = Math.max(0, box.min.y), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const trim = p.post && !p.span && s.x < 1.2 ? 0.5 : 0.9;
      hull = { x: c.x, y: (lo + box.max.y) / 2, z: c.z, w: s.x * trim, h: Math.max(0.3, box.max.y - lo), d: s.z * trim };
    }
    return { view, hull, restore: () => { view.removeFromParent(); for (const u of undo) u(); } };
  }

  hit(e: PropBroken) {
    this.ctx.events.emit('world:prop-broken', e);
    if (!this.topple.auto) return;
    const { audio, player } = this.ctx.services, p = e.prop, k = Math.min(1, (e.speed * (0.5 + p.mass / 120)) / 20);
    audio?.play(knockOf(p), { at: { x: p.x, y: p.y + 0.6, z: p.z }, volume: 0.35 + 0.45 * k });
    if (e.vehicle && e.vehicle === player?.vehicle) player.shake(0.08 + 0.12 * k);
  }

  filled() { if (this.folded.size) this.fresh = true; }

  seen(x: number, y: number, z: number) {
    if (!this.framed) {
      const cam = this.ctx.camera;
      cam.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
      this.framed = true;
    }
    this.ball.center.set(x, y, z);
    return this.frustum.intersectsSphere(this.ball);
  }

  update(dt: number, x: number, z: number) {
    this.gaps?.refill();
    if (this.fresh) { this.fresh = false; for (const f of this.folded) fold(f); }
    this.w.lib.loose.move(x, z);
    for (const write of this.writing) write();
    this.framed = false;
    this.topple.update(dt, x, z);
  }
}
