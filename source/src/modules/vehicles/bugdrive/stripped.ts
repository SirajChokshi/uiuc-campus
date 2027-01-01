import * as TSL from 'three/tsl';
import type { Instances } from '../batch.ts';
import { BAND_AT, BAY_MARK, BEAM_AT, RECESS } from '../wreck/debris/bits.ts';
import { SLOT } from '../wreck/state.ts';
import { DEEPEST, WIDEST } from '../wreck/dents/field.ts';
import type { Extra } from '../wreck/table.ts';


type N = any;
const { abs, attribute, cos, float, floor, fract, max, min, mix, positionGeometry: p, saturate, sin, smoothstep, step, vec3 } = TSL as N;

const above = (v: N): N => floor(v.mul(0.5).add(0.01));
export const bandCode = (inp: Instances): N => above(inp.ends.y).add(above(inp.ends.w).mul(256));
export const unband = (v: N): N => max(v.sub(above(v).mul(2)), 0);

export function bandAt(code: N, z: N = p.z) {
  const c = max(code.sub(1), 0), k = floor(c.add(0.5).div(2)), rear = c.sub(k.mul(2));
  const k1 = floor(k.add(0.5).div(32)), k2 = floor(k1.add(0.5).div(16));
  const low = k.sub(k1.mul(32)).mul(0.02);
  return { on: step(0.5, code).mul(float(1).sub(abs(step(0, z).sub(rear)))), low, high: low.add(k1.sub(k2.mul(16)).add(8).mul(0.02)), deep: k2.mul(0.02) };
}

export function sink(b: ReturnType<typeof bandAt>, q: N, hl: N, hw: N): N {
  const fromEnd = hl.sub(abs(q.z));
  const along = saturate(b.deep.sub(fromEnd).div(max(b.deep, 0.1).mul(0.6)));
  const under = smoothstep(0, 0.08, b.high.sub(q.y)).mul(b.on);
  const k = along.mul(under);
  const inward = saturate(abs(q.x).div(hw)).mul(0.07).mul(k);
  return vec3(inward.mul(q.x.sign()).negate(), 0, min(b.deep.mul(0.7), RECESS).mul(k).mul(q.z.sign()).negate());
}

const rig: N = attribute('rig', 'vec4');

