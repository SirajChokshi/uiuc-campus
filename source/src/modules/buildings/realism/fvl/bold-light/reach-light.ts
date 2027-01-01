import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { TslNode as N } from '../../../../materials/api.ts';
import { WORD } from './flag-bits.ts';
import { ALL, RETURN, WHOLE } from './reach.ts';
import { AT, BEHIND, MARGIN, PLAIN, ROWS, SLABS, rows, table } from './reach-table.ts';

const T: N = TSL;
const { If, Loop, float, int, vec2, abs, min, floor, clamp, dot, smoothstep } = T;

export const FADE = 1.5;

if (!rows.length) for (let i = 0; i < ROWS; i++) rows.push(new THREE.Vector4().fromArray(table, i * 4));
const U = T.uniformArray(rows, 'vec4').setGroup(T.renderGroup);

const clearOf = (flags: N): N => T.Fn(() => {
  const open = float(1).toVar(), plain = float(0).toVar();
  If(int(flags.add(0.5)).bitAnd(int(WORD.host)).notEqual(int(0)), () => {
    open.assign(0);
    const P = T.positionWorld.toVar(), Ng = T.normalWorldGeometry.toVar();
    const q = P.xz.sub(Ng.xz.mul(BEHIND)).toVar(), head = U.element(int(0)).toVar();
    const s = int(clamp(floor(dot(q, head.zw).sub(head.x).mul(head.y)), 0, SLABS - 1)).toVar();
    const pair = U.element(s.shiftRight(int(1)).add(int(AT.slab))).toVar();
    const run = vec2(T.select(s.bitAnd(int(1)).equal(int(0)), pair.xy, pair.zw)).toVar();
    const best = float(-MARGIN).toVar(), top = float(WHOLE).toVar(), code = int(ALL).toVar(), pick = int(AT.host).toVar();
    Loop({ start: int(run.x), end: int(run.y), type: 'int', name: 'hostRef' }, ({ hostRef: j }: N) => {
      const i = j.mul(int(2)).add(int(AT.host)).toVar();
      const a = U.element(i).toVar(), b = U.element(i.add(int(1))).toVar();
      const d = q.sub(a.xy), off = abs(vec2(dot(d, a.zw), d.y.mul(a.z).sub(d.x.mul(a.w))));
      const depth = min(b.x.sub(off.x), b.y.sub(off.y)).toVar();
      If(depth.greaterThan(best), () => { best.assign(depth); top.assign(b.z); code.assign(int(b.w.add(0.5))); pick.assign(i); });
    });
    plain.assign(T.select(code.bitAnd(int(PLAIN)).notEqual(int(0)), float(1), float(0)));
    If(top.lessThan(WHOLE / 2), () => {
      const a = U.element(pick).toVar(), b = U.element(pick.add(int(1))).toVar(), sides = code.bitAnd(int(ALL)).toVar();
      const turn = (d: N): N => vec2(dot(d, a.zw), d.y.mul(a.z).sub(d.x.mul(a.w)));
      const l = turn(P.xz.sub(a.xy)).toVar(), n = turn(Ng.xz).toVar(), room = b.xy.sub(abs(l)).toVar();
      const side = (bit: number, face: N, back: N, across: N): N => sides.bitAnd(int(bit)).notEqual(int(0))
        .and(face.greaterThan(0.5).or(back.lessThan(RETURN.deep).and(across.greaterThan(RETURN.inset)).and(face.greaterThan(-0.5))));
      const on = sides.equal(int(ALL)).or(side(1, n.x, b.x.sub(l.x), room.y)).or(side(2, n.x.negate(), b.x.add(l.x), room.y))
        .or(side(4, n.y, b.y.sub(l.y), room.x)).or(side(8, n.y.negate(), b.y.add(l.y), room.x));
      open.assign(T.select(on, smoothstep(top, top.add(FADE), P.y), float(1)));
    });
  });
  return vec2(open, open.max(plain.oneMinus()));
})();

const shares = new WeakMap<object, N>();

export function limitHost(flags: N): N {
  const open = clearOf(flags);
  const word = float(T.select(open.x.greaterThanEqual(0.5), float(int(flags.add(0.5)).bitAnd(int(0x7fffff ^ WORD.host))), flags));
  shares.set(word, open);
  return word;
}

export const clearOfModels = (flags: N): N => shares.get(flags)?.x ?? float(T.select(int(flags.add(0.5)).bitAnd(int(WORD.host)).equal(int(0)), float(1), float(0)));

export const liftShare = (flags: N): N => shares.get(flags)?.y ?? float(1);
