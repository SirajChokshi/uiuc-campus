import { named } from '../../keys-story/words.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { CharactersService } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, Path } from '../../graph.ts';
import type { Lore } from '../../lore.ts';
import type { PackActivity, Session, StepScript } from '../../packs.ts';
import { kit, type Step } from '../../plan.ts';
import { clock } from '../../store.ts';
import { stageErrand, type VeoHandoff } from '../../njobs/veohandoff.ts';
import { questWorld } from '../../play-world/index.ts';
import { calmCourse, mountBike } from '../../play-world/veo/cross.ts';
import { borrow, shelve } from '../../play-world/veo/keep.ts';
import { castLook, part, type Look } from '../jobs/people.ts';
import { errandFor, wobbleFor } from './banter.ts';
import { cue } from './feedback.ts';
import type { Hub, Network } from './hubs.ts';
import type { Rides } from './rides.ts';
import { ease, over, passable, toPath, type Steer } from './route.ts';
import { away, grade, segDist, Streak } from './rules.ts';

export const CROSS = 'veo-cross', SHIFT = 'veo-shift';
export const ROBIN = part({ name: 'Robin', id: 'veo:Robin', gender: 'female', likes: ['cycling', 'cap', 'sporty'], shirt: '#12a89a' }, 'bike share lead');
const LEAD = ROBIN.name;
export const robinLook = (C?: CharactersService): Look => castLook(C, ROBIN, { seed: 6121, outfit: 'student', shirt: ROBIN.shirt, backpack: false });
const where = (v: Vehicle): XZ => [v.position.x, v.position.z];

interface Leg { to: Hub; goal: XZ; from: XZ; route: Path; k: number }
interface Nav { title: string; side: string; note: string }

function way(net: Network, a: XZ, b: XZ, live?: Session) {
  const d = dist(a, b);
  let mid = over(net.sites, a, b);
  const len = mid.reduce((t, q, i) => t + (i ? dist(mid[i - 1], q) : 0), 0);
  if (live && (!mid.length || len > d * 1.45 + 40 || dist(a, mid[0]) > 30 || dist(b, mid[mid.length - 1]) > 30)) {
    let w: XZ[] = [];
    try { w = live.ctx.services.world?.route(a, b, 'walk') ?? []; } catch {   }
    const wl = w.reduce((t, q, i) => t + (i ? dist(w[i - 1], q) : 0), 0);
    if (w.length > 1 && (!mid.length || passable(net.sites, [a, ...w, b]) || !passable(net.sites, [a, ...mid, b])) && (!mid.length || wl < len + dist(a, mid[0]) + dist(b, mid[mid.length - 1]))) mid = w;
  }
  mid = [...mid];
  if (mid.length > 1 && segDist(a, mid[0], mid[1]) < 8) mid.shift();
  const n = mid.length;
  if (n > 1 && segDist(b, mid[n - 2], mid[n - 1]) < 8) mid.pop();
  return toPath(ease(net.sites, [a, ...mid, b]));
}

