import type { Business, Entrance, XZ } from '../../../core/data.ts';
import { inward } from '../furnish.ts';
import { branded, familyOf } from '../gen/brands.ts';
import { isWayIn, seatedExit } from '../gen/exitseat.ts';
import { zoneOf } from '../gen/spacing.ts';
import { curated, listed } from '../gen/wares.ts';
import { edgeDist, rArea, rCenter, rd, rw } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { exitGap, isBackstage, type Door, type Exit, type Plan, type PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { civicNamed, tradeOf, tradeOfBuilding, type Trade } from './civic-who.ts';
import type { Site } from './pass.ts';

export type Role = 'front' | 'waiting' | 'entry' | 'bank' | 'post' | 'boxes' | 'sorting' | 'office' | 'open' | 'service' | 'suite'
  | 'meeting' | 'break' | 'exam' | 'ward' | 'imaging' | 'talk' | 'gym' | 'practice' | 'records' | 'training' | 'chamber' | 'bunks' | 'dayroom' | 'gear';

export interface Job { role: Role; trade: Trade; door?: Door }
export interface Program { trade?: Trade; jobs: Map<number, Job> }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const rawOf = (r: PRoom) => String(r.src.furnishingSet || r.src.kind).toLowerCase();
const textOf = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
const narrow = (r: PRoom) => Math.min(rw(r.inner), rd(r.inner));
const other = (plan: Plan, r: PRoom, d: Door) => (d.b < 0 ? undefined : plan.rooms[d.a === r.i ? d.b : d.a]);
const cares = (t: Trade) => t === 'clinic' || t === 'dental' || t === 'therapy' || t === 'counsel';
const isPublic = (r: PRoom) => r.kind === 'lobby' || r.kind === 'bank';

function kept(plan: Plan, r: PRoom) {
  const s = r.src;
  return !r.reached || (!!s.furnishingSet?.startsWith('sense_') && s.furnishingSet !== 'sense_sorting') || !!s.space || !!s.home || !!s.unit || Array.isArray(s.furniture) || !!r.look?.set || !!r.look?.classic || !!r.faces || !!zoneOf(r) || curated(plan, r)
    || narrow(r) < 2 || /vacant|unfinished|for lease|unknown occupant|outdoor|patio|terrace|courtyard/.test(textOf(r));
}

export function exitFor(plan: Plan, door: Entrance | undefined): Exit | undefined {
  const tied = seatedExit(plan, door);
  if (tied) return tied;
  const far = !!door && plan.exits.every((q) => exitGap(q, door) > 15);
  const rank = (q: Exit) => {
    const k = plan.rooms[q.door.a].kind;
    if (!door) return (k === 'lobby' ? -3 : isCirculation(k) ? 0 : isBackstage(k) ? 20 : 6) - (q.out.main ? 4 : 0) - q.door.w;
    return far ? gap(door.at, plan.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) ? 10 : 0) : exitGap(q, door);
  };
  return plan.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
}

