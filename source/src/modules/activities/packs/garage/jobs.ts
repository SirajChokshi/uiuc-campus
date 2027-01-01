import { garageAbout } from '../../keys-story/garage.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackActivity, Session } from '../../packs.ts';
import { kit, type Step } from '../../plan.ts';
import { pick, type Site, type Sites } from '../../sites.ts';
import { CATALOG, lower, PAINTS } from './ledger.ts';
import type { Lot } from './lots.ts';
import { around, clear, where } from './parking.ts';
import { fmt, type Result } from './score.ts';
import { readSaves } from '../jobs/people.ts';
import { attendant, ownerAt, ownerLook, ownerName } from './staff.ts';
import type { Stunts, Trial } from './stunts.ts';
import { due, keepCar, keepFolk, spotKey, standing } from '../../play-world/garage/keep.ts';
import { deliver, greet, openBay, staffed } from '../../play-world/garage/shop.ts';
import { questWorld, type QuestSet } from '../../play-world/index.ts';

export const PICKUP = 'garage-pickup', SHOW = 'garage-showoff';
const DEZ = 'Dez';
const HOMES = /dorm|residen|apartment|academic|university|commercial|office|library/;
const odd = /hospital|clinic|police|funeral|church|cemeter|memorial|preschool|daycare|child|jail|court/i;

function watch(s: Session, car: () => Vehicle | null, grace: number, dt: number) {
  const v = car();
  if (!v || !s.ctx.services.vehicles.all.includes(v)) return true;
  if (s.car === v) { s.data.out = 0; return true; }
  s.data.out = (s.data.out ?? 0) + dt;
  if (s.data.out > grace) { s.fail('You left the car behind'); return false; }
  s.step.progress = `Get back in · ${Math.ceil(grace - s.data.out)}s`;
  return false;
}
const noShortcuts = (s: Session) => s.on('player:teleport', (e) => { if (s.data.start !== undefined && s.data.at && dist(s.data.at, [e.x, e.z]) > 60) s.fail('No shortcuts on this job'); });

type Curb = NonNullable<ReturnType<Sites['curb']>>;
function roadside(s: Session, at: XZ, yaw: number) {
  for (const d of [0, 7, -7, 14, -14]) {
    const q: XZ = [at[0] - Math.sin(yaw) * d, at[1] - Math.cos(yaw) * d];
    if (s.sites.onRoadway(q) && clear(s, q, yaw, null, 0.2)) return { at: q, yaw };
  }
  return null;
}
function pickupNear(sites: Sites, from: XZ, lot: Lot, n: number, rng: () => number): { site: Site; curb: Curb } | null {
  const fits = (s: { name?: string }) => !odd.test(s.name ?? '');
  for (const [lo, hi, max] of n < 0 ? [[60, 400, 1]] as const : [[70, 220, 8], [40, 450, 8]] as const) {
    const pool = [...sites.buildingsAround(from, lo, hi, HOMES, 12, fits), ...(n < 0 ? kit.nearest(sites.landmarks.filter(fits), from).filter((q) => dist(q.at, from) > 50).slice(0, 3) : [])];
    const reach = n < 0 ? null : sites.graph('legal').reachFrom(lot.at, 5000);
    for (let i = 0; i < max && pool.length; i++) {
      const site = pool.splice(n < 0 ? 0 : Math.floor(rng() * pool.length), 1)[0], curb = sites.curb(site.at, 120);
      if (curb && dist(curb.lane, lot.at) > (n < 0 ? 80 : 200) && (!reach || reach(curb.lane) < 4500)) return { site, curb };
    }
    if (n >= 0) {
      const site = sites.destination(from, lo, hi, HOMES, rng, [lot.at]), curb = site && fits(site) ? sites.curb(site.at, 150) : null;
      if (site && curb && dist(curb.lane, lot.at) > 120) return { site, curb };
    }
  }
  return null;
}

