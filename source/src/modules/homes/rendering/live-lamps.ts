import * as THREE from 'three/webgpu';
import { T, type N } from '../hifi-reflect.ts';

const { vec3, float, max, saturate, dot, If, Loop, sqrt, inverseSqrt } = T;
const PBR = (THREE as N).PhysicalLightingModel?.prototype.direct;

const plain = (model: N, direct: N) => !!PBR && direct === PBR && !model.clearcoat && !model.iridescence && !model.anisotropy && !model.retroreflection && !model.diffuseRoughness;

export interface Lamps {
  count: N; at: N; col: N;
  hold: N; diffuse: N; specular: N;
}

export function liveLamps(b: N, model: N, direct: N, { count, at, col, hold, diffuse, specular }: Lamps, out: N) {
  const D = vec3(0).toVar(), S = vec3(0).toVar();
  if (!plain(model, direct)) {
    Loop(count, ({ i }: N) => {
      const p = at.element(i).toVar(), c = col.element(i).toVar(), d = p.xyz.sub(T.positionWorld).toVar(), d2 = dot(d, d).toVar();
      If(d2.lessThan(p.w.mul(p.w)), () => {
        const fall = saturate(d2.div(p.w.mul(p.w)).pow(2).oneMinus()), E = fall.mul(fall).div(d2.add(3)).mul(hold);
        direct.call(model, { lightDirection: d.div(max(sqrt(d2), 1e-3)).transformDirection(T.cameraViewMatrix).toVar(), lightColor: c.rgb.mul(E).toVar(), reflectedLight: { directDiffuse: D, directSpecular: S } }, b);
      });
    });
    out.directDiffuse.addAssign(D.mul(diffuse)); out.directSpecular.addAssign(S.mul(specular));
    return;
  }

  const N0 = T.normalWorld.toVar(), eye = T.positionViewDirection.transformDirection(T.cameraWorldMatrix).toVar();
  const nv0 = dot(N0, eye).toVar(), nv = saturate(nv0).toVar();
  const alpha = max(T.roughness, 0.045).pow2().toVar(), a2 = alpha.mul(alpha).toVar(), open = a2.oneMinus().toVar();
  const gv = sqrt(a2.add(open.mul(nv).mul(nv))).toVar();
  const f0 = T.specularColor, f90 = float(T.specularF90), fb = T.specularColorBlended;
  const keep0 = f0.oneMinus().toVar(), keep1 = f90.sub(f0).toVar(), rise = f90.sub(fb).toVar();
  const peak = a2.mul(0.5 / Math.PI).toVar();

  let gloss: { top: N; ga: N; gb: N; seen: N; inv: N; scale: N; sum: N } | null = null;
  if (model.sheen) {
    const g = T.sheen, r = T.sheenRoughness, r2 = r.mul(r).toVar(), ri = r.add(0.1).reciprocal().toVar();
    const ga = float(-1.9362).add(r.mul(1.0678)).add(r2.mul(0.4573)).sub(ri.mul(0.8469)).toVar();
    const gb = float(-0.6014).add(r.mul(0.5538)).sub(r2.mul(0.4670)).sub(ri.mul(0.1255)).toVar();
    const inv = r2.reciprocal().toVar();
    gloss = { top: max(max(g.r, g.g), g.b).toVar(), ga, gb, seen: saturate(T.exp(ga.mul(nv).add(gb))).toVar(), inv, scale: inv.add(2).mul(1 / (2 * Math.PI)).toVar(), sum: vec3(0).toVar() };
  }

  const each = (G: typeof gloss) => Loop(count, ({ i }: N) => {
    const p = at.element(i).toVar(), d = p.xyz.sub(T.positionWorld).toVar(), d2 = dot(d, d).toVar(), r2 = p.w.mul(p.w).toVar(), nd = dot(N0, d).toVar();
    If(d2.lessThan(r2).and(nd.greaterThan(0)), () => {
      const inv = inverseSqrt(max(d2, 1e-6)).toVar(), nl = nd.mul(inv).toVar();
      const q = d2.div(r2).toVar(), fall = q.mul(q).oneMinus().toVar();
      const E = col.element(i).rgb.mul(fall.mul(fall).mul(nl).div(d2.add(3))).toVar();
      const lv = dot(d, eye).mul(inv).add(1).toVar(), h = inverseSqrt(max(lv.mul(2), 1e-12)).toVar();
      const vh = saturate(lv.mul(h)).toVar(), nh = saturate(nl.add(nv0).mul(h)).toVar();
      const fr = T.exp2(vh.mul(-5.55473).sub(6.98316).mul(vh)).toVar();
      if (G) {
        const sin2 = max(nh.mul(nh).oneMinus(), 0.0078125);
        G.sum.addAssign(E.mul(T.pow(sin2, G.inv.mul(0.5)).mul(saturate(float(0.25).div(nl.add(nv).sub(nl.mul(nv)))))));
        E.mulAssign(G.top.mul(max(G.seen, saturate(T.exp(G.ga.mul(nl).add(G.gb))))).oneMinus());
      }
      D.addAssign(E.mul(keep0.sub(keep1.mul(fr))));
      const den = nh.mul(nh).mul(open).oneMinus().toVar();
      const vis = nl.mul(gv).add(nv.mul(sqrt(a2.add(open.mul(nl).mul(nl)))));
      S.addAssign(E.mul(fb.add(rise.mul(fr))).mul(peak.div(den.mul(den).mul(max(vis, 1e-6)))));
    });
  });

  If(hold.greaterThan(0), () => {
    if (!gloss) { each(null); return; }
    const G = gloss;
    If(G.top.greaterThan(0), () => { each(G); model.sheenSpecularDirect.addAssign(G.sum.mul(T.sheen).mul(G.scale).mul(hold)); }).Else(() => each(null));
  });
  out.directDiffuse.addAssign(D.mul(T.diffuseContribution).mul(float(diffuse).mul(hold).mul(1 / Math.PI)));
  out.directSpecular.addAssign(S.mul(model.multiScatteringCompensation).mul(float(specular).mul(hold)));
}
