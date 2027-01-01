import { distance } from '../util.ts';

export function readout(r: { left: number; shown?(metric: boolean): string }, metric: boolean) {
  return r.shown ? r.shown(metric) : distance(r.left, metric);
}
