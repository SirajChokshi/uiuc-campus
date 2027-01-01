import { outside, union } from '../carve.ts';
import { porchFit, porchSpan, type PorchFit } from '../fixes/porch-fit.ts';
import type { Colonnade, Door, Model, Run } from '../model.ts';
import { seatedSpan } from './balcony-deck.ts';



type Span = [number, number];

export interface SharedPorch {
  lead: Door;
  doors: Door[];
  span: Span;
  depth: number;
  fit: PorchFit;
  posts: number[];
  cols?: Colonnade;
  rails: Span[];
}

const cache = new WeakMap<Door[], Map<Door, SharedPorch>>();
const joined = new WeakMap<Colonnade, Door[]>();
const runOf = (o: Door) => o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0];
const floor = (o: Door) => o.ground + o.rise;

function find(m: Model): Map<Door, SharedPorch> {
  const out = new Map<Door, SharedPorch>();
  const runs = new Map<Run, { o: Door; s: Span }[]>();
  for (const o of m.doors ?? []) {
    if (o.kind !== 'porch' || o.wall.arc || o.seat || o.shade || o.ramp || o.fit?.deck || o.cols?.arc || o.cols?.path || seatedSpan(o) || !o.wall.runs.length) continue;
    const r = runOf(o), l = runs.get(r) ?? [];
    l.push({ o, s: porchSpan(o, r) });
    runs.set(r, l);
  }
  for (const list of runs.values()) {
    if (list.length < 2) continue;
    list.sort((p, q) => p.s[0] - q.s[0]);
    for (let i = 0; i < list.length;) {
      let j = i + 1, end = list[i].s[1];
      while (j < list.length && list[j].s[0] < end + 0.4 && Math.abs(floor(list[j].o) - floor(list[i].o)) < 0.25) end = Math.max(end, list[j++].s[1]);
      const group = list.slice(i, j), run = runOf(list[i].o);
      i = j;
      if (group.length < 2) continue;
      const doors = group.map((g) => g.o).sort((p, q) => p.s - q.s);
      const lead = doors.find((o) => o.cols) ?? doors.find((o) => o.main) ?? doors[0];
      const span: Span = [group[0].s[0], end], K = lead.cols;
      if (doors.some((o) => o.mass !== lead.mass)) continue;
      const depth = Math.max(...doors.map((o) => o.depth));
      const fits = doors.map((o) => porchFit(m, o, ...span));
      const low = fits.reduce((p, q) => (q.ceiling + q.beam + q.pitch < p.ceiling + p.beam + p.pitch ? q : p));
      const fit = { ...low, gable: Math.min(...fits.map((f) => f.gable)) };
      const lift = Math.max(...doors.map((o) => floor(o) + o.h)) + 0.1 - fit.ceiling;
      if (lift > 0) { fit.ceiling += lift; fit.pitch = Math.max(Math.min(fit.pitch, 0.12), fit.pitch - lift); }
      span[0] = Math.max(run.s0, Math.min(span[0], doors[0].s - doors[0].w / 2 - 0.5));
      const last = doors[doors.length - 1];
      span[1] = Math.min(run.s1, Math.max(span[1], last.s + last.w / 2 + 0.5));
      const ways = doors.map((o): Span => [o.s - o.w / 2 - 0.45, o.s + o.w / 2 + 0.45]);
      const inset = K ? K.r + 0.1 : 0.15, a = span[0] + inset, b = span[1] - inset;
      const clear = (s: number, gap: number) => !doors.some((o) => Math.abs(o.s - s) < o.w / 2 + gap);
      const posts: number[] = [];
      const add = (s: number, gap: number, way = 0.4) => { if (s >= a - 0.01 && s <= b + 0.01 && clear(s, way) && posts.every((p) => Math.abs(p - s) >= gap)) posts.push(s); };
      for (const o of doors) for (const s of o.cols?.at ?? []) add(Math.min(b, Math.max(a, s)), 0.8);
      add(a, 1.2, 0.15); add(b, 1.2, 0.15);
      for (const o of doors) if (!o.cols) { add(o.s - o.w / 2 - 0.55, 1.5); add(o.s + o.w / 2 + 0.55, 1.5); }
      posts.sort((p, q) => p - q);
      const marks = [a, ...posts, b];
      for (let k = 1; k < marks.length; k++) {
        const len = marks[k] - marks[k - 1], n = Math.ceil(len / 4.2);
        for (let t = 1; t < n; t++) add(marks[k - 1] + (len * t) / n, 1.5);
      }
      posts.sort((p, q) => p - q);
      if (posts.length < 2) continue;
      const cols = K && { ...K, at: posts, out: depth - K.r - 0.1 };
      if (cols) joined.set(cols, doors);
      const S: SharedPorch = { lead, doors, span, depth, fit, posts, cols, rails: outside(span[0] + 0.15, span[1] - 0.15, union(ways)) };
      for (const o of doors) out.set(o, S);
    }
  }
  return out;
}

export const sharesPorch = (k: Colonnade, o: Door) => !!joined.get(k)?.includes(o);

export function sharedPorch(m: Model, o: Door) {
  if (!m.doors || m.doors.length < 2) return undefined;
  let all = cache.get(m.doors);
  if (!all) cache.set(m.doors, (all = find(m)));
  return all.get(o);
}