function roleFor(r: PRoom, t: Trade, street: boolean): Role | undefined {
  const raw = rawOf(r), text = textOf(r), a = rArea(r.inner), list = listed(r);
  const sport = sportOf(r.src, r.kind);
  if (sport) return sport === 'therapy' ? 'gym' : undefined;
  if (/animal|equine|cattle|horse|livestock|wildlife|cold plunge|sound booth/.test(text)) return undefined;
  switch (r.kind) {
    case 'lobby':
      if (raw === 'platform_hall') return undefined;
      if (t === 'post') {
        if (raw === 'vestibule' || a < 20 || narrow(r) < 3.2) return 'entry';
        return /\b(p\.?o\.?|post office|mail) ?box/.test(text) && !/counter|retail/.test(text) ? 'boxes' : 'post';
      }
      if (a < 14 || (raw === 'vestibule' && a < 30)) return 'entry';
      if (t === 'bank' && street && raw !== 'waiting_room' && a > 60) return 'bank';
      return raw === 'waiting_room' && !/reception|check-?in|registration|lobby/.test(text) ? 'waiting' : 'front';
    case 'counter': return t === 'bank' && a > 40 ? 'bank' : t === 'post' && a > 25 ? 'post' : undefined;
    case 'bank': return t === 'bank' ? 'bank' : a > 40 ? 'suite' : 'office';
    case 'mailroom': return t !== 'post' ? undefined : /sort|workroom|carrier/.test(text) ? 'sorting' : 'boxes';
    case 'office': case 'open_office':
      if (/service counter|customer service|public counter/.test(text) && a > 25) return 'service';
      if (/file room|files|records storage/.test(text)) return 'records';
      if ((t === 'counsel' || /counsel|therapist/.test(text)) && r.kind === 'office' && a < 40 && !/admin|billing|business|manager|staff/.test(text)) return 'talk';
      return a > (r.kind === 'office' ? 42 : 24) ? 'open' : 'office';
    case 'meeting':
      if (/group therapy/.test(text) || (t === 'counsel' && !/conference|meeting/.test(text))) return 'talk';
      return a > 110 && /event|presentation|training|seminar/.test(`${text} ${raw}`) ? 'training' : 'meeting';
    case 'classroom': return /briefing|training|roll call|in-service|orientation/.test(text) || ((t === 'police' || t === 'fire') && !text.trim()) ? 'training' : undefined;
    case 'kitchen': return 'break';
    case 'clinic':
      if (/counsel|therapy office|individual therapy|speech|psych|consult/.test(text) || (t === 'counsel' && !/massage/.test(text))) return street && a > 45 ? 'practice' : 'talk';
      if (t === 'therapy' && a > 60) return street && raw === 'clinic' ? 'practice' : 'gym';
      if (raw === 'clinic' && street && a > 45) return 'practice';
      if ((list.includes('imaging_scanner') || /\bmri\b|\bct\b|radiology|nuclear medicine|diagnostic imaging/.test(text)) && a > 30 && t !== 'dental') return 'imaging';
      if (raw === 'patient_room') return 'ward';
      return 'exam';
    case 'fitness': return t === 'therapy' || /therapy|rehab/.test(text) ? 'gym' : undefined;
    case 'storage':
      if (raw === 'loading_dock') return undefined;
      if (t === 'fire') return 'gear';
      return /record|file|archive|vault|evidence/.test(text) ? 'records' : undefined;
    case 'workshop':
      if (t === 'post' && /mail|sort|carrier|parcel/.test(text)) return 'sorting';
      return t === 'fire' && raw === 'workshop' ? 'gear' : undefined;
    case 'lounge':
      if (raw === 'other') return /interview/.test(text) ? 'meeting' : undefined;
      return t === 'fire' ? 'dayroom' : undefined;
    case 'bedroom': return t === 'fire' ? 'bunks' : undefined;
    case 'theater': case 'lecture': return /council|courtroom|hearing room|board room/.test(text) ? 'chamber' : undefined;
    default: return undefined;
  }
}

const CONVERT = new Set<Kind>(['office', 'open_office', 'meeting', 'storage', 'lounge', 'kitchen', 'clinic', 'classroom']);

const receives = (r: PRoom) => r.reached && isPublic(r) && rArea(r.inner) >= 14 && narrow(r) >= 2.6;

