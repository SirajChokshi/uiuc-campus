import type { RoofPlan } from '../roof.ts';

export class Recent<K, V> {
  private kept = new Map<K, V>();
  private most: number;
  constructor(most: number) { this.most = most; }
  get(k: K): V | undefined {
    const v = this.kept.get(k);
    if (v !== undefined) { this.kept.delete(k); this.kept.set(k, v); }
    return v;
  }
  set(k: K, v: V) {
    this.kept.delete(k);
    this.kept.set(k, v);
    if (this.kept.size > this.most) this.kept.delete(this.kept.keys().next().value!);
  }
}

type Surveyed = Pick<RoofPlan, 'faces' | 'eaves' | 'shape' | 'variant'>;

export class Surveys<V> {
  private recent = new Recent<RoofPlan, V>(256);
  private from = new WeakMap<RoofPlan, Surveyed>();
  get(R: RoofPlan) { return this.recent.get(R); }
  source(R: RoofPlan): Surveyed {
    let s = this.from.get(R);
    if (!s) this.from.set(R, (s = { faces: R.faces, eaves: R.eaves, shape: R.shape, variant: R.variant }));
    return s;
  }
  set(R: RoofPlan, v: V) { this.recent.set(R, v); }
}
