
import type { Building, Business, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { Grid, clamp, inPoly, inRect, polyArea, rArea, rectOf } from '../geom.ts';
import type { BuildingLooks } from '../looks/spec.ts';
import { clearHeight } from '../plan.ts';
import { TOLERANCE, envelopeOf, type Envelope, type Mass } from './fit-envelope.ts';
import { fitSkips } from './fit-skip.ts';
import { documented } from './fit-stack-kept.ts';
import { LEAST_CLEAR, LEAST_PITCH } from './fit-stack-mark.ts';
import { ONROOF, recordedTops, withoutTops } from './fit-stack-tops.ts';

export interface StackOpts {
  generated: boolean;
  homes?: boolean;
  grade?: Map<number, number>;
  tenants?: Business[];
  looks?: BuildingLooks | null;
  whole?: boolean;
}

const DEEP = -1.5;
const OUTDOORS = /patio|terrace|courtyard|rooftop|bleacher|outdoor/i;
const OPEN_AIR = 50;
const SLAB = 0.3, THIN = LEAST_PITCH - LEAST_CLEAR;
const cm = (v: number) => Math.round(v * 100) / 100, down = (v: number) => Math.floor(v * 100 + 1e-6) / 100;
const solid = (r: InteriorRoom) => r.kind !== 'void';
const areaOf = (f: InteriorFloor, only: (r: InteriorRoom) => boolean = solid) => f.rooms.reduce((s, r) => s + (only(r) ? polyArea(r.polygon) : 0), 0);

function roofsOver(b: Building, e: Envelope, f: InteriorFloor): { ys: number[]; part: number } {
  const rooms = f.rooms.filter(solid), box = rectOf(rooms.flatMap((r) => r.polygon[0]));
  if (!rooms.length || !(rArea(box) > 0)) return { ys: [], part: 0 };
  const g = new Grid(box, Math.max(0.75, Math.sqrt(rArea(box) / 900)), 0), seen = new Uint8Array(g.n);
  const ys: number[] = [], raised: [number, number][] = [];
  const caps = e.masses.filter((m) => ONROOF.test(m.kind)), bodies = caps.length ? e.masses.filter((m) => !caps.includes(m)) : [];
  const hit = (m: Mass, x: number, z: number) => inRect(m.box, x, z) && inPoly(m.outline, x, z);
  const drawn = e.source === 'shell', known = drawn ? recordedTops(b) : null, told: boolean[] = [];
  let n = 0;
  const take = ([x, z]: XZ) => {
    n++;
    let y = e.roofAt(x, z);
    if (y === null || !Number.isFinite(y)) return;
    if (caps.some((m) => hit(m, x, z))) {
      const below = bodies.reduce((t, m) => (hit(m, x, z) ? Math.max(t, m.roofAt(x, z)) : t), -Infinity);
      if (below > -Infinity && below < y) { raised.push([ys.length, y - e.base]); y = below; }
    }
    if (known) told.push(known([x, z]));
    ys.push(y - e.base);
  };
  for (const r of rooms) g.fill(r.polygon, (k) => { if (!seen[k]) { seen[k] = 1; take([g.cx(k), g.cz(k)]); } });
  if (n < 4) for (const r of rooms) take(r.polygon[0][0]);
  if (raised.length > ys.length * 0.5) for (const [k, y] of raised) ys[k] = y;
  return { ys: drawn && ys.length ? withoutTops(ys, told, g.cell * g.cell) : ys.sort((a, b) => a - b), part: n ? ys.length / n : 0 };
}
const at = (ys: number[], q: number) => ys[Math.min(ys.length - 1, Math.max(0, Math.floor(ys.length * q)))];

const BULK = 0.9;
function even(ys: number[]) {
  const top = at(ys, BULK), tier = ys.filter((y) => y > top - LEAST_PITCH && y <= top);
  return Math.max(at(tier, 0.3), top - 1.5);
}

export function roofOverFloor(b: Building, f: InteriorFloor) {
  if (fitSkips(b.id)) return Infinity;
  const { ys, part } = roofsOver(b, envelopeOf(b), f);
  return ys.length && part >= 0.3 ? even(ys) : Infinity;
}

interface Storey { f: InteriorFloor; y: number; c: number; T: number; max: number; airy: boolean }

const slab = (pitch: number) => clamp(pitch - LEAST_CLEAR, THIN, SLAB);

function close(S: Storey[], waived: (i: number) => boolean) {
  const p = S.slice(0, -1).map((s, i) => S[i + 1].y - s.y), c = S.map((s) => s.c);
  const shrink = (v: number, least: number, k: number) => Math.max(Math.min(v, least), v * k);
  const need = (s: Storey, v: number) => (s.airy ? 0 : v);
  for (let j = 0; j < S.length; j++) {
    if (waived(j)) continue;
    const reach = (k: number) => { let v = S[0].y + need(S[j], shrink(c[j], LEAST_CLEAR, k)); for (let i = 0; i < j; i++) v += shrink(p[i], LEAST_PITCH, k); return v; };
    const full = reach(1);
    if (full - S[j].T <= 0.02) continue;
    const T = j ? Math.min(S[j].max, Math.max(S[j].T, full - (full - reach(0)) * 0.5)) : S[j].T;
    if (full - T <= 0.02) continue;
    let lo = 0, hi = 1;
    if (reach(0) < T) for (let n = 0; n < 30; n++) { const mid = (lo + hi) / 2; if (reach(mid) <= T) lo = mid; else hi = mid; }
    for (let i = 0; i < j; i++) {
      p[i] = shrink(p[i], LEAST_PITCH, lo);
      c[i] = Math.max(Math.min(c[i], LEAST_CLEAR), Math.min(c[i], p[i] - slab(p[i])));
    }
    if (!S[j].airy) c[j] = shrink(c[j], LEAST_CLEAR, lo);
  }
  return { p, c };
}

const possible = (S: Storey[], j: number, slack: number) => {
  let y = S[0].y;
  for (let i = 0; i < j; i++) y += Math.min(LEAST_PITCH, S[i + 1].y - S[i].y);
  return y + (S[j].airy ? 0 : Math.min(LEAST_CLEAR, S[j].c)) <= S[j].max + slack;
};

const PLAIN = /^(?:|(?:floor|level) \w+|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\w+teenth|twentieth)(?: floor)?|\d+(?:st|nd|rd|th) floor)$/i;

