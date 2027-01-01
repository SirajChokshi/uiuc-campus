import * as THREE from 'three/webgpu';
import type { RAPIER } from '../../../core/physics.ts';
import type { Quality } from '../../../core/types.ts';
import type { Breakable, Breakables } from '../api.ts';
import type { Arena } from '../arena.ts';
import { Kit } from '../infra/kit.ts';
import type { Body, Sink } from '../infra/types.ts';
import type { MeshData } from '../mesh.ts';
import type { Terrain } from '../terrain.ts';
import type { Item } from '../props.ts';
import type { Fallen, Piece, Stage, Topple } from '../topple.ts';
import { bakedAlone } from '../hillclimb/wplan-state.ts';
import { looseOf, type LooseBody } from './loose-infra.ts';

type Store = Pick<Arena, 'fold' | 'mesh'>;
interface Host { t: Terrain; quality: Quality; solid: Store; fine: Store; root: THREE.Object3D; shadows: boolean; set: () => Breakables | undefined }
type Inner = Pick<Topple, 'made' | 'of'> & { stage?: Stage };
interface Drawn { d: MeshData; store: Store }

const takers = new WeakMap<object, () => Fallen>(), opened = new WeakSet<object>();

export function drawAlone(t: Terrain, quality: Quality, piece: LooseBody, lod: number) {
  const kept = bakedAlone<MeshData>(piece, lod);
  if (kept) return kept;
  const kit = () => new Kit(t).paint('concrete'), mid = kit(), flat = kit(), fine = kit(), near = lod === 0 && quality !== 'low';
  const o = { lod, quality, big: mid, mid, flat, near, fine: () => fine } as unknown as Sink;
  piece.draw(o);
  return { solid: [mid.data(), flat.data()].filter((d): d is MeshData => !!d), fine: fine.data() };
}

function local(d: MeshData, inv: THREE.Matrix4) {
  const g = new THREE.BufferGeometry(), v = new THREE.Vector3(), n = new THREE.Matrix3().getNormalMatrix(inv);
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

export class LooseInfra {
  private h: Host;
  private held = new Map<Body, Breakable>();
  private down = new Set<() => void>();
  constructor(h: Host) { this.h = h; }

  filled() { for (const f of this.down) f(); }

  hold(b: Body, c: RAPIER.Collider) {
    const piece = looseOf(b);
    if (!piece || b.type !== 'box') return;
    const T = this.h.set() as unknown as Inner | undefined;
    if (!T || typeof T.made !== 'function' || !T.stage) return;
    if (!opened.has(T.stage)) {
      opened.add(T.stage);
      const take = T.stage.take?.bind(T.stage);
      T.stage.take = (p: Piece) => takers.get(p.owner)?.() ?? take?.(p) ?? { restore() {} };
    }
    const it: Item = { id: `infra:${b.kind}:${piece.x.toFixed(1)},${piece.z.toFixed(1)}`, kind: piece.like, x: piece.x, y: piece.y, z: piece.z, yaw: piece.yaw, inferred: false };
    const known = this.held.get(b) as Piece | undefined;
    const owner = known?.owner ?? it;
    if (!known) takers.set(it, () => this.take(piece, b));
    T.made(owner, c);
    const p = T.of(c);
    if (p) this.held.set(b, p);
  }

  private take(piece: LooseBody, b: { w: number; h: number; d: number; y: number; yaw: number }): Fallen {
    const { t, quality, solid, fine, root, shadows } = this.h;
    const near = drawAlone(t, quality, piece, 0), far = drawAlone(t, quality, piece, 1);
    const all: Drawn[] = [...near.solid, ...far.solid].map((d) => ({ d, store: solid }));
    if (near.fine) all.push({ d: near.fine, store: fine });
    const open: (() => void)[] = [], hide = () => { for (const { d, store } of all) { const o = store.fold(d.pos); if (o) open.push(o); } };
    hide(); this.down.add(hide);
    const view = new THREE.Group(), inv = new THREE.Matrix4().makeRotationY(piece.yaw).setPosition(piece.x, piece.y, piece.z).invert();
    view.name = 'world.loose';
    const made: THREE.BufferGeometry[] = [];
    for (const d of [...near.solid, ...(near.fine ? [near.fine] : [])]) {
      const g = local(d, inv), m = new THREE.Mesh(g, solid.mesh.material);
      m.castShadow = shadows && d === near.solid[0]; m.receiveShadow = true; m.name = 'world.loose';
      view.add(m); made.push(g);
    }
    root.add(view);
    const turned = Math.abs(Math.sin(b.yaw - piece.yaw)) > 0.7, h = b.y + b.h - piece.y;
    return {
      view, hull: { x: 0, y: h / 2, z: 0, w: (turned ? b.d : b.w) * 0.9, h, d: (turned ? b.w : b.d) * 0.9 },
      restore: () => { this.down.delete(hide); view.removeFromParent(); for (const o of open) o(); for (const g of made) g.dispose(); },
    };
  }
}
