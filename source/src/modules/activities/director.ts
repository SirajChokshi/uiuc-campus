import { gigHidden, peacefulGigs, planBlocked } from './peaceful-gigs/index.ts';
import { allowed, missionAllowed, policeMatters } from './peaceful-cabby/index.ts';
import { keepRiding } from './peaceful-cabby/arrest.ts';
import { keepOwn } from './peaceful-cabby/booked.ts';
import { guardLaunch } from './peaceful-cabby/launch.ts';
import { calmTaxi, isRide, taxiAllowed } from './peaceful-cabby/taxi.ts';
import { installReal } from './play-real/index.ts';
import { installWorld, type QuestWorld } from './play-world/index.ts';
import { takesOver, wanted, watchCustody } from './play-world/custody.ts';
import { handedOver, leaveBehind, placeAmong, quietSpot } from './play-world/leftovers.ts';
import { dock, kept } from './play-real/dock.ts';
import type { IndoorTarget } from './api.ts';
import { inTransit, underLock } from '../../core/seamless/lock.ts';
import { castPlan, spoken } from './missions/cast.ts';
import { hostOf, regular } from './missions/regulars.ts';
import { personLook, spawned } from './persona.ts';
import { Instalments, Murmur, winLine } from './controls/afterglow.ts';
import { standingsUp } from './controls/clearance.ts';
import { cheers, finished } from '../fx/nhome/festive.ts';
import { failing, settle, watchRun } from './play-real/justice/settle.ts';
import { Units } from './controls/units.ts';
import { banSkate, stepOffSkate } from './skate/rules.ts';
import type { XZ } from '../../core/data.ts';
import { admit, promptFor, shopStatus, Timetable } from './njobs/hours.ts';
import { inPolygon, SpatialHash, wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import { curbside } from './nmission/curbside.ts';
import { greeter, reeling } from './play-real/story/index.ts';
import { meetGreeter } from './play-world/gigs/greeters.ts';
import { BINDINGS } from '../../core/input.ts';
import { servedInside } from './served-inside.ts';
import { dropRoute, guided } from './ncol2/enroute.ts';
import type { Ctx } from '../../core/types.ts';
import { leftOver, spare, sweep } from './nmission/linger.ts';
import { lawfulLoan } from './peaceful-gigs/loan.ts';
import { allows } from '../../core/peaceful.ts';
import type { Anim, Appearance } from '../characters/api.ts';
import { softenCut } from './nmission/soften.ts';
import { handOver, serveAtCounter, takeOrder } from './njobs/counter.ts';
import type { MenuItem } from '../hud/api.ts';
import { PhotoView } from './nplay/sight.ts';
import type { CabinRoom, Vehicle, VehicleKind } from '../vehicles/api.ts';
import type { ActivitiesService, ActivityInfo, Objective, ShopInfo } from './api.ts';
import { liftFarStarts } from './njobs/lift.ts';
import { Markers } from './fx.ts';
import { faceOpening } from './nstory/arrive.ts';
import { CATALOGS, FOOD, ITEMS } from './goods.ts';
import { withCounters } from './ncol1/orphans.ts';
import { Journal } from './journal.ts';
import { fixturesPack } from './ncol1/fixtures.ts';
import { leadOut } from './nmission/outside.ts';
import { leave } from './nhome/parting.ts';
import { Almanac, sentences } from './lore.ts';
import { medalName } from './missions/career.ts';
import { objectiveLamp } from './ncam/lamp.ts';
import { Flow } from './missions/flow.ts';
import { Clearance } from './clearance/view.ts';
import { footpaths, workFootpaths } from './footpath.ts';
import { announce } from '../hud/nhome/billing.ts';
import { mapOpen, rideOf } from './missions/opening.ts';
import { dist, Path } from './graph.ts';
import { passNight } from './play-story/morning.ts';
import { streetOf } from './nprompt/owndoor.ts';
import { guideLead, showLead } from './play-fix/sting/lead.ts';
import { fence, inside } from '../../cutover/mission-fence.ts';
import { enclose, redraw } from './enclose.ts';
import { shareWalk } from './ncol3/oneway.ts';
import { guideClassRide, showClassRide } from './nrace/classride.ts';
import { Overlay } from './overlay.ts';
import { rentals, stockUp, tradeName } from './njobs/stock.ts';
import { installPacks, packKinds, type IndoorCounters, type Pack } from './packs.ts';
import { colorOf, Host, iconOf, RunSession } from './session.ts';
import { buildActivities, COLORS, LUCK, rituals, type Activity, type PlannerCtx, type Ritual, type Kind, type Plan, type Step } from './plan.ts';
import { Sites, type Shop, type Site } from './sites.ts';
import { clock, Economy } from './store.ts';
import { useLuck } from './nmission/luck.ts';
import { tripCover } from './travelui.ts';
import { rewardStudy, study, studyDetail } from './nplay/study.ts';

const LIGHT: VehicleKind[] = ['bike', 'scooter'];
const HEAVY: VehicleKind[] = ['bus', 'truck', 'firetruck', 'ambulance', 'police'];
const fits = (kind: Kind, v: VehicleKind) => (packKinds.has(kind) ? packKinds.get(kind)!.fits?.(v) ?? true : kind === 'bike_race' ? LIGHT.includes(v) : kind === 'taxi' || kind === 'street_race' ? !LIGHT.includes(v) && !HEAVY.includes(v) : true);
const RANGE = { low: [80, 50, 25], medium: [90, 60, 30], high: [100, 70, 35], ultra: [120, 80, 40] } as const;
const LEAVE_LIMIT = 40;
const SKIP_PACE = 6;

interface Run {
  zoned?: boolean;
  early?: Vehicle;
  gate?: XZ;
  a: Activity;
  plan: Plan;
  i: number;
  approach: boolean;
  time?: number;
  given: number;
  elapsed: number;
  countdown: number;
  bonus: number;
  paid: number;
  npc?: () => void;
  ghost: number;
  ghostSpeed: number;
  s: number;
  hold: number;
  photo: 0 | 1 | 2;
  centered: number;
  guide?: Path;
  drove?: boolean;
  guideAt: number;
  out: number;
  restore: (() => void)[];
  session?: RunSession;
  looked: number;
}

const segDist = (p: XZ, a: XZ, b: XZ) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
};
const slot = (a: Activity) => (a.dynamic && !a.themed ? a.kind : a.id);
const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
const where = (v: Vehicle): XZ => [v.position.x, v.position.z];
const shopLabel = (g: Shop[]) => (g.length > 1 ? `Browse ${g.length} shops` : `${CATALOGS[g[0].kind].verb} ${g[0].business.name}`);
const SITE = { loose: 4 };

export class Activities implements ActivitiesService {
  private ctx: Ctx;
  private eco: Economy;
  private sites!: Sites;
  private journal?: Journal;
  private rite?: Ritual;
  private pulse = 0;
  private story = false;
  private acts: Activity[] = [];
  private gems: Site[] = [];
  private shopList: ShopInfo[] = [];
  private run: Run | null = null;
  private obj: Objective | null = null;
  private fx!: Markers;
  private ui!: Overlay;
  private prev: XZ = [0, 0];
  private refresh = 0;
  private loaners: Vehicle[] = [];
  private linger: { off: () => void; t: number }[] = [];
  private prompts: (() => void)[] = [];
  private promptKey = '';
  private nearShops: Shop[] = [];
  private nearActs: Activity[] = [];
  private nearGems: Site[] = [];
  private shopHash = new SpatialHash<Shop>(100);
  private heights = new Map<number, { y: number; t: number }>();
  private lamp?: () => void;
  private travelling = false;
  private insideOff?: () => void;
  private placed?: IndoorCounters;
  private introAt = -1;
  private attempts = new Map<string, number>();
  private flow!: Flow;
  private kitchen?: Shop;
  private speech: { who: string; text: string; len: number }[] = [];
  private speechLeft = 0;
  private packs: Pack[];
  private units: Units;
  private murmur = new Murmur();
  private parts = new Instalments();
  private host!: Host;
  private camYaw = 0;
  private mapped = false;

  constructor(ctx: Ctx, packs: Pack[] = []) { this.ctx = ctx; this.packs = [...packs]; this.eco = new Economy(ctx); this.units = new Units(!!ctx.config?.capture); guardLaunch(ctx, this, () => this.eco.hud.toast('That ride isn’t available right now', 3)); }

  private get P() { return this.ctx.services.player; }
  private get S() { return this.ctx.services; }
  private get here(): XZ { return [this.P.position.x, this.P.position.z]; }
  private get indoors() { return !!this.S.interiors?.inside || !!this.S.homes?.current; }
  private get range() { return RANGE[this.ctx.config.quality] ?? RANGE.high; }
  private get car(): Vehicle | null {
    const v = this.P.vehicle;
    return v && this.P.mode !== 'locked' && !this.S.transit?.riding && (this.P.mode === 'drive' || v.driver === 'player') ? v : null;
  }