export function pickupJob(sites: Sites, lots: Lot[], staff: (on: boolean) => void = () => {}): PackActivity | null {
  if (!lots.length) return null;
  const lotFor = (p: XZ) => kit.nearest(lots, p)[0];
  const pay = (d: number) => kit.wage(d / 13 + 30);
  return {
    id: PICKUP, kind: 'car_errand', name: 'Car pickup for Dez', at: sites.spawn, start: 'anywhere',
    reward: pay(Math.min(1600, dist(sites.spawn, lotFor(sites.spawn).at) * 1.3)),
    description: garageAbout('Dez runs errands for classmates who are stuck in class. Collect a car nearby and bring it to the shop without a scratch. Your own garage opens with H on foot.'),
    plan(from, n, rng) {
      const inside = sites.solidAt(...from), start = (inside && sites.building(inside)?.at) || from;
      const lot = lotFor(start), got = pickupNear(sites, start, lot, n, rng);
      if (!got) return null;
      const { site, curb } = got, m = pick(CATALOG, rng), car = lower(m.name);
      const reward = pay(kit.along(sites, 'legal', curb.lane, lot.at, n < 0));
      const client = ownerAt(site.name, Math.floor(rng() * 1e6)), who = `${ownerName(client.name, site.name)}’s`;
      const look = ownerLook(client.name, kit.student(rng), undefined, site.name), paint = pick(PAINTS, rng)[1];
      const ride = (s: Session): Vehicle | null => s.data.car ?? null;
      const ground = { key: `garage:pickup:${spotKey(curb.lane)}`, area: { at: curb.lane, r: 30 }, layout: `plain:${m.kind}:${paint}:${who}:${client.gender}` };
      const owner = { at: curb.curb, yaw: kit.yawTo(curb.curb, curb.lane), appearance: look, anim: 'wave' as const };
      const desk = { at: lot.desk, yaw: kit.yawTo(lot.desk, lot.at), appearance: attendant(lot), anim: 'wave' as const };
      const first: Step = {
        type: 'custom', text: `Pick up ${who} ${car} near ${site.name}`, at: curb.curb, radius: 8,
        intro: ['Dez (text)', `${who} ${car} is due at ${lot.name}. It’s parked by ${site.name}. Keep it in one piece for a bonus.`],
        npc: owner,
        done: [client.name, 'Keys are in it. Drive gently, I just washed it!'],
        script: {
          enter() { first.npc = owner; },
          exit(s) { if (staffed(s.ctx)) second.npc = undefined; const set: QuestSet | undefined = s.data.set; set?.release('client'); },
          tick(s, dt) {
            let v = ride(s);
            if (!v) {
              const set: QuestSet = s.data.set, old = standing(s.ctx, set, 'car');
              if ((s.data.wait = (s.data.wait ?? 0) - dt) > 0 || (!old && !due(s.ctx, curb.lane))) return false;
              s.data.wait = 0.5;
              const w = dist(curb.center, curb.curb) - 3.2, k2 = w > dist(curb.center, curb.lane) ? w / (w + 3.2) : 0;
              const edge: XZ = k2 ? [curb.center[0] + (curb.curb[0] - curb.center[0]) * k2, curb.center[1] + (curb.curb[1] - curb.center[1]) * k2] : curb.lane;
              const tucked = k2 ? roadside(s, edge, curb.yaw) : null;
              const spot = old ? { at: where(old), yaw: old.yaw } : tucked ?? around(s, curb.lane, curb.yaw) ?? { at: curb.lane, yaw: curb.yaw };
              const o = { color: paint, driver: 'none' as const };
              v = s.data.car = keepCar(s.ctx, set, 'car', m.kind, spot.at, spot.yaw, o, { fate: 'auto', lock: `That’s ${who} car`, make: () => s.spawn(m.kind, spot.at, spot.yaw, o) });
              if (!v) { s.fail('The car isn’t here'); return false; }
              first.at = spot.at;
              return false;
            }
            first.at = where(v);
            if (v.health < 30) s.fail(`You wrecked ${who} ${car}`);
            return s.car === v;
          },
          draw(s, fx) { const v = ride(s); if (v && dist(s.here, first.at) < 60) fx.cue(first.at[0], first.at[1], s.color, s.icon); else fx.beacon(first.at[0], first.at[1], 3, s.color, s.icon); },
        },
      };
      const second: Step = {
        type: 'custom', text: `Drive it to ${lot.name}`, at: lot.at, radius: 10,
        npc: desk,
        script: {
          enter(s) { second.npc = desk; s.data.start = ride(s)?.health ?? 100; s.plan.script!.fastTravel = false; },
          tick(s, dt) {
            const v = ride(s);
            if (!v) { s.fail('The car is gone'); return false; }
            const left = Math.max(0, Math.round(100 - 2 * (s.data.start - v.health)));
            second.at = s.car === v ? lot.at : where(v);
            if (left < 40) { s.fail(`Too many dents in ${who} ${car}`); return false; }
            if (!watch(s, () => v, 25, dt)) return false;
            s.bonus = left >= 95 ? kit.five(reward * 0.4) : Math.round((reward * 0.3 * Math.max(0, left - 50)) / 45);
            s.score = Math.max(0, Math.min(1, 0.5 + (left - 70) / 45));
            s.note = left >= 95 ? 'Not a scratch' : `Condition ${left}%`;
            second.progress = left >= 95 ? 'Showroom condition' : `Condition ${left}%`;
            if (!s.data.waved && dist(s.here, lot.at) < 40) { s.data.waved = true; greet(s.ctx, lot); }
            s.data.hold = dist(s.here, lot.at) < 11 && Math.abs(v.speed) < 4 ? (s.data.hold ?? 0) + dt : 0;
            return s.data.hold > 0.5;
          },
        },
      };
      return { reward, steps: [first, second], finale: [DEZ, 'You’re a lifesaver. Need anything for your own car? That shop does it all.'],
        script: {
          police: false, traffic: 0.7,
          stage(w, h) { readSaves(h.ctx.services.characters, () => h.ctx.state?.flags); owner.appearance = ownerLook(client.name, look, h.ctx.services.characters, site.name); desk.appearance = attendant(lot, h.ctx.services.characters); openBay(h.ctx, lot); w.take(ground).clear({ parked: true }, { at: curb.lane, r: 8 }); },
          begin(s) {
            readSaves(s.ctx.services.characters, () => s.ctx.state?.flags);
            owner.appearance = ownerLook(client.name, look, s.ctx.services.characters, site.name); desk.appearance = attendant(lot, s.ctx.services.characters); s.plan.script!.fastTravel = undefined; noShortcuts(s); staff(false); s.cleanup(() => staff(true));
            const set: QuestSet = (s.data.set = questWorld(s.ctx).take(ground)), P = s.ctx.services.pedestrians;
            if (P?.spawnActor) {
              const keep = () => keepFolk(s.ctx, set, 'client', owner.at, owner.yaw, () => P.spawnActor!(owner.at, owner.yaw, { appearance: owner.appearance, gender: owner.appearance.gender, role: owner.appearance.role, anim: 'wave', name: client.name, indoor: false, unseen: true }), { anim: 'wave', bye: { delay: 3 } });
              let a = keep();
              if (a && ((a.gender && a.gender !== owner.appearance.gender) || (a.name && a.name !== client.name))) { set.release('client', 'now'); a = keep(); }
              if (a) { s.ctx.services.real?.person(a, { role: 'client', name: client.name, activity: s.activity }); first.npc = undefined; }
            }
          },
          tick(s) { s.data.at = [...s.here]; },
          end(s, won) {
            const v = ride(s), vs = s.ctx.services.vehicles;
            if (won && v && s.ctx.services.player.vehicle === v) vs.exit();
            if (won && v && vs.all.includes(v)) { deliver(s.ctx, lot, v, who); greet(s.ctx, lot, 'cheer'); }
          },
        } };
    },
  };
}

