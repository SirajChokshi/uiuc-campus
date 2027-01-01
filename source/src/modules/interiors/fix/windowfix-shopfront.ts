import type { Building, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FrontSurvey } from '../../signage/api.ts';
import type { InteriorLayout } from '../api.ts';
import { clamp } from '../geom.ts';
import { KINDS, type Kind } from '../kinds.ts';
import { groundFloor, type Cut, type Door, type PRoom, type Plan, type Wall } from '../plan.ts';

type Span = [number, number];
interface Front { left: XZ; n: XZ; width: number; y: number; glass: Span[]; sill: number; head: number }

const DEPTH = 3, SQUARE = 0.9;
const END = 0.3, JAMB = 0.3, NARROW = 0.6;
const PIER = 0.5;
const WIDEST = 8;

const ROOMS = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank', 'laundry', 'fitness', 'clinic', 'lobby', 'lounge', 'gallery', 'studio', 'game_room', 'office', 'open_office']);
const SHUT = /exam|treatment|consult|procedure|surgery|operatory|patient|x-?ray|massage|tanning|fitting|dressing|changing|vault|dark ?room|recording|bowling|back ?room|back office|manager|break ?room|staff/i;

const SIEBEL = 'osm:way/138519998';

const known = new WeakMap<Ctx, Map<string, Front[]>>();

const along = (w: Wall, x: number, z: number) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const outer = (w: Wall) => (w.left < 0) !== (w.right < 0);

export function glazeShopfronts(ctx: Ctx, b: Building, L: InteriorLayout, plan: Plan, base: number, skip: boolean) {
  const S = ctx.services.signage, f = plan.floor;
  if (skip || !S?.survey || !S.forBuilding || b.id === SIEBEL) return;
  if (f.basement || f.level < 0 || f.under?.length || groundFloor(L) !== f || f.openings?.some((o) => o?.kind === 'window')) return;
  try {
    let all = known.get(ctx);
    if (!all) known.set(ctx, (all = new Map()));
    let fronts = all.get(b.id);
    if (!fronts) {
      fronts = [];
      for (const s of S.forBuilding(b.id) ?? []) {
        if ((s.mode !== 'full' && s.mode !== 'office') || s.kind === 'auto' || s.kind === 'housing') continue;
        for (const q of S.survey(s.business.id)) if (q.buildingId === b.id) { const g = frontOf(q); if (g) fronts.push(g); }
      }
      all.set(b.id, fronts);
      for (const k of all.keys()) { if (all.size <= 24) break; all.delete(k); }
    }
    if (fronts.length) glaze(plan, fronts, base + f.y);
  } catch (err) { console.warn(`[interiors] could not glaze the shopfronts of ${b.id}`, err); }
}

function frontOf(q: FrontSurvey): Front | undefined {
  if (!(q.width > 1) || !(q.kick > 0) || !(q.head > q.kick + 1)) return;
  const runs = (q.runs ?? []).filter((r) => r[2] && r[1] > r[0]).map((r): Span => [r[0], r[1]]);
  if (!runs.length) return;
  const glazed = runs.reduce((m, [a, c]) => m + c - a, 0), door = q.door ? q.door[1] - q.door[0] : 0;
  if (glazed >= 0.7 * (q.width - 2 * (q.pier || 0) - door)) runs.push([q.pier || 0, q.width - (q.pier || 0)]);
  else if (q.door && runs.some(([a, c]) => Math.abs(c - q.door![0]) < PIER || Math.abs(a - q.door![1]) < PIER)) runs.push([q.door[0], q.door[1]]);
  return { left: q.left, n: yawForward(q.yaw), width: q.width, y: q.y, glass: join(runs), sill: q.kick, head: q.head };
}

function join(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const [a, c] of spans.slice().sort((p, q) => p[0] - q[0])) {
    const p = out[out.length - 1];
    if (p && a - p[1] < PIER) p[1] = Math.max(p[1], c); else out.push([a, c]);
  }
  return out;
}

function minus([a, c]: Span, cuts: Span[]): Span[] {
  let out: Span[] = c > a ? [[a, c]] : [];
  for (const [m, n] of cuts) out = out.flatMap(([x, y]) => ([[x, Math.min(y, m)], [Math.max(x, n), y]] as Span[]).filter(([u, v]) => v > u));
  return out;
}

function opens(plan: Plan, r: PRoom | undefined): r is PRoom {
  if (!r || !ROOMS.has(r.kind) || !KINDS[r.kind]?.windows || r.src.home || r.src.unit || r.src.verified) return false;
  if (r.look?.bays || r.look?.stained || (r.look?.tall && r.h > plan.height + 1)) return false;
  return !SHUT.test(`${r.src.name ?? ''} ${(r.src.kind ?? '').replace(/_/g, ' ')}`);
}

