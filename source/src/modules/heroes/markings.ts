import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const read = (a: THREE.BufferAttribute, i: number, out: Float32Array, o: number, n: number) => { for (let c = 0; c < n; c++) out[o + c] = a.getComponent(i, c); };

const NAMED = /(?:^|[^a-z])(?:(?:field|pitch|turf|court|track|lot|road|ground)[_-]?(?:mark(?:s|ings?)|lines|paint)|ground[_-]?decals?)/i;

export function isMarkings(name: string, extras?: Record<string, unknown>) {
  return typeof extras?.markings === 'boolean' ? extras.markings : NAMED.test(name);
}

export function layMarkings(m: THREE.Material) {
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -8;
}

const THIN = 0.5;
const LONG = 6;
const PIECE = 8;

export interface Stroke { cx: number; y: number; cz: number; ux: number; uz: number; hl: number; hw: number; tri: number }

class Flat {
  readonly n: number; readonly I: ArrayLike<number>;
  readonly X: Float64Array; readonly Z: Float64Array; readonly Y: Float64Array;
  readonly weld: Int32Array;
  constructor(g: THREE.BufferGeometry) {
    const P = g.attributes.position, C = g.attributes.color;
    this.I = g.index?.array ?? Uint32Array.from({ length: P.count }, (_, i) => i);
    this.n = Math.floor(this.I.length / 3);
    this.X = new Float64Array(P.count); this.Y = new Float64Array(P.count); this.Z = new Float64Array(P.count); this.weld = new Int32Array(P.count);
    const seen = new Map<string, number>();
    for (let v = 0; v < P.count; v++) {
      this.X[v] = P.getX(v); this.Y[v] = P.getY(v); this.Z[v] = P.getZ(v);
      const key = `${Math.round(this.X[v] * 500)},${Math.round(this.Y[v] * 500)},${Math.round(this.Z[v] * 500)}${C ? `,${Math.round(C.getX(v) * 64)},${Math.round(C.getY(v) * 64)},${Math.round(C.getZ(v) * 64)}` : ''}`;
      let w = seen.get(key);
      if (w === undefined) seen.set(key, (w = seen.size));
      this.weld[v] = w;
    }
  }
  v(t: number, k: number) { return this.I[t * 3 + k]; }
  area(t: number) {
    const a = this.v(t, 0), b = this.v(t, 1), c = this.v(t, 2), { X, Z } = this;
    return ((Z[b] - Z[a]) * (X[c] - X[a]) - (X[b] - X[a]) * (Z[c] - Z[a])) / 2;
  }
  level(t: number) { const y = this.Y[this.v(t, 0)]; return Math.abs(this.Y[this.v(t, 1)] - y) < 0.005 && Math.abs(this.Y[this.v(t, 2)] - y) < 0.005; }
  box(l: number[], ux: number, uz: number) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const t of l) for (let k = 0; k < 3; k++) {
      const v = this.v(t, k), a = this.X[v] * ux + this.Z[v] * uz, b = this.Z[v] * ux - this.X[v] * uz;
      if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b;
    }
    return { a0, a1, b0, b1, size: (a1 - a0) * (b1 - b0) };
  }
  stroke(t: number, ux: number, uz: number, { a0, a1, b0, b1 }: { a0: number; a1: number; b0: number; b1: number }): Stroke {
    const a = (a0 + a1) / 2, b = (b0 + b1) / 2, ha = (a1 - a0) / 2, hb = (b1 - b0) / 2, turn = ha < hb;
    return { cx: a * ux - b * uz, y: this.Y[this.v(t, 0)], cz: a * uz + b * ux, ux: turn ? -uz : ux, uz: turn ? ux : uz, hl: Math.max(ha, hb), hw: Math.min(ha, hb), tri: t };
  }
}

