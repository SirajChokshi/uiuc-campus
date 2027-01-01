import type { AssetEntry } from './assets.ts';

export const CARRIER = 'upgrades';

export interface UpgradeBase {
  hash: string;
  path: string;
  revision: unknown;
  triangles: number | null;
  bytes: number | null;
}

export interface Carrier { id: string; for: string; upgrade: Partial<AssetEntry> & { id: string; for: string; textures?: Record<string, string> }; base: UpgradeBase }

const isLight = (c: string) => c === 'lighting' || c === 'lightbake';
const obj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);

export function isExact(e: AssetEntry, key: string): boolean {
  if (typeof e.exact === 'boolean') return e.exact;
  if (Array.isArray(e.exact)) return e.exact.includes(key) || (key === 'path' && (isLight(e.category) || e.exact.some((k: string) => e.maps?.[k] !== undefined && e.maps[k] === e.path)));
  return isLight(e.category);
}

export function baseOf(e: AssetEntry): Omit<UpgradeBase, 'hash'> {
  let l0: NonNullable<AssetEntry['lods']>[number] | undefined;
  for (const l of e.lods ?? []) if (l.path && (!l0 || l.level < l0.level)) l0 = l;
  return {
    path: l0?.path ?? e.path,
    revision: e.extra?.revision ?? null,
    triangles: (l0?.triangles ?? e.triangles ?? e.hifi?.triangles ?? null) as number | null,
    bytes: (e.hifi?.bytes ?? e.bytes ?? null) as number | null,
  };
}

export const ownFile = (id: string, file: unknown): file is string =>
  typeof file === 'string' && file.startsWith(`upgrades/${id}/`) && !file.split('/').some((p) => p === '..' || p === '.' || !p);

export function readCarrier(c: AssetEntry, get: (id: string) => AssetEntry | undefined): Carrier | string {
  const up = c.extra?.upgrade, want = c.extra?.upgradeBase;
  if (!obj(up) || !obj(want)) return 'malformed carrier';
  if (typeof c.for !== 'string' || up.id !== c.id || up.for !== c.for) return 'carrier and upgrade disagree';
  if (typeof want.hash !== 'string' || !/^[0-9a-f]{64}$/.test(want.hash)) return 'no base hash';
  const base = get(c.for);
  if (!base) return `${c.for} is not installed`;
  const now = baseOf(base);
  for (const k of ['path', 'revision', 'triangles', 'bytes'] as const) if ((want[k] ?? null) !== now[k]) return `made for another ${c.for} (${k} differs)`;
  const files = [up, ...(Array.isArray(up.lods) ? up.lods : [])].flatMap((l) => [...(l.path ? [l.path] : []), ...Object.values(l.maps ?? {})]).concat(Object.values(up.textures ?? {}));
  for (const f of files) {
    if (!ownFile(c.id, f)) return `${String(f)} lies outside its folder`;
    if (/\.ktx2$/i.test(f)) return `${f} is KTX2, which this build cannot read`;
  }
  return { id: c.id, for: c.for, upgrade: up as Carrier['upgrade'], base: want as UpgradeBase };
}
