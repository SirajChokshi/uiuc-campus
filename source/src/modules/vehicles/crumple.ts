import * as TSL from 'three/tsl';
import type * as THREE from 'three/webgpu';
import type { Instances } from './batch.ts';
import { carryFlank, caveAt, caveMove, caveOf, flankOf, type Cave } from './bugdrive/broadside.ts';
import { bandAt, bandCode, bared, sink, unband } from './bugdrive/stripped.ts';
import { readSheet, SHEET } from './damage-sheets.ts';
import { GLASS_CRACKS, LAMP_OUT } from './dents.ts';
import { gated, gatedPair, HURT, hurtVertex, LAMP } from './drive-shader/gate.ts';
import { TILTS } from './drive-shader/tilt.ts';
import { RIG } from './mesh.ts';
import { PANE } from './panes.ts';
import { clearPaint, placed } from './wreck/paint/shading.ts';
import { active as dented, STEP } from './wreck/dents/shading.ts';
import { relief } from './wreck/dents/relief.ts';
import { BIKE_SHADERS, SHADERS } from './wreck/shaders.ts';
import { drawWindows, FIRST_KIND, windows } from './wreck/glass/shading.ts';
import type { Body, Marks } from './wreck/shading.ts';
import { NO_EXTRA } from './wreck/table.ts';
import { deadBits, deadLens, fillLens, lensLight, plainLens } from './wreck/lamps/shading.ts';
import { beforeGround, ground, shading as rolled } from './drive-rollover/shading.ts';

type N = any;
const { abs, attribute, cos, cross, dFdx, dFdy, dot, float, floor, fract, length, max, min, mix, materialClearcoatNormal, materialNormal, normalGeometry, normalView, positionGeometry: p, positionView, property, saturate, select, sign, sin, smoothstep, step, varying, vec2, vec3, vec4, normalize, Fn, If } = TSL as N;

const hash = (x: N) => fract(sin(x.mul(127.1)).mul(4375.8545));
const signed = (v: N) => v.mul(255 / 127.5).sub(128 / 127.5);
const fall = (a: number | N, b: number | N, x: N) => smoothstep(a, b, x).oneMinus();

const above = (v: N): N => floor(v.mul(0.5).add(0.01));
const seedOf = ({ ends }: Instances): N => above(ends.z).div(64);

const rig: N = attribute('rig', 'vec4');
const BODY = max(step(rig.w, RIG.roll - 0.5), step(RIG.steer + 0.5, rig.w));

const goneOf = (inp: Instances): N => above(inp.ends.x);
function endsOf(inp: Instances): N { const e: N = inp.ends; return vec4(max(e.x.sub(goneOf(inp).mul(2)), 0), unband(e.y), max(e.z.sub(above(e.z).mul(2)), 0), unband(e.w)); }

function around(inp: Instances) {
  const { flanks, lamp, lean } = inp, ends = endsOf(inp);
  const hl = max(lamp.y, 0.5), hw = max(lean.w, 0.4);
  const right = smoothstep(-0.5, 0.5, p.x.div(hw)), aft = smoothstep(-0.4, 0.4, p.z.div(hl));
  const back = step(0, p.z);
  const end = mix(mix(ends.x, ends.y, right), mix(ends.z, ends.w, right), back);
  const flank = mix(mix(flanks.x, flanks.y, aft), mix(flanks.z, flanks.w, aft), step(0, p.x));
  const side = step(0, p.x), cave = caveOf(mix(flanks.x, flanks.z, side).mul(BODY), mix(flanks.y, flanks.w, side).mul(BODY), hl, seedOf(inp));
  const bare = bandAt(bandCode(inp));
  return { hl, hw, end: max(end, bare.on.mul(0.3)).mul(BODY), flank: flank.mul(BODY), back, bare, cave };
}

const reachOf = (hl: N, e: N) => min(hl.mul(0.58), 1.5).mul(e.mul(0.55).add(0.55));
const pushOf = (e: N) => e.mul(e.mul(0.75).add(0.25)).mul(0.44);

const SHAPES = SHADERS.flatMap((s) => (s.shape ? [s.shape.bind(s)] : [])), POSES = SHADERS.flatMap((s) => (s.pose ? [s.pose.bind(s)] : [])), MARKS = SHADERS.flatMap((s) => (s.marks ? [s.marks.bind(s)] : []));
const RIDE_POSES = BIKE_SHADERS.flatMap((s) => (s.pose ? [s.pose.bind(s)] : [])), RIDE_MARKS = BIKE_SHADERS.flatMap((s) => (s.marks ? [s.marks.bind(s)] : []));
const bodyOf = (inp: Instances, hl: N, hw: N): Body => ({ extra: inp.extra ?? NO_EXTRA, hl, hw, ends: endsOf(inp), flanks: inp.flanks, seed: seedOf(inp), rig });

