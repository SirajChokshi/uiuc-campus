import type { Building, GableSpec, RakeSpec } from '../../../core/data.ts';
import { outside, union } from '../carve.ts';
import type { Shop } from '../fittings.ts';
import { gablesOf, type GableEnd } from '../gable.ts';
import { SURF, at, edgeAB, isStone, pt2, type Surf } from '../mesh.ts';
import { inMass, type City, type Model, type Wall } from '../model.ts';
import type { Crest, Fit, Gable, Lights } from '../place.ts';
import { clip, type Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import { MODE, isGlassy, material, num, parseColor, type Style, type Win } from '../style.ts';
import { fact } from './toolkit-table.ts';
import { heightAt, runsOf, sweepOn, type P2 } from './toolkit-sweep.ts';

export interface Rake { runs: P2[][]; kind: 'board' | 'cornice' | 'coping' | 'ornate'; thick: number; depth: number; surf: Surf; sill: 'closed' | 'returns' | 'open'; modillions: boolean; spec: RakeSpec;   back: number; least: number;   gap?: number;   split?: { hung: P2[][]; bare: P2[][] } }

export interface GableKit { rake?: Rake; sheet?: Sheet }

type Rect = { s0: number; s1: number; y0: number; y1: number };

export interface Sheet { e: Edge; s0: number; s1: number; foot: number;   stand: number; top: P2[]; cols: number; win: Win; id: number; gaps: Rect[] }

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const ahead = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
const isRec = (v: unknown): v is RakeSpec => !!v && typeof v === 'object' && !Array.isArray(v);

const recorded = new WeakSet<object>();
export function gableList(b: Building): GableSpec[] {
  const rakes = fact(b, 'rakes');
  if (!Array.isArray(rakes) || !rakes.length) return Array.isArray(b.gables) ? b.gables : [];
  const first = rakes.filter(isRec).slice(0, 20).map(({ side, yaw, at: where, part, span, along: mid, ...rake }): GableSpec => {
    recorded.add(rake);
    return { side, yaw, at: where, part, span, along: mid, rake };
  });
  return [...first, ...(Array.isArray(b.gables) ? b.gables : [])];
}

function hidden(m: Model, mi: number, e: Edge, s: number, y: number) {
  const [x, z] = pt2(e, s, 0.3);
  return m.masses.some((o, i) => i !== mi && o.y0 < y && inMass(o, x, z) && Math.max(o.y1, m.detail![i].roof.heightAt(x, z)) > y);
}

function exposed(m: Model, mi: number, e: Edge, run: P2[]): P2[][] {
  const out: P2[][] = [];
  let cur: P2[] | undefined;
  for (let i = 1; i < run.length; i++) {
    const p = run[i - 1], q = run[i], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.6));
    const P = (t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    for (let k = 0; k < n; k++) {
      const c = P((k + 0.5) / n);
      if (hidden(m, mi, e, c[0], c[1] - 0.3)) { cur = undefined; continue; }
      if (!cur) { out.push((cur = [P(k / n)])); cur.push(P((k + 1) / n)); }
      else if (k === 0) cur.push(P(1 / n));
      else cur[cur.length - 1] = P((k + 1) / n);
    }
  }
  return out.filter((r) => r[r.length - 1][0] - r[0][0] > 0.6);
}

function overhangs(R: RoofPlan, g: GableEnd) {
  const out: { s0: number; s1: number; over: number }[] = [];
  for (const v of R.eaves) {
    if (v.inner) continue;
    const [A, B, C] = v.q, sm = along(g.e, (A[0] + B[0]) / 2, (A[2] + B[2]) / 2);
    if (Math.abs(ahead(g.e, A[0], A[2])) > 0.3 || Math.abs(ahead(g.e, B[0], B[2])) > 0.3 || sm < g.s0 - 0.3 || sm > g.s1 + 0.3) continue;
    if (!v.rake && Math.abs(A[1] - B[1]) < 0.05) continue;
    const a = along(g.e, A[0], A[2]), b = along(g.e, B[0], B[2]);
    out.push({ s0: Math.min(a, b), s1: Math.max(a, b), over: ahead(g.e, C[0], C[2]) });
  }
  return out;
}