  get list(): readonly ActivityInfo[] {
    this.sync();
    if (!this.acts.length) return this.acts;
    const p = this.here, nearestOf = new Map<Kind, Activity>();
    for (const a of this.acts) {
      const o = nearestOf.get(a.kind);
      if (gigHidden(a)) continue;
      if (a.dynamic && !a.themed && (!o || (o !== this.run?.a && (a === this.run?.a || dist(a.at, p) < dist(o.at, p))))) nearestOf.set(a.kind, a);
    }
    const list: ActivityInfo[] = this.acts.filter((a) => !gigHidden(a) && (!a.available || a === this.run?.a || this.unlocked(a)) && (!a.dynamic || a.themed || nearestOf.get(a.kind) === a));
    if (this.journal?.entry) { this.journal.refresh(); list.push(this.journal.entry); }
    return list;
  }
  get objective() { return this.obj; }
  get active() { return this.run?.a ?? null; }
  get enRoute() { return guided(this.run, this.travelling); }
  get holdsTravel() {
    const r = this.run;
    if (!r || r.approach) return false;
    const free = r.plan.script?.fastTravel;
    if (r.plan.script?.holdsTravel !== undefined) return r.plan.script.holdsTravel;
    return free !== undefined ? !free : !!r.plan.time || r.time !== undefined || r.plan.steps.some((s) => s.time);
  }
  pay(a: number, r: string) { return this.eco.pay(a, r); }
  earn(a: number, r: string) { this.eco.earn(a, r); }
  get collectibles() { return { found: this.gems.filter((g) => this.found(g.id)).length, total: this.gems.length }; }
  get inventory() { return this.eco.inventory; }
  get effects() { return this.eco.effects; }
  get shops() { return this.shopList; }
  get indoorGuide() { return this.placed?.guided?.() ?? null; }
  guideIndoors(to: IndoorTarget | null) { return this.placed?.leadTo?.(to) ?? false; }
  get canGuideIndoors() { return this.placed?.canLead?.() ?? false; }
  get indoorShops() { return this.placed?.listed?.() ?? []; }
  useItem(id: string) { return this.eco.use(id); }
  openBackpack() { this.eco.backpack(); }
  get discoveries() { return this.journal?.list ?? []; }
  openJournal() { this.journal?.show(); }
  retry() { return this.flow?.retry() ?? false; }
  get retryable() { return this.flow?.retryable ?? null; }
  get reputation() { return this.flow?.reputation; }
  addReputation(n: number, why: string) { this.flow?.addReputation(n, why); }
  openProgress() { this.flow?.show(); }
  studyDetail(studied: number) { return studyDetail(this.eco, studied); }
  study(studied: number) { return study(this.eco, studied); }
  get suggestion() { return this.flow?.suggestion ?? null; }
  openMenu() {
    if (this.run) { this.eco.menu(this.run.a.name, [{ label: 'Keep going', run() {} }, ...this.flow.restartItems(), { label: 'Abandon activity', run: () => this.abandon() }]); return; }
    const items = (this.list as Activity[]).filter((a) => this.offered(a)).sort((a, b) => Number(b.dynamic) - Number(a.dynamic) || dist(a.at, this.here) - dist(b.at, this.here));
    const j = this.journal?.entry;
    this.journal?.refresh();
    this.eco.menu('Activities', [...this.flow.menuItems().slice(0, -1), ...(j ? [{ label: j.name, detail: j.description, run: () => this.openJournal() }] : []), ...items.map((a) => ({ label: `${a.name} · $${a.reward}`, detail: a.description, run: () => this.launch(a, !a.dynamic) })), ...this.flow.menuItems().slice(-1)]);
  }
  shopStatus(id: string) { return shopStatus(this.sites?.shops, id); }
  openShop(id: string) { const s = this.sites?.shops.find((q) => q.business.id === id); if (s) this.shop([s]); }

  private found(id: string) { return this.eco.num(`found.${id}`) > 0; }
  private sync() {
    for (const a of this.acts) {
      a.completions = this.eco.num(`done.${slot(a)}`);
      const best = this.eco.num(`best.${slot(a)}`);
      if (best) a.bestTime = best; else delete a.bestTime;
      this.flow.sync(a);
      a.done = a.completions > 0;
      if (a.kind === 'collectibles') a.done = this.gems.every((g) => this.found(g.id));
    }
  }

  setup() {
    this.real = installReal(this.ctx, this.access());
    const { ctx } = this, { nature, buildings, signage, landmarks, world } = this.S;
    this.sites = new Sites(ctx.data, ctx.geo, {
      entrances: (b) => { try { return buildings?.entrances(b) ?? b.entrances; } catch { return b.entrances; } },
      obstacle: (p, m) => !!nature?.treesNear(p[0], p[1], m + 1.5).some((t) => Math.hypot(t.x - p[0], t.z - p[1]) < (t.trunk || 0.3) + m)
        || !!world?.propsNear?.(p[0], p[1], Math.min(m, 1.2)).some((q) => q.kind !== 'crossing'),
      cuts: world?.cuts?.list,
      cluttered: ([x, z], r) => (ctx.data.transit?.stops ?? []).some((s) => Math.abs(s.at[0] - x) < r && Math.abs(s.at[1] - z) < r) || !!world?.propsNear?.(x, z, 2).some((q) => !/crossing/.test(q.kind)),
      scenery: ([x, z], r) => nature?.treesNear(x, z, r) ?? [],
      front: (id) => signage?.get(id),
      heroes: landmarks?.list,
      street: streetOf(this.S),
    });
    this.gems = this.sites.collectibles();
    if (fence.reach) { const b = fence.reach; this.gems = this.gems.filter((g) => inside(b, g.at[0], g.at[1], 5)); }
    const lore = new Almanac(this.sites), hour = () => this.S.env?.time ?? 12;
    const journal = (this.journal = new Journal(ctx, this.eco, lore, rituals(lore), {
      here: () => this.here, hour, say: (who, text) => this.say([who, text], true),
      attentive: () => !this.run && !standingsUp() && this.introAt < 0 && !this.speech.length && this.speechLeft < -2 && !ctx.input.blocked && this.ctx.state.health > 0 && !((this.S.police?.level ?? 0) > 0) && Math.abs(this.car?.speed ?? 0) < 9,
      indoors: () => this.S.interiors?.inside?.building.id,
    }));
    if (journal.entry) {
      this.eco.visit = (s, back) => journal.visit(s, back);
      ctx.interactions.add({ label: () => this.rite?.act ?? '', at: null, priority: -1, enabled: () => !!this.rite && !this.run && this.P.mode === 'foot' && !this.placed?.placed(),
        run: () => { if (this.rite) journal.perform(this.rite); this.rite = undefined; } });
    }
    const planner: PlannerCtx = { found: (id) => this.found(id), collectibles: this.gems, kitchen: () => this.kitchen && this.sites.shopSite(this.kitchen), lore, hour, learned: (id) => journal.known(id), given: (what) => !!this.eco.num(`intro.${what}`) };
    this.acts = buildActivities(this.sites, planner);
    this.hostPacks(planner);
    this.flow = new Flow(this.host.d, {
      host: this.host, apps: () => this.packs.flatMap((q) => (q.app ? [q.app] : [])),
      run: () => this.run, slot, offered: () => (this.list as Activity[]).filter((a) => !!a.plan && this.offered(a)),
      unlocked: (a) => !gigHidden(a) && (!a.available || this.unlocked(a)), mayStart: () => this.canStart(), scale: (a, v) => this.scaled(a.kind, v),
      launch: (a, travel, kitchen) => { this.kitchen = kitchen; try { this.launch(a, travel); } finally { this.kitchen = undefined; } },
      stop: () => { leave(this.eco.hud, this.run, () => { if (this.run) this.end(false); }); },
      tradeIn: () => { const v = this.car; if (v && this.loaners.includes(v) && v.health < 90) this.S.vehicles.exit(); },
      free: () => this.introAt < 0 && !this.travelling && !this.P.dead && ctx.state.health > 0 && this.P.mode !== 'locked' && !this.S.transit?.riding && !this.S.homes?.busy && !((this.S.police?.level ?? 0) > 0),
    });
    liftFarStarts(this.acts, this.sites, () => !!this.car);
    const reach = fence.reach;
    if (reach) {
      fence.hidden = enclose(this.acts, this.sites, reach);
      const plan = this.flow.plan.bind(this.flow);
      this.flow.plan = (a, ...rest) => redraw(a, reach, () => plan(a, ...rest));
    }
    this.sync();
    stockUp(this.sites.shops);
    serveAtCounter(this.flow);
    for (const s of this.sites.shops) {
      this.shopHash.insert(s, { minX: s.at[0], minZ: s.at[1], maxX: s.at[0], maxZ: s.at[1] });
      this.shopList.push({ id: s.business.id, name: s.business.name, kind: s.kind, category: tradeName(s), at: s.at, ...(s.business.flavor ? { about: this.eco.stock(s).about } : {}) });
    }
    new Timetable(this.sites.shops, { hour, prompts: ctx.interactions, sent: () => this.step?.type === 'buy', menu: (t, i) => this.eco.menu(t, i), lore: (s, back) => this.eco.visit?.(s, back) ?? [],
      guide: (s) => { ctx.state.waypoint = [s.at[0], s.at[1]]; ctx.state.save(); this.eco.hud.toast(`Waypoint set: ${s.business.name}`, 3); } });
    this.fx = new Markers(COLORS, (x, z) => (this.placed && this.S.interiors?.inside && this.S.interiors.floor ? this.S.interiors.floor.floorY - 0.1 : this.ground(x, z)));
    ctx.scene.add(this.fx.root);
    this.fx.clear = new Clearance(ctx, () => this.run?.plan);
    this.ui = new Overlay(ctx.ui);

    ctx.interactions.add({ label: 'Take photo', at: null, priority: 6, enabled: () => this.run?.photo === 2, run: () => this.snap() });
    ctx.interactions.add({ label: () => this.step?.act ?? '', at: null, priority: 6, enabled: () => this.ready(), run: () => this.advance() });
    for (const a of this.acts) if (!a.themed && a.kind !== 'intro') ctx.interactions.add({
      label: () => `${a.done ? 'Replay' : 'Start'}: ${a.name}`, at: () => this.v3(a.at), radius: 4, reach: SITE, priority: 2,
      enabled: () => this.P.mode === 'foot' && !this.indoors && this.offered(a), run: () => this.offer(a),
    });

    this.packs.push(fixturesPack(lore, journal));
    this.packs = this.packs.filter((q) => { try { q.setup?.(this.host); return true; } catch (e) { console.error('[activities] pack', e); return false; } });
    for (const q of this.packs) if (q.indoors) this.placed ??= q.indoors(this.host, { label: (l) => promptFor(l, shopLabel(this.counter(l))), open: (l) => this.shop(l),
      rite: () => (this.run ? undefined : this.rite), perform: (r) => { journal.perform(r); this.rite = undefined; },
      step: () => this.step, color: () => (this.run ? colorOf(this.run.a.kind) : '#fff') }) ?? undefined;
    const ev = ctx.events;
    rewardStudy(ctx, this.eco);
    ev.on('game:ready', () => {
      this.prev = this.here;
      const inside = this.S.interiors?.inside;
      if (inside) this.enterInterior(inside.building.id);
      const q = ctx.config.params;
      const auto = q.has('intro') || (!q.has('at') && !q.has('nointro') && !ctx.config.capture);
      if (auto && !this.eco.num('done.intro') && !this.eco.num('introSeen')) this.introAt = ctx.time + 1.5;
    });
    this.eco.mustBuy = () => this.step?.type === 'buy';
    ev.on('shop:purchase', () => { if (this.step?.type === 'buy') this.advance(); });
    ev.on('player:died', () => { this.eco.clearEffects(); if (this.run) this.end(false); });
    ev.on('police:busted', () => { if (this.run) this.end(false); });
    ev.on('player:teleport', () => { this.prev = this.here; this.refresh = 0; });
    ev.on('interior:enter', (s) => this.enterInterior(s.building.id));
    ev.on('game:pause', ({ paused }) => { if (paused && this.run?.a.kind === 'intro' && (BINDINGS.map.some((k) => ctx.input.keyPressed(k)) || mapOpen(ctx))) this.mapped = true; });
    ev.on('interior:exit', () => { this.insideOff?.(); this.insideOff = undefined; this.refresh = 0; });
    ev.on('home:sleep', () => this.eco.clearEffects());
  }

