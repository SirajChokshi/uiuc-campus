import * as TSL from 'three/tsl';
import { L, RIG } from '../../mesh.ts';
import type { Body, Marks, Shading, Wound } from '../shading.ts';
import { SPOTS, T } from './code.ts';
import { CRACKS, DEAD } from './rules.ts';

type N = any;
const { abs, atan, attribute, cos, dot, float, floor, fract, If, length, max, min, mix, normalGeometry, positionGeometry: p, positionView, property, saturate, sign, sin, smoothstep, step, vec2, vec3, vec4 } = TSL as N;

const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();
const is = (v: N, k: number): N => step(abs(v.sub(k)), 0.5);
const hash = (x: N): N => fract(sin(x.mul(91.345).add(17.13)).mul(4375.8545));
const hash2 = (c: N): N => fract(sin(dot(c, vec2(41.31, 289.17))).mul(4375.8545));
function noise(c: N): N {
  const i = floor(c).toVar(), f = fract(c), u = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
}

const rotX = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))); };
const rotY = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
const rotZ = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z); };
function about(v: N, a: N, ky: N, kz: N): N {
  const c = cos(a).toVar(), s = sin(a).toVar(), k = ky.mul(v.y).add(kz.mul(v.z)).mul(c.oneMinus()).toVar();
  return vec3(v.x.mul(c).add(ky.mul(v.z).sub(kz.mul(v.y)).mul(s)), v.y.mul(c).add(kz.mul(v.x).mul(s)).add(ky.mul(k)), v.z.mul(c).sub(ky.mul(v.x).mul(s)).add(kz.mul(k)));
}

