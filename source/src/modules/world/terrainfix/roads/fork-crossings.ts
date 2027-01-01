
import type { XZ } from '../../../../core/data.ts';
import type { Edge } from '../../graph.ts';
import { ROAD_Y, hwAt, isInner, type Crossing, type Junction, type Layout, type Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import { L } from '../../surfaces.ts';
import { wayOf } from '../../tags.ts';
import { Grid, inRing, lerp, segX } from '../../util.ts';

const W = 2.8;
const STRAY = 11;
const GAP = 0.8;
const WIDEST = 40;

export interface Span { a: XZ; b: XZ; w: number; style: Crossing['style']; parts: { st: Street; c: Crossing }[] }
interface Part { span?: Span }
const parts = new WeakMap<Crossing, Part>();
const all = new WeakMap<Layout, Span[]>();
export const spanOf = (c: Crossing): Span | undefined => parts.get(c)?.span;
export const spansOf = (lay: Layout): readonly Span[] => all.get(lay) ?? [];

const major = (st: Street) => st.e.cls === 'drive' && st.e.rank >= 3 && !st.e.hidden && !st.e.bridge && !st.prof && !st.minor && !st.inLot;

function isFork(j: Junction) {
  if (j.y !== undefined || j.sig) return false;
  const arms = j.arms.filter((a) => !a.st.minor);
  return arms.length >= 3 && arms.filter((a) => a.st.e.oneway).length >= 2 && arms.every((a) => major(a.st) && Math.abs(a.dx * arms[0].dx + a.dz * arms[0].dz) > 0.6);
}

function under(lay: Layout, x: number, z: number): Street | Junction | null {
  for (const j of lay.jGrid.at(x, z)) if (j.y === undefined && inRing(j.ring, x, z) && j.arms.some((a) => !a.st.minor)) return j;
  for (const { st, k } of lay.cover.at(x, z)) {
    if (!major(st)) continue;
    const h = st.e.line.probe(k, x, z);
    if (h.d < hwAt(st, h.s) && h.s >= st.end[0].trim - 0.05 && h.s <= st.e.line.len - st.end[1].trim + 0.05) return st;
  }
  return null;
}

interface Hit { st: Street; s: number; t: number }

function hits(lay: Layout, o: XZ, ux: number, uz: number, t0: number, t1: number): Hit[] {
  const A: XZ = [o[0] + ux * t0, o[1] + uz * t0], B: XZ = [o[0] + ux * t1, o[1] + uz * t1], out: Hit[] = [];
  for (const { e, k } of lay.g.segs.box(Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1]))) {
    const st = lay.streets[e.i];
    if (e.cls !== 'drive' || st.minor || e.hidden || out.some((h) => h.st === st)) continue;
    const x = segX(A, B, e.line.p[k], e.line.p[k + 1]);
    if (x) out.push({ st, s: lerp(e.line.s[k], e.line.s[k + 1], x[1]), t: lerp(t0, t1, x[0]) });
  }
  return out.sort((p, q) => p.t - q.t);
}

const joined = (a: Street, b: Street) => a.end[0].next?.st === b || a.end[1].next?.st === b;

