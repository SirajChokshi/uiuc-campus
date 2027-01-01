
import * as TSL from 'three/tsl';
import type { Instances } from '../../batch.ts';
import type { Traces } from '../../crumple.ts';
import { readSheet, SHEET } from '../../damage-sheets.ts';
import { laid } from '../../drive-shader/gate.ts';
import { TILTS } from '../../drive-shader/tilt.ts';
import { FINISH_STEP } from '../../finish.ts';
import { L, RIG, SECTION } from '../../mesh.ts';
import type { Extra } from '../table.ts';
import { ALONG, BROAD, CRACKS, DEAD, DEEP, HEAD, HIGH, JOINT, LONG, RIDE, TRAIL, WIDE } from './marks.ts';

type N = any;
const { abs, attribute, cross, dFdx, dFdy, dot, float, floor, fract, If, int, length, Loop, luminance, max, min, mix, normalGeometry, normalize, positionGeometry: p, positionView, property, saturate, sin, smoothstep, step, vec2, vec3, vec4 } = TSL as N;

const rig: N = attribute('rig', 'vec4'), surf: N = attribute('surf', 'vec4');
const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();
const hash = (x: N): N => fract(sin(x.mul(91.345).add(17.13)).mul(4375.8545));
const hash2 = (c: N): N => fract(sin(dot(c, vec2(41.31, 289.17))).mul(4375.8545));
const signed = (v: N) => v.mul(255 / 127.5).sub(128 / 127.5);
const bits = (v: N, at: number, n: number): N => {
  const a = at ? floor(v.add(0.5).div(2 ** at)) : v;
  return at + n >= 24 ? a : a.sub(floor(a.add(0.5).div(2 ** n)).mul(2 ** n));
};
const span = (k: N, n: number, lo: number, hi: number): N => k.mul((hi - lo) / n).add(lo);

function bodywork(): N {
  const code = rig.w.sub(floor(rig.w.add(0.5).div(SECTION)).mul(SECTION));
  return max(step(code, RIG.roll - 0.5), step(abs(code.sub(RIG.door)), 0.5));
}

function header(X: Extra) {
  const h = X.read(HEAD).toVar();
  return {
    h, count: bits(h.x, 0, 3).toVar(), fade: bits(h.x, 3, 5).div(31).toVar(),
    hw: span(bits(h.z, 0, 10), 1023, 0, BROAD).toVar(), hl: span(bits(h.z, 10, 12), 4095, 0, LONG).toVar(),
    joint: span(bits(h.w, 0, 8), 255, -JOINT, JOINT).toVar(),
  };
}
type Header = ReturnType<typeof header>;

function eachMark(X: Extra, H: Header, name: string, each: (a: N, b: N) => void) {
  Loop({ start: int(0), end: int(H.count.add(0.5)), type: 'int', condition: '<', name }, (o: N) => {
    const i = float(o[name]), row = floor(i.add(0.5).mul(0.5)).toVar();
    const t = (X.read as (k: N) => N)(row.add(HEAD + 1)).toVar(), m = mix(t.xy, t.zw, i.sub(row.mul(2))).toVar();
    each(m.x, m.y);
  });
}

function markAt(H: Header, a: N, b: N, q: N) {
  const face = bits(a, 10, 2).toVar(), end = step(face, 1.5).toVar();
  const way = face.sub(floor(face.add(0.5).mul(0.5)).mul(2)).mul(2).sub(1).toVar();
  const at = span(bits(a, 0, 10), 1023, -ALONG, ALONG).toVar();
  const amount = bits(a, 12, 6).div(63).toVar(), wide = span(bits(a, 18, 6), 63, 0, WIDE).toVar();
  const depth = span(bits(b, 18, 6), 63, 0, DEEP).mul(H.fade).toVar();
  const n = vec3(way.mul(end.oneMinus()), 0, way.mul(end)).toVar();
  const u = mix(q.z, q.x, end).sub(at).toVar(), deep = mix(H.hw, H.hl, end).sub(mix(q.x, q.z, end).mul(way)).toVar();
  const own = mix(step(0, q.z.sub(H.joint).mul(at.sub(H.joint))).mul(smoothstep(0.5, 1.1, abs(q.z.sub(H.joint)))), float(1), end).toVar();
  return { at, end, n, amount, wide, depth, u, deep, own, b };
}

