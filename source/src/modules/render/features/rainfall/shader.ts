import * as THREE from 'three/webgpu';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, smoothstep, saturate, dot, abs, fract, floor, sin, length, normalize, select, step, texture, unbounded, type N } from '../../tsl.ts';
import { CLUSTERS, FAR, HALOS, INBEAM, NEAR, SHEETS } from './model.ts';

export const LAMPS = 10, BEAMS = 3;
const u4 = (): N => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);
const table = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());

export function makeUniforms() {
  const lampP = table(LAMPS), lampC = table(LAMPS), beamP = table(BEAMS), beamD = table(BEAMS), beamC = table(BEAMS);
  const arr = (a: THREE.Vector4[]): N => T.uniformArray(a, 'vec4').setGroup(T.renderGroup);
  return {
    drift: u4(),
    vel: u4(),
    eye: u4(),
    color: u4(),
    wind: u4(),
    more: u4(),
    lampP, lampC, beamP, beamD, beamC,
    P: arr(lampP), C: arr(lampC), BP: arr(beamP), BD: arr(beamD), BC: arr(beamC),
    lamps: T.uniform(0, 'int').setGroup(T.renderGroup) as N,
    beams: T.uniform(0, 'int').setGroup(T.renderGroup) as N,
  };
}
export type RainUniforms = ReturnType<typeof makeUniforms>;

const hash = (x: N): N => fract(sin(x.mul(12.9898).add(4.1414)).mul(43758.5453));

function fromLamp(to: N, d2: N, reach: N, view: N, col: N): N {
  const d = T.sqrt(max(d2, 1e-4)).toVar(), dir = to.div(d).toVar();
  const r = length(vec3(to.x.mul(1.3), to.y, to.z.mul(1.3))).div(reach).toVar();
  const w = saturate(r.mul(r).oneMinus());
  const f = saturate(dot(view, dir)).toVar(), f2 = f.mul(f), f4 = f2.mul(f2).toVar();
  const phase = f4.mul(f4).mul(1.2).add(f4.mul(0.8)).add(f2.mul(0.7)).add(0.1);
  const down = mix(float(0.04), float(1), smoothstep(-0.15, 0.3, dir.y));
  return col.mul(w.mul(w).mul(phase).mul(down).div(r.mul(r).mul(4).add(0.4)));
}

function caught(U: RainUniforms, p: N, view: N, out: N) {
  Loop(U.lamps, ({ i }: N) => {
    const L = U.P.element(i).toVar(), to = L.xyz.sub(p).toVar(), d2 = dot(to, to).toVar();
    If(d2.lessThan(L.w.mul(L.w)), () => { out.addAssign(fromLamp(to, d2, L.w, view, U.C.element(i).xyz)); });
  });
  Loop(U.beams, ({ i }: N) => fromBeam(U, i, p, view, out));
}

function fromBeam(U: RainUniforms, i: N, p: N, view: N, out: N) {
  const B = U.BP.element(i).toVar(), D = U.BD.element(i).toVar(), v = p.sub(B.xyz).toVar(), along = dot(v, D.xyz).toVar();
  If(along.greaterThan(0).and(along.lessThan(B.w)), () => {
    const off = v.sub(D.xyz.mul(along)).toVar(), spread = along.add(2.5).toVar();
    const side = length(off.xz).div(spread), up = off.y.div(spread);
    const cone = smoothstep(0.12, 0.38, side).oneMinus().mul(smoothstep(0.01, 0.1, up).oneMinus()).mul(smoothstep(-0.5, -0.2, up));
    const w = along.div(B.w).oneMinus();
    const f = saturate(dot(view, normalize(v)).negate()), f3 = f.mul(f).mul(f);
    const phase = f3.mul(f3).mul(1.5).add(0.8);
    out.addAssign(U.BC.element(i).xyz.mul(cone.mul(smoothstep(0, 1.5, along)).mul(w).mul(phase).mul(3).div(along.mul(along).mul(0.012).add(1))));
  });
}

