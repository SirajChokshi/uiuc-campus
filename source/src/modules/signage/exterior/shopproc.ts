
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { DEPTH_STEP, HEIGHT_STEP, ROOM_CODES } from './shopproc-code.ts';
import { COLS, FINISH, FINISH_AT, GROUP, GROUP_AT, roomTable } from './shopproc-table.ts';

type N = any;
const T: N = TSL;
const { float, int, vec2, vec3, vec4, mix, max, min, abs, fract, floor, step, smoothstep, select, saturate, exp, sin, If, Loop } = T;

const LEVEL = { dayLamp: 0.1, nightLamp: 0.5, sky: 0.28, dayGlow: 0.3, nightGlow: 0.75, dayKnee: 0.36, nightKnee: 0.9 };
const THROUGH = [0.86, 0.9, 0.89];
const FAR = [0.05, 0.1];

let table: THREE.DataTexture | null = null;
export function roomTexture() {
  if (table) return table;
  const d = roomTable();
  table = new THREE.DataTexture(d, COLS, d.length / (COLS * 4), THREE.RGBAFormat, THREE.FloatType);
  table.name = 'signage.rooms';
  table.magFilter = table.minFilter = THREE.NearestFilter; table.generateMipmaps = false; table.needsUpdate = true;
  return table;
}

const hash = (n: N): N => T.hash(n.add(4096));
const hash2 = (a: N, b: N): N => T.hash(a.add(2048).add(b.add(512).mul(4099)));
const band = (x: N, a: N, b: N, w: N): N => saturate(min(x.sub(a), T.float(b).sub(x)).div(w).add(0.5));
const sharp = (size: N, w: N): N => saturate(T.float(size).div(w).sub(1.5).mul(0.4));
const cover1 = (o: N, r: N, fw: N): N => saturate(min(o.add(fw.mul(0.5)), r).sub(max(o.sub(fw.mul(0.5)), T.float(r).negate())).div(fw));

export interface GlassIn {
  p: N; width: N;
  slope: N; ahead: N;
  foot: N;
  code: N; night: N; sky: N; on: N; tint: N;
  plain: N;
}

const whole = (n: N): N => floor(n.add(0.5));
export function roomVarying(code: N, lit: N, shop: N): N {
  const c = whole(code.negate()).sub(1).max(0), rest = floor(c.add(0.5).div(ROOM_CODES)), deep = floor(rest.add(0.5).div(256));
  const has = code.lessThan(-0.5).and(lit.greaterThan(0.001));
  const row = c.sub(rest.mul(ROOM_CODES)).toVar(), seed = floor(T.hash(shop.add(71)).mul(250)).add(1).toVar();
  const nominal = T.textureLoad(roomTexture(), T.ivec2(int(0), int(row.add(0.5)))).x;
  const D = min(nominal.mul(fract(seed.mul(0.377)).mul(0.3).add(0.85)), deep.mul(DEPTH_STEP).max(1.5));
  const H = rest.sub(deep.mul(256)).mul(HEIGHT_STEP).max(2.2);
  return T.varying(vec4(select(has, row, float(-1)), H, D, select(fract(seed.mul(0.618)).greaterThan(0.5), seed.negate(), seed))).setInterpolation('flat');
}

