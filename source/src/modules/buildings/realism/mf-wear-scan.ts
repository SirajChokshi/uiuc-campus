
import * as TSL from 'three/tsl';
import type { MaskSampler, SillIn, TslNode as N, WeatherField, WeatherKind, Weathered, Weathering } from '../../materials/api.ts';

const T: N = TSL;
const { If, float, vec2, vec3, mix, max, min, abs, fract, floor, step, smoothstep, saturate, length, luminance } = T;

const FIRST = 2;
export const CHARACTER = 2048;
export const characterOf = (seed: number) => (1 + (Math.abs(Math.floor(seed * 7.31 + 3)) % 14)) * CHARACTER;
export const hasScanWear = (w: Weathering) => w.texture.image.depth >= FIRST + 2;

const LOOK: Partial<Record<WeatherKind, [number, number, number]>> = {
  brick: [1, 1, 1], stone: [0.45, 0, 1.1], concrete: [0.3, 0.4, 1], stucco: [0.4, 0, 0.8],
  painted: [0.3, 0, 0.75], wood: [0.6, 0, 1], metal: [0.1, 0, 0.6], roof: [0.3, 0, 0.8],
};
export const scanLook = (k: WeatherKind): [number, number, number] => LOOK[k] ?? [0.3, 0, 0.8];

export interface ScanField extends WeatherField { mid: N; big: N; who: N; k1: N; k2: N; k3: N; scale: N }

export interface ScanIn {
  color: N; rough: N; metal: N; a: N; b: N; look: N; age: N; cavity: N; mottle: N;
  up: N; down: N; shed: N; runoff: N; corner: N; edge: N; shade: N; reveal: N; trim: N;
}

