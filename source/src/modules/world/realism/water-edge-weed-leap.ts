import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const { If, float, vec2, vec3, mix, max, smoothstep, saturate, length } = T;

export interface WeedIn { Z: N; p: N; gx: N; gy: N; off: N; amount: N; macro: N; mid: N; canopy: N; moving: N }

export function duckweed(e: WeedIn) {
  const { Z, p, gx, gy, off, macro, mid } = e;
  const cover = float(0).toVar(), col = vec3(0.08, 0.13, 0.03).toVar();
  const region = smoothstep(0.45, 0.8, macro.y.add(e.canopy.mul(0.15))).mul(e.moving.oneMinus()).toVar();
  If(e.amount.mul(region).greaterThan(0.01).and(off.lessThan(9)), () => {
    const px = max(length(gx), length(gy)).toVar();
    const along = (v: N, s: number, k: number) => vec2(v.x.sub(v.y).mul(0.707 * k / s), v.x.add(v.y).mul(0.707 / s));
    const turn = (v: N, s: number) => vec2(v.x.mul(0.6).sub(v.y.mul(0.8)), v.x.mul(0.8).add(v.y.mul(0.6))).div(s);
    const warp = mid.xy.sub(0.5).mul(1.2).toVar();
    const a = Z.sample(along(p.add(warp), 6.1, 0.6)).grad(along(gx, 6.1, 0.6), along(gy, 6.1, 0.6)).toVar();
    const b = Z.sample(turn(p.add(a.xy.sub(0.5).mul(0.5)), 1.7)).grad(turn(gx, 1.7), turn(gy, 1.7)).toVar();
    const c = Z.sample(along(p.add(b.xy.sub(0.5).mul(0.12)), 0.61, 0.8)).grad(along(gx, 0.61, 0.8), along(gy, 0.61, 0.8)).toVar();
    const reach = smoothstep(0.1, 0.4, e.amount).mul(region).toVar();
    const shoreK = smoothstep(0, mix(1.2, 5.5, reach), off.add(a.x.sub(0.5).mul(2.5))).oneMinus();
    const body = shoreK.mul(mix(0.42, 1.0, reach)).sub(0.52).add(mid.y.sub(0.5).mul(0.45)).add(a.y.sub(0.5).mul(0.6)).toVar();
    const held = smoothstep(-0.2, 0.05, body).toVar();
    const dens = body.add(b.x.sub(0.5).mul(0.45).add(b.y.sub(0.5).mul(0.35)).add(c.y.sub(0.5).mul(0.25)).mul(held)).toVar();
    const grain = c.w.sub(0.43).add(b.w.sub(0.43).mul(0.5)).toVar();
    const aa = px.mul(1.2).add(0.04).toVar();
    const mat = smoothstep(aa.negate(), aa, dens.add(grain.mul(0.6).mul(held))).toVar();
    const stray = smoothstep(-0.2, 0, dens).mul(held).mul(smoothstep(0.25, 0.45, grain.add(dens.mul(0.6)))).mul(0.85);
    const fade = smoothstep(0.01, 0.06, e.amount.mul(region)).mul(smoothstep(7, 9, off).oneMinus());
    const pack = mix(0.8, 0.94, saturate(dens.mul(4).add(grain.mul(0.6)).add(0.35)));
    cover.assign(max(mat.mul(pack), stray).mul(fade));
    const old = saturate(dens.mul(1.5).add(a.x.sub(0.5).mul(1.2)));
    const base = mix(vec3(0.075, 0.12, 0.026), vec3(0.085, 0.098, 0.028), old);
    col.assign(base.mul(mix(0.82, 1.16, b.y)).mul(mix(0.88, 1.12, c.x)).mul(grain.mul(0.6).add(1)).mul(mix(0.85, 1.12, mid.x)));
  });
  return { cover, col };
}
