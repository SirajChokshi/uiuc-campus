import * as THREE from 'three/webgpu';
import { DepthStore } from './budget/depth/store.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, pow, abs, fract, floor, normalize, texture, uv, uf, u2, u3, type N } from './tsl.ts';

export class Screen {
  private proj: N = T.uniform(new THREE.Vector4());
  private toWorld: N = T.uniform(new THREE.Matrix4());
  private flip: number;
  readonly texel = u2(1 / 960, 1 / 540);
  private depth: N;
  private store: DepthStore | null;

  constructor(depth: N, renderer: THREE.WebGPURenderer) {
    this.depth = depth;
    this.store = DepthStore.make(depth, this.proj, renderer);
    const gl = (renderer as N).coordinateSystem !== THREE.WebGPUCoordinateSystem && !renderer.reversedDepthBuffer;
    this.flip = gl ? 1 : 0;
  }

  set(cam: THREE.PerspectiveCamera, w: number, h: number) {
    const e = cam.projectionMatrix.elements;
    this.proj.value.set(e[0], e[5], this.flip ? e[10] * 0.5 - 0.5 : e[10], this.flip ? e[14] * 0.5 : e[14]);
    this.toWorld.value.copy(cam.matrixWorld);
    this.texel.value.set(1 / w, 1 / h);
  }

  release() { this.store?.release(); }

  dist(st: N): N { return this.store ? this.store.read(st) : this.proj.w.div(this.proj.z.add(this.depth.sample(st).r)); }
  pos(st: N, d: N): N { return vec3(st.mul(vec2(2, -2)).add(vec2(-1, 1)).div(this.proj.xy).mul(d), d.negate()); }
  at(st: N): N { return this.pos(st, this.dist(st)); }
  toUV(p: N): N { return p.xy.mul(this.proj.xy).div(max(p.z.negate(), 1e-3)).mul(vec2(0.5, -0.5)).add(0.5); }
  snap(st: N): N { return floor(st.div(this.texel)).add(0.5).mul(this.texel); }
  world(p: N): N { return this.toWorld.mul(vec4(p, 1)).xyz; }
  dir(v: N): N { return this.toWorld.mul(vec4(v, 0)).xyz; }
  view(v: N): N { return T.transpose(T.mat3(this.toWorld)).mul(v); }
  normal(st: N, p: N): N {
    const dx = vec2(this.texel.x, 0), dy = vec2(0, this.texel.y);
    const r = this.at(st.add(dx)).sub(p).toVar(), l = p.sub(this.at(st.sub(dx))).toVar();
    const t = this.at(st.sub(dy)).sub(p).toVar(), b = p.sub(this.at(st.add(dy))).toVar();
    const x = abs(r.z).lessThan(abs(l.z)).select(r, l), y = abs(t.z).lessThan(abs(b.z)).select(t, b);
    return normalize(T.cross(x, y));
  }
}

function bayer(): N {
  const p = floor(T.screenCoordinate.xy).mod(4).toVar();
  const b = (v: N) => fract(v.x.mul(0.5).add(v.y.mul(v.y).mul(0.75)));
  return b(p.mul(0.5).floor()).mul(0.25).add(b(p.mod(2))).add(1 / 32);
}

const target = (node: N, scale: number, format: THREE.PixelFormat, type: THREE.TextureDataType) =>
  T.rtt(node, null, null, { resolutionScale: scale, format, type, depthBuffer: false });

export const makeOcclusionU = () => ({ radius: uf(1.2), contact: uf(1), light: u3(0, 1, 0) });

