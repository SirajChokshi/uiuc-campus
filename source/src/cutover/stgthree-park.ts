
import * as THREE from 'three/webgpu';
import { park } from '../core/seamless/park.ts';

type Any = any;
const LOOK = 3;

export const parkStats = { parked: 0, templates: 0, blanks: 0 };

const blanks = new Map<string, THREE.Texture>();

export function blankOf(t: Any): THREE.Texture | null {
  if (!t?.isTexture || t.isRenderTargetTexture || t.isDepthTexture || t.isCubeTexture || t.isDataArrayTexture || t.isData3DTexture || t.isStorageTexture || t.isVideoTexture || t.isFramebufferTexture || t.isExternalTexture || t.isCompressedArrayTexture || t.images) return null;
  const key = [t.isCompressedTexture ? 1 : 0, t.format, t.type, t.colorSpace, t.magFilter, t.minFilter, t.wrapS, t.wrapT, t.flipY, t.generateMipmaps, t.channel, t.mapping, t.isDataTexture ? 1 : 0].join();
  let b = blanks.get(key);
  if (b) return b;
  if (t.isCompressedTexture) {
    let n = 0;
    try { n = THREE.TextureUtils.getByteLength(4, 4, t.format, t.type); } catch { return null; }
    if (!(n > 0)) return null;
    b = new THREE.CompressedTexture([{ data: new Uint8Array(n), width: 4, height: 4 }] as Any, 4, 4, t.format, t.type);
  } else if (t.isDataTexture) {
    const C = t.type === THREE.FloatType ? Float32Array : t.type === THREE.HalfFloatType ? Uint16Array : t.type === THREE.UnsignedByteType ? Uint8Array : null;
    if (!C) return null;
    b = new THREE.DataTexture(new C(4), 1, 1, t.format, t.type);
  } else {
    if (t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat) return null;
    b = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  }
  Object.assign(b, { colorSpace: t.colorSpace, magFilter: t.magFilter, minFilter: t.minFilter, wrapS: t.wrapS, wrapT: t.wrapT, flipY: t.flipY, generateMipmaps: t.generateMipmaps, channel: t.channel, mapping: t.mapping });
  b.name = 'blank';
  b.needsUpdate = true;
  blanks.set(key, b);
  parkStats.blanks++;
  return b;
}

const RefP: Any = (THREE as Any).ReferenceNode?.prototype, MatP: Any = (THREE as Any).MaterialReferenceNode?.prototype;

function movable(n: Any) {
  if (!n || n.object !== null || n.count !== null || !Array.isArray(n.properties) || !n.node || n.updateType !== 'object') return false;
  const p = Object.getPrototypeOf(n);
  if (p === MatP) return n.material === null && n.updateReference === MatP.updateReference;
  return p === RefP && n.updateReference === RefP.updateReference;
}

export class Parked {
  private r: Any;
  private scene: THREE.Object3D;
  private freed = new WeakSet<object>();
  private heard = new WeakSet<object>();
  private refs = new WeakMap<object, Any[]>();
  private look = LOOK;
  private onFree = (e: Any) => { this.freed.add(e.target); };

  constructor(r: Any, scene: THREE.Object3D) {
    this.r = r; this.scene = scene;
    const T = r._textures, down = T._destroyTexture;
    T._destroyTexture = (t: Any) => { if (T.has(t)) this.freed.add(t); return down.call(T, t); };
  }

  private listen(m: Any) {
    if (!m || this.heard.has(m)) return;
    this.heard.add(m);
    m.addEventListener('dispose', this.onFree);
  }

  private of(st: Any) {
    let l = this.refs.get(st);
    if (!l) this.refs.set(st, (l = (st.updateNodes ?? []).filter(movable)));
    return l;
  }

  private texGone(t: Any) { return !!t?.isTexture && this.freed.has(t) && !this.r._textures.has(t); }

  tick(dt: number) {
    if ((this.look -= dt) > 0) return;
    this.look = LOOK;
    const r = this.r;
    if (r._currentRenderContext || r._precompilationState) return;
    const live = new Set<object>(), busy = new Set<object>();
    for (const ro of r._objects._renderObjects) {
      live.add(ro.material);
      const st = r._nodes.has(ro) ? r._nodes.get(ro).nodeBuilderState : null;
      if (st && !(r._bindings?.has(ro) && r._bindings.get(ro).initialized)) for (const n of this.of(st)!) busy.add(n);
      this.listen(ro.material);
      this.freed.delete(ro.material);
      if (ro._sourceMaterial) { live.add(ro._sourceMaterial); this.listen(ro._sourceMaterial); this.freed.delete(ro._sourceMaterial); }
    }
    const done = new Set<object>();
    for (const st of r._nodes.nodeBuilderCache.values()) {
      for (const n of this.of(st)!) {
        if (done.has(n) || busy.has(n)) continue;
        done.add(n);
        const ref = n.reference;
        if (!ref) continue;
        let v: Any;
        try { v = n.getValueFromReference(); } catch { continue; }
        if (!this.away(ref, live)) continue;
        const gone = this.texGone(v);
        const blank = gone ? blankOf(v) : null;
        if (gone && !blank) continue;
        park(n, blank ?? undefined);
        parkStats.parked++;
      }
      for (const g of st.bindings ?? []) {
        if (g.bindings[0]?.groupNode?.shared === true) continue;
        for (const b of g.bindings) {
          if (!b.isSampler || !b.textureNode || !this.texGone(b._texture)) continue;
          const now = b.textureNode.value;
          if (!now?.isTexture || this.texGone(now)) continue;
          b.texture = now;
          parkStats.templates++;
        }
      }
    }
  }

  private away(ref: Any, live: Set<object>) {
    if (ref.isMaterial) return this.freed.has(ref) && !live.has(ref);
    if (ref.isObject3D) {
      let o = ref;
      while (o.parent) o = o.parent;
      return o !== this.scene && !o.isScene && !o.isQuadMesh && (this.freed.has(ref) || this.freed.has(ref.material) || this.freed.has(ref.geometry));
    }
    return false;
  }
}
