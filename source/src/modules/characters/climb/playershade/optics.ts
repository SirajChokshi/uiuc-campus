
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { IRIS } from '../../eyes.ts';
import { SURF } from '../../roles.ts';
import { catchlight, irisBowl, opening, scene, surroundTone } from './cornea.ts';
import { calmScene, catchGrow, gazeContrast, irisPool, portrait } from './iris.ts';
import { INV_PI, lum, pow5, safeNorm, sat } from '../shade/light.ts';
import { nightfall } from './night.ts';
import { eyeLife, spark } from './spark.ts';
import { eyeballRound, irisDepth, irisLift, irisOpen, socketTint } from './socket.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, min, clamp, dot, cross, normalize, smoothstep, length, abs } = T;

const CORNEA = 0.64;
const LIMBUS = IRIS * 1.1;
const LIMBUS_Z = Math.sqrt(CORNEA * CORNEA - LIMBUS * LIMBUS);
const CHAMBER = 0.09;
const IOR = 1.376;
const F0 = ((IOR - 1) / (IOR + 1)) ** 2;

export const EYE_OPEN = T.property('vec4', 'chrEyeOpen') as N;

const upView = (): N => T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
const calmEye = (): N => sat(T.reference('material.surfLive', 'vec4', null).x);
const fresnel = (c: N): N => pow5(sat(c).oneMinus()).mul(1 - F0).add(F0);

const dome = (at: N): N => max(float(CORNEA * CORNEA).sub(dot(at, at)), 0.01).sqrt();
const domeNormal = (at: N): N => normalize(vec3(at, dome(at)));
const corneal = (d: N): N => smoothstep(IRIS * 0.95, LIMBUS * 1.12, d).oneMinus();

export function corneaNormal(e: { f: N; lean: N; d: N; ball: N }, at: N): N {
  return normalize(mix(e.ball, normalize(e.lean.add(e.f.mul(dome(at)))), corneal(e.d)));
}

export function refracted(e: { f: N; r: N; u: N; d: N }, at: N): N {
  const V = T.positionViewDirection, v = vec3(dot(V, e.r), dot(V, e.u), dot(V, e.f));
  const bent = T.refract(v.negate(), domeNormal(at), 1 / IOR);
  const depth = max(dome(at).sub(LIMBUS_Z - CHAMBER), 0).mul(smoothstep(IRIS * 0.8, LIMBUS, e.d).oneMinus());
  return bent.xy.div(max(bent.z.negate(), 0.45)).mul(depth);
}

export function footprint(rad: N): N {
  const focal = T.cameraProjectionMatrix.mul(vec4(0, 1, 0, 0)).y;
  return T.positionView.z.negate().mul(2).div(max(focal.mul(T.screenSize.y), 1)).div(max(rad, 0.005));
}

export function meniscus(coat: N, up: N, tear: N): N {
  return normalize(coat.add(up.mul(tear.mul(0.5))));
}

export const filmRoughness = (d: N): N => mix(float(0.16), float(0.05), corneal(d));

function frame(right: N, up: N, at4: N) {
  const f = cross(up, right), at = at4.xy, lean = right.mul(at.x).add(up.mul(at.y));
  const ball = normalize(lean.add(f.mul(max(float(1).sub(dot(at, at)), 0.05).sqrt())));
  const local = (v: N): N => vec3(dot(v, right), dot(v, up), dot(v, f));
  return { f, at, lean, ball, local, iris: at4.z, wet: at4.w };
}

function irisLight(at: N, L: N): N {
  const bent = T.refract(L.negate(), domeNormal(at), 1 / IOR).negate();
  const cup = normalize(vec3(at.mul(-1.1), 1));
  const facing = sat(dot(cup, bent).mul(0.8).add(0.3));
  const q = at.div(IRIS), away = dot(q, L.xy).negate();
  const caustic = sat(away.mul(1.6).add(0.1)).mul(smoothstep(0.25, 0.6, length(q))).mul(smoothstep(0.85, 1.05, length(q)).oneMinus());
  return facing.mul(0.8).add(caustic.mul(0.6)).add(0.2);
}

function lidShadow(l: N, L: N): N {
  const drop = max(L.y, 0).div(max(L.z, 0.25)).mul(0.45);
  const under = l.y.add(min(drop, 1.1));
  return smoothstep(0.2, 1.25, under).oneMinus();
}

