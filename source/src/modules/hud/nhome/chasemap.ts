import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { chaseShown } from '../peaceful-hud/block.ts';
import type { MapUnit, PoliceService } from '../../police/api.ts';
import { drawArea, drawMarks, pinMarks } from '../people-map/paint.ts';

type To = (p: XZ) => readonly number[];
const TAU = Math.PI * 2;

const mix = (a: number, b: number, k: number) => Math.round(a + (b - a) * k);

function view(g: CanvasRenderingContext2D, u: MapUnit, to: To) {
  const v = u.view, n = v.length;
  if (n < 6) return;
  const [x, y] = to([u.at.x, u.at.z]);
  let far = 1;
  g.beginPath();
  for (let i = 0; i < n; i += 2) {
    const [px, py] = to([v[i], v[i + 1]]);
    far = Math.max(far, Math.hypot(px - x, py - y));
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.closePath();
  const k = u.near, c = `${mix(96, 255, k)},${mix(170, 176, k)},${mix(255, 60, k)}`;
  const fill = g.createRadialGradient(x, y, 0, x, y, far);
  fill.addColorStop(0, `rgba(${c},${0.6 + k * 0.15})`); fill.addColorStop(1, `rgba(${c},${0.28 + k * 0.15})`);
  g.fillStyle = fill; g.fill();
  g.lineJoin = 'round'; g.lineWidth = 1.2 + k; g.strokeStyle = `rgba(${c},${0.7 + k * 0.3})`; g.stroke();
}

function mark(g: CanvasRenderingContext2D, x: number, y: number, a: number, R: number, kind: MapUnit['kind'], c: string) {
  g.save(); g.translate(x, y); g.rotate(a);
  g.beginPath();
  if (kind === 'block') g.roundRect(-R * 1.7, -R * 0.75, R * 3.4, R * 1.5, 1.5);
  else if (kind === 'car') { g.moveTo(0, -R * 1.55); g.lineTo(R * 1.1, R * 1.1); g.lineTo(0, R * 0.6); g.lineTo(-R * 1.1, R * 1.1); g.closePath(); }
  else { g.moveTo(0, -R * 1.6); g.lineTo(R * 0.7, -R * 0.5); g.arc(0, 0, R * 0.95, -0.65, Math.PI + 0.65); g.closePath(); }
  g.lineJoin = 'round'; g.lineWidth = 3.4; g.strokeStyle = 'rgba(8,10,16,.9)'; g.stroke();
  g.fillStyle = c; g.fill();
  g.lineWidth = 1.3; g.strokeStyle = '#f4f6fa'; g.stroke();
  g.restore();
}

export function drawPolice(g: CanvasRenderingContext2D, ctx: Ctx, P: PoliceService, to: To, t: number, r: number) {
  if (!chaseShown()) return true;
  const s = P.status, M = s?.chart?.();
  if (!s || !M) return false;
  g.save();
  if (P.searching) for (const u of M.units) view(g, u, to);
  drawMarks(g, ctx, P, to, t, r);
  const air = M.air;
  if (air) {
    const [x, y] = to([air.spot.x, air.spot.z]), [ex, ey] = to([air.spot.x + 12, air.spot.z]), R = Math.max(r * 2, Math.hypot(ex - x, ey - y));
    g.beginPath(); g.arc(x, y, R, 0, TAU);
    g.fillStyle = air.sees ? 'rgba(255,90,90,.35)' : 'rgba(255,240,180,.35)'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = air.sees ? '#ff6a74' : '#fff0b4'; g.stroke();
  }
  const since = t - s.foundAt;
  M.units.forEach((u, i) => {
    const [x, y] = to([u.at.x, u.at.z]), [fx, fy] = to([u.at.x - Math.sin(u.yaw), u.at.z - Math.cos(u.yaw)]);
    const R = u.kind === 'foot' ? r * 0.95 : r * 1.3;
    if (u === M.finder && since < 2.2) {
      const k = (since * 1.6) % 1;
      g.beginPath(); g.arc(x, y, R + 3 + k * 12, 0, TAU); g.lineWidth = 2.5; g.strokeStyle = `rgba(255,70,80,${1 - k})`; g.stroke();
    }
    const c = u.empty && u.kind === 'car' ? '#6b7688' : P.searching ? (u.near > 0.5 ? '#ffb43c' : '#5aa8ff') : u.kind === 'block' ? '#ff9a3c' : (Math.floor(t * 4) + i) % 2 ? '#ff3b50' : '#4d8dff';
    mark(g, x, y, Math.atan2(fx - x, y - fy), R, u.kind, c);
  });
  if (air) {
    const [x, y] = to([air.pos.x, air.pos.z]), R = r * 2;
    g.beginPath(); g.arc(x, y, R, 0, TAU); g.fillStyle = 'rgba(10,14,24,.85)'; g.fill();
    g.lineWidth = 1.6; g.strokeStyle = '#f4f6fa'; g.stroke();
    const a = t * 9, cx = Math.cos(a) * R * 0.8, cy = Math.sin(a) * R * 0.8;
    g.beginPath(); g.moveTo(x - cx, y - cy); g.lineTo(x + cx, y + cy); g.moveTo(x + cy, y - cx); g.lineTo(x - cy, y + cx);
    g.lineWidth = 2; g.strokeStyle = Math.floor(t * 4) % 2 ? '#ff5a6a' : '#7fb0ff'; g.stroke();
  }
  g.restore();
  return true;
}

export function offMap(units: readonly MapUnit[], x: number, z: number, out: (u: MapUnit) => boolean, most = 3) {
  const far = (u: MapUnit) => Math.hypot(u.at.x - x, u.at.z - z);
  return units.filter((u) => (!u.empty || u.kind === 'block') && far(u) < 320 && out(u)).sort((a, b) => Number(b.kind === 'block') - Number(a.kind === 'block') || far(a) - far(b)).slice(0, most);
}

export function edgePolice(g: CanvasRenderingContext2D, ctx: Ctx, to: To, edge: (x: number, y: number) => [number, number, boolean], u: number) {
  const P = ctx.services.police, pl = ctx.services.player;
  if (!chaseShown() || !P || !(P.level > 0) || !P.status?.chart || !pl || ctx.services.interiors?.inside) return;
  const at = (m: MapUnit) => { const [x, y] = to([m.at.x, m.at.z]); return edge(x, y); };
  const [ox, oy] = to([pl.position.x, pl.position.z]);
  const put: number[] = [];
  for (const m of offMap(P.status.chart().units, pl.position.x, pl.position.z, (q) => at(q)[2], 6)) {
    const [x, y] = at(m);
    let clash = put.length >= 6;
    for (let i = 0; i < put.length && !clash; i += 2) clash = Math.hypot(put[i] - x, put[i + 1] - y) < 12 * u;
    if (clash) continue;
    put.push(x, y);
    const a = Math.atan2(x - ox, oy - y), R = 4.6 * u;
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.moveTo(0, -R * 1.2); g.lineTo(R, R * 0.7); g.lineTo(-R, R * 0.7); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(8,10,16,.9)'; g.stroke();
    g.fillStyle = m.kind === 'block' ? '#ff9a3c' : P.searching ? '#5aa8ff' : Math.floor(ctx.time * 4) % 2 ? '#ff3b50' : '#4d8dff'; g.fill();
    g.restore();
  }
  pinMarks(g, ctx, P, to, edge, u, put);
}

export function searchRing(g: CanvasRenderingContext2D, ctx: Ctx, to: To, k: number) {
  if (drawArea(g, ctx, to, k, false)) return true;
  const P = ctx.services.police, a = P?.searchArea;
  if (!chaseShown() || !P?.status?.chart || !a || !(a.radius > 0)) return false;
  const [x, y] = to(a.at), r = a.radius * k, done = Math.min(1, P.escape ?? 0), glow = 0.5 + 0.5 * Math.sin(ctx.time * 3);
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, TAU);
  g.fillStyle = `rgba(255,96,48,${0.16 - done * 0.08})`; g.fill();
  g.lineWidth = 5; g.strokeStyle = 'rgba(20,8,4,.55)'; g.stroke();
  g.lineWidth = 2.4; g.strokeStyle = `rgba(255,${140 + glow * 50},70,1)`; g.stroke();
  if (done > 0.01) { g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + done * TAU); g.lineWidth = 3; g.strokeStyle = '#6fe09c'; g.stroke(); }
  g.beginPath(); g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4); g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4);
  g.lineWidth = 2.2; g.strokeStyle = 'rgba(255,176,112,.9)'; g.stroke();
  g.restore();
  return true;
}
