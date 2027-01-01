import * as THREE from 'three';



export function rimShare(size: unknown): number {
  if (typeof size !== 'string') return 0;
  const metric = /(\d{3})\/(\d{2})\s*Z?R\s*(\d{2}(?:\.\d)?)/i.exec(size);
  if (metric) { const rim = +metric[3] * 12.7; return rim / (rim + (+metric[1] * +metric[2]) / 100); }
  const inch = /(\d{2}(?:\.\d)?)\s*x\s*[\d.]+\s*Z?R\s*(\d{2}(?:\.\d)?)/i.exec(size);
  return inch ? +inch[2] / +inch[1] : 0;
}

export const CODE = { unit: 0.001, rim: 1, tyre: 2, rimRebuilt: 10, mixed: 30, mixedRebuilt: 100, edges: 25, steps: 10 } as const;
export const EDGE = { lo: 0.45, hi: 0.85 } as const;
export const SPOKE = { lo: 0.15, hi: 0.6 } as const;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const edgeStep = (e: number) => Math.round(clamp01((e - EDGE.lo) / (EDGE.hi - EDGE.lo)) * CODE.edges);
const spokeStep = (s: number) => Math.round(clamp01((s - SPOKE.lo) / (SPOKE.hi - SPOKE.lo)) * (CODE.steps - 1));

export type WheelPart = { kind: 'rim' | 'tyre' | 'mixed'; edge: number;   spoke?: number };

export function wheelCode(w: WheelPart): number {
  switch (w.kind) {
    case 'tyre': return CODE.tyre * CODE.unit;
    case 'rim': return (w.spoke === undefined ? CODE.rim : CODE.rimRebuilt + spokeStep(w.spoke)) * CODE.unit;
    case 'mixed': return (w.spoke === undefined ? CODE.mixed + edgeStep(w.edge) : CODE.mixedRebuilt + edgeStep(w.edge) * CODE.steps + spokeStep(w.spoke)) * CODE.unit;
    default: { const never: never = w.kind; return never; }
  }
}

export function wheelPartOf(code: number): WheelPart | null {
  const k = Math.round(code / CODE.unit), edge = (e: number) => EDGE.lo + (e / CODE.edges) * (EDGE.hi - EDGE.lo), spoke = (s: number) => SPOKE.lo + (s / (CODE.steps - 1)) * (SPOKE.hi - SPOKE.lo);
  if (k === CODE.rim) return { kind: 'rim', edge: 1 };
  if (k === CODE.tyre) return { kind: 'tyre', edge: 0 };
  if (k >= CODE.mixedRebuilt) return { kind: 'mixed', edge: edge(Math.floor((k - CODE.mixedRebuilt) / CODE.steps)), spoke: spoke((k - CODE.mixedRebuilt) % CODE.steps) };
  if (k >= CODE.mixed) return { kind: 'mixed', edge: edge(k - CODE.mixed) };
  if (k >= CODE.rimRebuilt) return { kind: 'rim', edge: 1, spoke: spoke(k - CODE.rimRebuilt) };
  return null;
}

export interface Texels { raw: ArrayLike<number>; side: number }
type Read = (t: THREE.Texture | null) => Texels | null;

const RINGS = 50, SPOKES = 24;
const v3 = new THREE.Vector3();

export function edgeOf(bright: ArrayLike<number>, metal: ArrayLike<number>, smooth: ArrayLike<number>, mapped = false, least: number = EDGE.lo): number {
  const mean = (a: ArrayLike<number>) => { let s = 0; for (let k = 45; k < 49; k++) s += a[k]; return s / 4; };
  const b0 = mean(bright), m0 = mean(metal), s0 = mean(smooth);
  const rim = (k: number) => metal[k] > m0 + 0.25 || smooth[k] > s0 + 0.2 || (!mapped && bright[k] > b0 + 0.12);
  for (let k = Math.round(EDGE.hi * RINGS); k >= Math.round(least * RINGS); k--) if (rim(k) && rim(k - 1)) return (k + 1) / RINGS;
  return 0;
}

const nearest = (y: number, z: number, dy: number, dz: number) => { const t = clamp01(-(y * dy + z * dz) / (dy * dy + dz * dz || 1)); return Math.hypot(y + dy * t, z + dz * t); };

