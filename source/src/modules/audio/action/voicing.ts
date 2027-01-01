import type { V3 } from '../../../core/physics.ts';
import { SOUNDS } from '../library.ts';
import type { Loop, Mixer, PlayOpts } from '../mixer.ts';
import { knocked } from '../ncol1/knocks.ts';

export class Bed {
  loop: Loop | null = null;
  name = '';
  private idle = 0;
  private m: Mixer;
  constructor(m: Mixer) { this.m = m; }

  pan?: number;

  set(name: string, volume: number, pitch: number, dt: number, cutoff = 0, at: V3 | null = null) {
    if (volume > 0.01 && name) {
      this.idle = 0;
      if (name !== this.name) {
        this.loop?.stop(0.35); this.name = name;
        this.loop = this.m.loop(SOUNDS.get(name)!, { at, volume: 0, pitch, cutoff: cutoff || undefined, outside: !!at, pan: this.pan });
      }
      this.loop!.setVolume(volume); this.loop!.setPitch(pitch);
      if (cutoff) this.loop!.setCutoff(cutoff);
      if (at) this.loop!.setPosition(at);
      if (this.pan !== undefined) this.loop!.setPan(this.pan);
    } else if (this.loop) {
      this.loop.setVolume(0);
      if ((this.idle += dt) > 1.5) this.stop();
    }
  }
  stop() { this.loop?.stop(0.25); this.loop = null; this.name = ''; this.idle = 0; }
}
export type Shot = (name: string, o: PlayOpts) => void;
export const warm = (m: Mixer, names: readonly string[]) => m.prewarm(names.map((n) => SOUNDS.get(n)!).filter(Boolean));

const UNDER: Record<string, [string, number, number, number, number?]> = {
  nudge_body: ['body_fall', 0.3, 0.8, 0, 900],
  nudge_bumper: ['crash_light', 0.35, 1.2, 0, 3500],
  nudge_stone: ['step_gravel', 0.5, 0.75, 0.01, 4000],
  nudge_post: ['impact_metal', 0.3, 0.85, 0, 4000],
  nudge_box: ['car_door', 0.35, 0.85, 0, 3500],
  nudge_trunk: ['impact_wood', 0.45, 0.65, 0, 1800],
  nudge_brush: ['step_leaves', 0.7, 0.8, 0.02, 5000],
  nudge_wood: ['impact_wood', 0.45, 1, 0, 4000],
  nudge_fence: ['impact_metal', 0.15, 1.35, 0.03, 4500],
  grazed_stone: ['step_gravel', 0.6, 0.7, 0.03, 4000],
  grazed_post: ['impact_metal', 0.15, 1.1, 0, 3500],
  grazed_wood: ['step_wood', 0.6, 0.8, 0.02, 4000],
  grazed_fence: ['impact_metal', 0.12, 1.45, 0.04, 4500],
  hit_crumple: ['crash_light', 0.4, 0.85, 0.09],
  hit_plastic: ['car_door', 0.3, 1.35, 0],
  hit_masonry: ['crash_light', 0.35, 0.75, 0.04],
  hit_tree: ['impact_wood', 0.5, 0.65, 0],
};

export function warmUnder(m: Mixer) {
  for (const src of new Set(Object.values(UNDER).map((u) => u[0]))) { const d = SOUNDS.get(src); if (d && m.clips?.has(src)) m.load(d, () => {}, false); }
}

export function reinforce(m: Mixer, name: string, o: PlayOpts) {
  const u = Object.hasOwn(UNDER, name) ? UNDER[name] : undefined;
  if (!u || m.maxVoices <= 20 || knocked(m, name)) return;
  const d = SOUNDS.get(u[0]), list = d && m.clips?.has(d.name) ? m.clips.get(d) : null;
  if (!d || !list?.length) return;
  const c = list[Math.floor(m.rng() * list.length)], pitch = (o.pitch ?? 1) * u[2] * (0.9 + m.rng() * 0.2), volume = (o.volume ?? 1) * u[1];
  if (u[4]) m.start(d, { ...c, authored: true }, { ...o, volume, pitch, delay: (o.delay ?? 0) + u[3], cutoff: Math.min(o.cutoff ?? Infinity, u[4]) });
  else m.start(d, { ...c, authored: true }, { ...o, volume, pitch, delay: (o.delay ?? 0) + u[3] + m.rng() * 0.04 });
}