function pose(at: N, n: N, b: Body) {
  const move = vec3(0).toVar(), tilt = vec3(0).toVar();
  If(b.extra.slot.greaterThan(0.5), () => {
    const read = (k: number): N => b.extra.read(k).toVar();
    const Z = read(T.size);
    If(Z.w.greaterThan(0.001), () => {
      const H = read(T.hubs), A = read(T.axis), W = read(T.wheels), F = read(T.fork), B = read(T.bars), M = read(T.lamps);
      const R = max(A.x, 0.08).toVar(), ky = cos(A.z).toVar(), kz = sin(A.z).toVar();
      const O = vec3(0, H.x, A.y).toVar();
      const axisZ = (y: N) => A.y.add(y.sub(H.x).mul(kz.div(max(ky, 0.5))));
      const crown = vec3(0, F.z, axisZ(F.z)).toVar(), arm = max(F.z.sub(H.x), 0.1).toVar();
      const bendFork = (v: N, t: N) => rotZ(rotX(v, F.x.mul(t).negate()), F.y.mul(t));
      const q = vec3(at).toVar(), nn = vec3(n).toVar();
      const hinge = H.w.sub(R.add(0.25)).toVar();

      If(M.z.greaterThan(0.5), () => {
        const t = saturate(F.z.sub(q.y).div(arm)).mul(fall(0.0, R.add(0.15), q.z.sub(axisZ(q.y)).sub(R.mul(0.6)))).toVar();
        const fore = bendFork(q.sub(crown), t).add(crown).sub(q);
        const rel = vec2(q.y.sub(H.x), q.z.sub(H.y)), rel2 = vec2(q.y.sub(H.z), q.z.sub(H.w));
        const dish = (r: N, k: N) => k.mul(R).mul(0.16).mul(r.x.add(r.y.mul(0.5)).div(R)).mul(fall(R, R.mul(1.5), length(r)));
        const up = smoothstep(B.w.sub(0.05), B.z, q.y).mul(fall(0.25, 0.5, q.z.sub(axisZ(q.y))));
        const tw = about(q.sub(O), B.x.mul(up).mul(0.6), ky, kz).add(O).sub(q);
        move.assign(fore.add(tw).add(vec3(dish(rel, W.x).add(dish(rel2, W.z)).add(max(q.z.sub(hinge), 0).mul(F.w)), 0, 0)));
      }).Else(() => {
        const code = b.rig.w;
        const front = is(code, RIG.steerRoll).toVar(), wheel = front.add(is(code, RIG.roll)).toVar(), steer = front.add(is(code, RIG.steer)).toVar();
        const turn = A.w.mul(steer).toVar();
        const r = about(q.sub(O), turn.negate(), ky, kz).add(O).toVar(), rn = about(nn, turn.negate(), ky, kz).toVar();

        If(wheel.greaterThan(0.5), () => {
          const hub = vec3(b.rig.xyz).toVar(), g = vec3(p).sub(hub).toVar(), s = r.sub(hub).toVar();
          const bend = mix(W.z, W.x, front).toVar(), flat = mix(W.w, W.y, front).toVar(), k = abs(bend).toVar();
          const rad = length(g.yz).toVar(), u = g.yz.div(max(rad, 1e-4)).toVar(), out = saturate(rad.div(R)).toVar();
          const su = s.yz.div(max(length(s.yz), 1e-4)).toVar(), c = dot(u, su).toVar(), sn = u.x.mul(su.y).sub(u.y.mul(su.x)).toVar();
          const spun = (v: N) => vec2(v.x.mul(c).sub(v.y.mul(sn)), v.x.mul(sn).add(v.y.mul(c)));
          const kink = smoothstep(0.55, 1, u.x.negate()).toVar();
          const wave = u.y.mul(0.17).add(u.x.mul(u.y).mul(0.16)).sub(kink.mul(0.15)).toVar();
          const lean = wave.mul(bend).mul(R).mul(out.mul(out).mul(0.6).add(out.mul(0.4)));
          const dent = smoothstep(0.8, 1, u.x).mul(k).mul(0.13).mul(out).toVar();
          const yz = spun(g.yz.mul(dent.oneMinus())).toVar();
          const drop = flat.mul(R).mul(0.06).toVar();
          const low = smoothstep(0.55, 0.95, yz.x.negate().div(R)).mul(smoothstep(0.75, 0.95, out)).mul(flat).toVar();
          const y = max(yz.x.sub(drop), R.negate().add(0.002));
          r.assign(hub.add(vec3(s.x.mul(low.mul(0.9).add(1)).add(lean), mix(yz.x, y, step(0.001, flat)), yz.y.mul(low.mul(0.08).add(1)))));
          const slope = spun(vec2(u.y, u.x.negate())).mul(bend.mul(0.25));
          rn.assign(rn.add(vec3(0, slope.x.mul(rn.x), slope.y.mul(rn.x))));
        });

        If(steer.greaterThan(0.5), () => {
          const upper = smoothstep(B.w.sub(0.02), B.w.add(0.08), r.y).mul(front.oneMinus()).toVar();
          const end = sign(M.w).toVar(), along = r.x.mul(end).sub(0.1).toVar();
          const grip = fall(0.1, 0.2, Z.z.sub(r.z)).mul(smoothstep(B.z.sub(0.22), B.z.sub(0.12), r.y));
          const k = abs(M.w).mul(upper).mul(smoothstep(0, 0.08, along)).mul(grip).toVar();
          const root = vec3(end.mul(0.1), B.z, Z.z).toVar();
          const knock = (v: N) => rotY(rotZ(v, k.mul(end).mul(0.7)), k.mul(end).mul(-1));
          r.assign(knock(r.sub(root)).add(root)); rn.assign(knock(rn));
          const t = mix(saturate(F.z.sub(r.y).div(arm)), float(1), front).toVar();
          r.assign(bendFork(r.sub(crown), t).add(crown)); rn.assign(bendFork(rn, t));
          const tw = mix(B.y, B.x, upper).add(turn).toVar();
          r.assign(about(r.sub(O), tw, ky, kz).add(O)); rn.assign(about(rn, tw, ky, kz));
        }).Else(() => {
          const t = saturate(r.z.sub(hinge).div(max(H.w.sub(hinge), 0.1))).mul(fall(H.z.add(R), H.z.add(R).add(0.3), r.y));
          const a = F.w.mul(mix(t, float(1), wheel)).toVar(), o = vec3(0, H.z, hinge).toVar();
          r.assign(rotY(r.sub(o), a).add(o)); rn.assign(rotY(rn, a));
        });
        move.assign(r.sub(q)); tilt.assign(rn.sub(nn));
      });
    });
  });
  return { move, tilt };
}