export function shopRoom(g: GlassIn, small = false): N {
  const tex = roomTexture();
  const out = vec3(g.plain).toVar('roomOut');
  const code = g.code;
  If(code.x.greaterThan(-0.5), () => {
    const rowI = int(code.x.add(0.5)).toVar();
    const at = (k: N): N => T.textureLoad(tex, T.ivec2(int(k), rowI)).toVar();
    const R0 = at(0), R3 = at(3), R4 = at(4);
    const H = code.y, D = code.z, unit = H.mul(0.5).toVar();
    const sgn = T.sign(code.w).toVar(), seed = abs(code.w).toVar();
    const x0 = g.p.x.mul(1 / 0.9).mul(unit).toVar(), lo = min(x0.sub(0.05), 0).toVar();
    const W = max(g.width.mul(1 / 0.9).mul(unit), x0.add(0.05)).sub(lo).toVar();
    const ox = select(sgn.lessThan(0), W.sub(x0.sub(lo)), x0.sub(lo)).toVar(), oy = g.p.y.mul(unit).clamp(0.01, H.sub(0.01)).toVar();
    const sx = g.slope.x.mul(sgn).div(g.slope.x.mul(g.slope.x).mul(0.04).add(1).sqrt()).toVar();
    const dx = select(sx.lessThan(0), min(sx, -1e-3), max(sx, 1e-3)).toVar();
    const dy = select(g.slope.y.lessThan(0), min(g.slope.y, -1e-3), max(g.slope.y, 1e-3)).toVar();
    const ix = float(1).div(dx).toVar(), iy = float(1).div(dy).toVar();

    const tx = select(dx.greaterThan(0), W.sub(ox), ox.negate()).mul(ix).toVar();
    const ty = select(dy.greaterThan(0), H.sub(oy), oy.negate()).mul(iy).toVar();
    const t = min(min(tx, ty), D).toVar();
    const face = select(t.greaterThanEqual(D), float(0), select(tx.lessThan(ty), float(1), float(2))).toVar();
    const far = small ? 0.6 : 1, detail = smoothstep(FAR[1] * far, FAR[0] * far, g.foot).toVar();
    const lampC = mix(R3.rgb, R3.rgb.mul(g.tint), 0.5).toVar(), grid = R4.xy.toVar();
    const lampL = mix(LEVEL.dayLamp, LEVEL.nightLamp, g.night).mul(R0.y).mul(g.on).toVar();
    const glowL = mix(LEVEL.dayGlow, LEVEL.nightGlow, g.night).mul(g.on).toVar();
    const iknee = float(1).div(mix(LEVEL.dayKnee, LEVEL.nightKnee, g.night)).toVar();
    const roll = (c: N): N => c.div(max(c.r, max(c.g, c.b)).mul(iknee).add(1));
    const skyIn = g.sky.mul(R0.z).mul(LEVEL.sky).mul(g.night.oneMinus()).toVar();

    const area = R4.z.mul(R4.w).mul(4).div(grid.x.mul(grid.y)).toVar();
    const power = mix(3.2, 1.6, smoothstep(0.08, 0.3, min(R4.z, R4.w))).toVar();
    const distant = (): N => {
      const avg = roll(at(6).rgb.mul(lampC.mul(lampL.mul(0.8)).add(skyIn.mul(0.3))));
      const flatF = face.greaterThan(1.5).toVar(), low = dy.lessThan(0).toVar();
      const c = at(select(flatF, select(low, int(1), int(2)), int(10))).rgb;
      const y = oy.add(dy.mul(t)).toVar();
      const k = select(flatF, select(low, float(0.8), float(0.5)), select(face.lessThan(0.5), float(0.8), float(0.66)).mul(mix(0.75, 1.1, saturate(y.mul(0.4)))));
      const shell = roll(c.mul(lampC.mul(lampL.mul(k)).add(skyIn.mul(exp(t.mul(-0.38)).mul(0.75).add(0.08)))));
      return mix(avg, shell.add(lampC.mul(area.mul(power).mul(glowL).mul(select(flatF.and(low.not()), float(0.8), float(0))))), 0.4);
    };
    const seen = vec3(0).toVar();
    If(detail.lessThanEqual(0.01), () => { seen.assign(distant()); }).Else(() => {
      const R5 = at(5), grow = g.foot.div(max(g.ahead, 0.5)).toVar(), iax = abs(ix).toVar(), dir = T.sign(dx).toVar();
      const deep = D.div(R0.x).toVar();

      const hitAt = int(-1).toVar(), second = float(0).toVar(), along = float(0).toVar(), shadeK = float(1).toVar();
      const edge = vec4(0).toVar(), edgeT = float(0).toVar();

      Loop({ start: int(0), end: int(R5.x.add(0.5)), type: 'int', name: 'pc' }, ({ pc }: N) => {
        const k = pc.mul(GROUP).add(GROUP_AT).toVar();
        const B = at(k);
        const z0 = B.x.mul(deep).toVar(), z1 = B.y.mul(deep).toVar();
        const ya = B.z.sub(oy).mul(iy).toVar(), yb = B.w.sub(oy).mul(iy).toVar();
        const tn = max(z0, min(ya, yb)).toVar(), tf = min(min(z1, max(ya, yb)), t).toVar();
        If(tn.lessThanEqual(tf), () => {
          const A = at(k.add(1)), C = at(k.add(2));
          const hw = A.z.mul(W).add(A.w).toVar(), mid = A.x.mul(W).add(A.y).toVar();
          const isBox = C.y.lessThan(0.5).toVar(), zm = z0.add(z1).mul(0.5).toVar();
          const s0 = ox.add(dx.mul(select(isBox, tn, zm))).sub(mid).mul(dir).toVar();
          const first = T.ceil(select(dir.greaterThan(0), C.z.sub(mid), mid.sub(W.sub(C.z))).mul(C.x));
          const cell = select(isBox, max(T.ceil(s0.sub(hw).mul(C.x)), first), floor(s0.mul(C.x).add(0.5))).toVar();
          const sc = cell.div(C.x).toVar(), id = cell.mul(dir).toVar();
          const r = hash(id.add(seed.mul(13)).add(float(pc).mul(97))).toVar();
          const home = mid.add(sc.mul(dir)).toVar();
          If(min(home, W.sub(home)).greaterThan(C.z).and(r.lessThan(C.w)), () => {
            const M = at(k.add(3));
            const o = s0.sub(sc).toVar();
            If(isBox, () => {
              const enter = tn.add(max(o.negate().sub(hw), 0).mul(iax)).toVar();
              If(enter.lessThanEqual(min(tf, tn.add(hw.sub(o).mul(iax)))), () => {
                const side = enter.greaterThan(tn).toVar(), h = oy.add(dy.mul(enter));
                face.assign(select(side, float(1), select(tn.greaterThan(z0), float(2), float(0))));
                t.assign(enter); hitAt.assign(k); along.assign(select(side, enter, o.mul(dir)));
                second.assign(abs(step(M.x, h).sub(M.y.oneMinus())));
                shadeK.assign(mix(1, mix(0.45, 1, smoothstep(0.08, 0.14, h)), M.z));
                T.Break();
              });
            }).Else(() => {
              const Q = at(k.add(4));
              const fw = max(g.foot.add(grow.mul(zm)), 0.003).toVar(), iw = float(1).div(fw).toVar();
              const cov1 = (d: N): N => saturate(d.mul(iw).add(0.5));
              const rect = (a: N, h: N, rr: N, b: N, e: N): N => cov1(min(T.float(rr).sub(abs(a)), min(h.sub(b), T.float(e).sub(h))));
              const stray = fract(r.mul(17.3)).sub(0.5).mul(select(C.w.lessThan(0.99), float(0.3), float(0)));
              const cx = home.add(stray).toVar();
              const cov = float(0).toVar(), hit = float(zm).toVar(), sec = float(0).toVar(), u = float(0).toVar(), kk = float(1).toVar(), f = float(0).toVar();
              const seat = (a: N, h: N, rr: N, b: N, e: N): N => {
                const aa = abs(a).toVar(), n = aa.div(rr).toVar();
                const back = cov1(min(rr.sub(aa), min(h.sub(b), e.sub(h).sub(n.mul(n).mul(0.05)))));
                return max(back, cov1(min(float(0.03).sub(abs(aa.sub(rr.sub(0.03)))), b.sub(h))));
              };
              If(C.y.lessThan(1.5), () => {
                const am = o.mul(dir).sub(stray).toVar(), hm = oy.add(dy.mul(zm)).toVar();
                const thick = min(abs(dy).mul(Q.w), 0.12).add(0.03);
                const slab = cov1(min(Q.z.sub(abs(am)), thick.sub(abs(hm.sub(M.x).add(0.03))))).toVar();
                const post = cov1(min(float(0.035).sub(abs(am)), M.x.sub(hm))).toVar();
                const table = max(slab, post).toVar(), top = step(post, slab).toVar();
                If(M.z.greaterThan(0), () => {

                  const dz = min(M.z.mul(deep), iax.mul(0.45)).toVar(), sh = dx.mul(dz).toVar(), sv = dy.mul(dz).toVar();
                  const cf = seat(am.sub(sh).add(M.y), hm.sub(sv), M.w, Q.y, Q.x).toVar(), cb = seat(am.add(sh).sub(M.y), hm.add(sv), M.w, Q.y, Q.x).toVar();
                  const front = cf.greaterThan(0.5).or(cf.greaterThan(max(table, cb))).toVar();
                  const middle = front.not().and(table.greaterThan(0.5).or(table.greaterThanEqual(cb))).toVar();
                  cov.assign(max(cf, max(table, cb)));
                  hit.assign(select(front, zm.sub(dz), select(middle, zm, zm.add(dz))));
                  sec.assign(select(middle, top, float(0))); u.assign(am);
                }).Else(() => {
                  const a0 = o.sub(stray.mul(dir)).sub(dx.mul(zm.sub(tn)).mul(dir)).toVar();
                  const c0 = select(a0.greaterThan(M.w.sub(M.y)), M.y, M.y.negate());
                  const d0 = a0.sub(c0).toVar();
                  const enter = tn.add(max(d0.negate().sub(M.w), 0).mul(iax)).toVar();
                  const h = oy.add(dy.mul(enter));
                  If(enter.lessThanEqual(min(tf, tn.add(M.w.sub(d0).mul(iax)))).and(h.lessThanEqual(Q.x.add(0.01))).and(enter.lessThan(zm).or(table.lessThan(0.5))), () => {
                    cov.assign(1); hit.assign(enter); u.assign(d0);
                    f.assign(select(enter.greaterThan(tn), float(1), select(tn.greaterThan(z0), float(2), float(0))));
                  }).Else(() => { cov.assign(table); sec.assign(top); u.assign(am); });
                });
              }).Else(() => {
                const a = o.mul(dir).sub(stray).toVar(), aa = abs(a).toVar(), h = oy.add(dy.mul(zm)).toVar();
                const slab = rect(a, h, hw, M.x.sub(0.065), M.x).toVar();
                const legs = cov1(min(float(0.03).sub(abs(aa.sub(Q.x))), M.x.sub(h)));
                const frame = max(slab, legs).toVar();
                const b0 = float(M.y).toVar();
                If(Q.y.greaterThan(0.5), () => {
                  const s = a.add(M.w).mul(1 / 0.14).toVar(), q = hash(floor(s).add(id.mul(31))).toVar(), fine = sharp(0.14, fw).toVar();
                  b0.addAssign(mix(0.12, q.mul(0.25), fine).mul(M.z.sub(M.y)));
                  kk.assign(mix(1, q.mul(0.7).add(0.65).mul(mix(1.05, 0.7, abs(fract(s).sub(0.5)).mul(2))), fine));
                });
                const body = rect(a, h, M.w, b0, M.z).toVar();
                cov.assign(max(frame, body)); sec.assign(step(body, frame)); u.assign(a);
                If(z1.greaterThan(z0).and(dy.lessThan(0)), () => {
                  const zt = M.x.sub(oy).mul(iy).toVar(), ax = ox.add(dx.mul(zt)).sub(cx);
                  If(zt.greaterThan(z0).and(zt.lessThan(z1)).and(abs(ax).lessThan(hw)).and(zt.lessThan(zm).or(body.lessThan(0.5))), () => {
                    cov.assign(1); sec.assign(1); hit.assign(zt); f.assign(2);
                  });
                });
                If(Q.z.greaterThan(0), () => { const c = seat(a, h, Q.z, float(0.5), Q.w).toVar(); If(c.greaterThan(cov), () => { cov.assign(c); sec.assign(1); }); });
              });
              If(cov.greaterThan(0.5), () => {
                t.assign(hit); face.assign(f); hitAt.assign(k); second.assign(sec); along.assign(u); shadeK.assign(kk);
                T.Break();
              });
              if (!small) If(cov.greaterThan(max(edge.w, 0.03)), () => {
                edge.assign(vec4(at(k.add(select(sec.greaterThan(0.5), int(5), int(6)))).rgb, cov)); edgeT.assign(hit);
              });
            });
          });
        });
      });

      const P = vec3(ox.add(dx.mul(t)), oy.add(dy.mul(t)), t).toVar();
      const isF = step(face, 0.5).toVar(), isS = step(abs(face.sub(1)), 0.5).toVar(), isU = step(1.5, face).toVar();
      const up = isU.mul(step(dy, 0)).toVar(), down = isU.sub(up).toVar();
      const fore = max(isF.add(isS.mul(abs(dx))).add(isU.mul(abs(dy))).div(T.length(vec3(dx, dy, 1))), 0.2).toVar();
      const here = g.foot.add(grow.mul(t)).max(0.002).toVar(), w = here.div(fore.sqrt()).toVar();
      const alb = vec3(0).toVar(), emit = vec3(0).toVar(), occ = float(1).toVar();
      const piece = hitAt.greaterThanEqual(0).toVar();

      const lo2 = fract(vec2(P.x.sub(W.mul(0.5)), P.z.sub(0.6)).div(grid)).sub(0.5).mul(grid).toVar();
      const ld = T.length(max(abs(lo2).sub(R4.zw), vec2(0))).toVar();
      const gap = min(P.x, W.sub(P.x)).toVar();

      If(piece.not().and(face.greaterThan(1.5)), () => {
        occ.assign(mix(0.55, 1, smoothstep(0, 0.9, min(gap, D.sub(P.z)))));
        const Cc = at(2);
        If(dy.lessThan(0), () => {
          const F = at(1), plank = Cc.w.toVar();
          const size = vec2(F.w, mix(F.w, F.w.mul(7), plank)).toVar();
          const kk = sharp(size.x, w).toVar();
          alb.assign(F.rgb);
          If(kk.greaterThan(0), () => {
            const q = vec2(P.x, P.z.add(hash(floor(P.x.div(size.x))).mul(plank).mul(3))).div(size).toVar();
            const fq = float(0.5).sub(abs(fract(q).sub(0.5))).mul(size).toVar();
            const seam = band(min(fq.x, fq.y), -1, 0.006, w);
            alb.mulAssign(hash2(floor(q.x), floor(q.y)).sub(0.5).mul(mix(0.08, 0.25, plank)).mul(kk).add(1).mul(seam.mul(kk).mul(0.25).oneMinus()));
          });
          const under = abs(at(9).mul(deep).sub(P.z)).toVar();
          occ.mulAssign(mix(0.72, 1, smoothstep(0.15, 1.0, min(min(under.x, under.y), min(under.z, under.w)))));
        }).Else(() => {
          alb.assign(Cc.rgb);
          const cg = at(6).w.toVar();
          If(cg.greaterThan(0), () => {
            const gq = abs(fract(P.xz.div(cg)).sub(0.5));
            alb.mulAssign(band(float(0.5).sub(max(gq.x, gq.y)).mul(cg), -1, 0.012, w).mul(sharp(cg, w)).mul(0.2).oneMinus());
          });
          const gz = here.div(max(dy, 0.08)).max(0.004).toVar();
          const cover = mix(area, cover1(lo2.x, R4.z, here.max(0.004)).mul(cover1(lo2.y, R4.w, gz)), sharp(grid.y.mul(0.5), gz));
          emit.assign(lampC.mul(cover.mul(power).add(exp(ld.mul(-5)).mul(0.12))).mul(step(0.6, P.z).mul(step(0.3, gap))));
        });
      }).ElseIf(second.greaterThan(0.5), () => {
        alb.assign(at(hitAt.add(5)).rgb);
        occ.assign(mix(0.6, 1, smoothstep(0, 0.5, P.y)).mul(shadeK));
      }).Else(() => {
        const back = face.lessThan(0.5).toVar(), k = hitAt.add(6).toVar();
        If(piece, () => { occ.assign(mix(0.6, 1, smoothstep(0, 0.5, P.y)).mul(shadeK)); }).Else(() => {
          k.assign(select(back, int(FINISH_AT), int(FINISH_AT + 2 * FINISH)).add(select(P.y.lessThan(select(back, R5.z, R5.w)), int(FINISH), int(0))));
          occ.assign(mix(0.6, 1, smoothstep(0, 0.8, min(select(back, gap, D.sub(P.z)), min(P.y, H.sub(P.y))))));
        });
        const A = at(k), B = at(k.add(1)), C = at(k.add(2)), S = at(k.add(3)), Z = at(k.add(4));
        const bw = W.div(max(floor(W.div(12).add(0.5)), 1)).toVar(), bayI = floor(P.x.div(bw)).toVar();
        const zu = P.x.sub(bayI.add(0.5).mul(bw)).toVar();
        const onBack = piece.not().and(back).toVar(), door = onBack.and(R3.w.greaterThan(0.5)).and(bw.greaterThan(5)).toVar();
        const zoned = onBack.and(Z.w.greaterThan(0)).toVar();
        const zw = min(Z.w, bw.mul(0.5).sub(select(door, float(1.75), float(0.4)))).max(0.5);
        const u = select(zoned, zu.add(bayI.mul(C.x.mul(8))), select(piece, along, select(back, P.x, P.z)).add(seed.mul(0.37))).toVar(), v = P.y.toVar();
        alb.assign(A.rgb);
        const mode = select(zoned.and(abs(zu).greaterThan(zw)), float(9), A.w).toVar();
        If(mode.greaterThan(8), () => { alb.assign(Z.rgb); }).ElseIf(mode.lessThan(0.5), () => {
          If(C.x.greaterThan(0), () => {
            const j = fract(u.div(C.x)).toVar(), kk = sharp(C.x, w).toVar();
            const line = band(min(j, j.oneMinus()).mul(C.x), -1, 0.008, w);
            alb.mulAssign(hash(floor(u.div(C.x))).sub(0.5).mul(0.12).mul(kk).add(1).mul(line.mul(kk).mul(0.35).oneMinus()));
          });
          emit.assign(A.rgb.mul(lampC).mul(B.w));
        }).ElseIf(mode.lessThan(1.5), () => {
          If(isU.lessThan(0.5).and(v.greaterThan(S.x)).and(v.lessThan(S.y)), () => {
            const rv = v.sub(S.x).div(C.y).toVar(), ri = floor(rv).toVar(), rf = fract(rv).toVar();
            const bay = floor(u.div(S.w)).toVar(), bf = fract(u.div(S.w)).toVar();
            const iu = u.div(C.x).add(ri.mul(0.37)).toVar(), ii = floor(iu).toVar(), fi = fract(iu).toVar();
            const run = floor(ii.add(ri.mul(2)).div(4)).toVar();
            const r1 = hash2(run, ri.add(bay.mul(7))).toVar(), r2 = hash2(ii, ri.add(31)).toVar(), r3 = hash2(run.add(57), ri).toVar();
            const hue = abs(fract(vec3(r1, r1.add(0.334), r1.add(0.668))).mul(2).sub(1)).mul(2).sub(1).mul(fract(r3.mul(5.3)).mul(0.6).add(0.5)).toVar();
            const tone = B.rgb.mul(hue.mul(S.z.mul(0.22)).add(1)).mul(mix(1, r3.mul(1.1).add(0.45), S.z.add(0.3).min(1))).mul(r2.mul(0.25).add(0.87)).toVar();
            const lip = float(0.035).div(C.y).min(0.2).toVar();
            const hgt = C.w.mul(r3.mul(0.3).add(0.78)).min(lip.oneMinus().sub(0.04)).toVar();
            const wu = w.div(C.x).toVar(), wv = w.div(C.y).toVar();
            const item = band(fi, C.z.oneMinus().mul(0.5), C.z.oneMinus().mul(-0.5).add(1), wu).mul(band(rf, lip, lip.add(hgt), wv)).toVar();
            const backC = A.rgb.mul(0.35).toVar();
            const round = float(1).sub(abs(fi.sub(0.5)).mul(0.55));
            const under = mix(1, 0.45, smoothstep(0.3, 1, rf));
            const fine = mix(mix(backC, tone.mul(round), item).mul(under), A.rgb.mul(1.1), band(rf, -1, lip, wv));
            const mean = mix(backC, B.rgb, C.z.mul(C.w)).mul(0.8);
            const post = band(min(bf, bf.oneMinus()).mul(S.w), -1, 0.025, w).mul(sharp(S.w.mul(0.2), w)).toVar();
            const kk = sharp(C.y.mul(0.6), w).toVar(), ki = sharp(C.x, w).toVar();
            const rows = mix(mix(backC, B.rgb.mul(hue.mul(S.z.mul(0.22)).add(1)), C.z).mul(under), backC, band(rf, lip.add(C.w), 2, wv));
            const col = mix(mix(mean, mix(rows, mean, 0.3), kk), fine, ki).toVar();
            alb.assign(mix(col, A.rgb, post));
            emit.assign(col.mul(B.w).mul(post.oneMinus()).mul(mix(0.9, mix(0.6, 1.2, rf), kk)));
            occ.mulAssign(0.9);
          }).ElseIf(piece.not(), () => { alb.assign(Z.rgb); });
        }).ElseIf(mode.greaterThan(2.5), () => {
          If(isU.lessThan(0.5).and(v.greaterThan(S.x)).and(v.lessThan(S.y)), () => {
            const rv = v.sub(S.x).div(C.y).toVar(), ri = floor(rv).toVar(), rf = fract(rv).toVar();
            const bf = fract(u.div(S.w)).toVar();
            const iu = u.div(C.x).toVar(), ii = floor(iu).toVar(), fi = abs(fract(iu).sub(0.5)).mul(2).toVar();
            const grp = floor(ii.div(4)).toVar(), r1 = hash2(grp, ri).toVar(), r2 = hash2(ii, ri.add(9)).toVar();
            const len = C.w.mul(r1.mul(0.2).add(0.85)).toVar();
            const inBay = band(bf, 0.14, 0.86, w.div(S.w)).toVar();
            const hang = band(rf, float(0.92).sub(len).add(r2.mul(0.05)), 0.92, w.div(C.y)).mul(inBay).toVar();
            const tone = mix(B.rgb, vec3(T.luminance(B.rgb)), 0.2).mul(r1.mul(1.4).add(0.7)).mul(vec3(1, r1.mul(0.2).add(0.9), r2.mul(0.1).add(0.95)));
            const fold = mix(1, fi.mul(-0.6).add(1.15), sharp(C.x, w));
            const cl = mix(B.rgb.mul(1.3), tone.mul(fold), sharp(C.x.mul(4), w)).mul(mix(0.75, 1.05, rf));
            const rail = band(rf, 0.92, 0.95, w.div(C.y)).mul(inBay);
            alb.assign(mix(mix(A.rgb.mul(mix(1, 0.7, band(rf, 0.1, 0.95, 0.1).mul(inBay))), cl, hang), vec3(0.08), rail));
          });
        }).Else(() => {
          If(isU.lessThan(0.5), () => {
            const pu = u.div(C.x).toVar(), pi = floor(pu).toVar();
            const loose = smoothstep(0.35, 0.5, S.z).toVar(), r0 = hash(pi.add(91)).toVar();
            const half = vec2(C.x.mul(C.z).mul(0.5), S.y.sub(S.x).mul(0.5)).mul(mix(vec2(1), vec2(r0.mul(0.6).add(0.7), fract(r0.mul(7)).mul(0.4).add(0.75)), loose)).toVar();
            const q = vec2(fract(pu).sub(0.5).mul(C.x), v.sub(S.x.add(S.y).mul(0.5))).toVar();
            const rad = min(half.x, half.y).mul(S.w.mul(2).min(1)).toVar();
            const dd = abs(q).sub(half).add(rad).toVar();
            const sd = T.length(max(dd, vec2(0))).add(min(max(dd.x, dd.y), 0)).sub(rad).toVar();
            const there = max(loose.oneMinus(), step(0.2, fract(r0.mul(13)))).toVar();
            const outer = saturate(float(0.5).sub(sd.div(w))).mul(there).toVar(), inner = saturate(float(0.5).sub(sd.add(C.w).div(w))).mul(there).toVar();
            const r1 = hash(pi.add(17)).toVar();
            const nq = q.div(half).toVar();
            const fillC = B.rgb.mul(mix(1, r1.mul(0.8).add(0.6), S.z)).mul(mix(0.8, 1.15, saturate(nq.y.mul(0.5).add(0.5)))).toVar();
            const field = saturate(float(0.5).sub(max(abs(nq.x), abs(nq.y)).sub(0.68).mul(half.x).div(w)));
            const art = fillC.mul(mix(0.45, 1.1, smoothstep(-0.3, 0.3, nq.y.add(sin(nq.x.mul(3).add(r1.mul(9))).mul(0.25)))));
            fillC.assign(mix(fillC, mix(vec3(0.55, 0.52, 0.47), art, field), loose.mul(step(B.w, 0.01))));
            If(C.y.greaterThan(0), () => {
              const l = q.y.div(C.y).toVar(), seg = floor(q.x.add(half.x).div(0.22)).toVar();
              const ink = band(fract(l), 0.3, 0.6, w.div(C.y)).mul(step(0.35, hash2(seg.add(pi.mul(11)), floor(l))));
              const inkC = select(T.luminance(B.rgb).greaterThan(0.2), B.rgb.mul(0.3), vec3(0.6, 0.58, 0.54));
              fillC.assign(mix(fillC, inkC, mix(0.15, ink, sharp(C.y, w)).mul(0.7)));
            });
            const rim = mix(vec3(0.05), B.rgb.mul(1.6).min(0.8), step(0.01, S.w));
            alb.assign(mix(mix(A.rgb, rim, outer), fillC, inner));
            emit.assign(fillC.mul(B.w).mul(inner));
          });
        });
        If(door, () => {
          const dq = zu.sub(bw.mul(0.5).sub(1.0)).toVar();
          const frame = band(dq, -0.56, 0.56, w).mul(band(v, -1, 2.2, w)).toVar(), leaf = band(dq, -0.5, 0.5, w).mul(band(v, -1, 2.14, w));
          alb.assign(mix(mix(alb, vec3(0.12, 0.11, 0.1), frame), vec3(0.09, 0.08, 0.07).mul(mix(1.5, 0.6, saturate(v.div(2)))), leaf));
          emit.mulAssign(frame.oneMinus());
        });
      });

      const facing = isF.mul(0.85).add(isS.mul(0.7)).add(up.mul(1.25)).add(down.mul(0.5));
      const spread = H.sub(P.y).max(0).mul(0.5).add(0.5).toVar();
      const pooled = mix(1, exp(ld.mul(ld).div(spread.mul(spread)).negate()).mul(1.1).add(0.45), R5.y.mul(mix(1, 0.5, down)));
      const rise = mix(0.72, 1.12, smoothstep(0, 2.6, P.y));
      const drift = sin(P.x.mul(0.45).add(seed)).mul(0.12).add(1);
      const toward = isF.add(isS.mul(0.6)).add(up.mul(0.8)).add(down.mul(0.3));
      const fall = (z: N): N => exp(z.mul(-0.38)).mul(0.9).add(0.1);
      const lit = alb.mul(lampC.mul(lampL.mul(facing).mul(pooled).mul(rise).mul(drift)).add(skyIn.mul(fall(P.z).mul(toward)))).mul(occ).toVar();
      if (!small) If(up.greaterThan(0.5).and(piece.not()), () => {
        const rz = P.z.add(H.div(max(dy.negate(), 0.05))).toVar(), rx = P.x.add(dx.mul(rz.sub(P.z)));
        const rq = fract(vec2(rx.sub(W.mul(0.5)), rz.sub(0.6)).div(grid)).sub(0.5).mul(grid);
        const rl = T.length(max(abs(rq).sub(R4.zw), vec2(0)).mul(vec2(1.6, 0.5)));
        const f1 = fore.oneMinus().toVar(), graze = mix(0.25, 1, f1.mul(f1).mul(f1)).mul(R0.w).mul(occ);
        lit.addAssign(lampC.mul(exp(rl.mul(-1.8)).mul(0.5).mul(smoothstep(D.add(1), D.sub(1), rz)).add(0.06).mul(lampL).mul(graze)));
      });
      seen.assign(roll(lit).add(emit.mul(glowL)));

      if (!small) If(edge.w.greaterThan(0), () => {
        seen.assign(mix(seen, roll(edge.rgb.mul(lampC.mul(lampL.mul(0.7)).add(skyIn.mul(fall(edgeT))))), edge.w));
      });
      const L = at(7), lz = L.x.mul(deep).toVar(), tall = L.w.mul(1.3).toVar(), lh = oy.add(dy.mul(lz)).sub(L.z).toVar();
      If(lz.lessThan(t).and(lh.greaterThan(-0.1)), () => {
        const Lc = at(8), x = ox.add(dx.mul(lz)).toVar();
        const lx = fract(x.sub(Lc.w.mul(W)).div(L.y).add(0.5)).sub(0.5).mul(L.y).toVar(), cx = x.sub(lx);
        const fw = max(g.foot.add(grow.mul(lz)), 0.003).toVar();
        const dome = saturate(float(1).sub(T.length(vec2(lx.div(L.w), max(lh, 0).div(tall)))).mul(L.w).div(fw).add(0.5)).mul(saturate(lh.div(fw).add(0.5))).mul(min(1, L.w.mul(2).div(fw))).toVar();
        const cord = cover1(lx, float(0.008), fw).mul(step(tall.mul(0.9), lh)).mul(0.8).toVar();
        const there = step(0.8, min(cx, W.sub(cx))).toVar();
        const e01 = lx.div(L.w).toVar(), core = mix(1.6, 0.22, smoothstep(0, 0.45, lh.div(tall))).mul(e01.mul(e01).mul(-0.5).add(1).max(0.5));
        const glow = Lc.rgb.mul(lampC).mul(core.mul(1.3).mul(glowL)).add(roll(Lc.rgb.mul(lampC).mul(lampL.mul(0.9))));
        seen.assign(mix(mix(seen, vec3(0.004), cord.mul(there)), glow, dome.mul(there)));
      });
      If(detail.lessThan(0.99), () => { seen.assign(mix(distant(), seen, detail)); });
    });
    out.assign(seen.mul(vec3(...THROUGH)));
  });
  return out;
}
