import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Physics, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Arena } from '../arena.ts';
import { geometryOf, join, type Piece as Shape } from '../bake.ts';
import type { Give } from '../breakable.ts';
import { buildPed, type Lens, type SignQuad } from '../build-props.ts';
import { litModel } from '../douse.ts';
import type { Library } from '../library.ts';
import { Mesh, type MeshData } from '../mesh.ts';
import type { Model } from '../model.ts';
import type { Furniture, Item, PedHead } from '../props.ts';
import type { Civic } from '../realism/civic.ts';
import { marksOf, pedSpec } from '../realism/civic-models.ts';
import type { SignAtlas } from '../signs.ts';
import { StandIn, type Copy } from '../standin.ts';
import type { Fallen, Piece, Stage, Topple } from '../topple.ts';
import { Grid } from '../util.ts';
import { adopt, hostAdopted, postHull, type Adopted } from './adopted.ts';

const BUTTON: Give = { mass: 40, material: 'metal', post: true, speed: 3 };
const WALK: Give = { mass: 60, material: 'metal', post: true, speed: 4.5 };
const HEAVY = /concrete|cement|stone|granite|marble|precast|masonry|brick|wood|timber/;
const AXIS = 0.3;
const TALLEST = 4, WIDEST = 1.5;

export function crossingGive(p: PedHead, e?: AssetEntry): Give | undefined {
  const m = p.more;
  if (m?.mount || m?.lamp || HEAVY.test((m?.src.tags?.material ?? '').toLowerCase())) return undefined;
  if (e) {
    const x = e.extra ?? {}, s = e.scale?.size_m, ph = (x.physics ?? {}) as { fixing?: unknown };
    if (litModel(e) || x.arm_length_m || ph.fixing === 'solid' || (e.tags ?? []).some((t) => HEAVY.test(t))) return undefined;
    if (!s || s[1] > TALLEST || Math.max(s[0], s[2]) > WIDEST) return undefined;
  }
  return m?.button ? BUTTON : WALK;
}

interface Lenses { sets: Set<Lens[]>; dirty: boolean; add(l: Lens[]): () => void }
interface Host {
  M: Model; ph: Physics; lib: Library;
  cols: { made: (list: RAPIER.Collider[]) => void; standing(): Iterable<RAPIER.Collider[]> };
  stage: Stage & { topple: Topple; filled?(): void };
  root: THREE.Object3D;
  civic?: Pick<Civic, 'detach'>;
  lenses: Lenses;
  solid: Pick<Arena, 'fold' | 'mesh'>; signs: Pick<Arena, 'fold' | 'mesh'>;
  atlas?: Pick<SignAtlas, 'data' | 'release'>;
}
interface Post { p: PedHead; hung: PedHead[]; drawn: Set<PedHead>; piece?: Adopted | null }

const near = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z) < AXIS;
let dark: THREE.Material | undefined;
const glass = () => (dark ??= new THREE.MeshStandardNodeMaterial({ color: 0x111214, roughness: 0.25 }));

