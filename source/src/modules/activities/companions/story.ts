import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { who as cast, type Who } from '../packs/story/cast.ts';
import type { Person } from '../packs/story/person.ts';
import type { Scenery, Stage } from '../packs/story/stage.ts';
import { runOf } from '../play-real/justice/settle.ts';
import { roleFor } from '../play-real/story/rules.ts';
import { after, before } from './hook.ts';
import { storyRole } from './roles.ts';
import { actorGone, actorHidden, claim, HEAD, join, joined, part } from './roster.ts';

type Loose = Record<string, any>;
interface Day { casey: Person | null; log?: { met?: boolean } }

const stages = new WeakMap<object, Stage>();
const leading = new WeakSet<Person>();
const left = new WeakSet<Person>();
const meeting = new WeakSet<Person>(), met = new WeakSet<Person>();
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dayOf = (ctx: Ctx) => runOf(ctx)?.session?.data.firstDay as Day | undefined;
const ownsDay = (d: Day | undefined) => !!d && 'company' in d;

export function joinStory(p: Person, lead = false) {
  const w = (p as unknown as Loose).w as { ctx: Ctx } | undefined, ctx = w?.ctx;
  if (!ctx?.services?.player) return;
  const day = dayOf(ctx), casey = day?.casey === p;
  if (casey && ownsDay(day)) { claim(p.walker); return; }
  const id = ctx.services.activities?.active?.id;
  if (roleFor(p.who, id) === 'foe') { claim(p.walker ?? p.rig.body); part(p); return; }
  left.delete(p);
  meeting.delete(p);
  if (lead) leading.add(p);
  if (joined(p)) return;
  const feet: V3 = { x: 0, y: 0, z: 0 };
  const stage = () => stages.get((p as unknown as Loose).w);
  const me = () => ctx.services.player.position;
  const far = () => Math.hypot(me().x - p.at[0], me().z - p.at[1]);
  join(ctx, p, {
    name: p.who.name, role: storyRole(p.who),
    here: () => {
      if (p.retired || left.has(p) || actorGone(p.walker)) return false;
      if (casey) return dayOf(ctx)?.casey === p;
      const st = stage();
      if (!st) return true;
      if (!st.s.live || st.handed || st.set.people.get(p.who.name) !== p) return false;
      return p.mode === 'follow' || !!p.seat || (leading.has(p) && p.mode === 'walk') || far() < 60;
    },
    at: () => {
      const a = p.walker;
      if (actorHidden(a)) return null;
      const car = p.seat?.car;
      if (car) {
        if (car === ctx.services.player.vehicle || car.driver === 'player') return null;
        feet.x = car.position.x; feet.y = car.position.y; feet.z = car.position.z;
        return feet;
      }
      feet.x = p.at[0]; feet.y = p.y; feet.z = p.at[1];
      return feet;
    },
    lift: () => (p.seat ? (p.seat.car.size?.y ?? 1.5) + 0.3 : HEAD),
    body: () => p.walker ?? p.rig.body,
    with: () => {
      if (meeting.has(p) && far() < 3.6) meeting.delete(p);
      if ((casey && !day?.log?.met) || meeting.has(p)) return false;
      if (p.mode === 'follow' || (leading.has(p) && p.mode === 'walk') || (casey && p.mode === 'walk')) return true;
      if (p.seat) return p.seat.car === ctx.services.player.vehicle || !!stage()?.followers.some((f) => f.car === p.seat!.car);
      return far() < 12;
    },
  });
}

export function meetStory(st: Stage, p: Person) {
  if (joined(p) || !p.who.role || met.has(p)) return;
  met.add(p);
  stages.set(st.set.crowd, st);
  joinStory(p);
  meeting.add(p);
}

export function watchStoryCast(proto: object) {
  after(proto, 'follow', (p: Person) => { leading.delete(p); joinStory(p); });
  after(proto, 'update', (p: Person) => {
    claim(p.walker);
    if (joined(p) || left.has(p)) { if (meeting.has(p) && p.mode === 'follow') meeting.delete(p); return; }
    const ctx = ((p as unknown as Loose).w as { ctx: Ctx } | undefined)?.ctx;
    if (!ctx) return;
    const day = dayOf(ctx);
    if (day?.casey === p) { joinStory(p); return; }
    const st = stages.get((p as unknown as Loose).w);
    if (!st) return;
    if (st.goal?.mode === 'lead' && !st.goal.race && gap(st.goal.at, p.at) < 3) joinStory(p, true);
    else if (p.seat && (p.seat.car === st.car || st.followers.some((f) => f.car === p.seat!.car))) joinStory(p);
  });
  for (const k of ['dismiss', 'handOver']) after(proto, k, (p: Person, out: boolean) => { if (out) partStory(p); });
  before(proto, 'remove', partStory);
  after(proto, 'recast', (p: Person) => { met.delete(p); left.delete(p); leading.delete(p); });
}

export function partStory(p: Person) { met.delete(p); left.add(p); leading.delete(p); part(p); }

function ride(st: Stage, d: { car: any; leaving?: boolean }, owner: Who, list: () => readonly unknown[], lead: boolean) {
  const id = st.s.activity?.id;
  if (roleFor(owner, id) === 'foe') return;
  const feet: V3 = { x: 0, y: 0, z: 0 };
  join(st.ctx, d, {
    name: owner.name, role: storyRole(owner),
    here: () => st.s.live && !st.handed && !d.leaving && list().includes(d) && st.ctx.services.vehicles.all.includes(d.car),
    at: () => {
      if (lead && (st.goal?.race || st.s.data.leader !== d)) return null;
      if (st.get(owner)?.seat?.car === d.car) return null;
      feet.x = d.car.position.x; feet.y = d.car.position.y; feet.z = d.car.position.z;
      return feet;
    },
    lift: () => (d.car.size?.y ?? 1.5) + 0.3,
    with: () => true,
  });
}

export function watchStoryStage(stage: object, scenery: object) {
  after(stage, 'tick', (st: Stage) => { stages.set(st.set.crowd, st); });
  after(stage, 'follow', (st: Stage, p: Person | undefined) => { stages.set(st.set.crowd, st); if (p) joinStory(p); });
  after(stage, 'board', (st: Stage, _o: unknown, a: any[]) => { stages.set(st.set.crowd, st); const p = st.get(a[0]); if (p) joinStory(p); });
  after(stage, 'seat', (st: Stage, _o: unknown, a: any[]) => { stages.set(st.set.crowd, st); const p = st.get(a[0]); if (p) joinStory(p); });
  after(stage, 'cast', (st: Stage, p: Person) => { stages.set(st.set.crowd, st); left.delete(p); });
  after(stage, 'shadow', (st: Stage, f: Loose | null, a: any[]) => { const o = a[0]?.owner; if (f && o) ride(st, f as any, cast(o), () => st.followers, false); });
  after(stage, 'driver', (st: Stage, d: Loose | null, a: any[]) => { const o = a[0]?.owner; if (d && o) ride(st, d as any, cast(o), () => st.drivers, true); });
  before(scenery, 'leave', (_s: Scenery, a: any[]) => partStory(a[0]));
  before(scenery, 'clear', (s: Scenery) => { for (const p of s.people.values()) partStory(p); });
}
