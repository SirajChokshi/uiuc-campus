
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import type { PeekBox, PeekSite, PeekWindow } from './peek-api.ts';
import type { Anchor, Measured } from './peek-follow.ts';
import { ahead, along, front, openingOf, pointOf, rise, sameLean, spread, type Opening } from './peek-opening.ts';
import { floorsOf, guessedShift, renumbered } from './peek-refit-levels.ts';

const WHOLE = 0.7, LEAST = 0.35;
export const ENOUGH = 0.5;
const SLIDE = 1;
const GAP = 1.5;
const SAME = 0.03;
const CAPPED = 24;
const SLACK = 0.12;

export interface Backing {
  levels: number[];
  drawn: number[];
  floors?: [number, number][];
  more?: Anchor[];
}

export type Span = [number, number, number, number];
export interface Back { a: Anchor; level: number }
interface Hit { b: Back; r: Span; d: number }
export interface Glass { u0: number; u1: number; v0: number; v1: number; d: number; a: number }

interface Fit {
  i: number;
  was: number; now: number;
  to?: Span;
  back: Hit[];
  gone?: boolean;
}
export interface Refit { from: PeekSite; fits: Fit[]; level: number; large?: PeekSite['large']; total: number }

const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
const size = (r: Span) => Math.max(0, r[1] - r[0]) * Math.max(0, r[3] - r[2]);
const cut = (a: Span, b: Span): Span => [Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.min(a[3], b[3])];
const box = (o: Opening): Span => [-o.hw, o.hw, -o.hh, o.hh];
const bound = (l: Span[]): Span => [Math.min(...l.map((r) => r[0])), Math.max(...l.map((r) => r[1])), Math.min(...l.map((r) => r[2])), Math.max(...l.map((r) => r[3]))];

export function covered(list: Span[], within: Span) {
  const R = list.map((r) => cut(r, within)).filter((r) => size(r) > 0);
  if (R.length < 2) return R.length ? size(R[0]) : 0;
  const xs = [...new Set(R.flatMap((r) => [r[0], r[1]]))].sort((a, b) => a - b);
  let out = 0;
  for (let k = 0; k + 1 < xs.length; k++) {
    const col = R.filter((r) => r[0] <= xs[k] && r[1] >= xs[k + 1]).sort((a, b) => a[2] - b[2]);
    let end = -Infinity;
    for (const r of col) { const lo = Math.max(end, r[2]); if (r[3] > lo) { out += (r[3] - lo) * (xs[k + 1] - xs[k]); end = r[3]; } }
  }
  return out;
}

function joined(list: Span[]): Span[] {
  const out = list.map((r) => [...r] as Span), M = 0.25;
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < out.length && !again; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i], b = out[j];
      const row = Math.abs(a[2] - b[2]) < 0.1 && Math.abs(a[3] - b[3]) < 0.1 && Math.max(a[0], b[0]) - Math.min(a[1], b[1]) < M;
      const stack = Math.abs(a[0] - b[0]) < 0.1 && Math.abs(a[1] - b[1]) < 0.1 && Math.max(a[2], b[2]) - Math.min(a[3], b[3]) < M;
      if (row || stack) { out[i] = bound([a, b]); out.splice(j, 1); again = true; break; }
    }
  }
  return out;
}
const spans = (l: Hit[]) => joined(l.map((h) => h.r));

export const backsOf = (spec: HeroSpec): Back[] => (spec.windows ?? []).filter((w) => w.n && Number.isFinite(w.level)).map((w) => ({ a: [w.at[0], w.y, w.at[1], w.w, w.h, w.n![0], w.n![1]], level: w.level }));

function seen(o: Opening, b: Back, sh: readonly number[]): Hit | null {
  const a = b.a;
  if (-(a[5] * o.n[0] + a[6] * o.n[1]) <= 0.9) return null;
  const x = a[0] + sh[0], z = a[2] + sh[2], d = ahead(o, x, z), u = along(o, x, z), v = a[1] + sh[1] - o.c[1];
  if (o.lean) {
    const [cs, sn] = o.lean, off = d + (v * sn) / cs;
    if (Math.abs(off) >= GAP + spread(o) * 0.5) return null;
    return { b, d: off * cs, r: [u - a[3] / 2, u + a[3] / 2, (v - a[4] / 2) / cs, (v + a[4] / 2) / cs] };
  }
  if (Math.abs(d) >= GAP) return null;
  return { b, d, r: [u - a[3] / 2, u + a[3] / 2, v - a[4] / 2, v + a[4] / 2] };
}
const behind = (o: Opening, list: Back[], sh: readonly number[], within = box(o)) => list.flatMap((b) => { const h = seen(o, b, sh); return h && size(cut(h.r, within)) > 1e-4 ? [h] : []; });
const drawnWith = (s: PeekSite, l: HeroLevel) => s.large?.levels ?? l.sees ?? [];