  private unlocked(a: Activity) { try { return a.available!(this.host); } catch { return false; } }

  private hostPacks(planner: PlannerCtx) {
    this.host = new Host({
      ctx: this.ctx, sites: this.sites, eco: this.eco, here: () => this.here, car: () => this.car, indoors: () => this.indoors,
      active: () => this.run?.a ?? null, list: () => peacefulGigs(this.acts), ground: (p, dy) => this.v3(p, dy),
      completions: (id) => { const a = this.acts.find((q) => q.id === id); return this.eco.num(`done.${a ? slot(a) : id}`); },
      say: (l) => this.say(l), hush: () => { this.speech = []; this.speechLeft = 0; }, start: (id, travel) => this.start(id, { travel }),
      reputation: () => this.flow.reputation, addReputation: (n, why) => this.addReputation(n, why),
      medal: (id) => { const a = this.acts.find((q) => q.id === id); return this.flow.career.medal(a ? slot(a) : id); },
      fail: (why) => { if (this.run) this.fail(why); }, win: () => { if (this.run) this.win(this.run); },
      jump: (i) => { const r = this.run; if (!r) return; r.session?.leaveStep(); r.npc?.(); r.npc = undefined; r.i = i; this.enterStep(r); },
      hold: (v) => this.holdStill(v), keep: (v) => { if (!this.loaners.includes(v)) this.loaners.push(v); },
    });
    this.staged = installWorld(this.ctx, this.host); watchCustody(this.ctx);
    installPacks(this.packs, this.acts, this.sites, planner, this.ctx);
  }

  private offered(a: Activity) {
    if (this.run || gigHidden(a)) return false;
    if (a.available && !this.unlocked(a)) return false;
    return taxiAllowed(a) && (!isRide(a) || missionAllowed(this.ctx, a)) && !(a.done && (a.kind === 'intro' || a.kind === 'collectibles'));
  }

  private ground(x: number, z: number) {
    const k = Math.round(x * 2) * 100000 + Math.round(z * 2), c = this.heights.get(k), cam = this.ctx.camera.position;
    if (c && (this.ctx.time - c.t < 4 || Math.hypot(x - cam.x, z - cam.z) > 250)) return c.y;
    let y = this.S.world?.groundY(x, z) ?? NaN;
    if (!Number.isFinite(y)) y = this.ctx.geo.height(x, z);
    if (this.heights.size > 5000) this.heights.clear();
    this.heights.set(k, { y, t: this.ctx.time - (k & 7) / 8 });
    return y;
  }
  private v3([x, z]: XZ, dy = 0) { return { x, y: this.ground(x, z) + dy, z }; }

   
  private sought(list: Shop[]) { const s = this.step; return s?.type === 'buy' ? list.find((q) => q.business.id === s.site?.id) : undefined; }
  private treatAt(g: Shop[]) { return this.run?.a.kind === 'intro' && this.sought(g) ? this.step!.at : undefined; }
  private counter(list: Shop[]) { const s = this.sought(list); return s ? [s] : list; }

  private shop(list: Shop[]) {
    const sent = this.sought(list);
    if (sent) { this.eco.open([sent], []); return; }
    const extra: MenuItem[] = [];
    extra.push(...rentals(this.ctx, this.sites, this.eco, list));
    const food = list.find((s) => FOOD.has(s.kind));
    const job = food && this.acts.filter((a) => a.kind === 'delivery').sort((a, b) => dist(a.at, food.at) - dist(b.at, food.at))[0];
    if (food && job && !this.run && !this.S.homes?.current) extra.push({ label: `Deliver for ${food.business.name}`, detail: `Earn about $${job.reward} plus tips`, run: () => { if (takeOrder(job, this.indoors, () => this.deliver(job, food))) return;
      if (this.indoors) {
        void underLock(this.ctx, 'interior', () => this.S.interiors.exit()).then(() => this.deliver(job, food), (e) => console.warn('[activities] exit', e));
      } else this.deliver(job, food);
    } });
    for (const p of this.packs) if (p.shop) try { extra.push(...p.shop(list, this.host)); } catch (e) { console.warn('[activities] shop', e); }
    list = admit(list, extra);
    if (list.length) this.eco.open(list, extra);
  }

  private deliver(job: Activity, kitchen: Shop) {
    this.kitchen = kitchen;
    try { this.launch(job, false); } finally { this.kitchen = undefined; }
  }

  private enterInterior(id: string) {
    this.insideOff?.();
    const list = withCounters(this.sites.shops.filter((s) => s.building?.id === id), this.ctx, this.sites, id);
    this.insideOff = (list.length ? this.placed?.enter(list) : null) ?? (list.length ? this.ctx.interactions.add({
      label: () => promptFor(list, shopLabel(this.counter(list))), at: null, priority: this.sought(list) ? 1.5 : -2, enabled: () => !!this.S.interiors?.inside && !this.S.homes?.current, run: () => this.shop(list),
    }) : undefined);
    this.refresh = 0;
  }

  private offer(a: Activity) {
    if (gigHidden(a)) return;
    this.sync();
    this.eco.menu(`${a.name} · $${a.reward}`, [
      { label: a.done ? 'Replay' : 'Start', detail: a.description, run: () => this.start(a.id) },
      { label: 'Not now', run() {} },
      ...this.flow.menuItems(a),
    ]);
  }

  start(id: string, opts?: { travel?: boolean }) {
    if (this.journal?.entry && id === this.journal.entry.id) { this.openJournal(); return; }
    const a = this.acts.find((q) => q.id === id);
    if (a) this.launch(a, !!opts?.travel && !a.dynamic && (this.indoors || dist(this.here, a.at) > 40));
  }

