import * as THREE from 'three/webgpu';
import { T, Fn, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, dot, sin, cos, uv, uf, type N } from '../../tsl.ts';
import { ClearSky } from './toneclear.ts';
import { CINE, LOCAL } from './cine.ts';
import type { LocalGrid } from './local.ts';
import { GREY } from './model.ts';
import { toneColour } from './tone.ts';

const HALF = { type: THREE.HalfFloatType, depthBuffer: false };
const TO_A = [1.9779984951, -2.428592205, 0.4505937099], TO_B = [0.0259040371, 0.7827717662, -0.808675766];
const FROM_A = [0.3963377774, -0.1055613458, -0.0894841775], FROM_B = [0.2158037573, -0.0638541728, -1.291485548];
const rad = (deg: number) => (deg * Math.PI) / 180;

const limit = (x: N, most: number): N => { const v = float(x).toVar(); return v.mul(T.inverseSqrt(v.mul(v).mul(1 / (most * most)).add(1))); };
const green = (c: N): N => {
  const g = max(c.g, 1e-4).toVar();
  return smoothstep(0.08, 0.3, c.g.sub(c.r.add(c.b).mul(0.5)).div(g)).mul(smoothstep(-0.05, 0.1, c.g.sub(c.r).div(g)));
};
const plain = (c: N): N => {
  const top = max(max(c.r, c.g), max(c.b, 1e-4)).toVar();
  return smoothstep(0.15, 0.4, top.sub(min(min(c.r, c.g), c.b)).div(top)).oneMinus();
};
const level = (c: N): N => clamp(T.log2(max(T.luminance(c), 1e-5)).sub(GREY), LOCAL.limits[0], LOCAL.limits[1]);

export class CineLook {
  readonly amount = uf(0);
  tone: number;
  local?: LocalGrid;
  private map: N;

  constructor(color: N, ev: N, tone = 0) {
    this.tone = tone;
    const [W, H] = LOCAL.grid, at = (x: number, y: number) => vec2(x / W, y / H);
    const clear = ClearSky.of(ev);

    const cells = T.rtt(Fn(() => {
      const st = uv(), sum = vec3(0).toVar(), e = float(ev).sub(GREY).toVar();
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const c = T.safeHalfFloat(color.sample(st.add(at(i / 4 - 0.375, j / 4 - 0.375)))).rgb.toVar();
        sum.addAssign(vec3(clamp(T.log2(max(T.luminance(c), 1e-5)).add(e), LOCAL.limits[0], LOCAL.limits[1]), green(c), plain(c)));
      }
      return vec4(sum.div(16), 1);
    })(), W, H, HALF);

    const taps = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].flatMap((y) => [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((x) => [x, y, Math.exp(-(x * x + y * y) / (2 * LOCAL.fine ** 2))]));
    const total = taps.reduce((s, t) => s + t[2], 0);
    const near = T.rtt(Fn(() => {
      const st = uv(), sum = vec3(0).toVar();
      for (const [x, y, w] of taps) sum.addAssign(cells.sample(st.add(at(x, y))).level(0).rgb.mul(w / total));
      return vec4(sum, 1);
    })(), W, H, HALF);

    this.map = T.rtt(Fn(() => {
      const st = uv(), cell = near.sample(st).level(0).rgb.toVar(), here = cell.x;
      const acc = vec3(here.mul(0.5), 0.5, 0).toVar();
      Loop(LOCAL.taps, ({ i }: N) => {
        const k = float(i).add(0.5).toVar(), turn = k.mul(2.39996).toVar();
        const o = vec2(cos(turn), sin(turn)).mul(T.sqrt(k.div(LOCAL.taps)).mul(LOCAL.reach)).mul(at(1, 1));
        const v = near.sample(st.add(o)).level(0).r.toVar();
        const d = v.sub(here).div(LOCAL.edge).toVar(), q = d.mul(d).add(1).toVar(), w = float(1).div(q.mul(q)).toVar();
        acc.addAssign(vec3(v.mul(w), w, v));
      });
      const same = acc.x.div(acc.y).toVar();
      const d = here.sub(same).toVar(), d2 = d.mul(d).toVar();
      const broad = limit(d.mul(d2).div(d2.add(LOCAL.faint ** 2)).mul(LOCAL.clarity), LOCAL.clarityMost).mul(cell.y.mul(-LOCAL.calmGreen).add(1)).mul(cell.z.mul(-LOCAL.calmGrey).add(1));
      const around = mix(acc.z.div(LOCAL.taps), same, 0.5);
      return clear ? clear.cell(st, broad, around, cell.y) : vec4(broad, around, cell.y, 1);
    })(), W, H, HALF);
  }

  shift(c: N, st: N): N {
    const m = this.map.sample(st).level(0).xyz.toVar();
    const a = mix(m.y, level(c), LOCAL.own).toVar();
    const up = limit(max(a.negate().add(LOCAL.open), 0).mul(LOCAL.share), LOCAL.openMost);
    const down = limit(max(a.sub(LOCAL.hold), 0).mul(LOCAL.holdShare), LOCAL.holdMost);
    const s = m.x.add(up.sub(down).mul(m.z.mul(-LOCAL.spareGreen).add(1)));
    return (this.local ? s.add(this.local.shift(c, st, m.z)) : s).mul(this.amount);
  }

  colour(off: N, grey: N) {
    T.If(this.amount.greaterThan(0), () => {
      const ab = vec2(dot(off, vec3(...TO_A)), dot(off, vec3(...TO_B))).toVar();
      const len = T.sqrt(dot(ab, ab).add(1e-8)).toVar(), dir = ab.div(len).toVar();
      const rel = len.div(max(grey, 0.05)).toVar(), coloured = smoothstep(CINE.coloured[0], CINE.coloured[1], rel).toVar();
      if (this.tone > 0) return toneColour(this.tone, this.amount, off, grey, ab, dir, rel, coloured);
      const band = (b: typeof CINE.brick) => smoothstep(b.from, 1, dot(dir, vec2(Math.cos(rad(b.hue)), Math.sin(rad(b.hue)))));
      const brick = band(CINE.brick).mul(coloured).toVar(), leaf = band(CINE.leaf).mul(coloured).toVar();
      const sky = band(CINE.sky).mul(smoothstep(CINE.skyLight[0], CINE.skyLight[1], grey)).mul(smoothstep(CINE.skyChroma[0], CINE.skyChroma[1], rel)).toVar();
      const sum = (k: 'chroma' | 'turn', f: (v: number) => number): N =>
        brick.mul(f(CINE.brick[k])).add(leaf.mul(f(CINE.leaf[k]))).add(sky.mul(f(CINE.sky[k])));
      const lit = brick.mul(smoothstep(CINE.deepFrom[0], CINE.deepFrom[1], grey)).mul(this.amount).toVar(), keep = lit.mul(-CINE.deep).add(1).toVar();
      const gain = sum('chroma', (v) => v).add(coloured.oneMinus().mul(sky.oneMinus()).mul(CINE.neutral)).mul(this.amount).add(1);
      const turn = sum('turn', rad).mul(this.amount).toVar();
      const out = ab.add(vec2(ab.y.negate(), ab.x).mul(turn)).mul(gain).mul(keep).mul(lit.mul(CINE.deepChroma).add(1)).toVar();
      off.assign(vec3(...FROM_A).mul(out.x).add(vec3(...FROM_B).mul(out.y)));
      grey.mulAssign(keep);
    });
  }
}
