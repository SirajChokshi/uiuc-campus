import * as THREE from 'three/webgpu';
import type { FixAt } from '../fix.ts';
import { isCollider, isNoShadow, isShadowNode } from '../shape.ts';

export const midDetail = (at: FixAt) => at.level === 1 && (at.quality === 'high' || at.quality === 'ultra');

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Std = THREE.MeshStandardMaterial;

export interface Face {
  x: number; y: number; z: number;
  lo: number; hi: number;
  nx: number; ny: number; nz: number;
  area: number;
  r: number; g: number; b: number;
}

export interface Dress {
  from: RegExp;
  pick: (f: Face) => boolean;
  lib: string | Panels;
  tone?: number;
  gain?: number;
  keep?: number;
  scale?: number | [number, number];
}

export interface Panels {
  size: [number, number];
  roughness?: number;
  joint?: number;
  upright?: number;
  vary?: number;
}

const GRID = 2;
const grids = new Map<string, { map: THREE.DataTexture; mean: number; n: number }>();

function gridOf({ joint = 0.7, upright = joint, vary = 0 }: Panels) {
  const key = `${joint}|${upright}|${vary}`, had = grids.get(key);
  if (had) return had;
  const N = 256, n = vary ? 4 : GRID, cell = N / n, data = new Uint8Array(N * N * 4);
  const cover = (i: number) => { const d = Math.abs(((i + 0.5 + cell / 2) % cell) - cell / 2); return Math.min(1, Math.max(0, 1.6 - d)); };
  let sum = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = Math.floor(y / cell) * n + Math.floor(x / cell), i = (y * N + x) * 4;
    const val = (1 - vary * (((c * 7 + 3) % 11) / 10)) * (1 - Math.max(upright * cover(x), joint * cover(y)));
    sum += val;
    data[i] = data[i + 1] = data[i + 2] = Math.round(255 * (1.055 * val ** (1 / 2.4) - 0.055)); data[i + 3] = 255;
  }
  const map = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  map.name = 'west_panels'; map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  const made = { map, mean: sum / (N * N), n };
  grids.set(key, made);
  return made;
}

export function near(hex: number, tol = 0.06) {
  const c = new THREE.Color(hex), d = tol * Math.max(c.r, c.g, c.b, 0.02);
  return (f: Face) => Math.abs(f.r - c.r) <= d && Math.abs(f.g - c.g) <= d && Math.abs(f.b - c.b) <= d;
}

const under = (o: THREE.Object3D | null, top: THREE.Object3D, f: (n: string) => boolean) => {
  for (; o && o !== top; o = o.parent) if (f(o.name)) return true;
  return false;
};

export function meshesOf(scene: THREE.Object3D, name?: RegExp) {
  const out: THREE.Mesh<THREE.BufferGeometry, Std>[] = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh<THREE.BufferGeometry, Std>;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material) || !m.geometry?.attributes.position?.count) return;
    if ((name && !name.test(m.material.name)) || under(m, scene, isCollider) || under(m, scene, isShadowNode)) return;
    out.push(m);
  });
  return out;
}

interface Cut { pos: number[]; nor: number[]; uv: number[]; col: number[]; idx: number[] }

