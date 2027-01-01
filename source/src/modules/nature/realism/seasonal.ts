import type { Season } from '../api.ts';
import { hash2, noise2 } from '../site.ts';

export type RGB = [number, number, number];

export const SEASON: Season = 'summer';

const WARM: RGB = [1.08, 1.04, 0.92], DARK: RGB = [0.88, 0.92, 0.94], PALE: RGB = [1.04, 1.08, 1.16], COOL: RGB = [0.94, 1.02, 1.1];
const GREENS: [RegExp, RGB][] = [
  [/saccharinum|silver.?maple/, PALE],
  [/platanoides|norway.?maple|campestre|miyabei|hedge maple/, DARK],
  [/negundo|box ?elder|celtis|hackberry|gleditsia|honey ?locust|\blocust|robinia/, WARM],
  [/sycamore|plane ?tree|platanus|tilia|linden|basswood/, [1.06, 1.06, 1.0]],
  [/fraxinus|\bash\b|salix|willow/, COOL],
  [/quercus|\boak/, DARK],
];
const leans = new Map<string, RGB | null>();
function leanOf(taxon: string) {
  let g = leans.get(taxon);
  if (g === undefined) { const t = taxon.toLowerCase().replace(/_/g, ' '); leans.set(taxon, (g = GREENS.find(([re]) => re.test(t))?.[1] ?? null)); }
  return g;
}

export interface TreeLike { x: number; z: number; roll: number; taxon?: string }

export function treeGain(t: TreeLike, evergreen: boolean, shared = true): RGB {
  const k = evergreen ? 0.8 : 1, r = hash2(t.roll, 12, 9), s = hash2(t.roll, 13, 9);
  const site = noise2(t.x / 90, t.z / 90, 73) - 0.5;
  const light = !evergreen && r > 0.93 ? (r - 0.93) / 0.07 : 0;
  const warm = ((s - 0.5) * 0.24 + site * 0.16 + light * 0.08) * k;
  const v = 1 + ((hash2(t.roll, 11, 9) - 0.5) * 0.28 - site * 0.12 + light * 0.1) * k;
  const g: RGB = [v * (1 + warm), v * (1 + warm * 0.15), v * (1 - warm * 1.1)];
  const lean = shared && !evergreen && t.taxon ? leanOf(t.taxon) : null;
  return lean ? [g[0] * lean[0], g[1] * lean[1], g[2] * lean[2]] : g;
}

export function plantVary(d: Float32Array, o: number, x: number, z: number, seed: number) {
  const w = (hash2((seed * 9973) | 0, 1, 77) - 0.5) * 0.18 + (noise2(x / 30, z / 30, 78) - 0.5) * 0.14;
  const v = 0.94 + hash2((seed * 9973) | 0, 2, 77) * 0.12;
  d[o] *= (1 + w) * v; d[o + 1] *= v; d[o + 2] *= (1 - w) * v;
}


const OFF = /^(spring|autumn|fall|winter|snow|snowy|blossom|bloom)$/;
export function offSeason(s: unknown): string | null {
  const v = typeof s === 'string' ? s.trim().toLowerCase() : '';
  if (!OFF.test(v)) return null;
  return v === 'fall' ? 'autumn' : v === 'snow' || v === 'snowy' ? 'winter' : v === 'blossom' || v === 'bloom' ? 'spring' : v;
}

const lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
const enc = (v: number) => Math.round(Math.min(1, Math.max(0, v)) ** (1 / 2.2) * 255);
const leafy = (r: number, g: number, b: number) => g > r * 1.02 && g > b * 0.85;

export function judge(texels: ArrayLike<number>) {
  let n = 0, green = 0, sat = 0, light = 0;
  for (let i = 0; i + 2 < texels.length; i += 3) {
    const r = texels[i], g = texels[i + 1], b = texels[i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    n++;
    if (leafy(r, g, b)) green++;
    sat += (hi - lo) / (hi + 1);
    light += 0.3 * lin[r | 0] + 0.59 * lin[g | 0] + 0.11 * lin[b | 0];
  }
  return { green: n ? green / n : 1, sat: n ? sat / n : 0, cells: n, light: n ? light / n : 0.08 };
}

export const LEAF: RGB = [0.046, 0.082, 0.018];

export function regreen(data: Uint8Array, light: number, keep?: Uint8Array, all = false) {
  const out = data.slice(), ref = Math.max(light, 0.005);
  for (let i = 0, t = 0; i < out.length; i += 4, t++) {
    if (keep && !keep[t]) continue;
    const r = out[i], g = out[i + 1], b = out[i + 2];
    const off = all ? 1 : g > r * 1.12 && g > b ? 0 : leafy(r, g, b) ? 1 - (g / (r + 1) - 1.02) * 10 : 1;
    if (off <= 0) continue;
    const d = Math.min(2.4, Math.max(0.15, ((0.3 * lin[r] + 0.59 * lin[g] + 0.11 * lin[b]) / ref) ** 0.9));
    const hue = (d - 1) * 0.15;
    const nr = enc(LEAF[0] * d * (1 + hue)), ng = enc(LEAF[1] * d), nb = enc(LEAF[2] * d * (1 - hue));
    out[i] = r + (nr - r) * off; out[i + 1] = g + (ng - g) * off; out[i + 2] = b + (nb - b) * off;
  }
  return out;
}
