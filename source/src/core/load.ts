import type { Interior, WorldData, WorldManifest } from './data.ts';
import { patientFetch } from './net.ts';

export const assetUrl = (path: string) => `${import.meta.env?.BASE_URL ?? ''}${path}`;

async function json<T>(path: string): Promise<T> {
  const r = await patientFetch(assetUrl(path));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

export async function loadWorld(dir = 'data'): Promise<WorldData> {
  const manifest = await json<WorldManifest>(`${dir}/manifest.json`);
  const entries = await Promise.all(Object.entries(manifest.files).map(async ([k, f]) => [k, await json(`${dir}/${f}`)]));
  return { manifest, ...Object.fromEntries(entries) } as WorldData;
}

export const loadInterior = (id: string, dir = 'data') => json<Interior>(`${dir}/interiors/${id}.json`);

export function makeRng(seed: number, name: string) {
  let h = seed ^ 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
