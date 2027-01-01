import * as THREE from 'three/webgpu';
import { T, Fn, If, float, vec2, vec3, vec4, mix, min, max, clamp, abs, dot, smoothstep, saturate, uv, type N } from '../../tsl.ts';
import { QUIET, SMOOTHED, type Sharpening } from './tuning.ts';

const K = (n: N): N => n.toConst();
const luma = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
const read = (t: N, p: N): N => t.sample(p).level(0);
const u4 = (): N => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);

export class Look {
  readonly taps = u4();
  readonly amount = u4();

  set(w: number, h: number, s: Sharpening) {
    this.taps.value.set(s.x / w, s.y / h, -s.y / w, s.x / h);
    this.amount.value.set(s.gain, s.ease, 1 / s.limit, s.over);
  }
}

export function finish(src: N, weights: N, texel: N, look: Look): N {
  return Fn(() => {
    const st = K(uv()), a = look.amount;
    const here = K(read(weights, st).xz);
    const down = K(read(weights, st.add(vec2(0, texel.y))).g), right = K(read(weights, st.add(vec2(texel.x, 0))).a);
    const c = K(read(src, st).rgb), out = c.toVar(), mixed = float(0).toVar();
    If(dot(vec4(here, down, right), vec4(1)).greaterThanEqual(1e-5), () => {
      const ox = K(right.greaterThan(here.y).select(right, here.y.negate()));
      const oy = K(down.greaterThan(here.x).select(down, here.x.negate()));
      const o = K(abs(ox).greaterThan(abs(oy)).select(vec2(ox, 0), vec2(0, oy)));
      mixed.assign(abs(o.x.add(o.y)));
      out.assign(mix(c, read(src, st.add(T.sign(o).mul(texel))).rgb, mixed));
    });

    const d = K(look.taps.xy), e = K(look.taps.zw);
    const ring = K(vec4(luma(read(src, st.add(d)).rgb), luma(read(src, st.add(e)).rgb), luma(read(src, st.sub(d)).rgb), luma(read(src, st.sub(e)).rgb)));
    const l = K(luma(c));
    const lo = K(min(l, min(min(ring.x, ring.y), min(ring.z, ring.w)))), hi = K(max(l, max(max(ring.x, ring.y), max(ring.z, ring.w))));
    const range = K(hi.sub(lo));
    const k = smoothstep(...QUIET, range).mul(saturate(mixed.div(SMOOTHED).oneMinus())).mul(a.x).div(range.mul(a.y).add(1));
    const change = K(l.sub(dot(ring, vec4(0.25))).mul(k));
    const soft = change.div(abs(change).mul(a.z).add(1));
    return vec4(saturate(out.add(clamp(l.add(soft), lo.sub(a.w), hi.add(a.w)).sub(l))), 1);
  })();
}