class Crew {
  v: Vehicle | null = null;
  route: Steer | null = null;
  nav: Nav = { title: '', side: '', note: '' };
  private goal: XZ | null = null;
  private out = 0;
  private again = 0;
  private mark?: () => void;
  private net: Network;
  private get: () => Rides | undefined;
  fixed?: Path;
  constructor(net: Network, get: () => Rides | undefined) { this.net = net; this.get = get; }
  off = false;
  get rides() { return this.get()!; }
  begin(s: Session) {
    this.v = this.route = null; this.out = 0; this.off = false; this.goal = null; this.mark = undefined;
    s.data.veo = this;
    if (!this.get()) { s.fail('No bikes available'); return false; }
    this.rides.job = () => (this.route && this.riding(s) ? Object.assign(this.route, this.nav) : null);
    s.cleanup(() => { this.rides.job = null; });
    return true;
  }
  give(s: Session, r: Path, k: number): Vehicle {
    if (!s.ctx.services.questWorld) return this.place(s, r, k, (at, yaw) => this.rides.lend(s, at, yaw));
    const at = r.sample(k).at;
    return borrow(s.ctx, this.rides, questWorld(s.ctx).take({ key: 'veo:shift:legs', area: { path: s.plan.steps.map((q) => q.at), r: 30 }, layout: '1' }), at, 0, { reach: 20, place: () => this.place(s, r, k, (q, yaw) => ({ at: q, yaw })) });
  }
  private place<T>(s: Session, r: Path, k: number, make: (at: XZ, yaw: number) => T): T {
    const vs = s.ctx.services.vehicles;
    for (let d = k; d < k + 30 && d < r.length - 20; d += 2) {
      const { at, dx, dz } = r.sample(d), yaw = kit.yawTo(at, r.sample(d + 6).at);
      if (this.net.sites.onRoadway(at)) continue;
      for (const o of [0.7, -0.7, 0]) {
        const q: XZ = [at[0] - dz * o, at[1] + dx * o];
        if (this.net.sites.blocked(q, 0.8) || vs.near(q[0], q[1], 3).length || dist(q, s.here) < 2.5) continue;
        const free = vs.findSpawnSpot?.('bike', q[0], q[1], { yaw, radius: 3, where: 'any' });
        if (vs.findSpawnSpot && (!free || dist([free.x, free.z], q) > 0.8)) continue;
        return make(q, yaw);
      }
    }
    const q = this.rides.stand(r.sample(k).at, kit.yawTo(r.sample(k).at, r.sample(k + 8).at));
    return make(q.at, q.yaw);
  }
  take(v: Vehicle) { this.v = v; this.out = 0; this.off = false; }

  aboard(s: Session, step: Step, goal: XZ, dt: number, grace: number) {
    const v = this.v;
    if (!v || !s.ctx.services.vehicles.all.includes(v)) { s.fail('The Veo is gone'); return false; }
    this.off = s.car !== v;
    if (!this.off) { this.out = 0; step.at = goal; return true; }
    if (!this.out) cue(s.ctx, 'warn');
    this.out += dt;
    step.at = where(v); step.progress = `Get back on the Veo · ${Math.max(0, Math.ceil(grace - this.out))}s`;
    if (this.out > grace) s.fail('You left the Veo behind');
    return false;
  }
  riding(s: Session) { return !!this.v && s.car === this.v; }

  aim(s: Session, goal: XZ, label: string) {
    this.goal = goal; this.again = 4;
    this.route = this.fixed ? { path: this.fixed, s: 0, ...this.nav } : { path: way(this.net, s.here, goal, s), s: 0, goal, ...this.nav };
    this.mark?.();
    this.mark = s.marker({ id: 'veo:goal', at: goal, kind: 'bike', icon: 'target', label });
    s.cleanupStep(() => { this.mark?.(); this.mark = undefined; this.route = null; });
  }
  follow(s: Session, dt: number) {
    const r = this.route;
    if (!r || !this.goal) return 0;
    const q = r.path.project(s.here, r.s - 30, r.s + 120);
    this.again -= dt;
    if (q.d < 40) r.s = q.s;
    if (q.d > 18 && this.again <= 0) {
      this.again = 4;
      const path = way(this.net, s.here, this.goal, s);
      this.route = { ...r, path, s: 0 };
    }
    return q.d > 40 ? dist(s.here, this.goal) : Math.max(0, this.route!.path.length - this.route!.s);
  }
  script(base: StepScript): StepScript {
    return { ...base, hide: () => !this.off, draw: (s, fx) => { if (this.v && !this.riding(s)) fx.cue(this.v.position.x, this.v.position.z, s.color, 'bike_race'); base.draw?.(s, fx); } };
  }
}

const free = (a: Hub, taken: readonly XZ[]) => taken.every((t) => dist(t, a.at) > 25);