interface Frame { kept?: N; more?: ((q: N, move: N) => N)[]; hl: N; hw: N; end: N; flank: N; a: N; b: N; bias: N; bare: ReturnType<typeof bandAt>; cave: Cave; seed: N }

function shove(q: N, F: Frame): N {
  let m: N;
  if (F.kept) { m = vec3(0).toVar(); If(F.kept.greaterThan(0.5), () => { m.assign(shoveZones(q, F)); }).Else(() => { m.assign(shoveKept(q, F)); }); }
  else m = shoveZones(q, F);
  if (F.more) for (const s of F.more) { const o = vec3(0).toVar(); o.assign(s(q, m)); m = o; }
  return m;
}
function shoveZones(q: N, { hl, hw, end, flank, a, b, bias, bare, cave: deep, seed }: Frame): N {
  const sx = q.x.sign(), sz = q.z.sign();
  const fromEnd = max(hl.sub(abs(q.z)), -0.2), fromSide = hw.sub(abs(q.x)), y = q.y, ux = q.x.div(hw);

  const R = reachOf(hl, end), t = saturate(float(1).sub(fromEnd.div(R)));
  const band = fall(0.85, 1.45, y).mul(0.85).add(0.15);
  const near = fall(0.1, 1.1, abs(ux.sub(mix(-0.7, 0.7, a))).mul(hw)).max(fall(0.0, 0.8, abs(ux.sub(mix(0.8, -0.2, b))).mul(hw)).mul(0.7));
  const wave = sin(q.x.mul(5.1).add(q.y.mul(3.3)).add(a.mul(6))).mul(sin(q.y.mul(6.7).sub(q.x.mul(2.9)).add(q.z.mul(4.1)).add(b.mul(6))));
  const held = saturate(float(1).sub(fromEnd.sub(0.3).div(max(R.sub(0.3), 0.3))));
  const ease = held.mul(held.mul(0.4).add(0.6));
  const dz = pushOf(end).mul(ease).mul(band).mul(near.mul(0.5).add(0.75));
  const give = smoothstep(0.35, 1, end).mul(0.6).add(smoothstep(0.1, 0.6, end).mul(0.4));

  const crest = max(R.mul(mix(0.42, 0.62, b)).add(q.x.mul(a.sub(0.5).mul(0.6))), 0.2);
  const c = fromEnd.sub(crest);
  const tent = select(c.lessThan(0), saturate(c.div(crest.mul(0.8)).add(1)), saturate(float(1).sub(c.div(R.mul(0.62)))));
  const lid = smoothstep(0.5, 0.82, y).mul(fall(1.25, 1.75, y)).mul(fall(0.7, 1.05, abs(ux)).mul(0.6).add(0.4));
  const lift = tent.mul(lid).mul(give).mul(0.26).mul(near.mul(0.5).add(0.6)).mul(wave.mul(0.15).add(1));

  const along = saturate(float(1).sub(abs(fromEnd.sub(R.mul(0.45))).div(R.mul(0.55))));
  const bow = along.mul(smoothstep(0.45, 0.95, abs(ux))).mul(smoothstep(0.35, 0.6, y)).mul(fall(0.85, 1.25, y)).mul(give).mul(0.1);

  const hang = fall(0.4, 0.55, y).mul(saturate(ux.mul(bias).add(0.5).div(1.5))).mul(smoothstep(0.5, 0.85, end)).mul(smoothstep(0.45, 0.8, t)).mul(bare.on.oneMinus());


  const cz = sz.mul(min(hl.mul(mix(0.28, 0.46, a)), 1.6)), cy = mix(0.52, 0.68, b);
  const rz = mix(0.55, 0.95, flank), ry = mix(0.24, 0.4, flank);
  const du = q.z.sub(cz).div(rz).add(wave.mul(0.06)), dv = y.sub(cy).add(du.mul(0.05)).div(select(y.lessThan(cy), ry.mul(0.8), ry));
  const d = length(vec2(du, dv));
  const bowl = fall(0.0, 1.0, d.mul(0.6).add(d.mul(d).mul(0.4)));
  const lip = saturate(float(1).sub(abs(d.sub(1.12)).div(0.3))).mul(0.18);
  const wall = fall(hw.mul(0.1), hw.mul(0.6), fromSide);
  const cave = wall.mul(fall(0.9, 1.35, y)).mul(flank.mul(flank)).mul(0.05);
  const dish = bowl.sub(lip).mul(flank.mul(0.12)).mul(wall);

  const dx = cave.add(dish).mul(deep.k.mul(0.7).oneMinus()).sub(bow);
  return vec3(dx.mul(sx).negate(), lift.sub(hang.mul(0.16)), dz.mul(sz).negate()).add(caveMove(deep, q, hw, seed)).add(sink(bare, q, hl, hw));
}

