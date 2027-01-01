import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { PoliceService } from '../../police/api.ts';
import type { ChaseMark, PursuitView } from '../../police/pursuit/api.ts';
import { icon, TINT } from './icons.ts';
import { areaOf, choose, lastSeen, NAMES, PIN, pursuitOf, reading, shaped, type Cover, type Placed } from './model.ts';

type G = CanvasRenderingContext2D;
export type To = (p: XZ) => readonly number[];
const TAU = Math.PI * 2;
export const FONT = '"GC Sans", "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';

export const SWEPT_WIDTH = 14;
export const SWEPT_MOST = 600;
export const MINI = { most: 8, each: 2, gap: 16 };
export const LABELS = 5;
export const FULL = { most: 24, each: 8, gap: 22 };
const PULSE = 1.6;

interface Frame { big: boolean; w: number; h: number; dpr: number; k: number }
const frames = new WeakMap<object, Frame>();

function frame(g: G, big: boolean, k: number): Frame {
  const key = (g.canvas ?? g) as object, dpr = g.getTransform?.().a || 1;
  const f = frames.get(key) ?? { big, w: 0, h: 0, dpr, k };
  f.big = big; f.dpr = dpr; f.k = k;
  f.w = (g.canvas?.width ?? 0) / dpr; f.h = (g.canvas?.height ?? 0) / dpr;
  frames.set(key, f);
  return f;
}

function matrix(to: To, o: XZ) {
  const [x, y] = to(o), [ax, ay] = to([o[0] + 100, o[1]]), [bx, by] = to([o[0], o[1] + 100]);
  const a = (ax - x) / 100, b = (ay - y) / 100, c = (bx - x) / 100, d = (by - y) / 100;
  return { a, b, c, d, e: x - a * o[0] - c * o[1], f: y - b * o[0] - d * o[1] };
}

let hatch: CanvasPattern | null = null;
function stripes(g: G) {
  if (hatch || typeof document === 'undefined') return hatch;
  const c = document.createElement('canvas'); c.width = c.height = 14;
  const q = c.getContext('2d')!;
  q.strokeStyle = 'rgba(255,140,90,.16)'; q.lineWidth = 2.5; q.beginPath();
  for (const o of [-14, 0, 14]) { q.moveTo(o, 14); q.lineTo(o + 14, 0); }
  q.stroke();
  return (hatch = g.createPattern(c, 'repeat'));
}

export function drawArea(g: G, ctx: Ctx, to: To, k: number, big: boolean) {
  const P = ctx.services.police, V = pursuitOf(P);
  if (!V) return false;
  frame(g, big, k);
  const z = areaOf(P, V);
  if (!z) return true;
  const M = matrix(to, z.at), poly = shaped(z.outline), done = Math.min(1, Math.max(0, V.cooldown || 0));
  const X = (x: number, y: number) => M.a * x + M.c * y + M.e, Y = (x: number, y: number) => M.b * x + M.d * y + M.f;
  const [cx, cy] = to(z.at), r = Math.max(0, z.radius) * k;
  const path = () => {
    g.beginPath();
    if (!poly) { g.arc(cx, cy, r, 0, TAU); return; }
    const o = z.outline;
    for (let i = 0; i + 1 < o.length; i += 2) { if (i) g.lineTo(X(o[i], o[i + 1]), Y(o[i], o[i + 1])); else g.moveTo(X(o[i], o[i + 1]), Y(o[i], o[i + 1])); }
    g.closePath();
  };
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  path();
  g.fillStyle = `rgba(255,84,48,${(big ? 0.24 : 0.2) - done * 0.08})`; g.fill();
  if (big) { const pat = stripes(g); if (pat) { g.fillStyle = pat; g.fill(); } }

  g.save();
  g.clip();
  g.lineWidth = big ? 18 : 12; g.strokeStyle = 'rgba(255,110,60,.2)'; g.stroke();
  const s = z.swept;
  if (s && s.length >= 4) {
    g.beginPath();
    const n = Math.min(s.length - 3, SWEPT_MOST * 4);
    for (let i = 0; i < n; i += 4) {
      const x0 = X(s[i], s[i + 1]), y0 = Y(s[i], s[i + 1]), x1 = X(s[i + 2], s[i + 3]), y1 = Y(s[i + 2], s[i + 3]);
      if (!Number.isFinite(x0 + y0 + x1 + y1)) continue;
      g.moveTo(x0, y0); g.lineTo(x1, y1);
    }
    const w = Math.max(big ? 5 : 4, SWEPT_WIDTH * k);
    g.lineWidth = w; g.strokeStyle = 'rgba(30,42,62,.72)'; g.stroke();
    g.lineWidth = Math.max(1.6, w * 0.2); g.strokeStyle = 'rgba(200,214,235,.75)';
    g.lineCap = 'butt'; g.setLineDash([w * 0.5 + 2, w * 0.4 + 2]); g.stroke();
  }
  g.restore();

  path();
  g.lineWidth = 5.5; g.strokeStyle = 'rgba(20,8,4,.6)'; g.stroke();
  const glow = big || ctx.config?.capture ? 0.5 : 0.5 + 0.5 * Math.sin(ctx.time * 3);
  g.lineWidth = 2.6; g.strokeStyle = `rgb(255,${Math.round(120 + glow * 40)},70)`; g.stroke();
  g.restore();
  return true;
}