function lines(u: N, v: N, pitch: number, px: N, seed: N, fill: N, run: number, thick: number) {
  const c = v.div(pitch).toVar(), id = floor(c).add(seed).toVar(), f = fract(c).sub(0.5);
  const r = hash(id).toVar(), r2 = hash(id.add(31.7)).toVar();
  const seg = u.div(r2.mul(run).add(run * 0.5)).add(r.mul(17.3)).toVar(), si = floor(seg).toVar(), sf = fract(seg);
  const n = mix(hash(id.mul(3.3).add(si.mul(7.1))), hash(id.mul(3.3).add(si.mul(7.1)).add(7.1)), sf.mul(sf).mul(sf.mul(-2).add(3)));
  const on = smoothstep(0.85, 1.1, n.mul(0.8).add(r.mul(0.35)).add(fill.mul(0.5))).mul(smoothstep(0.02, 0.25, fill)).toVar();
  const half = r2.mul(thick).add(thick * 0.5).toVar(), aa = max(px.div(pitch), 0.01).toVar(), wide = max(half, aa.mul(0.7)).toVar();
  const line = fall(wide.sub(aa.mul(0.5)), wide.add(aa.mul(0.5)), abs(f.sub(r.sub(0.5).mul(0.3)))).mul(min(half.div(wide).mul(1.8), 1)).mul(on);
  return mix(line, fill.mul(thick * 1.2), smoothstep(0.35, 0.9, aa));
}

const rig: N = attribute('rig', 'vec4'), surf: N = attribute('surf', 'vec4');
const LENS = property('vec4', 'lampLens'), LIGHT = property('vec4', 'lampLight');