export function backingOf(s: PeekSite, spec: HeroSpec): Backing {
  const sh = s.shift ?? [0, 0, 0], O = s.windows.map(openingOf);
  const all = backsOf(spec).filter((b) => O.some((o) => { const h = seen(o, b, sh); return !!h && h.r[0] < o.hw && h.r[1] > -o.hw && h.r[2] < o.hh && h.r[3] > -o.hh; }));
  const l = spec.levels.find((q) => q.level === s.level), out: Backing = { levels: all.map((b) => b.level), drawn: l ? [...drawnWith(s, l)] : [], floors: floorsOf(spec) };
  if (all.length > CAPPED) out.more = all.slice(CAPPED).map((b) => b.a.map(r3) as Anchor);
  return out;
}

const twin = (a: Anchor, b: Anchor) => Math.abs(a[0] - b[0]) <= SAME && Math.abs(a[1] - b[1]) <= SAME && Math.abs(a[2] - b[2]) <= SAME && Math.abs(a[3] - b[3]) <= SAME && Math.abs(a[4] - b[4]) <= SAME && a[5] * b[5] + a[6] * b[6] > 0.99;

export function recordedBacks(m: Measured): Back[] {
  const all = [...m.inner, ...(m.backing?.more ?? [])];
  return all.map((a, i) => ({ a, level: m.backing?.levels[i] ?? NaN }));
}

export function unchanged(m: Measured, now: Back[]) {
  return recordedBacks(m).every((w) => now.some((b) => twin(w.a, b.a) && (Number.isNaN(w.level) || w.level === b.level)));
}

export function backingArea(s: PeekSite, list: Back[], sh: readonly number[] = s.shift ?? [0, 0, 0]) {
  return sum(s.windows.map((w) => { const o = openingOf(w); return covered(spans(behind(o, list, sh)), box(o)); }));
}

export const PIER = 1.2;

export function inFrame(o: Opening, q: Opening, r: readonly number[]): Span {
  const u = along(o, q.c[0], q.c[2]), v = rise(o, q.c[0], q.c[1], q.c[2]);
  return [r[0] + u, r[1] + u, r[2] + v, r[3] + v];
}

export function runsOf(windows: PeekWindow[], alike: (a: PeekWindow, b: PeekWindow) => boolean = () => true): number[][] {
  const O = windows.map(openingOf), up = O.map((_, i) => i), top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i])));
  const free = (w: PeekWindow) => !w.throughDay;
  for (let i = 0; i < O.length; i++) for (let j = i + 1; j < O.length; j++) {
    const a = O[i], b = O[j];
    if (!free(windows[i]) || !free(windows[j]) || String(windows[i].through) !== String(windows[j].through) || a.depth !== b.depth || !alike(windows[i], windows[j])) continue;
    if (a.n[0] * b.n[0] + a.n[1] * b.n[1] < 0.995 || !sameLean(a, b) || Math.abs(front(a, b.c[0], b.c[1], b.c[2])) > 0.4) continue;
    const gap = Math.abs(along(a, b.c[0], b.c[2])) - a.hw - b.hw;
    if (Math.abs(a.c[1] - b.c[1]) > 0.3 || Math.abs(a.hh - b.hh) > 0.3 || gap > Math.min(PIER, 0.3 * (a.hw + b.hw))) continue;
    up[top(j)] = top(i);
  }
  const all = new Map<number, number[]>();
  O.forEach((_, i) => all.set(top(i), [...(all.get(top(i)) ?? []), i]));
  return [...all.values()].filter((r) => r.length > 1).map((r) => r.sort((i, j) => along(O[r[0]], O[i].c[0], O[i].c[2]) - along(O[r[0]], O[j].c[0], O[j].c[2])));
}

export function widestGap(list: Span[], r: Span) {
  let end = r[0], gap = 0;
  for (const q of list.filter((q) => size(cut(q, r)) > 0).sort((a, b) => a[0] - b[0])) { gap = Math.max(gap, q[0] - end); end = Math.max(end, q[1]); }
  return Math.max(gap, r[1] - end);
}