function shoveKept(q: N, { hl, hw, end, bias, bare }: Frame): N {
  const t = saturate(float(1).sub(max(hl.sub(abs(q.z)), -0.2).div(reachOf(hl, end))));
  const hang = fall(0.4, 0.55, q.y).mul(saturate(q.x.div(hw).mul(bias).add(0.5).div(1.5))).mul(smoothstep(0.5, 0.85, end)).mul(smoothstep(0.45, 0.8, t)).mul(bare.on.oneMinus());
  return vec3(0, hang.mul(-0.16), 0).add(sink(bare, q, hl, hw));
}

function biasOf(inp: Instances, back: N, a: N) {
  const ends = endsOf(inp);
  return sign(mix(ends.y.sub(ends.x), ends.w.sub(ends.z), back).add(a.sub(0.5).mul(0.1)).add(0.001));
}

function frameOf(seed: N, back: N) {
  const k = seed.mul(17).add(back.mul(3.7));
  return { a: hash(k), b: hash(k.add(5.3)) };
}

export function crush(inp: Instances, n: N, at: N, rides: N = true) {
  const z = around(inp), seed = seedOf(inp), ends = endsOf(inp);
  const move = vec3(0).toVar(), tilt = vec3(0).toVar();
  const hubBack = step(0, rig.z), l = mix(ends.x, ends.z, hubBack).toVar(), r = mix(ends.y, ends.w, hubBack).toVar();
  const mine = mix(l, r, step(0, rig.x)), onSide = mix(step(r, l), step(l.add(0.001), r), step(0, rig.x));
  const knock = smoothstep(0.78, 0.9, mine).mul(onSide).mul(BODY.oneMinus()).mul(step(z.hl.sub(abs(rig.z)), 1.8)).mul(step(0.3, abs(rig.x))).mul(inp.extra ? step(inp.extra.slot, 0.5) : 1).toVar();
  If(knock.greaterThan(0.001), () => {
    const sx = rig.x.sign(), sz = rig.z.sign();
    const camber = knock.mul(0.24).mul(sx), toe = knock.mul(0.3).mul(sx).mul(sz);
    const turn = (v: N) => {
      const c1 = cos(camber), s1 = sin(camber), c2 = cos(toe), s2 = sin(toe);
      const x = v.x.mul(c1).sub(v.y.mul(s1)), y = v.x.mul(s1).add(v.y.mul(c1));
      return vec3(x.mul(c2).add(v.z.mul(s2)), y, v.z.mul(c2).sub(x.mul(s2)));
    };
    const rel = vec3(at).sub(rig.xyz).toVar();
    move.assign(turn(rel).sub(rel).add(vec3(sx.mul(0.04), -0.02, sz.mul(-0.1)).mul(knock)));
    tilt.assign(turn(vec3(n)).sub(n));
  });
  const end = z.end.toVar(), flank = z.flank.toVar();
  const deep: Cave = { k: z.cave.k.toVar(), at: z.cave.at.toVar(), half: z.cave.half.toVar() };
  const any = max(max(end, flank), deep.k);
  If((SHAPES.length && inp.extra ? max(any, inp.extra.slot.mul(BODY)) : any).greaterThan(0.001), () => {
    const { a, b } = frameOf(seed, z.back), A = a.toVar();
    const F: Frame = { hl: z.hl.toVar(), hw: z.hw.toVar(), end, flank, a: A, b: b.toVar(), bias: biasOf(inp, z.back, A).toVar(), bare: { on: z.bare.on.toVar(), low: z.bare.low.toVar(), high: z.bare.high.toVar(), deep: z.bare.deep.toVar() }, cave: deep, seed: seed.toVar() };
    if (SHAPES.length) { const B = bodyOf(inp, F.hl, F.hw); F.kept = dented(B).oneMinus().toVar(); F.more = [rolled.shape!(B), ...SHAPES.map((s) => s(B))]; }
    const q = vec3(p).toVar(), m = shove(q, F).toVar(), e = STEP;
    if (!TILTS) { move.assign(m); return; }
    const J = (x: number, y: number, w: number) => { const d = vec3(x, y, w); return shove(q.add(d.mul(e)), F).sub(m).div(e).add(d).toVar(); };
    const X = J(1, 0, 0), Y = J(0, 1, 0), Z = J(0, 0, 1), nn = normalize(n).toVar();
    move.assign(m);
    tilt.assign(normalize(cross(Y, Z).mul(nn.x).add(cross(Z, X).mul(nn.y)).add(cross(X, Y).mul(nn.z))).sub(nn));
  });
  if (POSES.length) {
    const B = bodyOf(inp, z.hl, z.hw);
    for (const s of POSES) { const o = s(at, n, B); move.addAssign(o.move); if (TILTS) tilt.addAssign(o.tilt); }
  }
  if (rides && RIDE_POSES.length && inp.extra?.ride) {
    const B = { ...bodyOf(inp, z.hl, inp.lean.w), extra: typeof rides === 'boolean' ? inp.extra.ride : { ...inp.extra.ride, slot: inp.extra.ride.slot.mul(rides) } };
    for (const s of RIDE_POSES) { const o = s(at, n, B); move.addAssign(o.move); if (TILTS) tilt.addAssign(o.tilt); }
  }
  return { move, tilt };
}