export function eyeSun(right: N, up: N, at4: N, lid2: N, L: N, C: N, R: N, w: N) {
  const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution;
  const e = frame(right, up, at4), l = EYE_OPEN.xy, px = EYE_OPEN.w, Ll = e.local(L);
  const open = lid2.x, tear = lid2.y, cast = lidShadow(l, Ll);
  const bl = dot(e.ball, L);
  const wrap = sat(bl.mul(0.75).add(0.25));
  const white = vec3(wrap).mul(mix(vec3(1, 0.9, 0.86), vec3(1), sat(bl.mul(2).add(0.3))));
  const iris = vec3(irisLight(e.at, Ll).mul(mix(float(1), irisDepth(e.at, Ll), 0.6)).mul(irisBowl(e.at, Ll)).mul(irisPool(e.at, px))).mul(smoothstep(-0.2, 0.25, Ll.z));
  const life = eyeLife();
  const shade = mix(open, float(1), mix(float(0.1), float(0.25), e.iris).add(life.mul(0.05))).mul(mix(mix(float(0.35), float(0.45), e.iris).add(life.mul(0.05)), float(1), cast));
  R.directDiffuse.addAssign(C.mul(alb).mul(mix(white, iris, e.iris)).mul(gazeContrast(e.iris, px)).mul(socketTint(shade).mul(shade)).mul(w).mul(0.95 * INV_PI));

  const sky = upView(), r = T.reflect(V.negate(), n);
  const src = opening(sky, L, V, EYE_OPEN.z);
  const calm = calmEye();
  const shape = catchlight(r, sky, src, px, catchGrow(px).mul(calm.mul(-0.35).add(1)));
  const gate = smoothstep(-0.1, 0.3, dot(e.f, L));
  const glint = shape.mul(corneal(length(e.at))).mul(gate).mul(open.mul(0.6).add(0.4)).mul(0.22);
  const bright = spark(r, sky, src, px).mul(corneal(length(e.at))).mul(gate).mul(0.09);
  R.directSpecular.addAssign(C.mul(mix(glint.mul(calm.mul(-0.5).add(1)), bright, life).add(tear.mul(sat(bl.add(0.4))).mul(0.01))).mul(w).mul(e.wet));
}

