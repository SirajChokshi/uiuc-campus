import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import type { Line } from '../packs/story/cast.ts';
import { anim, attempt, mover } from '../packs/story/hooks.ts';
import type { Scenery, Stage } from '../packs/story/stage.ts';
import type { PackHost } from '../packs.ts';
import { holdQuiet, teachOwed } from './bridge.ts';

export const TITLE = 'The Lost & Found Club is saved!';
export const FAREWELL: Line[] = [
  'Junie: That’s our story. Thanks for stopping that day!',
  'Arlo: You’re an honorary founder. It’s in the minutes.',
  'Sal: Come visit. I’ll be here. Probably napping.',
];
export const STAY = 12, QUIET = 24;

let show: { set: Scenery; mid: XZ; t: number; beat: number } | null = null;

export function sendOff(st: Stage) {
  const crew = [...st.set.people.values()].filter((p) => p.visible && st.d(p.at) < 30);
  const mid: XZ = crew.length ? [crew.reduce((a, p) => a + p.at[0], 0) / crew.length, crew.reduce((a, p) => a + p.at[1], 0) / crew.length] : st.here;
  show = { set: st.set, mid, t: 0, beat: 0 };
  holdQuiet(true);
  return { lines: FAREWELL, stay: STAY };
}

export function endSendOff() { show = null; holdQuiet(false); teachOwed(); }

export function tendSendOff(h: PackHost, dt: number) {
  const q = show;
  if (!q) return;
  q.t += dt;
  const S = h.ctx.services, at = [0.4, 3.5, 7, 10.5][q.beat];
  if (at !== undefined && q.t >= at) {
    const n = q.beat++;
    if (n === 0) {
      h.hud.banner(TITLE, 'The End · All five chapters complete');
      S.audio?.play('applause', { volume: 0.9 });
      if (dist(h.here, q.mid) > 2) attempt(() => mover(h.ctx).focusCamera?.(h.ground(q.mid, 1.4), { seconds: 4 }));
    }
    attempt(() => S.fx?.burst('confetti', h.ground(q.mid, 2.2), { count: n ? 60 : 120 }));
    if (n === 2) S.audio?.play('cheer', { volume: 0.6 });
    let i = 0;
    for (const p of q.set.people.values()) if (p.visible && p.mode === 'stand') p.gesture(anim(h.ctx, ['cheer_jump', 'clap', 'cheer_pump'][(i++ + n) % 3], 'cheer'), 2.5);
  }
  if (q.t > QUIET) endSendOff();
}
