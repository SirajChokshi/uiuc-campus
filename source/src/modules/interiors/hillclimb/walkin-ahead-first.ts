
import type { AssetEntry } from '../../../core/assets.ts';
import { resolveUri } from '../../../core/packs.ts';
import { prioritizeDecodes, widenDecodes } from '../../../core/slim/decodes.ts';
import { AWAITED } from '../seamless/decode-first.ts';

const WIDER = 8;

interface Shelf { has(p: string): boolean; cached?(p: string): boolean; read(p: string, s?: AbortSignal): Promise<ArrayBuffer> }

export async function geometryFirst(S: Shelf | undefined, path: string, signal?: AbortSignal) {
  if (!S?.cached || !/\.gltf$/i.test(path) || !S.has(path)) return;
  try {
    const g = JSON.parse(new TextDecoder().decode(await S.read(path, signal))) as { buffers?: { uri?: string }[] };
    for (const b of g.buffers ?? []) {
      if (!b.uri || b.uri.startsWith('data:')) continue;
      const p = resolveUri(path, b.uri);
      if (S.has(p) && !S.cached(p)) S.read(p, signal).catch(() => {});
    }
  } catch {   }
}

export function modelFirst(lib: unknown, e: AssetEntry, lod: number, path: string, job: Promise<unknown>, parts?: readonly { id: string }[]) {
  const top = AWAITED + 1, ctl = new AbortController();
  const off = [widenDecodes(WIDER, top), ...(parts?.length ? ['main', ...parts.map((p) => p.id)].map((k) => prioritizeDecodes(`${e.id}#${k}`, 0, top)) : [prioritizeDecodes(e.id, lod, top)])];
  void geometryFirst((lib as { packs?: Shelf } | undefined)?.packs, path, ctl.signal);
  const end = () => { ctl.abort(); for (const f of off.splice(0)) f(); };
  job.then(end, end);
}
