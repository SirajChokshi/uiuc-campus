import type { Interaction, Interactions } from '../../../core/interactions.ts';
import { standStill } from '../../../core/nprompt/spare.ts';
import type { V3 } from '../../../core/physics.ts';

type Prompt = Interaction & { at: V3; radius: number };

const RISE = 2.5;
const score = (i: Interaction, d: number) => (i.priority ?? 0) * 100 - d;
const flat = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
const range = (i: Interaction & { at: V3 }, p: V3) => { const d = flat(i.at, p); return d > (i.radius ?? 2.5) || Math.abs(i.at.y - p.y) > RISE ? Infinity : d; };

export class WayOut {
  private I: Pick<Interactions, 'add' | 'reaches'>;
  private player: () => V3;
  private exits: Prompt[] = [];
  private shown = new Map<Prompt, () => V3>();
  private others: (Interaction & { at: V3 })[] = [];
  constructor(I: Pick<Interactions, 'add' | 'reaches'>, player: () => V3) { this.I = I; this.player = player; }

  add(i: Interaction & { at: V3 | null }): () => void {
    if (i.at && (i.action ?? 'interact') === 'interact') this.others.push(i as Interaction & { at: V3 });
    return this.I.add(i);
  }
  exit(i: Prompt | (Interaction & { at: V3 | (() => V3); radius: number })): () => void {
    if (typeof i.at !== 'function') { this.exits.push(i as Prompt); return this.I.add(i); }
    const x = { ...i, at: i.at() };
    standStill(i.at); this.shown.set(x, i.at); this.exits.push(x);
    return this.I.add(i);
  }

  settle(): () => void {
    const offs: (() => void)[] = [];
    for (const x of this.exits) {
      const near = this.others.filter((o) => (o.priority ?? 0) >= (x.priority ?? 0) && flat(o.at, x.at) <= (o.radius ?? 2.5) + x.radius && Math.abs(o.at.y - x.at.y) <= 2 * RISE);
      if (!near.length) continue;
      const taken = () => {
        if (x.enabled?.() === false) return false;
        const p = this.player(), mine = score(x, range(x, p));
        return near.some((o) => { const d = range(o, p); return d < Infinity && score(o, d) > mine && o.enabled?.() !== false && (o.reach === false || this.I.reaches(p, o.at, o.reach, o)); });
      };
      offs.push(this.I.add({ ...x, at: this.shown.get(x) ?? x.at, action: 'vehicle', priority: -1, enabled: taken }));
    }
    return () => { for (const f of offs) f(); };
  }
}
