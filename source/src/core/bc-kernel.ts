
type Px = Uint8Array | Uint8ClampedArray;

export const bcKernels = { enabled: true };

export interface KernelExports { memory: WebAssembly.Memory; heap(): number; encode(kind: number, d: number, w: number, h: number, o: number): void; [k: string]: unknown }

export interface Kernel {
  x: KernelExports; base: number;
  encode(kind: number, size: number, d: Px, w: number, h: number): Uint8Array;
  halve(d: Px, w: number, h: number, mode: number): Uint8Array;
}

const STRIP = 1 << 19;

export function kernel(code: string, setup?: (x: KernelExports) => void): () => Kernel | null {
  let made: Kernel | null | undefined;
  return () => {
    if (!bcKernels.enabled) return null;
    if (made !== undefined) return made;
    made = null;
    try {
      const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
      const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports as unknown as KernelExports;
      setup?.(x);
      const base = x.heap();
      const strips = (d: Px, w: number, rows: number, count: number, step: number, per: number, out: Uint8Array, f: (n: number, at: number) => void) => {
        const line = w * 4, size = rows * line, at = base + ((size + 15) & ~15);
        const need = at + per * Math.ceil(rows / step), have = x.memory.buffer.byteLength;
        if (need > have) x.memory.grow(Math.ceil((need - have) / 65536));
        const mem = new Uint8Array(x.memory.buffer);
        for (let y = 0, o = 0; y < count; y += rows) {
          const n = Math.min(rows, count - y), len = Math.ceil(n / step) * per;
          mem.set(d.subarray(y * line, (y + n) * line), base);
          f(n, at);
          out.set(mem.subarray(at, at + len), o);
          o += len;
        }
        return out;
      };
      const band = (w: number, h: number) => Math.min(h, Math.max(4, Math.floor(STRIP / (w * 4) / 4) * 4));
      made = {
        x, base,
        encode: (kind, size, d, w, h) => {
          const per = Math.ceil(w / 4) * size;
          return strips(d, w, Math.max(4, band(w, h)), h, 4, per, new Uint8Array(per * Math.ceil(h / 4)), (n, at) => x.encode(kind, base, w, n, at));
        },
        halve: (d, w, h, mode) => {
          const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), f = x.halve as (d: number, w: number, h: number, mode: number, o: number) => void;
          const rows = H === 1 ? h : H * 2;
          return strips(d, w, H === 1 ? h : band(w, rows), rows, H === 1 ? h : 2, W * 4, new Uint8Array(W * H * 4), (n, at) => f(base, w, n, mode, at));
        },
      };
    } catch { made = null; }
    return made;
  };
}
