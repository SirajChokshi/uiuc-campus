import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { HIPS } from '../../../rig.ts';
import { carried } from '../carry.ts';
import type { N, Vertex } from '../lane.ts';
import { read } from '../store.ts';
import { ATTR, FIRST_SLOT } from './garment.ts';
import { CUFF, CUFF_SLOT, FOLD, GUARD, LMAX, NC, NR, QMAX, SHARED_SLOT, SLEEVE, SLEEVE_SLOT, SPAN } from './free-swing.ts';

const T: N = TSL;
const { If, attribute, cos, cross, dot, float, floor, max, min, mix, normalize, select, sin, smoothstep, vec2, vec3, vec4 } = T;

const qrot = (q: N, v: N) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
const unq = (x: N) => x.mul(2 / QMAX).sub(1).mul(SPAN);
const hi = (x: N) => floor(x.mul(1 / 2048));

function node(v: Vertex, k: N, keep: N) {
  const t = floor(k.mul(0.5).add(0.25)).toVar(), s = floor(t.mul(0.5).add(0.25)).toVar();
  const [a, b] = v.slot(s.add(FIRST_SLOT));
  const both = select(t.sub(s.mul(2)).greaterThan(0.5), b, a).toVar();
  const two = select(k.sub(t.mul(2)).greaterThan(0.5), both.zw, both.xy).div(keep).toVar();
  const x = hi(two.x).toVar(), z = hi(two.y).toVar();
  const lo = (w: N, h: N) => w.sub(h.mul(2048)).sub(GUARD).div(LMAX);
  return vec4(unq(x), lo(two.x, x).mul(2).sub(1).mul(SPAN), unq(z), lo(two.y, z)).mul(keep).toVar();
}

function carryFold(v: Vertex, h: N) {
  if (v.spare) v.spare.assign(vec2(max(h.negate(), 0).negate(), max(h, 0).negate()));
}

