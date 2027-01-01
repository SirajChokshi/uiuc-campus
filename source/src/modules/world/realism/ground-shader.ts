
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Quality } from '../../../core/types.ts';
import { unpackRelief } from '../material.ts';
import { LAYERS } from '../surfaces.ts';
import { RIM } from '../terrainfix/seams/lawn-rim.ts';
import { meadowDry, meadowShade, meadowShare } from './water-edge-meadow-shade.ts';
import { PAINT_BASE } from './roadwear-paint.ts';
import { markSoftLayers } from '../rendering/soft-ground.ts';

export type N = any;
export const T = TSL as N;
const { Fn, If, Loop, float, int, vec2, vec3, vec4, mix, max, min, abs, fract, floor, step, select, smoothstep, saturate, dot, length, normalize, sin, cos, texture, clamp } = T;

export const MODE = { loose: 0, fixed: 1, slab: 2 } as const;
export const KIND = { grass: 0, asphalt: 1, concrete: 2, paving: 3, loose: 4 } as const;
export const COLS = LAYERS.length * 2;
export const ROWS = 5;

export interface GroundShading {
    color: N;
  roughness: N; ao: N;
    bump: N;
    position: N; uv: N;
    height: N;
    pixel: N; dist: N;
    field: N;
    dx: N; dy: N;
    broad: N; mid: N; fine: N;
    noise: THREE.Texture;
    layer: N; bias: N;
    kind: N;
}
export const HOOKS: ((s: GroundShading) => void)[] = [];

export interface ShaderInput {
  q: Quality;
    table: THREE.Vector4[]; noise: THREE.Texture;
    scans: THREE.Texture; legacy: THREE.Texture;
    field: THREE.Texture; fieldAt: N;
    worn?: number;
}

const STEPS: Record<Quality, number> = { low: 0, medium: 0, high: 8, ultra: 14 };

