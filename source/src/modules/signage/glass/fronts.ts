import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Frontage } from '../layout.ts';

type N = any;
const T: N = TSL;

export interface GlazedFront {
  id: string; building: string; slot: number;
  x: number; z: number; nx: number; nz: number; yaw: number; width: number;
  y: number;
}

export interface PaneBox { a0: number; a1: number; y0: number; y1: number; d: number }

export interface FrontGlass {
  front: GlazedFront;
  panes: PaneBox[];
  geometry: THREE.BufferGeometry;
  closed: THREE.BufferGeometry;
  kept: THREE.BufferGeometry | null;
  source: THREE.BufferGeometry;
  at: number[];
}

export interface ShopGlassHost {
  fronts: GlazedFront[];
  glass(of: GlazedFront[]): FrontGlass[];
  drawn(source: THREE.BufferGeometry): boolean;
  material: THREE.Material;
  veil(): Veil;
  cover(): Veil;
  lit(f: GlazedFront): boolean;
}

let host: ShopGlassHost | null = null;
export const shopGlassHost = () => host;

const NAMES = ['position', 'normal', 'uv', 'cell', 'room', 'glow', 'color'];
const SIZES = [3, 3, 2, 4, 4, 3, 3], STRIDE = 22, UV = 6, ROOM = 12, GLOW = 16;

function geometryOf(v: number[], dark = false) {
  const g = new THREE.BufferGeometry(), n = v.length / STRIDE;
  let o = 0;
  NAMES.forEach((name, k) => {
    const s = SIZES[k], a = new Float32Array(n * s);
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) a[i * s + c] = dark && o + c === GLOW ? 0 : v[i * STRIDE + o + c];
    g.setAttribute(name, new THREE.BufferAttribute(a, s));
    o += s;
  });
  g.computeBoundingSphere();
  return g;
}

export const blankGlass = () => geometryOf(new Array<number>(STRIDE * 3).fill(0));

export function covered(v: number): [number, number] | null {
  const n = Math.round(v), kind = Math.floor(n / 1000), edge = (n % 1000) / 50 - 10;
  return kind === 1 ? [-Infinity, edge] : kind >= 2 ? [edge, Infinity] : null;
}

function clip(t: number[][], lo: number, hi: number, out: number[]) {
  let poly = t;
  for (const [at, sg] of [[lo, 1], [hi, -1]]) {
    if (!Number.isFinite(at)) continue;
    const next: number[][] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], dp = (p[UV + 1] - at) * sg, dq = (q[UV + 1] - at) * sg;
      if (dp >= 0) next.push(p);
      if ((dp >= 0) !== (dq >= 0)) { const k = dp / (dp - dq); next.push(p.map((x, j) => x + (q[j] - x) * k)); }
    });
    poly = next;
  }
  for (let i = 1; i + 1 < poly.length; i++) out.push(...poly[0], ...poly[i], ...poly[i + 1]);
}

