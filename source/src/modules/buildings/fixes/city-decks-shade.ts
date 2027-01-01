import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { DECK, DECK_LOW, DECK_PIER } from './city-decks.ts';

const { If, int, mix, vec2, vec3, float, abs, max, min, fract, floor, step, select, smoothstep, saturate, luminance, dot, reflect, exp }: N = TSL;

interface DeckCell {
    s0: N; s1: N; s3: N; s5: N;
  uv: N; id: N; q: N; c: N; hw: N; cont: N; px: N; slope: N; recess: N; V: N; Ng: N;
  amb: N; key: N; on: N;
}

export const deckRow = (s3: N): N => s3.w.lessThan(-0.5);

export const deckGap = (s3: N): N => max(floor(floor(s3.w.negate().add(0.5)).div(DECK_PIER)), 0).div(100);

function bars(x: N, pitch: number, share: number, px: N): N {
  const d = abs(fract(x.div(pitch)).sub(0.5)).sub(share / 2).mul(pitch);
  return mix(saturate(float(0.5).sub(d.div(px.mul(1.5)))), share, smoothstep(pitch * 0.2, pitch * 0.6, px));
}

export function deckShade(when: N, k: DeckCell) {
  const { s0, s1, s3, s5, uv, id, q, c, hw, cont, px, slope, recess, V, Ng, amb, key, on } = k;
  const fh = s0.x, wh = s0.z, tint = s5.rgb;
  const col = vec3(0).toVar(), emis = vec3(0).toVar(), rough = float(0.9).toVar(), metal = float(0).toVar(), ao = float(1).toVar();
  const farCol = vec3(0.04).toVar(), farEmis = vec3(0.95, 0.9, 0.85).mul(on).mul(0.28).toVar(), farRough = float(0.9).toVar(), farMetal = float(0).toVar();

  If(when, () => {
    const all = floor(s3.w.negate().add(0.5)).toVar(), code = all.sub(floor(all.div(DECK_PIER)).mul(DECK_PIER)).toVar(), low = floor(code.div(DECK_LOW)).toVar(), high = code.sub(low.mul(DECK_LOW));
    const fill = int(select(low.greaterThan(0.5).and(id.y.lessThan(0.5)), low, high).add(0.5)).toVar();
    const is = (f: number): N => fill.equal(int(f));
    const g = c.add(slope.mul(recess)).toVar();
    const sky = vec3(luminance(amb)).toVar(), lamp = vec3(0.95, 0.85, 0.7).mul(0.8);

    If(fill.lessThanEqual(int(DECK.grille)), () => {
      const n = max(floor(fh.div(3.2).add(0.3)), 1).toVar(), lv = fh.div(n).toVar();
      const ry0 = q.y.add(slope.y.mul(recess)).toVar(), ry = fract(ry0.div(lv)).mul(lv).toVar(), level = floor(ry0.div(lv)).add(id.y.mul(3)).toVar();
      const safe = (v: N): N => float(select(abs(v).lessThan(1e-3), float(1e-3), v));
      const sx = safe(slope.x).toVar(), sy = safe(slope.y).toVar();
      const DEEP = 26, PITCH = 8.4, roof = lv.sub(0.25).toVar(), x0 = uv.x.add(slope.x.mul(recess)).toVar();
      const X = (d: N | number): N => x0.add(sx.mul(d)), Y = (d: N | number): N => ry.add(sy.mul(d));
      const off = (v: N, k: number): N => fract(v.div(k).add(0.5)).sub(0.5).mul(k);
      const t = min(max(select(sy.greaterThan(0), roof.max(ry).sub(ry), ry.negate()).div(sy), 0), DEEP).toVar();
      const rc = vec3(0.3, 0.295, 0.285).toVar(), face = float(1).toVar(), glow = float(0).toVar(), sky2 = float(0).toVar();
      const hx = X(t).toVar(), hy = Y(t).toVar(), aa = px.mul(t.mul(0.15).add(1)).max(0.005).toVar();
      If(t.lessThan(DEEP), () => {
        If(sy.greaterThan(0), () => {
          rc.mulAssign(mix(0.9, 0.55, bars(hx, 1.8, 0.16, aa))); face.assign(0.75);
        }).Else(() => {
          rc.mulAssign(0.8).addAssign(bars(hx, 2.8, 0.045, aa).mul(step(t, 5.2).max(step(12.5, t).mul(step(t, 17.5)))).mul(0.3));
          face.assign(1.05);
        });
      }).Else(() => {
        const gapOut = step(1.2, hy).mul(step(hy, lv.sub(0.7))).mul(step(0.6, abs(off(hx, PITCH))));
        rc.assign(mix(vec3(0.2), vec3(0.3, 0.32, 0.35), gapOut)); sky2.assign(gapOut); face.assign(0.8);
      });
      const drop = min(0.5, max(0.3, roof.sub(2.2))).toVar(), under = roof.sub(drop).toVar();
      for (const z of [5.5, 12, 18.5]) {
        If(t.greaterThan(z), () => {
          If(Y(z).greaterThan(under), () => { t.assign(z); rc.assign(vec3(0.26)); face.assign(1); sky2.assign(0); }).Else(() => {
            If(Y(z + 0.5).greaterThan(under), () => { t.assign(under.sub(ry).div(sy)); rc.assign(vec3(0.26)); face.assign(0.5); sky2.assign(0); });
            const cx = floor(X(z + 0.3).div(PITCH).add(0.5)).mul(PITCH).toVar();
            const a = cx.sub(0.3).sub(x0).div(sx), b = cx.add(0.3).sub(x0).div(sx);
            const enter = max(min(a, b), z).toVar();
            If(enter.lessThan(min(max(a, b), z + 0.6)).and(enter.lessThan(t)), () => {
              t.assign(enter); sky2.assign(0);
              rc.assign(mix(vec3(0.34, 0.33, 0.315), vec3(0.42, 0.3, 0.08), step(Y(enter), 1.0)));
              face.assign(mix(1.2, 0.65, step(z + 0.001, enter)));
            });
          });
        });
      }
      for (const z of [2.8, 8.8, 15.2]) {
        const lx = abs(off(X(z).sub(PITCH / 2), PITCH));
        If(t.greaterThan(z).and(lx.lessThan(0.7)).and(abs(Y(z).sub(under).add(0.05)).lessThan(max(0.05, px.mul(0.5)))), () => { t.assign(z); glow.assign(1); });
      }
      const day = luminance(amb).add(luminance(key).mul(0.04)).toVar();
      const reach = exp(t.mul(-0.16)).toVar();
      const sun = vec3(0.92, 0.96, 1.0).mul(day).mul(reach.mul(0.6).add(0.06).add(sky2.mul(0.5)));
      const dx = off(X(t).sub(PITCH / 2), PITCH).toVar(), dz = off(t.sub(2.8), 6.2).toVar();
      const vary = fract(floor(X(t).div(PITCH)).mul(0.618).add(level.mul(0.27)).mul(5.31)).mul(0.5).add(0.7);
      const pool = float(1).div(dx.mul(dx).add(dz.mul(dz)).mul(0.22).add(1)).mul(vary).toVar();
      const lit = vec3(1.0, 0.95, 0.88).mul(pool.mul(0.9).add(0.08)).mul(mix(1, 0.6, saturate(t.div(DEEP))));
      col.assign(rc.mul(0.06));
      emis.assign(mix(rc.mul(face).mul(sun.mul(on.mul(0.95).oneMinus()).add(lit.mul(mix(day.mul(0.12), 1, on)))), vec3(1.0, 0.95, 0.88).mul(mix(day.mul(1.6).max(0.6), 2.4, on)), glow));
      ao.assign(0.3); farEmis.mulAssign(0.4);
      If(is(DECK.grille), () => {
        const posts = max(floor(hw.mul(2).div(1.1).add(0.5)), 1), span = hw.mul(2).div(posts);
        const pd = abs(fract(g.x.add(hw).div(span).add(0.5)).sub(0.5)).mul(span).sub(0.03);
        const post = saturate(float(0.5).sub(pd.div(px.mul(1.5))));
        const rim = saturate(float(0.5).sub(min(wh.mul(0.5).sub(abs(g.y)), select(cont.greaterThan(0.5), float(10), hw.sub(abs(g.x)))).sub(0.05).div(px.mul(1.5))));
        const b = max(max(bars(g.y, 0.16, 0.3, px), post), rim).toVar(), bc = min(s3.rgb, vec3(0.6));
        col.assign(mix(col, bc, b)); emis.mulAssign(b.oneMinus().mul(mix(1, 0.55, on))); ao.assign(mix(0.3, 0.8, b)); rough.assign(mix(0.9, 0.6, b));
        farCol.assign(mix(vec3(0.04), bc, 0.35)); farEmis.mulAssign(0.4);
      });
    }).ElseIf(is(DECK.screen), () => {
      const weave = bars(g.y, 0.08, 0.5, px), joint = bars(g.x.add(hw), 1.5, 0.03, px);
      col.assign(tint.mul(mix(0.82, 1.08, weave)).mul(joint.mul(0.35).oneMinus()));
      const glow = smoothstep(wh.mul(-0.5), wh.mul(0.5), g.y).mul(0.5).add(0.5);
      emis.assign(lamp.mul(on).mul(glow).mul(0.07));
      rough.assign(0.7); metal.assign(0.2); ao.assign(0.85);
      farCol.assign(tint.mul(0.95)); farEmis.assign(lamp.mul(on).mul(0.05)); farRough.assign(0.7); farMetal.assign(0.2);
    }).ElseIf(is(DECK.spandrel), () => {
      const size = vec2(hw.mul(2).div(max(s1.z, 1)), wh.div(max(s1.w, 1))).toVar();
      const at = vec2(select(cont.greaterThan(0.5), uv.x, g.x.add(hw)), g.y.add(wh.mul(0.5))).div(size).toVar(), cell = floor(at);
      const vary = fract(cell.x.mul(0.618).add(cell.y.mul(0.382)).mul(7.13)).toVar();
      const edge = min(fract(at), fract(at).oneMinus()).mul(size);
      const bar = saturate(float(0.5).sub(min(edge.x, edge.y).sub(0.035).div(px.mul(1.5)))).mul(smoothstep(0.3, 0.8, px.div(min(size.x, size.y))).oneMinus()).toVar();
      const R = reflect(V, Ng), fres = float(1).sub(saturate(dot(V.negate(), Ng))).toVar();
      const sheen = sky.mul(mix(0.25, 0.9, smoothstep(-0.2, 0.5, R.y))).mul(fres.mul(fres).mul(0.5).add(0.25)).mul(mix(1, 0.4, on));
      const pane = tint.mul(vary.mul(0.25).add(0.85));
      col.assign(mix(pane, min(s3.rgb, vec3(0.6)), bar));
      emis.assign(tint.mul(1.6).add(0.15).mul(sheen).mul(vary.mul(0.3).add(0.85)).mul(bar.oneMinus()));
      rough.assign(mix(0.15, 0.5, bar)); metal.assign(mix(0.4, 0.2, bar));
      farCol.assign(tint); farEmis.assign(tint.mul(1.6).add(0.15).mul(sky).mul(mix(0.2, 0.08, on))); farRough.assign(0.2); farMetal.assign(0.4);
    }).Else(() => {
      col.assign(tint); ao.assign(0.85);
      farCol.assign(tint); farEmis.assign(vec3(0));
    });
  });
  return { col, emis, rough, metal, ao, farCol, farEmis, farRough, farMetal };
}
