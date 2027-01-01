import { awakeNow } from '../../core/awake.ts';
import { PATIENCE, within } from './blur/patience.ts';
import type { BuildingScope, MaterialLookup, MaterialOpts, MaterialsService } from '../materials/api.ts';

type Spot = { look: MaterialLookup; key: string };

const slow = new Map<string, number>();
async function surfaces(lib: MaterialsService, id: string, wait: boolean): Promise<BuildingScope | null> {
  if (wait) return lib.forBuilding(id);
  if ((slow.get(id) ?? 0) > awakeNow()) return null;
  let late = true;
  const p = Promise.resolve().then(() => lib.forBuilding(id));
  p.then(() => { late = false; slow.delete(id); }, () => { late = false; });
  const s = await within(p, PATIENCE.shared, (v) => v.release());
  if (!s && late) slow.set(id, awakeNow() + PATIENCE.shared * 2);
  return s;
}

export class Borrowed {
  private offs: (() => void)[] = [];
  private by = new Map<string, Spot>();
  private lib: MaterialsService;
  private constructor(lib: MaterialsService) { this.lib = lib; }

  static async open(lib: MaterialsService, keys: string[], size: number, building?: string, wait = false) {
    const b = new Borrowed(lib), local = lib.buildingMaterials?.() ?? [];
    const owners = new Map<string, Promise<BuildingScope | null>>();
    let held = false;
    await Promise.all(keys.map(async (k) => {
      const named = local.filter((m) => m.name === k || m.asset === k || m.aliases.includes(k));
      const m = named.find((q) => building && q.buildings.includes(building)) ?? named[0];
      if (m && m.buildings[0]) {
        const id = building && m.buildings.includes(building) ? building : m.buildings[0];
        let s = owners.get(id);
        if (!s) owners.set(id, (s = surfaces(lib, id, wait)));
        const scope = await s;
        if (scope?.find(m.asset)) { b.by.set(k, { look: scope, key: m.asset }); return; }
      }
      const asset = size ? lib.info(k).asset : undefined;
      if (!asset) return;
      const set = lib.surface(asset, { raw: false, minResolution: size });
      b.offs.push(() => set.release());
      const tint = lib.info(k).color, alias = tint.getHex() !== lib.info(asset).color.getHex();
      const tinted = (o: MaterialOpts = {}): MaterialOpts => (alias && o.color === undefined ? { ...o, color: tint } : o);
      b.by.set(k, { key: k, look: {
        get: (_k, o) => set.material(tinted(o)), clone: (_k, o) => lib.clone(asset, { ...tinted(o), variant: set.info.id }),
        resolve: () => lib.resolve(k), info: () => lib.info(k),
      } });
      held = true;
    }));
    for (const s of owners.values()) { const v = await s; if (v) b.offs.push(() => v.release()); }
    if (held && wait) await lib.settle();
    return b;
  }
  at(k: string): Spot { return this.by.get(k) ?? { look: this.lib, key: k }; }
  release() { for (const f of this.offs.splice(0)) f(); }
}
