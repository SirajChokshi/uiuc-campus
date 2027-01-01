import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { doorways } from '../gameplay/door-groups.ts';
import { beside, doorRow } from '../gameplay/door-pairs.ts';
import { exitOffsets } from '../gameplay/exit-groups.ts';
import { admits, fittingOf } from '../hero-site.ts';
import { covers, exitFor, gap, type HeroExit, type HeroSpec } from '../hero-spec.ts';
import { leaveAt } from '../leave-way.ts';
import { along, aside, point, type Doorway, type Open, type Owner, type Threshold } from './walkin-api.ts';
import { portalOf } from './walkin-cross-leaf.ts';

export function routeAt(O: Owner, t: Pick<Threshold, 'b' | 'e'>): { h: Open; x: HeroExit } | null {
  const id = t.b.id, e = t.e;
  if (e.kind === 'garage' || e.kind === 'loading' || e.door === 'overhead') return null;
  if (O.walkIns?.has(id) || O.site.beside(id, e) || O.site.closed(id, e)) return null;
  const h = O.site.pick(id, {}, e);
  if (!h || h.broken || !admits(h.spec, {}, e) || !covers(h.spec, {})) return null;
  const x = exitFor(h.spec, e);
  return x && h.spec.exits.includes(x) ? { h, x } : null;
}

type Offers = { scanned?: XZ; walled?: { closed(b: Building, e: Entrance): boolean }; passage?(b: Building, e: Entrance): unknown };

export const surveyed = (O: Owner, at: XZ) => { const s = (O as unknown as Offers).scanned; return !!s && gap(s, at) < 45; };

export function doorOf(O: Owner, h: Open, x: HeroExit, geo?: { buildings?: Map<string, Building> }): Entrance | null {
  const ids = [h.spec.b.id, ...(fittingOf(h.spec)?.joined ?? [])], F = O as unknown as Offers;
  let best: Entrance | null = null, low = Infinity;
  const weigh = (b: Building, e: Entrance) => {
    const off = gap(e.at, x.at.at) - (e === x.door ? 2 : 0);
    if (off >= low) return;
    const r = routeAt(O, { b, e });
    if (r?.h === h && r.x === x) { best = e; low = off; }
  };
  if (surveyed(O, x.at.at)) { for (const t of O.shown.keys() as Iterable<Threshold>) if (ids.includes(t.b.id)) weigh(t.b, t.e); return best; }
  for (const id of ids) {
    const b = id === h.spec.b.id ? h.spec.b : geo?.buildings?.get(id);
    if (b) for (const e of O.site.offered(id) ?? []) if (!F.passage?.(b, e) && !F.walled?.closed(b, e)) weigh(b, e);
  }
  return best;
}

const APART = 0.8;

export function rowOf(ctx: Ctx, d: Doorway): number[] {
  const out = exitOffsets(d.hero.e?.extra?.interior, d.exit).map((o) => -o);
  if (!out.length) try {
    const model = ctx.services.heroes?.get?.(d.building.id)?.spec;
    if (model?.doors) for (const q of doorways(model, d.door, ctx.services.buildings?.entrances(d.building) ?? [])) {
      const s = aside(d, ...q.at);
      if (Math.abs(s) >= 1.2 && Math.abs(along(d, ...q.at) - along(d, ...d.door.at)) < 1) out.push(s);
    }
  } catch {   }
  return out.filter((s) => !taken(d, s));
}

const taken = (d: Doorway, s: number) => { const p = point(d, 0, s); return d.spec.exits.some((q) => q !== d.exit && Math.abs(q.at.y - d.at.y) < 2.5 && gap(q.at.at, [p.x, p.z]) < 1.5); };

export function shifted(d: Doorway, s: number): Doorway {
  const move = (p: V3): V3 => ({ x: p.x - d.nz * s, y: p.y, z: p.z + d.nx * s });
  return { ...d, at: move(d.at), out: move(d.out), in: move(d.in) };
}

