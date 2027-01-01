import { Tenancy } from './nprompt/tenancy.ts';
import './api.ts';
import type { XZ } from '../../core/data.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import { atTables } from '../characters/animcrowd/attable.ts';
import { livenCrowds } from '../interiors/hero-crowd.ts';
import type { AuthoredSurvey, FloorInfo, FloorSurvey, InsideState, InteriorLayout } from '../interiors/api.ts';
import type { Anchor, AnchorPlace, Guidance, IndoorLifeService } from './api.ts';
import { Authored } from './authored.ts';
import { authored, surveyed, Wayfinder } from './nhome/wayfind.ts';
import { advance, dist, segGap, type Walks } from './grid.ts';
import { Populace } from './people.ts';
import { keepHours } from './nindoor/opening.ts';
import { Residents } from './residents.ts';
import { leads, Stay, stretch, usable } from './reach.ts';
import { nextDoor } from './nprompt/nextdoor.ts';
import { Hall, venueOf } from './rooms.ts';
import { keptApart } from '../interiors/climb/owncounter.ts';
import { Sitting } from './sitting.ts';
import { absentPlace, goneFrom } from './storefronts/green-512.ts';
import { Strollers, strolling } from './strollers.ts';
import { seated } from './nindoor/stools.ts';
import { Visit } from './visit.ts';
import { tradeOfShop, type Wardrobe } from './wardrobe.ts';
import { hallAt, nameHall } from './people-hours9/gender-cast.ts';
import { earlyAt } from './people-hours9/gender-floor.ts';
import { genderWardrobe } from './people-hours9/gender-look.ts';
import { drawnOf, hookSpawns, tendStand } from './people-hours9/gender-spawn.ts';
import { hookVoices } from './people-hours9/gender-voice.ts';
import { hookParked, hookStrolls } from './people-hours9/gender-stroll.ts';
import { authoredAt } from './people-hours9/gender-authored.ts';

const SLICE = 2;

interface Live {
  floor: FloorInfo; survey: FloorSurvey; state: InsideState; hall: Hall; people: Populace; part: number;
  places: Map<string, AnchorPlace | null>;
  watch: number;
  joined?: AuthoredSurvey;
  route: { goal: XZ; from: XZ; path: XZ[]; t: number; job: ReturnType<Walks['routing']> | null } | null;
}

