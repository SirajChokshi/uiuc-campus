import type * as THREE from 'three/webgpu';
import { optional } from '../../../../core/nprompt/doorfirst.ts';
import type { Road, XZ } from '../../../../core/data.ts';
import type { Config } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { Exeunt } from '../../nplay/exeunt.ts';
import { enlist, headStart, layAhead, lookAgain, Prelude } from '../../play-world/encounters/ahead.ts';
import { bowOut } from '../../play-popin/bowout.ts';
import { definePack, type PackActivity, type PackHost, type Session } from '../../packs.ts';
import type { Plan, PlannerCtx } from '../../plan.ts';
import { dissolveStage } from '../../popin/misc.ts';
import { dissolveRides } from '../../popin/spawns-encounter.ts';
import { isCarRoad } from '../../sites.ts';
import { bike, chase } from './chases.ts';
import { draft, isBike, isCar, type Env, type Kind, type Offer } from './common.ts';
import { relay, search } from './favors.ts';
import { add, clamp, fwd, type Mode, type Rng } from './layout.ts';
import { Pacer, type Outcome } from './pacing.ts';
import { badge } from './props.ts';
import { duel, lift, stranded } from './road.ts';
import { keepScene, stageFor, resumed } from '../../play-world/road/scene.ts';
import { prepare, prepared } from '../../play-world/road/early.ts';
import { sprint } from './sprint.ts';
import { Stage } from './stage.ts';
import { beginScene, openScene } from '../../play-real/sweep/encounters.ts';
import { ROADSIDE } from '../../play-remix/roadside/index.ts';

type AnyKind = Kind<any>;
export const KINDS: AnyKind[] = [chase, bike, sprint, relay, search, stranded, lift, duel, ...ROADSIDE];
export const activityId = (k: AnyKind) => `encounters-${k.id}`;

export function enabled(c: Pick<Config, 'capture' | 'params'>) {
  const q = c.params.get('encounters');
  if (q === 'off' || q === '0') return false;
  return q !== null || (!c.capture && !c.params.has('perf'));
}

interface Live { kind: AnyKind; offer: Offer; st: Stage; age: number; seen: number; offs: (() => void)[]; badge: THREE.Sprite; started: boolean; anchor?(): void; driving: boolean; pre?: Prelude | null }

const isStreet = (r: Road) => isCarRoad(r) && r.kind !== 'service';

export class Encounters {
  host: PackHost;
  pc: PlannerCtx;
  big: boolean;
  rng: Rng;
  pacer: Pacer;
  live: Live | null = null;
  forced: string;
  fading: Exeunt[] = [];
  private last: XZ;
  private scan = 0;
  private stopped = 0;
  private misses = 0;
  private lightCool = 25;

  constructor(host: PackHost, pc: PlannerCtx, big: boolean) {
    this.host = host; this.pc = pc; this.big = big;
    this.rng = host.ctx.rng('encounters');
    this.pacer = new Pacer(this.rng);
    this.forced = host.ctx.config.params.get('encounters') ?? '';
    if (this.forced === 'manual') this.pacer.wait = Infinity;
    else if (KINDS.some((k) => k.id === this.forced)) { this.pacer.wait = 1; this.pacer.need = 0; }
    this.last = host.here;
    const ev = host.ctx.events;
    const interrupt = () => { if (this.live && !this.live.started) this.end('unseen'); this.pacer.breathe(15); };
    ev.on('player:died', interrupt);
    ev.on('police:busted', interrupt);
    ev.on('player:teleport', () => {
      if (this.live && !this.live.started && dist(this.live.offer.at(), this.host.here) > 150) this.end('unseen');
      this.last = this.host.here;
    });
  }

  offers(k: AnyKind) {
    const L = this.live, m = this.mode();
    return !!L && L.kind === k && !L.started && (!L.pre || L.pre.awake) && !!m && (m === 'car') === L.driving && this.roaming() && dist(this.host.here, L.offer.at()) < (L.offer.close ?? (L.driving ? 30 : 60));
  }

