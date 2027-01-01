import * as TSL from 'three/tsl';

type N = any;
const { vec3, mix, max, smoothstep, exp } = TSL as N;

export interface SettleIn { shore: N; foot: N; hard: N; pool: N; mid: N; fine: N; cover: N; top: N; bed: N; vol: N }

export function settleShore(e: SettleIn) {
  const soft = max(e.hard, e.pool).oneMinus().toVar();
  const d = e.shore.add(e.mid.y.sub(0.5).mul(0.2)).add(e.fine.x.sub(0.5).mul(0.12)).toVar();
  const shade = exp(max(d, 0).div(0.7).negate()).mul(soft).mul(0.45).oneMinus().toVar();
  e.bed.mulAssign(shade); e.vol.mulAssign(mix(1, shade, 0.5));
  const bare = smoothstep(0.35, 0.65, e.mid.x);
  const film = smoothstep(-0.05, max(0.16, e.foot.mul(1.5)), d).toVar();
  const mud = film.oneMinus().mul(soft).mul(bare).mul(0.7).toVar();
  e.top.assign(mix(e.top, vec3(0.05, 0.042, 0.03).mul(e.fine.w.mul(0.6).add(0.7)), smoothstep(e.cover, e.cover.add(0.1), mud)));
  e.cover.assign(max(e.cover, mud));
}