  private canStart() {
    if (this.travelling || this.ctx.state.health <= 0) return false;
    const why = policeMatters() && wanted(this.ctx) ? 'Lose the police first' : this.S.transit?.riding ? 'Get off the bus first' : '';
    if (why) { this.eco.cue('error'); this.eco.hud.toast(why, 3); }
    return !why;
  }

  private launch(a: Activity, travel: boolean) {
    if (gigHidden(a) || !this.canStart() || (a.available && !this.unlocked(a))) return;
    const from = this.here, tries = this.attempts.get(a.id) ?? 0;
    const { plan, t } = this.flow.plan(a, from, tries + this.eco.num(`done.${slot(a)}`), this.kitchen);
    if (planBlocked(a, plan)) { this.eco.hud.toast('Nothing to do here right now', 3); return; }
    if (!plan && a.themed) { this.eco.hud.toast('Nothing to join right now. Try another time of day', 3); return; }
    if (!plan) { this.eco.hud.toast(a.kind === 'collectibles' ? 'You found every keepsake!' : 'Nothing to do here right now', 3); return; }
    this.attempts.set(a.id, tries + 1);
    if (!taxiAllowed(a) || (isRide(a) && !missionAllowed(this.ctx, a))) { this.eco.hud.toast('That ride isn’t available right now', 3); return; }
    if (isRide(a)) { keepRiding(this.ctx, this, () => this.run?.a); calmTaxi(plan, !!plan.script); }
    leave(this.eco.hud, this.run, () => { if (this.run) this.end(false); });
    t.cast = castPlan(plan, t.cast, this.S.characters);
    this.flow.launched(t);
    this.story = false;
    if (a.kind === 'intro') this.eco.set('introSeen', 1);
    this.introAt = -1;
    this.loaners = spare(this.loaners, this.ctx, a, plan, from, travel || this.flow.retrying, () => { this.dropLoaners(0); return this.loaners; });
    this.sync();
    const r: Run = (this.run = { a, plan, i: 0, approach: false, given: 0, elapsed: 0, countdown: 0, bonus: 0, paid: 0, ghost: 0, ghostSpeed: 0, s: 0, hold: 0, photo: 0, centered: 0, guideAt: 0, out: 0, restore: [], looked: 0 });
    this.prev = from;
    this.speech = []; this.speechLeft = 0;
    this.refresh = 0;
    this.ctx.events.emit('activity:start', { activity: a });
    const walks = !!(plan.course || plan.script?.meet) && dist(from, a.at) > 80;
    (this.staged ??= installWorld(this.ctx, this.host)).chosen(a, plan, travel || !!plan.from || walks || leadOut(a, { ...plan }, from, this.indoors));
    if (travel || plan.from || leadOut(a, plan, from, this.indoors)) { r.approach = true; this.refreshObjective(); void this.travel(r); return; }
    if (plan.course) this.eco.hud.toast(a.name, 3);
    if (walks) { r.approach = true; this.lendEarly(r); this.retarget(r, a.at); this.refreshObjective(); return; }
    if (!plan.course && !plan.script?.meet && a.kind !== 'intro') announce(this.eco.hud, 'opening', this.flow.title(a, r.plan), r.plan.steps[0].text);
    this.begin(r);
    handOver(this.flow, () => this.advance());
    softenCut(this.eco.hud, from, this.here, !!this.car);
  }

  private async travel(r: Run) {
    this.travelling = true;
    const lift = tripCover(this.eco.hud, r.a, r.plan.from ?? (r.plan.vehicle ? r.a.at : r.plan.steps[0].at), this.flow.retrying, this.flow.title(r.a, r.plan));
    let ok = true;
    try {
      await this.eco.hud.fade(1, 0.3);
      if (this.S.interiors?.inside) await this.S.interiors.exit();
      const { vehicle, from, steps: [first] } = r.plan;
      if (this.P.vehicle && !(vehicle && fits(r.a.kind, this.P.vehicle.kind))) this.S.vehicles.exit();
      const spot = from ?? (vehicle ? r.a.at : first.at);
      if (this.run === r) await this.P.teleport(spot[0], spot[1], vehicle?.yaw ?? (first.site && yawTo(spot, from ? first.at : first.site.center)));
      if (this.run === r) { passNight(r.plan); this.staged?.arrived(); this.lendEarly(r); }
    } catch (e) { ok = false; console.warn('[activities] travel', e); }
    if (lift) await lift(0.4, ok && this.run === r);
    this.travelling = false;
    if (!lift) void this.eco.hud.fade(0, 0.4);
    this.prev = this.here;
    if (this.run !== r) return;
    if (r.plan.from) announce(this.eco.hud, 'opening', this.flow.title(r.a, r.plan), r.plan.steps[0].text);
    this.begin(r);
    if (this.run === r) faceOpening(this.ctx, r);
  }

  private begin(r: Run) {
    if (gigHidden(r.a)) { this.end(false); return; }
    if (!taxiAllowed(r.a)) { this.end(false); return; }
    if (takesOver(r.plan) && wanted(this.ctx) && (policeMatters() || !isRide(r.a))) { r.approach = true; r.gate = r.plan.from ?? (r.plan.course || r.plan.script?.meet ? r.a.at : this.here); this.retarget(r, r.gate); this.refreshObjective(); return; }
    r.approach = false;
    this.staged?.began(r.a, r.plan);
    const lift = banSkate(this.ctx, r.a.kind, r.plan, (t) => this.eco.hud.toast(t, 3.5));
    if (lift) r.restore.push(lift);
    const v = r.plan.vehicle, cur = this.car, course = r.plan.course;
    let seated = false, ride: Vehicle | null = null;
    if (v || r.plan.script) this.calm(r);
    if (v) {
      if (cur && fits(r.a.kind, cur.kind)) {
        seated = true; ride = cur;
        if (r.early && r.early !== cur && this.S.vehicles.all.includes(r.early) && !leaveBehind(this.ctx, r.early, { away: true })) { this.S.vehicles.remove(r.early); this.loaners = this.loaners.filter((q) => q !== r.early); }
        if (course) {
          void this.P.teleport(v.at[0], v.at[1], v.yaw);
          if (dist(where(cur), v.at) > 3) cur.place(v.at[0], this.ground(...v.at), v.at[1], v.yaw, 0);
        }
      } else {
        if (cur && v.seat) this.S.vehicles.exit();
        const k = curbside(this.ctx, this.sites, r.a, r.plan) ?? v, q = v.seat || course ? k : quietSpot(this.ctx, v.kind, k.at, k.yaw);
        const loan = (ride = r.early && this.S.vehicles.all.includes(r.early) ? r.early : this.lend(v.kind, q.at, q.yaw, v.color, v.room, !!course));
        if (loan && v.seat && !this.indoors) seated = this.S.vehicles.enter(loan) && !!this.P.vehicle;
        else if (!loan && !course) this.eco.hud.toast(allows('theft') ? 'Find a car to get started' : 'Your car is on its way', 3);
      }
    }
    if (r.plan.time) r.time = r.given = r.plan.time;
    if (r.a.kind === 'dash' && r.time && useLuck(this.flow, this.eco, LUCK.name)) { r.time = r.given = r.time + 15; this.eco.hud.toast('Good luck! 15 extra seconds', 3); }
    if (course && seated) r.countdown = r.plan.script?.countdown ?? 3;
    else if (!course && r.plan.script?.countdown) r.countdown = r.plan.script.countdown;
    else if (course) { r.time = r.given = Math.max(r.given, course.length / 3.5 + 40); r.plan.ghost = undefined; }
    if (course && seated && r.a.kind === 'bike_race' && !this.eco.num(`done.${slot(r.a)}`)) this.say(['Race marshal', 'Hold Shift to pedal harder.']);
    if (r.a.pack || r.plan.script || r.plan.steps.some((q) => q.script)) r.session = new RunSession(this.host.d, r, ride);
    this.flow.began(r, seated);
    const ses = r.session;
    if (ses) {
      ses.call(() => r.plan.script?.begin?.(ses));
      if (!ses.settle(r.i)) return;
    }
    this.enterStep(r);
  }

  private calm(r: Run) {
    const { police, traffic, pedestrians } = this.S;
    const sc = r.plan.script, duty = sc?.police ?? !!(sc && !r.plan.vehicle);
    if (police && !police.suspended && !duty) { police.suspended = true; r.restore.push(() => { police.suspended = false; }); }
    const street = sc?.traffic !== undefined ? sc.traffic === 0 : r.a.kind === 'street_race';
    const z = this.staged?.zone?.(sc?.traffic ?? (street ? 0 : r.plan.vehicle ? 0.5 : 1), sc?.crowd ?? (r.plan.course ? 0.3 : 1), street);
    r.zoned = !!z?.buses;
    for (const [sim, share] of [[z?.traffic ? undefined : traffic, sc?.traffic ?? (street ? 0 : r.plan.vehicle ? 0.5 : 1)], [z?.crowd ? undefined : pedestrians, sc?.crowd ?? (r.plan.course ? 0.3 : 1)]] as const) {
      if (!sim) continue;
      const was = sim.density, low = was * share;
      sim.density = low;
      r.restore.push(() => { if (sim.density === low) sim.density = was; });
    }
    if (street && !z?.traffic) traffic?.clear?.();
    if (r.plan.course && !r.zoned) this.clearBuses(street ? undefined : r.plan.course);
  }

