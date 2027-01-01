
import * as THREE from 'three/webgpu';
import { Pace } from '../hero-pace.ts';
import type { Load } from '../hero.ts';
import type { Doorway, Part, PartMaker } from './walkin-api.ts';
import { partsKept, partsOf } from './walkin-cross-parts.ts';
import { look, type Dress, type Dressed, type Dresser, type Guard, type Marked } from './walkin-dh-look-hook.ts';
import { build, layoutOf, type Leaves, type More, type Worn } from './walkin-dh-look.ts';
import { follow as followHanded, handed, hookIn, isHanded, tally } from './walkin-dh-look-steps.ts';
import { flights, stairs, type Flight } from './walkin-dh-view-hook.ts';
import { entryOf, prepareOpening } from './walkin-leaf.ts';

type Any = any;
interface Front { way: string; sillY: number; outY: number; risers: unknown[] }
interface Fronts { frontNear?(x: number, z: number, nx?: number, nz?: number, within?: number): Front | undefined }
const fronts: Fronts | null = (() => { try { return (Object.values(import.meta.glob<Fronts>('./walkin-dh-front.ts', { eager: true }))[0]) ?? null; } catch { return null; } })();

export function drawnAlready(f: Flight, K: Fronts | null = fronts) {
  const q = K?.frontNear?.(f.x, f.z, f.nx, f.nz, 1.5);
  return !!q && (q.way === 'steps' || q.way === 'ledge') && q.risers.length > 0 && f.risers.every((r) => r.t > -0.05) && Math.abs(q.sillY - f.inY) < 0.08 && Math.abs(q.outY - f.outY) < 0.12;
}

const GRACE = 0.25;
const PATIENCE = 1500;
const MOST = 12;

interface Kept { d: Doorway; load: Load }
const near = (f: Flight, d: Doorway) => {
  const dx = f.x - d.at.x, dz = f.z - d.at.z;
  return f.nx * d.nx + f.nz * d.nz > 0.8 && Math.abs(dz * d.nx - dx * d.nz) < Math.max(1.5, f.width / 2) && Math.abs(dx * d.nx + dz * d.nz) < 4;
};
const gap = (f: Flight, d: Doorway) => Math.hypot(f.x - d.at.x, f.z - d.at.z);

class Job implements Dressed {
  readonly ready: Promise<boolean>;
  worn: Worn | null = null;
  readonly f: Flight; readonly door: Doorway; readonly load: Load; readonly auto: boolean;
  private pace = new Pace();
  private on = true; private dead = false;
  private hidden: [THREE.Object3D, number][] = [];
  private parts: object[];
  private end: (j: Job) => void;
  private scene: THREE.Object3D;

  constructor(f: Flight, door: Doorway, load: Load, auto: boolean, scene: THREE.Object3D, make: (l: Leaves) => ReturnType<typeof build>, end: (j: Job) => void) {
    this.f = f; this.door = door; this.load = load; this.auto = auto; this.scene = scene; this.end = end;
    this.parts = door.exit?.inside ? partsOf(load, door.exit.inside) : [];
    this.pace.brisk = true;
    this.ready = this.run(make).catch((e) => { console.warn('[walkin] look', e); return false; });
  }

  private async run(make: (l: Leaves) => ReturnType<typeof build>) {
    let leaves: Leaves = {};
    try {
      const o = await prepareOpening(this.door, this.load), e = entryOf(this.door, this.load);
      if (o) leaves = { own: o.own, gone: e?.found?.gone };
    } catch {   }
    if (this.dead) return false;
    const w = await this.pace.run(make(leaves));
    if (this.dead) { w?.dispose(); return false; }
    if (!w) return false;
    this.worn = w;
    this.apply();
    return true;
  }

  get meshes() { return this.worn?.meshes ?? []; }
  get guards(): readonly Guard[] { return this.worn?.guards ?? []; }
  get stale() { return (this.door.hero && this.door.hero.got !== this.load) || !!this.worn?.lost || !partsKept(this.load, this.parts); }

  private apply() {
    const w = this.worn;
    if (!w) return;
    w.show(this.on);
    if (this.on && this.auto) this.cover(); else this.uncover();
  }
  cover() {
    if (!this.auto || !this.worn?.shown) return;
    const L = layoutOf(this.f);
    if (!L) return;
    const f = this.f, c = new THREE.Vector3();
    const visit = (o: THREE.Object3D, tagged: boolean) => {
      if (o.userData.walkinLook) return;
      const t = tagged || o.userData.walkinSteps === true, m = o as THREE.Mesh;
      if (t && m.isMesh && m.layers.mask && m.geometry) {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        m.updateWorldMatrix(true, false);
        c.copy(m.geometry.boundingSphere!.center).applyMatrix4(m.matrixWorld);
        const dx = c.x - f.x, dz = c.z - f.z, a = dx * f.nx + dz * f.nz, s = dz * f.nx - dx * f.nz;
        if (Math.abs(s) < f.width / 2 + 0.5 && a > L.a0 - 1.5 && a < L.a1 + 1.5) { this.hidden.push([m, m.layers.mask]); m.layers.mask = 0; }
      }
      for (const k of o.children) visit(k, t);
    };
    for (const r of this.scene.children) if (r !== this.load.group && (r.userData.walkinSteps || /walkin|step/i.test(r.name))) visit(r, false);
    visit(this.load.group, false);
  }
  private uncover() { for (const [m, mask] of this.hidden) if (!m.layers.mask) m.layers.mask = mask; this.hidden = []; }

