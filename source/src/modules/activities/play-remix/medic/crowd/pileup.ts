import { dist } from '../../../graph.ts';
import { GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { mix } from '../../../packs/jobs/rules.ts';
import type { CallDef, CallRun, Desk, Dest, Errand, Patient, PatientOpts, PlanCtx, Stop, XZ } from '../api.ts';
import { legTime, patientScore } from '../model.ts';
import { behind, dispatch, fill, kerb, ownDest, setBack, stage } from './layout.ts';
import { MISHAPS, type Mishap } from './tales.ts';
import { patientRole } from '../people.ts';

type Need = 'urgent' | 'minor' | 'wish' | 'bulky';
interface Who { need: Need; name: string; stop: Stop; at: XZ }
interface Data { tale: Mishap; who: Who[]; wish: Dest | null; prop: XZ | null; crowd: XZ[]; trip: number }

const RADIUS = 8;

function plan(c: PlanCtx) {
  const needs: Need[] = c.shared ? ['urgent', 'minor', 'bulky'] : ['urgent', 'minor', 'wish', 'bulky'];
  const clinic = c.care[0].stop.center;
  const roomy = (v: { stop: Stop }) => c.rough || kerb(c.roads, v.stop, needs.length).length === needs.length;
  const close = (v: { stop: Stop }) => c.drive(v.stop.center, clinic) < 400 && roomy(v);
  const got = stage(c, MISHAPS, { accept: close }, (v) => roomy(v) && c.drive(v.stop.center, clinic) < 520);
  if (!got) return null;
  const { t: tale, v: venue } = got, here = venue.stop.center;
  const stops = c.rough ? [venue.stop] : kerb(c.roads, venue.stop, needs.length);
  const who = needs.map((need, i): Who => {
    const stop = stops[i % stops.length];
    return { need, name: c.name(patientRole(tale.id, venue.name, tale.outfit)), stop, at: setBack(c.roads, stop, i < stops.length ? stop.curb : local(stop.curb, stop.yaw, 3)) };
  });
  const trip = legTime(Math.min(c.drive(here, clinic), 500));
  const wish = c.shared ? null : ownDest(c, here, tale.wishAt, [here], { id: 'wish', worth: 0.95, perk: tale.wishPerk, icon: tale.wishIcon, thanks: tale.wish.there, ...(tale.tip ? { pay: 0.06 } : { time: 15 }) }, 280, true);
  const detour = wish ? Math.min(15, Math.max(0, legTime(c.drive(here, wish.stop.center) + c.drive(wish.stop.center, clinic)) - trip)) : 0;
  const crowd = c.rough ? [] : [behind(c.roads, venue.stop, 6), behind(c.roads, venue.stop, -6)].filter((p): p is XZ => !!p && dist(p, here) > venue.stop.width / 2 + 4);
  return {
    kind: 'pileup', variant: tale.id, title: tale.title, venue, stop: venue.stop,
    radio: dispatch(tale.radio, venue.name, who.length),
    work: Math.round(trip + detour + who.length * 5 + 10), end: clinic, icon: tale.icon,
    data: { tale, who, wish, prop: c.rough ? null : behind(c.roads, venue.stop, 2), crowd, trip },
  };
}

function make(d: Desk<Data>): CallRun {
  const { tale, who, wish, trip } = d.data;
  const by: Partial<Record<Need, Patient>> = {};
  let patch: Errand | null = null, first = false, met = false, left: Patient[] = [], owed = 0;
  const waiting = () => d.patients.filter((p) => p.state === 'waiting');
  const seatsWanted = () => waiting().reduce((n, p) => n + p.seats, 0);
  const clinic = d.care[0];
  const grace = (need: Need) => {
    switch (need) {
      case 'urgent': return (trip * 0.8 + 30) * mix(1.3, 1, d.hard);
      case 'wish': return (trip * 2 + 50) * mix(1.3, 1, d.hard);
      case 'minor': return (trip * 2.5 + 60) * mix(1.3, 1, d.hard);
      case 'bulky': return (trip * 3.5 + 80) * mix(1.3, 1, d.hard);
      default: { const never: never = need; return never; }
    }
  };

  const opts = (w: Who): PatientOpts => {
    const base: PatientOpts = { name: w.name, outfit: tale.outfit, stop: w.stop, at: w.at, radius: RADIUS, data: { need: w.need } };
    switch (w.need) {
      case 'urgent': return { ...base, comfort: 0.85, fragile: 1.4, dests: [clinic], tag: 'Urgent', goal: `Pick up ${w.name} first (urgent)`, priority: 0.3, lines: tale.urgent };
      case 'minor': return { ...base, pickup: 'manual', pose: 'hands_on_hips', fragile: 0.6, tag: 'Patch up', goal: `Patch up ${w.name}`, lines: tale.minor };
      case 'wish': return { ...base, dests: wish ? [{ ...clinic, worth: 0.9 }, wish] : [...d.care], tag: wish ? 'Own stop' : 'Sore', goal: wish ? `Pick up ${w.name} (wants ${wish.name})` : `Pick up ${w.name}`, priority: 0.7, lines: tale.wish };
      case 'bulky': return { ...base, seats: 2, pose: 'idle', fragile: 0.8, tag: `2 seats · ${tale.gear}`, goal: `Pick up ${w.name} and the ${tale.gear} (2 seats, can wait)`, priority: 1.6, lines: tale.bulky };
      default: { const never: never = w.need; return never; }
    }
  };

  const fix = () => {
    const p = by.minor, b = by.bulky;
    if (!p || p.state !== 'waiting') return;
    d.chose('minor', 'patch');
    d.say(p.name, tale.minor.fixed);
    d.sound('heal');
    d.release(p, patientScore(p.comfort, 1), 'cheer');
    const helps = b?.state === 'waiting';
    if (helps && owed < 0) { owed = 0; left = []; }
    if (helps) { b.seats = 1; b.tag = 'Can wait'; b.goal = `Pick up ${b.name}`; b.priority = 0.8; b.lines = { hello: `I already miss my ${tale.gear}.`, ride: `Is someone looking after my ${tale.gear}?`, thanks: tale.bulky.thanks }; }
    d.award(0.02, `${p.name} patched up`, helps ? `${p.name} will carry ${b.name}’s ${tale.gear} home` : 'One seat saved');
  };

  const beside = () => { const m = by.minor; return m && m.state === 'waiting' && d.driving && dist(d.car, m.stop.lane) < 14 ? m : null; };

  return {
    start() {
      for (const w of who) {
        const p = (by[w.need] = d.patient(opts(w)));
        p.drain = Math.min(p.drain, 0.0015);
      }
      const m = by.minor!, spot = who.find((w) => w.need === 'minor')!;
      patch = d.errand({
        text: `Patch up ${m.name}’s ${tale.fix}`, label: `${m.name} · patch up`, at: () => (m.actor && !m.actor.held && dist(m.actor.p, spot.at) < 15 ? m.actor.p : spot.at),
        how: 'walk', park: spot.stop.lane, radius: 4, dwell: 1.2, priority: 0.5, icon: 'cross', color: GOOD, run: fix,
      });
      if (d.data.prop) d.prop(tale.prop, d.data.prop, d.spec.stop.yaw);
      for (const p of d.data.crowd) d.extra(p, { outfit: tale.outfit, pose: 'talk', face: d.spec.stop.curb });
    },
    tick() {
      if (owed < 0 && dist(d.car, d.spec.stop.lane) > 110) { owed = Math.round(trip * 2.2); d.addTime(owed); d.slack = (d.slack ?? 0) + trip * 1.5; }
      if (met || dist(d.car, d.spec.stop.lane) > 90) return;
      met = true;
      for (const p of d.patients) {
        p.drain = Math.max(0.1, p.comfort - 0.6) / grace(p.data.need);
        p.rideDrain = 0.002 / p.drain;
      }
      d.tell('Too many for one trip', `Stop by whoever rides first, or patch up ${by.minor!.name}`, 'warn');
    },
    boarded(p: Patient) {
      if (!first) { first = true; d.chose('first', p.data.need); }
      if (p === by.minor) { patch?.cancel(); d.chose('minor', 'ride'); }
      if (p === by.wish && wish) d.later(3.5, () => { if (p.state === 'aboard') d.say(p.name, fill(tale.wish.ask, { d: wish.name })); });
      const rest = waiting().filter((q) => q !== by.minor);
      if (!left.length && rest.length && rest.every((q) => q.seats > d.free)) {
        left = rest;
        d.chose('wait', rest.map((q) => q.data.need).join('+'));
        owed = -1;
        const wrong = rest.includes(by.urgent!);
        if (wrong) d.bonus -= 0.15;
        d.later(2, () => left.length && d.tell(`${rest.map((q) => q.name).join(' and ')} will wait`, wrong ? `${by.urgent!.name} really shouldn’t wait!` : 'Come back for a second trip', wrong ? 'bad' : 'info'));
      }
    },
    dropped(p: Patient) { if (left.includes(p) && p === by.bulky) d.bonus += 0.03; },
    lost(p: Patient) { if (p === by.minor) patch?.cancel(); },
    bars() {
      const want = seatsWanted();
      return want > d.free ? [{ label: 'Seats', value: d.free / d.seats, text: `${d.free} free · ${want} wanted`, color: WARN }] : [];
    },
    hint() {
      if (!d.driving) return '';
      const m = beside();
      if (m) return `Get out [F] to patch up ${m.name}${d.free >= 1 ? ' · [E] take them along' : ''}`;
      if (met && d.free === d.seats && waiting().length > 1 && dist(d.car, d.spec.stop.lane) < 120) return 'Stop beside whoever should ride first';
      return '';
    },
    act: {
      label: () => `Take ${by.minor?.name ?? ''} along`,
      ready: () => !!beside() && d.free >= 1 && d.feel.speed < 4,
      run: () => { const m = beside(); if (m) d.board(m); },
      auto: (bold: boolean) => bold,
    },
    advise(bold: boolean) {
      if (!bold || !d.driving) return null;
      const b = by.bulky, m = by.minor;
      if (b?.state === 'waiting' && b.seats <= d.free && !left.length) return { to: b.stop.lane, stop: true };
      if (m?.state === 'waiting' && d.free >= 1) return { to: m.stop.lane, stop: true };
      return null;
    },
  };
}

export const pileup: CallDef<Data> = { kind: 'pileup', slot: 'open', variants: MISHAPS.map((t) => t.id), plan, make };