export function over(w: PeekWindow, r: Span, d = 0): PeekWindow {
  const o = openingOf(w), u = (r[0] + r[1]) / 2, v = (r[2] + r[3]) / 2;
  return { ...w, at: pointOf(o, u, v, d), width: r[1] - r[0], height: r[3] - r[2] };
}

function trimmed(o: Opening, was: Span, now: Span): Span {
  const b = box(o);
  return [b[0] + Math.max(0, now[0] - was[0]), b[1] - Math.max(0, was[1] - now[1]), b[2] + Math.max(0, now[2] - was[2]), b[3] - Math.max(0, was[3] - now[3])];
}

const byLevel = (fits: Fit[], O: Opening[]) => {
  const t = new Map<number, number>();
  for (const f of fits) for (const h of f.back) t.set(h.b.level, (t.get(h.b.level) ?? 0) + size(cut(h.r, f.to ?? box(O[f.i]))));
  return t;
};

export function refitInterior(s: PeekSite, spec: HeroSpec, m: Measured | undefined, moved: readonly number[] = [0, 0, 0]): Refit | null | undefined {
  if (!m?.inner?.length || !spec.levels?.length) return undefined;
  const now = backsOf(spec), own = spec.levels.find((l) => l.level === s.level);
  if (!now.length) return undefined;
  const sh = s.shift ?? [0, 0, 0], O = s.windows.map(openingOf), known = !!m.backing, went = moved.some((v) => v !== 0);
  const was = recordedBacks(m).map((w) => (went ? { ...w, a: w.a.map((v, k) => (k < 3 ? v + moved[k] : v)) as Anchor } : w));
  const same = !went && unchanged(m, now);
  const map = known ? renumbered(m.backing!, was, now, spec.levels, moved[1]) : new Map<number, number>();
  if (same && own) {
    if (known && (map.get(s.level) ?? s.level) === s.level && m.backing!.drawn.every((l) => (map.get(l) ?? l) === l)) return undefined;
    const drawn = new Set([s.level, ...drawnWith(s, own)]), hits = known ? [] : O.flatMap((o) => behind(o, now, sh));
    if (!hits.length || hits.some((h) => drawn.has(h.b.level))) return undefined;
  }
  const partial = !known && m.inner.length >= CAPPED;
  const fresh = now.filter((b) => !was.some((w) => twin(w.a, b.a)));
  const taken = new Set<Back>();
  const old = O.map((o) => behind(o, was, sh)), cur = O.map((o) => behind(o, now, sh));
  O.forEach((o, i) => { for (const h of cur[i]) if (size(cut(h.r, box(o))) > 0.5 * Math.min(size(h.r), size(box(o)))) taken.add(h.b); });

  const fits: Fit[] = O.map((o, i) => {
    const B = box(o), A = covered(spans(old[i]), B), C = covered(spans(cur[i]), B);
    if (A < 0.15 * size(B)) return { i, was: 0, now: partial ? C : 0, back: cur[i] };
    const f: Fit = { i, was: A, now: Math.min(A, C), back: cur[i] };
    if (C >= A * WHOLE) return f;
    const W = bound(old[i].map((h) => cut(h.r, B)));
    let slide: { r: Span; c: number; back: Hit[]; b: Back } | null = null;
    const W0 = bound(old[i].map((h) => h.r));
    for (const b of fresh) {
      if (taken.has(b)) continue;
      const h = seen(o, b, sh);
      if (!h) continue;
      const du = (h.r[0] + h.r[1] - W0[0] - W0[1]) / 2, dv = (h.r[2] + h.r[3] - W0[2] - W0[3]) / 2;
      const kw = (h.r[1] - h.r[0]) / (W0[1] - W0[0]), kh = (h.r[3] - h.r[2]) / (W0[3] - W0[2]);
      if (Math.hypot(du, dv) > SLIDE || kw < 0.7 || kw > 1.4 || kh < 0.7 || kh > 1.4) continue;
      const r: Span = [B[0] + du, B[1] + du, B[2] + dv, B[3] + dv], back = behind(o, now, sh, r), c = covered(spans(back), r);
      if (c >= A * WHOLE && (!slide || c > slide.c)) slide = { r, c, back, b };
    }
    if (slide) { taken.add(slide.b); return { ...f, to: slide.r, now: Math.min(A, slide.c), back: slide.back }; }
    if (C < A * LEAST) return { ...f, now: 0, gone: true };
    const to = trimmed(o, W, bound(cur[i].map((h) => cut(h.r, B))));
    return to[1] - to[0] < 0.3 || to[3] - to[2] < 0.3 ? { ...f, now: 0, gone: true } : { ...f, to };
  });
  for (const run of runsOf(s.windows)) {
    const F = run.map((i) => fits[i]);
    if (!F.some((f) => f.to || f.gone) || F.some((f) => !f.was)) continue;
    const o = O[run[0]], wall = bound(run.map((i) => inFrame(o, O[i], box(O[i]))));
    const before = spans(behind(o, was, sh, wall)), after = spans(behind(o, now, sh, wall));
    const A = covered(before, wall), C = covered(after, wall);
    if (C < A * 0.8 || widestGap(after, wall) > Math.max(PIER + 0.3, widestGap(before, wall) + 0.3)) continue;
    for (const i of run) fits[i] = { i, was: fits[i].was, now: fits[i].was * Math.min(1, C / A), back: cur[i].length ? cur[i] : behind(o, now, sh, wall).slice(0, 1).map((h) => ({ ...h, r: box(O[i]) })) };
  }
  if (partial && fits.some((f) => f.gone)) for (const f of fits) if (!f.was && f.now < 0.15 * size(box(O[f.i]))) f.gone = true;

  const total = sum(fits.map((f) => f.was));
  if (!total) return went ? { from: s, fits, level: s.level, large: s.large, total } : undefined;
  if (sum(fits.filter((f) => f.was).map((f) => f.now)) < total * ENOUGH) return null;

  const live = fits.filter((f) => !f.gone && f.now > 0), t = byLevel(live, O);
  const top = [...t].sort((a, b) => b[1] - a[1])[0]?.[0] ?? s.level, has = (l: number) => spec.levels.some((q) => q.level === l);
  let pick = map.get(s.level) ?? s.level;
  if (known) { if (!has(pick) || (m.backing!.floors && !map.has(s.level))) pick = top; }
  else if (!own || (t.size && ![s.level, ...drawnWith(s, own)].some((l) => t.has(l)))) {
    const drawn = s.large?.levels ?? [], k = guessedShift(s.level, drawn, t, spec.levels);
    pick = k === null ? top : s.level + k;
    if (k !== null) for (const l of drawn) map.set(l, l + k);
  }
  const level = spec.levels.find((l) => l.level === pick), stays = pick === s.level;
  if (!level) return undefined;

  let extra: number[];
  if (stays) extra = [...drawnWith(s, level)].map((l) => map.get(l) ?? l);
  else if (s.large?.levels) extra = s.large.levels.flatMap((l) => (map.has(l) ? [map.get(l)!] : []));
  else extra = [...(level.sees ?? [])];
  extra = [...new Set(extra)].filter((l) => stays || (has(l) && l !== level.level));
  const left = new Set(known ? m.backing!.levels.filter((l) => l !== s.level && !m.backing!.drawn.includes(l)).map((l) => map.get(l) ?? l) : []);
  for (const f of live) {
    const per = byLevel([f], O), c = sum([...per.values()]);
    for (const [l, a] of per) if (a > c * 0.5 && l !== level.level && !extra.includes(l) && !left.has(l) && has(l)) extra.push(l);
  }
  const usual = drawnWith(s, level);
  const differs = new Set(usual).size !== extra.length || extra.some((l) => !usual.includes(l));
  const large = differs ? { ...s.large, levels: extra } : s.large;
  if (stays && !differs && !went && !fits.some((f) => f.gone || f.to)) return undefined;
  return { from: s, fits, level: level.level, large, total };
}