const reachOf = (end: N, amount: N) => mix(float(0.9), amount.mul(0.5).add(1.0), end);
const shoulderOf = (amount: N) => amount.mul(0.6).add(0.7);

function push(M: ReturnType<typeof markAt>, q: N): N {
  const over = max(abs(M.u).sub(M.wide.mul(0.6)), 0);
  const s = saturate(float(1).sub(over.div(shoulderOf(M.amount)))).toVar();
  const across = s.mul(s).mul(float(3).sub(s.mul(2)));
  const R = reachOf(M.end, M.amount).toVar();
  const k = saturate(R.sub(M.deep).div(R.sub(0.5))).toVar();
  const up = mix(fall(1.0, M.amount.mul(0.6).add(1.5), q.y), fall(1.1, 2.0, q.y).mul(0.9).add(0.1), M.end);
  const wave = sin(M.u.mul(4.3).add(q.y.mul(5.1)).add(M.at.mul(3))).mul(0.12).add(1);
  return M.n.mul(across.mul(k).mul(up).mul(wave).mul(M.own).mul(M.depth).negate());
}

export function dentBent(inp: Instances, n: N, at: N): { at: N; n: N } {
  const X = inp.extra;
  if (!X) return { at, n };
  const out = vec3(at).toVar(), nrm = vec3(n).toVar();
  If(X.slot.mul(bodywork()).greaterThan(0.5), () => {
    const H = header(X), q = vec3(p).toVar(), E = 0.05;
    const m = vec3(0).toVar(), mx = vec3(0).toVar(), my = vec3(0).toVar(), mz = vec3(0).toVar();
    eachMark(X, H, 'busDent', (a, b) => {
      const M = markAt(H, a, b, q);
      If(M.deep.lessThan(1.6).and(abs(M.u).lessThan(M.wide.add(1.4))), () => {
        m.addAssign(push(M, q));
        if (!TILTS) return;
        const tap = (x: number, y: number, z: number) => {
          const r = q.add(vec3(x * E, y * E, z * E)).toVar();
          return push({ ...M, u: M.u.add(mix(z, x, M.end).mul(E)), deep: M.deep.sub(dot(M.n, vec3(x, y, z)).mul(E)) }, r);
        };
        mx.addAssign(tap(1, 0, 0)); my.addAssign(tap(0, 1, 0)); mz.addAssign(tap(0, 0, 1));
      });
    });
    If(dot(m, m).greaterThan(1e-8), () => {
      if (!TILTS) { out.addAssign(m); return; }
      const J = (o: N, x: number, y: number, z: number) => o.sub(m).div(E).add(vec3(x, y, z)).toVar();
      const A = J(mx, 1, 0, 0), B = J(my, 0, 1, 0), C = J(mz, 0, 0, 1);
      out.addAssign(m);
      nrm.assign(normalize(cross(B, C).mul(nrm.x).add(cross(C, A).mul(nrm.y)).add(cross(A, B).mul(nrm.z))));
    });
  });
  return { at: out, n: nrm };
}

const MARK = property('vec4', 'busMark');
const LEAN = property('vec4', 'busLean');
const RUB = property('vec4', 'busRub');
const LENS = property('vec4', 'busLens');

function noise(c: N): N {
  const i = floor(c).toVar(), f = fract(c), u = f.mul(f).mul(f.mul(-2).add(3)).toVar();
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
}