function glaze(plan: Plan, fronts: Front[], y: number) {
  const F = plan.frame, open = plan['open'];
  const walls = plan.walls.filter((w) => outer(w) && !w.gap && w.len >= NARROW + 2 * END && opens(plan, plan.rooms[Math.max(w.left, w.right)]));
  const gone = new Set<Door>();
  for (const g of fronts) {
    if (Math.abs(g.y - y) > 2.5) continue;
    const nx = g.n[0] * F.c - g.n[1] * F.s, nz = g.n[0] * F.s + g.n[1] * F.c, [lx, lz] = F.toLocal(...g.left);
    const at = (w: Wall, s: number) => along(w, lx + nz * s, lz - nx * s);
    const span = (w: Wall, a: number, c: number): Span => { const p = at(w, a), q = at(w, c); return p < q ? [p, q] : [q, p]; };
    for (const w of walls) {
      const sg = w.left >= 0 ? 1 : -1, ox = w.dz * sg, oz = -w.dx * sg;
      if (nx * ox + nz * oz < SQUARE || Math.abs((lx - w.a[0]) * ox + (lz - w.a[1]) * oz) > DEPTH) continue;
      const [c0, c1] = span(w, 0, g.width);
      if (Math.min(c1, w.len) - Math.max(c0, 0) < 1) continue;
      const r = plan.rooms[Math.max(w.left, w.right)];
      const dressed = r.look && (r.look.classic || r.look.drape !== undefined);
      const lid = Math.min(r.h - (dressed ? clamp(r.h * 0.2, 0.5, 1.1) : 0.3), 3.2);
      const y1 = Math.min(lid, Math.max(g.head, 2.3)), y0 = clamp(g.sill, 0.2, 0.9);
      if (y1 - y0 < 1.2) continue;
      const end = dressed ? 0.4 : END, jamb = dressed ? 0.45 : JAMB;
      const pt = (t: number, o = 0): XZ => [w.a[0] + w.dx * t + ox * o, w.a[1] + w.dz * t + oz * o];
      const airy = (t: number) => [1.5, 4].every((d) => { const q = pt(t, d); return plan.roomAt(q[0], q[1]) < 0 && open(...F.toWorld(q[0], q[1])); });

      const old = new Set(w.cuts.filter((c) => c.kind === 'window' && c.t1 > c0 - jamb && c.t0 < c1 + jamb));
      const kept = w.cuts.filter((c) => !old.has(c));
      const laid: Cut[] = [], glass = g.glass.map(([a, c]) => span(w, a, c));
      const lay = (spans: Span[], end: number, jamb: number, least: number) => {
        const taken = [...kept, ...laid].map((c): Span => [c.t0 - jamb, c.t1 + jamb]);
        for (const [s0, s1] of spans) for (const [u, v] of minus([Math.max(end, s0), Math.min(w.len - end, s1)], taken)) {
          const len = v - u;
          if (len < least) continue;
          const n = Math.ceil((len + jamb) / (WIDEST + jamb)), each = (len - (n - 1) * jamb) / n;
          for (let i = 0; i < n; i++) {
            const t0 = u + i * (each + jamb), t1 = t0 + each;
            if (airy((t0 + t1) / 2) && airy(t0 + 0.1) && airy(t1 - 0.1)) laid.push({ t0, t1, y0, y1, kind: 'window' });
            else if (airy((t0 + t1) / 2) && each > 2.4) laid.push({ t0: t0 + each / 4, t1: t1 - each / 4, y0, y1, kind: 'window' });
          }
        }
      };
      lay(glass, end, jamb, NARROW);
      if (!laid.length && !dressed) lay(glass, 0.15, 0.15, 0.5);
      const want = glass.reduce((m, [u, v]) => m + Math.max(0, Math.min(v, w.len) - Math.max(u, 0)), 0);
      if (!laid.length && want >= 1) {
        const mid = (glass[0][0] + glass[glass.length - 1][1]) / 2, reach = Math.min(want, 3) / 2 + 2.5;
        const free = minus([Math.max(end, c0, mid - reach), Math.min(w.len - end, c1, mid + reach)], kept.map((c): Span => [c.t0 - jamb, c.t1 + jamb]));
        lay(free.map(([u, v]): Span => { const k = Math.min(v - u, Math.max(want, NARROW)); return u > mid ? [u, u + k] : [v - k, v]; }), end, jamb, NARROW);
      }
      if (!laid.length) continue;
      w.cuts = [...w.cuts.filter((c) => !old.has(c)), ...laid];
      r.windows = r.windows.filter((d) => {
        if (d.wall !== w) return true;
        const t = along(w, d.at[0], d.at[1]);
        if (![...old].some((c) => t >= c.t0 - 0.01 && t <= c.t1 + 0.01)) return true;
        gone.add(d);
        return false;
      });
      for (const c of laid) {
        const d: Door = { at: pt((c.t0 + c.t1) / 2), n: [-ox, -oz], w: c.t1 - c.t0, h: y1 - y0, kind: 'window', a: r.i, b: -1, wall: w, gap: 0 };
        plan.windows.push(d); r.windows.push(d);
      }
    }
  }
  if (gone.size) plan.windows = plan.windows.filter((d) => !gone.has(d));
}