  private clearBuses(only?: Path) {
    for (const { vehicle: v } of this.S.transit?.buses ?? []) if (v !== this.P.vehicle && this.S.vehicles.all.includes(v) && (!only || only.project(where(v)).d < 15)) this.S.vehicles.remove(v);
  }

  private lendEarly(r: Run) {
    const v = r.plan.vehicle, cur = this.car;
    if (!v || (cur && fits(r.a.kind, cur.kind)) || (r.early && this.S.vehicles.all.includes(r.early))) return;
    const k = curbside(this.ctx, this.sites, r.a, r.plan) ?? v;
    r.early = this.lend(v.kind, k.at, k.yaw, v.color, v.room, !!r.plan.course) ?? undefined;
  }
  private lend(kind: VehicleKind, spot: XZ, yaw: number, color?: string, room?: CabinRoom, exact = false) {
    const vs = this.S.vehicles;
    if (!vs) return null;
    const got = placeAmong(this.ctx, kind, spot, yaw, { color, room }, exact);
    if (got?.v) { this.lendRide(got.v); if (!this.loaners.includes(got.v)) this.loaners.push(got.v); return got.v; }
    if (got?.at) { spot = got.at; yaw = got.yaw ?? yaw; }
    const [fx, fz] = yawForward(yaw);
    const p = [0, 8, -8, 16, -16].map((d): XZ => [spot[0] + fx * d, spot[1] + fz * d]).find((q) => !vs.near(q[0], q[1], 4).length) ?? spot;
    try {
      const v = vs.spawn(kind, p[0], p[1], yaw, { owner: 'activities', driver: 'none', color, room });
      if (v) { this.lendRide(v); this.loaners.push(v); }
      return v ?? null;
    } catch (e) { console.warn('[activities] spawn', e); return null; }
  }
  private lendRide(v: Vehicle) { if (this.run && isRide(this.run.a)) keepOwn(this.ctx, v); }
  private dropLoaners(far: number) {
    const all = this.S.vehicles?.all ?? [];
    this.loaners = this.loaners.filter((v) => {
      if (!all.includes(v)) return false;
      if (far && v !== this.P.vehicle && handedOver(this.ctx, v)) return true;
      if (v === this.P.vehicle || (far && dist(where(v), this.here) < far)) return true;
      if (leaveBehind(this.ctx, v, { away: true })) return false;
      this.S.vehicles.remove(v);
      return false;
    });
  }
  private loan(k: Kind) {
    const had = this.loaners.filter((v) => v !== this.P.vehicle && !leftOver(v) && fits(k, v.kind)), v = this.run?.plan.vehicle;
    const kind = v?.kind ?? (k === 'bike_race' ? 'bike' : 'sedan');
    return lawfulLoan(this.ctx, this.run, had, kind, (q) => fits(k, q) && LIGHT.includes(q) === LIGHT.includes(kind), (at, yaw) => this.lend(kind, at, yaw, v?.color, v?.room));
  }

  abandon() { if (this.enRoute) return dropRoute(this.eco.hud, this.flow, () => this.end(false)); this.flow.quitting(); leave(this.eco.hud, this.run, () => this.quit('Activity abandoned', this.run?.a.name)); }
  private real?: ReturnType<typeof installReal>;
  private staged?: QuestWorld;
  access() { watchRun(this.ctx, () => this.run); return { activity: () => this.active ?? null, fail: (why: string) => { if (this.run) failing(() => this.fail(why)); }, dock: (share: number) => { if (this.run) dock(this.run, share); } }; }
  private fail(why: string) { this.quit('Activity failed', this.flow.failing(this.run!, why)); }
  private quit(title: string, text?: string) {
    if (!this.run) return;
    announce(this.eco.hud, 'lost', title, text);
    this.speech = [];
    this.end(false);
  }

  private end(success: boolean) {
    const r = this.run!;
    this.run = null; this.obj = null;
    r.npc?.();
    r.session?.close(success);
    this.staged?.ended(success);
    r.restore.forEach((f) => f());
    this.journal?.hold(6);
    this.lamp?.(); this.lamp = undefined;
    this.ui.hide();
    this.refresh = 0;
    const medal = this.flow.ended(r, success);
    this.ctx.events.emit('activity:end', { activity: r.a, success, ...(medal ? { medal } : {}), cause: this.flow.outcome });
    this.ctx.state.save();
  }

  private win(r: Run) {
    const { a, plan } = r;
    let extra = r.bonus, note = r.session?.note ? `${r.session.note} · ` : '';
    if (plan.ghost && plan.course) {
      if (r.ghost < plan.course.length) { extra += plan.bonus ?? 0; note = 'Beat the ghost · '; }
    } else if (plan.bonus && r.given) extra += plan.bonus * Math.min(1, ((r.time ?? 0) / r.given) * 2.5);
    const base = settle(r, this.scaled(a.kind, (plan.reward + extra) * kept(r)), kept(r), this.eco, this.ctx.state.money), res = this.flow.score(r, base), pay = base + res.extra;
    note = res.note ?? note;
    const first = !this.eco.num(`done.${slot(a)}`), best = this.eco.num(`best.${slot(a)}`), t = Math.max(0.1, Math.round(r.elapsed * 10) / 10);
    this.eco.bump(`done.${slot(a)}`);
    if (a.timed && (!best || t < best)) this.eco.set(`best.${slot(a)}`, t);
    const time = r.given ? `${best && t < best ? 'New best ' : ''}${clock(t)} · ` : '';
    const now = this.parts.close(res.rows, pay, r.paid, this.ctx.time);
    finished(note);
    this.end(true);
    this.eco.earn(res.extra, 'Reputation bonus');
    this.eco.hud.banner(a.kind === 'intro' ? 'You’re one of us now' : res.medal ? `${medalName(res.medal)} medal!` : first ? 'Activity complete' : 'Nailed it', winLine(note, time, now, pay + r.paid, this.flow.title(a, plan)));
    this.flow.celebrate(a, plan, res, pay + r.paid, t, !first);
    this.eco.earn(base, a.name);
    const p = this.P.position;
    if (cheers(a.kind)) this.fx.burst(p.x, p.y, p.z, colorOf(a.kind));
    if (plan.finale) this.say(plan.finale);
    if (a.kind !== 'intro' && !this.story) this.murmur.add();
  }

  private scaled(k: Kind, v: number) {
    const m = (k === 'delivery' || k === 'taxi') && this.eco.has('tips') ? 1.25 : k === 'photo' && this.eco.has('camera') ? 1.5 : 1;
    return Math.round(v * m);
  }

  private get step(): Step | undefined { const r = this.run; return r && !r.approach ? r.plan.steps[r.i] : undefined; }

  private retarget(r: Run, to: XZ) {
    r.guide = undefined; r.guideAt = 0;
    this.lamp?.();
    this.lamp = objectiveLamp(this.S.env, this.v3(to, 2.5), colorOf(r.a.kind), this.step);
  }

  private say([who, text]: [string, string], story = false) {
    if (this.run && isRide(this.run.a) && !allowed(text)) return;
    text = spoken(this.run?.plan, who, text, this.run?.i);
    if (!story) { this.speech.push({ who, text, len: Math.min(7, 2.8 + text.length / 18) }); return; }
    const parts: string[] = [];
    for (const s of sentences(text)) {
      const last = parts.length - 1;
      if (last >= 0 && parts[last].length + s.length < 170) parts[last] += ` ${s}`; else parts.push(s);
    }
    for (const t of parts) this.speech.push({ who, text: t, len: Math.min(11, 2.5 + t.length / 17) });
  }

  private person(spot: XZ, yaw: number, look: Appearance, anim: Anim, linger = 0, name?: string) {
    const seed = look.seed; if (linger && reeling(this.ctx, seed)) return undefined;
    name ??= hostOf(look)?.name;
    const appearance = personLook(regular(this.S.characters, look), { name }, this.S.characters), { gender, role } = spawned(appearance, name);
    if (linger && this.flow.sendOff({ at: spot, yaw, appearance, anim, name }, anim, linger)) return undefined;
    let off: (() => void) | undefined = linger ? undefined : meetGreeter(this.ctx, spot);
    if (off) return off;
    try { off = this.S.pedestrians?.spawnNpc(this.v3(spot), yaw, { ...spawned(appearance, name), gender, role, anim, indoor: false, greet: !linger, invulnerable: true }); if (!linger) off = greeter(this.ctx, this.v3(spot), off, seed); }
    catch (e) { console.warn('[activities] npc', e); }
    if (off && linger) this.linger.push({ off, t: linger });
    return off;
  }

