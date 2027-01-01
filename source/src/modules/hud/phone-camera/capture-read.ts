import { free, surface } from '../phone-photos/library-encode.ts';
import { applyFilter, blurOf, parseFilter } from './capture-filter.ts';
import { BACKDROP, blank, blankRows, cropOf, fit, unpack, type Rect } from './capture-frame.ts';
import type { Shot } from './types.ts';

interface Tex { width: number; height: number; format: string; usage: number; sampleCount?: number }
interface Buf { mapAsync(mode: number): Promise<void>; getMappedRange(): ArrayBuffer; unmap(): void; destroy(): void }
interface Enc { copyTextureToBuffer(a: object, b: object, size: number[]): void; finish(): object }
interface Dev { createBuffer(d: object): Buf; createCommandEncoder(): Enc; queue: { submit(c: object[]): void } }
interface GpuCanvas { canvas: HTMLCanvasElement; getCurrentTexture(): Tex; getConfiguration?(): { alphaMode?: string } | null }
interface Backend { isWebGPUBackend?: boolean; device?: Dev; context?: GpuCanvas; gl?: WebGL2RenderingContext }
export interface View { canvas: HTMLCanvasElement; renderer?: { backend?: unknown; domElement?: unknown } }

const COPY_SRC = 1, MAP_READ = 1, COPY_DST = 8;
const BACK = `rgb(${BACKDROP.join(',')})`;

function screenOf(v: View): HTMLCanvasElement {
  const el = v.renderer?.domElement as HTMLCanvasElement | undefined;
  return el && el.width > 0 && typeof el.getContext === 'function' ? el : v.canvas;
}

let probe: ReturnType<typeof surface> | null = null;
function isBlank(src: CanvasImageSource, r: Rect) {
  probe ??= surface(48, 48, true);
  const g = probe.g;
  g.clearRect(0, 0, 48, 48);
  g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, 48, 48);
  return blank(g.getImageData(0, 0, 48, 48).data);
}

let native: boolean | undefined;
export function hasCanvasFilter() {
  if (native !== undefined) return native;
  const a = surface(1, 1), b = surface(1, 1, true);
  native = false;
  if ('filter' in b.g) {
    a.g.fillStyle = '#f00'; a.g.fillRect(0, 0, 1, 1);
    b.g.filter = 'invert(1)';
    b.g.drawImage(a.c, 0, 0);
    native = b.g.getImageData(0, 0, 1, 1).data[1] > 200;
  }
  return native;
}

export interface Raw { c: HTMLCanvasElement; css: number }

export function grab(v: View, s: Shot, side: number, aim?: readonly [number, number]): Raw | null | Promise<Raw | null> {
  const be = v.renderer?.backend as Backend | undefined, screen = screenOf(v);
  if (be?.gl?.isContextLost?.()) return null;
  if (be?.isWebGPUBackend && be.device) {
    const gpu = be.context;
    if (gpu && gpu.canvas === screen) {
      const tex = gpu.getCurrentTexture();
      if (tex.usage & COPY_SRC && /^(bgra|rgba)8unorm/.test(tex.format) && (tex.sampleCount ?? 1) === 1) {
        return readBack(be.device, tex, gpu.getConfiguration?.()?.alphaMode !== 'opaque', s, side, screen.clientWidth || tex.width, aim);
      }
    }
  }
  const W = screen.width, H = screen.height;
  if (W < 2 || H < 2) return null;
  const r = cropOf(W, H, s, aim);
  if (isBlank(screen, r)) return null;
  return shrink(screen, r, side, W / (screen.clientWidth || W));
}

function shrink(src: CanvasImageSource, r: Rect, side: number, density: number): Raw {
  const o = fit(r.w, r.h, side), { c, g } = surface(o.w, o.h);
  g.fillStyle = BACK; g.fillRect(0, 0, o.w, o.h);
  g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, o.w, o.h);
  return { c, css: (o.w / r.w) * density };
}

function readBack(dev: Dev, tex: Tex, alpha: boolean, s: Shot, side: number, cssW: number, aim?: readonly [number, number]): Promise<Raw | null> | null {
  if (tex.width < 2 || tex.height < 2) return null;
  const r = cropOf(tex.width, tex.height, s, aim), row = Math.ceil((r.w * 4) / 256) * 256, density = tex.width / cssW;
  const buf = dev.createBuffer({ size: row * r.h, usage: MAP_READ | COPY_DST });
  const enc = dev.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex, origin: [r.x, r.y, 0] }, { buffer: buf, bytesPerRow: row, rowsPerImage: r.h }, [r.w, r.h, 1]);
  dev.queue.submit([enc.finish()]);
  return (async () => {
    try {
      await buf.mapAsync(MAP_READ);
      const px = new Uint8Array(buf.getMappedRange());
      if (blankRows(px, r.w, r.h, row, alpha)) return null;
      const data = unpack(px, r.w, r.h, row, tex.format.startsWith('bgra'), alpha);
      buf.unmap();
      const { c, g } = surface(r.w, r.h);
      g.putImageData(new ImageData(data, r.w, r.h), 0, 0);
      const o = fit(r.w, r.h, side);
      if (o.w === r.w) return { c, css: density };
      const out = shrink(c, { x: 0, y: 0, w: r.w, h: r.h }, side, density);
      free(c);
      return out;
    } finally { buf.destroy(); }
  })();
}

const rescale = (css: string, k: number) => css.replace(/blur\(\s*([\d.]+)px\s*\)/gi, (_, n) => `blur(${(+n * k).toFixed(2)}px)`);

export function develop(raw: Raw, s: Shot, useNative = hasCanvasFilter()): HTMLCanvasElement {
  const css = s.filter?.trim(), filtered = !!css && css !== 'none';
  if (!filtered && !s.mirror) return raw.c;
  const w = raw.c.width, h = raw.c.height, ops = parseFilter(css), soft = filtered && !useNative;
  const { c, g } = surface(w, h, soft);
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  if (s.mirror) g.setTransform(-1, 0, 0, 1, w, 0);
  if (filtered && useNative) {
    const pad = Math.ceil(blurOf(ops) * raw.css * 2);
    if (pad > 0) g.drawImage(raw.c, -pad, -pad, w + 2 * pad, h + 2 * pad);
    g.filter = rescale(css!, raw.css);
  }
  g.drawImage(raw.c, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (soft && ops.length) {
    const img = g.getImageData(0, 0, w, h);
    applyFilter(img.data, w, h, ops, raw.css);
    g.putImageData(img, 0, 0);
  }
  free(raw.c);
  return c;
}
