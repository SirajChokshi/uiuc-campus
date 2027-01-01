import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { OfficerInfo, PoliceService } from '../../police/api.ts';
import { chaseShown } from '../peaceful-hud/block.ts';

type G = CanvasRenderingContext2D;
type To = (p: XZ) => readonly number[];
export interface Spot { x: number; y: number; a: number; down: boolean }

const TAU = Math.PI * 2, RED = '#ff3b50', BLUE = '#3f7dff', INK = '#080c14';
const NONE: readonly OfficerInfo[] = [];

export const pursuers = (P: PoliceService | undefined): readonly OfficerInfo[] => (chaseShown() && P && P.level > 0 && P.indoorOfficers) || NONE;

export function spread(list: readonly OfficerInfo[], to: To, me: readonly number[], clear: number, gap: number, pin?: (x: number, y: number) => readonly [number, number, ...unknown[]]): Spot[] {
  const out: Spot[] = [];
  list.forEach((o, i) => {
    const { x, z } = o.position, [px, py] = to([x, z]), [fx, fy] = to([x - Math.sin(o.yaw), z - Math.cos(o.yaw)]);
    let [sx, sy] = pin ? pin(px, py) : [px, py];
    let dx = sx - me[0], dy = sy - me[1], d = Math.hypot(dx, dy);
    if (d < 0.01) { dx = Math.cos(i * 2.4); dy = Math.sin(i * 2.4); d = 1; sx = me[0] + dx; sy = me[1] + dy; }
    if (d < clear) { sx = me[0] + (dx / d) * clear; sy = me[1] + (dy / d) * clear; }
    for (let k = 0; k < 4; k++) {
      const q = out.find((o) => Math.hypot(o.x - sx, o.y - sy) < gap - 0.01);
      if (!q) break;
      const bx = q.x - me[0], by = q.y - me[1], r = Math.hypot(bx, by) || 1;
      if (r < clear + gap) {
        const side = bx * (sy - q.y) - by * (sx - q.x) < 0 ? -1 : 1, half = Math.asin(Math.min(1, gap / (2 * r))), t = Math.atan2(by, bx);
        q.x = me[0] + Math.cos(t - side * half) * r; q.y = me[1] + Math.sin(t - side * half) * r;
        sx = me[0] + Math.cos(t + side * half) * r; sy = me[1] + Math.sin(t + side * half) * r;
      } else {
        let ox = sx - q.x, oy = sy - q.y, o = Math.hypot(ox, oy);
        if (o < 0.01) { ox = -by / r; oy = bx / r; o = 1; }
        sx = q.x + (ox / o) * gap; sy = q.y + (oy / o) * gap;
      }
    }
    out.push({ x: sx, y: sy, a: Math.atan2(fx - px, py - fy), down: o.state === 'down' });
  });
  return out;
}

function mark(g: G, s: Spot, r: number, swap: boolean, badge: boolean) {
  g.save(); g.translate(s.x, s.y);
  if (s.down) g.globalAlpha *= 0.5;
  g.save(); g.rotate(s.a);
  g.beginPath(); g.moveTo(0, -r * 1.75); g.lineTo(r * 0.75, -r * 0.45); g.arc(0, 0, r, -0.65, Math.PI + 0.65); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = Math.max(3, r * 0.5); g.strokeStyle = INK; g.stroke();
  g.fillStyle = swap ? BLUE : RED; g.fill();
  g.lineWidth = 1.4; g.strokeStyle = '#f4f6fa'; g.stroke();
  g.restore();
  g.beginPath(); g.arc(0, 0, r - 0.7, -Math.PI / 2, Math.PI / 2); g.closePath();
  g.fillStyle = swap ? RED : BLUE; g.fill();
  if (badge) {
    const k = r / 10;
    g.scale(k, k);
    g.beginPath(); g.moveTo(0, -5.6); g.lineTo(4.6, -3.8); g.lineTo(4.4, 0.4); g.quadraticCurveTo(3.8, 4, 0, 6); g.quadraticCurveTo(-3.8, 4, -4.4, 0.4); g.lineTo(-4.6, -3.8); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 2.2; g.strokeStyle = 'rgba(8,12,20,.55)'; g.stroke();
    g.fillStyle = '#fff'; g.fill();
  }
  g.restore();
}

export function miniPursuers(g: G, ctx: Ctx, to: To, ox: number, oy: number, edge: (x: number, y: number) => readonly [number, number, ...unknown[]], u: number) {
  const list = pursuers(ctx.services.police);
  if (!list.length) return;
  const swap = Math.floor(ctx.time * 3) % 2 === 1;
  spread(list, to, [ox, oy], 14 * u, 11 * u, edge).forEach((s, i) => mark(g, s, 4.4 * u, swap !== (i % 2 === 1), false));
}

export function planPursuers(P: PoliceService | undefined, to: To, me: readonly number[], box: { L: number; R: number; T: number; B: number }): Spot[] {
  const list = pursuers(P);
  if (!list.length) return [];
  const m = 18, pin = (x: number, y: number): [number, number] => [Math.min(Math.max(x, box.L + m), Math.max(box.L + m, box.R - m)), Math.min(Math.max(y, box.T + m), Math.max(box.T + m, box.B - m))];
  return spread(list, to, me, 29, 25, pin);
}

export function drawPlanPursuers(g: G, spots: readonly Spot[]) {
  for (const s of spots) mark(g, s, 10.5, false, true);
}
