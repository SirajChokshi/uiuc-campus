import { GROUP, groups, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { pushPace } from '../../interiors/fix/clutter-push.ts';
import type { Body } from '../body.ts';
import { Corridor } from '../ngen/corridor.ts';
import { INDOOR_JOG, JOG, WALK } from '../feel/drive.ts';
import { Passing, type Bystander } from '../ngen/pass.ts';
import { Authored } from './authored.ts';
import { Guide } from './passage.ts';
import { StairPace } from '../nstairs/pace.ts';
import { planOf } from './plan.ts';
import { tightness } from './scale.ts';

export const STROLL = 1.95, HURRY = 3.7;
const LONG = 14;
const MASK = groups(GROUP.all, GROUP.static | GROUP.prop);

export function strolls(width: number, run: number, height: number, own: boolean, kind: string, was = false) {
  if (own) return tightness(width || 1, run, height, true) > 0.5;
  if (run > LONG + (was ? 4 : 0)) return false;
  return tightness(width, run, height, false, kind) > (was ? 0.3 : 0.6);
}

export function indoorPace(want: number, top: number, sprint: boolean) {
  if (want <= 0) return want;
  if (sprint) return Math.min(want, HURRY);
  return want <= WALK || top <= WALK ? want : WALK + (STROLL - WALK) * Math.min(1, (want - WALK) / (top - WALK));
}

type Seen = { position: V3; state: string; velocity?: V3; anim?: string; alive?: boolean; npc?: { indoor?: boolean; hidden?: boolean } | null };

export class IndoorWalk {
  readonly guide: Guide;
  slow = false;
  gentle = false;
  private on = false;
  private ctx: Ctx;
  private body: Body;
  private wait = 0;
  readonly stairs: StairPace;
  private gather = 0;
  private steady = 0;
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  private spans = [0, 0, 0, 0];
  private seen: Seen[] = [];
  private authored: Authored;
  private near = false;
  private passing: Passing;
  private open = false;
  private gait: { readonly planting: boolean } | null;

  constructor(ctx: Ctx, body: Body, gait: { readonly planting: boolean } | null = null) {
    this.gait = gait; this.ctx = ctx; this.body = body; this.authored = new Authored(ctx);
    this.stairs = new StairPace(ctx, body, this.authored, this.cast, strolls);
    this.guide = body.guide = new Guide(ctx.physics, body.collider);
    this.passing = new Passing(ctx.physics, body.collider, (x, z, r) => ctx.services.pedestrians?.near(x, z, r) as Bystander[] | undefined);
  }

  get busy() { return !this.fresh; }
  get guiding() {
    const b = this.body;
    if (b.guided && this.gait?.planting) b.guided = false;
    return b.guided && this.courteous;
  }

  step(indoors: boolean, free: boolean, pace: number, snug: boolean, fighting: boolean, dt: number) {
    if (indoors) this.stairs.track(); else this.stairs.reset();
    this.sense(indoors, free && pace > 0, dt, fighting);
    const top = snug ? INDOOR_JOG : JOG;
    return this.pace(pace, top, pace > top + 0.1) * (indoors ? pushPace(this.ctx) : 1);
  }

  sense(indoors: boolean, walking: boolean, dt: number, fighting = false) {
    this.body.ledges.on = this.body.pinch.on = indoors;
    if (!indoors) { if (!this.fresh) { this.on = this.near = this.slow = this.gentle = false; this.authored.leave(); this.seen.length = 0; this.idle = true; this.fresh = true; this.meant = this.wait = this.gather = this.steady = 0; this.guide.reset(); } return; }
    this.gentle = !fighting && !((this.ctx.services.police?.level ?? 0) > 0);
    if ((this.wait -= dt) <= 0) { this.wait = 0.2; this.look(); }
    this.gather -= dt;
    if (!walking || !(this.on || this.near)) { this.release(); return; }
    this.body.guided = true;
    this.crowd();
  }
  pass(dt: number) {
    if (!this.open || this.on || !this.gentle || this.fresh || !this.body.grounded) { this.passing.reset(); return false; }
    this.passing.step(this.body.feet, this.body.vel, dt);
    return true;
  }
  get courteous() { return this.on && this.gentle; }
  private idle = true;
  private release() { if (!this.idle) { this.guide.reset(); this.idle = true; } }

  pace(want: number, top: number, sprint: boolean) {
    this.meant = !this.slow || !this.gentle || this.ctx.services.activities?.objective?.timeLeft !== undefined ? 0 : indoorPace(want, top, sprint);
    return this.meant || want;
  }
  meant = 0;
  legs(want: number) { return this.meant > 0 ? Math.min(want, this.meant) : want; }

  private hit(x: number, y: number, z: number, max: number) {
    const d = this.ray.dir; d.x = x; d.y = y; d.z = z;
    return this.ctx.physics.world.castRay(this.ray, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, MASK, this.body.collider)?.timeOfImpact ?? max;
  }

  private look() {
    const S = this.ctx.services, f = this.body.feet, plan = planOf(S.interiors?.clearance, f), fl = S.interiors?.floor, A = this.authored;
    const made = A.sense(f, this.cast);
    const own = !!S.homes?.current || (!made && !plan && !!fl && !fl.rooms.length && fl.height < 3);
    let width = 0, run = 0, height = 3, kind = S.interiors?.inside?.room?.kind ?? '', whole = 0;
    const s = plan?.at(f.x, f.z);
    if (s) {
      const r = plan!.room(s.roomId);
      width = s.width; run = s.run; height = r?.ceiling ?? s.ceiling; kind = s.kind;
      if (r && Number.isFinite(r.width + r.run)) { width = Math.max(width, r.width); run = r.run; }
      whole = tightness(width, run, height, own, kind);
    } else if (made) { width = A.width; run = A.run; height = A.height; kind = A.kind; whole = tightness(width, run, height, false, kind); }
    else {
      const o = this.ray.origin; o.x = f.x; o.y = f.y + 1.6; o.z = f.z;
      height = 1.6 + this.hit(0, 1, 0, 5);
      for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 4, c = Math.cos(t), n = Math.sin(t); this.spans[i] = this.hit(c, 0, n, 12) + this.hit(-c, 0, -n, 12); }
      this.spans.sort((a, b) => a - b);
      width = this.spans[0]; run = this.spans[3];
      whole = tightness(width, run, height, own, kind);
    }
    this.on = whole > (this.fresh ? 0.4 : this.on ? 0.25 : 0.5);
    this.near = made;
    this.open = !!fl?.survey && !S.homes?.current;
    const slow = strolls(width, run, height, own, kind, this.slow);
    if (slow === this.slow) this.steady = 0;
    else if ((this.steady += 0.2) > 0.35 || this.fresh) { this.slow = slow; this.steady = 0; }
    const kept = s ? null : this.stairs.choose(own, kind);
    if (kept !== null) { this.slow = kept; this.steady = 0; }
    this.fresh = false;
  }
  private fresh = true;
  private cast = (from: V3, dir: V3, max: number) => { const o = this.ray.origin; o.x = from.x; o.y = from.y; o.z = from.z; return this.hit(dir.x, dir.y, dir.z, max); };

  private crowd() {
    this.idle = false;
    const G = this.guide, f = this.body.feet, seen = this.seen;
    G.count = 0;
    G.meeting = this.courteous;
    if (G.meeting) G.corridor ??= new Corridor(this.ctx.physics, this.body.collider, (x, z, r) => this.ctx.services.pedestrians?.near(x, z, r));
    if (!this.gentle || !this.on) return;
    if (this.gather <= 0) {
      this.gather = 0.15; seen.length = 0;
      const list = this.ctx.services.pedestrians?.near(f.x, f.z, 3.2) as Seen[] | undefined;
      if (list) for (const p of list) {
        if (seen.length >= G.others.length) break;
        if ((p.state !== 'npc' && p.state !== 'sit') || p.npc?.indoor === false || p.npc?.hidden || Math.abs(p.position.y - f.y) > 1.2) continue;
        if (p.anim === 'down' || p.anim === 'drive' || p.anim === 'ride') continue;
        const dx = p.position.x - f.x, dz = p.position.z - f.z, d = Math.hypot(dx, dz), o = this.ray.origin;
        o.x = f.x; o.y = f.y + 1.4; o.z = f.z;
        if (d > 0.5 && this.hit(dx / d, 0, dz / d, d) < d - 0.3) continue;
        seen.push(p);
      }
    }
    for (const p of seen) {
      if (p.alive === false) continue;
      const q = G.others[G.count++];
      q.x = p.position.x; q.z = p.position.z; q.vx = p.velocity?.x ?? 0; q.vz = p.velocity?.z ?? 0;
      q.seated = p.state === 'sit' || !!p.anim?.startsWith('sit');
    }
  }
}
