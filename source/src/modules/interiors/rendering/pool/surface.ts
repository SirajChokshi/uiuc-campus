
import * as THREE from 'three/webgpu';
import type { Quality } from '../../../../core/types.ts';
import type { Host } from '../../../render/features.ts';
import { T, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, pow, abs, length, normalize, texture, select, type N } from '../../../render/tsl.ts';
import { waveTexels } from '../../../world/realism/water-noise.ts';
import type { Rig } from '../../hero-layers.ts';
import { hour } from '../../seamless/share.ts';
import { LOWEST, reach, type RGB } from './probe.ts';

export const TIERS: Record<Quality, { probe: number; steps: number; waves: number }> = {
  low: { probe: 48, steps: 0, waves: 128 },
  medium: { probe: 64, steps: 0, waves: 256 },
  high: { probe: 96, steps: 16, waves: 256 },
  ultra: { probe: 112, steps: 24, waves: 256 },
};

const waves = new Map<number, THREE.DataTexture>();
function waveTexture(n: number) {
  let t = waves.get(n);
  if (!t) {
    t = new THREE.DataTexture(waveTexels(n), n, n);
    t.name = 'pool.waves'; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.anisotropy = 4;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    waves.set(n, t);
  }
  return t;
}

export interface PoolLook {
  quality: Quality; host: Host; rig: Rig; sun: boolean;
  probe: THREE.Texture; size: number;
  eye: THREE.Vector3; lo: THREE.Vector3; hi: THREE.Vector3;
  open: boolean;
  tint: RGB; opacity: number; glow: RGB;
  lamps: RGB; day: RGB; fill: number;
}

const v3 = (c: ArrayLike<number> | THREE.Vector3): N => (c instanceof THREE.Vector3 ? vec3(c.x, c.y, c.z) : vec3(c[0], c[1], c[2]));
const live = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);

const isEnv = (n: N) => n.envNode !== undefined && !n.light;

class PoolLight extends THREE.LightingModel {
  look: PoolLook; shade: (b: N, sun: N, sunDir: N) => void; sun: N = null; dir: N = null;
  constructor(look: PoolLook, shade: (b: N, sun: N, dir: N) => void) { super(); this.look = look; this.shade = shade; }
  override isRequired() { return true; }
  override start(builder: THREE.NodeBuilder) {
    const b = builder as N;
    this.sun = vec3(0).toVar(); this.dir = vec3(0, 1, 0).toVar();
    const nodes = (b.lightsNode.getLightNodes(b) as N[]).filter((n) => isEnv(n) || (this.look.sun && (n.light?.isSunLight || n.light?.isDirectionalLight)));
    const env = nodes.filter((n) => isEnv(n));
    for (const n of env) n.build(b);
    const sky = vec3(b.context.radiance).toVar();
    b.lightsNode.setupLights(b, nodes.filter((n) => !isEnv(n)));
    b.context.radiance.assign(sky);
    this.shade(b, this.sun, this.dir);
  }
  override direct(d: N) {
    const l = d.lightNode?.light, rig = hour;
    if ((!l?.isSunLight && !l?.isDirectionalLight) || !this.look.sun || !d.lightNode.shadowNode) return;
    let color = vec3(d.lightColor);
    if (d.lightNode.baseColorNode) {
      const open = vec3(d.lightNode.baseColorNode).toVar();
      color = max(color.sub(open.mul(rig.depth.oneMinus())), 0).div(max(rig.depth, 0.3));
    }
    this.sun.assign(color.mul(rig.sun));
    this.dir.assign(T.cameraWorldMatrix.mul(vec4(d.lightDirection, 0)).xyz);
  }
}

class PoolMaterial extends THREE.MeshStandardNodeMaterial {
  model!: PoolLight; cover: N = null; key = ''; pre: () => void = () => {};
  override setupDiffuseColor(b: THREE.NodeBuilder) { this.pre(); super.setupDiffuseColor(b); }
  override setupLightingModel() { return this.model as unknown as THREE.PhysicalLightingModel; }
  override setupOutput(_b: THREE.NodeBuilder, out: N) { return vec4(min(out.rgb, 64), this.cover); }
  override customProgramCacheKey() { return super.customProgramCacheKey() + this.key; }
}

let serial = 0;