export function dress(scene: THREE.Object3D, list: Dress[]) {
  scene.updateMatrixWorld(true);
  const cuts: Cut[] = list.map(() => ({ pos: [], nor: [], uv: [], col: [], idx: [] }));
  const quiet = list.map(() => true);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), W = new THREE.Vector3();
  const tones = list.map((d) => (d.tone === undefined ? null : new THREE.Color(d.tone)));
  let moved = 0;
  for (const mesh of meshesOf(scene)) {
    const m = mesh.material, mine = list.map((d, i) => (d.from.test(m.name) ? i : -1)).filter((i) => i >= 0);
    if (!mine.length || !m.color) continue;
    const g = mesh.geometry, P = g.attributes.position as Attr, Nn = g.attributes.normal as Attr | undefined, K = m.vertexColors ? (g.attributes.color as Attr | undefined) : undefined, W0 = g.attributes.uv as Attr | undefined;
    const idx = g.index, n = Math.floor((idx?.count ?? P.count) / 3) * 3, at = (i: number) => (idx ? idx.getX(i) : i);
    const toN = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld), flip = mesh.matrixWorld.determinant() < 0;
    const cast = !under(mesh, scene, isNoShadow);
    const rest: number[] = [], seen = new Map<string, number>();
    for (let i = 0; i < n; i += 3) {
      const id = [at(i), at(i + 1), at(i + 2)], v = [A, B, C];
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(P, id[j]).applyMatrix4(mesh.matrixWorld);
      N.subVectors(C, B).cross(W.subVectors(A, B));
      const area = N.length() / 2;
      if (area > 0) N.multiplyScalar((flip ? -0.5 : 0.5) / area);
      const f: Face = { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3, z: (A.z + B.z + C.z) / 3, lo: Math.min(A.y, B.y, C.y), hi: Math.max(A.y, B.y, C.y), nx: N.x, ny: N.y, nz: N.z, area,
        r: m.color.r * (K ? K.getX(id[0]) : 1), g: m.color.g * (K ? K.getY(id[0]) : 1), b: m.color.b * (K ? K.getZ(id[0]) : 1) };
      const k = area > 0 ? mine.find((q) => list[q].pick(f)) : undefined;
      if (k === undefined) { rest.push(id[0], id[1], id[2]); continue; }
      moved++;
      if (cast) quiet[k] = false;
      const d = list[k], o = cuts[k], tone = tones[k];
      const drawn = typeof d.lib === 'string' ? null : d.lib, tile = drawn && gridOf(drawn), gain = (d.gain ?? 1) / (tile ? tile.mean : 1);
      const [su, sv] = drawn ? [drawn.size[0] * tile!.n, drawn.size[1] * tile!.n] : typeof d.scale === 'object' ? d.scale : [d.scale ?? 1, d.scale ?? 1];
      const level = Math.abs(N.y) > 0.95;
      if (level) { U.set(1, 0, 0); V.set(0, 0, -1); } else { U.set(N.z, 0, -N.x).normalize(); V.crossVectors(N, U); }
      const own = d.keep && W0 ? d.keep : 0;
      const plane = own ? 'o' : level ? 'l' : `${Math.round(N.x * 50)},${Math.round(N.y * 50)},${Math.round(N.z * 50)}`;
      for (const j of flip ? [0, 2, 1] : [0, 1, 2]) {
        const p = v[j], q = id[j], key = `${k}|${q}|${plane}`;
        let s = seen.get(key);
        if (s === undefined) {
          seen.set(key, (s = o.pos.length / 3));
          o.pos.push(p.x, p.y, p.z);
          if (Nn) W.fromBufferAttribute(Nn, q).applyMatrix3(toN).normalize(); else W.copy(N);
          o.nor.push(W.x, W.y, W.z);
          if (own) o.uv.push((W0!.getX(q) * own) / su, (W0!.getY(q) * own) / sv); else o.uv.push(U.dot(p) / su, -V.dot(p) / sv);
          if (tone) o.col.push(tone.r * gain, tone.g * gain, tone.b * gain);
          else o.col.push(m.color.r * (K ? K.getX(q) : 1) * gain, m.color.g * (K ? K.getY(q) : 1) * gain, m.color.b * (K ? K.getZ(q) : 1) * gain);
        }
        o.idx.push(s);
      }
    }
    if (rest.length === n) continue;
    if (!rest.length && !mesh.children.length) { mesh.removeFromParent(); continue; }
    const left = new THREE.BufferGeometry();
    if (rest.length) {
      for (const [name, a] of Object.entries(g.attributes)) left.setAttribute(name, a);
      left.setIndex(rest);
    }
    mesh.geometry = left;
  }
  const look = (d: Dress) => (typeof d.lib === 'string' ? null : gridOf(d.lib).map.uuid + (d.lib.roughness ?? 0.6));
  list.forEach((d, i) => {
    const l = look(d), j = l ? list.findIndex((e) => look(e) === l) : i;
    if (j === i || !cuts[i].pos.length) return;
    const o = cuts[i], to = cuts[j], off = to.pos.length / 3;
    for (const k of ['pos', 'nor', 'uv', 'col'] as const) for (const x of o[k]) to[k].push(x);
    for (const x of o.idx) to.idx.push(x + off);
    quiet[j] &&= quiet[i];
    cuts[i] = { pos: [], nor: [], uv: [], col: [], idx: [] };
  });
  list.forEach((d, i) => {
    const o = cuts[i];
    if (!o.pos.length) return;
    const top = [0.001, 0.001, 0.001];
    for (let j = 0; j < o.col.length; j++) top[j % 3] = Math.max(top[j % 3], Math.min(0.9, o.col[j]));
    const base = new THREE.Color().setHex(new THREE.Color(top[0], top[1], top[2]).getHex()), peak = [base.r || 1, base.g || 1, base.b || 1];
    let varied = false;
    for (let j = 0; j < o.col.length; j++) { o.col[j] = Math.min(1, o.col[j] / peak[j % 3]); if (o.col[j] < 0.97) varied = true; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
    if (typeof d.lib !== 'string') {
      g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
      g.setIndex(o.idx);
      const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: `west_panels${i}`, color: base, map: gridOf(d.lib).map, vertexColors: true, roughness: d.lib.roughness ?? 0.6 }));
      mesh.name = `${quiet[i] ? 'noshadow_' : ''}west_panels`;
      scene.add(mesh);
      return;
    }
    if (varied) g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
    g.setIndex(o.idx);
    const m = new THREE.MeshStandardMaterial({ name: `lib_${d.lib}__west${i}`, color: base, vertexColors: varied, roughness: 0.8 });
    m.userData.lib = d.lib;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = `${quiet[i] ? 'noshadow_' : ''}west_${d.lib}`;
    scene.add(mesh);
  });
  return moved;
}

