
async function inflate(parts: Uint8Array[]): Promise<Uint8Array> {
  const s = new Blob(parts as BlobPart[]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export async function pngTexels(b: Uint8Array): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (typeof DecompressionStream === 'undefined' || b.length < 33 || v.getUint32(0) !== 0x89504e47) return null;
  const width = v.getUint32(16), height = v.getUint32(20), depth = b[24], type = b[25], ch = CHANNELS[type];
  if (!ch || !width || !height || b[28] !== 0) return null;
  const parts: Uint8Array[] = [];
  let pal: Uint8Array | undefined, trns: Uint8Array | undefined;
  for (let at = 8; at + 12 <= b.length;) {
    const n = v.getUint32(at), kind = v.getUint32(at + 4), body = b.subarray(at + 8, at + 8 + n);
    if (kind === 0x49444154) parts.push(body);
    else if (kind === 0x504c5445) pal = body;
    else if (kind === 0x74524e53) trns = body;
    else if (kind === 0x49454e44) break;
    at += 12 + n;
  }
  if (!parts.length || (type === 3 && !pal)) return null;
  const raw = await inflate(parts), row = Math.ceil((width * ch * depth) / 8), step = Math.max(1, (ch * depth) >> 3);
  if (raw.length < (row + 1) * height) throw new Error('truncated PNG');
  const px = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (row + 1)], from = y * (row + 1) + 1, to = y * row;
    for (let i = 0; i < row; i++) {
      const a = i >= step ? px[to + i - step] : 0, up = y ? px[to + i - row] : 0, c = raw[from + i];
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = up;
      else if (f === 3) p = (a + up) >> 1;
      else if (f === 4) {
        const d = i >= step && y ? px[to + i - row - step] : 0, q = a + up - d, qa = Math.abs(q - a), qb = Math.abs(q - up), qd = Math.abs(q - d);
        p = qa <= qb && qa <= qd ? a : qb <= qd ? up : d;
      }
      px[to + i] = c + p;
    }
  }
  if (type === 6 && depth === 8) return { data: px, width, height };
  const out = new Uint8Array(width * height * 4), top = (1 << depth) - 1;
  const sample = (o: number, k: number) => {
    if (depth === 8) return px[o + k];
    if (depth === 16) return (px[o + k * 2] << 8) | px[o + k * 2 + 1];
    const bit = k * depth;
    return (px[o + (bit >> 3)] >> (8 - depth - (bit & 7))) & top;
  };
  const eight = (s: number) => (depth === 8 ? s : depth === 16 ? s >> 8 : Math.round((s * 255) / top));
  const key = trns && (type === 0 || type === 2) ? [0, 1, 2].map((k) => (trns[k * 2] << 8) | trns[k * 2 + 1]) : null;
  for (let y = 0, o = 0; y < height; y++) for (let x = 0; x < width; x++, o += 4) {
    const r = y * row, k = x * ch;
    if (type === 3) {
      const i = sample(r, k);
      out[o] = pal![i * 3]; out[o + 1] = pal![i * 3 + 1]; out[o + 2] = pal![i * 3 + 2]; out[o + 3] = trns?.[i] ?? 255;
    } else if (ch < 3) {
      const g = sample(r, k);
      out[o] = out[o + 1] = out[o + 2] = eight(g);
      out[o + 3] = ch === 2 ? eight(sample(r, k + 1)) : key && g === key[0] ? 0 : 255;
    } else {
      const R = sample(r, k), G = sample(r, k + 1), B = sample(r, k + 2);
      out[o] = eight(R); out[o + 1] = eight(G); out[o + 2] = eight(B);
      out[o + 3] = ch === 4 ? eight(sample(r, k + 3)) : key && R === key[0] && G === key[1] && B === key[2] ? 0 : 255;
    }
  }
  return { data: out, width, height };
}