function lines(u: N, v: N, pitch: number, px: N, fill: N, run: number, thick: number, seed: number) {
  const c = v.div(pitch).toVar(), id = floor(c).add(seed).toVar();
  const r = hash(id).toVar(), r2 = hash(id.add(31.7)).toVar();
  const seg = u.div(r2.mul(run).add(run * 0.5)).add(r.mul(17.3)).toVar(), si = floor(seg).toVar(), sf = fract(seg);
  const k = id.mul(3.3).add(si.mul(7.1)).toVar();
  const on = smoothstep(0.9, 1.15, mix(hash(k), hash(k.add(7.1)), sf.mul(sf).mul(sf.mul(-2).add(3))).mul(0.8).add(r.mul(0.35)).add(fill.mul(0.45))).mul(smoothstep(0.02, 0.25, fill)).toVar();
  const half = r2.mul(r2).mul(thick).add(thick * 0.4).toVar(), aa = max(px.div(pitch), 0.01).toVar(), wide = max(half, aa.mul(0.7)).toVar();
  const line = fall(wide.sub(aa.mul(0.5)), wide.add(aa.mul(0.5)), abs(fract(c).sub(0.5).sub(r.sub(0.5).mul(0.4)))).mul(min(half.div(wide).mul(1.8), 1)).mul(on).mul(r.mul(0.5).add(0.5));
  return mix(line, fill.mul(thick * 0.8), smoothstep(0.35, 0.9, aa));
}

const channel = (): N => { const w = max(surf.w, 0); return w.sub(floor(w.add(0.5).div(FINISH_STEP)).mul(FINISH_STEP)); };

function lens(H: Header, ch: N, px: N) {
  const inset = H.hl.sub(abs(p.z)).toVar();
  If(inset.lessThan(1.0).and(abs(p.x).greaterThan(0.4)).and(ch.lessThan(L.right + 0.5).or(ch.greaterThan(L.drl - 0.5))), () => {
    const rear = step(0, p.z).toVar(), right = step(0, p.x).toVar();
    const hurt = mix(mix(bits(H.h.y, 0, 6), bits(H.h.y, 6, 6), right), mix(bits(H.h.y, 12, 6), bits(H.h.y, 18, 6), right), rear).div(63).toVar();
    const y = span(mix(bits(H.h.w, 8, 8), bits(H.h.w, 16, 8), rear), 255, 0, HIGH);
    If(hurt.greaterThan(CRACKS).and(p.y.lessThan(y.add(0.75))), () => {
      const dead = step(DEAD - 0.01, hurt).toVar(), bad = saturate(hurt.sub(CRACKS).div(DEAD - CRACKS)).toVar();
      const c = vec2(p.x.add(p.z), p.y).mul(16).toVar();
      const g = vec2(c.x.add(c.y.mul(0.6)), c.y.sub(c.x.mul(0.45))).toVar(), id = hash2(floor(g)).toVar(), f = abs(fract(g).sub(0.5));
      const edge = float(0.5).sub(max(f.x, f.y)).toVar(), w = max(px.mul(16), 0.04).toVar(), sharp = fall(0.3, 0.8, px.mul(16)).toVar();
      const crack = mix(bad.mul(0.4).add(0.15), fall(w.mul(0.5), w.mul(1.5).add(0.06), edge).mul(step(fract(id.mul(7.3)), bad.mul(0.7).add(0.4))), sharp);
      const lost = dead.mul(mix(float(0.85), step(id, 0.78), sharp)).toVar();
      LENS.assign(vec4(crack.mul(lost.oneMinus()), lost, id, max(hurt, 0.02)));
    });
  });
}

