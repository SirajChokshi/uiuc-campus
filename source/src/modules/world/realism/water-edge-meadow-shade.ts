import * as TSL from 'three/tsl';

type N = any;
const { If, float, step, abs, vec2, vec3, mix, max, smoothstep, saturate, texture } = TSL as N;

export function meadowShare(tint: N, bias: N, fine: N) {
  const k = saturate(tint.r.div(max(tint.g, 0.05)).sub(1.04).div(0.24)).mul(step(abs(bias.sub(1)), 0.5)).mul(step(0.6, tint.g)).toVar();
  return smoothstep(0.35, 0.65, k.add(fine.g.sub(0.5).mul(0.5).add(fine.a.sub(0.5).mul(0.3)).mul(smoothstep(0, 0.2, k)))).toVar();
}

export const meadowDry = (share: N, mid: N, fine: N) => share.mul(mix(0.3, 0.65, smoothstep(0.2, 0.8, mid.r.mul(0.6).add(fine.r.mul(0.4)))));

export function meadowShade(e: { share: N; col: N; ao: N; bump: N; hgt: N; mid: N; fine: N; noise: unknown; p: N; dx: N; dy: N; dist: N }) {
  const { share, col, ao, bump, hgt, mid, fine } = e;
  If(share.greaterThan(0.001), () => {
    const S = vec2(1 / 1.1, 1 / 3.2), turn = (v: N) => vec2(v.x.mul(0.6).sub(v.y.mul(0.8)), v.x.mul(0.8).add(v.y.mul(0.6))).mul(S);
    const st = texture(e.noise, turn(e.p).add(fine.rg.mul(0.4))).grad(turn(e.dx), turn(e.dy)).toVar();
    const tuft = saturate(fine.b.mul(0.35).add(st.g.mul(0.35)).add(st.b.mul(0.3))).toVar();
    const hue = mix(vec3(0.93, 1.0, 1.0), vec3(1.1, 1.04, 1.0), smoothstep(0.2, 0.8, mid.b.mul(0.6).add(fine.g.mul(0.4))));
    const far = smoothstep(25, 90, e.dist).mul(0.6);
    const body = hue.mul(mix(mix(0.78, 1.2, smoothstep(0.2, 0.8, tuft)), 1, far)).mul(mix(0.85, 1.2, hgt));
    col.mulAssign(mix(vec3(1), body, share));
    ao.mulAssign(mix(float(1), mix(0.82, 1, tuft), share));
    bump.addAssign(vec2(st.r.sub(0.5), st.a.sub(0.5)).mul(share.mul(0.7)));
  });
}
