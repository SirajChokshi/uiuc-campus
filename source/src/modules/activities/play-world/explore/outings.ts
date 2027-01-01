import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Appearance } from '../../../characters/api.ts';
import { ownHosts, postFor } from '../../nmission/hosts.ts';
import { hosted } from '../../nmission/quietmark.ts';
import type { Outing, Person } from '../../packs/explore/outing.ts';
import type { Prop, PropKind } from '../../packs/explore/props.ts';
import { along } from '../../packs/explore/rules.ts';
import { definePack, type PackHost, type Session } from '../../packs.ts';
import { roster } from '../../play-real/sweep/enrol.ts';
import { kit, type Plan } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { forgetMeetings, grounded, Grounds, inWorld, keeperAt, lendPeople, meeting, tendGrounds, type Meeting } from './grounds.ts';

const GROUNDED = new Set(['explore-hunt', 'explore-guide', 'explore-treasure', 'explore-lantern']);

export const HOSTS: Record<string, { name: string; look: Appearance; hello: string }> = {
  'explore-guide': { name: 'Renata', look: { seed: 4100, outfit: 'staff' }, hello: 'Oh, are you our guide? The group’s right here!' },
  'explore-lantern': { name: 'Luz', look: { seed: 6120, outfit: 'casual', backpack: false }, hello: 'Fancy a stroll by lantern light?' },
};
const VISITORS: { name: string; seed: number; sex: string }[] = [
  { name: 'Walter', seed: 4101, sex: 'male' }, { name: 'Ifeoma', seed: 4102, sex: 'female' }, { name: 'Gus', seed: 4103, sex: 'male' }, { name: 'Mei', seed: 4104, sex: 'female' },
];

function dress(ctx: Ctx, seed: number, sex: string): Appearance {
  const m = (ctx.services.characters?.models?.('casual') ?? []).filter((q) => q.sex === sex && /^(student|grad_student|casual|visitor|fan)?$/.test(q.occupation ?? '') && !/winter/i.test(q.season)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const k = m[seed % (m.length || 1)];
  return k ? { seed, outfit: 'casual', model: k.id } : { seed, outfit: 'casual' };
}

function green(sites: Sites, start: XZ): XZ {
  const busy = sites.landmarks.filter((l) => Math.hypot(l.at[0] - start[0], l.at[1] - start[1]) < 60).flatMap((l) => [l.at, l.center]);
  for (const room of [7, 0]) for (let i = 0; i < 36; i++) {
    const c = along(start, 60 + i * 30, 5 + Math.floor(i / 12) * 2.5);
    if (busy.some((b) => Math.hypot(b[0] - c[0], b[1] - c[1]) < room)) continue;
    if ([c, ...[0, 90, 180, 270].map((d) => along(c, d, 2.6))].every((q) => !sites.blocked(q, 0.6) && !sites.onRoadway(q)) && sites.clearLine(start, c) && !sites.fenced(start, c)) return c;
  }
  return sites.open(start, 12, 1);
}

export function meetingFor(h: PackHost, id: string, start: XZ): Meeting | null {
  const who = HOSTS[id];
  if (!who) return null;
  const base = { key: `explore:${id.slice(8)}:meet`, activity: id, start, hello: who.hello };
  if (id === 'explore-guide') {
    const c = green(h.sites, start), boss = along(c, 0, 1.5);
    return { ...base, at: c, folk: 1 + VISITORS.length, stage(g) {
      g.prop('pennant', along(c, 300, 2.6), 0, undefined, { id: 'pennant' });
      g.person(who.name, boss, who.look, start, { keeper: true });
      VISITORS.forEach((v, k) => g.person(v.name, along(c, 70 + k * 75, 2.2), dress(g.ctx, v.seed, v.sex), boss));
    } };
  }
  const at = postFor(h.sites, start, kit.yawTo(start, [start[0] + 1, start[1]]), (q) => h.ground(q).y) ?? h.sites.nearby(start, 2.5, 4, 1);
  return { ...base, at, folk: 1, stage: (g) => { g.person(who.name, at, who.look, start, { keeper: true }); } };
}

type Loose = Record<string, any>;

export function groundOutings(outing: { prototype: Outing }, person: new (...a: ConstructorParameters<typeof Person>) => Person) {
  lendPeople(person);
  const O = outing.prototype as Loose, prop = O.prop, ask = O.person, linger = O.linger, dispose = O.dispose;
  O.prop = function (this: Outing, kind: PropKind, at: XZ, yaw = 0, color?: number, ...more: unknown[]): Prop {
    const g = Grounds.of(this.s);
    if (!g) return prop.call(this, kind, at, yaw, color, ...more);
    return g.prop(kind, at, yaw, color, kind === 'pennant' && g.also?.stood.has('pennant') ? { id: 'pennant' } : kind === 'lectern' && (this as Loose).stands instanceof Map ? { firm: true } : {});
  };
  O.person = function (this: Outing, name: string, at: XZ, look: Appearance, face?: XZ): Person {
    const g = Grounds.of(this.s);
    if (!g) return ask.call(this, name, at, look, face);
    const p = g.person(name, at, look, face ?? this.here, { id: g.slot(name, this.people.filter((q) => q.name === name).length) });
    this.people.push(p);
    roster(this.ctx)?.enrol(p.actor ?? p.body, { source: 'explore', role: this.people.length > 1 ? 'client' : 'host', name, look, activity: this.s.activity });
    return p;
  };
  O.linger = function (this: Outing) { if (Grounds.of(this.s)) this.kept = true; else linger.call(this); };
  O.dispose = function (this: Outing) {
    const g = Grounds.of(this.s);
    if (!g) { dispose.call(this); return; }
    const o = this as Loose, kept = this.kept;
    this.kept = true;
    dispose.call(this);
    if (!kept && o.ended !== 'won' && o.left > 0) this.s.hud.subtitle('', '');
    this.props.dispose();
    g.done();
  };
}

export function adopt(id: string, start: XZ, plan: Plan): Plan {
  if (!GROUNDED.has(id) || grounded(plan) || !plan.script?.begin || plan.script.stage) return plan;
  const path: XZ[] = [start, ...plan.steps.map((s) => s.at).filter((p): p is XZ => !!p && Math.hypot(p[0] - start[0], p[1] - start[1]) > 5)];
  return inWorld(plan, { key: `explore:${id.slice(8)}`, path, stage: (g) => { g.joined = (s) => joined(g, s); } });
}
function joined(g: Grounds, s: Session) {
  const o = s.data.explore as Loose | undefined;
  if (o && g.also?.meet && 'meet' in o) o.meet = g.also.meet.at;
  if (g.claims) g.sweep();
}

export const groundsPack = definePack({
  patch(list) {
    for (const a of list) if (GROUNDED.has(a.id)) {
      const plan = a.plan;
      a.plan = (from, n, rng) => { const p = plan(from, n, rng); return p && n >= 0 ? adopt(a.id, from, p) : p; };
    }
  },
  setup(h) {
    forgetMeetings(h); ownHosts.clear();
    for (const a of h.activities) {
      const m = meetingFor(h, a.id, a.at);
      if (m) { ownHosts.add(a.id); meeting(h, m); }
    }
  },
  update(dt) {
    tendGrounds(dt);
    if (hosted.at !== mark) { others = hosted.at; hosted.at = mark; }
  },
});
let others: typeof hosted.at;
const mark = (x: number, z: number) => keeperAt(x, z) ?? others?.(x, z);
