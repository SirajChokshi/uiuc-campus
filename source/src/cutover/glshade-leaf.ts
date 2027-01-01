import { BIT } from './glshade-families.ts';
import { If, float, vec3, mix, max, min, clamp, smoothstep, saturate, dot, exp, pow, normalize, select, lum, grey, sq, peak, green, type Frag, type N } from './glshade-tsl.ts';

const out = (o: N, L: N): N => { const b = dot(o, L).toVar(); return max(max(b.mul(b).sub(dot(o, o)).add(1), 0).sqrt().sub(b), 0); };

function balance(F: Frag, D: N, I: N) {
  const d = max(lum(D), 1e-4).toVar(), i = max(lum(I), 1e-4).toVar(), top = max(d, i).toVar();
  const c = D.add(I.mul(0.5)).div(d.add(i.mul(0.5))).mul(top).toVar();
  const k = min(float(0.9).div(max(peak(c), 1e-3)), 1).toVar();
  F.albedo.assign(c.mul(k));
  F.sun.assign(min(d.div(top.mul(k)), 2)); F.fill.assign(min(i.div(top.mul(k)), 2));
}

export function crown(F: Frag, baked: N) {
  const L = F.env.sun, n = F.N, V = F.V, tk = F.k[1];
  const s0 = max(F.aux.x, 0.01).toVar(), sky = clamp(F.aux.y, 0.02, 1).toVar();
  If(baked.not(), () => {
    sky.assign(saturate(F.col.a.mul(0.8)));
    s0.assign(exp(out(n.mul(0.8), L).mul(-1.8)).mul(mix(0.5, 1.2, sky)));
  });
  const away = smoothstep(15, 50, F.dist).toVar();
  const a0 = grey(F.albedo.mul(vec3(1.12, 1.0, 0.95)), mix(0.85, 0.7, away)).toVar(), la = max(lum(a0), 1e-3).toVar();
  const open = pow(sky, 0.85).toVar();
  const cvl = clamp(dot(V, L), -1, 1).toVar(), nl = dot(n, L).toVar();
  const lit = pow(s0, 1.7).toVar(), thru = pow(s0, 1.6).toVar();
  const same = mix(smoothstep(-0.5, 0.5, nl), select(cvl.greaterThan(0), float(0.75), float(0.3)), 0.55).toVar();
  const form = saturate(nl.mul(0.8).add(0.4)).mul(1.5).add(0.25);
  const dd = cvl.add(1.25).toVar();
  const phase = mix(1, min(float(0.75).div(dd.mul(dd.sqrt())), 3), fade50(F.dist).mul(0.5));
  const refl = same.mul(1.09).mul(form).mul(lit).toVar();
  const edge = smoothstep(0.12, 0.45, sky).toVar(), rim = smoothstep(0.25, 0.65, sky).toVar();
  const trans = same.oneMinus().mul(0.75).mul(phase).mul(thru).mul(mix(0.8, 1.35, edge)).add(sq(rim).mul(s0.sqrt()).mul(0.25).mul(saturate(float(0.3).sub(cvl)).mul(0.9).add(0.1))).mul(tk.mul(1.5)).toVar();
  const multi = s0.sqrt().mul(0.06).add(0.012).mul(0.6);
  const hue = mix(vec3(1.4, 1.15, 0.6), vec3(1.3, 1.4, 0.35).mul(la).div(max(a0, vec3(0.004))), 0.4).toVar();
  const D = a0.mul(refl.add(multi).add(hue.mul(trans))).div(Math.PI).toVar();
  const dl = lum(D).toVar();
  const Dh = grey(D.mul(vec3(0.92, 1, 0.95)).div(dl.mul(6).add(1)).mul(1.6), mix(0.95, 0.75, away)).mul(Math.PI).toVar();

  const kf = n.y.mul(0.4).add(1);
  const I = a0.mul(kf.add(vec3(1.35, 1.1, 0.75).mul(tk.mul(1.2)))).mul(open).add(a0.mul(open.oneMinus().mul(open.add(0.3)).mul(0.25))).toVar();
  const base = grey(I, away.mul(0.2).oneMinus()).mul(1.5).toVar();
  balance(F, Dh, base);
  F.normal.assign(normalize(n.mul(vec3(1, 0.7, 1)).add(vec3(0, 0.5, 0))));
  F.ao.assign(1); F.rough.assign(0.9); F.metal.assign(0); F.spec.assign(open.mul(0.35)); F.wrap.assign(1); F.foliage.assign(1);
}
const fade50 = (d: N): N => smoothstep(50, 160, d).mul(-0.5).add(1);

export function plant(F: Frag) {
  const L = F.env.sun, n = F.N, own = F.has(BIT.own);
  const alb = F.albedo, gr = green(alb).toVar();
  const sky = saturate(F.col.a.sub(F.k[2]).mul(F.k[3])).toVar();
  const thin = select(own, F.aux.z, sky).toVar();
  If(own.not(), () => {
    const l0 = max(lum(alb), 1e-3);
    alb.mulAssign(mix(1, clamp(float(0.11).div(l0).sqrt(), 0.7, 1.25), gr));
    alb.assign(grey(alb, mix(0.85, 1, gr)));
  });
  const tk = F.k[1].mul(0.8).toVar();
  alb.assign(grey(alb.mul(mix(vec3(1), vec3(1.1, 1, 0.95), gr)), mix(1, 0.85, gr)));
  const Tr = mix(vec3(1), vec3(1.3, 1.1, 0.6), gr).mul(tk).toVar();
  const path = out(n.mul(thin.mul(0.55).add(0.4)), L);
  const pass = exp(path.mul(float(1.2).sub(thin.mul(0.5))).mul(select(F.has(BIT.clump), float(-1.68), float(-2.8)))).toVar();
  const cvl = clamp(dot(F.V, L), -1, 1).toVar(), same = cvl.mul(0.4).add(0.5).toVar();
  const body = saturate(dot(n, L).mul(0.6).add(0.4)).mul(0.6).add(0.25);
  const direct = mix(1, pass, 0.85).mul(sky.mul(0.6).add(0.55));
  const refl = same.mul(body).mul(direct).mul(1.25);
  const thru = same.oneMinus().mul(sq(saturate(cvl.negate())).mul(0.9).add(0.45)).mul(mix(0.25, 1, pass)).mul(thin.mul(0.6).add(0.6));
  const D = Tr.mul(thru).add(refl).add(pass.mul(0.5).add(0.1).mul(0.2)).mul(0.85).toVar();
  const occ = mix(0.4, 1.1, sky).toVar(), under = saturate(float(0.7).sub(n.y.mul(0.6)));
  const I = Tr.mul(occ.mul(under.mul(0.5).add(0.5)).mul(0.6)).add(occ).mul(1.2).toVar();
  balance(F, alb.mul(D).toVar(), alb.mul(I).toVar());
  F.normal.assign(normalize(n.add(vec3(0, 0.6, 0))));
  F.ao.assign(1); F.rough.assign(0.9); F.metal.assign(0); F.spec.assign(sky.mul(0.4)); F.wrap.assign(1); F.foliage.assign(1);
}
