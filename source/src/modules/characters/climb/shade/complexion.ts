
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SURF } from '../../roles.ts';
import { at, pixels, type Attr } from '../../surface-read.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, max, min, abs, clamp, dot, smoothstep } = T;
const lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
const sq = (x: N): N => x.mul(x);
const sat = (x: N): N => clamp(x, 0, 1);

export interface SkinTone { lum: number; g: number; b: number }

const linear = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const median = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];

export function skinTone(parts: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }[], nose: THREE.Vector3): SkinTone | null {
  const seen: [number, number, number][] = [];
  for (const { geo, mat } of parts) {
    const A = geo.attributes, uv = A.uv as Attr | undefined, P = A.position as Attr, Nn = A.normal as Attr | undefined, S = A.aSurf?.array as Float32Array | undefined;
    if (!uv || !Nn || !S || !mat.map) continue;
    let px: Uint8ClampedArray | null | undefined;
    const c = mat.color ?? new THREE.Color(1, 1, 1), n = P.count, step = Math.max(1, Math.floor(n / 8000));
    for (let i = 0; i < n; i += step) {
      if (S[i * 4] !== SURF.skin || Nn.getZ(i) > -0.3) continue;
      const dx = P.getX(i) - nose.x, dy = P.getY(i) - nose.y, dz = P.getZ(i) - nose.z;
      if (Math.abs(dx) > 0.06 || dy < -0.06 || dy > 0.09 || dz > 0.06) continue;
      if (px === undefined) px = pixels(mat.map);
      if (!px) break;
      const o = at(uv.getX(i), mat.map.flipY ? 1 - uv.getY(i) : uv.getY(i));
      const r = linear(px[o]) * c.r, g = linear(px[o + 1]) * c.g, b = linear(px[o + 2]) * c.b;
      if (r > 0.01 && r > g) seen.push([0.2126 * r + 0.7152 * g + 0.0722 * b, g / r, b / r]);
    }
  }
  if (seen.length < 20) return null;
  seen.sort((p, q) => p[0] - q[0]);
  const band = seen.slice(Math.floor(seen.length * 0.5), Math.floor(seen.length * 0.9));
  return { lum: median(band.map((s) => s[0])), g: median(band.map((s) => s[1])), b: median(band.map((s) => s[2])) };
}

export const toneVector = (t: SkinTone | null | undefined) => (t ? new THREE.Vector4(Math.max(t.lum, 1e-3), Math.max(t.g, 1e-3), Math.max(t.b, 1e-3), 1) : new THREE.Vector4(0.3, 0.5, 0.33, 0));

const blob = (f: N, x: number, y: number, sx: number, sy: number, ax: N = f.x): N => T.exp(sq(ax.sub(x).div(sx)).add(sq(f.y.sub(y).div(sy))).negate());

export function livingSkin(src: N, c: N, tone: N, f: N, eye: N, passes: N): N {
  const a = max(src, 1e-4), l = lum(a), rel = l.div(tone.x);
  const gr = a.g.div(a.r).div(tone.y), br = a.b.div(a.r).div(tone.z);
  const ax = abs(f.x);
  const head = smoothstep(0.1, 0.16, f.z).oneMinus().mul(smoothstep(-0.24, -0.16, f.y)).mul(smoothstep(0.13, 0.17, f.y).oneMinus()).mul(smoothstep(0.09, 0.12, ax).oneMinus());
  const face = smoothstep(0.05, 0.09, f.z).oneMinus().mul(head);
  const own = smoothstep(0.35, 0.6, rel).mul(smoothstep(1.8, 2.4, rel).oneMinus()).mul(tone.w).mul(head);
  const lips = blob(f, 0, -0.027, 0.026, 0.009).mul(face);

  const cool = smoothstep(1.06, 1.35, max(br, gr.mul(0.95))).mul(own).mul(lips.oneMinus());
  const warm = vec3(1, tone.y, tone.z);
  const warmL = warm.div(lum(warm));
  const kept = min(l, tone.x.mul(1.08).add(max(l.sub(tone.x.mul(1.08)), 0).mul(0.4)));
  let fixed: N = mix(a, warmL.mul(kept), cool.mul(0.8));

  const socket = T.exp(sq(eye.x.div(0.022)).add(sq(eye.y.add(0.004).div(0.014))).negate()).mul(face);
  const ruddy = smoothstep(0.92, 0.75, gr).mul(own).mul(lips.oneMinus());
  const fl = lum(fixed);
  const lifted = mix(fl, max(fl, tone.x.mul(0.85)), socket.mul(0.5));
  fixed = mix(fixed, warmL.mul(lifted), max(ruddy.mul(0.35), socket.mul(own).mul(0.55)));

  const cheek = blob(f, 0.04, 0.005, 0.022, 0.02, ax).mul(face);
  const nose = blob(f, 0, 0.004, 0.014, 0.014).mul(face);
  const ear = smoothstep(0.06, 0.075, ax).mul(smoothstep(0.05, 0.08, f.z)).mul(blob(f, 0, 0.02, 1, 0.035)).mul(head);
  const blood = max(max(cheek, nose), ear);
  const brow = blob(f, 0, 0.09, 0.05, 0.025).mul(face);
  const jaw = smoothstep(-0.03, -0.07, f.y).mul(smoothstep(-0.13, -0.09, f.y)).mul(face);
  const neck = smoothstep(-0.08, -0.12, f.y).mul(smoothstep(-0.24, -0.18, f.y)).mul(smoothstep(0.14, 0.2, f.z).oneMinus());
  const light = smoothstep(0.08, 0.35, tone.x);
  const zone = own.mul(lips.oneMinus()).mul(passes.mul(0.5).add(0.5)).mul(light.mul(0.6).add(0.4));
  const tint = vec3(0, -0.12, -0.14).mul(blood).add(vec3(0, 0.03, -0.07).mul(brow)).add(vec3(-0.04, -0.015, 0.02).mul(jaw))
    .add(vec3(0, -0.04, -0.06).mul(neck)).mul(zone);
  const out = fixed.mul(tint.add(1));
  return c.mul(out.div(a));
}

