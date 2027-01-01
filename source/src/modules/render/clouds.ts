import * as THREE from 'three/webgpu';
import { Resting } from './memcap/resting.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, pow, normalize, texture, uv, type N } from './tsl.ts';

const BASE = 1.6, TOP = 3.4, EARTH = 360, REACH = 26;

export interface CloudU {
  cover: N; gloom: N; sunDir: N; cloudOffset: N; cloudLightDir: N; cloudSun: N; cloudAmbient: N;
}

export interface CloudLayer {
  readonly buffer: N;
  composite(d: N, col: N): N;
  render(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, snap: boolean, samples: number, blend: number): void;
}

export class Clouds {
  private make = () => new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private raw = this.make();
  private hist = [this.make(), this.make()];
  readonly rest = new Resting([this.raw, ...this.hist]);
  private march: THREE.QuadMesh;
  private resolve: THREE.QuadMesh;
  private rays = T.uniform(new THREE.Matrix4());
  private prevRays = T.uniform(new THREE.Matrix4());
  private history: N = texture(this.hist[0].texture);
  private weight = T.uniform(1);
  private frame = T.uniform(0);
  private scale: number;
  private size = new THREE.Vector2();
  private tmp = new THREE.Matrix4();
  private still = T.uniform(0);
  private n = 0;
  readonly buffer: N = texture(this.hist[1].texture);
  layered: CloudLayer | null = null;

  use(layer: CloudLayer) {
    this.layered = layer;
    this.buffer.value = layer.buffer.value;
  }