export function glassOf(of: GlazedFront[], meshes: Iterable<THREE.BufferGeometry>): FrontGlass[] {
  const by = new Map(of.map((f) => [f.slot, { f, v: [] as number[], kept: [] as number[], panes: [] as PaneBox[], at: [] as number[], source: null as THREE.BufferGeometry | null }]));
  for (const g of meshes) {
    const A = NAMES.map((n) => g.attributes[n]);
    if (A.some((a, k) => !a || a.itemSize !== SIZES[k]) || !g.index) continue;
    const arr = A.map((a) => a.array), [P, Nn, U, , R, G] = arr, I = g.index.array;
    const vert = (q: number) => { const o: number[] = []; for (let k = 0; k < 7; k++) for (let c = 0; c < SIZES[k]; c++) o.push(arr[k][q * SIZES[k] + c]); return o; };
    for (let i = 0; i + 2 < I.length; i += 3) {
      const v = I[i];
      if (v === I[i + 1] || R[v * 4 + 1] <= 0.01) continue;
      const o = by.get(Math.round(G[v * 3 + 2]));
      if (!o || (o.source && o.source !== g)) continue;
      const { f } = o;
      if (Nn[v * 3] * f.nx + Nn[v * 3 + 2] * f.nz < 0.9) continue;
      const e: PaneBox = { a0: Infinity, a1: -Infinity, y0: Infinity, y1: -Infinity, d: 0 };
      let u0 = Infinity, u1 = -Infinity;
      for (let j = 0; j < 3; j++) {
        const q = I[i + j], dx = P[q * 3] - f.x, y = P[q * 3 + 1], dz = P[q * 3 + 2] - f.z, a = dx * f.nz - dz * f.nx;
        e.a0 = Math.min(e.a0, a); e.a1 = Math.max(e.a1, a); e.y0 = Math.min(e.y0, y); e.y1 = Math.max(e.y1, y); e.d = dx * f.nx + dz * f.nz;
        u0 = Math.min(u0, U[q * 2 + 1]); u1 = Math.max(u1, U[q * 2 + 1]);
      }
      const t = [vert(v), vert(I[i + 1]), vert(I[i + 2])], c = covered(t[0][ROOM]);
      if (c && u1 > u0) {
        if (c[0] <= u0 && c[1] >= u1) continue;
        const per = (e.y1 - e.y0) / (u1 - u0), y0 = e.y0;
        if (c[1] > u0 && c[0] < u1) {
          clip(t, c[0], c[1], o.kept);
          if (c[0] === -Infinity) e.y0 = y0 + (c[1] - u0) * per; else e.y1 = y0 + (c[0] - u0) * per;
        }
      }
      o.source = g; o.at.push(i); o.panes.push(e);
      for (const q of t) o.v.push(...q);
    }
  }
  return [...by.values()].filter((o) => o.source).map((o) => ({ front: o.f, panes: o.panes, geometry: geometryOf(o.v, true), closed: geometryOf(o.v), kept: o.kept.length ? geometryOf(o.kept) : null, source: o.source!, at: o.at }));
}

export function hideGlass(list: FrontGlass[]) {
  const undo: (() => void)[] = [];
  for (const { source, at } of list) {
    const ix = source.index!, I = ix.array as Uint16Array | Uint32Array;
    const saved = (source.userData.saved ??= I.slice()) as typeof I;
    const was = at.map((i) => [I[i], I[i + 1], I[i + 2]]);
    const range = (source.userData.ranges as { start: number; count: number }[] | undefined)?.find((r) => at[0] >= r.start && at[0] < r.start + r.count);
    const put = (on: boolean) => {
      const off = on && range && I[at[0]] !== was[0][0];
      at.forEach((i, k) => { for (let j = 0; j < 3; j++) { saved[i + j] = was[k][on ? j : 0]; if (!off) I[i + j] = saved[i + j]; } });
      ix.needsUpdate = true;
    };
    put(false); undo.push(() => put(true));
  }
  return () => undo.forEach((u) => u());
}

function hidden(): N {
  const rm: N = T.attribute('room', 'vec4'), n = T.floor(rm.x.add(0.5)), kind = T.floor(n.add(0.5).div(1000)), off = T.uv().y.sub(n.sub(kind.mul(1000)).div(50).sub(10));
  return T.float(T.select(kind.greaterThan(1.5), T.step(0, off), T.select(kind.greaterThan(0.5), T.step(off, 0), T.float(0))));
}