export function bared(code: N, hl: N, hw: N, extra?: Extra) {
  if (extra) {
    const more = floor(extra.read(SLOT.debris).x.add(0.5).div(BAND_AT)).toVar();
    code = mix(code, more, step(0.5, more).mul(bandAt(code).on.oneMinus())).toVar();
  }
  const b = bandAt(code), fromEnd = hl.sub(abs(p.z)).toVar();
  const mask = b.on.mul(step(p.y, b.high)).mul(step(fromEnd, b.deep)).mul(step(rig.w, 0.5)).mul(step(BAY_MARK + 0.5, rig.y)).toVar();
  const tall = b.high.sub(b.low), v = p.y.sub(b.low).div(tall).toVar(), u = abs(p.x).div(hw).toVar();

  let crush: N = float(0.3), built: N = float(0);
  if (extra) {
    const beams = floor(extra.read(SLOT.debris).w.add(0.5).div(BEAM_AT)).toVar(), rearBit = floor(beams.add(0.5).div(2));
    built = mix(beams.sub(rearBit.mul(2)), rearBit, step(0, p.z)).toVar();
    const code3 = extra.read(SLOT.dents).toVar();
    let sum: N = float(0);
    ['x', 'y', 'z'].forEach((c, i) => {
      const t = extra.read(SLOT.blows + i).toVar(), k = code3[c], hi = floor(k.div(65536)), rest = k.sub(hi.mul(65536)), mid = floor(rest.div(256));
      const spread = rest.sub(mid.mul(256)).mul(WIDEST / 255), depth = mid.mul(DEEPEST / 255);
      const facing = smoothstep(0.4, 0.8, cos(t.w).mul(p.z.sign()));
      sum = sum.add(depth.mul(facing).mul(smoothstep(spread.mul(0.4), spread.add(0.55), abs(p.x.sub(t.x))).oneMinus()));
    });
    crush = saturate(sum.mul(2.4));
  }
  crush = crush.toVar();
  const wob = sin(p.x.mul(7.3).add(1.3)).mul(0.6).add(sin(p.x.mul(17.1)).mul(0.4)).toVar();

  const mid = mix(0.52, 0.56, step(0, p.z)).add(p.x.div(hw).mul(0.06)).mul(tall).sub(crush.mul(wob.mul(0.015).add(0.04)));
  const half = min(tall.mul(0.19), 0.055).mul(crush.mul(wob.mul(0.5).add(0.5)).mul(0.15).oneMinus());
  const dy = v.mul(tall).sub(mid).div(half).toVar();
  const ends = smoothstep(0.66, 0.72, u.add(wob.mul(0.02))).oneMinus();
  const beam = smoothstep(0.85, 1.05, abs(dy)).oneMinus().mul(ends).mul(smoothstep(b.deep.mul(0.6), b.deep.mul(0.8), fromEnd).oneMinus()).mul(float(1).sub(built)).toVar();
  const lip = smoothstep(0.2, 0.9, dy).sub(smoothstep(0.1, 0.9, dy.negate()));
  const groove = smoothstep(0.1, 0.35, abs(dy)).oneMinus();
  const kink = sin(p.x.mul(23).add(dy.mul(1.5))).mul(crush).mul(0.3);
  const grime = sin(p.x.mul(5.3).add(p.y.mul(31))).mul(sin(p.x.mul(11.7).sub(p.y.mul(19)))).mul(0.5).add(0.5).toVar();
  const steel = vec3(0.17, 0.166, 0.16).mul(lip.mul(0.7).add(1).add(kink)).mul(groove.mul(0.4).oneMinus()).mul(grime.mul(0.4).add(0.75));

  const front = step(p.z, 0), core = smoothstep(0.38, 0.42, u).oneMinus().mul(front);
  const fins = sin(p.y.add(crush.mul(wob).mul(0.02)).mul(190)).mul(0.5).add(0.5);
  const tubes = step(0.8, fract(p.x.mul(9)));
  const rail = smoothstep(0.05, 0.07, abs(u.sub(0.5))).oneMinus().mul(step(0.1, v));
  const line = smoothstep(0.03, 0.06, abs(v.sub(sin(p.x.mul(4)).mul(0.08).add(0.2)))).oneMinus().mul(front).mul(step(u, 0.45));
  const shade = smoothstep(0.55, 1.05, v).oneMinus().mul(0.55).add(0.45).mul(smoothstep(0.7, 1, u).mul(0.4).oneMinus());
  const back = vec3(0.014, 0.014, 0.015).add(fins.mul(0.024).add(tubes.mul(0.012)).mul(core));
  const hollow = mix(mix(back, vec3(0.055, 0.054, 0.052), rail), vec3(0.045), line).mul(shade).mul(grime.mul(0.5).add(0.75));
  const cast = smoothstep(-3.2, -1, dy).mul(step(dy, 0)).mul(ends);
  const cavity = vec3(0.03, 0.029, 0.028).mul(grime.mul(0.6).add(0.7)).mul(smoothstep(0.4, 1, v).oneMinus().mul(0.7).add(0.3))
    .mul(smoothstep(0.55, 0.95, u).mul(0.5).oneMinus()).mul(cast.mul(0.6).oneMinus()).mul(smoothstep(-0.1, 0.25, v).mul(0.4).add(0.6));
  return { mask, color: mix(mix(hollow, steel, beam), cavity, built), rough: mix(0.9, 0.62, beam), metal: mix(0, 0.3, beam), ao: mix(mix(0.4, 0.8, beam), 0.35, built) };
}
