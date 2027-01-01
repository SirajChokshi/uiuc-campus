
import type * as THREE from 'three/webgpu';
import type { Pacing } from '../../../../core/pipelines.ts';
import type { Post } from './postlight.ts';

interface Body<O> { meshes: readonly THREE.InstancedMesh[]; far?: readonly unknown[]; lens?: readonly unknown[]; list: readonly O[] }
export interface Carrier<O> {
  x: number; z: number; away?: boolean; owner?: { off?: boolean };
  p?: { radius: number; lods: readonly Body<O>[]; stream?: { steps: readonly { made?: unknown }[] } };
}

const PATIENCE = 180;

export function stands<O extends Carrier<O>>(o: O, x: number, z: number) {
  const p = o.p;
  if (!p || o.away) return false;
  const m = p.stream, dx = o.x - x, dz = o.z - z;
  if (!m) return p.lods.length > 0;
  for (let i = m.steps.length - 1; i >= 0; i--) if (m.steps[i].made) return true;
  return dx * dx + dz * dz > p.radius * p.radius;
}

const weight = (im: THREE.InstancedMesh) => im.geometry.index?.count ?? im.geometry.attributes.position?.count ?? 0;
function trunk<O>(b: Body<O>) {
  let best = b.meshes[0];
  for (let i = 1; i < b.meshes.length; i++) if (weight(b.meshes[i]) > weight(best)) best = b.meshes[i];
  return best;
}

export class PostGlow<O extends Carrier<O>> {
  private of = new Map<object, O | object>();
  private posts = new Map<O, Post>();
  changed?: () => void;
  private find?: () => Pacing | undefined;
  private pace?: Pacing;
  private fresh = new Set<Body<O>>();
  private held = new Map<Body<O>, number>();
  private given = new WeakSet<object>();
  private waiting = new Set<O>();

  carry(key: object, o: O | { id: string }) { if (!this.of.has(key)) this.of.set(key, o); }
  place(...lists: readonly (readonly O[])[]) { for (const l of lists) for (const o of l) if (o.owner && !o.owner.off) this.carry(o.owner, o); }

  post(key: object): Post | undefined {
    let c = this.of.get(key);
    if (c && 'id' in c) c = this.of.get(c);
    const o = c as O | undefined;
    if (!o) return undefined;
    let p = this.posts.get(o);
    if (!p) this.posts.set(o, (p = { stands: (x, z) => stands(o, x, z) && !(this.waiting.size && this.waiting.has(o)) }));
    return p;
  }

  watch(find: () => Pacing | undefined) { this.find = find; }

  private begin() {
    this.fresh.clear();
    if (this.find && (this.pace = this.find())) { const P = this.pace; this.find = undefined; P.follow(() => this.after(P)); }
    return !!this.pace && (this.pace.pacing || this.held.size > 0);
  }

  private missing(b: Body<O>) {
    const P = this.pace;
    if (!P || !b.meshes.length) return false;
    if (this.held.has(b)) return true;
    const t = trunk(b);
    if (P.pacing && !P.drew(t) && !this.given.has(t)) this.fresh.add(b);
    return false;
  }

  lenses<T extends { pieces: readonly unknown[]; list: O[] }>(list: T[]): T[] {
    if (!this.begin()) return list;
    return list.filter((q) => {
      const b = q.list[0]?.p?.lods.find((l) => l.lens === q.pieces);
      return !b || !this.missing(b);
    });
  }

  lamps<T extends { o: object }>(list: T[]): T[] {
    if (!this.pace || !(this.pace.pacing || this.held.size)) return list;
    return list.filter((q) => {
      const o = q.o as O, b = o.p!.lods.find((l) => l.list.length && l.list.includes(o));
      return !b || !this.missing(b);
    });
  }

  private after(P: Pacing) {
    if (!this.fresh.size && !this.held.size) return;
    let moved = false;
    for (const [b, n] of this.held) {
      const t = b.meshes.length ? trunk(b) : undefined;
      if (t && b.list.length && n < PATIENCE && !P.drew(t)) { this.held.set(b, n + 1); continue; }
      if (t && n >= PATIENCE) this.given.add(t);
      this.held.delete(b); moved = true;
    }
    for (const b of this.fresh) {
      if (!b.list.length || !b.meshes.length || this.held.has(b)) continue;
      const t = trunk(b);
      if (P.waited(t)) { this.held.set(b, 0); moved = true; } else if (P.drew(t)) this.fresh.delete(b);
    }
    if (!moved && !this.held.size) return;
    const now = new Set<O>();
    for (const b of this.held.keys()) for (const o of b.list) now.add(o);
    if (now.size !== this.waiting.size || [...now].some((o) => !this.waiting.has(o))) { this.waiting = now; moved = true; }
    if (moved) this.changed?.();
  }
}
