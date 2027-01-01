import { dist } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Bar, CallDef, Desk, Errand, Icon, Outfit, PlanCtx, Setting, Venue } from '../api.ts';
import { legTime } from '../model.ts';
import { spread } from '../places.ts';
import { find, firstFit, paced } from './common.ts';
import { helperRole } from '../people.ts';

interface Run {
  id: string; trade: 'source' | 'order' | 'fragile'; title: string; cargo: string; icon: Icon;
  from: Setting[]; to: Setting[]; outfit: Outfit; prop: string;
  radio: string; got: string; spill: string; bye: string;
}

const RUNS: Run[] = [
  { id: 'ice', trade: 'source', title: 'Ice pack rush', cargo: 'ice packs', icon: 'bag', from: ['shop', 'food'], to: ['sport', 'green'], outfit: 'athlete', prop: 'box',
    radio: 'The team at {b} needs ice packs. Grab a few nearby or a full load farther off.', got: 'Cold hands, warm heart. That’s in the manual.', spill: 'An ice pack burst. Now it’s just a pack.', bye: 'Ice! The whole bench says thanks. Through chattering teeth.' },
  { id: 'bandages', trade: 'order', title: 'Bandage round', cargo: 'bandages', icon: 'delivery', from: ['shop', 'study'], to: ['dorm', 'study'], outfit: 'student', prop: 'box',
    radio: 'Paper-cut outbreak! Take bandages from {a} to {b} and {c}, in either order.', got: 'Novelty bandages. Dinosaurs only. They insisted.', spill: 'Careful! Those dinosaurs bruise easily.', bye: 'My paper cut has never looked so ferocious.' },
  { id: 'juice', trade: 'fragile', title: 'Juice tower', cargo: 'juice tower', icon: 'food', from: ['food', 'shop'], to: ['green', 'sport', 'plaza'], outfit: 'athlete', prop: 'prop_table_picnic_wood',
    radio: 'Rush a tower of electrolyte juice from {a} to the fun run at {b}. Don’t slosh it.', got: 'Forty cups, one tower, zero lids. Whose idea was this?', spill: 'Slosh! The floor is now very hydrated.', bye: 'Electrolytes! I can feel my knees again!' },
];

interface Data { run: Run; who: string; a: Venue; b: Venue; c: Venue | null; legs: number[] }

const say = (s: string, a: Venue, b: Venue, c?: Venue | null) => s.replace('{a}', a.name).replace('{b}', b.name).replace('{c}', c?.name ?? '');

function lay(c: PlanCtx, run: Run, loose: boolean): Data | null {
  const L = (x: Venue, y: Venue) => c.drive(x.stop.center, y.stop.center);
  const a = find(c, { settings: run.from }, loose);
  if (!a) return null;
  const A = a.stop.center;
  if (run.trade === 'fragile') {
    const b = find(c, { settings: run.to, from: A, near: 250, far: 400, avoid: [A] }, loose);
    return b && { run, who: c.name(helperRole(b.name, run.outfit)), a, b, c: null, legs: [L(a, b)] };
  }
  if (run.trade === 'order') {
    const b = find(c, { settings: run.to, from: A, near: 130, far: 240, avoid: [A] }, loose);
    const e = b && find(c, { settings: run.to, from: A, near: 160, far: 280, avoid: [A, b.stop.center], accept: (v) => dist(v.stop.center, b.stop.center) > 100 && L(b, v) < 320 && L(v, b) < 340 }, loose);
    return b && e ? { run, who: c.name(helperRole(b.name, run.outfit)), a, b, c: e, legs: [L(a, b), L(a, e), L(b, e), L(e, b)] } : null;
  }
  const b = find(c, { settings: run.to, from: A, near: 150, far: 280, avoid: [A] }, loose);
  if (!b) return null;
  const short = c.drive(c.from, A) + L(a, b);
  const e = find(c, { settings: run.from, from: A, near: 140, far: 340, avoid: [A, b.stop.center], accept: (v) => { const x = c.drive(c.from, v.stop.center) + L(v, b) - short; return x > 80 && x < 240 && dist(v.stop.center, b.stop.center) > 100; } }, loose);
  if (!e) return null;
  const other = c.drive(c.from, e.stop.center) + L(e, b), [q, full] = other < short ? [e, a] : [a, e];
  return { run, who: c.name(helperRole(b.name, run.outfit)), a: q, b, c: full, legs: [L(q, b), L(full, b), Math.max(0, c.drive(c.from, full.stop.center) - c.drive(c.from, q.stop.center))] };
}

