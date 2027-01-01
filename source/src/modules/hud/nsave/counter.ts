
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import { inPolygon, wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Arrival } from '../arrival.ts';
import { dist, isXZ } from '../util.ts';

export interface Footing {
  ground(p: XZ): number;
  stand(p: XZ, yaw: number, away: number, goal: XZ, slack: number): Arrival | undefined;
}

interface Way { face?: readonly [number, number]; loose?: number }
interface Prompt { at: XZ; y: number; r: number; pri: number; way?: Way | false; mine: boolean; door?: boolean }
interface Judged { near?(x: number, z: number, r: number): Iterable<Interaction>; reaches?(from: V3, to: V3, way?: Way): boolean }

const FAR = 35;
const COUNTER = 4, SHARED = 3.5, LOOSE: Way = { loose: COUNTER };
const STOP = 6;
const MARGIN = 0.35;

const key = (s: string | undefined) => (s ?? '').normalize('NFD').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const alike = (a: string, b: string) => !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a))));

function outward(b: Building | undefined, [x, z]: XZ): XZ | undefined {
  const ring = b?.polygon?.[0];
  if (!ring || ring.length < 3) return undefined;
  let best = Infinity, n: XZ | undefined, m: XZ = [x, z];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], dx = ring[i][0] - ax, dz = ring[i][1] - az, l2 = dx * dx + dz * dz;
    if (l2 < 1) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { const l = Math.sqrt(l2); best = d; n = [-dz / l, dx / l]; m = [px, pz]; }
  }
  if (!n || best > 12) return undefined;
  return inPolygon(b!.polygon, m[0] + n[0] * 0.3, m[1] + n[1] * 0.3) ? [-n[0], -n[1]] : n;
}

function prompts(ctx: Ctx, shop: Business, c: XZ, F: Footing): Prompt[] {
  const S = ctx.services, out: Prompt[] = [], name = key(shop.name);
  const biz = new Map((ctx.data.businesses ?? []).map((b) => [b.id, b]));
  const host = (b: Business | undefined) => (b?.buildingId && ctx.geo.buildings.get(b.buildingId)) || (b && isXZ(b.at) ? ctx.geo.buildingAt(b.at[0], b.at[1]) : undefined);
  const counters = (S.activities?.shops ?? []).filter((s) => isXZ(s.at) && dist(s.at, c) < FAR + 30).sort((a, b) => (a.id < b.id ? -1 : 1));
  const groups: (typeof counters)[] = [];
  for (const s of counters) { const g = groups.find((q) => dist(q[0].at, s.at) < SHARED); if (g) g.push(s); else groups.push([s]); }
  for (const g of groups) {
    const opens = g.every((s) => { const b = host(biz.get(s.id)) ?? (biz.has(s.id) ? undefined : ctx.geo.buildings.get(s.id.replace(/^dining:/, ''))); return !!b && !!S.interiors?.canEnter?.(b.id); });
    out.push({ at: g[0].at, y: F.ground(g[0].at), r: COUNTER, pri: opens ? -0.5 : 0, way: LOOSE, mine: g.some((s) => s.id === shop.id) });
  }
  const known = out.length;
  for (const i of (ctx.interactions as unknown as Judged | undefined)?.near?.(c[0], c[1], FAR + 12) ?? []) {
    if (!i.at || (i.action ?? 'interact') !== 'interact' || (i.priority ?? 0) < -0.5) continue;
    const p = typeof i.at === 'function' ? i.at() : i.at, at: XZ = [p.x, p.z], label = typeof i.label === 'function' ? i.label() : i.label;
    if (label.startsWith('Check arrivals')) continue;
    if (i.radius === COUNTER && out.slice(0, known).some((q) => dist(q.at, at) < 0.05)) continue;
    const way = (i as { reach?: Way | false }).reach, door = label.startsWith('Enter ');
    out.push({ at, y: p.y, r: i.radius ?? 2.5, pri: i.priority ?? 0, way, door, mine: door && alike(key(label.slice(6)), name) });
  }
  if (S.transit) for (const s of ctx.data.transit?.stops ?? []) if (isXZ(s.at) && dist(s.at, c) < FAR + 12) out.push({ at: s.at, y: F.ground(s.at), r: STOP, pri: 0, mine: false });
  return out;
}

function offered(ctx: Ctx, list: Prompt[], p: XZ, y: number, margin: number): Prompt | undefined {
  const I = ctx.interactions as unknown as Judged | undefined, from = { x: p[0], y, z: p[1] };
  let best: Prompt | undefined, top = -Infinity;
  for (const q of list) {
    const d = dist(q.at, p), m = q.mine ? -margin : margin;
    if (d > q.r + m || Math.abs(q.y - y) > 2.5) continue;
    const score = q.pri * 100 - d + m;
    if (score <= top) continue;
    if (q.way !== false && (q.way || q.r <= 10) && I?.reaches && !I.reaches(from, { x: q.at[0], y: q.y, z: q.at[1] }, q.way)) continue;
    best = q; top = score;
  }
  return best;
}

