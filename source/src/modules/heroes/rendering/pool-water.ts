
import * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';
import { T, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, exp, pow, abs, fract, length, normalize, texture, type N } from '../../render/tsl.ts';
import { waveTexels } from '../../world/realism/water-noise.ts';
import { measure, namesPool, splitSheet, type Basin } from './pool-basin.ts';

const TIERS: Record<Quality, { steps: number; waves: number; field: number }> = {
  low: { steps: 0, waves: 128, field: 64 },
  medium: { steps: 0, waves: 256, field: 128 },
  high: { steps: 12, waves: 256, field: 192 },
  ultra: { steps: 14, waves: 256, field: 192 },
};

let waves: THREE.DataTexture | null = null;
function waveTexture(n: number) {
  if (!waves) {
    waves = new THREE.DataTexture(waveTexels(n), n, n);
    waves.name = 'pool.waves'; waves.wrapS = waves.wrapT = THREE.RepeatWrapping; waves.generateMipmaps = true; waves.anisotropy = 4;
    waves.minFilter = THREE.LinearMipmapLinearFilter; waves.magFilter = THREE.LinearFilter; waves.needsUpdate = true;
  }
  return waves;
}

const FRES = T.property('float', 'poolF'), REFL = T.property('vec4', 'poolRefl'), SUNLIT = T.property('vec3', 'poolSun'), CAUS = T.property('vec3', 'poolCaus');

class BasinLight extends THREE.PhysicalLightingModel {
  override direct(input: N, b: N) {
    const { lightDirection, lightColor, reflectedLight, lightNode } = input;
    const sun = !!(lightNode?.light?.isSunLight || lightNode?.light?.isDirectionalLight);
    const before = reflectedLight.directDiffuse.toVar(), shine = reflectedLight.directSpecular.toVar();
    super.direct(input, b);
    const up = saturate(dot(T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz, lightDirection));
    const lit = sun ? lightColor.mul(up).mul(SUNLIT.add(CAUS)) : lightColor.mul(up).mul(T.diffuseColor.rgb).mul(0.6);
    reflectedLight.directDiffuse.assign(before.add(lit.mul(FRES.oneMinus().mul(1 / Math.PI))));
    const glare = reflectedLight.directSpecular.sub(shine);
    reflectedLight.directSpecular.assign(shine.add(sun ? min(glare.mul(0.7), 8) : min(glare, 1.5).mul(0.5)));
  }
  override indirect(b: N) {
    const c = b.context;
    const env = mix(c.radiance, REFL.rgb, REFL.a).toVar();
    super.indirect(b);
    c.reflectedLight.indirectSpecular.assign(env.mul(FRES));
    c.reflectedLight.indirectDiffuse.mulAssign(FRES.oneMinus());
  }
}

class BasinMaterial extends THREE.MeshStandardNodeMaterial {
  pre: (b: N) => void = () => {};
  key = '';
  override setupDiffuseColor(b: THREE.NodeBuilder) { this.pre(b); super.setupDiffuseColor(b); }
  override setupSpecular() { T.specularColor.assign(vec3(0.03)); T.specularColorBlended.assign(vec3(0.03)); T.specularF90.assign(1.0); }
  override setupLightingModel() { return new BasinLight(); }
  override customProgramCacheKey() { return super.customProgramCacheKey() + this.key; }
}

export interface BasinLook { basin: Basin; field: THREE.Texture; quality: Quality; glow: N | null;   night: N; far: boolean }

const LAMP_GLOW = 0.3;

function layer(W: N, p: N, gx: N, gy: N, size: number, turn: number, move: [number, number], time: N) {
  const co = Math.cos(turn), si = Math.sin(turn), c = co / size, s = si / size;
  const into = (v: N) => vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s)));
  const t = W.sample(into(p).add(vec2(move[0], move[1]).mul(time))).grad(into(gx), into(gy)).toVar();
  const g = t.xy.sub(0.5).mul(2).toVar();
  return { slope: vec2(g.x.mul(co).sub(g.y.mul(si)), g.x.mul(si).add(g.y.mul(co))), t };
}

function gridLines(q: N, fw: N, size: number, width: number): N {
  const g = q.div(size), d = float(0.5).sub(abs(fract(g).sub(0.5))).mul(size), w = max(fw, 0.002);
  const l = saturate(float(width / 2).sub(d).div(w).add(0.5)).mul(min(float(width).div(w), 1));
  return mix(max(l.x, l.y), float((2 * width) / size), smoothstep(size * 0.15, size * 0.5, w));
}