function leastUnder(runs: P2[][], held: (s: number) => number) {
  let least = Infinity;
  for (const r of runs) for (let i = 1; i < r.length; i++) least = Math.min(least, held((r[i - 1][0] + r[i][0]) / 2));
  return least;
}

function splitRuns(runs: P2[][], held: (s: number) => number) {
  const out = { hung: [] as P2[][], bare: [] as P2[][] };
  for (const r of runs) {
    let cur: P2[] | undefined, was: P2[][] | undefined;
    for (let i = 1; i < r.length; i++) {
      const to = held((r[i - 1][0] + r[i][0]) / 2) > 0 ? out.hung : out.bare;
      if (!cur || to !== was) to.push((cur = [r[i - 1]]));
      cur.push(r[i]); was = to;
    }
  }
  return out;
}

const smooth = (s: Surf, kind: Rake['kind']): Surf =>
  isStone(s.s) && s.s !== SURF.terracotta ? { c: s.c, s: SURF.dressed } : s.s === SURF.wood || s.s === SURF.siding || s.s === SURF.stucco ? { c: s.c, s: kind === 'cornice' ? SURF.dressed : SURF.plain } : s;

function nested(m: Model, mi: number, g: GableEnd) {
  const W = g.s1 - g.s0;
  return m.detail!.some((D, i) => i !== mi && D.roof.walls.some((w) => Math.abs(ahead(g.e, w.e.a[0], w.e.a[1])) < 1.5 && w.e.nx * g.e.nx + w.e.nz * g.e.nz > 0.98) && gablesOf(D.roof).some((o) => {
    const d = Math.abs(ahead(g.e, o.e.a[0], o.e.a[1])), c = along(g.e, ...pt2(o.e, o.apex)), w = o.s1 - o.s0;
    return o.e.nx * g.e.nx + o.e.nz * g.e.nz > 0.98 && d > 0.01 && d < 1.5 && Math.abs(c - g.apex) < 0.6 && Math.abs(w - W) < Math.max(2, W * 0.3);
  }));
}

const KINDS: Rake['kind'][] = ['board', 'cornice', 'coping', 'ornate'];

export function rakeOf(m: Model, mi: number, g: GableEnd, given: RakeSpec | undefined, prev: Rake | undefined, st: Style, crest?: Crest, only = false): Rake | undefined {
  if (!isRec(given)) return prev;
  if (only && given.kind === 'cornice' && !crest && st.cornice <= 0 && m.detail!.some((d) => d.style.cornice > 0 && d.roof.walls.length)) return prev;
  if (only && (g.top - g.base < 1.2 || g.s1 - g.s0 < 2.5 || porticoed(m, g) || (!crest && (m.detail![mi].roof.shape === 'skillion' || nested(m, mi, g))))) return prev;
  const spec: RakeSpec = { ...prev?.spec, ...given };
  const H = g.top - g.base, W = g.s1 - g.s0;
  if (spec.kind === 'none' || spec.thickness === 0 || H < 0.5 || W < 1) return undefined;
  const kind = KINDS.find((k) => k === spec.kind) ?? 'cornice', grand = kind === 'cornice';
  const pitchedCrest = !!crest && crest.kind === 'gable' && crest.back > 0;
  const strips = crest ? [] : overhangs(m.detail![mi].roof, g);
  const over = crest ? (pitchedCrest ? 0.4 : 0) : strips.reduce((o, v) => Math.max(o, v.over), 0);
  const guess = grand ? Math.max(0.36, Math.min(0.8, H * 0.15, Math.max(st.cornice * 1.2, W * 0.035))) : kind === 'coping' ? Math.max(0.24, Math.min(0.45, W * 0.03)) : Math.max(0.26, Math.min(0.38, 0.22 + H * 0.03));
  const thick = Math.min(H * 0.4, W * 0.15, num(spec.thickness, 0.06, 2.5) ?? guess);
  const least = over > 0 ? over + 0.035 : crest ? 0.14 : 0.1;
  const depth = Math.max(least, num(spec.depth, 0.03, 2) ?? (grand ? Math.max(over + 0.08, Math.min(0.55, Math.max(0.25, st.cornice || thick * 0.7))) : kind === 'coping' ? Math.max(0.14, least) : least + (over > 0 ? 0 : 0.02)));
  const like = crest ? crest.cap : st.trim;
  const pick = grand || kind === 'coping' ? { c: like.c, s: SURF.dressed } : like;
  const surf = spec.material || parseColor(spec.color) !== undefined ? smooth(material(spec.material, spec.color, pick), kind) : smooth(pick, kind);
  const lift = pitchedCrest ? 0.14 : kind === 'coping' && !over ? 0.04 : 0.01;
  const runs = runsOf(g.segs).flatMap((r) => (crest ? [r] : exposed(m, mi, g.e, r))).map((r) => r.map(([s, y]): P2 => [s, y + lift]));
  if (!runs.length) return undefined;
  const sill = spec.base === 'closed' || spec.base === 'returns' || spec.base === 'open' ? spec.base : grand && (crest || (st.cornice <= 0 && !over)) ? 'closed' : 'open';

  const held = (s: number) => (crest ? over : strips.reduce((o, v) => (s >= v.s0 - 0.05 && s <= v.s1 + 0.05 ? Math.max(o, v.over) : o), 0));
  let back = grand || depth < 0.3 ? depth + 0.02 : 0.08, split: Rake['split'];
  if (back === 0.08 && depth - back > leastUnder(runs, held) + 0.01) {
    if (!crest && sill === 'open' && num(spec.depth, 0.03, 2) === undefined) split = splitRuns(runs, held);
    const under = leastUnder(split?.hung ?? runs, held);
    if (depth - back > under + 0.01) back = under > 0 ? depth - under + 0.05 : depth + 0.02;
  }
  return { runs, kind, thick, depth, surf, sill, least, modillions: spec.modillions === true, spec, back, ...(split ? { split } : {}) };
}

