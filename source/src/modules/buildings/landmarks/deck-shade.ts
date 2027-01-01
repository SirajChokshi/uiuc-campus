
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { DECK_GLOW, DECK_LIT } from './deck-tags.ts';

const { If, float, vec3, mix, max, min, abs, fract, floor, step, select, smoothstep, saturate, luminance, exp }: N = TSL;

const WARM = [1.0, 0.93, 0.82];
const dayOf = (amb: N, key: N): N => luminance(amb).add(luminance(key).mul(0.04));

export function lightDecks(tag: N, baked: N, tint: N, amb: N, key: N, on: N, col: N, emis: N, ao: N, rough: N, metal: N) {
  If(tag.lessThan(DECK_LIT + 0.5).and(tag.greaterThan(DECK_GLOW - 0.5)), () => {
    const day = dayOf(amb, key).toVar();
    If(tag.greaterThan(DECK_LIT - 0.5), () => {
      const sun = vec3(0.92, 0.96, 1.0).mul(day).mul(baked.mul(baked).mul(0.8).add(0.05));
      const lamps = vec3(...WARM).mul(mix(day.mul(0.1), 0.3, on));
      emis.assign(col.mul(sun.mul(on.oneMinus()).add(lamps)));
      col.mulAssign(0.15); ao.mulAssign(0.3);
    }).Else(() => {
      emis.assign(tint.mul(mix(day.mul(3).max(1), 3, on)));
      col.assign(tint.mul(0.3)); ao.assign(1); rough.assign(0.5); metal.assign(0);
    });
  });
}

interface DeckRay { x: N; y: N; slope: N; roof: N; bay: N; px: N; amb: N; key: N; on: N }

export function traceDeck({ x, y, slope, roof, bay, px, amb, key, on }: DeckRay): N {
  const safe = (v: N): N => select(abs(v).lessThan(1e-3), float(1e-3), v);
  const sx = safe(slope.x).toVar(), sy = safe(slope.y).toVar();
  const DEEP = 22, pitch = max(bay, 6).toVar();
  const t = min(max(select(sy.greaterThan(0), max(roof, y).sub(y), y.negate()).div(sy), 0), DEEP).toVar();
  const alb = vec3(0.24, 0.235, 0.225).toVar(), face = float(1).toVar(), glow = float(0).toVar();
  const X = (d: N | number): N => x.add(sx.mul(d)), Y = (d: N | number): N => y.add(sy.mul(d));
  const off = (v: N, k: N | number): N => fract(v.div(k).add(0.5)).sub(0.5).mul(k);
  const line = (v: N, k: N | number, w: number, aa: N): N => mix(saturate(float(w).sub(abs(off(v, k))).div(aa).add(0.5)), float(w * 2).div(k), smoothstep(0.1, 0.4, aa));
  const aa = px.mul(t.mul(0.15).add(1)).max(0.005).toVar();
  const hx = X(t).toVar(), hy = Y(t).toVar();

  If(t.lessThan(DEEP), () => {
    If(sy.greaterThan(0), () => {
      alb.mulAssign(mix(0.95, 0.6, line(hx, 1.8, 0.12, aa))); face.assign(0.8);
    }).Else(() => {
      alb.mulAssign(0.8).addAssign(line(hx, 2.8, 0.06, aa).mul(step(t, 5.2).max(step(12.5, t).mul(step(t, 17.5)))).mul(0.35));
      face.assign(1.1);
    });
  }).Else(() => {
    alb.assign(mix(vec3(0.22, 0.215, 0.205), vec3(0.08, 0.14, 0.26), step(1.0, hy).mul(step(hy, 1.25))));
    face.assign(0.9);
  });

  const drop = min(0.5, max(0.3, roof.sub(2.2))).toVar(), under = roof.sub(drop).toVar();
  for (const z of [5.5, 12, 18]) {
    If(t.greaterThan(z), () => {
      const gx = X(z).toVar(), gy = Y(z).toVar();
      If(gy.greaterThan(under), () => { t.assign(z); alb.assign(vec3(0.2)); face.assign(1); }).Else(() => {
        const zb = z + 0.5, back = Y(zb);
        If(back.greaterThan(under), () => { t.assign(under.sub(y).div(sy)); alb.assign(vec3(0.2)); face.assign(0.55); });
        const cx = floor(X(z + 0.28).div(pitch).add(0.5)).mul(pitch).toVar();
        const t0 = cx.sub(0.28).sub(x).div(sx), t1 = cx.add(0.28).sub(x).div(sx);
        const enter = max(min(t0, t1), z).toVar(), leave = min(max(t0, t1), z + 0.56);
        If(enter.lessThan(leave).and(enter.lessThan(t)), () => {
          const side = step(z + 0.001, enter);
          t.assign(enter);
          alb.assign(mix(vec3(0.3, 0.29, 0.275), vec3(0.45, 0.3, 0.05), step(Y(enter), 1.0)));
          face.assign(mix(1.15, 0.7, side));
        });
      });
    });
  }
  for (const z of [2.8, 8.8, 15]) {
    const ly = under.sub(0.05), lx = X(z);
    const half = pitch.mul(0.5);
    If(t.greaterThan(z).and(abs(off(lx.sub(half), pitch)).lessThan(0.7)).and(abs(Y(z).sub(ly)).lessThan(max(0.05, px.mul(0.5)))), () => { t.assign(z); glow.assign(1); });
  }

  const day = dayOf(amb, key).toVar(), reach = saturate(float(1).sub(t.div(14))).toVar();
  const k = reach.mul(0.6).add(0.35);
  const pool = exp(abs(off(X(t).sub(pitch.mul(0.5)), pitch)).mul(-0.35)).mul(0.6).add(0.7);
  const sun = vec3(0.92, 0.96, 1.0).mul(day).mul(k.mul(k).mul(0.8).add(0.05)).mul(on.oneMinus());
  const lamps = vec3(...WARM).mul(mix(day.mul(0.1), 0.3, on)).mul(pool);
  return mix(alb.mul(face).mul(sun.add(lamps)), vec3(...WARM).mul(mix(day.mul(3).max(1), 3, on)), glow);
}
