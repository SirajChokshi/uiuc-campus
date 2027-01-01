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
import { toWorld2 } from './fit.ts';
import { resolveBake, type HifiSpec } from './hifi-spec.ts';
import type { P3 } from './meta.ts';
import { WITHIN } from './homes-entry/braking.ts';
import { DriveBytes, NearbyBytes } from './homes-entry/nearby-bytes.ts';
import { swapProbe } from './homes-entry/swap-probe.ts';
import { sooner } from './homes-entry/swap-plan.ts';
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
  private unraise: (() => void) | null = null;
  foreseen(): Foreseen {
    const near = this.site.state.distance, car = this.arriving && this.d <= this.arrivesFrom && near > CLOSE && near < PACKED.far;
    return { on: ((this.soonSeen && this.coming) || car || this.drove) && !this.trips, seconds: this.m ? (this.d - this.reach) / Math.max(this.m.speed, 1.5) : 0, pledge: () => { this.pledged = true; if (car) this.drove = true; } };
  }
  private get arrivesFrom() { return Math.max(PARK, this.reach + WITHIN) + LAG; }
  lead() { return { seconds: this.left, hidden: !!this.m && !this.trips && !this.pace.urgent && !this.bounded && this.d - this.reach > Math.max(8, this.m.speed * 3) }; }
  private copies: Copies | null = null; private filled = false;

  constructor(ctx: Ctx, owner: object, id: string, spec: EstateSpec, radius: number, reach: number, level: number, ways: P3[], hifi?: HifiSpec) {
    this.ctx = ctx; this.id = id; this.spec = spec; this.radius = radius; this.reach = reach; this.level = level;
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
    const other = chosen.get(this.ctx);
    if (want && other && other !== this) {
      if (d + 40 < other.d) other.release(); else want = false;
    }
    if (want) { chosen.set(this.ctx, this); this.kept = true; } else if (other === this) chosen.delete(this.ctx);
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
    const eta = best && near < Infinity ? m.eta(best[0], best[2]) : Infinity;
    const reach = want && this.copies?.expects ? PACKED : INSIDE;
    this.inside = near < Infinity && approaching(m, best[0], best[2], reach, this.inside, near);
    if (!this.inside && reach === PACKED && !m.riding && near < PACKED.far && d - this.reach < Math.max(m.speed, 1.5) * PACKED.lead) this.inside = true;
    if (this.drove && (!this.pledged || d > this.arrivesFrom)) this.drove = false;
    if (this.drove) this.inside = true;
    else if (this.pledged && want && !m.riding && near < Infinity) this.inside = true; else if (!want) this.pledged = false;
    this.soonSeen = want && !m.riding && foresees(this.inside, near, d - this.reach, m.speed, PACKED);
    this.left = m.riding ? 8 : (near - CLOSE) / Math.max(m.speed, 1.5) - LATE;
    if (this.inside && !want && !this.drove && near > INSIDE.near + INSIDE.slack && d > this.reach) this.inside = false;
    this.spare = this.inside && near > CLOSE && (m.riding || eta > LATE);
    this.pace.brisk = d < this.reach;
    this.site.near(want || this.inside, near, eta);
  }

  private get passing() { return !!this.m?.passing && !this.arriving; }

  private release() { this.intent.drop(); this.coming = false; this.kept = false; if (chosen.get(this.ctx) === this) chosen.delete(this.ctx); }

  begin() {
    this.begun = true;
    this.pace = this.on ? new BurstPace() : new Preload(true);
    if (this.on && this.trips > 0) this.pace.hurry();
    if (this.awaited) this.unraise = prioritizeDecodes(this.id, this.level);
    const over = this.on && this.files.length && typeof this.ctx.assets?.fetch === 'function' ? fetchAhead(this.ctx.assets, this.files) : () => {};
    return () => { over(); this.unraise?.(); this.unraise = null; };
  }

  get awaited() { return this.on && (this.arriving || this.d < this.reach); }

  hurry() { this.pace.hurry(); if (!this.bounded || hidden()) this.reveal(); }

   
  attach(c: Copies) {
    this.copies = c;
    const s = c.stages, ex = c.expects;

    this.hold = (t) => !c.shows?.(t) && (!!ex?.(t) || (this.filled && !!s?.full && s.small(t.source)));
    if (this.drove) this.follow(true);
  }
  private hold: ((t: THREE.Texture) => boolean) | undefined;
  private get bounded() { return this.pace instanceof BurstPace && this.pace.engaged; }

  async loaded(model: THREE.Object3D, extra: THREE.Texture[], later?: (m: THREE.Mesh) => boolean) {
    this.site.loaded(model);
    this.model = model; this.extra = extra;
    const pace = this.pace, r = this.ctx.renderer;
    if (!this.on) { this.site.uploaded(); return; }
    if (this.passing && !this.trips) { this.rest = () => true; return; }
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
    await bounded(Promise.race([now, Promise.all([up, gate && bounded(gate, GATE_MS)])]), this.d < this.reach || this.drove || rushed ? NEAR_HIDE_MS : HIDE_MS);
    if (due) await Promise.race([now, due]);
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
    this.model = null; this.extra = []; this.rest = undefined; this.filled = false; this.copies = null; this.hold = undefined; this.begun = this.pledged = this.drove = false; this.kept = false;
    this.site.freed();
  }
}