function facing(ctx: Ctx, q: Prompt, b: Building | undefined, shop: Business): XZ | undefined {
  if (q.door) {
    if (q.way && q.way.face) return [q.way.face[0], q.way.face[1]];
    const S = ctx.services, near = ctx.geo.buildingsNear?.(q.at[0], q.at[1], 3) ?? (b ? [b] : []);
    for (const o of near) for (const e of (S.buildings?.entrances?.(o) ?? o.entrances ?? []) as Entrance[]) if (isXZ(e?.at) && dist(e.at, q.at) < 0.5 && Number.isFinite(e.yaw)) return yawForward(e.yaw);
  } else {
    const f = frontOf(ctx, shop);
    if (f && dist(f.door, q.at) < 8) return yawForward(f.yaw);
  }
  return outward(b, q.at) ?? (Number.isFinite(shop.yaw) ? yawForward(shop.yaw!) : undefined);
}
function frontOf(ctx: Ctx, shop: Business) {
  const f = ctx.services.signage?.get?.(shop.id);
  return f && isXZ(f.door) && Number.isFinite(f.yaw) ? f : undefined;
}

const BACK = /\b(service|loading|garage|emergency|exit|dock|staff|rear|back)\b/i;

function backDoor(ctx: Ctx, q: Prompt, b: Building | undefined, shop: Business) {
  if (!q.door) return false;
  const S = ctx.services;
  for (const o of ctx.geo.buildingsNear?.(q.at[0], q.at[1], 3) ?? (b ? [b] : [])) for (const e of (S.buildings?.entrances?.(o) ?? o.entrances ?? []) as Entrance[]) {
    if (isXZ(e?.at) && dist(e.at, q.at) < 0.5 && !e.main && (BACK.test(e.kind ?? '') || BACK.test(e.name ?? '') || e.door === 'overhead')) return true;
  }
  const f = frontOf(ctx, shop), n = f && dist(f.door, q.at) > 8 ? facing(ctx, q, b, shop) : undefined;
  if (!f || !n) return false;
  const [fx, fz] = yawForward(f.yaw);
  return fx * n[0] + fz * n[1] < -0.5;
}

function spots(door: boolean): [number, number][] {
  const o: [number, number][] = [], ideal = door ? 2.3 : 1.8;
  for (let a = door ? 1.2 : 0.6; a <= (door ? 2.7 : 3.4); a += 0.5) for (let s = door ? -2.4 : -3.2; s <= (door ? 2.4 : 3.2) + 1e-6; s += 0.8) o.push([a, Math.abs(s) < 1e-6 ? 0 : s]);
  const cost = ([a, s]: [number, number]) => Math.abs(a - ideal) + Math.abs(s) * 0.8;
  return o.sort((m, n) => cost(m) - cost(n));
}

export function atShop(ctx: Ctx, shop: Business, usual: Arrival, F: Footing): Arrival {
  if (!ctx.interactions || !isXZ(shop.at)) return usual;
  const list = prompts(ctx, shop, shop.at, F);
  const b = (shop.buildingId && ctx.geo.buildings.get(shop.buildingId)) || ctx.geo.buildingAt(shop.at[0], shop.at[1]);
  if (offered(ctx, list, usual.at, usual.y ?? F.ground(usual.at), 0)?.mine) return usual;
  const mine = list.filter((q) => q.mine && dist(q.at, shop.at) < FAR && !backDoor(ctx, q, b ?? undefined, shop));
  const order = mine.sort((m, n) => +!!n.door - +!!m.door || dist(m.at, usual.at) - dist(n.at, usual.at)).slice(0, 4);
  for (const q of order) {
    const n = facing(ctx, q, b ?? ctx.geo.buildingsNear?.(q.at[0], q.at[1], 6)[0], shop);
    const [fx, fz] = n ?? yawForward(yawFromDir(usual.at[0] - q.at[0], usual.at[1] - q.at[1]));
    const away = yawFromDir(fx, fz), close = list.filter((o) => dist(o.at, q.at) < o.r + q.r + 1);
    let tries = 0;
    for (const [a, s] of spots(!!q.door)) {
      const p: XZ = [q.at[0] + fx * a - fz * s, q.at[1] + fz * a + fx * s];
      if (!offered(ctx, close, p, q.y, MARGIN)?.mine) continue;
      if (++tries > 8) break;
      const r = F.stand(p, wrapAngle(yawFromDir(q.at[0] - p[0], q.at[1] - p[1])), away, q.at, q.door ? 1.2 : 0.8);
      if (r && offered(ctx, close, r.at, r.y ?? F.ground(r.at), 0.1)?.mine) return r;
    }
  }
  return usual;
}
