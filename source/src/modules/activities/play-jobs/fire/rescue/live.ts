import { lower } from '../hard-play-firesweep/words.ts';
import { BAD, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { RANGE, type Behaviour, type Crew, type SimEvent, type Threat } from '../api.ts';
import type { Dressing } from './layout.ts';
import { settleCall } from '../people.ts';
import { holdUntil, type After } from './timing.ts';
import { partOf } from './victims.ts';
import { feeding, mayLure, switchAfter } from '../../../play-fix/fire/rescue.ts';

const WHERE = { door: 'in the doorway', cornered: 'cornered', car: 'stuck in car', roof: 'on the roof' } as const;

export function liveRescue(crew: Crew): Behaviour {
  settleCall(crew.call, crew.ctx?.services?.characters, crew.sim.victims);
  const { sim, shift: sh, call } = crew, after = call.recipe.extra?.after as After | undefined;
  const hold = after ? holdUntil(sim, after) : undefined;
  let waiting = !!after, lured = false;

  for (const d of (call.recipe.extra?.dressing ?? []) as Dressing[]) {
    if (crew.ctx.assets?.get?.(d.model)) crew.prop(d.form, d.at, d.yaw, d.model);
  }
  for (const v of sim.victims) { const car = v.car !== undefined ? crew.spots[v.car]?.vehicle : undefined; if (car && v.how === 'roof') car.indicator = null; }

  const held = (t: Threat) => waiting && t.what === 'stakes' && t.at === sim.stakes[after!.stakes]?.at;
  const urgent = (): Threat | undefined => {
    const th = sim.threats().filter((t) => !held(t));
    return th.find((t) => t.what === 'victim' || t.what === 'stakes') ?? th[0];
  };
  const label = (i: number) => lower(sim.cells[i]?.label ?? 'fire');
  const on = (t: Threat) => {
    const a = crew.aim?.i;
    if (a === undefined) return false;
    if (t.what === 'victim') return sim.victims[t.who!].blockers.includes(a);
    if (t.what === 'hazard') return a === t.at || sim.hazards.some((h) => h.at === t.at && h.source === a);
    if (t.what === 'spread') return a === t.at || sim.chains.some((k) => k.next === t.at && k.from === a);
    return a === t.at;
  };
  const todo = (t: Threat) => {
    switch (t.what) {
      case 'victim': return `Beat down the ${label(t.at)} to free ${sim.victims[t.who!].name}`;
      case 'stakes': return `Douse the ${label(t.at)} to ${t.label.charAt(0).toLowerCase()}${t.label.slice(1)}`;
      case 'hazard': { const h = sim.hazards.find((q) => q.at === t.at); return `Finish off the ${label(h?.source ?? t.at)} before the ${label(t.at)} blows`; }
      case 'spread': return `Soak the ${label(t.at)} to stop the spread`;
      case 'surge': return `Keep water on the ${label(t.at)}`;
      default: { const never: never = t.what; return never; }
    }
  };

  return {
    tick() {
      if (!lured && crew.aim) {
        if (crew.aim.i === 0 || !mayLure(crew) || !sim.cells[0].lit || crew.spraying || sim.water > 0) lured = true;
        else if (crew.spots[0].dist <= RANGE) { lured = true; crew.aimAt(0); }
      }
      if (hold?.()) {
        waiting = false;
        const st = sim.stakes[after!.stakes];
        crew.send('fire:warn', { at: crew.spots[st.at].src, what: 'stakes', label: st.what });
        sh.later(1.3, () => { if (crew.sim === sim && st.state === 'live' && crew.aim?.i !== st.at) { sh.alarm('Switch now!', `${st.what}: hit the ${label(st.at)}`, 'timer_tick'); } });
      }
    },
    on(e: SimEvent) {
      if (e.type === 'freed' || e.type === 'fled') {
        const v = sim.victims[e.who], next = sim.victims.find((q) => q !== v && sim.active(q));
        if (e.type === 'freed') {
          sh.sound('cheer', 0.6);
          sh.award(sh.c.pay * 0.06, `${v.name} is free!`, GOOD, next ? `Now ${next.name}!` : switchAfter(sim, v, after) ? 'Switch targets!' : '');
        } else {
          sh.panel.callout(partOf(v)?.escape ?? `${v.name} got out alone`, WARN, `${v.name} is fine · No rescue bonus`);
          sh.sound('ooh', 0.6);
        }
        return true;
      }
      return false;
    },
    goal() {
      const t = urgent();
      if (!t) return sim.burning ? 'Mop up the last flames' : 'Make sure everyone is clear';
      if (t.what === 'victim') { const v = sim.victims[t.who!]; return sim.victims.length > 1 ? `Free ${v.name} ${v.how === 'door' ? 'at the door' : 'by the wall'}` : call.lines.goal; }
      if (t.what === 'stakes') return t.label;
      if (t.what === 'hazard') return `Stop the ${label(t.at)} blowing`;
      return t.what === 'spread' ? 'Stop the fire spreading' : undefined;
    },
    hint() {
      const t = urgent();
      if (!t || !crew.aim) return undefined;
      if (!on(t)) return `[H] Switch · ${todo(t)}`;
      const feed = feeding(crew, t);
      if (feed) return feed;
      if (t.what === 'victim' && sim.hazards.some((h) => h.source === t.at && h.state === 'live')) return `Hold [E] · Free ${sim.victims[t.who!].name} and finish this fire`;
      if (t.what === 'victim') return switchAfter(sim, sim.victims[t.who!], after) ? `Hold [E] · Switch away once ${sim.victims[t.who!].name} is free` : `Hold [E] · Just beat it down enough for ${sim.victims[t.who!].name}`;
      return `Hold [E] · ${todo(t)}`;
    },
    bars(bars: Bar[]) {
      const th = sim.threats(), mine = new Set(th.map((t) => t.label));
      const keep = bars.filter((b) => !mine.has(b.label));
      const show = th.filter((t) => !held(t)).slice(0, 3).map((t): Bar => {
        const v = t.who !== undefined ? sim.victims[t.who] : undefined, hot = t.share < 0.35;
        return { label: v ? `${v.name} ${WHERE[v.how]}` : t.label, value: t.share, color: hot ? BAD : WARN, urgent: hot, text: `${Math.ceil(t.left)}s` };
      });
      return [...keep, ...show];
    },
  };
}