  show(on: boolean) { this.on = on; this.apply(); }
  dispose() {
    if (this.dead) return;
    this.dead = true;
    this.uncover(); this.worn?.dispose(); this.worn = null;
    this.end(this);
  }
}

const FAR = 1, BOTH = 2;

export function keepInside(shell: Any): () => void {
  const V = shell?.view;
  if (!V || typeof V.side !== 'function') return () => {};
  const was = V.side;
  const side = (o: THREE.Object3D, clear: boolean) => {
    const k = was(o, clear);
    if (k !== BOTH || o.userData.walkinLook !== 'in' || shell.inside) return k;
    const g = shell.c?.load?.group, G = shell.gates?.[0];
    if (!g) return k;
    let r: THREE.Object3D = o;
    while (r.parent && r.parent.parent) r = r.parent;
    if (r !== g) return k;
    if (!(shell.opened > 0)) return FAR;
    if (!G) return k;
    const foot = o.userData.walkinFoot as number | undefined;
    return foot === undefined || G.y - G.hh <= foot + 0.08 ? FAR : k;
  };
  V.side = side;
  return () => { if (V.side === side) V.side = was; };
}

const make: PartMaker = (w): Part | null => {
  const ctx = w.ctx;
  if (!ctx.scene || ctx.config?.capture) return null;
  const jobs = new Map<string, Job>();
  const doors: Kept[] = [];
  const stats = { built: 0, failed: 0, ms: 0, worst: 0 };
  let seen = -1, wait = 0, prune = 0, unhook: (() => void) | null = null;

  hookIn();
  const start = (f: Flight, door: Doorway, load: Load, o: More | undefined, auto: boolean) => {
    if (!f || f.kind === 'generated' || !door || !load?.group || !layoutOf(f, o)) return null;
    jobs.get(f.id)?.dispose();
    if (jobs.size >= MOST) jobs.values().next().value?.dispose();
    const j = new Job(f, door, load, auto, ctx.scene, (l) => build(ctx, f, door, load, o, l), (q) => { if (jobs.get(f.id) === q) jobs.delete(f.id); });
    jobs.set(f.id, j);
    void j.ready.then((ok) => {
      if (jobs.get(f.id) !== j) return;
      if (ok && j.worn) { stats.built++; stats.ms += j.worn.report.ms; stats.worst = Math.max(stats.worst, j.worn.report.ms); } else stats.failed++;
    });
    return j;
  };

  const by: Dresser = { auto: true, dress: (f, door, load, o) => start(f, door, load, o, false) };
  look.by = by;

  const note = (d: Doorway, load: Load) => {
    const i = doors.findIndex((k) => k.d.exit === d.exit && gap(d.at as unknown as Flight, k.d) < 0.5);
    if (i >= 0) doors.splice(i, 1);
    doors.push({ d, load });
    if (doors.length > 24) doors.shift();
    seen = -1;
  };

  const follow = () => {
    for (const j of [...jobs.values()]) if (j.auto && (flights.get(j.f.id) !== j.f || isHanded(j.f))) j.dispose();
    if (!by.auto) return;
    for (const f of flights.values() as Iterable<Marked>) {
      if (f.kind !== 'authored' || f.look === false || jobs.has(f.id) || isHanded(f) || drawnAlready(f)) continue;
      let best: Kept | null = null;
      const c = w.now;
      if (c && near(f, c.door)) best = { d: c.door, load: c.load };
      for (const k of doors) if (k.d.hero.got === k.load && near(f, k.d) && (!best || gap(f, k.d) < gap(f, best.d))) best = k;
      if (best) start(f, best.d, best.load, { unless: true }, true);
    }
  };

  const clear = () => { unhook?.(); unhook = null; for (const j of [...jobs.values()]) j.dispose(); doors.length = 0; seen = -1; };

  const part: Part & { look: unknown } = {
    fitted(d, load) { note(d, load); return d; },
    readying(d, load) {
      note(d, load);
      const mine = [...jobs.values()].filter((j) => j.load === load && !j.worn && near(j.f, d));
      if (!mine.length) return;
      return Promise.race([Promise.all(mine.map((j) => j.ready)), new Promise((ok) => setTimeout(ok, PATIENCE))]);
    },
    opened(c) { note(c.door, c.load); unhook?.(); unhook = keepInside(w.shell); for (const j of jobs.values()) if (j.load === c.load) j.worn?.sync(); },
    crossed(c) { for (const j of jobs.values()) if (j.load === c.load) j.worn?.sync(); },
    tick(dt) {
      if (seen !== stairs.version) {
        if ((wait += dt) >= GRACE || !flights.size) { seen = stairs.version; wait = 0; follow(); }
      }
      if (handed.size && w.now) followHanded();
      if (!jobs.size) return;
      for (const j of jobs.values()) j.worn?.sync();
      if ((prune -= dt) > 0) return;
      prune = 1;
      for (const j of [...jobs.values()]) {
        if (j.stale) { j.dispose(); seen = -1; } else j.cover();
      }
    },
    rest: clear,
    look: { stats, handed, tally, jobs, by, build: (f: Flight, d: Doorway, l: Load, o?: Dress) => build(ctx, f, d, l, o) },
  };
  return part;
};
export default make;