export function shiftJob(net: Network, big: boolean, get: () => Rides | undefined, taken: readonly XZ[] = []): PackActivity | null {
  const pool = net.hubs.filter((h) => h.fit);
  const [lo, hi] = big ? [180, 320] : [80, 320];
  const apart = (b: Hub, used: Hub[]) => used.every((u) => u.name !== b.name && dist(u.at, b.at) > lo * 0.5);
  const band = (a: Hub, used: Hub[], reach = hi) => pool.filter((b) => apart(b, used) && net.sites.within(b.at) && dist(a.at, b.at) >= lo && dist(a.at, b.at) <= reach);
  const home = pool.find((h) => h.name.length < 24 && free(h, taken) && !net.sites.inVista(h.at) && band(h, [h]).length >= 2) ?? pool.find((h) => free(h, taken) && band(h, [h]).length) ?? pool.find((h) => band(h, [h]).length);
  if (!home) return null;
  const count = 2, pace = 8.5;

  return {
    id: SHIFT, kind: 'bike_share', name: 'Veo rebalancing shift', meet: true, at: net.sites.outsideVista(net.approach(home)), reward: kit.wage((count * (lo + hi) * 0.6) / pace + count * 10),
    description: `Help ${LEAD} even out the bikes around campus. Ride two Veos to the hubs that need them, starting at ${home.name}. Quick rounds earn gold.`,
    plan(_from, n, rng) {
      const legs: Leg[] = [], used = [home];
      let total = 0;
      const firsts = band(home, [home]), through = firsts.filter((f) => band(f, [home, f], hi * 1.2).length);
      for (let i = 0; i < count; i++) {
        const cur = used[used.length - 1];
        let opts = i ? band(cur, used) : through.length ? through : firsts;
        if (!opts.length) opts = band(cur, used, hi * 1.2);
        if (!opts.length) opts = kit.nearest(pool.filter((b) => !used.includes(b) && b.name !== cur.name && net.sites.within(b.at)), cur.at).slice(0, 2);
        if (!opts.length) break;
        const to = opts[Math.floor(rng() * opts.length)], goal = net.approach(to), start = net.approach(cur);
        const r = n < 0 ? toPath([start, goal]) : way(net, start, goal);
        const k = Math.min(i ? 26 : 10, r.length * 0.2);
        legs.push({ to, goal, from: r.sample(k).at, route: r, k }); used.push(to);
        total += r.length;
      }
      if (!legs.length) return null;
      const par = Math.round(total / pace + legs.length * 12), reward = kit.wage(par), each = Math.round((reward / legs.length) * 0.6);
      const c = new Crew(net, get);
      const look = robinLook(get()?.h.ctx.services.characters);
      const steps: Step[] = [], bikes: (Vehicle | undefined)[] = legs.map(() => undefined);
      const stock = (s: Session, i: number) => {
        const leg = legs[i];
        if (bikes[i] || !get()) return;
        bikes[i] = c.give(s, leg.route, leg.k);
      };
      legs.forEach((leg, i) => {
        const src = used[i], last = i === legs.length - 1;
        const mount: Step = {
          type: 'custom', at: leg.from, radius: 4,
          text: i ? 'Grab the stray Veo up ahead' : `Take a Veo from the ${src.name} hub`,
          intro: i === 0 && n < 1 ? [LEAD, `There are spare bikes here and ${leg.to.name} is short on them. Can you ride one over?`] : i === 1 && n < 1 ? [LEAD, 'Thanks! Someone left another one just up the path.'] : undefined,
          npc: i === 0 ? kit.greeter(net.sites, net.approach(src), leg.from, look) : undefined, quiet: i === 0,
          script: {
            enter(s) {
              c.v = null;
              if (!get()) return;
              if (s.car) s.ctx.services.vehicles.exit();
              stock(s, i);
              const b = bikes[i]!;
              mount.at = where(b);
              s.ctx.services.vehicles.setLocked?.(b, false);
              if (!i) s.ctx.services.player.focusCamera?.(s.ground(mount.at), { seconds: 1.2 });
            },
            tick(s) {
              const v = s.car, b = bikes[i];
              if (v && v === b) {
                c.take(v); cue(s.ctx, 'unlock');
                return true;
              }
              mount.progress = v ? 'Get off and take the marked Veo' : `${i + 1} of ${legs.length}`;
              if (b && dist(mount.at, where(b)) > 3) mount.at = where(b);
              return false;
            },
            draw(s, fx) { if (dist(s.here, mount.at) < 50) fx.cue(mount.at[0], mount.at[1], s.color, 'bike_race'); else fx.beacon(mount.at[0], mount.at[1], 2, s.color, 'bike_race'); },
          },
        };
        let held = 0, done = false;
        const finish = (s: Session) => {
          if (done || !c.v) return;
          done = true;
          shelve(s.ctx, c.rides, s, c.v); c.v = null;
          if (!last) { cue(s.ctx, 'parked'); (s.data.pops ??= []).push(leg.goal); }
          s.score = grade(s.elapsed, par);
          s.note = `${legs.length} Veos moved · ${clock(s.elapsed)}`;
        };
        const drop: Step = {
          type: 'custom', at: leg.goal, radius: 11, text: `Ride it to the hub at ${leg.to.name}`,
          pay: last ? undefined : each,
          script: c.script({
            enter(s) {
              held = 0; done = false; c.aim(s, leg.goal, `${leg.to.name} hub`);
              const off = s.prompt({ label: 'Park the Veo here', action: 'vehicle', at: null, enabled: () => c.riding(s) && dist(s.here, leg.goal) < 13, run: () => finish(s) });
              s.cleanupStep(off);
            },
            tick(s, dt) {
              if (done) return true;
              const gold = par - s.elapsed;
              c.nav = { title: 'Veo shift', side: `Bike ${i + 1} of ${legs.length}`, note: gold > 0 ? `Gold pace · ${clock(gold)} left` : 'Keep riding' };
              if (!c.aboard(s, drop, leg.goal, dt, 25)) return false;
              const left = c.follow(s, dt), d = dist(s.here, leg.goal), here = d < 11;
              if (!last && d < 320 && !bikes[i + 1]) { stock(s, i + 1); s.ctx.services.vehicles.setLocked?.(bikes[i + 1]!, true, { hidden: true }); }
              drop.progress = here ? 'Stop to park' : away(left);
              held = here && Math.abs(c.v!.speed) < 3 ? held + dt : 0;
              if (held > 0.4) finish(s);
              return done;
            },
            draw(s, fx) {
              if (c.riding(s) && !done) fx.beacon(leg.goal[0], leg.goal[1], 5, s.color, 'bike_race');
            },
          }),
        };
        steps.push(mount, drop);
      });
      return { reward: reward - each * (legs.length - 1), steps, finale: [LEAD, 'Every hub is stocked again. Thanks for the help!'],
        script: { police: false, traffic: 0.6, fastTravel: false, stage(_w, h) { const host = steps[0].npc; if (host) host.appearance = robinLook(h.ctx.services.characters); }, begin(s) { const host = steps[0].npc, C = s.ctx.services.characters; if (host) host.appearance = robinLook(C); bikes.fill(undefined); c.begin(s); },
          draw(s, fx) { for (const p of (s.data.pops ?? []) as XZ[]) { const g = s.ground(p); fx.burst(g.x, g.y, g.z, s.color); } s.data.pops = []; } } };
    },
  };
}

