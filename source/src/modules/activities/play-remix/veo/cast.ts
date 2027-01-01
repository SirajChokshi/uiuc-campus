import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { anim } from '../../packs/encounters/extras.ts';
import { Person } from '../../packs/encounters/stage.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import { notice, Tempers, Voice } from '../../play-patience/patience.ts';
import type { Offence } from '../../play-real/api.ts';
import { roster, type Hold } from '../../play-real/sweep/enrol.ts';
import { weigh } from '../../play-real/justice/rules.ts';
import { cast, castId, shelve, type Body } from '../../play-world/veo/keep.ts';
import type { QuestSet } from '../../play-world/index.ts';
import { kit } from '../../plan.ts';
import type { CastOpts } from './api.ts';
import { costOf, forgivable, ONLOOKER, REACT } from './temper.ts';
import { castGender, castLook, type CastLook, castNameFor, keptFits, settleLook } from '../persona.ts';
import { LEAD } from './api.ts';
import { leadLook } from './robin.ts';

interface Member { p: Person; hold: Hold | null; gone: boolean; own: boolean; last: number; set: QuestSet; id: string }
interface Kept extends Body { look?: CastLook; hold: Hold | null; m: Member | null; judge: ((f: Offence) => boolean) | null }

export const xz = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];

export class Cast {
  private s: Session;
  private rides: Rides;
  private people: Member[] = [];
  set!: QuestSet;
  private tempers = new Tempers<Person>(() => ({ settle: 6, recover: 1.5 }));
  private voice = new Voice();

  constructor(s: Session, rides: Rides) { this.s = s; this.rides = rides; }

  get count() { return this.people.length; }

  has(set: QuestSet, id: string) { const b = set.get<Kept>(id); return !!b && !b.m; }

  add(name: string, at: XZ, o: CastOpts = {}, set = this.set, key = name): Person {
    const { s } = this, pose = (o.pose && anim(s.ctx, o.pose)) || 'idle';
    let id = castId(s.ctx, set, key, at);
    for (let i = 1; set.get<Kept>(id)?.m; i++) id = `${key}~${i}`;
    const want = wearer(name, o), was = set.get<Kept>(id);
    name = castNameFor(want.gender, want.seed ?? 0, name);
    if (was && !keptFits(was.look ?? was.p.look, want, s.ctx.services.characters)) set.release(id, 'now');
    const b = cast(s.ctx, s.sites, set, id, at, () => stand(s, set, name, at, { ...o, look: want }), { look: want }) as Kept, p = b.p;
    if (p.name !== name) { p.name = name; p.ped.name = name; }
    p.play(pose);
    p.face = o.face === undefined ? () => s.here : o.face;
    const m: Member = { p, hold: b.hold, gone: false, own: !!o.own, last: -9, set, id };
    b.m = m; b.judge = (f) => this.judge(m, f);
    this.people.push(m);
    return p;
  }

  private judge(m: Member, f: Offence) {
    const gentle = f.cause === 'vehicle' && (weigh(f) === 'nudge' || forgivable(f));
    if (f.byPlayer) this.rough(m.p, f, !(gentle || m.own));
    return gentle || m.own;
  }
  rough(p: Person, f: Parameters<typeof costOf>[0], quiet = false) {
    const m = this.people.find((q) => q.p === p), cost = costOf(f), now = this.s.elapsed;
    if (!m || cost <= 0 || now - m.last < 0.4) return;
    m.last = now;
    const felt = this.tempers.of(p).note(cost, now, 1, m.own ? 100 : 90);
    if (!quiet && cost >= 8 && !(m.own && felt.mood === 'done')) p.say(this.voice.say(REACT[felt.mood]), felt.mood === 'easy' ? 'chatter' : 'annoyed');
    if (cost < 20) return;
    let spoke = false;
    for (const o of this.people) {
      if (o === m || o.gone || dist(o.p.pos, p.pos) > 25) continue;
      const seen = notice(o.p.position, o.p.yaw, p.position, 0.5);
      if (seen <= 0) continue;
      this.tempers.of(o.p).note(cost * 0.4, now, seen, 60);
      if (!spoke && seen > 0.5 && !this.busy(o.p)) { spoke = true; o.p.say(this.voice.say(ONLOOKER), 'annoyed'); }
    }
  }
  strain(p: Person) { return this.tempers.of(p).strain(this.s.elapsed); }
  soothe(p: Person, points: number) { this.tempers.of(p).soothe(points, this.s.elapsed); }
  busy(p: Person) { const h = this.people.find((m) => m.p === p)?.hold; return !!h?.busy; }
  release(p: Person) {
    const m = this.people.find((q) => q.p === p);
    if (!m) return;
    m.gone = true;
    this.people = this.people.filter((q) => q !== m);
    this.part(m);
    m.set.release(m.id, 'leave');
  }
  private part(m: Member) { const b = m.set.get<Kept>(m.id); if (b) { b.m = null; b.judge = null; } }
  drop(v: Vehicle) { shelve(this.s.ctx, this.rides, this.s, v); }

  update(dt: number) {
    for (const m of this.people) { if (m.hold?.held) m.hold.keep(); else m.p.update(dt); }
  }

  clear() {
    for (const m of this.people.splice(0)) { this.part(m); m.set.release(m.id, 'leave'); }
  }
}

export { leadLook };

export function wearer(name: string, o: CastOpts = {}): CastLook {
  const plain = kit.student(Math.random, o.look);
  if (name === LEAD) return leadLook(plain);
  return castLook(plain, { role: o.look?.role || (o.role === 'client' ? 'rider' : 'bystander'), name, gender: o.look?.gender ?? castGender({ role: o.look?.role || 'rider', name, seed: o.look?.seed ?? name }) });
}

export function stand(s: { ctx: Session['ctx']; here: XZ; activity?: Session['activity'] }, set: QuestSet, name: string, at: XZ, o: CastOpts = {}): Kept {
  const C = s.ctx.services.characters;
  const look = settleLook(C, wearer(name, o));
  name = castNameFor(look.gender, look.seed ?? 0, name);
  const pose = (o.pose && anim(s.ctx, o.pose)) || 'idle';
  const p = new Person(s.ctx, set.root, name, at, kit.yawTo(at, o.face ?? s.here), look, pose);
  const put = (q: { x: number; y: number; z: number }, yaw: number) => { p.pos[0] = q.x; p.pos[1] = q.z; p.position.set(q.x, q.y, q.z); p.yaw = yaw; };
  const inner = p as unknown as { last: string; dodge: { reset(): void } };
  const r = roster(s.ctx);
  const b: Kept = { p, look, home: [at[0], at[1]], t: 0, hold: null, m: null, judge: null, held: () => !!b.hold?.held, drop: () => { b.hold?.drop(); p.remove(); } };
  const hold = b.hold = r?.enrol(p.actor ?? p.ch, {
    source: 'jobs', role: o.role ?? 'extra', name, look, activity: s.activity ?? r.activity('veo-shift'),
    touchable: () => !p.hidden,
    take: () => { p.speed = 0; },
    follow: put,
    back: (q, yaw) => { put(q, yaw); p.speed = 0; inner.dodge?.reset(); inner.last = ''; },
    judge: (f) => b.judge?.(f) ?? false,
  }) ?? null;
  if (hold?.person) r?.real.link?.(hold.person, p.ped);
  return b;
}
