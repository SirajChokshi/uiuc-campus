import type { XZ } from '../../../../core/data.ts';
import { isDrivable, yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { readSaves } from '../../packs/jobs/people.ts';
import { local, type Roads } from '../../packs/jobs/roads.ts';
import { scriptOf, VARIANTS } from '../../play-jobs/fire/building/lines.ts';
import type { Call, SpotSpec } from '../../play-jobs/fire/api.ts';
import { isFinale } from '../../play-jobs/fire/chain/lines.ts';
import { bystander, settleCall } from '../../play-jobs/fire/people.ts';
import { bulk, type Dressing } from '../../play-jobs/fire/rescue/layout.ts';
import type { Block } from '../../play-jobs/fire/rescue/path.ts';
import { victimLooks } from '../../play-jobs/fire/rescue/victims.ts';
import type { PropForm } from '../../play-jobs/fire/scenery.ts';
import { sideOf } from '../../play-jobs/fire/scout/scout.ts';
import { Sim } from '../../play-jobs/fire/sim/sim.ts';
import type { Scene } from '../../play-jobs/fire/vehicle/layout.ts';
import { kit } from '../../plan.ts';
import { isCarRoad, pick, rngFrom, type Sites } from '../../sites.ts';
import type { Area } from '../api.ts';
import type { Cast } from '../persona.ts';

export interface CarPart { id: string; kind: VehicleKind; at: XZ; yaw: number; model?: string; color?: string }
export interface PropPart { id: string; form: PropForm; at: XZ; yaw: number; model?: string; scale?: number }
export type Part = 'crowd' | 'owner' | 'victim';
export interface FolkPart { at: XZ; yaw: number; anim: Anim; look?: Partial<Appearance>; part: Part;   who?: Cast;   up?: number; car?: string; early: boolean }
export interface Layout { key: string; sig: string; area: Area; cars: CarPart[]; props: PropPart[]; folk: FolkPart[]; blocks: Block[]; views: Area[];   cast?: FolkPart[] }

const q = (p: XZ) => `${Math.round(p[0] * 2)},${Math.round(p[1] * 2)}`;
export const propId = (form: string, at: XZ, model?: string) => `${form}:${model ?? ''}@${q(at)}`;
export const carId = (kind: string, at: XZ) => `car:${kind}@${q(at)}`;
const face = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);

export const bodyFor = (at: XZ): VehicleKind => pick(['sedan', 'suv', 'hatchback'] as const, rngFrom(`fire-car${q(at)}`));

export const keyOf = (c: Call) => `fire:${c.place.name}@${Math.round(c.place.center[0] / 10)},${Math.round(c.place.center[1] / 10)}`;

const made = new WeakMap<Call, Layout>();
const named = new WeakMap<Layout, string>();
const namesOf = (c: Call) => (c.recipe.victims ?? []).map((v) => `${v.name}:${v.gender}:${v.extra?.part}`).join('|');

