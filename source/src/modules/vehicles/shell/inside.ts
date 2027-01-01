import type * as THREE from 'three/webgpu';
import { Batch } from '../batch.ts';
import type { VehicleMaterials } from '../material.ts';
import type { Model, Part } from '../model.ts';
import type { Car } from '../vehicle.ts';
import { cleared } from './clear.ts';
import { crude, hollow, holds, lining } from './lining.ts';
import { survey, type Survey } from './survey.ts';
import { addTrue, addWheel, hasWheel, trueWheel } from './wheel.ts';

export const INSIDE = 'shellInside';
const CLEAR = 0.12;
const OPEN_TOP = /roadster|convertible|cabrio|spyder|spider/i;
const CARS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police']);

const known = new WeakMap<Part[], Survey>();
const cut = new WeakMap<Part[], Part[]>();
function within(parts: Part[], e: readonly [number, number, number]) {
  let c = cut.get(parts);
  if (!c) cut.set(parts, (c = cleared(parts, e)));
  return c;
}
export function surveyOf(car: Car): Survey | null {
  const parts = car.model?.lods?.[0], d = car.cabin?.driver?.();
  if (!parts || !d) return null;
  let s = known.get(parts);
  if (!s) known.set(parts, (s = survey(parts, d.eye)));
  return s;
}

const fine = (m: Model) => !(m.stream && m.lods[0] === m.lods[1]);

export function fit(car: Car) {
  const m = car.model;
  if (!m?.lods) return true;
  if (!fine(m)) return m.stream!.state !== 'failed';
  const s = surveyOf(car);
  if (!s || !holds(s) || !hasWheel(car)) return false;
  return !CARS.has(car.kind) || !(hollow(s) || (!OPEN_TOP.test(m.key) && crude(m.lods[0], s)));
}

interface Host { root: THREE.Object3D; all: Batch[]; make: VehicleMaterials; solid(bend: boolean): THREE.Material }

export class Inside {
  private host: Host;
  private of: Part[] | null = null;
  private trim: Batch | null = null;
  private panes: Batch[] = [];
  private whole: Batch[] = [];
  private mixed: Batch[] = [];
  private glass = new Map<boolean, THREE.Material>();
  on = false;
  private car: Car | null = null;
  private drawn = false;

  constructor(host: Host) { this.host = host; }

  see(v: Car) { this.on = !!v.object.userData[INSIDE]; this.car = this.on ? v : null; }
  swap(shown: Part[], whole: Batch[], m: THREE.Matrix4, D: Float32Array) {
    const v = this.car;
    if (!v) return whole;
    this.car = null; this.drawn = true;
    return this.draw(v, shown, whole, m, D);
  }
  end() { if (!this.drawn) this.drop(); this.drawn = false; this.on = false; this.car = null; }

  draw(v: Car, shown: Part[], whole: Batch[], m: THREE.Matrix4, D: Float32Array) {
    if (!fine(v.model)) return whole;
    if (shown !== this.of || whole !== this.whole) this.build(v, shown, whole);
    this.trim?.add(m, D);
    return this.mixed;
  }

  private build(v: Car, parts: Part[], whole: Batch[]) {
    this.drop();
    this.of = parts; this.whole = whole;
    const bend = !!v.trailer, s = surveyOf(v), d = v.cabin?.driver?.();
    let g = this.glass.get(bend);
    if (!g) this.glass.set(bend, (g = this.host.make.clearGlass(CLEAR, bend)));
    const cut = d ? within(parts, d.eye) : parts, turned = d?.wheelFrom === 'own' && d.wheel ? trueWheel(cut, d.wheel) : null, seen = turned?.parts ?? cut;
    this.mixed = whole.map((b, i) => {
      if (!parts[i] || b.mesh.geometry !== parts[i].geo || (!parts[i].glass && seen[i] === parts[i])) return b;
      const p = new Batch(seen[i].geo, parts[i].glass ? g! : (b.mesh.material as THREE.Material), this.host.root);
      p.mesh.userData[INSIDE] = true;
      this.panes.push(p); this.host.all.push(p);
      return p;
    });
    if (turned) addTrue(turned.wheels, whole, this.host.root, this.mixed, this.panes, this.host.all);
    if (!s || !d) return;
    addWheel(v, d, this.host.root, () => this.host.solid(bend), this.mixed, this.panes, this.host.all);
    const geo = lining(within(v.model.lods[0], d.eye), d, s, v.spec.w, OPEN_TOP.test(v.model.key));
    if (geo) { this.trim = new Batch(geo, this.host.solid(bend), this.host.root); this.trim.mesh.userData[INSIDE] = true; this.host.all.push(this.trim); }
  }

  drop() {
    if (!this.of) return;
    for (const b of this.trim ? [...this.panes, this.trim] : this.panes) {
      b.dispose();
      const i = this.host.all.indexOf(b);
      if (i >= 0) this.host.all.splice(i, 1);
    }
    this.trim?.mesh.geometry.dispose();
    this.trim = null; this.panes = []; this.mixed = this.whole = []; this.of = null;
  }
}