const near = (b: PeekBox, o: Opening) => {
  const [x, y, z] = pointOf(o, 0, 0, -0.5), p = 0.6;
  return x > b.min[0] - p && x < b.max[0] + p && y > b.min[1] - p && y < b.max[1] + p && z > b.min[2] - p && z < b.max[2] + p;
};

function apply(R: Refit, base: PeekSite, list: PeekWindow[]): PeekSite {
  const out: PeekSite = { ...base, level: R.level, windows: list };
  if (R.large) out.large = R.large;
  if (Array.isArray(base.clear) && list.length < base.windows.length) {
    const kept = list.map(openingOf), shut = base.windows.map(openingOf);
    const clear = base.clear.filter((b) => kept.some((o) => near(b, o)) || !shut.some((o) => near(b, o)));
    if (clear.length) out.clear = clear;
  }
  return out;
}

export const planned = (R: Refit): PeekSite => apply(R, R.from, R.fits.filter((f) => !f.gone).map((f) => (f.to ? over(R.from.windows[f.i], f.to) : R.from.windows[f.i])));

const spanOf = (g: Glass): Span => [g.u0, g.u1, g.v0, g.v1];
const inside = (g: Glass, r: Span, k = SLACK) => g.u0 >= r[0] - k && g.u1 <= r[1] + k && g.v0 >= r[2] - k && g.v1 <= r[3] + k;

