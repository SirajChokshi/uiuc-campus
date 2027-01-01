
import * as THREE from 'three';
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import { MODE, TRIM } from '../style.ts';
import { CAP, CAPPED, CHANNEL, PANE, depthOf } from './facades.ts';
import { PROUD } from './facades-mesh.ts';
import { HEADING, SUNK, matchDepths } from './mf-depth-shade-data.ts';
import { FLAG, UNIT } from './weathering-fit.ts';

const T: N = TSL;
const { If, float, int, vec2, vec3, vec4, mix, max, min, abs, select, step, smoothstep, saturate, dot, sign } = T;

export function matchModelledDepths() {
  matchDepths((_, w) => (w.mode === MODE.parking ? undefined : depthOf(w) || undefined));
}

const RANGE = 32767 / UNIT;
const bit = (bits: N, b: number): N => bits.bitAnd(int(b)).notEqual(int(0));
const near0 = (d: N, r: N | number): N => { const t = saturate(float(1).sub(float(d).div(r))); return t.mul(t); };
const cover = (d: N, w: N | number): N => saturate(float(0.5).sub(d.div(w)));
const FAR = 0.3;

const luma = (v: THREE.Vector3) => v.x * 0.2126 + v.y * 0.7152 + v.z * 0.0722;

export function depthFrame(key: N, amb: N, night: N) {
  const u = T.uniform(new THREE.Vector2(1, 1)).setGroup(T.renderGroup);
  const update = () => {
    const t = Math.min(1, Math.max(0, (night.value - 0.15) / 0.45));
    u.value.set((luma(amb.value) * 3 + 1e-3) / Math.max(luma(key.value), 1e-3), 1 - t * t * (3 - 2 * t));
  };
  update();
  return { u, update };
}

const sunShare = (sun: N, frame: N): N => { const k = max(sun.z, 0); return k.mul(1.4).div(k.add(frame.x)).min(1).mul(frame.y); };


interface Faces { a0: N; a1: N; flags: N }
interface Out { col: N; ao: N; nrm: N; lit: N }

const OVER = FLAG.ledge | FLAG.shade, CORNER = FLAG.inL | FLAG.inR;

export function faceDepth(v: Faces, g: { Ng: N; Tg: N; Bg: N; sun: N; px: N; baked: N }, o: Out) {
  const flags = int(v.flags.add(0.5)).toVar();
  const down = v.a0.y.mul(RANGE), L = v.a0.z.mul(RANGE), R = v.a0.w.mul(RANGE), B = v.a1.x.mul(RANGE), Tp = v.a1.y.mul(RANGE);
  If(bit(flags, FLAG.trim | OVER | CORNER).or(bit(flags, FLAG.reveal).and(B.lessThan(-120))), () => {
    If(bit(flags, OVER | CORNER), () => {
      const reach = float(select(bit(flags, FLAG.ledge), 0.6, select(bit(flags, FLAG.shade), 1.5, 0)));
      const corner = min(select(bit(flags, FLAG.inL), L, float(100)), select(bit(flags, FLAG.inR), R, float(100))).toVar();
      If(down.lessThan(reach).or(corner.lessThan(1.6)), () => {
        const fresh = mix(0.6, 1, g.baked).toVar();
        const k = near0(down, max(reach, 0.01)).mul(step(-0.05, down)).mul(select(bit(flags, FLAG.ledge), 1, select(bit(flags, FLAG.shade), fresh, 0)));
        const c = max(k, near0(corner, 1.6).mul(fresh).mul(0.8)).toVar();
        o.ao.mulAssign(float(1).sub(c.mul(0.5)));
        o.col.mulAssign(float(1).sub(c.mul(0.36)));
      });
    }).ElseIf(bit(flags, FLAG.trim), () => {
      const r = max(0.025, g.px.mul(1.2)).toVar();
      If(min(min(L, R), min(B, Tp)).lessThan(r).and(abs(g.Ng.y).lessThan(0.3)).and(g.px.lessThan(0.04)), () => {
        const size = min(L.add(R), B.add(Tp)).toVar();
        const b = saturate(vec4(1).sub(vec4(L, R, B, Tp).div(min(r, size.mul(0.4)).max(1e-3)))).toVar();
        const bb = b.mul(b).mul(smoothstep(0.5, 0.15, g.px.div(max(size, 1e-3))).mul(0.85)).toVar();
        o.nrm.addAssign(g.Tg.mul(bb.y.sub(bb.x)).add(g.Bg.mul(bb.w.sub(bb.z))));
      });
    }).Else(() => {
      If(g.px.lessThan(FAR), () => {
        const a = Tp.mul(1 / HEADING).toVar(), cs = T.cos(a).toVar(), sn = T.sin(a).toVar();
        const sz = g.sun.x.mul(cs).add(g.sun.z.mul(sn)).toVar(), sx = g.sun.x.mul(sn).sub(g.sun.z.mul(cs));
        const z = max(down, 0).toVar(), lean = vec2(sx, g.sun.y).mul(z.div(max(sz, 0.15))).toVar();
        const clear = min(min(R.sub(lean.x), L.add(lean.x)), B.add(SUNK).sub(lean.y));
        o.lit.assign(select(sz.greaterThan(0.02), cover(clear.negate(), z.mul(0.08).add(g.px.mul(1.5))), 1));
      });
    });
  });
}