function layered(window: THREE.NodeMaterial, out: N) {
  const m = window.clone();
  Object.assign(m, { transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.maskNode = hidden().lessThan(0.5);
  m.outputNode = out;
  return m;
}

export type Veil = THREE.NodeMaterial & { layer: THREE.Vector2 };

export function veilOf(window: THREE.NodeMaterial, night: N = T.float(0)): Veil {
  const rm: N = T.attribute('room', 'vec4'), cell: N = T.attribute('cell', 'vec4'), g: N = T.attribute('glow', 'vec3');
  const layer: N = T.materialReference('layer', 'vec2');
  const size = T.max(cell.zw.sub(cell.xy), T.vec2(0.05)), q = T.uv().sub(cell.xy).div(size).clamp(0, 1), bars = T.max(T.floor(rm.y.add(0.5)), 1);
  const lx = q.x.mul(bars), fx = lx.sub(T.min(T.floor(lx), bars.sub(1)));
  const gap = T.min(T.min(fx, fx.oneMinus()).mul(size.x.div(bars)), T.min(q.y, q.y.oneMinus()).mul(size.y)).mul(1.6);
  const clear = T.smoothstep(0.025, T.max(T.fwidth(T.uv().x), T.fwidth(T.uv().y)).mul(1.6).add(0.03), gap);

  const dyed = T.step(255, g.y), older = T.step(0.001, rm.x).mul(T.step(rm.x, 999)), grazing = T.saturate(T.dot(T.normalView, T.positionViewDirection)).oneMinus();
  const fres = T.mix(T.float(0.0825).mul(rm.w).mul(dyed.mul(0.4).add(1)), 1, grazing.pow(4).mul(1.3).min(1));
  const through = clear.mul(fres.oneMinus()).mul(T.mix(0.95, 0.6, dyed));
  const rgb = T.output.rgb, held = rgb.div(T.luminance(rgb).div(T.mix(0.12, 0.08, older)).add(1));
  const open = T.vec4(T.mix(held, rgb, grazing.pow(3)), through.oneMinus()), shut = T.vec4(rgb, 1).mul(T.saturate(layer.y).oneMinus());
  const m = layered(window, T.mix(open, shut, layer.x)) as THREE.MeshStandardNodeMaterial;

  const e = m.emissiveNode as N;
  if (e) {
    const calm = T.mix(e, T.vec3(T.luminance(e)), 0.6).mul(0.35);
    const day = T.mix(e, T.mix(calm, e, grazing.pow(3)), older), dusk = e.mul(T.min(1, T.float(0.02).div(T.max(T.luminance(e), 0.001))));
    m.emissiveNode = T.mix(T.mix(day, dusk, night), e, layer.x);
  }
  return Object.assign(m, { layer: new THREE.Vector2(0, 0) });
}

export function coverOf(veil: Veil): Veil {
  return Object.assign(veil.clone(), { layer: new THREE.Vector2(1, 0) });
}

export function lendShopGlass(fronts: Frontage[], live: Iterable<{ meshes: THREE.Mesh[] }>, window: THREE.NodeMaterial, lit: (f: Frontage) => boolean, night?: N) {
  const mine = fronts.filter((f) => f.building && (f.mode === 'full' || f.mode === 'office') && f.style.scene !== 'garage' && !f.truck);
  const windows = () => [...live].flatMap((l) => l.meshes.filter((m) => m.name === 'signage-windows').map((m) => m.geometry));
  let veil: Veil | undefined;
  const over = () => (veil ??= veilOf(window, night));
  host = {
    fronts: mine.map((f) => ({ id: f.id, building: f.building!.id, slot: f.index + 1, x: f.ox + (f.tx * f.width) / 2, z: f.oz + (f.tz * f.width) / 2, nx: f.nx, nz: f.nz, yaw: f.yaw, width: f.width, y: f.y })),
    glass: (of) => glassOf(of, windows().filter((g) => !g.boundingBox || of.some((f) => {
      const b = g.boundingBox!, r = f.width;
      return f.x > b.min.x - r && f.x < b.max.x + r && f.z > b.min.z - r && f.z < b.max.z + r;
    }))),
    material: window,
    drawn: (source) => { for (const l of live) for (const m of l.meshes) if (m.geometry === source) return true; return false; },
    veil: over,
    cover: () => coverOf(over()),
    lit: (f) => lit(fronts[f.slot - 1]),
  };
}