export function occlusion(S: Screen, u: ReturnType<typeof makeOcclusionU>, scale: number, slices: number, steps: number, rays: number) {
  const k = 1 / scale;
  const main = Fn(() => {
    const st = S.snap(uv()).toVar(), d = S.dist(st).toVar();
    const out = vec2(1, 1).toVar();
    If(d.lessThan(110), () => {
      const p = S.pos(st, d).toVar(), n = S.normal(st, p).toVar(), V = normalize(p.negate()).toVar();
      const j = bayer().toVar(), j2 = fract(j.mul(5.0625).add(0.3)).toVar();
      const R = u.radius.mul(mix(1, 2.2, smoothstep(10, 60, d))).toVar();
      const ext = min(S.toUV(p.add(vec3(R, R, 0))).sub(st).abs(), vec2(0.06)).toVar();
      const sum = float(0).toVar();
      for (let s = 0; s < slices; s++) {
        const a = j.add(s).mul(Math.PI / slices);
        const dir = vec2(T.cos(a), T.sin(a)).toVar();
        const sv = vec3(dir.x, dir.y.negate(), 0).toVar();
        const axis = normalize(T.cross(sv, V)).toVar();
        const tang = T.cross(V, axis).toVar();
        const pn = n.sub(axis.mul(dot(n, axis))).toVar();
        const pl = max(pn.length(), 1e-3).toVar();
        const cg = saturate(dot(pn, V).div(pl)).toVar();
        const sg = dot(pn, tang).greaterThanEqual(0).select(float(1), float(-1));
        const g = T.acos(cg).mul(sg).toVar();
        const hor = (side: number): N => {
          const low = T.cos(g.add(side * 1.52)).toVar();
          const best = float(low).toVar();
          for (let i = 0; i < steps; i++) {
            const f = j2.add(i).div(steps);
            const q = st.add(dir.mul(ext).mul(f.mul(f).mul(0.95).add(0.05).mul(side)));
            const off = S.at(S.snap(q)).sub(p).toVar();
            const l2 = dot(off, off).add(1e-6).toVar(), inv = T.inverseSqrt(l2);
            const w = saturate(float(1).sub(l2.div(R.mul(R))).mul(1.8)).mul(T.step(1e-7, l2.sub(1e-6)));
            best.assign(max(best, mix(low, dot(off, V).mul(inv), w)));
          }
          const hAng = T.acos(best.clamp(-1, 1)).mul(side).toVar();
          return T.cos(hAng.mul(2).sub(g)).negate().add(cg).add(hAng.mul(2).mul(T.sin(g))).mul(0.25);
        };
        sum.addAssign(hor(1).add(hor(-1)).mul(pl));
      }
      const ao = saturate(sum.div(slices));
      out.x.assign(mix(ao, 1, smoothstep(60, 110, d)));

      if (rays) {
        If(u.contact.greaterThan(0.01).and(d.lessThan(28)), () => {
          const L = S.view(u.light).toVar(), ndl = dot(n, L).toVar();
          If(ndl.greaterThan(0.05), () => {
            const len = d.mul(0.02).add(0.3).toVar(), thick = d.mul(0.01).add(0.08).toVar();
            const o = p.add(n.mul(d.mul(0.004).add(0.01))).toVar();
            const hit = float(0).toVar();
            for (let i = 0; i < rays; i++) {
              const f = j.add(i).div(rays).toVar();
              const q = o.add(L.mul(len.mul(f))).toVar();
              const gap = q.z.negate().sub(S.dist(S.toUV(q))).toVar();
              const h = T.step(d.mul(0.002).add(0.004), gap).mul(T.step(gap, thick.add(len.mul(f).mul(0.4)))).mul(f.mul(f).oneMinus());
              hit.assign(max(hit, h));
            }
            out.y.assign(hit.mul(u.contact).mul(smoothstep(18, 28, d).oneMinus()).oneMinus());
          });
        });
      }
    });
    return vec4(out, 0, 1);
  })();
  const raw = target(main, scale, THREE.RGFormat, THREE.UnsignedByteType);
  const blur = (src: N, ax: N) => Fn(() => {
    const st = uv(), d = S.dist(S.snap(st)).toVar(), tol = d.mul(0.025).add(0.02).toVar();
    const sum = src.sample(st).rg.mul(0.02).toVar(), w = float(0.02).toVar();
    for (const [i, g] of [[-2, 0.5], [-1, 1], [0, 1], [1, 1], [2, 0.5]]) {
      const q = st.add(ax.mul(S.texel).mul(i * k));
      const wt = saturate(abs(S.dist(S.snap(q)).sub(d)).div(tol).oneMinus()).mul(g);
      sum.addAssign(src.sample(q).rg.mul(wt)); w.addAssign(wt);
    }
    return vec4(sum.div(w), 0, 1);
  })();
  return target(blur(target(blur(raw, vec2(1, 0)), scale, THREE.RGFormat, THREE.UnsignedByteType), vec2(0, 1)), scale, THREE.RGFormat, THREE.UnsignedByteType);
}

export const makeReflectionU = () => ({ on: uf(0), sky: u3(0.3, 0.3, 0.3), ripple: uf(0), time: uf(0) });