function marks(m: Marks, w: Wound, detail: boolean): Marks {
  const out = vec3(m.scuff, m.gouge, m.chip).toVar();
  const read = (k: number): N => w.extra.read(k).toVar();
  const ch = surf.w;
  const front = is(ch, L.head).toVar(), lamp = front.add(is(ch, L.tail)).add(is(ch, L.brake)).toVar();
  const S = read(T.scuff);
  const px = max(positionView.z.negate().mul(0.0014), 0.0004).toVar();

  If(lamp.greaterThan(0.5), () => {
    const M = read(T.lamps), hurt = mix(M.y, M.x, front).toVar();
    If(hurt.greaterThanEqual(CRACKS), () => {
      const C = mix(read(T.tail), read(T.head), front).toVar(), size = max(C.w, 0.015).toVar();
      const dead = step(DEAD - 0.001, hurt).toVar(), bad = saturate(hurt.div(DEAD)).toVar();
      const q = vec2(p.x.sub(C.x).add(p.z.sub(C.z).mul(0.7)), p.y.sub(C.y)).div(size).toVar();
      const o = q.sub(vec2(S.z.sub(0.5), fract(S.z.mul(7)).sub(0.5)).mul(0.6)).toVar(), d = length(o).toVar();
      const ang = atan(o.y, o.x.add(1e-4)).div(6.2832).add(S.z).toVar();
      const cell = floor(ang.mul(7)).toVar(), ring = floor(d.mul(2.5).add(hash(cell))).toVar();
      const id = hash(cell.mul(5.1).add(ring.mul(13.7)).add(S.z.mul(9))).toVar();
      const aa = max(px.div(size), 0.02).toVar();
      const spoke = float(0.5).sub(abs(fract(ang.mul(7).add(noise(o.mul(4)).mul(0.3))).sub(0.5))).mul(d.mul(0.9)).toVar();
      const hoop = float(0.5).sub(abs(fract(d.mul(2.5).add(hash(cell))).sub(0.5))).div(2.5).toVar();
      const crack = max(fall(0.02, aa.add(0.05), spoke), fall(0.015, aa.add(0.04), hoop).mul(step(0.4, id))).mul(fall(bad, bad.add(0.6), d));
      const lost = dead.mul(step(length(q).mul(0.6).add(id.mul(0.5)), 0.98)).toVar();
      const bowl = fall(0.25, 0.7, length(q)).mul(smoothstep(0.12, 0.25, length(q))).mul(id.mul(0.5).add(0.2));
      LENS.assign(vec4(saturate(crack).mul(lost.oneMinus()), lost, mix(id, bowl, lost), mix(bad.mul(0.9), float(1), dead)));
      LIGHT.assign(vec4(mix(bad.mul(0.5).oneMinus(), float(0), dead).mul(crack.mul(0.6).oneMinus()), 1, 0, 0));
    });
  }).Else(() => {
    const side = step(0, normalGeometry.x).toVar(), sx = side.mul(2).sub(1).toVar();
    const k = mix(S.x, S.y, side).toVar();
    If(k.greaterThan(0.01), () => {
      const u = p.z.add(p.y.mul(S.w)).toVar(), v = p.y.sub(p.z.mul(S.w)).add(p.x.mul(0.3)).toVar();
      const seed = S.z.mul(40).add(side.mul(17)).toVar();
      const rag = noise(vec2(u.mul(6), v.mul(16)).add(seed)).sub(0.5).toVar();
      const A = read(T.spots), C = read(T.spots + 1), all = [A.x, A.y, A.z, A.w, C.x, C.y, C.z, C.w];
      const proud = float(0).toVar();
      for (let i = 0; i < SPOTS; i++) {
        const code = all[i].sub(1).toVar(), hi = floor(code.add(0.5).div(64)).toVar(), hz = floor(hi.add(0.5).div(128)).toVar();
        const x = code.sub(hi.mul(64)).mul(0.01), y = hi.sub(hz.mul(128)).mul(0.012), z = hz.mul(0.012).sub(1.5);
        const dz = p.z.sub(z), dy = p.y.sub(y);
        const d = length(vec2(dz.add(dy.mul(S.w)).div(0.34), dy.sub(dz.mul(S.w)).div(0.17))).add(rag.mul(0.7));
        const near = fall(0.35, 1.05, d).mul(smoothstep(x.sub(0.07), x.sub(0.025), p.x.mul(sx))).mul(step(-0.5, code));
        proud.assign(max(proud, near));
      }
      const face = smoothstep(0.3, 0.7, abs(normalGeometry.x)).toVar();
      const wheel = step(0.5, rig.w).mul(step(rig.w, 2.5));
      const hard = max(max(step(1.5, surf.z), smoothstep(0.3, 0.6, surf.y)), fall(0.4, 0.6, surf.x).mul(0.8)).toVar();
      const grit = step(1.5, surf.z).mul(smoothstep(0.1, 0.35, rag)).mul(0.55).mul(step(0, p.x.mul(sx)));
      const press = saturate(k.mul(1.3)).mul(max(proud, grit)).mul(face).mul(hard.mul(0.7).add(0.3)).mul(wheel.mul(0.6).oneMinus()).toVar();
      const l1 = lines(u, v, 0.014, px, seed, press.mul(1.2), 0.22, 0.18).toVar();
      const l2 = detail ? lines(u, v.add(0.004), 0.007, px, seed.add(57), press.mul(0.9), 0.12, 0.16) : float(0);
      const rub = smoothstep(0.4, 0.95, press.add(noise(vec2(u.mul(10), v.mul(50))).sub(0.5).mul(0.5))).mul(0.7).toVar();
      const chip = smoothstep(0.7, 0.8, noise(vec2(u, v).mul(45).add(seed)).add(press.mul(0.12))).mul(smoothstep(0.5, 0.9, press)).mul(0.7);
      out.assign(max(out, saturate(vec3(max(rub, l1.mul(0.7)), max(l1, l2).mul(hard.mul(0.5).add(0.5)), chip))));
    });
  });
  return { ...m, scuff: out.x, gouge: out.y, chip: out.z };
}

export const shading: Shading = { pose, marks };
