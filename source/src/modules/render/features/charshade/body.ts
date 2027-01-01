import * as THREE from 'three/webgpu';
import { T, Fn, If, float, vec2, vec3, vec4, mix, max, min, clamp, abs, select, saturate, smoothstep, step, dot, length, normalize, type N } from '../../tsl.ts';
import { IRIS, KIND, RIGHT } from './dress.ts';
import { INV_PI, U, arriving, bounceAO, envBrdf, gather, ggx, lum, openness, pow5, safeNorm, skyRim, skyness, spread, sq, strandSheen, strands, sunRim, sunlit } from './light.ts';
import { pack, relief, wore, type Graph, type Setup } from './shared.ts';
import { K } from './tune.ts';

type Props = Record<string, N>;
const { cross, int } = T;

class BodyLight extends THREE.PhysicalLightingModel {
  P: Props; eyes: boolean; rich: boolean; hero: boolean; sunVis: N; s: Props = {};
  constructor(P: Props, eyes: boolean, set: Setup, hero = false) { super(); this.hero = hero; this.P = P; this.eyes = eyes; this.rich = set.rich; this.sunVis = set.sunVis; }

  override start(b: N) {
    const P = this.P, bent = b.material.normalNode, n = (bent ? normalize(vec3(P.n).add(vec3(bent).sub(T.materialNormal))) : vec3(P.n)).toVar(), V = vec3(T.positionViewDirection).toVar(), soft = vec3(P.soft).toVar();
    T.normalView.assign(n); T.normalWorld.assign(n.transformDirection(T.cameraWorldMatrix));
    const alb = max(T.diffuseContribution, 0).toVar(), what = vec4(P.what).toVar(), deep = vec4(P.deep).toVar();
    const pale = saturate(lum(alb).mul(2.5).add(0.45));
    const r = float(P.rough).toVar(), ao = openness(deep.z).toVar();
    const s: Props = this.s = {
      n, V, alb, soft, r, ao, a: sq(r).toVar(), sky: skyness(deep.w).toVar(), nv: clamp(dot(n, V), 0.03, 1).toVar(),
      skin: what.x, scatter: what.y, sheen: what.z, mane: what.w, thin: deep.x,
      f0: vec3(T.specularColorBlended).toVar(), f90: max(T.specularF90, T.metalness).toVar(),
      fiber: max(mix(vec3(lum(alb)), alb, 0.75), 0.0004).sqrt().toVar(),
      hole: mix(float(1), ao, K.cavity).toVar(),
    };
    s.lampKeep = mix(float(1), ao.mul(s.sky.mul(0.5).add(0.5)), K.local).toVar();
    s.mid = normalize(mix(n, soft, 0.35)).toVar();
    s.bare = smoothstep(0.6, 0.9, ao).toVar();
    s.w = vec3(K.scatterR, K.scatterG, K.scatterB).mul(deep.y.add(1).mul(what.y).mul(pale)).mul(s.bare.mul(0.8).add(0.2)).add(0.012).toVar();
    s.warm = mix(alb, alb.mul(mix(vec3(1), s.fiber.div(max(s.fiber.r, 0.05)), 0.35)), s.skin).toVar();
    s.calm = float(P.calm).toVar(); s.ahead = vec3(P.ahead).toVar();
    s.lit = sunlit(b, this.sunVis);
    if (this.rich) { const down = U.up.xyz.negate(); s.t = safeNorm(down.sub(soft.mul(dot(down, soft)))).toVar(); }
    if (this.eyes) {
      const e = vec4(P.eye).toVar();
      Object.assign(s, { eye: e.x, iris: e.y, lid: e.z, sunk: vec3(P.sunk).toVar(), ball: vec3(P.soft).toVar() });
    }
    super.start(b);
  }