const lost = (v: N, bit: number) => step(LAMP_OUT, v).mul(bit);
function unpack(v: N, span: number) {
  const k = floor(v.div(span).add(0.002));
  return [k, v.sub(k.mul(span))];
}

export function wounds(inp: Instances, bare: N, slot?: N) {
  const ends = endsOf(inp), z = around(inp);
  const lamps = deadBits(slot && inp.extra, lost(ends.x, 1).add(lost(ends.y, 2)).add(lost(ends.z, 4)).add(lost(ends.w, 8)));
  const w: N = varying(gated(hurtVertex(inp), vec4(0), () => vec4(z.end, carryFlank(z.flank, z.cave, p), min(z.hl, 60).add(lamps.mul(64)), min(z.hw, 7).add(seedOf(inp).mul(64 * 8)))));
  const [L, hl] = unpack(w.z, 64), [k, hw] = unpack(w.w, 8);
  const pair = floor(L.add(0.5).div(4)), rear = step(0, p.z), both = mix(L.sub(pair.mul(4)), pair, rear);
  const r = step(1.5, both), l = both.sub(r.mul(2));
  const B = bandAt(bare), lostHere = B.on.mul(step(p.y, B.high)).mul(step(hl.sub(abs(p.z)), B.deep));
  const plain = max(mix(mix(l, r, step(0, p.x)), max(l, r), step(abs(p.x), 0.15)).mul(step(hl.sub(abs(p.z)), hl.mul(0.6))), lostHere);
  const own = inp.extra && slot, dead = own ? deadLens(plain, lostHere) : plain;
  const alive = own ? lensLight(plain.oneMinus(), lostHere) : dead.oneMinus();
  const lampsHere = () => If(w.z.greaterThan(0), () => { LAMP.assign(vec2(dead, alive)); });
  return { lampsHere, end: w.x, flank: flankOf(w.y), cave: caveAt(w.y), hl, hw, dead: LAMP.x, alive: LAMP.y, seed: k.div(64), bare, extra: inp.extra && slot ? inp.extra.carried(slot) : NO_EXTRA, ride: inp.extra?.rideAt && slot ? inp.extra.rideAt(slot) : null };
}
type Wounds = ReturnType<typeof wounds>;

const grads = (v: N) => [dFdx(v).toVar(), dFdy(v).toVar()];

function toView(ox: N, oy: N) {
  const [vx, vy] = grads(positionView);
  return (t: N) => {
    const k = float(1).div(max(length(ox), 1e-6)).toVar(), X = ox.mul(k).toVar(), Y = oy.mul(k).toVar();
    const aa = dot(X, X), ab = dot(X, Y), bb = dot(Y, Y), ta = dot(t, X), tb = dot(t, Y);
    const det = max(aa.mul(bb).sub(ab.mul(ab)), 1e-4);
    const i = bb.mul(ta).sub(ab.mul(tb)).div(det), j = aa.mul(tb).sub(ab.mul(ta)).div(det);
    return vx.mul(i).add(vy.mul(j)).mul(k);
  };
}

