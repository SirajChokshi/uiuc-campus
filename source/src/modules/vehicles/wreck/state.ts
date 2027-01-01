import type * as THREE from 'three';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';
import type { Lender } from '../bugdrive/shed.ts';
import type { Dents } from '../dents.ts';
import type { Part } from '../model.ts';
import type { Car } from '../vehicle.ts';
import { PARTS, type Blow, type DamageReport, type PartName, type PartState } from './api.ts';

export const KEPT = 8;

export const TEXELS = 24;
export const SLOT = {
  blows: 0,
  dents: 4,
  paint: 6,
  lamps: 8,
  glass: 9,
  panels: 11,
  limp: 14,
  debris: 15,
  heavy: 16,
  more: 20,
} as const;

const whole = () => Object.fromEntries(PARTS.map((p) => [p, 'whole'])) as Record<PartName, PartState>;

export class Wreck implements DamageReport {
  readonly car: Car;
  readonly dents: Dents;
  readonly zones: Float32Array;
  readonly lamps = new Float32Array(4);
  readonly wheels = new Float32Array(4);
  readonly tyres = new Float32Array(4);
  readonly glass = new Float32Array(6);
  readonly parts = whole();
  engine = 0;
  blows: Blow[] = [];
  readonly data = new Float32Array(TEXELS * 4);
  own: Record<string, any> = {};
  rev = 0;

  constructor(car: Car, dents: Dents) { this.car = car; this.dents = dents; this.zones = dents.zones; }

  keep(b: Blow) {
    if (this.blows.length >= KEPT) {
      let least = 0;
      for (let i = 1; i < this.blows.length; i++) if (this.blows[i].amount < this.blows[least].amount) least = i;
      this.blows.splice(least, 1);
    }
    this.blows.push(b);
    this.rev++;
  }

  packBlows() {
    const top = [...this.blows].sort((a, b) => b.amount - a.amount);
    for (let i = 0; i < 4; i++) {
      const b = top[i], o = (SLOT.blows + i) * 4;
      this.data[o] = b?.x ?? 0; this.data[o + 1] = b?.z ?? 0; this.data[o + 2] = b?.amount ?? 0; this.data[o + 3] = b ? Math.atan2(b.nx, b.nz) : 0;
    }
  }
}

export interface Stage extends Lender {
  ctx: Ctx;
  root: THREE.Object3D;
  put(parts: Part[], l: number, m: THREE.Matrix4, d: Float32Array): void;
  record?(v: Car): Wreck | null;
  tell(v: Vehicle, part: PartName | `lamp:${string}` | `glass:${string}` | `tyre:${string}`, state: PartState | 'broken'): void;
}

export interface Drawn {
  w: Wreck;
  l: number; parts: Part[];
  base: THREE.Matrix4; body: THREE.Matrix4;
  d: Float32Array;
  dist: number; dt: number; mine: boolean;
}

export interface Slice {
  open?(stage: Stage): void;
  blow?(w: Wreck, b: Blow): void;
  worn?(w: Wreck, k: number): void;
  mend?(w: Wreck): void;
  frame?(dt: number, cars: readonly Car[]): void;
  pack?(f: Drawn): void;
  draw?(f: Drawn): boolean;
  release?(parts: Part[]): void;
}
