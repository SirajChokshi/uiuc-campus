
import { FINISHES, finishBase } from './building-garden.ts';
import type { LaidCover, ResolvedGrounds } from './building-grounds.ts';
import type { Area, Bounds, Building, Road, WorldData, XZ } from './data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea } from './geo.ts';

export interface WalkEdit {
    width?: number;
    shift?: XZ;
    between?: [XZ, XZ];
    remove?: true;
}
export const WALK_FIELDS = ['width', 'shift', 'between', 'remove'];
export const reshapes = (v: Record<string, unknown>) => WALK_FIELDS.some((k) => v[k] !== undefined);

export const MIN_WIDTH = 0.9, MAX_WIDTH = 6, MAX_SLIDE = 3, WALK_NEAR = 15;
export const MAX_SPUR = 20, SPUR_AT = 6;
export const OVER_REACH = 15, MAX_OVER = 600;
const OVER_SIDE = 4;
const REACH = 30, SLACK = 10;

export interface WalkSite {
  G: ResolvedGrounds; key: string; b: Building; data: WorldData;
  no: (why: string) => never;
    named: (id: string) => Road[];
  shells: (q: Bounds) => { b: Building; q: Bounds }[];
  kept: (q: Bounds) => { a: Area; b: Bounds }[];
}

const isPt = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const fmt = ([x, z]: XZ) => `(${x.toFixed(1)}, ${z.toFixed(1)})`;
const r2 = (v: number) => Math.round(v * 100) / 100;
const span = (a: XZ, b: XZ) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const meet = (a: Bounds, b: Bounds, m = 0) => a.minX - m <= b.maxX && a.maxX + m >= b.minX && a.minZ - m <= b.maxZ && a.maxZ + m >= b.minZ;
const inside = (r: XZ[], [x, z]: XZ) => inPolygon([r], x, z);
const along = (t: XZ, a: XZ, b: XZ) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz; return l ? Math.max(0, Math.min(1, ((t[0] - a[0]) * dx + (t[1] - a[1]) * dz) / l)) : 0; };
const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const segDist = (p: XZ, a: XZ, b: XZ) => span(p, mix(a, b, along(p, a, b)));
const lineDist = (l: XZ[], p: XZ) => { let d = Infinity; for (let i = 1; i < l.length; i++) d = Math.min(d, segDist(p, l[i - 1], l[i])); return d; };
const edgeDist = (r: XZ[], p: XZ) => Math.min(lineDist(r, p), segDist(p, r[r.length - 1], r[0]));
const gapTo = (r: XZ[], p: XZ) => (inside(r, p) ? 0 : edgeDist(r, p));
const side = (a: XZ, b: XZ, c: XZ) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a: XZ, b: XZ, c: XZ, d: XZ) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const each = (l: XZ[], fn: (a: XZ, b: XZ) => boolean) => l.some((b, i) => i > 0 && fn(l[i - 1], b));
const crossing = (l: XZ[], m: XZ[]) => each(l, (a, b) => each(m, (c, d) => cross(a, b, c, d)));
const through = (l: XZ[], r: XZ[]) => l.some((p) => inside(r, p)) || crossing(l, [...r, r[0]]);
const tips = (r: Road): [XZ, XZ] => [r.points[0], r.points[r.points.length - 1]];
const halfOf = (r: Road) => (r.width || (isDrivable(r) ? 7 : 2)) / 2;

function stations(l: XZ[]) { const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + span(l[i - 1], l[i])); return s; }
const lengthOf = (l: XZ[]) => stations(l)[l.length - 1];
function pointAt(l: XZ[], s: number[], d: number): XZ {
  let i = 1;
  while (i < l.length - 1 && s[i] < d) i++;
  return mix(l[i - 1], l[i], Math.max(0, Math.min(1, (d - s[i - 1]) / (s[i] - s[i - 1] || 1))));
}
function stationOf(l: XZ[], s: number[], p: XZ) {
  let best = Infinity, at = 0;
  for (let i = 1; i < l.length; i++) {
    const t = along(p, l[i - 1], l[i]), d = span(p, mix(l[i - 1], l[i], t));
    if (d < best) { best = d; at = s[i - 1] + t * (s[i] - s[i - 1]); }
  }
  return { d: best, at };
}
const snap = (p: XZ): XZ => [r2(p[0]), r2(p[1])];
function slice(l: XZ[], s: number[], a: number, b: number): XZ[] {
  const end = (d: number) => { const i = s.findIndex((q) => Math.abs(q - d) < 0.01); return i >= 0 ? l[i] : snap(pointAt(l, s, d)); };
  return [end(a), ...l.filter((_, i) => s[i] > a + 0.05 && s[i] < b - 0.05), end(b)];
}
function samples(l: XZ[], step = 1): XZ[] {
  const s = stations(l), len = s[s.length - 1], n = Math.max(1, Math.ceil(len / step));
  return Array.from({ length: n + 1 }, (_, i) => pointAt(l, s, (len * i) / n));
}

