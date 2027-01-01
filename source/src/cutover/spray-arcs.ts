
import { rng } from '../modules/world/util.ts';
import type { Site } from './spray-data.ts';
import { COMMON } from './spray-wgsl.ts';

export const ARC_STRIDE = 6;
export interface Arcs { id: string; verts: Float32Array<ArrayBuffer>; idx: Uint32Array<ArrayBuffer>; x: number; y: number; z: number; r: number; reach: number }

export function arcsOf(o: Pick<Site, 'id' | 'x' | 'y' | 'z'>): Arcs | null {
  const [kind, ...rest] = o.id.split(':'), n = rest.map(Number);
  const civic = kind === 'civic';
  if ((!civic && kind !== 'arcs') || n.length !== (civic ? 3 : 2) || !n.every(Number.isFinite)) return null;
  const V: number[] = [], I: number[] = [];
  let r = 0;
  const ribbon = (a: number, up: number, far: number, drop: number, seed: number, steps: number, g: number, w0: number, grow: number) => {
    const c = Math.cos(a), s = Math.sin(a), v = Math.sqrt(2 * g * up), end = (v + Math.sqrt(v * v + 2 * g * drop)) / g;
    r = Math.max(r, Math.hypot(far, Math.max(up, drop)));
    for (const k of [0, 1]) {
      const b = V.length / ARC_STRIDE;
      for (let j = 0; j <= steps; j++) {
        const f = j / steps, t = end * f, d = far * f, y = v * t - (g / 2) * t * t, w = w0 + grow * f;
        const dy = (v - g * t) * end, l = Math.hypot(far, dy) || 1;
        const [ox, oy, oz] = k ? [(c * -dy) / l, far / l, (s * -dy) / l] : [-s, 0, c];
        for (const q of [-1, 1]) V.push(o.x + c * d + ox * w * q, o.y + y + oy * w * q, o.z + s * d + oz * w * q, q, t + seed, civic ? 1 : 0);
        if (j) { const e = b + j * 2; I.push(e - 2, e - 1, e, e - 1, e + 1, e); }
      }
    }
  };
  if (civic) {
    const [spread, drop, rise] = n, R = rng(19), w0 = 0.015 + rise * 0.02;
    for (let i = 0; i < 28; i++) {
      const core = i < 8, a = (i / 28) * Math.PI * 14, up = rise * (core ? 0.9 + R() * 0.2 : 0.5 + R() * 0.45), far = spread * (core ? 0.08 + R() * 0.2 : 0.7 + R() * 0.4);
      ribbon(a, up, far, drop, R() * 10, 14, 9.8, w0, w0 * 2.5);
    }
  } else {
    const [drop, spread] = n, R = rng(7), rise = Math.min(0.7, 0.25 + drop * 0.25);
    for (let i = 0; i < 18; i++) {
      const a = ((i + R() * 0.6) / 18) * Math.PI * 2, up = rise * (0.7 + R() * 0.5), far = spread * (0.75 + R() * 0.35);
      ribbon(a, up, far, drop, R() * 10, 12, 2, 0.025, 0.06);
    }
  }
  return { id: o.id, verts: Float32Array.from(V), idx: Uint32Array.from(I), x: o.x, y: o.y, z: o.z, r, reach: civic ? 150 : 120 };
}

export const ARCS =   `${COMMON}
struct I { @location(0) w: vec3f, @location(1) uv: vec3f };
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec3f, @location(1) e: vec3f };
@vertex fn vs(i: I) -> O {
  var o: O; let p = i.w - u.eye.xyz;
  o.pos = u.toClip * vec4f(p, 1.0); o.uv = i.uv;
  // Matched by eye to the old client's lit, faintly blue water, which shows nearly neutral white in daylight.
  let alb = select(vec3f(0.86, 0.85, 0.8), vec3f(0.9, 0.89, 0.84), i.uv.z > 0.5);
  let e = plainLight(p, 0.5 + 0.6 * saturate(u.sun.y));
  o.e = haze(alb * e * u.vapour.w, length(p));
  return o;
}
@fragment fn fs(o: O) -> @location(0) vec4f {
  let x = abs(o.uv.x); var a: f32;
  if (o.uv.z > 0.5) {
    let t = (o.uv.y - u.eye.w * 1.6) * 22.0;
    a = (ss(0.15, 0.9, sin(t) * 0.25 + sin(t * 0.37) * 0.2 + sin(t * 2.1) * 0.12 + 0.5) * 0.35 + 0.12) * (1.0 - ss(0.1, 1.0, x));
  } else {
    let t = (o.uv.y - u.eye.w * 2.2) * 14.0;
    a = (ss(0.1, 0.9, sin(t) * 0.25 + sin(t * 0.43) * 0.2 + sin(t * 2.3) * 0.1 + 0.5) * 0.32 + 0.08) * (1.0 - ss(0.2, 1.0, x));
  }
  a *= u.more.w;
  return vec4f(o.e * a, a);
}
`;
