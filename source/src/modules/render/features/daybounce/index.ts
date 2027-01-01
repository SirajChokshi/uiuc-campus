import { luminance, type RGB } from '../../atmosphere.ts';
import { gatherAway } from '../../budget/daycpu/away.ts';
import { defineFeature, type Feature } from '../../features.ts';
import { T, clamp, dot, float, max, mix as blend, pow, saturate, smoothstep, u2, u3, uf, vec2, vec3, vec4, type N } from '../../tsl.ts';
import type { Field } from '../gi/field.ts';
import { SIZE, SPAN } from '../gi/grid.ts';
import type { Found, Lookup } from '../gi/lookup.ts';
import { DAYBOUNCE_STRENGTH, LOOK, balance, mix, doorLight, outdoors, sunTint, tint, weight } from './balance.ts';
import { HIGH, LOW } from './gather.ts';
import { WALLS, wallsFill } from './walls.ts';

const set = (u: N, c: ArrayLike<number>, k = 1) => u.value.set(c[0] * k, c[1] * k, c[2] * k);
const MOVERS = new Set(['character', 'crowd', 'vehicles']);
const GI_GAIN = 2, PLAIN = 2, PLAIN_FLOORS = 1.2;

type Kind = 'solid' | 'mover' | 'grass';
function kindOf(b: N): Kind {
  const o = b.object;
  if (o?.name === 'nature:grass') return 'grass';
  if (o?.isSkinnedMesh || b.material.userData?.weather === 'moving') return 'mover';
  for (let p = o; p; p = p.parent) if (MOVERS.has(p.name)) return 'mover';
  return 'solid';
}

