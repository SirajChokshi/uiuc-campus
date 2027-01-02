import * as THREE from 'three/webgpu';
import type { ComingIn } from '../../../core/entry-ahead.ts';
import { carry, rushing, walking } from '../../../core/seamless/tripcalm.ts';
import type { Ctx } from '../../../core/types.ts';
import { openings } from '../nincam/openings.ts';
import { boxesIn, Survey, type Bulk, type BulkBox } from './drawn.ts';
import type { CabGate } from './cab.ts';
import type { Leaves } from './leaves.ts';
import type { P3 } from './rig.ts';

interface Storey { level?: number; node?: string; y?: number }
interface Boxes { boxes?: unknown }
interface Extra { buildingId?: string; entrances?: unknown; doors?: unknown; elevators?: unknown; floors?: Storey[]; collision?: { outside?: Boxes; floors?: Boxes[] } }
const V = new THREE.Vector3();

export class House {
  private ctx: Ctx;
  private leaves: Leaves; private cabs?: CabGate;
  private id = '';
  private seek = 1;
  private root: THREE.Object3D | null = null;
  private extra: Extra = {};
  private levels = new Map<number, Survey>();
  private solid: BulkBox[] = [];

  constructor(ctx: Ctx, leaves: Leaves, cabs?: CabGate) { this.ctx = ctx; this.leaves = leaves; this.cabs = cabs; }

  private kept = new WeakMap<THREE.Object3D, Map<number, Survey>>();

  private keep() {
    if (!this.root || !walking.out) return;
    const done = new Map<number, Survey>(this.kept.get(this.root));
    for (const [level, s] of this.levels) if (s.done) done.set(level, s);
    this.kept.set(this.root, done);
  }

  forget() {
    this.keep();
    this.id = ''; this.root = null; this.extra = {}; this.levels.clear(); this.over = null; this.solid = []; this.leaves.hinge(null); this.leaves.seal([]); this.cabs?.read(null, null); }

  private find(id: string, at: P3, dt: number) {
    if (id === this.id && (this.seek += dt) < 1) return;
    this.id = id; this.seek = 0;
    let group: THREE.Object3D | null = null, extra: Extra = {}, best = 150;
    for (const o of this.ctx.scene.children) {
      if (!o.name.startsWith('home:')) continue;
      const x = this.ctx.assets?.entries.get(o.name.slice(5))?.extra as Extra | undefined, d = x?.buildingId === id ? 0 : Math.hypot(o.position.x - at.x, o.position.z - at.z);
      if (x && d < best) { best = d; extra = x; group = o; }
    }
    this.take(group, group?.children.find((c) => c.visible) ?? null, extra);
  }

  ahead(c: ComingIn) {
    if (this.root !== c.model) {
      const extra = this.ctx.assets?.entries.get(c.group.name.slice(5))?.extra as Extra | undefined;
      if (!extra) return false;
      this.id = c.building; this.seek = 0;
      this.take(c.group, c.model, extra);
      const gone = () => { c.model.removeEventListener('removed', gone); if (this.root === c.model) this.forget(); };
      c.model.addEventListener('removed', gone);
      return true;
    }
    const s = this.levels.get(c.level);
    if (!s) { this.levels.set(c.level, this.survey(c.level, c.floorY)); return true; }
    if (s.done) return false;
    if (s.work(2)) this.leaves.moved++;
    return true;
  }

  private survey(level: number, floorY: number) {
    const had = this.kept.get(this.root!)?.get(level);
    if (had) return had;
    const f = Array.isArray(this.extra.floors) ? this.extra.floors.find((q) => q?.level === level) : undefined;
    return new Survey(this.root!.getObjectByName(f?.node || `level_${level}`) ?? null, floorY, this.solid);
  }

  private all() {
    if (this.carried === this.root) return;
    for (const s of this.levels.values()) if (!s.done) { this.over = null; break; }
    if (this.over === this.root) return;
    const root = this.root, group = root?.parent, floors = (group as { detailOf?: { spec?: { floors?: { level: number; y: number }[]; origin?: number[] } } } | null)?.detailOf?.spec;
    if (!root || !group || !floors?.floors || !floors.origin) return;
    const y0 = floors.origin[1], list = floors.floors;
    this.carried = root;
    carry((ms) => {
      if (this.root !== root) return false;
      for (const s of this.levels.values()) if (!s.done) { if (s.work(ms)) this.leaves.moved++; return true; }
      for (const f of list) if (!this.levels.has(f.level)) { this.levels.set(f.level, this.survey(f.level, y0 + f.y)); return true; }
      this.over = root;
      return false;
    }, () => { if (this.carried === root) this.carried = null; });
  }
  private carried: THREE.Object3D | null = null;
  private over: THREE.Object3D | null = null;

  private take(group: THREE.Object3D | null, root: THREE.Object3D | null, extra: Extra) {
    if (root === this.root) return;
    this.keep();
    this.over = null;
    this.root = root; this.extra = extra; this.levels = new Map(root ? this.kept.get(root) : undefined);
    this.leaves.hinge(root, extra.doors ?? []);
    this.leaves.seal(group ? openings(extra.entrances, group.position.y) : []);
    this.cabs?.read(group, extra.elevators, Array.isArray(extra.floors) ? extra.floors : undefined);
    const C = extra.collision;
    this.solid = [];
    if (!group) return;
    group.updateMatrixWorld();
    for (const f of [C?.outside, ...(Array.isArray(C?.floors) ? C.floors : [])]) for (const b of boxesIn(f?.boxes)) {
      V.set(b.c[0], b.c[1], b.c[2]).applyMatrix4(group.matrixWorld);
      this.solid.push({ c: [V.x, V.y, V.z], s: b.s, yaw: b.yaw + group.rotation.y });
    }
  }

  update(id: string, at: P3, level: number, floorY: number, dt: number, now: boolean): Bulk | null {
    if (!id) return null;
    this.find(id, at, dt);
    if (!this.root) return null;
    let s = this.levels.get(level);
    if (!s) this.levels.set(level, (s = this.survey(level, floorY)));
    if (rushing()) this.all();
    if (!s.done && s.work(now ? 60 : 2)) this.leaves.moved++;
    return s.done ? s.bulk : null;
  }
}