export function strokesOf(g: THREE.BufferGeometry): { strokes: Stroke[]; rest: number[] } {
  const F = new Flat(g), n = F.n, up = Int32Array.from({ length: n }, (_, i) => i), first = new Map<number, number>();
  const top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const w = F.weld[F.v(t, k)], o = first.get(w);
    if (o === undefined) first.set(w, t); else up[top(t)] = top(o);
  }
  const parts = new Map<number, number[]>();
  for (let t = 0; t < n; t++) { const r = top(t), l = parts.get(r); if (l) l.push(t); else parts.set(r, [t]); }
  const strokes: Stroke[] = [], rest: number[] = [];
  const keep = (t: number) => rest.push(F.v(t, 0), F.v(t, 1), F.v(t, 2));
  for (const l of parts.values()) {
    const s = l.length >= 2 && l.length <= 64 ? whole(F, l) : null;
    if (s) { strokes.push(s); continue; }
    const taken = l.length >= 2 ? strips(F, l, strokes) : new Set<number>();
    for (const t of l) if (!taken.has(t)) keep(t);
  }
  return { strokes, rest };
}

function whole(F: Flat, l: number[]): Stroke | null {
  const y = F.Y[F.v(l[0], 0)];
  let area = 0, best = Infinity, s: Stroke | null = null;
  for (const t of l) {
    if (!F.level(t) || Math.abs(F.Y[F.v(t, 0)] - y) > 0.005) return null;
    area += F.area(t);
  }
  if (!(area > 0)) return null;
  for (const t of l.slice(0, 12)) for (let k = 0; k < 3; k++) {
    const i = F.v(t, k), j = F.v(t, (k + 1) % 3), len = Math.hypot(F.X[j] - F.X[i], F.Z[j] - F.Z[i]);
    if (len < 1e-4) continue;
    const ux = (F.X[j] - F.X[i]) / len, uz = (F.Z[j] - F.Z[i]) / len, b = F.box(l, ux, uz);
    if (b.size >= best * 0.999) continue;
    best = b.size; s = F.stroke(l[0], ux, uz, b);
  }
  return s && s.hw * 2 <= THIN && s.hw > 0.005 && Math.abs(area - best) < best * 0.03 ? s : null;
}

function strips(F: Flat, l: number[], out: Stroke[]): Set<number> {
  const taken = new Set<number>(), { X, Z } = F;
  const seeds: { t: number; len: number; ux: number; uz: number }[] = [];
  for (const t of l) {
    const area = F.area(t);
    if (!(area > 0) || !F.level(t)) continue;
    let len = 0, ux = 0, uz = 0;
    for (let k = 0; k < 3; k++) {
      const i = F.v(t, k), j = F.v(t, (k + 1) % 3), d = Math.hypot(X[j] - X[i], Z[j] - Z[i]);
      if (d > len) { len = d; ux = (X[j] - X[i]) / d; uz = (Z[j] - Z[i]) / d; }
    }
    if (len >= LONG && (2 * area) / len <= THIN) seeds.push({ t, len, ux, uz });
  }
  if (!seeds.length) return taken;
  seeds.sort((p, q) => q.len - p.len);
  const edges = new Map<number, number[]>(), W = F.weld.length + 1;
  const edge = (t: number, k: number) => { const a = F.weld[F.v(t, k)], b = F.weld[F.v(t, (k + 1) % 3)]; return a < b ? a * W + b : b * W + a; };
  for (const t of l) for (let k = 0; k < 3; k++) { const e = edge(t, k), o = edges.get(e); if (o) o.push(t); else edges.set(e, [t]); }
  const next = (t: number) => [0, 1, 2].flatMap((k) => edges.get(edge(t, k))!.filter((o) => o !== t));
  for (const seed of seeds) {
    if (taken.has(seed.t)) continue;
    let { ux, uz } = seed, wide = Infinity;
    const near = [seed.t, ...next(seed.t).filter((o) => { const q = F.box([o], seed.ux, seed.uz); return q.b1 - q.b0 <= THIN && q.a1 - q.a0 >= LONG; })];
    for (const t of near) for (let k = 0; k < 3; k++) {
      const i = F.v(t, k), j = F.v(t, (k + 1) % 3), d = Math.hypot(X[j] - X[i], Z[j] - Z[i]);
      if (d < LONG / 2) continue;
      const vx = (X[j] - X[i]) / d, vz = (Z[j] - Z[i]) / d;
      if (Math.abs(vx * seed.ux + vz * seed.uz) < 0.99) continue;
      const b = F.box(near, vx, vz);
      if (b.b1 - b.b0 < wide - 1e-4) { wide = b.b1 - b.b0; ux = vx; uz = vz; }
    }
    let { b0, b1 } = F.box([seed.t], ux, uz);
    const run = [seed.t], inRun = new Set(run);
    const grow = (slack: boolean) => {
      for (let q = 0; q < run.length; q++) for (const o of next(run[q])) {
        if (inRun.has(o) || taken.has(o) || !F.level(o) || !(F.area(o) > 0)) continue;
        const b = F.box([o], ux, uz), lo = Math.min(b0, b.b0), hi = Math.max(b1, b.b1);
        if (b.b0 < b0 - 0.004 || b.b1 > b1 + 0.004) {
          if (!slack || hi - lo > THIN || b.a1 - b.a0 < LONG) continue;
          b0 = lo; b1 = hi;
        }
        inRun.add(o); run.push(o);
      }
    };
    grow(true); grow(false);
    const b = F.box(run, ux, uz), len = b.a1 - b.a0, width = b.b1 - b.b0, area = run.reduce((s, t) => s + F.area(t), 0);
    if (len < LONG || width < 0.04 || width > THIN || area < b.size * 0.75) continue;
    let inner = 0;
    for (const t of run) for (let k = 0; k < 3; k++) {
      if (!edges.get(edge(t, k))!.some((o) => !inRun.has(o))) continue;
      const i = F.v(t, k), j = F.v(t, (k + 1) % 3);
      inner += Math.abs((X[j] - X[i]) * ux + (Z[j] - Z[i]) * uz);
    }
    if (inner > len * 0.6) continue;
    const joins = (end: number) => run.some((t) => next(t).some((o) => !inRun.has(o) && [0, 1, 2].some((k) => {
      const v = F.v(o, k), a = X[v] * ux + Z[v] * uz; return end > 0 ? a > b.a1 + 0.01 : a < b.a0 - 0.01;
    })));
    const s = F.stroke(seed.t, ux, uz, { ...b, a0: b.a0 - (joins(-1) ? 0.05 : 0), a1: b.a1 + (joins(1) ? 0.05 : 0) });
    for (const t of run) taken.add(t);
    out.push(s);
  }
  return taken;
}