interface Piece { mesh: THREE.Mesh; src: THREE.MeshStandardMaterial; lo: number; hi: number; at: Float64Array }

export function wheelParts(scene: THREE.Object3D, size: unknown, middle: boolean, read: Read, lin: ArrayLike<number>): Map<THREE.Mesh, WheelPart> {
  const out = new Map<THREE.Mesh, WheelPart>(), nominal = rimShare(size);
  scene.traverse((hub) => {
    if (!hub.name.startsWith('wheel_') || hub.parent?.name.startsWith('wheel_')) return;
    const c = hub.getWorldPosition(new THREE.Vector3()), R = c.y, side = Math.sign(c.x) || 1;
    if (R < 0.15) return;
    const pieces: Piece[] = [];
    const bright: number[][] = Array.from({ length: RINGS }, () => []), metal = new Float64Array(RINGS), smooth = new Float64Array(RINGS), weight = new Float64Array(RINGS);
    const cells = new Float64Array(RINGS * SPOKES).fill(-Infinity), cell = new Float64Array(RINGS * SPOKES * 3);
    hub.traverse((o) => {
      const mesh = o as THREE.Mesh, src = mesh.material as THREE.MeshStandardMaterial;
      if (!mesh.isMesh || Array.isArray(src) || src.name.startsWith('paint') || src.name.startsWith('emissive_') || (src.transparent && !src.map)) return;
      const P = mesh.geometry.attributes.position;
      if (!P) return;
      const at = new Float64Array(P.count * 3);
      let lo = Infinity, hi = 0;
      for (let i = 0; i < P.count; i++) {
        v3.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld);
        const y = v3.y - c.y, z = v3.z - c.z, r = Math.hypot(y, z) / R;
        at[i * 3] = (v3.x - c.x) * side; at[i * 3 + 1] = y; at[i * 3 + 2] = z;
        lo = Math.min(lo, r); hi = Math.max(hi, r);
      }
      pieces.push({ mesh, src, lo, hi, at });
    });
    if (!pieces.length || Math.max(...pieces.map((p) => p.hi)) < 0.9) return;
    const inner = pieces.filter((p) => p.hi <= EDGE.hi && p.hi >= EDGE.lo), mapped = pieces.some((p) => p.src.roughnessMap);
    const split = inner.length ? Math.max(...inner.map((p) => p.hi)) : 0;
    const kindOf = (p: Piece, edge: number): WheelPart['kind'] => (p.hi <= edge + 0.01 ? 'rim' : p.lo >= edge - 0.05 ? 'tyre' : 'mixed');
    if (split && mapped && (!middle || pieces.every((p) => kindOf(p, split) !== 'mixed'))) {
      for (const p of pieces) out.set(p.mesh, { kind: kindOf(p, split), edge: split });
      return;
    }
    if (pieces.some((p) => p.src.map && !read(p.src.map))) return;
    for (const piece of pieces) {
      const { mesh, src, at } = piece;
      const P = mesh.geometry.attributes.position, U = mesh.geometry.attributes.uv, I = mesh.geometry.index, C = src.vertexColors ? mesh.geometry.attributes.color : undefined;
      const fac = [src.color.r, src.color.g, src.color.b], col = U ? read(src.map) : null, orm = U ? read(src.roughnessMap) : null, n = I ? I.count : P.count;
      const texel = (t: Texels, u: number, v: number) => (Math.min(t.side - 1, Math.floor((v - Math.floor(v)) * t.side)) * t.side + Math.min(t.side - 1, Math.floor((u - Math.floor(u)) * t.side))) * 4;
      for (let t = 0; t + 2 < n; t += 3) {
        const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, d = I ? I.getX(t + 2) : t + 2;
        const ay = at[a * 3 + 1], az = at[a * 3 + 2], by = at[b * 3 + 1] - ay, bz = at[b * 3 + 2] - az, dy = at[d * 3 + 1] - ay, dz = at[d * 3 + 2] - az;
        const det = by * dz - bz * dy;
        if (Math.abs(det) < 1e-10) continue;
        const y0 = Math.min(ay, ay + by, ay + dy), y1 = Math.max(ay, ay + by, ay + dy), z0 = Math.min(az, az + bz, az + dz), z1 = Math.max(az, az + bz, az + dz);
        const c1 = (-ay * dz + az * dy) / det, c2 = (-by * az + bz * ay) / det;
        if (c1 >= 0 && c2 >= 0 && c1 + c2 <= 1) piece.lo = 0;
        else piece.lo = Math.min(piece.lo, nearest(ay, az, by, bz) / R, nearest(ay, az, dy, dz) / R, nearest(ay + by, az + bz, dy - by, dz - bz) / R);
        const r0 = Math.hypot(Math.max(0, y0, -y1), Math.max(0, z0, -z1)) / R, r1 = Math.hypot(Math.max(-y0, y1), Math.max(-z0, z1)) / R;
        for (let k = Math.max(0, Math.floor(r0 * RINGS)); k <= Math.min(RINGS - 1, Math.ceil(r1 * RINGS)); k++) for (let s = 0; s < SPOKES; s++) {
          const r = ((k + 0.5) / RINGS) * R, ang = ((s + 0.5) / SPOKES) * Math.PI * 2, y = Math.cos(ang) * r - ay, z = Math.sin(ang) * r - az;
          const w1 = (y * dz - z * dy) / det, w2 = (by * z - bz * y) / det, w0 = 1 - w1 - w2;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const q = k * SPOKES + s, x = at[a * 3] * w0 + at[b * 3] * w1 + at[d * 3] * w2;
          if (x <= cells[q]) continue;
          cells[q] = x;
          const u = U ? U.getX(a) * w0 + U.getX(b) * w1 + U.getX(d) * w2 : 0, v = U ? U.getY(a) * w0 + U.getY(b) * w1 + U.getY(d) * w2 : 0;
          const ci = col ? texel(col, u, v) : 0, oi = orm ? texel(orm, u, v) : 0;
          let l = 0;
          for (let j = 0; j < 3; j++) {
            const vc = C ? C.getComponent(a, j) * w0 + C.getComponent(b, j) * w1 + C.getComponent(d, j) * w2 : 1;
            l += fac[j] * vc * (col ? lin[col.raw[ci + j]] : 1) * (j === 0 ? 0.2126 : j === 1 ? 0.7152 : 0.0722);
          }
          cell[q * 3] = Math.sqrt(l);
          cell[q * 3 + 1] = src.metalness * (orm ? orm.raw[oi + 2] / 255 : 1);
          cell[q * 3 + 2] = 1 - src.roughness * (orm ? orm.raw[oi + 1] / 255 : 1);
        }
      }
    }
    for (let q = 0; q < cells.length; q++) {
      if (cells[q] === -Infinity) continue;
      const k = Math.floor(q / SPOKES);
      bright[k].push(cell[q * 3]); metal[k] += cell[q * 3 + 1]; smooth[k] += cell[q * 3 + 2]; weight[k]++;
    }
    const top = bright.map((b, k) => { b.sort((x, y) => x - y); metal[k] /= weight[k] || 1; smooth[k] /= weight[k] || 1; return b[Math.floor(b.length * 0.7)] ?? 0; });
    const least = Math.max(EDGE.lo, nominal - 0.04), edge = split || (!middle && mapped && edgeOf(top, metal, smooth, true, least)) || edgeOf(top, metal, smooth, false, least) || (nominal ? Math.min(EDGE.hi, nominal + 0.02) : 0);
    if (!edge) return;
    const last = Math.round(edge * RINGS), inside: number[] = [];
    let m = 0, w = 0;
    for (let k = 0; k < last; k++) { inside.push(...bright[k]); m += metal[k] * weight[k]; w += weight[k]; }
    inside.sort((x, y) => x - y);
    const spoke = inside[Math.floor(inside.length * 0.8)] ?? 0;
    const rebuilt = !mapped || (middle && !split && m / (w || 1) < 0.3);
    for (const p of pieces) {
      const kind = kindOf(p, edge);
      out.set(p.mesh, { kind, edge, ...(rebuilt && kind !== 'tyre' ? { spoke: Math.max(0.15, spoke * 0.8) } : {}) });
    }
  });
  return out;
}
