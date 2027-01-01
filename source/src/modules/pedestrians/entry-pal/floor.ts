import { clamp, type Rng } from '../util.ts';

export const AGAIN = 180;
const BREATH = 0.8;
const SOON = 60;

export interface Speaker { spoke: number }

export class Floor {
  now = 0;
  hush = 0;
  left = 0;
  soon = false;
  held = false;
  private talk = -99;
  private ended = -999;
  private said = new Map<string, number>();
  private here = new Map<Speaker, number>();

  dialogue(seconds: number) { this.talk = this.now + seconds + BREATH; }
  get busy() { return this.held || this.now < this.talk; }
  get free() { return this.now >= this.hush && !this.busy; }

  begin() {
    this.soon = this.now - this.ended < SOON;
    this.left = this.soon ? 2 : 3;
    this.hush = this.now + 0.3;
    this.here.clear();
  }
  end() { this.ended = this.now; this.hush = 0; }

  attend(s: Speaker) { this.here.set(s, this.now); }
  turn(s: Speaker) {
    for (const [o, at] of this.here) {
      if (this.now - at > 0.5) this.here.delete(o);
      else if (o !== s && o.spoke < s.spoke) return false;
    }
    return true;
  }

  pick(rng: Rng, ...lists: (readonly string[] | undefined)[]) {
    for (const l of lists) {
      if (!l) continue;
      const fresh = l.filter((t) => this.now - (this.said.get(t) ?? -Infinity) > AGAIN);
      if (fresh.length) return fresh[Math.floor(rng() * fresh.length)];
    }
    return null;
  }
  used(s: Speaker, text: string, rng: Rng) {
    if (this.said.size > 200) for (const [t, at] of this.said) if (this.now - at > AGAIN) this.said.delete(t);
    this.said.set(text, this.now);
    s.spoke = this.now;
    this.hush = this.now + 5 + rng() * 2.5;
  }
}

export function listen(hud: () => { subtitle(who: string, text: string, seconds?: number): void } | undefined, floor: Floor) {
  let on = false;
  return () => {
    if (on) return;
    const h = hud();
    if (typeof h?.subtitle !== 'function') return;
    on = true;
    const show = h.subtitle;
    h.subtitle = function (who, text, seconds) {
      floor.dialogue(text ? clamp(Number(seconds) || 1.5 + String(text).length * 0.06, 0.8, 30) : 0);
      return show.call(this ?? h, who, text, seconds);
    };
  };
}
