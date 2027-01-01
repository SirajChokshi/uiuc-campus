import type { EnvService } from '../render/api.ts';

export function lampShareIn(by: Record<string, number>, id: string, day: number) {
  const f = Object.hasOwn(by, id) ? by[id] : by['*'] ?? 1;
  return day <= 0 || f >= 1 ? 1 : 1 + (f - 1) * Math.min(1, day);
}

export const paneShare = (share: number) => Math.min(1, Math.max(0, share * 2 - 1));

export class LiveLamps {
  private by: Record<string, number>;
  private env: EnvService;
  private held = new Set<{ id: string; off: () => void }>();
  private day = 0;

  constructor(by: Record<string, number>, env: EnvService, day: number) { this.by = by; this.env = env; this.day = day; }

  hold(id: string, off: () => void) {
    const l = { id, off }, k = lampShareIn(this.by, id, this.day);
    this.held.add(l);
    if (k < 1) this.env.dimLamp?.(off, k);
    return () => { this.held.delete(l); off(); };
  }

  follow(day: number) {
    if (day === this.day || (day > 0 && Math.abs(day - this.day) < 0.005)) return;
    this.day = day;
    for (const l of this.held) this.env.dimLamp?.(l.off, lampShareIn(this.by, l.id, day));
  }
}