export function joinCrossings(lay: Layout, styleOf: (tags: Record<string, string>) => Crossing['style']) {
  const spans: Span[] = [], seen = new Grid<Span>(32);
  for (const w of lay.streets) {
    const e: Edge = w.e;
    if (e.cls !== 'walk' || e.hidden || e.bridge || e.kind === 'cycleway' || (wayOf(e.tags) !== 'crossing' && !e.tags.crossing)) continue;
    const style = styleOf(e.tags);
    if (style === 'none' || e.tags.crossing === 'traffic_signals') continue;
    const p = e.line.p, o = p[0], q = p[p.length - 1], len = Math.hypot(q[0] - o[0], q[1] - o[1]);
    if (len < 3 || e.line.len > len * 1.08) continue;
    const ux = (q[0] - o[0]) / len, uz = (q[1] - o[1]) / len, P = (t: number, v = 0): XZ => [o[0] + ux * t - uz * v, o[1] + uz * t + ux * v];
    const first = hits(lay, o, ux, uz, -0.5, len + 0.5);
    if (!first.length) continue;
    const near = (h: Hit) => h.st.shared || [0, 1].some((k) => { const en = h.st.end[k], d = k ? h.st.e.line.len - h.s : h.s; return !!en.junction && d < en.trim + 6 && isFork(en.junction); });
    if (!first.some(near)) continue;
    const seed = first.find((h) => under(lay, ...P(h.t)));
    if (!seed) continue;
    const reach = (dir: number) => {
      let t = seed.t, last = t;
      while (Math.abs(t - seed.t) < WIDEST && Math.abs(t - last) <= GAP) { t += dir * 0.2; if (under(lay, ...P(t))) last = t; }
      let out = last + dir * 0.2;
      for (let i = 0; i < 4; i++) { const m = (last + out) / 2; if (under(lay, ...P(m))) last = m; else out = m; }
      return last;
    };
    const t0 = reach(-1), t1 = reach(1);
    if (t1 - t0 > WIDEST || t0 < -6 || t1 > len + 6) continue;
    const mid = P((t0 + t1) / 2);
    if (seen.near(mid[0], mid[1], 6).some((s) => Math.hypot((s.a[0] + s.b[0]) / 2 - mid[0], (s.a[1] + s.b[1]) / 2 - mid[1]) < 6)) continue;
    const over = hits(lay, o, ux, uz, t0 - 0.3, t1 + 0.3);
    if (!over.length || over.some((h) => !major(h.st) || isInner(h.st))) continue;
    if (over.some((h) => { const [, , dx, dz] = h.st.e.line.at(h.s); return Math.abs(dx * ux + dz * uz) > 0.6; })) continue;
    let ok = true;
    for (let t = t0 + 0.3; t < t1 && ok; t += 1) for (const v of [-W / 2, 0, W / 2]) {
      const u = under(lay, ...P(t, v));
      if (u && 'arms' in u && !isFork(u)) ok = false;
    }
    if (!ok) continue;
    const lanes = over.filter((h, i) => !over.slice(0, i).some((g) => joined(g.st, h.st) || Math.abs(g.t - h.t) < 1.5));
    const atFork = over.some((h) => [0, 1].some((k) => { const en = h.st.end[k]; return !!en.junction && (k ? h.st.e.line.len - h.s : h.s) < en.trim && isFork(en.junction); }));
    if ((lanes.length < 2 && !atFork) || !over.some((h) => h.st.e.oneway)) continue;

    const along = (x: number, z: number) => (x - o[0]) * ux + (z - o[1]) * uz, off = (x: number, z: number) => -(x - o[0]) * uz + (z - o[1]) * ux;
    const found: { st: Street; c: Crossing; v: number; t: number }[] = [];
    const around = new Set<Street>(over.map((h) => h.st));
    for (const h of over) for (const en of h.st.end) { if (en.next) around.add(en.next.st); if (en.junction && isFork(en.junction)) for (const a of en.junction.arms) if (major(a.st)) around.add(a.st); }
    for (const st of around) for (const c of st.cross) {
      const [x, z, dx, dz] = st.e.line.at(c.s), v = off(x, z), t = along(x, z);
      if (parts.has(c) || Math.abs(v) > STRAY || t < t0 - 4 || t > t1 + 4 || Math.abs(dx * ux + dz * uz) > 0.7) continue;
      found.push({ st, c, v, t });
    }
    const painted = found.filter((f) => f.c.style !== 'none');
    if (found.some((f) => Math.abs(f.v) > 1.5 && otherCrossing(lay, e, f.st, f.c))) continue;
    const stray = Math.max(0, ...painted.map((f) => Math.abs(f.v)));
    const covered = painted.reduce((n, f) => n + 2 * f.st.e.hw - 1, 0);
    if (painted.length && stray < 1.5 && covered > t1 - t0 - 3 && lanes.length <= painted.length && !overlap(painted)) continue;
    if (painted.length && lanes.length < 2 && stray < 1.5) continue;

    const drawn = (st: Street) => st.e.line.len - st.end[0].trim - st.end[1].trim;
    const host = [...over].sort((m, n) => drawn(n.st) - drawn(m.st))[0];
    if (drawn(host.st) < 0.5) continue;
    for (const f of found) f.st.cross.splice(f.st.cross.indexOf(f.c), 1);
    const span: Span = { a: P(t0), b: P(t1), w: W, style, parts: [] };
    for (const h of over) {
      const c: Crossing = { s: h.s, w: W, style };
      h.st.cross.push(c);
      parts.set(c, h === host ? { span } : {});
      span.parts.push({ st: h.st, c });
    }
    spans.push(span); seen.add(span, mid[0], mid[1]);
  }
  if (spans.length) all.set(lay, spans);
}

