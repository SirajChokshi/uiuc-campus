import type { XZ } from '../../../core/data.ts';
import { familyOf, type Family, type PlaceLike } from './map-style.ts';
import type { View } from './map-view.ts';

export interface PlaceSource extends PlaceLike { id: string; at: XZ; weight: number; region?: boolean; short?: string; quiet?: boolean; interior?: unknown }
export interface StreetSource { name: string; at: XZ; angle: number; run: number; rank: number }

export interface Place { id: string; text: string; lines: string[]; at: XZ; weight: number; kind: 'region' | 'major' | 'site' | 'shop'; family: Family; glyph: string; src: PlaceSource }
export interface Street { text: string; at: XZ; angle: number; run: number; rank: number }

export interface Placed {
  kind: 'place' | 'street' | 'region';
  at: XZ; lines: string[]; size: number; weight: number;
  dx: number; dy: number; w: number; h: number;
  angle: number;
  r: number;
  place?: Place;
}

export type Measure = (s: string, weight: number, size: number) => number;

export function wrap(s: string, max = 15): string[] {
  const t = s.trim();
  if (t.length <= max) return [t];
  const words = t.split(/\s+/);
  if (words.length < 2) return [t];
  let best = 1, diff = Infinity, acc = 0;
  for (let i = 0; i < words.length - 1; i++) {
    acc += words[i].length + 1;
    const d = Math.abs(acc * 2 - t.length);
    if (d < diff) { diff = d; best = i + 1; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

export function brief(s: string) {
  let t = s.replace(/\s*\([^)]*\)$/, '').replace(/^University of Illinois (at Urbana-Champaign )?/, '') || s;
  if (t.length > 24) t = t.replace(/\bBuilding$/, 'Bldg').replace(/\bLaboratory$/, 'Lab').replace(/\bCenter$/, 'Ctr').replace(/ and /g, ' & ');
  if (t.length > 30) { const head = t.split(/ for | of the | at /)[0]; if (head.length >= 10 && head.length <= 30) t = head; }
  if (t.length > 34) { const cut = t.slice(0, 32); t = `${cut.slice(0, Math.max(16, cut.lastIndexOf(' '))).replace(/(?:[\s,&-]+|\s(?:for|of|the|and|at|in))+$/i, '')}…`; }
  return t;
}

export function preparePlaces(list: readonly PlaceSource[]): Place[] {
  const job = sorting(list);
  for (;;) { const r = job.next(); if (r.done) return r.value; }
}

export function* sorting(list: readonly PlaceSource[]): Generator<void, Place[]> {
  const out: Place[] = [];
  let n = 0;
  for (const l of list) {
    if (++n % 250 === 0) yield;
    if (!l.name || !l.at) continue;
    if (l.region) { out.push({ id: l.id, text: l.name, lines: [l.name.toUpperCase()], at: l.at, weight: l.weight, kind: 'region', family: 'plain', glyph: '', src: l }); continue; }
    if (l.quiet) continue;
    const kind = l.cat === 'landmark' ? 'major' : l.cat === 'business' ? 'shop' : 'site';
    const { family, glyph } = familyOf(l);
    if (kind === 'shop' && family === 'plain') continue;
    const text = brief(l.short ?? l.name);
    const hall = kind === 'major' && glyph === 'columns' && l.weight < 14 && /^(academic|offices|research|school)/i.test(l.detail ?? '');
    out.push({ id: l.id, text, lines: wrap(text), at: l.at, weight: l.weight + (l.interior ? 1 : 0), kind, family: hall ? 'study' : family, glyph: hall ? 'study' : glyph, src: l });
  }
  return out.sort((a, b) => b.weight - a.weight);
}

export function prepareStreets(list: readonly StreetSource[], short: (s: string) => string): Street[] {
  return list.filter((a) => a.rank >= 3 || a.run > 80).map((a) => ({ text: short(a.name), at: a.at, angle: a.angle, run: a.run, rank: a.rank }))
    .sort((a, b) => b.rank - a.rank || b.run - a.run);
}

export class Taken {
  private b: number[] = [];
  add(x0: number, y0: number, x1: number, y1: number) { this.b.push(x0, y0, x1, y1); }
  free(x0: number, y0: number, x1: number, y1: number) {
    const b = this.b;
    for (let i = 0; i < b.length; i += 4) if (x0 < b[i + 2] && x1 > b[i] && y0 < b[i + 3] && y1 > b[i + 1]) return false;
    return true;
  }
  take(x0: number, y0: number, x1: number, y1: number) { if (!this.free(x0, y0, x1, y1)) return false; this.add(x0, y0, x1, y1); return true; }
}

export interface Frame { v: View; w: number; h: number; top: number; bottom: number; left: number; right: number }

export function layout(places: readonly Place[], streets: readonly Street[], f: Frame, taken: Taken, measure: Measure, o: { density?: 'all' | 'few' | 'none'; hide?: ReadonlySet<string>; avoid?: readonly XZ[] } = {}): Placed[] {
  const out: Placed[] = [], { v } = f, k = v.k, density = o.density ?? 'all';
  const X = (p: XZ) => v.ox + (p[0] - v.cx) * k, Y = (p: XZ) => v.oy + (p[1] - v.cz) * k;
  const x0 = f.left + 4, x1 = f.w - f.right - 4, y0 = f.top + 2, y1 = f.h - f.bottom - 2;
  const room = Math.max(0.6, ((x1 - x0) * (y1 - y0)) / 1e5);
  const inside = (a: number, b: number, c: number, d: number) => a >= x0 && c <= x1 && b >= y0 && d <= y1;
  const seen = new Set<string>();
  const sparse = places.length < 40;

  const place = (kind: Place['kind'], limit: number, minWeight: number) => {
    for (const p of places) {
      if (limit <= 0) return;
      if (p.kind !== kind) continue;
      if (p.weight < minWeight) return;
      const x = X(p.at), y = Y(p.at);
      if (x < x0 || x > x1 || y < y0 || y > y1 || seen.has(p.text) || o.hide?.has(p.id)) continue;
      if (o.avoid?.some((q) => Math.hypot(q[0] - p.at[0], q[1] - p.at[1]) * k < 22)) continue;
      if (kind === 'region') {
        const w = measure(p.lines[0], 700, 11) + p.lines[0].length * 1.2, h = 14;
        if (!inside(x - w / 2, y - 7, x + w / 2, y + 7) || !taken.take(x - w / 2 - 16, y - 16, x + w / 2 + 16, y + 16)) continue;
        out.push({ kind: 'region', at: p.at, lines: p.lines, size: 11, weight: 700, dx: 0, dy: 0, w, h, angle: 0, r: 0 });
        seen.add(p.text); limit--;
        continue;
      }
      const bare = p.family === 'plain' || (p.family === 'study' && p.glyph === 'study' && (kind === 'site' || k > 0.8));
      const size = kind === 'major' ? 11.5 : 11, wt = 600, lh = size + 1.5;
      let w = 0;
      for (const l of p.lines) w = Math.max(w, measure(l, wt, size));
      const h = p.lines.length * lh, gap = kind === 'shop' ? 8 : 10;
      if (bare) {
        if (!inside(x - w / 2, y - h / 2, x + w / 2, y + h / 2) || !taken.take(x - w / 2 - gap, y - h / 2 - gap, x + w / 2 + gap, y + h / 2 + gap)) continue;
        out.push({ kind: 'place', at: p.at, lines: p.lines, size, weight: 500, dx: 0, dy: 0, w, h, angle: 0, r: 0, place: p });
      } else {
        const r = kind === 'major' ? 8 : 7.5;
        if (!taken.free(x - r - 3, y - r - 3, x + r + 3, y + r + 3)) continue;
        const side = r + 4 + w / 2, down = r + 2 + h / 2;
        const spots: [number, number][] = [[side, 0], [-side, 0], [0, down], [0, -down]];
        const at = spots.find(([dx, dy]) => {
          const a = x + dx - w / 2, b = y + dy - h / 2;
          return inside(a, b, a + w, b + h) && inside(x - r, y - r, x + r, y + r) && taken.free(a - gap, b - gap, a + w + gap, b + h + gap);
        });
        if (!at) continue;
        taken.add(x - r - 2, y - r - 2, x + r + 2, y + r + 2);
        taken.add(x + at[0] - w / 2 - 2, y + at[1] - h / 2 - 2, x + at[0] + w / 2 + 2, y + at[1] + h / 2 + 2);
        out.push({ kind: 'place', at: p.at, lines: p.lines, size, weight: wt, dx: at[0], dy: at[1], w, h, angle: 0, r, place: p });
      }
      seen.add(p.text); limit--;
    }
  };

  const used = new Set<string>();
  const street = (lo: number, hi: number, limit: number) => {
    for (const s of streets) {
      if (limit <= 0) return;
      if (s.rank > hi) continue;
      if (s.rank < lo) return;
      const need = s.rank >= 6 ? 0.12 : s.rank >= 5 ? 0.2 : s.rank >= 4 ? 0.35 : s.rank >= 3 ? 0.6 : 1.8;
      if (k < need || used.has(s.text) || s.run * k < 40) continue;
      const x = X(s.at), y = Y(s.at);
      if (x < x0 - 60 || x > x1 + 60 || y < y0 - 60 || y > y1 + 60) continue;
      const size = 10.5, w = measure(s.text, 500, size);
      if (w > s.run * k * 1.15) continue;
      const c = Math.cos(s.angle), n = Math.sin(s.angle);
      const ex = (Math.abs(c) * w + Math.abs(n) * 12) / 2, ey = (Math.abs(n) * w + Math.abs(c) * 12) / 2;
      const slack = Math.max(0, (s.run * k - w) / 2);
      for (const t of slack > 12 ? [0, -0.6, 0.6, -1, 1] : [0]) {
        const cx = x + c * slack * t, cy = y + n * slack * t;
        if (!inside(cx - ex, cy - ey, cx + ex, cy + ey) || !taken.take(cx - ex - 6, cy - ey - 6, cx + ex + 6, cy + ey + 6)) continue;
        used.add(s.text); limit--;
        out.push({ kind: 'street', at: [s.at[0] + (c * slack * t) / k, s.at[1] + (n * slack * t) / k], lines: [s.text], size, weight: 500, dx: 0, dy: 0, w, h: 12, angle: s.angle, r: 0 });
        break;
      }
    }
  };

  const n = (per: number) => Math.max(1, Math.round(per * room));
  if (density !== 'none') {
    const few = density === 'few' ? 0.5 : 1;
    if (k < 0.7) place('region', n(1.2), 0);
    place('major', n((k < 0.25 ? 2.5 : 4) * few), 0);
  }
  street(4, 9, n(3));
  if (density === 'all') {
    const minW = sparse ? 0 : k < 0.3 ? 99 : k < 0.5 ? 7.6 : k < 0.9 ? 7 : k < 1.4 ? 6 : k < 2.2 ? 4.5 : 0;
    place('site', n(3), minW);
  }
  street(0, 3, n(3.5));
  if (density === 'all' && (k >= 0.7 || (sparse && k > 0.4))) place('shop', n(k > 1.5 ? 6 : 4), 0);
  return out;
}
