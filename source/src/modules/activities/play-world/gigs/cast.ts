import type { XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist } from '../../graph.ts';
import type { Person } from '../../play-real/api.ts';
import type { Plan } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { adoptPerson, type Adopted } from '../hooks.ts';
import type { QuestSet, QuestWorld } from '../index.ts';
import { fitsRole } from '../persona.ts';
import type { Stamped } from '../../persona.ts';

export const DRAWN = 115, AHEAD = 170;
export const LINGER = 8;
const BACK = 45;

export const xz = (o: { position: { x: number; z: number } }): XZ => [o.position.x, o.position.z];
export const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
export const spotKey = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;

export const layer = (ctx: Ctx | undefined): QuestWorld | undefined => ctx?.services?.questWorld;

const me = (ctx: Ctx): XZ => { const p = ctx.services.player?.position; return p ? [p.x, p.z] : [0, 0]; };

export function noticed(ctx: Ctx, p: XZ, r = 1) {
  const w = layer(ctx);
  if (!w || ctx.services.interiors?.inside) return false;
  return dist(p, me(ctx)) < DRAWN + r && w.seen(p, r);
}

const lurking = (a: Actor) => !!(a as Actor & { hidden?: boolean }).hidden && a.state === 'idle';

export interface Door { at: XZ; yaw: number }

export function doorNear(ctx: Ctx, sites: Sites, p: XZ, reach = 45, building?: string): Door | undefined {
  const geo = ctx.geo;
  if (!geo?.buildings) return undefined;
  const own = building ? geo.buildings.get(building) : undefined;
  let best: Door | undefined, least = reach;
  for (const b of own ? [own] : geo.buildingsNear(p[0], p[1], reach)) {
    if (/canopy|utility|parking|greenhouse/.test(b.kind ?? '')) continue;
    for (const e of sites.entrances(b)) {
      const d = dist(e.at, p);
      if (d < least && e.door !== 'overhead' && Number.isFinite(e.yaw)) { least = d; best = { at: e.at, yaw: e.yaw }; }
    }
  }
  return best;
}
const doorstep = (d: Door): XZ => { const [fx, fz] = yawForward(d.yaw); return [d.at[0] + fx * 1.2, d.at[1] + fz * 1.2]; };

export interface Part {
  at: XZ; yaw: number; anim: Anim;
  look?: Stamped;
  make(unseen: boolean): Actor | null;
  now?: boolean;
  bye?: Bye;
  reach?: number;
}
export interface Bye {
  wait?: number;
  anim?: Anim;
  to?: XZ;
  door?: Door;
  run?: boolean;
}

type Phase = 'on' | 'due' | 'bye' | 'walk' | 'rest' | 'in' | 'crowd' | 'gone';
export interface Member {
  a: Actor; id: string; set: QuestSet; home: XZ; yaw: number; anim: Anim;
  phase: Phase; t: number; wait: number; bye: Bye; legs: number; order: number;
  out: Adopted | null; check: number;
  inside: boolean;
  final?: boolean;
  still?: number;
}

const members = new WeakMap<Actor, Member>();
let shelved = 0;
export const memberOf = (a: Actor | null | undefined) => (a ? members.get(a) : undefined);

export const whereIs = (m: Member): XZ => xz(m.out ? m.out.ped : m.a);

const busy = (ctx: Ctx, a: Actor) => {
  if (a.state === 'hurt' || a.state === 'down') return true;
  const p = ctx.services.real?.find(a) as Person | null | undefined;
  return !!p?.alive && (!!p.seized || !!p.hurt);
};

export class Cast {
  readonly ctx: Ctx;
  readonly sites: Sites;
  readonly set: QuestSet;

  constructor(ctx: Ctx, sites: Sites, set: QuestSet) { this.ctx = ctx; this.sites = sites; this.set = set; }