function overlap(f: { st: Street; t: number }[]) {
  const s = [...f].sort((a, b) => a.t - b.t);
  return s.some((a, i) => i > 0 && a.t - s[i - 1].t < a.st.e.hw + s[i - 1].st.e.hw - 1.5);
}

function otherCrossing(lay: Layout, own: Edge, st: Street, c: Crossing) {
  const [x, z] = st.e.line.at(c.s);
  return lay.g.near(x, z, 3, (e) => e !== own && e.cls === 'walk' && e.kind !== 'cycleway' && wayOf(e.tags) === 'crossing').some((h) => Math.abs(h.dx * st.e.line.at(c.s)[2] + h.dz * st.e.line.at(c.s)[3]) < 0.7);
}

export function paintSpan(g: Mesh, c: Crossing, white: number, bias: number) {
  const part = parts.get(c);
  if (!part) return false;
  const S = part.span;
  if (!S) return true;
  g.use(L.paint, white, 1, bias);
  const len = Math.hypot(S.b[0] - S.a[0], S.b[1] - S.a[1]), ux = (S.b[0] - S.a[0]) / len, uz = (S.b[1] - S.a[1]) / len, h = len / 2 - 0.5;
  const cx = (S.a[0] + S.b[0]) / 2, cz = (S.a[1] + S.b[1]) / 2;
  const box = (t0: number, t1: number, v0: number, v1: number, lift = ROAD_Y + 0.01) => {
    const V = (t: number, v: number) => { const x = cx + ux * t - uz * v, z = cz + uz * t + ux * v; return [x, z, t, v, lift]; };
    g.drape([V(t0, v0), V(t1, v0), V(t1, v1), V(t0, v1)]);
  };
  const w = S.w / 2;
  if (S.style === 'surface') {
    box(-h, h, -w, w);
    g.use(L.pavers, 0xffffff, 1.1, bias + 1);
    box(-h, h, -w + 0.25, w - 0.25, ROAD_Y + 0.014);
    return true;
  }
  if (S.style !== 'lines') {
    const n = Math.max(1, Math.floor((2 * h) / 1.2));
    for (let i = 0; i < n; i++) { const q = (i - (n - 1) / 2) * 1.2; box(q - 0.3, q + 0.3, -w, w); }
  }
  if (S.style !== 'zebra') for (const d of [-1, 1]) box(-h, h, d * w - 0.15, d * w + 0.15);
  return true;
}

export function stopBehindSpans(lay: Layout) {
  for (const S of spansOf(lay)) for (const { st, c } of S.parts) for (const k of [0, 1]) {
    const en = st.end[k], d = k ? st.e.line.len - c.s : c.s;
    if (en.junction && isFork(en.junction) && d < en.trim + 12) en.stop = Math.min(Math.max(en.stop, d + c.w / 2 + 1), st.e.line.len - st.end[1 - k].trim);
  }
}
