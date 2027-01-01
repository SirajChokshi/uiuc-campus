import type * as THREE from 'three/webgpu';
import { outlook } from '../core/outlook.ts';
import { indoorView, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import { syncGate } from '../modules/characters/doorprep-sync.ts';
import { blobTaker } from '../modules/characters/r-daycar-ground.ts';
import { cut, type Any } from './api.ts';
import { door, type View } from './door.ts';
import { doorExt } from './door-ext.ts';
import { ledger, type Binds } from './doorprep-binds.ts';
import { Sides, type Side } from './doorprep-people.ts';
import { street, type Street } from './doorprep-street.ts';
import { ViewKeeper } from './doorprep-view.ts';
import { countedCars, drawsStreet } from './port-street.ts';

export type { Binds, Owed } from './doorprep-binds.ts';
export type { Side } from './doorprep-people.ts';
export type { Street } from './doorprep-street.ts';



export interface Doorprep {
  readonly usable: boolean;
  view(): IndoorView | null;
  readonly binds: Binds;
  readonly street: Street;
  side(root: THREE.Object3D, view?: View): Side | undefined;
  readonly apart: boolean;
  floorsOutside: boolean;
  grounds: ((x: number, y: number, z: number) => boolean) | null;
  feet?: { on(): boolean; blob(V: Any, root: Any, x: number, y: number, z: number): boolean; pose(V: Any, s: Any, blobs: number[]): boolean } | null;
}

const TRAFFIC = /^vehicles([.:]|$)/, PEOPLE = /^(character|crowd)([.:]|$)/;
const NEARBY = 400;

let live: Prep | null = null;

export const doorprep: Doorprep = {
  get usable() { return !!live; },
  view: () => live?.view() ?? null,
  binds: ledger,
  street,
  side: (root, view) => live?.sides.side(root, view ?? door.view),
  get apart() { return live?.sides.apart ?? false; },
  floorsOutside: false,
  grounds: null,
};
(globalThis as Any).__doorprep = doorprep;

export const isFloor = (o: Any) => o.name.startsWith('interior:') || (o.name === 'custom' && !o.userData.shell);

const rootOf = (o: Any, scene: Any) => { while (o.parent && o.parent !== scene) o = o.parent; return o; };

class Prep {
  readonly stats = { learned: 0, syncs: 0, spared: 0, kept: 0, skipped: 0, held: 0, binds: ledger.stats };
  readonly sides: Sides;
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private rig: Any = null;
  private house: Any = null;
  private ground: Any = null;
  private lights: Any = null;
  private inFrame = false;
  private synced = false;
  private ask: () => IndoorView | null | undefined = () => undefined;
  private views: ViewKeeper;

  constructor(ctx: Ctx, env: Any) {
    this.ctx = ctx; this.env = env; this.r = ctx.renderer;
    const { scene, camera } = ctx;
    this.sides = new Sides(scene, () => ctx.services.player?.character?.object);
    this.views = new ViewKeeper(this.r, scene, camera, env);
    if (!ctx.config.capture && ledger.watch(this.r, (ro) => this.rank(ro))) ledger.sync = () => this.follow();

    const was = indoorView.view;
    if (was) {
      this.ask = () => was(this.r);
      indoorView.view = (r) => {
        const v = was(r);
        if (v || r !== this.r) return v;
        return (this.active() ? this.view() : this.known()) ?? v;
      };
    }

    const render = env.render;
    if (typeof render === 'function') env.render = () => {
      if (this.inFrame) return render.call(env);
      this.follow();
      this.inFrame = true; this.synced = false;
      const C = (globalThis as Any).__compose?.stats, ran = C?.frames;
      try { return render.call(env); } finally {
        this.inFrame = false;
        street.drawn = !!C && C.frames !== ran && this.active();
      }
    };
    syncGate.skip = () => {
      if (!this.inFrame || this.r._precompilationState || !this.active()) return false;
      if (this.synced) { this.stats.spared++; return true; }
      this.synced = true; this.stats.syncs++;
      return false;
    };
    this.holdFloors();
    const other = doorExt.side;
    doorExt.side = (root, view) => other?.(root, view) ?? this.sides.side(root, view);
    door.onRoom(() => this.follow());
    this.follow();
  }

  private active() { return !!(this.env.within ?? this.env.housed); }

  private known(): IndoorView | null { return door.room()?.view ?? this.env.indoor?.ahead?.view ?? null; }
  view(): IndoorView | null {
    if (!this.active()) return this.known();
    const got = this.ask() || this.views.get();
    this.stats.learned = this.views.learned;
    return this.known() ?? got;
  }

  private rank(ro: Any): number | null {
    const rig = this.env.indoor;
    if (!rig) return null;
    const scene = this.ctx.scene, t = this.r._renderTarget, G = rig.rig;
    const main = ro.scene === scene && ((t && t === G.post.graph.pass.renderTarget) || (!!this.lights && ro.lightsNode === this.lights));
    if (!main) {
      const cs = G.sun.cascades;
      if (!t || ro.scene !== scene || !cs || (t !== cs.shadowNode?.shadowMap && t !== cs.soft?.map?.shadowMap)) return null;
    }
    return PEOPLE.test(rootOf(ro.object, scene).name) ? 3 : 2;
  }

  follow() {
    const g = globalThis as Any;
    const rig = this.env.indoor;
    if (rig && rig !== this.rig) {
      this.rig = rig;
      this.lights = rig.rig.lighting?.getNode?.(this.ctx.scene) ?? null;
      ledger.join(rig.ahead?.binds);
    }
    if (g.__inlight && g.__inlight !== this.house) this.traffic((this.house = g.__inlight));
    const G = g.__compose?.grounding;
    if (G && G !== this.ground) this.grounding((this.ground = G));
  }

  private holdFloors() {
    const r = this.r, env = this.env, pipe = r.drawingPipeline, project = pipe?.project, scene = this.ctx.scene, self = this;
    const outer = env.within ? env.aside?.lighting : r.lighting;
    if (typeof project !== 'function' || !outer) return;
    pipe.project = function (o: Any, cam: Any, order: Any, L: Any, clip: Any) {
      if (o.parent === scene && r.lighting === outer && isFloor(o) && (env.indoor || env.offer) && !doorprep.floorsOutside && r._precompilationState == null) { self.stats.held++; return; }
      return project.call(this, o, cam, order, L, clip);
    };
  }

  private routing(): Any { const V = doorExt.core?.views; return V?.routing ? V : null; }

  private grounding(G: Any) {
    const takes = G.takes, posed = G.posed, scene = this.ctx.scene;
    if (typeof takes !== 'function' || typeof posed !== 'function') return;
    const allowed = (x: number, y: number, z: number) => doorprep.grounds?.(x, y, z) === true;
    let taking = false;
    G.takes = (x: number, y: number, z: number) => (taking || !this.active() || !!this.routing() || allowed(x, y, z)) && takes.call(G, x, y, z);
    G.posed = (all: Any[]) => {
      if (!this.active()) return posed.call(G, all);
      const V = this.routing(), B: number[] = G.blobs ?? [];
      const took = (s: Any) => { for (let i = 0; i < B.length; i += 4) if (Math.abs(B[i] - s.x) < 0.05 && Math.abs(B[i + 2] - s.z) < 0.05) return true; return false; };
      const feet = V && doorprep.feet?.on() ? doorprep.feet : null;
      posed.call(G, all.filter((s) => allowed(s.x, s.y, s.z) || (feet ? feet.pose(V, s, B) : !!V && took(s))));
    };
    const blob = G.blob;
    if (typeof blob !== 'function') return;
    const gate = (x: number, y: number, z: number, r: number, mesh?: object) => {
      if (this.active() && !allowed(x, y, z)) {
        const V = this.routing();
        const feet = V && mesh && doorprep.feet?.on() ? doorprep.feet : null;
        const out = feet ? (G.blobs?.length ?? 0) < 4 * 24 && takes.call(G, x, y, z) && feet.blob(V, rootOf(mesh, scene), x, y, z) : null;
        if (out === false || (out == null && (!V || !mesh || !V.routes(rootOf(mesh, scene))))) return false;
      }
      taking = true;
      try { return blob(x, y, z, r); } finally { taking = false; }
    };
    if (blobTaker.take === blob) blobTaker.take = gate;
    G.blob = gate;
  }

  private traffic(I: Any) {
    const sight = I.sight, pass = I.street, traffic = sight?.traffic;
    if (typeof pass !== 'function' || typeof traffic !== 'function') return;
    let lifted = false;
    const back = () => { if (lifted) { lifted = false; outlook.thin = true; } };
    I.street = (h: Any) => {
      if (!outlook.thin || !sight.apart) return pass.call(I, h);
      const n = I.stats.street;
      try { return pass.call(I, h); } finally { back(); if (I.stats.street !== n) this.stats.kept++; }
    };
    sight.traffic = () => {
      const counts = countedCars();
      if (outlook.thin) {
        if (!drawsStreet()) return false;
        lifted = true; outlook.thin = false;
      }
      try {
        if (!counts) return traffic.call(sight);
        const any = this.shows(sight, counts);
        if (!any) this.stats.skipped++;
        return any;
      } finally { back(); }
    };
  }

  private shows(sight: Any, counts: (car: Any) => boolean) {
    const root = this.ctx.scene.children.find((o) => TRAFFIC.test(o.name));
    if (!root?.visible || !root.children.length) return false;
    const all: Any[] | undefined = (this.ctx.services as Any).vehicles?.all;
    if (!all) return true;
    const e = this.ctx.camera.matrixWorld.elements, v = sight.view, occ = sight.walled ? sight.walls?.occ : null;
    for (let i = 0; i < all.length; i++) {
      const p = all[i].position, dx = p.x - e[12], dz = p.z - e[14];
      if (dx * dx + dz * dz > NEARBY * NEARBY || dx * e[8] + dz * e[10] > 8) continue;
      if (v.active && !v.sees(p.x, p.z, 8)) continue;
      if (occ && occ.hidesBox(p.x - 5, p.y - 1, p.z - 5, p.x + 5, p.y + 4.5, p.z + 5)) continue;
      if (counts(all[i])) return true;
    }
    return false;
  }
}

export function startDoorprep(ctx: Ctx): { follow(): void } | null {
  const q = ctx.config.params, env: Any = ctx.services.env;
  if (live || q.get('doorprep') === 'off' || q.get('inlight') === 'off' || q.get('inside') === 'off' || !env?.movers || !cut.engine) return null;
  live = new Prep(ctx, env);
  cut.notes.doorprep = live.stats;
  return live;
}