export function scanWear(w: Weathering, host?: MaskSampler) {
  const tex = w.texture, n = tex.image.width;
  const mask: MaskSampler = host ?? ((i, uv, dx, dy) => T.texture(tex, uv).depth(T.int(i)).grad(dx, dy));
  const inset = 3 / n;

  const field = (p0: N, dx: N, dy: N, code: N): ScanField => {
    const who = float(code).toVar();
    const known = step(0.5, who);
    const k1 = mix(float(0.5), fract(who.mul(0.618034).add(0.13)), known).toVar();
    const k2 = mix(float(0.5), fract(who.mul(0.754878).add(0.41)), known).toVar();
    const k3 = mix(float(0.3), fract(who.mul(0.569840).add(0.77)), known).toVar();
    const p = vec2(p0).add(vec2(k1, k2).mul(173)).toVar();
    const scale = mix(0.85, 1.25, k2).toVar();
    const c = Math.cos(0.5) / 31, s = Math.sin(0.5) / 31;
    const big = mask(FIRST, vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c))), dx.mul(1 / 31), dy.mul(1 / 31)).toVar();
    const k = vec2(1 / 15, 1 / 18).div(scale).toVar();
    const mid = mask(FIRST, p.mul(k), dx.mul(k), dy.mul(k)).toVar();
    const broad = saturate(big.r.sub(0.5).mul(1.15).add(0.5)).toVar(), pick = saturate(mid.g.sub(0.5).mul(1.15).add(0.5)).toVar();
    const blotch = saturate(mix(mid.b, big.b, 0.3).sub(0.5).mul(1.2).add(0.5)).toVar();
    return {
      p, dx, dy, px: max(length(dx), length(dy)).max(1e-4).toVar(),
      tone: big.r.sub(0.5).mul(1.8).add(mid.r.sub(0.5).mul(1.25)).toVar(),
      hue: big.g.sub(0.5).mul(1.7).add(mid.g.sub(0.5).mul(1.1)).toVar(),
      blotch, streak: mid.a, fleck: saturate(mid.b.sub(mid.r).mul(1.3).add(0.5)).toVar(), broad, pick,
      mid, big, who, k1, k2, k3, scale,
    };
  };

  const hang = (f: ScanField, u: N, t: N, su: N | number, sv: N): N => {
    const k = vec2(su, min(sv, 2)).toVar();
    return mask(FIRST + 1, vec2(u, saturate(t).oneMinus().mul(1 - 2 * inset).add(inset)), f.dx.mul(k), f.dy.mul(k));
  };

  const drip = (f: ScanField, below: N, reach: N, salt = 0): N => {
    const out = float(0).toVar();
    If(below.lessThan(reach).and(below.greaterThan(-0.05)), () => {
      const L = max(reach, 0.1).toVar(), t = below.div(L).toVar(), su = float(1 / 9).div(f.scale).toVar();
      out.assign(hang(f, f.p.x.mul(su).add(salt), t, su, float(1).div(L)).r.mul(smoothstep(1, 0.85, t)).mul(smoothstep(-0.05, 0.04, below)));
    });
    return out;
  };

  const sill = (f: ScanField, s: SillIn): N => {
    const r = s.random, r2: N = s.random2 ?? fract(r.mul(13.17)), cont: N = s.continuous ?? float(0);
    const L = max(s.reach.mul(mix(0.75, 1, r)), 0.1).toVar(), t = s.below.div(L).toVar();
    const wide = s.half.mul(1.18).toVar(), x = s.x.div(wide).toVar();
    const flip = mix(float(1), float(-1), step(0.5, fract(r2.mul(5.3))));
    const cell = floor(fract(r.mul(7.13).add(f.k1)).mul(3.999));
    const inCell = cell.add(0.5).add(x.mul(flip).clamp(-0.97, 0.97).mul(0.5)).mul(0.25);
    const u = mix(inCell, f.p.x.mul(1 / 7), cont);
    const su = mix(float(0.125).div(wide), float(1 / 7), cont);
    const m = hang(f, u, t, su, float(1).div(L)).toVar();
    const each = mix(0.75, 1.25, smoothstep(0.1, 0.9, r2));
    const one = m.g.mul(step(abs(x), 1)).mul(each);
    return mix(one, m.r.mul(1.0), cont).mul(step(0, s.below)).mul(smoothstep(1, 0.85, t));
  };

  const facade = (f: ScanField, s: ScanIn): Weathered => {
    const col = vec3(s.color).toVar(), rough = float(s.rough).toVar(), metal = float(s.metal).toVar();
    const A = s.a, B = s.b, age = saturate(s.age).toVar();
    const warm = s.look.x, pale = s.look.y, share = s.look.z;
    const keep = mix(0.8, 1.2, f.k1).mul(age.mul(0.9).add(0.45)).toVar();

    const vertical = mix(0.25, 0.6, f.k3);
    const v = f.big.r.sub(0.5).mul(1.15).add(f.mid.r.sub(0.5).mul(0.85)).add(f.mid.a.sub(0.5).mul(vertical)).sub(f.mid.b.sub(0.5).mul(0.25)).toVar();
    const amp = min(A.x, 1.1).mul(share).mul(mix(0.85, 1.1, f.k2)).mul(age.mul(0.3).add(0.8)).mul(mix(1, 0.7, s.trim)).mul(0.34).toVar();
    const g0 = v.mul(amp).mul(s.mottle.sub(1).mul(0.8).add(1).clamp(0.75, 1.25)).toVar();
    const g = min(g0, 0).add(max(g0, 0).mul(0.8)).clamp(-0.22, 0.18).add(amp.mul(0.02)).toVar();
    const h = f.big.g.sub(0.5).add(f.mid.g.sub(0.5).mul(0.6)).mul(A.y).mul(0.16).sub(g.mul(warm).mul(0.3)).toVar();
    col.mulAssign(vec3(h.mul(0.75).add(1), h.mul(-0.12).add(1), h.mul(-1).add(1)).mul(g.add(1)));
    const l0 = luminance(col);
    col.assign(max(mix(vec3(l0), col, max(g, 0).mul(warm).mul(1.2).add(1)), vec3(0)));
    rough.addAssign(f.mid.b.sub(0.5).mul(0.12).mul(min(A.z, 1)));

    const holds = s.cavity.mul(0.35).add(0.95).mul(float(1).sub(s.mottle.sub(1).mul(0.5)).clamp(0.8, 1.2)).toVar();
    const dirt = smoothstep(0.48, 0.9, f.mid.a.mul(0.6).add(f.big.b.mul(0.4)).add(f.mid.b.sub(0.5).mul(0.3))).mul(A.z).mul(keep).mul(mix(0.18, 0.1, warm)).toVar();

    const reach = mix(1.8, 3.8, saturate(f.big.g.mul(2).sub(0.5))).mul(age.mul(0.5).add(0.7));
    const wet = max(s.runoff, drip(f, s.down, reach).mul(s.shed).mul(0.8)).mul(min(A.w, 1.3)).mul(keep).toVar();
    dirt.addAssign(smoothstep(1.4, 0, s.down.add(f.mid.b.sub(0.5).mul(1.2))).mul(step(-0.05, s.down)).mul(smoothstep(0.5, 0, s.shed)).mul(A.z).mul(keep).mul(0.15));
    dirt.addAssign(smoothstep(2.2, 0, s.corner.add(f.mid.r.sub(0.5).mul(1.5))).mul(f.mid.a.add(0.4)).mul(A.z).mul(keep).mul(0.2));
    dirt.addAssign(s.reveal.mul(0.05).mul(A.z));

    const chalk = pale.mul(smoothstep(0.72, 0.8, f.k3)).toVar();
    dirt.assign(max(dirt, wet.mul(0.62).mul(chalk.oneMinus())));

    const moss = float(0).toVar();
    If(s.up.lessThan(1.8), () => {
      const tall = mix(0.7, 1.5, saturate(f.big.r.mul(2).sub(0.5))).mul(age.mul(0.3).add(0.8)).toVar();
      const t = max(s.up, 0).div(tall).toVar();
      const d = hang(f, f.p.x.mul(1 / 6.5), t, 1 / 6.5, float(1).div(tall)).b.mul(smoothstep(1, 0.85, t)).mul(min(B.x, 1.1)).mul(keep).toVar();
      dirt.assign(max(dirt, d.mul(0.45)));
      moss.assign(d.mul(s.shade).mul(0.35));
    });

    const worn = float(0).toVar();
    If(s.edge.lessThan(0.12), () => {
      const e = mask(FIRST + 1, f.p.mul(1 / 2.3), f.dx.mul(1 / 2.3), f.dy.mul(1 / 2.3)).a;
      const width = max(e.sub(0.42), 0).mul(0.22).mul(age.mul(0.6).add(0.5));
      worn.assign(smoothstep(width.add(f.px), width.mul(0.3), s.edge).mul(step(0.002, width)).mul(smoothstep(0.08, 0.015, f.px)).mul(min(B.w, 1)));
    });

    const D = saturate(dirt.mul(holds)).toVar();
    const soot = mix(vec3(0.97, 1, 1.06), vec3(1.08, 0.98, 0.94), warm);
    col.mulAssign(mix(vec3(1), soot.mul(0.25), D).mul(A.z.mul(keep).mul(mix(-0.01, 0.005, warm)).add(1)));
    col.assign(mix(col, col.mul(vec3(0.8, 0.9, 0.7)), saturate(moss)));
    rough.addAssign(D.mul(0.15));
    metal.mulAssign(D.mul(0.6).oneMinus());

    const l = luminance(col).toVar();
    const bloom = saturate(wet.mul(chalk).mul(0.25).add(worn.mul(0.3))).toVar();
    col.assign(mix(col, mix(col, vec3(l), 0.5).mul(1.45).add(0.02), bloom));
    return { color: col.clamp(vec3(0), vec3(1)), rough: rough.clamp(0.04, 1), metal, ao: float(1), dirt: D };
  };
  return { field, drip, sill, facade };
}
export type ScanWear = ReturnType<typeof scanWear>;