export default defineFeature({
  name: 'daybounce',
  order: 21,
  on: ['high', 'ultra'],
  create(h) {
    if (DAYBOUNCE_STRENGTH <= 0) return null;
    const maps: { field: Field; look: Lookup } | undefined = h.shared.giMaps;
    let w = 0, kind: Kind = 'solid';
    const hold = wallsFill(h.ctx.config.params.get('fx')), bearing = u2(1, 0);
    const held = (was: number, now: number) => mix(was, now, hold);
    let any: { mover: N; leaf: N; pale: N } | null = null;
    const now = (h.shared.dayFill = { w: 0, hold });
    const axis = u2();
    const walls = uf(1), rise = uf(0), lean = u3();
    const glow = u3(), cap = uf(1), on = uf(0), ground = u3(1, 0, 0), foot = uf(0);

    const bounce = ({ n, st, s, climb, fade }: Found): N => {
      const A = maps!.field.atlas;
      const at = clamp(st.add(n.xz.mul(1 / SPAN)), vec2(0.5 / SIZE), vec2(1 - 0.5 / SIZE)).toVar();
      const v: N = blend(A.sample(2, at), A.sample(3, at), saturate(climb.sub(LOW - 0.8).div(HIGH - LOW))).toVar();
      const x = blend(v.y, v.x, T.step(0, n.x)), z = blend(v.w, v.z, T.step(0, n.z));
      const firm = hold > 0 && kind === 'solid' ? (any ? saturate(on).mul(hold).mul(any.mover.add(any.leaf).oneMinus()) : saturate(on).mul(hold)) : null;
      const under = firm ? blend(1.6, WALLS.under, firm) : 1.6;
      const over = firm ? blend(0.5, WALLS.over, firm) : 0.5;
      const around = dot(v, vec4(0.25)).mul(saturate(n.y.negate()).mul(under).add(saturate(n.y).mul(s.x).mul(over)));
      const e = x.mul(n.x.mul(n.x)).add(z.mul(n.z.mul(n.z))).add(around).toVar();
      const shaped = e.mul(clamp(pow(e.div(LOOK.pivot).add(0.05), on.mul(LOOK.contrast - 1)), 0.3, 2.5));
      return glow.mul(shaped.mul(fade).mul(smoothstep(HIGH, HIGH + 30, climb).mul(0.7).oneMinus()));
    };

    const capped = (add: N): N => { const l = T.luminance(add).div(cap); return add.div(l.mul(l).add(1).sqrt()); };

    const finish = (n: N, sky: N, more: N, f: Found | null, leaf: N | null, hide: N): N => {
      const ease = leaf ? LOOK.leaf : kind === 'mover' ? LOOK.mover : kind === 'grass' ? 0 : 1;
      let gain: N = vec3(walls.add(rise.mul(n.y))).add(lean.mul(dot(n.xz, axis)));
      const street = (light: N): N => blend(light, vec3(T.luminance(light)), ground.z).mul(ground.x.add(ground.y.mul(hide)));
      if (!f) return street(sky.mul(gain)).add(capped(more));
      if (any) {
        const { mover: mv, leaf: lf } = any, sd = mv.add(lf).oneMinus().toVar();
        const open = clamp(dot(f.s.zw, n.xz).mul(f.ks).mul(f.fade).mul(on.mul(LOOK.open)).oneMinus(), 0.6, 1.4);
        const g = vec3(gain).mul(open).toVar(), ease = mv.mul(LOOK.mover).add(lf.mul(LOOK.leaf)).add(sd).toVar();
        const k = f.flat.mul(on).mul(sd).toVar();
        const sunk = smoothstep(0, LOOK.footHeight, f.climb).oneMinus().mul(f.flat).mul(f.fade).mul(foot).mul(sd).oneMinus();
        const lit = sky.mul(blend(vec3(1), g, ease)).mul(sunk).toVar();
        const light = blend(lit, street(lit), saturate(n.y).mul(f.flat.oneMinus()).mul(sd)).toVar();
        const kept = blend(1, LOOK.moverBounce / LOOK.bounce, saturate(on).mul(mv));
        const fill = blend(light, vec3(T.luminance(light)), saturate(k.mul(LOOK.calm))).toVar(), add0 = more.mul(ease).mul(kept).toVar();
        const whole = blend(1, LOOK.moverFill, saturate(on).mul(mv));
        if (hold <= 0) return fill.add(capped(add0)).mul(whole);
        const t: N = saturate(on).mul(hold).mul(sd).toVar();
        const cast: N = smoothstep(WALLS.from, WALLS.to, dot(n.xz, bearing)).mul(t).toVar();
        const level: N = k.mul(held(0, WALLS.level - 1)).add(1).toVar();
        const skyGain = k.mul(held(0, WALLS.sky - 1)).add(1).mul(cast.mul(WALLS.cast).oneMinus()).mul(saturate(n.y.negate()).mul(t).mul(WALLS.soffit).oneMinus());
        const sky0 = fill.mul(skyGain).toVar(), add: N = add0.mul(blend(1, WALLS.bounce, t)).mul(cast.mul(WALLS.castBounce).oneMinus()).toVar();
        const limit = cap.mul(blend(1, WALLS.cap, t)).toVar();
        const l0 = T.luminance(add.mul(level)).div(limit), l1 = T.luminance(add).div(limit);
        const out = sky0.mul(level).add(add.mul(level).div(l0.mul(l0).add(1).sqrt())).toVar();
        const pale = sky0.add(add.mul(t.mul(1 - WALLS.pale).oneMinus()).div(l1.mul(l1).add(1).sqrt()));
        any.pale.assign(T.luminance(pale).div(max(T.luminance(out), 1e-4)));
        return out.mul(whole);
      }
      gain = gain.mul(clamp(dot(f.s.zw, n.xz).mul(f.ks).mul(f.fade).mul(on.mul(LOOK.open)).oneMinus(), 0.6, 1.4));
      if (kind === 'mover' && !leaf) {
        const held = blend(1, LOOK.moverBounce / LOOK.bounce, saturate(on));
        return sky.mul(blend(vec3(1), gain, ease)).add(capped(more.mul(held))).mul(blend(1, LOOK.moverFill, saturate(on)));
      }
      if (ease < 1) return sky.mul(blend(vec3(1), gain, ease)).add(capped(more.mul(ease)));
      const A = vec3(T.diffuseContribution).toVar(), alb = T.luminance(A).toVar(), k = f.flat.mul(on).toVar();

      const slope = hold > 0 ? k.mul(blend(held(LOOK.dark, WALLS.dark), LOOK.dark, T.step(0.2, alb))) : k.mul(LOOK.dark);
      const lift = clamp(pow(float(0.2).div(max(alb, 0.04)), slope), 0.85, 1.5);
      const red = saturate(A.x.sub(A.y).div(max(A.x, 0.02)).sub(0.15).mul(2.5)).mul(k);
      const steady = blend(vec3(1), vec3(0.87, 1.04, 1.0), red).mul(lift).toVar();
      const sunk = smoothstep(0, LOOK.footHeight, f.climb).oneMinus().mul(f.flat).mul(f.fade).mul(foot).oneMinus();
      const lit = sky.mul(gain).mul(sunk).toVar();
      const light = blend(lit, street(lit), saturate(n.y).mul(f.flat.oneMinus())).toVar();
      const fill = blend(light, vec3(T.luminance(light)), saturate(k.mul(LOOK.calm))).mul(steady);
      if (hold <= 0) return fill.add(capped(more.mul(steady)));
      const t: N = saturate(on).mul(hold).toVar();
      const cast: N = smoothstep(WALLS.from, WALLS.to, dot(T.normalWorldGeometry.xz, bearing)).mul(t).toVar();
      const stone: N = smoothstep(WALLS.paleFrom, WALLS.paleTo, alb).toVar();
      const level: N = stone.oneMinus().mul(k).mul(held(0, WALLS.level - 1)).add(1).toVar();
      const skyGain = k.mul(held(0, WALLS.sky - 1)).add(1).mul(level).mul(cast.mul(WALLS.cast).oneMinus()).mul(saturate(n.y.negate()).mul(t).mul(WALLS.soffit).oneMinus());
      const pale: N = stone.mul(t).mul(1 - WALLS.pale).oneMinus().toVar();
      const add: N = more.mul(steady).mul(pale).mul(level).mul(blend(1, WALLS.bounce, t)).mul(cast.mul(WALLS.castBounce).oneMinus()).toVar();
      const l = T.luminance(add).div(cap.mul(blend(1, WALLS.cap, t)).mul(pale));
      return fill.mul(skyGain).add(add.div(l.mul(l).add(1).sqrt()));
    };

    if (maps) {
      maps.field.gatherWith(gatherAway);
      maps.look.shape = { bounce, finish };
    }

    const feature: Feature = {
      surface(b) { kind = kindOf(b); any = b.context.lcProbe?.any ?? null; },
      solve(s) {
        const p = s.weather, y = h.env.sunDirection.y;
        const full = DAYBOUNCE_STRENGTH * weight(y, p.sun, s.deck, p.fog);
        w = now.w = full * outdoors(s);
        h.shared.doorLight = doorLight(luminance(s.direct), s.ambient, y, w, full, s.indoors);
        if (w <= 0) return;
        h.post.u.aoPower.value *= mix(1, LOOK.occlusion, w);
        const [ks, kf] = balance(luminance(s.direct), s.ambient, y, w);
        const t = sunTint(w);
        const d: RGB = [s.direct[0] * t[0] * ks, s.direct[1] * t[1] * ks, s.direct[2] * t[2] * ks];
        const L = h.sun.light, I = Math.max(d[0], d[1], d[2], 1e-5);
        L.color.setRGB(d[0] / I, d[1] / I, d[2] / I); L.intensity = I;
        s.direct = d;
        s.ambient *= kf;
        s.ground = [s.ground[0] * kf, s.ground[1] * kf, s.ground[2] * kf];
        const U = h.env.uniforms as Record<string, N>;
        set(U.lightColor, d); U.ambientColor.value.multiplyScalar(kf);
      },
      preRender() {
        const s = h.state, K = s.keyDir, d = s.direct;
        const fill = Math.PI * Math.max(luminance(s.skyLight) * h.ctx.scene.environmentIntensity, 1e-3);
        const hl = Math.hypot(K.x, K.z) || 1, x = K.x / hl, z = K.z / hl, c = Math.cos(LOOK.turn), sn = Math.sin(LOOK.turn);
        axis.value.set(x * c - z * sn, x * sn + z * c);
        bearing.value.set(x, z);
        const side = mix(1, LOOK.walls, w), T3 = LOOK.leanTint, g = w * side;
        walls.value = side; rise.value = 1 - side; on.value = w; foot.value = LOOK.foot * w; ground.value.set(mix(1, LOOK.ground, w), LOOK.between * w, LOOK.groundCalm * w); cap.value = fill * LOOK.cap;
        lean.value.set((LOOK.lean + T3[0]) * g, (LOOK.lean + T3[1]) * g, (LOOK.lean + T3[2]) * g);
        if (!maps) return;
        const q = maps.look, hg = q.highGain.value, dl = luminance(d);
        const sun = q.bouncing.value > 0 ? luminance([hg.x, hg.y, hg.z]) / GI_GAIN : 0;
        if (sun <= 0 || dl <= 0) { glow.value.set(0, 0, 0); return; }
        const a = tint(d, 0.6), b = tint(LOOK.warm, 1), col: RGB = [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
        set(glow, col, sun * mix(PLAIN, LOOK.bounce, w));
        const X = maps.field.axes, fl = sun * mix(PLAIN_FLOORS, LOOK.floors, w);
        set(q.axisA, col, fl * (X[0] + X[1] + X[2])); set(q.axisB, col, fl * (X[3] + X[4] + X[5]));
      },
    };
    if (!maps) feature.ambient = (b) => {
      const c = b.context, n = vec3(T.normalWorld);
      c.irradiance.mulAssign(vec3(walls.add(rise.mul(n.y))).add(lean.mul(dot(n.xz, axis))));
    };
    return feature;
  },
});
