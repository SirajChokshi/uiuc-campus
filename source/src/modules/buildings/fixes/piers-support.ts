
import { outside, union } from '../carve.ts';

type Span = [number, number];
export interface Patch { s0: number; s1: number; y0: number; y1: number }
export interface Solid extends Patch { d: number }

const SCOPE = { tall: 1.2, gap: 0.4, seam: 1.3 };

const lap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const hits = (r: Patch, s0: number, s1: number, y0: number, y1: number) => lap(r.s0, r.s1, s0, s1) > 0.01 && lap(r.y0, r.y1, y0, y1) > 0.01;

export function carries(k: Solid, m: Solid) {
  const w = m.s1 - m.s0, len = k.s1 - k.s0, h = k.y1 - k.y0;
  if (lap(k.s0, k.s1, m.s0, m.s1) < w * 0.6 || k.d < Math.max(0.12, Math.min(0.3, m.d * 0.6)) - 1e-6) return false;
  if (k.y1 < m.y0 - 0.15 || k.y0 > m.y0 + 0.1) return false;
  if (len >= w + 0.5) return h >= 0.2 - 1e-6 && k.y1 < m.y1 - 0.3;
  return h >= 1 && k.y0 < m.y0 - 1;
}

export function joinLines<T extends Solid>(pieces: T[], pass: (gap: Patch) => boolean): { at: T; y1: number; rest: T[] }[] {
  type Part = { at: T; y1: number; more: T[] };
  const lines: Part[][] = [];
  for (const p of [...pieces].sort((a, b) => a.y0 - b.y0)) {
    const w = p.s1 - p.s0, line = lines.find(([l]) => lap(l.at.s0, l.at.s1, p.s0, p.s1) >= w * 0.6);
    if (!line) { lines.push([{ at: p, y1: p.y1, more: [] }]); continue; }
    const l = line[line.length - 1];
    if (p.y0 - l.y1 <= SCOPE.seam && (p.y0 <= l.y1 + 0.01 || pass({ s0: p.s0 + 0.03, s1: p.s1 - 0.03, y0: l.y1, y1: p.y0 }))) { l.y1 = Math.max(l.y1, p.y1); l.more.push(p); }
    else line.push({ at: p, y1: p.y1, more: [] });
  }
  return lines.map((l) => {
    const len = (k: Part) => k.y1 - k.at.y0, long = l.reduce((a, b) => (len(b) > len(a) ? b : a));
    const keep = len(l[0]) >= Math.min(4, len(long) / 2) ? l[0] : long;
    return { at: keep.at, y1: keep.y1, rest: [...keep.more, ...l.filter((k) => k !== keep).flatMap((k) => [k.at, ...k.more])] };
  });
}

export const clearOf = (l: Patch[], g: Patch) => !l.some((k) => hits(k, g.s0, g.s1, g.y0, g.y1));

export interface Stretch {
  s0: number; s1: number;
  ground: number;
  rest?: number;
  ceil: number;
  stops: Patch[];
  panes: Patch[];
  held: Solid[];
  posts: Patch[];
}

export interface Upright<T = unknown> extends Solid {
  ref: T;
  lifted?: boolean;
}
export interface Settled<T> {
  moved: { u: Upright<T>; y0: number }[];
  beams: (Solid & { of: Upright<T>[] })[];
  cut: Upright<T>[];
  left: Upright<T>[];
}

export const raised = (S: Pick<Stretch, 'ground' | 'rest'>, y: number) => y > Math.max(S.ground, S.rest ?? -Infinity) + SCOPE.gap;