function clean(p: Path) {
  let a = 6, b = p.length - 6;
  const L = p.length;
  for (let s = 8; s < Math.min(60, L * 0.25); s += 4) if (kit.bendAt(p, s, 8) > 1.2) a = s + 8;
  for (let s = L - 8; s > L - Math.min(60, L * 0.25); s -= 4) if (kit.bendAt(p, s, 8) > 1.2) b = s - 8;
  while (a < L * 0.15 && kit.bendAt(p, a + 12, 12) > 0.3) a += 6;
  return b - a > 80 ? kit.trim(p, a, b) : null;
}

export function findCourse(net: Network, big: boolean, taken: readonly XZ[] = []): { from: Hub; to: Hub; path: Path; score: number } | null {
  return searchCourse(net, big, taken) ?? (taken.length ? searchCourse(net, big, []) : null);
}

function searchCourse(net: Network, big: boolean, taken: readonly XZ[]) {
  const pool = net.hubs.filter((h) => h.fit);
  const [lo, hi, ideal] = big ? [700, 1050, 1000] : [130, 700, 350];
  let best: { from: Hub; to: Hub; path: Path; score: number } | null = null;
  const known = (h: Hub) => net.sites.landmarks.some((l) => l.name === h.name);
  for (const from of pool.filter((h) => free(h, taken) && !net.sites.inVista(h.at)).slice(0, 4)) {
    const ends = pool.filter((h) => { const d = dist(from.at, h.at); return d >= lo && d <= hi && h.name !== from.name; })
      .map((h) => ({ h, k: Math.abs(dist(from.at, h.at) * 1.2 - ideal) / ideal - (known(h) ? 0.25 : 0) })).sort((a, b) => a.k - b.k).slice(0, 5);
    if (!ends.length) continue;
    const trees = new Map<string, (p: XZ) => XZ[]>();
    const way = (mode: 'bike' | 'car', p: XZ) => {
      let f = trees.get(mode);
      if (!f) {
        const g = net.sites.graph(mode), t = g.empty ? null : g.tree(g.nearest(from.at), hi * 2.5 + 100, undefined, 25);
        trees.set(mode, (f = (q) => (t ? t.pathTo(g.nearest(q)).map((i) => g.nodes[i].at) : [])));
      }
      return f(p);
    };
    for (const { h: to, k } of ends) {
      let pts = way('bike', to.at);
      if (!passable(net.sites, pts)) pts = way('car', to.at);
      let raw: Path | null = pts.length > 1 ? toPath(ease(net.sites, pts)) : null;
      if (big) raw = raw && kit.cutBacktracks(raw);
      const len = raw?.length ?? 0;
      if (!raw || len < ideal * 0.6 || (big && dist(raw.points[raw.points.length - 1].at, to.at) > 90)) continue;
      const path = clean(raw);
      if (!path) continue;
      let bends = 0;
      for (let s = 15; s < path.length - 15; s += 15) bends += kit.bendAt(path, s, 12);
      const score = k + (bends / (path.length / 100)) * 1.5 + (path.length / dist(from.at, to.at)) * 0.5 + dist(from.at, net.sites.spawn) / 3000;
      if (!best || score < best.score) best = { from, to, path, score };
    }
    if (best && big) break;
  }
  return best;
}

