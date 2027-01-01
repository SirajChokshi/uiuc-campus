import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';

const KEYS = ['', 'grass', 'concrete', 'pavers', 'asphalt', 'gravel', 'wood'];
const TURF = 1;
const NAMES: [RegExp, string][] = [
  [/grass|lawn|turf|meadow/i, 'grass'], [/deck|boardwalk/i, 'wood'], [/gravel/i, 'gravel'], [/asphalt|tarmac/i, 'asphalt'],
  [/paver|cobble|flagstone/i, 'pavers'], [/pav(e|ing)|concrete|sidewalk|walkway/i, 'concrete'],
];
const NOT = /roof|glass|ceiling/i;
export function footingOf(name: string) {
  if (NOT.test(name)) return '';
  for (const [re, key] of NAMES) if (re.test(name)) return key;
  return '';
}

const LOW = -0.3, HIGH = 1.8;
const REACH = 0.5;
const TEXEL = 0.25, RES = 16, TILE = TEXEL * RES;
const SLICE = 2;
const tileKey = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;

interface Tile { kind: Uint8Array; y: Float32Array }

export class Footing {
  private tiles = new Map<number, Tile>();
  get empty() { return !this.tiles.size; }

  fill(kind: number, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    const bx = b.x - a.x, bz = b.z - a.z, cx = c.x - a.x, cz = c.z - a.z, det = bx * cz - cx * bz;
    if (Math.abs(det) < 1e-9) return;
    const i0 = Math.ceil(Math.min(a.x, b.x, c.x) / TEXEL - 0.5), i1 = Math.floor(Math.max(a.x, b.x, c.x) / TEXEL - 0.5);
    const j0 = Math.ceil(Math.min(a.z, b.z, c.z) / TEXEL - 0.5), j1 = Math.floor(Math.max(a.z, b.z, c.z) / TEXEL - 0.5);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = (i + 0.5) * TEXEL - a.x, v = (j + 0.5) * TEXEL - a.z;
      const s = (u * cz - cx * v) / det, t = (bx * v - u * bz) / det;
      if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
      const ti = Math.floor(i / RES), tj = Math.floor(j / RES), k = tileKey(ti, tj);
      let tile = this.tiles.get(k);
      if (!tile) this.tiles.set(k, (tile = { kind: new Uint8Array(RES * RES), y: new Float32Array(RES * RES) }));
      const o = (j - tj * RES) * RES + i - ti * RES, y = a.y + s * (b.y - a.y) + t * (c.y - a.y);
      if (!tile.kind[o] || y > tile.y[o]) { tile.kind[o] = kind; tile.y[o] = y; }
    }
  }

  at(x: number, y: number, z: number) {
    const ti = Math.floor(x / TILE), tj = Math.floor(z / TILE), tile = this.tiles.get(tileKey(ti, tj));
    if (!tile) return '';
    const o = (Math.floor(z / TEXEL) - tj * RES) * RES + Math.floor(x / TEXEL) - ti * RES, k = tile.kind[o];
    return k > TURF && Math.abs(y - tile.y[o]) < REACH ? KEYS[k] : '';
  }
}

type Ground = (x: number, z: number) => number;

export function* readFooting(out: THREE.Object3D, ground: Ground, into: Footing) {
  out.updateWorldMatrix(true, true);
  const list: [THREE.Mesh, number][] = [];
  out.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material | undefined;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !mat || Array.isArray(mat) || mat.transparent || mat.alphaTest > 0) return;
    const kind = KEYS.indexOf(footingOf(mat.name || m.name));
    if (kind > 0 && m.geometry.attributes.position) list.push([m, kind]);
  });
  const heights = new Map<number, number>();
  const under = (x: number, z: number) => {
    const i = Math.round(x), j = Math.round(z), k = tileKey(i, j);
    let y = heights.get(k);
    if (y === undefined) heights.set(k, (y = ground(i, j)));
    return y;
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), box = new THREE.Box3();
  let read = 0;
  for (const [m, kind] of list) {
    const g = m.geometry, p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count, M = m.matrixWorld.clone();
    if (!g.boundingBox) g.computeBoundingBox();
    box.copy(g.boundingBox!).applyMatrix4(M);
    let top = under((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2);
    for (const [x, z] of [[box.min.x, box.min.z], [box.max.x, box.min.z], [box.min.x, box.max.z], [box.max.x, box.max.z]]) top = Math.max(top, under(x, z));
    top += HIGH + 2;
    for (let t = 0; t + 2 < n; t += 3) {
      if (++read % 1000 === 0) yield;
      a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(M);
      if (a.y > top) continue;
      b.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(M);
      c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(M);
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, wx = c.x - a.x, wy = c.y - a.y, wz = c.z - a.z;
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (ny * ny < 1e-10 || ny * ny < 0.72 * (nx * nx + ny * ny + nz * nz)) continue;
      const up = (a.y + b.y + c.y) / 3 - under((a.x + b.x + c.x) / 3, (a.z + b.z + c.z) / 3);
      if (up > LOW && up < HIGH) into.fill(kind, a, b, c);
    }
  }
}

const detail = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((c) => { const g = (c as THREE.Mesh).geometry; if (g?.attributes.position) n += (g.index ?? g.attributes.position).count; });
  return n;
};

export type FootingAt = (x: number, y: number, z: number, was: string | undefined) => string | undefined;

export function readHomeFooting(ctx: Pick<Ctx, 'geo' | 'services' | 'config'>, homes: readonly { group: THREE.Object3D }[]): FootingAt {
  const ground: Ground = (x, z) => {
    const t = ctx.geo.height(x, z), g = ctx.services.world?.groundY(x, z, t);
    return g !== undefined && Number.isFinite(g) && Math.abs(g - t) < 1.5 ? g : t;
  };
  const known: { footing: Footing; detail: number }[] = [], jobs: Generator<void>[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = () => {
    timer = undefined;
    const until = ctx.config.capture ? Infinity : performance.now() + SLICE;
    while (jobs.length) {
      let done = true;
      try { done = !!jobs[0].next().done; } catch (e) { console.warn('[homes] footing', e); }
      if (done) { jobs.shift(); continue; }
      if (performance.now() > until) { timer = setTimeout(work, 16); return; }
    }
  };
  function* learn(home: (typeof known)[number], out: THREE.Object3D) {
    const d = detail(out);
    if (d <= home.detail) return;
    const f = new Footing();
    yield* readFooting(out, ground, f);
    if (!f.empty) { home.footing = f; home.detail = d; }
  }
  for (const { group } of homes) {
    const home = { footing: new Footing(), detail: 0 };
    known.push(home);
    const take = (level: THREE.Object3D) => {
      const out = level.getObjectByName('exterior');
      if (!out) return;
      jobs.push(learn(home, out));
      if (ctx.config.capture) work(); else timer ??= setTimeout(work, 0);
    };
    group.children.forEach(take);
    group.addEventListener('childadded', ({ child }) => take(child));
  }
  return (x, y, z, was) => {
    if (was !== 'grass') return was;
    for (const h of known) { const k = h.footing.at(x, y, z); if (k) return k; }
    return was;
  };
}
