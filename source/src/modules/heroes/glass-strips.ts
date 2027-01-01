
import * as THREE from 'three/webgpu';

const TURNS = 24;

export function unfoldStrips(geo: THREE.BufferGeometry, data: Float32Array<ArrayBuffer>, [cw, ch]: [number, number]): Float32Array<ArrayBuffer> {
  const pos = geo.attributes.position.array, idx = geo.index!.array, n = data.length / 4;
  const layout = new Uint8Array(idx.length / 3), kept = new Uint8Array(n);
  let any = false;
  for (let t = 0; t < layout.length; t++) {
    const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
    let k = 0;
    if (data[a * 4 + 2] < 0) {
      const ex = pos[b * 3] - pos[a * 3], ey = pos[b * 3 + 1] - pos[a * 3 + 1], ez = pos[b * 3 + 2] - pos[a * 3 + 2];
      const fx = pos[c * 3] - pos[a * 3], fy = pos[c * 3 + 1] - pos[a * 3 + 1], fz = pos[c * 3 + 2] - pos[a * 3 + 2];
      const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, l = Math.hypot(nx, ny, nz);
      if (l > 1e-8) {
        const du1 = data[b * 4] - data[a * 4], dv1 = data[b * 4 + 1] - data[a * 4 + 1], du2 = data[c * 4] - data[a * 4], dv2 = data[c * 4 + 1] - data[a * 4 + 1];
        const det = du1 * dv2 - du2 * dv1, upright = Math.abs(ny / l) < 0.7;
        let fits = false;
        if (Math.abs(det) > 1e-9) {
          const w = Math.hypot(ex * dv2 - fx * dv1, ey * dv2 - fy * dv1, ez * dv2 - fz * dv1) / Math.abs(det);
          const rise = (fy * du1 - ey * du2) / det, h = Math.hypot(fx * du1 - ex * du2, fy * du1 - ey * du2, fz * du1 - ez * du2) / Math.abs(det);
          fits = Math.abs(w / cw - 1) < 0.3 && Math.abs(h / ch - 1) < 0.3 && (!upright || rise > 0.7 * h);
        }
        if (!fits) k = upright ? 1 + (((Math.round((Math.atan2(nx, -nz) / Math.PI) * TURNS) % TURNS) + TURNS) % TURNS) : TURNS + 1;
      }
    }
    layout[t] = k;
    if (k) any = true; else kept[a] = kept[b] = kept[c] = 1;
  }
  if (!any) return data;

  const from: number[] = [], coords: number[] = [], seen = new Map<number, number>(), next = Uint32Array.from(idx);
  for (let t = 0; t < layout.length; t++) {
    const k = layout[t];
    if (!k) continue;
    const turn = ((k - 1) / TURNS) * Math.PI, tx = Math.cos(turn), tz = Math.sin(turn);
    for (let j = t * 3; j < t * 3 + 3; j++) {
      const i = idx[j], id = i * 32 + k;
      let m = seen.get(id);
      if (m === undefined) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        const u = k > TURNS ? x / cw : (x * tx + z * tz) / cw, v = k > TURNS ? z / ch : y / ch;
        if (!kept[i]) { kept[i] = 1; m = i; data[i * 4] = u; data[i * 4 + 1] = v; }
        else { m = n + from.length; from.push(i); coords.push(u, v, data[i * 4 + 2], data[i * 4 + 3]); }
        seen.set(id, m);
      }
      next[j] = m;
    }
  }
  if (!from.length) return data;
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const s = attr as THREE.BufferAttribute, w = s.itemSize, src = s.array as Float32Array;
    const arr = new (src.constructor as Float32ArrayConstructor)((n + from.length) * w);
    arr.set(src.subarray(0, n * w));
    from.forEach((i, q) => { for (let e = 0; e < w; e++) arr[(n + q) * w + e] = src[i * w + e]; });
    geo.setAttribute(name, new THREE.BufferAttribute(arr, w, s.normalized));
  }
  geo.setIndex(new THREE.BufferAttribute(next, 1));
  const all = new Float32Array((n + from.length) * 4);
  all.set(data); all.set(coords, n * 4);
  return all;
}