function zonesAt(w: Wounds) {
  const back = step(0, p.z), f = frameOf(w.seed, back), a = f.a.toVar(), b = f.b.toVar();
  const fromEnd = w.hl.sub(abs(p.z)).toVar(), fromSide = w.hw.sub(abs(p.x)).toVar();
  const ux = p.x.div(w.hw);
  const R = reachOf(w.hl, w.end);
  const near = fall(0.1, 1.1, abs(ux.sub(mix(-0.7, 0.7, a))).mul(w.hw)).max(fall(0.0, 0.8, abs(ux.sub(mix(0.8, -0.2, b))).mul(w.hw)).mul(0.8));
  const low = fall(1.15, 1.6, p.y);
  const eFold = fall(R.mul(0.45), R.mul(1.05), fromEnd).mul(smoothstep(0.05, 0.8, w.end)).mul(near.mul(0.4).add(0.7)).mul(low).toVar();
  const line = fall(0.1, 0.42, abs(p.y.sub(mix(0.45, 0.7, b))));
  const eRub = fall(0.15, w.end.mul(0.45).add(0.35), fromEnd).mul(smoothstep(0.02, 0.65, w.end)).mul(near.mul(0.75).add(0.45)).mul(line.mul(0.7).add(0.38)).mul(low);

  const cz = p.z.sign().mul(min(w.hl.mul(mix(0.28, 0.46, a)), 1.6)), cy = mix(0.52, 0.68, b);
  const wall = fall(0.15, 0.6, fromSide).mul(fall(0.95, 1.3, p.y));
  const du = p.z.sub(cz), dv = p.y.sub(cy);
  const fFold = fall(0.3, 1.25, length(vec2(du.div(mix(0.6, 1.1, w.flank)), dv.div(mix(0.28, 0.5, w.flank))))).mul(smoothstep(0.05, 0.7, w.flank)).mul(wall).toVar();
  const fRub = fall(0.5, 1.6, length(vec2(du.div(mix(0.7, 1.4, w.flank)), dv.div(mix(0.12, 0.24, w.flank))))).mul(smoothstep(0.02, 0.6, w.flank)).mul(wall);
  const caved = smoothstep(0.05, 0.6, w.cave).toVar();
  return ground(w, placed(w, { eFold, fFold: max(fFold, caved.mul(fall(0.3, 0.75, fromSide))), eRub: eRub.toVar(), fRub: fRub.mul(caved.mul(0.75).oneMinus()).toVar(), shift: vec2(w.seed.mul(7.3), back.mul(0.37)), skew: b.sub(0.5).mul(0.3) }));
}

function facing() {
  const n = abs(normalGeometry).toVar();
  return { side: n.x, up: n.y };
}

const BEND = property('vec4', 'crashBend'), MARK = property('vec4', 'crashMark');
const BARE = property('vec4', 'crashBare'), BARE2 = property('vec4', 'crashBare2');
const RELIEF = 0.62;

export interface Traces { fill(): void; bend: N; hollow: N; scuff: N; gouge: N; chip: N;   fold: N;   bare: { mask: N; color: N; rough: N; metal: N; ao: N } }