export function settleAll<T>(S: Stretch, ups: Upright<T>[], tight: () => Pick<Stretch, 'stops' | 'panes'>): Settled<T> {
  S = { ...S, s0: Math.min(S.s0, ...ups.map((u) => u.s0)), s1: Math.max(S.s1, ...ups.map((u) => u.s1)) };
  const out: Settled<T> = { moved: [], beams: [], left: [], cut: [] };
  if (!ups.some((u) => u.y1 - u.y0 >= SCOPE.tall - 1e-6)) {
    out.left.push(...ups.filter((u) => raised(S, u.y0) && !S.held.some((k) => carries(k, u))));
    return out;
  }
  const base = Math.max(S.ground, S.rest ?? -Infinity);
  const stands = (u: Upright<T>) => !raised(S, u.y0);
  out.left.push(...ups.filter((u) => u.y1 - u.y0 < 0.5 && !stands(u)));
  let all = ups.filter((u) => u.y1 - u.y0 >= 0.5).sort((a, b) => a.s0 - b.s0);

  const tops = all.map((u) => u.y1).sort((a, b) => a - b), usual = tops[Math.floor(tops.length / 2)] ?? 0;
  const even = all.length >= 3 && all.filter((k) => Math.abs(k.y1 - usual) < 1).length >= all.length * 0.6;
  const stump = (u: Upright<T>) => even && u.y1 < usual - Math.max(2.5, (usual - base) * (all.length < 4 ? 0.45 : 0.35));
  const stumps = all.filter(stump);
  if (stumps.length) { out.left.push(...stumps); all = all.filter((u) => !stumps.includes(u)); }
  if (even) for (const u of all) if (u.y1 > usual + 2.5) { u.y1 = usual; out.cut.push(u); }

  const up = all.filter((u) => !stands(u)), stood = all.filter(stands);
  if (!up.length || (stood.length >= 2 && stood.length >= all.length * 0.6)) { out.left.push(...up); return out; }
  const scrap = (u: Upright<T>) => u.y1 - u.y0 < Math.max(1.2, 2 * Math.min(1, u.s1 - u.s0));
  out.left.push(...up.filter(scrap));
  if (up.every(scrap)) return out;
  const full = up.filter((u) => !scrap(u));
  const l = full[0].s0, r = full[full.length - 1].s1;
  const feet = full.map((u) => u.y0).sort((a, b) => a - b), lead = feet[Math.floor(feet.length / 2)];
  const inner = stood.filter((u) => u.s0 > l && u.s1 < r);
  if (!inner.length && full.every((u) => S.held.some((k) => carries(k, u)))) return out;

  for (const u of inner) { u.y0 = lead; u.lifted = true; }
  const B: Stretch = { ...S, posts: [...S.posts, ...stood.filter((u) => !inner.includes(u))] };
  const set = [...full, ...inner], most = (g: Settled<T>) => Math.max(0, ...g.beams.map((b) => b.of.length));
  const fit = (T: Stretch): Settled<T> => { const g: Settled<T> = { moved: [], beams: [], left: [], cut: [] }; onBeams(T, set, g); return g; };
  let got = fit(B);
  if (most(got) < set.length) {
    const again = fit({ ...B, ...tight() });
    if (most(again) > most(got)) got = again;
  }
  const main = got.beams.find((b) => b.of.length === most(got));
  for (const b of got.beams) {
    if (b === main || (b.of.length >= 2 && Math.abs(b.y0 - main!.y0) < 1)) {
      out.beams.push(b);
      for (const u of b.of) if (u.lifted || Math.abs(u.y0 - b.y0) > 1e-6) out.moved.push({ u, y0: b.y0 });
    } else got.left.push(...b.of);
  }
  for (const u of got.left) if (u.lifted || !S.held.some((k) => carries(k, u))) out.left.push(u);
  return out;
}

function onBeams<T>(S: Stretch, loose: Upright<T>[], out: Settled<T>) {
  const rows: Upright<T>[][] = [];
  for (const u of [...loose].sort((a, b) => a.y0 - b.y0)) {
    const row = rows[rows.length - 1];
    if (row && u.y0 - row[0].y0 < 2.5) row.push(u); else rows.push([u]);
  }
  for (const row of rows) {
    let rest = row.sort((a, b) => a.s0 - b.s0);
    while (rest.length) {
      const beam = fitBeam(S, rest);
      if (!beam) { out.left.push(rest[0]); rest = rest.slice(1); continue; }
      out.beams.push(beam);
      rest = rest.filter((u) => !beam.of.includes(u));
    }
  }
}

function canDrop(S: Stretch, u: Upright, from: number) {
  const clear = (l: Patch[], pad: number) => !l.some((k) => hits(k, u.s0 - pad, u.s1 + pad, from, u.y0 - 0.02));
  return clear(S.stops, 0.02) && clear(S.panes, 0.05);
}

