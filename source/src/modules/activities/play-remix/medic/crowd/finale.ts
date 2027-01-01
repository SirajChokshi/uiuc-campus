import { dist } from '../../../graph.ts';
import { COOL, GOOD } from '../../../packs/jobs/panel.ts';
import { mix } from '../../../packs/jobs/rules.ts';
import type { CallDef, Desk, Dest, Lines, Patient, PatientOpts, PlanCtx, Stop, XZ } from '../api.ts';
import { legTime } from '../model.ts';
import { spread } from '../places.ts';
import { behind, dispatch, fill, nearby, ownDest, setBack, stage } from './layout.ts';
import { RUSHES, type Rush } from './tales.ts';
import { patientRole } from '../people.ts';

type Need = 'urgent' | 'sore' | 'keen' | 'tender';
interface Who { need: Need; name: string; wave: number; stop: Stop; at: XZ }
interface Data { rush: Rush; who: Who[]; own: Dest | null; props: { at: XZ; yaw: number }[]; crowd: XZ[]; trip: number }


export const wavesFor = (level: number): [Need[], Need[]] =>
  level <= 2 ? [['urgent', 'sore'], ['keen', 'keen']] : level <= 5 ? [['urgent', 'sore', 'tender'], ['keen', 'keen']] : [['urgent', 'sore', 'tender'], ['keen', 'keen', 'sore']];

const AGAIN: Lines[] = [
  { hello: 'I saw the first lot go down and thought, couldn’t be me.', ride: 'It was me.', thanks: 'Lesson learned. Mostly.' },
  { hello: 'I came to help. Now I need help.', ride: 'Very heroic of me, if you squint.', thanks: 'Next time I help from a distance.' },
  { hello: 'Is this the line for the ambulance?', ride: 'Five stars. Would get rescued again.', thanks: 'Same crew next year?' },
];

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function plan(c: PlanCtx) {
  const clinic = c.care[0].stop.center;
  const limit = mix(260, 320, c.hard);
  const reach = Math.max(450, c.drive(c.from, clinic) + 150);
  const got = stage(c, RUSHES, { from: clinic, near: 120, far: limit, accept: (v) => dist(v.stop.center, c.from) > 60 && v.stop.leg < limit + 40 && c.drive(v.stop.center, clinic) < limit + 40 && c.drive(c.from, v.stop.center) < reach }, (v) => dist(v.stop.center, c.from) > 60 && c.drive(v.stop.center, clinic) < limit + 60);
  if (!got) return null;
  const { t: rush, v: venue } = got;
  const main: Stop = { ...venue.stop, leg: c.drive(c.from, venue.stop.center) };
  const waves = wavesFor(c.level), n = waves[0].length + waves[1].length;
  const spots = [main];
  if (!c.rough) for (let i = 0; i < (n > 5 ? 2 : 1); i++) { const s = nearby(c, main, spots, 40, 80); if (s) spots.push(s); }
  const rest = spots.length - 1;
  const placed = waves.flatMap((w, wave) => w.map((need, i) => ({ need, wave, k: !wave || !rest ? 0 : 1 + (i % rest) })));
  const room = spots.map((s, k) => spread(c.roads, s, placed.filter((q) => q.k === k).length, 2.5));
  const who = placed.map(({ need, wave, k }): Who => ({ need, wave, name: c.name(patientRole(rush.id, venue.name, rush.outfit)), stop: spots[k], at: setBack(c.roads, spots[k], room[k].shift()!) }));
  const { at, pitch: _pitch, ...o } = rush.own;
  const back = c.drive(main.center, clinic), trip = legTime(Math.min(back, 340));
  const own = ownDest(c, main.center, at, spots.map((s) => s.center), { ...o, id: 'rush', kind: 'other' }, Math.max(200, Math.min(280, back)));
  const hop = spots.length > 1 ? legTime(Math.min(150, c.drive(main.center, spots[1].center))) : 0;
  const props = c.rough ? [] : spots.flatMap((s) => { const p = behind(c.roads, s, 5); return p ? [{ at: p, yaw: s.yaw }] : []; });
  const crowd = c.rough ? [] : [-7, -9].map((f) => behind(c.roads, main, f)).filter((p): p is XZ => !!p && dist(p, main.center) > main.width / 2 + 4);
  return {
    kind: 'finale', variant: rush.id, title: rush.title, venue: { ...venue, stop: main }, stop: main,
    radio: dispatch(rush.radio, venue.name, n), work: Math.round(Math.max(trip, 22) * (n > 5 ? 3 : 2.5) + hop + n * 4), end: clinic, weight: 1.5, icon: rush.icon,
    data: { rush, who, own, props, crowd, trip } satisfies Data,
  };
}

