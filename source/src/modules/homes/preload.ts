import type * as THREE from 'three/webgpu';
import { waitsForHall } from '../../core/hillclimb/walkin-ahead-hold.ts';
import { approaching, Intent, motionOf, type Heading, type Motion, type Reach } from '../../core/preload-approach.ts';
import { fetchAhead } from '../../core/preload-fetch.ts';
import { bounded, Preload } from '../../core/preload-pace.ts';
import { PreloadSite } from '../../core/preload-ready.ts';
import { canUpload, texturesUnder, uploadAhead, uploadOne } from '../../core/preload-upload.ts';
import { BurstPace, GEOMETRY_SHARE, hidden, SHOW_MS } from '../../core/seamless/burst-pace.ts';
import { prioritizeDecodes } from '../../core/slim/decodes.ts';
import type { Stages } from '../../core/staged-images.ts';
import type { Ctx } from '../../core/types.ts';
import type { EstateSpec } from './estate.ts';
import { packHomeTick } from './blocks.ts';
import { toWorld2 } from './fit.ts';
import { resolveBake, type HifiSpec } from './hifi-spec.ts';
import type { P3 } from './meta.ts';
import { WITHIN } from './homes-entry/braking.ts';
import { DriveBytes, NearbyBytes } from './homes-entry/nearby-bytes.ts';
import { swapProbe } from './homes-entry/swap-probe.ts';
import { sooner } from './homes-entry/swap-plan.ts';
import { COPIES_MS, coverUntilSharp, DOOR_M, mayOverlap, overlapLoad } from './seamless/tripcalm-approach.ts';
import { nearHomeStats, overlapNow, pushDecodes, owedNow } from './seamless/near-homes.ts';
import { DriveIntent, livesIn } from './seamless/near-homes-drive.ts';
import { pageLightStats } from './seamless/near-homes-light.ts';
import { WAYPOINT_M } from './seamless/near-homes-park.ts';
import { foresees, NEAR_MS, patience, type Foreseen } from './seamless/weston-outside.ts';

export const HEADING: Heading = { far: 150, hold: 2, cone: 0.7, miss: 25, gain: 0.3, around: 80 };
export const FETCH: Heading = { far: 260, hold: 3, cone: 0.8, miss: 25, gain: 0.4 };
const PARK = 30;
const LAG = 10;
export const INSIDE: Reach = { near: 14, far: 90, lead: 10, park: 30, slack: 15 };
export const PACKED: Reach = { near: 14, far: 150, lead: 18, park: 30, slack: 15 };
const LATE = 2.5, CLOSE = 10;
export const TRIP_MS = 8000, HIDE_MS = 3000, GATE_MS = 2000;
export const NEAR_HIDE_MS = 1000;
export const TRIP_NEAR = 15;
export const KEEP_S = 40;

export interface Copies { stages: Stages | null; expects?: (t: THREE.Texture) => boolean;   shows?: (t: THREE.Texture) => boolean;   outside?: (ms: number) => Promise<void>;   after?: (work: Promise<unknown>) => void }

const chosen = new WeakMap<object, HomePreload>();

export function companions(h: HifiSpec | undefined) {
  if (!h) return [];
  const out = new Set<string>(h.collider ? [h.collider] : []);
  for (const v of Object.values(h.bake.by)) for (const f of Object.values(resolveBake(h.bake, v)?.maps ?? {})) out.add(f);
  return [...out];
}

