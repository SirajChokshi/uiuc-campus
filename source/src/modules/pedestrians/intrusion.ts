
import { intrusionOf, PEOPLE, type Rooms } from '../../core/intrusion.ts';
import type { Agent } from './agent.ts';

interface Crowd { agents: Agent[]; npcs: Agent[]; far?: { wakeWhere(test: (a: Agent) => boolean): void } }
interface Drawn { release(a: Agent): void; refresh(): void }

const TALL = 1.7;

export class Sheltered {
  private hidden = new Set<Agent>();
  private crowd: Crowd;
  private view: Drawn;
  constructor(ctx: object, crowd: Crowd, view: Drawn) {
    this.crowd = crowd; this.view = view;
    intrusionOf(ctx).join('people', (r) => this.sweep(r));
  }

  private out(a: Agent, R: Rooms) {
    const p = a.position;
    return !a.npc?.indoor && R.near(p.x, p.y, p.z, TALL) && !!R.room(p.x, p.y, p.z, TALL, PEOPLE);
  }

  sweep(R: Rooms | null) {
    let back = false;
    for (const a of this.hidden) if (!R || !a.alive || !this.out(a, R)) { a.sheltered = false; this.hidden.delete(a); back ||= a.alive; }
    if (R) this.crowd.far?.wakeWhere((a) => this.out(a, R));
    if (R) { this.take(this.crowd.agents, R); this.take(this.crowd.npcs, R); }
    if (back) this.view.refresh();
    return this.hidden.size;
  }

  private take(list: Agent[], R: Rooms) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.sheltered || !this.out(a, R)) continue;
      a.sheltered = true; this.hidden.add(a); this.view.release(a);
    }
  }
}