function local(d: MeshData, inv: THREE.Matrix4) {
  const g = new THREE.BufferGeometry(), n = new THREE.Matrix3().getNormalMatrix(inv), v = new THREE.Vector3();
  const pos = new Float32Array(d.pos.length), nor = new Float32Array(d.pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    v.fromArray(d.pos, i).applyMatrix4(inv).toArray(pos, i);
    v.set(d.nor[i], d.nor[i + 1], d.nor[i + 2]).applyMatrix3(n).normalize().toArray(nor, i);
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('wcol', new THREE.BufferAttribute(d.col, 4, true));
  g.setIndex(new THREE.BufferAttribute(d.idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

function shutter(lenses: Lenses) {
  const out = new Set<Lens>(), add = lenses.add.bind(lenses);
  const same = (a: Lens, b: Lens) => a.slot === b.slot && Math.abs(a.x - b.x) < 0.02 && Math.abs(a.z - b.z) < 0.02 && Math.abs(a.y - b.y) < 0.02;
  const held = new Map<Lens, { set: Lens[]; l: Lens }[]>();
  const pull = (set: Lens[], k: Lens) => {
    for (let i = set.length - 1; i >= 0; i--) if (same(set[i], k)) { held.get(k)!.push({ set, l: set.splice(i, 1)[0] }); lenses.dirty = true; }
  };
  lenses.add = (set) => { const off = add(set); for (const k of out) pull(set, k); return off; };
  return (list: Lens[]) => {
    for (const k of list) { out.add(k); held.set(k, []); for (const set of lenses.sets) pull(set, k); }
    return () => {
      for (const k of list) {
        for (const { set, l } of held.get(k) ?? []) if (lenses.sets.has(set)) set.push(l);
        out.delete(k); held.delete(k);
      }
      lenses.dirty = true;
    };
  };
}

function postsOf(F: Furniture, drawn: number[]) {
  const first = F.items.length + F.barriers.length + F.poles.length, shown = new Set(drawn), grid = new Grid<Post>(8), all: Post[] = [];
  const hung: [PedHead, boolean][] = [];
  F.peds.forEach((p, i) => {
    const d = shown.has(first + i);
    if (p.more?.mount) { hung.push([p, d]); return; }
    const q: Post = { p, hung: [], drawn: new Set(d ? [p] : []) };
    all.push(q); grid.add(q, p.x - AXIS, p.z - AXIS, p.x + AXIS, p.z + AXIS);
  });
  const at = (o: { x: number; z: number }) => grid.at(o.x, o.z).find((q) => near(q.p, o));
  for (const [p, d] of hung) { const q = at(p); if (q) { q.hung.push(p); if (d) q.drawn.add(p); } }
  return { at, any: all.length > 0 };
}

export function toppleCrossings({ M, ph, lib, cols, stage, root, civic, lenses, solid, signs, atlas }: Host) {
  const { at, any } = postsOf(M.F, lib.drawn);
  if (!any) return;
  const shut = shutter(lenses);
  const faces = new WeakMap<Shape[], THREE.Mesh>();
  const folded = new Set<() => void>();

  const copiesOf = (q: Post) => {
    const own = new Set<object>([q.p, ...q.hung]);
    const list = lib.placedNear(q.p.x, q.p.z, 0.5).filter((o) => !o.owner && Math.hypot(o.x - q.p.x, o.z - q.p.z) <= (o.live ? 0.5 : AXIS) && (o.live ? own.has(o.live) : o.y > q.p.y + 0.5));
    lib.loose.gather(q, list);
    return lib.copiesOf(q as unknown as Item).map((c, i) => copyOf(c, list[i].p));
  };

  const copyOf = (c: Copy, shell: { lamps: Shape[] }): Copy => {
    return { ...c, look: () => {
      const l = c.look(), lamps = shell.lamps;
      if (!lamps.length || !l.meshes.length) return l;
      let f = faces.get(lamps);
      if (!f) faces.set(lamps, (f = new THREE.Mesh(geometryOf(join(lamps)), glass())));
      return { key: `${l.key}/${f.geometry.id}`, meshes: [...l.meshes, f] };
    } };
  };

  const take = (q: Post, piece: Piece): Fallen => {
    const view = new THREE.Group(), inner = new THREE.Group(), box = new THREE.Box3(), undo: (() => void)[] = [];
    const inv = new THREE.Matrix4().makeRotationY(piece.yaw).setPosition(piece.x, piece.y, piece.z).invert();
    view.name = 'world.loose';
    inv.decompose(inner.position, inner.quaternion, inner.scale);
    view.add(inner);
    for (const c of copiesOf(q)) {
      const copy = new StandIn(c, inner);
      copy.measure(inv, box); lib.hide(c, true);
      const drop = lib.loose.watch(copy);
      undo.push(() => { drop(); lib.hide(c, false); });
    }
    const baked = (d: MeshData | null, arena: Host['solid'], into: THREE.Object3D, to: THREE.Matrix4, shadow: boolean) => {
      if (!d) return;
      const g = local(d, to), o = new THREE.Mesh(g, arena.mesh.material);
      o.receiveShadow = true; o.castShadow = shadow; o.name = 'world.loose';
      into.add(o);
      if (shadow && into === view) box.union(g.boundingBox!);
      const open: (() => void)[] = [], hide = () => { const o = arena.fold(d.pos); if (o) open.push(o); };
      hide(); folded.add(hide);
      undo.push(() => { folded.delete(hide); for (const o of open) o(); g.dispose(); });
    };
    const lit: Lens[] = [];
    for (const h of [q.p, ...q.hung]) {
      const drawn = q.drawn.has(h), quads: SignQuad[] = [];
      if (drawn && h.more?.model) continue;
      let into: THREE.Object3D = view, to = inv;
      if (h !== q.p) {
        into = new THREE.Group(); into.position.set(h.x, h.y, h.z); into.rotation.y = h.yaw; inner.add(into);
        to = new THREE.Matrix4().makeRotationY(h.yaw).setPosition(h.x, h.y, h.z).invert();
      }
      const loose = civic?.detach(h, true);
      if (loose) {
        marksOf(pedSpec(h, drawn), h, quads, lit);
        into.add(loose.mesh); undo.push(loose.free);
        if (h === q.p) box.union(loose.mesh.geometry.boundingBox!);
      } else if (!civic) {
        const m = new Mesh(M.t); buildPed(m, lit, h, drawn);
        baked(m.data(), solid, into, to, true);
      }
      const d = quads.length ? atlas?.data(quads) : null;
      if (d) { baked(d, signs, into, to, false); undo.push(() => atlas!.release(d)); }
    }
    if (lit.length) {
      undo.push(shut(lit));
      const g = civic ? new THREE.PlaneGeometry(0.35, 0.35).rotateY(Math.PI) : new THREE.CircleGeometry(0.2375, 12).rotateY(Math.PI);
      for (const l of lit) { const o = new THREE.Mesh(g, glass()); o.position.set(l.x, l.y, l.z); o.rotation.y = l.yaw; inner.add(o); }
      undo.push(() => g.dispose());
    }
    root.add(view);
    return { view, hull: postHull(box), restore: () => { view.removeFromParent(); for (const u of undo) u(); } };
  };

  const judge = (q: Post) => {
    const { p } = q, whole = q.drawn.has(p) && p.more?.model ? lib.catalog.get(p.more.model) : undefined;
    const give = crossingGive(p, whole);
    if (!give || M.F.poles.some((o) => near(o, p))) return null;
    return adopt(stage.topple, { id: `crossing:${p.x.toFixed(1)},${p.z.toFixed(1)}`, kind: p.more?.button ? 'push_button' : 'pedestrian_signal', x: p.x, y: p.y, z: p.z, yaw: p.yaw, give,
      like: p.more?.button ? 'meter' : 'post_lamp', take: (piece) => take(q, piece) });
  };
  const hold = (list: RAPIER.Collider[]) => {
    for (const c of list) {
      const tag = ph.tagOf(c);
      if (tag?.kind !== 'signal' || tag.id) continue;
      const q = at(c.translation());
      if (!q) continue;
      if (q.piece === undefined) q.piece = judge(q);
      q.piece?.hold(c);
    }
  };
  const made = cols.made;
  cols.made = (list) => { hold(list); made(list); };
  for (const l of cols.standing()) hold(l);
  const filled = stage.filled?.bind(stage);
  stage.filled = () => { filled?.(); for (const f of folded) f(); };
}

export function loosenCrossings(ctx: Ctx, M: Model, lib: Library, cols: Host['cols'], stage: Host['stage'], civic: Civic | undefined, lenses: Lenses, arenas: { solid: Arena; signs: Arena }, atlas: SignAtlas) {
  hostAdopted(stage, () => (ctx.services as { propphys?: unknown }).propphys);
  toppleCrossings({ M, ph: ctx.physics, lib, cols, stage, root: lib.group, civic, lenses, solid: arenas.solid, signs: arenas.signs, atlas });
}
