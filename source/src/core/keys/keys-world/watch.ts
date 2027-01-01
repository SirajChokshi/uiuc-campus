import type { Act } from '../scheme.ts';

export class Watch {
  private down = new Map<string | number, Act>();
  private hit = new Map<Act, boolean>();
  private seen = new Set<number>();

  press(id: string | number, a: Act | '', menu = false) {
    this.down.delete(id);
    if (!a) return;
    if (!this.held(a)) this.hit.set(a, menu);
    this.down.set(id, a);
  }
  lift(id: string | number) { this.down.delete(id); }

  buttons(now: ArrayLike<{ pressed: boolean } | undefined> = [], act: (b: number) => Act | '', menu = false) {
    if (this.seen.size) for (const b of this.seen) if (!now[b]?.pressed) { this.seen.delete(b); this.down.delete(b); }
    for (let b = 0; b < now.length; b++) if (now[b]?.pressed && !this.seen.has(b)) { this.seen.add(b); this.press(b, act(b), menu); }
  }

  pressed(a: Act, menu = false) { return this.hit.get(a) === menu; }
  held(a: Act) { for (const v of this.down.values()) if (v === a) return true; return false; }
  endFrame() { if (this.hit.size) this.hit.clear(); }
  clear() { this.down.clear(); this.hit.clear(); }
}