  private enterStep(r: Run) {
    const s = r.plan.steps[r.i];
    r.hold = 0; r.photo = 0;
    if (s.time) {
      const keep = Math.min(r.time ?? 0, s.time * 0.35);
      r.given -= (r.time ?? 0) - keep;
      r.time = keep + s.time; r.given += s.time;
    }
    this.flow.entered(s);
    if (s.refill) this.ctx.state.stamina = 100;
    if (s.intro && (r.plan.steps[r.i - 1]?.quiet || (rideOf(r.plan) && s.script))) { this.speech = []; this.speechLeft = 0; }
    if (s.intro) this.say(s.intro);
    if (r.a.kind === 'intro' && this.hintsMap(r) && !this.mapped && !rideOf(r.plan)) this.say(['Casey', 'Not sure of the way? Press M to open the map.']);
    if (s.npc) r.npc = this.person(s.npc.at, s.npc.yaw, s.npc.appearance, s.npc.anim, 0, s.npc.name);
    if (s.type === 'photo') this.aim(r, s);
    this.retarget(r, s.at);
    r.session?.enterStep();
    this.refreshObjective();
  }

  private advance() {
    const r = this.run!, s = r.plan.steps[r.i];
    if (s.type === 'ritual') stepOffSkate(this.ctx);
    r.session?.leaveStep();
    r.npc?.(); r.npc = undefined;
    const before = r.paid, owed = this.flow.owed(r), said = this.flow.finishing(r, s);
    if (said) { this.speech = []; this.speechLeft = 0; this.say(said, !!s.lore?.length); }
    for (const id of s.lore ?? []) if (this.journal?.learn(id, true)) this.story = true;
    if (s.buff) { this.eco.grant(s.buff); this.eco.cue('unlock_reward', 0.7); }
    const rider = s.type === 'stop' && s.pay ? r.plan.steps[r.i - 1]?.npc : undefined;
    if (rider) {
      const [fx, fz] = yawForward((s.yaw ?? 0) - Math.PI / 2), spot = this.sites.open([s.at[0] + fx * 4, s.at[1] + fz * 4], 8, 0.5);
      this.person(spot, yawTo(spot, this.here), rider.appearance, 'wave', 5, rider.name);
    } else if (s.quiet && s.npc) this.person(s.npc.at, yawTo(s.npc.at, r.plan.steps[r.i + 1]?.at ?? this.here), s.npc.appearance, 'cheer', 8, s.npc.name);
    else if (s.npc && (s.type === 'go' || s.type === 'ritual' || s.type === 'photo')) this.person(s.npc.at, yawTo(s.npc.at, this.here), s.npc.appearance, 'cheer', 4, s.npc.name);
    if (r.a.kind === 'intro') { if (s.pay) this.eco.set('intro.cash', 1); if (s.gift) this.eco.set('intro.gift', 1); }
    if (s.pay && owed) {
      const v = this.scaled(r.a.kind, s.pay);
      this.eco.earn(v, r.a.kind === 'taxi' ? 'Cabby fare' : r.a.name);
      if (r.a.kind !== 'intro') r.paid += v;
    }
    if (r.paid > before) this.parts.note(r.paid - before, this.ctx.time);
    if (s.gift) { this.eco.bump(`item.${s.gift}`); this.eco.cue('pickup'); this.eco.hud.toast(`${ITEMS.get(s.gift)?.name} added to your backpack`, 3); }
    if (!s.quiet && (r.i < r.plan.steps.length - 1 || cheers(r.a.kind)) && (s.type === 'go' || s.type === 'stop' || s.type === 'gate')) { const g = this.v3(s.at); this.fx.burst(g.x, g.y, g.z, colorOf(r.a.kind)); }
    this.ctx.events.emit('activity:checkpoint', { activity: r.a, index: r.i, total: r.plan.steps.length });
    r.i++;
    while (r.plan.steps[r.i]?.type === 'collect' && this.found(r.plan.steps[r.i].site!.id)) r.i++;
    if (r.i >= r.plan.steps.length) { this.win(r); return; }
    if (s.type === 'gate') this.eco.cue('checkpoint');
    else if (r.a.kind === 'tour') this.eco.cue('discover');
    else if (r.a.kind === 'delivery') this.eco.cue('pickup');
    this.enterStep(r);
  }

  private ready() {
    const s = this.step, mine = s && this.flow.ready(s);
    if (mine !== undefined) return mine;
    if (s?.type !== 'ritual' || this.P.mode !== 'foot') return false;
    return this.indoors ? !!s.site?.buildingId && this.S.interiors?.inside?.building.id === s.site.buildingId : dist(this.here, s.at) < s.radius;
  }

  private hintsMap(r: Run) {
    return r.i > 0 && r.i === (rideOf(r.plan)?.walks ?? r.plan.steps.length) - 1;
  }

  private snap() {
    const r = this.run, s = this.step;
    if (!r || s?.type !== 'photo' || r.photo !== 2) return;
    const h = this.S.env?.time ?? 12, golden = (h > 16.5 && h < 20) || (h > 5.5 && h < 8), great = r.centered > 0.5;
    const extra = (great ? 8 : 0) + (golden ? 4 : 0);
    r.bonus += extra; this.flow.shot(great);
    this.ui.flash();
    this.eco.cue('shutter');
    this.eco.hud.toast(`${great ? 'Great shot' : 'Snapshot'} of ${s.site!.name}${golden ? ' in golden light' : ''}${extra ? `, $${extra} bonus` : ''}`, 2.5);
    this.advance();
  }

  private subject(s: Step) {
    const site = s.site!, b = site.buildingId ? this.ctx.geo.buildings.get(site.buildingId) : undefined, h = b?.height || 6;
    return { x: site.center[0], y: (b?.baseY ?? this.ground(...site.center)) + Math.min(h * 0.5, 18), z: site.center[1], r: Math.min(Math.max(Math.min(site.size, h * 1.2) * 0.6, 4), 22) };
  }

  private aim(r: Run, s: Step) {
    r.photo = 0;
    if (this.indoors || this.P.mode !== 'foot') return;
    const site = s.site!, b = site.buildingId ? this.ctx.geo.buildings.get(site.buildingId) : undefined, p = this.here;
    const d = dist(p, site.center), onSpot = dist(p, s.at) < 20;
    if (!onSpot && (d > s.radius + site.size || (b && d - site.size < 5))) return;
    r.photo = 1;
    const cam = this.ctx.camera.position, err = Math.abs(wrapAngle(yawTo([cam.x, cam.z], site.center) - this.P.cameraYaw));
    const tol = Math.min(0.6, 0.25 + Math.atan2(site.size * 0.6, d));
    if (!(this.view ??= new PhotoView()).allows(this.ctx, this.sites, s, p, err <= tol)) { r.photo = 0; return; }
    if (err > tol) return;
    const clear = onSpot || (b ? [site.center, site.at].some((goal) => {
      const len = dist(p, goal);
      for (let k = 2; k < len; k += 3) {
        const x = p[0] + ((goal[0] - p[0]) * k) / len, z = p[1] + ((goal[1] - p[1]) * k) / len;
        if (inPolygon(b.polygon, x, z)) return true;
        if (this.sites.solidAt(x, z)) return false;
      }
      return true;
    }) : this.sites.clearLine(p, site.center));
    if (!clear) return;
    r.photo = 2;
    r.centered = this.view.grade(1 - err / tol, s, p);
  }
  private view?: PhotoView;

  update(dt: number) {
    this.real?.update(dt);
    this.staged?.update(dt);
    this.eco.update(dt); this.units.update(dt, this.acts); this.flow.update(dt); workFootpaths(this.sites);
    const p = this.here;
    if ((this.refresh -= dt) <= 0) { this.refresh = 0.3; this.scan(p); }
    if (this.introAt >= 0 && this.ctx.time >= this.introAt && !this.run && !inTransit(this.ctx) && this.P.mode === 'foot' && !this.indoors && !(this.S.police?.level > 0)) { this.introAt = -1; this.start('intro'); }
    if (this.linger.length) this.linger = this.linger.filter((l) => { l.t -= dt; if (l.t <= 0) l.off(); return l.t > 0; });
    if ((this.speechLeft -= dt) <= 0 && this.speech.length) {
      const l = this.speech.shift()!;
      this.speechLeft = this.speech.length && this.speech[0].who !== l.who ? Math.min(l.len, 4.5) : l.len;
      this.eco.hud.subtitle(l.who, l.text, this.speechLeft);
    }
    if (this.journal?.entry && (this.pulse += dt) > 0.5) { this.journal.update(this.pulse); this.rite = this.journal.rite(); this.pulse = 0; }
    if (this.murmur.owed && this.murmur.tick(dt, !this.run && !this.flow.celebrating && !this.P.dead && this.ctx.state.health > 0 && !((this.S.police?.level ?? 0) > 0), !this.speech.length && this.speechLeft <= 0)) this.journal?.overhear();
    this.ui.tick(dt);
    for (const q of this.packs) if (q.update) try { q.update(dt, this.host); } catch (e) { console.error('[activities] pack', e); this.packs = this.packs.filter((o) => o !== q); }
    const jump = dist(p, this.prev);
    if (jump > 30) this.prev = p;
    this.collect(p);
    if (this.run) { this.tick(this.run, p, dt, jump); this.refreshObjective(); }
    this.prev = p;
    this.camYaw = this.P.cameraYaw;
  }

