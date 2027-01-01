
import type { InterleavedBufferAttribute } from 'three';
import { STRIDE } from '../compiled.ts';
import { RIG, vehicleGeometry } from '../mesh.ts';
import type { Model, Part } from '../model.ts';

const POSE = 18;
const NEAR = 0.1;

type Vert = number[];
const bufferOf = (p: Part) => {
  const d = (p.geo.attributes.position as InterleavedBufferAttribute | undefined)?.data;
  return d && d.stride === STRIDE && d.array instanceof Float32Array ? d.array : null;
};

function clip(q: Vert[], axis: number, at: number, sign: number): Vert[] {
  const out: Vert[] = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length], da = (a[axis] - at) * sign, db = (b[axis] - at) * sign;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db), m = a.map((x, k) => x + (b[k] - x) * t);
      m[axis] = at;
      for (let k = 15; k < STRIDE; k++) m[k] = a[k];
      out.push(m);
    }
  }
  return out;
}

export function openDoorway<T extends Part[]>(parts: T): T {
  let front = Infinity;
  const each = (f: (b: Float32Array, o: number) => void) => {
    for (const p of parts) { const b = bufferOf(p); if (b) for (let o = 0; o < b.length; o += STRIDE) if (b[o + POSE] === RIG.door && b[o] > 0.5) f(b, o); }
  };
  each((b, o) => { front = Math.min(front, b[o + 2]); });
  if (!Number.isFinite(front)) return parts;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z1 = -Infinity;
  each((b, o) => {
    if (b[o + 2] > front + 1.6) return;
    x0 = Math.min(x0, b[o]); x1 = Math.max(x1, b[o]); y0 = Math.min(y0, b[o + 1]); y1 = Math.max(y1, b[o + 1]); z1 = Math.max(z1, b[o + 2]);
  });
  const z0 = front, mid = (z0 + z1) / 2, waist = (y0 + y1) / 2;
  if (z1 - z0 < 0.5 || y1 - y0 < 1.5) return parts;
  const edges: [number, number, number][] = [[2, z0, 1], [2, z1, -1], [1, y0, 1], [1, y1, -1]];

  for (const p of parts) {
    const b = bufferOf(p), I = p.geo.index?.array;
    if (!b || !I || p.glass) continue;
    const seals = (t: number) => {
      const a = I[t] * STRIDE, c = I[t + 1] * STRIDE, d = I[t + 2] * STRIDE;
      if (b[a + POSE] !== RIG.fixed) return false;
      const lo = Math.min(b[a], b[c], b[d]), hi = Math.max(b[a], b[c], b[d]);
      if (hi - lo > 0.03 || lo < x0 - NEAR || hi > x1 + NEAR) return false;
      const za = Math.min(b[a + 2], b[c + 2], b[d + 2]), zb = Math.max(b[a + 2], b[c + 2], b[d + 2]);
      const ya = Math.min(b[a + 1], b[c + 1], b[d + 1]), yb = Math.max(b[a + 1], b[c + 1], b[d + 1]);
      return za < mid && zb > mid && ya < waist && yb > waist && yb - ya > 0.8;
    };
    let any = false;
    for (let t = 0; t + 2 < I.length && !any; t += 3) any = seals(t);
    if (!any) continue;
    const idx: number[] = [], more: number[] = [], base = b.length / STRIDE;
    for (let t = 0; t + 2 < I.length; t += 3) {
      if (!seals(t)) { idx.push(I[t], I[t + 1], I[t + 2]); continue; }
      let rest: Vert[] = [0, 1, 2].map((k) => Array.from(b.subarray(I[t + k] * STRIDE, (I[t + k] + 1) * STRIDE)));
      for (const [axis, at, sign] of edges) {
        const kept = clip(rest, axis, at, -sign);
        if (kept.length >= 3) {
          const first = base + more.length / STRIDE;
          for (const v of kept) more.push(...v);
          for (let k = 1; k + 1 < kept.length; k++) idx.push(first, first + k, first + k + 1);
        }
        rest = clip(rest, axis, at, sign);
        if (rest.length < 3) break;
      }
    }
    const buf = new Float32Array(b.length + more.length);
    buf.set(b); buf.set(more, b.length);
    const geo = vehicleGeometry(buf, buf.length / STRIDE > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx));
    geo.userData = { ...p.geo.userData };
    p.geo.dispose();
    p.geo = geo;
  }
  return parts;
}

export function openBus(m: Model) {
  if (!m.doorTime || m.trailer) return;
  openDoorway(m.lods[0]);
  const st = m.stream;
  if (st) { const load = st.load; st.load = () => load().then((parts) => (parts ? openDoorway(parts) : parts)); }
}
