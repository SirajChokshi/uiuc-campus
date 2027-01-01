import * as THREE from 'three/webgpu';
import { placeCover } from '../animcrowd/rainpose.ts';
import type { Ctx } from '../../../core/types.ts';
import { seatFloor } from '../lanes/floor/seated.ts';
import { inSeason, type Model } from '../authored.ts';
import { LIVE_ROWS, type Member, type Roster } from '../roster.ts';
import { seatsOf } from '../kit/cast.ts';
import { Mix, ageOf, castOf, castSeed, isPrime } from '../mix.ts';
import { BUDGETS, SEAT_MP, savedMP, type Budget } from './budget.ts';
import { Lineup, enlist } from './lineup.ts';
import { Close, type Choice } from './close.ts';
import { Covers } from '../popin/cost-cover.ts';
import { Contact, type Grounding } from './contact.ts';
import { leanMesh } from './generated.ts';
import { Flock, Mass, streetside, type Entry } from './mass.ts';
import { simplifierReady } from './simplify.ts';
import { Apart, arrivals } from '../popin/misc.ts';

export { BUDGETS } from './budget.ts';
export { Standins, type Choice } from './close.ts';
export { between } from './poses.ts';

const v = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const LIFT = 0.6;
const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1.9);

export class Frame {
  readonly rot = new THREE.Quaternion(); k = 1; world = new THREE.Matrix4();
  set(world: THREE.Matrix4) { this.world = world; world.decompose(v, this.rot, s); this.k = s.y; return this; }
}

export class Crowds {
  readonly budget: Budget; readonly mass: Mass | null; readonly close: Close;
  readonly shadows: boolean;
  read: Model[] = [];
  private flock: Flock | null; private cast = 0; private apart: Apart | null;
  private root = new THREE.Group(); private contact: Contact; private ctx: Ctx; private last = 0;
  readonly covers: Covers;

  private constructor(R: Roster, ctx: Ctx, budget: Budget, mass: Mass | null) {
    this.budget = budget; this.ctx = ctx; this.mass = mass;
    this.shadows = budget.shadows > 0 && ctx.renderer.shadowMap.enabled;
    this.close = new Close(R, budget, (id) => ctx.assets.get(id));
    this.covers = new Covers(ctx.renderer, ctx.camera, () => ctx.time);
    this.root.name = 'crowd';
    this.flock = mass && new Flock(mass, this.root, this.shadows);
    this.apart = this.flock && !ctx.config.capture ? new Apart(this.flock.mesh(0), this.root) : null;
    this.contact = new Contact(this.root, LIVE_ROWS + budget.rows, seatFloor(ctx.services));
    ctx.scene.add(this.root); this.root.updateMatrixWorld(true);
  }

  static async create(R: Roster, ctx: Ctx) {
    const budget = BUDGETS[ctx.config.quality];
    if (!budget) return null;
    R.vary = 0.04;
    const seed = castSeed(ctx.config), casts = new Map(R.wardrobe.models.map((m) => [m, castOf(ctx.assets.get(m.id) ?? m, seed)]));
    enlist(R.wardrobe, budget.models, (m) => ctx.assets.get(m.id)?.extra?.featured === true, new Mix((m) => casts.get(m)!), (m) => isPrime(ctx.assets.get(m.id) ?? m), (m) => ageOf(ctx.assets.get(m.id) ?? m),
      budget.earned ? { most: budget.earned, each: SEAT_MP, saves: (m) => savedMP(ctx.assets.get(m.id), m.levels[0]) } : undefined);
    const unearned = budget.earned ? Math.min(budget.earned, budget.models + budget.earned - R.wardrobe.models.reduce((n, m) => n + (m.common && m.role !== 'player' ? seatsOf(m.kit) : 0), 0)) : 0;
    R.lineup = new Lineup(R.wardrobe);
    if (!(await simplifierReady)) return null;
    const w = R.wardrobe, cast = w.models.filter((m) => m.role !== 'player' && (m.common || (!m.retired && inSeason(m.season, w.season)))).sort((a, b) => +b.common - +a.common);
    const most = Math.min(budget.layers - unearned, cast.length + 3), mass = w.models.length ? new Mass(R, budget, most, Math.min(most, cast.filter(streetside).length)) : null;
    if (mass) await Promise.all(cast.map((m) => mass.add(m)));
    mass?.settle(ctx.renderer); mass?.settleTable(ctx.renderer);
    R.lean = () => leanMesh(R.shape, R.tables.body);
    const c = new Crowds(R, ctx, budget, mass);
    if (mass) c.read = cast;
    return c;
  }