  private collect(p: XZ) {
    if (this.indoors || this.run?.plan.course || inTransit(this.ctx)) return;
    const only = this.run?.a.kind === 'intro' ? this.step?.site : null;
    for (const g of this.nearGems) {
      if (only !== null && g !== only) continue;
      if (segDist(g.at, this.prev, p) > (this.car ? 5.5 : 3) || this.found(g.id)) continue;
      const y = this.ground(...g.at);
      if (Math.abs(this.P.position.y - y) > 4) continue;
      this.eco.set(`found.${g.id}`, 1);
      const { found, total } = this.collectibles, all = found === total, cash = all ? 500 : found % 10 === 0 ? 120 : 20;
      this.eco.cue('collect');
      this.eco.earn(cash, 'Keepsake');
      this.fx.burst(g.at[0], y, g.at[1], COLORS.collectibles);
      this.S.fx?.burst('sparks', { x: g.at[0], y: y + 1.1, z: g.at[1] }, { count: 20, color: '#ffb347' });
      this.ctx.events.emit('activity:collected', { id: g.id, found, total });
      if (all) { this.eco.hud.banner('Every keepsake found!', `+$${cash}`);} else this.eco.hud.toast(`Keepsake ${found} of ${total} found`, 3);
      this.sync();
      this.refresh = 0;
      return;
    }
  }

  private tick(r: Run, p: XZ, dt: number, jump: number) {
    if (gigHidden(r.a)) { this.end(false); return; }
    if (r.approach) {
      if (!this.travelling && !inTransit(this.ctx) && !this.waiting() && dist(p, r.gate ?? r.a.at) < 15) this.begin(r);
      return;
    }
    if (r.session && !r.session.tick(dt)) return;
    const s = r.plan.steps[r.i], car = this.car, course = r.plan.course;
    if (r.a.kind === 'intro') {
      const k = this.ctx.input;
      if (k.lookX || k.stickX || k.held('lookLeft') || k.held('lookRight')) r.looked += Math.abs(wrapAngle(this.P.cameraYaw - this.camYaw));
    }
    if (jump > 30 && r.time !== undefined && this.S.transit?.riding && !r.session?.moving) { const t = jump / SKIP_PACE; r.time -= t; r.elapsed += t; }
    if (r.countdown > 0) {
      const before = Math.ceil(r.countdown);
      if (r.countdown >= (r.plan.script?.countdown ?? 3)) this.eco.cue('countdown');
      r.countdown -= dt;
      if (car) this.holdStill(car);
      if (Math.ceil(r.countdown) !== before) this.eco.cue(r.countdown > 0 ? 'countdown' : 'countdown_go');
      this.ui.count(r.countdown > 0 ? String(Math.ceil(r.countdown)) : '', r.countdown % 1);
      return;
    }
    if (r.time !== undefined && !this.flow.resting && (r.time -= dt) <= 0) { this.fail(r.plan.script?.timeout ?? (r.a.kind === 'dash' ? 'The lecture started without you' : 'Out of time')); return; }
    r.elapsed += dt;
    if (r.plan.vehicle && !r.plan.script?.fragile && car && car.health < 50 && fits(r.a.kind, car.kind)) car.health = 50;
    if (course) {
      r.s = course.project(p, r.s - 40, (s.s ?? 0) + 40).s;
      if (r.plan.ghost) {
        const g = r.plan.ghost, lead = r.ghost - r.s, k = r.a.kind === 'bike_race' ? 0.5 : 1, want = g[Math.min(g.length - 1, Math.floor(r.ghost / 5))] * (lead > 70 * k ? 0.8 : lead < -120 * k ? 1.15 : 1);
        r.ghostSpeed += (want - r.ghostSpeed) * Math.min(1, dt * 2.5);
        r.ghost = Math.min(course.length, r.ghost + r.ghostSpeed * dt);
      }
    }
    const ok = !!car && fits(r.a.kind, car.kind);
    let done = false;
    switch (s.type) {
      case 'go': done = this.indoors ? !!s.site?.buildingId && this.S.interiors?.inside?.building.id === s.site.buildingId : segDist(s.at, this.prev, p) < (car ? s.radius + 10 : s.radius); break;
      case 'gate': done = (segDist(s.at, this.prev, p) < s.radius || (!!course && r.s > s.s! + 12 && dist(p, course.sample(r.s).at) < s.radius * 1.5)) && (!r.plan.ghost || ok); break;
      case 'stop': r.hold = ok && dist(p, s.at) < s.radius && Math.abs(car.speed) < 4 ? r.hold + dt : 0; done = r.hold > 0.4; break;
      case 'custom': { const ses = r.session; if (ses) { done = !!ses.call(() => s.script?.tick?.(ses, dt)); if (!ses.settle(r.i)) return; } else done = true; break; }
      case 'collect': done = this.found(s.site!.id); break;
      case 'photo': this.aim(r, s); break;
      case 'buy': case 'ritual': break;
      default: { const never: never = s.type; void never; }
    }
    if (done) { this.advance(); return; }
    r.out = course && this.stranded(r, s) ? r.out + dt : 0;
    if (r.out > LEAVE_LIMIT) { this.fail('You left your ride behind'); return; }
    if (!course) { if (this.flow.ownArrows(r)) r.guide = undefined; else this.route(r, p); }
  }

  private waiting() {
    if (this.S.transit?.riding || this.P.mode === 'ride') return 'Get off the bus to start';
    if (this.indoors) return 'Head outside to start';
    if (wanted(this.ctx) && (policeMatters() || !this.run || !isRide(this.run.a))) return 'Lose the police to start';
    return this.P.mode === 'locked' || this.P.dead ? 'Head to the starting grid' : '';
  }

  private stranded(r: Run, s: Step) {
    const c = this.car;
    return (s.type === 'stop' || (s.type === 'gate' && !!r.plan.ghost)) && !(c && fits(r.a.kind, c.kind));
  }

  private holdStill(car: Vehicle) {
    const b = car.body;
    if (b?.isValid() && b.isDynamic()) b.setLinvel({ x: 0, y: Math.min(0, b.linvel().y), z: 0 }, true);
    else if (Math.abs(car.speed) > 0.01) car.place(car.position.x, car.position.y, car.position.z, car.yaw, 0);
  }

  private refreshObjective() {
    const r = this.run;
    if (!r) return;
    const s = r.plan.steps[r.i], o: Objective = { title: r.a.name, text: s.text, target: s.at }, course = r.plan.course;
    this.obj = o; o.title = this.flow.title(r.a, r.plan);
    if (r.approach) { o.target = r.gate ?? r.plan.from ?? r.a.at; const go = course ? 'Head to the starting grid' : 'Head to the meeting point', why = dist(this.here, o.target) < 60 && this.waiting(); o.text = r.plan.from ? s.text : why && !why.startsWith('Head to') ? why : go; return; }
    if (s.script?.hide?.()) delete o.target;
    if (s.progress) o.progress = s.progress;
    if (r.a.kind === 'intro') {
      const i = this.ctx.input;
      if (this.hintsMap(r) && !this.mapped) o.progress = i.usingPad ? 'Open the map' : 'Map (M)';
      else if (r.looked < 0.8 && !s.script) o.progress = i.usingPad ? 'Right stick to look' : i.locked ? 'Move the mouse to look' : 'Click to look around';
    }
    if (r.time !== undefined) o.timeLeft = Math.max(0, r.time);
    if (this.stranded(r, s)) {
      const l = this.loan(r.a.kind), whose = l ? 'your' : 'a';
      o.text = r.a.kind === 'bike_race' ? `Get back on ${whose} bike (F)` : `Get in ${whose} car (F)`;
      if (l) o.target = where(l);
      if (r.out > 0) { o.progress = 'Hurry back'; o.timeLeft = Math.min(o.timeLeft ?? Infinity, LEAVE_LIMIT - r.out); }
    } else if (this.indoors && !s.script?.indoors) {
      if (s.type === 'buy' && s.site?.buildingId && s.site.buildingId === this.S.interiors?.inside?.building.id && !this.S.homes?.current) { o.text = `Get a treat at ${s.site.name} (press E)`; delete o.target; }
      else o.text = `Head outside. ${s.text}`;
      this.placed?.describe(s, o);
    } else if (s.type === 'stop' && dist(this.here, s.at) < s.radius) o.progress = 'Stop here';
    else if (s.type === 'photo' && r.photo) { delete o.target;  }
    else if (r.plan.ghost && course) o.progress = `${s.progress} · ${r.ghost > r.s + 3 || r.ghost >= course.length ? '2nd' : '1st'}`;
    this.flow.describe(r, o);
    showClassRide(r, o, this.here); showLead(r, o, this.here);
    shareWalk(r, o, this.here, !this.indoors);
  }

