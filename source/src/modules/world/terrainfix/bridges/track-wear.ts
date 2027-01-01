import type { Kit } from '../../infra/kit.ts';
import type { InfraPlan } from '../../infra/plan.ts';
import { GAUGE } from '../../infra/rail/dims.ts';
import { hash2, noise, rng, smooth } from '../../util.ts';

export const LOOKS = 3;

interface Look { tone: [number, number, number]; oil: number; rust: number; wear: number }
const CONCRETE: Look[] = [
  { tone: [1.08, 1.08, 1.07], oil: 0.2, rust: 0.25, wear: 0.3 },
  { tone: [0.95, 0.92, 0.87], oil: 0.45, rust: 0.45, wear: 0.6 },
  { tone: [0.8, 0.77, 0.72], oil: 0.6, rust: 0.6, wear: 0.85 },
];
const TIMBER: Look[] = [
  { tone: [0.85, 0.78, 0.72], oil: 0.3, rust: 0.3, wear: 0.3 },
  { tone: [1.05, 1.1, 1.18], oil: 0.35, rust: 0.35, wear: 0.6 },
  { tone: [1.3, 1.4, 1.55], oil: 0.45, rust: 0.45, wear: 0.85 },
];

const nameOf = (kind: string, v: number) => (v ? `rail.tie.${kind}.${v}` : `rail.tie.${kind}`);
export const tieLook = (kind: string, i: number, chain: number) => nameOf(kind, Math.min(LOOKS - 1, Math.floor(hash2(i, chain, 57) * LOOKS)));
export const tieTone = (kind: string, r: number) => (kind === 'concrete' ? 0.86 + r * 0.3 : 0.78 + r * 0.46);

export const cribRows = (w: number, pitch: number, r: number) => [[w - 0.01, 0, 0.55], [pitch / 2 + (r - 0.5) * 0.08, 0.004 + r * 0.004, 0.98], [pitch - w + 0.01, 0, 0.55]];

export function weatherTie(k: Kit, from: number, kind: string, v: number) {
  const look = (kind === 'concrete' ? CONCRETE : TIMBER)[v], seed = v * 13 + kind.length * 7 + kind.charCodeAt(kind.length - 1), r = rng(seed);
  const oilAt = (r() - 0.5) * 0.4, oilW = 0.2 + r() * 0.25, rust = [look.rust * (0.6 + r() * 0.8), look.rust * (0.6 + r() * 0.8)], lean = (r() - 0.5) * 0.2;
  const wear = Math.round(look.wear * 7);
  for (let i = from; i < k.col.length / 4; i++) {
    const x = k.pos[i * 3], y = k.pos[i * 3 + 1], z = k.pos[i * 3 + 2];
    const blot = noise(x * 3.1 + 9, z * 9 + y * 6, seed), oil = look.oil * (1 - smooth(oilW * 0.4, oilW + 0.2, Math.abs(x - oilAt) + (blot - 0.5) * 0.3));
    const bleed = rust[x < 0 ? 0 : 1] * (1 - smooth(0.1, 0.42, Math.abs(Math.abs(x) - GAUGE) + (blot - 0.5) * 0.2));
    const d = (0.84 + 0.3 * blot) * (1 - oil * 0.6) * (1 - bleed * 0.35) * (1 + lean * x);
    const c = [d * (1 + bleed * 0.12), d * (1 - bleed * 0.1 - oil * 0.04), d * (1 - bleed * 0.28 - oil * 0.1)];
    for (let j = 0; j < 3; j++) k.col[i * 4 + j] = Math.min(255, k.col[i * 4 + j] * c[j] * look.tone[j]);
    if (kind === 'concrete') { k.uv[i * 2] *= 2.2; k.uv[i * 2 + 1] *= 2.2; }
    k.col[i * 4 + 3] = (k.col[i * 4 + 3] & ~7) | wear;
  }
}

export function registerLooks(p: InfraPlan, kind: string, reach: number, seed: number, build: (k: Kit, seed: number, body: (k: Kit) => void) => void) {
  for (let v = 0; v < LOOKS; v++) p.proto(nameOf(kind, v), { reach, shadow: false, build: (k) => { const from = k.col.length / 4; build(k, seed + v * 101, () => weatherTie(k, from, kind, v)); } });
}
