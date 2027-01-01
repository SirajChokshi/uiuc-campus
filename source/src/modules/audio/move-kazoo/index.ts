import type { Part, Stage } from '../action/stage.ts';
import { SOUNDS } from '../library.ts';
import type { PlayOpts } from '../mixer.ts';
import { KAZOO_SOUNDS } from './sounds.ts';

const LATER = 8;
const PATIENCE = 1;

const ROOM: Record<string, { name: string; bus: 'sfx' | 'stinger'; dur: number }> = {
  sfx_kazoo: { name: 'checkpoint', bus: 'sfx', dur: 0.9 },
  sfx_kazoo_fanfare: { name: 'sfx_kazoo_fanfare', bus: 'stinger', dur: 2.4 },
  sfx_kazoo_sad: { name: 'sfx_kazoo_sad', bus: 'stinger', dur: 2.2 },
  sfx_confetti_cannon: { name: 'horn', bus: 'sfx', dur: 0.6 },
};

export function kazoo({ m, on }: Pick<Stage, 'm' | 'on'>): Part | null {
  if (typeof m?.prewarm !== 'function' || typeof m.load !== 'function') return null;
  const ready = new Set<string>();
  let asked = false, wait = LATER;
  const prepare = () => {
    if (asked) return;
    asked = true;
    const defs = KAZOO_SOUNDS.map((n) => SOUNDS.get(n)!);
    m.prewarm(defs);
    for (const d of defs) m.load(d, () => { ready.add(d.name); }, false);
  };
  on('activity:start', prepare);

  return {
    request(def, o: PlayOpts) {
      if (!Object.hasOwn(ROOM, def.name)) return false;
      const duck = () => m.ducking?.event({ ...ROOM[def.name], level: m.presence(o.at, def.range, o.volume ?? 1) });
      if (ready.has(def.name)) { duck(); return false; }
      prepare();
      const t = m.ac.currentTime;
      let now = true;
      m.load(def, () => {
        ready.add(def.name);
        if (now || m.ac.currentTime - t > PATIENCE) return;
        duck(); m.play(def, o);
      });
      now = false;
      if (ready.has(def.name)) { duck(); return false; }
      return true;
    },
    update(dt) { if (!asked && (wait -= dt) <= 0) prepare(); },
  };
}
