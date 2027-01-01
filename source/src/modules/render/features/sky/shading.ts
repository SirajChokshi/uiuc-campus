import * as THREE from 'three/webgpu';
import type { Sky, SkyShading } from '../../sky.ts';
import { T, Fn, If, float, vec2, vec3, mix, max, min, smoothstep, saturate, dot, exp, pow, fract, floor, normalize, texture, select, uf, u2, u3, type N } from '../../tsl.ts';
import { ENV_G, PHASE, VIEW_H, VIEW_W } from './model.ts';
import { CELLS } from './stars.ts';
import { SEAM, SEEN } from './light.ts';
import { withGlow } from './southglow.ts';

const { asin, acos, sqrt, cross, atan } = T;
const ISO = 1 / (4 * Math.PI);

const CORONA = 6;
export const SUN_R = 0.0075, MOON_R = 0.014;

const hg = (g: number, c: N): N => float((1 - g * g) * ISO).div(pow(max(float(1 + g * g).sub(c.mul(2 * g)), 1e-4), 1.5));
const sat = (c: N, k: N) => max(mix(vec3(T.luminance(c)), c, k), 0);

export function makeShading(sky: Sky, moon: Uint8Array, moonSize: number, stars: Uint8Array, fine: boolean) {
  const S = sky.u;
  const u = {
    press: u2(0.6, 2),
    seen: u3(0.6, 0, 0),
    azure: u3(),
    mirrored: uf(0),
    seam: uf(0),
    below: u3(),
    aureole: u3(),
    moonTint: u3(1, 1, 1),
    moonLight: u3(0, 0, 1),
    moonNorth: u3(0, 1, 0),
    earthshine: u3(),
    moonAir: u3(),
    glow: u3(),
    starLimit: uf(3),
    envGain: u3(1, 1, 1),
    envCloud: u3(),
    envCover: uf(0),
    envRef: uf(1),
    envFog: uf(0),
    envFogColor: u3(),
    skyline: u3(),
    ground: u3(),
  };

  const data = new Uint16Array(VIEW_W * VIEW_H * 2 * 4);
  const lut = new THREE.DataTexture(data, VIEW_W, VIEW_H * 2, THREE.RGBAFormat, THREE.HalfFloatType);
  lut.magFilter = lut.minFilter = THREE.LinearFilter;
  const lutNode = texture(lut);

  const moonTex = new THREE.DataTexture(moon, moonSize, moonSize, THREE.RGBAFormat);
  moonTex.magFilter = THREE.LinearFilter; moonTex.minFilter = THREE.LinearMipmapLinearFilter; moonTex.generateMipmaps = true; moonTex.needsUpdate = true;
  const starTex = new THREE.DataTexture(stars, CELLS * 3, CELLS * 2, THREE.RGBAFormat);
  starTex.magFilter = starTex.minFilter = THREE.NearestFilter; starTex.needsUpdate = true;
  const moonNode = texture(moonTex), starNode = texture(starTex);

  function upload(R: Float32Array, M: Float32Array) {
    const h = THREE.DataUtils.toHalfFloat, n = VIEW_W * VIEW_H;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) { data[i * 4 + c] = h(Math.min(6e4, R[i * 3 + c])); data[(n + i) * 4 + c] = h(Math.min(6e4, M[i * 3 + c])); }
      data[i * 4 + 3] = data[(n + i) * 4 + 3] = 0x3c00;
    }
    lut.needsUpdate = true;
  }

  const press = (c: N): N => {
    const l = max(T.luminance(c), 1e-6);
    const over = max(l.sub(u.press.x), 0).div(u.press.y);
    const to = min(l, u.press.x).add(float(1).div(over.add(1)).oneMinus().mul(u.press.y));
    return c.mul(to.div(l));
  };

  const seen = (c0: N): N => {
    const c = c0.toVar(), l = max(T.luminance(c), 1e-5).toVar(), ch = c.div(l).toVar();
    const under = max(T.log2(u.seen.x.div(max(l, u.seen.x.mul(1 / 16)))), 0).toVar();
    const out = l.mul(T.exp2(u.seen.y.mul(under).mul(under).div(under.add(SEEN.ease))));
    const blue = ch.z.sub(ch.x).toVar(), amp = pow(blue.div(SEEN.deep).clamp(1e-4, 1.2), 0.65);
    const azure = u.azure.mul(amp).add(1);
    return max(mix(ch, azure, smoothstep(0, 0.6, blue).mul(u.seen.z)), 0).mul(out);
  };

  const night = (d: N, env: boolean): N => {
    const y = saturate(d.y).toVar();
    const base = mix(S.nightHorizon, S.nightZenith, pow(y, 0.5)).toVar();
    if (env) return base.add(u.glow.mul(exp(y.mul(-5))));
    If(T.luminance(u.glow).greaterThan(1e-4), () => {
      const a = atan(d.z, d.x.add(1e-5)).toVar();
      const dome = T.cos(a.add(2.6)).mul(0.5).add(0.5), east = pow(T.cos(a.add(0.5)).mul(0.5).add(0.5), 4);
      const south = pow(T.cos(a.sub(1.5)).mul(0.5).add(0.5), 3);
      let k: N = dome.mul(0.45).add(east.mul(0.3)).add(0.75).sub(south.mul(1.6));
      if (fine) k = k.add(T.sin(a.mul(7).add(1.3)).mul(0.06)).add(T.sin(a.mul(13)).mul(0.03));
      const kk = k.toVar();
      base.assign(withGlow(base, u.glow, kk, exp(y.mul(kk.mul(1.5).sub(6.5))).mul(0.8).add(exp(y.mul(-1.8)).mul(0.2))));
    });
    return base;
  };

  const air = (dir: N, env: boolean): N => Fn(() => {
    const d = dir.toVar();
    const hz = normalize(d.xz.add(vec2(1e-5, 0)));
    const az = sqrt(acos(dot(hz, S.sunAz).clamp(-1, 1)).div(Math.PI));
    const el = sqrt(asin(d.y.clamp(0, 1)).div(Math.PI / 2));
    const x = az.mul((VIEW_W - 1) / VIEW_W).add(0.5 / VIEW_W).toVar(), y = el.mul((VIEW_H - 1) / (VIEW_H * 2)).add(0.5 / (VIEW_H * 2)).toVar();
    const r = lutNode.sample(vec2(x, y)).level(0).rgb.toVar();
    const m = lutNode.sample(vec2(x, y.add(0.5))).level(0).rgb.toVar();
    const c = dot(d, S.sunDir).toVar();
    const P = PHASE;
    const ph = env ? hg(ENV_G, c) : hg(P.wide, c).mul(1 - P.wNarrow - P.wBack).add(hg(P.narrow, c).mul(P.wNarrow)).add(hg(P.back, c).mul(P.wBack));
    const raw = sat(r.add(m.mul(ph)).mul(S.skyGain), S.skySat);
    let clear: N = (env ? press(raw) : seen(press(raw))).add(night(d, env));
    if (!env) {
      const cm = dot(d, S.moonDir).toVar();
      const am = float(0.35).div(saturate(d.y).add(0.35));
      clear = clear.add(u.moonAir.mul(hg(0.7, cm).mul(4).add(cm.mul(cm).add(1).mul(0.5))).mul(am));
    }
    const veiled = mix(clear, S.veil.mul(mix(0.85, 1.15, saturate(d.y))), S.veilAmount);
    if (env) return veiled;
    return mix(veiled, sky.fogTint(d), smoothstep(0, SEAM, d.y).oneMinus().mul(u.seam));
  })();

  const starField = (d: N): N => {
    const p = S.starRot.mul(d).toVar(), a = T.abs(p).toVar();
    const isX = a.x.greaterThanEqual(a.y).and(a.x.greaterThanEqual(a.z)), isY = a.y.greaterThanEqual(a.z);
    const back = (v: N): N => select(v.greaterThan(0), float(0), float(1));
    const q = select(isX, vec3(p.yz.div(a.x), back(p.x)), select(isY, vec3(p.xz.div(a.y), back(p.y).add(2)), vec3(p.xy.div(a.z), back(p.z).add(4)))).toVar();
    const g = clampG(q.xy.mul(0.5).add(0.5).mul(CELLS)).toVar(), cell = floor(g).toVar();
    const row = step3(q.z);
    const at = vec2(q.z.sub(row.mul(3)), row).mul(CELLS).add(cell).add(0.5).div(vec2(CELLS * 3, CELLS * 2));
    const s = starNode.sample(at).level(0).toVar();
    const off = fract(g).sub(s.xy).div(CELLS / 2).toVar();
    const w = float(1).div(dot(q.xy, q.xy).add(1)).toVar();
    const r2 = dot(off, off).mul(w.mul(0.75)).toVar();
    const sigma = min(max(S.pixelAngle.mul(0.75), 0.00025), 0.0026).toVar();
    const y = max(d.y, 0);
    const mag = float(5.5).sub(s.z.mul(7)).add(float(0.18).div(y.add(0.04)));
    const vis = smoothstep(0, 1.2, u.starLimit.sub(mag));
    const flux = min(pow(float(10), mag.mul(-0.3)), 3.5);
    const seed = s.x.mul(91).add(cell.x.mul(7.3)).add(cell.y.mul(3.1));
    const amp = mix(0.35, 0.1, saturate(y.mul(1.5)));
    const tw = T.sin(S.time.mul(s.y.mul(9).add(5)).add(seed)).add(T.sin(S.time.mul(13.7).add(seed.mul(3.7))).mul(0.5)).mul(amp).add(1);
    const core = exp(r2.div(sigma.mul(sigma)).mul(-0.5));
    const energy = sqrt(float(1e-3).div(sigma));
    const tint = mix(vec3(0.78, 0.87, 1.15), vec3(1.2, 0.95, 0.7), s.w);
    return tint.mul(core.mul(flux).mul(vis).mul(max(tw, 0)).mul(energy).mul(T.step(0.002, s.z)).mul(1.6));
  };
  const clampG = (g: N): N => g.clamp(0, CELLS - 0.001);
  const step3 = (f: N): N => select(f.greaterThan(2.5), float(1), float(0));

  const celestial = (d: N, col: N, behind: N) => {
    const above = smoothstep(-0.004, 0.004, d.y).toVar();
    const cs = dot(d, S.sunDir).toVar();
    If(cs.greaterThan(0.994), () => {
      const right = normalize(cross(S.sunDir, vec3(0, 1, 0.0001))).toVar(), up = cross(right, S.sunDir);
      const flat = mix(0.84, 1, smoothstep(0, 0.06, S.sunDir.y));
      const v = vec2(dot(d, right), dot(d, up).div(flat)).div(SUN_R).toVar();
      const r = T.length(v).toVar(), aa = max(S.pixelAngle.div(SUN_R), 0.02).toVar();
      const disc = saturate(float(1).sub(r).div(aa.mul(1.2)).add(0.5));
      const mu = sqrt(saturate(r.mul(r).oneMinus()));
      const limb = pow(vec3(max(mu, 0.02)), vec3(0.4, 0.5, 0.65));
      col.addAssign(S.sunDisc.mul(limb).mul(disc).mul(above));
      const ang = sqrt(max(cs.oneMinus().mul(2), 0)).toVar();
      const glare = float(1).div(pow(ang.div(SUN_R).add(0.3), 2.4)).mul(smoothstep(0.03, 0.1, ang).oneMinus()).mul(smoothstep(0, 0.01, d.y));
      col.addAssign(u.aureole.mul(glare).mul(disc.mul(0.8).oneMinus()));
    });

    const cm = dot(d, S.moonDir).toVar();
    const stars = vec3(0).toVar();
    If(u.starLimit.greaterThan(-1.5).and(d.y.greaterThan(0.01)), () => {
      stars.assign(starField(d).mul(smoothstep(0.995, 0.9999, cm).oneMinus()));
    });
    col.addAssign(stars);

    If(cm.greaterThan(0.9).and(S.moonGlow.greaterThan(0.001)), () => {
      const north = u.moonNorth, right = cross(S.moonDir, north).toVar();
      const m = vec2(dot(d, right), dot(d, north)).div(MOON_R).toVar();
      const r = T.length(m).toVar(), aa = max(S.pixelAngle.div(MOON_R), 0.01).toVar();
      If(r.lessThan(aa.add(1)), () => {
        const disc = saturate(float(1).sub(r).div(aa).add(0.5));
        const mm = m.mul(float(0.998).div(max(r, 0.998))).toVar();
        const z = sqrt(max(mm.dot(mm).oneMinus(), 1e-3)).toVar();
        const lod = T.log2(max(S.pixelAngle.div(MOON_R).mul(moonSize / 2), 1));
        const t = moonNode.sample(mm.mul(0.5).add(0.5)).level(lod).toVar();
        const n = right.mul(mm.x).add(north.mul(mm.y)).sub(S.moonDir.mul(z)).toVar();
        const i = dot(n, u.moonLight).add(t.a.sub(0.5).mul(0.08)).toVar();
        const ip = max(i, 0), e = max(z, 0.15);
        const ls = ip.mul(1.9).div(ip.add(e)).mul(smoothstep(-0.02, 0.12, i));
        const surf = u.moonTint.mul(t.rgb).mul(ls).mul(S.moonGlow).add(u.earthshine.mul(t.rgb));
        col.assign(mix(col, behind.add(surf), disc.mul(above)));
      });
      const ang = r.sub(1).max(0).mul(MOON_R).toVar();
      const corona = exp(ang.mul(-90)).mul(0.05).add(exp(ang.mul(-22)).mul(0.015)).mul(smoothstep(0.9, 0.96, cm));
      col.addAssign(u.moonTint.mul(corona).mul(T.luminance(u.moonAir).mul(CORONA)).mul(smoothstep(0.95, 1.05, r)).mul(above));
    });
  };

  const env = (d: N, col: N, air: N): N => {
    const cl = u.envCloud.mul(T.luminance(col).div(u.envRef).clamp(0.85, 1.15));
    const upper = mix(sat(mix(air, cl, u.envCover), S.envSat), u.envFogColor, u.envFog);
    const land = mix(u.ground, u.skyline, smoothstep(-0.6, 0, d.y));
    return mix(upper, land, smoothstep(-0.04, 0.16, d.y).oneMinus()).mul(u.envGain);
  };

  const mirror = (h: Record<string, N>) => (dir: N, env: N, gain: N): N => {
    const d = normalize(vec3(dir.x, max(dir.y, 0.001), dir.z)).toVar(), own = vec3(air(d, false));
    const shown = vec3(h.hdri?.backdrop ? h.hdri.backdrop(d, own) : own).mul(gain);
    return mix(env, shown, u.mirrored.mul(smoothstep(0, 0.12, dir.y)));
  };

  const shading: SkyShading = { air, celestial, env, below: u.below };
  return { u, shading, upload, moonTex, mirror };
}
