import * as THREE from 'three/webgpu';
import { T, Fn, float, vec3, vec4, mix, max, clamp, saturate, step, dot, length, type N } from '../../tsl.ts';
import { INV_PI, arriving, gather, lum, safeNorm, skyRim, strandSheen, strands, sunRim, sunlit } from './light.ts';
import { pack, wore, type Graph, type Setup } from './shared.ts';

type Props = Record<string, N>;

class HairLight extends THREE.PhysicalLightingModel {
  P: Props; sunVis: N; s: Props = {};
  constructor(P: Props, sunVis: N) { super(); this.P = P; this.sunVis = sunVis; }
  override start(b: N) {
    const P = this.P, alb = max(T.diffuseContribution, 0.004).toVar(), q = vec4(P.q).toVar();
    this.s = { n: vec3(T.normalView).toVar(), V: vec3(T.positionViewDirection).toVar(), t: vec3(P.t).toVar(), alb, pig: alb.sqrt().toVar(),
      on: q.x, open: q.y, shift: q.z, straight: q.w, shine: float(P.shine).toVar(), lit: sunlit(b, this.sunVis) };
    super.start(b);
  }
  override direct(input: N) {
    const { L, C, vis, R } = arriving(input), s = this.s;
    const h = strands(s.t, s.n, s.V, L, s.shift, s.alb, s.pig, s.straight, vis), nl = dot(s.n, L);
    const out = mix(s.alb.mul(saturate(nl).mul(vis).mul(INV_PI)), h.diffuse.mul(mix(float(0.55), float(1), s.open)), s.on);
    R.directDiffuse.addAssign(out.mul(C));
    R.directSpecular.addAssign(h.spec.mul(C).mul(s.on.mul(s.shine)));
  }
  override indirect(b: N) {
    const c = b.context, R = c.reflectedLight, s = this.s, raw = max(c.irradiance, 0).toVar();
    const F = gather(raw, s.n, s.open, float(1), s.lit);
    const back = sunRim(s.n, s.V, s.open, s.lit).mul(s.pig.mul(0.6).add(0.06)).mul(s.on.mul(0.9 * INV_PI));
    const rim = skyRim(raw, s.n, s.V, s.open, float(1)).mul(s.pig.mul(0.5).add(0.1)).mul(s.on.mul(1.1 * INV_PI));
    R.indirectDiffuse.addAssign(F.irr.mul(s.open).mul(s.alb).mul(mix(float(1), float(1.15), s.on)).mul(INV_PI).add(rim).add(back));
    R.indirectSpecular.addAssign(F.key.mul(strandSheen(s.t, s.n, s.V, F.dir, s.pig)).mul(s.on.mul(s.shine).mul(s.open).mul(0.8)).mul(s.straight.mul(0.5).add(0.5)));
  }
}

export function hairGraph(tex: N, set: Setup, dress: (t: N) => N): Graph {
  const A = T.attribute('csA', 'vec4'), B = T.attribute('csB', 'vec4'), uv = T.uv(), texel = tex.sample(uv);
  const vFlow = T.varyingProperty('vec3', 'vCsFlow'), vH = T.varying(vec4(step(0.5, length(A.xyz)), A.w, B.x, B.y), 'vCsHair');
  const vCross = T.varying(mix(uv.x, uv.y, B.z), 'vCsCross');
  const P: Props = { t: T.property('vec3', 'csT'), q: T.property('vec4', 'csQ'), shine: T.property('float', 'csShine') };
  const info = wore('csHair');
  return { base: dress(texel), f0: T.vec2(0.025, 0.3), light: () => new HairLight(P, set.sunVis),
    carry: (turn) => vFlow.assign(T.transformNormalToView(turn(A.xyz.add(vec3(0, 1e-3, 0))))),
    finish(c) {
      const n = T.normalViewGeometry;
      const colorNode = Fn(() => {
        const px = uv.mul(info.x), lod = max(T.log2(max(max(length(px.dFdx()), length(px.dFdy())), 1)), 0).toVar();
        const pk = pack(uv), on = vH.x, open = saturate(vH.y.mul(mix(float(1), pk.ao, 0.6))).toVar();
        const rel = clamp(T.log2(lum(texel.rgb).add(0.01).div(lum(tex.sample(uv).bias(3).rgb).add(0.01))), -1, 1).toVar();
        const fib = T.fract(T.sin(T.floor(vCross.mul(info.x).mul(0.25)).mul(12.9898).add(vH.w.mul(78.2))).mul(4375.85)).sub(0.5).mul(saturate(lod.mul(-0.5).add(1.5))).toVar();
        P.t.assign(safeNorm(vFlow.sub(n.mul(dot(vFlow, n)))));
        P.q.assign(vec4(on, open, rel.mul(0.14).add(vH.w.sub(0.5).add(fib).mul(0.1)), vH.z));
        P.shine.assign(clamp(float(1.6).sub(T.select(pk.w.y.greaterThan(0), pk.rough, float(0.6))), 0.6, 1.3).mul(pk.ctl.z)
          .mul(mix(float(1), pk.b.mul(2), pk.orc)).mul(clamp(rel.mul(0.6).add(fib.mul(0.8)).add(1), 0.2, 1.8)).mul(mix(float(0.5), float(1), open)));
        const a = c.a.mul(lod.mul(0.15).add(1).mul(on).add(on.oneMinus()));
        return vec4(max(c.rgb, 0).mul(mix(float(1), open, 0.3)), a.sub(info.y).add(0.5));
      })();
      return { colorNode, normalNode: n, roughnessNode: float(0.7), metalnessNode: float(0),
        maskShadowNode: texel.a.greaterThan(0.55).and(vH.x.greaterThan(0.5)) };
    } };
}