  override direct(input: N, b: N) {
    const { L, C, vis, R, key } = arriving(input), s = this.s, { n, V, alb, nv, soft } = s;
    if (!key) { this.lamp(L, C, R); return; }
    const nl0 = dot(n, L).toVar(), nl = saturate(nl0).toVar(), H = safeNorm(L.add(V)).toVar(), nh = saturate(dot(n, H)).toVar();
    const F = mix(s.f0, vec3(s.f90), pow5(saturate(dot(V, H)).oneMinus()));
    const ns = dot(soft, L).toVar();
    const shade = mix(vec3(vis), vec3(mix(vis, vis.sqrt(), 0.4), vis, vis.mul(vis.mul(0.2).add(0.8))), saturate(s.scatter).mul(s.bare)).toVar(), keep = s.hole;
    let matte: N = saturate(nl0.add(s.sheen.mul(0.2)).div(s.sheen.mul(0.3).add(1)));
    if (this.hero) {
      const lv = dot(L, V).sub(nl0.mul(nv)), t = mix(float(1), max(nl, nv), step(0, lv));
      const rough = max(nl.mul(lv.mul(0.2).div(t.add(0.05)).add(0.825)), 0).mul(1.12);
      matte = mix(matte, rough, 0.6).mul(mix(float(0.93), float(1.05), nl));
    }
    const lit3 = spread(vec3(ns, dot(s.mid, L), nl0), s.w).toVar();
    const bright = smoothstep(0.08, 0.4, alb.g).mul(saturate(lit3.g)).mul(K.hold);
    const flesh = max(mix(vec3(lum(alb)), mix(s.warm, alb, saturate(lit3.g.mul(1.4).add(0.3))), bright.mul(0.35).add(1.05)), 0).mul(bright.mul(-0.25).add(0.93));
    const out = mix(alb, flesh, s.skin).mul(mix(vec3(matte), lit3, s.skin)).mul(shade).mul(INV_PI).toVar();

    if (this.sunVis && b.object?.receiveShadow) {
      const glow = s.thin.mul(saturate(ns.negate().add(0.2))).mul(saturate(dot(V, L.add(soft.mul(0.3)).negate()))).mul(smoothstep(0.7, 0.92, s.ao)).mul(s.lit).mul(U.key.w).toVar();
      const at = vec3(T.positionWorld).add(U.sunward.xyz.mul(0.12)).toVar();
      If(glow.greaterThan(0.03), () => { out.addAssign(min(alb.r, 0.5).add(0.04).mul(vec3(1, 0.32, 0.18)).mul(glow.mul(max(vis, this.sunVis(at))).mul(0.6 * INV_PI))); });
    }
    const one = ggx(nh, nl, nv, max(s.a, 0.02)).toVar();
    const lobe = this.rich ? mix(one, mix(one, ggx(nh, nl, nv, max(s.a.mul(0.5), 0.02)), K.tightShare).mul(K.skinSpec), s.skin) : one;
    const spec = F.mul(lobe).mul(mix(s.ao, float(1), 0.3)).toVar();
    const fuzz = sq(sq(nh).oneMinus()).mul(min(nl, 0.6)).div(nv.add(nl).add(0.25)).mul(s.sheen.mul(0.3)).mul(vis);
    out.addAssign(s.fiber.add(0.03).mul(fuzz));
    out.mulAssign(keep);
    const sp = spec.mul(keep).mul(vis).toVar();
    if (this.rich) If(s.mane.greaterThan(0.5), () => {
      const h = strands(s.t, n, V, L, float(0), alb, s.fiber, float(0.5), vis);
      out.assign(mix(h.diffuse, alb.mul(saturate(nl0.add(0.25).div(1.25)).mul(INV_PI)).mul(vis), 0.5).mul(keep));
      sp.assign(h.spec.mul(keep).mul(0.4));
    });

    if (this.eyes) this.eye(L, vis, out, sp);
    R.directDiffuse.addAssign(max(out, 0).mul(C));
    R.directSpecular.addAssign(min(max(sp, 0).mul(C), 60));
  }

