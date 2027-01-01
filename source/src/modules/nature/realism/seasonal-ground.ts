import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Quality } from '../../../core/types.ts';
import { spare } from '../../../core/hillclimb/mem/spare.ts';
import type { Layout } from '../layout.ts';
import { GroundsField } from './seasonal-field.ts';
import { noise } from './seasonal-shade.ts';

type N = any;
const T = TSL as N;
const { vec2, vec3, mix, max, clamp, smoothstep, texture } = T;
const CELLS: Record<Quality, number> = { low: 384, medium: 512, high: 640, ultra: 768 };

export class Lawns {
  private field: GroundsField;
  private map: THREE.DataTexture;

  constructor(layout: Layout, q: Quality) {
    const f = (this.field = new GroundsField(layout, CELLS[q] ?? CELLS.high));
    this.map = new THREE.DataTexture(f.wide, f.W, f.H);
    this.map.magFilter = this.map.minFilter = THREE.LinearFilter; this.map.needsUpdate = true;
    spare(this.map, undefined, () => { (f as { wide: Uint8Array }).wide = new Uint8Array(0); });
  }

  lawn(c: N, xz: N): N {
    const f = this.field, around = texture(this.map, xz.sub(vec2(f.box.minX, f.box.minZ)).div(vec2(f.W * f.cell, f.H * f.cell))).level(0);
    const can = around.r, care = around.g, wood = around.b;
    const smp = (q: N) => texture(noise(), q).level(0);
    const turned = vec2(xz.x.mul(0.8).sub(xz.y.mul(0.6)), xz.x.mul(0.6).add(xz.y.mul(0.8)));
    const big = smp(xz.div(173)), mid = smp(turned.div(31)), fine = smp(turned.yx.div(5.3));
    const rough = care.mul(0.6).oneMinus().add(0.2);
    const fertile = big.r.sub(0.5).mul(1.1).add(mid.g.sub(0.5).mul(0.8)).add(fine.b.sub(0.5).mul(0.5)).mul(rough);
    const tone = vec3(fertile.mul(-0.12).add(1), fertile.mul(0.05).add(1), fertile.mul(0.1).add(1)).mul(fertile.mul(-0.1).add(1));
    const live = smoothstep(-0.1, 0.15, c.g.sub(c.r).div(max(c.g, 0.01)));
    let col = c.mul(tone);
    const patch = clamp(big.g.mul(0.4).add(mid.r.mul(0.4)).add(fine.r.mul(0.2)).sub(0.5).mul(2.2).add(0.5), 0, 1);
    const sunny = smoothstep(0.65, 0.97, patch).mul(rough).mul(can.mul(0.7).oneMinus());
    col = col.mul(mix(vec3(1), vec3(1.14, 1.02, 0.86), sunny));
    col = col.mul(mix(vec3(1), vec3(0.86, 0.92, 1.0), max(can, wood)));
    return mix(c, col, live);
  }

  blades = (c: N, xz: N): N => this.lawn(c, xz).mul(vec3(0.95, 0.97, 0.84));

  dress = ({ color, at }: { color: N; at: N }): N => this.lawn(color, vec2(at));
}
