import * as THREE from 'three/webgpu';
import type { Merged } from '../crowds/pack.ts';
import { PARTS_AT, PART_TEXELS, SHAPE_AT, TINT_AT, type Poses } from '../crowds/poses.ts';
import { batchLook } from './batch-look.ts';
import { faceBases, kitBase } from './look.ts';
import { CHANNELS, SLOTS, partKey, wornParts, type CrowdKit, type KitLook } from './format.ts';

export interface Dressed { row: Float32Array; corners: number[] }

const FROM = TINT_AT + 1;

export class KitBatch {
  readonly kit: CrowdKit;
  private start: number[][]; private size: number[][];
  private base: string[];
  private worn = new WeakMap<KitLook, Dressed>();
  private plain: Dressed | null = null;
  private ids: Map<string, number>;

  constructor(kit: CrowdKit, g: Merged, start: number[][]) {
    this.kit = kit; this.start = start;
    this.size = g.kit!.map((ends) => ends.map((e, i) => e - (i ? ends[i - 1] : 0)));
    this.base = measured(g);
    this.ids = new Map(kit.parts.map((p, i) => [partKey(p.slot, p.name), i]));
  }

  get most() {
    return this.size.map((s) => SLOTS.reduce((sum, slot) => sum + Math.max(0, ...this.kit.parts.map((p, i) => (p.slot === slot ? s[i] : 0))), 0));
  }

  dress(form: KitLook | null | undefined): Dressed {
    if (!form) return (this.plain ??= this.make(null));
    let d = this.worn.get(form);
    if (!d) this.worn.set(form, (d = this.make(form)));
    return d;
  }

  private make(form: KitLook | null): Dressed {
    const L = this.start.length, row = new Float32Array((PARTS_AT + L * PART_TEXELS - FROM) * 4), look = batchLook();
    const worn = wornParts(this.kit, form?.parts), at = (t: number) => (t - FROM) * 4;
    const parts = SLOTS.map((s) => (worn[s] ? this.ids.get(partKey(s, worn[s]!)) : undefined));
    CHANNELS.forEach((c, i) => {
      look.colour(row, at(FROM + i), c, form?.colours?.[c], kitBase(this.kit, worn, c) || this.base[i]);
    });
    for (let i = 0; i < 3; i++) row[at(SHAPE_AT) + i] = Math.min(1, Math.max(-1, Number(form?.shape?.[i]) || 0));
    row[at(SHAPE_AT) + 3] = faceBases.get(this.kit) ?? 0.1;
    const corners = this.start.map((s, l) => {
      const o = at(PARTS_AT + l * PART_TEXELS);
      let end = 0, last = 0;
      for (let k = 0; k < SLOTS.length; k++) {
        const p = parts[k];
        if (p !== undefined && this.size[l][p]) { last = s[p]; end += this.size[l][p]; }
        row[o + k * 2] = last; row[o + k * 2 + 1] = end;
      }
      return end;
    });
    return { row, corners };
  }

  static put(P: Poses, row: number, d: Dressed) { P.data.set(d.row, row * P.stride + FROM * 4); }
}

function measured(g: Merged) {
  const n = Math.sqrt(g.color.length / 4), sum = CHANNELS.map(() => [0, 0, 0, 0]), c = new THREE.Color();
  for (let v = 0; v < g.pos.length / 3; v++) {
    const o = (Math.min(n - 1, Math.floor(g.uv[v * 2 + 1] * n)) * n + Math.min(n - 1, Math.floor(g.uv[v * 2] * n))) * 4;
    const ch = g.texels ? g.color[o + 3] >> 5 : g.bind[v * 4 + 3];
    if (!ch || ch > CHANNELS.length) continue;
    c.setRGB(g.color[o] / 255, g.color[o + 1] / 255, g.color[o + 2] / 255, THREE.SRGBColorSpace);
    const s = sum[ch - 1]; s[0] += c.r; s[1] += c.g; s[2] += c.b; s[3]++;
  }
  return sum.map(([r, gr, b, k]) => (k ? `#${c.setRGB(r / k, gr / k, b / k).getHexString()}` : '#808080'));
}
