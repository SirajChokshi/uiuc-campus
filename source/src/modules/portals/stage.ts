
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const { Fn, If, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, abs, fract, floor, dot, normalize, length, select, clamp } = T;
const uf = (v = 0): N => T.uniform(v);
const u2 = (x = 0, y = 0): N => T.uniform(new THREE.Vector2(x, y));
const u3 = (x = 0, y = 0, z = 0): N => T.uniform(new THREE.Vector3(x, y, z));
const u4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w));
const um = (): N => T.uniform(new THREE.Matrix4());

function rt(w: number, h: number, name: string, depth = false) {
  const t = new THREE.RenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: depth, generateMipmaps: false });
  t.texture.name = name; t.texture.colorSpace = THREE.NoColorSpace;
  t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
  return t;
}
const toL = (c: N): N => T.pow(max(c, 0), vec3(2.2));
const toS = (c: N): N => T.pow(max(c, 0), vec3(1 / 2.2));

const hash = (p: N): N => fract(T.sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
function noise(p: N): N {
  const i = floor(p).toVar(), f = fract(p).toVar(), w = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), w.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), w.x), w.y);
}
const within = (p: N, x0: N, y0: N, x1: N, y1: N): N => min(min(p.x.sub(x0), float(x1).sub(p.x)), min(p.y.sub(y0), float(y1).sub(p.y)));

export const FINISH_ID = { wood: 0, glazed_wood: 1, metal: 2, glass: 3, elevator: 4 } as const;

export class Stage {
  readonly u = {
    eye: u3(), rays: um(),
    plate: um(),
    size: u2(1, 2.2),
    swing: u4(1, 0, 0, 0),
    leaf: u4(1, 1, 0, 0),
    tint: u3(0.2, 0.1, 0.05),
    blend: u4(0, 0, 0, 0),
    misc: u4(0, 1, 0, 0),
    beyond: u4(0, 1, 1, 0),
    ghost: u4(0, 0.6, 1.7, 0),
    ghostGain: u4(1, 0, 0, 0),
    meter: u4(0.5, 0.5, 0.1, 0.2),
    px: uf(0.002),
    wallTone: u3(0.5, 0.48, 0.45),
    seat: u3(0.1, 0, 0),
    live: u4(0, 0, 0, 0),
    skin: um(),
    seen: um(), seenAt: um(),
    room: u4(0, 0, 0, 0),
    floorTone: u3(0.36, 0.31, 0.26),
    dado: u4(0.3, 0.27, 0.24, 1),
    transom: u2(0, 0),
  };
  readonly near = rt(4, 4, 'portal.near');
  readonly far = rt(4, 4, 'portal.far');
  readonly first = rt(4, 4, 'portal.first');
  readonly kept = [rt(4, 4, 'portal.kept'), rt(4, 4, 'portal.kept')];
  private light = rt(2, 1, 'portal.light');
  private blank = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  private r: THREE.WebGPURenderer;
  private quad: THREE.QuadMesh;
  private gauge: THREE.QuadMesh;
  private ghostTex: N;
  private maskTex: N;
  readonly copy: (src: THREE.RenderTarget, dst: THREE.RenderTarget, w: number, h: number) => void;

  constructor(r: THREE.WebGPURenderer) {
    this.r = r; this.blank.needsUpdate = true;
    const U = this.u;
    const A = T.texture(this.near.texture), B = T.texture(this.far.texture), C = T.texture(this.first.texture), M = T.texture(this.light.texture);
    this.ghostTex = T.texture(this.blank);
    const G = this.ghostTex;
    this.maskTex = T.texture(this.blank);
    const S = (t: N, st: N): N => toL(t.sample(st).level(0).rgb);

    const gm = new THREE.NodeMaterial(); gm.depthTest = gm.depthWrite = false;
    gm.fragmentNode = Fn(() => {
      const around = T.uv().x.greaterThan(0.5), sum = vec3(0).toVar(), weight = float(0).toVar();
      for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) {
        const a = (i - 2) / 2.5, b = (j - 2.5) / 3;
        const inner = vec2(a, b * (b > 0 ? 1 : 0.8)), outer = vec2((i < 2 ? -1 : 1) * (1.35 + (i % 2) * 0.5), b);
        const q = select(around, outer, inner);
        const st = clamp(U.meter.xy.add(q.mul(U.meter.zw)), 0.01, 0.99).toVar(), c = C.sample(st).level(0).toVar();
        sum.addAssign(mix(A.sample(st).level(0).rgb, c.rgb, U.live.x).mul(mix(1, c.a, U.live.x)));
        weight.addAssign(mix(1, c.a, U.live.x));
      }
      return vec4(select(weight.greaterThan(2), sum.div(max(weight, 1)), vec3(0.3)), 1);
    })();
    this.gauge = new THREE.QuadMesh(gm);