export function layoutOf(ctx: Ctx, c: Call, level: number, roads: Roads | undefined): Layout {
  const C = ctx.services.characters;
  readSaves(C, () => ctx.state?.flags);
  settleCall(c, C);
  const had = made.get(c);
  if (had) { if (named.get(had) !== namesOf(c)) renameVictims(had, c, C, level); return had; }
  const sim = new Sim(c.recipe, level), has = (id: string) => !!ctx.assets?.get?.(id);
  const street = ['car', 'dumpster', 'tailgate'].includes(c.kind) ? (c.extra?.vehicle as Scene | undefined) : undefined;
  const cars: CarPart[] = [], props: PropPart[] = [], folk: FolkPart[] = [], blocks: Block[] = [], views: Area[] = [];
  const ids: (string | undefined)[] = [];
  const car = (at: XZ, yaw: number, b: SpotSpec['car'], kind: VehicleKind) => {
    const id = carId(kind, at);
    cars.push({ id, kind, at, yaw, model: b?.model, color: b?.color });
    const [hw, hl] = bulk('car', kind)!; blocks.push({ at, yaw, hw, hl });
    return id;
  };
  const prop = (form: PropForm, at: XZ, yaw: number, model?: string, scale?: number) => {
    props.push({ id: propId(form, at, model), form, at, yaw, model, scale });
    const b = form === 'chair' || form === 'cone' || form === 'hydrant' ? null : bulk(form);
    if (b) blocks.push({ at, yaw, hw: b[0], hl: b[1] });
  };
  for (const { i, spec: s } of sim.cells) {
    if (s.on !== undefined && sim.cells[s.on]) { ids[i] = ids[s.on]; continue; }
    if (s.form === 'car') ids[i] = car(s.at, s.yaw, s.car, s.car?.kind ?? bodyFor(s.at));
    else if (!s.facade && s.form !== 'tank') prop(s.form, s.at, s.yaw, s.model, street && s.form === 'grill' ? 1.5 : undefined);
  }
  for (const d of c.decor ?? []) if (d.form === 'car') car(d.at, d.yaw, d.car, d.car?.kind ?? 'sedan'); else prop(d.form, d.at, d.yaw);
  const core = [...cars.map((k) => k.at), ...props.map((k) => k.at)];
  if (!c.hydrant.mapped) prop('hydrant', c.hydrant.at, c.hydrant.yaw);

  for (const p of c.crowd ?? []) folk.push({ at: p, yaw: kit.yawTo(p, c.stop.lane), anim: 'wave', look: bystander(c, p), part: 'crowd', early: true });
  const looks = sim.victims.length ? victimLooks(C, sim.victims, c.place) : [];
  sim.victims.forEach((v, n) => folk.push({
    at: v.at, yaw: face(v.at, c.stop.center), anim: 'cower', look: looks[n], who: { name: v.name, gender: looks[n].gender, role: looks[n].role }, part: 'victim',
    early: v.how !== 'car', up: v.how === 'roof' ? v.up ?? 0 : undefined, car: v.how === 'roof' && v.car !== undefined ? ids[v.car] : undefined,
  }));
  const live = !!ctx.input;
  if (live && street) {
    for (const d of street.dress) if (has(d.model)) { prop(d.form, d.at, d.yaw, d.model); core.push(d.at); }
    for (const m of street.cast) folk.push({ at: m.at, yaw: face(m.at, c.place.center), anim: 'idle', look: m.look ?? bystander(c, m.at), part: m.lead ? 'owner' : 'crowd', early: true });
    const from = c.stop.center;
    for (const s of sim.cells) {
      const a = s.spec.at, n = dist(a, from);
      if (n > 4) views.push({ path: [toward(a, from, 4), toward(a, from, Math.min(n, 18))], r: 3.5 });
    }
  }
  if (live && c.kind === 'rescue') for (const d of (c.recipe.extra?.dressing ?? []) as Dressing[]) if (has(d.model)) { prop(d.form, d.at, d.yaw, d.model); core.push(d.at); }
  if (live && c.kind === 'building') {
    const v = VARIANTS.find((k) => k === c.variant), stand = c.extra?.caller as XZ | undefined;
    if (v && stand) folk.push({ at: stand, yaw: face(stand, c.place.center), anim: 'cower', look: scriptOf(v, c.place, c.lines?.who).look, part: 'owner', early: true });
  }
  if (live && c.kind === 'finale' && isFinale(c.variant) && roads?.verge) for (const v of sim.victims.slice(0, 1)) {
    const s = c.stop, side = sideOf(s, v.at);
    for (const u of [-22, 22]) {
      const p = roads.verge(local(s.center, s.yaw, u), s.yaw, s.width, side, 0.6);
      if (p && !sim.cells.some((k) => dist(k.spec.at, p) < 6)) folk.push({ at: p, yaw: kit.yawTo(p, c.place.center), anim: 'cower', look: bystander(c, p), part: 'crowd', early: true });
    }
  }
  const cast = folk.slice();
  if (!live) folk.splice((c.crowd ?? []).length);

  const mid = c.place.center;
  const r = Math.min(40, Math.max(12, ...core.map((p) => dist(p, mid) + 3)));
  const sig = `${c.kind}/${c.variant}|${[...cars.map((k) => k.id), ...props.map((k) => k.id)].join(';')}`;
  const out: Layout = { key: keyOf(c), sig, area: { at: [mid[0], mid[1]], r }, cars, props, folk: folk.slice(0, 14), blocks, views, cast };
  made.set(c, out);
  named.set(out, namesOf(c));
  return out;
}

function renameVictims(L: Layout, c: Call, C: Ctx['services']['characters'] | undefined, level: number) {
  const all = new Sim(c.recipe, level).victims, looks = victimLooks(C, all, c.place);
  for (const f of L.cast ?? L.folk) {
    const n = f.part === 'victim' ? all.findIndex((v) => dist(v.at, f.at) < 0.05) : -1;
    if (n >= 0) { f.look = looks[n]; f.who = { name: all[n].name, gender: looks[n].gender, role: looks[n].role }; }
  }
  named.set(L, namesOf(c));
}

function toward(a: XZ, b: XZ, d: number): XZ { const n = dist(a, b) || 1; return [a[0] + ((b[0] - a[0]) / n) * d, a[1] + ((b[1] - a[1]) / n) * d]; }

export function inTheWay(sites: Sites | undefined, c: Call, p: XZ, car?: { yaw: number; moved: boolean }) {
  const geo = sites?.geo;
  if (!geo?.roadsNear) return !!sites?.onRoadway?.(p);
  const lot = !!c.place.lot || c.place.setting === 'lot' || c.place.setting === 'tailgate';
  const hits = geo.roadsNear(p[0], p[1], 20, (r) => isDrivable(r) && !r.tunnel);
  for (const h of hits) {
    const half = h.road.width / 2;
    if (h.road.kind === 'service') {
      if (lot && !car?.moved) continue;
      if (h.dist < Math.max(1, half - 0.8) && (!car || car.moved)) return true;
      continue;
    }
    if (!isCarRoad(h.road) && h.road.kind !== 'busway') continue;
    if (car) {
      if (h.dist > half + 0.5) continue;
      const along = Math.abs(Math.cos(car.yaw - yawFromDir(h.dx, h.dz)));
      if (h.dist > half - 1.9 && h.road.width >= 6.4 && along > 0.9) continue;
      return true;
    }
    if (h.dist < half - 0.3) return true;
  }
  return false;
}