  get(id: string, part: Part): Actor | null {
    const ctx = this.ctx, set = this.set;
    const old = set.get<Member>(id);
    if (old && ((old.phase !== 'on' && !this.canReturn(old, part)) || (part.look && !fitsRole(old.a, part.look)))) {
      this.shelve(old);
    }
    const m = set.keep<Member | null>(id, {
      size: 1, after: 'stay', blocks: false, at: (q) => whereIs(q!),
      build: () => {
        const shy = noticed(ctx, part.at);
        const a = part.make(shy);
        if (!a) return null;
        const q: Member = { a, id, set, home: part.at, yaw: part.yaw, anim: part.anim, phase: 'on', t: 0, wait: 0, bye: part.bye ?? {}, legs: 0, order: 0, out: null, check: 0, inside: false };
        members.set(a, q);
        return q;
      },
      alive: (q) => !!q && q.phase !== 'gone' && (!!q.out || q.a.state !== 'removed'),
      reuse: (q) => this.recall(q!, part),
      rest: (q) => { if (q!.phase === 'on') { q!.phase = 'due'; q!.t = 0; } },
      idle: (q, dt) => this.tend(q!, dt),
      drop: (q) => {
        if (!q) return;
        q.phase = 'gone'; q.order++;
        members.delete(q.a);
        if (!q.out && q.a.state !== 'removed') q.a.remove();
      },
    });
    if (m && part.now && lurking(m.a)) void m.a.walkTo(part.at, { within: 0.5 }).then(() => { if (m.phase === 'on') m.a.play(part.anim); });
    return m?.a ?? null;
  }

  has(id: string) { const m = this.set.get<Member>(id); return !!m && m.phase === 'on'; }
  peek(id: string) { const m = this.set.get<Member>(id); return m && m.phase === 'on' ? m.a : null; }

  private canReturn(m: Member, part: Part) {
    const p = whereIs(m);
    if (m.final) return false;
    return dist(p, part.at) < (part.reach ?? BACK) || (!noticed(this.ctx, p) && !noticed(this.ctx, part.at) && !!m.a.teleport);
  }

  private shelve(m: Member) {
    const a = m.a, id = `${m.id}~${++shelved}`;
    if (m.out) { m.phase = 'gone'; return; }
    const copy: Member = { ...m, id };
    m.phase = 'gone'; m.order++;
    this.set.keep<Member>(id, {
      size: 1, after: 'stay', blocks: false, at: whereIs, build: () => copy,
      alive: (q) => q.phase !== 'gone' && (!!q.out || q.a.state !== 'removed'),
      idle: (q, dt) => this.tend(q, dt),
      drop: (q) => { q.phase = 'gone'; q.order++; members.delete(q.a); if (!q.out && q.a.state !== 'removed') q.a.remove(); },
    });
    members.set(a, copy);
    if (copy.phase === 'walk' && !copy.final) { copy.phase = 'rest'; copy.wait = 0; }
    this.set.release(id);
  }

  private recall(m: Member, part: Part) {
    if (m.out) {
      const a = m.out.release();
      m.out = null;
      if (!a) { m.phase = 'gone'; return false; }
      members.delete(m.a); m.a = a; members.set(a, m);
    }
    const a = m.a, p = xz(a), gap = dist(p, part.at);
    m.home = part.at; m.yaw = part.yaw; m.anim = part.anim; m.bye = part.bye ?? {};
    m.phase = 'on'; m.t = 0; m.legs = 0;
    const n = ++m.order, was = m.inside;
    m.inside = false;
    const [fx, fz] = yawForward(part.yaw);
    const settle = () => { if (m.order === n && m.phase === 'on') { a.face([part.at[0] + fx * 3, part.at[1] + fz * 3]); a.play(part.anim); } };
    if (a.vehicle) void a.exit?.();
    if (gap > 1.5 && !was && a.teleport && !noticed(this.ctx, p) && !noticed(this.ctx, part.at)) { a.stop(); a.teleport(part.at, part.yaw); settle(); }
    else if (gap > 1 || was) void a.walkTo(part.at, { speed: gap > 12 ? 3.2 : 1.8, run: gap > 12 }).then((ok) => { if (ok) settle(); });
    else { a.stop(); settle(); }
    return true;
  }

