import { lower as lowerAll, lowerFirst } from '../hard-play-firesweep/words.ts';
import { BAD, GOOD, GREY, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import type { Behaviour, Crew, SimEvent } from '../api.ts';
import { CHIEF } from '../chain/lines.ts';
import { voice } from './hard-fire-triage/voice.ts';
import { settleCall } from '../people.ts';
import { noteOf, rank, type Ranked } from './order.ts';

const lower = lowerFirst;
const task = (t: Ranked) => (t.what === 'victim' ? lower(t.note?.bar ?? t.label) : `save the ${lowerAll(t.note?.bar ?? t.label)}`);
const effort = (cost: number) => (cost < 2.3 ? 'quick' : cost < 4 ? 'medium' : 'slow');

export function live(crew: Crew): Behaviour {
  const { sim, shift, call } = crew;
  settleCall(call, crew.ctx?.services?.characters, sim.victims);
  const decoy: string | undefined = sim.cells[0]?.spec.extra?.decoy;
  const keys = sim.cells.map(() => ({}));
  let list: Ranked[] = [], age = 1, wasted = 0, scolded = false, cleared = false, engaged = false;

  const refresh = () => { list = rank(sim, crew.dousing ? crew.aim?.i ?? -1 : -1); age = 0; };
  const top = () => (list[0] && !list[0].hopeless ? list[0] : undefined);
  const name = (t: Ranked) => t.note?.bar ?? t.label;
  const spotName = (i: number) => (sim.cells[i].spec.extra?.proper ? `the ${sim.cells[i].label}` : lower(sim.cells[i].label));

  refresh();

  const quip = (who: string, text?: string) => { if (text) shift.chat(who, text, -1.5); };

  function react(e: SimEvent): boolean {
    refresh();
    voice(crew, e);
    switch (e.type) {
      case 'saved': case 'lost': {
        const n = noteOf(sim.stakes.find((s) => s.at === e.at && s.what === e.what));
        if (!n?.won || !n.lost) return false;
        if (e.type === 'saved') {
          shift.sound('splash_big', 0.6);
          const t = top();
          shift.award(shift.c.pay * 0.03, n.won, GOOD, t ? `Next, ${task(t)}` : '');
          quip(call.lines.who, n.cheer);
        } else { shift.alarm(n.lost, e.what, 'wreck_ignite'); quip(call.lines.who, n.groan); }
        return true;
      }
      case 'caught': return sim.stakes.some((s) => s.catches === e.at && s.state === 'lost' && noteOf(s)?.lost);
      case 'out':
        if (e.at === 0 && top()) { shift.panel.callout('Big one out', WARN, `Now ${task(top()!)}`); return true; }
        return false;
      default: return false;
    }
  }

  return {
    arrive: refresh,
    on: react,
    tick(dt) {
      if ((age += dt) > 0.25) refresh();
      if (!engaged && sim.t > 0) {
        engaged = true;
        const t = top();
        if (t && crew.onScene > 2.2) { const say = task(t); shift.panel.callout(say[0].toUpperCase() + say.slice(1), BAD, 'Top priority', true); shift.sound('notify', 0.6); }
      }
      const t = top();
      if (t) {
        wasted = crew.dousing && crew.aim?.i === 0 ? wasted + dt : Math.max(0, wasted - dt * 0.5);
        if (!scolded && wasted > 1.5 && decoy) {
          scolded = true;
          shift.panel.callout('That can wait!', WARN, `Instead, ${task(t)}`);
          shift.sound('notify', 0.7);
          shift.say(CHIEF, `${decoy}. Go ${task(t)}!`);
        }
      } else if (!list.length && !cleared && sim.burning && sim.t > 0) {
        cleared = true;
        if (!sim.setbacks) shift.later(1.6, () => { if (crew.call === call && sim.burning && !shift.closing) shift.chat(CHIEF, 'Priorities handled. Now mop up the show-off.', -1); });
      }
    },
    goal() {
      const t = top();
      if (t) {
        return t.note?.goal ?? t.label;
      }
      if (list.length) return 'Put out the fires';
      if (sim.cells[0]?.lit) return `Now douse the ${lower(sim.cells[0].label)}`;
      return sim.burning ? 'Mop up the last flames' : undefined;
    },
    hint() {
      const t = top(), aim = crew.aim;
      if (!t) return undefined;
      const why = t.note?.why ?? t.label;
      if (!aim) return why;
      if (aim.i === t.at) return t.what === 'victim' ? 'Hold [E] to beat it down and open a way out' : `Hold [E] · ${why}`;
      if (aim.i === 0 && decoy) return `${decoy}. [H] switch to ${spotName(t.at)}`;
      return `[H] switch to ${spotName(t.at)}. ${why}`;
    },
    bars(bars) {
      if (!list.length) return bars;
      const aim = crew.aim?.i ?? -1;
      const labels = new Set(sim.threats().map((t) => t.label));
      const out = bars.filter((b) => !labels.has(b.label)).map((b) => {
        if (aim < 0 || !b.label.startsWith('▸')) return b;
        const mine = list.find((t) => t.at === aim);
        return { ...b, text: mine ? `${Math.max(1, Math.ceil(mine.cost))}s spray` : 'can wait', color: mine ? b.color : GREY };
      });
      list.slice(0, 3).forEach((t, i) => {
        const hot = i === 0 && !t.hopeless;
        out.push({
          label: `${i + 1}. ${name(t)}${t.at === aim ? ' ◂' : ''}`,
          value: t.share, color: t.hopeless ? GREY : hot ? BAD : WARN, urgent: hot && t.left < t.cost + 3,
          text: `${Math.ceil(t.left)}s · ${effort(t.cost)}`,
        });
      });
      return out;
    },
    paint(fx) {
      const t = top();
      for (const r of list) {
        if (r.hopeless || r.what !== 'stakes' || !r.note?.icon) continue;
        const o = crew.spots[r.note.over ?? r.at];
        if (o) crew.mark(keys[o.i], { x: o.src.x, y: o.src.y + (sim.cells[o.i].lit ? 5 : 2.4), z: o.src.z }, r.note.icon);
      }
      if (t) {
        const s = crew.spots[t.at];
        if (crew.aim !== s) fx.frame(s.src.x, s.src.y + 0.8, s.src.z, 2.6 + Math.sin(crew.onScene * 6) * 0.25, BAD, false);
      }
    },
  };
}