export function traces(w: Wounds, detail: boolean, rides: N = true): Traces {
  const fill = () => {
    BEND.assign(vec4(0)); MARK.assign(vec4(0)); BARE.assign(vec4(0)); BARE2.assign(vec4(0.8, 0, 1, 0));
    HURT.assign(0); LAMP.assign(vec2(0, 1));
    fillLens(w);
    const [gx, gy] = grads(p), view = detail ? toView(gx, gy) : null;
    clearPaint(gx, gy); beforeGround(gx, gy);
    If((MARKS.length ? max(max(w.end, w.flank), w.extra.slot) : max(w.end, w.flank)).greaterThan(0.01), () => {
      HURT.assign(1);
      const Z = zonesAt(w), F = facing(), fold = saturate(max(Z.eFold, Z.fFold)).toVar(), rub = saturate(max(Z.eRub, Z.fRub)).toVar();
      const onSide = step(0.62, F.side).toVar(), crushed = step(Z.fFold, Z.eFold).toVar();
      const S = 1 / 1.6;
      const over = (v: N) => vec2(v.x, v.y.mul(0.55).add(v.z.mul(0.85)));
      const map = (v: N): N => mix(over(v), mix(vec2(v.z, v.y), vec2(v.y.mul(0.8).add(v.z.mul(0.6)), v.z.mul(0.8).sub(v.y.mul(0.6)).mul(0.7)), crushed), onSide).mul(S);
      const r = vec3(0).toVar();
      If(fold.greaterThan(0), () => {
        r.assign(signed(readSheet(SHEET.relief, map(p).add(Z.shift), map(gx), map(gy))));
        if (view) {
          const lean = mix(vec3(r.x, r.y.mul(0.55), r.y.mul(0.85)), mix(vec3(0, r.y, r.x), vec3(0, r.x.mul(0.8).sub(r.y.mul(0.6)), r.x.mul(0.6).add(r.y.mul(0.8))).mul(0.7), crushed), onSide);
          BEND.xyz.assign(view(lean.mul(fold.mul(RELIEF))));
        }
      });

      const A = 1 / 1.4;
      const lay = (v: N, k: N): N => mix(mix(vec2(v.x, v.y), vec2(v.z, v.x), k), vec2(v.z, v.y), onSide).mul(A);
      const lid = step(0.6, F.up).toVar();
      const laid = (v: N): N => { const l = lay(v, lid); return vec2(l.x, l.y.add(l.x.mul(Z.skew))); };
      const worn = vec3(0).toVar();
      If(rub.greaterThan(0.08).or(fold.greaterThan(0.25)), () => {
        const q = laid(p).add(Z.shift).toVar(), mx = laid(gx).toVar(), my = laid(gy).toVar();
        const m = (detail ? max(readSheet(SHEET.abrasion, q, mx, my), readSheet(SHEET.abrasion, q.mul(vec2(-0.8, 0.8)).add(vec2(0.37, 0.11)), mx.mul(0.8), my.mul(0.8)).mul(0.65)) : readSheet(SHEET.abrasion, q, mx, my)).toVar();
        const cut = float(1).sub(rub).mul(0.7).add(0.1).toVar(), on = smoothstep(0.08, 0.4, rub);
        const scuff = smoothstep(cut.add(0.1), cut.add(0.55), m.x).mul(on);
        const crest = saturate(r.z.mul(2.5)).mul(fold);
        const gouge = smoothstep(cut, cut.add(0.22), m.y.mul(1.15).add(crest.mul(rub).mul(0.25))).mul(on);
        const chip = smoothstep(cut.add(0.25), cut.add(0.4), m.z.add(crest.mul(0.35)).add(fold.mul(0.08).sub(0.12))).mul(smoothstep(0.25, 0.6, max(rub, fold)));
        worn.assign(vec3(scuff, gouge, chip));
      });
      const scuff = worn.x, gouge = worn.y, chip = worn.z;
      let M: Marks = { fold, scuff, gouge, chip, hollow: r.z.mul(fold) };
      M = rolled.marks!(M, w, detail);
      for (const s of MARKS) M = s(M, w, detail);
      M = relief(M, w, gx, gy, view, BEND.xyz);
      BEND.w.assign(M.hollow);
      MARK.assign(vec4(M.scuff, M.gouge, M.chip, M.fold));
      If(w.bare.greaterThan(0.5), () => {
        const o = bared(w.bare, w.hl, w.hw, w.extra);
        BARE.assign(vec4(o.color, o.mask)); BARE2.assign(vec4(o.rough, o.metal, o.ao, 0));
      });
    });
    if (rides && RIDE_MARKS.length && w.ride) If((typeof rides === 'boolean' ? w.ride.slot : w.ride.slot.mul(rides)).greaterThan(0.5), () => {
      HURT.assign(1);
      let M: Marks = { fold: float(0), scuff: float(0), gouge: float(0), chip: float(0), hollow: float(0) };
      const W = { ...w, extra: w.ride! };
      for (const s of RIDE_MARKS) M = s(M, W, detail);
      BEND.w.assign(M.hollow);
      MARK.assign(vec4(M.scuff, M.gouge, M.chip, M.fold));
    });
    w.lampsHere();
  };
  return { fill, bend: BEND.xyz, hollow: saturate(BEND.w.mul(-2.5)), scuff: MARK.x, gouge: MARK.y, chip: MARK.z, fold: MARK.w, bare: { mask: BARE.w, color: BARE.xyz, rough: BARE2.x, metal: BARE2.y, ao: BARE2.z } };
}

export function shards(w: Wounds) {
  return Fn(() => {
    const q = vec2(p.x.add(p.z), p.y).mul(2.2), [gx, gy] = grads(q), out = vec2(1, 0).toVar();
    If(w.dead.mul(plainLens(w.extra)).greaterThan(0.5), () => {
      const big = readSheet(SHEET.tempered, q.mul(0.35), gx.mul(0.35), gy.mul(0.35)).toVar();
      const s = signed(big.yz);
      const gone = smoothstep(0.1, 0.25, s.x.add(s.y.mul(0.6)));
      out.assign(vec2(float(1).sub(gone.mul(0.8)), max(big.x.mul(0.6), saturate(s.y).mul(0.5)).mul(gone.oneMinus())));
    });
    return out;
  })();
}

const pane: N = attribute('vcol', 'vec3'), spot: N = attribute('uv', 'vec2'), slot: N = attribute('surf', 'vec4');
const SPAN = 0.85;

