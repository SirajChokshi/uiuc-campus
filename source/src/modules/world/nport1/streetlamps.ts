
import type { Object3D } from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Physics, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../dressing/api.ts';
import { STREET_LAMP_MASS, STREET_LAMP_SPEED, isLampPost } from '../../propphys/nport1/marks.ts';
import { describeModel, type Give } from '../breakable.ts';
import { carriers, enlistedLamps, lampGive, lampSort } from '../lamp-release.ts';
import type { Furniture, Item } from '../props.ts';
import { lampHeight } from '../survey.ts';
import type { Stage, Topple } from '../topple.ts';
import { fixturesOf, stuffOf, surveyed } from '../traits.ts';

const TALLEST = 14.5;
const METAL: Give = { mass: STREET_LAMP_MASS, material: 'metal', post: true, speed: STREET_LAMP_SPEED };
const CONCRETE: Give = { ...METAL, material: 'stone' };


export function poleSort(e: Pick<AssetEntry, 'id' | 'tags' | 'scale' | 'extra'>, made?: string): string {
  const sort = lampSort(e, made);
  if (sort !== 'street') return sort;
  const said = new Set([...e.id.toLowerCase().split(/[_-]/), ...(e.tags ?? [])]), h = e.scale?.size_m?.[1] ?? 0;
  if (made === 'wood' || h > TALLEST || (h > 0 && h < 3) || e.extra?.wires || ['flood', 'floodlight', 'mast', 'stadium', 'signal', 'utility'].some((k) => said.has(k))) return 'street';
  return made === 'stone' ? 'road-concrete' : 'road';
}

export function poleGive(it: Item, sort?: string): Give | undefined {
  const road = sort === 'road' || sort === 'road-concrete';
  if (it.kind === 'post_lamp') {
    const light = lampGive(it, road ? 'street' : sort);
    if (light || sort === 'low') return light;
  } else if (!isLampPost(it.kind)) return undefined;
  const t = it.src?.tags ?? {}, stuff = stuffOf(t), h = it.src && surveyed(t) ? lampHeight(it.src) : 0;
  if (sort === 'street' || t.signal_pole || stuff === 'wood' || it.low || /bollard/.test(t.lamp_mount ?? '')) return undefined;
  if (h > TALLEST || fixturesOf(t) >= 6 || t['tower:type'] === 'lighting') return undefined;
  return sort === 'road-concrete' || stuff === 'stone' ? CONCRETE : METAL;
}

interface Host {
  F: Pick<Furniture, 'items' | 'spans' | 'poles' | 'peds'>;
  ph: Pick<Physics, 'tagOf'>;
  lib: { drawn: number[]; catalog: { get(id: string): AssetEntry | undefined }; loose: { lampOf(o: object): string; enlist(o: object): boolean } };
  cols: { made: (list: RAPIER.Collider[]) => void; standing(): Iterable<RAPIER.Collider[]> };
  stage: Stage & { topple: Topple };
  unhang?: (x: number, z: number, into: Object3D) => (() => void) | null | undefined;
}

export function enlistStreetLamps({ F, ph, lib, cols, stage, unhang }: Host) {
  const T = stage.topple, lamps = new Map<string, Item>(), drawn = new Set<Item>(), real = new WeakMap<Item, Item>(), proxies = new Map<Item, Item | null>();
  F.items.forEach((it) => { if (isLampPost(it.kind) && !it.fixed && !it.off) lamps.set(it.id, it); });
  for (const i of lib.drawn) if (F.items[i] && isLampPost(F.items[i].kind)) drawn.add(F.items[i]);
  let carries: ((it: Item) => boolean) | undefined;
  const models = new WeakMap<Item, string>();

  const judge = (it: Item): Item | null => {
    if (it.beacon || (carries ??= carriers(F))(it)) return null;
    let sort: string | undefined, id = '';
    if (drawn.has(it)) {
      const [name, was] = lib.loose.lampOf(it).split('#');
      const e = name ? lib.catalog.get(name) : undefined;
      if (!e) return null;
      id = name; sort = was === 'street' ? poleSort(e, describeModel(e).split('#')[1]) : was;
    }
    const give = poleGive(it, sort);
    if (give?.mass !== STREET_LAMP_MASS || (id && !lib.loose.enlist(it))) return null;
    const proxy: Item = { id: it.id, kind: 'post_lamp', x: it.x, y: it.y, z: it.z, yaw: it.yaw, inferred: it.inferred };
    enlistedLamps.set(proxy, give); real.set(proxy, it);
    if (id) models.set(proxy, id);
    return proxy;
  };
  const model = stage.model?.bind(stage), take = stage.take?.bind(stage);
  stage.model = (o) => models.get(o as Item) ?? (real.has(o as Item) ? undefined : model?.(o));
  stage.take = (p) => {
    const it = real.get(p.owner);
    const f = (it ? take?.({ ...p, owner: it }) : take?.(p)) ?? { restore() {} };
    const inner = f.view?.children[0], back = inner && isLampPost(p.kind) ? unhang?.(p.x, p.z, inner) : null;
    return back ? { ...f, restore: () => { back(); f.restore(); } } : f;
  };
  const hold = (list: RAPIER.Collider[]) => {
    for (const c of list) {
      const tag = ph.tagOf(c);
      if (!tag?.id || !isLampPost(tag.kind) || T.of(c)) continue;
      const it = lamps.get(tag.id);
      if (!it) continue;
      let proxy = proxies.get(it);
      if (proxy === undefined) proxies.set(it, (proxy = judge(it)));
      if (proxy) T.made(proxy, c);
    }
  };
  const made = cols.made;
  cols.made = (list) => { hold(list); made(list); };
  for (const l of cols.standing()) hold(l);
}

export function loosenStreetLamps(ctx: Ctx, M: { F: Furniture }, lib: Host['lib'], cols: Host['cols'], stage: Host['stage']) {
  enlistStreetLamps({ F: M.F, ph: ctx.physics, lib, cols, stage, unhang: (x, z, into) => ctx.services.dressing?.unhang?.(x, z, into) });
}
