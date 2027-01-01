
type Fields = Record<string, unknown>;
type Rebuild = { buildings?: Record<string, unknown> };
type NodeLike = { getBuiltinModule?(name: string): unknown };

const MASS = ['parts', 'polygon', 'height', 'baseY'];
const ROOF = ['shape', 'height', 'yaw', 'slopeYaw', 'variant', 'ridge', 'skirt'];
const sets = (o: unknown, keys: string[]) => !!o && typeof o === 'object' && keys.some((k) => k in (o as Fields));

export const reshapes = (o: unknown) => sets(o, MASS) || (!!o && typeof o === 'object' && sets((o as Fields).roof, ROOF));

const KEPT = new Set([
  'osm:way/1276521987',
  'osm:way/236353762',
  'osm:way/406509766',
  'osm:way/245375043',
  'osm:way/597408617',
]);

const isCity = (path: string) => /(^|\/)zz-city-/.test(path);
const idsOf = (path: string, r: Rebuild) => Object.entries(r?.buildings ?? {}).filter(([id, o]) => !isCity(path) || (reshapes(o) && !KEPT.has(id))).map(([id]) => id);

function fromBundle(): string[] | undefined {
  try {
    const all = import.meta.glob<Rebuild>(['../../../districts/zz-showcase-*/overrides.json', '../../../districts/zz-city-*/overrides.json'], { eager: true, import: 'default' });
    return Object.entries(all).flatMap(([path, r]) => idsOf(path, r));
  } catch { return undefined; }
}

function fromDisk(): string[] {
  const proc = (globalThis as { process?: NodeLike }).process;
  if (!proc?.getBuiltinModule) return [];
  const fs = proc.getBuiltinModule('node:fs') as { existsSync(f: URL): boolean; readdirSync(d: URL): string[]; readFileSync(f: URL, e: 'utf8'): string };
  const dir = new URL('../../../districts/', import.meta.url), out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir)) {
    if (!d.startsWith('zz-showcase-') && !isCity(d)) continue;
    const f = new URL(`${d}/overrides.json`, dir);
    if (!fs.existsSync(f)) continue;
    try { out.push(...idsOf(d, JSON.parse(fs.readFileSync(f, 'utf8')) as Rebuild)); } catch { continue; }
  }
  return out;
}

let ids: Set<string> | undefined;

export function rebuilt(id: string): boolean {
  ids ??= new Set(fromBundle() ?? fromDisk());
  return ids.has(id);
}

export function setRebuilt(id: string, on = true) {
  rebuilt(id);
  if (on) ids!.add(id); else ids!.delete(id);
}
