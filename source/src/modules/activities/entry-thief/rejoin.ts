import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist, type Path } from '../graph.ts';
import type { Feel, Sidestep } from '../nplay/sidestep.ts';
import type { Sites } from '../sites.ts';

export const OFF = 3;
const ON = 0.4;

interface Walker { pos: XZ; path: Path | null; s: number; stopAt: number }
interface Ground { sites: Sites; route?: (a: XZ, b: XZ) => XZ[] }
interface Stray { g: Ground; path: Path | null; s: number; way: XZ[] | null; held?: boolean; due?: () => void }

const strays = new WeakMap<object, Stray>();

export function taken(p: object, ctx: Ctx, sites: Sites) {
  let m = strays.get(p);
  if (!m) {
    const W = ctx.services.world;
    m = { g: { sites, route: W?.route && ((a, b) => W.route(a, b, 'walk')) }, path: null, s: 0, way: null };
    strays.set(p, m);
  }
  m.held = true;
}

export function returned(p: object) {
  const m = strays.get(p);
  if (!m) return;
  m.held = false; m.path = null; m.way = null;
  const f = m.due; m.due = undefined; f?.();
}

export function departLater(p: object, go: () => void) {
  const m = strays.get(p);
  if (!m?.held) return false;
  m.due = go;
  return true;
}

const open = (g: Ground, a: XZ, b: XZ) => g.sites.clearLine(a, b) && !g.sites.fenced(a, b);

export function wayBack(g: Ground, from: XZ, path: Path, s: number, end: number, feel?: Feel | null): { s: number; way: XZ[] } {
  const at = (k: number) => path.sample(k).at;
  const near = path.project(from, Math.max(0, s - 10), Math.min(end, s + 40));
  const base = Number.isFinite(near.d) ? Math.min(end, near.s) : Math.min(end, s), d = dist(from, at(base));
  const tries = [...new Set([d * 0.6, 0, d * 1.2, 15, 25, -6].map((k) => Math.max(0, Math.min(end, base + k))))];
  const clear = tries.filter((k) => open(g, from, at(k)));
  const free = feel ? clear.find((k) => feel.sweep(from, at(k)) === Infinity) : clear[0];
  const pick = free ?? clear[0];
  if (pick !== undefined) return { s: pick, way: [at(pick)] };
  const to = at(base);
  let round: XZ[] = [];
  try { round = g.route?.(from, to) ?? []; } catch { round = []; }
  if (round.length < 2) round = g.sites.graph('bike').route(from, to)?.points.map((q) => q.at) ?? [];
  const way = round.filter((q) => dist(q, from) > 1 && dist(q, to) > 1);
  let len = 0, last = from;
  for (const q of [...way, to]) { len += dist(last, q); last = q; }
  return { s: base, way: len < d * 4 + 40 ? [...way, to] : [to] };
}

export function rejoining(p: Walker, feel: Feel | null, dodge: Sidestep): XZ | null {
  const m = strays.get(p), path = p.path;
  if (!m || !path) return null;
  if (m.path !== path || m.s !== p.s) {
    m.path = path; m.way = null;
    const end = Math.min(p.stopAt, path.length);
    if (dist(p.pos, path.sample(p.s).at) > OFF) {
      const r = wayBack(m.g, p.pos, path, p.s, end, feel);
      p.s = r.s;
      if (dist(p.pos, r.way[r.way.length - 1]) > ON) m.way = r.way;
      dodge.reset();
    }
  }
  m.s = p.s;
  const way = m.way;
  if (!way) return null;
  while (way.length && dist(p.pos, way[0]) < (way.length > 1 ? 0.8 : ON)) way.shift();
  if (!way.length) { m.way = null; dodge.reset(); return null; }
  return (feel && dodge.toward(feel, p.pos, way[0])) || way[0];
}

export function walked(p: Walker) { const m = strays.get(p); if (m) m.s = p.s; }
