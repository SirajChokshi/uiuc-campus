import { expect, leadCar } from '../../play-world/story/plan.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { grade } from '../../missions/career.ts';
import { holdForCargo } from '../../nstory/leash.ts';
import { fleeSide, fleeSpeed, roomToRun, truckPace } from '../../nstory/runaway.ts';
import type { GaugePanel } from '../../packs.ts';
import { kit, type Step } from '../../plan.ts';
import { failable, pressure } from '../../play-story/help.ts';
import { isCarRoad } from '../../sites.ts';
import { beat, overCar, reached, stageLeader, type Common } from './beats.ts';
import type { Line } from './cast.ts';
import { pos, type Driver } from './driver.ts';
import { clamp, dropSpots, hop, loseTimer, shedSpeed } from './rules.ts';
import type { Ride, Stage } from './stage.ts';

const GOLD = '#ffc531', AGAIN = '#7dffb0', R = 2.9;
export const CHANCES = 2, GRACE = 15;

interface Item {
  o: THREE.Object3D; at: XZ; y: number;
  s: number; side: number;
  t: number; x0: number; y0: number; z0: number;
  rolls: boolean; v: number; hit: boolean;
  end: '' | 'got' | 'lost'; k: number;
  grace: number;
}

interface Spill extends Common {
  path: Path; road: Path; ride: Ride; who: string; lead: number; speed: number; count: number;
  calls?: [number, Line[]][];
  first?: Line; roller?: Line; caught?: Line; miss?: Line[]; streak?: Line; worry?: Line; back?: Line[]; saved?: Line;
  far: Line; lost: string; fail: string;
}

export function toss(st: Stage, o: THREE.Object3D, v: Vehicle, secs = 0.4, then?: () => void) {
  const a = o.position.clone(), size = o.scale.x;
  let t = 0;
  st.set.movers.add((dt) => {
    const k = clamp((t += dt / secs), 0, 1);
    o.position.set(a.x + (v.position.x - a.x) * k, a.y + (v.position.y + v.size.y - a.y) * k + Math.sin(k * Math.PI) * 1.2, a.z + (v.position.z - a.z) * k);
    o.rotation.y += dt * 9;
    o.scale.setScalar(Math.max(0.01, size * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4)));
    if (k < 1) return;
    o.removeFromParent(); then?.();
    return false;
  });
}

export function lob(st: Stage, from: Vehicle) {
  const v = st.car;
  if (!v) return;
  const o = st.set.add('box');
  o.position.set(from.position.x, from.position.y + from.size.y, from.position.z);
  o.scale.setScalar(1.5);
  st.sound('pickup', 0.6, pos(from));
  toss(st, o, v, 0.9, () => { st.sound('drop'); st.feel(0.2); });
}