export class HomePreload {
  readonly site: PreloadSite;
  pace = new Preload(true);
  coming = false;
  arriving = false;
  held = false;
  inside = false;
  spare = false;
  trips = 0;
  private reveal = () => {};
  private begun = false;
  private model: THREE.Object3D | null = null; private extra: THREE.Texture[] = []; private rest?: (m: THREE.Mesh) => boolean;
  kept = false;
  private ctx: Ctx; private id: string; private spec: EstateSpec; private radius: number; private reach: number;
  private ways: [number, number, number][];
  private intent = new Intent(); private fetchIntent = new Intent(); private nearby: NearbyBytes; private driven: DriveBytes;
  private files: string[]; private level: number;
  private fetched = false; private fetching = false;
  private m: Motion | null = null;
  private d = Infinity;
  private left = 0;
  private soonSeen = false; private pledged = false;
  private drove = false;
  private owner: { plan?: { named: boolean; heading: boolean; stopAhead: boolean }; shown?: unknown; here?: unknown; entry?: { path: string; lods?: { level: number; path?: string }[] } }; private way = Infinity; private hurried = false; private backlog = 0; private backlogBefore = 0;
  private unraise: (() => void) | null = null;
  readonly stats = nearHomeStats;
  readonly lightStats = pageLightStats;
  landing = false;
   
  starting = false;
  leadUntil = -Infinity;
  driving = false;
  private forDrive = false;
  private drive = new DriveIntent();
  private parked = false;
  private fetching0 = false;
  private hiding: (() => void) | null = null;
  foreseen(): Foreseen {
    const near = this.site.state.distance, car = ((this.arriving && this.d <= this.arrivesFrom) || this.driving) && near > CLOSE && (near < PACKED.far || this.driving);
    return { on: ((this.soonSeen && this.coming) || car || this.drove) && !this.trips, seconds: this.m ? (this.d - this.reach) / Math.max(this.m.speed, 1.5) : 0, pledge: () => { this.pledged = true; if (car) this.drove = true; } };
  }
  private road(x: number, z: number) {
    const w = this.ways[0];
    try { return this.ctx.services.world?.route?.([x, z], w ? [w[0], w[2]] : [this.spec.origin[0], this.spec.origin[2]], 'drive') ?? null; } catch { return null; }
  }
  private get arrivesFrom() { return Math.max(PARK, this.reach + WITHIN) + LAG; }
  lead() { return { seconds: this.left, hidden: !!this.m && !this.trips && !this.pace.urgent && !this.bounded && this.d - this.reach > Math.max(8, this.m.speed * 3) }; }
  private copies: Copies | null = null; private filled = false;

