

import * as THREE from 'three/webgpu';
import { CanvasAtlas, type AtlasSlot } from '../../../core/canvas-atlas.ts';
import type { UV } from '../mesher.ts';

export interface WayFace { key: string; w: number; h: number; draw: (g: CanvasRenderingContext2D, w: number, h: number) => void; uv: UV }

const AIM = 800, NEAR = 0.8;
const MOST = 320_000;
const ENTER = 9, LEAVE = 11;
const FILL = 0.7;
const GUTTER = 4;

interface Sign { face: WayFace; w: number; h: number; quads: number[]; slot: AtlasSlot | null; want: boolean; gap: number }

export function sharpSize(area: number, aspect: number, had: number): [number, number] | null {
  const m = Math.sqrt(area), seen = m <= NEAR ? m : NEAR * (m / NEAR) ** 0.7;
  const texels = Math.min(MOST, (AIM * seen) ** 2);
  if (texels < had * 1.8) return null;
  const h = Math.max(64, Math.round(Math.sqrt(texels / aspect) / 64) * 64) - 2 * GUTTER;
  const w = Math.min(1600, Math.round(h * aspect));
  return [w, w === 1600 ? Math.round(w / aspect) : h];
}

export class NearWays {
  readonly mesh: THREE.Mesh;
  private atlas: CanvasAtlas;
  private signs: Sign[] = [];
  private base: THREE.BufferAttribute;
  private fine: THREE.BufferAttribute;
  private uv: THREE.BufferAttribute;
  private from: Float32Array;
  private tris: Uint32Array;
  private quads: { x: number; y: number; z: number; nx: number; nz: number; r: number; s: Sign }[] = [];
  private eye = new THREE.Vector3(Infinity, 0, 0);
  private at = new THREE.Vector3();
  private queue: Sign[] = [];
  private budget: number;
  private whole: boolean;

  constructor(mesh: THREE.Mesh, faces: Iterable<WayFace>, size: readonly [number, number], renderer: THREE.WebGPURenderer | null, sheet: number, material: (t: THREE.Texture) => THREE.Material, whole = false) {
    const g = mesh.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    this.base = g.index!; this.tris = Uint32Array.from(this.base.array); this.from = Float32Array.from(U.array); this.whole = whole;
    this.budget = sheet * sheet * FILL;
    const list = [...faces], by = new Map<WayFace, Sign | null>();
    for (let q = 0; q * 4 + 3 < P.count; q++) {
      const i = q * 4, cu = (U.getX(i) + U.getX(i + 2)) / 2, cv = (U.getY(i) + U.getY(i + 2)) / 2;
      const f = list.find(({ uv }) => cu > uv[0] && cu < uv[2] && cv > uv[1] && cv < uv[3]);
      if (!f) continue;
      const w = Math.hypot(P.getX(i + 1) - P.getX(i), P.getY(i + 1) - P.getY(i), P.getZ(i + 1) - P.getZ(i));
      const h = Math.hypot(P.getX(i + 3) - P.getX(i), P.getY(i + 3) - P.getY(i), P.getZ(i + 3) - P.getZ(i));
      let s = by.get(f);
      if (s === undefined) {
        const px = sharpSize(w * h, w / h, (f.uv[2] - f.uv[0]) * size[0] * (f.uv[3] - f.uv[1]) * size[1]);
        s = px ? { face: f, w: px[0], h: px[1], quads: [], slot: null, want: false, gap: Infinity } : null;
        by.set(f, s);
        if (s) this.signs.push(s);
      }
      if (!s) continue;
      s.quads.push(q);
      this.quads.push({ x: (P.getX(i) + P.getX(i + 2)) / 2, y: (P.getY(i) + P.getY(i + 2)) / 2, z: (P.getZ(i) + P.getZ(i + 2)) / 2, nx: N.getX(i), nz: N.getZ(i), r: w / 2, s });
    }
    this.atlas = new CanvasAtlas(renderer, { width: sheet, height: sheet, anisotropy: 8, gutter: GUTTER, name: 'wayfinding-near' });
    const n = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color']) n.setAttribute(k, g.attributes[k]);
    n.setAttribute('uv', (this.uv = new THREE.BufferAttribute(new Float32Array(U.count * 2), 2)));
    n.setIndex((this.fine = new THREE.BufferAttribute(new Uint32Array(this.base.count), 1)));
    n.boundingSphere = g.boundingSphere;
    this.mesh = new THREE.Mesh(n, material(this.atlas.texture));
    this.mesh.name = 'wayfinding-near'; this.mesh.matrixAutoUpdate = false; this.mesh.castShadow = false; this.mesh.visible = false;
    mesh.add(this.mesh);
    g.addEventListener('dispose', () => { n.dispose(); this.atlas.dispose(); this.queue = []; this.signs = []; });
  }