export const supply: CallDef<Data> = {
  kind: 'supply', slot: 'any', variants: RUNS.map((r) => r.id),
  plan(c) {
    return firstFit(c, 'supply', RUNS, (run, loose) => {
      let data = lay(c, run, loose);
      const size = (q: Data) => q.legs.reduce((s, l) => s + l, 0);
      for (let i = 0; loose && !c.rough && i < 4 && (!data || size(data) > (run.trade === 'order' ? 1100 : 800)); i++) { const q = lay(c, run, true); if (q && (!data || size(q) < size(data))) data = q; }
      if (!data) return null;
      const { a, b, c: e, legs } = data;
      const work = run.trade === 'source' ? legTime(legs[1] + legs[2]) + 6 : run.trade === 'order' ? legTime(legs[1]) + legTime(legs[3]) : legTime(legs[0]) * 1.2 + 6;
      return { kind: 'supply', variant: run.id, title: run.title, venue: a, stop: a.stop, icon: run.icon, radio: say(run.radio, a, b, e), work, end: b.stop.center, data };
    });
  },
  make(d: Desk<Data>) {
    const { run, who, a, b, c, legs } = d.data;
    let loaded = false, cargo = 1, t = 0, par = 0, spillAt = -9, full = false, first = '', got = 0, choosing = false, strap = 0, strapped = false;
    let jobs: Errand[] = [];
    const open = new Map<Venue, Errand>();
    const folk = new Map<Venue, ReturnType<Desk['extra']>>();
    const fragile = run.trade === 'fragile';
    const fresh = () => clamp(1 - Math.max(0, t - par * 0.7) / (par * mix(1.1, 0.9, d.hard)));

    const post = (v: Venue, outfit: Outfit, name?: string) => {
      const [x, y] = spread(d.roads, v.stop, 2, 3);
      folk.set(v, d.extra(x, { outfit, face: v.stop.lane, pose: 'idle', name, role: 'ally', group: v.name }));
      d.prop(run.prop === 'box' || v !== b ? 'box' : run.prop, y, v.stop.yaw);
    };
    const wave = (v: Venue) => { const f = folk.get(v); f?.dismiss('cheer'); folk.delete(v); };
    const load = (v: Venue, secs: number) => {
      for (const j of jobs) j.cancel();
      jobs = []; loaded = true; par = secs; t = 0;
      wave(v); d.sound('pickup', 0.8); d.radio(run.got);
    };
    const spill = (by: number) => {
      cargo = Math.max(0.3, cargo - by * (strapped ? 0.4 : 1));
      if (t - spillAt > 6) { spillAt = t; d.tell(fragile ? 'Sloshed!' : 'Cargo bumped', `${Math.round(cargo * 100)}% left`, 'warn'); d.sound('impact_plastic', 0.5); d.radio(run.spill); }
    };
    const done = (score: number, title: string) => {
      const kit = score >= 0.85 && d.kits < 4;
      if (kit) d.kits++;
      d.sound('collect', 0.8);
      d.finish({ score, title, note: kit ? '+1 first-aid kit' : `${Math.round(cargo * 100)}% of the ${run.cargo} intact`, bye: [who, run.bye] });
    };
    const drop = (v: Venue, text: string, label: string, go: () => void, o: { priority?: number; color?: string } = {}) => {
      open.set(v, d.errand({ text, label, at: v.stop.lane, icon: 'check', ...o, run: () => { open.delete(v); wave(v); go(); } }));
    };

    const deliver = () => drop(b, `Deliver the ${run.cargo} to ${b.name}`, `${b.name} · drop-off`, () => {
      if (fragile) done(0.25 + 0.5 * cargo + 0.3 * fresh(), cargo > 0.85 ? 'Not a drop spilled' : 'Juice delivered');
      else {
        if (!full) d.addTime(fresh() > 0.5 ? 15 : 8);
        done((full ? 0.72 : 0.6) + 0.18 * cargo + 0.15 * fresh() - (full ? 0 : 0.05), full ? 'Full load delivered' : 'Quick load delivered');
      }
    });
    const stopAt = (v: Venue, urgent: boolean) => drop(v, `Drop bandages at ${v.name}`, `${v.name} · ${urgent ? 'urgent' : 'tip'}`, () => {
      if (!first) {
        first = urgent ? 'urgent' : 'tip';
        d.chose('dropOrder', first);
        got = 0.5 * (urgent ? 0.5 + 0.5 * fresh() : 1);
        if (!urgent) d.award(0.04, 'Grateful floor', 'Now the urgent stop');
        else d.tell('Urgent stop covered', 'One more to go', 'good');
        return;
      }
      got += 0.5 * (urgent ? 0.5 + 0.5 * fresh() : 1);
      done(got * (0.6 + 0.4 * cargo) + (first === 'urgent' ? 0.04 : -0.04), 'Bandages delivered');
    }, { priority: urgent ? 0.4 : 1, color: urgent ? WARN : COOL });

    return {
      start() {
        post(a, 'staff');
        post(b, run.outfit, who);
        if (c) post(c, run.trade === 'source' ? 'staff' : run.outfit);
        if (run.trade === 'source' && c) {
          const pick = (v: Venue, big: boolean) => () => {
            full = big; d.chose('source', big ? 'full' : 'quick');
            load(v, legTime(legs[big ? 1 : 0]));
            d.tell(big ? 'Full load aboard' : 'Quick load aboard', `Take it to ${b.name}`, 'good');
            deliver();
          };
          jobs = [
            d.errand({ text: `Collect a few ice packs at ${a.name}`, label: 'Few ice packs · quick, +15s', at: a.stop.lane, icon: run.icon, color: COOL, priority: 1.6, run: pick(a, false) }),
            d.errand({ text: `Collect a full load of ice packs at ${c.name}`, label: 'Full load · best care', at: c.stop.lane, icon: run.icon, color: GOOD, priority: 0.6, run: pick(c, true) }),
          ];
        } else jobs = [d.errand({ text: `Collect the ${run.cargo} at ${a.name}`, at: a.stop.lane, icon: run.icon, run: () => {
          if (run.trade === 'order' && c) {
            load(a, legTime(legs[1]) * 0.9);
            d.tell('Bandages aboard', `${c.name} is urgent`, 'good');
            stopAt(c, true); stopAt(b, false);
          } else { load(a, legTime(legs[0]) * 1.2); choosing = true; d.tell('Juice tower aboard', 'Wait 5s to strap it down, or go now', 'good'); deliver(); }
        } })];
      },
      tick(dt) {
        if (!loaded) return;
        t += dt;
        if (choosing) {
          if (d.feel.speed < 2) { if ((strap += dt) >= 5) { choosing = false; strapped = true; d.chose('juice', 'strap'); d.tell('Strapped down', 'Spills much less', 'good'); } }
          else if (dist(d.car, a.stop.lane) > 20) { choosing = false; d.chose('juice', 'rush'); }
        }
        const s = d.feel.speed < 3 ? 0 : Math.max(d.feel.strain - (fragile ? 0.7 : 1.3), fragile ? (d.feel.speed - 19) / 8 : 0);
        if (s > 0) { const before = cargo; cargo = Math.max(0.3, cargo - s * (fragile ? (strapped ? 0.025 : 0.06) : 0.03) * dt); if (Math.floor(before * 10) > Math.floor(cargo * 10)) spill(0); }
      },
      crashed(force) { if (loaded && t > 2) spill(clamp(force * (fragile ? 0.02 : 0.012), 0.06, 0.25)); },
      bars() {
        if (!loaded) return [];
        const out: Bar[] = [{ label: fragile ? 'Juice left' : 'Cargo', value: cargo, color: cargo > 0.75 ? GOOD : cargo > 0.5 ? WARN : BAD }];
        if (choosing) out.push({ label: 'Strapping down', value: strap / 5, color: GOOD });
        if (run.trade !== 'order' || first !== 'urgent') out.push({ label: fragile ? 'Rush bonus' : run.trade === 'order' ? 'Urgent stop' : 'Ice', value: fresh(), color: COOL });
        return out;
      },
      hint() {
        if (!d.driving) return '';
        if (run.trade === 'source' && !loaded) return `${a.name}: quick, +15s · ${c!.name}: full load, better score`;
        if (run.trade === 'order' && loaded && !first) return `${c!.name} is urgent · ${b.name} first pays a tip`;
        if (choosing) return 'Wait here to strap the tower down, or drive off now';
        if (fragile && loaded) return 'Beat the clock, but brake and turn gently';
        return '';
      },
      advise(bold) {
        if (run.trade === 'source' && !loaded && c) return { to: (bold ? a : c).stop.lane, stop: true, cruise: 21 };
        if (run.trade === 'order' && loaded && c) {
          const v = open.has(c) && open.has(b) ? (bold ? b : c) : [...open.keys()][0];
          return v ? { to: v.stop.lane, stop: true, cruise: bold ? 24 : 19 } : null;
        }
        if (choosing && !bold) return { wait: true };
        return loaded ? paced(d, bold ? 26 : fragile ? 15 : 19, !bold) : null;
      },
    };
  },
};