const role = (r: Road) => r.tags?.footway ?? r.tags?.path ?? '';
const plainWalk = (r: Road) => (r.kind === 'footway' || r.kind === 'path') && !role(r) && !r.bridge && !r.tunnel && !Number(r.layer ?? r.tags?.layer ?? 0)
  && r.tags?.covered !== 'yes' && r.tags?.indoor !== 'yes' && !r.tags?.tunnel && !r.tags?.bridge && !r.tags?.connector;

const splits = new WeakMap<ResolvedGrounds, Map<string, Road[]>>();
export function withSplits<T>(G: ResolvedGrounds, id: string, to: T): T[] {
  const more = splits.get(G)?.get(id);
  return more ? [to, ...(more as unknown as T[])] : [to];
}
export const isSplit = (G: ResolvedGrounds, id: string) => !!splits.get(G)?.has(id);

function waysAround(S: WalkSite, q: Bounds, m: number): Road[] {
  const out: Road[] = [];
  for (const r of S.data.roads ?? []) {
    if (!(r?.points?.length > 1) || r.tunnel || r.bridge) continue;
    const e = S.G.edits.get(r.id);
    if (e && !e.to) continue;
    const o = (e?.to as Road | undefined) ?? r;
    if (!meet(q, boundsOf(o.points), m)) continue;
    out.push(...withSplits(S.G, r.id, o));
  }
  return out;
}
const joined = (p: XZ, others: Road[], tol = 0.5) => others.find((o) => lineDist(o.points, p) < tol);
function metAlong(l: XZ[], others: Road[]) {
  const a = l[0], b = l[l.length - 1];
  return others.find((o) => tips(o).some((t) => span(t, a) > 0.5 && span(t, b) > 0.5 && lineDist(l, t) < 0.5) || crossing(l, o.points));
}

function offKept(S: WalkSite, id: string, pts: XZ[], half: number) {
  for (const p of samples(pts)) {
    const h = S.G.homeAt(p[0], p[1]);
    if (h) S.no(`${id} reaches onto the grounds of ${h.name}`);
  }
  const q = boundsOf(pts);
  for (const h of S.G.kept) if (meet(q, boundsOf(h.ring), half) && (through(pts, h.ring) || samples(pts).some((p) => edgeDist(h.ring, p) < half))) S.no(`${id} reaches onto the grounds of ${h.name}`);
}

