import type { Action } from '../input.ts';
import type { ActivePrompt, Interaction } from '../interactions.ts';
import { runOf, theftBlocked } from '../peaceful-theft/guard.ts';
import type { V3 } from '../physics.ts';

type Best = Map<Action, { item: Interaction; score: number }>;
const still = new WeakSet<() => V3>();
export const standStill = (at: () => V3) => { still.add(at); };
const fixed = (i: Interaction) => (typeof i.at !== 'function' ? i.at || null : still.has(i.at) ? i.at() : null);
type Judge = { reaches?(from: V3, to: V3, o?: object, key?: object): boolean };
const label = (i: Interaction) => (typeof i.label === 'function' ? i.label() : i.label);
const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

export class Spares {
  private byRun = new Map<() => void, Interaction>();
  private copies = new Set<Interaction>();
  private rows = new Set<Interaction>();

  add(i: Interaction) {
    const at = fixed(i);
    if (!at) return;
    if ((i.action ?? 'interact') === 'interact') {
      if (typeof i.at === 'function') this.rows.add(i);
      else if (!this.byRun.has(runOf(i))) this.byRun.set(runOf(i), i);
      return;
    }
    if (typeof i.at === 'function') {
      for (const r of this.rows) if (runOf(r) === runOf(i) && gap(fixed(r)!, at) < 0.5) { this.copies.add(i); break; }
      return;
    }
    const first = this.byRun.get(runOf(i)), was = first && fixed(first);
    if (was && gap(was, at) < 0.5) this.copies.add(i);
  }
  delete(i: Interaction) {
    this.copies.delete(i); this.rows.delete(i);
    if (this.byRun.get(runOf(i)) === i) this.byRun.delete(runOf(i));
  }

  private settle(best: Best, pos: V3, judge: Judge): ActivePrompt | undefined {
    if (!this.copies.size || best.size < 2) return;
    const main = best.get('interact'), m = main && fixed(main.item);
    if (!m) return;
    for (const i of this.copies) {
      const at = fixed(i)!, d = gap(at, pos), key = i.action!, held = best.get(key), o = held && fixed(held.item);
      if (!o || held.item === i || d > (i.radius ?? 2.5) || Math.abs(at.y - pos.y) > 2.5) continue;
      if (gap(o, m) > 0.5 || d >= gap(m, pos) || (i.enabled && !i.enabled()) || theftBlocked(i)) continue;
      const reach = (i as { reach?: object | false }).reach;
      if (reach !== false && judge.reaches && !judge.reaches(pos, at, reach, i)) continue;
      best.set(key, { item: i, score: held.score });
      return { action: key, item: i, label: label(i) };
    }
  }

  tidy(list: ActivePrompt[], best: Best, pos: V3, judge: Judge) {
    if (!this.copies.size || list.length < 2) return list;
    const won = this.settle(best, pos, judge);
    return this.once(won ? list.map((p) => (p.action === won.action ? won : p)) : list);
  }
  private once(list: ActivePrompt[]) {
    if (!this.copies.size || list.length < 2) return list;
    const main = list.find((p) => p.action === 'interact');
    return main ? list.filter((p) => !(this.copies.has(p.item) && (runOf(p.item) === runOf(main.item) || p.label === main.label))) : list;
  }
}
