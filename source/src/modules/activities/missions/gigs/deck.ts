
export type Rng = () => number;

export class Deck {
  private rng: Rng;
  private piles = new Map<readonly unknown[], { left: number[]; last: number }>();
  constructor(rng: Rng) { this.rng = rng; }
  draw<T>(list: readonly T[]): T {
    if (list.length < 2) return list[0];
    let p = this.piles.get(list);
    if (!p) this.piles.set(list, (p = { left: [], last: -1 }));
    if (!p.left.length) {
      p.left = list.map((_, i) => i);
      for (let i = p.left.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [p.left[i], p.left[j]] = [p.left[j], p.left[i]]; }
      const top = p.left.length - 1;
      if (p.left[top] === p.last) [p.left[0], p.left[top]] = [p.left[top], p.left[0]];
    }
    return list[(p.last = p.left.pop()!)];
  }
}

function stride(len: number) {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  for (let k = Math.max(1, Math.floor(len * 0.38)); k > 1; k--) if (gcd(k, len) === 1) return k;
  return 1;
}

export function turn<T>(list: readonly T[], n: number, i = 0, per = 1, salt = 0): T {
  const at = Math.max(0, Math.floor(n)) * per + i + salt;
  return list[(at * stride(list.length)) % list.length];
}

export class Quiet {
  private busy = 0;
  heard(text: string, cuts: boolean) {
    const len = Math.min(7, 2.8 + text.length / 18);
    this.busy = (cuts ? 0 : Math.max(0, this.busy)) + len;
  }
  pass(dt: number) { this.busy -= dt; }
  free(gap = 0) { return this.busy <= -gap; }
  reset() { this.busy = 0; }
}

export function lapped<T>(list: readonly T[], k: number): T {
  const n = list.length, lap = Math.floor(k / n);
  const deck = (l: number) => {
    let x = (l + 1) * 2654435761 % 4294967296;
    const d = [...list];
    for (let i = n - 1; i > 0; i--) { x = (x * 1664525 + 1013904223) % 4294967296; const j = Math.floor((x / 4294967296) * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  };
  const d = deck(lap);
  if (lap > 0 && d[0] === deck(lap - 1)[n - 1]) [d[0], d[1]] = [d[1], d[0]];
  return d[k - lap * n];
}

export class Bags {
  private deck: Deck;
  private memo = new Map<string, number[]>();
  private now?: { at: number; cards: number[]; used: Map<readonly unknown[], Set<number>> };
  constructor(rng: Rng) { this.deck = new Deck(rng); }
  open(key: string, use: () => void) {
    let cards = this.memo.get(key);
    if (!cards) {
      this.memo.set(key, (cards = []));
      if (this.memo.size > 12) this.memo.delete(this.memo.keys().next().value!);
    }
    this.now = { at: 0, cards, used: new Map() };
    try { use(); } finally { this.now = undefined; }
  }
  draw<T>(list: readonly T[]): T {
    const m = this.now;
    if (!m) return this.deck.draw(list);
    let used = m.used.get(list);
    if (!used) m.used.set(list, (used = new Set()));
    let i: number;
    if (m.at < m.cards.length) i = m.cards[m.at] % list.length;
    else {
      i = list.indexOf(this.deck.draw(list));
      for (let k = 0; k < list.length && used.has(i) && used.size < list.length; k++) i = list.indexOf(this.deck.draw(list));
      m.cards.push(i);
    }
    m.at++; used.add(i);
    return list[i];
  }
}
