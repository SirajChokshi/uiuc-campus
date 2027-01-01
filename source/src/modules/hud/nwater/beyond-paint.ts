import type { XZ } from '../../../core/data.ts';
import { polyPath } from '../atlas.ts';
import { FONT, label, type ToScreen } from '../draw.ts';
import { SIGN, TINT } from '../indoor/paint.ts';
import { isCore, isWay, type FloorPlan, type PlanRoom, type PlanWay } from '../indoor/plan.ts';
import { beyondOf, litBeyond, litFirst, type Beyond } from './beyond.ts';

type G = CanvasRenderingContext2D;
type Pointed = { room?: PlanRoom; way?: PlanWay } | undefined;
const INK = '#d8ccff';

const arts = new WeakMap<Beyond, { fills: [string, Path2D][]; all: Path2D; dests: Path2D }>();
function artOf(B: Beyond) {
  let a = arts.get(B);
  if (a) return a;
  const fills = new Map<string, Path2D>(), all = new Path2D(), dests = new Path2D();
  for (const r of B.rooms) {
    const c = TINT[r.use];
    if (!fills.has(c)) fills.set(c, new Path2D());
    polyPath(r.poly, fills.get(c)); polyPath(r.poly, all);
  }
  for (const r of B.of.keys()) polyPath(r.poly, dests);
  arts.set(B, (a = { fills: [...fills], all, dests }));
  return a;
}

export function drawBeyond(g: G, p: FloorPlan, k: number, pointed: Pointed[]) {
  const B = beyondOf(p);
  if (!B) return;
  const A = artOf(B), px = 1 / k;
  g.save();
  g.lineJoin = 'round';
  g.fillStyle = '#151c29'; g.fill(A.all);
  g.globalAlpha = 0.5;
  for (const [c, path] of A.fills) { g.fillStyle = c; g.fill(path); }
  g.globalAlpha = 0.16; g.fillStyle = SIGN.door.c; g.fill(A.dests);
  g.globalAlpha = 1;
  g.strokeStyle = 'rgba(170,188,215,.28)'; g.lineWidth = px; g.stroke(A.all);
  g.strokeStyle = 'rgba(190,170,255,.7)'; g.lineWidth = 1.4 * px; g.stroke(A.dests);
  const lit = litFirst(p, pointed);
  if (lit.length) {
    const path = new Path2D();
    for (const r of lit) polyPath(r.poly, path);
    g.fillStyle = 'rgba(255,140,80,.32)'; g.fill(path);
    g.strokeStyle = 'rgba(255,160,110,.95)'; g.lineWidth = 2 * px; g.stroke(path);
  }
  g.restore();
}

export function linkBeyond(g: G, p: FloorPlan, to: ToScreen, pick: { t: { room?: PlanRoom; way?: PlanWay; at: XZ }; leg: { way?: PlanWay } } | null, c: string) {
  const way = pick?.leg.way;
  if (!pick || !way?.beyond || !litBeyond(p, pick.t).length) return;
  const [ax, ay] = to(way.at), [bx, by] = to(pick.t.at);
  g.save();
  g.setLineDash([3, 7]); g.lineCap = 'round'; g.lineWidth = 2.5; g.strokeStyle = c;
  g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  g.restore();
}

function lines(s: string, most: number) {
  const w = s.split(' ');
  if (w.length < 2 || s.length <= most) return [s];
  const n = s.length > most * 2 && w.length > 3 ? 3 : 2, out: string[] = [];
  let cur = '';
  for (const q of w) {
    if (cur && out.length < n - 1 && (cur.length + q.length + 1) > Math.max(most * 0.8, s.length / n + 3)) { out.push(cur); cur = q; } else cur = cur ? `${cur} ${q}` : q;
  }
  out.push(cur);
  return out;
}

interface Sheet { g: G; to: ToScreen; k: number; W: number; H: number; free: (x0: number, y0: number, x1: number, y1: number) => boolean }

const widths = new Map<string, number>();
function width(g: G, s: string, wt: number, sz: number) {
  const key = `${wt}|${sz}|${s}`;
  let v = widths.get(key);
  if (v === undefined) { g.font = `${wt} ${sz}px ${FONT}`; v = g.measureText(s).width; if (widths.size > 2000) widths.clear(); widths.set(key, v); }
  return v;
}

function put(S: Sheet, text: string[], x: number, y: number, wt: number, sz: number, c: string, reach: number, force: boolean, out: (() => void)[]) {
  const tw = Math.max(...text.map((q) => width(S.g, q, wt, sz))) / 2 + 3, lh = sz + 2, th = (text.length * lh) / 2 + 1;
  const tries: [number, number][] = [[0, 0]];
  for (let d = 8; d <= reach; d += 8) tries.push([0, d], [0, -d]);
  if (force) for (let d = 12; d <= reach * 1.5; d += 12) tries.push([d, 0], [-d, 0], [d, d * 0.7], [-d, d * 0.7], [d, -d * 0.7], [-d, -d * 0.7]);
  const spot = tries.find(([i, j]) => S.free(x + i - tw, y + j - th, x + i + tw, y + j + th)) ?? (force ? [0, 0] : null);
  if (!spot) return false;
  out.push(() => text.forEach((q, i) => label(S.g, q, x + spot[0], y + spot[1] + (i - (text.length - 1) / 2) * lh, wt, sz, c)));
  return true;
}
const seen = (S: Sheet, x: number, y: number) => x > 0 && y > 0 && x < S.W && y < S.H;

export function nameDests(p: FloorPlan, S: Sheet, out: (() => void)[], lit: Pointed[]) {
  const B = beyondOf(p);
  if (!B) return;
  const on = litFirst(p, lit), done = new Set<PlanRoom>();
  for (const d of B.dests) {
    if (done.has(d.rooms[0])) continue;
    done.add(d.rooms[0]);
    const [x, y] = S.to(d.at);
    if (!seen(S, x, y)) continue;
    const hot = d.rooms.some((r) => on.includes(r)), sz = S.k < 4 ? 11.5 : 12.5;
    put(S, lines(d.name, 18), x, y, 700, sz, hot ? '#fff' : INK, 32, true, out);
  }
}

export function nameBeyond(p: FloorPlan, S: Sheet, out: (() => void)[], lit: Pointed[]) {
  const B = beyondOf(p);
  if (!B) return;
  const on = litFirst(p, lit), said = new Map<string, [number, number][]>();
  let budget = 30;
  const rank = (r: PlanRoom) => (on.includes(r) ? 1e8 : 0) + r.area;
  for (const r of B.rooms.slice().sort((a, b) => rank(b) - rank(a))) {
    if (budget <= 0) break;
    const hot = on.length === 1 && on[0] === r;
    if (!r.name || B.of.has(r)) continue;
    if (!hot && (!r.listed || isWay(r.kind) || isCore(r.kind) || r.use === 'service')) continue;
    const [x, y] = S.to(r.at);
    if (!seen(S, x, y) || (!hot && said.get(r.name)?.some(([a, b]) => Math.hypot(a - x, b - y) < 240))) continue;
    const text = width(S.g, r.name, 600, 11.5) > r.w * S.k ? lines(r.name, 12) : [r.name];
    if (!hot && (Math.max(...text.map((q) => width(S.g, q, 600, 11.5))) > r.w * S.k * 1.25 || text.length * 13 > r.d * S.k + 6)) continue;
    if (put(S, text, x, y, 600, 11.5, hot ? '#fff' : '#9aa8bd', hot ? 32 : 8, hot, out)) { budget--; said.set(r.name, [...(said.get(r.name) ?? []), [x, y]]); }
  }
}
