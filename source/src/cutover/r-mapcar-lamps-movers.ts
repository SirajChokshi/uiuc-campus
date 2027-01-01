import * as THREE from 'three/webgpu';
import { Headlamps } from '../modules/render/headlamps.ts';
import { T, If, Loop, float, vec3, max, mix, smoothstep, saturate, dot, normalize, type N } from '../modules/render/tsl.ts';
import type { Any } from './api.ts';



export const ON_MOVERS = 6;
export const M_POINT = 0, M_BEAM = 1, M_SPOT = 2;

export class MoverLamps {
  readonly node: N;
  readonly beam: Headlamps;
  private rows: THREE.Vector4[] = Array.from({ length: ON_MOVERS * 3 }, () => new THREE.Vector4());
  private count: N = T.uniform(0).setGroup(T.renderGroup);
  private n = 0;
  private most: number;
  private at = new THREE.Vector3(); private dir = new THREE.Vector3();
  private view: THREE.Matrix4 | null = null;

  constructor(car: () => Any, night: () => number, most: number) {
    this.most = Math.min(most, ON_MOVERS);
    this.beam = new Headlamps(car, night);
    const R: N = T.uniformArray(this.rows, 'vec4').setGroup(T.renderGroup), count = this.count, beam = this.beam.node;
    this.node = new (class extends THREE.LightingNode {
      setup(b: N) {
        const { lightingModel: model, reflectedLight: out } = b.context;
        if (!model) return undefined as N;
        beam.build(b);
        const surf = b.context.positionView || T.positionView;
        const diff = vec3(0).toVar('mapcarLampDiffuse'), spec = vec3(0).toVar('mapcarLampSpecular');
        const sum = vec3(0).toVar('mapcarLampSum'), way = vec3(0).toVar('mapcarLampWay');
        const nrm = vec3(T.normalView).toVar();
        If(count.greaterThan(0), () => {
          Loop({ start: T.int(0), end: T.int(count), type: 'int', name: 'mapcarLampI' }, ({ mapcarLampI }: N) => {
            const i = mapcarLampI.mul(3);
            const A = R.element(i).toVar(), v = A.xyz.sub(surf).toVar(), d2 = dot(v, v).toVar();
            If(d2.lessThan(A.w.mul(A.w)), () => {
              const B = R.element(i.add(1)).toVar(), C = R.element(i.add(2)).toVar();
              const d = max(T.sqrt(d2), 1e-3).toVar(), L = v.div(d).toVar();
              const w = saturate(d2.div(A.w.mul(A.w)).oneMinus()).toVar();
              const k = float(0).toVar(), to = vec3(L).toVar();
              If(B.w.lessThan(0.5), () => {
                const side = mix(0.35, 1.0, smoothstep(-0.7, 0.6, dot(L, C.xyz).negate()));
                k.assign(w.mul(w).mul(side).div(d2.div(C.w.mul(C.w)).add(1)));
              }).ElseIf(B.w.lessThan(1.5), () => {
                const along = dot(v, C.xyz).negate().toVar();
                const off = T.sqrt(max(d2.sub(along.mul(along)), 0));
                const t = saturate(along.div(A.w));
                k.assign(smoothstep(0.1, 0.5, off.div(max(along, 0).add(C.w))).oneMinus().mul(smoothstep(0, 1.5, along)).mul(t.oneMinus()));
              }).Else(() => {
                const cs = dot(L, C.xyz).negate();
                k.assign(smoothstep(C.w, mix(C.w, 1.0, 0.6), cs));
              });
              const face = saturate(dot(nrm, to).mul(0.75).add(0.3));
              const e = B.xyz.mul(k).toVar();
              sum.addAssign(e.mul(face));
              way.addAssign(to.mul(T.luminance(e).add(e.r).add(e.b).mul(face)));
            });
          });
          If(dot(way, way).greaterThan(1e-10), () => {
            const to = normalize(way).toVar();
            const nl = max(dot(nrm, to), 0.25);
            model.direct({ lightDirection: to, lightColor: sum.div(nl).min(vec3(40)).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: diff, directSpecular: spec } }, b);
            if (model instanceof THREE.PhysicalLightingModel) diff.addAssign(sum.mul(T.diffuseContribution.max(vec3(0)).sqrt().mul(0.5).add(0.04)).mul(0.5 / Math.PI));
          });
        });
        out.directDiffuse.addAssign(diff);
        out.directSpecular.addAssign(spec);
        return undefined as N;
      }
    })();
  }

  begin(view: THREE.Matrix4) { this.view = view; this.n = 0; }
  get full() { return this.n >= this.most; }
  add(kind: number, x: number, y: number, z: number, reach: number, r: number, g: number, b: number, dx: number, dy: number, dz: number, w: number) {
    if (this.n >= this.most || !this.view) return;
    const i = this.n++ * 3, a = this.at.set(x, y, z).applyMatrix4(this.view), d = this.dir.set(dx, dy, dz).transformDirection(this.view);
    this.rows[i].set(a.x, a.y, a.z, reach); this.rows[i + 1].set(r, g, b, kind); this.rows[i + 2].set(d.x, d.y, d.z, w);
  }
  end() { this.count.value = this.n; }
}