function profile(r: Rake, lod: number, fine: boolean): P2[] {
  const t = r.thick, d = r.depth, b = d - r.back;
  if (lod > 1) return [[0, d + 0.06], [t, d + 0.06]];
  if (r.kind === 'coping') return lod ? [[0, b], [0, d], [t, d], [t, b]] : [[0, b], [0.03, d], [t - 0.02, d], [t, d - 0.02], [t, b]];
  if (r.kind !== 'cornice') return lod || !fine ? [[0, b], [0, d], [t, d], [t, b]] : [[0, b], [0, d + 0.02], [t * 0.25, d + 0.02], [t * 0.3, d], [t, d], [t, b]];
  if (lod) return [[0, b], [0, d], [t * 0.45, d], [t * 0.6, d * 0.45], [t, d * 0.4], [t, b]];
  return [[0, b], [0.005, d], [t * 0.1, d], ...(fine ? [[t * 0.2, d * 0.88] as P2] : []), [t * 0.24, d * 0.84], [t * 0.5, d * 0.84], [t * 0.5, d * 0.5], [t * 0.64, d * 0.42], [t * 0.7, d * 0.32], [t, d * 0.32], [t, b]];
}

function drawRake(k: Shop, g: GableEnd, r: Rake) {
  const { m, lod } = k, e = g.e, prof = profile(r, lod, k.fine);
  m.paint(r.surf);
  const flat = r.split && profile({ ...r, depth: 0.12, back: 0.14 }, lod, k.fine);
  for (const [run, face, d] of r.split ? [...r.split.hung.map((u) => [u, prof, r.depth] as const), ...r.split.bare.map((u) => [u, flat!, 0.12] as const)] : r.runs.map((u) => [u, prof, r.depth] as const)) {
    sweepOn(m, e, run, face, true, lod < 2);
    if (lod || !k.fine || !(r.kind === 'ornate' || (r.modillions && r.kind === 'cornice'))) continue;
    for (let i = 1; i < run.length; i++) {
      const p = run[i - 1], q = run[i], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 0.6) continue;
      const ux = (q[0] - p[0]) / L, uy = (q[1] - p[1]) / L;
      const P = (t: number, d: number, o: number) => at(e, p[0] + ux * t + uy * d, p[1] + uy * t - ux * d, o);
      if (r.kind === 'ornate') {
        const n = Math.max(1, Math.round(L / 0.34)), w = L / n, o = d - 0.01;
        for (let j = 0; j < n; j++) {
          const a = j * w;
          m.faceTo([P(a, r.thick - 0.01, o), P(a + w, r.thick - 0.01, o), P(a + w * 0.85, r.thick + 0.08, o), P(a + w / 2, r.thick + 0.15, o), P(a + w * 0.15, r.thick + 0.08, o)], e.nx, 0, e.nz);
        }
      } else {
        const n = Math.max(1, Math.floor(L / 0.6)), w = L / n, inner = i === 0 ? 0.3 : 0.5;
        for (let j = 0; j < n; j++) {
          const c = (j + 0.5) * w, a = c - 0.08, z = c + 0.08, d0 = r.thick * 0.5, d1 = r.thick * 0.68, o0 = r.depth * 0.35, o1 = r.depth * 0.78;
          if (c < inner || c > L - 0.4) continue;
          m.faceTo([P(a, d0, o1), P(z, d0, o1), P(z, d1, o1), P(a, d1, o1)], e.nx, 0, e.nz);
          m.faceTo([P(a, d1, o0), P(z, d1, o0), P(z, d1, o1), P(a, d1, o1)], e.tx * uy, -ux, e.tz * uy);
          for (const [t, sg] of [[a, -1], [z, 1]]) m.faceTo([P(t, d0, o0), P(t, d1, o0), P(t, d1, o1), P(t, d0, o1)], e.tx * ux * sg, uy * sg, e.tz * ux * sg);
        }
      }
    }
  }
  if (r.sill === 'open' || r.runs.length !== 1) return;
  const run = r.runs[0], a = run[0][0], z = run[run.length - 1][0], y = g.base + (r.kind === 'cornice' ? r.thick * 0.3 : r.thick * 0.5), len = Math.min((z - a) / 4, Math.max(0.8, r.thick * 2.4), Math.max(0.6, r.gap ?? Infinity));
  if (r.kind === 'coping' && r.sill === 'returns') {
    const P = run[0], Q = run[run.length - 1], next = run[1], k = Math.hypot(next[0] - P[0], next[1] - P[1]) / Math.max(0.2, next[1] - P[1]), w = Math.min((z - a) / 4, r.thick * Math.min(2, k));
    for (const [s0, s1, f] of [[a, a + w, P[1]], [z - w, z, Q[1]]]) sweepOn(m, e, [[s0, f], [s1, f]], [[0, r.depth - r.back], [0, r.depth], [r.thick * 0.8, r.depth], [r.thick * 0.8, r.depth - r.back]], false, lod < 2);
    return;
  }
  const spans: [number, number][] = r.sill === 'closed' ? [[a, z]] : [[a, a + len], [z - len, z]];
  for (const [p, q] of spans) sweepOn(m, e, [[p, y], [q, y]], prof, false, lod < 2);
}

