import * as THREE from 'three/webgpu';
import { Clouds } from './clouds.ts';
import { LUT_H, LUT_W, type Atmosphere } from './atmosphere.ts';
import { T, Fn, If, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, pow, abs, fract, floor, length, normalize, texture, select, uf, u2, u3, unbounded, type N } from './tsl.ts';

const { asin, acos, sqrt, cross, cameraPosition, cameraProjectionMatrix, positionGeometry, modelViewMatrix, positionWorld } = T;

const hash3 = (p: N): N => {
  const q = fract(p.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(dot(q, q.yxz.add(33.33)));
  return fract(q.xxy.add(q.yxx).mul(q.zyx));
};

export interface SkyShading {
  air(d: N, env: boolean): N;
  celestial(d: N, col: N, air: N): void;
  env(d: N, col: N, air: N): N;
  below?: N;
}

export class Sky {
  shading: SkyShading | null = null;
  readonly u = {
    sunDir: u3(0, 1, 0),
    sunAz: u2(1, 0),
    skyGain: u3(1, 1, 1),
    skySat: uf(1),
    envSat: uf(0.6),
    sunDisc: u3(),
    moonDir: u3(0, -1, 0),
    moonGlow: uf(0),
    stars: uf(0),
    starRot: T.uniform(new THREE.Matrix3()).setGroup(T.renderGroup) as N,
    nightZenith: u3(),
    nightHorizon: u3(),
    veil: u3(),
    veilAmount: uf(0),
    ground: u3(),
    cover: uf(0.3),
    gloom: uf(0),
    cloudOffset: u2(),
    cloudLightDir: u3(0, 1, 0),
    cloudSun: u3(),
    cloudAmbient: u3(),
    cirrus: uf(0.5),
    flash: u3(),
    flashDir: u3(0, 1, 0),
    flashAir: u3(),
    fogColor: u3(),
    fogSun: u3(),
    fogDensity: uf(0.0004),
    fogHeight: uf(400),
    fogBase: uf(0),
    fogStart: uf(0),
    pixelAngle: uf(0.001),
    time: uf(0),
  };

  readonly mesh: THREE.Mesh;
  readonly envScene = new THREE.Scene();
  private lutData = new Uint16Array(LUT_W * LUT_H * 2 * 4);
  private lut: THREE.DataTexture;
  private lutNode: N;
  private noise: N;
  readonly clouds: Clouds;

  constructor(noise: THREE.Texture, volume: THREE.Texture, detail: number) {
    this.clouds = new Clouds(this.u, noise, volume, detail);
    this.lut = new THREE.DataTexture(this.lutData, LUT_W, LUT_H * 2, THREE.RGBAFormat, THREE.HalfFloatType);
    this.lut.magFilter = this.lut.minFilter = THREE.LinearFilter;
    this.lutNode = texture(this.lut);
    this.noise = texture(noise);

    const mat = new THREE.NodeMaterial();
    mat.name = 'env.sky';
    mat.side = THREE.BackSide;
    mat.depthWrite = false;
    mat.fog = false;
    mat.lights = false;
    const clip = cameraProjectionMatrix.mul(vec4(modelViewMatrix.mul(vec4(positionGeometry, 0)).xyz, 1));
    mat.vertexNode = vec4(clip.xy, clip.w.mul(0.999999), clip.w);
    mat.fragmentNode = Fn(() => vec4(this.shade(normalize(positionGeometry), false), 1))();
    this.mesh = new THREE.Mesh(unbounded(new THREE.SphereGeometry(1, 32, 16)), mat);
    this.mesh.name = 'env.sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1e6;
    this.mesh.matrixAutoUpdate = false;

    const envMat = new THREE.NodeMaterial();
    envMat.side = THREE.BackSide;
    envMat.depthWrite = false;
    envMat.fragmentNode = Fn(() => vec4(min(this.shade(normalize(positionWorld.sub(cameraPosition)), true), vec3(12)), 1))();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), envMat));
  }

  upload(a: Atmosphere) {
    if (this.shading) return;
    const h = THREE.DataUtils.toHalfFloat, d = this.lutData, n = LUT_W * LUT_H;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) { d[i * 4 + c] = h(a.rayleigh[i * 3 + c]); d[(n + i) * 4 + c] = h(a.mie[i * 3 + c]); }
      d[i * 4 + 3] = d[(n + i) * 4 + 3] = 0x3c00;
    }
    this.lut.needsUpdate = true;
  }

  air(d: N, env: boolean): N {
    if (this.shading) return this.shading.air(d, env);
    const u = this.u;
    const hz = normalize(d.xz.add(vec2(1e-5, 0)));
    const az = sqrt(acos(dot(hz, u.sunAz).clamp(-1, 1)).div(Math.PI));
    const el = sqrt(asin(d.y.clamp(0, 1)).div(Math.PI / 2));
    const x = az.mul((LUT_W - 1) / LUT_W).add(0.5 / LUT_W), y = el.mul((LUT_H - 1) / (LUT_H * 2)).add(0.5 / (LUT_H * 2));
    const r = this.lutNode.sample(vec2(x, y)).level(0).rgb;
    const m = this.lutNode.sample(vec2(x, y.add(0.5))).level(0).rgb;
    const c = dot(d, u.sunDir);
    const hg = (g: number) => float((1 - g * g) / (4 * Math.PI)).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
    const raw = r.add(m.mul(env ? hg(0.5) : min(mix(hg(0.6), hg(0.9), 0.35), 4))).mul(u.skyGain).toVar();
    const day = max(mix(vec3(T.luminance(raw)), raw, u.skySat), 0);
    const night = mix(u.nightHorizon, u.nightZenith, pow(saturate(d.y), 0.45));
    const veil = u.veil.mul(mix(0.85, 1.15, saturate(d.y)));
    return mix(day.add(night), veil, u.veilAmount);
  }

  fogTint(d: N): N {
    const u = this.u, c = saturate(dot(d, u.sunDir));
    const toward = saturate(dot(d, u.flashDir).mul(0.5).add(0.5));
    return u.fogColor.add(u.fogSun.mul(pow(c, 8).mul(0.5).add(pow(c, 48).mul(0.5)))).add(u.flashAir.mul(pow(toward, 6)));
  }

  fogNode(clear: N, alpha: (b: N, a: N) => N = (_b, a) => a, over?: (b: N, c: N, src: N, inside: N) => N): N {
    const u = this.u;
    return Fn((b: N) => {
      const v = positionWorld.sub(cameraPosition).toVar();
      const dist = length(v).toVar();
      const d = v.div(max(dist, 1e-4)).toVar();
      const h0 = max(cameraPosition.y.sub(u.fogBase), 0).div(u.fogHeight);
      const k = v.y.div(u.fogHeight).clamp(-8, 40).toVar();
      const integral = select(abs(k).greaterThan(1e-3), exp(k.negate()).oneMinus().div(k), float(1));
      const depth = u.fogDensity.mul(max(dist.sub(u.fogStart), 0)).mul(exp(h0.negate())).mul(integral);
      const fogged = mix(T.output.rgb, this.fogTint(d), saturate(exp(depth.negate()).oneMinus()).mul(clear.oneMinus()));
      return vec4(over ? over(b, fogged, T.output.rgb, clear) : fogged, alpha(b, T.output.a));
    })();
  }

  private starLayer(p: N, scale: number, density: number, size: N): N {
    const a = abs(p).toVar();
    const face = select(a.x.greaterThan(a.y).and(a.x.greaterThan(a.z)), vec3(p.yz.div(a.x), T.sign(p.x)),
      select(a.y.greaterThan(a.z), vec3(p.xz.div(a.y), T.sign(p.y).mul(2)), vec3(p.xy.div(a.z), T.sign(p.z).mul(3)))).toVar();
    const g = face.xy.mul(scale).toVar(), cell = floor(g);
    const h = hash3(vec3(cell, face.z.mul(17).add(scale))).toVar();
    const h2 = hash3(vec3(cell.add(91.7), face.z.mul(5).add(scale))).toVar();
    const off = fract(g).sub(h.xy.mul(0.6).add(0.2));
    const r = max(size.mul(scale), 0.04);
    const core = exp(dot(off, off).div(r.mul(r)).negate());
    const mag = pow(h2.x, 7).mul(3).add(0.08);
    const twinkle = T.sin(this.u.time.mul(h2.y.mul(3).add(1.5)).add(h.z.mul(100))).mul(0.25).add(0.85);
    const tint = mix(vec3(1, 0.78, 0.6), vec3(0.7, 0.82, 1), h2.z);
    return tint.mul(core.mul(mag).mul(twinkle).mul(T.step(h.z, density)));
  }

  private celestial(d: N, col: N) {
    if (this.shading) return this.shading.celestial(d, col, col.toVar());
    const u = this.u;
    const above = smoothstep(-0.005, 0.02, d.y);
    const cs = dot(d, u.sunDir).toVar();
    const sr = 0.011;
    const q = saturate(cs.oneMinus().mul(2 / (sr * sr)).oneMinus());
    col.addAssign(u.sunDisc.mul(smoothstep(0, 0.15, q).mul(sqrt(q).mul(0.5).add(0.5))).mul(above));

    If(u.stars.greaterThan(0.01).and(d.y.greaterThan(0)), () => {
      const p = u.starRot.mul(d).toVar();
      const ext = smoothstep(0.02, 0.4, d.y).mul(u.stars);
      const bd = dot(p, normalize(vec3(0.3, 0.5, 0.8))).mul(4.5).toVar();
      const band = exp(bd.mul(bd).negate()).toVar();
      const dust = this.noise.sample(p.xy.add(p.z.mul(0.7)).mul(0.8)).level(1);
      const milky = vec3(0.012, 0.014, 0.02).mul(band).mul(smoothstep(0.3, 0.9, dust.r).mul(0.8).add(0.2));
      col.addAssign(this.starLayer(p, 60, 0.06, u.pixelAngle.mul(0.7)).mul(0.6).add(this.starLayer(p, 140, band.mul(0.08).add(0.025), u.pixelAngle.mul(0.6)).mul(0.25)).add(milky).mul(ext));
    });

    const cm = dot(d, u.moonDir).toVar();
    const mr = 0.026;
    If(u.moonGlow.greaterThan(0.001).and(cm.greaterThan(0.8)), () => {
      const right = normalize(cross(u.moonDir, vec3(0, 1, 0))).toVar(), up = cross(right, u.moonDir);
      const m = vec2(dot(d, right), dot(d, up)).div(mr).toVar();
      const rr = dot(m, m).toVar();
      const edge = max(u.pixelAngle.div(mr).mul(2), 0.03);
      const disc = smoothstep(float(1).sub(edge), float(1).add(edge), rr).oneMinus();
      const n = vec3(m, sqrt(saturate(rr.oneMinus())));
      const lit = smoothstep(-0.05, 0.25, dot(n, normalize(vec3(-0.55, 0.3, 0.78))));
      const tex = this.noise.sample(m.mul(0.22).add(vec2(0.31, 0.57))).level(0);
      const albedo = mix(0.45, 1, smoothstep(0.35, 0.7, tex.b.mul(0.6).add(tex.r.mul(0.4)))).mul(tex.g.mul(0.3).add(0.85));
      const moon = vec3(1, 0.96, 0.9).mul(albedo.mul(lit).mul(1.3).add(0.015));
      const halo = pow(saturate(cm), 600).mul(0.08).add(pow(saturate(cm), 60).mul(0.025));
      col.assign(mix(col, col.add(moon.mul(u.moonGlow)), disc.mul(above)));
      col.addAssign(vec3(0.6, 0.72, 1).mul(halo).mul(u.moonGlow).mul(u.stars).mul(above));
    });
  }

  private envClouds(d: N): { col: N; alpha: N } {
    const u = this.u;
    const K = 0.02, THICK = 0.4, S = 0.17;
    const shell = (k: number | N) => float(k).mul(2).div(sqrt(d.y.mul(d.y).add(float(k).mul(K))).add(d.y));
    const t0 = shell(1).toVar(), t1 = shell(1 + THICK).toVar();
    const at = (t: N): N => d.xz.mul(t).mul(S).add(u.cloudOffset);
    const p0 = at(t0).toVar();
    const lod = float(4.5);

    const broad = this.noise.sample(p0.mul(0.21).add(0.37)).level(2.5).b.toVar();
    const cov = saturate(u.cover.add(broad.sub(0.5).mul(u.cover.mul(u.cover.oneMinus()).mul(1.8)))).toVar();
    const deck = smoothstep(0.7, 1, u.cover).toVar();
    const thresh = cov.oneMinus().mul(1.05).add(0.03).toVar();
    const span = mix(0.26, 0.7, cov).toVar();
    const column = (s: N): N => saturate(s.sub(thresh).div(span));

    const col = vec3(0).toVar(), alpha = float(0).toVar();
    const L = u.cloudLightDir, c = dot(d, L).toVar();
    const phase = float(1);

    const light = (tau: N, h: N, dens: N): N => {
      const beer = exp(tau.negate());
      const multi = float(0.3).div(tau.mul(0.7).add(1)).mul(mix(float(1), min(phase, 1.4), 0.3));
      const powder = mix(exp(dens.mul(-3)).mul(0.4).oneMinus(), 1, saturate(c));
      const amb = u.cloudAmbient.mul(mix(0.55, 1.25, h));
      return amb.add(u.cloudSun.mul(beer.mul(phase).mul(powder).add(multi)));
    };

    const s = column(this.noise.sample(at(mix(t0, t1, 0.3))).level(lod).r);
    col.assign(light(s.mul(3), float(0.3), s));
    alpha.assign(saturate(s.mul(3)).max(deck));
    return { col, alpha: alpha.mul(smoothstep(0, 0.05, d.y)) };
  }

  shade(dir: N, env: boolean): N {
    const u = this.u;
    const d = dir.toVar();
    const up = normalize(vec3(d.x, max(d.y, 0.001), d.z)).toVar();
    const air = this.air(up, env).toVar();
    const col = air.toVar();
    if (!env) this.celestial(d, col);

    If(d.y.greaterThan(0), () => {
      const layered = !env && this.clouds.layered;
      if (layered) col.assign(layered.composite(d, col));
      else if (!env) {
        const cp = d.xz.div(d.y.add(0.15)).mul(vec2(0.22, 0.3)).add(u.cloudOffset.mul(0.5)).toVar();
        const w = this.noise.sample(cp).level(1.5).toVar();
        const w2 = this.noise.sample(cp.mul(vec2(2.3, 4.1)).add(w.b.mul(0.3))).level(2);
        const ci = smoothstep(0.45, 1, w.r.mul(0.6).add(w2.g.mul(0.4))).mul(smoothstep(0.45, 0.85, w.b)).mul(u.cirrus).mul(smoothstep(0.05, 0.3, d.y));
        col.assign(mix(col, u.cloudAmbient.add(u.cloudSun.mul(0.8)), ci.mul(0.22)));
      }
      const haze = exp(d.y.mul(-9));
      if (env) {
        const cl = this.envClouds(up);
        col.assign(mix(col, mix(cl.col, air, haze.mul(0.8)), cl.alpha));
      } else if (!layered) {
        const cl = this.clouds.buffer.sample(T.screenUV).toVar();
        cl.rgb.addAssign(u.flash.mul(pow(saturate(dot(d, u.flashDir)), 8).mul(3).add(0.25)).mul(cl.a));
        col.assign(col.mul(cl.a.oneMinus()).add(mix(cl.rgb, air.mul(cl.a), haze.mul(0.7))));
      }
    });

    const path = min(u.fogHeight, 120).div(max(d.y, 0.0).add(0.03));
    const f = saturate(exp(u.fogDensity.mul(path).mul(exp(max(cameraPosition.y.sub(u.fogBase), 0).div(u.fogHeight).negate())).negate()).oneMinus());
    const tint = this.fogTint(d).toVar();
    if (env) {
      col.assign(mix(col, tint, f));
      if (this.shading) return this.shading.env(d, col, air);
      return mix(mix(vec3(T.luminance(col)), col, u.envSat), u.ground, smoothstep(-0.12, 0.02, d.y).oneMinus());
    }
    const thick = smoothstep(0.001, 0.008, u.fogDensity);
    const skyFog = mix(mix(air, tint, 0.35), tint, thick);
    col.assign(mix(col, skyFog, f));
    col.assign(mix(col, tint, smoothstep(0, 0.012, d.y).oneMinus().mul(0.6)));
    return mix(col, mix(tint, this.shading?.below ?? u.ground, 0.6), smoothstep(-0.2, 0, d.y).oneMinus());
  }
}
