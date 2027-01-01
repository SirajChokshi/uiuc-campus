import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { dropProp } from '../../play-real/sweep/encounters.ts';
import { groundAt, xz, type Person, type Stage } from '../../packs/encounters/stage.ts';
import { along } from '../area.ts';
import { adoptPerson } from '../hooks.ts';
import type { Keep } from '../api.ts';
import { questWorld, type After, type Area, type Clearing, type QuestSet } from '../index.ts';
import { visible } from './cover.ts';
import { stampStage } from './persona.ts';

const CELL = 120;
export const setKey = (id: string, at: XZ) => `encounter:${id}@${Math.floor(at[0] / CELL)},${Math.floor(at[1] / CELL)}`;

interface Fate { after: After; rest?(o: THREE.Object3D): void; ground?: number; by?: Person; up?: boolean }
interface Left { v: Vehicle; kind: VehicleKind; tag: string; back: boolean }
const parked = new WeakMap<Ctx, Left[]>();
let serial = 0;

const dull = new Map<THREE.Material, THREE.Material>();
export function dim(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh, mat = m.material as THREE.MeshStandardNodeMaterial | undefined;
    if (!m.isMesh || !mat?.emissive || mat.emissive.getHex() === 0) return;
    let q = dull.get(mat);
    if (!q) { const k = mat.clone(); k.emissive.setHex(0); k.emissiveIntensity = 0; dull.set(mat, (q = k)); }
    m.material = q;
  });
}

export class Scene {
  readonly st: Stage;
  readonly id: string;
  at: XZ;
  set: QuestSet | null = null;
  readonly stays = new Set<Person>();
  private fates = new Map<THREE.Object3D, Fate>();
  private tags = new Map<Vehicle, string>();
  private owed: { c: Clearing; area: Area }[] = [];
  private over = false;
  private n = 0;
  private tag = ++serial;

  constructor(st: Stage, id: string, at: XZ) { this.st = st; this.id = id; this.at = [at[0], at[1]]; st.world = this; stampStage(st); }

  private open() {
    if (this.set?.held) return this.set;
    const set = (this.set = questWorld(this.st.ctx).take({ key: setKey(this.id, this.at), area: { at: this.at, r: 6 }, layout: '1', own: true }));
    const left: Map<string, Keep<any>> = (set.data.left ??= new Map());
    for (const [id, k] of left) if (set.get(id) !== undefined) set.keep(id, k); else left.delete(id);
    return set;
  }
  private keep<T>(set: QuestSet, k: Keep<T>) {
    const id = `${this.tag}:${this.n++}`;
    set.data.left.set(id, k);
    set.keep(id, k);
  }

  calm(way: Path | XZ, c: Clearing, r = 10) {
    const area: Area = Array.isArray(way) ? { at: way, r: Math.max(r, 25) } : { path: along({ path: (way as Path).points.map((q) => q.at), r }, 20), r };
    if (this.set?.held) this.set.clear(c, area); else this.owed.push({ c, area });
  }

  begin() {
    const set = this.open();
    for (const { c, area } of this.owed.splice(0)) set.clear(c, area);
  }

  fate(o: THREE.Object3D | null, after: After, rest?: (o: THREE.Object3D) => void, ground?: number) { if (o) this.fates.set(o, { after, rest, ground }); }

  carry(o: THREE.Object3D, p: Person) { const f: Fate = { after: 'stay', ground: 0, by: p }; this.fates.set(o, f); return () => { f.up = true; hold(o, p); }; }

  reclaim(kind: VehicleKind, at: XZ, r = 25): Vehicle | null {
    const V = this.st.ctx.services.vehicles, list = parked.get(this.st.ctx);
    if (!V || !list) return null;
    const i = list.findIndex((q) => q.kind === kind && q.tag === this.id && V.all.includes(q.v) && q.v.driver === 'none' && dist(xz(q.v), at) < r);
    if (i < 0) return null;
    const q = list.splice(i, 1)[0], { v } = q;
    q.back = true;
    this.st.cars.push(v); this.tags.set(v, this.id);
    return v;
  }
  lend(v: Vehicle | null) { if (v) this.tags.set(v, this.id); }