export function groundMaterial(o: ShaderInput) {
  const oCol = vec3(0).toVar('gCol'), oRough = float(0.8).toVar('gRough'), oMetal = float(0).toVar('gMetal'), oAo = float(1).toVar('gAo'), oNrm = vec3(0, 1, 0).toVar('gNrm');
  const attr = T.attribute('wcol', 'vec4');
  const vCode = T.varying(floor(attr.a.mul(255).add(0.5))).setInterpolation('flat');
  const steps = STEPS[o.q] ?? 0, table = T.uniformArray(o.table, 'vec4'), half = (o.scans.image as { depth: number }).depth / 2, texels = (o.scans.image as { width: number }).width;

  const h2 = (p: N): N => { const a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))); const b = a.add(dot(a, a.yzx.add(33.33))); return fract(b.xx.add(b.yz).mul(b.zy)); };
  const rot = (v: N, r: N): N => vec2(v.x.mul(r.x).sub(v.y.mul(r.y)), v.x.mul(r.y).add(v.y.mul(r.x)));
  const unrot = (v: N, r: N): N => vec2(v.x.mul(r.x).add(v.y.mul(r.y)), v.y.mul(r.x).sub(v.x.mul(r.y)));
  const over = (t: N, lo: N, hi: N, soft: number): N => saturate(t.sub(0.5).mul(1 + 2 * soft + 0.6).add(hi.sub(lo).mul(0.8)).div(soft).mul(0.5).add(0.5));
  const bumpOf = (b: N): N => vec2(b.a, b.g).mul(255 / 127.5).sub(1);

  const shade = Fn(() => {
    const P = T.positionWorld.toVar(), Ng = normalize(T.normalWorldGeometry).toVar();
    const cf = floor(vCode.add(0.5)).toVar(), lf = floor(cf.div(8).add(0.01)).toVar(), bf = cf.sub(lf.mul(8)).toVar();
    const layer = int(lf).toVar();
    const tint = attr.rgb.mul(255 / 128).toVar();
    const column = int(lf.add(step(3.5, bf).mul(LAYERS.length))).toVar();
    const row = (i: number): N => table.element(i ? column.add(i * COLS) : column).toVar();
    const t0 = row(0), t1 = row(1), t2 = row(2), t3 = row(3), t4 = row(4);

    const m = vec2(o.worn ? select(T.uv().x.greaterThan(PAINT_BASE - 100), P.xz, T.uv()) : T.uv()).toVar();
    const mx = T.dFdx(m).toVar(), my = T.dFdy(m).toVar(), dpx = T.dFdx(P).toVar(), dpy = T.dFdy(P).toVar();
    const pixel = max(length(mx), length(my)).max(1e-4).toVar();
    const det = mx.x.mul(my.y).sub(my.x.mul(mx.y));
    const sg = select(det.lessThan(0), float(-1), float(1)).toVar();
    const Tu = normalize(dpx.mul(my.y).sub(dpy.mul(mx.y)).mul(sg).add(vec3(1e-14, 0, 0))).toVar();
    const Tv = normalize(dpy.mul(mx.x).sub(dpx.mul(my.x)).mul(sg).add(vec3(0, 0, 1e-14))).toVar();
    const toEye = T.cameraPosition.sub(P).toVar(), dist = length(toEye).toVar(), V = toEye.div(max(dist, 1e-3)).toVar();

    const W = P.xz.add(vec2(0.7, 0.4).mul(P.y)).toVar(), wx = dpx.xz.toVar(), wy = dpy.xz.toVar();
    const nz = (s: number, r: N): N => texture(o.noise, rot(W, r).div(s)).grad(rot(wx, r).div(s), rot(wy, r).div(s)).toVar();
    const n1 = nz(131, vec2(1, 0)), n2 = nz(23.7, vec2(0.8, 0.6)), n3 = nz(5.3, vec2(0.28, -0.96));
    const level = smoothstep(0.5, 0.8, Ng.y);
    const F = texture(o.field, P.xz.sub(o.fieldAt.xy).mul(o.fieldAt.z)).level(0).mul(level).toVar();
    const fq = abs(P.xz.sub(o.fieldAt.xy).mul(o.fieldAt.z).sub(0.5)).toVar();
    const home = smoothstep(0.5, 0.42, max(fq.x, fq.y)).mul(level).toVar();

    const col = vec3(0.5).toVar(), rgh = float(0.8).toVar(), ao = float(1).toVar(), nxy = vec2(0).toVar(), hgt = float(0.5).toVar(), kind = float(-1).toVar();
    oMetal.assign(t4.w);

    If(t0.x.lessThan(0), () => {
      const st = m.mul(t4.xy).toVar(), gx = mx.mul(t4.xy).toVar(), gy = my.mul(t4.xy).toVar();
      const a = texture(o.legacy, st).depth(layer).grad(gx, gy).toVar(), b = unpackRelief(texture(o.legacy, st).depth(layer.add(LAYERS.length)).grad(gx, gy)).toVar();
      col.assign(a.rgb.mul(tint).mul(n1.r.sub(0.5).mul(0.2).add(n2.g.sub(0.5).mul(0.12)).mul(t4.z).add(1)).mul(a.a.mul(0.5).add(0.5)));
      rgh.assign(b.b); nxy.assign(b.rg.mul(2).sub(1));
    }).Else(() => {
      kind.assign(t1.w);
      const slice = int(t0.x.add(0.5)).toVar(), sc = t0.yz.toVar(), mode = t1.x;
      const gx = mx.mul(sc).toVar(), gy = my.mul(sc).toVar();
      const A = (s: N, at: N, x: N, y: N): N => texture(o.scans, at).depth(s).grad(x, y);
      const B = (s: N, at: N, x: N, y: N): N => unpackRelief(texture(o.scans, at).depth(s.add(half)).grad(x, y));

      const rA = vec2(1, 0).toVar(), oA = vec2(0).toVar(), rB = vec2(1, 0).toVar(), oB = vec2(0).toVar(), mixB = float(0).toVar();
      const size = max(t1.y, 0.1).toVar(), slab = vec2(0.5).toVar();
      If(mode.lessThan(0.5), () => {
        const k = n3.r.mul(0.8).add(n2.r.mul(5)).toVar(), i = floor(k).toVar();
        const place = (j: N, r: N, off: N) => { const hh = h2(vec2(j.add(64), lf.mul(7.13).add(3))).toVar(), an = fract(hh.x.mul(91.7)).mul(6.2832); r.assign(vec2(cos(an), sin(an))); off.assign(hh); };
        mixB.assign(smoothstep(0.7, 1.0, fract(k)));
        place(i, rA, oA); place(i.add(1), rB, oB);
      }).ElseIf(mode.greaterThan(1.5), () => {
        slab.assign(h2(floor(m.div(size)).add(4096)));
        const turn = floor(fract(slab.x.mul(37.1)).mul(4)).mul(1.5708);
        rA.assign(vec2(cos(turn), sin(turn)));
        oA.assign(slab.mul(5.3));
      });
      const isSlab = step(1.5, mode).toVar();
      const edge = (p: N): N => { const f = fract(p.div(size)).sub(0.5).mul(size); return float(0.5).mul(size).sub(abs(f)); };
      const groove = (p: N): N => { const e = edge(p); return smoothstep(0.003, 0.012, min(e.x, e.y)); };

      const gAx = rot(gx, rA).toVar(), gAy = rot(gy, rA).toVar();
      const at = (p: N, r: N, off: N): N => rot(p.mul(sc), r).add(off);

      const mm = vec2(m).toVar();
      if (steps) {
        const depth = t0.w.mul(smoothstep(16, 7, dist)).mul(level).toVar();
        If(depth.greaterThan(0.0005), () => {
          const useB = mixB.greaterThan(0.5).toVar();
          const pr = vec2(select(useB, rB, rA)).toVar(), po = vec2(select(useB, oB, oA)).toVar();
          const lod = T.log2(max(length(gx).mul(length(gy)).mul((1.5 * texels) ** 2), 1e-6)).mul(0.5).max(0).toVar();
          const deep = (p: N): N => {
            const v = saturate(texture(o.scans, at(p, pr, po)).depth(slice).level(lod).a.sub(0.03).div(0.94));
            return mix(v, groove(p).mul(0.5).add(0.3).add(v.mul(0.2)), isSlab).oneMinus();
          };
          const up = max(dot(V, Ng), 0.3).toVar();
          const full = vec2(dot(V, Tu), dot(V, Tv)).div(up).mul(depth).toVar();
          const span = length(vec2(full.x.mul(my.y).sub(full.y.mul(my.x)), mx.x.mul(full.y).sub(mx.y.mul(full.x)))).div(max(abs(det), 1e-9));
          const dd = float(1).div(clamp(T.ceil(span), 2, floor(mix(float(steps), float(3), up)))).toVar(), ds = full.mul(dd).toVar();
          mm.assign(m.add(full.mul(0.35)));
          const cur = float(0).toVar(), d = deep(mm).toVar(), prev = float(d).toVar();
          Loop(steps, () => {
            If(cur.greaterThanEqual(d), () => { T.Break(); });
            mm.subAssign(ds); cur.addAssign(dd); prev.assign(d); d.assign(deep(mm));
          });
          const after = d.sub(cur).toVar(), before = prev.sub(cur.sub(dd));
          mm.addAssign(ds.mul(select(cur.greaterThan(0), saturate(after.div(min(after.sub(before), -1e-4))), float(0))));
        });
      }

      const ua = at(mm, rA, oA).toVar(), a = A(slice, ua, gAx, gAy).toVar(), b = B(slice, ua, gAx, gAy).toVar();
      col.assign(a.rgb); hgt.assign(a.a); rgh.assign(b.r); ao.assign(b.b); nxy.assign(unrot(bumpOf(b), rA));
      If(mixB.greaterThan(0.002), () => {
        const bx = rot(gx, rB).toVar(), by = rot(gy, rB).toVar(), ub = at(mm, rB, oB).toVar();
        const a2 = A(slice, ub, bx, by).toVar(), b2 = B(slice, ub, bx, by).toVar(), t = over(mixB, hgt, a2.a, 0.2).toVar();
        col.assign(mix(col, a2.rgb, t)); hgt.assign(mix(hgt, a2.a, t)); rgh.assign(mix(rgh, b2.r, t)); ao.assign(mix(ao, b2.b, t));
        nxy.assign(mix(nxy, unrot(bumpOf(b2), rB), t));
      });
      col.mulAssign(t2.rgb.mul(tint)); nxy.mulAssign(t2.w);

      const lay = (s: N, scale: N, t: N, soft: number, gain: N = vec3(1)) => {
        const w = saturate(t).toVar();
        If(w.greaterThan(0.01).and(s.greaterThan(-0.5)), () => {
          const R = vec2(0.866, 0.5), si = int(s.add(0.5)).toVar();
          const u = rot(P.xz, R).mul(scale).toVar(), x = rot(wx, R).mul(scale).toVar(), y = rot(wy, R).mul(scale).toVar();
          const a2 = A(si, u, x, y).toVar(), k = over(w, hgt, a2.a, soft).toVar(), b2 = B(si, u, x, y).toVar();
          const nw = unrot(bumpOf(b2), R).toVar(), nw3 = vec3(nw.x, 0, nw.y);
          col.assign(mix(col, a2.rgb.mul(gain), k)); rgh.assign(mix(rgh, b2.r, k)); ao.assign(mix(ao, b2.b, k));
          nxy.assign(mix(nxy, vec2(dot(nw3, Tu), dot(nw3, Tv)), k)); hgt.assign(mix(hgt, a2.a, k));
        });
      };
      const cavity = saturate(float(0.6).sub(hgt).mul(2.5)).toVar();
      const fringe = saturate(float(1).sub(F.r.mul(2))).mul(home).toVar();

      const soft = n1.r.mul(0.55).add(n2.g.mul(0.45)).toVar();

      If(kind.lessThan(0.5), () => {
        const wood = step(tint.g, 0.6).toVar();
        const keep = mix(tint, vec3(0.75), wood).toVar(), meadow = meadowShare(tint, bf, n3);
        const drift = smoothstep(0.72, 1.0, n1.g.mul(0.6).add(n2.g.mul(0.4)).add(n3.g.sub(0.5).mul(0.15)));
        const worn = saturate(F.r.mul(2.0).add(n3.g.sub(0.5).mul(0.6).mul(smoothstep(0.1, 0.3, F.r)))).mul(smoothstep(0.3, 0.75, n2.r.add(n3.r.mul(0.4)).sub(0.15)));
        col.mulAssign(mix(vec3(0.8, 0.9, 0.92), vec3(1.2, 1.1, 1.0), soft).mul(n3.b.sub(0.5).mul(0.24).add(1)));
        lay(t3.x, t3.y, max(max(max(drift.mul(0.45), meadowDry(meadow, n2, n3)), worn.mul(0.75)), max(smoothstep(0.55, 1.1, F.b.add(n2.g.mul(0.5))).mul(0.75), wood.mul(0.85))), 0.5, keep.mul(vec3(0.88, 1.0, 0.85)));
        lay(t3.z, t3.w, max(saturate(F.r.mul(2.3).sub(0.65).add(n3.g.sub(0.5).mul(0.5)).mul(smoothstep(0.05, 0.2, F.r))).mul(smoothstep(0.55, 0.8, n2.b)), wood.mul(smoothstep(0.4, 0.65, n2.r.mul(0.6).add(n3.g.mul(0.4))))), 0.25, vec3(1.15));
        meadowShade({ share: meadow, col, ao, bump: nxy, hgt, mid: n2, fine: n3, noise: o.noise, p: W, dx: wx, dy: wy, dist });
        col.mulAssign(T.pow(saturate(V.y).oneMinus(), 4).mul(0.15).add(1));
      }).ElseIf(kind.lessThan(1.5), () => {
        const age = smoothstep(0.15, 0.85, soft).toVar();
        const own = o.worn ? float(1).sub(smoothstep(o.worn - 16, o.worn * 0.55, dist).mul(step(3.5, bf))) : float(1);
        col.mulAssign(mix(vec3(1.1), mix(vec3(0.9, 0.9, 0.92), vec3(1.35, 1.33, 1.3), age), own.mul(0.6).add(0.4)).mul(n3.g.sub(0.5).mul(0.12).add(1)));
        if (steps) {
          const R = vec2(0.6, -0.8), mot = A(slice, rot(m.mul(sc).mul(0.27), R).add(0.31), gx.mul(0.4), gy.mul(0.4)).g;
          col.mulAssign(clamp(mot.div(t1.y).sub(1).mul(0.8).add(1), 0.85, 1.18).sub(1).mul(own.mul(0.4).add(0.6)).add(1));
        }
        rgh.addAssign(age.sub(0.5).mul(0.12));
        col.assign(mix(col, vec3(0.19, 0.165, 0.13), fringe.mul(cavity.mul(0.5).add(0.25)).mul(n3.g.add(0.4).min(1))));
      }).ElseIf(kind.lessThan(2.5), () => {
        const stain = smoothstep(0.5, 0.95, n2.g.mul(0.55).add(n3.g.mul(0.45))).mul(t1.z).toVar();
        const tone = mix(0.9, 1.08, n1.r).mul(mix(1, 0.86, stain));
        col.mulAssign(tone);
        col.mulAssign(mix(vec3(1), vec3(1.0, 0.97, 0.92), stain));
        rgh.addAssign(stain.mul(-0.06));
        If(isSlab.greaterThan(0.5), () => {
          const fresh = smoothstep(0.93, 0.94, slab.y).mul(0.14);
          col.mulAssign(vec3(1, 0.995, 0.985).mul(slab.x.sub(0.5).mul(0.14).add(1.02).add(fresh)));
          rgh.addAssign(slab.y.sub(0.5).mul(0.08));
          const f = fract(mm.div(size)).sub(0.5).toVar(), e = edge(mm).toVar(), d = min(e.x, e.y).toVar();
          const wide = max(abs(mx.x).add(abs(my.x)), abs(mx.y).add(abs(my.y)));
          const blur = max(select(e.x.lessThan(e.y), abs(mx.x).add(abs(my.x)), abs(mx.y).add(abs(my.y))).max(wide.mul(0.1)), 0.002).toVar();
          const half = float(0.007), seen = smoothstep(half.add(blur), half.sub(blur).max(0), d.add(n3.a.sub(0.5).mul(0.004))).mul(saturate(float(0.02).div(blur))).toVar();
          const margin = smoothstep(0.065, 0.045, d.add(n3.a.sub(0.5).mul(0.01))).toVar();
          col.mulAssign(margin.mul(0.05).add(1));
          rgh.subAssign(margin.mul(0.1));
          nxy.mulAssign(float(1).sub(margin.mul(0.6)));
          const lip = vec2(smoothstep(0.016, 0.004, e.x), smoothstep(0.016, 0.004, e.y)).mul(T.sign(f)).mul(saturate(float(0.03).div(blur)));
          nxy.addAssign(lip.mul(0.5)).addAssign(slab.sub(0.5).mul(0.03));
          col.assign(mix(col, vec3(0.07, 0.064, 0.056).mul(tint), seen.mul(0.9)));
          ao.mulAssign(float(1).sub(seen.mul(0.5)));
          hgt.assign(mix(hgt.mul(0.3).add(0.7), 0.1, seen));
        });
        col.assign(mix(col, vec3(0.13, 0.115, 0.085), fringe.mul(n3.g.mul(0.35).add(0.2))));
      }).ElseIf(kind.lessThan(3.5), () => {
        const dust = smoothstep(0.35, 0.9, soft.add(n3.b.sub(0.5).mul(0.3))).toVar();
        const lum = T.luminance(col).toVar();
        col.assign(mix(col, vec3(lum.mul(1.25), lum.mul(1.12), lum), dust.mul(0.3)));
        col.mulAssign(mix(0.86, 1.12, n2.r));
        const fill = saturate(cavity.mul(1.4)).mul(saturate(fringe.mul(1.6).add(F.b.mul(0.5)).add(dust.mul(0.15)))).toVar();
        col.assign(mix(col, vec3(0.075, 0.075, 0.04), fill.mul(0.7)));
        rgh.addAssign(dust.mul(0.08).add(fill.mul(0.1)));
      }).Else(() => {
        col.mulAssign(mix(vec3(0.8, 0.79, 0.78), vec3(1.15, 1.13, 1.1), soft).mul(n3.g.sub(0.5).mul(0.25).add(1)));
        const rim = float(RIM.at).sub(F.g.add(F.r.mul(1.5))).add(n3.r.sub(0.5).mul(RIM.sway)).add(n3.a.sub(0.5).mul(RIM.grain)).mul(RIM.gain).add(0.5);
        lay(t3.x, t3.y, saturate(rim).mul(home).mul(t1.z), RIM.soft, vec3(0.95, 1.0, 0.85));
      });
    });
    for (const h of HOOKS) h({ color: col, roughness: rgh, ao, bump: nxy, position: P, uv: m, height: hgt, pixel, dist, field: F, dx: mx, dy: my, broad: n1, mid: n2, fine: n3, noise: o.noise, layer, bias: bf, kind });

    oCol.assign(clamp(col.mul(ao.mul(0.3).add(0.7)), 0, 1));
    oRough.assign(clamp(rgh, 0.3, 1));
    oAo.assign(ao);
    oNrm.assign(normalize(Ng.add(Tu.mul(nxy.x)).add(Tv.mul(nxy.y))));
    return vec4(oCol, 1);
  });

  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = 'world.ground';
  markSoftLayers(mat);
  mat.colorNode = shade();
  mat.roughnessNode = oRough; mat.metalnessNode = oMetal; mat.aoNode = oAo;
  mat.normalNode = T.transformNormalToView(oNrm);
  return mat;
}