export function reshapeWalk(v: Record<string, unknown>, S: WalkSite, finish: (r: Road) => Road): string {
  const { G, b, key, no } = S, id = v.id as string, foot = b.polygon[0];
  const all = S.named(id);
  if (!all.length) no(`no mapped way "${id}"`);
  for (const r of all.slice(0, 1)) if (!plainWalk(r)) no(`${r.id} keeps its shape; only footways and paths at grade, other than sidewalks and crossings, can be reshaped or removed`);
  const free = (r: Road) => {
    if (!plainWalk(r)) no(`${r.id} keeps its shape; only footways and paths at grade, other than sidewalks and crossings, can be reshaped or removed`);
    const e = G.edits.get(r.id);
    if (e) no(`${r.id} is already changed by ${e.by}; give every change to one walk in one entry`);
  };
  if (v.remove !== undefined) {
    if (v.remove !== true) no('"remove" can only be true');
    if (Object.keys(v).some((k) => k !== 'id' && k !== 'remove')) no('"remove": true takes no other change');
    return removeSpur(all, S, free);
  }
  if (v.width === undefined && v.shift === undefined) no('"between" goes with "width" or "shift"');
  const width = v.width as number | undefined;
  if (width !== undefined && (typeof width !== 'number' || !(width >= MIN_WIDTH && width <= MAX_WIDTH))) no(`"width" of a walk is ${MIN_WIDTH} to ${MAX_WIDTH} m`);
  const shift = v.shift as XZ | undefined;
  if (shift !== undefined) {
    if (!isPt(shift)) no('"shift" is [dx, dz] in metres');
    const by = Math.hypot(shift[0], shift[1]);
    if (by < 0.05 || by > MAX_SLIDE) no(`"shift" moves a walk by up to ${MAX_SLIDE} m`);
    if (v.end !== undefined) no('give "shift" or "end", not both');
  }
  const cut = v.between as [XZ, XZ] | undefined;
  if (cut !== undefined && !(Array.isArray(cut) && cut.length === 2 && cut.every(isPt))) no('"between" is two [x, z] points on the walk');

  const far = (r: Road) => samples(r.points, 2).map((p) => gapTo(foot, p));
  let list = all;
  if (cut) {
    list = all.filter((r) => cut.every((p) => lineDist(r.points, p) < 2));
    if (!list.length) no(`"between" needs two points within 2 m of one piece of ${id}`);
    list = list.slice(0, 1);
  } else if (all.length > 1) {
    list = all.filter((r) => { const d = far(r); return plainWalk(r) && Math.min(...d) <= WALK_NEAR && Math.max(...d) <= REACH + SLACK; });
    if (!list.length) list = all.slice(0, 1);
  }
  if (list.length > 1 && (shift || v.end !== undefined)) no(`"${shift ? 'shift' : 'end'}" moves one piece; name it, such as ${list[0].id}`);

  const done: { id: string; to: Road; more: Road[] }[] = [];
  for (const r of list) {
    free(r);
    let o = finish(r), line = o.points, s = stations(line);
    const len = s[s.length - 1];
    let a = 0, c = len;
    if (cut) {
      [a, c] = cut.map((p) => stationOf(line, s, p).at).sort((m, n) => m - n);
      if (a < 1) a = 0;
      if (c > len - 1) c = len;
      if (c - a < 2) no('"between" marks less than 2 m of the walk');
    }
    const part = slice(line, s, a, c), d = samples(part).map((p) => gapTo(foot, p)), lo = Math.min(...d), hi = Math.max(...d);
    if (lo > WALK_NEAR) no(`${r.id} passes ${lo.toFixed(1)} m from the building; a reshaped walk passes within ${WALK_NEAR} m`);
    if (hi > (cut ? REACH : REACH + SLACK)) no(`${r.id} reaches ${hi.toFixed(1)} m from the building; ${cut ? `keep "between" within ${REACH} m` : 'mark the stretch to change with "between"'}`);
    const was = halfOf(r), half = width !== undefined ? width / 2 : was;
    offKept(S, r.id, part, half);
    const box = boundsOf(part), others = waysAround(S, boundsOf(line), 8).filter((m) => m.id !== r.id);
    const old = part;
    let now = part;
    if (shift) {
      const by = Math.hypot(shift[0], shift[1]), run = c - a;
      const hit = metAlong(part, others);
      if (hit) no(`${r.id} meets ${hit.id} along the stretch to shift; mark a clear stretch with "between"`);
      const holdA = a > 0 || !!joined(part[0], others), holdC = c < len || !!joined(part[part.length - 1], others);
      if (!holdA && !holdC) no(`${r.id} joins no other way`);
      const need = Math.max(1.5, by * 1.5), held = +holdA + +holdC;
      if (run < need * held) no(`${run.toFixed(1)} m of ${r.id} is too short to take up that shift; it needs ${(need * held).toFixed(1)} m`);
      const ease = Math.min(run / held, Math.max(need, by * 3, 3));
      const ps = stations(part), marks = [...ps];
      if (holdA) marks.push(ease);
      if (holdC) marks.push(run - ease);
      marks.sort((m, n) => m - n);
      now = [];
      let last = -1;
      for (const m of marks) {
        if (m - last < 0.2 && m < run) continue;
        if (m === run && m - last < 0.2 && now.length > 1) now.pop();
        last = m;
        const k = Math.min(1, holdA ? m / ease : 1, holdC ? (run - m) / ease : 1), p = m <= 0 ? part[0] : m >= run ? part[part.length - 1] : pointAt(part, ps, m);
        now.push(k <= 0 ? p : snap([p[0] + shift[0] * k, p[1] + shift[1] * k]));
      }
      for (const m of others) if (crossing(now, m.points) && !crossing(old, m.points)) no(`would cross ${m.name || m.id}`);
      for (const { a: z } of S.kept(boundsOf(now))) if (through(now, z.polygon[0]) && !through(old, z.polygon[0])) no(`would run onto ${z.name || `${z.kind} ${z.id}`}`);
      offKept(S, r.id, now, half);
      line = [...line.filter((_, i) => s[i] < a - 0.05), ...now, ...line.filter((_, i) => s[i] > c + 0.05)];
      const before = stations(line), i0 = line.indexOf(now[0]);
      s = before; a = s[i0]; c = s[i0 + now.length - 1];
      o = { ...o, points: line };
    }
    if (shift || half > was) {
      const P = samples(now), Q = samples(old), near = (l: XZ[], ring: XZ[]) => Math.min(...l.map((p) => gapTo(ring, p)));
      for (const { b: n } of S.shells(box)) {
        const ring = n.polygon[0], gap = near(P, ring) - half, gap0 = near(Q, ring) - was;
        if (n.id === b.id) { if (shift && through(now, ring) && !through(old, ring)) no('would run through the building'); continue; }
        if (gap < 0 && gap < gap0 - 0.05) no(`would run into ${n.name || n.id}`);
      }
      const onto = (l: XZ[], h: number) => Math.max(0, ...l.map((p) => { let w = 0; for (const m of others) if (isDrivable(m) && m.kind !== 'service') w = Math.max(w, halfOf(m) + h - lineDist(m.points, p)); return w; }));
      const w1 = onto(P, half);
      if (w1 > 0.05 && w1 > onto(Q, was) + 0.05) no('would reach onto a public road');
    }
    const more: Road[] = [];
    if (width !== undefined) {
      const tags = { ...o.tags }, left = (tags.inferred ?? '').split(',').filter((k) => k && k !== 'width').join(',');
      if (left) tags.inferred = left; else delete tags.inferred;
      const total = s[s.length - 1];
      if (a <= 0.01 && c >= total - 0.01) o = { ...o, width, tags };
      else {
        const cuts = [0, ...(a > 0.01 ? [a] : []), ...(c < total - 0.01 ? [c] : []), total];
        const node = (i: number) => (i === 0 ? r.from : i === cuts.length - 1 ? r.to : r.from !== undefined && r.to !== undefined ? `${r.id}~${i}` : undefined);
        const pieces = cuts.slice(1).map((e, i): Road => {
          const mid = Math.abs(cuts[i] - a) < 0.01;
          const p: Road = { ...o, id: i ? `${r.id}~${i}` : r.id, points: slice(line, s, cuts[i], e), ...(mid ? { width, tags } : {}) };
          if (node(i) !== undefined) p.from = node(i);
          if (node(i + 1) !== undefined) p.to = node(i + 1);
          return p;
        });
        o = pieces[0]; more.push(...pieces.slice(1));
      }
    }
    done.push({ id: r.id, to: o, more });
  }
  for (const { id: i, to, more } of done) {
    G.edits.set(i, { by: key, layer: 'roads', to });
    if (more.length) { let m = splits.get(G); if (!m) splits.set(G, (m = new Map())); m.set(i, more); }
  }
  const said = [width !== undefined && `${width} m wide`, shift && `shifted by [${shift.join(', ')}]`, v.end !== undefined && `ending at ${fmt(v.end as XZ)}`, v.surface !== undefined && `in ${v.surface}`, v.smooth && 'smoothed'];
  return `reshapes ${cut ? 'part of ' : ''}${list.map((r) => r.id).join(' ')}: ${said.filter(Boolean).join(', ')}`;
}

