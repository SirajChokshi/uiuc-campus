import type { XZ } from '../../../core/data.ts';
import type { AuthoredOnward, InteriorLayout, InteriorRoom } from '../api.ts';
import { answers, named, readLabel, type Named, type Want } from '../fix/onward-names.ts';
import { edgeDist, inPoly, polyArea } from '../geom.ts';
import { levelOf, roomIn, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { isBackstage } from '../plan.ts';
import { nearestFloor } from '../prepare.ts';

interface Cand { r: InteriorRoom; n: Named; area: number; mid: XZ; taken: boolean }
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const off = (c: Cand, at: XZ) => (inPoly(c.r.polygon, at[0], at[1]) ? 0 : edgeDist(c.r.polygon, at[0], at[1]));

function find(pool: Cand[], wants: Want[], at: XZ, label: string) {
  const seek = (w: Want) => {
    let best: { c: Cand; s: number; w: Want } | null = null, bs = -Infinity;
    for (const c of pool) {
      const s = answers(w, c.n);
      if (!s) continue;
      const d = off(c, at);
      if (s < 5.5 && (c.taken || (w.type === 'one' && d > 30))) continue;
      const v = s * 12 - d * 0.5 + Math.min(5, Math.sqrt(c.area) / 3);
      if (v > bs) { bs = v; best = { c, s, w }; }
    }
    return best;
  };
  for (const w of wants) {
    if (w.type === 'core') return null;
    if (w.type === 'way') {
      const later = wants.slice(wants.indexOf(w) + 1).find((q) => q.type === 'one'), f = later && seek(later);
      return f && f.s >= 8 ? { ...f, w: { ...f.w, type: /:\s*\S/.test(label) ? 'one' as const : 'group' as const } } : null;
    }
    const f = seek(w);
    if (f) return f;
    if (w.nums.length) return null;
  }
  return null;
}

const HALL = /\b(?:corridors?|hallways?|hall|passage(?:way)?|walkway|concourse|breezeway|tunnel|end of)\b/i;
const WING = /\b(?:wing|annex)\b/i;

function around(pool: Cand[], wants: Want[], at: XZ): { rooms: string[]; one: boolean } | null {
  const w = wants.find((q) => q.keys.length && q.type !== 'core' && (HALL.test(q.text) || WING.test(q.text)));
  if (!w) return null;
  const near = pool.filter((c) => c.n.kind !== 'stairs' && c.n.kind !== 'elevator' && !isBackstage(c.n.kind))
    .map((c) => ({ c, d: off(c, at) })).filter((q) => q.d < 20).sort((a, b) => a.d - b.d);
  const halls = near.filter((q) => isCirculation(q.c.n.kind));
  const own = halls.find((q) => !q.c.taken && answers({ ...w, nums: [] }, q.c.n) >= 8)?.c;
  if (own) return { rooms: [own.r.id], one: true };
  const total = pool.reduce((t, c) => t + c.area, 0);
  if (HALL.test(w.text)) {
    const hall = halls.find((q) => q.d < 8 && !q.c.taken && q.c.area > 8 && q.c.area < total * 0.08)?.c;
    if (hall) return { rooms: [hall.r.id], one: true };
  }
  const rooms = near.filter((q) => !q.c.taken && !isCirculation(q.c.n.kind) && q.c.n.kind !== 'restroom' && q.c.n.kind !== 'bathroom');
  const asked = rooms.filter((q) => w.asks?.includes(q.c.n.kind));
  const some = (asked.length ? asked : rooms).slice(0, 8).map((q) => q.c.r.id);
  if (some.length) return { rooms: some, one: false };
  return halls[0] ? { rooms: [halls[0].c.r.id], one: false } : null;
}

export function onwardRooms(spec: HeroSpec, L: InteriorLayout, tenant: (id: string) => string | undefined = () => undefined): AuthoredOnward[] {
  if (!L?.floors?.length) return [];
  const pools = new Map<number, Cand[]>(), out: AuthoredOnward[] = [];
  const hosts = [L.name ?? '', spec.b.name ?? ''].filter(Boolean);
  for (const k of spec.hops as HeroHop[]) {
    if (!k.leave || k.to.level !== k.at.level) continue;
    const f = nearestFloor(L, k.to.level);
    let pool = pools.get(f.level);
    if (!pool) {
      const level = levelOf(spec, f.level);
      pool = (f.rooms ?? []).filter((r) => r?.polygon?.[0]?.length > 2 && r.kind !== 'void').map((r) => {
        const ring = r.polygon[0], mid: XZ = [ring.reduce((a, p) => a + p[0], 0) / ring.length, ring.reduce((a, p) => a + p[1], 0) / ring.length];
        return { r, n: named(r, normKind(r.kind, L.kind), r.tenant ? tenant(r.tenant) : undefined), area: polyArea(r.polygon), mid, taken: !!level && !!roomIn(level, mid[0], mid[1]) };
      }).filter((c) => c.n.kind !== 'reserved');
      pools.set(f.level, pool);
    }
    const at = k.to.at;
    let wants = readLabel(k.label, hosts);
    if (wants.length > 1 && wants.every((w) => w.type === 'one' && !w.nums.length)) {
      const whole: Want = { ...wants[0], text: k.label, keys: wants.flatMap((w) => w.keys), asks: wants.findLast((w) => w.asks)?.asks };
      const hit = find(pool, [whole], at, k.label);
      if (hit && hit.s >= 8) wants = [whole];
    }
    let hit = find(pool, wants, at, k.label);
    const loose = !hit && !WING.test(wants[0]?.text ?? '') && wants.find((w) => w.type === 'group' && w.asks && !w.nums.length && !w.range);
    if (loose) hit = find(pool, [{ ...loose, keys: loose.keys.slice(-1) }], at, k.label);
    const listed = !hit && wants[0]?.type === 'way' ? wants.find((w) => w.type === 'group' && (w.range || w.nums.length)) : undefined;
    if (listed) hit = find(pool, [listed], at, k.label);
    let rooms: string[] = [], one = false;
    if (hit) {
      const { c, s, w } = hit;
      one = w.type === 'one' || (s >= 8 && w.nums.length === 1) || (s >= 9 && !w.range && w.nums.length < 2 && c.area > 60);
      rooms = [c.r.id];
      if (!one) {
        const more = pool.filter((q) => q !== c && !q.taken && answers(w, q.n) >= Math.min(s, 6) && (w.range || w.nums.length > 1 || gap(q.mid, c.mid) < 25))
          .sort((a, b) => gap(a.mid, c.mid) - gap(b.mid, c.mid)).slice(0, 40);
        if (!more.length) one = true;
        rooms.push(...more.map((q) => q.r.id));
      }
    } else if (k.exact && gap(k.at.at, at) > 5 && wants[0]?.type === 'one') {
      const c = pool.find((q) => !isCirculation(q.n.kind) && !off(q, at));
      if (c) { rooms = [c.r.id]; one = true; }
    }
    if (!rooms.length && k.kind !== 'elevator' && k.kind !== 'stairs') ({ rooms, one } = around(pool, wants, at) ?? { rooms, one });
    out.push({ at: k.at.at, level: k.at.level, to: at, floor: f.level, label: k.label, rooms, one });
  }
  return out;
}