export function panes<G extends Glass>(list: G[]): (Glass & { parts: G[] })[] {
  const out: (Glass & { parts: G[] })[] = [], at = new Map<string, (Glass & { parts: G[] })>();
  for (const g of list) {
    const k = [g.u0, g.u1, g.v0, g.v1, g.d].map((v) => Math.round(v * 50)).join();
    const p = at.get(k);
    if (p && p.parts.length === 1 && Math.abs(p.a - g.a) < 0.05 * g.a + 1e-4) { p.a += g.a; p.parts.push(g); continue; }
    const q = { u0: g.u0, u1: g.u1, v0: g.v0, v1: g.v1, d: g.d, a: g.a, parts: [g] };
    at.set(k, q); out.push(q);
  }
  return out;
}

function backed(list: Glass[], back: Span[], least: number) {
  const share = (g: Glass) => covered(back, spanOf(g)) / (size(spanOf(g)) || 1);
  const take = list.filter((g) => share(g) >= least);
  if (!take.length) return null;
  const r = bound(take.map(spanOf));
  let a = 0, c = 0;
  for (const g of list) if (inside(g, r)) { a += g.a; c += g.a * share(g); }
  return { r, a, share: a ? c / a : 0 };
}

export function settle(R: Refit, base: PeekSite, glass: (i: number) => Glass[], walls?: Map<number, PeekWindow[]>): PeekSite | null {
  const list: PeekWindow[] = [];
  let left = 0;
  for (const f of R.fits) {
    if (f.gone) continue;
    const wall = walls?.get(f.i);
    if (wall) { list.push(...wall); if (f.was) left += f.now; continue; }
    const w = base.windows[f.i];
    if (!f.to) { list.push(w); if (f.was) left += f.now; continue; }
    const o = openingOf(w), B = box(o), back = spans(f.back), G = panes(glass(f.i).filter((g) => Math.abs(g.d) <= o.depth));
    const slid = f.to[0] < B[0] - 1e-6 || f.to[1] > B[1] + 1e-6 || f.to[2] < B[2] - 1e-6 || f.to[3] > B[3] + 1e-6;
    const reachOut: Span = slid ? [f.to[0] - 0.3, f.to[1] + 0.3, f.to[2] - 0.3, f.to[3] + 0.3] : B;
    const pool = G.filter((g) => inside(g, reachOut) || inside(g, B));
    const need = Math.min(1, f.was / size(B)), got = backed(pool, back, Math.min(0.5, need * 0.7));
    if (!got || got.share < Math.min(0.6, need * 0.8)) continue;
    const r: Span = [got.r[0] - 0.02, got.r[1] + 0.02, got.r[2] - 0.02, got.r[3] + 0.02];
    left += Math.min(f.was, covered(back, got.r));
    list.push(over(w, r));
  }
  return left < R.total * ENOUGH || !list.length ? null : apply(R, base, list);
}

export const AROUND = SLIDE + 0.5;
export const needsGlass = (R: Refit) => R.fits.filter((f) => f.to && !f.gone).map((f) => f.i);

export function behindWindow(s: PeekSite, i: number, m: Measured, now: Back[] | undefined, went: readonly number[] = [0, 0, 0]) {
  const o = openingOf(s.windows[i]), sh = s.shift ?? [0, 0, 0], was = recordedBacks(m), B = box(o);
  const held = covered(spans(behind(o, was, sh.map((v, k) => v + went[k]))), B) / size(B);
  return { held, back: spans(behind(o, now ?? was, sh, [-o.hw - 1.5, o.hw + 1.5, -o.hh - 1, o.hh + 1])) };
}

export function behindWall(s: PeekSite, wall: PeekWindow, m: Measured, now: Back[] | undefined, went: readonly number[] = [0, 0, 0]) {
  const o = openingOf(wall), sh = s.shift ?? [0, 0, 0], was = recordedBacks(m), B = box(o);
  const held = covered(spans(behind(o, was, sh.map((v, k) => v + went[k]))), B) / size(B);
  return { held, back: spans(behind(o, now ?? was, sh, B)) };
}
