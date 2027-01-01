import { street } from '../../../core/hillclimb/walkin-street.ts';
import type { Agent } from '../agent.ts';

export function every(a: Agent, alarmed: boolean, onFoot: boolean) {
  const n = usual(a, alarmed, onFoot);
  return street.stroll && !alarmed && a.dist > street.stroll ? Math.min(n * 2, 20) : n;
}

function usual(a: Agent, alarmed: boolean, onFoot: boolean) {
  const d = a.dist, st = a.state;
  if (alarmed) return 1;
  if (d < 70 && a.mind?.act) return d < 30 || a.mind.act.go ? 1 : d < 60 ? 3 : 5;
  const idle = st !== 'walk' && st !== 'cross' && st !== 'greet';
  if (d < 16) return idle && d > 12 && st !== 'wait' ? 3 : 1;
  if (st === 'sit') return 10;
  if (d < 30) return idle ? 4 : st === 'cross' ? 1 : 2;
  const n = d < 60 ? 5 : d < 100 ? (onFoot ? 8 : 9) : 15;
  return d < 75 && !idle && (a.pace > 2.2 || (onFoot && a.edge?.corridor?.spine)) ? 3 : n;
}