let serial = 0;
export function basinMaterial(src: THREE.MeshStandardMaterial, L: BasinLook): THREE.MeshStandardNodeMaterial {
  const tier = TIERS[L.quality] ?? TIERS.high, B = L.basin, steps = L.far ? 0 : tier.steps, rich = !L.far && L.quality !== 'low';
  const W = texture(waveTexture(tier.waves)), F = texture(L.field);
  const MAP = T.materialReference('map', 'texture'), GLOW = !!L.glow && !!src.emissiveMap;
  const NRM = T.property('vec3', 'poolN'), RGH = T.property('float', 'poolR'), ALB = T.property('vec3', 'poolA'), EMI = T.property('vec3', 'poolE');
  const [j0, j1, j2, j3] = B.jac, [ax, az] = B.axis;
  const toUV = (v: N) => vec2(v.x.mul(j0).add(v.y.mul(j1)), v.x.mul(j2).add(v.y.mul(j3)));
  const along = (v: N) => vec2(v.x.mul(ax).add(v.y.mul(az)), v.y.mul(ax).sub(v.x.mul(az)));
  const field = (q: N): N => F.sample(q.sub(vec2(B.x0, B.z0)).div(vec2(B.w, B.d))).level(0);
  const wall = (q: N): N => field(q).r;
  const deepAt = (q: N) => mix(1.2, 1.8, smoothstep(-0.6, 0.7, along(q.sub(vec2(B.mid[0], B.mid[1]))).x.div(B.half[0])));
  const ABSORB = vec3(1.1, 0.13, 0.08), BODY = vec3(0.0, 0.2, 0.28);

  const pre = (b: N) => {
    const P = T.positionWorld.toVar(), q = T.positionGeometry.xz.toVar(), st = T.uv().toVar();
    const gx = q.dFdx().toVar(), gy = q.dFdy().toVar(), fw = max(length(gx), length(gy)).toVar();
    const toEye = T.cameraPosition.sub(P).toVar(), dist = length(toEye).toVar(), V = toEye.div(dist).toVar(), I = V.negate().toVar();
    const time = T.time.mod(3600).toVar(), p = q.sub(vec2(B.mid[0], B.mid[1])).toVar();
    const off = max(wall(q), 0).toVar();

    const w1 = layer(W, p, gx, gy, 7.3, 0.5, [0.018, 0.005], time), w2 = layer(W, p, gx, gy, 3.1, 2.4, [0.03, -0.01], time);
    const slope = w1.slope.mul(0.55).add(w2.slope.mul(0.6)).toVar();
    if (rich) { const w3 = layer(W, p, gx, gy, 1.3, -1.0, [0.05, 0.02], time); slope.addAssign(w3.slope.mul(mix(0.45, 0.2, smoothstep(8, 40, dist)))); }
    const calm = mix(0.6, 1.15, smoothstep(0.3, 0.7, w1.t.z)).mul(mix(0.7, 1, smoothstep(0, 3, off)));
    slope.mulAssign(calm.mul(0.075));
    const nW = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar();

    FRES.assign(pow(saturate(dot(nW, V)).oneMinus(), 4.2).mul(0.9).add(0.035).min(0.75));

    const bend = mix(0.25, 1.4, smoothstep(0.5, 4, off));
    const nB = normalize(vec3(slope.x.mul(bend).negate(), 1, slope.y.mul(bend).negate()));
    const D = T.refract(I, nB, 0.75).toVar(), down = max(D.y.negate(), 0.3).toVar();
    const depth = deepAt(q).toVar(), run = depth.div(down).toVar();
    const hit = float(0).toVar();
    if (rich) {
      const reach = run.mul(length(D.xz)).toVar();
      If(off.lessThan(reach), () => {
        const a = float(0).toVar(), c = run.toVar(), pace = reach.div(run).toVar();
        Loop(6, () => {
          const left = wall(q.add(D.xz.mul(a))).toVar();
          If(left.lessThan(0.03), () => { c.assign(a.add(0.1)); a.assign(max(a.sub(0.1), 0)); hit.assign(1); T.Break(); });
          a.addAssign(max(left, 0.08).div(pace));
          If(a.greaterThanEqual(run), () => { T.Break(); });
        });
        If(hit.greaterThan(0.5), () => {
          for (let i = 0; i < 3; i++) { const m = a.add(c).mul(0.5).toVar(); If(wall(q.add(D.xz.mul(m))).lessThan(0), () => { c.assign(m); }).Else(() => { a.assign(m); }); }
          run.assign(a);
        });
      });
    }
    const shift = D.xz.mul(run).toVar(), at = q.add(shift).toVar(), under = run.mul(down).toVar();
    const st1 = st.add(toUV(shift)).toVar(), ux = toUV(gx).toVar(), uy = toUV(gy).toVar();
    const paint = MAP.sample(st1).grad(ux, uy).rgb.toVar();
    const tone = T.luminance(paint).toVar();
    const mark = smoothstep(0.16, 0.27, tone).toVar();
    const g = along(at.sub(vec2(B.mid[0], B.mid[1]))).toVar();
    const grout = rich ? gridLines(g, fw, 0.3, 0.012) : float(0);
    let bed: N = mix(vec3(0.05, 0.1, 0.2), vec3(0.36, 0.74, 0.8), mark).mul(grout.mul(0.18).oneMinus());
    const lit = float(1).toVar(), shade = float(1).toVar(), below = field(at).toVar();
    if (rich) {
      const band = smoothstep(0.25, 0.32, under).oneMinus();
      const face = mix(vec3(0.34, 0.7, 0.78), vec3(0.05, 0.18, 0.36), band);
      bed = mix(bed, face, hit);
      const corner = mix(smoothstep(0, 1.5, below.r), smoothstep(0, 1, depth.sub(under)), hit);
      shade.assign(mix(0.75, 1, corner));
      lit.assign(mix(1, 0.6, hit));
    }
    const floorC = bed.mul(shade).toVar();
    const keep = exp(ABSORB.mul(run.add(under.mul(0.8))).negate()).toVar();
    const seen = mix(BODY, floorC, keep).toVar();

    const sunny = smoothstep(0.05, 0.4, L.night).oneMinus();
    const shown = sunny.mul(smoothstep(0.035, 0.11, T.sqrt(abs(gx.x.mul(gy.y).sub(gx.y.mul(gy.x))))).oneMinus()).mul(hit.oneMinus()).toVar();
    const caus = float(0).toVar();
    If(shown.greaterThan(0.01), () => {
      const cx = gx.mul(1.3), cy = gy.mul(1.3);
      const c1 = layer(W, at, cx, cy, 5.3, 0.9, [0.022, 0.009], time).t.w, c2 = rich ? layer(W, at, cx, cy, 3.9, -0.7, [-0.02, 0.016], time).t.w : w2.t.w;
      const drift = p.mul(0.21).add(vec2(time.mul(0.05), time.mul(-0.03)));
      const patchy = mix(0.5, 1.15, smoothstep(-0.6, 0.7, T.sin(drift.x.add(T.sin(drift.y.mul(1.3)))).mul(T.sin(drift.y.mul(0.8).sub(drift.x.mul(0.4))))));
      caus.assign(min(c1, c2).mul(2.6).add(max(c1, c2).mul(0.4)).sub(0.4).mul(patchy).mul(shown));
    });
    const dusk = smoothstep(0.1, 0.9, L.night).toVar(), dim = mix(1, 0.35, dusk);
    CAUS.assign(floorC.mul(keep).mul(caus).mul(0.65));
    SUNLIT.assign(seen.mul(lit).mul(dim));
    ALB.assign(seen.mul(dim).mul(caus.mul(0.1).add(dot(slope, V.xz).mul(3)).add(1).clamp(0.7, 1.4)));
    if (GLOW) {
      const hue = mix(vec3(T.luminance(seen)), seen, 0.8).mul(vec3(src.emissive.r, src.emissive.g, src.emissive.b)).mul(Math.min(src.emissiveIntensity, 2));
      const ripple = dot(slope, V.xz).mul(3).add(1).clamp(0.7, 1.4);
      EMI.assign(hue.mul(below.g.mul(below.g).mul(LAMP_GLOW).add(LAMP_GLOW * 0.03)).mul(ripple).mul(FRES.oneMinus()).mul(smoothstep(0.3, 1, L.glow)));
    }

    const R0 = T.reflect(I, nW).toVar(), R = normalize(vec3(R0.x, max(R0.y, 0.015), R0.z)).toVar();
    REFL.assign(vec4(0));
    if (steps) {
      const camera = b.camera, DT = T.viewportDepthTexture(), VT = T.viewportMipTexture();
      const vp = T.positionView.toVar(), d0 = vp.z.negate().toVar();
      const scr = (v: N) => { const c = T.cameraProjectionMatrix.mul(vec4(v, 1)); return c.xy.div(max(c.w, 1e-3)).mul(vec2(0.5, -0.5)).add(0.5); };
      const sdist = (s: N) => T.depthToViewZ(DT.sample(s).level(0).r, T.cameraNear, T.cameraFar, camera).negate();
      const upV = T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.toVar();
      const Rm = normalize(mix(R, vec3(I.x, I.y.negate(), I.z), 0.4)).toVar();
      const Rv = T.cameraViewMatrix.mul(vec4(Rm, 0)).xyz.toVar(), o = vp.add(upV.mul(0.05)).toVar();
      const grow = Math.pow(160 / 0.5, 1 / steps), t = float(0.4).toVar(), prev = float(0).toVar(), conf = float(0).toVar(), huv = vec2(0).toVar();
      If(d0.lessThan(200), () => {
        Loop(steps, () => {
          const s3 = o.add(Rv.mul(t)).toVar(), s = scr(s3).toVar(), zq = s3.z.negate().toVar();
          If(zq.lessThan(0.2).or(min(min(s.x, s.y), min(s.x.oneMinus(), s.y.oneMinus())).lessThan(0)), () => { T.Break(); });
          const ds = sdist(s).toVar(), gap = zq.sub(ds).toVar();
          const rise = dot(s3.mul(ds.div(zq)).sub(vp), upV);
          If(gap.greaterThan(0).and(gap.lessThan(t.sub(prev).mul(2).add(1.5).add(zq.mul(0.04)))).and(rise.greaterThan(t.mul(0.02).add(0.08))), () => {
            const a = prev.toVar(), c = t.toVar();
            for (let i = 0; i < 4; i++) {
              const m = a.add(c).mul(0.5).toVar(), qm = o.add(Rv.mul(m)).toVar();
              If(qm.z.negate().greaterThan(sdist(scr(qm))), () => { c.assign(m); }).Else(() => { a.assign(m); });
            }
            huv.assign(scr(o.add(Rv.mul(c))));
            const e = min(huv, huv.oneMinus()).toVar();
            conf.assign(smoothstep(0, 0.08, e.x).mul(smoothstep(0, 0.1, e.y)));
            T.Break();
          });
          prev.assign(t); t.assign(t.mul(grow).add(0.15));
        });
        If(conf.greaterThan(0), () => {
          const lvl = clamp(t.mul(0.03).add(1), 1, 3.5).toVar(), sm = vec2(0, lvl.mul(0.004)).toVar();
          const c = VT.sample(huv).level(lvl).rgb.mul(0.5).add(VT.sample(huv.add(sm)).level(lvl).rgb.mul(0.25)).add(VT.sample(huv.sub(sm)).level(lvl).rgb.mul(0.25)).clamp(0, 16);
          REFL.assign(vec4(c, conf));
        });
      });
    }
    NRM.assign(nW);
    RGH.assign(mix(0.05, 0.1, smoothstep(10, 120, dist)));
  };

  const m = new BasinMaterial({ metalness: 0, roughness: 0.05 });
  m.name = 'pool_basin';
  m.userData.weather = false;
  m.map = src.map;
  if (GLOW) m.emissiveNode = EMI;
  m.pre = pre; m.key = `|pool${++serial}`;
  m.colorNode = ALB; m.roughnessNode = RGH;
  m.normalNode = T.cameraViewMatrix.mul(vec4(NRM, 0)).xyz;
  return m;
}