function fitBeam<T>(S: Stretch, row: Upright<T>[]): Settled<T>['beams'][number] | undefined {
  const first = row[0], d0 = Math.max(...row.map((u) => u.d));
  const d = Math.min(1.2, Math.max(0.22, d0 + 0.08));
  const lo = Math.min(...row.map((u) => u.y0)), hi = Math.max(...row.map((u) => u.y0));
  const block = [...S.stops, ...S.panes].filter((k) => k.y1 > lo - 2.6 && k.y0 < hi + 3.2 && k.s1 > S.s0 && k.s0 < S.s1);
  const want = Math.min(0.7, 0.4 + d * 0.4), shiftUp = 2;
  let best: Settled<T>['beams'][number] | undefined, score = -Infinity;
  for (const h of [want, 0.3, 0.22]) {
    const tries = new Set<number>([hi - h, lo - h, hi - h / 2, hi, lo]);
    for (const k of block) for (const y of [k.y1 + 0.02, k.y1, k.y0 - 0.02 - h]) if (y > lo - 1.5 - h && y < hi + shiftUp) tries.add(y);
    for (const y0 of tries) {
      if (y0 < S.ground + 2 || y0 + h > S.ceil) continue;
      const fits = (u: Upright<T>) => u.y1 - y0 - h >= Math.min(0.6, (u.y1 - u.y0) / 2) && u.y1 - y0 >= Math.min(1.5, u.y1 - u.y0 - h) && y0 - u.y0 <= shiftUp && u.y0 - y0 <= (u.lifted ? 2 : 1.5) + h && (y0 >= u.y0 - 1e-6 || u.lifted || canDrop(S, u, y0));
      if (!fits(first)) continue;
      const span = outside(S.s0, S.s1, union(block.filter((k) => k.y0 < y0 + h - 0.005 && k.y1 > y0 + 0.005).map((k): Span => [k.s0, k.s1])))
        .find(([a, b]) => a <= first.s0 + 0.03 && b >= first.s1 - 0.03);
      if (!span) continue;
      const of = [first];
      for (const u of row.slice(1)) if (u.s0 >= span[0] - 0.03 && u.s1 <= span[1] + 0.03 && fits(u)) of.push(u);
      const [s0, s1] = reach(S, of, span, y0, h, block);
      if (s1 - s0 < Math.max(...of.map((u) => u.s1 - u.s0)) + 0.5) continue;
      const shift = of.reduce((t, u) => t + Math.max(0, y0 - u.y0, u.y0 - y0 - h), 0) / of.length;
      const inside = Math.max(0, Math.min(h, y0 + h - first.y0));
      const v = of.length * 10 - shift * 4 - inside * 2 - (want - h) * 6 + Math.min(s1 - s0, 8) * 0.15;
      if (v > score) { score = v; best = { s0, s1, y0, y1: y0 + h, d, of }; }
    }
    if (best && best.of.length === row.length) break;
  }
  return best;
}

function reach(S: Stretch, of: Solid[], [a, b]: Span, y0: number, h: number, block: Patch[]): Span {
  const l = Math.min(...of.map((u) => u.s0)), r = Math.max(...of.map((u) => u.s1));
  if (of.length > 1) return [a, b];
  let s0 = l - 1, s1 = r + 1;
  for (const k of block) if (k.y1 <= y0 + 0.05 && k.y1 > y0 - 2 && k.s0 < r && k.s1 > l && !(S.panes.includes(k) && k.s1 - k.s0 > 8)) { s0 = Math.min(s0, k.s0 - 0.4); s1 = Math.max(s1, k.s1 + 0.4); }
  let L = a, R = b;
  for (const p of S.posts) if (p.y0 < y0 && p.y1 > y0 + h) { if (p.s1 <= l + 0.01) L = Math.max(L, p.s1 - 0.02); if (p.s0 >= r - 0.01) R = Math.min(R, p.s0 + 0.02); }
  if (l - L <= 4) s0 = L;
  if (R - r <= 4) s1 = R;
  return [Math.max(a, s0), Math.min(b, s1)];
}
