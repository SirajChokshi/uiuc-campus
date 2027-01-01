import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type { Actor, Ped } from '../../../pedestrians/api.ts';
import type { ActivityInfo } from '../../api.ts';
import { dist, type Path } from '../../graph.ts';
import type { Person as Cast } from '../../packs/story/person.ts';
import { toPath } from '../../packs/story/rules.ts';
import type { Stage } from '../../packs/story/stage.ts';
import type { Offence, Person, PersonOpts, RealService } from '../api.ts';
import { shielded } from '../hard-real-story/guards.ts';
import { keepRole, partNow, rivalRunner, swapped } from '../hard-real-story/keep.ts';
import { Patience, Voice } from '../../play-patience/patience.ts';
import { react } from '../justice/lines.ts';
import { chasing, forgiven, racing, roleFor, type Scene } from './rules.ts';

export const SLACK = 1.2;
const ALIGHT = 5;

export function taken(ctx: Ctx, p: Person | null | undefined) {
  if (!p?.alive) return false;
  if (p.seized || p.hurt) return true;
  const a = p.actor;
  if (!a || a.vehicle) return false;
  return a.state === 'hurt' || a.state === 'down' || a.state === 'flee' || !!ctx.services.player?.melee?.isFighting(a);
}

interface Inner {
  pose: Anim; briefly: unknown; path: Path | null; s: number; order: number;
  goal?: () => XZ; faceTo: XZ | null; sent: { at: XZ; t: number };
  lagT: number; play: string; v3: V3; shadow: Ped;
  line(a: XZ, b: XZ): Path; rejoin(g: XZ): void;
}

const members = new WeakMap<object, Member>();
const stages = new WeakMap<object, Stage>();
export const gone = new WeakSet<Person>();
export const memberOf = (p: object) => members.get(p);
export const stageOn = (crowd: object, st: Stage) => { stages.set(crowd, st); };

export class Member {
  readonly p: Cast;
  person: Person | null = null;
  private ctx: Ctx;
  private real: RealService;
  private crowd: object;
  private inner: Inner;
  private activity: ActivityInfo | null;
  private held = false;
  private mark: XZ = [0, 0];
  private stood = false;
  private order = 0;
  private alit = -99;
  private raced = -99;
  private temper = new Patience({ settle: 3, recover: 2.5 });
  private voice: Voice | null = null;

  constructor(ctx: Ctx, real: RealService, crowd: object, p: Cast) {
    this.ctx = ctx; this.real = real; this.crowd = crowd; this.p = p; this.inner = p as unknown as Inner;
    this.activity = real.activity();
    members.set(p, this);
    const rider = p as unknown as { board?: (...a: unknown[]) => void }, board = rider.board;
    if (typeof board === 'function') rider.board = (...a) => { this.force(); board.apply(p, a); };
  }
  private get stage() { return stages.get(this.crowd); }
  private get now() { return this.ctx.time ?? 0; }

  bind(who: Actor | Character) {
    const { who: w, look } = this.p, body = 'object' in who;
    const o: PersonOpts = {
      role: roleFor(w, this.activity?.id), name: w.name, source: this.activity?.kind === 'intro' ? 'opening' : 'story',
      activity: this.activity, look,
      seize: () => this.hold(),
      resume: (at, yaw) => { if (!taken(this.ctx, this.person)) this.free(at, yaw); },
      judge: (e) => this.judge(e),
      touchable: () => !shielded(this.stage),
      ...(body ? { touchable: () => !this.p.seat && !shielded(this.stage) } : {}),
    };
    for (const q of [...this.real.people]) if (q.name === w.name && q.alive && (q.released || gone.has(q))) q.banish?.();
    this.held = false;
    if (this.person?.body && !body) this.person.remove();
    this.person = this.real.person(who, o);
    if (body && this.person) this.real.link?.(this.person, this.inner.shadow);
  }
  rejoin(crowd: object) { this.crowd = crowd; this.activity = this.real.activity(); }
  drop() { if (swapped(this.person)) return; this.person?.remove(); this.person = null; this.held = false; }