export function fillPools(root: THREE.Object3D, mats: Set<THREE.Material>, own: THREE.Material[], made: Set<THREE.BufferGeometry>, casters: THREE.Mesh[], quality: Quality, far: boolean, glow: N) {
  for (const c of [...root.children] as THREE.Mesh[]) {
    const src = c.material as THREE.MeshStandardNodeMaterial & THREE.MeshStandardMaterial;
    if (!c.isMesh || (c as THREE.InstancedMesh).isInstancedMesh || !src?.map || src.transparent || !namesPool(src.name ?? '') || !mats.has(src)) continue;
    c.updateMatrix();
    const sheet = splitSheet(c.geometry, c.matrix, src.name), basin = sheet && measure(sheet, (TIERS[quality] ?? TIERS.high).field);
    if (!sheet || !basin) continue;
    const half = new Uint16Array(basin.data.length * 2);
    for (let i = 0; i < basin.data.length; i++) { half[i * 2] = THREE.DataUtils.toHalfFloat(basin.data[i]); half[i * 2 + 1] = THREE.DataUtils.toHalfFloat(basin.lamps[i]); }
    const field = new THREE.DataTexture(half, basin.nx, basin.nz, THREE.RGFormat, THREE.HalfFloatType);
    field.name = 'pool.basin'; field.minFilter = field.magFilter = THREE.LinearFilter; field.needsUpdate = true;
    const m = basinMaterial(src, { basin, field, quality, far, glow: src.emissiveNode ? glow : null, night: glow });
    m.addEventListener('dispose', () => field.dispose());
    const g = new THREE.BufferGeometry(), n = sheet.pos.length / 3, up = new Float32Array(n * 3);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('position', new THREE.BufferAttribute(sheet.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(sheet.uv, 2));
    g.setIndex(new THREE.BufferAttribute(sheet.idx, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'pool_basin'; mesh.matrixAutoUpdate = false; mesh.receiveShadow = true;
    if (!far && TIERS[quality]?.steps) mesh.renderOrder = 2e6;
    if (sheet.rest.length) {
      c.geometry.setIndex(new THREE.BufferAttribute(sheet.rest, 1));
    } else {
      c.removeFromParent();
      const i = casters.indexOf(c);
      if (i >= 0) casters.splice(i, 1);
    }
    made.add(g); own.push(m); mats.add(m);
    root.add(mesh);
  }
}