export function swingVertex(v: Vertex) {
  const a = read(ATTR).toVar();
  If(a.z.greaterThan(0), () => {
    If(a.w.greaterThan(CUFF - 5), () => {
      const [l, r] = v.slot(CUFF_SLOT), m = select(a.x.greaterThan(2.5), r, l).toVar(), ang = a.w.sub(CUFF);
      const out = vec3(sin(ang), 0, cos(ang).negate()).toVar();
      const o = mix(vec3(m.z, 0, m.w), vec3(m.x, 0, m.y), min(max(a.y, 0), 1)).toVar();
      const lift = max(dot(o, out), 0).toVar();
      v.p.addAssign(out.mul(lift).add(o.sub(out.mul(dot(o, out))).mul(0.25)).mul(a.z));
      v.n.assign(normalize(v.n.add(vec3(0, lift.mul(a.z).mul(6), 0))));
    }).ElseIf(a.w.greaterThan(SLEEVE - 5), () => {
      const [f, u] = v.slot(floor(a.x.add(0.5)).add(SLEEVE_SLOT));
      const F = f.toVar(), U = u.toVar(), ang = a.w.sub(SLEEVE).toVar();
      const out = vec3(sin(ang), 0, cos(ang).negate()).toVar();
      const o = mix(U.xyz, F.xyz, smoothstep(0.4, 0.7, a.y)).toVar();
      const across = vec3(o.x, 0, o.z).toVar(), lift = max(dot(across, out), 0).toVar();
      const ph = a.y.mul(FOLD.sleeveFreq).sub(U.w).add(sin(ang.add(a.y.mul(4))).mul(1.6)).toVar();
      const amp = F.w.mul(a.z).toVar(), wave = sin(ph).toVar();
      const slide = across.sub(out.mul(dot(across, out))).mul(0.3);
      v.p.addAssign(out.mul(lift).add(slide).add(vec3(0, o.y, 0)).mul(a.z).add(out.mul(wave.mul(0.5).add(0.5).mul(amp).mul(FOLD.sleeve))));
      v.n.assign(normalize(v.n.add(vec3(0, cos(ph).mul(amp).mul(FOLD.sleeveBend).add(lift.mul(a.z).mul(10)), 0))));
    }).Else(() => {
      const [g0, g1] = v.slot(SHARED_SLOT);
      const keep = max(g1.x, 0.001).toVar(), G = g0.div(keep).toVar();
      If(g0.x.greaterThan(0.001), () => {
        const c0 = min(floor(a.x), NC - 2).toVar(), r0 = min(floor(a.y), NR - 1).toVar();
        const u = a.x.sub(c0).toVar(), w = a.y.sub(r0).toVar(), k = r0.mul(NC).add(c0).toVar();
        const p00 = node(v, k, keep), p10 = node(v, k.add(1), keep);
        const p01 = vec4(0).toVar(), p11 = vec4(0).toVar();
        If(r0.lessThan(NR - 1.5), () => { p01.assign(node(v, k.add(NC), keep)); p11.assign(node(v, k.add(NC + 1), keep)); });
        const lo = mix(p00, p10, u).toVar(), hi4 = mix(p01, p11, u).toVar();
        const m = mix(lo, hi4, w).mul(a.z).toVar();
        const up = hi4.xyz.sub(lo.xyz).mul(a.z.mul(1 / FOLD.row)).toVar();
        const along = mix(p10, p11, w).xyz.sub(mix(p00, p01, w).xyz).mul(a.z.mul(1 / FOLD.col)).toVar();

        const bi = attribute('aBones', 'vec4'), bw = attribute('aWeights', 'vec4');
        const [hq0, ht0] = v.bone(HIPS), hq = hq0.toVar(), ht = ht0.xyz.toVar();
        const X = vec3(1, 0, 0), Y = vec3(0, 1, 0), Z = vec3(0, 0, 1);
        const hx = qrot(hq, X).toVar(), hy = qrot(hq, Y).toVar(), hz = qrot(hq, Z).toVar();
        const mx = vec3(0).toVar(), my = vec3(0).toVar(), mz = vec3(0).toVar(), mt = vec3(0).toVar();
        const fx = vec3(0).toVar(), fy = vec3(0).toVar(), fz = vec3(0).toVar(), ft = vec3(0).toVar();
        for (const c of ['x', 'y', 'z', 'w']) {
          const one = () => {
            const [q0, t0] = v.bone(bi[c]), q = q0.toVar(), wt = bw[c];
            const bx = qrot(q, X).mul(wt).toVar(), by = qrot(q, Y).mul(wt).toVar(), bz = qrot(q, Z).mul(wt).toVar(), bt = t0.xyz.mul(wt).toVar();
            mx.addAssign(bx); my.addAssign(by); mz.addAssign(bz); mt.addAssign(bt);
            const leg = T.step(15.5, bi[c]).toVar();
            fx.addAssign(mix(bx, hx.mul(wt), leg)); fy.addAssign(mix(by, hy.mul(wt), leg)); fz.addAssign(mix(bz, hz.mul(wt), leg)); ft.addAssign(mix(bt, ht.mul(wt), leg));
          };
          if (c === 'x' || c === 'y') one(); else If(bw[c].greaterThan(0), one);
        }
        const rel = G.x.mul(keep).mul(a.z).toVar();
        fx.assign(mix(mx, fx, rel)); fy.assign(mix(my, fy, rel)); fz.assign(mix(mz, fz, rel)); ft.assign(mix(mt, ft, rel));
        const carry = (d: N) => fx.mul(d.x).add(fy.mul(d.y)).add(fz.mul(d.z));
        const at = carry(v.p).add(ft).add(m.xyz).toVar();

        const out = vec3(sin(a.w), 0, cos(a.w).negate()).toVar(), side = vec3(cos(a.w), 0, sin(a.w)).toVar();
        const O = normalize(carry(out)).toVar(), S = normalize(carry(side)).toVar(), V = normalize(fy).toVar();

        const e = a.x.mul(FOLD.col).toVar(), h = a.y.mul(FOLD.row).toVar();
        const dir = cos(a.x.mul(Math.PI / (NC - 1))).toVar(), slant = dir.mul(FOLD.slant).add(G.z).toVar();
        const s = e.add(h.mul(slant)).toVar();
        const lap = G.w.toVar(), along2 = mix(s, h.mul(0.9).add(e.mul(dir).mul(0.45)).add(sin(e.mul(17)).mul(0.02)), lap).toVar();
        const ph = along2.mul(FOLD.freq).sub(G.y.mul(0.6)).add(sin(e.mul(9).add(h.mul(5))).mul(0.8)).toVar();
        const ph2 = along2.mul(FOLD.freq * 1.5).add(G.y.mul(0.6)).add(h.mul(6)).add(1.3).toVar();
        const amp = mix(lo.w, select(r0.lessThan(NR - 1.5), hi4.w, lo.w.mul(0.6)), w).mul(a.z).mul(smoothstep(NR - 0.7, NR, a.y).oneMinus()).toVar();
        const comes = sin(h.mul(7).add(e.mul(13)).add(0.7)).mul(0.25).add(0.75).toVar();
        const wave = sin(ph).mul(0.85).add(sin(ph2).mul(0.15)).mul(comes).toVar();
        const edge = smoothstep(0.0, 0.09, min(e, float((NC - 1) * FOLD.col).sub(e))).toVar();
        at.addAssign(O.mul(wave.mul(0.5).add(0.5).mul(amp).mul(edge).mul(FOLD.height)));
        const slope = cos(ph).mul(0.85).add(cos(ph2).mul(0.2)).mul(comes).mul(amp).mul(edge.mul(0.6).add(0.4)).mul(FOLD.bend).toVar();
        const n = normalize(carry(v.n)).toVar();
        const facing = dot(n, O).toVar();
        carryFold(v, wave.mul(amp).mul(FOLD.shade));

        const bend = V.mul(dot(up, O).add(slope.mul(mix(slant, 0.8, lap)))).add(S.mul(dot(along, O).add(slope.mul(mix(float(1), dir.mul(0.4), lap))))).mul(facing).toVar();
        const nn = normalize(n.sub(bend.mul(min(float(1), float(0.8).div(max(T.length(bend), 1e-4)))))).toVar();

        const r0v = cross(my, mz).toVar(), r1v = cross(mz, mx).toVar(), r2v = cross(mx, my).toVar();
        const inv = float(1).div(max(dot(mx, r0v), 0.05)).toVar();
        const back = (d: N) => vec3(dot(r0v, d), dot(r1v, d), dot(r2v, d)).mul(inv);
        v.p.assign(back(at.sub(mt)));
        v.n.assign(normalize(back(nn)));
      });
    });
  });
}

const shaded = new WeakMap<object, { colorNode: N; aoNode: N }>();
export function swingShade(mat: THREE.MeshStandardNodeMaterial) {
  const m = mat as N, key = m.colorNode;
  if (!key) return;
  let done = shaded.get(key);
  if (!done) {
    const [p, q] = carried(), ao = m.aoNode ?? T.materialAO;
    const trough = max(p.negate(), 0), crest = max(q.negate(), 0);
    const base = vec4(key);
    const col = base.rgb.mul(max(trough.mul(-FOLD.dark).add(1), 0.4)).add(base.rgb.mul(0.9).add(0.012).mul(crest).mul(FOLD.lift));
    done = { colorNode: vec4(col, base.a), aoNode: float(ao).mul(max(trough.mul(-0.4).add(1), 0.4)) };
    shaded.set(key, done);
  }
  Object.assign(m, done);
}
