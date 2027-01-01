import { float, vec2, vec3, saturate, smoothstep, dot, type N } from '../../tsl.ts';
import { CINE } from './cine.ts';
import { wallsBrick, wallsOf } from './daywalls.ts';
import { toneCurve, type Grade, type V2, type V3 } from './model.ts';
import { CURVE } from './tuning.ts';

export const DAYTONE = 1;

export const toneStrength = (fx: string | null) => ((fx ?? '').split(',').includes('-daytone') ? 0 : Math.min(1, Math.max(0, DAYTONE)));

interface Band { hue: number; from: number; to: number; chroma: number; turn: number; deep: number }

export const TONE = {
  contrast: -0.18,
  high: -0.022,
  highAt: 3,
  lift: -0.03,
  liftFrom: -0.6,
  from: 0.36,
  span: 0.9,
  brick: { hue: 42, from: 0.8, to: 0.96, chroma: 0.06, turn: 0, deep: 0.21 } as Band,
  leaf: { hue: 128, from: 0.82, to: 0.95, chroma: -0.08, turn: 2, deep: 0.04 } as Band,
  navy: 0.4,
  navyBand: [0.5, 0.9] as V2,
  navyLight: [0.25, 0.5] as V2,
};

const PLAIN = {
  brick: { hue: CINE.brick.hue, from: 0.865, to: 0.985, chroma: CINE.brick.chroma + CINE.deepChroma / 2, turn: CINE.brick.turn, deep: 0.16 } as Band,
  leaf: { hue: CINE.leaf.hue, from: 0.82, to: 0.98, chroma: CINE.leaf.chroma, turn: CINE.leaf.turn, deep: 0 } as Band,
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const rad = (deg: number) => (deg * Math.PI) / 180;
const sat = (x: number) => Math.min(1, Math.max(0, x));

function through(a: number, x: number, y: number): V3 {
  const d = CURVE.shoulder, m = CURVE.grey, q1 = m ** (a * d), r1 = m ** a / CURVE.greyOut;
  const b = (x ** a / y - r1) / (x ** (a * d) - q1);
  return [a, b, r1 - b * q1];
}

export function withTone(g: Grade, strength: number): Grade {
  const t = g.cine * strength;
  if (!(t > 0)) return g;
  const x = CURVE.grey * 2 ** TONE.highAt, a = g.curve[0] + TONE.contrast * t;
  return {
    ...g,
    contrast: g.contrast + TONE.contrast * t,
    curve: through(a, x, toneCurve(g.curve, x) + TONE.high * t),
    lift: Math.max(0, g.lift + TONE.lift * t),
    liftFrom: g.liftFrom + TONE.liftFrom * t,
  };
}

const blend = (a: Band, b: Band, t: number) => Object.fromEntries((Object.keys(b) as (keyof Band)[]).map((k) => [k, mix(a[k], b[k], t)])) as unknown as Band;
export const bandsAt = (strength: number) => ({ brick: blend(PLAIN.brick, TONE.brick, strength), leaf: blend(PLAIN.leaf, TONE.leaf, strength), navy: TONE.navy * strength });

export function toneLight(l: number, b: Band) {
  const u = sat((l - TONE.from) / TONE.span);
  return l * (1 - b.deep * u * (2 - u));
}

const FROM_A = [0.3963377774, -0.1055613458, -0.0894841775], FROM_B = [0.2158037573, -0.0638541728, -1.291485548];
const toward = (dir: N, deg: number): N => dot(dir, vec2(Math.cos(rad(deg)), Math.sin(rad(deg))));
const ramp = (x: N, a: number, b: number): N => saturate(x.mul(1 / (b - a)).add(-a / (b - a)));

export function toneColour(strength: number, amount: N, off: N, grey: N, ab: N, dir: N, rel: N, coloured: N) {
  const { brick: B0, leaf: L, navy } = bandsAt(strength), B = wallsBrick(B0, wallsOf(amount) * strength), S = CINE.sky;
  const brick = ramp(toward(dir, B.hue), B.from, B.to).mul(coloured).toVar(), leaf = ramp(toward(dir, L.hue), L.from, L.to).mul(coloured).toVar();
  const blue = toward(dir, S.hue).toVar();
  const sky = smoothstep(S.from, 1, blue).mul(smoothstep(CINE.skyLight[0], CINE.skyLight[1], grey)).mul(smoothstep(CINE.skyChroma[0], CINE.skyChroma[1], rel)).toVar();
  const sum = (terms: [N, number][]): N => terms.filter(([, k]) => k !== 0).map(([w, k]) => w.mul(k)).reduce((x, y) => x.add(y));

  const u = ramp(grey, TONE.from, TONE.from + TONE.span).toVar();
  const taken = u.mul(float(2).sub(u)).mul(sum([[brick, B.deep], [leaf, L.deep]])).mul(amount).toVar();
  const shade = ramp(blue, TONE.navyBand[0], TONE.navyBand[1]).mul(ramp(grey, TONE.navyLight[1], TONE.navyLight[0]));
  const plain = coloured.oneMinus().mul(sky.oneMinus());
  const gain = sum([[brick, B.chroma], [leaf, L.chroma], [sky, S.chroma], [plain, CINE.neutral], [shade, -navy]]).mul(amount).add(1).sub(taken);
  const turn = sum([[brick, rad(B.turn)], [leaf, rad(L.turn)], [sky, rad(S.turn)]]).mul(amount).toVar();
  const out = ab.add(vec2(ab.y.negate(), ab.x).mul(turn)).mul(gain).toVar();
  off.assign(vec3(...FROM_A).mul(out.x).add(vec3(...FROM_B).mul(out.y)));
  grey.mulAssign(taken.mul(amount).oneMinus());
}