  private mode(): Mode | null {
    const { host } = this, P = host.ctx.services.player, car = host.car;
    if (car) return isBike(car.kind) ? 'bike' : isCar(car.kind) ? 'car' : null;
    return P.mode === 'foot' ? 'foot' : null;
  }

  private roaming() {
    const { host } = this, { ctx } = host, S = ctx.services;
    return !host.active && !host.indoors && ctx.state.health > 0 && !S.player.dead && !S.homes?.busy && !((S.police?.level ?? 0) > 0) && !S.transit?.riding && !!this.mode();
  }

  private lightAhead(car: Vehicle): number | undefined {
    const w = this.host.ctx.services.world, here = this.host.here;
    if (!w) return undefined;
    const h = this.host.sites.geo.nearestRoad(here[0], here[1], 12, isStreet);
    if (!h) return undefined;
    const F = fwd(car.yaw), along = h.dx * F[0] + h.dz * F[1];
    if (Math.abs(along) < 0.8) return undefined;
    for (const d of [0, 25, 45]) {
      const q = add(here, F, d), n = d ? this.host.sites.geo.nearestRoad(q[0], q[1], 8, isStreet) : h;
      if (!n) continue;
      const fwdOn = n.dx * F[0] + n.dz * F[1] > 0, node = fwdOn ? n.road.to : n.road.from;
      const end = n.road.points[fwdOn ? n.road.points.length - 1 : 0], far = (end[0] - here[0]) * F[0] + (end[1] - here[1]) * F[1];
      if (!node || far < -5 || far > 60) continue;
      const sig = w.signal(node, n.road);
      if (sig !== 'none') return far;
    }
    return undefined;
  }

  private env(rng: Rng, force = false): Env | null {
    const { host } = this, { ctx, sites } = host, S = ctx.services, mode = this.mode(), P = S.player;
    if (!mode) return null;
    const car = host.car, wx = S.env?.weather;
    const markers = host.activities.filter((a) => !a.themed && dist(a.at, host.here) < 400).map((a) => a.at);
    const stops = (ctx.data.transit?.stops ?? []).filter((s) => dist(s.at, host.here) < 400).map((s) => s.at);
    return {
      sites, pc: this.pc, at: host.here, yaw: car ? car.yaw : P.cameraYaw, speed: car ? Math.abs(car.speed) : Math.hypot(P.velocity.x, P.velocity.z),
      mode, big: this.big, rng, stopped: this.stopped, light: car ? this.lightAhead(car) : undefined, force,
      hour: host.hour, wet: wx === 'rain' || wx === 'storm' || wx === 'snow', ride: car?.kind,
      taken: (p, r) => !!S.vehicles?.near(p[0], p[1], r).some((v) => v !== car)
        || (r < 3 && (markers.some((m) => dist(m, p) < 10) || stops.some((m) => dist(m, p) < 8))),
      route: S.world && ((a, b, m) => { try { return S.world.route(a, b, m) ?? []; } catch { return []; } }),
    };
  }

  offer(id: string, force = false, e = this.env(this.rng, force)): boolean {
    const kind = KINDS.find((k) => k.id === id);
    if (!kind || !e || this.live) return false;
    let layout: unknown, laid: ReturnType<typeof layAhead> = null;
    try {
      if (kind.world && !force && !e.force) { laid = layAhead(kind, this.host, e, this.misses); layout = laid?.l; if (laid) e = laid.e; }
      else layout = kind.layout(e);
    } catch (err) { console.warn(`[encounters] ${id}`, err); return false; }
    if (!layout) return false;
    if (this.forced === 'manual' && !laid) this.clear();
    const st = stageFor(layout, e.rng) ?? new Stage(this.host), scene = enlist(st, kind, e.spot ?? e.at);
    let offer: Offer | null = null, pre: Prelude | null = null;
    try {
      offer = kind.stage(layout, st, e);
      if (offer && scene) { scene.at = [...offer.at()]; if (laid && !(pre = Prelude.hold(st, offer, laid, kind.world!.walkIn?.(e) || 2))) offer = null; }
    } catch (err) { console.warn(`[encounters] ${id}`, err); offer = null; }
    if (!offer) { if (!keepScene(st, 'lost', true)) st.clear(); return false; }
    const b = badge(kind.color);
    b.visible = false;
    st.root.add(b);
    this.present(kind, offer, st, b, e.mode);
    this.live!.pre = pre;
    if (scene && !pre) this.live!.anchor?.();
    return true;
  }