export interface Seams {
  from: RegExp;
  pick: (f: Face) => boolean;
  pitch: number;
  phase?: [number, number];
  width: number;
  shade: number;
}

export function seams(scene: THREE.Object3D, s: Seams) {
  scene.updateMatrixWorld(true);
  let added = 0;
  for (const mesh of meshesOf(scene, s.from)) {
    const m = mesh.material, g = mesh.geometry, P = g.attributes.position as Attr, Nn = g.attributes.normal as Attr | undefined, K = g.attributes.color as Attr | undefined;
    if (!K || !m.vertexColors || !m.color || mesh.matrixWorld.determinant() < 0) continue;
    const idx = g.index, n = Math.floor((idx?.count ?? P.count) / 3) * 3, at = (i: number) => (idx ? idx.getX(i) : i);
    const back = mesh.matrixWorld.clone().invert(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], N = new THREE.Vector3(), W = new THREE.Vector3();
    const pos: number[] = [], nor: number[] = [], col: number[] = [], tri: number[] = [];
    for (let i = 0; i < n; i += 3) {
      const id = [at(i), at(i + 1), at(i + 2)], [A, B, C] = v;
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(P, id[j]).applyMatrix4(mesh.matrixWorld);
      N.subVectors(C, B).cross(W.subVectors(A, B));
      const area = N.length() / 2;
      if (area <= 0) continue;
      N.multiplyScalar(0.5 / area);
      if (Math.abs(N.y) < 0.95) continue;
      const f: Face = { x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3, z: (A.z + B.z + C.z) / 3, lo: Math.min(A.y, B.y, C.y), hi: Math.max(A.y, B.y, C.y), nx: N.x, ny: N.y, nz: N.z, area,
        r: m.color.r * K.getX(id[0]), g: m.color.g * K.getY(id[0]), b: m.color.b * K.getZ(id[0]) };
      if (!s.pick(f)) continue;
      for (const axis of [0, 2]) {
        const other = 2 - axis, ph = s.phase?.[axis / 2] ?? 0, c = v.map((p) => p.getComponent(axis));
        for (let k = Math.ceil((Math.min(...c) - ph) / s.pitch); ph + k * s.pitch < Math.max(...c); k++) {
          const line = ph + k * s.pitch, ends: number[] = [];
          for (let j = 0; j < 3; j++) {
            const a = c[j], b = c[(j + 1) % 3];
            if ((a <= line) === (b <= line)) continue;
            const t = (line - a) / (b - a), p = v[j].getComponent(other);
            ends.push(p + (v[(j + 1) % 3].getComponent(other) - p) * t);
          }
          if (ends.length !== 2 || Math.abs(ends[0] - ends[1]) < 0.01) continue;
          const base = P.count + pos.length / 3;
          for (const [e, d] of [[ends[0], -1], [ends[0], 1], [ends[1], 1], [ends[1], -1]]) {
            W.setComponent(axis, line + (d * s.width) / 2).setComponent(other, e);
            W.y = A.y - (N.x * (W.x - A.x) + N.z * (W.z - A.z)) / N.y + N.y * 0.012;
            W.applyMatrix4(back);
            pos.push(W.x, W.y, W.z);
            if (Nn) nor.push(Nn.getX(id[0]), Nn.getY(id[0]), Nn.getZ(id[0]));
            col.push(K.getX(id[0]) * s.shade, K.getY(id[0]) * s.shade, K.getZ(id[0]) * s.shade);
          }
          const up = (axis === 0) === (ends[1] > ends[0]);
          tri.push(...(up !== (N.y > 0) ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((q) => base + q));
          added++;
        }
      }
    }
    if (!tri.length) continue;
    const out = new THREE.BufferGeometry();
    const grow = (a: Attr, size: number, more: number[]) => {
      const o = new Float32Array(P.count * size + more.length);
      for (let i = 0; i < P.count; i++) for (let k = 0; k < size; k++) o[i * size + k] = a.getComponent(i, k);
      o.set(more, P.count * size);
      return new THREE.BufferAttribute(o, size);
    };
    out.setAttribute('position', grow(P, 3, pos));
    if (Nn) out.setAttribute('normal', grow(Nn, 3, nor));
    out.setAttribute('color', grow(K, 3, col));
    for (const [name, a] of Object.entries(g.attributes) as [string, Attr][]) if (!out.attributes[name]) out.setAttribute(name, grow(a, a.itemSize, new Array((pos.length / 3) * a.itemSize).fill(0)));
    out.setIndex(new THREE.BufferAttribute(Uint32Array.from({ length: n + tri.length }, (_, i) => (i < n ? at(i) : tri[i - n])), 1));
    mesh.geometry = out;
  }
  return added;
}

export function shade(scene: THREE.Object3D, from: RegExp, by: (f: Face) => number | undefined) {
  scene.updateMatrixWorld(true);
  let changed = 0;
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], N = new THREE.Vector3(), W = new THREE.Vector3();
  for (const mesh of meshesOf(scene, from)) {
    const m = mesh.material, g = mesh.geometry, P = g.attributes.position as Attr, K = g.attributes.color as Attr | undefined;
    if (!K || !m.vertexColors || !m.color) continue;
    const idx = g.index, n = Math.floor((idx?.count ?? P.count) / 3) * 3, at = (i: number) => (idx ? idx.getX(i) : i);
    const flip = mesh.matrixWorld.determinant() < 0, hits: [number, number][] = [];
    for (let i = 0; i < n; i += 3) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(P, at(i + j)).applyMatrix4(mesh.matrixWorld);
      const [A, B, C] = v, q = at(i);
      N.subVectors(C, B).cross(W.subVectors(A, B));
      const area = N.length() / 2;
      if (area <= 0) continue;
      N.multiplyScalar((flip ? -0.5 : 0.5) / area);
      const k = by({ x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3, z: (A.z + B.z + C.z) / 3, lo: Math.min(A.y, B.y, C.y), hi: Math.max(A.y, B.y, C.y), nx: N.x, ny: N.y, nz: N.z, area,
        r: m.color.r * K.getX(q), g: m.color.g * K.getY(q), b: m.color.b * K.getZ(q) });
      if (k !== undefined && k !== 1) hits.push([i, k]);
    }
    if (!hits.length) continue;
    changed += hits.length;
    const extra = hits.map(([i]) => [at(i), at(i + 1), at(i + 2)]).flat(), total = P.count + extra.length, out = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes) as [string, Attr][]) {
      const s = a.itemSize, o = new Float32Array(total * s);
      for (let i = 0; i < total; i++) {
        const src = i < P.count ? i : extra[i - P.count], k = name === 'color' && i >= P.count ? hits[Math.floor((i - P.count) / 3)][1] : 1;
        for (let c = 0; c < s; c++) o[i * s + c] = k !== 1 && c < 3 ? Math.min(1, a.getComponent(src, c) * k) : a.getComponent(src, c);
      }
      out.setAttribute(name, new THREE.BufferAttribute(o, s));
    }
    const index = Uint32Array.from({ length: n }, (_, i) => at(i));
    hits.forEach(([i], h) => { for (let j = 0; j < 3; j++) index[i + j] = P.count + h * 3 + j; });
    out.setIndex(new THREE.BufferAttribute(index, 1));
    mesh.geometry = out;
  }
  return changed;
}
