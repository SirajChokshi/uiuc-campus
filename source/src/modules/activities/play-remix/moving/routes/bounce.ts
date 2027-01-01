import { peacefulJobs } from '../../../peaceful-missions/jobs/variants.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { WARN } from '../../../packs/jobs/panel.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import type { Cargo } from '../api.ts';
import { ACORNS, BALLOONS, LUGGAGE } from './cargo.ts';
import { beside, roadAt } from './fork.ts';
import { forkedKind, type Run, type Variant } from './run.ts';

interface Shed { cargo: Cargo; prop: string; label: string; drift: number; life: number; worth: number; lines: string[]; gone: string }

function escape(run: Run, o: Shed): { at: XZ; drift: XZ } | null {
  const { h } = run, p = run.b!.path;
  const here = p.sample(run.s), mine = (h.here[0] - here.at[0]) * -here.dz + (h.here[1] - here.at[1]) * here.dx;
  const lead = clamp(h.motion.speed * 3, 34, 50), side = mine > 0.5 ? -1 : 1;
  let spare: { at: XZ; drift: XZ } | null = null;
  for (let s = run.s + lead; s < Math.min(run.s + lead + 40, p.length - 60); s += 8) {
    if (kit.bendAt(p, s + 10, 20) > 0.15) continue;
    const q = p.sample(s), hit = roadAt(h.roads, q.at, q.dx, q.dz);
    if (!hit || hit.dist > 2) continue;
    const x = side * (hit.road.width / 2 - 0.3);
    const at = beside(p, s, x), to = beside(p, s + 25, x), d = dist(at, to) || 1;
    const e = { at, drift: [((to[0] - at[0]) / d) * o.drift, ((to[1] - at[1]) / d) * o.drift] as XZ };
    if (Math.abs(x - mine) >= 6.8) return e;
    spare ??= e;
  }
  return spare;
}

function shedding(o: Shed, run: Run) {
  const { h } = run;
  let out = 0, back = 0, lost = 0, cool = 0, calm = false;
  const shed = () => {
    const b = run.b;
    if (!b || cool > 0 || out >= 3 || b.path.length - run.s < 110 || h.spills.some((q) => q.live)) return false;
    const e = escape(run, o);
    if (!e) { cool = 1; return false; }
    cool = 6; out++;
    h.addTime(5);
    h.spill(run.p, { prop: o.prop, label: o.label, worth: o.worth, ...e, chase: true, life: o.life, line: o.lines[(out - 1) % o.lines.length],
      got: () => { back++; },
      missed: () => { lost++; if (run.p.state === 'aboard') h.sh.panel.callout(o.gone, WARN, `${o.label} gone for good`, true); } });
    return true;
  };
  return {
    tick(dt: number) {
      cool -= dt;
      if (!run.b) return;
      if (!calm && run.side === 'long' && run.s > run.b.gate.s + (run.b.to - run.b.gate.s) * 0.25) calm = shed() || run.s > run.b.to;
    },
    struck() { if (!shed()) h.hurt(run.p, o.worth, 'Shaken loose!'); return true; },
    bars: () => (out ? [{ label: 'Chased down', value: back / out, text: `${back}/${out}`, color: lost ? WARN : undefined }] : []),
    pilot() {
      const q = h.spills.find((z) => z.live);
      if (!q || h.style === 'careless') return undefined;
      const v = h.sh.ride, ahead = -((q.p[0] - h.here[0]) * Math.sin(v.yaw) + (q.p[1] - h.here[1]) * Math.cos(v.yaw));
      const b = run.b!, t = b.path.project(q.p, run.s - 10, run.s + 120), c = b.path.sample(t.s);
      if (ahead < -4 || t.d > 10) return { goal: run.p.to.lane, stop: true, cruise: 14 };
      const x = (q.p[0] - c.at[0]) * -c.dz + (q.p[1] - c.at[1]) * c.dx, pts: XZ[] = [];
      for (let s = run.s + 6; s < Math.min(b.path.length, t.s + 60); s += 6) pts.push(beside(b.path, s, x * 0.5 * clamp(1 - (Math.abs(s - t.s) - 6) / 35)));
      return pts.length > 2 ? { goal: pts[pts.length - 1], path: pts, stop: false, cruise: 10.5, moment: 'chase' } : undefined;
    },
    end() { if (out) h.chose(`chased ${back}/${out}`); },
  };
}

function variant(o: Shed, v: Pick<Variant, 'title' | 'pitch' | 'short' | 'long' | 'said' | 'praise' | 'hazards'>): Variant {
  return {
    ...v, cargo: [o.cargo], fork: { wide: true }, count: 3, sting: 1,
    tips: ['bumps shake pieces loose', 'longer and calmer'],
    bonus: 0.1, tip: 0.08, steady: 0.06, steadyPraise: 'All present', extra: 5,
    expect: ({ n }) => ({ short: [0.95, n * 1.5], long: [0.98, 4] }),
    live: (run) => shedding(o, run),
  };
}

export const bounce = forkedKind('routes-bounce', ['open', 'mid'], {
  acorns: variant({ cargo: ACORNS, prop: 'acorn', label: 'Giant acorn', drift: 2.5, life: 14, worth: 0.16, gone: 'Rolled away',
    lines: ['An acorn is escaping! After it!', 'Look at it roll! Catch it!', 'That one’s heading for the squirrels!'] },
  { title: 'Runaway acorns', pitch: 'Risk the bumpy shortcut and chase what bounces off, or go round', short: 'Bumpy shortcut', long: 'Calm detour',
    said: ['Bumps and acorns. What could go wrong?', 'The calm way. Stay put, little acorns.'], praise: 'Acorn wrangler', hazards: ['bump'] }),
  balloons: variant({ cargo: BALLOONS, prop: 'balloons', label: 'Balloons', drift: 2, life: 14, worth: 0.16, gone: 'Floated off',
    lines: ['The balloons are free! Follow them!', 'Catch that bunch before it’s in orbit!', 'My hopeful knot failed!'] },
  { title: 'Balloons adrift', pitch: 'Cut through the roadworks and chase strays, or take the breezy long way', short: 'Roadworks cut', long: 'Long way round',
    said: ['Through the cones we go. Hold on, balloons!', 'Nice and easy. Nobody float away.'], praise: 'Party on track', hazards: ['works', 'bump'] }),
  luggage: variant({ cargo: LUGGAGE, prop: 'suitcase', label: 'Suitcase', drift: 3, life: 14, worth: 0.16, gone: 'Lost luggage',
    lines: ['Suitcase making a run for it!', 'It’s racing us down the street! Get it!', 'That bag has places to be!'] },
  { title: 'Runaway luggage', get pitch() { return peacefulJobs() ? 'Take the rough shortcut and round up strays, or cruise the long way' : 'Take the rough shortcut and run down strays, or cruise the long way'; }, short: 'Rough shortcut', long: 'Easy cruise',
    said: ['Shortcut through the rough stuff. Brave bags.', 'Cruising. The bags appreciate it.'], praise: 'No bags lost', hazards: ['bump', 'works'] }),
});
