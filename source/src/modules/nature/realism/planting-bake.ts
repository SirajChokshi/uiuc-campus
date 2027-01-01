import { mips, type Mip } from '../pixels.ts';
import { paintAtlas } from '../showcase/leaf-atlas.ts';
import { growLeaves, type GrownLeaves, type LeafModel } from '../showcase/leaf-grow.ts';
import { KINDS, grow, type Cells, type Growth } from './planting-grow.ts';

export interface Order { files: [ArrayBuffer, ArrayBuffer, ArrayBuffer]; cells?: Cells; leaves?: LeafModel[];   paint?: Cells }
import { decoding } from '../climb/shrub-b/index.ts';
export interface Baked { color: Mip[]; detail: Uint8Array; size: number; models: (Growth & { ref: number })[]; leaves?: GrownLeaves }

const decode = (buf: ArrayBuffer, size = 0) => decoding(() => decodeOne(buf, size));
async function decodeOne(buf: ArrayBuffer, size: number) {
  const img = await createImageBitmap(new Blob([buf]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const w = size || img.width, g = new OffscreenCanvas(w, w).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, w);
  img.close();
  return { w, data: new Uint8Array(g.getImageData(0, 0, w, w).data.buffer) };
}

export async function bakeAtlas(o: Order): Promise<[Baked, Transferable[]]> {
  const [c, a, d] = await Promise.all([decode(o.files[0]), decode(o.files[1]), decode(o.files[2])]);
  const { w, data } = c;
  for (let i = 0; i < data.length; i += 4) data[i + 3] = a.data[i];
  paintAtlas(c, d, o.paint);
  const color = mips({ w, h: w, data }, w / 16), lin = (v: number) => (v / 255) ** 2.2;
  const move: Transferable[] = [d.data.buffer, ...color.map((m) => m.data.buffer as ArrayBuffer)];
  const models = (o.cells ? KINDS : []).map((k) => {
    const g = grow(k, o.cells!), m = g.lods[2];
    let sum = 0, n = 0;
    for (let i = 0; i < m.idx.length; i += 6) {
      const p = m.idx[i], q = m.idx[i + 2];
      if (!m.tint[p * 4 + 3]) continue;
      for (let j = 1; j < 8; j++) for (let l = 1; l < 8; l++) {
        const u = m.uv[p * 2] + ((m.uv[q * 2] - m.uv[p * 2]) * j) / 8, v = m.uv[p * 2 + 1] + ((m.uv[q * 2 + 1] - m.uv[p * 2 + 1]) * l) / 8;
        const x = ((v * w) | 0) * w * 4 + ((u * w) | 0) * 4, y = ((v * d.w) | 0) * d.w * 4 + ((u * d.w) | 0) * 4;
        if (data[x + 3] > 128 && d.data[y + 2] > 128) { sum += lin(data[x]) * m.tint[p * 4] * 0.3 + lin(data[x + 1]) * m.tint[p * 4 + 1] * 0.59 + lin(data[x + 2]) * m.tint[p * 4 + 2] * 0.11; n++; }
      }
    }
    for (const l of g.lods) move.push(...[l.pos, l.nor, l.uv, l.tint, l.look, l.idx].map((b) => b.buffer as ArrayBuffer));
    return { ...g, ref: n ? sum / n : 0.2 };
  });
  const leaves = growLeaves(o.leaves, o.cells, move);
  return [{ color, detail: d.data, size: d.w, models, leaves }, move];
}