class IndoorLife implements IndoorLifeService {
  private ctx: Ctx;
  private live: Live | null = null;
  private prep: { floor: FloorInfo; state: InsideState; hall: Hall } | null = null;
  private sitting: Sitting;
  private stay: Stay | null = null;
  private failed: FloorInfo | null = null;
  private visit: Visit | null = null;
  private authored = new WeakMap<AuthoredSurvey, Authored | 'wait' | 'broken'>();
  private waited = 0;
  private tenancy: Tenancy;
  private wardrobe: { n: number; w: Wardrobe } | undefined;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.tenancy = new Tenancy(ctx);
    this.sitting = new Sitting(ctx, () => this.now()?.hall ?? null);
    livenCrowds((c, spec) => atTables(ctx, spec, seated(ctx, spec, new Strollers(ctx, c, spec))));
    ctx.events.on('interior:unload', () => this.leave());
    ctx.events.on('interior:exit', () => this.leave());
    ctx.events.on('interior:floor', () => this.begin());
    hookStrolls();
    hookParked();
    hookVoices(ctx);
    this.hookSpawns();
    ctx.events.on('player:teleport', (e) => {
      this.sitting.stand();
      this.visit?.jumped();
      if (this.live && this.live.floor === ctx.services.interiors?.floor) {
        this.live.people.jumped();
        const part = this.live.hall.W.partAt([e.x, e.z]);
        if (part && part !== this.live.part) { this.live.part = part; this.live.places.clear(); this.stay?.forget(); }
      }
    });
    ctx.events.on('player:died', () => this.sitting.stand());
  }

  get active() { this.begin(); return !!(this.live || this.prep || this.visit); }
  get preparing() { if (!this.ctx.services.interiors?.floor) return false; this.begin(); return !!this.prep || !!this.visit?.preparing; }
  get seated() { return this.sitting.seated; }
  private get here(): XZ { const p = this.ctx.services.player.position; return [p.x, p.z]; }
  private now(): Live | null { this.begin(); return this.live; }

  private hookSpawns() {
    hookSpawns(this.ctx, (x, z, y) => {
      const L = this.live;
      if (!L || Math.abs(L.floor.floorY - y) > 1.5) return earlyAt(this.ctx, x, z, y);
      return hallAt(L.hall, [x, z]) ?? authoredAt(x, z, y, L.state.building.id);
    });
  }
  private looks() {
    const models = this.ctx.services.characters?.models?.() ?? [];
    if (this.wardrobe?.n !== models.length) this.wardrobe = { n: models.length, w: genderWardrobe(models, (id) => this.ctx.assets?.get(id)) };
    return this.wardrobe.w;
  }

  private begin() {
    const I = this.ctx.services.interiors, f = I?.floor, st = I?.inside;
    if ((this.live?.floor ?? this.prep?.floor) === f && f) {
      const H = this.live?.hall ?? this.prep!.hall;
      if (!H.W || H.W.g.reach === (f!.survey?.level?.grid ?? f!.survey?.grid)?.reach) return;
    }
    const made = f && st && !f.survey ? I.authoredSurvey : null;
    if (made?.inside && st) {
      if (this.live || this.prep) this.leave();
      if (this.visit?.au.s === made) { this.visit.move(f!.level); return; }
      this.leave();
      const au = this.model(made);
      if (au) this.visit = new Visit(this.ctx, au, f!.level);
      return;
    }
    if (this.live || this.prep || this.visit) this.leave();
    if (f?.survey && st && I.authoredSurvey) this.model(I.authoredSurvey);
    if (!f?.survey || f === this.failed || !st || !f.rooms.length) return;
    try {
      const hall = new Hall(f.rooms, f.survey, { ...venueOf(st.interior.kind, st.building.kind, st.interior.name || st.building.name || ''), wardrobe: this.looks() }, true);
      nameHall(hall, [st.interior.name, st.building.name], st.interior.kind || st.building.kind || '', f.survey.floorName?.(f.level),
        (id) => this.ctx.data?.businesses?.find((b) => b.id === id)?.name, f.floorY, this.ctx.services.characters);
      f.survey.dismissCrowd();
      if (!this.stay?.same(st.interior as InteriorLayout)) this.stay = new Stay(st.interior as InteriorLayout);
      this.prep = { floor: f, state: st, hall }; this.waited = 0;
    } catch (e) { console.warn('[indoorlife]', e); this.failed = f; }
  }
  private prepare() {
    const { floor, state, hall } = this.prep!;
    try {
      if (hall.job && !advance(hall.job, SLICE)) return;
      hall.job = null;
      const s = this.ctx.services.interiors?.authoredSurvey;
      if (s && !this.model(s) && this.authored.get(s) === 'wait' && ++this.waited < 90) return;
      keepHours(hall, state.interior, state.building.id, this.ctx.data?.businesses, () => this.ctx.services.env?.time ?? 12);
      const people = new Populace(this.ctx, hall, floor.floorY, `${state.building.id}/${floor.level}`, state.building.polygon);
      this.live = { floor, survey: floor.survey!, state, hall, people, part: stretch(hall, this.here), places: new Map(), watch: 0.5, route: null };
    } catch (e) { console.warn('[indoorlife]', e); this.failed = floor; }
    this.prep = null;
  }
  private leave() {
    this.sitting.stand();
    this.live?.people.clear();
    this.live = null; this.prep = null;
    this.visit?.clear(); this.visit = null;
  }
  private model(s: AuthoredSurvey): Authored | null {
    let m = this.authored.get(s);
    if (m === undefined) {
      const make = () => { try { this.authored.set(s, this.tenancy.adopt(new Authored(s))); } catch (e) { console.warn('[indoorlife]', e); this.authored.set(s, 'broken'); } };
      if (s.inside || s.source) make();
      else { this.authored.set(s, 'wait'); void s.ready().then(make); }
      m = this.authored.get(s);
    }
    return m instanceof Authored ? m : null;
  }
  private across(a: Anchor, au: Authored | null | undefined): AnchorPlace | null {
    if (!au?.joined || this.tenancy.bars(au, a)) return null;
    const c = au.claim(a);
    return c.side === 'here' ? { level: c.level, floor: au.s.floorName(c.level), roomId: c.room?.room.id ?? '', room: c.room?.room.name || au.s.name, near: c.near, elsewhere: true } : null;
  }
  private choicesFor(a: Anchor) {
    const L = (this.live ?? this.prep)!;
    if (goneFrom(this.stay!.layout, a)) return [];
    return this.stay!.choices(a, (r) => L.floor.survey!.kindOf(r), L.floor.level, L.floor.rooms);
  }
  expect(a: Anchor) {
    try { return this.guess(a); } catch (e) { console.warn('[indoorlife]', e); return null; }
  }
  private guess(a: Anchor) {
    this.begin();
    const V = this.visit;
    if (V ? this.tenancy.bars(V.au, a) : (this.live ?? this.prep) && this.tenancy.barsBuilt(a, (this.live ?? this.prep)!.state.building.id)) return null;
    if (V) {
      V.warm(a);
      const c = V.au.claim(a);
      return c.side === 'none' ? null : { here: c.side === 'here' && c.level === V.level, floor: V.au.s.floorName(c.level) };
    }
    const s = (this.live ?? this.prep) && this.ctx.services.interiors?.authoredSurvey, x = s ? this.across(a, this.model(s)) : null;
    if (x) return { here: false, floor: x.floor };
    const L = this.live ?? this.prep, c = L && this.choicesFor(a)[0];
    return c ? { here: c.level === L.floor.level, floor: L.floor.survey!.floorName(c.level) } : null;
  }

  locate(a: Anchor): AnchorPlace | null {
    const L = this.now();
    if (this.visit) return this.tenancy.bars(this.visit.au, a) ? this.tenancy.nowhere(a, this.visit.level) : this.visit.locate(a);
    if (!L) return null;
    if (this.tenancy.barsBuilt(a, L.state.building.id)) return this.tenancy.nowhere(a, L.floor.level);
    const key = `${a.type}:${a.id}`;
    let hit = L.places.get(key);
    if (!L.joined) { const s = this.ctx.services.interiors?.authoredSurvey; if (s && this.model(s)) { L.joined = s; L.places.clear(); hit = undefined; } }
    if (hit !== undefined) return hit;
    if (!L.part) L.part = stretch(L.hall, this.here);
    try { hit = this.find(L, a); } catch (e) { console.warn('[indoorlife]', e); hit = null; }
    L.places.set(key, hit);
    return hit;
  }
  private find(L: Live, a: Anchor): AnchorPlace | null {
    if (goneFrom(this.stay!.layout, a)) return absentPlace(L.floor.level, a);
    if (L.joined?.back().some((w) => usable(L.hall.W, L.part, w))) { const x = this.across(a, this.model(L.joined)); if (x) return x; }
    const now = this.stay!.layout.floors?.find?.((f) => f?.level === L.floor.level)?.y;
    this.stay!.lift = Number.isFinite(now) ? L.floor.floorY - now! : undefined;
    { const apart = keptApart(a, this.choicesFor(a), L.floor, L.hall, L.part, this.ctx.services); if (apart) return apart; }
    const hit = nextDoor(a, this.choicesFor(a), L.floor.level, L.hall, L.part, L.state.building, this.ctx.services) ?? this.stay!.find(a, L.floor.level, L.hall, L.part, this.here), spot = hit?.spot;
    if (spot && !L.people.reserved.some((q) => dist(q, spot.at) < 0.1)) L.people.reserved.push(spot.at);
    if (spot?.host) L.people.host(L.hall.places[L.hall.index(spot.host.room)], spot.host.at, spot.host.yaw, tradeOfShop(a));
    return hit;
  }

  present(p: AnchorPlace) {
    if (this.visit) return this.visit.present(p);
    const s = p.spot, L = this.live;
    if (!s || !L || p.level !== L.floor.level) return false;
    const me = this.here;
    if (dist(me, s.at) > s.radius) return false;
    const r = L.hall.places[L.hall.W.roomAt(me)] ?? L.hall.places[L.hall.index(L.state.room?.id)];
    if (!r || r.info.room.id === p.roomId || s.from?.includes(r.info.room.id)) return true;
    return L.hall.W.sight(me, s.at);
  }

  ground(x: number, z: number) { return this.visit ? this.visit.ground(x, z) : null; }

  guide(p: AnchorPlace): Guidance | null {
    if (this.visit) return this.visit.guide(p);
    const L = this.live;
    if (!L) return null;
    const me = this.here, y = L.floor.floorY;
    let goal = p.spot?.at, through: string | undefined;
    if (p.spot && (p.level !== L.floor.level || (L.part && L.hall.W.partAt(p.spot.at) !== L.part))) return null;
    const back = p.elsewhere && L.joined ? L.joined.back().filter((w) => usable(L.hall.W, L.part, w)).map((w) => ({ w, c: dist(me, w.at) + (w.to.level === p.level ? dist(w.to.at, p.near) * 0.7 : 40), part: L.hall.W.partAt(w.at) })).sort((m, n) => +(!!L.part && m.part !== L.part) - +(!!L.part && n.part !== L.part) || m.c - n.c)[0]?.w : undefined;
    if (back) { goal = back.at; through = back.label; }
    if (!goal) {
      if (p.elsewhere || p.level === L.floor.level) return null;
      const far = Math.abs(p.level - L.floor.level);
      const cost = (w: FloorSurvey['ways'][number]) => dist(me, w.at) + dist(w.at, p.near) * 0.7 - (w.kind === 'elevator' && far > 1 && (w.stops?.includes(p.level) ?? true) ? 25 : 0);
      const ways = leads(L.state.interior as InteriorLayout, L.hall, L.floor.level, p.level, L.part);
      const way = ways.sort((m, n) => cost(m) - cost(n))[0];
      goal = way && (dist(way.at, way.land) > way.radius - 0.6 ? way.at : way.land);
      if (!goal) return null;
    }
    let r = L.route;
    if (!r || dist(r.goal, goal) > 0.5 || (!r.job && this.ctx.time > r.t && dist(r.from, me) > 3 && strayed(me, r.path) > 2.5)) {
      const path = r && dist(r.goal, goal) <= 0.5 ? r.path : [];
      r = L.route = { goal, from: me, path, t: this.ctx.time + 2, job: L.hall.W.routing(L.survey.level?.out(me) ?? me, goal, { limit: 90000 }) };
      this.route(r, SLICE);
    }
    return { at: goal, y, here: !!p.spot, ...(r.job ? { pending: true } : {}), arrived: this.present(p), floor: p.floor, path: r.path, ...(through !== undefined && { through }), headroom: L.hall.places[L.hall.W.roomAt(me)]?.info.height ?? L.floor.height };
  }

  private finder = new Wayfinder();
  legTo(to: XZ, level?: number | null, slot = '') {
    const L = this.now(), V = this.visit, me = this.here;
    if (V) {
      const F = V.footing();
      if (F === undefined) return { at: to, level: level ?? null, path: [], pending: true, reading: true };
      return this.finder.follow(slot, authored(V.au, V.level, F, V.au.stretch(F, me)), me, to, level, this.ctx.time);
    }
    if (this.prep) return { at: to, level: level ?? null, path: [], pending: true, reading: true };
    return L ? this.finder.follow(slot, surveyed(L.state.interior as InteriorLayout, L.floor, L.hall, L.part), me, to, level, this.ctx.time) : null;
  }

  private route(r: NonNullable<Live['route']>, ms: number) {
    const end = performance.now() + ms;
    do {
      const q = r.job!.next();
      if (q.done) { r.path = q.value ?? []; r.job = null; return; }
    } while (performance.now() < end);
  }

  private residents = new Residents();
  house(where: Parameters<Residents['house']>[0]) { this.residents.house(where); }
  drawnGenders(ped: object) { return drawnOf(this.ctx, ped); }
  dwellers() { return this.residents.list() ?? this.live?.people.list() ?? strolling?.dwellers() ?? []; }
  seats(near: XZ = this.here, r = 30) {
    const H = this.live?.hall;
    if (!H) return [];
    return H.places.filter((p) => H.W.far(p.i, near) < r).flatMap((p) => H.seats(p).filter((s) => !s.taken && dist(s.at, near) < r).map((s) => ({ at: s.at, yaw: s.yaw, label: s.label, room: p.info.room.id })));
  }

  update(dt: number) {
    this.hookSpawns();
    tendStand(this.ctx, dt);
    this.residents.update(this.ctx, dt, !!(this.live || this.prep || this.visit));
    const f = this.ctx.services.interiors?.floor;
    if (!f) { if (this.live || this.prep || this.visit) this.leave(); return; }
    const L = this.now();
    if (strolling && !L) strolling.update(dt, () => this.visit?.kept ?? []);
    if (this.visit) { this.visit.update(); return; }
    if (this.prep) { this.prepare(); return; }
    if (!L) return;
    if ((L.watch -= dt) <= 0) {
      L.watch = 0.5;
      const W = L.hall.W, k = W.idx(...this.here), part = W.open(k) ? W.part[k] : 0;
      if (part && part !== L.part && (!L.part || W.partArea(part) > 6)) { if (L.part) this.stay?.forget(); L.part = part; L.places.clear(); L.route = null; }
    }
    try { if (L.route?.job) this.route(L.route, 1); L.people.update(dt); this.sitting.update(dt); } catch (e) { console.warn('[indoorlife]', e); this.failed = f; this.leave(); }
  }
  late(dt: number) { this.sitting.late(dt); }
}

function strayed(p: XZ, path: XZ[]) {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, segGap(p, path[i - 1], path[i]));
  return best;
}

let life: IndoorLife;
export default defineModule({
  name: 'indoorlife',
  order: 108,
  init(ctx) { ctx.services.indoorlife = life = new IndoorLife(ctx); },
  update(dt) { life.update(dt); },
  lateUpdate(dt) { life.late(dt); },
});