  private present(kind: AnyKind, offer: Offer, st: Stage, b: THREE.Sprite, mode: Mode) {
    const { host } = this, { ctx } = host, L: Live = { kind, offer, st, age: 0, seen: -1, offs: [], badge: b, started: false, driving: mode === 'car' };
    this.live = L;
    if (!st.world && !resumed(st)) { dissolveStage(st); dissolveRides(st); }
    const a = host.activities.find((q) => q.id === activityId(kind));

    const own = !!a && host.completions(a.id) > 0;
    const pin = () => L.offs.push(host.hud.addMarker({ id: 'encounters:offer', at: () => offer.at(), kind: 'street_encounter', label: kind.name, color: kind.color, icon: '!' }));
    let owed = own && !!st.world;
    L.anchor = () => { if (a) { const p = offer.at(); a.at = own ? [p[0] + 8, p[1] + 8] : [p[0], p[1]]; } if (owed) { owed = false; pin(); } };
    if (!st.world) L.anchor();
    if (own && !st.world) pin();
    const driving = mode === 'car';
    const near = () => {
      const m = this.mode();
      if (!m || (m === 'car') !== driving || host.active) return false;
      if (host.car && Math.abs(host.car.speed) > (driving ? 8 : 12)) return false;
      if (offer.within) return offer.within();
      const q = offer.at();
      return dist(host.here, q) < offer.radius && (driving || (ctx.interactions.reachesSpot?.(ctx.services.player.position, q[0], q[1], offer.radius, offer) ?? true));
    };
    L.offs.push(ctx.interactions.add(optional({ label: offer.label, at: null, priority: driving || offer.within ? 3 : 1, enabled: () => this.live === L && !L.started && L.seen >= 0 && near(), run: () => host.start(activityId(kind)) }, offer.at)));
    if (a) L.offs.push(() => { a.at = host.sites.spawn; });
    openScene(st, kind.id, offer, a);
    return true;
  }

  private drop(L: Live) { for (const f of L.offs.splice(0)) f(); L.badge.removeFromParent(); }

  clear() { for (const f of this.fading.splice(0)) f.st.clear(); }

  private end(how: Outcome, linger = 0, abrupt = false, called = false) {
    const L = this.live;
    if (!L) return;
    this.live = null;
    this.drop(L);
    this.pacer.done(L.kind.id, how);
    if (!L.driving) headStart(this.pacer, how);
    if (this.forced === 'manual') this.pacer.wait = Infinity;
    else if (KINDS.some((k) => k.id === this.forced)) { this.pacer.wait = 10; this.pacer.need = 0; }
    this.lightCool = 240;
    const { ctx } = this.host;
    if (keepScene(L.st, how, abrupt)) return;
    if (L.st.world) {
      try { L.st.world.settle(how === 'won'); } catch (err) { console.warn('[encounters]', err); }
      called = !abrupt;
    }
    if (abrupt || (linger <= 0 && (how !== 'lost' || !L.started || ctx.state.health <= 0 || ctx.services.player.dead))) {
      const out = called ? bowOut(L.st, this.rng, L.kind === stranded) : null;
      if (out) this.fading.push(out); else L.st.clear();
      return;
    }
    try {
      this.fading.push(new Exeunt(L.st, this.rng, linger, L.kind === stranded && how !== 'won'));
    } catch (err) { console.warn('[encounters]', err); L.st.clear(); }
    if (this.fading.length > (L.st.world ? 8 : 4)) this.fading.shift()!.st.clear();
  }