function porticoed(m: Model, g: GableEnd) {
  return (m.columns ?? []).some((c) => {
    if (!c.pediment || c.under || c.wall.e.nx * g.e.nx + c.wall.e.nz * g.e.nz < 0.95 || c.y0 + c.h < g.base - 2.5) return false;
    const p = pt2(c.wall.e, c.at[0]), q = pt2(c.wall.e, c.at[c.at.length - 1]), s = along(g.e, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2), d = ahead(g.e, ...p);
    return d > -1 && d < 8 && Math.abs(s - g.apex) < 2 && c.at[c.at.length - 1] - c.at[0] > (g.s1 - g.s0) * 0.5;
  });
}

export function clearLights(K: GableKit | undefined, L: Lights | undefined) {
  const r = K?.rake;
  if (!r || !L || L.fill) return;
  let room = Infinity;
  const low: Rect[] = [];
  for (let i = 0; i < L.n; i++) {
    const c = L.a + (i + 0.5) * L.bw, w = L.win, y1 = L.y + w.sill + w.h, y0 = L.y + w.sill, h = w.w / 2, inset = w.mode === MODE.round || w.mode === MODE.arched || w.mode === MODE.pointed ? 0.15 * Math.min(w.w, w.h) : 0;
    low.push({ s0: c - h, s1: c + h, y0, y1 });
    for (const run of r.runs) for (let j = 1; j < run.length; j++) {
      const p = run[j - 1], q = run[j], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
      for (const s of [c - h + inset, c + h - inset]) if (l > 0.5 && s >= p[0] && s <= q[0]) room = Math.min(room, ((s - p[0]) * dy - (y1 - inset - p[1]) * dx) / l);
    }
  }
  if (num(r.spec.thickness, 0.06, 2.5) === undefined && room - 0.2 < r.thick) {
    r.thick = Math.max(r.kind === 'cornice' ? 0.32 : 0.22, room - 0.2);
    if (r.spec.depth === undefined && r.kind === 'cornice') { r.depth = Math.min(r.depth, Math.max(r.least + 0.03, r.thick * 0.8)); r.back = r.depth + 0.02; }
  }
  if (r.sill === 'returns') {
    const run = r.runs[0], a = run[0][0], z = run[run.length - 1][0], topY = low.reduce((t, o) => Math.min(t, o.y0), Infinity);
    r.gap = Math.min(...low.map((o) => Math.min(o.s0 - a, z - o.s1))) - 0.2;
    if (topY > run[0][1] + r.thick) r.gap = undefined;
  }
}


