
type Texels = Uint8ClampedArray<ArrayBuffer>;

const exact = (v: number) => Math.max(0, Math.min(255, Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255)));

const CELLS = 1 << 16, ASK = 256;
let cells: Uint16Array | null = null;

function table() {
  if (cells) return cells;
  const t = (cells = new Uint16Array(CELLS));
  let from = 0;
  for (let k = 1; k <= 255; k++) {
    const s = (k - 0.5) / 255, c = Math.floor((s <= 0.0031308 * 12.92 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * CELLS);
    if (c - 1 > from) t.fill(k - 1, from, c - 1);
    t.fill(ASK, c - 1, c + 2); from = c + 2;
  }
  t.fill(255, from);
  return t;
}

function look(t: Uint16Array, v: number) {
  if (v >= 0 && v < 1) { const b = t[(v * CELLS) | 0]; if (b !== ASK) return b; } else if (v >= 1) return 255;
  return exact(v);
}

export const srgbByte = (v: number) => look(table(), v);

const near = (v: number) => Math.abs(v - Math.floor(v) - 0.5) < 1e-6;

export function paintTexels(lum: Float32Array, warm: Float32Array, hgt: Float32Array, size: number, mean: number, gain: number, depth: number): [color: Texels, normal: Texels] {
  const n = size * size, color = new Uint8ClampedArray(n * 4), normal = new Uint8ClampedArray(n * 4), t = table();
  for (let y = 0; y < size; y++) {
    const row = y * size, up = (y ? y - 1 : size - 1) * size, down = (y + 1 < size ? y + 1 : 0) * size;
    for (let x = 0; x < size; x++) {
      const i = row + x, o = i * 4, l = (lum[i] / mean) * gain, w = warm[i];
      color[o] = look(t, l * (1 + w)); color[o + 1] = look(t, l); color[o + 2] = look(t, l * (1 - w)); color[o + 3] = 255;
      const dx = (hgt[row + (x + 1 < size ? x + 1 : 0)] - hgt[row + (x ? x - 1 : size - 1)]) * depth, dy = (hgt[down + x] - hgt[up + x]) * depth;
      let k = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      let r = (0.5 - dx * k * 0.5) * 255, g = (0.5 + dy * k * 0.5) * 255, b = (0.5 + k * 0.5) * 255;
      if (near(r) || near(g) || near(b)) {
        k = 1 / Math.hypot(dx, dy, 1);
        r = (0.5 - dx * k * 0.5) * 255; g = (0.5 + dy * k * 0.5) * 255; b = (0.5 + k * 0.5) * 255;
      }
      normal[o] = Math.round(r); normal[o + 1] = Math.round(g); normal[o + 2] = Math.round(b); normal[o + 3] = 255;
    }
  }
  return [color, normal];
}
