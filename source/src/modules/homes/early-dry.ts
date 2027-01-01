import * as THREE from 'three/webgpu';
import { texel } from '../../core/early-standin.ts';
import type { LightMap } from './hifi-bake.ts';
import { Grid, type FieldSample, type FloorField } from './hifi-field.ts';
import type { Encoding } from './hifi-spec.ts';

function blankFields(G: Grid, floors: number, balanced: boolean): FloorField[] {
  const n = G.n, zero = new Float32Array(n * 3), one = new Float32Array(n).fill(1);
  const f = { G, day: zero, lamp: zero, sw: zero, flow: zero, shade: one, room: new Int16Array(n), open: new Uint8Array(n), gainDay: one, gainLamp: one, balanced, perRoom: () => one, light() {} };
  return Array.from({ length: floors }, () => f as unknown as FloorField);
}

export class DryRun {
  private enc: Encoding; private floors: number; private balanced: boolean;
  mirrors = false;
  readonly calibration: { samples: FieldSample[][]; gain(): number; collect(): void };

  constructor(enc: Encoding, floors: number, balanced: boolean) { this.enc = enc; this.floors = floors; this.balanced = balanced;
    this.calibration = { samples: Array.from({ length: floors }, () => []), gain: () => 1, collect() {} };
  }

  map(ch: number): Promise<LightMap> {
    const tex = texel();
    tex.flipY = false; tex.premultiplyAlpha = false; tex.channel = ch; tex.colorSpace = this.enc === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return Promise.resolve({ tex, sample: () => [0, 0, 0], free: () => tex.dispose() });
  }
  light(b: { minX: number; minZ: number; maxX: number; maxZ: number }, cells: number) {
    const G = new Grid(b.minX, b.minZ, b.maxX, b.maxZ, cells);
    return { G, fields: blankFields(G, this.floors, this.balanced), baked: [] as number[], gain: this.calibration.gain };
  }
  mirror() { return (this.mirrors = true); }
}
