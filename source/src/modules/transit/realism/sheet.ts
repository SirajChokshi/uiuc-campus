
import * as THREE from 'three/webgpu';
import { packAtlas, type Atlas } from '../../../core/hillclimb/load/ldrevisit-atlas.ts';

export type Paint = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;
export interface Cell { x: number; y: number; w: number; h: number }

const CLEAR = [0xd8, 0xd8, 0xd4, 0xff] as const, PAPER = '#d8d8d4';
const BAND = 64;

type Any = any;

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}
function srgb<T extends THREE.Texture>(t: T): T { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

export interface Sheet {
  readonly tex: THREE.Texture;
  paint(c: Cell, draw: Paint): void;
  flush(): void;
}

const bounds = (c: Cell, W: number, H: number) => [Math.max(0, Math.floor(c.x)), Math.max(0, Math.floor(c.y)), Math.min(W, Math.ceil(c.x + c.w)), Math.min(H, Math.ceil(c.y + c.h))];

export function makeSheet(renderer: THREE.WebGPURenderer | undefined, W: number, H: number): Sheet {
  const r = renderer as Any, b = r?.backend;
  if (b?.isWebGPUBackend && typeof b.device?.queue?.copyExternalImageToTexture === 'function' && typeof b.get === 'function' && typeof r.initTexture === 'function') return new GpuSheet(r, W, H);
  return new CanvasSheet(r, W, H);
}

class GpuSheet implements Sheet {
  readonly tex: THREE.DataTexture;
  private r: Any; private W: number; private H: number;
  private scratch = new Map<number, CanvasRenderingContext2D>();
  private cells = new Map<Cell, Paint>();
  private owed = true;
  private lost = false;
  private atlas: Atlas | null;

  constructor(r: Any, W: number, H: number) {
    this.r = r; this.W = W; this.H = H;
    const t = (this.tex = srgb(new THREE.DataTexture(new Uint8Array(0), W, H, THREE.RGBAFormat, THREE.UnsignedByteType)));
    t.name = 'transit-faces';
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.source.dataReady = false;
    t.addEventListener('dispose', () => { this.lost = true; });
    this.fill();
    this.atlas = packAtlas(t, { name: t.name, mask: 7 });
  }

  private fill() {
    this.lost = false;
    this.tex.needsUpdate = true;
    this.r.initTexture(this.tex);
    const q = this.r.backend.device.queue, texture = this.store();
    if (texture) {
      const band = new Uint32Array(this.W * BAND).fill(new Uint32Array(Uint8Array.from(CLEAR).buffer)[0]), px = new Uint8Array(band.buffer);
      for (let y = 0; y < this.H; y += BAND) q.writeTexture({ texture, origin: [0, y, 0] }, px, { bytesPerRow: this.W * 4, rowsPerImage: BAND }, [this.W, BAND, 1]);
    }
    this.owed = true;
    for (const [c, draw] of this.cells) this.send(c, draw);
  }
  private store(): object | undefined { return this.r.backend.get(this.tex).texture ?? undefined; }

  private send(c: Cell, draw: Paint) {
    const texture = this.store();
    if (!texture) return;
    const [x0, y0, x1, y1] = bounds(c, this.W, this.H), w = x1 - x0, h = y1 - y0, k = w * 65536 + h;
    const send = (to: object, x: number, y: number, z: number) => {
      let g = this.scratch.get(k);
      if (!g) this.scratch.set(k, (g = canvas(w, h).g));
      g.fillStyle = PAPER; g.fillRect(0, 0, w, h);
      draw(g, c.x - x0, c.y - y0, c.w, c.h);
      this.r.backend.device.queue.copyExternalImageToTexture({ source: g.canvas, flipY: true }, { texture: to, origin: [x, y, z] }, [w, h]);
    };
    if (this.atlas?.put(x0, this.H - y1, w, h, 0, send)) return;
    send(texture, x0, this.H - y1, 0);
    this.owed = true;
  }

  paint(c: Cell, draw: Paint) {
    if (this.lost) { this.cells.delete(c); this.fill(); }
    this.cells.set(c, draw);
    this.send(c, draw);
  }

  flush() {
    if (this.lost) this.fill();
    this.atlas?.flush();
    if (this.owed) { this.owed = false; this.tex.needsUpdate = true; }
  }
}

class CanvasSheet implements Sheet {
  readonly tex: THREE.CanvasTexture;
  private r: Any; private g: CanvasRenderingContext2D;
  private owed: number[][] = [];
  private held: object | null = null;

  constructor(r: Any, W: number, H: number) {
    this.r = r;
    const { c, g } = canvas(W, H);
    this.g = g; g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
    this.tex = srgb(new THREE.CanvasTexture(c));
    this.tex.onUpdate = () => { this.held = this.store(); };
  }

  private store(): object | null {
    const b = this.r?.backend;
    return b?.isWebGLBackend && b.gl && b.has?.(this.tex) && b.state?.pixelStorei && b.textureUtils?.setTextureParameters ? b.get(this.tex).textureGPU ?? null : null;
  }

  paint(c: Cell, draw: Paint) {
    draw(this.g, c.x, c.y, c.w, c.h);
    this.owed.push(bounds(c, this.g.canvas.width, this.g.canvas.height));
  }

  flush() {
    if (!this.owed.length) return;
    const t = this.tex, img = this.g.canvas, b = this.r?.backend, at = this.held && this.store() === this.held && this.r._textures?.get(t).version === t.version;
    const area = this.owed.reduce((n, [x0, y0, x1, y1]) => n + (x1 - x0) * (y1 - y0), 0);
    if (!at || area > (img.width * img.height) / 2) t.needsUpdate = true;
    else {
      const gl: WebGL2RenderingContext = b.gl, d = b.get(t);
      b.state.bindTexture(gl.TEXTURE_2D, d.textureGPU);
      b.textureUtils.setTextureParameters(gl.TEXTURE_2D, t);
      for (const [x0, y0, x1, y1] of this.owed) {
        const y = img.height - y1;
        b.state.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0); b.state.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y, x1 - x0, y1 - y0, d.glFormat, d.glType, img);
      }
      b.state.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); b.state.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      b.generateMipmaps(t);
    }
    this.owed = [];
  }
}