export function eyeSky(right: N, up: N, at4: N, lid2: N, irr: N, rad: N, R: N, w: N, sun: N) {
  const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution;
  const e = frame(right, up, at4), l = EYE_OPEN.xy, open = lid2.x, tear = lid2.y, px = EYE_OPEN.w;
  const sky = upView(), key = T.cameraViewMatrix.mul(vec4(sun, 0)).xyz;
  const r = T.reflect(V.negate(), n), rl = e.local(r);
  const level = max(lum(irr), 1e-4);
  const sunlit = smoothstep(0.2, 1.0, lum(R.directDiffuse).div(level.mul(max(lum(alb), 0.02)).mul(INV_PI)));

  const from = safeNorm(sky.mul(0.8).add(key.mul(0.35)).add(e.f.mul(0.6)));
  const round = eyeballRound(e.ball, from, V), fl = e.local(from);
  const irisFill = irisLight(e.at, fl).mul(0.95).add(irisLift(e.at, sunlit)).mul(irisDepth(e.at, fl)).mul(mix(float(1), irisBowl(e.at, fl), mix(float(0.5), float(1), sunlit))).mul(irisPool(e.at, px));
  const lift = mix(float(1.25), float(1), sunlit);
  const seenOpen = irisOpen(open, e.iris, sunlit);
  const life = eyeLife();
  const opened = mix(seenOpen, float(1), life.mul(0.12));
  const fill = irr.mul(alb).mul(mix(round, irisFill, e.iris)).mul(gazeContrast(e.iris, px)).mul(socketTint(opened).mul(opened)).mul(lift).mul(INV_PI);
  R.indirectDiffuse.assign(mix(R.indirectDiffuse, fill, w));

  const env = max(vec3(rad), 0), el = lum(env);
  const seen = mix(irr.mul(INV_PI), env, smoothstep(0.0, 0.02, el.div(level)));
  const roof = rl.y.add(l.y.mul(0.4));
  const gap = smoothstep(0.6, 1.0, roof).oneMinus().mul(smoothstep(-0.8, -0.4, rl.y.add(l.y.mul(0.3)))).mul(smoothstep(0.75, 1.15, abs(rl.x).add(abs(l.x).mul(0.3))).oneMinus());
  const nv = sat(dot(n, V));
  const F = min(fresnel(nv), 0.1).mul(mix(float(1.8), float(1.3), sunlit));
  const cornea = corneal(length(e.at));
  const film = mix(float(0.2), float(1), max(cornea, tear.mul(0.3)));
  const far = clamp(float(0.05).div(max(px, 1e-3)), 0.55, 1);
  const src = opening(sky, key, V, EYE_OPEN.z);
  const tone = surroundTone(seen, level);
  const world = scene(r, src, px, mix(float(3), float(1), sunlit));
  const mirror = tone.mul(calmScene(world.light, world.glow, sunlit).mul(F).mul(mix(float(3.0), float(4.2), sunlit)).mul(film).mul(mix(float(0.05), float(1), max(gap, tear.mul(0.2)))).mul(far));
  const lit = mix(mix(float(0.5), float(0.75), portrait(px)), float(0.8), sunlit).mul(clamp(float(0.05).div(max(px, 1e-3)), 0.7, 1));
  const calm = calmEye();
  const shine = tone.mul(Math.PI).mul(calm.mul(-0.45).add(1)).mul(catchlight(r, sky, src, px, mix(mix(float(0.8), float(1.15), portrait(px)), catchGrow(px), sunlit).mul(calm.mul(-0.35).add(1))).mul(mix(float(0.7), float(1), mix(float(1), world.open, sunlit))).mul(cornea).mul(mix(float(0.4), float(1), gap)).mul(open.mul(0.5).add(0.5)).mul(lit));

  const facing = mix(float(0.6), float(1.2), sat(dot(r, src).mul(0.5).add(0.5)));
  const line = mix(vec3(level), irr, 0.5).mul(tear.mul(facing).mul(mix(float(0.04), float(0.05), sunlit)).mul(e.iris.mul(-0.8).add(1)));
  const bright = tone.mul(Math.PI * 0.9).mul(spark(r, sky, src, px)).mul(cornea).mul(mix(float(0.4), float(1), gap)).mul(mix(float(0.8), float(0.4), sunlit)).mul(nightfall.mul(-0.75).add(1));
  R.indirectSpecular.assign(mix(R.indirectSpecular, mirror.mul(calm.mul(-0.4).add(1)).mul(life.mul(-0.2).add(1)).add(mix(shine, bright, life)).add(line).mul(e.wet), w));
}

export function placeEye(e: { f: N; r: N; u: N; d: N }, at: N, l: N, rad: N, tall: N, bent: boolean) {
  EYE_OPEN.assign(vec4(clamp(l, -2, 2), clamp(l.y.sub(at.y.mul(rad).mul(tall)), -1, 1), footprint(rad)));
  const seen = bent ? at.add(refracted(e, at)) : at, d = length(seen);
  return { at: seen, d, iris: smoothstep(IRIS * 0.92, IRIS * 1.08, d).oneMinus() };
}

export function mendEyes(geo: THREE.BufferGeometry) {
  const A = geo.attributes, index = geo.index;
  if (!geo.userData.eyes || !index || !A.normal || !A.aSurf) return;
  const P = A.position, Nn = A.normal, S = A.aSurf, I = index.array as Uint16Array | Uint32Array;
  let fixed: Uint16Array | Uint32Array | null = null;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (S.getX(a) !== SURF.eye || S.getX(b) !== SURF.eye || S.getX(c) !== SURF.eye) continue;
    const ax = P.getX(a), ay = P.getY(a), az = P.getZ(a);
    const ux = P.getX(b) - ax, uy = P.getY(b) - ay, uz = P.getZ(b) - az, vx = P.getX(c) - ax, vy = P.getY(c) - ay, vz = P.getZ(c) - az;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const nx = Nn.getX(a) + Nn.getX(b) + Nn.getX(c), ny = Nn.getY(a) + Nn.getY(b) + Nn.getY(c), nz = Nn.getZ(a) + Nn.getZ(b) + Nn.getZ(c);
    const len = Math.hypot(fx, fy, fz) * Math.hypot(nx, ny, nz);
    if (len > 0 && (fx * nx + fy * ny + fz * nz) / len < -0.5) {
      fixed ??= I.slice();
      fixed[t + 1] = c; fixed[t + 2] = b;
    }
  }
  if (fixed) geo.setIndex(new THREE.BufferAttribute(fixed, 1));
}
