
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GAIN, lit } from '../hero-light.ts';

type N = any;
const T: N = TSL;

export const isFlame = (name: string) => /^emissive_(fires?|flames?)([^a-z]|$)/i.test(name);

export const FLAME_A = 'flamea', FLAME_B = 'flameb';
export const PERIOD = 60;
export const flameTime = (t: number) => ((t % PERIOD) + PERIOD) % PERIOD;
const wave = (hz: number) => (Math.round(hz * PERIOD) * 2 * Math.PI) / PERIOD;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

function pieces(g: THREE.BufferGeometry, U?: Attr): number[][] {
  const P = g.attributes.position as Attr, n = P.count, ix = g.index, count = ix ? ix.count : n, at = (i: number) => (ix ? ix.getX(i) : i);
  const up = new Int32Array(n).map((_, i) => i);
  const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a: number, b: number) => { up[root(a)] = root(b); };
  if (!g.boundingSphere) g.computeBoundingSphere();
  const q = 1e5 / Math.max(g.boundingSphere!.radius, 1e-9), seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    let key = `${Math.round(P.getX(i) * q)},${Math.round(P.getY(i) * q)},${Math.round(P.getZ(i) * q)}`;
    if (U) key += `,${Math.round(U.getX(i) * 8192)},${Math.round(U.getY(i) * 8192)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i); else join(i, j);
  }
  for (let i = 0; i + 2 < count; i += 3) { join(at(i + 1), at(i)); join(at(i + 2), at(i)); }
  const out = new Map<number, number[]>();
  for (let i = 0; i + 2 < count; i += 3) {
    const r = root(at(i)), l = out.get(r);
    if (l) l.push(at(i), at(i + 1), at(i + 2)); else out.set(r, [at(i), at(i + 1), at(i + 2)]);
  }
  return [...out.values()];
}

function bounds(P: Attr, vs: number[]) {
  const b = new THREE.Box3(), p = new THREE.Vector3();
  for (const v of vs) b.expandByPoint(p.fromBufferAttribute(P, v));
  return b;
}

export function shapeFlames(g: THREE.BufferGeometry, scale = 1, drawn = 1) {
  const P = g.attributes.position as Attr, A = new Float32Array(P.count * 4), B = new Float32Array(P.count * 4);
  pieces(g).forEach((vs, k) => {
    const b = bounds(P, vs), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).multiplyScalar(scale);
    const tall = Math.max(s.y, 1e-4), wide = Math.max(s.x, s.z);
    const candle = tall <= 0.15, bulb = !candle && wide < tall * 0.6;
    const sway = candle ? 1 : bulb ? 0.08 : 0.15, stretch = candle ? 1 : bulb ? 0.1 : 0.6, depth = bulb ? 0.35 : 1;
    const phase = (k * 2.39996) % (2 * Math.PI), k2 = drawn / scale;
    for (const v of vs) {
      A.set([(P.getX(v) - c.x) * drawn, (P.getY(v) - b.min.y) * drawn, (P.getZ(v) - c.z) * drawn, tall * k2], v * 4);
      B.set([sway, stretch, phase, depth], v * 4);
    }
  });
  return { A, B };
}

export function cardFlames(g: THREE.BufferGeometry, U: Attr) {
  const P = g.attributes.position as Attr, A = new Float32Array(P.count * 4), B = new Float32Array(P.count * 4);
  for (let i = 0; i < P.count; i++) A.set([U.getX(i), U.getY(i), 0, 0], i * 4);
  const p = [0, 1, 2].map(() => new THREE.Vector3()), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (const [k, vs] of pieces(g, U).entries()) {
    const b = bounds(P, vs), tall = b.max.y - b.min.y;
    let best = -1, area = 0;
    for (let i = 0; i < vs.length; i += 3) {
      for (let j = 0; j < 3; j++) p[j].fromBufferAttribute(P, vs[i + j]);
      const a = nrm.crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0])).length();
      if (a > area) { area = a; best = i; }
    }
    if (best < 0) continue;
    const [i0, i1, i2] = [vs[best], vs[best + 1], vs[best + 2]];
    [i0, i1, i2].forEach((v, j) => p[j].fromBufferAttribute(P, v));
    e1.subVectors(p[1], p[0]); e2.subVectors(p[2], p[0]); nrm.crossVectors(e1, e2).normalize();
    if (Math.abs(nrm.y) > 0.8 || tall <= 0) continue;
    const across = new THREE.Vector3(nrm.z, 0, -nrm.x).normalize();
    const x1 = e1.dot(across), y1 = e1.y, x2 = e2.dot(across), y2 = e2.y, det = x1 * y2 - x2 * y1;
    if (Math.abs(det) < 1e-12) continue;
    const u0 = U.getX(i0), v0 = U.getY(i0), du1 = U.getX(i1) - u0, dv1 = U.getY(i1) - v0, du2 = U.getX(i2) - u0, dv2 = U.getY(i2) - v0;
    const ux = (du1 * y2 - du2 * y1) / det, vx = (dv1 * y2 - dv2 * y1) / det, uy = (du2 * x1 - du1 * x2) / det, vy = (dv2 * x1 - dv1 * x2) / det;
    const o = p[0].clone(), q = new THREE.Vector3();
    const local = (v: number) => { q.fromBufferAttribute(P, v).sub(o); return [q.dot(across), q.y]; };
    let lo = Infinity, hi = -Infinity, fits = true;
    for (const v of vs) {
      const [x, y] = local(v);
      lo = Math.min(lo, x); hi = Math.max(hi, x);
      if (Math.abs(u0 + ux * x + uy * y - U.getX(v)) > 0.01 || Math.abs(v0 + vx * x + vy * y - U.getY(v)) > 0.01) { fits = false; break; }
    }
    if (!fits || hi - lo <= 0) continue;
    const y0 = b.min.y - o.y, w = hi - lo, shape = Math.min(16, Math.max(1, Math.round((2 * w) / tall))), ou = u0 + ux * lo + uy * y0, ov = v0 + vx * lo + vy * y0;
    for (const v of vs) {
      const [x, y] = local(v);
      A.set([ou, ov, ux * w, vx * w], v * 4);
      B.set([uy * tall, vy * tall, 4 * (k % 16) + 1 + (x - lo) / w, 4 * shape + 1 + (y - y0) / tall], v * 4);
    }
  }
  return { A, B };
}


let clock: { time: number } = { time: 0 };
const time: N = T.uniform(0).setGroup(T.renderGroup);
time.onRenderUpdate(() => flameTime(clock.time));

const osc = (x: N, hz: number) => T.sin(time.mul(wave(hz)).add(x));
const waver = (ph: N) => osc(ph, 1.3).mul(0.45).add(osc(ph.mul(1.7), 3.1).mul(0.35)).add(osc(ph.mul(2.9), 6.7).mul(0.2));
const copy = () => T.float(T.instanceIndex).mul(1.7);

let plain: { pos: N; glow: N } | null = null;
function plainGraph() {
  if (plain) return plain;
  const a = T.attribute(FLAME_A, 'vec4'), b = T.attribute(FLAME_B, 'vec4');
  const h = a.y.div(a.w).clamp(0, 1), ph = b.z.add(copy());
  const f = waver(ph), g = waver(ph.add(2.3)), lean = h.mul(h).mul(a.w).mul(b.x).mul(0.28);
  const grow = f.mul(b.y).mul(0.3);
  const pos = T.positionLocal.add(T.vec3(g.mul(lean).sub(a.x.mul(grow).mul(0.4)), a.y.mul(grow), osc(ph, 2.3).mul(lean).mul(0.7).sub(a.z.mul(grow).mul(0.4))));
  const gain = T.varying(T.mix(1, f.mul(0.5).add(0.5).mul(0.8).add(0.3), b.w), 'flameGain');
  return (plain = { pos, glow: T.vec3(T.materialEmissive).mul(gain) });
}

let cards: { glow: N; color: N } | null = null;
function cardGraph() {
  if (cards) return cards;
  const a = T.attribute(FLAME_A, 'vec4'), b = T.attribute(FLAME_B, 'vec4');
  const id = T.floor(b.zw.div(4)), at = b.zw.sub(id.mul(4)).sub(1).max(0);
  const v = T.varying(T.vec4(at, id.y.mul(0.5).max(0.5), id.x.mul(2.4).add(copy())), 'flameAt');
  const s = v.x, h = v.y, ph = v.w, x = s.mul(v.z).mul(5);
  const lift = osc(x.add(ph), 1.9).mul(0.6).add(osc(x.mul(2.3).sub(ph), 3.3).mul(0.4));
  const h2 = h.mul(lift.mul(0.28).add(1.12));
  const s2 = s.add(osc(h.mul(-7).add(x).add(ph), 2.6).mul(h).mul(0.07).div(v.z));
  const uv = a.xy.add(a.zw.mul(s2.clamp(0.002, 0.998))).add(b.xy.mul(h2.clamp(0.004, 0.996)));
  const live = T.step(1e-5, T.length(b.xy));
  const top = T.mix(1, T.smoothstep(0.8, 1, h2).oneMinus(), live);
  const rise = osc(h.mul(-11).add(x.mul(1.3)).add(ph), 2.2).mul(0.5).add(0.5);
  const gain = waver(ph).mul(0.18).add(0.95).mul(rise.mul(0.5).add(0.7));
  const glow = T.vec3(T.replaceDefaultUV(uv, T.materialEmissive)).mul(gain).mul(top);
  const base = T.vec4(T.replaceDefaultUV(uv, T.materialColor));
  return (cards = { glow, color: T.vec4(base.rgb, base.a.mul(top)) });
}

function own(src: THREE.BufferGeometry, { A, B }: { A: Float32Array; B: Float32Array }) {
  const g = new THREE.BufferGeometry();
  g.name = src.name; g.setIndex(src.index); g.groups = src.groups.slice(); g.userData = { ...src.userData };
  g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
  g.setAttribute(FLAME_A, new THREE.BufferAttribute(A, 4));
  g.setAttribute(FLAME_B, new THREE.BufferAttribute(B, 4));
  return g;
}

export function lightFlames(meshes: THREE.Mesh[], made: { dispose(): void }[], now?: { time: number }): number {
  if (now) clock = now;
  const copies = new Map<THREE.Material, THREE.MeshStandardNodeMaterial>(), shapes = new Map<string, THREE.BufferGeometry>();
  let n = 0;
  for (const m of meshes) {
    const mat = m.material as THREE.MeshStandardMaterial, src = m.geometry;
    if (!mat?.isMeshStandardMaterial || !isFlame(mat.name) || !src.attributes.position || (m as THREE.SkinnedMesh).isSkinnedMesh) continue;
    const tex = mat.emissiveMap, U = tex && (src.attributes[tex.channel ? `uv${tex.channel}` : 'uv'] as Attr | undefined);
    if (tex && !U) continue;
    const key = `${src.uuid}|${tex ? tex.channel : 'p'}`;
    let g = shapes.get(key);
    if (!g) {
      const im = m as THREE.InstancedMesh, outer = m.matrixWorld.getMaxScaleOnAxis() || 1;
      const inner = im.isInstancedMesh && im.count ? new THREE.Matrix4().fromArray(im.instanceMatrix.array).getMaxScaleOnAxis() || 1 : 1;
      shapes.set(key, (g = own(src, U ? cardFlames(src, U) : shapeFlames(src, outer * inner, inner))));
      made.push(g);
    }
    let out = copies.get(mat);
    if (!out) {
      out = mat as unknown as THREE.MeshStandardNodeMaterial;
      if (!out.isNodeMaterial) { out = lit(mat, { fill: 1 / GAIN, shade: false, vertex: false }); made.push(out); }
      if (tex) {
        const G = cardGraph();
        out.emissiveNode = G.glow;
        if (mat.map?.channel === tex.channel) out.colorNode = G.color;
      } else {
        const G = plainGraph();
        out.positionNode = G.pos; out.emissiveNode = G.glow;
      }
      out.userData.flame = true; out.needsUpdate = true;
      copies.set(mat, out);
    }
    m.geometry = g; m.material = out; n++;
  }
  return n;
}
