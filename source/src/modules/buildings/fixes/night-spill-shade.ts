import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { glazingHash as hash3, glazingLights, glazingSchedule } from '../../materials/glazing.ts';
import { lampStrength } from '../../materials/glazing-behind.ts';
import type { N } from '../material.ts';
import { RUNS_PER_ROW, RUN_TEXELS, SPILL_TAG, type SpillTable } from './night-spill.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, floor, max, min, abs, clamp, dot, length, mix, select, smoothstep, saturate, textureLoad, ivec2, vec4, fract, step } = T;

function lampOf(room: N, rId: N, seed: N, lit: N, share: N, night: N): N {
  const home = step(0.5, room).toVar();
  const so = fract(vec2(seed.mul(0.1371), seed.mul(0.2913))).mul(97).toVar();
  const b = hash3(so.add(11.3));
  const pair = floor(rId.x.add(rId.y.mul(home)).div(mix(3, 2, home))).toVar();
  const z = hash3(vec2(pair, rId.y).add(so).add(5.1));
  const r1 = hash3(rId.add(so)), r2 = hash3(rId.mul(1.37).add(so.yx).add(23.7));
  const pLit = saturate(lit.mul(mix(share.x, share.y, home)).mul(mix(1, 1.1, home)));
  const flatOn = fract(floor(rId.x.add(rId.y).div(2)).mul(0.618).add(rId.y.mul(0.414)).add(b.y).add(z.x.mul(0.15)));
  const roomOn = mix(r1.y, fract(rId.x.mul(0.414).add(rId.y.mul(0.732)).add(b.x).add(r1.y.mul(0.2))), home);
  const draw = select(fract(r1.z.mul(17.3).add(r2.y.mul(3.1))).lessThan(mix(0.6, 0.5, home)), mix(z.x, flatOn, home), roomOn);
  const wake = smoothstep(r1.z.mul(0.3).add(0.05), r1.z.mul(0.3).add(0.3), night);
  const cool = mix(vec3(1, 0.8, 0.6), vec3(0.9, 0.95, 1), saturate(b.z.mul(1.2).add(r2.x.sub(0.5).mul(0.5))));
  const led = fract(r2.y.mul(13.7).add(r1.y.mul(5.1))).toVar();
  const neon = select(led.lessThan(0.015), vec3(0.75, 0.55, 1), select(led.lessThan(0.03), vec3(0.55, 0.72, 1), vec3(1, 0.55, 0.55)));
  const homeC = select(led.lessThan(0.04), neon, select(z.z.greaterThan(0.8), vec3(0.86, 0.93, 1), mix(vec3(1, 0.68, 0.42), vec3(1, 0.86, 0.7), mix(z.z, r2.x, 0.5).mul(1.2).min(1))));
  const lowLamp = step(r2.z, mix(0.12, 0.25, home)).toVar();
  const steady = mix(0.7, 1.2, fract(r1.x.mul(7.31)));
  const strength = lampStrength({ id: rId, b, r2, steady, lowLamp }, float(0));
  return select(home.greaterThan(0.5), homeC, cool).mul(step(draw, pLit).mul(wake)).mul(glazingLights.brightness).mul(strength).mul(0.3);
}

const POWER = 4;

export function spillLight(runs: SpillTable | undefined, tex: THREE.Texture, night: N, s: { bay: N; P: N; N: N; col: N; metal: N; emis: N }) {
  if (!runs) return;
  const share = vec4(glazingSchedule).mul(glazingLights.occupancy);
  If(s.bay.lessThan(0.5 - SPILL_TAG).and(night.greaterThan(0.05)), () => {
    const i = int(s.bay.negate().sub(SPILL_TAG).add(0.5)).toVar(), row = i.div(RUNS_PER_ROW).toVar();
    const col = i.sub(row.mul(RUNS_PER_ROW)).mul(RUN_TEXELS).toVar();
    row.addAssign(runs.top);
    const R = (k: number): N => textureLoad(tex, ivec2(col.add(k), row)).toVar();
    const r0 = R(0), r1 = R(1), r2 = R(2), r3 = R(3);
    const out = vec3(r0.w, 0, r1.x).toVar(), run = vec3(r1.x, 0, r0.w.negate()).toVar(), rel = s.P.sub(r0.xyz).toVar();
    const x = dot(rel, run).toVar(), o = max(dot(rel, out), 0).toVar();
    const code = int(r2.z.add(0.5)).toVar(), bits = (at: number, n: number): N => float(code.shiftRight(at).bitAnd((1 << n) - 1)).toVar();
    const room = bits(0, 2), span = bits(2, 4), last = bits(6, 5), first = bits(11, 4);
    const mask = int(r2.w.add(0.5)).toVar();
    const pitch = r1.y, reach = r3.z, sum = vec3(0).toVar();

    const from = (n: N) => {
      If(n.greaterThanEqual(0).and(n.lessThanEqual(last)).and(mask.shiftRight(int(max(n, 0))).bitAnd(1).notEqual(0)), () => {
        const c = vec2(x.sub(n.mul(pitch)), rel.y).toVar();
        const gap = vec3(c.sub(clamp(c, r3.xy.mul(-0.6), r3.xy.mul(0.6))), o).toVar();
        const d = length(gap.mul(vec3(1.2, 1.1, 1))).toVar(), close = saturate(d.div(reach).oneMinus()).toVar();
        If(close.greaterThan(0), () => {
          const id = vec2(r1.z.add(floor(first.add(n).add(0.5).div(span))), r1.w);
          const lamp = lampOf(room, id.toVar(), r2.x, r2.y, share, night);
          const to = run.mul(gap.x).add(vec3(0, gap.y, 0)).add(out.mul(gap.z.add(0.6)));
          const facing = saturate(dot(s.N, to).negate().div(length(to)).mul(0.8).add(0.2));
          const aimed = mix(0.22, facing.mul(0.65).add(0.35), smoothstep(0.02, 0.35, o));
          const edge = select(last.greaterThan(0.5), smoothstep(pitch, pitch.mul(0.5), abs(c.x)), float(1));
          sum.addAssign(lamp.mul(close.mul(close)).mul(aimed).mul(edge));
        });
      });
    };
    const left = floor(x.div(pitch)).toVar();
    from(clamp(left, 0, last).toVar());
    If(last.greaterThan(0.5).and(left.greaterThanEqual(0)).and(left.lessThan(last)), () => from(left.add(1).toVar()));

    const base = min(s.col.mul(s.metal.mul(0.5).oneMinus()).mul(0.8).add(0.09), vec3(0.7));
    s.emis.addAssign(sum.mul(base).mul(POWER));
  });
}