  constructor(ctx: Ctx, owner: object, id: string, spec: EstateSpec, radius: number, reach: number, level: number, ways: P3[], hifi?: HifiSpec) {
    this.ctx = ctx; this.id = id; this.spec = spec; this.radius = radius; this.reach = reach; this.level = level;
    this.owner = owner;
    this.site = new PreloadSite(ctx, id, 'home', owner);
    this.files = companions(hifi);
    this.nearby = new NearbyBytes(ctx, HEADING.far);
    this.driven = new DriveBytes(ctx);
    const f = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 };
    this.ways = ways.map((p) => { const [x, z] = toWorld2(f, p[0], p[2]); return [x, spec.origin[1] + p[1], z]; });
  }

  get on() { const c = this.ctx.config; return !c?.capture && c?.quality !== 'low' && typeof this.ctx.time === 'number'; }

  follow(loaded: boolean) {
    const pl = this.ctx.services?.player;
    if (!this.on || !pl?.position) return;
    const t = this.ctx.time, m = (this.m = motionOf(this.ctx, pl, t)), [ox, , oz] = this.spec.origin;
    const d = (this.d = Math.max(0, Math.hypot(m.x - ox, m.z - oz) - this.radius));
    let want = sooner(m, ox, oz, d, t, this.intent, HEADING);
    if (m.riding && d < PARK + (this.coming ? 10 : 0) && (this.coming || (m.pullingUp && !this.held))) want = true;
    if (this.coming && !want && !m.passing && d < this.reach) want = true;
    const wp = this.ctx.state?.waypoint, named = !!wp && Math.hypot(wp[0] - ox, wp[1] - oz) - this.radius < WAYPOINT_M;
    const elsewhere = !!wp && !named && Math.hypot(wp[0] - ox, wp[1] - oz) - this.radius > this.reach, plan = this.owner.plan;
    if (plan) plan.named = m.riding && (wp ? named : plan.named);
    const brakes = this.drive.braking(m, pl.vehicle?.speed ?? m.speed, ox, oz, d, this.reach, t) && !this.held && !plan?.stopAhead && !this.drive.gone;
    if (!m.riding) this.drive.drop();
    else if (brakes) this.drive.brake();
    else if (this.drive.on || (!elsewhere && (plan?.named || livesIn(this.ctx, this.owner)))) this.drive.judge(m, ox, oz, d, this.reach, t, !!plan?.named, () => this.road(m.x, m.z));
    if (((this.held || this.drive.gone) && this.driving) || (this.forDrive && this.drive.gone)) want = false;
    const pulls = want && m.pullingUp && d < PARK + 10;
    const drove = (!want || (this.driving && !pulls)) && !this.landing && !this.arriving && this.drive.on && !this.held;
    if (drove) want = true;
    if (this.landing) want = true;
    const other = chosen.get(this.ctx);
    if (want && other && other !== this && !this.landing) {
      if (d + 40 < other.d) other.release(); else want = false;
    }
    if (want) { chosen.set(this.ctx, this); this.kept = true; } else if (other === this) chosen.delete(this.ctx);
    this.driving = want && drove;
    if (this.driving && !loaded) this.forDrive = true;
    if (this.driving && this.forDrive) this.kept = true;
    if (!m.riding || this.landing || this.trips) this.forDrive = false;
    if (this.forDrive && this.drive.gone && !want) this.kept = false;
    if (plan) plan.heading = want && this.drive.on;
    this.coming = want;

    const open = !loaded && !want && !this.fetched && !waitsForHall(this.ctx, d);
    const heading = open && this.fetchIntent.judge(m, ox, oz, d, t, FETCH);
    if (!open) { this.nearby.drop(); this.driven.drop(); }
    const may = open && swapProbe.on && !!this.ctx.assets?.prefetch, free = !chosen.has(this.ctx) && !this.ctx.chunks?.opening;
    const lingers = may && this.nearby.judge(m, d, t, free);
    const drives = may && this.driven.judge(m, ox, oz, d, t, free);
    if ((heading || lingers || drives) && !this.fetching && this.ctx.assets?.prefetch) {
      this.fetching = true;
      const go = () => (this.fetchIntent.on || this.nearby.on || this.driven.on) && !this.site.state.model && !this.begun;
      void this.ctx.assets.prefetch(this.id, this.level, this.files, go).then((ok) => { this.fetching = false; this.fetched = ok || go(); this.driven.done(); });
    }

    let best = this.ways[0], near = Infinity;
    const y = pl.position.y;
    for (const w of this.ways) {
      if (y <= w[1] - 6 || y >= w[1] + 8) continue;
      const q = Math.hypot(w[0] - m.x, w[2] - m.z);
      if (q < near) { near = q; best = w; }
    }
    this.way = near;
    this.backlogBefore = this.backlog; this.backlog = this.ctx.chunks?.backlog ?? 0;
    const eta = best && near < Infinity ? m.eta(best[0], best[2]) : Infinity;
    const reach = want && this.copies?.expects ? PACKED : INSIDE;
    this.inside = near < Infinity && approaching(m, best[0], best[2], reach, this.inside, near);
    if (!this.inside && reach === PACKED && !m.riding && near < PACKED.far && d - this.reach < Math.max(m.speed, 1.5) * PACKED.lead) this.inside = true;
    if (this.drove && (!this.pledged || (d > this.arrivesFrom && !this.drive.on))) this.drove = false;
    if (this.drove) this.inside = true;
    else if (this.pledged && want && !m.riding && near < Infinity) this.inside = true; else if (!want) this.pledged = false;
    this.soonSeen = want && !m.riding && foresees(this.inside, near, d - this.reach, m.speed, PACKED);
    this.left = m.riding ? 8 : (near - CLOSE) / Math.max(m.speed, 1.5) - LATE;
    if (this.parked && !this.held && !this.passing) this.unpark();
    if (this.fetching0 && !this.unraise && this.walkingUp) this.unraise = pushDecodes(this.id, this.level, this.owner.entry?.lods?.find((l) => l.path)?.path);
    if (this.hiding && this.d < this.reach && !this.m?.riding) this.hiding();
    if (this.inside && !want && !this.drove && near > INSIDE.near + INSIDE.slack && d > this.reach) this.inside = false;
    this.spare = this.inside && near > CLOSE && (m.riding || eta > LATE);
    this.pace.brisk = this.landing || (d < this.reach && (!this.driving || this.arriving));
    this.site.near(want || this.inside, near, eta);
  }

  private get passing() { return !this.arriving && !this.landing && (this.drive.on ? this.held : !!this.m?.passing); }
  get passed() { return this.forDrive && this.drive.gone && !this.coming; }
  private unpark() {
    this.parked = false;
    if (!this.model) return;
    if (canUpload(this.ctx.renderer)) void uploadAhead(this.ctx.renderer, this.model, this.pace, { extra: this.extra, skip: this.rest, hold: this.hold, geometry: this.bounded ? GEOMETRY_SHARE : 1 });
  }
  get startLead() { return this.starting && performance.now() < this.leadUntil; }
  get walkingUp() { return this.coming && !!this.m && !this.m.riding && (this.m.speed > 0.8 || this.m.peak > 0.8) && owedNow(this.d - this.reach, Math.max(this.m.speed, this.m.peak)); }
  get owed() { return this.landing || (this.coming && !this.m?.riding && owedNow(this.d - this.reach, this.m?.speed ?? 0)); }
  land() { this.landing = true; this.coming = this.kept = true; this.pace.brisk = true; }
  owesLanding(may: () => boolean) { this.landing = true; const ok = may(); this.landing = false; return ok; }

  private release() { this.drive.drop(); this.driving = false; this.intent.drop(); this.coming = false; this.kept = false; if (chosen.get(this.ctx) === this) chosen.delete(this.ctx); }

  begin() {
    this.begun = this.fetching0 = true; this.hurried = this.parked = false;
    this.pace = this.on ? new BurstPace() : new Preload(true);
    if (this.on && (this.trips > 0 || this.starting)) this.pace.hurry();
    if (this.on && this.landing && !this.trips) this.pace.brisk = true;
    if (this.awaited || this.walkingUp || this.driving) this.unraise = prioritizeDecodes(this.id, this.level);
    const e = this.owner.entry, path = e?.lods?.find((l) => l.path)?.path ?? e?.path;
    if (path && this.on && this.coming && !this.trips && !hidden() && !this.m?.riding && mayOverlap(this.d - this.reach, this.ctx.chunks?.backlog ?? 0, this.backlogBefore)) overlapLoad(this.ctx, path, this.files);
    else if (path && this.on && !this.trips && (this.landing || this.walkingUp || this.driving)) overlapNow(this.ctx, path, this.files);
    const over = this.on && this.files.length && typeof this.ctx.assets?.fetch === 'function' ? fetchAhead(this.ctx.assets, this.files) : () => {};
    return () => { over(); this.fetching0 = false; this.unraise?.(); this.unraise = null; };
  }

  get awaited() { return this.on && (this.arriving || this.landing || this.d < this.reach); }

  hurry() { this.hurried = true; this.pace.hurry(); if (this.parked) this.unpark(); if (!this.bounded || hidden()) this.reveal(); }

   
  attach(c: Copies) {
    this.copies = c;
    const s = c.stages, ex = c.expects;

    this.hold = (t) => !c.shows?.(t) && (!!ex?.(t) || (this.filled && !!s?.full && s.small(t.source)));
    if (this.drove) this.follow(true);
  }
  private hold: ((t: THREE.Texture) => boolean) | undefined;
  private get bounded() { return this.pace instanceof BurstPace && this.pace.engaged; }

  async loaded(model: THREE.Object3D, extra: THREE.Texture[], later?: (m: THREE.Mesh) => boolean) {
    await this.ready(model, extra, later);
    const s = this.copies?.stages, o = this.owner;
    if (!s || this.model !== model || !s.full || s.sharp) return;
    const needed = () => this.model !== model || this.hurried || this.pace.urgent || this.trips > 0 || hidden() || !!o.here || this.way < DOOR_M || !o.shown || o.shown === model || !this.coming || !s.full;
    if (needed()) return;
    let pressed = false;
    const press = () => { if (!pressed) { pressed = true; void s.want(true, false); } };
    if (!this.spare) press();
    await coverUntilSharp({ sharp: () => s.sharp, needed, tick: (dt, waited) => { if (waited > COPIES_MS) press(); packHomeTick(model, dt, false); } });
  }

  private async ready(model: THREE.Object3D, extra: THREE.Texture[], later?: (m: THREE.Mesh) => boolean) {
    this.site.loaded(model);
    this.model = model; this.extra = extra;
    const pace = this.pace, r = this.ctx.renderer;
    if (!this.on) { this.site.uploaded(); return; }
    if (this.passing && !this.trips) { this.rest = later; this.parked = this.drive.on; return; }
    if (pace instanceof BurstPace && this.copies?.stages?.full && !this.spare) pace.hurry();
    if (this.copies?.stages?.full && canUpload(r)) { this.filled = true; this.copies.stages.reside(texturesUnder(model)); if (this.bounded) this.copies.stages.bound(); }
    const up = canUpload(r) ? uploadAhead(r, model, pace, { extra, skip: later, hold: this.hold, geometry: this.bounded ? GEOMETRY_SHARE : 1 }) : Promise.resolve(0);
    if (pace instanceof BurstPace) pace.lead(bounded(up, SHOW_MS));
    if (this.drove) this.copies?.after?.(bounded(up, SHOW_MS));
    this.rest = later;
    void up.then(() => { if (this.model === model && !this.rest) this.site.uploaded(); });
    const rushed = pace.urgent || (this.bounded && hidden());
    const gate = this.site.gate(rushed);
    const now = new Promise<void>((r) => { this.reveal = r; });
    if (this.bounded && !rushed) { await bounded(Promise.race([now, Promise.all([up, gate && bounded(gate, 1000)])]), SHOW_MS); return; }
    const due = !rushed && this.copies?.outside?.(this.drove ? NEAR_MS : patience(this.foreseen().seconds));
    const reached = new Promise<void>((r) => { if (this.d >= this.reach) this.hiding = () => { this.hiding = null; setTimeout(r, NEAR_HIDE_MS); }; });
    await bounded(Promise.race([now, reached, Promise.all([up, gate && bounded(gate, GATE_MS)])]), this.d < this.reach || this.drove || this.landing || rushed ? NEAR_HIDE_MS : HIDE_MS);
    if (due) await Promise.race([now, reached, due]);
    this.hiding = null;
  }

  fill() {
    const model = this.model, r = this.ctx.renderer;
    if (!model || this.filled || !this.on || (this.passing && !this.trips)) return;
    this.filled = true;
    if (canUpload(r)) this.copies?.stages?.reside(texturesUnder(model));
    if (!this.rest) return;
    this.rest = undefined;
    void uploadAhead(r, model, this.pace, { extra: this.extra, hold: this.hold }).then(() => { if (this.model === model) this.site.uploaded(); });
  }

  send(t: THREE.Texture) {
    const s = this.copies?.stages;
    if (s?.full && s.small(t.source)) return;
    if (this.model) void uploadOne(this.ctx.renderer, t, this.pace);
  }

  freed() {
    this.pace.dropped = true; this.pace.hurry();
    this.model = null; this.extra = []; this.rest = undefined; this.filled = false; this.copies = null; this.hold = undefined; this.begun = this.pledged = this.drove = this.hurried = this.parked = this.forDrive = false; this.kept = false;
    this.leadUntil = -Infinity;
    this.site.freed();
  }
}
