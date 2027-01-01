import type { Threat, ThreatKind } from '../../play-jobs/fire/api.ts';
import type { Sim } from '../../play-jobs/fire/sim/sim.ts';

const ABOUT: Record<string, ThreatKind> = {
  'car:engine': 'hazard', 'car:row': 'spread', 'car:foodtruck': 'surge', 'car:cargo': 'stakes',
  'dumpster:alley': 'spread', 'dumpster:grease': 'surge', 'dumpster:gas': 'hazard',
  'tailgate:grill': 'surge', 'tailgate:spread': 'spread', 'tailgate:feast': 'stakes',
};

export function fitsCry(sim: Sim, kind: string, variant: string, t: Threat) {
  const what = ABOUT[`${kind}:${variant}`];
  if (!what) return true;
  if (sim.setbacks > 0 || t.what !== what) return false;
  if (kind === 'tailgate' && variant === 'spread') return sim.chains.filter((k) => k.next >= 0).length > 1;
  return true;
}

const MARGIN = 1.5;

export class Steady {
  private was?: Threat;

  hold(sim: Sim, now: Threat | undefined): Threat | undefined {
    const w = this.was;
    if (!now && w && (w.what === 'hazard' || w.what === 'spread')) {
      const t = sim.threats().find((q) => q.what === w.what && q.at === w.at);
      if (t && this.cost(sim, t) >= t.left - MARGIN) now = t;
    }
    return (this.was = now);
  }

  private cost(sim: Sim, t: Threat) {
    if (t.what === 'hazard') { const h = sim.hazards.find((q) => q.at === t.at); return h ? sim.cost(h.source) : 0; }
    const k = sim.chains.find((q) => q.next === t.at);
    return k ? k.row.reduce((n, i) => n + (sim.cells[i]?.lit ? sim.cost(i) : 0), 0) : 0;
  }
}