export function programOf(s: Site, plan: Plan): Program {
  const trade = tradeOfBuilding(s.b, s.tenants, s.use, s.generated ? '' : String(s.L.kind ?? ''));
  const jobs = new Map<number, Job>();
  const ground = plan.exits.length > 0;
  const tenantOf = (r: PRoom): Business | undefined => (r.src.tenant ? s.tenant(r.src.tenant) ?? s.tenants.find((t) => t.id === r.src.tenant || t.name === r.src.tenant) : undefined);
  const whose = (r: PRoom): Trade | undefined => {
    const t = tenantOf(r);
    if (t && trade && rawOf(r) === 'leasing_office') return trade;
    if (t) {
      const own = tradeOf(t);
      if (!own) return undefined;
      return trade && !cares(own) && own !== 'bank' && own !== 'post' && trade !== 'office' && !cares(trade) ? trade : own;
    }
    if (r.src.tenant) {
      const c = civicNamed(r.src.tenant) ?? (/city of|county of|village of|state of|federal/i.test(r.src.tenant) ? trade : undefined);
      if (c) return c;
      if (!trade || /shop|cafe|restaurant|dining|bar|salon|kitchen/.test(r.kind)) return undefined;
    }
    return trade;
  };
  const street = (r: PRoom) => r.doors.some((d) => d.kind === 'exit');

  for (const r of plan.rooms) {
    if (kept(plan, r)) continue;
    const t = whose(r);
    if (!t) continue;
    const b = branded(r);
    const fam = b && familyOf(b.brand);
    if (b && ((fam !== 'post' && fam !== 'bank') || b.role === 'entry' || b.role === 'keep')) continue;
    if (!trade && !r.src.tenant) continue;
    const role = fam === 'bank' ? 'bank' : roleFor(r, t, street(r) || (ground && !trade && (r.src.kind === 'clinic' || r.kind === 'bank')));
    if (role) jobs.set(r.i, { role, trade: t });
  }
  const halls = plan.rooms.filter((r) => r.kind === 'bank');
  if (halls.length) for (const [i, j] of jobs) if (j.role === 'bank' && plan.rooms[i].kind !== 'bank' && !branded(plan.rooms[i])) j.role = 'front';
  const roles = [...jobs.values()];
  const posts = [...jobs].filter(([, j]) => j.role === 'post' || j.role === 'boxes').sort((p, q) => plan.rooms[q[0]].area - plan.rooms[p[0]].area);
  const desks = posts.filter(([, j]) => j.role === 'post');
  if (!desks.length && posts[0]) posts[0][1].role = 'post';
  for (const [, j] of desks.slice(1)) j.role = 'boxes';
  for (const [i, j] of jobs) if (j.role === 'boxes' && branded(plan.rooms[i])) plan.rooms[i].look = { ...branded(plan.rooms[i])!.brand.look };

  if (trade && ground) arrive(s, plan, trade, jobs, whose);

  if (trade && ground && ![...jobs.values()].some((j) => /^(front|bank|post|suite|practice|service)$/.test(j.role)) && !plan.rooms.some((r) => isPublic(r) && r.reached && !jobs.has(r.i) && r.area > 20)) {
    const w = [...jobs].filter(([, j]) => j.role === 'waiting').sort((p, q) => plan.rooms[q[0]].area - plan.rooms[p[0]].area)[0];
    if (w) w[1].role = 'front';
  }
  return { trade, jobs };
}

const SIDE_REACH = 6;