  private tend(m: Member, dt: number) {
    const a = m.a;
    if (m.phase === 'crowd' || m.phase === 'in' || m.phase === 'gone') return;
    if (busy(this.ctx, a)) { if (m.phase === 'walk' && !m.final) { m.order++; m.phase = 'rest'; m.wait = m.t + 1.5; } return; }
    m.t += dt;
    switch (m.phase) {
      case 'on': return;
      case 'due': start(m, m.bye); return;
      case 'bye':
        if (m.bye.anim && m.t >= 0.9 && m.t - dt < 0.9) a.play(m.bye.anim);
        if (m.t >= m.wait && !a.vehicle) this.setOff(m);
        else if (m.t > m.wait + 8) this.setOff(m);
        break;
      case 'walk':
        if (m.t > m.wait && (a.state === 'idle' || a.state === undefined)) { if ((m.still = (m.still ?? 0) + dt) > 1) { m.still = 0; m.order++; m.phase = 'rest'; m.wait = m.t + 0.5; } } else m.still = 0;
        break;
      case 'rest':
        if (m.t >= m.wait) this.setOff(m);
        break;
      default: { const never: never = m.phase; void never; }
    }
    if ((m.check -= dt) > 0) return;
    m.check = 0.5;
    if (m.t > LINGER && !noticed(this.ctx, xz(a), 6)) m.set.release(m.id, 'now');
  }

  private setOff(m: Member) {
    const a = m.a, p = xz(a), n = ++m.order, b = m.bye;
    a.play('idle');
    const door = m.legs === 0 ? b.door : undefined;
    if (!door && !b.run && !a.vehicle) {
      let out: Adopted | null = null;
      try { out = adoptPerson(this.ctx, a); } catch (e) { console.warn('[world] adopt', e); }
      if (out) { m.out = out; m.phase = 'crowd'; return; }
    }
    const to = door ? doorstep(door) : (m.legs === 0 && b.to) || this.sites.nearby(p, 25, 45, yawTo(me(this.ctx), p) + (m.legs % 2 ? 0.7 : -0.5));
    m.legs++;
    m.phase = 'walk'; m.wait = m.t + 1;
    const speed = b.run ? 3.6 : 1.6;
    void Promise.resolve(a.walkTo(to, { speed, run: b.run, within: door ? 0.8 : 1 })).then((ok) => {
      if (m.order !== n || m.phase !== 'walk') return;
      if (door && a.goIn && (ok || dist(xz(a), to) < 4)) {
        m.wait = m.t + 6;
        void a.goIn(door).then((inside) => {
          if (m.order !== n) return;
          if (inside) { m.phase = 'in'; m.inside = true; } else { m.phase = 'rest'; m.wait = m.t + 1; }
        });
        return;
      }
      if (m.legs > 3 && a.dismiss) { m.final = true; m.wait = Infinity; void a.dismiss(); return; }
      m.phase = 'rest'; m.wait = m.t + (ok ? 3 : 1);
    });
  }
}

function start(m: Member, bye: Bye) {
  m.bye = bye; m.phase = 'bye'; m.t = 0; m.legs = 0; m.order++; m.check = 0.5;
  m.wait = bye.wait ?? 1.2;
}

export function detain(a: Actor, secs = 3) { const m = memberOf(a); if (m) m.bye = { ...m.bye, wait: secs }; }

export function sendOff(a: Actor | null | undefined, bye: Bye = {}) {
  const m = memberOf(a);
  if (!m || m.phase === 'gone') return false;
  if (m.phase !== 'on' && m.phase !== 'due' && m.phase !== 'bye') return true;
  start(m, { ...m.bye, ...bye });
  m.set.release(m.id);
  return true;
}

const casts = new WeakMap<Plan, Cast>();
const live = new WeakMap<Ctx, Cast>();

export function castFor(ctx: Ctx, sites: Sites, plan: Plan): Cast | undefined {
  const w = layer(ctx);
  if (!w || !ctx.services.pedestrians?.spawnActor || !plan.steps?.length) return undefined;
  const had = casts.get(plan);
  if (had?.set.held) return had;
  const path = plan.steps.map((s): XZ => [s.at[0], s.at[1]]);
  const id = ctx.services.activities?.active?.id ?? 'job';
  const set = w.take({ key: `gigs:${id}`, area: { path, r: 8 }, layout: path.map(spotKey).join(' '), indoor: false });
  const c = new Cast(ctx, sites, set);
  casts.set(plan, c); live.set(ctx, c);
  return c;
}
export function castNow(ctx: Ctx) { const c = live.get(ctx); return c?.set.held ? c : undefined; }
