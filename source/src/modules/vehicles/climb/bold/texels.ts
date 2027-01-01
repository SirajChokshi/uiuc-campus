
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry } from '../../../../core/assets.ts';
import type { TexelPlan, Tools } from '../../../../core/texel-fit.ts';
import { MORE_SIZES } from '../lean/more-sizes.ts';
import { SIZES } from './texel-sizes.ts';

export function printOf(b: Uint8Array) {
  const n = b.length, step = Math.max(1, Math.floor(n / 4096));
  let h = 2166136261;
  for (let i = 0; i < n; i += step) h = Math.imul(h ^ b[i], 16777619) >>> 0;
  return `${n.toString(16)}-${h.toString(16)}`;
}

interface Def { uri?: string; bufferView?: number }

export function texelPlanner(list: string) {
  const sizes = new Map(list.split(' ').filter(Boolean).map((s) => { const [k, v] = s.split(':'); return [k, +v] as [string, number]; }));
  const lengths = new Set([...sizes.keys()].map((k) => parseInt(k, 16)));
  const edgeOf = (b: Uint8Array) => (lengths.has(b.length) ? sizes.get(printOf(b)) : undefined);
  return (e: AssetEntry, path: string): TexelPlan | undefined => {
    if (e.category !== 'vehicles') return undefined;
    let first: { level: number; path?: string } | undefined;
    for (const l of e.lods ?? []) if (l.path && (!first || l.level < first.level)) first = l;
    if (path !== (first?.path ?? e.path)) return undefined;
    return (parser: GLTFParser, most: number, tools: Tools) => {
      const images: Def[] = parser.json.images ?? [], caps: number[] = [];
      const bytes = async (d: Def) => {
        if (d.bufferView !== undefined) return new Uint8Array((await parser.getDependency('bufferView', d.bufferView)) as ArrayBuffer);
        if (!d.uri || d.uri.startsWith('data:')) return null;
        const blob = await tools.read(d.uri);
        return lengths.has(blob.size) ? new Uint8Array(await blob.arrayBuffer()) : null;
      };
      const plan = async () => {
        await Promise.all(images.map(async (d, i) => {
          try {
            const b = await bytes(d), edge = b && edgeOf(b);
            if (edge && edge < most) caps[i] = edge;
          } catch {   }
        }));
      };
      return { caps, start: () => (images.length ? plan() : null), done: () => null };
    };
  };
}

let planner: ReturnType<typeof texelPlanner> | undefined;
export const vehicleTexels = (e: AssetEntry, path: string) => (planner ??= texelPlanner(`${SIZES} ${MORE_SIZES}`))(e, path);
