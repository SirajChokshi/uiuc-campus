import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Assets } from '../../core/assets.ts';
import { mapsFor } from '../../core/hifi.ts';
import { DECALS, scatterDecals, type DecalSizes } from './decals.ts';
import type { Model } from './model.ts';

type N = any;
const T = TSL as N;
const RANGE = 110;

function pixels(t: THREE.Texture, n: number) {
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(t.image as CanvasImageSource, 0, 0, n, n);
  return g.getImageData(0, 0, n, n).data;
}

export class DecalView {
  private mesh: THREE.Mesh;
  private last = { x: 1e9, z: 1e9 };
  private M: Model; private sizes: DecalSizes; private range: number;

  private constructor(M: Model, sizes: DecalSizes, mat: THREE.Material, range: number) {
    this.M = M; this.sizes = sizes; this.range = range;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.name = 'world.decals'; this.mesh.receiveShadow = true; this.mesh.renderOrder = -1; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false;
  }

  static async create(M: Model, assets: Assets, scene: THREE.Scene, scale: number) {
    const all = [...assets.entries.values()].filter((e) => e.category === 'materials');
    const n = scale < 1 ? 256 : 512, px = n * n * 4, count = DECALS.length;
    const A = new Uint8Array(px * count), B = new Uint8Array(px * count);
    const params = DECALS.map(() => new THREE.Vector4(0.9, 0, 0, 0));
    const sizes = await Promise.all(DECALS.map(async (key, i): Promise<[number, number] | null> => {
      const e = all.find((q) => q.extra?.material_key === key || q.id === `mat_${key}` || q.id === key);
      if (!e) return null;
      const maps = mapsFor(e, n, (m) => m.basecolor) ?? e.maps ?? {};
      if (!maps.basecolor) return null;
      const [a, nm] = await Promise.all([assets.texture(maps.basecolor), maps.normal ? assets.texture(maps.normal) : null]);
      if (!a) return null;
      const col = pixels(a, n), avg = new THREE.Color((e.extra?.avg_color as string) ?? '#333333').convertLinearToSRGB(), fill = [avg.r * 255, avg.g * 255, avg.b * 255];
      for (let p = 0; p < px; p += 4) { for (let c = 0; c < 3; c++) A[i * px + p + c] = col[p + 3] > 8 ? col[p + c] : fill[c]; A[i * px + p + 3] = col[p + 3]; }
      const nrm = nm ? pixels(nm, n) : null;
      for (let p = 0; p < px; p += 4) { B[i * px + p] = nrm ? nrm[p] : 128; B[i * px + p + 1] = nrm ? 255 - nrm[p + 1] : 128; B[i * px + p + 2] = nrm ? nrm[p + 2] : 255; B[i * px + p + 3] = 255; }
      params[i].set(Number(e.extra?.avg_roughness ?? 0.85), Number(e.extra?.avg_metalness ?? 0), 0, 0);
      const s = e.scale?.tile_size_m ?? [2, 2];
      return [s[0], s[1]];
    }));
    if (!sizes.some(Boolean)) return null;
    const arr = (d: Uint8Array, srgb: boolean) => {
      const t = new THREE.DataArrayTexture(d, n, n, count);
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    const layer = T.floor(T.attribute('wcol', 'vec4').a.mul(255 / 8).add(0.5)), depth = T.int(T.floor(T.varying(layer).add(0.5)));
    const par = T.varying(T.uniformArray(params, 'vec4').element(T.int(layer)));
    const a = T.texture(arr(A, true), T.uv()).depth(depth), b = T.texture(arr(B, false), T.uv()).depth(depth);
    const mv = T.modelViewMatrix.mul(T.vec4(T.positionLocal, 1)).xyz, d = T.length(mv);
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
    m.name = 'world.decals';
    m.colorNode = a.rgb; m.roughnessNode = par.x; m.metalnessNode = par.y; m.normalNode = T.normalMap(b.rgb);
    const range = RANGE * scale;
    m.opacityNode = a.a.mul(T.oneMinus(T.smoothstep(range * 0.55, range - 22, T.length(T.positionView))));
    const pull = T.min(T.float(5.5).mul(d.mul(0.0006).add(0.004)), d.mul(0.2));
    m.vertexNode = T.cameraProjectionMatrix.mul(T.vec4(mv.mul(T.float(1).sub(pull.div(T.max(d, 0.01)))), 1));
    const v = new DecalView(M, sizes, m, range);
    scene.add(v.mesh);
    return v;
  }

  update(x: number, z: number) {
    if (Math.hypot(x - this.last.x, z - this.last.z) < 20) return;
    this.last = { x, z };
    const d = scatterDecals(this.M, this.sizes, x, z, this.range + 20);
    this.mesh.visible = !!d;
    if (!d) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
    g.setAttribute('wcol', new THREE.BufferAttribute(d.col, 4, true));
    g.setIndex(new THREE.BufferAttribute(d.idx, 1));
    g.computeBoundingSphere();
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
  }
}