  lamp(L: N, C: N, R: N) {
    const s = this.s, { n, V, alb, nv } = s, nl0 = dot(n, L).toVar(), nl = saturate(nl0).toVar(), nh = saturate(dot(n, safeNorm(L.add(V)))).toVar();
    const lit3 = spread(vec3(mix(nl0, dot(s.ahead, L).mul(0.6).add(0.25), s.calm.mul(K.socket))), s.w);
    const fuzz = sq(sq(nh).oneMinus()).mul(min(nl, 0.6)).div(nv.add(nl).add(0.25)).mul(s.sheen.mul(0.3));
    const out = alb.mul(mix(vec3(nl), lit3, s.skin)).mul(INV_PI).add(s.fiber.add(0.03).mul(fuzz)).mul(s.lampKeep).toVar();
    const sp = s.f0.mul(ggx(nh, nl, nv, max(s.a, 0.04))).mul(s.lampKeep).toVar();
    if (this.eyes) this.eye(L, float(1), out, sp);
    R.directDiffuse.addAssign(out.mul(C));
    R.directSpecular.addAssign(min(sp.mul(C), 60));
  }

  eye(L: N, vis: N, out: N, sp: N) {
    const s = this.s, { n, V, alb } = s;
    const ball = dot(s.ball, L).toVar(), seen = s.lid.mul(vis);
    const light = mix(saturate(ball.mul(0.65).add(0.35)), sq(saturate(dot(s.sunk, L).mul(0.9).add(0.35))).mul(K.caustic).add(0.2), s.iris);
    out.assign(mix(out, alb.mul(light).mul(seen.mul(0.8).add(0.04)).mul(INV_PI), s.eye));
    const g = saturate(dot(n, safeNorm(L.add(V.mul(1.8)))));
    const spot = smoothstep(0.9985, 0.9994, g).mul(K.glint).add(smoothstep(0.98, 1, g).mul(0.04)).mul(saturate(ball.add(0.4).mul(2)));
    sp.assign(mix(sp, vec3(spot.mul(vis).mul(s.lid.mul(0.6).add(0.4)).mul(mix(0.5, 1, s.iris))), s.eye));
  }