function me(ctx: Ctx): XZ { const p = ctx.services.player?.position; return [p?.x ?? 0, p?.z ?? 0]; }

function marksOf(P: PoliceService, V: PursuitView): readonly ChaseMark[] {
  const at = lastSeen(P, V, areaOf(P, V));
  return at ? [{ kind: 'lastseen', at }, ...V.marks] : V.marks;
}

const size = (f: Frame, r: number) => (f.big ? (f.k < 0.5 ? 8 : 10) : Math.round(r * 2 * 2) / 2);

function heading(g: G, V: PursuitView, m: Placed, to: To, R: number) {
  const [vx, vz] = V.belief.seenVel ?? [0, 0], sp = Math.hypot(vx, vz);
  if (!(sp > 1.5) || V.belief.seenTime <= -99) return;
  const [hx, hy] = to([m.at[0] + vx / sp * 10, m.at[1] + vz / sp * 10]), a = Math.atan2(hy - m.y, hx - m.x);
  g.save(); g.translate(m.x, m.y); g.rotate(a);
  g.beginPath(); g.moveTo(R + 9, 0); g.lineTo(R + 2, -5); g.lineTo(R + 2, 5); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(6,9,15,.9)'; g.stroke();
  g.fillStyle = TINT.lastseen; g.fill();
  g.restore();
}

function pulses(g: G, P: PoliceService, to: To, t: number, R: number) {
  const list = P.status?.mapNotes?.pulses;
  if (!list) return;
  for (const q of list) {
    const age = (t - q.t) / PULSE;
    if (!(age >= 0 && age < 1)) continue;
    const [x, y] = to(q.at), good = /hid|swap|bait|lost|escape|disguise/.test(q.kind);
    g.beginPath(); g.arc(x, y, R + 2 + age * R * 2.4, 0, TAU);
    g.lineWidth = 2.5; g.strokeStyle = good ? `rgba(90,225,150,${1 - age})` : `rgba(255,170,70,${1 - age})`; g.stroke();
  }
}

export const alarm = (s: number) => `rgb(255,${Math.round(200 - s * 130)},${Math.round(70 + s * 10)})`;

function ring(g: G, c: Cover, x: number, y: number, R: number) {
  const hid = c.hidden > 0 || c.roofed;
  if (!hid && !c.suspicion) return;
  g.save();
  if (hid) {
    const k = Math.max(c.hidden, c.roofed ? 0.6 : 0);
    g.beginPath(); g.arc(x, y, R, 0, TAU);
    g.fillStyle = `rgba(60,210,130,${0.15 + k * 0.25})`; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(6,9,15,.6)'; g.stroke();
    g.lineWidth = 2; g.strokeStyle = `rgba(110,235,165,${0.5 + k * 0.5})`;
    if (k < 0.6) g.setLineDash([4, 3]);
    g.stroke(); g.setLineDash([]);
  }
  if (c.suspicion) {
    const Q = hid ? R + 4.5 : R, end = -Math.PI / 2 + c.suspicion * TAU;
    g.beginPath(); g.arc(x, y, Q, 0, TAU); g.lineWidth = 5; g.strokeStyle = 'rgba(6,9,15,.7)'; g.stroke();
    g.beginPath(); g.arc(x, y, Q, -Math.PI / 2, end); g.lineWidth = 3; g.strokeStyle = alarm(c.suspicion); g.stroke();
  }
  g.restore();
}

