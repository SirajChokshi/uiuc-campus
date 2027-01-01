import { bakeClips, type Clip } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { ease } from '../../motionfx/pose.ts';
import { Rig } from '../../rig.ts';

export const RATE = 30;

interface Own { start: number; frames: number }
let data = new Float32Array(0);
const own = new Map<string, Own>();
const spare = (rig: Rig) => new Rig(rig.rest.flatMap((p) => p.toArray()));

export function keepHome(clips: Clip[], rig: Rig, idle: Clip, sit: Clip): Clip[] {
  const full = clips.map((c) => ({ ...c, frames: Math.max(2, Math.round(c.dur * RATE)) }));
  const baked = bakeClips(spare(rig), full);
  data = baked.data;
  own.clear();
  for (const b of baked.table) own.set(b.clip.name, { start: b.start, frames: b.frames });
  return clips.map((c) => {
    const base = c.name === 'home_tv' || c.name === 'home_study' ? sit : idle;
    return { ...c, frames: base.frames, planted: false, upper: false, pose: base.pose };
  });
}

export const hasHome = (n: string) => own.has(n);
export const homeFrames = (n: string) => own.get(n)?.frames ?? 0;

export function homePose(r: Rig, name: string, u: number) {
  const o = own.get(name)!;
  return r.read(data, o.start + Math.min(Math.max(u, 0), 1) * o.frames).fk();
}

export function homeDrawer(fit: (r: Rig, name: string, scale: number) => void, enter?: (r: Rig, from: Rig, to: Rig, name: string, k: number) => void) {
  let mine: Rig | null = null, from: Rig | null = null, tmp: Rig | null = null;
  let name = '', cut = -1, fade = 1, dur = 0.25, drawing = false, px = NaN, pz = NaN, skip = 0;
  return (r: Rig, a: Animator, dt: number, scale: number, x = 0, z = 0) => {
    const now = a.cur.clip.name, home = own.has(now);
    const jump = dt > 0.5 || !(Math.hypot(x - px, z - pz) < 0.5);
    px = x; pz = z;
    if (jump) drawing = false;
    if (!home && !drawing) { cut = a.cut; name = now; return; }
    if (!mine) { mine = spare(r); from = spare(r); tmp = spare(r); }
    if (a.cut !== cut || now !== name) {
      from!.copy(drawing ? mine : r);
      fade = jump ? 1 : 0; dur = Math.max(0.08, a.cutDur, now === 'home_shower' ? 1.1 : name === 'home_shower' ? 0.6 : 0);
      cut = a.cut; name = now;
      skip = now === 'home_study' && !a.shotLength ? a.whim * 6 : 0;
    }
    if (home) {
      const c = a.cur.clip, u = (a.time - skip) / c.dur;
      homePose(tmp!, now, c.loop ? ((u % 1) + 1) % 1 : u);
      fit(tmp!, now, scale);
      r.copy(tmp!);
    }
    if (fade < 1) {
      fade = Math.min(1, fade + dt / dur);
      const k = ease(0, 1, fade);
      r.blend(from!, 1 - k);
      if (home && enter) { r.fk(); enter(r, from!, tmp!, now, fade); }
    }
    r.fk();
    drawing = home || fade < 1;
    if (drawing) mine.copy(r);
  };
}