export function crossJob(net: Network, big: boolean, get: () => Rides | undefined, taken: readonly XZ[] = [], lore?: Lore): PackActivity | null {
  const found = findCourse(net, big, taken);
  if (!found) return null;
  const { from, to, path } = found;
  const p0 = path.sample(0), yaw = kit.yawTo(p0.at, path.sample(10).at);
  const pace = kit.paceProfile(path, 9.5, 5.5), clockAt = [0];
  for (const v of pace) clockAt.push(clockAt[clockAt.length - 1] + 5 / v);
  const par = Math.round(clockAt[clockAt.length - 1]);
  const lead = (s: number, t: number) => clockAt[Math.min(clockAt.length - 1, Math.floor(s / 5))] - t;
  const reward = kit.wage(par);
  const o = p0.width / 2 + 2, beside = (k: number): XZ => [p0.at[0] - p0.dz * k, p0.at[1] + p0.dx * k];
  const side = [o, -o, o + 6, -o - 6, o + 12, -o - 12].map(beside).find((q, i) => taken.every((t) => dist(t, q) > 12) && (!i || !net.sites.blocked(q, 1))) ?? beside(o);
  return {
    id: CROSS, kind: 'bike_time_trial', name: 'Cross-campus Veo ride', meet: true, at: side, reward,
    description: `${LEAD} forgot something vital. Again. Rush it ${away(path.length)} from ${from.name} to ${to.name} on a Veo. Chain clean gates for a bonus.`,
    plan(_from, n) {
      const c = new Crew(net, get), gates = kit.raceSteps(path, false);
      c.fixed = path; c.nav = { title: 'Veo time trial', side: `Gold ${clock(par)}`, note: 'Keep going' };
      if (lore) gates[gates.length - 1].lore = [lore.id];
      const why = errandFor(n), streak = new Streak(gates.length), title = c.nav.title, last: [string, string] = [LEAD, why.late];
      let before: XZ = p0.at, flash = 0, fretted = false, staged: VeoHandoff | undefined;
      const tell = (text: string) => { c.nav.title = text; flash = 3; };
      const lose = () => { if (streak.drop()) tell('Streak lost'); };
      const steps = gates.map((g, i): Step => {
        const next = gates[i + 1], turn = next ? wrapAngle(kit.yawTo(g.at, path.sample(g.s! + 45).at) - g.yaw!) : 0, tag = `${i}/${gates.length}`;
        const st: Step = {
          type: 'custom', at: g.at, radius: g.radius, text: next ? `Ride across campus to ${to.name}` : `Finish at ${to.name}`, progress: tag, refill: true, lore: g.lore, done: next ? undefined : last,
          script: c.script({
            enter(s) {
              before = s.here;
              c.aim(s, g.at, next ? 'Checkpoint' : to.name);
              c.route!.s = s.data.s ?? 0;
            },
            tick(s, dt) {
              const was = before; before = s.here;
              if (!c.aboard(s, st, g.at, dt, 15)) { lose(); return false; }
              if (flash > 0 && (flash -= dt) <= 0) c.nav.title = title;
              const r = c.route!, q = path.project(s.here, r.s - 40, g.s! + 40);
              if (q.d < 30) r.s = q.s;
              s.data.s = r.s;
              if (segDist(g.at, was, s.here) < g.radius + 1 || (r.s > g.s! + 12 && q.d < 12)) {
                s.data.s = Math.max(r.s, g.s! - 10);
                const won = streak.pass();
                s.bonus += won;
                if (next) {
                  cue(s.ctx, 'gate', 1 + (0.25 * i) / gates.length); s.data.pop = g.at;
                  if (won) { tell(`Clean ×${streak.count} · +$${won}`); cue(s.ctx, 'streak'); }
                  if (gates.length > 4 && i === Math.floor(gates.length / 2)) s.say(LEAD, why.midway);
                }
                s.score = grade(s.elapsed, par);
                if (!next && s.score >= 0.8) last[1] = why.fast;
                return true;
              }
              st.progress = `${tag} gates`;
              const ahead = Math.round(lead(r.s, s.elapsed));
              c.nav.side = r.s < 40 ? `Gold ${clock(par)}` : ahead >= 0 ? `${ahead}s ahead` : `${-ahead}s behind`;
              c.nav.note = r.s < 40 ? 'Boost on the straights' : ahead >= 0 ? 'On gold pace' : ahead > -par * 0.4 ? 'On silver pace' : 'Keep riding to the finish';
              return false;
            },
            draw(s, fx) {
              if (!c.riding(s)) return;
              if (next) fx.gate(next.at[0], next.at[1], next.yaw!, next.width!, s.color, 'after', 0);
              fx.gate(g.at[0], g.at[1], g.yaw!, g.width!, s.color, next ? 'next' : 'finish', turn);
            },
          }),
        };
        return st;
      });
      return { reward, bonus: kit.five(reward * 0.4), time: Math.ceil(par * 1.6 + 15), steps,
        script: {
          police: false, traffic: 0.15, crowd: 0.3, countdown: 3, timeout: 'Out of time', fastTravel: false,
          stage(_w, h) { calmCourse(h, [path]); },
          end(s, won) { const kept = won && !!c.v && s.car === c.v; if (kept) c.rides.release(c.v!); staged?.finish(kept); },
          draw(s, fx) { const p: XZ | undefined = s.data.pop; if (p) { s.data.pop = undefined; const q = s.ground(p); fx.burst(q.x, q.y, q.z, s.color); } },
          begin(s) {
            if (!c.begin(s)) return;
            const vs = s.ctx.services.vehicles;
            if (s.ctx.services.player.vehicle) vs.exit();
            const at = [0, 5, 10, 15].map((k) => path.sample(k).at).find((q) => !vs.near(q[0], q[1], 1.5).length) ?? p0.at;
            const v = s.ctx.services.questWorld ? mountBike(s.ctx, c.rides, path) : c.rides.lend(s, at, yaw);
            if (s.ctx.services.questWorld) calmCourse(s, [path]);
            c.take(v);
            if (!vs.enter(v)) { s.fail('Couldn’t get on the Veo'); return; }
            const fin = gates[gates.length - 1];
            staged = stageErrand(s, v, why.item, fin.at, fin.yaw ?? yaw);
            s.on('vehicle:crash', (e) => { if (e.vehicle === v && e.other && e.force > 3 && s.elapsed > 1) lose(); });
            s.on('vehicle:fall', (e) => {
              if (e.vehicle !== v) return;
              if (!e.up) lose();
              else if (!fretted) { fretted = true; s.say(LEAD, wobbleFor(n)); }
            });
            if (!s.retried) s.say(LEAD, `${why.start} Gold in ${clock(par)}. ${named(s.ctx.input, 'sprint', s.ctx.input.usingPad ? 'B' : 'Shift', 'drive')} boosts.`);
          },
        } };
    },
  };
}