function labels(g: G, list: Placed[], R: number, px: number, py: number) {
  const boxes = [px - 16, py - 16, px + 16, py + 16];
  for (const m of list) boxes.push(m.x - R, m.y - R, m.x + R, m.y + R);
  const free = (x0: number, y0: number, x1: number, y1: number) => {
    for (let i = 0; i < boxes.length; i += 4) if (x0 < boxes[i + 2] && x1 > boxes[i] && y0 < boxes[i + 3] && y1 > boxes[i + 1]) return false;
    boxes.push(x0, y0, x1, y1);
    return true;
  };
  g.font = `700 12px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const named = new Set<string>();
  let n = 0;
  for (const m of [...list].sort((a, b) => Number(b.label !== NAMES[b.kind]) - Number(a.label !== NAMES[a.kind]))) {
    if (n >= LABELS) break;
    if (named.has(m.label)) continue;
    const s = m.label.length > 28 ? `${m.label.slice(0, 27)}…` : m.label, w = g.measureText(s).width / 2 + 3, side = R * (m.kind === 'roadblock' ? 1.4 : 1.1) + 5 + w;
    for (const [dx, dy] of [[0, R + 11], [0, -R - 11], [side, 0], [-side, 0]]) {
      const x = m.x + dx, y = m.y + dy;
      if (!free(x - w, y - 8, x + w, y + 8)) continue;
      g.lineWidth = 4; g.strokeStyle = 'rgba(7,11,19,.92)'; g.strokeText(s, x, y);
      g.fillStyle = m.kind === 'roadblock' || m.kind === 'cutoff' ? '#ffb3ba' : '#f4f6fa'; g.fillText(s, x, y);
      named.add(m.label); n++;
      break;
    }
  }
}

export function drawMarks(g: G, ctx: Ctx, P: PoliceService, to: To, t: number, r: number) {
  const V = pursuitOf(P), f = frames.get((g.canvas ?? g) as object);
  if (!V || !f || (!f.big && ctx.services.interiors?.inside)) return;
  const at = me(ctx), [px, py] = to(at), R = size(f, r), u = f.big ? 1 : r / 3.5;
  const L = f.big ? FULL : { ...MINI, most: f.w < 200 ? 5 : MINI.most, gap: MINI.gap * u };
  const list = choose(marksOf(P, V), at, to, (x, y) => x > -R && y > -R && x < f.w + R && y < f.h + R, L);
  g.save();
  if (!f.big) pulses(g, P, to, t, R);
  for (let i = list.length - 1; i >= 0; i--) {
    const m = list[i];
    g.globalAlpha = Math.hypot(m.x - px, m.y - py) < R ? 0.45 : 1;
    if (m.kind === 'lastseen') heading(g, V, m, to, R);
    icon(g, m.kind, m.x, m.y, R, f.dpr);
  }
  g.globalAlpha = 1;
  if (f.big && f.k >= 0.6) labels(g, list, R, px, py);
  if (!ctx.services.interiors?.inside) ring(g, reading(P, V, ctx.time).cover, px, py, f.big ? 19 : 14 * u);
  g.restore();
}

export function pinMarks(g: G, ctx: Ctx, P: PoliceService, to: To, edge: (x: number, y: number) => [number, number, boolean], u: number, put: number[]) {
  const V = pursuitOf(P);
  if (!V?.marks.length) return;
  const at = me(ctx);
  const pin = (p: XZ) => { const [x, y] = to(p); return edge(x, y); };
  const near = V.marks.filter((m) => m?.at && (PIN[m.kind] ?? 0) > Math.hypot(m.at[0] - at[0], m.at[1] - at[1]) && pin(m.at)[2]);
  if (!near.length) return;
  const dpr = g.getTransform?.().a || 1, R = Math.round(6 * u * 2) / 2;
  for (const m of choose(near, at, (p) => { const [x, y] = pin(p); return [x, y]; }, () => true, { most: 2, each: 1, gap: 18 * u }, put)) icon(g, m.kind, m.x, m.y, R, dpr);
}

export function legend(P: PoliceService, V: PursuitView) {
  const seen = new Map<ChaseMark['kind'], string>();
  for (const m of choose(marksOf(P, V), [0, 0], (p) => p, () => true, { most: 99, each: 1, gap: 0 })) seen.set(m.kind, NAMES[m.kind]);
  return [...seen];
}