  get empty() { return !this.signs.length; }

  update(cam: THREE.Camera) {
    if (!this.signs.length) return;
    const host = this.mesh.parent!;
    host.updateWorldMatrix(true, false);
    const at = host.worldToLocal(cam.getWorldPosition(this.at)), moved = at.distanceTo(this.eye);
    if (!(moved < 0.5)) { this.eye.copy(at); this.choose(at); }
    else if (!this.queue.length) return;
    let painted = false;
    while (this.queue.length && (this.whole || !painted)) {
      const s = this.queue.shift()!;
      if (!s.want || s.slot) continue;
      const f = s.face, fresh = !this.atlas.has(f.key);
      const slot = this.atlas.acquire(f.key, s.w, s.h, (g, w, h) => { g.scale(w / f.w, h / f.h); f.draw(g, f.w, f.h); });
      if (!slot) { s.want = false; continue; }
      this.atlas.flush();
      painted ||= fresh;
      s.slot = slot;
      const [u0, v0, u1, v1] = slot.uv(0.75), [a0, b0, a1, b1] = f.uv;
      for (const q of s.quads) {
        for (let i = q * 4; i < q * 4 + 4; i++) this.uv.setXY(i, u0 + ((this.from[i * 2] - a0) / (a1 - a0)) * (u1 - u0), v0 + ((this.from[i * 2 + 1] - b0) / (b1 - b0)) * (v1 - v0));
        this.show(q, true);
      }
      this.uv.needsUpdate = true;
    }
    this.mesh.visible = this.signs.some((s) => s.slot);
  }

  private choose(at: THREE.Vector3) {
    for (const s of this.signs) s.gap = Infinity;
    for (const q of this.quads) {
      const dx = at.x - q.x, dz = at.z - q.z;
      if (dx * q.nx + dz * q.nz < -0.5) continue;
      const d = Math.max(0, Math.hypot(dx, at.y - q.y, dz) - q.r);
      if (d < q.s.gap) q.s.gap = d;
    }
    const rank = (s: Sign) => s.gap - (s.slot ? 2 : 0);
    const near = this.signs.filter((s) => s.gap < (s.slot ? LEAVE : ENTER)).sort((a, b) => rank(a) - rank(b));
    for (const s of this.signs) s.want = false;
    let left = this.budget;
    for (const s of near) { const c = s.w * s.h; if (c <= left) { left -= c; s.want = true; } }
    for (const s of this.signs) if (s.slot && !s.want) {
      for (const q of s.quads) this.show(q, false);
      this.atlas.release(s.slot); s.slot = null;
    }
    this.queue = near.filter((s) => s.want && !s.slot);
  }

  private show(q: number, fine: boolean) {
    const tri = this.tris.subarray(q * 6, q * 6 + 6), none = new Uint32Array(6).fill(tri[0]);
    (this.base.array as Uint32Array).set(fine ? none : tri, q * 6);
    (this.fine.array as Uint32Array).set(fine ? tri : none, q * 6);
    this.base.needsUpdate = this.fine.needsUpdate = true;
  }
}

const live = new WeakMap<THREE.Object3D, NearWays>();

export function sharpenWays(ctx: { renderer?: THREE.WebGPURenderer; config: { quality: string; capture?: boolean } }, group: THREE.Object3D, mesh: THREE.Mesh, faces: Iterable<WayFace>, tex: THREE.Texture, material: (t: THREE.Texture) => THREE.Material) {
  const q = ctx.config.quality, img = tex.image as { width: number; height: number } | null;
  if ((q !== 'ultra' && q !== 'high') || !ctx.renderer || !img) return;
  const n = new NearWays(mesh, faces, [img.width, img.height], ctx.renderer, q === 'ultra' ? 2048 : 1536, material, !!ctx.config.capture);
  if (!n.empty) live.set(group, n);
}

export const updateWays = (group: THREE.Object3D, cam: THREE.Camera) => live.get(group)?.update(cam);
