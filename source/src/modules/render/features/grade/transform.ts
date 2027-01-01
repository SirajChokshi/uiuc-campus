import { T, vec2, vec3, mix, max, min, clamp, smoothstep, saturate, dot, pow, u2, u3, uf, type N } from '../../tsl.ts';
import { PREVIEW_EV } from './authored.ts';
import type { CineLook } from './cinelook.ts';
import { withWalls } from './daywalls.ts';
import { GREY, type Grade } from './model.ts';
import { withTone } from './tone.ts';
import { CURVE, DITHER, LIFT, NIGHT_FADE } from './tuning.ts';

const rows = (m: number[][], v: N): N => vec3(dot(v, vec3(...m[0])), dot(v, vec3(...m[1])), dot(v, vec3(...m[2])));
const peak = (v: N): N => max(v.x, max(v.y, v.z));
const low = (v: N): N => min(v.x, min(v.y, v.z));

const TO_LMS = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]];
const LIGHTNESS = [0.2104542553, 0.793617785, -0.0040720468];
const TO_RGB = [[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.707614701]];
const decode = (v: N): N => { const k = vec3(v).toVar(); return rows(TO_RGB, k.mul(k).mul(k)).toVar(); };
const tint = (u: N, [a, b]: [number, number]) => u.value.set(0.3963377774 * a + 0.2158037573 * b, -0.1055613458 * a - 0.0638541728 * b, -0.0894841775 * a - 1.291485548 * b).multiplyScalar(2);

export class Transform {
  private balance = u3(1, 1, 1);
  private curve = u3(1.5, 1, 0.1);
  private sat = uf(1);
  private lift = u2(0, 0);
  private dim = u2(1, 0);
  private shadow = u3();
  private high = u3();
  private preview = uf(0);
  cine?: CineLook;
  walls = 0;

  set(g: Grade) {
    if (this.cine) g = withWalls(withTone(g, this.cine.tone), this.walls * this.cine.tone);
    this.balance.value.fromArray(g.gains);
    this.curve.value.fromArray(g.curve);
    this.preview.value = g.preview;
    if (this.cine) this.cine.amount.value = g.cine;
    this.sat.value = g.sat; this.lift.value.set(g.lift, GREY + g.liftFrom);
    this.dim.value.set(1 + (NIGHT_FADE.chroma - 1) * g.scotopic, g.vignette);
    tint(this.shadow, g.shadow); tint(this.high, g.high);
  }

  falloff(st: N): N { const d = st.sub(0.5).mul(vec2(1.6, 1.2)).toVar(); return dot(d, d).mul(this.dim.y).negate(); }

  apply(c: N): N {
    const rgb = max(c.mul(this.balance), 0).toVar();
    const y = T.luminance(rgb).toVar(), top = peak(rgb).sub(y).toVar();
    const t = saturate(T.log2(max(y.add(top.mul(CURVE.peak)), 1e-6)).sub(GREY + CURVE.fade[0]).div(CURVE.fade[1] - CURVE.fade[0])).toVar();
    const fade = pow(t.mul(t).mul(t.mul(-2).add(3)).oneMinus(), CURVE.fadeCurve).toVar();
    const n = max(y.add(top.mul(fade).mul(CURVE.peak)), 1e-6).toVar();
    const deep = this.lift.y.sub(T.log2(n)).toVar(), knee = max(min(deep.add(LIFT.knee), 2 * LIFT.knee), 0).toVar();
    const eased = knee.mul(knee).mul(0.25 / LIFT.knee).add(max(deep.sub(LIFT.knee), 0));
    const m = n.mul(T.exp2(min(eased.mul(this.lift.x), LIFT.most)));
    const toe = pow(min(m, CURVE.grey * CURVE.white), this.curve.x).toVar();
    const gain = min(toe.div(pow(toe, CURVE.shoulder).mul(this.curve.y).add(this.curve.z)), 1).div(n);

    const lms = pow(max(rows(TO_LMS, rgb.mul(gain)), 0), vec3(1 / 3)).toVar();
    const grey = dot(lms, vec3(...LIGHTNESS)).toVar();
    const off = lms.sub(grey).toVar();
    const vivid = saturate(peak(off).sub(low(off)).div(max(grey, 1e-3)).mul(2.5));
    const chroma = this.sat.sub(1).mul(vivid.mul(-CURVE.vibrance).add(1)).add(1)
      .mul(fade).mul(mix(this.dim.x, 1, smoothstep(NIGHT_FADE.from, NIGHT_FADE.to, grey)));
    const cast = mix(this.shadow, this.high, smoothstep(0.3, 0.8, grey)).mul(grey).mul(fade);
    const rich = off.mul(chroma).toVar();
    this.cine?.colour(rich, grey);
    const tinted = rich.add(cast).toVar(), L = min(grey, 1).toVar();

    const reach = (o: N, l: N) => {
      const d = o.sub(l).toVar();
      return max(max(peak(d).div(max(l.oneMinus(), 1e-5)), low(d).negate().div(max(l, 1e-5))), 1e-5).toVar();
    };
    const r = reach(decode(tinted.add(L)), L.mul(L).mul(L));
    const e = max(r.sub(CURVE.knee), 0).div(1 - CURVE.knee).toVar();
    const o = decode(tinted.mul(min(r, CURVE.knee).add(e.div(e.add(1)).mul(1 - CURVE.knee)).div(r)).add(L)).toVar();
    const l = saturate(T.luminance(o)).toVar();
    const s = T.sRGBTransferOETF(saturate(o.sub(l).div(max(reach(o, l), 1)).add(l))).toVar();
    T.If(this.preview.greaterThan(0), () => {
      const seen = T.acesFilmicToneMapping(rgb, 2 ** -PREVIEW_EV).toVar(), grey1 = T.luminance(seen).toVar();
      s.assign(mix(s, T.sRGBTransferOETF(saturate(mix(vec3(grey1), seen, this.sat))), this.preview));
    });

    const noise = T.interleavedGradientNoise(T.screenCoordinate.xy).add(T.interleavedGradientNoise(T.screenCoordinate.yx.add(vec2(47, 17)))).sub(1);
    const room = min(s, s.oneMinus()).mul(255).min(DITHER);
    return s.add(room.mul(noise).div(255));
  }
}