export function strokeGeometry(g: THREE.BufferGeometry, strokes: Stroke[]): THREE.BufferGeometry {
  const P = g.attributes.position, I = g.index, count = strokes.reduce((n, s) => n + Math.ceil((s.hl * 2) / PIECE), 0), V = count * 4;
  const pos = new Float32Array(V * 3), nrm = new Float32Array(V * 3), su = new Float32Array(V * 4), sv = new Float32Array(V * 4), idx = new Uint32Array(count * 6);
  const extra = Object.entries(g.attributes).filter(([k]) => k !== 'position' && k !== 'normal' && k !== 'tangent').map(([k, a]) => { const n = k === 'color' ? 3 : a.itemSize; return { k, a: a as THREE.BufferAttribute, out: new Float32Array(V * n), n }; });
  let q = 0;
  for (const s of strokes) {
    const c = [0, 1, 2].map((k) => (I ? I.getX(s.tri * 3 + k) : s.tri * 3 + k));
    const x0 = P.getX(c[0]), z0 = P.getZ(c[0]), e1x = P.getX(c[1]) - x0, e1z = P.getZ(c[1]) - z0, e2x = P.getX(c[2]) - x0, e2z = P.getZ(c[2]) - z0, det = e1x * e2z - e1z * e2x || 1;
    const vals = extra.map(({ a, n }) => { const f = new Float32Array(n * 3); c.forEach((v, i) => read(a, v, f, i * n, n)); return f; });
    const m = Math.ceil((s.hl * 2) / PIECE), len = (s.hl * 2) / m;
    for (let i = 0; i < m; i++, q++) {
      for (let k = 0; k < 4; k++) {
        const fore = k === 1 || k === 2, a = -s.hl + (i + (fore ? 1 : 0)) * len, b = (k >= 2 ? 1 : -1) * s.hw, o = q * 4 + k;
        const x = s.cx + a * s.ux - b * s.uz, z = s.cz + a * s.uz + b * s.ux;
        pos[o * 3] = x; pos[o * 3 + 1] = s.y; pos[o * 3 + 2] = z; nrm[o * 3 + 1] = 1;
        su.set([s.ux, s.uz, a, b], o * 4); sv.set([s.hl, s.hw, fore ? (i === m - 1 ? 1 : 0) : (i === 0 ? -1 : 0), 0], o * 4);
        const dx = x - x0, dz = z - z0, w1 = (dx * e2z - dz * e2x) / det, w2 = (e1x * dz - e1z * dx) / det;
        extra.forEach(({ k: name, out, n }, e) => { const f = vals[e]; for (let j = 0; j < n; j++) out[o * n + j] = name === 'color' ? f[j] : f[j] + (f[n + j] - f[j]) * w1 + (f[2 * n + j] - f[j]) * w2; });
      }
      idx.set([0, 2, 1, 0, 3, 2].map((k) => q * 4 + k), q * 6);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('strokeU', new THREE.BufferAttribute(su, 4));
  out.setAttribute('strokeV', new THREE.BufferAttribute(sv, 4));
  for (const { k, out: o, n } of extra) out.setAttribute(k, new THREE.BufferAttribute(o, n));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  out.boundingSphere!.radius += 2;
  return out;
}

let graph: { position: N; opacity: N } | null = null;
function strokeGraph() {
  if (graph) return graph;
  const { vec2, vec3, vec4, attribute } = T;
  const U = attribute('strokeU', 'vec4'), V = attribute('strokeV', 'vec4');
  const along = vec3(U.x, 0, U.y), across = vec3(U.y.negate(), 0, U.x);
  const mvp = T.cameraProjectionMatrix.mul(T.modelViewMatrix);
  const p = T.positionGeometry, half = T.screenSize.mul(0.5);
  const c0 = mvp.mul(vec4(p, 1)), w = T.max(c0.w, 0.5), at = c0.xy.div(w);
  const step = (d: N) => { const c = mvp.mul(vec4(d, 0)); return c.xy.sub(at.mul(c.w)).div(w).mul(half); };
  const sa = step(along), sb = step(across);
  const area = T.max(T.abs(sa.x.mul(sb.y).sub(sa.y.mul(sb.x))), 1e-4);
  const fa = T.min(T.length(sb).div(area).mul(1.5), 8), fb = T.min(T.length(sa).div(area).mul(1.5), 8);
  const da = V.z.mul(fa), db = T.sign(U.w).mul(fb);
  const position = p.add(along.mul(da)).add(across.mul(db));
  const local = T.varying(vec2(U.z.add(da), U.w.add(db))), size = T.varying(V.xy);
  const dx = T.dFdx(local), dy = T.dFdy(local), f = T.max(T.sqrt(dx.mul(dx).add(dy.mul(dy))), vec2(1e-4));
  const cover = T.saturate(T.min(local.add(f.mul(0.5)), size).sub(T.max(local.sub(f.mul(0.5)), size.negate())).div(f));
  return (graph = { position, opacity: T.pow(cover.x.mul(cover.y), 0.7) });
}

export function canFilter(material: THREE.Material) {
  const m = material as THREE.MeshStandardMaterial;
  return !!m.isMeshStandardMaterial && !(m as N).isNodeMaterial && !m.transparent && !(m.alphaTest > 0) && !m.alphaHash && !m.normalMap && !m.alphaMap;
}

export function filterStrokes(g: THREE.BufferGeometry, m: THREE.Material, name: string): { rest: THREE.BufferGeometry | null; strokes: THREE.Mesh; dress(): void } | null {
  if (!canFilter(m) || g.attributes.position.count > 200000) return null;
  const { strokes, rest } = strokesOf(g);
  if (strokes.length < 4) return null;
  const look = (m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
  for (const k in m) (look as N)[k] = (m as N)[k];
  look.userData = { ...m.userData };
  const G = strokeGraph();
  look.positionNode = G.position; look.opacityNode = G.opacity;
  Object.assign(look, { transparent: true, depthWrite: false, side: THREE.FrontSide, forceSinglePass: true, blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  layMarkings(look);
  const out = new THREE.Mesh(strokeGeometry(g, strokes), look);
  out.name = name;
  let left: THREE.BufferGeometry | null = null;
  if (rest.length) {
    left = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) left.setAttribute(k, a);
    left.setIndex(rest);
  }
  const dress = () => { for (const [k, t] of Object.entries(m)) if ((t as THREE.Texture | null)?.isTexture) (look as N)[k] = t; };
  return { rest: left, strokes: out, dress };
}