  constructor(u: CloudU, noise: THREE.Texture, volume: THREE.Texture, detail: number) {
    this.scale = detail > 1 ? 0.5 : 0.4;
    const map = texture(noise), vol = T.texture3D(volume);
    const steps = detail > 1 ? 20 : 14;

    const mat = new THREE.NodeMaterial();
    mat.name = 'env.clouds';
    mat.depthTest = mat.depthWrite = false;
    mat.blending = THREE.NoBlending;
    mat.fragmentNode = Fn(() => {
      const d = normalize(this.rays.mul(vec4(uv().x.mul(2).sub(1), uv().y.mul(-2).add(1), 0.5, 1)).xyz).toVar();
      const out = vec4(0).toVar();
      If(d.y.greaterThan(0.004), () => {
        const shellK = (k: N) => k.mul(2).div(T.sqrt(d.y.mul(d.y).add(k.mul(2 / EARTH))).add(d.y));
        const shell = (k: number) => shellK(float(k));
        const deck = smoothstep(0.75, 0.97, u.cover).toVar();
        const top = mix(mix(0.6, 0.9, smoothstep(0.3, 0.7, u.cover)), 0.5, deck).toVar();
        const t0 = shell(BASE).toVar(), t1 = min(shellK(top.mul(TOP - BASE).add(BASE)), t0.add(8)).toVar();
        const height = (t: N): N => t.mul(d.y.add(t.div(2 * EARTH))).sub(BASE).div(TOP - BASE);
        const wind = vec3(u.cloudOffset.x, 0, u.cloudOffset.y).mul(7);
        const place = (t: N): N => vec3(d.x.mul(t), t.mul(d.y.add(t.div(2 * EARTH))), d.z.mul(t)).add(wind);

        const sigma = mix(mix(50, 68, u.gloom), 16, deck).toVar();
        const soft = smoothstep(4, REACH, t0).toVar();

        const span = (cov: N) => max(cov, 0.15).mul(0.8);
        const shape = (p: N): N => {
          const cov = saturate(u.cover.add(map.sample(p.xz.mul(0.017).add(0.37)).level(1).b.sub(0.5).mul(u.cover.mul(u.cover.oneMinus()).mul(1.8)))).toVar();
          const m = map.sample(p.xz.mul(0.085)).level(soft.mul(2.5).add(0.3)).r.toVar();
          const w = map.sample(vec2(p.x.mul(0.8).sub(p.z.mul(0.6)), p.x.mul(0.6).add(p.z.mul(0.8))).mul(0.037).add(0.61)).level(soft.mul(2)).r;
          const x = saturate(m.mul(0.78).add(w.mul(0.42)).sub(0.07)).toVar();
          return vec2(saturate(x.sub(cov.oneMinus()).div(span(cov))), x);
        };
        const base = (p: N, h: N, f: N, gain = 1): N => {
          const n = vol.sample(p.mul(0.46)).level(0).r.toVar();
          const field = max(f, deck.mul(n.mul(0.3).add(f.mul(0.4)).add(0.45))).toVar();
          const roof = max(pow(field, 0.6).mul(top), 0.05);
          const floorH = deck.mul(n.mul(0.1).add(f.mul(-0.06)).add(0.06)).sub(n.mul(0.03));
          const prof = smoothstep(0.0, mix(0.1, 0.16, deck), h.sub(floorH)).mul(smoothstep(roof.mul(0.3), roof, h).oneMinus());
          const v = prof.mul(mix(mix(0.55, 1.2, smoothstep(0, 0.6, field)), 0.75, deck));
          const e = n.oneMinus().mul(mix(0.85, 0.7, deck));
          return saturate(v.sub(e).div(e.oneMinus()).mul(mix(1.7 * gain, 1.2, deck)));
        };

        const L = vec3(u.cloudLightDir.x, max(u.cloudLightDir.y, 0.06), u.cloudLightDir.z).normalize().toVar();
        const c = dot(d, u.cloudLightDir).toVar();
        const hg = (g: number) => float(1 - g * g).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
        const ph0 = min(mix(hg(-0.25), hg(0.65), 0.4), 3.5).toVar(), ph1 = min(mix(hg(-0.1), hg(0.4), 0.5), 2).toVar();
        const night = smoothstep(-0.2, -0.08, u.sunDir.y).oneMinus().toVar();

        const len = t1.sub(t0).toVar();
        const jitter = T.fract(T.interleavedGradientNoise(T.screenCoordinate.xy).add(this.frame.mul(0.618034))).toVar();
        const trans = float(1).toVar(), acc = vec3(0).toVar();
        const stride = len.div(steps).toVar(), short = mix(mix(0.5, 0.7, soft), 1, deck).toVar();
        const t = t0.add(stride.mul(jitter)).toVar(), inside = float(0).toVar();
        Loop(Math.ceil(steps * 1.5), () => {
          If(t.greaterThan(t1), () => { T.Break(); });
          const ds = stride.mul(t.sub(t0).div(len).mul(0.8).add(0.7)).toVar();
          const h = height(t).toVar();
          const p = place(t).toVar();
          const s = shape(p).toVar();
          const dens = float(0).toVar();
          If(s.x.greaterThan(0.005).or(deck.greaterThan(0)), () => { dens.assign(base(p, h, s.x)); });
          If(dens.greaterThan(0.01), () => {
            If(inside.lessThan(0.5).and(deck.lessThan(0.5)), () => {
              t.subAssign(ds.mul(0.6));
              inside.assign(4);
            }).Else(() => {
              inside.assign(4);
              ds.mulAssign(short);
              const fine = vol.sample(p.mul(vec3(1.6, 2.1, 1.6)).add(0.17)).level(0).g.toVar();
              const ero = mix(fine, fine.oneMinus(), saturate(h.mul(5))).mul(mix(0.4, 0.1, soft));
              dens.assign(saturate(dens.sub(ero).div(ero.oneMinus())));
              const tau = dens.mul(1.0).toVar();
              let at = 0.03;
              const taps = detail > 1 ? [0.06, 0.14, 0.32, 0.75] : [0.09, 0.25, 0.7], reach = jitter.sub(0.5).mul(0.25).add(1).toVar();
              for (const st of taps) {
                at += st;
                const mid = at - st / 2, far = mid > 0.15;
                const o = far ? reach.mul(mid) : float(mid);
                const q = p.add(L.mul(o)).toVar(), hq = h.add(L.y.mul(o).div(TOP - BASE));
                const g = far ? (mid > 0.5 ? 0.35 : 0.55) : 1;
                tau.addAssign(base(q, hq, at < 0.5 ? s.x : shape(q).x, g).mul(st * (at > 0.9 ? 1.4 : 1) / Math.sqrt(g)).mul(sigma.mul(0.42)));
              }
              const powder = mix(mix(0.55, 1.15, exp(tau.mul(-1.5)).oneMinus()), 1, saturate(c));
              const direct = exp(tau.negate()).mul(ph0).mul(powder).mul(1.2)
                .add(exp(tau.mul(-0.3)).mul(ph1).mul(0.7))
                .add(exp(tau.mul(-0.1)).mul(0.32))
                .add(float(0.2).div(tau.mul(0.08).add(1)));
              const moonlit = exp(tau.mul(-0.25)).mul(ph1).mul(1.1).add(float(0.35).div(tau.mul(0.08).add(1)));
              const key = mix(direct, moonlit, night.mul(smoothstep(0.75, 0.97, c).oneMinus()));
              const lump = vol.sample(p.add(vec3(0, 0.18, 0)).mul(0.46)).level(0).r;
              const rise = saturate(h.div(max(pow(s.x, 0.6).mul(top), 0.1)));
              const mass = rise.oneMinus().mul(smoothstep(-0.2, 0.9, s.x)).mul(lump.mul(0.9).add(0.6)).add(dens.mul(0.15));
              const shade = exp(mass.mul(-2.2)).oneMinus().toVar();
              const occ = mix(mix(1.45, 0.5, shade), mix(1.0, 0.65, shade).mul(mix(1.1, 0.85, rise)), night).toVar();
              If(deck.greaterThan(0), () => {
                const roll = vol.sample(p.mul(0.21).add(0.43)).level(0).r;
                const thickDeck = saturate(s.y.mul(0.45).add(lump.mul(0.25)).add(roll.sub(0.5).mul(mix(0.6, 0.25, soft))).sub(h.mul(1.0)).add(0.15));
                occ.assign(mix(occ, mix(1.65, 0.45, thickDeck), deck));
              });
              const bounce = vec3(0.95, 0.9, 0.85).mul(u.cloudSun).mul(rise.oneMinus().mul(0.06));
              const amb = u.cloudAmbient.mul(occ).add(bounce);
              const lit = amb.add(u.cloudSun.mul(key).mul(mix(1, 0.4, deck)));
              const a = exp(dens.mul(ds).mul(sigma).negate()).oneMinus().mul(trans).toVar();
              acc.addAssign(lit.mul(a));
              trans.subAssign(a);
              If(trans.lessThan(0.03), () => { T.Break(); });
            });
          }).ElseIf(inside.greaterThan(0.5), () => {
            inside.subAssign(1);
            ds.mulAssign(short);
          });
          t.addAssign(ds);
        });
        const alpha = saturate(trans.oneMinus().div(0.97)).toVar();
        acc.mulAssign(alpha.div(max(trans.oneMinus(), 1e-4)));
        acc.addAssign(u.cloudAmbient.mul(1.5).mul(alpha.oneMinus()).mul(deck));
        alpha.addAssign(alpha.oneMinus().mul(deck));
        out.assign(vec4(acc, alpha).mul(smoothstep(0.004, 0.06, d.y)));
      });
      return out;
    })();
    this.march = new THREE.QuadMesh(mat);

    const raw = texture(this.raw.texture), texel = vec2(1).div(vec2(T.textureSize(T.textureLoad(this.raw.texture), 0)));
    const res = new THREE.NodeMaterial();
    res.name = 'env.clouds.resolve';
    res.depthTest = res.depthWrite = false;
    res.blending = THREE.NoBlending;
    res.fragmentNode = Fn(() => {
      const st = uv(), at = (x: number, y: number) => raw.sample(st.add(texel.mul(vec2(x, y))));
      const c0 = at(0, 0).toVar();
      const box = at(1, 0).add(at(-1, 0)).add(at(0, 1)).add(at(0, -1)).mul(0.1).add(c0.mul(0.2)).add(at(1, 1).add(at(-1, 1)).add(at(1, -1)).add(at(-1, -1)).mul(0.1)).toVar();
      const d = this.rays.mul(vec4(st.x.mul(2).sub(1), st.y.mul(-2).add(1), 0.5, 1)).xyz;
      const q = this.prevRays.mul(vec4(d, 1)).toVar();
      const prev = q.xy.div(max(q.w, 1e-4)).mul(vec2(0.5, -0.5)).add(0.5).toVar();
      const inside = q.w.greaterThan(0).and(prev.x.greaterThan(0)).and(prev.x.lessThan(1)).and(prev.y.greaterThan(0)).and(prev.y.lessThan(1));
      const w = T.select(inside, this.weight, float(1)).toVar();
      const fresh = mix(box, c0, w.oneMinus().mul(this.still));
      return mix(this.history.sample(prev), fresh, w);
    })();
    this.resolve = new THREE.QuadMesh(res);
  }

