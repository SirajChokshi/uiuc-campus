
const LIMITS = { escape: { gap: 180, most: 2 }, last: { gap: 90, most: 3 } };

export class Hints {
  private seen = new Map<keyof typeof LIMITS, { at: number; n: number }>();
  private any = -Infinity;

  due(kind: keyof typeof LIMITS, now: number) {
    const L = LIMITS[kind], s = this.seen.get(kind) ?? { at: -Infinity, n: 0 };
    if (s.n >= L.most || now - s.at < L.gap || now - this.any < 6) return false;
    this.seen.set(kind, { at: now, n: s.n + 1 }); this.any = now;
    return true;
  }

  learned(kind: keyof typeof LIMITS) { this.seen.set(kind, { at: 0, n: LIMITS[kind].most }); }
}
