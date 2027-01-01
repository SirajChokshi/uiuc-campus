import { markRows } from '../../core/gpu-upload.ts';
import * as THREE from 'three/webgpu';
import { float, floor, instanceIndex, int, ivec2, texture, uniform } from 'three/tsl';
import { putMatrix } from './hillclimb/sccars-pose.ts';
import { carSlot, ExtraTable, plainFlanks, rideSlot, ROWS, slotOf, type Extra } from './wreck/table.ts';

export const INSTANCE = 24;
const TEXELS = INSTANCE / 4, PER_ROW = 64, FLOATS_PER_ROW = PER_ROW * INSTANCE;

function table(rows: number) {
  const t = new THREE.DataTexture(new Float32Array(rows * FLOATS_PER_ROW), PER_ROW * TEXELS, rows, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

type Vec4 = THREE.Node<'vec4'>;
export interface Instances { tint: Vec4; lamp: Vec4; move: Vec4; lean: Vec4;   ends: Vec4; flanks: Vec4;   extra?: Extra & { carried(slot: Vec4['x']): Extra;   raw?: any; ride?: Extra; rideAt?(slot: any): Extra } }

export class InstanceTable {
  readonly nodes: Instances;
  private tex: THREE.DataTexture;
  private readonly node: THREE.TextureNode;
  private used = 0;
  readonly extra: ExtraTable;
  private room = 0;

  constructor() {
    this.tex = table(16);
    this.node = texture(this.tex);
    const first = uniform(0).onObjectUpdate(({ object }) => (object?.userData.first as number | undefined) ?? 0);
    const i = floor(first.add(float(instanceIndex)).add(0.5)).toVar(), row = floor(i.add(0.5).div(PER_ROW)).toVar(), col = i.sub(row.mul(PER_ROW)).mul(TEXELS).add(0.5).toVar();
    const y = int(row), read = (k: number) => (this.node.load(ivec2(int(col.add(k)), y)) as unknown as Vec4).toVar();
    const raw = read(5) as any, X = (this.extra = new ExtraTable(this.node));
    this.nodes = { tint: read(0), lamp: read(1), move: read(2), lean: read(3), ends: read(4), flanks: plainFlanks(raw).toVar(), extra: this.split(X, slotOf(raw)) };
  }

  private split(X: ExtraTable, s: any) {
    const all = s.toVar();
    return { ...X.at(carSlot(all).toVar()), raw: all, ride: X.at(rideSlot(all).toVar()), carried: (c: any) => X.at(carSlot(c)), rideAt: (c: any) => X.at(rideSlot(c)) };
  }

  head: { data: Float32Array; n: number } | null = null;

  begin(count: number) {
    this.used = 0;
    this.room = Math.ceil((count + (this.head?.n ?? 0)) / PER_ROW);
    this.reserve(count + (this.head?.n ?? 0) + ROWS * PER_ROW);
    if (this.head) this.put(this.head.data, this.head.n);
  }

  private reserve(count: number) {
    let rows = this.tex.image.height;
    if (count <= rows * PER_ROW) return;
    while (count > rows * PER_ROW) rows *= 2;
    this.tex.dispose();
    this.node.value = this.tex = table(rows);
  }

  refresh() {
    if (!this.head) return;
    (this.tex.image.data as Float32Array).set(this.head.data.subarray(0, this.head.n * INSTANCE));
    markRows(this.tex, 0, Math.ceil(this.head.n / PER_ROW), true);
  }

  put(d: Float32Array, n: number) {
    (this.tex.image.data as Float32Array).set(d.subarray(0, n * INSTANCE), this.used * INSTANCE);
    this.used += n;
    return this.used - n;
  }

  end() {
    if (this.used) markRows(this.tex, 0, Math.ceil(this.used / PER_ROW), true);
    if (this.extra.used) markRows(this.tex, this.room, this.room + this.extra.write(this.tex.image.data as Float32Array, this.room), true);
  }
}

export class Batch {
  mesh!: THREE.InstancedMesh;
  private data!: Float32Array;
  private cap = 0;
  private n = 0;
  private src: THREE.BufferGeometry; private mat: THREE.Material; private parent: THREE.Object3D;

  constructor(src: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D) {
    this.src = src; this.mat = mat; this.parent = parent;
    this.alloc(16);
  }

  private alloc(cap: number) {
    const old = this.mesh, od = this.data;
    this.data = new Float32Array(cap * INSTANCE);
    const m = (this.mesh = new THREE.InstancedMesh(this.src, this.mat, cap));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.matrixAutoUpdate = false; m.count = 0;
    if (old) {
      m.instanceMatrix.array.set(old.instanceMatrix.array); this.data.set(od);
      old.removeFromParent(); old.dispose();
    }
    this.cap = cap;
    this.parent.add(m);
  }

  add(m: THREE.Matrix4, d: Float32Array) {
    if (this.n === this.cap) this.alloc(this.cap * 2);
    putMatrix(m, this.mesh.instanceMatrix.array, this.n * 16);
    this.data.set(d, this.n++ * INSTANCE);
  }

  amend(slot: number, value: number) { this.data[(this.n - 1) * INSTANCE + slot] = value; }

  get count() { return this.n; }

  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); }

  flush(into: InstanceTable) {
    const m = this.mesh, a = m.instanceMatrix;
    m.count = this.n; m.visible = this.n > 0;
    if (this.n) {
      a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 16); a.needsUpdate = true;
      m.userData.first = into.put(this.data, this.n);
    }
    this.n = 0;
  }
}