const C1 = SHEETS, C2 = C1 + CLUSTERS, C3 = C2 + HALOS, C4 = C3 + INBEAM;
const COLS = 8, CW = 1.6;

export function rainMaterial(U: RainUniforms, mask: (p: N) => N, noise: THREE.Texture) {
  const { cameraPosition, cameraViewMatrix, cameraProjectionMatrix, cross } = T;
  const vC = T.varyingProperty('vec4', 'vRainC'), vL = T.varyingProperty('vec4', 'vRainL'), vK = T.varyingProperty('vec2', 'vRainK');
  const mat = new THREE.NodeMaterial();
  mat.name = 'env.rain';
  mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true; mat.fog = false;
  Object.assign(mat, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });

  mat.vertexNode = Fn(() => {
    const s = T.attribute('seed', 'vec4').toVar(), c = T.positionGeometry.xy.toVar();
    const kind = fract(s.x.mul(113.7).add(s.y.mul(71.3)).add(s.z.mul(17.9))).toVar();
    const size = fract(s.x.mul(37.1).add(s.z.mul(91.7))).toVar(), rnd = fract(size.mul(7.3).add(s.y.mul(13.1))).toVar();
    const right = vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x);
    const ahead = vec3(cameraViewMatrix.element(0).z, cameraViewMatrix.element(1).z, cameraViewMatrix.element(2).z).toVar();
    const flat = vec3(ahead.x, 0, ahead.z).negate();
    const storm = U.color.w, dark = U.eye.w;
    const layer = step(C1, kind).add(step(C2, kind)).toVar();
    const isDrop = step(1.5, layer).toVar(), isSheet = step(layer, 0.5).toVar(), isHalo = isDrop.mul(step(kind, C4)).toVar(), inBeam = isHalo.mul(step(C3, kind)).toVar();

    const box = mix(vec3(...FAR), vec3(...NEAR), isDrop).toVar();
    const centre = cameraPosition.add(flat.mul(mix(float(20), float(4), isDrop))).add(vec3(0, mix(float(3), float(1.5), isDrop), 0)).toVar();
    const speed = floor(s.w.mul(4)).mul(0.1).add(0.8);
    const moved = vec3(U.drift.x, U.drift.y.mul(speed).mul(isSheet.oneMinus()), U.drift.z).toVar();
    const halo = vec3(0).toVar(), lamp = vec4(0, 0, 0, 1).toVar(), bi = T.int(0).toVar();
    If(inBeam.greaterThan(0.5), () => {
      const q = kind.sub(C3).div(INBEAM);
      bi.assign(T.int(floor(q.mul(2).sub(1).mul(BEAMS - 1).add(1)).clamp(0, BEAMS - 1)));
      If(bi.lessThan(U.beams), () => {
        const B = U.BP.element(bi).toVar();
        halo.assign(U.BC.element(bi).xyz);
        box.assign(vec3(9, 1.8, 9));
        centre.assign(B.xyz.add(U.BD.element(bi).xyz.mul(6)).add(vec3(0, 0.2, 0)));
      });
    }).ElseIf(isHalo.greaterThan(0.5), () => {
      const i = T.int(floor(kind.sub(C2).div(HALOS).mul(LAMPS)).min(LAMPS - 1));
      lamp.assign(U.P.element(i)); halo.assign(U.C.element(i).xyz);
      const R = max(lamp.w, 1);
      box.assign(vec3(R.mul(0.75), R.mul(0.9), R.mul(0.75)));
      centre.assign(lamp.xyz.sub(vec3(0, R.mul(0.38), 0)));
    });
    const rel = fract(s.xyz.add(moved.div(box)).sub(centre.div(box))).sub(0.5).toVar();
    const p = centre.add(rel.mul(box)).toVar();
    p.y.assign(mix(p.y, U.more.y.add(5), isSheet));
    const toCam = cameraPosition.sub(p).toVar(), d = max(length(toCam), 1e-3).toVar(), view = toCam.div(d).negate().toVar();
    const o = abs(rel).toVar();
    const edge = smoothstep(0.36, 0.5, max(max(o.x, o.z), o.y.mul(isSheet.oneMinus()))).oneMinus();

    const along = dot(p.xz, U.wind.xy).sub(U.wind.z), across = dot(p.xz, vec2(U.wind.y.negate(), U.wind.x));
    const front = sin(along.mul(0.19).add(sin(across.mul(0.11)).mul(1.5))).mul(0.65).add(sin(along.mul(0.43).add(across.mul(0.23))).mul(0.35)).toVar();
    const squall = mix(float(1), front.mul(0.7).add(1).clamp(0.4, 1.4), storm.mul(0.85)).toVar();

    const sway = vec2(rnd.sub(0.5), fract(rnd.mul(5.3)).sub(0.5)).mul(mix(float(0.5), float(2.4), storm));
    const push = front.mul(storm).mul(0.35).add(1);
    const fall = vec3(U.vel.x.mul(push).add(sway.x), U.vel.y, U.vel.z.mul(push).add(sway.y)).toVar();
    const seen = fall.sub(U.eye.xyz.mul(mix(float(0.35), float(1), isDrop))).toVar();
    const pace = max(length(seen), 1e-3).toVar(), dir = seen.div(pace).toVar();
    const rush = saturate(length(U.eye.xyz).div(12));
    const lean = right.mul(dot(view, right).mul(dot(dir, ahead)).mul(rush.oneMinus().mul(-0.6)));
    const axis = normalize(mix(dir.add(lean), vec3(U.vel.x.mul(0.6), -10, U.vel.z.mul(0.6)), isSheet)).toVar();
    const side = normalize(cross(axis, toCam).add(vec3(1e-5, 0, 0))).toVar();

    const w0 = size.mul(0.0025).add(0.0025).toVar(), w = max(w0, d.mul(U.drift.w).mul(0.6)).toVar();
    const half = size.mul(0.1).add(0.09).mul(pace.div(10).clamp(1, 2.4)).mul(storm.mul(0.3).add(1));
    const width = select(isDrop.greaterThan(0.5), w, mix(float(CW), float(13), isSheet));
    const tall = select(isDrop.greaterThan(0.5), half, mix(float(2.4), float(10), isSheet));
    const at = p.add(side.mul(c.x.mul(width))).add(axis.mul(c.y.mul(tall))).toVar();

    const drop = w0.div(w).sqrt().mul(smoothstep(1.2, 3.5, d)).mul(mix(0.35, 1.5, rnd)).mul(squall).mul(storm.mul(0.2).add(1)).div(pace.div(10).clamp(1, 2.4).sqrt());
    const cluster = smoothstep(8, 15, d).mul(U.more.x).mul(mix(0.6, 1.3, rnd)).mul(squall);
    const sheet = smoothstep(14, 28, d).mul(U.more.w).mul(saturate(front.mul(0.9).add(0.55))).mul(U.wind.w.mul(0.6).add(0.5));
    const open = mask(p).oneMinus();
    const some = step(fract(s.w.mul(53.1).add(s.x.mul(29.3))), mix(float(0.85), float(0.55), inBeam));
    const lit = mix(float(1), step(0.001, halo.x.add(halo.y).add(halo.z)).mul(some).mul(mix(smoothstep(2, 8, d).mul(0.5).add(0.5), float(1), inBeam)), isHalo);
    const fade = select(isDrop.greaterThan(0.5), drop, mix(cluster, sheet, isSheet)).mul(lit).mul(edge).mul(open).mul(U.vel.w).toVar();

    const light = vec3(0).toVar();
    If(dark.greaterThan(0.001).and(fade.greaterThan(0.002)).and(isSheet.lessThan(0.5)), () => {
      const glint = rnd.mul(rnd).mul(2).add(0.3);
      If(inBeam.greaterThan(0.5), () => {
        fromBeam(U, bi, p, view, light);
        light.mulAssign(glint);
      }).ElseIf(isHalo.greaterThan(0.5), () => {
        const to = lamp.xyz.sub(p).toVar();
        light.assign(fromLamp(to, dot(to, to), lamp.w, view, halo).mul(glint));
      }).Else(() => {
        caught(U, mix(at, p, isDrop), view, light);
        light.mulAssign(mix(float(0.5), glint, isDrop));
      });
      light.mulAssign(dark.mul(d.div(12).clamp(1, 2.2)));
      const top = max(max(light.x, light.y), light.z);
      light.mulAssign(float(1).div(top.mul(0.25).add(1)));
    });
    vC.assign(vec4(c, fade, layer.add(isHalo)));
    vL.assign(vec4(light, rnd));
    vK.assign(vec2(saturate(d.mul(U.drift.w).mul((2 * COLS) / (2 * CW) * 1.4)), at.y.sub(U.more.y)));
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1)));
    return select(fade.greaterThan(0.002), clip, vec4(2, 2, 2, 1));
  })();

  const map = texture(noise);
  mat.fragmentNode = Fn(() => {
    const c = vC.xy.toVar(), fade = vC.z, layer = vC.w, rnd = vL.w;
    const a = float(0).toVar(), glint = float(1).toVar(), tint = vec3(U.color.xyz).toVar();
    If(layer.greaterThan(1.5), () => {
      a.assign(abs(c.x).oneMinus().mul(smoothstep(0.2, 1, abs(c.y)).oneMinus()).mul(fade).mul(0.45).min(0.6));
    }).ElseIf(layer.greaterThan(0.5), () => {
      const x = c.x.mul(0.5).add(0.5).mul(COLS).toVar(), col = floor(x).add(rnd.mul(97)).toVar();
      const yy = c.y.add(1).mul(1.5).add(hash(col)).toVar(), id = col.add(floor(yy).mul(13.1)).toVar();
      const h1 = hash(id).toVar(), h2 = hash(id.add(31.7)).toVar();
      const off = abs(fract(x).sub(h1.mul(0.6).add(0.2))).mul(2);
      const lw = max(vK.x, 0.2).toVar();
      const line = saturate(off.div(lw).oneMinus()).mul(float(0.6).div(lw).min(1));
      const y = fract(yy).sub(h2.mul(0.4).add(0.3)).div(h1.mul(0.14).add(0.14));
      const body = smoothstep(0.3, 1, abs(y)).oneMinus().mul(smoothstep(0.3, 0.9, fract(h2.mul(7.7)))).mul(smoothstep(0.6, 1, length(c)).oneMinus());
      a.assign(line.mul(body).mul(fade).mul(0.6).min(0.5));
      glint.assign(h1.mul(h1).mul(1.2).add(0.3));
    }).Else(() => {
      const q = vec2(c.x.mul(0.4).add(rnd.mul(7)), c.y.mul(0.12).sub(U.more.z.mul(0.1)).add(rnd)).toVar();
      const n = map.sample(q).level(2).r.mul(0.65).add(map.sample(q.mul(vec2(2.3, 1.7)).add(0.37)).level(1.5).g.mul(0.35));
      const rim = saturate(length(c).oneMinus()).toVar();
      a.assign(rim.mul(rim).mul(smoothstep(0.2, 0.9, n)).mul(smoothstep(0, 3, vK.y)).mul(fade).mul(1.1).min(0.4));
      tint.mulAssign(1.05);
    });
    const amb = a.mul(mix(float(1), float(0.3), U.eye.w)).mul(step(layer, 2.5)).toVar();
    return vec4(tint.mul(amb).add(vL.xyz.mul(a).mul(glint)), amb);
  })();
  return mat;
}

export function rainGeometry(count: number, rng: () => number) {
  const g = unbounded(new THREE.InstancedBufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, rng), 4));
  return g;
}
