import * as TSL from 'three/tsl';
import { bandAt, sink } from '../../bugdrive/stripped.ts';
import { MARK } from '../../dooranim/mark.ts';
import { RIG } from '../../mesh.ts';
import type { Shading } from '../shading.ts';
import { SLOT } from '../state.ts';
import { BAY, BAY_MARK, BEAM_AT, BEAM_MARK, BAND_AT, DOORS_AT, MOUNT_LEN, MOUNT_LEAN, MOUNT_TALL, MOUNT_X, MOUNT_Y, MOUNT_Z, type Field } from './bits.ts';

type N = any;
const { abs, attribute, float, floor, If, max, mix, positionGeometry: p, select, smoothstep, step, vec3 } = TSL as N;
const rig: N = attribute('rig', 'vec4');

const div = (v: N, k: number): N => floor(v.add(0.5).div(k));
const low = (v: N, k: number): N => v.sub(div(v, k).mul(k));
const bit = (v: N, k: number): N => low(k > 1 ? div(v, k) : v, 2);

function fields(v: N, fs: Field[]): N[] {
  let k = 1;
  return fs.map(([o, s, n]) => { const q = low(k > 1 ? div(v, k) : v, 2 ** n); k *= 2 ** n; return q.mul(s).add(o); });
}

const STUB = 0.55;

export const shading: Shading = {
  shape(b) {
    const W = low(floor(b.extra.read(SLOT.debris).w.add(0.5)).toVar(), BEAM_AT).toVar(), on = step(0.5, W).toVar();
    const [z0, len, hw] = fields(W, BAY).map((v) => v.toVar());
    return (q, move) => {
      const ax = abs(q.x), along = q.z.sub(z0);
      const open = smoothstep(hw, hw.add(0.35), ax).oneMinus().mul(smoothstep(len, len.add(0.3), along).oneMinus()).mul(on);
      return vec3(move.x, move.y.sub(max(move.y, 0).mul(open).mul(0.7)), move.z);
    };
  },
  marks(m) {
    const k = step(rig.y, BAY_MARK + 0.5).mul(step(rig.w, 0.5)).oneMinus().toVar();
    return { fold: m.fold.mul(k), scuff: m.scuff.mul(k), gouge: m.gouge.mul(k), chip: m.chip.mul(k), hollow: m.hollow.mul(k) };
  },
  pose(at, _n, b) {
    const move = vec3(0).toVar();
    If(b.extra.slot.greaterThan(0.5), () => {
      const D = b.extra.read(SLOT.debris).toVar(), X = floor(D.x.add(0.5)).toVar(), rig = b.rig;
      If(X.greaterThan(0.5), () => {
        const body = step(rig.w, 0.5).add(step(abs(rig.w.sub(RIG.door)), 0.5)).toVar();
        const right = step(0, p.x);

        const more = div(X, BAND_AT).toVar();
        If(more.greaterThan(0.5), () => { move.addAssign(sink(bandAt(more), p, b.hl, b.hw).mul(body)); });

        If(mix(bit(X, 1), bit(X, 2), right).mul(body).greaterThan(0.5), () => {
          const [x, lean, y0] = fields(floor(D.y.add(0.5)).toVar(), [MOUNT_X, MOUNT_LEAN, MOUNT_Y]);
          const [z0, len, tall] = fields(floor(D.z.add(0.5)).toVar(), [MOUNT_Z, MOUNT_LEN, MOUNT_TALL]);
          const root = x.add(lean.mul(p.y.sub(y0))).toVar(), cy = y0.add(tall.mul(0.5)), cz = z0.add(len.mul(0.5));
          const inside = step(root, abs(p.x)).mul(step(abs(p.y.sub(cy)), tall.mul(0.5))).mul(step(abs(p.z.sub(cz)), len.mul(0.5)));
          const to = vec3(root.mul(p.x.sign()), mix(cy, p.y, STUB), mix(cz, p.z, STUB));
          move.addAssign(to.sub(p).mul(inside));
        });

        const doors = low(div(X, DOORS_AT), 16).toVar();
        If(doors.greaterThan(0.5), () => {
          const hinged = step(abs(rig.w.sub(RIG.door)), 0.5).mul(step(0.2, abs(rig.y)));
          const marked = step(rig.w, 0.5).mul(step(MARK - 0.5, rig.y)).mul(step(rig.y, MARK + 3.5));
          const i = select(hinged.greaterThan(0.5), step(0, rig.x), floor(rig.y.sub(MARK).add(0.5)));
          const k = float(1).add(step(0.5, i)).add(step(1.5, i).mul(2)).add(step(2.5, i).mul(4));
          const gone = low(floor(doors.add(0.5).div(k)), 2).mul(hinged.add(marked));
          move.assign(mix(move, vec3(rig.x, 0.6, rig.z).sub(at), gone));
        });
      });
      If(step(abs(rig.y.sub(BEAM_MARK)), 0.5).mul(step(rig.w, 0.5)).greaterThan(0.5), () => {
        move.assign(vec3(0, 0, rig.z.mul(p.z.sign()).negate()).sub(sink(bandAt(floor(rig.x.add(0.5))), p, b.hl, b.hw)));
      });
    });
    return { move, tilt: vec3(0) };
  },
};