export function fracture(inp: Instances) {
  const { flanks } = inp, ends = endsOf(inp), seed = seedOf(inp).mul(11).toVar();
  const is = (k: number): N => step(abs(pane.x.sub(k)), 0.5).toVar();
  const front = is(PANE.front), rear = is(PANE.rear), side = is(PANE.side);
  const r = (i: number) => hash(seed.add(i * 1.37));
  const lean = ends.y.sub(ends.x), dir = sign(lean.add(r(0).sub(0.5).mul(0.15)).add(0.001)).toVar();
  const half = pane.yz;
  const a = vec2(dir.mul(mix(0.15, 0.6, r(1))), mix(-0.45, 0.35, r(2))).toVar();
  const b = vec2(max(min(a.x.sub(dir.mul(mix(0.7, 1.0, r(3)))), 0.75), -0.75), mix(-0.55, 0.45, r(4)));
  const mid = floor(p.z.sub(spot.x).mul(8).add(0.37)).div(8).toVar();
  const own = seed.add(side.mul(mid.mul(3.1).add(p.x.sign().mul(1.7)))).add(rear.mul(9)).toVar();
  const c = vec2(hash(own), hash(own.add(2.3))).sub(0.5).mul(vec2(1.0, 0.9));

  const fore = max(ends.x, ends.y), aft = max(ends.z, ends.w);
  const back = smoothstep(-0.6, 0.6, mid);
  const beside = mix(mix(flanks.x, flanks.y, back), mix(flanks.z, flanks.w, back), step(0, p.x)).toVar();
  const worst = mix(max(flanks.x, flanks.y), max(flanks.z, flanks.w), step(0, p.x));
  const flank = max(beside.mul(1.1), worst.mul(0.75));
  const grow = (v: N, from: number) => step(from, v).mul(smoothstep(from, 0.95, v).mul(0.75).add(0.25));
  const hit = grow(fore, GLASS_CRACKS).mul(front).add(grow(aft, GLASS_CRACKS).mul(rear)).add(grow(flank, 0.45).mul(side)).toVar();
  const size = max(float(1), half.x.div(0.85));
  const turn = r(5).mul(6.2832);
  const other = b.sub(a).mul(half);
  const at = mix(c, a, front).mul(half);
  const bit = max(slot.x, 1), k = floor(goneOf(inp).div(bit).add(0.01)).toVar();
  const out = k.sub(floor(k.mul(0.5).add(0.01)).mul(2)).mul(step(0.5, slot.x)).toVar();

  const [v0, v1] = gatedPair('crashPane', hurtVertex(inp), () => windows(inp.extra, seedOf(inp), out, [mix(vec4(spot.sub(at), hit, front.add(max(rear, side).mul(2)).mul(step(0.01, hit))), vec4(slot.w, spot.y.div(half.y), half.x, 3), out),
    mix(mix(vec4(half.x.add(half.y), hash(own.add(4.1)), 0, 0), vec4(other, turn, size), front), vec4(spot, r(6), 0), out)])).map((v) => varying(v));
  return { at: v0.xy, hit: v0.z, kind: v0.w, more: v1 };
}

const CRACK = property('vec4', 'crashCrack'), HOLE = property('float', 'crashHole');

const contrast = (d: N) => mix(1.05, 2.8, smoothstep(0.0012, 0.006, d));