export const followsRoof = (s: GableSpec) => s.followRoof === true;

function beneath(m: Model, e: Edge, s0: number, s1: number, y: number) {
  const out: { w: Wall; mi: number; a: number; b: number; y0: number; y1: number; out: number; lo: number; grounded: boolean }[] = [];
  m.masses.forEach((q, mi) => {
    const d = m.detail![mi];
    if (q.y0 >= y - 0.05 || d.style.arch === 'canopy') return;
    for (const w of d.walls) {
      if (w.ring || w.arc || w.e.nx * e.nx + w.e.nz * e.nz < 0.97) continue;
      const a = Math.max(s0, along(e, w.e.a[0], w.e.a[1])), b = Math.min(s1, along(e, w.e.b[0], w.e.b[1]));
      if (b - a < 0.2) continue;
      const on = (s: number) => pt2(w.e, along(w.e, ...pt2(e, s)));
      const o0 = ahead(e, ...on(a)), o1 = ahead(e, ...on(b));
      if (Math.abs(o0) > 0.6 || Math.abs(o1) > 0.6) continue;
      out.push({ w, mi, a, b, y0: q.y0, y1: q.y1 + (d.roof.shape === 'flat' ? d.style.parapet : 0), out: Math.max(o0, o1), lo: Math.min(o0, o1), grounded: q.grounded });
    }
  });
  return out;
}