function arrive(s: Site, plan: Plan, trade: Trade, jobs: Map<number, Job>, whose: (r: PRoom) => Trade | undefined) {
  const ways = s.ents.filter(isWayIn).sort((p, q) => +!!q.main - +!!p.main);
  const exits: Exit[] = [];
  for (const e of [...(ways.length ? ways : s.ents).map((d) => exitFor(plan, d)), exitFor(plan, undefined)]) if (e && !exits.includes(e)) exits.push(e);
  const welcome = (q: PRoom) => { const j = jobs.get(q.i); if (j?.role === 'waiting' || j?.role === 'entry') j.role = 'front'; };
  const make = (q: PRoom) => {
    const a = rArea(q.inner), was = q.kind;
    const role: Role = trade === 'bank' ? 'bank' : trade === 'post' ? 'post' : cares(trade) && was === 'clinic' && a > 45 ? 'practice' : a > 55 && trade === 'office' && /office/.test(was) ? 'suite' : 'front';
    jobs.set(q.i, { role, trade });
    if (role === 'suite' || role === 'practice') return;
    q.kind = role === 'bank' ? 'bank' : 'lobby';
    if (!q.src.name) q.label = role === 'bank' ? 'Banking Lobby' : role === 'post' ? 'Post Office Lobby' : 'Reception';
    if (was === 'storage') q.look = { ...q.look, floor: 'terrazzo', wall: 'painted_drywall', wc: 0xe6dfd2, ceiling: 'acoustic_tile' };
  };
  const usable = (q: PRoom) => CONVERT.has(q.kind) && !kept(plan, q) && !branded(q) && !!whose(q) && rArea(q.inner) >= 12 && narrow(q) >= 2.6 && !sportOf(q.src, q.kind);

  const setDown = (e: Exit, n: number, p: XZ) => {
    const far = gap(p, e.door.at);
    if (n && (far > SIDE_REACH || plan.exits.some((x) => x !== e && (gap(p, x.door.at) < far + 1 || gap(p, x.land ?? x.spot) < 4)))) return;
    e.land = p;
  };
  exits.forEach((e, n) => {
    const at = e.land ?? e.spot, r = plan.rooms[plan.roomAt(at[0], at[1])] ?? plan.rooms[e.door.a];
    if (!r || !whose(r)) return;
    const role = jobs.get(r.i)?.role;
    if (role === 'boxes') {
      const hall = plan.rooms.find((q) => jobs.get(q.i)?.role === 'post' && edgeDist(q.poly, at[0], at[1]) < 30 && (!plan.wings.length || plan.flood([plan.grid.idx(at[0], at[1])])[plan.grid.idx(q.spot[0], q.spot[1])]));
      const land = hall && landing(plan, hall, at);
      if (hall && land) { setDown(e, n, land.at); jobs.get(hall.i)!.door ??= land.door; }
      return;
    }
    if (receives(r) || role === 'post' || role === 'practice' || role === 'suite') { if (!n) welcome(r); return; }
    if (n && !(r.kind === 'corridor' || isBackstage(r.kind) || r.kind === 'lobby' || r.kind === 'clinic')) return;
    const fronts = plan.rooms.filter((q) => receives(q) && whose(q));
    const part = plan.wings.length ? plan.flood([plan.grid.idx(at[0], at[1])]) : plan.reach;
    const cost = (q: PRoom) => edgeDist(q.poly, at[0], at[1]) - Math.min(8, q.area / 15) - (q.kind === 'bank' ? 10 : 0) + (q.src.kind === 'waiting_room' ? 6 : 0);
    const best = fronts.filter((q) => part[plan.grid.idx(q.spot[0], q.spot[1])]).sort((p, q) => cost(p) - cost(q))[0];
    const convertible = usable(r) && (r.kind !== 'classroom' || !r.src.name);
    const open = !n && convertible && r.kind === 'open_office' && rArea(r.inner) > 60 && trade === 'office';
    if (best && !open && (edgeDist(best.poly, at[0], at[1]) < 45 || !convertible || n)) {
      const land = landing(plan, best, at);
      if (land) {
        setDown(e, n, land.at);
        welcome(best);
        const j = jobs.get(best.i);
        if (j) j.door ??= land.door;
        return;
      }
    }
    if (n) return;
    if (convertible) { make(r); return; }
    if (r.kind !== 'corridor' && !isBackstage(r.kind) && r.kind !== 'lobby') return;
    const next = r.doors.map((d) => ({ d, q: other(plan, r, d) }))
      .filter((c): c is { d: Door; q: PRoom } => !!c.q && /^(office|open_office|meeting|lounge)$/.test(c.q.kind) && usable(c.q) && rArea(c.q.inner) >= 14 && rArea(c.q.inner) <= 120 && narrow(c.q) >= 3 && gap(c.d.at, at) < 14)
      .sort((p, q) => gap(p.d.at, at) - gap(q.d.at, at))[0];
    const land = next && landing(plan, next.q, at);
    if (next && land) { make(next.q); e.land = land.at; jobs.get(next.q.i)!.door = land.door; }
  });
}

function landing(plan: Plan, r: PRoom, from: XZ): { at: XZ; door: Door } | null {
  const d = r.doors.filter((q) => q.kind !== 'window').sort((p, q) => (p.kind === 'exit' ? -8 : 0) + gap(p.at, from) - ((q.kind === 'exit' ? -8 : 0) + gap(q.at, from)))[0];
  if (!d) return null;
  const n = inward(d, r.i), c = rCenter(r.inner), depth = Math.min(2, Math.max(1.3, narrow(r) * 0.28));
  const want: XZ = [d.at[0] + n[0] * depth, d.at[1] + n[1] * depth];
  for (const p of [want, [(want[0] + c[0]) / 2, (want[1] + c[1]) / 2] as XZ]) {
    const k = plan.nearest(p[0], p[1], 2, (m) => plan.cellRoom[m] === r.i && !!plan.reach[m] && plan.roomy(m, 0.5));
    if (k >= 0) return { at: plan.pt(k), door: d };
  }
  return null;
}