  override indirect(b: N) {
    const c = b.context, R = c.reflectedLight, s = this.s, { n, V, nv, alb } = s;
    const raw = max(c.irradiance, 0).toVar(), lit = s.lit;
    const calm = s.calm.mul(K.socket).toVar(), form = safeNorm(mix(mix(n, s.soft, 0.5), s.ahead, calm)).toVar();
    const F = gather(raw.mul(s.calm.mul(K.lift).add(1)), form, s.ao, s.sky, lit), sunny = lit.mul(U.key.w);
    const lend = mix(vec3(1), F.shape.mul(1.35), float(K.local).mul(0.6).mul(sunny.oneMinus())).toVar();
    R.directDiffuse.mulAssign(lend); R.directSpecular.mulAssign(lend);
    let ao3 = mix(bounceAO(s.ao, alb), vec3(0.24, 0.17, 0.15).mul(s.ao.oneMinus()).add(s.ao), s.skin.mul(0.6));
    if (b.material.aoNode) ao3 = ao3.mul(c.ambientOcclusion);
    const grey = lum(F.irr).toVar(), cool = saturate(F.irr.b.sub(F.irr.r).div(grey.add(1e-3)).mul(2.5)).mul(s.skin).mul(K.warmth);
    const out = mix(F.irr, grey.mul(vec3(1.1, 0.98, 0.9)), cool).mul(alb).mul(ao3).mul(INV_PI).toVar();
    if (this.hero) {
      const lean = clamp(dot(n, U.fill.xyz).mul(0.2).add(1.01), 0.85, 1.15);
      out.mulAssign(mix(float(1), lean.mul(1.08), sunny.mul(s.skin.oneMinus())));
    }
    const rim = sq(nv.oneMinus()), occ = saturate(sq(nv.add(s.ao)).sub(1).add(s.ao).add(s.r.mul(s.ao).mul(0.3))).toVar();
    out.addAssign(F.irr.mul(s.fiber).mul(sq(rim).add(rim.mul(0.12)).mul(s.sheen.mul(0.22 * INV_PI)).mul(occ)));
    out.addAssign(skyRim(raw, form, V, s.ao, s.sky).mul(s.fiber.mul(0.5).add(0.1)).mul(s.skin.mul(-0.35).add(1).sub(s.mane.mul(0.4))).mul(1.8 * INV_PI));
    out.addAssign(sunRim(form, V, s.ao, lit).mul(s.fiber.mul(0.6).add(0.08)).mul(0.9 * INV_PI));

    let spec: N = c.radiance.mul(envBrdf(s.f0, s.r, nv, s.f90)).mul(occ).mul(mix(float(0.6), float(1), s.sky)).mul(mix(float(1), float(0.55), s.skin));
    if (this.rich) {
      const L = F.dir, dome = ggx(saturate(dot(n, safeNorm(L.add(V)))), saturate(dot(n, L).add(0.1)), nv, max(s.a, 0.2));
      spec = spec.add(F.key.mul(dome).mul(s.f0).mul(s.skin.mul(0.1).add(0.15)).mul(occ));
    }
    const sp = vec3(spec).toVar();
    if (this.rich) If(s.mane.greaterThan(0.5), () => { sp.mulAssign(0.5).addAssign(F.key.mul(strandSheen(s.t, n, V, F.dir, s.fiber)).mul(occ).mul(0.35)); });
    if (this.eyes) {
      const up = dot(T.reflect(V.negate(), n), U.up.xyz), level = lum(raw).toVar();
      const band = mix(float(0.15), float(1), smoothstep(-0.15, 0.25, up));
      const fres = pow5(nv.oneMinus()).mul(0.6).add(0.035);
      const refl = mix(max(c.radiance, raw.mul(0.1)), raw.mul(2 * INV_PI), 0.4).mul(band.mul(fres)).mul(K.eyeRefl).mul(s.lid);
      const at = safeNorm(V.add(U.up.xyz.mul(0.8)).add(F.dir.mul(0.35)).add(vec3(-0.35, 0, 0)));
      const size = min(sq(T.positionView.z).mul(0.0008).add(0.0012), 0.012).toVar();
      const off = saturate(dot(n, safeNorm(at.add(V)))).oneMinus();
      const glint = saturate(off.div(size).oneMinus().mul(2)).mul(clamp(float(0.002).div(size), 0.5, 1)).mul(K.catchlight).mul(mix(0.25, 1, s.iris));
      sp.assign(mix(sp, refl.add(vec3(glint.mul(level))), s.eye));
      out.assign(mix(out, mix(raw, F.irr, 0.4).mul(alb).mul(s.lid).mul(1.15 * INV_PI), s.eye));
    }
    R.indirectDiffuse.addAssign(max(out, 0));
    R.indirectSpecular.addAssign(max(sp, 0));
    if (b.material.aoNode) this.ambientOcclusion(b);
    T.roughness.assign(max(T.roughness, mix(float(0.65), float(0), saturate(T.metalness))));
  }
}

