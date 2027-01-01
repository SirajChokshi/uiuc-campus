import type { ActivityInfo } from '../activities/api.ts';
import { body } from './look/marks.ts';
import { onDemand, retired, type Spot } from './places.ts';

export const MAX_REPLAYS = 3;

export function replayable(a: ActivityInfo): boolean {
  return !retired(a) && (typeof a.repeatable === 'boolean' ? a.repeatable : !onDemand(a));
}

export const isReplay = (s: Spot) => !!s.done && s.cat === 'activity';

export const yields = (s: Spot) => isReplay(s) && !(s.activity && onDemand(s.activity));

export function drawReplay(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) {
  body(g, x, y, r, '#141b26');
  g.beginPath(); g.arc(x, y, r - 0.8, 0, Math.PI * 2);
  g.lineWidth = 1.8; g.strokeStyle = c; g.stroke();
  g.beginPath(); g.moveTo(x - r * 0.45, y + r * 0.03); g.lineTo(x - r * 0.13, y + r * 0.34); g.lineTo(x + r * 0.46, y - r * 0.32);
  g.lineWidth = r * 0.26; g.lineJoin = g.lineCap = 'round'; g.stroke();
}
