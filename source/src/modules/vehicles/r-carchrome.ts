import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { FINISH, FINISH_STEP } from './finish.ts';




type N = any;
const T: N = TSL;
const { float, vec3, mix, max, smoothstep, saturate, luminance } = T;
const knob = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);

export const NAME = 'carchrome';

export const chromeTune: Record<string, N> = {
  metal: knob(1),
  trim: knob(0.4),
  wheel: knob(0.55),
  shade: knob(0.5),
  cloud: knob(0.45),
  fill: knob(3.2),
  pale: knob(1.6),
  coat: knob(0.4),
  night: knob(0.4),
};

const SKY = 3.2, WALL = 1.7, GROUND = 0.75;

export const chrome: { on: N; sky: N; vis: ((p: N, n: N) => N) | null } = { on: knob(1), sky: knob(new THREE.Vector4(0, 1, 0, 1)), vis: null };

export function chromeAsked(q: URLSearchParams | null | undefined): boolean {
  if (!q) return true;
  if (q.get(NAME) === '0') return false;
  return !(new URLSearchParams(q.get('eng') ?? '').get('off') ?? '').split(/[+.,\s]+/).includes(NAME);
}

export const sunniness = (through: number | undefined) => { const t = Math.min(1, Math.max(0, ((through ?? 1) - 0.15) / 0.75)); return t * t * (3 - 2 * t); };

export function followSun(dir: { x: number; y: number; z: number } | undefined, through: number | undefined) {
  const v = chrome.sky.value as THREE.Vector4;
  if (dir) { const l = Math.hypot(dir.x, dir.y, dir.z) || 1; v.set(dir.x / l, dir.y / l, dir.z / l, 0); }
  v.w = sunniness(through);
}

const surf: N = T.attribute('surf', 'vec4');
const muted = (c: N, keep: N) => mix(vec3(luminance(c)), c, keep);
const sunny = (): N => chrome.sky.w;

export interface Seen { side?: N; level?: N; wall?: N; grain?: N; r?: N; up?: N; was?: N }

export interface Parts { metal: N; gain: N; body: N; lift: N; rim: N }

const share = (night: N): N => chrome.on.mul(mix(float(1), chromeTune.night, saturate(night))).toVar();

function strength(gain: N, lum: N): N {
  const even = T.clamp(T.sqrt(float(0.45).div(max(lum, 0.05))), 0.7, 1.6);
  const eye = T.normalize(vec3(T.cameraPosition).sub(T.positionWorld));
  const out = T.normalize(vec3(T.normalWorld).add(eye.mul(0.6)).mul(vec3(1, 0.4, 1)).add(vec3(0, 0.1, 0)));
  const face = mix(float(0.5), float(1), smoothstep(-0.3, 0.4, T.dot(out, chrome.sky.xyz)));
  return gain.mul(chromeTune.metal).mul(even).mul(mix(chromeTune.cloud, face, sunny())).toVar();
}

export function partsOf(night: N, mid = false): Parts {
  const K = chromeTune, w = share(night), lum = luminance(T.diffuseColor.rgb).toVar();
  const k = T.floor(surf.w.add(0.5).div(FINISH_STEP)).toVar(), is = (f: number) => T.step(T.abs(k.sub(f)), 0.5);
  const plain = is(FINISH.none).toVar(), trim = is(FINISH.trim).toVar(), wheel = is(FINISH.wheel).toVar();
  const paint = T.step(1.5, surf.z).toVar(), coat = smoothstep(0.15, 0.35, surf.z.sub(paint.mul(2)));
  const lamp = T.step(0.5, surf.w.sub(k.mul(FINISH_STEP)));
  const full = smoothstep(0.35, 0.75, T.metalness);
  const bare = (mid ? mix(full, smoothstep(0.2, 0.42, T.metalness), wheel) : full).toVar();
  const metal = bare.mul(max(max(plain, trim), wheel)).mul(paint.oneMinus()).mul(w).toVar();
  const g = T.positionGeometry, pipe = smoothstep(0.6, 0.45, g.y).mul(smoothstep(1.2, 1.6, g.z));
  const gain = strength(mix(mix(float(1), K.trim.mul(mix(float(1), float(0.5), pipe)), trim), mid ? K.wheel.mul(1.5) : K.wheel, wheel), lum);
  const outer = plain.mul(lamp.oneMinus()).mul(bare.oneMinus()).mul(w).toVar();
  const body = max(paint, coat).mul(outer).toVar();
  const rim = wheel.mul(bare.oneMinus()).mul(smoothstep(0.08, 0.2, lum)).mul(w).toVar();
  return { metal, gain, body, lift: max(body, outer.mul(0.3)).toVar(), rim };
}

