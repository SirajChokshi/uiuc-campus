
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';

export const DECODING = 64 << 20;

export class Room {
  private most: number;
  private used = 0;
  private busy = 0;
  private queue: { cost: number; go: () => void }[] = [];
  constructor(most = DECODING) { this.most = most; }

  get taken() { return this.used; }

  async run<T>(cost: number, job: () => Promise<T>): Promise<T> {
    if (this.queue.length || !this.fits(cost)) await new Promise<void>((go) => this.queue.push({ cost, go }));
    else this.take(cost);
    try { return await job(); } finally {
      this.used -= cost; this.busy--;
      while (this.queue.length && this.fits(this.queue[0].cost)) { const q = this.queue.shift()!; this.take(q.cost); q.go(); }
    }
  }
  private fits(cost: number) { return !this.busy || this.used + cost <= this.most; }
  private take(cost: number) { this.used += cost; this.busy++; }
}

export const decodes = new Room();

interface Parser { json: { images?: { bufferView?: number }[] }; loadBuffer(i: number): Promise<ArrayBuffer>; cache: { remove(key: string): void } }

export function served(buffers: Map<number, ArrayBuffer>) {
  return (parser: GLTFParser): GLTFLoaderPlugin => {
    const P = parser as unknown as Parser;
    const mine = new Set(buffers.keys());
    if (mine.size) {
      const read = P.loadBuffer.bind(P);
      P.loadBuffer = (i) => { const b = buffers.get(i); return b ? Promise.resolve(b) : mine.has(i) ? Promise.reject(new Error(`buffer ${i} was released`)) : read(i); };
    }
    return {
      name: 'peek_served',
      afterRoot() {
        if (!P.json.images?.some((d) => d.bufferView !== undefined)) { for (const i of buffers.keys()) P.cache.remove(`buffer:${i}`); buffers.clear(); }
        return null;
      },
    };
  };
}
