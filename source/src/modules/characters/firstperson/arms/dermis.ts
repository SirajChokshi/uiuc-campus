
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { AROUND, KEY, ROOM, exposure } from './surround.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, min, clamp, dot, normalize, pow, smoothstep, If } = T;

const INV_PI = 1 / Math.PI;
export const sat = (x: N): N => clamp(x, 0, 1);
export const lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
const sq = (x: N): N => x.mul(x);
const pow5 = (x: N): N => sq(sq(x)).mul(x);
const safeNorm = (v: N): N => normalize(v.add(vec3(1e-5, 3e-5, 2e-5)));
const toView = (v: N): N => T.cameraViewMatrix.mul(vec4(v, 0)).xyz;

export const SKIN = T.property('float', 'fpSkin'), NAIL = T.property('float', 'fpNail'), THIN = T.property('float', 'fpThin');
export const FUZZ = T.property('float', 'fpFuzz'), OPEN = T.property('float', 'fpOpen');
export const GLOSS = T.property('float', 'fpGloss'), SOFT = T.property('vec3', 'fpSoft');
export const CAST = T.property('float', 'fpCast');
export const SCATTER = T.uniform(1), LIFT = T.uniform(0);
export const ROSY = T.uniform(0);
export const TONE = T.uniform(0.2);
export const rosiness = (c: THREE.Color) => THREE.MathUtils.smoothstep(c.b / Math.max(c.g, 1e-3), 0.6, 0.8);

export const SKIN_F0 = 0.028, NAIL_F0 = 0.045;

function ggx(nh: N, nl: N, nv: N, a: N): N {
  const a2 = sq(a), d = sq(nh).mul(a2.sub(1)).add(1);
  return a2.mul(nl).mul(0.5 * INV_PI).div(sq(d).mul(mix(nl.mul(nv).mul(2), nl.add(nv), a).add(0.02)));
}

const spread = (x: N, w: N): N => {
  const q = sat(x.add(w).div(w.mul(2)));
  const soft = sq(q).mul(w);
  return mix(soft, max(x, 0), smoothstep(w.mul(0.6), w, x));
};

function bounced(ao: N, alb: N): N {
  const a = alb.mul(2.0404).sub(0.3324), b = alb.mul(-4.7951).add(0.6417), c = alb.mul(2.7552).add(0.6903);
  return min(max(a.mul(ao).add(b).mul(ao).add(c).mul(ao), vec3(ao)), 1);
}

const paleness = (alb: N): N => smoothstep(0.06, 0.4, lum(alb));

export class ArmLighting extends THREE.PhysicalLightingModel {
  private s: Record<string, N> = {};