export function sunSkin(alb: N, c: N, lit: N): N {
  const ease = float(1).div(max(lum(alb).mul(lit.g).sub(0.14), 0).mul(1.1).add(1));
  const held = max(mix(vec3(lum(c)), c, float(1).sub(ease).mul(0.7).add(1)), 0);
  return held.mul(mix(vec3(1), vec3(1.02, 0.99, 0.95), float(1).sub(ease).mul(3).min(1))).mul(ease);
}

export function fillForm(up: N, toward: N, ao: N, sunlit: N): N {
  const k = sunlit.oneMinus();
  const lit = mix(up, toward, 0.4);
  const form = mix(up.mul(0.38).add(1.02), lit.mul(0.95).add(1.1), k);
  const deep = mix(float(1), ao.mul(0.35).add(0.65), k);
  const low = sat(lit.negate().mul(1.2).add(0.4)).mul(k);
  return vec3(max(form, 0.4).mul(deep)).mul(mix(vec3(1), vec3(1.07, 0.97, 0.88), low));
}

const hash = (p: N): N => T.fract(T.sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));

function noise(p: N): N {
  const i = T.floor(p), f = T.fract(p), u = f.mul(f).mul(vec2(3).sub(f.mul(2)));
  const h = (x: number, y: number) => hash(i.add(vec2(x, y)));
  return mix(mix(h(0, 0), h(1, 0), u.x), mix(h(0, 1), h(1, 1), u.x), u.y);
}

export function poreZone(f: N, eye: N, onFace: N): N {
  return T.Fn(() => {
    const out = float(0.7).toVar();
    T.If(onFace.greaterThan(0.01), () => {
      const ax = abs(f.x);
      const nose = blob(f, 0, 0.008, 0.016, 0.022);
      const cheek = blob(f, 0.032, 0.004, 0.02, 0.018, ax);
      const under = T.exp(sq(eye.x.div(0.02)).add(sq(eye.y.add(0.01).div(0.01))).negate());
      const patch = noise(f.xy.mul(90)).mul(0.6).add(noise(f.xy.mul(230).add(3.7)).mul(0.4));
      const zone = mix(float(0.35), float(0.8), max(nose, cheek.mul(0.8))).mul(under.mul(-0.5).add(1)).mul(smoothstep(0.25, 0.75, patch).mul(0.7).add(0.55));
      out.assign(mix(float(0.7), zone, onFace));
    });
    return out;
  })();
}

export function nape(f: N): N {
  return smoothstep(0.1, 0.15, f.z).mul(smoothstep(0.26, 0.3, f.z).oneMinus())
    .mul(smoothstep(-0.22, -0.16, f.y)).mul(smoothstep(-0.02, 0.03, f.y).oneMinus()).mul(smoothstep(0.07, 0.1, abs(f.x)).oneMinus());
}

export function napeColour(c: N, src: N, tone: N, f: N, on: N): N {
  const a = max(src, 1e-4), l = lum(a);
  const own = smoothstep(0.3, 0.5, l.div(tone.x)).mul(smoothstep(1.8, 2.4, l.div(tone.x)).oneMinus()).mul(tone.w).mul(on);
  const warm = vec3(1, tone.y, tone.z), hue = warm.div(lum(warm));
  const toned = mix(a, hue.mul(l), 0.9).mul(vec3(0.95, 1.0, 1.08));
  const p = vec2(f.x, f.y);
  const mottle = noise(p.mul(60)).sub(0.5).add(noise(p.mul(170).add(5.1)).sub(0.5).mul(0.6));
  const ax = abs(f.x), cord = T.exp(sq(ax.sub(0.024).div(0.013)).negate()), groove = T.exp(sq(ax.div(0.009)).negate());
  const under = smoothstep(-0.09, -0.04, f.y), low = smoothstep(-0.11, -0.15, f.y);
  const shade = float(1).add(cord.mul(0.06)).sub(groove.mul(0.12)).sub(under.mul(0.14)).sub(low.mul(0.1)).add(mottle.mul(0.2));
  const flush = noise(p.mul(35).add(9.3)).sub(0.5);
  const out = toned.mul(shade).mul(vec3(1, flush.mul(-0.05).add(1), flush.mul(-0.06).add(1)));
  return c.mul(mix(vec3(1), out.div(a), own));
}

export function napeGrain(f: N): N {
  const p = vec2(f.x, f.y);
  const crease = noise(vec2(p.x.mul(90), p.y.mul(450)).add(7.7)).sub(0.5);
  return noise(p.mul(300)).sub(0.5).add(noise(p.mul(700).add(2.2)).sub(0.5).mul(0.6)).add(crease.mul(0.9)).mul(2);
}
