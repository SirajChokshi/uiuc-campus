import type * as THREE from 'three/webgpu';

type Any = any;

interface Slot { buf: Any; n: number; was: Any }

function slots(m: Any): Slot[] {
  const out: Slot[] = [], seen = new Set<Any>();
  const add = (buf: Any, n: number) => {
    if (seen.has(buf) || !buf.array || buf.array.length < n) return;
    seen.add(buf);
    out.push({ buf, n, was: buf.array.slice(0, n) });
  };
  for (const a of Object.values<Any>(m.geometry.attributes ?? {})) {
    if (a.isInterleavedBufferAttribute) { if (a.data.isInstancedInterleavedBuffer) add(a.data, a.data.stride); }
    else if (a.isInstancedBufferAttribute) add(a, a.itemSize);
  }
  if (m.isInstancedMesh) {
    add(m.instanceMatrix, 16);
    if (m.instanceColor) add(m.instanceColor, 3);
  }
  return out;
}

function upload({ buf, n }: Slot) {
  if (!buf.updateRanges?.some((r: { start: number; count: number }) => r.start === 0 && r.count >= n)) buf.addUpdateRange(0, n);
  buf.needsUpdate = true;
}

export function idle(m: Any) {
  const g = m.geometry;
  if (!m.visible) return true;
  if (m.isInstancedMesh) return m.count === 0;
  if (g.isInstancedBufferGeometry) return g.instanceCount === 0;
  return g.drawRange.count === 0;
}

export function warmable(m: Any) {
  if (!m?.isMesh || !m.geometry?.attributes?.position || !m.material) return false;
  if (m.isInstancedMesh) return m.instanceMatrix.count > 0;
  if (m.geometry.isInstancedBufferGeometry) return slots(m).length > 0;
  return true;
}

export function showBlank(m: Any, blank?: (m: THREE.Mesh) => void): () => void {
  const g = m.geometry, list = slots(m), visible = m.visible, culled = m.frustumCulled;
  const count = m.isInstancedMesh ? m.count : g.instanceCount, start = g.drawRange.start, range = g.drawRange.count;
  for (const s of list) s.buf.array.fill(0, 0, s.n);
  const back = () => {
    for (const s of list) { s.buf.array.set(s.was, 0); upload(s); }
    if (m.isInstancedMesh) m.count = count; else if (g.isInstancedBufferGeometry) g.instanceCount = count;
    g.setDrawRange(start, range);
    m.visible = visible; m.frustumCulled = culled;
  };
  try { blank?.(m); } catch (e) { back(); throw e; }
  for (const s of list) upload(s);
  if (m.isInstancedMesh) m.count = 1; else if (g.isInstancedBufferGeometry) g.instanceCount = 1;
  else if (range === 0) g.setDrawRange(0, 3);
  m.visible = true; m.frustumCulled = false;
  return back;
}