function fill(X: Extra, detail: boolean) {
  MARK.assign(vec4(0)); LEAN.assign(vec4(0)); RUB.assign(vec4(0)); LENS.assign(vec4(0));
  const gx = dFdx(p).toVar(), gy = dFdy(p).toVar(), vx = dFdx(positionView).toVar(), vy = dFdy(positionView).toVar();
  If(X.slot.mul(bodywork()).greaterThan(0.5), () => {
    const H = header(X), ch = channel().toVar(), px = max(length(gx), length(gy)).toVar();
    If(ch.greaterThan(0.5), () => { lens(H, ch, px); }).Else(() => {
      const foot = vec4(0).toVar(), dish = vec4(0).toVar(), tint = float(0).toVar(), top = float(0).toVar();
      eachMark(X, H, 'busMarkAt', (a, b) => {
        const M = markAt(H, a, b, p);
        const trail = span(bits(b, 12, 6), 63, 0, TRAIL).toVar();
        If(M.deep.lessThan(1.6).and(M.u.greaterThan(M.wide.add(1.4).negate())).and(M.u.lessThan(M.wide.add(trail).add(1.4))), () => {
          const e = M.amount, dy = p.y.sub(RIDE).toVar(), deep = max(M.deep, 0).toVar();
          const R = M.wide.mul(0.7).add(e.mul(0.6)).add(0.4).toVar(), tall = e.mul(0.3).add(0.32).toVar();
          const reach = mix(float(0.5), e.mul(0.8).add(0.7), M.end);
          const fd = length(vec3(M.u.div(R), dy.div(tall), deep.div(reach))).toVar();
          const fold = fall(0.45, 1.15, fd).mul(smoothstep(0.08, 0.5, e)).mul(M.own).toVar();
          const wob = sin(M.u.mul(3.7).add(M.at)).mul(0.12).add(sin(M.u.mul(8.1).sub(dy.mul(5))).mul(0.06));
          const du = M.u.div(R).toVar(), dv = dy.div(tall).toVar(), r = length(vec2(du, dv)).add(wob).toVar();
          const wall = fall(0.2, 0.5, deep).mul(M.own).mul(M.end.oneMinus()).mul(saturate(M.depth.mul(18))).toVar();
          const slope = smoothstep(0.15, 0.65, r).mul(fall(0.7, 1.1, r)).mul(wall).mul(0.6).toVar();
          dish.addAssign(vec4(0, dv.negate(), du.negate(), 0).mul(slope.div(max(length(vec2(du, dv)), 0.1))));
          const shade = fall(0.3, 1.05, r).mul(wall).mul(saturate(dv.mul(1.1).add(0.35)));

          const k = smoothstep(0.02, 0.5, e).mul(0.45).add(0.55).mul(M.own).toVar();
          const rd = length(vec3(M.u.div(M.wide.mul(0.7).add(e.mul(0.4)).add(0.25)), dy.div(e.mul(0.1).add(0.13)), deep.div(0.6))).toVar();
          const t = saturate(M.u.div(max(trail.add(M.wide), 0.1))).toVar();
          const drag = step(0.01, trail).mul(smoothstep(-0.3, 0.1, M.u)).mul(fall(0.55, 1.0, t)).mul(fall(0.2, 0.5, deep))
            .mul(fall(mix(0.1, 0.04, t), mix(0.2, 0.1, t), abs(dy.sub(M.u.mul(0.015))))).mul(k).mul(mix(1, 0.6, t));
          const rub = max(fall(0.4, 1.1, rd).mul(k), drag).toVar();
          const core = fall(0.15, 0.85, rd).mul(smoothstep(0.1, 0.55, e)).mul(M.own);
          foot.assign(max(foot, vec4(fold, rub, core, shade)));
          If(rub.greaterThan(top), () => { top.assign(rub); tint.assign(bits(b, 0, 12)); });
        });
      });
      If(max(max(foot.x, foot.y), foot.w).greaterThan(0.005), () => {
        const n = abs(normalGeometry).toVar(), side = step(0.6, n.x).toVar(), lid = step(0.65, n.y).toVar();
        const lay = (v: N): N => mix(mix(vec2(v.x, v.y), vec2(v.z, v.x), lid), vec2(v.z, v.y), side);
        const c = lay(p).add(vec2(3.1, 0.7)).toVar(), cx = lay(gx).toVar(), cy = lay(gy).toVar();
        const pv = max(length(vec2(cx.y, cy.y)), 0.0005).toVar(), far = smoothstep(0.01, 0.04, min(length(gx), length(gy)).max(px.mul(0.35))).toVar();
        const S = 1 / 1.5, r = signed(readSheet(SHEET.relief, c.mul(S), cx.mul(S), cy.mul(S))).toVar();
        const fold = foot.x.mul(H.fade).toVar(), crest = saturate(r.z.mul(2.5)).mul(fold).toVar();
        const rag = noise(c.mul(vec2(2.2, 7))).sub(0.5).toVar(), mottle = noise(c.mul(vec2(3.5, 30))).sub(0.5).mul(far.oneMinus()).toVar();
        const A1 = vec2(0.45, 0.8), A2 = vec2(-0.6, 0.7), a1 = readSheet(SHEET.abrasion, c.mul(A1), cx.mul(A1), cy.mul(A1));
        const ab = (detail ? max(a1, readSheet(SHEET.abrasion, c.mul(A2).add(vec2(0.37, 0.21)), cx.mul(0.6), cy.mul(0.7))) : a1).toVar();
        const rub = saturate(foot.y.add(rag.mul(0.6).add(mottle.mul(0.3)).mul(smoothstep(0, 0.35, foot.y)))).toVar();
        const core = saturate(foot.z.add(rag.mul(0.6).mul(smoothstep(0, 0.35, foot.z)))).toVar();
        const broken = saturate(mottle.mul(1.3).add(rag.mul(0.5)).add(0.5)).toVar();
        const v = c.y.add(rag.mul(0.04)).toVar();
        const streak = lines(c.x, v, 0.035, pv, rub.mul(1.5), 0.7, 0.18, 11).toVar(), smear = lines(c.x, v.add(0.013), 0.05, pv, rub.mul(1.3), 0.9, 0.2, 47).toVar();
        const hair = smoothstep(0.06, 0.25, ab.y).mul(smoothstep(0.2, 0.6, rub)).toVar();
        const scuff = saturate(smoothstep(0.3, 1, rub).mul(broken).mul(0.4).add(ab.x.mul(rub).mul(0.8)).add(smear.mul(0.6)));
        const gouge = max(max(streak, hair), smoothstep(0.55, 0.85, crest).mul(smoothstep(0.2, 0.6, foot.z)).mul(0.8));
        const K = vec2(3, 4), flake = signed(readSheet(SHEET.tempered, c.mul(K), cx.mul(K), cy.mul(K)).y);
        const lvl = flake.mul(0.6).add(mottle.mul(0.5)).add(core.mul(0.62)).add(crest.mul(0.2)).sub(0.76);
        const chip = mix(max(smoothstep(-0.05, 0.05, lvl), smoothstep(0.15, 0.35, ab.z)), core.mul(0.12), far).mul(smoothstep(0.2, 0.6, core));
        const hollow = saturate(max(saturate(r.z.mul(-2.5)).mul(fold), foot.w.mul(0.55)));
        MARK.assign(saturate(vec4(scuff, gouge, chip, hollow)).mul(H.fade));

        const painted = step(0.5, tint).toVar(), col = vec3(bits(tint, 0, 4), bits(tint, 4, 4), bits(tint, 8, 4)).div(15);
        RUB.assign(vec4(mix(vec3(0.15, 0.143, 0.132), col.mul(col), painted), 1));
        const cover = saturate(smear.mul(1.5).add(streak.mul(0.6)).add(hair.mul(0.7)).add(smoothstep(0.3, 1, core).mul(broken).mul(0.35))).mul(mix(0.5, 0.9, painted)).mul(H.fade);
        if (detail) {
          const lean = mix(vec3(r.x, r.y, 0), vec3(0, r.y, r.x), side).mul(fold.mul(0.7)).add(dish.xyz).toVar();
          const kk = float(1).div(max(length(gx), 1e-6)).toVar(), X1 = gx.mul(kk).toVar(), Y1 = gy.mul(kk).toVar();
          const aa = dot(X1, X1), ab2 = dot(X1, Y1).toVar(), bb = dot(Y1, Y1), ta = dot(lean, X1).toVar(), tb = dot(lean, Y1).toVar();
          const det = max(aa.mul(bb).sub(ab2.mul(ab2)), 1e-4).toVar();
          LEAN.assign(vec4(vx.mul(bb.mul(ta).sub(ab2.mul(tb)).div(det)).add(vy.mul(aa.mul(tb).sub(ab2.mul(ta)).div(det))).mul(kk), cover));
        } else LEAN.assign(vec4(0, 0, 0, cover));
      });
    });
  });
}

