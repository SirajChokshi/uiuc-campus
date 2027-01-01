import type { MeleeBeat } from '../action/melee-cues.ts';
import type { Cue } from '../action/model.ts';

interface Blow { outcome?: string; guardBroken?: boolean; brokeGuard?: boolean }
interface Due { beat: MeleeBeat; more?: Cue[] }

export class BrokenGuards {
  private owed: 'stagger' | 'down' | null = null;

  hear(e: Blow) { if (e.guardBroken || e.brokeGuard) this.owed = e.outcome === 'stagger' ? 'stagger' : 'down'; }

  fill(told: readonly Due[]): Cue[] {
    const owed = this.owed;
    this.owed = null;
    if (!owed) return [];
    const has = (name: string) => told.some((d) => d.more?.some((c) => c.name === name));
    const cues: Cue[] = [];
    if (!has('melee_guard')) cues.push({ name: 'melee_guard', volume: 1.1, pitch: 0.75 });
    if (owed === 'stagger' && !has('stumble_steps') && !told.some((d) => d.beat.move === 'stagger')) cues.push({ name: 'stumble_steps', volume: 0.8, pitch: 0.95, delay: 0.12 });
    return cues;
  }
}