  begin(cam: THREE.Camera) {
    const dt = Math.max(0, this.ctx.time - this.last); this.last = this.ctx.time; this.covers.begin();
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    this.close.begin(dt); this.flock?.begin(); this.cast = 0; this.light();
  }
  worn: ((m: Model, level: number) => boolean) | null = null;
  end() {
    const p = this.worn && !this.ctx.config.capture ? this.ctx.services.player?.position : undefined;
    if (p) this.close.follow(p.x, p.z, this.worn!);
    this.flock?.end(); this.apart?.end(); this.contact.end(); this.mass?.poses.flush();
  }

  sees(x: number, y: number, z: number) { ball.center.set(x, y + 0.9, z); return frustum.intersectsSphere(ball); }

  taken: ((x: number, y: number, z: number) => boolean) | null = null;
  private lit: Grounding = { k: 0, long: 0, dx: 1, dz: 0 };
  private dusk = 0; private reach = 0; private sx = 1; private sz = 0;
  private grounding(d: number, casts: number) {
    const far = this.budget.contact, g = this.lit;
    if (d > far) { g.k = 0; return g; }
    const open = casts > 0 ? Math.min(1, Math.max(0, (d - casts * 0.7) / (casts * 0.3))) : 1;
    g.k = (0.28 + 0.27 * open) * Math.min(1, (far - d) / (far * 0.25)) * (1 - 0.4 * this.dusk);
    g.long = this.reach * open; g.dx = this.sx; g.dz = this.sz;
    return g;
  }
  private key: THREE.Object3D | null | undefined;
  private light() {
    const e = this.ctx.services.env, L = e?.sunDirection;
    if (this.key === undefined) this.key = this.ctx.scene.getObjectByName('env.sun') ?? null;
    if (this.mass && this.key) (this.mass.lift.value as THREE.Vector3).copy(this.key.position).setLength(this.shadows ? LIFT : 0);
    this.dusk = e?.night ?? 0; this.reach = 0;
    if (!L || e.indoors || L.y < 0.08 || !/clear|cloudy/.test(e.weather)) return;
    const h = Math.hypot(L.x, L.z) || 1;
    this.sx = -L.x / h; this.sz = -L.z / h; this.reach = Math.min(1.6, (0.7 * h) / L.y) * (1 - this.dusk);
  }

  entry(m: Member) { return this.flock && m.model && !m.look.parts && m.model.lods.has(m.model.far) && !this.flock.full ? this.mass!.entry(m.model) : null; }

  private draw(m: Member, e: Entry, at: THREE.Vector3, rot: THREE.Quaternion, d: number, seen: boolean, full: Choice | null, was: number, live: number, k: number, own: boolean) {
    const A = arrivals.of(m);
    placeCover(m.anim, at.x, at.y, at.z, rot, k);
    const B = this.budget, F = this.flock!, casts = !own && this.shadows && d < B.shadows && (d < 15 || this.cast < B.casters) && !A?.faint;
    if (seen && !this.taken?.(at.x, at.y, at.z)) this.contact.push(m.anim.shown, at.x, at.y, at.z, m.anim.size * k, arrivals.dim(m, this.grounding(d, this.shadows ? B.shadows : 0)));
    if (!casts && (full || !seen)) return was;
    const row = F.pose(m, at.x, at.y, at.z, rot, d, live, k);
    if (casts) { F.cast(e, row); this.cast++; }
    if (full || !seen) return -1;
    const level = A ? A.level(F.pick(d, was)) : F.pick(d, was);
    if (!A?.show(this.apart, e, level, row, F.corners(e, level))) F.show(e, level, row);
    return level;
  }
  drawIn(f: Frame, m: Member, e: Entry, d: number, seen: boolean, full: Choice | null, was: number, x = 0, y = 0, z = 0, yaw = 0, live = -1, own = false) {
    v.set(x, y, z).applyMatrix4(f.world);
    return this.draw(m, e, v, yaw ? q.setFromAxisAngle(UP, yaw).premultiply(f.rot) : f.rot, d, seen, full, was, live, f.k, own);
  }
  ground(m: Member, x: number, y: number, z: number, d: number, casts: number, k = 1) {
    if (!this.taken?.(x, y, z)) this.contact.push(m.anim.shown, x, y, z, m.anim.size * k, this.grounding(d, casts));
  }
}