export function sheetOf(city: City, m: Model, g: GableEnd, src: GableSpec, like: Win, index: number, fitOf: (w: Wall) => Fit): { sheet: Sheet; lights: Lights } | undefined {
  const W = Math.min(g.s1 - g.s0, num(src.windowWidth, 0.6, 80) ?? g.s1 - g.s0);
  const c = Math.min(g.s1 - W / 2, Math.max(g.s0 + W / 2, g.apex)), span = (r: P2[]) => r[r.length - 1][0] - r[0][0];
  const top = runsOf(g.segs, c - W / 2, c + W / 2).sort((p, q) => span(q) - span(p))[0];
  if (!top || span(top) < 0.6) return undefined;
  const a = top[0][0], b = top[top.length - 1][0], peak = Math.max(...top.map((p) => p[1]));
  const want = g.base + (typeof src.sillHeight === 'number' && Number.isFinite(src.sillHeight) ? src.sillHeight : 0);
  let foot = Math.min(Math.max(want, g.base), peak - 0.5), out = 0, lo = 0;
  const walls = want < g.base - 0.05 ? beneath(m, g.e, a, b, g.base) : [], used: typeof walls = [];
  for (let going = true; going && foot > want + 0.01;) {
    going = false;
    for (const k of walls) {
      if (used.includes(k) || k.y1 < foot - 1.2 || k.y0 >= foot - 0.05 || k.b - k.a < (b - a) * 0.6) continue;
      const t = along(k.w.e, ...pt2(g.e, (k.a + k.b) / 2)), r = k.w.runs.find((r) => t >= r.s0 - 0.01 && t <= r.s1 + 0.01);
      const low = Math.max(want, k.y0, r ? r.hide : -Infinity);
      if (low < foot - 0.05) { foot = low; used.push(k); going = true; break; }
    }
  }
  const gaps: Rect[] = [];
  for (const k of used) {
    const y0 = Math.max(foot, k.y0), hi = Math.min(g.base, k.y1);
    out = Math.max(out, k.out); lo = Math.min(lo, k.lo);
    const fit = fitOf(k.w), u = along(k.w.e, ...pt2(g.e, k.a)), v = along(k.w.e, ...pt2(g.e, k.b));
    fit.cuts.push({ s0: u, s1: v, y0: k.grounded && y0 <= k.y0 + 0.01 ? -1e4 : y0, y1: hi, coat: { c: 0x262c32, s: SURF.plain }, blank: true });
    if (hi >= m.masses[k.mi].y1 - 0.05) fit.crossings.push([u, v]);
    for (const o of m.doors ?? []) {
      if (o.wall !== k.w) continue;
      const s = along(g.e, ...pt2(k.w.e, o.s)), y = o.ground + o.rise, head = y + o.h + (o.kind === 'arch' ? o.w / 2 : 0);
      if (head > foot && y < hi && s + o.w / 2 > a && s - o.w / 2 < b) gaps.push({ s0: Math.max(a, s - o.w / 2), s1: Math.min(b, s + o.w / 2), y0: y - foot < 0.6 ? foot : y, y1: head });
    }
  }
  const o = out + (used.length ? 0.1 : 0.05), e = edgeAB(pt2(g.e, 0, o), pt2(g.e, g.e.len, o));
  const cols = Math.round(num(src.bays, 1, 40) ?? Math.max(1, Math.round((b - a) / 1.5))), bw = (b - a) / cols, pitch = num(src.windowHeight, 0.5, 12) ?? 1.5;
  const mu = Array.isArray(src.muntins) && src.muntins[0] >= 1 && src.muntins[1] >= 1 ? [Math.min(8, Math.round(src.muntins[0])), Math.min(8, Math.round(src.muntins[1]))] : [1, 1];
  const frame = parseColor(src.frameColor) ?? like.frame;
  const win: Win = { lit: like.lit || 0.4, room: like.room, mode: MODE.curtain, group: 1, band: 0, shutter: 0, accent: frame, lift: 0, barred: true, trimBits: 0, frame, trim: frame, frameW: 0.07, glass: parseColor(src.glassColor) ?? like.glass, cols: mu[0], rows: mu[1], seed: m.seed + index * 1.7, recess: 0.05, w: bw, h: pitch, sill: 0, floorH: pitch, base: m.base };
  const id = city.addStyle(win);
  return { sheet: { e, s0: a, s1: b, foot, stand: o - lo, top, cols, win, id, gaps }, lights: { id, win, pat: 'curtain', a, n: cols, bw, y: foot, fill: true } };
}

const clearUp = (S: Sheet, s0: number, s1: number, y0: number, y1: number) => (S.gaps.length ? outside(y0, y1, union(S.gaps.filter((h) => h.s0 < s1 && h.s1 > s0).map((h): [number, number] => [h.y0, h.y1]))) : [[y0, y1]]);
const clearAlong = (S: Sheet, y0: number, y1: number, a: number, z: number) => (S.gaps.length ? outside(a, z, union(S.gaps.filter((h) => h.y0 < y1 && h.y1 > y0).map((h): [number, number] => [h.s0, h.s1]))) : [[a, z]]);