  plan(k: AnyKind): Plan | null {
    const L = this.live;
    if (!L || L.kind !== k || L.started) return null;
    const plan = L.offer.plan(), sc = plan.script ?? {};
    let from: XZ | null = null, cheated = false;
    plan.script = {
      ...sc, retry: false, fastTravel: false,
      ...(L.st.world ? { stage: (w, h, ahead, p) => { L.pre?.wake(); L.st.world!.begin(); sc.stage?.(w, h, ahead, p); } } : {}),
      begin: (s: Session) => {
        if (this.live !== L) { s.fail('The moment has passed'); return; }
        L.started = true;
        this.drop(L);
        from = s.here; beginScene(L.st, s);
        L.pre?.wake(); L.st.world?.begin();
        s.cleanup(() => { if (this.live === L) this.end('lost'); });
        s.on('player:teleport', (p) => { if (from && dist(from, [p.x, p.z]) > 80) cheated = true; });
        s.award = null;
        sc.begin?.(s);
        s.data.offer = L.offer;
      },
      tick: (s, dt) => {
        if (cheated) { s.fail('You took a shortcut'); return; }
        from = s.here;
        sc.tick?.(s, dt);
      },
      end: (s, ok) => {
        sc.end?.(s, ok);
        if (ok) s.hush();
        if (this.live !== L) return;
        if (!ok && L.offer.bye && this.host.ctx.state.health > 0) this.host.say(...L.offer.bye);
        this.end(ok ? 'won' : 'lost', ok ? L.offer.after?.() ?? 0 : 0);
      },
    };
    return plan;
  }

  update(dt: number) {
    const { host } = this, here = host.here;
    if (this.fading.length) this.fading = this.fading.filter((f) => {
      try { return f.update(dt); } catch (err) { console.warn('[encounters]', err); f.st.clear(); return false; }
    });
    const L = this.live;
    if (L) {
      if (L.started && host.active?.id !== activityId(L.kind)) { this.end('lost'); return; }
      try { L.st.update(dt); if (!L.started) this.tend(L, dt, here); } catch (err) {
        console.warn(`[encounters] ${L.kind.id}`, err);
        if (L.started) { this.end('lost', 0, true); host.ctx.services.activities.abandon(); }
        this.end('lost', 0, true);
      }
      this.last = here;
      return;
    }
    if ((this.scan += dt) < 0.25) return;
    const span = this.scan;
    this.scan = 0;
    const moved = dist(here, this.last);
    this.last = here;
    if (host.active) { this.pacer.breathe(); return; }
    if (!this.roaming()) { this.stopped = 0; return; }
    const car = host.car;
    this.stopped = car && Math.abs(car.speed) < 1.5 ? this.stopped + span : 0;
    if (this.forced === 'manual') return;
    this.lightCool -= span;
    const due = this.pacer.tick(span, moved);
    prepare(host, this.pacer, KINDS, () => this.env(this.rng), span, KINDS.some((k) => k.id === this.forced) ? this.forced : '');
    const atLight = !due && !!car && this.lightCool <= 0 && this.stopped > 0.6 && this.pacer.ignored < 2 && !this.forced && this.lightAhead(car) !== undefined;
    if (!due && !atLight) return;
    if (host.ctx.input.blocked || (car && Math.abs(car.speed) > 35)) return;
    const e = this.env(this.rng);
    if (!e) return;
    if (atLight) { this.lightCool = 20; this.offer(duel.id, false, e); return; }
    const order = KINDS.some((k) => k.id === this.forced) ? [this.forced]
      : this.pacer.order(KINDS.map((k) => ({ id: k.id, weight: k.weight(e), played: host.completions(activityId(k)) })));
    const set = prepared(host, e);
    if (set === 'wait') { this.pacer.wait = 1; return; }
    if (set && this.offer(set, false, e)) { this.misses = 0; return; }
    const tries = order.filter((id) => this.forced || id !== this.pacer.recent[0] || this.misses > 4).slice(0, 3);
    for (const id of tries) if (this.offer(id, false, e)) { this.misses = 0; return; }
    this.misses++;
    this.pacer.miss();
    if (e.mode !== 'car') lookAgain(this.pacer);
  }

