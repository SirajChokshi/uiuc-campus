import { breakdownAllowed, wayAllowed } from '../../peaceful-encounters/stranded.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { GROUP } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { seatHitcher, settleHitcher, stillClimbing } from '../../entry-cast/lift.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import { Surroundings } from '../../nplay/sidestep.ts';
import { driverIn } from '../../nfollow/owndoor.ts';
import { joinEncounter, partEncounter } from '../../companions/encounters.ts';
import { fresh, Mouth } from '../../packs/encounters/banter.ts';
import { aim, arrows, buzz, grade, handoff, isCar, leash, look, onFoot, one, sayNow, stayAboard, step, type Env, type Offer } from '../../packs/encounters/common.ts';
import { perform } from '../../packs/encounters/extras.ts';
import { GaugeView, Needle } from '../../packs/encounters/gauge.ts';
import { add, beside, clamp, footRoute, fwd, line, reachable } from '../../packs/encounters/layout.ts';
import { leftBehind, lostThing, spilled, toolbox, trafficCone, triangle } from '../../packs/encounters/props.ts';
import { local, xz, type Person, type Stage } from '../../packs/encounters/stage.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { footway, inStreet } from '../../play-speed/roadside.ts';
import { beginScene, openScene, reeling } from '../../play-real/sweep/encounters.ts';
import { dissolveStage } from '../../popin/misc.ts';
import { dissolveRides } from '../../popin/spawns-encounter.ts';
import { claim, keepScene } from '../../play-world/stranded/keep.ts';
import { SHOVED, wayHome } from '../../play-fix/road/fixes.ts';
import { openSpots, paceNote, paceWith } from '../../play-fix/stranded/company.ts';
import { ChoiceCard } from './card.ts';
import { fill, type Job, type Prop, type Way, type Where } from './cases.ts';
import { away, DWELL, parFor, payFor, played, say, scoreFor, setOff, SETTLE, tipFor, type Breakdown, type Spot } from './plan.ts';
import { BUMPS, bumpStrain, bumpWord, GRUDGING, HURRY, RELIEF, SLIP_POSE, slipLine, slipStrain, Strain, temper } from './react.ts';
import { castGender, castLook, keptFits, seatDriver, settleLook } from '../persona.ts';

const TINTS = ['#ffb84d', '#5cc8ff'];
const propOf = (p: Prop): THREE.Object3D => (p === 'toolbox' ? toolbox() : p === 'bottle' ? spilled('bottle') : p === 'keys' ? lostThing('keys') : leftBehind(p));
const rear = (v: Vehicle): XZ | undefined => { const s = v.cabin?.pick('fare'), d = s && v.cabin!.doorAt(s); return d ? [d.x, d.z] : undefined; };

export function needleFor(job: Job, rng: () => number) {
  const n = new Needle(job.tasks.length, rng);
  if (job.hard) {
    n.speed = 1.05;
    let row = 0;
    const narrow = () => { const m = (n.lo + n.hi) / 2, h = (n.hi - n.lo) * 0.5 * Math.min(1, 0.8 + row * 0.07); n.lo = m - h; n.hi = m + h; };
    narrow();
    const press = n.press.bind(n);
    n.press = () => { const r = press(); if (r) { row = r === 'miss' ? row + 1 : 0; if (!n.done) narrow(); } return r; };
  }
  const press = n.press;
  n.press = () => { const r = press.call(n); if (r) n.rest = 0.9; return r; };
  return n;
}

function slot(at: XZ) {
  let inner: Step | null = null;
  const sync = () => { if (inner) { out.text = inner.text; out.at = inner.at; out.progress = inner.progress; } };
  const out: Step = step('Help the driver', at, 3, {
    enter(s) { inner?.script?.enter?.(s); sync(); },
    tick(s, dt) { const r = inner ? inner.script?.tick?.(s, dt) : true; sync(); return r; },
    draw(s, fx) { inner?.script?.draw?.(s, fx); },
    hide: () => !!inner?.script?.hide?.(),
    exit(s) { inner?.script?.exit?.(s); },
  });
  return { out, set(st: Step) { inner = st; out.radius = st.radius; out.yaw = st.yaw; sync(); } };
}