export const goalFor = (n: number) => 1000 + 400 * Math.min(4, Math.max(0, n));

export function showJob(sites: Sites, stunts: () => Stunts | undefined): PackActivity | null {
  if (!sites.curb(sites.spawn, 400)) return null;
  const LEN = 100;
  return {
    id: SHOW, kind: 'stunt_challenge', name: 'Stunt show', at: sites.spawn, start: 'anywhere', reward: kit.wage(65),
    description: garageAbout('Put on a driving show. Bank stunt points from drifts, near misses and oncoming traffic before the clock runs out. Your records are in your garage (H on foot).'),
    plan(from, n) {
      const inside = sites.solidAt(...from), k = sites.curb((inside && sites.building(inside)?.at) || from, 300);
      if (!k) return null;
      let hidden = true;
      const step: Step = {
        type: 'custom', text: 'Score stunt points with drifts, near misses and oncoming', at: k.lane, radius: 5,
        intro: [DEZ, 'Show me what you’ve got. Tap the handbrake in a turn to drift, then link tricks for a bigger multiplier.'],
        script: {
          hide: () => hidden,
          tick(s, dt) {
            if (!watch(s, () => s.ride, 20, dt)) { hidden = false; if (s.ride) step.at = where(s.ride); return false; }
            hidden = true;
            if (s.ride && s.ride.health > 0 && s.ride.health < 70) s.ride.health = 70;
            const st: Stunts = s.data.st, live = st.live;
            step.progress = `${fmt(s.data.pts + live)} / ${fmt(s.data.goal)}`;
            if (live && (s.data.pts + live >= s.data.goal || (s.time ?? 9) < 0.3)) st.bank();
            return s.data.pts >= s.data.goal;
          },
        },
      };
      const reward = kit.wage(65);
      return { reward, bonus: kit.five(reward * 0.3), time: LEN, steps: [step], vehicle: { kind: 'sports', at: k.lane, yaw: k.yaw, seat: true, color: '#ff4fa3' },
        finale: [DEZ, 'Now that’s driving. Your records are in your garage menu.'],
        script: {
          police: false, traffic: 0.9, countdown: 3, timeout: 'Not enough points', par: 35 + 5 * Math.min(4, Math.max(0, n)),
          begin(s) {
            const q = stunts();
            if (!q || !s.ride) { s.fail('No car for the show'); return; }
            s.data.st = q; s.data.goal = goalFor(s.completions(SHOW)); s.data.pts = 0;
            q.stop();
            const trial: Trial = { points: 0, done(r: Result) { if (r.banked) { s.data.pts = trial.points += r.total; s.note = `${fmt(s.data.pts)} points`; } } };
            q.trial = trial;
            s.cleanup(() => q.leave());
            step.progress = `0 / ${fmt(s.data.goal)}`;
          },
        } };
    },
  };
}