function removeSpur(all: Road[], S: WalkSite, free: (r: Road) => void): string {
  const { G, b, key, no } = S, foot = b.polygon[0], id = all[0].id;
  all.forEach(free);
  let line = [...all[0].points];
  const left = all.slice(1);
  while (left.length) {
    const i = left.findIndex((r) => tips(r).some((t) => span(t, line[0]) < 0.3 || span(t, line[line.length - 1]) < 0.3));
    if (i < 0) no(`${id} and ${left[0].id} do not join; name one piece`);
    const p = left.splice(i, 1)[0].points;
    if (span(p[0], line[line.length - 1]) < 0.3) line = [...line, ...p.slice(1)];
    else if (span(p[p.length - 1], line[line.length - 1]) < 0.3) line = [...line, ...[...p].reverse().slice(1)];
    else if (span(p[p.length - 1], line[0]) < 0.3) line = [...p, ...line.slice(1)];
    else line = [...[...p].reverse(), ...line.slice(1)];
  }
  const len = lengthOf(line);
  if (len > MAX_SPUR) no(`${id} is ${len.toFixed(1)} m long; a dead-end walk that goes is at most ${MAX_SPUR} m`);
  const p = line[0], q = line[line.length - 1], dp = gapTo(foot, p), dq = gapTo(foot, q), [inner, outer] = dp <= dq ? [p, q] : [q, p], d = Math.min(dp, dq);
  if (d > SPUR_AT) no(`${id} ends ${d.toFixed(1)} m from the building; a walk that goes ends within ${SPUR_AT} m of it`);
  const box = boundsOf(line), ids = new Set(all.map((r) => r.id)), others = waysAround(S, box, 15).filter((o) => !ids.has(o.id));
  for (const { b: n } of S.shells(box)) if (n.id !== b.id && (gapTo(n.polygon[0], inner) < d || through(line, n.polygon[0]))) no(`${id} leads to ${n.name || n.id}`);
  offKept(S, id, line, 0);
  if (samples(line).some(([x, z]) => G.roadAt(x, z))) no(`${id} reaches onto a public road`);
  const on = joined(inner, others, 1) ?? metAlong(line, others);
  if (on) no(`${id} is no dead end; it joins ${on.id}`);
  const walks = others.filter((o) => !isDrivable(o) && o.kind !== 'rail');
  for (const o of walks) for (const t of tips(o)) {
    if (span(t, outer) < 1 || lineDist(line, t) > 12 || joined(t, others.filter((m) => m !== o), 0.8)) continue;
    const rest = Math.min(...walks.filter((m) => m !== o).map((m) => lineDist(m.points, t)));
    if (lineDist(line, t) < rest) no(`${o.id} ends nearby and may be reached over ${id}`);
  }
  for (const r of all) G.edits.set(r.id, { by: key, layer: 'roads' });
  return `removes the dead-end walk ${all.map((r) => r.id).join(' ')}`;
}

