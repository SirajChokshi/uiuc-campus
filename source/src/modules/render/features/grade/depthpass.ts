import type { Graph } from '../../features.ts';
import { T, If, float, mix, max, min, clamp, smoothstep, abs, select, uf, type N } from '../../tsl.ts';
import { MOVER } from '../ao/tag.ts';
import { DEPTH } from './depth.ts';
import { GREY } from './model.ts';

const limit = (x: N, most: number): N => { const v = float(x).toVar(); return v.mul(T.inverseSqrt(v.mul(v).mul(1 / (most * most)).add(1))); };
const floorOf = (mid: N): N => min(mid.sub(DEPTH.spread), DEPTH.floor);

export class DepthPass {
  readonly amount = uf(0);
  readonly rate = uf(1);
  readonly keep = uf(1);
  strength = 1;
  private g?: Graph;
  out: { toe: N; mid: N } | null = null;
  deepen: ((c: N, st: N) => N) | null = null;
  widen: ((k: number) => void) | null = null;

  attach(g: Graph) { this.g = g; owned.set(g, this); next = this; }
  get tag(): N { return this.g?.buf.indirect; }
  get normal(): N { return this.g?.buf.normal; }

  room(st: N): N {
    const G = this.g?.buf.indirect;
    if (!G) return float(1);
    const t = G.sample(this.g!.S.snap(st)).toVar();
    const person = T.step(t.a, 1 - (MOVER - 0.5) / 2048).mul(T.step(0.75, t.a));
    return max(person, T.step(t.r, -0.5)).mul(-0.95).add(1);
  }

  person(st: N): N {
    const G = this.g?.buf.indirect;
    if (!G) return float(0);
    const a = G.sample(this.g!.S.snap(st)).a.toVar();
    return T.step(a, 1 - (MOVER - 0.5) / 2048).mul(T.step(0.75, a));
  }

  lean(l: N): N { return T.exp2(clamp(l, -3.5, 3).mul(-DEPTH.lean)); }

  low(s: N, n: number): N { return T.log2(max(s.div(n), 1e-4)).div(-DEPTH.lean); }

  toe(s: N, n: N, now: N, ev: N, old: N, snap: N): N {
    const low = s.div(max(n, 1e-4)).add(ev).sub(GREY + DEPTH.under);
    const goal = clamp(low.sub(floorOf(now.add(ev).sub(GREY))).mul(DEPTH.share), 0, DEPTH.most).mul(this.keep).toVar();
    const was = max(old.sub(1), 0).toVar(), gap = goal.sub(was).toVar();
    const stride = min(max(abs(gap).mul(this.rate), 1 / 512), abs(gap));
    return select(snap.greaterThan(0.5).or(old.lessThan(0.5)), goal, was.add(T.sign(gap).mul(stride)));
  }

  shift(l: N, a: N, toe: N, mid: N, around: N, plain: N, person: N, up: N): N {
    const D = DEPTH, top = mid.add(D.pivot).toVar(), low = min(floorOf(mid).add(toe.div(D.share)), top.sub(1)).toVar(), x = mix(a, l, D.own).toVar();
    const dim = smoothstep(D.dim[0], D.dim[1], mid.sub(a)).toVar();
    const floor = smoothstep(0.7, 0.9, up), soffit = smoothstep(0.3, 0.7, up.negate());
    const down = toe.mul(smoothstep(low, top, x).oneMinus()).mul(mix(float(D.below), float(1), smoothstep(low.sub(1.8), low.sub(0.2), x))).mul(dim.mul(D.dimLeft - 1).add(1)).mul(plain.mul(D.plainToe - 1).add(1)).mul(soffit.mul(D.soffit - 1).add(1));
    const d = l.sub(mix(a, around, D.broad)).toVar(), d2 = d.mul(d).toVar(), e2 = d2.div(D.edge * D.edge).toVar();
    const spare = mix(float(D.spareLeft), float(1), smoothstep(D.spare[0], D.spare[1], l)).mul(dim.mul(-0.5).add(1)).toVar();
    const lift = smoothstep(D.pale[0], D.pale[1], l.add(toe.mul(D.paleEarly / D.most))).oneMinus().toVar();
    const crisp = limit(d.mul(D.crisp).mul(d2.div(d2.add(D.faint * D.faint))), D.crispMost).div(e2.mul(e2).add(1)).mul(select(d.lessThan(0), spare.mul(toe.mul((D.crispDown - 1) / D.most).add(1)), lift)).mul(floor.mul(D.floors - 1).add(1));
    const firm = limit(x.sub(mid).mul(select(x.greaterThan(mid), D.firmUp * D.firm, D.firm)), D.firmMost).mul(select(x.lessThan(mid), spare, lift)).toVar();
    const hold = limit(max(mix(a, l, D.holdOwn).add(firm).sub(D.hold), 0).mul(D.holdShare), D.holdMost);
    const shaped = crisp.add(firm).mul(plain.oneMinus()).sub(hold).sub(down).toVar();
    const eased = select(shaped.lessThan(0), limit(shaped, D.deepest), shaped).toVar();
    return mix(eased, max(eased, 0).mul(D.people), person);
  }
}

export function withDepth(out: N, pass: DepthPass, shift: () => N) {
  If(pass.amount.greaterThan(0), () => { out.addAssign(shift().mul(pass.amount)); });
  return out;
}

const owned = new WeakMap<object, DepthPass>();
let next: DepthPass | null = null;

export const depthFor = (key: object) => owned.get(key);
export const depthNext = () => { const d = next; next = null; return d ?? undefined; };