export function spill(c: Spill): Step {
  const road = c.road, start = Math.min(c.lead, c.path.length * 0.2) + 70;
  const spots = roomToRun(dropSpots(road, c.count, Math.min(start, road.length * 0.35), Math.min(110, road.length * 0.2)), road);
  const total = spots.length, need = total >= 5 ? Math.ceil(total * 0.35) : 0;
  let d: Driver | null, items: Item[] = [], next = 0, got = 0, lost = 0, streak = 0, me = 0, gapLost = 0, end = 0, t = 0, nag = -20, said = -20, clearT = 0, chances = 0, rescued = 0;
  let calls: [number, Line[]][], misses: Line[], panel: GaugePanel, cheered = false, boast = false, pile = 0;

  failable(c, { trouble: 'cargo', to: c.path.sample(c.path.length).at, path: c.path, settle: (st) => { if (total) { st.s.data.saved = [Math.max(need, Math.ceil(total / 2)), total]; st.load('boxes'); } } });
  expect(c, { car: leadCar(c.path, c.ride, c.lead), drive: { from: road.sample(0).at, to: road.sample(road.length).at, path: road, open: true } });
  const across = (s: number, side: number): XZ => { const q = road.sample(s); return [q.at[0] - q.dz * side, q.at[1] + q.dx * side]; };
  const speak = (st: Stage, l?: Line, force = false) => { if (l && (force || (!st.busy && t - said > 6))) { said = t; st.chat([l]); } };

  function drop(st: Stage, car: Vehicle) {
    const i = next++, rolls = i === total - 1 && total > 3;
    const s = Math.min(road.length - 40, road.project(pos(car)).s + 8), q = road.sample(s);
    const h = st.ctx.geo.nearestRoad(q.at[0], q.at[1], 10, isCarRoad), half = clamp((h?.road.width ?? 10) / 2 - 2.8, 1, 4);
    const inner = h?.road.oneway ? -half : -Math.min(half, 2.6);
    let side = i % 2 ? half : inner;
    const parked = (o: number) => st.ctx.services.vehicles.near(...across(s, o), 3.5).some((v) => v !== car && v !== st.car && Math.abs(v.speed) < 1);
    if (parked(side)) side = [inner, half, 0].find((o) => !parked(o)) ?? 0;
    const o = st.set.add(rolls ? 'suitcase' : 'parcel');
    o.scale.setScalar(1.6);
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw), back = car.size.z * 0.35;
    const it: Item = { o, at: across(s, side), y: 0, s, side, t: 0, x0: car.position.x - fx * back, y0: car.position.y + car.size.y * 0.6, z0: car.position.z - fz * back, rolls, v: 0, hit: false, end: '', k: 0, grace: 0 };
    it.y = st.set.crowd.height(it.at, car.position.y);
    o.position.set(it.x0, it.y0, it.z0);
    items.push(it);
    if (rolls) it.v = Math.max(10, d?.v ?? 12, Math.abs(st.car?.speed ?? 0));
    st.sound('impact_soft', 0.9, it.at, 0.8 + (i % 4) * 0.07);
    if (i === 0) speak(st, c.first, true);
    if (rolls) { speak(st, c.roller, true); st.sound('countdown', 0.7); st.feel(0.3); }
    const load = car.object.getObjectByName('story-load');
    if (load) load.scale.setScalar(1.1 - 0.4 * (next / total));
  }

  function stock(st: Stage) {
    const want = got >= total / 2 ? 2 : 1;
    if (want > pile) { pile = want; st.load(want > 1 ? 'boxes' : 'box'); }
  }

  return beat(c, {
    at: c.path.sample(Math.min(c.lead, c.path.length * 0.2)).at, on: 'car', music: 'chase',
    heat: () => Math.max(clamp(gapLost / 8, 0, 1), items.some((i) => i.rolls && !i.end) ? 1 : d && d.portion > 0.6 ? 0.6 : 0.2),
    open(st, step) { d = stageLeader(st, c.path, c.ride, c.lead); if (d) step.at = d.at; },
    start(st) {
      items = []; next = got = lost = streak = gapLost = end = t = pile = chances = rescued = 0; cheered = boast = false; nag = said = -20; clearT = 0;
      calls = [...(c.calls ?? [])]; misses = [...(c.miss ?? [])];
      me = road.project(st.here).s;
      if (!d || !total) return;
      panel = { title: 'Loose cargo', aside: `0/${total}`, gauges: [{ name: 'Saved', value: 0 }] };
      st.s.gauges = panel;
      const tr = st.world ? st.world.quiet(road, 0) : st.ctx.services.traffic;
      if (tr) { const was = tr.density; tr.density = 0; st.s.cleanupStep(() => { tr.density = was; }); }
      d.yieldTo = () => st.s.here; d.skill = 0.7;
      const q = d; st.frame(() => q.at, 1.5);
    },
    idle() { if (d) d.want = 0; },
    tick(st, dt, step) {
      if (!d || !total) return true;
      t += dt;
      const v = st.car!, lead = road.project(d.at, Math.max(0, me - 150), me + 400);
      const mine = road.project(st.here, Math.max(0, me - 60), me + 120);
      me = mine.d < 25 ? mine.s : road.project(st.here).s;
      const far = st.d(d.at), gap = lead.s >= me ? Math.max(far, lead.s - me) : -far;
      d.want = d.done ? 0 : truckPace(shedSpeed(c.speed, gap, t < 4 ? 35 : 55), total > 3 && ((next === total - 1 && lead.s > spots[next] - 120) || items.some((i) => i.rolls && !i.end && !i.grace && i.t < 6)), gap, Math.abs(v.speed));
      if ((items.filter((i) => !i.end).length > 2 && gap > 90) || holdForCargo(lead.s, gap, items)) d.want = 0;
      if ((clearT -= dt) <= 0) {
        clearT = 0.5;
        for (let k = 60; k <= (st.world ? 0 : 300); k += 60) {
          const q = road.sample(me + k).at;
          if ([q, across(me + k - 35, 0), across(me + k + 35, 0), across(me + k, 35), across(me + k, -35)].every((p) => !st.sees(p, 400))) st.ctx.services.traffic?.clear?.(q[0], q[1], 35);
        }
      }
      if (boast && !st.busy) { boast = false; speak(st, c.streak, true); }
      if (calls.length && d.portion >= calls[0][0] && !st.busy && t - said > 6) { said = t; st.chat(calls.shift()![1]); }

      const owed = items.find((i) => !i.end && i.grace > 0);
      if (owed) {
        const q = road.sample(me), vel = st.P.velocity, on = vel.x * q.dx + vel.z * q.dz;
        d.want = on < 7 ? 0 : Math.min(d.want, c.speed * 0.6);
      }
      if (next < total && ((!owed && lead.s > spots[next] - 8 && gap < 130) || d.done || d.remaining < 60)) drop(st, d.car);

      let aim: Item | undefined;
      for (const it of [...items]) {
        if (it.end) {
          if (it.end === 'lost' && st.world) { st.world.litter(it.o, it.y); it.k = 1; }
          else if (it.end === 'lost') { it.k += dt / 0.5; it.o.scale.setScalar(Math.max(0.01, 1.6 * (1 - it.k))); if (it.k >= 1) it.o.removeFromParent(); }
          if (it.end === 'got' || it.k >= 1) items.splice(items.indexOf(it), 1);
          continue;
        }
        it.t += dt;
        if (it.rolls && it.t > 0.85 && !it.grace) {
          const room = road.length - 25 - it.s;
          const want = fleeSpeed(it.t, Math.abs(v.speed), it.s - me, room);
          it.v += clamp(want - it.v, -8 * dt, 14 * dt);
          it.s += it.v * dt;
          const m = road.sample(lead.s), lane = (d.at[0] - m.at[0]) * -m.dz + (d.at[1] - m.at[1]) * m.dx;
          it.side += (fleeSide(it.t, lead.s - it.s, lane) - it.side) * Math.min(1, dt * 1.5);
          it.at = across(it.s, it.side); it.y = st.set.crowd.height(it.at, it.y);
        }
        const b = hop(it.t, it.y0 - it.y, 0.9, 2.6), e = 1 - (1 - b.k) ** 1.5;
        const x = it.x0 + (it.at[0] - it.x0) * e, z = it.z0 + (it.at[1] - it.z0) * e;
        if (!it.hit && it.t > 0.9) { it.hit = true; st.ctx.services.fx?.burst('dust', st.s.ground([x, z], 0.2), { count: 8, scale: 0.8 }); }
        const float = it.rolls ? 0 : clamp((it.t - 1.6) * 2, 0, 1);
        it.o.position.set(x, it.y + b.y + float * (0.9 + Math.sin(it.t * 3) * 0.15), z);
        if (it.rolls && it.t > 0.75) { const q = road.sample(it.s); it.o.rotation.set(0, Math.atan2(-q.dx, -q.dz) + Math.sin(it.t * 5) * 0.4, Math.sin(it.t * 7) * 0.12 * Math.min(1, it.v / 3)); }
        else { it.o.rotation.x = b.rest ? 0 : Math.sin(b.k * Math.PI * 3) * 0.5 * (1 - b.k); it.o.rotation.y += dt * (b.rest ? 2.2 : 6); }
        const now: XZ = [x, z];
        if (it.t > 0.4 && reached(st, now, R + (it.grace ? 0.8 : it.rolls ? 0.6 : 0))) {
          it.end = 'got'; got++; streak++;
          if (it.grace) { rescued++; st.accent(0.7); }
          toss(st, it.o, v, 0.35, () => stock(st));
          st.sound('collect', 0.7, undefined, 1 + Math.min(streak, 8) * 0.06); st.sound('drop', 0.6, now, 1.1);
          st.burst(now, it.rolls ? 50 : it.grace ? 30 : 0); st.feel(it.rolls ? 0.5 : 0.15 + Math.min(streak, 6) * 0.03);
          if (it.rolls) { st.sound('cheer', 0.5); st.accent(1); speak(st, c.caught, true); }
          else if (it.grace) speak(st, c.saved, true);
          else if (streak === 4 && !cheered) cheered = boast = true;
          panel.gauges[0].value = got / total;
          continue;
        }
        const passed = !it.grace && me > it.s + 12 && dist(now, st.here) > 8;
        if (passed && chances < CHANCES) {
          it.grace = GRACE; streak = 0;
          st.sound('error', 0.3); st.feel(0.25);
          speak(st, c.back?.[Math.min(chances, c.back.length - 1)], true);
          chances++;
        }
        if (it.grace) {
          it.grace -= dt;
          if (it.grace > 1 && me - it.s > 140) it.grace = 1;
          if (it.grace > 0) continue;
          it.grace = -1;
        }
        if (passed || it.grace < 0) {
          it.end = 'lost'; lost++; streak = 0;
          st.sound('error', 0.35);
          const spare = total - lost - Math.floor(need * pressure(st));
          if (need && spare < 0) { st.s.fail(c.fail); return; }
          if (need && spare === 1 && c.worry) { speak(st, c.worry, true); st.sound('timer_tick'); st.feel(0.4); }
          else speak(st, misses.length && !st.busy && t - said > 6 ? misses.shift() : undefined);
          continue;
        }
        if (!aim || it.s < aim.s) aim = it;
      }
      panel.aside = `${got}/${total}${streak > 1 ? ` · ×${streak} streak` : ''}`;
      const left = items.find((i) => !i.end && i.grace > 0);
      panel.line = left ? `Second chance behind you · ${Math.ceil(left.grace)} s` : `Second chances left: ${CHANCES - chances}`;

      const q0 = road.sample(me), head = -Math.sin(v.yaw) * q0.dx - Math.cos(v.yaw) * q0.dz;
      const fetching = (i: Item) => v.speed < -0.5 || head < 0.2 || (d!.done && dist(i.at, st.here) < 60);
      if (d.done && !aim && !(left && fetching(left))) {
        if (!end) {
          for (const i of items) if (!i.end) { i.end = 'lost'; lost++; }
          st.rate(grade((got - rescued * 0.5) / total, 0.7, 0.9), 3); st.s.bonus += kit.five(got * 5);
          st.s.data.saved = [got, total]; st.s.data.rescued = rescued; st.s.note = `Saved ${got}/${total} boxes`;
          st.sound('checkpoint', 0.7); st.s.gauges = null;
        }
        end += dt; d.park();
        step.at = d.at; step.progress = `Pull up behind ${c.who}`;
        st.goal = { mode: 'drive', at: d.path.sample(Math.max(0, d.path.project(d.at).s - 16)).at };
        if (far < 35) st.brake(v, dt);
        return (far < 35 && Math.abs(v.speed) < 3) || end > 12;
      }
      if (aim) {
        step.at = [aim.at[0], aim.at[1]];
        const onRoute = mine.d < 15;
        st.goal = onRoute ? { mode: 'sweep', at: aim.at, path: road, lane: aim.side } : { mode: 'sweep', at: aim.at };
      } else if (left && fetching(left)) {
        step.at = [left.at[0], left.at[1]];
        st.goal = { mode: 'sweep', at: left.at };
      } else {
        step.at = d.at;
        st.goal = { mode: 'convoy', at: d.at, gap: 22, path: d.live ? undefined : d.path };
      }
      if (left) st.goal.owed = left.at;
      const was = gapLost;
      gapLost = t > 6 && !left ? loseTimer(gapLost, aim ? Math.min(far, st.d(aim.at)) : far, dt, 200) : 0;
      if (gapLost > 0 && !was) { st.feel(0.4); st.sound('timer_tick'); }
      if (far > 120 && !left && t - nag > 14) { nag = t; speak(st, c.far, true); }
      if (gapLost > 18) { st.s.fail(c.lost); return; }
      step.progress = gapLost > 0 ? `Falling behind! ${Math.ceil(18 - gapLost)} s` : left && !aim?.rolls ? 'Go back for the green box, or carry on' : aim?.rolls ? 'Run down that suitcase!' : aim ? 'Drive close past the box' : `Stay behind ${c.who}`;
    },
    close(st) { for (const it of items) if (it.end !== 'got') { if (st.world) st.world.litter(it.o, it.y); else it.o.removeFromParent(); } items = []; },
    draw(st, fx) {
      if (!d) return;
      let any = false;
      for (const it of items) if (!it.end) {
        any = true;
        const m = clamp(it.t * 3, 0.1, 1) * 0.9;
        fx.beacon(it.at[0], it.at[1], R * m, it.grace ? AGAIN : it.rolls ? '#4fd8ff' : GOLD, it.rolls ? 'bag' : 'delivery', !!it.grace);
      }
      overCar(st, fx, d.car, d.done ? 'check' : 'intro', any ? 0.9 : 1.4);
    },
  });
}