function rebase(b: Building, L: InteriorLayout, gi: number, e: Envelope, grade: Map<number, number> | undefined) {
  const g = L.floors[gi], up = L.floors[gi + 1], g0 = grade?.get(g.level), u0 = up && grade?.get(up.level);
  if (g0 === undefined || u0 === undefined || g0 > DEEP || u0 > 3 || u0 < DEEP) return false;
  if (areaOf(up) < areaOf(g) * 0.5 || !up.openings.some((o) => o.kind === 'exit')) return false;
  const last = L.floors[L.floors.length - 1], roof = roofsOver(b, e, last).ys;
  if (!roof.length || last.y + last.height <= at(roof, BULK) + TOLERANCE) return false;
  const was = g.y - g0, shift = Math.max(0, g.y - u0);
  for (let i = gi + 1; i < L.floors.length; i++) L.floors[i].y = cm(L.floors[i].y - was + shift);
  for (let i = 0; i <= gi; i++) { const f = L.floors[i]; f.basement = true; f.y = cm(u0 + shift); }
  g.stack = { lid: down(at(roof, BULK)), depth: g0 };
  return true;
}

export function settleStack(L: InteriorLayout, b: Building, o: StackOpts) {
  if (!L?.floors?.length || fitSkips(b.id) || o.homes || b.kind === 'stadium' || b.kind === 'canopy' || /stadium|press_box/.test(L.kind ?? '')) return;
  if (L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'))) return;
  const e = envelopeOf(b);
  if (!e.masses.length && e.source === 'baked') return;
  let gi = L.floors.findIndex((f) => !f.basement);
  if (gi < 0 || L.floors[gi].level < 0) return;
  if (!o.generated && rebase(b, L, gi, e, o.grade)) gi++;

  const F = L.floors.slice(gi);
  const airy = (f: InteriorFloor) => {
    const all = areaOf(f);
    return all > 0 && areaOf(f, (r) => solid(r) && (r.space?.ceilingShape === 'open_air' || OUTDOORS.test(r.kind))) >= all * 0.7;
  };
  const roofs = F.map((f) => roofsOver(b, e, f));
  const S: Storey[] = F.map((f, i) => {
    const top = i === F.length - 1, { ys, part } = roofs[i];
    const max = ys.length && part >= (top ? 0.3 : 0.5) ? at(ys, BULK) : Infinity;
    return { f, y: f.y, c: clearHeight(L, gi + i, o.generated), T: top && max < Infinity ? even(ys) : max, max, airy: top && i > 0 && airy(f) };
  });
  for (let i = S.length - 2; i >= 0; i--) if (Number.isFinite(S[i + 1].max)) S[i].T = S[i].max = Math.max(S[i].max, S[i + 1].max);

  const shown = Math.max(b.levels || 0, ...(b.parts ?? []).map((q) => q?.levels || 0)), trimmed = new Set<InteriorFloor>();
  const kept = (s: Storey) => {
    const f = s.f;
    if (S.length <= shown) return true;
    if (!o.generated && (!PLAIN.test(f.name ?? '') || f.rooms.some((r) => r.use || r.furnishings?.length))) return true;
    return f.openings.some((q) => q.kind === 'exit') || f.rooms.some((r) => r.tenant || r.verified)
      || (o.tenants ?? []).some((t) => Math.round(Number(t.level) || 0) >= f.level)
      || (o.looks?.spaces ?? []).some((q) => q.place?.levels?.includes(f.level) || q.rooms?.some((w) => w.level === f.level));
  };
  if (!o.whole && !documented(L)) while (S.length > 1 && !possible(S, S.length - 1, TOLERANCE) && !kept(S[S.length - 1])) {
    trimmed.add(S.pop()!.f);
    const i = S.length - 1;
    S[i].airy = i > 0 && airy(S[i].f);
    const { ys, part } = roofs[i];
    if (ys.length && part >= 0.3) { S[i].max = at(ys, BULK); S[i].T = even(ys); }
  }
  if (trimmed.size) {
    L.floors = L.floors.filter((f) => !trimmed.has(f));
    const top = S[S.length - 1].f;
    if (top.links) top.links = [];
  }

  const { p, c } = close(S, (j) => j < S.length - 1 && !possible(S, j, 0));
  let y = S[0].y;
  const ys = S.map((_, i) => (i ? down((y += p[i - 1])) : S[0].y));
  const moved = S.some((s, i) => Math.abs(ys[i] - s.y) > 0.02 || c[i] < s.c - 0.02);
  S.forEach((s, i) => {
    s.f.stack = { lid: Number.isFinite(s.T) ? down(s.T) : down(ys[i] + c[i]) + OPEN_AIR };
    if (moved) { if (i) s.f.y = ys[i]; s.f.height = Math.max(LEAST_CLEAR, down(c[i])); s.f.stack.fitted = true; }
  });
}
