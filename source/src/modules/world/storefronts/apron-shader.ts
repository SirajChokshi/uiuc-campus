import type { Model } from '../model.ts';
import { HOOKS, T, type GroundShading, type N } from '../realism/ground-shader.ts';
import { L } from '../surfaces.ts';
import { APRON_BIAS, POUR } from './apron.ts';

const { If, float, vec2, vec3, mix, max, min, abs, fract, floor, step, smoothstep, saturate, dot, texture } = T;

const hash = (p: N): N => { const a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))); const b = a.add(dot(a, a.yzx.add(33.33))); return fract(b.xx.add(b.yz).mul(b.zy)); };
const cover = (d: N, w: N, px: N): N => { const e = max(w, px.mul(0.5)); return saturate(e.add(px.mul(0.5)).sub(abs(d)).div(px)).mul(w.div(e)); };

function apronShading(s: GroundShading) {
  const { color, roughness, ao, bump, height, uv, mid, fine } = s;
  If(float(s.layer).sub(L.concrete).abs().lessThan(0.5).and(s.bias.sub(APRON_BIAS).abs().lessThan(0.5)), () => {
    const size = vec2(...POUR), q = uv.div(size).toVar(), cell = floor(q).add(512).toVar();
    const h = hash(cell).toVar(), h2 = hash(cell.add(71.3)).toVar();
    const strip = hash(vec2(17.1, cell.y)).toVar();
    const fp = max(abs(s.dx).add(abs(s.dy)), vec2(5e-4)).toVar();
    const nz = (at: N, sc: N) => texture(s.noise, at.mul(sc)).grad(s.dx.mul(sc), s.dy.mul(sc));
    const own = nz(uv.add(h.mul(40)), vec2(0.11)).toVar(), grit = nz(uv.add(h2.mul(40)), vec2(0.37, 0.21)).toVar();

    const f = fract(q).sub(0.5).mul(size).toVar(), e = size.mul(0.5).sub(abs(f)).toVar(), d = min(e.x, e.y).toVar();

    const fresh = step(0.95, h2.x).toVar(), old = step(h2.x, 0.08).toVar();
    const tone = h.x.sub(0.5).mul(0.11).add(strip.x.sub(0.5).mul(0.08)).add(1.02).add(fresh.mul(0.08)).sub(old.mul(0.06));
    const warm = mix(vec3(0.985, 1.0, 1.02), vec3(1.02, 1.0, 0.97), h.y);
    color.mulAssign(warm.mul(tone));

    const drift = smoothstep(0.35, 0.75, mid.b.mul(0.6).add(own.r.mul(0.4))).mul(fresh.oneMinus()).toVar();
    color.mulAssign(mix(vec3(1.04), vec3(0.89, 0.88, 0.86), drift));
    const deep = saturate(float(0.6).sub(height).mul(2.5)).toVar();
    const blot = smoothstep(0.66, 0.92, own.g.mul(0.65).add(grit.g.mul(0.35)).add(deep.mul(0.08))).mul(step(0.6, h2.y)).mul(fresh.oneMinus()).toVar();
    color.mulAssign(mix(vec3(1), vec3(0.8, 0.785, 0.77), blot));
    roughness.subAssign(blot.mul(0.12).add(h.x.sub(0.5).mul(0.1)));

    const rim = smoothstep(fine.r.mul(0.35).add(0.12), 0.0, d).mul(mid.a.mul(0.8).add(0.4));
    color.mulAssign(mix(vec3(1), vec3(0.84, 0.82, 0.79), rim));

    const crackOn = step(0.86, fract(h2.y.mul(7.7))).mul(fresh.oneMinus());
    const dir = h2.sub(0.5).add(0.01).normalize().toVar();
    const wander = nz(uv.add(h.mul(9)), vec2(0.16)).r.sub(0.5).mul(1.8).add(grit.r.sub(0.5).mul(0.25));
    const cd = dot(f.sub(h.sub(0.5).mul(1.5)), dir).add(wander);
    const crack = cover(cd, float(0.004), max(fp.x, fp.y)).mul(crackOn).mul(smoothstep(0.3, 0.45, own.b)).toVar();
    color.mulAssign(float(1).sub(crack.mul(0.6)));

    const near = floor(q.add(0.5)).add(512);
    const sealed = vec2(step(fract(near.x.div(4)), 0.1), step(fract(near.y.div(4)), 0.1)).toVar();
    const w = mix(vec2(0.005), vec2(0.011), sealed).mul(grit.a.mul(0.6).add(0.7)).toVar();
    const joint = max(cover(e.x, w.x, fp.x), cover(e.y, w.y, fp.y)).toVar();
    const dark = mix(0.55, 0.9, saturate(mid.g.mul(0.7).add(fine.g.mul(0.5)).sub(0.1)).max(max(sealed.x.mul(step(e.x, e.y)), sealed.y.mul(step(e.y, e.x)))));
    color.assign(mix(color, vec3(0.06, 0.056, 0.05), joint.mul(dark)));
    ao.mulAssign(float(1).sub(joint.mul(0.4)));
    const lip = vec2(smoothstep(0.02, 0.005, e.x), smoothstep(0.02, 0.005, e.y)).mul(T.sign(f)).mul(saturate(float(0.03).div(max(fp.x, fp.y))));
    bump.addAssign(lip.mul(0.4)).addAssign(h.sub(0.5).mul(0.02));
  });
}

HOOKS.push(apronShading);

export function withApronShading(M: Model, ground: unknown) { if (ground && M.input.fuel?.length) M.input.apronShade = true; }
