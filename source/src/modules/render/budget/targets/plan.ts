
export interface Step<K> { writes: K[]; reads: K[] }

export interface Kind {
  shape: string;
  host?: boolean;
  late?: boolean;
  spare?: boolean;
}

export class Lifetimes<K> {
  private clash = new Map<K, Set<K>>();
  readonly barred = new Set<K>();
  readonly order: K[] = [];
  private after = new Map<K, Set<K>>();
  private seen = new Set<K>();
  readonly held = new Set<K>();
  version = 0;

  bar(k: K) { if (!this.barred.has(k)) { this.barred.add(k); this.version++; } }

  clashOf(a: K, b: K) { return this.clash.get(a)?.has(b) === true; }
  follows(a: K, b: K) { return this.after.get(a)?.has(b) === true; }

  private link(m: Map<K, Set<K>>, a: K, b: K) {
    let s = m.get(a);
    if (!s) m.set(a, (s = new Set()));
    if (!s.has(b)) { s.add(b); this.version++; }
  }

  learn(steps: Step<K>[], idle: (k: K) => boolean = () => false, hold: (k: K, steps: Step<K>[]) => boolean = () => false) {
    const first = new Map<K, number>(), last = new Map<K, number>(), early = new Set<K>();
    steps.forEach((s, i) => {
      for (const k of s.reads) {
        if (first.has(k)) last.set(k, i); else early.add(k);
      }
      for (const k of s.writes) {
        if (!first.has(k)) first.set(k, i);
        last.set(k, i);
      }
    });
    for (const k of early) if (first.has(k) || !idle(k)) this.bar(k);
    const spans: [K, number, number][] = [];
    for (const [k, a] of first) {
      if (!this.seen.has(k)) { this.seen.add(k); this.order.push(k); this.version++; }
      if (hold(k, steps) && !this.held.has(k)) { this.held.add(k); this.version++; }
      spans.push([k, a, this.held.has(k) ? Infinity : last.get(k)!]);
    }
    for (let i = 0; i < spans.length; i++) for (let j = i + 1; j < spans.length; j++) {
      const [a, , a1] = spans[i], [b, b0] = spans[j];
      this.link(this.after, a, b);
      if (b0 <= a1) { this.link(this.clash, a, b); this.link(this.clash, b, a); }
    }
  }

  apart(a: K, b: K) {
    if (this.clashOf(a, b)) return false;
    return this.follows(a, b) !== this.follows(b, a);
  }
}

export function assign<K>(life: Lifetimes<K>, kind: (k: K) => Kind | null, kept: K[][] = []): K[][] {
  const groups: { shape: string; spare: boolean; keys: K[] }[] = [];
  const placed = new Set<K>();
  const fits = (g: (typeof groups)[number], k: K, c: Kind) =>
    g.shape === c.shape && !(g.spare && !c.host && !life.held.has(k)) && g.keys.every((o) => life.apart(o, k) && !(c.host && kind(o)?.host));
  const put = (k: K, c: Kind, into?: (typeof groups)[number]) => {
    const g = into ?? groups.find((q) => fits(q, k, c));
    if (g) g.keys.push(k); else groups.push({ shape: c.shape, spare: !!c.spare, keys: [k] });
    placed.add(k);
  };
  const usable = (k: K) => (life.barred.has(k) ? null : kind(k));
  for (const old of kept) {
    let g: (typeof groups)[number] | undefined;
    for (const k of old) {
      const c = usable(k);
      if (!c || placed.has(k)) continue;
      if (!g) { g = { shape: c.shape, spare: !!c.spare, keys: [] }; groups.push(g); }
      if (fits(g, k, c)) put(k, c, g);
    }
  }
  const rest = life.order.filter((k) => !placed.has(k)).map((k) => [k, usable(k)] as const).filter((e): e is readonly [K, Kind] => !!e[1]);
  const rank = (c: Kind) => (c.host ? 0 : c.late ? 2 : 1);
  rest.sort((a, b) => rank(a[1]) - rank(b[1]));
  for (const [k, c] of rest) put(k, c);
  return groups.filter((g) => g.keys.length > 1 || (g.keys.length === 1 && kind(g.keys[0])!.host)).map((g) => g.keys);
}