interface Window {
  bits: N; mode: N; lift: N; depth: N; room: N;
  modelled: N; setBack: N; member: N;
  c: N; gc: N; hw: N; wide: N; ghw: N; hh: N; d0: N; bay: N; ww: N; wh: N; fh: N; sill: N; cont: N;
  sun: N; frame: N; px: N; aa: N; sdf: (p: N) => N;
    skip: N;
}

const box = (p: N, x: N, y0: N, y1: N): N => max(abs(p.x).sub(x), max(float(y0).sub(p.y), p.y.sub(y1)));

export function windowDepth(w: Window, out: Out) {
  const { bits, c, gc, hw, ghw, hh, px, aa, modelled } = w;
  const has = (b: number) => bit(bits, b), is = (m: number): N => w.mode.equal(int(m));
  const allGlass = is(MODE.curtain).and(w.lift.greaterThan(-0.5)).and(has(TRIM.spandrel | PANE).not());
  const live = is(MODE.parking).or(has(CAPPED)).or(allGlass).or(w.skip).not().toVar();
  const shaped = () => is(MODE.round).or(is(MODE.arched)).or(is(MODE.pointed));

  const trim = () => {
    const channel = has(CHANNEL), shuttered = has(TRIM.shutters);
    const off = max(abs(gc.x).sub(ghw), abs(c.y).sub(hh));
    If(live.and(w.setBack.or(w.member).not()).and(px.lessThan(FAR)).and(off.lessThan(select(shuttered, 1.0, 0.75)).or(channel)), () => {
      const side = w.bay.sub(w.ww).mul(0.5).toVar(), above = w.fh.sub(w.sill).sub(w.wh).toVar();
      const pier = ghw.add(w.room).toVar(), under = hh.negate().toVar();
      const lean = w.sun.xy.div(max(w.sun.z, 0.2)).clamp(-3, 3).mul(1.6).toVar();
      const sunny = w.sun.z.greaterThan(0.03).and(w.frame.y.greaterThan(0));
      const slant = vec2(lean.y.negate(), lean.x).div(max(T.length(lean), 1e-4)).toVar();
      const swept = (p: N, d: N | number, x: N, y0: N, y1: N): N => {
        const v = lean.mul(d).toVar(), h = vec2(x, y1.sub(y0).mul(0.5)).toVar();
        const q = p.sub(vec2(0, y0.add(y1).mul(0.5))).add(v.mul(0.5)).toVar(), e = abs(q).sub(h.add(abs(v).mul(0.5))).toVar();
        return cover(max(max(e.x, e.y), abs(dot(q, slant)).sub(dot(h, abs(slant)))), aa.add(0.015));
      };
      const shade = float(0).toVar(), occ = near0(w.d0, 0.14).mul(0.3).toVar();

      const low = c.y.lessThan(0).toVar(), cap = has(CAP).and(low.not()).toVar();
      If(bits.bitAnd(int(select(low, TRIM.sill, TRIM.lintel | CAP))).notEqual(int(0)), () => {
        const t = float(select(low, select(modelled, min(PROUD.sillH, w.sill.sub(0.01)), 0.13), select(cap, PROUD.capH, select(modelled, min(PROUD.lintelH, above.sub(0.04)), min(0.26, above.sub(0.04)))))).toVar();
        If(t.greaterThan(0.03), () => {
          const over = select(channel, 0, select(low, select(modelled, min(0.09, side), 0.1), select(modelled, min(0.12, side), 0.14)));
          const x = float(select(cap, hw.add(PROUD.capOver), pier.add(over))).toVar(), p = vec2(select(cap, c.x, gc.x), c.y).toVar();
          const y0 = float(select(low, under.sub(t), hh)).toVar(), y1 = y0.add(t).toVar(), drop = y0.sub(p.y).toVar();
          const ends = saturate(float(0.6).sub(abs(p.x).sub(x).mul(6)));
          const k = near0(drop, select(low, 0.4, 0.22)).mul(step(-0.01, drop)).mul(ends).mul(select(low, 0.9, select(cap, 0.4, 0.8)));
          const dist = box(p, x, y0, y1).toVar();
          occ.assign(max(occ, max(k, near0(dist, 0.12).mul(0.55))));
          If(sunny, () => { shade.assign(swept(p, float(select(low, PROUD.sill, PROUD.lintel)), x, y0, y1)); });
          If(modelled.not(), () => { const m = cover(dist, aa).oneMinus().toVar(); shade.mulAssign(m); occ.mulAssign(m); });
        });
      }).ElseIf(low.and(modelled).and(is(MODE.punched)).and(has(TRIM.surround).not()).and(w.sill.greaterThan(0.14)), () => {
        const drop = under.sub(0.08).sub(c.y).toVar();
        occ.assign(max(occ, near0(drop, 0.35).mul(step(0, drop)).mul(saturate(float(0.2).sub(abs(c.x).sub(hw).mul(10)))).mul(0.8)));
      });

      If(has(TRIM.surround), () => {
        const cw = float(select(is(MODE.punched).or(modelled.and(shaped().not())), min(0.11, max(side, 0.02)), 0.18)).toVar();
        const dist = w.d0.sub(cw).toVar();
        const drop = under.sub(cw).sub(c.y).toVar();
        const k = max(near0(dist, 0.16).mul(0.55), near0(drop, 0.3).mul(step(0, drop)).mul(step(abs(c.x), hw.add(cw))).mul(0.7));
        occ.assign(max(occ, k));
        If(sunny, () => {
          If(shaped(), () => { shade.assign(max(shade, cover(w.sdf(c.add(lean.mul(PROUD.casing))).sub(cw), aa.add(0.02)))); })
            .Else(() => { shade.assign(max(shade, swept(c, PROUD.casing, w.wide.add(cw), under.sub(cw), hh.add(cw)))); });
        });
        If(modelled.not(), () => { const m = cover(dist, aa).oneMinus().toVar(); shade.mulAssign(m); occ.mulAssign(m); });
      });
      If(shuttered, () => {
        const sw = max(min(min(ghw.mul(0.9), 0.5), side.sub(0.15)), 0).mul(0.5).toVar();
        const p = vec2(abs(gc.x).sub(ghw).sub(0.11).sub(sw), gc.y).toVar(), dist = box(p, sw, under, hh).toVar();
        occ.assign(max(occ, near0(dist, 0.12).mul(0.5)));
        If(sunny, () => { shade.assign(max(shade, cover(box(p.add(vec2(lean.x.mul(sign(gc.x)), lean.y).mul(PROUD.shutter)), sw, under, hh), aa))); });
        If(modelled.not(), () => { const m = cover(dist, aa).oneMinus().toVar(); shade.mulAssign(m); occ.mulAssign(m); });
      });
      If(channel, () => {
        const edge = pier.sub(abs(gc.x)).toVar();
        If(edge.greaterThan(0), () => {
          occ.assign(max(occ, near0(edge, 0.2).mul(0.6)));
          If(sunny, () => { shade.assign(max(shade, cover(pier.sub(abs(gc.x.add(lean.x.mul(0.05)))), aa.add(0.02)))); });
        }).Else(() => { shade.assign(0); });
      });

      const edgeY = min(w.sill.add(hh).add(c.y), above.add(hh).sub(c.y)), edgeX = side.add(ghw).sub(abs(gc.x));
      const fade = saturate(min(edgeY, edgeX).mul(8)).mul(saturate(float(FAR).sub(px).mul(10))).toVar();
      const k = occ.mul(fade).toVar(), s = shade.mul(fade).mul(mix(1, 0.4, saturate(px.sub(0.04).mul(8)))).toVar(), d = s.mul(sunShare(w.sun, w.frame)).mul(0.35).toVar();
      out.lit.assign(s.oneMinus());
      out.col.mulAssign(float(1).sub(k.mul(0.38)).mul(d.oneMinus()));
      out.ao.mulAssign(float(1).sub(k.mul(0.6)).mul(d.oneMinus()));
    });
  };

  return {
    live,
    trim,
    recess(recess: N, slope: N) {
      If(live.and(w.setBack.not()), () => {
        const travel = max(abs(slope.x).div(w.wide), abs(slope.y).div(hh)).mul(w.depth);
        recess.assign(w.depth.mul(min(1, float(0.8).div(max(travel, 1e-3)))));
      });
    },
    glass(g: N, dg: N, slope: N): N {
      const H = vec2(1, 1).toVar();
      If(live.and(w.depth.greaterThan(0.09)), () => {
        const D = min(w.depth, 0.5).toVar();
        const flat = hh.sub(g.y), arch = select(shaped().and(g.y.greaterThan(0)), min(flat, dg.mul(-1.3)), flat);
        const head = arch.sub(slope.y.clamp(0, 1.5).mul(D).mul(0.6)).toVar(), jamb = w.wide.sub(abs(g.x)).toVar();
        const past = (h: N, r: N) => { const t = saturate(h.div(r)); return t.mul(float(2).sub(t)); };
        const top = past(head, min(D.mul(1.8).add(hh.mul(0.3)), hh.mul(1.2))).toVar(), sides = past(jamb, D.mul(1.3).add(0.08)).toVar();
        const r = slope.clamp(-2.5, 2.5).mul(D), exit = max(abs(g.x.add(r.x)).sub(w.wide), abs(g.y.add(r.y)).sub(hh));
        const open = mix(0.35, 1, cover(exit, D.mul(0.6).add(0.06)));
        H.assign(vec2(mix(0.3, 1, top).mul(mix(0.65, 1, sides)), open.mul(mix(0.55, 1, top)).mul(mix(0.8, 1, sides))));
      });
      return H;
    },
    inside(dg: N, slope: N, glassM: N, frameM: N, open: N, farK: N, sh: N, H: N, base: N, rn: N, Ng: N, G: { col: N; emis: N; nrm: N; ao: N }) {
      If(live, () => {
        const clear = glassM.mul(frameM.oneMinus()).toVar(), mirror = mix(1, H.y, clear).toVar();
        G.col.mulAssign(mix(mirror, H.x, frameM.mul(0.4)));
        G.ao.mulAssign(mix(1, mirror, 0.6));
        G.emis.mulAssign(mix(1, mix(H.x, H.y, 0.5), clear.mul(w.frame.y).mul(0.7)));
        If(w.setBack.not(), () => {
          const lit = float(sh).toVar();
          If(glassM.lessThan(0.999), () => {
            const k = saturate(w.d0.div(min(w.d0.sub(dg), -1e-4))).toVar();
            const soffit = saturate(rn.y.negate()).toVar();
            G.col.assign(mix(base.mul(mix(0.9, 0.62, k).mul(mix(1, 0.6, soffit))), G.col, glassM));
            G.nrm.assign(mix(rn.add(Ng.mul(mix(0.3, 0.8, soffit))), G.nrm, glassM));
            G.ao.assign(mix(mix(0.95, 0.6, k).mul(mix(1, 0.55, soffit)), G.ao, glassM));
            const facing = select(abs(c.x.add(slope.x.mul(w.depth))).sub(w.wide).greaterThan(abs(c.y.add(slope.y.mul(w.depth))).sub(hh)), w.sun.x.mul(slope.x).negate(), w.sun.y.mul(slope.y).negate());
            lit.assign(mix(select(facing.greaterThan(0), mix(1, sh, k.mul(0.6)), sh.mul(k.oneMinus())), sh, glassM));
          });
          out.lit.assign(mix(out.lit, mix(lit, 1, farK), open));
        });
      });
    },
  };
}