  render(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, snap: boolean, samples = 1, blend = 0.12) {
    if (this.layered) {
      this.layered.render(renderer, camera, snap, samples, blend);
      this.buffer.value = this.layered.buffer.value;
      return;
    }
    renderer.getDrawingBufferSize(this.size);
    const k = Math.min(this.scale, 960 / Math.max(1, this.size.x));
    const w = Math.max(1, Math.round(this.size.x * k)), h = Math.max(1, Math.round(this.size.y * k));
    if (w !== this.raw.width || h !== this.raw.height) { for (const t of [this.raw, ...this.hist]) t.setSize(w, h); snap = true; }
    this.still.value = snap ? 0 : 0.6;
    (this.rays.value as THREE.Matrix4).multiplyMatrices(this.tmp.extractRotation(camera.matrixWorld), camera.projectionMatrixInverse);
    const prev = renderer.getRenderTarget();
    for (let i = 0; i < samples; i++) {
      this.frame.value = ++this.n % 64;
      this.weight.value = snap ? 1 / (i + 1) : blend;
      if (snap && i) this.still.value = 1;
      renderer.setRenderTarget(this.raw);
      this.march.render(renderer);
      this.history.value = this.hist[0].texture;
      renderer.setRenderTarget(this.hist[1]);
      this.resolve.render(renderer);
      this.buffer.value = this.hist[1].texture;
      this.hist.reverse();
      (this.prevRays.value as THREE.Matrix4).multiplyMatrices(camera.projectionMatrix, this.tmp.invert());
      this.tmp.invert();
    }
    renderer.setRenderTarget(prev);
  }
}
