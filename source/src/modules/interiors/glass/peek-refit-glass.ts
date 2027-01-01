import type { PeekSite, PeekWindow } from './peek-api.ts';
import type { Pane } from './peek-follow.ts';
import { along, front, openingOf, rise, sameLean, type Opening } from './peek-opening.ts';
import { covered, inFrame, over, panes, PIER, runsOf, widestGap, type Glass, type Span } from './peek-refit.ts';

const GROW = 0.6, DEEP = 0.5;
export const AROUND_GLASS = 1.2;
const FULL = 0.9;
const SLACK = 0.12;

const size = (r: readonly number[]) => Math.max(0, r[1] - r[0]) * Math.max(0, r[3] - r[2]);
const cut = (a: readonly number[], b: readonly number[]): Span => [Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.min(a[3], b[3])];
const spanOf = (g: Glass): Span => [g.u0, g.u1, g.v0, g.v1];
const grow = (r: readonly number[], k: number): Span => [r[0] - k, r[1] + k, r[2] - k, r[3] + k];
const inside = (g: Glass, r: readonly number[], k = SLACK) => g.u0 >= r[0] - k && g.u1 <= r[1] + k && g.v0 >= r[2] - k && g.v1 <= r[3] + k;
const bound = (l: Glass[]): Span => { const r: Span = [Infinity, -Infinity, Infinity, -Infinity]; for (const g of l) { r[0] = Math.min(r[0], g.u0); r[1] = Math.max(r[1], g.u1); r[2] = Math.min(r[2], g.v0); r[3] = Math.max(r[3], g.v1); } return r; };
const area = (l: Glass[]) => l.reduce((a, g) => a + g.a, 0);
const lying = (l: Glass[], r: readonly number[]) => l.reduce((a, g) => { const s = spanOf(g), z = size(s); return a + (z > 0 ? (g.a * size(cut(s, r))) / z : 0); }, 0);

export const lostGlass = (was: Pane | null, now: Pane | null) => !!was && (now?.[5] ?? 0) < was[5] * FULL;