  private tend(L: Live, dt: number, here: XZ) {
    const { host } = this, o = L.offer;
    L.age += dt;
    if (!this.roaming()) { this.end('unseen', 0, false, true); return; }
    if (L.pre && !L.pre.awake) {
      if (o.over?.()) { this.leave(L); return; }
      const now = L.pre.tend(dt, here);
      if (now === 'gone') this.end('unseen', 0, false, true);
      if (now !== 'wake') return;
      L.age = 0; L.anchor?.();
    }
    o.tick?.(dt);
    const at = o.at(), d = dist(here, at), fast = !!host.car && isCar(host.car.kind);
    if (o.over?.()) { this.leave(L); return; }
    if (L.seen < 0) {
      const cam = host.ctx.services.player.cameraYaw, F = fwd(cam), facing = d < 1 || ((at[0] - here[0]) * F[0] + (at[1] - here[1]) * F[1]) / d > 0.75;
      if (d < o.notice || (facing && d < o.notice * 1.3 && L.age > 1)) {
        L.seen = 0;
        host.say(o.call[0], o.call[1]);
        host.ctx.services.audio?.play('notify', { volume: 0.5 });
        L.anchor?.();
      } else if (L.age > 30 || d > (fast ? 260 : 110)) this.end('unseen', 0, false, true);
    } else {
      L.seen += dt;
      const close = d < o.radius;
      if ((L.seen > o.life && !(close && L.seen < o.life + 10)) || d > (fast ? 200 : Math.max(80, o.notice * 1.3 + 20))) { this.leave(L); return; }
    }
    const b = L.badge, cam = host.ctx.camera.position, dc = Math.hypot(cam.x - at[0], cam.z - at[1]);
    b.visible = L.seen >= 0 || dc < 140;
    if (b.visible) {
      const h = clamp(dc * 0.035, 0.6, 4), k = h * (1 - (1 - clamp(L.age / 0.6, 0.05, 1)) ** 2), g = host.ground(at, (o.lift ?? 2.45) + h / 2 + Math.sin(L.age * 3) * 0.08);
      b.position.set(g.x, g.y, g.z); b.scale.set(k, k, 1);
    }
  }

  private leave(L: Live) {
    const how = L.seen < 0 ? 'unseen' : 'ignored';
    this.drop(L);
    this.end(how, L.offer.leave?.() ?? (how === 'ignored' ? 12 : 0), false, true);
  }
}

let mgr: Encounters | null = null;
let world: { pc: PlannerCtx; big: boolean } | null = null;

export default definePack({
  kinds: Object.fromEntries(KINDS.map((k) => [k.kind, { color: k.color, icon: k.icon }])),
  build(w) {
    world = { pc: w.pc, big: w.big };
    mgr = null;
    if (w.ctx && !enabled(w.ctx.config)) return [];
    return KINDS.map((k): PackActivity => ({
      id: activityId(k), kind: k.kind, name: k.name, description: k.description, at: w.sites.spawn, reward: k.reward, start: 'anywhere', suggest: false,
      available: () => !!mgr?.offers(k),
      plan: (from, n) => (n < 0 ? { ...draft(k.reward, [k.description, from]), ...(k === lift || k === search ? { time: 60 } : {}) } : mgr?.plan(k) ?? null),
    }));
  },
  setup(host) {
    if (!world || !enabled(host.ctx.config) || !host.ctx.services.player) return;
    mgr = new Encounters(host, world.pc, world.big);
    (window as unknown as { encounters?: Encounters }).encounters = mgr;
  },
  update(dt) { mgr?.update(dt); },
});