function make(d: Desk<Data>) {
  const { rush, who, trip } = d.data;
  const own = d.data.own && { ...d.data.own };
  const fair = own && Object.create(own, { worth: { value: 0.8 } }) as Dest;
  const [clinic, ...tents] = d.care;
  const short = rush.own.name.replace(/^the /, ''), ward = /tent$/.test(clinic.name) ? 'medic tent' : 'clinic';
  let woken = false, arrived = -1, pitched = false, picked = [false, false];
  const wave = (w: number) => d.patients.filter((p) => p.data.wave === w);

  const opts = (w: Who, i: number): PatientOpts => {
    const all = [...d.care, ...(fair ? [fair] : [])];
    const base: PatientOpts = { name: w.name, outfit: rush.outfit, stop: w.stop, at: w.at, radius: 11, standby: w.wave > 0, lines: w.wave ? AGAIN[i % 3] : rush.lines[i % 3], data: { need: w.need, wave: w.wave } };
    switch (w.need) {
      case 'urgent': return { ...base, comfort: 0.85, fragile: 1.3, dests: [clinic], tag: `Urgent · ${ward}`, goal: `Pick up ${w.name} (urgent, ${ward} only)`, priority: 0.3 };
      case 'sore': return { ...base, dests: all, tag: 'Sore', goal: `Pick up ${w.name}`, priority: 0.6 };
      case 'keen': return { ...base, dests: own ? [{ ...clinic, worth: 0.7 }, ...tents.map((t) => Object.create(t, { worth: { value: 0.7 } }) as Dest), own] : all, tag: own ? `Wants ${short}` : 'Sore', goal: own ? `Pick up ${w.name} (wants ${own.name})` : `Pick up ${w.name}`, priority: 0.6 };
      case 'tender': return { ...base, fragile: 1.8, dests: all, tag: 'Drive gently', goal: `Pick up ${w.name} (drive gently)`, priority: 0.7 };
      default: { const never: never = w.need; return never; }
    }
  };

  const pace = (p: Patient) => {
    const grace = (p.data.need === 'urgent' ? trip + 30 : trip * 2.5 + 45) * mix(1.3, 1, d.hard);
    p.drain = Math.max(0.1, p.comfort - 0.6) / grace;
    p.rideDrain = 0.002 / p.drain;
  };

  const arrive = () => { if (arrived < 0) { arrived = d.t; wave(0).forEach(pace); } };

  const wake = () => {
    if (woken) return;
    woken = true;
    for (const p of wave(1)) { pace(p); d.wake(p); if (p.actor && !p.actor.held) p.actor.act('wave', 2); }
    d.sound('police_radio', 0.7);
    d.radio(rush.again);
    d.tell('Second wave!', rush.againNote, 'warn');
  };

  const check = () => { if (!woken && wave(0).every((p) => p.state !== 'waiting' && p.state !== 'boarding')) d.later(d.free > 0 ? 1 : 4, wake); };

  return {
    start() {
      d.slack = (d.slack ?? 0) - d.spec.work * 0.3;
      who.forEach((w, i) => { const p = d.patient(opts(w, i)); p.drain = Math.min(p.drain, 0.0015); });
      for (const p of d.data.props) d.prop(rush.prop, p.at, p.yaw);
      for (const p of d.data.crowd) d.extra(p, { outfit: rush.outfit, pose: 'cheer', face: d.spec.stop.curb });
    },
    tick() {
      if (arrived < 0 && d.patients.some((p) => dist(d.car, p.stop.lane) < 100)) arrive();
      if (!woken && arrived >= 0 && d.t - arrived > trip + 25) wake();
    },
    boarded(p: Patient) {
      arrive();
      if (!picked[p.data.wave]) { picked[p.data.wave] = true; d.chose(`first${p.data.wave + 1}`, p.data.need); }
      if (own && !pitched) { pitched = true; d.later(5, () => d.radio(fill(rush.own.pitch, { d: own.stop.name }))); }
      check();
    },
    lost: check,
    dropped(p: Patient, to: Dest) {
      if (own && to.id === own.id) {
        if (p.data.need === 'keen') d.bonus += 0.05 / d.patients.length;
        if ((own.room ?? 1) <= 0) for (const q of d.patients) if (q.data.need === 'keen') { q.dests = [...d.care]; q.tag = 'Sore'; q.goal = `Pick up ${q.name}`; }
      }
      if (d.patients.every((q) => q.state === 'done')) d.finish({ title: `${rush.title} cleared`, note: rush.done });
    },
    bars() {
      const done = d.patients.filter((p) => p.state === 'done' || p.state === 'lost').length;
      const room = own ? ` · ${cap(short)}: ${own.room} left` : '';
      return [{ label: woken ? 'Wave 2 of 2' : 'Wave 1 of 2', value: done / d.patients.length, text: `${done}/${d.patients.length} helped${room}`, color: woken ? GOOD : COOL }];
    },
  };
}

export const finale: CallDef<Data> = { kind: 'finale', slot: 'finale', overlap: false, variants: RUSHES.map((r) => r.id), plan, make };