interface Finish { color: N; rough: N; metal: N; coat: N; gloss: N; ao: N }

function lay(s: Finish, sheet: N): Finish {
  const scuff = MARK.x, gouge = MARK.y, chip = MARK.z, cover = LEAN.w;
  const dark = fall(0.08, 0.24, luminance(s.color)).toVar(), k = max(sheet, 0.5).toVar();
  let c: N = mix(s.color, mix(s.color.mul(0.45), s.color.add(0.1), dark), scuff.mul(0.55).mul(k));
  c = c.mul(MARK.w.mul(0.5).oneMinus());
  c = mix(c, mix(vec3(0.12, 0.12, 0.12), vec3(0.2, 0.2, 0.21), dark), max(gouge, chip).mul(0.8).mul(k));
  c = mix(c, mix(RUB.xyz, vec3(luminance(RUB.xyz)), 0.25), cover.mul(0.85).mul(k));
  const worn = saturate(max(max(scuff.mul(0.6), max(gouge, chip)), cover)).toVar();

  const dead = step(DEAD - 0.01, LENS.w).toVar(), hurt = step(0.01, LENS.w).toVar();
  const kept = mix(c.mul(mix(float(1), LENS.z.mul(0.5).add(0.5), hurt)), mix(vec3(0.7), vec3(0.05), smoothstep(0.25, 0.6, luminance(s.color))), LENS.x.mul(0.8));
  c = mix(kept, mix(vec3(0.02), vec3(0.2), LENS.z.mul(0.6)), LENS.y);
  return {
    color: c, rough: mix(s.rough, float(0.64), max(worn, hurt.mul(0.8))), metal: s.metal.mul(max(worn.mul(0.6), LENS.y).oneMinus()),
    coat: s.coat.mul(max(worn, hurt.mul(mix(0.5, 1, dead))).oneMinus()), gloss: s.gloss.add(scuff.mul(0.3)), ao: s.ao.mul(MARK.w.mul(0.5).oneMinus()),
  };
}

const alive = mix(float(1).sub(LENS.x.mul(0.6)), float(0), step(DEAD - 0.01, LENS.w));

export function bentMarks(inp: Instances, slot: N, detail: boolean) {
  if (!inp.extra) return null;
  const X = inp.extra.carried(slot);
  const traces: Traces = {
    fill: () => fill(X, detail), bend: LEAN.xyz, hollow: MARK.w, scuff: MARK.x, gouge: MARK.y, chip: MARK.z, fold: MARK.w,
    bare: { mask: float(0), color: vec3(0), rough: float(1), metal: float(0), ao: float(1) },
  };
  const on = max(RUB.w, LENS.w).greaterThan(0), used = { ao: true, coat: detail, gloss: detail };
  return { traces, lay: (s: Finish, sheet: N) => laid('busLaid', on, s, [sheet], lay, used), alive };
}