    const cm = new THREE.NodeMaterial(); cm.depthTest = cm.depthWrite = false;
    const src = T.texture(this.near.texture); cm.fragmentNode = vec4(src.sample(T.uv()).rgb, mix(1, T.step(this.maskTex.sample(T.uv()).level(0).r, 0.5), U.live.x));
    const cq = new THREE.QuadMesh(cm);
    this.copy = (s, d, w, h) => { d.setSize(w, h); src.value = s.texture; this.paint(cq, d); };

    const m = new THREE.NodeMaterial(); m.name = 'portal.stage'; m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending;
    m.fragmentNode = Fn(() => {
      const st = T.uv().toVar();
      const o = U.eye, d = normalize(U.rays.mul(vec4(st.x.mul(2).sub(1), st.y.mul(-2).add(1), -1, 0)).xyz).toVar();
      const hw = U.size.x.mul(0.5).toVar(), H = U.size.y.toVar();
      const doorAvg = S(M, vec2(0.25, 0.5)).toVar(), ambAvg = S(M, vec2(0.75, 0.5)).toVar();
      const la = T.luminance(ambAvg).toVar();
      const hue = clamp(ambAvg.div(max(la, 0.002)), 0.75, 1.3);
      const irr = mix(vec3(1), hue, 0.6).mul(clamp(la.mul(3.0), 0.09, 1.6)).toVar();

      const plateUV = (p: N): N => { const c = U.plate.mul(vec4(p, 1)).toVar(); return c.xy.div(max(c.w, 1e-3)).mul(vec2(0.5, -0.5)).add(0.5); };
      const mirror = (q: N): N => abs(abs(q).mod(2).sub(1)).oneMinus().clamp(0.001, 0.999);
      const plateAt = (p: N): N => S(A, select(U.live.y.greaterThan(0.5), st, select(U.live.x.greaterThan(0.5), plateUV(p).clamp(0.001, 0.999), mirror(plateUV(p)))));
      const skinUV = (p: N): N => { const c = U.skin.mul(vec4(p, 1)).toVar(); return c.xy.div(max(c.w, 1e-3)).mul(vec2(0.5, -0.5)).add(0.5).clamp(0.001, 0.999); };
      const skinAt = (p: N): N => mix(S(A, mirror(plateUV(p))), S(C, skinUV(p)), U.live.x);
      const farAt = (): N => S(B, st).mul(U.beyond.z);

      const ghostAt = (): N => {
        const g = vec3(0).toVar();
        If(U.ghost.x.greaterThan(3.5), () => {
          const p = o.add(d.mul(float(-1.2).sub(o.z).div(min(d.z, -0.05))));
          const q = vec3(clamp(p.x.mul(0.8), hw.mul(-0.85), hw.mul(0.85)), clamp(float(1.4).add(p.y.sub(1.4).mul(0.85)), 0.3, H.sub(0.2)), 0);
          g.assign(skinAt(q));
        }).ElseIf(U.ghost.x.greaterThan(2.5), () => { g.assign(S(G, st)); }).ElseIf(U.ghost.x.greaterThan(0.5), () => {
          const q = vec2(0).toVar();
          If(U.ghost.x.greaterThan(1.5), () => {
            const yaw = T.atan(d.x.negate(), d.z.negate()).sub(U.ghost.w);
            q.assign(vec2(fract(yaw.div(-Math.PI * 2).add(0.5)), T.asin(clamp(d.y, -1, 1)).div(-Math.PI).add(0.5)));
          }).Else(() => {
            const v = d.xy.div(max(d.z.negate(), 0.05)).div(U.ghost.y);
            q.assign(vec2(v.x.div(U.ghost.z), v.y.negate()).mul(0.5).add(0.5).clamp(0.002, 0.998));
          });
          const c = G.sample(q).level(0).rgb;
          g.assign(select(U.ghostGain.y.greaterThan(0.5), toL(c), c).mul(U.ghostGain.x));
        }).ElseIf(U.beyond.x.lessThan(0.5), () => {
          const own = U.room.z.greaterThan(0);
          const W = select(own, max(select(d.x.greaterThan(0), U.room.y, U.room.x), abs(o.x).add(0.3)), max(hw.add(1.6), 3.2)).toVar(), R = select(own, U.room.w, max(H.add(1.0), 3.4)).toVar(), D = select(own, U.room.z, float(9)).toVar();
          const tx = select(d.x.greaterThan(0), W, W.negate()).sub(o.x).div(select(abs(d.x).lessThan(1e-4), float(1e-4), d.x)).toVar();
          const ty = select(d.y.greaterThan(0), R, float(0)).sub(o.y).div(select(abs(d.y).lessThan(1e-4), float(1e-4), d.y)).toVar();
          const tz = D.negate().sub(o.z).div(min(d.z, -1e-3)).toVar();
          const t = min(min(tx, ty), tz).toVar(), p = o.add(d.mul(t)).toVar();
          const depth = p.z.negate().toVar();
          const lamp = smoothstep(1.6, 0.0, length(vec2(abs(p.x).sub(1.1), fract(depth.div(3.2)).sub(0.5).mul(3.2)).mul(vec2(1.4, 0.8)))).toVar();
          const pool = smoothstep(3.2, 0.0, length(vec2(abs(p.x).sub(1.0), fract(depth.div(3.2)).sub(0.5).mul(4))));
          const wall = select(own.and(p.y.lessThan(1.0)), U.dado.xyz, U.wallTone).mul(mix(0.55, 1.0, smoothstep(0, 2.6, p.y))).mul(select(p.y.lessThan(1.0).and(own.not()), float(0.62), float(1))).toVar();
          const flo = select(own, U.floorTone, vec3(0.36, 0.31, 0.26)).mul(pool.mul(0.6).add(0.55));
          const ceil = vec3(0.5, 0.48, 0.44).add(vec3(1.6, 1.35, 1.0).mul(lamp));
          const inner = smoothstep(-0.15, 0.15, within(p, -1.1, -1, 1.1, 2.5)).mul(select(own, U.dado.w, float(1)));
          const back = mix(wall.mul(0.8), vec3(0.75, 0.62, 0.46), inner.mul(0.7));
          const c = select(t.equal(tz), back, select(t.equal(ty), select(d.y.greaterThan(0), ceil, flo), wall.mul(smoothstep(0, 1.2, depth).mul(0.4).add(0.6))));
          const edge = min(W.sub(abs(p.x)).add(select(t.equal(tx), float(9), float(0))), min(D.sub(depth).add(select(t.equal(tz), float(9), float(0))), min(p.y, R.sub(p.y)).add(select(t.equal(ty), float(9), float(0)))));
          g.assign(c.mul(smoothstep(0, 1.2, edge).mul(0.35).add(0.65)).mul(mix(vec3(1.0, 0.9, 0.76), vec3(1.0, 0.96, 0.9), select(own, float(1), float(0)))).mul(0.62));
        }).Else(() => {
          const day = U.beyond.y, hy = d.y;
          const sky = mix(mix(vec3(0.03, 0.035, 0.06), vec3(0.72, 0.8, 0.9), day), mix(vec3(0.01, 0.015, 0.035), vec3(0.32, 0.5, 0.82), day), smoothstep(0, 0.6, hy));
          const az = d.x.div(max(d.z.negate(), 0.1)).toVar();
          const trees = noise(vec2(az.mul(2.2), 3.1)).mul(0.16).add(0.06);
          const crown = mix(vec3(0.012, 0.014, 0.016), vec3(0.13, 0.2, 0.09), day);
          const gnd = mix(vec3(0.03, 0.028, 0.026), vec3(0.36, 0.35, 0.31), day).mul(mix(0.6, 1, smoothstep(-0.8, -0.05, hy)));
          const up = mix(crown, sky, smoothstep(trees.sub(0.08), trees.add(0.12), hy));
          g.assign(mix(gnd, up, smoothstep(-0.04, 0.04, hy)));
          If(U.transom.y.greaterThan(0), () => {
            const sx = clamp(az.mul(0.5), hw.mul(-0.4), hw.mul(0.4)).toVar(), lo = vec3(0).toVar(), hi = vec3(0).toVar();
            for (const o2 of [-0.45, -0.27, -0.09, 0.09, 0.27, 0.45]) {
              const x = clamp(sx.add(hw.mul(o2)), hw.mul(-0.85), hw.mul(0.85)).toVar();
              lo.addAssign(skinAt(vec3(x, U.transom.x, 0)));
              hi.addAssign(skinAt(vec3(x, U.transom.y, 0)));
            }
            const seen = mix(lo, hi, smoothstep(0, 0.3, hy)).div(6);
            g.assign(mix(g, mix(seen.mul(0.7), seen, smoothstep(-0.3, 0.05, hy)), 0.6));
          });
        });
        return g;
      };
      const glazed = (): N => {
        const lw = select(U.leaf.x.greaterThan(1.5), hw, U.size.x).toVar();
        const p = o.add(d.mul(max(o.z, 0).negate().div(min(d.z, -0.02)))).toVar();
        const held = U.live.w.greaterThan(2.5);
        If(held, () => { const c = U.seenAt.mul(vec4(st.x.mul(2).sub(1), st.y.mul(-2).add(1), 0, 1)).toVar(); p.assign(vec3(c.xy.div(max(c.w, 1e-3)), 0)); });
        const x = clamp(p.x.add(hw), 0, U.size.x.sub(0.001)).toVar(), i = floor(x.div(lw)).toVar(), u = x.sub(i.mul(lw)).toVar();
        const wood = U.leaf.z.lessThan(1.5);
        const side = select(wood, float(0.2), float(0.15)).toVar(), low = select(wood, float(1.28), float(0.32)).toVar(), top = max(H.sub(0.2), low.add(0.3)).toVar();
        const fold = (v: N, a: N, b: N): N => { const s = max(float(b).sub(a), 0.05); return abs(abs(float(v).sub(a)).mod(s.mul(2)).sub(s)).sub(s).negate().add(a); };
        const qx = fold(u, side, lw.sub(side)).add(i.mul(lw)).sub(hw);
        const y = fold(clamp(p.y, low.sub(0.6), top.add(0.6)), low, top).toVar();
        const qy = select(abs(y.sub(1.02)).lessThan(0.08), select(y.lessThan(1.02), float(1.88).sub(y), float(2.2).sub(y)), y);
        const g = vec3(0).toVar();
        If(held, () => {
          const at = (v: N): N => { const c = U.seen.mul(vec4(v, 1)).toVar(); return c.xy.div(max(c.w, 1e-3)).mul(vec2(0.5, -0.5)).add(0.5).clamp(0.001, 0.999); };
          const c = B.sample(at(vec3(qx, qy, 0))).level(0).toVar();
          g.assign(toL(mix(B.sample(at(p)).level(0).rgb, c.rgb, T.step(0.5, c.a))));
        }).Else(() => {
          const q = plateUV(vec3(qx, qy, 0)).clamp(0.001, 0.999).toVar();
          If(U.live.z.greaterThan(0).and(this.maskTex.sample(q).level(0).r.greaterThan(0.5)), () => { q.assign(st); });
          g.assign(S(A, q));
        });
        return g;
      };
      const through = (): N => {
        const c = vec3(0).toVar();
        If(U.live.w.greaterThan(1.5).and(U.live.w.lessThan(2.5)), () => { c.assign(S(A, st)); }).ElseIf(U.live.w.greaterThan(0.5), () => { c.assign(glazed()); }).ElseIf(U.blend.z.greaterThan(0.999), () => { c.assign(farAt()); }).ElseIf(U.blend.z.lessThan(0.001), () => { c.assign(ghostAt()); }).Else(() => { c.assign(mix(ghostAt(), farAt(), U.blend.z)); });
        return c;
      };

      const out = vec3(0).toVar();
      If(U.blend.w.greaterThan(0.999), () => { out.assign(farAt()); }).Else(() => {
        const dz = select(abs(d.z).lessThan(1e-5), float(-1e-5), d.z).toVar();
        const tw = o.z.negate().div(dz).toVar();
        const tg = select(d.y.lessThan(-1e-5), o.y.negate().div(min(d.y, -1e-5)), float(1e9)).toVar();
        const open = float(0).toVar();

        If(U.beyond.w.greaterThan(0.5), () => { out.assign(plateAt(o.add(d.mul(5)))); }).ElseIf(o.z.lessThanEqual(0.001), () => { open.assign(1); }).ElseIf(dz.greaterThan(0), () => {
          out.assign(plateAt(o.add(d.mul(4))));
        }).Else(() => {
          const P = o.add(d.mul(min(tw, tg))).toVar();
          const near = plateAt(P).toVar();
          const px = U.px.mul(tw).toVar();
          const gap = max(abs(P.x).sub(hw), P.y.sub(H)).toVar();
          const onWall = tg.greaterThanEqual(tw);
          If(onWall.and(gap.lessThan(0)), () => { open.assign(1); out.assign(near); }).Else(() => {
            const c = near.toVar();
            If(U.misc.y.greaterThan(0), () => {
              const cw = float(0.085);
              const shade = smoothstep(0.45, 0.0, gap).mul(0.28);
              If(onWall, () => {
                c.mulAssign(shade.oneMinus());
                const cov = smoothstep(px, px.negate(), gap.sub(cw));
                const tone = select(U.leaf.z.greaterThan(2.5), U.tint, mix(U.tint, U.wallTone, 0.15)).mul(irr);
                const prof = gap.div(cw), bev = smoothstep(0, 0.25, prof).mul(0.3).add(0.7).mul(smoothstep(1, 0.75, prof).mul(0.25).add(0.75));
                c.assign(mix(c, tone.mul(bev), cov));
              }).Else(() => {
                const sill = within(vec2(P.x, P.z), hw.negate().sub(0.06), -1, hw.add(0.06), 0.12);
                c.assign(mix(c.mul(smoothstep(0.6, 0, max(P.z, abs(P.x).sub(hw))).mul(0.25).oneMinus()), vec3(0.3).mul(irr), smoothstep(0, 0.01, sill).mul(0.8)));
              });
              c.assign(mix(near, c, U.misc.y));
            });
            out.assign(c);
          });
        });

        If(open.greaterThan(0.5), () => {
          const n = U.leaf.x, fin = U.leaf.z;
          const lw = select(n.greaterThan(1.5), hw, U.size.x).toVar();
          const best = float(1e9).toVar(), bu = vec2(0).toVar(), closed = vec2(0).toVar(), face = float(0).toVar(), turn = float(0).toVar(), side = float(0).toVar();
          const TH = 0.045, REV = U.seat.x;
          const ca = U.swing.x, sa = U.swing.y;
          for (let i = 0; i < 2; i++) {
            const sgn = (i === 0 ? select(n.greaterThan(1.5), float(-1), U.leaf.y) : float(1)).toVar();
            If(n.greaterThan(i + 0.5), () => {
              const dir = sgn.negate().toVar();
              const hx = sgn.mul(hw).add(sgn.mul(U.swing.z)).toVar(), hz = REV.negate();
              const al = vec2(dir.mul(ca), sa.negate()).toVar(), nm = vec2(dir.mul(sa), ca).toVar();
              const rel = vec2(o.x.sub(hx), o.z.sub(hz)).toVar(), r2 = vec2(d.x, d.z).toVar();
              const lo = vec3(dot(rel, al), o.y, dot(rel, nm)).toVar(), ld0 = vec3(dot(r2, al), d.y, dot(r2, nm)).toVar();
              const ld = vec3(select(abs(ld0.x).lessThan(1e-5), float(1e-5), ld0.x), select(abs(ld0.y).lessThan(1e-5), float(1e-5), ld0.y), select(abs(ld0.z).lessThan(1e-5), float(1e-5), ld0.z));
              const inv = vec3(1).div(ld).toVar();
              const t0 = vec3(0.003, 0.01, -TH).sub(lo).mul(inv).toVar(), t1 = vec3(lw.sub(0.003), H.sub(0.005), 0).sub(lo).mul(inv).toVar();
              const tn = min(t0, t1).toVar(), tf = max(t0, t1).toVar();
              const tin = max(max(tn.x, tn.y), tn.z).toVar(), tout = min(min(tf.x, tf.y), tf.z).toVar();
              If(tin.lessThan(tout).and(tin.greaterThan(0)).and(tin.lessThan(best)), () => {
                best.assign(tin);
                const q = lo.add(ld0.mul(tin)).toVar();
                bu.assign(q.xy);
                closed.assign(vec2(sgn.mul(hw).add(dir.mul(q.x)), q.y));
                face.assign(select(tn.z.greaterThanEqual(max(tn.x, tn.y)), float(1), float(0)));
                side.assign(dir);
                turn.assign(ca.mul(0.55).add(0.45).add(nm.x.mul(-0.18)));
              });
            });
          }
          const inJamb = float(0).toVar(), jc = vec3(0).toVar();
          {
            const sx = select(abs(d.x).lessThan(1e-5), float(1e-5), d.x);
            const tx = select(sx.greaterThan(0), hw, hw.negate()).sub(o.x).div(sx).toVar();
            const ty = select(d.y.greaterThan(1e-5), H.sub(o.y).div(max(d.y, 1e-5)), float(1e9)).toVar();
            const t = min(min(tx, ty), tg).toVar();
            If(t.lessThan(best).and(t.greaterThan(0)).and(o.z.add(d.z.mul(t)).greaterThan(REV.add(TH + 0.04).negate())).or(t.equal(tg).and(t.lessThan(best)).and(o.z.add(d.z.mul(t)).greaterThan(-0.3)).and(t.greaterThan(0))), () => {
              inJamb.assign(1);
              const q = o.add(d.mul(t)).toVar();
              const tone = mix(mix(U.tint, doorAvg.div(max(irr, 0.07)), U.seat.y), U.wallTone, select(fin.greaterThan(2.5), float(0.0), float(0.35)));
              jc.assign(select(t.equal(tg), mix(vec3(0.28, 0.27, 0.26), doorAvg, 0.3).mul(max(irr, vec3(0.5))), tone.mul(irr).mul(select(t.equal(ty), float(0.45), float(0.7))).mul(smoothstep(REV.add(0.1).negate(), 0, q.z).mul(0.4).add(0.6))));
            });
          }
          const res = vec3(0).toVar();
          If(inJamb.greaterThan(0.5), () => { res.assign(jc); }).ElseIf(best.lessThan(1e8), () => {
            const q = bu, px = max(U.px.mul(best), 0.0008).toVar();
            const cov = (sd: N): N => smoothstep(px.negate(), px, sd);
            const cap = skinAt(vec3(closed, REV.negate())).toVar();
            const bare = mix(1, smoothstep(0.6, 1, C.sample(skinUV(vec3(closed, REV.negate()))).level(0).a), U.live.x).toVar();
            If(bare.lessThan(0.99), () => {
              for (const [mx, my] of [[true, 0], [false, 0.75], [true, 0.75], [false, -0.7]]) {
                const x = mx ? closed.x.negate() : closed.x;
                const c = C.sample(skinUV(vec3(x, clamp(closed.y.add(my), 0.1, H.sub(0.1)), REV.negate()))).level(0).toVar();
                const k = smoothstep(0.6, 1, c.a).mul(bare.oneMinus()).toVar();
                cap.assign(cap.mul(bare).add(toL(c.rgb).mul(k)).div(max(bare.add(k), 1e-3)));
                bare.addAssign(k);
              }
            });
            const alb = vec3(U.tint).toVar(), glass = float(0).toVar(), spec = float(0).toVar(), metal = float(0).toVar(), relief = float(1).toVar();
            alb.assign(mix(U.tint, clamp(doorAvg.div(max(irr, 0.07)), 0.03, 0.8), U.seat.y).max(vec3(0.035)));
            const wood = () => {
              const g = noise(vec2(q.x.mul(90), q.y.mul(3))).mul(0.6).add(noise(vec2(q.x.mul(22).add(noise(q.mul(vec2(6, 1.5))).mul(2)), q.y.mul(1.2))).mul(0.4));
              alb.mulAssign(g.mul(0.4).add(0.8));
            };
            const panel = (x0: N, y0: N, x1: N, y1: N) => {
              const sd = within(q, x0, y0, x1, y1).toVar();
              If(sd.greaterThan(0), () => {
                const l = q.x.sub(x0), r = float(x1).sub(q.x), b = q.y.sub(y0), t = float(y1).sub(q.y);
                const bevel = smoothstep(0.035, 0.02, sd);
                const left = select(side.greaterThan(0), l, r), right = select(side.greaterThan(0), r, l);
                const lit = select(t.lessThanEqual(sd), float(0.6), select(b.lessThanEqual(sd), float(1.25), select(left.lessThanEqual(right), float(0.78), float(1.12))));
                relief.mulAssign(mix(1.04, lit, bevel).mul(smoothstep(0, 0.008, sd).mul(0.35).add(0.65)));
              });
            };
            const bar = (x0: N, y0: N, x1: N, y1: N) => {
              const sd = within(q, x0, y0, x1, y1);
              const c = cov(sd).toVar();
              relief.mulAssign(smoothstep(-0.05, 0, within(q.add(vec2(0, 0.03)), x0, y0, x1, y1)).mul(0.35).oneMinus());
              metal.assign(max(metal, c)); glass.mulAssign(c.oneMinus());
              spec.assign(max(spec, c.mul(smoothstep(y1, y0, q.y))));
            };
            If(fin.lessThan(0.5), () => {
              wood();
              const mid = lw.mul(0.5).toVar();
              panel(0.13, 0.24, lw.sub(0.13), 0.85);
              panel(0.13, 1.08, mid.sub(0.05), H.sub(0.15)); panel(mid.add(0.05), 1.08, lw.sub(0.13), H.sub(0.15));
            }).ElseIf(fin.lessThan(1.5), () => {
              wood();
              panel(0.14, 0.2, lw.sub(0.14), 0.8);
              const sd = within(q, 0.14, 0.95, lw.sub(0.14), H.sub(0.14)).toVar();
              relief.mulAssign(smoothstep(-0.02, 0, sd).mul(0.3).oneMinus());
              const bars = min(abs(q.x.sub(lw.mul(0.5))), abs(q.y.sub(1.55))).sub(0.022);
              glass.assign(cov(min(sd, bars)));
            }).ElseIf(fin.lessThan(2.5), () => {
              alb.mulAssign(noise(q.mul(30)).mul(0.06).add(0.97));
              const sd = within(q, lw.mul(0.5).sub(0.11), 1.2, lw.mul(0.5).add(0.11), 1.9);
              relief.mulAssign(smoothstep(-0.025, 0, sd).mul(0.35).oneMinus());
              glass.assign(cov(sd));
              alb.assign(mix(alb, vec3(0.45), cov(float(0.25).sub(q.y)).mul(0.6)));
            }).ElseIf(fin.lessThan(3.5), () => {
              const sw = select(U.swing.w.greaterThan(0.5), float(0.055), float(0.09)).toVar();
              const sd = within(q, sw, select(U.swing.w.greaterThan(0.5), float(0.16), float(0.24)), lw.sub(sw), H.sub(0.11)).toVar();
              glass.assign(cov(sd.sub(0.008)));
              relief.mulAssign(mix(1, 0.3, cov(sd)));
              alb.mulAssign(noise(vec2(q.x.mul(200), q.y.mul(2))).mul(0.08).add(0.96));
            }).Else(() => {
              alb.mulAssign(noise(vec2(q.x.mul(400), q.y.mul(1.5))).mul(0.16).add(0.9));
              spec.assign(smoothstep(0, lw, q.x).mul(0.5));
              relief.mulAssign(0.9);
            });
            If(U.swing.w.lessThan(0.5), () => {
              If(U.leaf.w.greaterThan(0.5), () => bar(0.1, 0.98, lw.sub(0.1), 1.035)).ElseIf(fin.greaterThan(2.5), () => bar(lw.sub(0.075), 0.85, lw.sub(0.045), 1.2)).Else(() => {
                bar(lw.sub(0.2), 0.99, lw.sub(0.07), 1.015); bar(lw.sub(0.1), 0.96, lw.sub(0.06), 1.045);
              });
            });
            const ao = smoothstep(0, 0.25, q.x).mul(sa.mul(0.35)).add(sa.mul(0.35).oneMinus()).mul(smoothstep(0, 0.5, q.y).mul(0.2).add(0.8)).mul(mix(0.85, 1.1, q.y.div(H)));
            const light = irr.mul(turn).mul(ao).toVar();
            const brass = select(fin.lessThan(0.5), vec3(0.75, 0.55, 0.25), vec3(0.7, 0.71, 0.72));
            const solid = mix(alb.mul(relief), brass.mul(spec.mul(-0.6).add(1.25)), metal).mul(light).toVar();
            If(fin.greaterThan(3.5), () => { solid.mulAssign(T.sin(q.x.mul(5).add(d.x.mul(4))).mul(0.15).add(0.95)); });
            const keep = U.blend.y.mul(bare);
            const body = mix(solid, cap.mul(turn).mul(mix(1, ao, sa)), keep).toVar();
            If(face.lessThan(0.5), () => { res.assign(mix(alb, doorAvg.div(max(irr, 0.05)), keep).mul(irr).mul(0.62)); }).ElseIf(glass.greaterThan(0.01), () => {
              const fres = T.pow(saturate(abs(dot(d, normalize(vec3(side.mul(sa), 0, ca))))).oneMinus(), 4).toVar();
              const refl = mix(mix(ambAvg, vec3(0.5, 0.6, 0.75).mul(irr), 0.3).mul(smoothstep(0.2, H, q.y).mul(0.8).add(0.5)), cap, keep);
              const seen = through().mul(vec3(0.82, 0.9, 0.9));
              const pane = mix(seen, refl, clamp(fres.mul(0.7).add(mix(0.16, 0.55, U.blend.z.oneMinus().mul(0.6).add(keep.mul(ca).mul(ca)).min(1))), 0, 1));
              res.assign(mix(body, pane, glass));
            }).Else(() => { res.assign(body); });
          }).Else(() => { res.assign(through()); });
          out.assign(select(o.z.greaterThan(0.001), mix(out, res, U.blend.x), res));
        });
        If(U.live.z.greaterThan(0), () => { out.assign(mix(out, S(A, st), smoothstep(0.3, 0.7, this.maskTex.sample(st).level(0).r).mul(U.live.z))); });
        If(U.blend.w.greaterThan(0), () => { out.assign(mix(out, farAt(), U.blend.w)); });
      });
      If(U.misc.x.greaterThan(0), () => { out.assign(mix(out, S(C, st), U.misc.x)); });
      return vec4(toS(saturate(out)), 1);
    })();
    this.quad = new THREE.QuadMesh(m);
    this.quad.name = 'portal.stage';
  }

  setGhost(t: THREE.Texture | null) { this.ghostTex.value = t ?? this.blank; }
  setMask(t: THREE.Texture | null) { this.maskTex.value = t ?? this.blank; }
  fit(t: THREE.RenderTarget, w: number, h: number) { if (t.width !== w || t.height !== h) t.setSize(w, h); }
  into(t: THREE.RenderTarget, draw: () => void) {
    const prev = this.r.getRenderTarget();
    this.r.setRenderTarget(t);
    try { draw(); } finally { this.r.setRenderTarget(prev); }
  }
  meter() { this.paint(this.gauge, this.light); }
  draw() { this.paint(this.quad, this.r.getRenderTarget()); }
  async prepare() {
    if (!(this.r.backend as N).isWebGPUBackend) return;
    this.paint(this.gauge, this.light);
    const m = this.quad.material as N;
    let lent: N = null;
    this.quad.render({ render: () => { lent = m.vertexNode; } } as N);
    m.vertexNode = lent;
    await this.paint<Promise<void>>(this.quad, null, () => this.r.compileAsync(this.quad, this.quad.camera));
  }
  private paint<R = void>(q: THREE.QuadMesh, t: THREE.RenderTarget | null, f: () => unknown = () => q.render(this.r)): R {
    const r = this.r, prev = r.getRenderTarget(), tm = r.toneMapping, cs = r.outputColorSpace, mrt = r.getMRT(), xr = r.xr.enabled;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.ColorManagement.workingColorSpace; r.xr.enabled = false; r.setMRT(null);
    r.setRenderTarget(t);
    try { return f() as R; } finally { r.setRenderTarget(prev); r.toneMapping = tm; r.outputColorSpace = cs; r.xr.enabled = xr; r.setMRT(mrt); }
  }
  release() { for (const t of [this.near, this.far, this.first]) this.fit(t, 4, 4); }
}
