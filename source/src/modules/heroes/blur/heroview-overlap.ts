
import * as THREE from 'three/webgpu';
import type { Sight } from '../slim/texpath-mips.ts';

type Slots = Record<string, unknown>;
type Off = () => void;
interface Pass { dress(mats: Iterable<THREE.Material>, sight?: Sight): Promise<Off> }
const plain = (v: unknown): v is THREE.Texture => (v as THREE.Texture | null)?.isTexture === true && (v as object).constructor === THREE.Texture;
const NONE: Off = () => {};

function start(pass: Pass, mats: Slots[], sources: Set<object>, sight?: Sight): Promise<Off> {
  const views: THREE.Material[] = [];
  if (sources.size) for (const m of mats) {
    const slots = new Set<string>();
    for (const k in m) { const v = m[k]; if (plain(v) && sources.has(v.source)) slots.add(k); }
    if (slots.size) views.push(new Proxy(m, { get: (o, k) => { const v = o[k as string]; return plain(v) && !slots.has(k as string) ? null : v; } }) as unknown as THREE.Material);
  }
  return views.length ? pass.dress(views, sight) : Promise.resolve(NONE);
}

export async function overlap(pass: Pass | null, mats: Iterable<THREE.Material>, first: Promise<unknown>, busy: Iterable<object>, sight?: Sight): Promise<Off | null> {
  if (!pass) { await first; return null; }
  const all = [...mats] as unknown as Slots[], held = new Set(busy);
  const images = () => { const out = new Set<object>(); for (const m of all) for (const k in m) { const v = m[k]; if (plain(v)) out.add(v.source); } return out; };
  const free = new Set([...images()].filter((s) => !held.has(s)));
  const early = start(pass, all, free, sight);
  await first;
  const offs = await Promise.all([early, start(pass, all, new Set([...images()].filter((s) => !free.has(s))), sight)]);
  return () => { for (const f of offs) f(); };
}
