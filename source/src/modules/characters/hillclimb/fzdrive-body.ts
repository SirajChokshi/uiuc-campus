
import type { Body } from '../body.ts';
import type { MeshData } from '../mesh.ts';
import { unpack, type Ask, type Made, type Swapped } from './fzdrive-body-pack.ts';

let one: Made | null = null, crowd: Made | null = null, oneUsed = false, crowdUsed = false;

export function keepBody(m: Made) {
  if ('one' in m) { if (!oneUsed) one = m; } else if (!crowdUsed) crowd = m;
}

export function bodiesAhead(body: Body, near: number) {
  if (typeof Worker === 'undefined') return;
  let w: Worker;
  try { w = new Worker(new URL('./fzdrive-body-worker.ts', import.meta.url), { type: 'module' }); } catch { return; }
  w.onmessage = (e: MessageEvent<Made | null>) => { if (e.data) keepBody(e.data); else w.terminate(); };
  w.onerror = (e) => { e.preventDefault(); w.terminate(); };
  try { w.postMessage({ body, crowd: near } satisfies Ask); } catch { w.terminate(); }
}

export function readyMesh(lod: number): MeshData | undefined {
  if (lod !== 0) return undefined;
  oneUsed = true;
  const m = one; one = null;
  return m && 'one' in m ? unpack(m.one) : undefined;
}

export function readyCrowd(lod: number): Swapped | undefined {
  if (lod !== 0 && lod !== 3) return undefined;
  crowdUsed = true;
  const m = crowd; crowd = null;
  return m && 'crowd' in m && m.crowd === lod ? { mesh: unpack(m.mesh), table: m.table, height: m.height } : undefined;
}