export function farParts(night: N, paint: N, layer: N, lamp: N, pane: N, skinned: N): Parts {
  const w = share(night);
  const bare = smoothstep(0.35, 0.75, T.metalness).mul(paint.oneMinus()).mul(pane.oneMinus()).toVar();
  const outer = lamp.oneMinus().mul(pane.oneMinus()).mul(bare.oneMinus()).mul(skinned).mul(w).toVar();
  const body = max(paint, smoothstep(0.15, 0.35, layer)).mul(outer).toVar();
  return { metal: bare.mul(w).toVar(), gain: strength(mix(chromeTune.wheel, float(1), skinned), luminance(T.diffuseColor.rgb)), body, lift: max(body, outer.mul(0.3)).toVar(), rim: float(0) };
}

export function chromeSeen(S: Seen, rough: N, weight: N, near?: Parts): N {
  const soft = rough.mul(0.3).add(0.02).toVar(), y = S.r.y.add(0.08).toVar();
  const high = mix(mix(float(SKY * 1.15), float(SKY * 0.8), saturate(y)), T.clamp(S.grain, 0.4, 1.8).mul(WALL), S.wall.mul(0.7));
  const low = mix(float(GROUND * 0.35), float(GROUND * 1.2), smoothstep(0.02, 0.5, y.negate()));
  let v: N = mix(mix(low, high, smoothstep(soft.negate(), soft, y)), float((SKY + WALL + GROUND) / 3), smoothstep(0.3, 0.85, rough).mul(0.6)).toVar();
  const vis = chrome.vis;
  if (near && vis) {
    const p = vec3(T.positionWorld).add(vec3(0, 1.5, 0)).toVar(), lit = float(1).toVar();
    T.If(near.metal.greaterThan(0.01), () => { lit.assign(saturate(vis(p, vec3(0, 1, 0)))); });
    v = v.mul(mix(float(1), mix(chromeTune.shade, float(1), lit), sunny()));
  }
  const hue = muted(mix(S.up.rgb, S.side.rgb, 0.5), 0.3).toVar();
  return mix(vec3(S.was), hue.mul(S.level.mul(v).div(max(luminance(hue), 1e-4))), weight);
}

export function lifted(was: N, P: Parts): N {
  const K = chromeTune, old = float(was).toVar();
  const fill = mix(float(1), mix(K.fill, K.pale, smoothstep(0.15, 0.5, luminance(T.diffuseColor.rgb))), sunny());
  const now = fill.mul(mix(float(0.9), float(1), smoothstep(-0.3, 0.9, T.normalWorld.y))).mul(mix(float(0.85), float(1), smoothstep(0.2, 0.9, T.positionGeometry.y)));
  return mix(mix(old, max(old, now), P.lift), max(old, 1.2), P.rim);
}

export function glinted(was: N, raw: N, P: Parts, S: Seen): N {
  const v = raw.mul(P.gain.mul(0.8)).toVar();
  return mix(was, v.div(luminance(v).div(S.level.mul(4)).add(1)), P.metal);
}

export const coatOn = (P: Parts): N => mix(float(1), chromeTune.coat, P.body);
