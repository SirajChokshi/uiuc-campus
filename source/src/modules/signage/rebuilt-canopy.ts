import type { DistrictOverrides } from '../../core/overrides.ts';

type NodeLike = { getBuiltinModule?(name: string): unknown };
interface Disk { existsSync(f: URL): boolean; readdirSync(d: URL): string[]; readFileSync(f: URL, e: 'utf8'): string }

function overrides(): DistrictOverrides[] {
  try { return Object.values(import.meta.glob<DistrictOverrides>('../../districts/zz-showcase-*/overrides.json', { eager: true, import: 'default' })); } catch {   }
  const fs = (globalThis as { process?: NodeLike }).process?.getBuiltinModule?.('node:fs') as Disk | undefined;
  const dir = new URL('../../districts/', import.meta.url), out: DistrictOverrides[] = [];
  if (!fs?.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir)) {
    const f = new URL(`${d}/overrides.json`, dir);
    if (d.startsWith('zz-showcase-') && fs.existsSync(f)) try { out.push(JSON.parse(fs.readFileSync(f, 'utf8'))); } catch {   }
  }
  return out;
}

let ids: Set<string> | undefined;
export const rebuiltCanopy = (id: string) => (ids ??= new Set(overrides().flatMap((o) => Object.keys(o?.buildings ?? {})))).has(id);
export function setRebuiltCanopies(list?: string[]) { ids = list && new Set(list); }
