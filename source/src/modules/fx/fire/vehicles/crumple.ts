import type { Vehicle } from '../../../vehicles/api.ts';
import { attached } from '../../../vehicles/drive-rollover/row.ts';
import type { DamageReport } from '../../../vehicles/wreck/api.ts';
import { buildOf, chosen, pack, sampler, Scars } from '../../../vehicles/wreck/dents/book.ts';
import { isStiff, stiffSampler } from '../../../vehicles/wreck/dents/heavy.ts';
import { SLOT, TEXELS } from '../../../vehicles/wreck/state.ts';

export type Crush = (x: number, y: number, z: number) => [number, number, number];
interface Drawn extends DamageReport { data?: Float32Array; rev?: number; dents?: { write(out: Float32Array, at: number): void } }

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const NONE: Crush = () => [0, 0, 0];
const scratch = new Float32Array(8);

export function crushKey(r: DamageReport | null) {
  if (!r) return '';
  const d = r as Drawn, k = d.data;
  let s = '';
  for (let i = 0; i < 8; i++) s += `,${Math.round((r.zones[i] ?? 0) * 10)}`;
  if (k) for (let i = 0; i < (SLOT.dents + 2) * 4; i++) s += `,${Math.round(k[i] * 10)}`;
  const roof = k && attached(k);
  if (roof) s += `,${roof[0].toFixed(1)}`;
  const split = (r as { own?: { heavyWorks?: { split: ArrayLike<number> } } }).own?.heavyWorks?.split;
  if (split) s += `,${split[0] > 0}${split[1] > 0}`;
  return `${s}|${r.parts.hood}${r.parts.trunk}${r.parts.doorFL}${r.parts.doorFR}|${Array.from(r.glass, (g) => (g >= 1 ? 1 : 0)).join('')}`;
}

function zones(r: DamageReport, hw: number, hl: number): Crush {
  const z = r.zones;
  return (x, y, h) => {
    const right = smooth(-0.5, 0.5, x / hw), end = h < 0 ? z[0] + (z[1] - z[0]) * right : z[2] + (z[3] - z[2]) * right;
    const aft = smooth(-0.4, 0.4, h / hl), flank = x < 0 ? z[4] + (z[5] - z[4]) * aft : z[6] + (z[7] - z[6]) * aft;
    const R = Math.min(hl * 0.58, 1.5) * (end * 0.55 + 0.55), from = Math.max(hl - Math.abs(h), -0.2);
    const held = clamp(1 - (from - 0.3) / Math.max(R - 0.3, 0.3)), ease = held * (held * 0.4 + 0.6);
    const band = (1 - smooth(0.85, 1.45, y)) * 0.85 + 0.15, dz = end * (end * 0.75 + 0.25) * 0.44 * ease * band;
    const crest = Math.max(R * 0.52, 0.2), c = from - crest;
    const tent = c < 0 ? clamp(c / (crest * 0.8) + 1) : clamp(1 - c / (R * 0.62));
    const give = smooth(0.35, 1, end) * 0.6 + smooth(0.1, 0.6, end) * 0.4;
    const lift = tent * smooth(0.5, 0.82, y) * (1 - smooth(1.25, 1.75, y)) * give * 0.2;
    const dish = (1 - smooth(0, 1, Math.hypot((h - Math.sign(h) * Math.min(hl * 0.37, 1.6)) / 0.75, (y - 0.6) / 0.32))) * flank * 0.12;
    return [-Math.sign(x) * dish, lift, -Math.sign(h) * dz];
  };
}

export function crushOf(v: Vehicle, r: DamageReport | null): Crush {
  if (!r) return NONE;
  const d = r as Drawn, hw = Math.max(0.4, v.size.x / 2), hl = Math.max(0.5, v.size.z / 2);
  let seed = 0.5;
  if (d.dents) { d.dents.write(scratch, 0); seed = Math.floor(scratch[2] * 0.5 + 0.01) / 64; }
  let base: Crush;
  const k = d.data;
  if (k && isStiff(k)) base = stiffSampler(k, hw, hl, seed);
  else if (k && k[SLOT.dents * 4] > 0) base = sampler(k, hw, hl, seed);
  else if (r.blows?.length && v.size.z < 7) {
    const data = new Float32Array(TEXELS * 4), S = new Scars(), B = buildOf({ w: v.size.x, h: v.size.y, l: v.size.z, seat: v.seat ? [v.seat.x, v.seat.y, v.seat.z] : undefined }, seed);
    for (const b of r.blows) S.add(b);
    pack(data, S, B, r.zones);
    base = chosen(S, B, r.zones).length ? sampler(data, hw, hl, seed) : zones(r, hw, hl);
  } else base = zones(r, hw, hl);
  const roof = k && attached(k);
  if (!roof || !(roof[0] > 0.001)) return base;
  const [depth, , , , y0, y1, z0, z1, lx, lz] = roof;
  return (x, y, z) => {
    const o = base(x, y, z), up = clamp((y - y0) / Math.max(y1 - y0, 0.25)), past = Math.max(z0 - z, z - z1, 0);
    const mid = (z0 + z1) / 2, half = Math.max((z1 - z0) / 2, 0.4);
    const share = clamp(x / (hw * 0.8), -1, 1) * lx * 0.4 + clamp((z - mid) / half, -1.2, 1.2) * lz * 0.25 + 0.7;
    const t = up * (up * 0.3 + 0.7) * (1 - smooth(0.2, 1.3, past));
    return [o[0] - lx * depth * 0.22 * t, o[1] - depth * share * t, o[2]];
  };
}
