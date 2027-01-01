
import type * as THREE from 'three/webgpu';


type Any = any;
type Level = { data?: Uint8Array; width: number; height: number; depth?: number };

const empty = () => new Uint8Array(0);

function drop(t: THREE.Texture) {
  const { data, width, height, depth } = t.image as Level, x = t as Any;
  t.onUpdate = null;
  t.source.data = { ...(!x.isCompressedTexture && data && { data: empty() }), width, height, ...(depth !== undefined && { depth }) };
  t.mipmaps = (t.mipmaps as unknown as Level[]).map((m) => ({ data: empty(), width: m.width, height: m.height })) as unknown as THREE.Texture['mipmaps'];
  t.source.dataReady = false;
}

export function dropOnceSent<T extends THREE.Texture>(t: T): T {
  t.onUpdate = () => drop(t);
  return t;
}

export interface Writer {
  put(px: Uint8Array, x: number, y: number, w: number, h: number, level?: number, layer?: number): void;
  blocks(levels: Level[], layer: number): void;
}

const known = (r: Any) => {
  const b = r?.backend;
  if (!b?.get || !b.has || !b.generateMipmaps || !r._textures?.has || !r.initTexture) return null;
  return (b.isWebGPUBackend && b.device) || (b.isWebGLBackend && b.gl && b.state?.pixelStorei && b.textureUtils?.setTextureParameters) ? b : null;
};
const stored = (r: Any, t: THREE.Texture) => {
  if (!r._textures.has(t) || !r.backend.has(t)) return false;
  const o = r._textures.get(t), d = r.backend.get(t);
  return o.isDefaultTexture === false && o.version === t.version && !!(d.texture ?? d.textureGPU);
};


export function writer(renderer: THREE.WebGPURenderer | null | undefined, t: THREE.Texture): Writer | null {
  const r = renderer as Any, b = known(r);
  if (!b || t.flipY) return null;
  dropOnceSent(t);
  r.initTexture(t);
  if (t.source.dataReady || !stored(r, t)) { t.onUpdate = null; return null; }
  const grown = t.generateMipmaps && !t.mipmaps.length;
  const held = () => {
    if (stored(r, t)) return b.get(t);
    console.warn(`[gpu] ${t.name || 'texture'} lost its storage`);
    return null;
  };
  if (b.isWebGPUBackend) {
    const q = b.device.queue;
    return {
      put(px, x, y, w, h, level = 0, layer = 0) {
        const d = held();
        if (!d) return;
        q.writeTexture({ texture: d.texture, mipLevel: level, origin: [x, y, layer] }, px, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 1]);
        if (!grown) return;
        if ((t as Any).isDataArrayTexture) d.mipmapLayers = new Set([layer]);
        b.generateMipmaps(t);
      },
      blocks(levels, layer) {
        const d = held();
        if (!d) return;
        levels.forEach((m, i) => {
          const across = Math.ceil(m.width / 4), down = Math.ceil(m.height / 4);
          q.writeTexture({ texture: d.texture, mipLevel: i, origin: [0, 0, layer] }, m.data, { bytesPerRow: across * 16, rowsPerImage: down }, [across * 4, down * 4, 1]);
        });
      },
    };
  }
  const gl: WebGL2RenderingContext = b.gl;
  const bind = (d: Any) => { b.state.bindTexture(d.glTextureType, d.textureGPU); b.textureUtils.setTextureParameters(d.glTextureType, t); };
  return {
    put(px, x, y, w, h, level = 0, layer = 0) {
      const d = held();
      if (!d) return;
      bind(d);
      if (d.glTextureType === gl.TEXTURE_2D_ARRAY) gl.texSubImage3D(d.glTextureType, level, x, y, layer, w, h, 1, d.glFormat, d.glType, px);
      else gl.texSubImage2D(d.glTextureType, level, x, y, w, h, d.glFormat, d.glType, px);
      if (grown) b.generateMipmaps(t);
      b.state.unbindTexture?.();
    },
    blocks(levels, layer) {
      const d = held();
      if (!d) return;
      bind(d);
      levels.forEach((m, i) => gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, i, 0, 0, layer, m.width, m.height, 1, d.glFormat, m.data as Uint8Array<ArrayBuffer>));
      b.state.unbindTexture?.();
    },
  };
}