  private hold() {
    if (this.held) return;
    const p = this.p;
    this.held = true; this.mark = [p.at[0], p.at[1]]; this.stood = p.mode === 'stand'; this.order = this.inner.order;
    p.speed = 0; this.inner.briefly = null;
  }

  private follow(at: V3, yaw: number) {
    const p = this.p, v = this.inner.v3;
    p.at[0] = v.x = at.x; p.y = v.y = at.y; p.at[1] = v.z = at.z; p.yaw = yaw; p.speed = 0;
  }

  tick(): boolean {
    const r = this.person, p = this.p;
    if (!r) return false;
    keepRole(r);
    if (p.seat || r.actor?.vehicle) { this.alit = this.now; return false; }
    if (p.mode !== 'stand' && !this.held && this.racing()) this.raced = this.now;
    if (taken(this.ctx, r)) { this.hold(); this.follow(r.position, r.yaw); return true; }
    if (this.held) this.free(r.position, r.yaw);
    return false;
  }

  private free(at: V3, yaw: number) {
    if (!this.held) return;
    this.held = false;
    const p = this.p, i = this.inner, actor = this.person?.actor;
    this.follow(at, yaw);
    i.sent = { at: [p.at[0], p.at[1]], t: 0 }; i.lagT = 0;
    if (p.seat) return;
    if (!actor) {
      i.play = '';
      if (p.mode === 'walk' && i.path) {
        const { points, s } = i.path, k = i.path.project(p.at).s;
        const rest = points.filter((_, n) => s[n] > k + 1).map((q) => q.at);
        if (!rest.length) rest.push(points[points.length - 1].at);
        i.path = toPath([...i.line(p.at, rest[0]).points.map((q) => q.at), ...rest.slice(1)], 2);
        i.s = 0;
      } else if (p.mode === 'follow' && i.goal) i.rejoin(i.goal());
    }
    if (p.mode !== 'stand') return;
    const pose = i.pose, face = i.faceTo ?? undefined, off = dist(p.at, this.mark);
    if (this.stood && i.order === this.order && off > SLACK) p.walk(this.mark, off > 8 ? 3.5 : 1.8, () => p.stand(pose, face));
    else if (actor) { if (face) actor.face(face); actor.play(pose); }
  }

  force() {
    const r = this.person;
    if (!r || !taken(this.ctx, r)) return;
    this.held = false;
    partNow(this.real, r);
    if (r.actor) this.ctx.services.player?.melee?.fighter(r.actor)?.release();
    r.resume();
  }

  private racing() {
    const st = this.stage, p = this.p;
    if (st) return !this.ctx.services.player?.vehicle && ((!!st.clock && !!p.escort) || rivalRunner(st, p) || racing(st.s.step?.text));
    return racing(this.ctx.services.activities?.objective?.text);
  }

  private scene(): Scene {
    const st = this.stage, p = this.p, P = this.ctx.services.player, now = this.now, car = P?.vehicle, act = P?.performing;
    const path = this.inner.path, end = p.mode === 'walk' && path ? path.points[path.points.length - 1].at : null;
    return {
      race: now - this.raced < 2,
      staged: car
        ? !!p.climbing || now - this.alit < ALIGHT || p.mode === 'follow' || st?.goal.mode === 'wait' || (!!end && dist(end, [car.position.x, car.position.z]) < 10)
        : !!act && /hand|receive|pick|interact|throw|shove|punch|high|hug|clap/.test(act) && !P?.melee?.target,
      pickup: !!car,
      temper: this.temper, now,
    };
  }

  judge(o: Offence) {
    const text = this.stage?.s.step?.text ?? this.ctx.services.activities?.objective?.text;
    if (shielded(this.stage) || chasing(text, this.p.who.name)) return true;
    const s = this.scene(), ok = forgiven(o, s), r = this.person;
    if (ok && s.race && !s.staged && o.byPlayer && o.cause === 'punch' && r && r.role !== 'foe') {
      this.voice ??= new Voice(this.ctx.rng?.('story-fouls') ?? Math.random);
      this.p.bark(react(r, this.activity?.kind ?? 'story', 'blow', this.temper.mood(this.now), this.voice));
    }
    return ok;
  }
}