function sheets<G extends Glass>(list: G[]): G[][] {
  const up = list.map((_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const order = list.map((_, i) => i).sort((a, b) => list[a].u0 - list[b].u0), M = 0.3;
  for (let x = 0; x < order.length; x++) {
    const a = list[order[x]];
    for (let y = x + 1; y < order.length; y++) {
      const b = list[order[y]];
      if (b.u0 > a.u1 + M) break;
      if (Math.abs(a.d - b.d) < 0.2 && a.v0 <= b.v1 + M && b.v0 <= a.v1 + M) up[top(order[y])] = top(order[x]);
    }
  }
  const out = new Map<number, G[]>();
  list.forEach((g, i) => { const k = top(i); (out.get(k) ?? out.set(k, []).get(k)!).push(g); });
  return [...out.values()];
}

function other(o: Opening, q: Opening): Span | null {
  if (o.n[0] * q.n[0] + o.n[1] * q.n[1] < 0.9 || !sameLean(o, q) || Math.abs(front(o, q.c[0], q.c[1], q.c[2])) > o.depth + q.depth) return null;
  const u = along(o, q.c[0], q.c[2]), v = rise(o, q.c[0], q.c[1], q.c[2]);
  return [u - q.hw, u + q.hw, v - q.hh, v + q.hh];
}

export interface Lost {
  i: number; was: Pane; now: number; glass: Glass[];
  back?: Span[]; held?: number;
}

function replacement(o: Opening, L: Lost, others: Span[], beside: Span[]): Glass[] {
  const P = L.was, w = P[1] - P[0], h = P[3] - P[2];
  const near = L.glass.filter((g) => Math.abs(g.d - P[4]) <= Math.max(DEEP, o.depth) && size(spanOf(g)) > 1e-5);
  if (!near.length || near.length > 4000) return [];
  let all: Glass[] = panes(near);
  const bins = new Map<number, number>();
  for (const g of all) { const k = Math.round(g.d / 0.25); bins.set(k, (bins.get(k) ?? 0) + lying([g], grow(P, 0.3))); }
  const [k, most] = [...bins].sort((a, b) => b[1] - a[1])[0];
  if (most <= 0) return [];
  all = all.filter((g) => Math.abs(g.d - k * 0.25) <= 0.35);
  const mine = (g: Glass) => { const s = spanOf(g), c = size(cut(s, P)); return !others.some((q) => size(cut(s, q)) > Math.max(c, size(s) * 0.5)); };
  const limit: Span = [P[0] - Math.min(GROW, w * 0.6), P[1] + Math.min(GROW, w * 0.6), P[2] - Math.min(GROW, h * 0.6), P[3] + Math.min(GROW, h * 0.6)];
  const out: Glass[] = [];
  for (const S of sheets(all)) {
    const r = bound(S);
    if (size(cut(r, P)) <= 0) continue;
    const kw = (r[1] - r[0]) / w, kh = (r[3] - r[2]) / h;
    if (kw > 0.6 && kw < 1.5 && kh > 0.6 && kh < 1.5 && inside({ u0: r[0], u1: r[1], v0: r[2], v1: r[3], d: 0, a: 0 }, limit, 0) && S.every(mine)) { out.push(...S); continue; }
    for (const g of S) {
      const s = spanOf(g);
      const c = size(cut(s, P)), z = size(s);
      if (c > 0 && ((c >= z * 0.5 && inside(g, limit, 0)) || (beside.length && inside(g, grow(P, AROUND_GLASS), 0) && covered([[P[0], P[1], P[2], P[3]], ...beside], s) >= z * 0.8)) && mine(g)) out.push(g);
    }
  }
  return out;
}

export function refitGlass(s: PeekSite, lost: Lost[]): PeekSite {
  const O = s.windows.map(openingOf), windows: PeekWindow[] = [...s.windows], isLost = new Set(lost.map((l) => l.i));
  const done: Opening[] = O.filter((_, i) => !isLost.has(i));
  let any = false;
  for (const L of lost) {
    const o = O[L.i], P = L.was, others = done.flatMap((q) => { const r = other(o, q); return r ? [r] : []; });
    const beside = lost.slice(lost.indexOf(L) + 1).flatMap((q) => { const r = other(o, O[q.i]); return r ? [r] : []; });
    const take = replacement(o, L, others, beside);
    if (!take.length) continue;
    const r = bound(take), d = take.reduce((a, g) => a + g.d * g.a, 0) / area(take);
    const dd = Math.abs(d - P[4]) > 0.1 ? d - P[4] : 0, R = grow(r, 0.02);
    const got = L.glass.filter((g) => Math.abs(g.d - dd) <= o.depth && inside(g, R)), a = area(got);
    if (a < L.now + Math.max(0.1, P[5] * 0.1) || a < P[5] * 0.4 || a > P[5] * 1.6) continue;
    if (lying(got, P) < P[5] * 0.5 && size(cut(r, P)) < size(P) * 0.6) continue;
    if (L.back && L.held && L.held > 0.15 && covered(L.back, r) / size(r) < Math.min(0.55, L.held * 0.75)) continue;
    windows[L.i] = over(s.windows[L.i], R, dd);
    done.push(openingOf(windows[L.i]));
    any = true;
  }
  return any ? { ...s, windows } : s;
}

export const changedGlass = (was: Pane, now: Pane | null) => !now || [0, 1, 2, 3, 4].some((k) => Math.abs(was[k] - now[k]) > 0.08) || Math.abs(was[5] - now[5]) > Math.max(0.15, 0.1 * was[5]);

export function changedRuns(s: PeekSite, was: (Pane | null)[], now: (Pane | null)[]) {
  const O = s.windows.map(openingOf);
  return runsOf(s.windows, (a, b) => a.press === b.press).filter((r) => r.every((i) => was[i]) && r.some((i) => changedGlass(was[i]!, now[i]))).map((run) => {
    const o = O[run[0]], old = run.map((i) => inFrame(o, O[i], was[i]!));
    const wall: Span = [Math.min(...old.map((r) => r[0])), Math.max(...old.map((r) => r[1])), Math.min(...old.map((r) => r[2])), Math.max(...old.map((r) => r[3]))];
    const span = over(s.windows[run[0]], wall);
    return { run, wall: span, frame: openingOf(span) };
  });
}

export function redivide(s: PeekSite, run: number[], wall: PeekWindow, was: (Pane | null)[], now: (Pane | null)[], glass: Glass[], back: Span[], held: number): PeekWindow[] | null {
  const o = openingOf(wall), W: Span = [-o.hw, o.hw, -o.hh, o.hh], O = s.windows.map(openingOf);
  const total = run.reduce((a, i) => a + was[i]![5], 0), kept = run.reduce((a, i) => a + (now[i]?.[5] ?? 0), 0);
  const d0 = run.reduce((a, i) => a + (was[i]![4] + front(o, O[i].c[0], O[i].c[1], O[i].c[2])) * was[i]![5], 0) / total;
  const limit: Span = [W[0] - GROW, W[1] + GROW, W[2] - Math.min(GROW, o.hh), W[3] + Math.min(GROW, o.hh)];
  const near = glass.filter((g) => Math.abs(g.d - d0) <= 0.35 && size(spanOf(g)) > 1e-5);
  if (near.length > 6000) return null;
  const take = panes(near).filter((g) => inside(g, limit, 0) && size(cut(spanOf(g), W)) >= size(spanOf(g)) * 0.5).sort((a, b) => a.u0 - b.u0);
  const a = area(take);
  if (a < total * 0.6 || a > total * 1.4) return null;
  const r = bound(take);
  if (r[1] - r[0] < o.hw * 1.6 || widestGap(take.map(spanOf), r) > PIER + 0.3) return null;
  if (held > 0.15 && covered(back, r) / size(r) < Math.min(0.55, held * 0.75)) return null;
  if (a < kept + Math.max(0.1, total * 0.03)) return null;

  const bays: Glass[][] = [];
  let end = -Infinity;
  for (const g of take) {
    const cur = bays.at(-1);
    if (!cur || g.u0 - end > 0.3 || (g.u0 >= end - 0.02 && end - cur[0].u0 > Math.max(8, (2.6 * o.hw) / run.length))) bays.push([g]); else cur.push(g);
    end = Math.max(end, g.u1);
  }
  return bays.map((b) => {
    const d = b.reduce((x, g) => x + g.d * g.a, 0) / area(b);
    return over(wall, grow(bound(b), 0.02), Math.abs(d) > 0.05 ? d : 0);
  });
}