export function lanes(ctx: Ctx, d: Doorway): Doorway[] {
  const p = portalOf(d), at = p.at as number[] | undefined;
  const offs = (Array.isArray(p.offsets) ? p.offsets : []).filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 20);
  let list: number[] = [], each = typeof p.width === 'number' && p.width >= 0.5 ? p.width : d.width;
  if (offs.length) {
    const mid = Array.isArray(at) && at.length === 3 && at.every(Number.isFinite) && Math.hypot(at[0] - d.at.x, at[2] - d.at.z) < 2 ? aside(d, at[0], at[2]) : 0;
    list = offs.map((o) => mid - o);
  } else {
    const row = doorRow(ctx.services.heroes?.get?.(d.building.id)?.spec, d.door);
    list = row && Math.abs(along(d, ...d.door.at)) <= 1.5 ? row.offsets.map((o) => aside(d, ...beside(d.door.at, d.door.yaw, o))) : [];
    if (!row || !list.length || Math.abs(list[0]) > 3) return [d, ...rowOf(ctx, d).map((s) => shifted(d, s))];
    each = row.half * 2;
  }
  const lean = aside(d, d.in.x, d.in.z), spots: number[] = [];
  const order = [...new Set(list)].sort((m, n) => (Math.abs(Math.abs(m) - Math.abs(n)) < 0.05 ? Math.abs(m - lean) - Math.abs(n - lean) : 0) || Math.abs(m) - Math.abs(n) || n - m);
  for (const s of order) {
    if (spots.some((q) => Math.abs(q - s) < APART) || (spots.length && taken(d, s))) continue;
    spots.push(s);
  }
  if (!spots.length || (spots.length < 2 && Math.abs(spots[0]) < 0.05)) return [d];
  const sorted = [...spots].sort((m, n) => m - n), pitch = Math.min(Infinity, ...sorted.slice(1).map((s, i) => s - sorted[i]));
  const width = Math.max(0.9, Math.min(each, pitch));
  return spots.map((s) => ({ ...(Math.abs(s) < 0.05 ? d : shifted(d, s)), width }));
}

const where = (i: Interaction): V3 | null => { try { return typeof i.at === 'function' ? i.at() : i.at; } catch { return null; } };
const labelOf = (i: Interaction) => { try { return typeof i.label === 'function' ? i.label() : i.label; } catch { return ''; } };

export function exitPrompt(items: Iterable<Interaction>, x: HeroExit): Interaction | null {
  const [px, pz] = leaveAt(x);
  for (const i of items) if (i.at && typeof i.at !== 'function' && Math.abs(i.at.x - px) < 0.02 && Math.abs(i.at.z - pz) < 0.02 && /^Leave\b/.test(labelOf(i)) && (i.action ?? 'interact') === 'interact') return i;
  return null;
}

export function exitOfPrompt(spec: HeroSpec, i: Interaction): HeroExit | null {
  const at = where(i);
  if (!at || i.reach === false) return null;
  const also = i.reach ? i.reach.also?.[0] : undefined;
  let best: HeroExit | null = null, low = Infinity;
  for (const x of spec.exits) {
    if (Math.abs(x.at.y - at.y) > 0.5 && Math.abs(x.inside.y - at.y) > 0.5) continue;
    const q = also ?? at, c = also ? gap(x.inside.at, [q.x, q.z]) : gap(x.at.at, [q.x, q.z]);
    if (c < low) { low = c; best = x; }
  }
  if (!also && gap(spec.spawn.at, [at.x, at.z]) < 0.02) return spec.exits[0] ?? null;
  return best;
}

export function thresholdOfPrompt(shown: Iterable<Threshold>, i: Interaction, twin?: (t: Threshold) => boolean): Threshold | null {
  const at = where(i);
  if (!at) return null;
  let best: Threshold | null = null, low = 20;
  for (const t of shown) {
    if (t.at === i.at) return t;
    if (typeof i.at !== 'function') continue;
    if (twin?.(t)) return t;
    const c = Math.hypot(t.at.x - at.x, t.at.z - at.z);
    if (c < low && Math.abs(t.at.y - at.y) < 0.01) { low = c; best = t; }
  }
  return best;
}

export { labelOf, where as promptAt };
