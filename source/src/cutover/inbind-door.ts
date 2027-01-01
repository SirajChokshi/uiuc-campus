import type * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { tightSpace } from '../modules/player/steadyview/view.ts';
import type { Any } from './api.ts';
import { drawable, type Maker } from './inbind-build.ts';
import { NEXT, type Queue } from './inbind-queue.ts';



const NEAR = 12, AROUND = 250;
const MOST = 14;

export interface Door { id: string; kind: 'authored' | 'generated'; d: number; x: number; z: number; hero: Any | null; roomy: boolean }

const under = (o: THREE.Object3D | null, root: THREE.Object3D) => { while (o !== null && o !== root) o = o.parent; return o === root; };

export class Doors {
  readonly stats = { rooms: 0, built: 0 };
  door: Door | null = null;
  kind: 'authored' | 'generated' | undefined;
  expects = false;
  private ctx: Ctx;
  private maker: Maker;
  private q: Queue;
  private roomy = new WeakMap<object, boolean>();
  private room: { load: Any; hero: Any; todo: Any[]; built: number; waits?: Set<Any> } | null = null;
  toward: Any | null = null;
  get hero(): Any | null { return this.toward ?? this.door?.hero ?? null; }
  private next = 0;
  private homes: Set<string> | null = null;

  constructor(ctx: Ctx, maker: Maker, q: Queue) { this.ctx = ctx; this.maker = maker; this.q = q; }

  private shows(id: string, layout: Any, site: Any, made: boolean) {
    if (!layout) return false;
    let v = this.roomy.get(layout);
    if (v === undefined) {
      this.homes ??= new Set(((this.ctx.data as Any)?.homes ?? []).map((h: Any) => h.buildingId));
      v = !(made && this.homes.has(id)) && tightSpace(layout, site) === false;
      this.roomy.set(layout, v);
    }
    return v;
  }

  look() {
    const S: Any = this.ctx.services, I = S.interiors, p = S.player?.position;
    if (!I?.shown || !p) return;
    let best: Any = null, bd = NEAR;
    for (const t of I.shown.keys()) {
      const d = Math.hypot(t.at.x - p.x, t.at.z - p.z);
      if (d < bd) { bd = d; best = t; }
    }
    let door: Door | null = null;
    if (best) {
      const id: string = best.b.id, h = I.heroes?.at?.(id, best.e) ?? null;
      if (h?.spec && !h.broken) door = { id, kind: 'authored', d: bd, x: best.at.x, z: best.at.z, hero: h, roomy: this.shows(id, h.spec.layout, best.b, true) };
      else {
        const L = I.ahead?.id === id ? I.ahead.of?.R?.L : null;
        door = { id, kind: 'generated', d: bd, x: best.at.x, z: best.at.z, hero: null, roomy: this.shows(id, L, best.b, false) };
      }
    } else if (I.heroes?.values) {
      let far = AROUND;
      for (const h of I.heroes.values()) {
        const at = h.spec?.exits?.[0]?.door?.at ?? h.spec?.spawn?.at;
        if (at && !h.broken) far = Math.min(far, Math.hypot(at[0] - p.x, at[1] - p.z));
      }
      this.kind = far < AROUND ? 'authored' : 'generated';
    }
    if (door) this.kind = door.kind;
    const hero = this.toward ?? door?.hero ?? null;
    if (hero && door && door.hero !== hero) door = { ...door, hero };
    if ((hero ?? door?.id) !== this.aim) { this.aim = hero ?? door?.id; this.q.forget(); this.room = null; }
    this.door = door;
    this.q.kind = this.kind;
    const load = hero?.loaded;
    this.prune();
    if (load?.group && this.room?.load !== load) this.open(load, hero);
    this.expects = !!door?.hero?.loading && !door.hero.spec.parts;
  }

  private aim: unknown;

  prune() {
    const R = this.room;
    if (!R || R.hero.loaded === R.load) return;
    this.room = null;
    const waits = R.waits;
    if (waits?.size) this.maker.drop?.((o: Any) => waits.has(o) || under(o, R.load.group));
  }

  private open(load: Any, hero: Any) {
    const root: THREE.Object3D = load.group, todo: Any[] = [], cam = this.ctx.camera, e = cam.position;
    root.updateMatrixWorld(true);
    root.traverse((o) => { if (drawable(o, cam)) todo.push(o); });
    const far = (o: Any) => {
      const g = o.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const c = g.boundingSphere.center, m = o.matrixWorld.elements;
      return Math.hypot(m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12] - e.x, m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13] - e.y, m[2] * c.x + m[6] * c.y + m[10] * c.z + m[14] - e.z) - g.boundingSphere.radius;
    };
    const d = new Map(todo.map((o) => [o, far(o)]));
    todo.sort((a, b) => d.get(b)! - d.get(a)!);
    this.room = { load, hero, todo, built: 0 };
    this.stats.rooms++;
  }

  tick() {
    this.prune();
    const R = this.room, now = performance.now();
    if (!R || !R.todo.length || now < this.next || !this.maker.ready) return;
    this.maker.sliced(NEXT, 'authored', (one) => {
      while (R.todo.length) {
        const m = R.todo.pop();
        if (!under(m, R.load.group) || !drawable(m, this.ctx.camera)) continue;
        one(m);
        if (this.maker.pending) { R.todo.push(m); (R.waits ??= new Set()).add(m); break; }
        R.waits?.delete(m);
        if (this.maker.built) { R.built++; this.stats.built++; if (R.built >= MOST) R.todo = []; break; }
        if (performance.now() - now > 3) break;
      }
    });
    const took = performance.now() - now;
    this.next = performance.now() + (took > 4 ? Math.max(40, took * 3) : 0);
  }
}
