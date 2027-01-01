import { If, float, vec3, uf, type N } from './tsl.ts';



export const inroomPost = {
  on: false,
  live: { grade: uf(1), ao: uf(1), ssr: uf(1) } as Record<'grade' | 'ao' | 'ssr', N>,
  stats: { rested: 0 },
};

export function idleShift(look: N, shift: (c: N, st: N) => N, c: N, st: N): N {
  const out = float(0).toVar();
  If(look.amount.greaterThan(0).or(inroomPost.live.grade.lessThan(0.5)), () => { out.assign(shift(c, st)); });
  return out;
}

export function restLook(look: N) {
  const run = look.amount.value > 0 || inroomPost.live.grade.value < 0.5;
  if (look.map) look.map.autoUpdate = run;
  if (look.local?.grid) look.local.grid.autoUpdate = run;
  if (!run) inroomPost.stats.rested++;
}

export function eitherCurve(preview: N, film: () => N, shown: () => N, blend: (s: N, seen: N) => N): N {
  const s = vec3(0).toVar();
  If(preview.greaterThanEqual(1).and(inroomPost.live.grade.greaterThan(0.5)), () => { s.assign(shown()); }).Else(() => {
    s.assign(film());
    If(preview.greaterThan(0), () => { s.assign(blend(s, shown())); });
  });
  return s;
}

export function muteRay(tag: N, metal: N, rough: N, up: N, sheen: (t: N, m: N) => N, shows: (r: N, u: N) => N): N {
  return inroomPost.live.ssr.greaterThan(0.5).and(sheen(tag, metal).greaterThanEqual(1)).and(shows(rough, up).lessThanEqual(0));
}
