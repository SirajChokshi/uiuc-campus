

export const gltfCuts = { freed: 0 };
(globalThis as { __spkgltf?: typeof gltfCuts }).__spkgltf = gltfCuts;

type Movable = ArrayBuffer & { transfer?(n: number): ArrayBuffer };

export function spend(b: ArrayBuffer | null | undefined) {
  const m = b as Movable | null | undefined, n = m?.byteLength ?? 0;
  if (!m || !n || !(m instanceof ArrayBuffer) || typeof m.transfer !== 'function') return;
  try { m.transfer(0); gltfCuts.freed += n; } catch {   }
}

interface View { buffer: number; extensions?: object }
export interface Viewer {
  json: { buffers?: unknown[]; bufferViews?: View[]; images?: { bufferView?: number }[] };
  loadBufferView?(i: number): Promise<ArrayBuffer>;
}

export function watchViews(P: Viewer, copied: (buffer: number) => void) {
  const views = P.json.bufferViews;
  if (!views || typeof P.loadBufferView !== 'function') return;
  if (P.json.images?.some((i) => i.bufferView !== undefined) || views.some((v) => v.extensions)) return;
  const left = new Map<number, number>(), done = new Set<number>(), load = P.loadBufferView.bind(P);
  for (const v of views) left.set(v.buffer, (left.get(v.buffer) ?? 0) + 1);
  P.loadBufferView = (i) => load(i).then((b) => {
    if (!done.has(i)) {
      done.add(i);
      const k = views[i].buffer, n = (left.get(k) ?? 1) - 1;
      left.set(k, n);
      if (!n) copied(k);
    }
    return b;
  });
}
