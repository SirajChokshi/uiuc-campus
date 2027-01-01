
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const live = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);

export const hour = { day: live(new THREE.Vector3(1, 1, 1)), sun: live(1), depth: live(1) };

let shown: Hourly | null = null;
class Dial {
  private v = 1;
  private of: Hourly;
  private to: N;
  constructor(of: Hourly, to: N) { this.of = of; this.to = to; }
  get value() { return this.v; }
  set value(v: number) { this.v = v; if (shown === this.of) this.to.value = v; }
}
export class Hourly {
  readonly day = { value: new THREE.Vector3(1, 1, 1) };
  readonly sun = new Dial(this, hour.sun);
  readonly depth = new Dial(this, hour.depth);
  show() {
    shown = this;
    hour.day.value.copy(this.day.value); hour.sun.value = this.sun.value; hour.depth.value = this.depth.value;
  }
  hide() { if (shown === this) shown = null; }
}

export const STEPS = 8;
const NEVER = 1e9;

export class Placement {
  readonly grid: THREE.Vector4;
  readonly cells: THREE.Vector2;
  readonly low = new THREE.Vector4(NEVER, NEVER, NEVER, NEVER);
  readonly high = new THREE.Vector4(NEVER, NEVER, NEVER, NEVER);
  readonly fill: THREE.Vector3;
  readonly field: THREE.Texture;

  constructor(G: { x0: number; z0: number; cell: number; nx: number; nz: number }, floors: readonly number[], fill: number, field: THREE.Texture) {
    this.grid = new THREE.Vector4(G.x0, G.z0, 1 / G.cell, 1 / (floors.length * 2));
    this.cells = new THREE.Vector2(G.nx, G.nz);
    for (let i = 1; i < floors.length && i <= STEPS; i++) (i <= 4 ? this.low : this.high).setComponent((i - 1) % 4, floors[i]);
    this.fill = new THREE.Vector3(fill * 1.03, fill, fill * 0.95);
    this.field = field;
  }
}

export const shareable = (floors: number) => floors <= STEPS + 1;

const read = (k: keyof Placement, type: string): N => T.materialReference(`look.layers.rig.place.${k}`, type);

export function inputs(lamps?: (usual: N, st: N) => N) {
  const grid = read('grid', 'vec4'), cells = read('cells', 'vec2'), low = read('low', 'vec4'), high = read('high', 'vec4');
  const field = read('field', 'texture'), fill = read('fill', 'vec3');
  return {
    fill,
    at(p: N) {
      const row: N = T.float(0).toVar();
      for (let i = 0; i < STEPS; i++) {
        const base = (i < 4 ? low : high)['xyzw'[i % 4]];
        row.assign(T.select(p.y.greaterThan(base), T.float(i + 1), row));
      }
      const q = p.xz.sub(grid.xy).mul(grid.z).clamp(T.vec2(0.5), cells.sub(0.5));
      const st = T.vec2(q.x.div(cells.x), q.y.div(cells.y).add(row).mul(grid.w)).toVar();
      const A = field.sample(st).level(0).toVar(), B = field.sample(st.add(T.vec2(0, 0.5))).level(0).toVar();
      return { lamps: lamps ? lamps(A.rgb, st) : A.rgb, day: B.rgb, flow: T.vec3(A.a, 0, B.a).toVar() };
    },
  };
}