export function reflections(S: Screen, color: N, u: ReturnType<typeof makeReflectionU>, noise: THREE.Texture, scale: number, steps: number) {
  const nz = texture(noise);
  const trace = Fn(() => {
    const out = vec3(0).toVar();
    If(u.on.greaterThan(0.01), () => {
      const st = S.snap(uv()).toVar();
      const puddle = saturate(color.sample(st).a.oneMinus()).toVar();
      const d = S.dist(st).toVar();
      If(puddle.greaterThan(0.02).and(d.lessThan(140)), () => {
        const p = S.pos(st, d).toVar(), w = S.world(p).toVar(), I = normalize(p).toVar();
        const rough = puddle.oneMinus().toVar();
        const n1 = nz.sample(w.xz.mul(0.35)).level(1).rg.sub(0.5);
        const n2 = nz.sample(w.xz.mul(1.9).add(u.time.mul(0.6))).level(1).rg.sub(0.5);
        const n3 = nz.sample(w.xz.mul(1.7).sub(u.time.mul(0.5))).level(1).ba.sub(0.5);
        const bump = n1.mul(rough.mul(0.12).add(0.008)).add(n2.add(n3).mul(u.ripple).mul(0.05));
        const N0 = normalize(S.view(vec3(bump.x, 1, bump.y))).toVar();
        const R = T.reflect(I, N0).toVar();
        const j = bayer();
        R.assign(normalize(R.add(S.view(vec3(0, 1, 0)).mul(j.sub(0.3).mul(rough).mul(0.16)))));
        const o = p.add(S.view(vec3(0, 0.05, 0))).toVar();
        const t = float(0.25).add(d.mul(0.02)).mul(j.mul(0.5).add(0.75)).toVar(), prev = float(0).toVar();
        const grow = Math.pow(120 / 0.3, 1 / steps);
        const conf = float(0).toVar(), hitUV = vec2(0).toVar();
        Loop(steps, () => {
          const q = o.add(R.mul(t)).toVar(), s = S.toUV(q).toVar(), zq = q.z.negate();
          If(zq.lessThan(0.2).or(s.x.lessThan(0)).or(s.x.greaterThan(1)).or(s.y.lessThan(0)).or(s.y.greaterThan(1)), () => { T.Break(); });
          const gap = zq.sub(S.dist(s));
          If(gap.greaterThan(0).and(gap.lessThan(t.sub(prev).mul(1.5).add(1))), () => {
            const a = prev.toVar(), b = t.toVar();
            for (let i = 0; i < 4; i++) {
              const m = a.add(b).mul(0.5).toVar(), qm = o.add(R.mul(m));
              If(qm.z.negate().greaterThan(S.dist(S.toUV(qm))), () => { b.assign(m); }).Else(() => { a.assign(m); });
            }
            hitUV.assign(S.toUV(o.add(R.mul(b))));
            const e = min(hitUV, hitUV.oneMinus());
            conf.assign(smoothstep(0, 0.08, e.x).mul(smoothstep(0, 0.12, e.y)).mul(S.dist(hitUV).lessThan(1500).select(float(1), float(0))));
            T.Break();
          });
          prev.assign(t);
          t.mulAssign(grow).addAssign(0.12);
        });
        If(conf.greaterThan(0), () => {
          const c = min(max(color.sample(hitUV).rgb, 0), vec3(30));
          const f = pow(saturate(dot(I.negate(), N0)).oneMinus(), 4).mul(0.85).add(0.15);
          const fade = smoothstep(80, 140, d).oneMinus();
          out.assign(c.mul(1.3).sub(min(u.sky, c.mul(0.6).add(u.sky.mul(0.65)))).mul(f).mul(puddle).mul(conf).mul(fade).mul(u.on));
        });
      });
    });
    return vec4(out, 1);
  })();
  const raw = target(trace, scale, THREE.RGBAFormat, THREE.HalfFloatType);
  raw.autoUpdate = false;
  const soft = Fn(() => {
    const sum = raw.sample(uv()).rgb.mul(0.2).toVar();
    const o = S.texel.mul(vec2(1.2, 1.6).div(scale));
    for (const [x, y, g] of [[1, 1, 0.12], [-1, 1, 0.12], [1, -1, 0.12], [-1, -1, 0.12], [0, 2.5, 0.16], [0, -2.5, 0.16]]) sum.addAssign(raw.sample(uv().add(o.mul(vec2(x, y)))).rgb.mul(g));
    return vec4(sum, 1);
  })();
  const node = target(soft, scale, THREE.RGBAFormat, THREE.HalfFloatType);
  node.autoUpdate = false;
  return { node, enable(on: boolean) { raw.autoUpdate = node.autoUpdate = on; } };
}