  private route(r: Run, p: XZ) {
    if (guideClassRide(r, this.ctx, this.sites, this.car, this.indoors, p, this.obj?.target) || guideLead(r, this.ctx.time, !!this.car && !this.indoors, this.obj?.target)) return;
    if (this.ctx.time < r.guideAt) return;
    r.guideAt = this.ctx.time + 1.5;
    const old = r.guide;
    r.guide = undefined;
    const goal = this.obj?.target, d = goal ? dist(p, goal) : 0, drive = !!this.car;
    if (!goal || d < 18 || this.indoors) return;
    if (!drive) { footpaths(this.ctx, this.sites).guide(r, p, goal, old); return; }
    if (old && old.project(p).d < (drive ? 6 : 3) && r.drove === drive && dist(old.points[old.points.length - 1].at, goal) < 3) { r.guide = old; return; }
    r.drove = drive;
    let pts: XZ[] = [];
    if (!drive && d < 200 && this.sites.clearLine(p, goal)) pts = [p, goal];
    else {
      try { pts = this.S.world?.route(p, goal, drive ? 'drive' : 'walk') ?? []; } catch { pts = []; }
      if (pts.length < 2) pts = this.sites.graph(drive ? 'legal' : 'walk').route(p, goal)?.points.map((q) => q.at) ?? [];
      if (pts.length) pts = [p, ...pts, goal];
    }
    if (pts.length > 1) r.guide = new Path(pts.map((q) => ({ at: q, width: 2 })));
  }

  private scan(p: XZ) {
    const [mr, gr, sr] = this.range, outside = !this.indoors;
    this.nearActs = outside && this.introAt < 0 ? this.acts.filter((a) => !a.themed && a.kind !== 'intro' && this.offered(a) && dist(a.at, p) < mr) : [];
    const reach = gr * (this.eco.has('guide') ? 2.2 : 1);
    this.nearGems = outside ? this.gems.filter((g) => dist(g.at, p) < reach && !this.found(g.id)).sort((a, b) => dist(a.at, p) - dist(b.at, p)) : [];
    const shops = outside ? this.shopHash.query(p[0], p[1], sr).filter((s) => dist(s.at, p) < sr).sort((a, b) => dist(a.at, p) - dist(b.at, p)) : [];
    this.nearShops = [];
    for (const s of shops) if (this.nearShops.length < 8 && this.nearShops.every((o) => dist(o.at, s.at) > 3.5)) this.nearShops.push(s);
    const groups: Shop[][] = [];
    for (const s of shops.filter((q) => dist(q.at, p) < 25 && (!servedInside(this.S.interiors, [q]) || !!this.sought([q]))).sort((a, b) => (a.business.id < b.business.id ? -1 : 1))) {
      const g = groups.find((q) => dist(q[0].at, s.at) < 3.5);
      if (g) g.push(s); else groups.push([s]);
    }
    const key = groups.map((g) => g.map((s) => s.business.id).join('+')).join('|') + (this.step?.type === 'buy' ? '!' : '');
    if (key !== this.promptKey) {
      this.promptKey = key;
      this.prompts.forEach((f) => f());
      this.prompts = groups.map((g) => this.ctx.interactions.add({
        label: shopLabel(this.counter(g)), at: () => this.v3(this.treatAt(g) ?? g[0].at), radius: this.treatAt(g) ? 5 : 4, reach: SITE,
        priority: this.sought(g) ? 1 : g.every((s) => s.building && this.S.interiors?.canEnter?.(s.building.id)) ? -0.5 : 0, enabled: () => this.P.mode === 'foot' && !this.indoors, run: () => this.shop(g),
      }));
    }
    if (!this.run && this.loaners.length) this.dropLoaners(250);
    else this.loaners = sweep(this.loaners, this.ctx, p);
    if (this.run?.plan.course && !this.run.approach && !this.run.zoned) this.clearBuses(this.run.a.kind === 'street_race' || this.run.plan.script?.traffic === 0 ? undefined : this.run.plan.course);
  }

  draw(dt: number) {
    this.real?.lateUpdate(dt);
    const fx = this.fx, p = this.here;
    this.flow.carry(dt); this.eco.late();
    fx.begin(dt, this.ctx.camera, this.S.env?.night ?? 0);
    if (!this.indoors) {
      for (const a of this.nearActs) fx.marker(a.at[0], a.at[1], colorOf(a.kind), iconOf(a.kind), a.done, this.range[0]);
      const busy = this.run?.a.kind === 'intro';
      for (const s of this.nearShops) if (!busy) fx.shopIcon(s.at[0], this.ground(...s.at), s.at[1], CATALOGS[s.kind].icon, (this.range[2] - dist(s.at, p)) / 12);
      const cur = this.step?.type === 'collect' ? this.step.site : undefined, perk = this.eco.has('guide');
      if (!this.run?.plan.course) for (const g of this.nearGems) if (!this.found(g.id) && (!busy || g === cur)) fx.gem(g.at[0], this.ground(...g.at), g.at[1], perk || g === cur);
      if (this.run && !this.travelling) { this.flow.draw(fx); this.drawRun(this.run, p); }
    }
    if (this.placed && this.indoors) this.placed.draw(fx);
    fx.end();
    const photo = this.ctx.input.blocked ? 0 : this.run?.photo ?? 0;
    this.ui.viewfinder(photo > 0, photo === 2, this.step?.site?.name ?? '');
  }

  private drawRun(r: Run, p: XZ) {
    const fx = this.fx, col = colorOf(r.a.kind), s = r.plan.steps[r.i], c = r.plan.course;
    if (r.approach) { const g = r.gate ?? r.a.at; fx.beacon(g[0], g[1], 3, col, iconOf(r.a.kind)); return; }
    const ses = r.session;
    if (ses) { ses.call(() => r.plan.script?.draw?.(ses, fx)); if (!ses.live) return; }
    const loan = this.stranded(r, s) ? this.loan(r.a.kind) : undefined;
    if (loan) fx.cue(loan.position.x, loan.position.z, col, iconOf(r.a.kind));
    switch (s.type) {
      case 'custom':
        if (s.script?.draw && ses) ses.call(() => s.script!.draw!(ses, fx));
        else if (!s.script?.hide?.()) fx.beacon(s.at[0], s.at[1], Math.min(4, Math.max(1.5, s.radius * 0.5)), col, iconOf(r.a.kind), !this.sites.inVista(s.at));
        break;
      case 'go': case 'ritual':
        if (this.flow.point(fx, r)) break;
        if (s.quiet || (r.npc && s.npc && dist(p, s.at) < 40)) fx.cue(...(s.npc?.at ?? s.at), col, iconOf(r.a.kind));
        else fx.beacon(s.at[0], s.at[1], Math.min(3, s.radius * 0.5), col, iconOf(r.a.kind), !this.sites.inVista(s.at));
        break;
      case 'stop': fx.beacon(s.at[0], s.at[1], 4, col, iconOf(r.a.kind)); break;
      case 'buy': fx.beacon(s.at[0], s.at[1], 1.5, col, 'coffee', false); break;
      case 'collect': if (dist(p, s.at) > 25) fx.beacon(s.at[0], s.at[1], 1.6, col, 'collectibles', !this.sites.inVista(s.at)); break;
      case 'photo':
        if (r.photo) { const t = this.subject(s); fx.frame(t.x, t.y, t.z, t.r, col, r.photo === 2); } else fx.beacon(s.at[0], s.at[1], 2.5, col, iconOf(r.a.kind), !this.sites.inVista(s.at));
        break;
      case 'gate': {
        const next = r.plan.steps[r.i + 1];
        if (next) fx.gate(next.at[0], next.at[1], next.yaw!, next.width!, col, 'after', 0);
        fx.gate(s.at[0], s.at[1], s.yaw!, s.width!, col, s.finish ? 'finish' : 'next', next ? wrapAngle(yawTo(s.at, c!.sample(s.s! + 45).at) - s.yaw!) : 0);
        break;
      }
      default: { const never: never = s.type; void never; }
    }
    const along = (path: Path, from: number, len: number, every: number, w: number) => {
      const pts: XZ[] = [];
      const k0 = Math.ceil(from / every) * every;
      for (let k = k0; k <= Math.min(path.length - 2, from + len); k += every) pts.push(path.sample(k).at);
      fx.guide(pts, col, w, k0);
    };
    if (c) {
      const bike = r.a.kind === 'bike_race';
      along(c, r.s + (bike ? 4 : 8), bike ? 30 : 60, 2, bike ? 0.8 : 1.8);
      if (r.plan.ghost && r.ghost > 3 && r.ghost < c.length) { const g = c.sample(r.ghost); fx.ghost(g.at[0], g.at[1], yawFromDir(g.dx, g.dz), bike); }
    } else if (r.guide) {
      const on = r.guide.project(p);
      if (on.d < 6) { if (this.car) along(r.guide, on.s + 7, 40, 2, 1.4); else if (!s.quiet) along(r.guide, on.s + 3, 14, 1, 0.6); }
    }
  }
}
