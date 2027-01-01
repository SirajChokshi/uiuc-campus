const LAYERS = 4, COLS = 4;

const LAYOUT: readonly (readonly number[])[] = [[2, 1, -1, 0], [0, 1, -1, 2], [2, 1, -1, 0], [2, 1, -1, 0]];

export interface Level { data: Uint8Array<ArrayBuffer>; width: number; height: number }
export type Sheets = Level[];

async function gather(file: Blob, size: number): Promise<Uint8Array<ArrayBuffer>> {
  const bmp = await createImageBitmap(file, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const w = size * COLS, h = (size * LAYERS * 3) / COLS;
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no canvas');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, h); bmp.close();
  const out = new Uint8Array(size * size * 4 * LAYERS).fill(128);
  for (let l = 0; l < LAYERS; l++) for (let c = 0; c < 4; c++) {
    if (LAYOUT[l][c] < 0) continue;
    const k = l * 3 + LAYOUT[l][c], px = g.getImageData((k % COLS) * size, Math.floor(k / COLS) * size, size, size).data;
    for (let i = 0, o = l * size * size * 4 + c; i < px.length; i += 4, o += 4) out[o] = px[i];
  }
  g.canvas.width = g.canvas.height = 1;
  return out;
}

export async function unpackSheets(file: Blob, size: number, blocks: boolean): Promise<Sheets> {
  const px = await gather(file, size);
  return blocks ? packSheets(px, size) : [{ data: px, width: size, height: size }];
}

export function packSheets(px: Uint8Array, size: number): Sheets {
  const out: Sheets = [];
  for (let d = px, n = size; ; d = halve(d, n), n >>= 1) {
    const per = n * n * 4, len = Math.max(1, n >> 2) ** 2 * 16, data = new Uint8Array(len * LAYERS);
    for (let l = 0; l < LAYERS; l++) bc3(d.subarray(l * per, (l + 1) * per), n, data, l * len);
    out.push({ data, width: n, height: n });
    if (n === 1) return out;
  }
}

function halve(d: Uint8Array, n: number) {
  const m = n >> 1, out = new Uint8Array(d.length >> 2);
  for (let l = 0, o = 0; l < LAYERS; l++) for (let y = 0; y < m; y++) for (let x = 0; x < m; x++, o += 4) {
    const i = (l * n * n + y * 2 * n + x * 2) * 4, j = i + n * 4;
    for (let c = 0; c < 4; c++) out[o + c] = (d[i + c] + d[i + 4 + c] + d[j + c] + d[j + 4 + c] + 2) >> 2;
  }
  return out;
}

const R = new Float64Array(16), G = new Float64Array(16), A = new Uint8Array(16), PICK = new Uint8Array(16);
const ALPHA = [1, 7, 6, 5, 4, 3, 2, 0], INDEX = [1, 3, 2, 0];
const steps = (v: number, m: number) => (v <= 0 ? 0 : v >= 255 ? m : Math.round((v * m) / 255));
const code = (r: number, g: number) => (steps(r, 31) << 11) | (steps(g, 63) << 5) | 16;
const redOf = (c: number) => ((c >> 11) * 255) / 31, greenOf = (c: number) => (((c >> 5) & 63) * 255) / 63;

function bc3(d: Uint8Array, n: number, out: Uint8Array, o: number) {
  const bw = Math.max(1, n >> 2);
  for (let by = 0; by < bw; by++) for (let bx = 0; bx < bw; bx++, o += 16) {
    let a0 = 255, a1 = 0, mr = 0, mg = 0;
    for (let k = 0; k < 16; k++) {
      const i = (Math.min(n - 1, by * 4 + (k >> 2)) * n + Math.min(n - 1, bx * 4 + (k & 3))) * 4;
      R[k] = d[i]; G[k] = d[i + 1]; const a = (A[k] = d[i + 3]);
      if (a < a0) a0 = a; if (a > a1) a1 = a;
      mr += R[k]; mg += G[k];
    }
    out[o] = a1; out[o + 1] = a0;
    if (a1 > a0) {
      const s = 7 / (a1 - a0);
      for (let half = 0, at = o + 2; half < 16; half += 8, at += 3) {
        let bits = 0;
        for (let k = 0; k < 8; k++) bits |= ALPHA[Math.round((A[half + k] - a0) * s)] << (k * 3);
        out[at] = bits; out[at + 1] = bits >> 8; out[at + 2] = bits >> 16;
      }
    }
    mr /= 16; mg /= 16;
    let rr = 0, rg = 0, gg = 0;
    for (let k = 0; k < 16; k++) { const r = R[k] - mr, g = G[k] - mg; rr += r * r; rg += r * g; gg += g * g; }
    let c0 = code(mr, mg), c1 = c0;
    if (rr + gg > 4) {
      const turn = 0.5 * Math.atan2(2 * rg, rr - gg), xr = Math.cos(turn), xg = Math.sin(turn);
      let t0 = Infinity, t1 = -Infinity;
      for (let k = 0; k < 16; k++) { const t = (R[k] - mr) * xr + (G[k] - mg) * xg; if (t < t0) t0 = t; if (t > t1) t1 = t; }
      let hr = mr + xr * t1, hg = mg + xg * t1, lr = mr + xr * t0, lg = mg + xg * t0;
      for (let it = 0; it < 2; it++) {
        c0 = code(hr, hg); c1 = code(lr, lg);
        if (c0 === c1) break;
        if (c0 < c1) { const s = c0; c0 = c1; c1 = s; }
        const er = redOf(c1), eg = greenOf(c1), dr = redOf(c0) - er, dg = greenOf(c0) - eg, s = 3 / (dr * dr + dg * dg);
        let aa = 0, ab = 0, bb = 0, ar = 0, ag = 0, br = 0, bg = 0;
        for (let k = 0; k < 16; k++) {
          const t = Math.round(((R[k] - er) * dr + (G[k] - eg) * dg) * s), q = t < 0 ? 0 : t > 3 ? 3 : t;
          PICK[k] = q;
          const a = q / 3, b = 1 - a;
          aa += a * a; ab += a * b; bb += b * b; ar += a * R[k]; ag += a * G[k]; br += b * R[k]; bg += b * G[k];
        }
        const det = aa * bb - ab * ab;
        if (it || det < 0.5) break;
        hr = (ar * bb - br * ab) / det; hg = (ag * bb - bg * ab) / det; lr = (br * aa - ar * ab) / det; lg = (bg * aa - ag * ab) / det;
      }
    }
    if (c0 === c1) c0 = c1 = code(mr, mg);
    out[o + 8] = c0; out[o + 9] = c0 >> 8; out[o + 10] = c1; out[o + 11] = c1 >> 8;
    if (c0 !== c1) for (let r = 0; r < 16; r += 4) out[o + 12 + r / 4] = INDEX[PICK[r]] | (INDEX[PICK[r + 1]] << 2) | (INDEX[PICK[r + 2]] << 4) | (INDEX[PICK[r + 3]] << 6);
  }
}