export function cracks(f: ReturnType<typeof fracture>) {
  const fill = () => {
    CRACK.assign(vec4(0)); HOLE.assign(0);
    const [gx, gy] = grads(f.at), view = toView(vec3(gx, 0), vec3(gy, 0));
    If(f.kind.greaterThan(0.5), () => {
      const d = length(gx).toVar();
      const thin = contrast(d);
      If(f.kind.greaterThan(FIRST_KIND), () => drawWindows(f, gx, gy, view, CRACK, HOLE)).ElseIf(f.kind.lessThan(1.5), () => {
        const hit = (o: N, ang: N, reach: N, shown: N, amp: N) => {
          const cs = cos(ang), sn = sin(ang), k = float(0.5).div(reach).toVar();
          const rot = (v: N) => vec2(v.x.mul(cs).sub(v.y.mul(sn)), v.x.mul(sn).add(v.y.mul(cs))).mul(k);
          const q = rot(o).toVar(), rr = length(q).mul(2).toVar(), dir = q.div(max(rr.mul(0.5), 1e-4));
          const lobe = float(1).add(dir.x.mul(dir.y).mul(0.5)).add(dir.x.mul(0.12));
          const lim = shown.mul(lobe);
          const on = fall(lim.mul(0.8), lim.add(0.001), rr).mul(step(rr, 0.98)).mul(amp).toVar();
          const t = readSheet(SHEET.laminate, q.add(0.5), rot(gx).mul(0.7), rot(gy).mul(0.7)).toVar();
          const s = signed(t.yz);
          const back = vec2(s.x.mul(cs).add(s.y.mul(sn)), s.y.mul(cs).sub(s.x.mul(sn)));
          return { cover: t.x.mul(on), tilt: back.mul(on) };
        };
        const R = f.more.w.mul(SPAN);
        const one = hit(f.at, f.more.z, R, f.hit.mul(0.95).add(0.12), float(1));
        const two = hit(f.at.sub(f.more.xy), f.more.z.add(2.4), R.mul(0.6), smoothstep(0.62, 1, f.hit).mul(0.65).add(0.2), step(0.62, f.hit));
        const cover = max(one.cover, two.cover);
        CRACK.assign(vec4(view(vec3(one.tilt.add(two.tilt).mul(0.35), 0)), saturate(cover.mul(thin))));
      }).ElseIf(f.kind.greaterThan(2.5), () => {
        const m = f.more.xy, T = 1 / 0.3, m1 = gx.mul(f.hit).mul(T).toVar(), m2 = gy.mul(f.hit).mul(T).toVar();
        const uv = m.mul(T).add(f.more.z.mul(7)).toVar();
        const fine = readSheet(SHEET.tempered, uv, m1, m2).toVar(), coarse = signed(readSheet(SHEET.tempered, uv.mul(0.22), m1.mul(0.22), m2.mul(0.22)).yz).toVar();
        const e = abs(f.at), q = e.mul(e), edge = q.x.mul(e.x).add(q.y.mul(e.y)).pow(1 / 3);
        const tongue = fine.y.sub(0.5).mul(0.05).add(coarse.x.mul(0.12)).add(sin(m.x.mul(7).add(m.y.mul(5)).add(f.more.z.mul(9))).mul(0.04));
        const rim = step(float(0.9).add(tongue), edge).toVar();
        HOLE.assign(rim.oneMinus());
        const grit = mix(fine.x, float(0.2), smoothstep(0.004, 0.012, length(m1)));
        CRACK.assign(vec4(view(vec3(signed(fine.yz).mul(0.2).mul(rim), 0)), rim.mul(grit.mul(0.4).add(0.05))));
      }).Else(() => {
        const reach = f.hit.mul(f.more.x).mul(1.7).toVar(), T = 1 / 0.28;
        const uv = f.at.mul(T).add(f.more.y.mul(5));
        const t = readSheet(SHEET.tempered, uv, gx.mul(T), gy.mul(T)).toVar();
        const s = signed(t.yz).toVar();
        const on = fall(reach.mul(0.75), reach, length(f.at).add(s.x.mul(0.12))).toVar();
        const o = length(f.at).toVar(), dirn = f.at.div(max(o, 1e-3));
        const rings = sin(o.mul(38).add(s.y.mul(3))).mul(0.5).add(0.5).mul(0.4).mul(fall(0.1, 0.6, o));
        const spokes = saturate(sin(dirn.x.mul(11).add(dirn.y.mul(7)).add(f.more.y.mul(9)))).pow(6);
        const dense = fall(0.0, 0.45, o).mul(0.8).add(rings).add(spokes.mul(0.5).mul(fall(0.2, 0.8, o))).add(0.35);
        const haze = mix(saturate(t.x.mul(0.9)).mul(0.45), float(0.16), smoothstep(0.003, 0.009, d)).mul(dense).mul(s.x.mul(0.6).add(1));
        CRACK.assign(vec4(view(vec3(s.mul(on).mul(0.12), 0)), saturate(haze.mul(on))));
      });
    });
  };
  return { fill, bend: CRACK.xyz, cover: CRACK.w, left: HOLE.oneMinus() };
}
export const glazeLeft = HOLE.oneMinus();
export const glint = CRACK.w.mul(0.9).add(saturate(length(CRACK.xyz).mul(4)).mul(CRACK.w).mul(0.8));

const leant = new Map<N, N[]>();

export function mar(m: THREE.MeshStandardNodeMaterial, fill: () => void, bend: N | null, own?: { base: N; coat: boolean }) {
  const mat = m as N, diffuse = mat.setupDiffuseColor.bind(mat), key = mat.customProgramCacheKey.bind(mat);
  mat.setupDiffuseColor = (b: N) => { fill(); diffuse(b); };
  if (own) {
    mat.customProgramCacheKey = () => `${key()}:mar${bend ? 3 : 0}`;
    if (!bend) return;
    let n = leant.get(own.base);
    if (!n) leant.set(own.base, (n = [normalize(vec3(own.base).add(bend)), normalize(vec3(normalView).add(bend))]));
    mat.normalNode = n[0];
    if (mat.isMeshPhysicalNodeMaterial) mat.clearcoatNormalNode = n[own.coat ? 0 : 1];
    return;
  }
  mat.customProgramCacheKey = () => `${key()}:mar${bend ? (mat.normalMap ? 2 : 1) : 0}`;
  if (!bend) return;
  let n = leant.get(bend);
  if (!n) leant.set(bend, (n = [normalView, materialNormal, materialClearcoatNormal].map((b) => normalize(vec3(b).add(bend)))));
  mat.normalNode = n[mat.normalMap ? 1 : 0];
  if (mat.isMeshPhysicalNodeMaterial) mat.clearcoatNormalNode = n[mat.clearcoatNormalMap ? 2 : 0];
}
