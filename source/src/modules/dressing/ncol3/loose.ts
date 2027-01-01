import type * as THREE from 'three/webgpu';
import type { RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { cutOut, join, lift, show, type Cut, type Joined, type Like } from '../../world/ncol3/join.ts';
import { Kit } from '../kit.ts';
import type { Item } from '../site.ts';

export function looseKind(it: Pick<Item, 'zone' | 'kind' | 'collide' | 'lamps' | 'host'>): Like | null {
  if (it.collide.length !== 1 || it.lamps.length || it.host) return null;
  const q = it.collide[0], long = Math.max(q.w, q.d ?? q.w);
  if (long > 2.6 || (q.y ?? 0) + q.h > 1.4) return null;
  switch (it.kind) {
    case 'table': return q.round ? 'cafe_table' : 'picnic';
    case 'cafe-table': case 'lounge-table': return 'cafe_table';
    case 'picnic': case 'picnic-table': return 'picnic';
    case 'seat': return long <= 1.1 ? 'lawn_chair' : null;
    case 'bench': return it.zone === 'green' ? 'bench' : null;
    default: return null;
  }
}

type Host = Pick<Ctx, 'services' | 'scene'>;
interface Cell { lod: number; group: THREE.Object3D; drop: (() => void)[] }
type Parts = { mesh: THREE.Mesh; cut: Cut }[];
interface Loose { it: Item; j: Joined; now: Cell | null; parts: Parts | null }

const known = new WeakMap<object, Map<string, Loose>>();

const spot = (P: ArrayLike<number>, i: number) => `${Math.fround(P[i])},${Math.fround(P[i + 1])},${Math.fround(P[i + 2])}`;

export function partsOf(it: Item, { lod, group }: Pick<Cell, 'lod' | 'group'>): Parts | null {
  const k = new Kit(lod);
  k.begin(it.x, it.y, it.z, it.yaw, it.id);
  try { it.draw(k); } catch { return null; }
  if (k.labels.length || k.pictures.length) return null;
  const by = new Map<string, { spots: Set<string>; n: number; x0: number; x1: number }>();
  for (const [key, b] of k.bufs) {
    if (!b.idx.length) continue;
    const name = lod && !key.startsWith('@') ? '@solid' : key;
    let e = by.get(name);
    if (!e) by.set(name, (e = { spots: new Set(), n: 0, x0: Infinity, x1: -Infinity }));
    e.n += b.idx.length / 3;
    for (let i = 0; i < b.pos.length; i += 3) { e.spots.add(spot(b.pos, i)); e.x0 = Math.min(e.x0, b.pos[i] - 0.01); e.x1 = Math.max(e.x1, b.pos[i] + 0.01); }
  }
  const out: Parts = [];
  for (const [name, { spots, n, x0, x1 }] of by) {
    const mesh = group.children.find((o) => o.name === name) as THREE.Mesh | undefined;
    if (!mesh) return null;
    const P = mesh.geometry.attributes.position.array, mine = new Uint8Array(P.length / 3);
    for (let v = 0; v < mine.length; v++) { const x = P[v * 3]; if (x >= x0 && x <= x1 && spots.has(spot(P, v * 3))) mine[v] = 1; }
    const cut = cutOut(mesh.geometry, (v) => mine[v] === 1);
    if (!cut || cut.at.length !== n) return null;
    out.push({ mesh, cut });
  }
  return out.length ? out : null;
}

const showAll = (parts: Parts | null, on: boolean) => { for (const p of parts ?? []) show(p.cut, on); };

export function loosen(ctx: Host, it: Item, c: RAPIER.Collider, cell: Cell) {
  const like = looseKind(it), set = ctx.services.world?.breakables;
  if (!like || !set) return;
  let all = known.get(set);
  if (!all) known.set(set, (all = new Map()));
  let l = all.get(it.id);
  if (!l) {
    const made = { it, now: null, parts: null } as Loose;
    const j = join(set, { id: `dressing:${it.id}`, like, x: it.x, y: it.y, z: it.z, yaw: it.yaw, take: () => {
      const parts = made.now && partsOf(made.it, made.now);
      if (!parts) return { restore() {} };
      made.parts = parts;
      showAll(parts, false);
      return lift(`dressing:loose:${it.kind}`, it, parts, ctx.scene, () => { showAll(made.parts, true); made.parts = null; });
    } });
    if (!j) return;
    made.j = j; all.set(it.id, (l = made));
  }
  const me = l;
  me.j.hold(c); me.now = cell;
  if (me.j.down) showAll((me.parts = partsOf(it, cell)), false);
  cell.drop.push(() => { if (me.now === cell) { me.now = null; me.parts = null; } });
}