  settle(won: boolean) {
    if (this.over) return;
    this.over = true;
    const { st } = this, S = st.ctx.services;
    const bodies = new Set<THREE.Object3D | undefined>(st.people.map((p) => p.ch?.object));
    const props = st.root.children.filter((o) => !bodies.has(o) && !(o as THREE.Sprite).isSprite);
    const driven = new Set(st.rovers.map((r) => r.v));
    const rides = st.cars.filter((v) => !driven.has(v) && st.alive(v));
    if (!props.length && !rides.length) { this.set?.done(won); return; }
    const set = this.open();
    for (const o of props) {
      const f = this.fates.get(o);
      if (f?.after === 'now') continue;
      const by = f?.by;
      if (by && st.people.includes(by)) {
        dropProp(st, o);
        st.carried.push(() => { if (!st.people.includes(by)) o.removeFromParent(); else if (f.up) hold(o, by); });
        continue;
      }
      dropProp(st, o);
      set.root.add(o);
      const floor = groundAt(st.ctx, o.position.x, o.position.z, o.position.y) + (f?.ground ?? 0);
      const falling = f?.ground !== undefined && o.position.y > floor + 0.02;
      this.keep(set, {
        build: () => o, drop: (q) => q.removeFromParent(), at: (q) => [q.position.x, q.position.z], size: 0.5, after: f?.after ?? 'stay',
        alive: (q) => !!q.parent, rest: (q) => { dim(q); f?.rest?.(q); },
        ...(falling ? { idle: (q: THREE.Object3D, dt: number) => { if (q.position.y > floor) q.position.y = Math.max(floor, q.position.y - 4 * dt); } } : {}),
      });
    }
    for (const v of rides) {
      st.cars = st.cars.filter((q) => q !== v);
      const mine = () => S.vehicles.all.includes(v) && v.driver !== 'player' && v !== S.player.vehicle;
      S.vehicles.setLocked?.(v, false);
      if (v.kinematic) v.setKinematic?.(false);
      const tag = this.tags.get(v), left: Left = { v, kind: v.kind, tag: tag ?? '', back: false };
      if (tag) parked.set(st.ctx, [...(parked.get(st.ctx) ?? []).filter((q) => S.vehicles.all.includes(q.v)), left]);
      this.keep(set, {
        build: () => v, at: (q) => xz(q), size: 1.5, alive: (q) => !left.back && S.vehicles.all.includes(q),
        drop: (q) => { if (!left.back && mine()) { S.traffic?.release(q); S.vehicles.remove(q); } },
      });
    }
    set.done(won);
  }

  release(p: Person) {
    const a = p.actor;
    if (!a || a.vehicle) return false;
    const S = this.st.ctx.services.pedestrians as { adopt?: unknown } | undefined;
    if (!S?.adopt && !a.dismiss) return false;
    p.actor = null; p.stop();
    this.st.drop(p);
    if (!adoptPerson(this.st.ctx, a)) questWorld(this.st.ctx).letGo(a);
    return true;
  }

  sees(p: XZ, r = 1.5) { return visible(this.st.host, p, r); }
}

export function thin(st: Stage, way: Path | XZ, people: number, traffic?: number): { crowd?: number; traffic?: number } {
  if (!st.world) return traffic === undefined ? { crowd: people } : { crowd: people, traffic };
  st.world.calm(way, traffic === undefined ? { people } : { people, traffic });
  return {};
}

export function collect(st: Stage, p: Person, o: THREE.Object3D, then: () => void) {
  if (!o.parent || o.parent !== st.root) { then(); return; }
  const at = xz(o), up = st.world?.carry(o, p);
  const lift = () => {
    p.face = at; p.gesture('pick_up');
    st.after(0.6, () => {
      if (!st.people.includes(p) || o.parent !== st.root) { then(); return; }
      up?.();
      then();
    });
  };
  if (dist(p.pos, at) > 1.4) p.goTo([at[0] + (p.pos[0] - at[0]) * 0.3, at[1] + (p.pos[1] - at[1]) * 0.3], 1.6, lift); else lift();
}

export function hold(o: THREE.Object3D, p: Person) {
  o.position.set(p.position.x + Math.cos(p.yaw) * 0.38, p.position.y + 0.75, p.position.z - Math.sin(p.yaw) * 0.38);
  o.rotation.y = p.yaw;
}
