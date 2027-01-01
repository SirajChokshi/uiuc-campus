import type { Fighter, MeleeEnd } from '../../../player/api.ts';
import type { Agent } from '../../agent.ts';
import { holdBack, standDown } from '../../entry-foes/truce.ts';
import { bout, holds, taught, verdict, type Outcome } from '../../ntrap/verdict.ts';
import { WORDS } from '../../ntrap/words.ts';
import type { Crowd } from '../../reactions/crowd.ts';
import { fresh } from '../../reactions/lines.ts';

export class Lesson {
  readonly b = bout();
  out: Outcome | null = null;

  swung() { const b = this.b; b.lull = b.unanswered = b.taken = b.passed = 0; }
  landed(damage: number) { this.b.unanswered++; this.b.taken += damage; }
  passed() { this.b.passed++; }

  over(f: Fighter | null): boolean {
    if (!f) return false;
    const b = this.b;
    b.left = f.health / f.maxHealth;
    if (holds(b) || taught(b)) holdBack(f);
    if (f.state !== 'circle' && f.state !== 'approach') return false;
    this.out = verdict(b);
    return !!this.out;
  }

  part(c: Crowd, a: Agent, why: MeleeEnd) {
    if (why !== 'gave_up' && why !== 'escaped') return;
    const out: Outcome = why === 'escaped' ? 'chased' : this.out ?? 'won';
    if (why === 'gave_up') standDown(c);
    if (Math.hypot(a.position.x - c.f.x, a.position.z - c.f.z) > 22) return;
    const text = fresh(c.rng, WORDS[out]), kind = out === 'conceded' ? 'panic' : 'annoyed';
    a.lastSaid = c.now; c.floor(a, 2.6); c.host.quiet(3);
    if (c.out.shout) c.out.shout(a, text, kind); else c.sim.say(a, text, kind);
  }
}
