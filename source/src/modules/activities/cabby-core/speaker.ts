import type { Gender } from '../../characters/api.ts';
import type { HudService } from '../../hud/api.ts';

type Hud = Pick<HudService, 'subtitle'>;
interface Known { who: string; gender: Gender; lines: Set<string> }
const known = new WeakMap<object, Known>();

export function spokenBy(hud: Hud | undefined, who: string, gender: Gender, line: string) {
  if (!hud?.subtitle) return;
  let k = known.get(hud);
  if (!k) {
    const own: Known = (k = { who, gender, lines: new Set() }), sub = hud.subtitle;
    known.set(hud, own);
    hud.subtitle = function (speaker, text, seconds, g) {
      const mine = own.lines.has(text) && (speaker === own.who || speaker === `${own.who} (text)`);
      return sub.call(hud, speaker, text, seconds, g ?? (mine ? own.gender : undefined));
    };
  }
  if (k.who !== who || k.gender !== gender) { k.who = who; k.gender = gender; k.lines.clear(); }
  k.lines.add(line);
}