const PLAIN_OVER = ['concrete', 'sidewalk', 'asphalt', 'brick'];
export const pavedFinish = (name: unknown) => finishBase(name) === 'concrete';

export function checkOver(v: unknown, name: string, ring: XZ[], size: number, S: Pick<WalkSite, 'G' | 'b' | 'no' | 'shells'>): { over?: true } {
  if (v === undefined || v === false) return {};
  const { G, b, no } = S, foot = b.polygon[0];
  if (v !== true) no('"over" is true or false');
  if (!PLAIN_OVER.includes(name) && !pavedFinish(name)) no(`"over" takes paving: ${[...PLAIN_OVER, ...Object.keys(FINISHES).filter(pavedFinish)].join(', ')}`);
  const used = G.covers.reduce((t, c) => t + (c.over && c.of === b.id ? Math.abs(ringArea(c.ring)) : 0), 0);
  if (used + size > MAX_OVER) no(`cover over walks around one building is limited to ${MAX_OVER} m²`);
  const rim = samples([...ring, ring[0]]);
  const q = boundsOf(foot), grow: Bounds = { minX: q.minX - OVER_REACH, minZ: q.minZ - OVER_REACH, maxX: q.maxX + OVER_REACH, maxZ: q.maxZ + OVER_REACH };
  const others = S.shells(grow).filter((o) => o.b.id !== b.id);
  for (const p of rim) {
    const d = gapTo(foot, p);
    if (d > OVER_REACH) no(`${fmt(p)} is ${d.toFixed(1)} m from the building; cover over walks stays within ${OVER_REACH} m`);
    for (const { b: n } of others) if (gapTo(n.polygon[0], p) + OVER_SIDE < d) no(`${fmt(p)} lies in front of ${n.name || n.id}; cover over walks stays in front of its own building`);
  }
  return { over: true };
}

export function metFinish(G: ResolvedGrounds, of: string, from: XZ, u: XZ, half: number, run: number): { finish?: string } {
  const mine = G.covers.filter((c): c is LaidCover & { finish: string } => c.of === of && pavedFinish(c.finish)).reverse();
  if (!mine.length) return {};
  for (let d = -0.5; d <= run; d += 0.5) for (const o of [0, -0.6, 0.6]) {
    const p: XZ = [from[0] + u[0] * d - u[1] * o * half, from[1] + u[1] * d + u[0] * o * half];
    const c = mine.find((m) => inside(m.ring, p) && !m.holes.some((h) => inside(h, p)));
    if (c) return { finish: c.finish };
  }
  return {};
}
