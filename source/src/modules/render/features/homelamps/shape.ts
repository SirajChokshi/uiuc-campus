import * as THREE from 'three/webgpu';
import type { HomeLamp, HomeLamps } from '../../api.ts';
import type { Lamp } from '../../lamps.ts';
import { T, If, float, max, mix, saturate, type N } from '../../tsl.ts';

const PBR = THREE.PhysicalLightingModel.prototype.direct;
const same = (l: HomeLamp, x: number, y: number, z: number) => Math.abs(l.x - x) < 0.05 && Math.abs(l.y - y) < 0.05 && Math.abs(l.z - z) < 0.05;

export function gainAt(l: Omit<HomeLamp, 'gain'>, dx: number, dy: number, dz: number) {
  const d2 = dx * dx + dy * dy + dz * dz, d = Math.max(Math.sqrt(d2), 1e-3);
  const t = Math.min(1, Math.max(0, ((dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / d - l.cone) / l.soft));
  const b = t * t * (3 - 2 * t), was = Math.max(d2, 0.6);
  return was * ((l.peak * b) / Math.max(Math.hypot(d2, l.ease), 0.6) + (l.spill * (1 - b)) / (was + l.haze));
}

export class HomeLampShape implements HomeLamps {
  rev = 0;
  list: HomeLamp[] = [];
  readonly on: N = T.uniform(0).setGroup(T.renderGroup);
  private base: number;
  private table: THREE.Vector4[];
  private now: [N, N, N] | null = null;
  private known = new WeakMap<Lamp, { rev: number; l: HomeLamp | undefined }>();
  private slots: { lamp: Lamp | null }[] = [];
  private inside = false;
  claimed?: (i: number) => void;
  private cam: THREE.Camera | null = null;
  private held = new WeakSet<Lamp>();

  constructor(table: THREE.Vector4[]) {
    this.table = table; this.base = table.length;
    for (let i = 0; i < this.base * 3; i++) table.push(new THREE.Vector4());
  }

  pick(table: N, i: N, v: N) { this.now = [table, i, v]; }

  at(x: number, y: number, z: number): HomeLamp | undefined {
    for (const l of this.list) if (same(l, x, y, z)) return l;
    return undefined;
  }

  put(s: Omit<HomeLamp, 'gain'>): HomeLamp {
    let l = this.at(s.x, s.y, s.z);
    if (l) Object.assign(l, s);
    else { const made = { ...s, gain: (dx: number, dy: number, dz: number) => gainAt(made, dx, dy, dz) }; this.list.push((l = made)); }
    this.rev++;
    return l;
  }

  frame(slots: { lamp: Lamp | null }[], cam: THREE.Camera, inside: boolean) { this.slots = slots; this.cam = cam; this.inside = inside; }

  fill(w: number) {
    let any = 0;
    if (this.list.length && this.cam) {
      const B = this.base, m = this.cam.matrixWorldInverse.elements;
      let i = -1;
      for (const { lamp } of this.slots) {
        if (!lamp) continue;
        i++;
        if (lamp.score < Infinity) { if (this.inside) this.held.add(lamp); else this.held.delete(lamp); }
        if (w <= 0 || this.held.has(lamp) || lamp.indoors) continue;
        let k = this.known.get(lamp);
        if (!k || k.rev !== this.rev) this.known.set(lamp, (k = { rev: this.rev, l: this.at(lamp.x, lamp.y, lamp.z) }));
        const l = k.l;
        if (!l) continue;
        if (!any) for (let j = 0; j < B; j++) this.table[B * 2 + j].x = -1;
        any = 1;
        const s = 1 / l.soft, [x, y, z] = l.dir;
        this.table[B + i].set((m[0] * x + m[4] * y + m[8] * z) * s, (m[1] * x + m[5] * y + m[9] * z) * s, (m[2] * x + m[6] * y + m[10] * z) * s, -l.cone * s);
        this.table[B * 2 + i].set(1 + (l.peak - 1) * w, 1 + (l.spill - 1) * w, l.ease * w, l.haze * w);
        this.table[B * 3 + i].x = Math.max(0, lamp.knee);
        this.claimed?.(i);
      }
    }
    this.on.value = any;
  }

  wrap(node: N) {
    const setup = node.setup.bind(node);
    node.setup = (b: N) => {
      const model = b.context.lightingModel;
      if (!model || (Object.hasOwn(model, 'direct') && Object.hasOwn(model, 'indirect'))) return setup(b);
      this.now = null;
      const shaped = Object.create(model);
      const cull = model.direct === PBR && !Object.hasOwn(model, 'direct');
      shaped.direct = (light: N, bb: N) => {
        if (!this.now) return model.direct(light, bb);
        const [C, i, v] = this.now;
        const d2 = T.dot(v, v).toVar(), k = float(1).toVar();
        If(this.on.greaterThan(0.5), () => {
          const lobe = C.element(i.add(T.int(this.base * 2))).toVar();
          If(lobe.x.greaterThanEqual(0), () => {
            const cone = C.element(i.add(T.int(this.base))).toVar();
            const t = saturate(cone.w.sub(T.dot(v, cone.xyz).div(max(T.sqrt(d2), 1e-3)))).toVar();
            const knee = C.element(i.add(T.int(this.base * 3))).x.toVar(), under = max(knee.sub(d2), 0).toVar();
            const was = max(d2.add(under.mul(under).div(max(knee.mul(2), 0.01))), 0.6).toVar();
            const soft = max(T.sqrt(d2.mul(d2).add(lobe.z.mul(lobe.z))), was);
            k.assign(mix(lobe.y.div(was.add(lobe.w)), lobe.x.div(soft), t.mul(t).mul(t.mul(-2).add(3))).mul(was));
          });
        });
        const shade = () => model.direct({ ...light, lightColor: light.lightColor.mul(k).toVar() }, bb);
        if (!cull) return shade();
        let facing: N = T.dot(T.normalView, v);
        if (model.clearcoat) facing = max(facing, T.dot(T.clearcoatNormalView, v));
        If(facing.greaterThan(0), shade);
      };
      b.context.lightingModel = shaped;
      try { return setup(b); } finally { b.context.lightingModel = model; }
    };
  }
}