export function bodyGraph(tex: N, set: Setup, eyes: boolean, dress: (t: N) => N, hero = false): Graph {
  const A = T.attribute('csA', 'vec4'), B = T.attribute('csB', 'vec4'), uv = T.uv(), rich = set.rich;
  const is = (k: number): N => step(abs(A.x.sub(k)), 0.5);
  const skinA = is(KIND.skin), eyeA = is(KIND.eye), maneA = is(KIND.hair), rest = skinA.add(eyeA).oneMinus();
  const vKind = T.varying(vec4(skinA, maneA, min(A.x, 7), B.w), 'vCsKind');
  const vTrait = T.varying(vec4(mix(float(1 / 0.03), A.y, rest), B.x.mul(rest), A.z.mul(eyeA.oneMinus()).add(eyeA), A.w.mul(eyeA.oneMinus()).add(eyeA)), 'vCsTrait');
  const vLook = T.varying(vec4(mix(float(0.14), B.y, rest).mul(eyeA.oneMinus()), B.z, A.y.mul(skinA), B.x), 'vCsLook');
  const P: Props = { what: T.property('vec4', 'csWhat'), deep: T.property('vec4', 'csDeep'), soft: T.property('vec3', 'csSoft'), n: T.property('vec3', 'csN'),
    rough: T.property('float', 'csRough'), metal: T.property('float', 'csMetal'), f0: T.property('vec2', 'csF0'), calm: T.property('float', 'csCalm'), ahead: T.property('vec3', 'csAhead') };

  let seen: N = tex.sample(uv), E: Props = {};
  const gaze = T.varyingProperty('vec4', 'vCsGaze'), fwd = gaze.xyz, vOil = gaze.w;
  const carry: Graph['carry'] = (turn) => gaze.assign(vec4(T.transformNormalToView(turn(vec3(0, 0, -1))), B.y.mul(skinA)));
  if (eyes) {
    const right = step(RIGHT / 2, A.y), vAt = T.varying(vec4(vec2(A.y.sub(right.mul(RIGHT)), A.z).mul(eyeA), eyeA, right.mul(eyeA)), 'vCsEye');
    const vLid = T.varying(vec4(B.xyz, A.w).mul(eyeA), 'vCsLid');
    const f = safeNorm(fwd), r = safeNorm(cross(f, U.up.xyz)), u = cross(r, f), o = vAt.xy, d = length(o);
    const lean = r.mul(o.x).add(u.mul(o.y)), round = vLid.z, iris = smoothstep(IRIS * 0.9, IRIS * 1.08, d).oneMinus().mul(round);
    const ball = normalize(lean.add(f.mul(max(sq(d).oneMinus(), 0.03).sqrt())));
    const coat = normalize(mix(ball, normalize(lean.mul(1.7).add(f)), smoothstep(IRIS * 0.85, IRIS * 1.3, d).oneMinus().mul(round)));
    if (rich) {
      const V = T.positionViewDirection, bent = T.refract(vec3(dot(V, r), dot(V, u), dot(V, f)).negate(), normalize(vec3(o.mul(1.5), 1)), 1 / 1.376);
      const move = bent.xy.div(max(bent.z.negate(), 0.4)).mul(saturate(sq(d.div(IRIS * 1.05)).oneMinus()).mul(iris).mul(K.irisDepth));
      const J = mix(wore('csEyeL'), wore('csEyeR'), vAt.w);
      seen = tex.sample(uv.add(vec2(dot(J.xy, move), dot(J.zw, move)))).grad(uv.dFdx(), uv.dFdy());
    }
    Object.assign(P, { eye: T.property('vec4', 'csEye'), sunk: T.property('vec3', 'csSunk') });
    const lid = mix(float(1), float(K.lid), smoothstep(-0.2, 1.0, vLid.y)).mul(mix(float(1), float(0.6), smoothstep(0.6, 1.1, length(vLid.xy))));
    E = { w: vAt.z, iris, lid: lid.mul(mix(float(1), vLid.w, 0.5)), ball, coat, sunk: normalize(f.sub(lean.mul(1.4))) };
  }

  const ctl = wore('csCtl'), scale = wore('csScale');
  return { base: dress(seen), carry, f0: P.f0, light: () => new BodyLight(P, eyes, set, hero),
    finish(c) {
      const colorNode = Fn(() => {
        const skin = vKind.x, mane = vKind.y, pk = pack(uv), n0 = T.normalViewGeometry;
        const alb = max(c.rgb, 0).toVar(), l = lum(alb).toVar();
        const fleshy = smoothstep(0, 0.18, alb.r.sub(alb.g).div(alb.r.add(0.02))).mul(smoothstep(0.004, 0.03, l)).toVar();
        const fine = relief(uv).toVar(), curve = vLook.w.mul(skin);
        let slope: N = fine, grain: N = float(0), rvar: N = float(0);
        if (rich && set.micro) {
          const k = smoothstep(1.5, 4.5, T.positionView.z.negate()).oneMinus().mul(ctl.x).mul(mane.oneMinus()).toVar();
          const m = T.texture(set.micro(), uv.mul(vTrait.x.mul(scale.z))).depth(int(vKind.z.add(0.5))).toVar();
          const amt = mix(vLook.x, float(K.pore), skin).mul(k).toVar(), h = m.z.sub(0.5).toVar();
          slope = fine.add(m.xy.sub(0.5).mul(2).mul(amt));
          grain = h.mul(0.3).mul(min(amt.mul(4), 1));
          rvar = h.mul(-0.15).add(m.w.sub(0.5).mul(0.12)).mul(mane.oneMinus());
          if (hero) {
            const cloth = saturate(vTrait.y.mul(3)).mul(skin.oneMinus()).mul(mane.oneMinus()).mul(ctl.x);
            const seen = smoothstep(5, 9, T.positionView.z.negate()).oneMinus().mul(cloth).toVar();
            const bp = T.varying(T.positionGeometry, 'vCsBind'), at = vec2(bp.x.add(bp.z.mul(0.8)), bp.y.add(bp.z.mul(0.35)));
            const w = T.texture(set.micro(), at.mul(min(vTrait.x, 33).mul(0.35))).depth(int(vKind.z.add(0.5))).toVar();
            slope = slope.add(w.xy.sub(0.5).mul(seen.mul(0.7)));
            grain = grain.add(w.z.sub(0.5).mul(seen.mul(0.9)));
          }
        }
        const nm = (xy: N): N => T.normalMap(vec3(xy, max(dot(xy, xy).oneMinus(), 0.05).sqrt()).mul(0.5).add(0.5));
        const nn = vec3(nm(vec2(slope))).toVar(), bent = normalize(mix(n0, nm(fine), 0.6)).toVar();
        const r0 = select(vKind.w.greaterThan(0.01), vKind.w, pk.rough).toVar();

        const tone = smoothstep(0.06, 0.4, l).toVar();
        const sr = clamp(mix(float(K.skinRough), r0, 0.6).sub(vOil.mul(K.oil)).add(tone.oneMinus().mul(0.06)).add(max(curve.negate(), 0).mul(0.1)).add(fleshy.oneMinus().mul(0.15)), 0.4, 0.8);
        const calm = vLook.y.mul(skin).toVar();
        const ro = clamp(mix(max(r0, vLook.y), sr, skin).add(rvar), 0.08, 1).toVar();
        const sc = min(ctl.y.mul(mix(float(1), pk.b, pk.orc)).mul(fleshy.mul(0.75).add(0.25)).mul(skin), 1.6).toVar();
        const fuzz = min(vTrait.y.mul(mix(float(1), pk.b.mul(2), pk.orc)).mul(ctl.z), 1.6).toVar();
        P.what.assign(vec4(skin, sc, fuzz, mane));
        P.deep.assign(vec4(saturate(vLook.z.sub(0.2).mul(1.25)).mul(min(sc, 1)), max(curve, 0), saturate(vTrait.z.mul(mix(float(1), pk.ao, mix(float(hero ? 0.4 : 0.7), calm.mul(-0.35).add(0.5), skin)))), vTrait.w));
        P.f0.assign(vec2(mix(mix(float(0.04), float(0.022), min(fuzz, 1)), mix(float(K.darkSpec), float(1), tone).mul(K.skinF0), skin), mix(mix(float(1), float(0.35), min(fuzz, 1)), mix(float(0.45), float(0.7), tone), skin)));
        P.metal.assign(pk.b.mul(scale.w).mul(skin.oneMinus()));
        const col = max(mix(vec3(l), alb, mix(float(1), float(K.sat), skin)), 0).mul(grain.add(1)).toVar();
        P.soft.assign(bent); P.calm.assign(calm); P.ahead.assign(fwd);
        if (eyes) {
          const white = alb.mul(vec3(1, 0.97, 0.95)).mul(float(1).div(max(l.sub(0.15), 0).mul(2.6).add(1)));
          col.assign(mix(col, mix(white, max(mix(vec3(l), alb, 1.2).mul(0.9), 0), E.iris), E.w));
          nn.assign(normalize(mix(nn, E.coat, E.w)));
          ro.assign(mix(ro, float(0.06), E.w));
          P.soft.assign(normalize(mix(bent, E.ball, E.w)));
          P.eye.assign(vec4(E.w, E.iris, E.lid, 0));
          P.sunk.assign(E.sunk);
        }
        P.n.assign(nn); P.rough.assign(ro);
        return vec4(col, 1);
      })();
      const g = T.normalWorldGeometry, away = saturate(float(1).sub(dot(g, U.sunward.xyz).mul(1.6)));
      const receivedShadowPositionNode = T.positionWorld.add(g.mul(vKind.x.mul(0.015).add(0.012).mul(away.add(0.2))));
      return { colorNode, roughnessNode: P.rough, metalnessNode: P.metal, receivedShadowPositionNode };
    } };
}