  override start(builder: N) {
    const c = builder.context, world = !!c.envInside;
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    const inside = world ? float(c.envInside).toVar() : float(0);
    const night = world ? AROUND.x.mul(inside.oneMinus()).toVar() : float(0), rich = world ? float(AROUND.z).toVar() : float(0);
    const pale = paleness(alb).toVar(), scatter = SCATTER.mul(pale.mul(0.5).add(0.5)).mul(night.mul(-0.6).add(1)).toVar();
    const seen = mix(alb, vec3(dot(alb, vec3(0.2, 0.7, 0.1))), night.mul(0.15).add(inside.mul(0.08))).toVar();
    this.s = {
      n, V, alb, seen, inside, night, rich, pale, scatter, world: world ? 1 : 0,
      skin: float(SKIN).toVar(), nail: float(NAIL).toVar(), soft: vec3(SOFT).toVar(), open: sat(OPEN).toVar(), gloss: float(GLOSS).toVar(),
      nv: clamp(dot(n, V), 0.04, 1).toVar(), a: sq(T.roughness).toVar(),
      w: vec3(0.22, 0.09, 0.06).mul(THIN.mul(0.6).add(0.7).mul(scatter)).add(0.02).toVar(),
      vis: float(1).toVar(), sun: float(0).toVar(),
      exposed: world && exposure.node ? T.varying(float(exposure.node), 'vFpExposure') : float(1),
    };
    super.start(builder);
  }

  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor, reflectedLight: R, lightNode: node } = input, s = this.s, { n, V, skin, nail, open } = s;
    const key = !!node?.light?.isSunLight;
    if (key) {
      const base = vec3(node.baseColorNode ?? node.colorNode);
      s.sun.assign(smoothstep(0.6, 2.5, lum(base)));
      if (node.shadowNode && node.colorNode === node.shadowColorNode) s.vis.assign(sat(float(node.shadowNode)));
    }
    const C = (key ? vec3(lightColor).mul(CAST) : vec3(lightColor)).toVar();
    const nl = dot(n, L).toVar(), cavity = mix(1, open, 0.45);
    const rest = sat(float(1).sub(skin).sub(nail)).toVar();
    If(rest.greaterThan(0.01), () => {
      super.direct({ ...input, lightColor: C.mul(FUZZ.mul(-0.06).add(1)).mul(cavity).mul(rest) }, builder);
      const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
      const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
      const fibre = mix(vec3(lum(s.alb)), s.alb, 0.75).sqrt().mul(0.55).add(0.03);
      R.directDiffuse.addAssign(C.mul(fibre).mul(min(sheen, 1.2)).mul(FUZZ).mul(0.32).mul(cavity));
    });
    If(skin.add(nail).greaterThan(0.01), () => {
      const ns = dot(s.soft, L).toVar();

      const lam = spread(vec3(mix(nl, ns, 0.5), mix(nl, ns, 0.1), nl), s.w);
      const lit = min(lam.mul(lam.mul(0.45).add(0.67)), 1.15).toVar();
      const ease = float(1).div(max(lum(s.alb).mul(lit.g).sub(0.12), 0).mul(s.sun.mul(1.4)).add(1));
      const hold = smoothstep(0.3, 1, lit.g).mul(mix(float(-0.08), float(-0.16), s.pale)).add(1).mul(ease);
      const shade = mix(vec3(mix(float(1), open, 0.85)), bounced(mix(float(1), open, 0.85), s.alb), 0.6);

      const vivid = s.rich.mul(s.inside.oneMinus()), rosy = vivid.mul(ROSY);
      const warm = max(mix(vec3(lum(s.seen)), s.seen, s.night.oneMinus().mul(s.inside.oneMinus()).mul(mix(float(0.1), float(-0.15), rosy)).add(1)), 0)
        .mul(mix(mix(vec3(1.02, 1, 0.95), vec3(1.02, 1.03, 0.88), rosy), vec3(1), s.night));
      const deep = mix(vec3(1, 0.93, 0.9), vec3(1), sat(lit.g.mul(2).add(0.3).add(s.night)));
      const round = mix(float(0.78), float(1.06), smoothstep(0.1, 0.85, sat(dot(s.soft, V))));
      const d = warm.mul(lit).mul(deep).mul(shade).mul(round).mul(hold.mul(mix(float(1), float(0.92), vivid.mul(s.sun))).mul(s.night.mul(-0.3).add(1)).mul(s.inside.mul(-0.2).add(1)).mul(INV_PI));
      const back = sq(sat(dot(V, L.add(s.soft.mul(0.3)).negate())));
      const thru = vec3(1, 0.3, 0.16).mul(s.alb.r).mul(THIN.mul(back).mul(sat(ns.negate().add(0.2))).mul(s.scatter).mul(open).mul(0.35 * INV_PI));
      R.directDiffuse.addAssign(C.mul(d.add(thru).mul(skin).add(s.seen.mul(sat(nl).mul(INV_PI)).mul(shade).mul(nail))));

      const H = safeNorm(L.add(V)), nh = sat(dot(n, H)).toVar(), l = sat(nl).toVar(), f = pow5(sat(dot(V, H)).oneMinus()).toVar();
      const F = mix(float(SKIN_F0), float(0.5), f);
      const duo = ggx(nh, l, s.nv, s.a).mul(0.8).add(ggx(nh, l, s.nv, max(s.a.mul(0.65), 0.1)).mul(0.2)).mul(F).mul(s.gloss).mul(mix(1, open, 0.9));
      const sp = duo.mul(0.9).div(duo.mul(10).add(1)).mul(s.night.mul(-0.5).add(1)).mul(s.inside.mul(-0.3).add(1));
      const plate = ggx(nh, l, s.nv, s.a).mul(mix(float(NAIL_F0), float(0.8), f)).mul(open);
      R.directSpecular.addAssign(C.mul(sp.mul(skin).add(min(plate, 0.6).mul(nail))));
    });
  }

  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s, { n, V, inside, night } = s;
    super.indirect(builder);
    const nv = sat(dot(n, V)), rim = pow(nv.oneMinus(), 3);
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(mix(vec3(lum(s.alb)), s.alb, 0.8).sqrt()).mul(rim).mul(FUZZ).mul(0.33 * INV_PI));
    const up = toView(vec3(0, 1, 0)).toVar();

    If(s.skin.add(s.nail).greaterThan(0.01), () => {
      const irr = max(vec3(irradiance), 0).toVar(), l = lum(irr);
      const out = inside.oneMinus();
      const covered = s.vis.oneMinus().mul(s.sun).mul(out).toVar();
      const blue = sat(irr.b.sub(irr.r).div(l.add(1e-4)).mul(1.6)).mul(out).mul(night.oneMinus());
      const light = mix(mix(irr, vec3(l).mul(mix(vec3(1.05, 1, 0.93), vec3(1.1, 1.02, 0.84), s.rich)), blue.mul(mix(float(0.4), float(0.7), s.rich))), vec3(l).mul(vec3(1.08, 1, 0.92)), night.mul(0.8));

      const sky = s.world ? safeNorm(up.mul(0.85).add(toView(KEY.xyz).mul(0.45))) : safeNorm(vec3(-0.45, 0.75, 0.5));
      const D = safeNorm(mix(sky, toView(ROOM.xyz), inside)).toVar();
      const toward = dot(n, D).toVar();
      const contrast = mix(float(0.7), mix(float(0.8), float(0.3), ROOM.w), inside);
      const form = max(toward.mul(contrast).add(1), 0.3).mul(mix(float(0.8), float(1.05), smoothstep(0.1, 0.85, sat(dot(s.soft, V)))));

      const lift = LIFT.mul(mix(float(0.3), float(0.12), s.pale)).mul(night.oneMinus()).mul(out).mul(covered.oneMinus()).add(1);
      const level = mix(float(1), float(0.7), covered).mul(inside.mul(ROOM.w.oneMinus()).mul(-0.15).add(1)).mul(night.mul(0.1).add(1)).mul(lift).toVar();
      const occ = mix(vec3(s.open), bounced(s.open, s.alb), 0.5);

      const gain = form.mul(level).mul(INV_PI).toVar();
      let held: N = float(1);
      if (s.world && exposure.node) {
        const seenAt = max(l.mul(gain).mul(TONE).mul(s.exposed), 1e-4);
        const over = max(seenAt.sub(0.09), 0), eased = seenAt.sub(over).add(over.div(over.div(0.11).add(1))).div(seenAt);
        held = mix(float(1), eased, inside.mul(ROOM.w).mul(AROUND.x.oneMinus())).toVar();
      }
      const kept = max(mix(vec3(lum(s.seen)), s.seen, held.oneMinus().mul(0.4).add(1)), 0);
      const fill = light.mul(kept).mul(occ).mul(gain.mul(held));
      R.indirectDiffuse.assign(mix(R.indirectDiffuse, fill, sat(s.skin.add(s.nail))));

      const H = safeNorm(D.add(V)), nh = sat(dot(n, H));
      const wide = max(s.a, 0.25), lobe = ggx(nh, sat(toward), s.nv, wide).mul(mix(float(SKIN_F0), float(0.3), pow5(sat(dot(V, H)).oneMinus())));
      const around = mix(vec3(R.indirectSpecular), vec3(lum(R.indirectSpecular)), 0.3);
      const sheen = around.mul(0.25).mul(held).add(light.mul(lobe).mul(level).mul(held).mul(s.open).mul(0.55)).mul(s.gloss).mul(mix(float(1), s.open, 0.6));
      const plate = vec3(R.indirectSpecular).mul(0.6).add(light.mul(ggx(nh, sat(toward), s.nv, max(s.a, 0.12))).mul(0.08).mul(level).mul(s.open));
      R.indirectSpecular.assign(mix(mix(R.indirectSpecular, sheen, s.skin), plate, s.nail));
    });
  }
}