function drawSheet(k: Shop, S: Sheet, far: number) {
  const { m, lod } = k, { e, s0, s1, foot, top, win } = S, bw = (s1 - s0) / S.cols, piece = { c: win.frame, s: SURF.metal }, o = lod > 1 ? far : 0;
  if (S.id) {
    m.paint(piece, S.id, bw);
    const emit = (pts: P2[]) => {
      if (pts.length < 3) return;
      const i0 = m.nv;
      for (const [s, y] of pts) m.v(...at(e, s, y, o), e.nx, 0, e.nz, s - s0, y - foot);
      for (let j = 1; j < pts.length - 1; j++) m.tri(i0, i0 + j, i0 + j + 1);
    };
    for (let i = 1; i < top.length; i++) {
      const p = top[i - 1], q = top[i];
      if (q[0] - p[0] < 1e-4) continue;
      const T = (s: number) => p[1] + ((q[1] - p[1]) * (s - p[0])) / (q[0] - p[0]);
      const cuts = [p[0], ...S.gaps.flatMap((h) => [h.s0, h.s1]).filter((s) => s > p[0] + 1e-3 && s < q[0] - 1e-3).sort((u, v) => u - v), q[0]];
      for (let j = 1; j < cuts.length; j++) {
        const a = cuts[j - 1], z = cuts[j];
        if (z - a < 1e-3) continue;
        for (const [y0, y1] of clearUp(S, a + 1e-4, z - 1e-4, foot, Math.max(T(a), T(z)))) emit(clip<P2>([[a, y0], [z, y0], [z, y1], [a, y1]], (v) => T(v[0]) - v[1]));
      }
    }
  }
  if (lod > 1) return;
  m.paint(piece);
  const back = -S.stand - 0.02, rim = 0.12;
  sweepOn(m, e, top, [[-0.02, back], [-0.02, 0.08], [rim, 0.08], [rim, 0]]);
  for (const s of [s0 - 0.02, s1 + 0.02 - rim - 0.02]) for (const [y0, y1] of clearUp(S, s, s + rim, foot, heightAt(top, Math.min(s1, Math.max(s0, s + rim / 2))))) m.ebox(e, s, s + rim + 0.02, y0, y1, back, 0.075);
  for (const [a, z] of clearAlong(S, foot, foot + rim, s0, s1)) m.ebox(e, a, z, foot - 0.02, foot + rim, back, 0.07);
  for (const h of S.gaps) {
    m.ebox(e, h.s0 - 0.08, h.s1 + 0.08, h.y1, h.y1 + 0.1, back, 0.08);
    for (const [a, z] of [[Math.max(s0, h.s0 - 0.08), h.s0], [h.s1, Math.min(s1, h.s1 + 0.08)]]) if (z - a > 0.01) m.ebox(e, a, z, h.y0, h.y1, back, 0.078);
  }
  if (lod) return;
  const t = 0.04;
  for (let i = 1; i < S.cols; i++) { const s = s0 + i * bw; for (const [y0, y1] of clearUp(S, s - t, s + t, foot, heightAt(top, s) - 0.04)) m.relief(e, s - t, s + t, y0, y1, 0.05); }
  const step = (s1 - s0) / 60, mid = top.reduce((u, v) => (v[1] > u[1] ? v : u))[0];
  for (let y = foot + win.floorH; y < heightAt(top, mid) - 0.25; y += win.floorH) {
    let a = mid, z = mid;
    while (a > s0 && heightAt(top, Math.max(s0, a - step)) > y + 0.1) a = Math.max(s0, a - step);
    while (z < s1 && heightAt(top, Math.min(s1, z + step)) > y + 0.1) z = Math.min(s1, z + step);
    for (const [p, q] of clearAlong(S, y - t, y + t, a, z)) if (q - p > 0.1) m.relief(e, p, q, y - t, y + t, 0.04, true);
  }
}

export function kitOf(city: City, m: Model, mi: number, g: GableEnd, src: GableSpec, prev: Gable | undefined, st: Style, like: Win, index: number, fitOf: (w: Wall) => Fit, crest?: Crest, relit = false): { kit?: GableKit; lights?: Lights } {
  const rake = rakeOf(m, mi, g, src.rake, prev?.kit?.rake, st, crest, !!src.rake && recorded.has(src.rake));
  let sheet = relit ? undefined : prev?.kit?.sheet, lights: Lights | undefined;
  if (followsRoof(src) && src.bays !== 0 && src.windowStyle !== 'none') {
    const made = sheetOf(city, m, g, typeof src.material === 'string' && isGlassy(src.material) ? { ...src, glassColor: src.glassColor ?? src.color } : src, like, index, fitOf);
    if (made) ({ sheet, lights } = made);
  }
  return { kit: rake || sheet ? { rake, sheet } : undefined, lights };
}

export function drawKit(k: Shop, g: GableEnd, K: GableKit, o: number) {
  if (K.sheet) drawSheet(k, K.sheet, o);
  if (K.rake) drawRake(k, g, K.rake);
}