export function stageBreakdown(b: Breakdown, shell: Stage, e: Env): Offer | null {
  const { k, c, who, pal } = b, drive = !!c.drive, rng = e.rng;
  if (!breakdownAllowed(c)) return null;
  const sc = keepScene(shell, b, `${c.id}:${who}`, () => 25), st = sc.st, m = sc.memo;
  const car = (sc.car ??= st.car(b.kind, k.park, k.yaw, { kinematic: false }));
  if (!car) { sc.drop(); return null; }
  car.indicator = 'hazard';
  const L = car.size.z / 2, W = car.size.x / 2;
  const home = local(car, W + 1.1, L - 1.6), stand = e.sites.blocked(home, 0.3) ? k.walk : home;
  const C = st.ctx.services.characters, driverAsk = { role: 'driver', name: who, gender: b.genders?.[0] ?? castGender({ role: 'driver', name: who, seed: who }) };
  if (sc.driver && !keptFits(m.driverLook, castLook({}, driverAsk), C)) { st.drop(sc.driver); sc.driver = null; }
  if (!sc.driver) {
    let dressed = castLook(look(rng, c.id === 'nervous' ? 'student' : one(['casual', 'student'] as const, rng), { backpack: false }), driverAsk, C);
    if (drive) dressed = settleLook(C, dressed, { unpacked: true });
    seatDriver(C, car, dressed);
    m.driverLook = dressed;
    sc.driver = st.person(who, stand, k.yaw, dressed, c.pose, drive);
    if (!sc.signs.length) sc.signs = [st.prop(triangle(), local(car, 0, -L - 7), k.yaw), st.prop(trafficCone(), local(car, -0.5, -L - 2.5), 0)];
  }
  const driver = sc.driver;
  const hood = st.host.ground(local(car, 0, L - 0.6), Math.min(1.2, car.size.y * 0.7));
  const steam: ReturnType<Stage['emit']> = (m.steam ??= c.steam ? st.emit('steam', hood, { rate: 4, scale: 0.35, radius: 0.2 }) : null);
  if (steam) steam.strength = 1;

  let friend = (m.friend ?? null) as Person | null;
  const had: (THREE.Object3D | null)[] = m.items ?? [];
  const items: (THREE.Object3D | null)[] = (m.items = c.ways.map((w, i) => {
    const s = b.spots[i];
    if (!s) return null;
    if (w.how === 'summon' || (w.how === 'fetch' && w.friend)) {
      const palAsk = { role: 'friend', name: pal, gender: b.genders?.[1] ?? castGender({ role: 'friend', name: pal, seed: pal }) };
      if (m.friend && !keptFits(m.friendLook, castLook({}, palAsk), C)) { st.drop(m.friend); m.friend = null; }
      if (!m.friend) m.friendLook = castLook(look(rng, 'casual', { backpack: false }), palAsk, C);
      friend = m.friend ??= st.person(pal, s.at, kit.yawTo(s.at, k.walk), m.friendLook, 'phone');
      m.friendAt = s.at;
      return null;
    }
    if (had[i]?.parent && had[i]!.scale.x === 1) return had[i];
    if (w.how === 'fetch') return st.prop(propOf(w.prop), s.at, rng() * 6);
    if (w.how === 'haul') return st.prop(toolbox(), s.at, rng() * 6);
    return null;
  }));
  const pal2 = () => friend!;
  const walk = (a: XZ, z: XZ) => footway(e.sites, footRoute(e.sites, a, z, e.route && ((m, n) => e.route!(m, n, 'walk'))));
  const regroup = () => {
    for (const [p, at] of [[driver, stand], [friend, m.friendAt as XZ]] as [Person | null, XZ][]) {
      if (!p || !at) continue;
      p.stop().play(p === driver ? c.pose : 'phone'); p.face = null;
      if (dist(p.pos, at) > 3) p.follow(walk(p.pos, at), 2);
    }
  };

  const crowded = (p: XZ) => !!st.ctx.services.vehicles?.near(p[0], p[1], 4).some((v) => v !== car && dist(xz(v), p) < v.size.x / 2 + 1.2);
  const nearest = (pts: XZ[]) => openSpots(pts, crowded).reduce((m, n) => (dist(m, st.host.here) <= dist(n, st.host.here) ? m : n));
  const spotAt = (w: Where): XZ => {
    switch (w) {
      case 'hood': return nearest([local(car, W + 0.8, L - 0.4), local(car, 0, L + 0.8), local(car, -W - 0.8, L - 0.4)]);
      case 'wheel': { const a = local(car, W + 0.9, -L + 1), z = local(car, -W - 0.9, -L + 1); return e.sites.blocked(a, 0.3) ? z : openSpots([a, z], crowded)[0]; }
      case 'trunk': return local(car, 0, -L - 0.9);
      case 'driver': return driver.pos;
      default: { const never: never = w; return never; }
    }
  };
  
  const gateFor = (p: XZ, yaw: number, taken?: XZ): XZ => {
    const S = st.ctx.services, me = st.host.here, feel = Surroundings.of(st.ctx), solid = GROUP.static | GROUP.prop;
    const shelters = [...(st.ctx.data.transit?.stops ?? []).map((t) => t.at), ...(S.transit?.stops?.() ?? []).map((t) => t.at)].filter((t) => dist(t, p) < 40);
    const roofed = (q: XZ) => !!st.ctx.physics?.raycast?.(st.host.ground(q, 6), { x: 0, y: -1, z: 0 }, 4.5, solid);
    const walkTo = (a: XZ, q: XZ) => { if (!feel) return true; feel.begin(st.host.ground(a).y); return feel.sweep(a, q) >= dist(a, q); };
    const clear = (q: XZ, roomy: boolean) => {
      if (dist(q, me) < 4 || e.sites.blocked(q, 1) || !reachable(e.sites, p, q) || (taken && dist(q, taken) < 5.5)) return false;
      if (S.vehicles?.near(q[0], q[1], 3.5).length || S.nature?.treesNear?.(q[0], q[1], 1.5).length) return false;
      if (S.world?.propsNear?.(q[0], q[1], roomy ? 4 : 2).some((o) => Math.hypot(o.x - q[0], o.z - q[1]) < (o.radius ?? 0.5) + 1.3)) return false;
      if (roomy && shelters.some((t) => dist(t, q) < 8)) return false;
      if (roofed(q)) return false;
      if (feel) { feel.begin(st.host.ground(q).y); if (feel.touches(q) || [0, 1.6, 3.2, 4.7].some((t) => feel.touches(add(q, fwd(t), 1.2)))) return false; }
      return walkTo(me, q) || walkTo(p, q);
    };
    for (const [strict, roomy] of [[true, true], [true, false], [false, false]]) for (let i = 0; i < 24; i++) for (const r of [7, 5.5, 9, 12]) {
      const q = add(p, fwd(yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.26), r);
      if ((!strict || !inStreet(e.sites, q)) && clear(q, roomy)) return q;
    }
    return beside(e, p, add(p, fwd(kit.yawTo(me, p)), 5));
  };

  let chosen = -1, outcome: Way | null = null;
  const leave = (climbed = false) => {
    car.indicator = null;
    st.sound('car_door', xz(car));
    if (!climbed) car.doors?.use('driver', { sound: false });
    const to = wayHome(e.sites.graph('legal'), xz(car), car.yaw, rng, e.sites.geo);
    st.after(1, () => {
      if (!st.alive(car)) return;
      void st.ctx.services.traffic?.driveTo(car, to[0], to[1], { speed: 10 });
    });
  };

  const offer: Offer & { breakdown: string } = {
    breakdown: c.id,
    at: () => driver.pos, label: `Help ${who} with the car`, radius: drive ? 16 : 6, notice: drive ? 110 : 60, life: 45, lift: 2.5,
    call: [who, fresh(c.call, rng)],
    bye: [who, c.bye],
    over: () => !st.alive(car) || dist(xz(car), k.park) > SHOVED,
    tick() { if (!driver.moving && dist(st.host.here, driver.pos) < (drive ? 110 : 60)) driver.play('wave').face = () => st.host.here; },
    after() {
      sc.fate = outcome?.fixed ? 'fixed' : 'left';
      driver.play('cheer');
      if (outcome?.fixed) {
        st.after(4, () => {
          if (driver.actor?.enter) { driver.face = null; driver.actor.enter(car, { seat: 'driver' }).then((ok) => { if (st.gone) return; if (ok) leave(true); else sc.sendOff(driver); }, () => sc.sendOff(driver)); return; }
          if (!driverIn(st, driver, car, leave)) driver.goTo(local(car, W + 0.5, 0), 1.6, () => { st.drop(driver); leave(); });
        });
        sc.sendOff(friend, 3);
      } else {
        st.hush(); m.steam = null;
        if (outcome?.how !== 'escort') sc.sendOff(driver, 3);
        else { st.after(3, () => driver.play('phone')); sc.sendOff(driver, 20); }
        sc.sendOff(friend, 3.5);
      }
      return 0.5;
    },
    plan(): Plan {
      played(c.id);
      const mouth = new Mouth(st.host, rng, 2.5), slots = [slot(k.park), slot(k.park)];
      const strain = new Strain();
      let began = 0, ride: Vehicle | null = null, aboard = false, roaming = false;
      const T = (t: string) => say(b, chosen, t);

      const settle = (s: Session) => {
        const w = c.ways[chosen], v = scoreFor(strain.total, s.elapsed - began, parFor(w, b.spots[chosen]));
        grade(s, v); buzz(s, 0.5, 300);
        s.bonus = tipFor(w.tip, v);
        if (v >= 0.8) s.note = w.fixed ? 'Nicely done' : 'Above and beyond';
        else if (s.bonus) s.note = 'Got there';
        else { s.note = 'Rough going'; if (GRUDGING[c.id]) plan.finale = [who, GRUDGING[c.id]]; }
        if (w.fixed) {
          st.sound(c.id === 'lockout' ? 'car_lock' : 'engine_start', xz(car));
          steam?.stop();
          m.steam = null; sc.tidy();
        }
      };

      const grab = (text: string, at: () => XZ, prop: THREE.Object3D | null, then?: (s: Session) => void) => {
        const g = step(T(text), at(), 2.5, {
          tick(s) {
            const p = at(); aim(g, p);
            if (dist(s.here, p) < (s.car ? 6 : 2.6)) { st.sound('pickup'); perform(s.ctx, 'pick_up', 1, kit.yawTo(s.here, p), true); st.take(prop); buzz(s); then?.(s); return true; }
          },
          draw: (s, fx) => { const p = at(); fx.beacon(p[0], p[1], 1.3, s.color, s.icon, false); },
        });
        return g;
      };

      const give = (text: string, p: Person, label: string, then?: (s: Session) => void, enter?: (s: Session) => void) =>
        handoff(T(text), p, T(label), { enter(s) { p.face = () => st.host.here; enter?.(s); }, gave: then });

      const work = (job: Job, last: boolean) => {
        const n = needleFor(job, rng), at = () => spotAt(job.at);
        let view: GaugeView | null = null, oops = 0;
        const reach = (s: Session) => onFoot(s) && dist(s.here, at()) < (job.at === 'driver' ? 3.5 : 2.6) && !(job.talk && reeling(driver));
        const g = step(T(job.text), at(), 2.5, {
          progress: `0/${n.need}`,
          enter(s) {
            if (s.elapsed - began > 1) sayNow(s, who, mouth.hold(T(job.say)));
            s.data.needle = n;
            view = new GaugeView(s.ctx.ui);
            s.cleanupStep(() => { view?.remove(); s.data.needle = undefined; });
            s.cleanupStep(s.prompt({ label: job.talk ? 'Stop the needle in the green to cue them' : 'Stop the needle in the green', at: null, enabled: () => reach(s) && !n.done, run: () => {
              const off = Math.max(n.lo - n.pos, n.pos - n.hi, 0), r = n.press();
              if (!r) return;
              const ok = r === 'hit';
              view?.flash(ok); buzz(s, ok ? 0.25 : 0.5, ok ? 80 : 180);
              perform(s.ctx, job.talk ? (ok ? 'nod' : 'shrug') : 'interact', 1.2, kit.yawTo(s.here, job.talk ? driver.pos : xz(car)));
              if (ok) {
                st.sound(job.hit, xz(car), 0.7, 1 + n.hits * 0.15); s.eco.cue('checkpoint', 0.5);
                const shaken = temper(strain.now) > 0;
                strain.ease();
                if (!n.done || !last) { driver.say(fresh(shaken ? RELIEF : c.nice, rng)); driver.gesture('nod'); }
                if (job.fx === 'splash') s.ctx.services.fx?.burst('splash', hood, { count: 8, scale: 0.4 });
              } else {
                const t = strain.add(slipStrain(off));
                st.sound(job.miss, xz(car), 0.5, 0.8); s.eco.cue('error', 0.5);
                if (job.fx) s.ctx.services.fx?.burst(job.fx, job.at === 'wheel' ? s.ground(local(car, W, -L + 1), 0.4) : hood, { count: 6 + t * 6, scale: 0.4 + t * 0.15 });
                if (oops++ % 2 === 0) { driver.say(slipLine(c.id, t, oops >> 1), t ? 'annoyed' : 'greet'); driver.gesture(SLIP_POSE[t]); }
              }
              g.progress = `${n.hits}/${n.need}`;
            } }));
            if (job.talk) driver.play('talk').face = () => st.host.here;
            else {
              if (!driver.actor) driver.goTo(beside(e, driver.pos, local(car, W + 2, job.at === 'wheel' ? 1.8 : L - 3)), 1.4);
              driver.play('talk').face = xz(car);
            }
          },
          tick(s, dt) {
            aim(g, at());
            n.tick(dt);
            g.progress = s.car && dist(s.here, at()) < 20 ? (drive ? 'Get out of your car' : 'Get off first') : `${n.hits}/${n.need}`;
            view?.show(reach(s) && !s.ctx.input.blocked ? n : null, job.tasks[Math.min(n.hits, n.need - 1)]);
            if (steam && last) steam.strength = 1 - n.hits / n.need;
            if (n.done && n.rest <= 0.05) { if (last) settle(s); return true; }
          },
          draw(s, fx) { const [x, z] = at(); if (!reach(s)) fx.cue(x, z, s.color, s.icon); },
        });
        return g;
      };

      const together = (text: string, p: Person, to: XZ, chat: string[], lead: boolean) => {
        let way: Path = line([p.pos, to]), said = 0, nag = 0, t = 0, nags = 0, still = 0, mark = 0;
        const g = step(T(text), to, 4, {
          enter(s) {
            way = walk(p.pos, to); p.play('idle'); p.face = null;
            joinEncounter(p, () => s.live, p === driver ? 'stranded driver' : 'driver’s friend'); s.cleanupStep(() => partEncounter(p));
            p.follow(way, 4.5);
            s.data.route = way; s.cleanupStep(() => { s.data.route = undefined; });
          },
          tick(s, dt) {
            t += dt;
            const gap = dist(s.here, p.pos), left = way.length - p.s;
            if (!p.moving && !reeling(p) && left > 1.5) p.follow(way, 4.5, way.project(p.pos).s);
            const mine = way.project(s.here).s, ahead = mine - p.s, pace = paceWith(lead, gap, ahead), there = dist(p.pos, to) < 3.5;
            p.cruise = pace.speed;
            const waiting = pace.wait && !there;
            if (waiting || there || reeling(p) || p.s > mark + 1) { mark = p.s; still = 0; } else still += dt;
            if (waiting) {
              const mood = strain.add(dt * 0.15);
              if ((nag -= dt) <= 0) { nag = 6; const l = HURRY[mood]; p.say(l[nags++ % l.length], mood ? 'annoyed' : 'greet'); }
            } else { nag = Math.min(nag, 1); strain.ease(dt * 0.1); }
            if (!waiting && said < chat.length && t > 3 + said * 6 && mouth.chat(p.name, chat[said])) said++;
            g.progress = paceNote(p.name, pace, gap, there);
            aim(g, lead || waiting ? p.pos : to);
            if ((dist(p.pos, to) < 3.5 && gap < 14) || (still > 8 && (gap < 14 || dist(s.here, to) < 8))) { p.stop().play('idle').face = () => st.host.here; settle(s); return true; }
          },
          draw(s, fx) { fx.beacon(to[0], to[1], 2.5, s.color, s.icon); fx.cue(p.pos[0], p.pos[1], s.color, 'intro'); if (!lead) arrows(s, fx, way, way.length); },
        });
        return g;
      };

      const hunt = (text: string, sp: Spot) => {
        const at = sp.hidden!, panel: GaugePanel = { title: 'Listen for the fob', gauges: [{ name: 'Beeping', value: 0 }] };
        let ping = 0, t = 0, prop: THREE.Object3D | null = null;
        return step(T(text), sp.at, 12, {
          enter(s) { prop = m.fob = st.prop(lostThing('keys'), at, 0); s.data.hidden = at; s.gauges = panel; s.cleanupStep(() => { s.gauges = null; s.data.hidden = undefined; }); },
          tick(s, dt) {
            t += dt;
            const d = dist(s.here, at), v = clamp(1 - d / 45, 0, 1);
            panel.gauges[0].value = v; panel.aside = v > 0.8 ? 'Right here!' : v > 0.55 ? 'Loud' : v > 0.3 ? 'Getting louder' : 'Faint';
            if ((ping -= dt) <= 0) { ping = 1.6 - v * 1.2; st.sound('crosswalk', at, 0.3 + v * 0.7, 1 + v * 0.5); if (v > 0.6) buzz(s, v * 0.3, 60); }
            if (prop) prop.rotation.y += dt * 1.5;
            if (d < (s.car ? 5 : 2.4)) { st.sound('car_lock'); perform(s.ctx, 'pick_up', 1, kit.yawTo(s.here, at), true); st.take(prop); m.fob = null; s.eco.cue('collect', 0.5); buzz(s, 0.35, 140); return true; }
          },
          draw(s, fx) { if (dist(s.here, at) < 6 || t > 20) fx.cue(at[0], at[1], s.color, s.icon); else fx.beacon(sp.at[0], sp.at[1], 11, s.color, 'search', false); },
        });
      };

      const pullUp = (text: string, at: () => XZ, r: number, then?: (s: Session) => void, slow = 3, chat?: string) => {
        let hold = 0, told = !chat;
        const g = step(T(text), at(), r, {
          tick(s, dt) {
            const d = dist(s.here, at());
            if (!told && s.stepTime > 5 && d > 40) told = mouth.chat(`Text from ${who}`, chat!);
            hold = d < r && (!s.car || Math.abs(s.car.speed) < slow) ? hold + dt : 0;
            g.progress = d < r ? (slow > 3 ? 'Slow down' : 'Stop here') : '';
            if (hold > 0.3) { then?.(s); return true; }
          },
          draw: (s, fx) => { const [x, z] = at(); fx.beacon(x, z, 5, s.color, s.icon, false); },
        });
        return g;
      };

      const lift = (chat: string[], sp: Spot): Step[] => {
        let hold = 0, seated = false, stuck = false, said = 0, lastBump = -9;
        const guard = stayAboard(() => ride, `You left ${who} sitting in the car`), drop = sp.drop!;
        const board = step(`Wait for ${who}`, driver.pos, 18, {
          hide: () => true,
          enter(s) {
            ride = s.car; driver.play('idle');
            if (!ride) return;
            joinEncounter(driver, () => s.live, 'stranded driver');
            if (driver.rides) { driver.board(ride, false, (ok) => { seated = ok; stuck = !ok; }); return; }
            driver.follow(line([[driver.pos[0], driver.pos[1]], rear(ride) ?? local(ride, ride.size.x / 2 + 0.4, 0)]), 4);
          },
          tick(s, dt) {
            if (!ride || s.car !== ride) { s.fail(`You left ${who} at the curb`); return; }
            s.hold(ride); hold += dt;
            if (driver.rides ? seated || stuck || hold > 6 : !driver.moving || hold > 5) {
              if (driver.rides) { if (!seated) seatHitcher(st, driver, ride); } else { driver.stop(); driver.show(false); }
              aboard = true; hold = 0; st.sound('car_door', xz(ride));
              return true;
            }
          },
        });
        const go = step(`Drive ${who} to ${sp.name}`, drop, 11, {
          yaw: kit.yawTo(k.walk, drop),
          enter(s) {
            s.on('vehicle:crash', (ev) => {
              const hit = bumpStrain(ev.force);
              if (!aboard || (ev.vehicle !== ride && ev.other !== ride) || !hit || s.elapsed - lastBump < 4) return;
              lastBump = s.elapsed; mouth.cut(who, BUMPS[strain.add(hit)]);
            });
          },
          tick(s, dt) {
            guard(s, dt);
            if (!ride || s.car !== ride) return;
            const d = dist(s.here, drop);
            hold = d < 13 && Math.abs(ride.speed) < 5 ? hold + dt : 0;
            strain.ease(dt * 0.05);
            go.progress = d < 13 ? 'Stop here' : bumpWord(strain.now);
            if (said < chat.length && strain.total > 0 && /Smooth/.test(chat[said])) said++;
            if (said < chat.length && s.stepTime > 4 + said * 8 && d > 60 && mouth.chat(who, chat[said])) said++;
            if (hold > 0.25) {
              if (driver.rides) { settleHitcher(driver); driver.alight((v) => s.hold(v)); }
              else { driver.place(rear(ride) ?? local(ride, ride.size.x / 2 + 0.6, 0), ride.yaw); driver.show(true); }
              aboard = false; driver.face = () => st.host.here; st.sound('car_door', xz(ride));
              settle(s);
              return true;
            }
          },
          draw: (s, fx) => fx.beacon(drop[0], drop[1], 5, s.color, s.icon),
        });
        return [board, go];
      };

      const build = (i: number): Step[] => {
        const w = c.ways[i], sp = b.spots[i]!;
        const hand = (label: string) => give(`Bring it back to ${who}`, driver, label, settle, () => { driver.play('wave'); });
        switch (w.how) {
          case 'bodge': return [grab(w.grab, () => spotAt('trunk'), null, () => st.sound('car_door', xz(car), 0.7)), work(w.job, true)];
          case 'coach': return [work(w.calm, false), work(w.job, true)];
          case 'fetch': return [w.friend ? give(w.grab, pal2(), `Ask ${pal} for help`, () => { pal2().gesture('handoff'); mouth.cut(pal, `For ${who}? Of course. Tell them I want it back.`); }) : grab(w.grab, () => sp.at, items[i]), w.job ? work(w.job, true) : hand(w.give!)];
          case 'hunt': return [hunt(w.grab, sp), hand(w.give)];
          case 'escort': return [grab(w.grab, () => spotAt('trunk'), null, () => st.sound('car_door', xz(car), 0.7)), together(w.walk, driver, sp.at, w.chat, false)];
          case 'summon': return [give(w.grab, pal2(), w.ask, () => mouth.cut(pal, T(w.reply))), together(w.back, pal2(), beside(e, stand, add(stand, fwd(k.yaw), -2.5)), [], true)];
          case 'jump': return [pullUp('Park by the stalled car', () => xz(car), 11), work(w.job, true)];
          case 'haul': return [pullUp(w.grab, () => sp.drop!, 14, (s) => { st.take(items[i]); st.sound('car_door'); s.eco.cue('pickup', 0.6); buzz(s); mouth.cut(`Text from ${who}`, 'You found it! Bring that nectar home.'); }, 8, w.chat && fresh(w.chat.slice(0, 2), rng)), pullUp(w.back, () => xz(car), 14, settle, 8, w.chat?.[2])];
          case 'lift': return lift(w.chat, sp);
          default: { const never: never = w; return never; }
        }
      };


      const from: XZ = [driver.pos[0], driver.pos[1]];
      const gates: XZ[] = [];
      if (drive) c.ways.forEach((_w, i) => gates.push(b.spots[i]?.drop ?? xz(car)));
      else {
        const order = [0, 1].sort((m, n) => Number(!b.spots[m]) - Number(!b.spots[n]));
        for (const i of order) {
          const way = b.spots[i]?.way, taken = gates.find((g) => g);
          const want = way ? kit.yawTo(from, way.sample(Math.min(12, way.length)).at) : taken ? kit.yawTo(taken, from) : k.yaw;
          gates[i] = gateFor(from, want, taken);
        }
      }
      const button: number = drive ? (c.ways[0].how === 'jump' ? 0 : 1) : -1;
      const seated = (s: Session) => !!s.car && isCar(s.car.kind);
      const choose = (s: Session, i: number) => {
        if (chosen >= 0 || !wayAllowed(c, c.ways[i])) return;
        if (drive && !seated(s)) return;
        chosen = i; outcome = c.ways[i]; began = s.elapsed;
        roaming = outcome.how === 'lift' || outcome.how === 'haul';
        build(i).forEach((x, j) => slots[j].set(x));
        plan.reward = payFor(outcome, b.spots[i]);
        plan.finale = [who, T(outcome.end)];
        s.data.stranded.chosen = outcome.id;
        mouth.cut(who, T(outcome.say));
        driver.play('idle').gesture('nod');
        s.eco.cue('checkpoint', 0.5); buzz(s);
      };
      const held = [0, 0];
      let warned = false, start: XZ = k.lane, moved = 0;
      const pick = step(`Choose how to help ${who}`, gates[drive ? 1 - button : b.first], 3, {
        intro: [who, mouth.hold(fill(c.ask, b.words))],
        enter(s) {
          const card = new ChoiceCard(s.ctx.ui, c.name, c.ways.map((w, i) => {
            const sp = b.spots[i], far = sp ? ` · ${Math.round((sp.len * 3.28) / 10) * 10} ft` : '';
            return { title: say(b, i, w.title), deal: `${say(b, i, w.deal)} · Tip up to $${w.tip}`, color: TINTS[i], how: drive ? (i === button ? `Press ${s.ctx.input.usingPad ? 'X' : 'E'}${far}` : `Drive toward the ${i ? 'blue' : 'orange'} marker, or honk${far}`) : `Stand in the ${i ? 'blue' : 'orange'} ring${far}` };
          }));
          s.cleanupStep(() => card.remove());
          s.data.stranded = { case: c.id, ways: c.ways.map((w) => w.id), chosen: '', pick: drive && b.first === button ? say(b, button, c.ways[button].title) : '', drive };
          start = [s.here[0], s.here[1]];
          if (drive) {
            const label = say(b, button, c.ways[button].title), ready = () => chosen < 0 && s.stepTime > SETTLE && seated(s);
            s.cleanupStep(s.prompt({ label, at: null, enabled: () => ready() && dist(s.here, xz(car)) < 45, run: () => choose(s, button) }));
            s.cleanupStep(s.prompt({ label: say(b, 1 - button, c.ways[1 - button].title), action: 'horn', at: null, enabled: ready, run: () => choose(s, 1 - button) }));
          } else c.ways.forEach((w, i) => {
            s.cleanupStep(s.marker({ id: `encounters:way${i}`, at: b.spots[i]?.at ?? gates[i], kind: 'goal', label: say(b, i, w.title), color: TINTS[i] }));
            s.cleanupStep(s.prompt({ label: say(b, i, w.title), at: null, enabled: () => chosen < 0 && s.stepTime > 15 && dist(s.here, gates[i]) < 8 && dist(s.here, gates[i]) <= dist(s.here, gates[1 - i]), run: () => choose(s, i) }));
          });
          driver.play('talk').face = () => st.host.here;
        },
        tick(s, dt) {
          if (chosen >= 0) return true;
          if (s.stepTime < 0.8) return;
          pick.progress = '';
          c.ways.forEach((w, i) => {
            if (drive) {
              if (i === button) return;
              if (!seated(s)) { pick.progress = 'Get back in your car'; return; }
              const off = dist(s.here, xz(car)), sp = b.spots[i]!;
              moved = Math.max(moved, dist(start, s.here));
              const on = sp.way?.project(s.here), along = on && on.d < 25 ? on.s : 0, gained = dist(start, gates[i]) - dist(s.here, gates[i]);
              if (setOff({ off, moved, along, gained })) choose(s, i);
              else if (gained < -10 && !warned) { warned = true; mouth.cut(who, 'Other way! Or just keep going, I trust you.'); }
              return;
            }
            const sp = b.spots[i];
            if (sp && s.stepTime > 10 && dist(s.here, sp.at) < 8) { choose(s, i); return; }
            const inside = dist(s.here, gates[i]) < (s.car ? 4 : 2.2);
            held[i] = inside ? held[i] + dt : 0;
            if (inside) pick.progress = say(b, i, w.title);
            if (held[i] >= DWELL) choose(s, i);
          });
          return chosen >= 0;
        },
        draw(s, fx: Markers) {
          c.ways.forEach((w, i) => {
            const sp = b.spots[i];
            if (drive) { if (i !== button && sp?.drop) fx.beacon(sp.drop[0], sp.drop[1], 5, TINTS[i], s.icon); return; }
            fx.beacon(gates[i][0], gates[i][1], 1.8, TINTS[i], !away(w) ? 'wrench' : w.how === 'escort' || w.how === 'summon' ? 'taxi' : w.how === 'hunt' ? 'search' : 'bag', false);
            if (sp?.way) { const pts: XZ[] = []; for (let d = 10; d < Math.min(sp.way.length, 30); d += 2) pts.push(sp.way.sample(d).at); if (pts.length > 1) fx.guide(pts, TINTS[i], 1); }
          });
        },
      });

      const near = leash(() => xz(car), drive ? 90 : 200, `${who} gave up waiting`);
      const wide = leash(() => xz(car), 700, `${who} gave up waiting`);
      const plan: Plan = { reward: payFor(c.ways[b.first], b.spots[b.first]), steps: [pick, ...slots.map((q) => q.out)], finale: [who, say(b, b.first, c.ways[b.first].end)],
        script: { police: false, stage() { claim(sc); }, begin(s) { beginScene(st, s); }, tick(s, dt) {
          (roaming ? wide : near)(s, dt);
          if (ride && ride.health < 50) ride.health = 50;
          if (aboard && !stillClimbing(driver, dt) && ride && driver.rides && driver.actor!.vehicle === null && st.alive(ride)) driver.board(ride, true, () => {});
          if (dist(xz(car), k.park) > 15 && !roaming) s.fail(`${who}’s car was knocked away`);
        } } };
      return plan;
    },
  };
  sc.onRest = (fate) => {
    sc.discard(m.fob); m.fob = null;
    if (fate === 'waiting' && ((m.asked as Offer | undefined)?.over?.() && st.alive(car) && dist(xz(car), k.park) <= SHOVED)) { sc.fate = fate = 'left'; st.hush(); m.steam = null; sc.sendOff(driver, 2); sc.sendOff(friend, 2); }
    if (fate !== 'waiting') { for (const o of items) sc.discard(o); return; }
    if (driver.actor?.vehicle || driver.hidden) { sc.fate = 'left'; st.hush(); m.steam = null; if (driver.actor) sc.sendOff(driver); else st.drop(driver); return; }
    regroup();
  };
  if (sc.reused) regroup();
  else {
    openScene(st, 'stranded', offer, st.host.activities?.find((a) => a.id === 'encounters-stranded'));
    m.asked = offer;
    dissolveStage(st); dissolveRides(st);
  }
  return offer;
}
