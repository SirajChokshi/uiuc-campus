import type { Host } from '../../features.ts';
import { T, If, max, min, mix, pow, smoothstep, uf, type N } from '../../tsl.ts';

export const AUTHORED_AO = {
  near: 1.8, nearSide: 1.5, nearPale: 0.95,
  wide: 0.8, wideSide: 0.8, widePale: 0.3,
  nearReach: 0.6, nearReachPale: 0.45,
  wideReach: 1.2, wideReachPale: 0.8,
  crease: 1.6,
  fill: 1,
  wideThick: 0.1, wideGrow: 0.5,
  most: 0.42, mostDark: 0.3, mostPale: 0.25,
};

const USUAL = { near: 0.6, wide: 0.3, fill: 0.5 };

const authoredAo: { on: boolean } = ((globalThis as N).__aoauthored ??= { on: true });

export const authoredHere = (h: Pick<Host, 'state' | 'ctx'>) => !!h.state.indoors && !!h.ctx.services.interiors?.heroGrade;

export const baked = (tag: N): N => T.step(0.25, tag).mul(T.step(tag, 0.75));

export function surfaceOf(alb: N, up: N) {
  const l = T.luminance(alb).toVar(), top = max(alb.r, max(alb.g, alb.b)).toVar(), low = min(alb.r, min(alb.g, alb.b));
  const grey = smoothstep(0.2, 0.45, top.sub(low).div(max(top, 0.01))).oneMinus();
  const floor = smoothstep(0.6, 0.85, up).toVar(), ceiling = smoothstep(0.3, 0.7, up.negate());
  const pale = max(smoothstep(0.3, 0.5, l).mul(grey), ceiling).mul(floor.oneMinus()).toVar();
  return { floor, pale, dark: smoothstep(0.05, 0.16, l).oneMinus().toVar() };
}

export class AuthoredAO {
  readonly on: N = uf(0);
  readonly fill: N = uf(USUAL.fill);
  private h: Host;
  private was = false;

  constructor(h: Host) {
    this.h = h;
    const q = h.ctx.config.params?.get('aoauthored');
    if (q === 'off' || q === '0') authoredAo.on = false;
  }

  update(k: number) {
    if (this.h.state.indoors) this.was = authoredHere(this.h);
    this.on.value = this.was && authoredAo.on ? k : 0;
    this.fill.value = USUAL.fill + (AUTHORED_AO.fill - USUAL.fill) * this.on.value;
  }

  nearReach(usual: N, mine: N, pale: N): N { return mix(usual, mix(AUTHORED_AO.nearReach, AUTHORED_AO.nearReachPale, pale), mine.mul(this.on)); }

  crease(usual: N, mine: N): N { return mix(usual, usual.mul(AUTHORED_AO.crease), mine.mul(this.on)); }

  reach(usual: N, mine: N, pale: N): N { return mix(usual, mix(AUTHORED_AO.wideReach, AUTHORED_AO.wideReachPale, pale), mine.mul(this.on)); }

  thick(mine: N): N { return mix(0.2, AUTHORED_AO.wideThick, mine.mul(this.on)); }
  grow(mine: N): N { return mix(1.2, AUTHORED_AO.wideGrow, mine.mul(this.on)); }

  shape(vis: N, o1: N, o2: N, power: N, where: () => [N, N, N]) {
    If(this.on.greaterThan(0).and(max(o1, o2).greaterThan(0.002)), () => {
      const [tag, alb, up] = where(), { floor, pale, dark } = surfaceOf(alb, up);
      const a = o1.mul(mix(mix(AUTHORED_AO.nearSide, AUTHORED_AO.near, floor), AUTHORED_AO.nearPale, pale).mul(1 / USUAL.near)).toVar();
      const b = o2.mul(mix(mix(AUTHORED_AO.wideSide, AUTHORED_AO.wide, floor), AUTHORED_AO.widePale, pale).mul(1 / USUAL.wide)).toVar();
      const e = max(a, b).add(min(a, b).mul(0.5)).toVar();
      const most = mix(mix(AUTHORED_AO.most, AUTHORED_AO.mostDark, dark), AUTHORED_AO.mostPale, pale);
      const q = e.div(most).toVar();
      const soft = e.mul(T.inverseSqrt(q.mul(q).add(1)));
      const usual = min(max(o1, o2).add(min(o1, o2).mul(0.6)), 0.95);
      vis.assign(mix(vis, pow(max(soft, usual).oneMinus(), power), baked(tag).mul(this.on)));
    });
  }
}
