import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { levelWithin } from '../../core/hifi.ts';
import type { Held } from './anims.ts';
import { homeItems } from './climb/home/items.ts';
import type { Piece } from './authored.ts';
import { flatten } from './climb/film/flat.ts';
import { fing, hand, sx, type Rig } from './rig.ts';

const triple = (v: unknown) => (Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) ? (v as number[]) : undefined);

export function readHeld(m: { held?: unknown; hand?: unknown; held_offset?: unknown; held_rotation?: unknown }): Held | undefined {
  if (typeof m.held !== 'string' || !m.held) return undefined;
  return { item: m.held, side: /^l/i.test(String(m.hand ?? '')) ? 0 : 1, offset: triple(m.held_offset), rotation: triple(m.held_rotation) };
}

export function gripFrame(rig: Rig, s: number) {
  const p = rig.rest[hand(s)].clone().lerp(rig.rest[fing(s)], 0.85);
  p.x -= sx(s) * 0.03;
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)).setPosition(p);
}
const adjust = (offset?: number[], rotation?: number[]) => {
  const r = (rotation ?? [0, 0, 0]).map(THREE.MathUtils.degToRad);
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0], r[1], r[2])).setPosition(...((offset ?? [0, 0, 0]) as [number, number, number]));
};

interface Item { id?: string; parts: Piece[]; fit?: THREE.Matrix4 }

function part(roughness: number, ...shapes: [THREE.BufferGeometry, number][]): Piece[] {
  const g = mergeGeometries(shapes.map(([s, hex]) => {
    const c = new THREE.Color(hex), col = new Float32Array(s.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
    s.setAttribute('color', new THREE.BufferAttribute(col, 3)); s.deleteAttribute('uv');
    return s;
  }));
  return [{ geometry: g, material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness }) }];
}
const BUILTIN: Record<string, () => Piece[]> = {
  ...homeItems(part),
  phone: () => part(0.35, [new THREE.BoxGeometry(0.01, 0.072, 0.144).translate(0, 0.01, -0.015), 0x18181a], [new THREE.BoxGeometry(0.002, 0.062, 0.13).translate(-0.006, 0.01, -0.015), 0x9fb8d8]),
  snack: () => part(0.6, [new THREE.BoxGeometry(0.025, 0.12, 0.045).translate(0, 0.05, -0.01), 0xc08a4e], [new THREE.BoxGeometry(0.029, 0.06, 0.049).translate(0, 0.02, -0.01), 0x3d6fa8]),
  cup: () => part(0.7, [new THREE.CylinderGeometry(0.042, 0.031, 0.13, 12), 0xe6e1d6], [new THREE.CylinderGeometry(0.04, 0.036, 0.045, 12), 0x8a5a3a], [new THREE.CylinderGeometry(0.045, 0.045, 0.014, 12).translate(0, 0.07, 0), 0x2a2a2c]),
};

function bind(src: THREE.BufferGeometry, to: THREE.Matrix4, bone: number) {
  const P = src.attributes.position, N = src.attributes.normal, n = P.count, nm = new THREE.Matrix3().getNormalMatrix(to), v = new THREE.Vector3();
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), bones = new Float32Array(n * 4).fill(bone), w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(to).toArray(pos, i * 3);
    if (N) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0);
    v.toArray(nrm, i * 3); w[i * 4] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('aBones', new THREE.BufferAttribute(bones, 4)); g.setAttribute('aWeights', new THREE.BufferAttribute(w, 4));
  for (const k of ['uv', 'color']) if (src.attributes[k]) g.setAttribute(k, src.attributes[k]);
  const idx = src.index ? Array.from(src.index.array as ArrayLike<number>) : Array.from({ length: n }, (_, i) => i);
  if (to.determinant() < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.8);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, 0, -0.3), new THREE.Vector3(0.4, 1.8, 0.3));
  g.userData.shared = true;
  return g;
}

export class HandItems {
  private authored = new Map<string, Item>();
  private made = new Map<string, { key: string; pieces: Piece[] } | null>();
  private builtin = new Map<string, Item>();
  private entries = new Map<string, Item>();

  async init(assets: Assets, wanted: Iterable<string>) {
    const kinds = new Set(wanted), list: [string, AssetEntry, Record<string, unknown>][] = [];
    for (const e of assets.entries?.values() ?? []) {
      const spec = e.extra?.held_item;
      if (!spec || !/\.(glb|gltf)$/i.test(e.path ?? '')) continue;
      const o = (typeof spec === 'string' ? { kind: spec } : spec) as Record<string, unknown>, kind = typeof o.kind === 'string' ? o.kind : e.id;
      list.push([kind, e, o]);
    }
    for (const k of kinds) { const e = assets.get?.(k); if (e && !list.some((l) => l[1] === e) && /\.(glb|gltf)$/i.test(e.path ?? '')) list.push([k, e, {}]); }
    await Promise.all(list.filter(([k, e]) => kinds.has(k) || kinds.has(e.id)).map(async ([kind, e, o]) => {
      const levels = e.lods?.filter((l) => l.path).map((l) => l.level).sort((a, b) => a - b) ?? [0];
      const g = await assets.gltf(e.id, levelWithin(e, 4000, levels[Math.min(1, levels.length - 1)] ?? 0));
      if (!g) return;
      g.scene.updateMatrixWorld(true);
      const parts: Piece[] = [];
      g.scene.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        parts.push({ geometry: m.geometry.clone().applyMatrix4(m.matrixWorld), material: m.material as THREE.MeshStandardMaterial });
      });
      if (!parts.length) return;
      const grip = g.scene.getObjectByName('grip'), fit = adjust(triple(o.offset), triple(o.rotation_deg));
      if (grip) fit.multiply(grip.matrixWorld.clone().invert());
      const item = { id: e.id, parts, fit };
      if (!this.authored.has(kind) || e.id < this.authored.get(kind)!.id!) this.authored.set(kind, item);
      this.entries.set(e.id, item);
    }));
  }

  get(h: Held, rig: Rig) {
    const key = `${h.item}|${h.side}|${h.offset ?? ''}|${h.rotation ?? ''}${h.flat ? '|flat' : ''}`;
    let out = this.made.get(key);
    if (out !== undefined) return out;
    let item = this.entries.get(h.item) ?? this.authored.get(h.item) ?? this.builtin.get(h.item);
    if (!item && Object.hasOwn(BUILTIN, h.item)) this.builtin.set(h.item, (item = { parts: BUILTIN[h.item]() }));
    out = null;
    if (item) {
      const to = h.flat ? flatten(item, h.flat(rig)) : gripFrame(rig, h.side);
      if (!h.flat) {
        if (!h.side) to.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
        to.multiply(adjust(h.offset, h.rotation));
        if (item.fit) to.multiply(item.fit);
      }
      out = { key, pieces: item.parts.map((p) => ({ geometry: bind(p.geometry, to, hand(h.side)), material: p.material })) };
    }
    this.made.set(key, out);
    return out;
  }
}
