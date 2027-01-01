import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { CAP, CHANNEL } from './facades.ts';
import { PROUD } from './facades-mesh.ts';

const T: N = TSL;
const { float, vec2, max, min, abs, select, step, smoothstep, If } = T;

export const bakedAo = (): N => T.varying(T.saturate(T.length(T.normalGeometry).mul(2).sub(1)));

export function applyAo(ao: N, col: N, out: N, emis: N) {
  col.mulAssign(T.mix(0.55, 1, ao));
  out.mulAssign(T.mix(0.25, 1, ao));
  emis.mulAssign(T.mix(0.8, 1, ao));
}

export function contact(has: (b: number) => N, TRIM: { sill: number; lintel: number }, d: N, p: N, hw: N, hh: N): N {
  const under = (y: N, x: N, fall: number) => smoothstep(fall, 0, y.sub(p.y)).mul(step(0, y.sub(p.y))).mul(smoothstep(0.08, -0.04, abs(p.x).sub(x)));
  const rim = smoothstep(0.25, 0, d).mul(0.12);
  const sill = select(has(TRIM.sill), under(hh.negate().sub(0.1), hw.add(0.09), 0.3).mul(0.35), 0);
  const head = select(has(TRIM.lintel), under(hh, hw.add(0.13), 0.12).mul(0.3), 0);
  return float(1).sub(max(rim, max(sill, head)));
}

export const casters = (t: { sill: number; lintel: number; surround: number; shutters: number }) => ({ ...t, cap: CAP, channel: CHANNEL });

export const receive = (lit: N) => T.Fn(([shadow]: N[]) => shadow.mul(lit));

export function deepen(lit: N, sun: N, key: N, amb: N, on: N, o: { col: N; ao: N }) {
  const share = T.luminance(key).mul(max(sun.z, 0)).div(T.luminance(key).mul(max(sun.z, 0)).add(T.luminance(amb).mul(3)).add(1e-3));
  const k = lit.oneMinus().mul(share.mul(1.4).min(1)).mul(on.oneMinus());
  o.col.mulAssign(float(1).sub(k.mul(0.3))); o.ao.mulAssign(float(1).sub(k.mul(0.35)));
}

export interface Around {
  has: (b: number) => N;
  flags: Record<'sill' | 'lintel' | 'surround' | 'shutters' | 'cap' | 'channel', number>;
  c: N; gc: N; hw: N; ghw: N; hh: N;
  jamb: N;
  room: N;
  sun: N; cov: (d: N) => N; sdf: (p: N) => N;
  side: N; below: N; above: N; square: N;
}

const box = (p: N, x0: N | number, x1: N | number, y0: N | number, y1: N | number): N => max(max(float(x0).sub(p.x), p.x.sub(x1)), max(float(y0).sub(p.y), p.y.sub(y1)));
const leanOf = (sun: N): N => sun.xy.div(max(sun.z, 0.15)).toVar();

export function trimLight(o: Around): N {
  const { has, flags: F, c, gc, hw, ghw, hh, cov, side, below, above } = o;
  const lean = leanOf(o.sun), out = float(1).toVar();
  const channel = has(F.channel), under = hh.negate().toVar();
  const cast = (p: N, d: N | number, dist: (q: N) => N) => {
    const v = lean.mul(d).toVar(), k = float(0).toVar();
    for (const t of [0.4, 0.7, 1]) k.assign(max(k, cov(dist(p.add(v.mul(t))))));
    out.mulAssign(k.oneMinus());
  };
  If(o.sun.z.greaterThan(0.03), () => {
    const pier = ghw.add(o.room).toVar();
    If(has(F.lintel), () => {
      const lh = min(PROUD.lintelH, above.sub(0.04)).toVar(), x = pier.add(select(channel, 0, min(0.12, side))).toVar();
      If(lh.greaterThan(0.05), () => cast(gc, PROUD.lintel, (q) => box(q, x.negate(), x, hh, hh.add(lh))));
    });
    If(has(F.surround), () => {
      If(o.square, () => {
        const top = hh.add(min(0.11, above.sub(0.01))).toVar(), x = hw.add(o.jamb).toVar();
        const foot = select(has(F.sill), under, under.sub(min(select(channel, 0.1, 0.08), below.sub(0.01)))).toVar();
        cast(c, PROUD.casing, (q) => box(q, x.negate(), x, foot, top));
      }).Else(() => cast(c, PROUD.casing, (q) => o.sdf(q).sub(o.jamb)));
    });
    If(has(F.cap), () => { const x = hw.add(PROUD.capOver).toVar(); cast(c, PROUD.cap, (q) => box(q, x.negate(), x, hh, hh.add(PROUD.capH))); });
    If(has(F.sill), () => {
      const t = min(PROUD.sillH, below.sub(0.01)).toVar(), x = pier.add(select(channel, 0, min(0.09, side))).toVar();
      If(t.greaterThan(0.02), () => cast(gc, PROUD.sill, (q) => box(q, x.negate(), x, under.sub(t), under)));
    });
    If(channel.and(abs(gc.x).greaterThan(pier)), () => { out.assign(1); });
    If(has(F.shutters), () => {
      const a = ghw.add(0.11).toVar(), b = a.add(max(0, min(min(ghw.mul(0.9), 0.5), side.sub(0.15)))).toVar();
      cast(gc, PROUD.shutter, (q) => box(vec2(abs(q.x), q.y), a, b, under, hh));
    });
  });
  return out;
}

export function revealLight(o: Pick<Around, 'has' | 'flags' | 'c' | 'sun' | 'cov' | 'sdf'>, depth: N, flare: N | number): N {
  const { has, flags: F } = o, lean = leanOf(o.sun);
  const lip = select(has(F.lintel), PROUD.lintel, select(has(F.surround), PROUD.casing, select(has(F.cap), PROUD.cap, 0)));
  return float(select(o.sun.z.greaterThan(0.02), o.cov(o.sdf(o.c.add(lean.mul(depth.add(lip)))).sub(flare).sub(0.012)), 1));
}

export function frameLight(o: Pick<Around, 'c' | 'hw' | 'hh' | 'sun' | 'cov'> & { cont: N }, fw: N, cols: N, rows: N): N {
  const q = o.c.add(leanOf(o.sun).mul(PROUD.frame * 0.8)).toVar(), x = o.hw.add(o.cont.mul(100));
  const edge = min(x.sub(abs(q.x)), o.hh.sub(abs(q.y))).sub(fw.mul(1.1));
  const pitch = vec2(o.hw, o.hh).mul(2).div(vec2(cols, rows)), at = q.add(vec2(o.hw, o.hh));
  const bar = abs(T.fract(at.div(pitch).add(0.5)).sub(0.5)).mul(pitch).sub(0.03);
  return float(select(o.sun.z.greaterThan(0.02), o.cov(min(edge, min(bar.x, bar.y)).negate()), 1));
}

export const jambRoom = (side: N, gap: N): N => max(gap, min(0.11, side.sub(0.02).add(gap)));
