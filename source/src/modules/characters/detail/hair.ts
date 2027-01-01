import { MathUtils, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, type Rig } from '../rig.ts';
import type { DetailRig, Part, Place } from './bind.ts';
import { LINKS, SWAY } from './joints.ts';

const sm = MathUtils.smoothstep, clamp = MathUtils.clamp;
const strand = (S: Uint8Array, i: number) => S[i] !== 0;
const share = (a: ArrayLike<number>, f: number) => Array.from(a).sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))];

interface Plan { x: number; on: number; top: number; tip: number; region: (x: number, y: number, z: number) => number; away: Vector3; most: number; inward: number; stiff: number }

export function addSway(D: DetailRig, rig: Rig, parts: Part[], set: Place) {
  const hair = parts.filter((p) => p.kind === 'hair');
  if (!hair.length) return;
  const H = rig.rest[HEAD];
  const cut = H.y - 0.1, low: number[] = [], lowX: number[] = [], back: number[] = [];
  let chest = 0, rear = -1, all = 0, tailTop = -1;
  for (const p of hair) for (let i = 0; i < p.n; i++) {
    if (!strand(p.S, i)) continue;
    const x = p.P[i * 3] - H.x, y = p.P[i * 3 + 1], z = p.P[i * 3 + 2] - H.z;
    all++;
    if (z < -0.04) continue;
    if (z > rear) rear = z;
    if (y < cut) {
      low.push(y); lowX.push(x);
      for (let c = i * 4; c < i * 4 + 4; c++) if (p.B[c] <= CHEST) chest += p.W[c];
    } else if (z > 0.02) back.push(y, z, x);
  }
  if (low.length < Math.max(40, all * 0.03)) return;
  const tip = share(low, 0.02), mid = share(lowX, 0.5), wide = (share(lowX, 0.95) - share(lowX, 0.05)) / 2;
  const on = chest / low.length > 0.5 ? CHEST : HEAD;
  const plans: Plan[] = [];

  if (wide < 0.06 && Math.abs(mid) < 0.04 && rear > 0.13) {
    for (let i = 0; i < back.length; i += 3) if (back[i + 1] > 0.125 && Math.abs(back[i + 2] - mid) < 0.06 && back[i] > tailTop) tailTop = back[i];
    const top = clamp(tailTop < 0 ? H.y : tailTop - 0.015, H.y - 0.02, H.y + 0.1);
    if (top - tip < 0.12) return;
    const region = (x: number, y: number, z: number) => {
      const drop = sm(H.y + 0.02 - y, -0.04, 0.08);
      return sm(z, 0.1 - drop * 0.06, 0.125 - drop * 0.06) * (1 - sm(Math.abs(x - mid), 0.065, 0.09));
    };
    const long = top - tip > 0.3;
    plans.push({ x: mid, on, top, tip, region, away: new Vector3(0, 0, 1), most: long ? 0.16 : 0.3, inward: long ? 0.025 : 0.14, stiff: long ? 1.1 : 1 });
  } else if (H.y - tip > 0.2) {
    const top = H.y - 0.03, long = top - tip, most = clamp(0.07 / long, 0.1, 0.22);
    const region = (_x: number, _y: number, z: number) => sm(z, 0, 0.06);
    const sides = wide > 0.07 ? [-1, 0, 1] : [0], gap = wide * 0.75;
    for (const s of sides) plans.push({ x: mid + s * gap, on, top, tip,
      region: sides.length === 1 ? region : (x, y, z) => region(x, y, z) * Math.max(0, 1 - Math.abs(clamp((x - mid) / gap, -1, 1) - s)),
      away: new Vector3(0, 0, 1), most, inward: 0.02, stiff: 1.15 });
  } else return;

  plans.forEach((pl, c) => {
    const at: Vector3[] = [], span = (pl.top - pl.tip) / LINKS, band = Math.max(0.02, span * 0.5);
    for (let l = 0; l <= LINKS; l++) {
      const y = pl.top - l * span;
      let zs = 0, n = 0;
      for (const p of hair) for (let i = 0; i < p.n; i++) {
        if (Math.abs(p.P[i * 3 + 1] - y) > band || !strand(p.S, i)) continue;
        const z = p.P[i * 3 + 2] - H.z, w = pl.region(p.P[i * 3] - H.x, p.P[i * 3 + 1], z);
        zs += z * w; n += w;
      }
      at.push(new Vector3(H.x + pl.x, y, n > 0.5 ? H.z + zs / n : l ? at[l - 1].z : H.z + rear * 0.7));
      if (l < LINKS) set(SWAY + c * LINKS + l, at[l]);
    }
    D.chains.push({ on: pl.on, at, away: pl.away, most: pl.most, inward: pl.inward, stiff: pl.stiff });
    for (const p of hair) for (let i = 0; i < p.n; i++) {
      const y = p.P[i * 3 + 1];
      if (y >= pl.top || !strand(p.S, i)) continue;
      const w = pl.region(p.P[i * 3] - H.x, y, p.P[i * 3 + 2] - H.z) * sm((pl.top - y) / span, 0, 0.45);
      if (w < 0.005) continue;
      const u = clamp((pl.top - y) / span - 0.5, 0, LINKS - 1), l = Math.min(LINKS - 2, Math.floor(u)), f = u - l, k = SWAY + c * LINKS + l;
      p.d.put(i, k, w * (1 - f)); p.d.put(i, k + 1, w * f);
    }
  });
  D.derived.sway = true;
}
