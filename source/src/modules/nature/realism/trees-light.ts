
import * as TSL from 'three/tsl';
import type { N } from '../shading.ts';

const { varying, float, vec3, vec4, mix, max, pow, dot, normalize, smoothstep, saturate, luminance, normalView: n, normalWorld, positionViewDirection: v, diffuseColor, diffuseContribution } = TSL as N;

export const VOLUME = 1;
const deep = (even: number, full: number) => even + (full - even) * VOLUME;

const C = {
  chroma: 0.87, warm: 0.97,
  sun: 0.38, wrap: 0.05, deep: deep(0.6, 0.25), cavity: deep(0.8, 0.28), peak: 1.35,
  through: 0.3, glow: 1.2, soak: 0.15,
  fill: 0.65, inner: deep(0.6, 0.3), outer: 1.15, zenith: 0.4,

  scatter: 1.25, away: deep(1, 0.55), toward: 1.5, hollow: deep(0.7, 0.25), exposed: 1.6, under: 0.3,
  free: 0.45,
  side: 0.17, swrap: 0.5,
};
const NIGHT = { inner: 0.45, outer: 1.2, zenith: 0.3 };
const INV_PI = 1 / Math.PI;
const y0 = 1 + 0.2126 * (C.warm - 1);
const WARM = [C.warm / y0, 1 / y0, 1 / y0];
const CROSSED = [1.05, 1, 0.7];
const LOWER = [1, 0.7, 1];

export interface CrownMass {
  at: N;
  normal: N;
  glow: N;
  open: N;
}
export interface CrownNodes { leaf: N; glow: N; thin: N; mass: CrownMass | null }

export interface CrownAir { toSun: N; air: N; sky: N; leafy: N; sunny: N; fit: N; sat: N }

interface Crown {
  m: CrownNodes; g: CrownAir; w: N; col: N;
  q: N;
}

export const hasCrownAir = (b: N) => !!b.context.crown;

function weights(g: CrownAir, o: N | number, glow: N, out: N): N {
  const pass = saturate(glow.x), rim = saturate(glow.y), open = float(o);
  const side = saturate(dot(out, normalize(g.toSun.mul(vec3(...LOWER)))).mul(0.8).add(0.6));
  const body = mix(float(C.cavity), C.peak, saturate(open.mul(1.2))), near = saturate(pass.mul(1.25));
  const reach = mix(float(C.deep), 1, near).mul(body);
  const through = mix(float(C.soak), 1, pass).mul(open.mul(0.5).add(0.55)).mul(rim.mul(0.8).add(0.6));
  const by = (k: keyof typeof NIGHT) => mix(float(NIGHT[k]), C[k], g.air.y);
  const shape = mix(float(1), mix(by('inner'), by('outer'), open), g.air.z).mul(out.y.mul(by('zenith')).mul(g.air.z).add(1));
  const scatter = g.air.x.mul(C.scatter).mul(mix(float(C.away), C.toward, side)).mul(mix(float(C.hollow), C.exposed, open))
    .mul(saturate(out.y.negate()).mul(C.under).add(1));
  return vec4(reach, through, shape, scatter);
}

function greenOf(c: N): N {
  const g = max(c.g, 0.01).reciprocal();
  return smoothstep(-0.08, 0.1, c.g.sub(c.r).mul(g)).mul(smoothstep(0.05, 0.3, c.g.sub(c.b).mul(g)));
}

export function beginCrown(b: N, m: CrownNodes) {
  const ctx = b.context, g: CrownAir | null | undefined = ctx.crownAir;
  ctx.crown = null;
  if (!g) return;
  const a0: N = vec3(diffuseColor.rgb).toVar(), l0: N = max(luminance(a0), 1e-3), even = a0.mul(vec3(...WARM));
  const M = m.mass, w: N = M ? m.leaf : saturate(float(m.leaf));
  let col: N, q: N;
  if (M) {
    col = mix(a0, max(mix(vec3(l0), even, g.sat), 0).mul(g.fit.w), w).toVar();
    const o = pow(saturate(saturate(M.open).sub(g.fit.x).mul(g.fit.y)), g.fit.z);
    const out = normalize(M.at.add(M.normal.mul(1.0)).add(vec3(0, 1e-3, 0)));
    q = varying(weights(g, o, M.glow, out));
  } else {
    const blue = a0.b.div(max(a0.g, 0.01)), cool = smoothstep(0.35, 0.55, blue).oneMinus();
    const ease = max(l0.mul(1 / 0.11), 1).inverseSqrt();
    const kept = mix(float(1), smoothstep(0.16, 0.24, blue).mul(0.12 * C.chroma).add(0.88 * C.chroma), cool);
    col = mix(a0, mix(a0, max(mix(vec3(l0), even, kept), 0), greenOf(a0)).mul(ease), w).toVar();
    q = weights(g, 0.55, m.glow, normalWorld).toVar();
  }
  diffuseColor.assign(vec4(col, diffuseColor.a));
  diffuseContribution.assign(col);
  ctx.crown = { m, g, w, col, q } satisfies Crown;
}

export function crownSun(b: N, L: N, light: N) {
  const c: Crown = b.context.crown, q = c.q;
  const nl = dot(n, L), e = max(light, 0);
  const face = saturate(nl.mul((1 / (1 + C.wrap))).add((C.wrap / (1 + C.wrap)))).mul(q.x).mul(C.sun);
  const spread = saturate(nl.mul((1 / (1 + C.swrap))).add((C.swrap / (1 + C.swrap)))).mul(q.x).mul(c.g.air.y).mul(c.w).mul(C.side);
  const back = saturate(dot(v, L).negate()), b2 = back.mul(back);
  const t = saturate(nl.mul(-0.6).add(0.4)).mul(C.through).add(b2.mul(b2).mul(C.glow)).mul(q.y).mul(c.m.thin);
  const sum = vec3(...CROSSED).mul(t).add(c.g.sunny.mul(spread)).add(vec3(1.08, 0.97, 1.35).mul(face.mul(c.w))).add(saturate(nl).mul(c.w.oneMinus()));
  b.context.reflectedLight.directDiffuse.addAssign(e.mul(c.col).mul(sum).mul(INV_PI));
}

export function crownSky(b: N) {
  const ctx = b.context, c: Crown = ctx.crown, g = c.g, q = c.q, R = ctx.reflectedLight;
  const irr = max(ctx.irradiance, 0), li = luminance(irr);
  const held = mix(float(1), float(C.fill).div(li.mul(g.sky.x).add(1)), g.air.y);
  const fill = g.sunny.mul(q.w);
  const sum = mix(vec3(li), irr, g.sky.y).mul(g.leafy).mul(held.mul(q.z)).add(fill.mul((1 - C.free)));
  const col = c.col.mul(INV_PI);
  R.indirectDiffuse.addAssign(col.mul(mix(irr.mul(ctx.ambientOcclusion), sum, c.w)));
  R.directDiffuse.addAssign(col.mul(fill).mul(c.w.mul(C.free)));
}