export function poolMaterial(L: PoolLook): THREE.MeshStandardNodeMaterial {
  const tier = TIERS[L.quality] ?? TIERS.high, W = texture(waveTexture(tier.waves)), PR = texture(L.probe);
  const cover = T.property('float', 'poolCover');
  const skyGain = live(1), st = L.host.state;
  const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  skyGain.onRenderUpdate(() => {
    const seen = lum(st.fog) / Math.max(st.ambient, 1e-3);
    skyGain.value = Math.min(2.5, Math.max(0.5, seen * (1.5 - 0.7 * st.night)));
    return skyGain.value;
  });
  const dome = L.host.shared?.domeTone?.mirror;
  const k = reach(L.size);

  const probeUV = (d: N): N => {
    const a = abs(d).toVar();
    const top = a.y.greaterThanEqual(max(a.x, a.z)), alongX = a.x.greaterThanEqual(a.z);
    const face = select(top, float(4), select(alongX, select(d.x.greaterThan(0), float(0), float(1)), select(d.z.greaterThan(0), float(2), float(3))));
    const z = max(select(top, a.y, select(alongX, a.x, a.z)), 1e-4);
    const u = select(top, d.x, select(alongX, select(d.x.greaterThan(0), d.z, d.z.negate()), select(d.z.greaterThan(0), d.x.negate(), d.x)));
    const v = select(top, d.z, d.y);
    const st = vec2(u, v).div(z.mul(k)).clamp(-1, 1).mul(0.5).add(0.5);
    return vec2(st.x.add(face).div(5), st.y.mul(0.5)).toVar();
  };
  const upper = (d: N): N => normalize(vec3(d.x, max(d.y, max(abs(d.x), abs(d.z)).mul(LOWEST + 0.05)), d.z)).toVar();
  const probeAt = (d: N): N => {
    const q = probeUV(d), A = PR.sample(q).level(0).toVar(), B = PR.sample(q.add(vec2(0, 0.5))).level(0).rgb;
    return vec4(A.rgb.add(B.mul(hour.day)), A.a);
  };

  const layer = (p: N, gx: N, gy: N, size: number, turn: number, move: [number, number], time: N) => {
    const c = Math.cos(turn) / size, s = Math.sin(turn) / size;
    const into = (v: N) => vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s)));
    const t = W.sample(into(p).add(vec2(move[0], move[1]).mul(time))).grad(into(gx), into(gy)).toVar();
    const g = t.xy.sub(0.5).mul(2).toVar(), co = Math.cos(turn), si = Math.sin(turn);
    return { slope: vec2(g.x.mul(co).sub(g.y.mul(si)), g.x.mul(si).add(g.y.mul(co))), t };
  };

  const F0 = L.open ? 0.03 : 0.07;
  const amp = L.open ? 0.045 : 0.022, sc = L.open ? 1.2 : 1.8;
  const tintMax = Math.max(...L.tint, 1e-3), hue = L.tint.map((c) => c / tintMax);
  const absorb = [0.24, 0.1, 0.1].map((a, i) => a + (1 - hue[i]) * (L.open ? 0.4 : 0.06) * Math.min(1, L.opacity * 4));
  const body = L.tint.map((c) => (c * 0.6 + tintMax * 0.25) * 0.2);

  const G = T.property('vec4', 'poolGrad');
  const shade = (b: N, sun: N, L0: N) => {
    const P = T.positionWorld.toVar(), p = P.xz.sub(v3(L.eye).xz).toVar(), gx = G.xy.toVar(), gy = G.zw.toVar();
    const toEye = T.cameraPosition.sub(P).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar(), I = V.negate().toVar();
    const time = T.time.mod(3600).toVar();
    const w1 = layer(p, gx, gy, 5.3 * sc, 0.4, [0.021, 0.006], time), w2 = layer(p, gx, gy, 2.3 * sc, 2.3, [0.034, -0.01], time);
    const slope = w1.slope.mul(0.6).add(w2.slope.mul(0.55)).toVar();
    let fine: N = w2.slope;
    if (tier.steps) { const w3 = layer(p, gx, gy, 0.97, -1.1, [0.05, 0.02], time); fine = w3.slope; slope.addAssign(w3.slope.mul(L.open ? 0.3 : 0.1)); }
    slope.mulAssign(amp);
    const nW = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();
    const R0 = T.reflect(I, nW).toVar(), R = normalize(vec3(R0.x, max(R0.y, 0.01), R0.z)).toVar();
    const nv = saturate(dot(nW, V));
    const F = pow(nv.oneMinus(), L.open ? 4.5 : 2.8).mul(1 - F0).add(F0).min(0.95).toVar();

    const safe = select(abs(R).lessThan(1e-4), vec3(1e-4), R).toVar();
    const t3 = max(v3(L.hi).sub(P).div(safe), v3(L.lo).sub(P).div(safe)).toVar();
    const rel = P.sub(v3(L.eye)).toVar(), hit = rel.add(R.mul(max(min(min(t3.x, t3.y), t3.z), 0))).toVar();
    if (L.open) {
      const along = dot(rel, R).toVar(), off = dot(rel, rel).sub(along.mul(along)).toVar();
      for (let i = 0; i < 2; i++) {
        const d = PR.sample(probeUV(upper(hit)).add(vec2(0, 0.5))).level(0).a.toVar();
        const tt = max(T.sqrt(max(d.mul(d).sub(off), 0)).sub(along), 0.5);
        hit.assign(select(d.greaterThan(0.5), rel.add(R.mul(tt)), hit));
      }
    }
    const room = probeAt(upper(hit)).toVar();
    let sky: N = vec3(b.context.radiance).mul(skyGain);
    if (typeof dome === 'function') sky = dome(R, sky, float(1));
    sky = vec3(sky).mul(L.open ? 1 : 0.55).toVar();
    const trust = L.open ? smoothstep(0.25, 0.55, R.y).mul(0.85).oneMinus() : float(1);
    const refl = room.rgb.mul(trust).add(sky.mul(room.a.mul(trust).oneMinus())).toVar();

    const around = v3(L.lamps).add(v3(L.day).mul(hour.day)).add(L.fill).toVar();
    const up = saturate(L0.y);
    const scatter = v3(body).mul(around.add(sun.mul(up).mul(0.5 / Math.PI))).add(v3(L.glow)).toVar();

    const nG = normalize(vec3(slope.x.add(fine.x.mul(0.16)).negate(), 1, slope.y.add(fine.y.mul(0.16)).negate()));
    const nh = saturate(dot(nG, normalize(L0.add(V)))).toVar();
    const glint = pow(nh, 1800).mul(1.4).add(pow(nh, 250).mul(0.03)).mul(up.mul(4).min(1));
    const shine = min(sun.mul(glint), 6).toVar();

    const out = b.context.reflectedLight.indirectDiffuse;
    if (!tier.steps) {
      const a = float(Math.min(0.6, Math.max(0.12, L.opacity)));
      const alpha = F.add(F.oneMinus().mul(a)).toVar();
      out.assign(refl.mul(F).add(scatter.mul(F.oneMinus().mul(a))).add(shine));
      cover.assign(alpha);
      return;
    }

    const camera = b.camera, DT = T.viewportDepthTexture(), VT = T.viewportMipTexture();
    const vp = T.positionView.toVar(), d0 = vp.z.negate().toVar();
    const toUV = (q: N) => { const c = T.cameraProjectionMatrix.mul(vec4(q, 1)); return c.xy.div(max(c.w, 1e-3)).mul(vec2(0.5, -0.5)).add(0.5); };
    const sdist = (st: N) => T.depthToViewZ(DT.sample(st).level(0).r, T.cameraNear, T.cameraFar, camera).negate();
    const toView = (v: N) => T.cameraViewMatrix.mul(vec4(v, 0)).xyz;
    const upV = toView(vec3(0, 1, 0)).toVar();

    const st0 = T.screenUV.toVar(), behind = max(sdist(st0).sub(d0), 0).toVar();
    const ray = behind.mul(dist).div(max(d0, 1e-3)).toVar(), deep = min(ray.mul(max(V.y, 0.05)), 4).toVar();
    const bend = toView(vec3(slope.x, 0, slope.y)).mul(min(deep, 1.5).mul(1.6));
    const st1 = toUV(vp.add(bend)).clamp(0.001, 0.999).toVar();
    const ok = sdist(st1).greaterThan(d0);
    const bed = VT.sample(select(ok, st1, st0)).level(0).rgb.clamp(0, 32).toVar();
    const path = min(ray, 6).toVar();
    const keep = exp(v3(absorb).mul(path).negate()).toVar();
    const at = p.sub(V.xz.mul(ray)).toVar();
    const c1 = layer(at, gx, gy, 3.1, 0.9, [0.03, 0.012], time).t.w, c2 = layer(at, gx, gy, 2.2, -0.7, [-0.025, 0.02], time).t.w;
    const caus = min(c1, c2).mul(2.2).sub(0.12);
    const lit = saturate(T.luminance(sun).mul(0.4)).mul(0.28).add(0.05);
    bed.mulAssign(caus.mul(lit).mul(smoothstep(0.05, 0.4, deep)).add(1));
    const seen = mix(scatter, bed, keep).toVar();
    const under = mix(vec3(T.luminance(seen)), seen, L.open ? 1 : 0.85).mul(L.open ? 0.92 : 0.75).toVar();

    const Rm = normalize(mix(R, vec3(I.x, I.y.negate(), I.z), 0.35)).toVar();
    const Rv = toView(Rm).toVar(), o = vp.add(upV.mul(0.03)).toVar();
    const steps = tier.steps, far = 60, grow = Math.pow(far / 0.6, 1 / steps);
    const t = float(0.15).toVar(), prev = float(0).toVar(), conf = float(0).toVar(), huv = vec2(0).toVar();
    Loop(steps, () => {
      const q = o.add(Rv.mul(t)).toVar(), s = toUV(q).toVar(), zq = q.z.negate().toVar();
      If(zq.lessThan(0.15).or(min(min(s.x, s.y), min(s.x.oneMinus(), s.y.oneMinus())).lessThan(0)), () => { T.Break(); });
      const ds = sdist(s).toVar(), gap = zq.sub(ds).toVar();
      const rise = dot(q.mul(ds.div(zq)).sub(vp), upV);
      If(gap.greaterThan(0).and(gap.lessThan(t.sub(prev).mul(1.5).add(0.6))).and(rise.greaterThan(0.02)), () => {
        const a = prev.toVar(), c = t.toVar();
        for (let i = 0; i < 5; i++) {
          const m = a.add(c).mul(0.5).toVar(), qm = o.add(Rv.mul(m)).toVar();
          If(qm.z.negate().greaterThan(sdist(toUV(qm))), () => { c.assign(m); }).Else(() => { a.assign(m); });
        }
        huv.assign(toUV(o.add(Rv.mul(c))));
        const e = min(huv, huv.oneMinus()).toVar();
        conf.assign(smoothstep(0, 0.08, e.x).mul(smoothstep(0, 0.12, e.y)));
        T.Break();
      });
      prev.assign(t); t.assign(t.mul(grow).add(0.08));
    });
    if (L.open) {
      If(conf.lessThanEqual(0), () => {
        const q = vp.add(Rv.mul(400)).toVar(), s = toUV(q).toVar(), c = s.clamp(0.01, 0.99).toVar();
        If(q.z.lessThan(-1), () => {
          const beyond = length(s.sub(c));
          huv.assign(c);
          conf.assign(smoothstep(0, 0.35, beyond).oneMinus().mul(smoothstep(40, 80, sdist(c))).mul(room.a.mul(trust).mul(smoothstep(0, 0.05, beyond)).oneMinus()));
          t.assign(beyond.mul(300).add(20));
        });
      });
    }
    If(conf.greaterThan(0), () => {
      const lvl = t.mul(0.04).add(0.8).min(3.5).toVar(), sm = vec2(0, lvl.mul(0.004)).toVar();
      const c = VT.sample(huv).level(lvl).rgb.mul(0.5).add(VT.sample(huv.add(sm)).level(lvl).rgb.mul(0.25)).add(VT.sample(huv.sub(sm)).level(lvl).rgb.mul(0.25)).clamp(0, 16);
      refl.assign(mix(refl, c, conf));
    });
    out.assign(mix(under, refl, F).add(shine));
    cover.assign(1);
  };

  const m = new PoolMaterial({
    roughness: 0.08, metalness: 0, transparent: true, depthWrite: false, fog: false, side: THREE.FrontSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  m.name = 'pool_water';
  m.userData.weather = false; m.userData.ownLight = true;
  m.pre = () => { const p = T.positionWorld.xz; G.assign(vec4(p.dFdx(), p.dFdy())); };
  m.model = new PoolLight(L, shade); m.cover = cover; m.key = `pool${++serial}`;
  return m;
}
