

export const CROSS = 1.5;
export const LAMPS = 1.0;

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ease = (t: number) => { const k = clamp01(t); return k * k * (3 - 2 * k); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Progress {
  t = 0;
  inside = false;
  get k() { return ease(this.t); }
  get settled() { return this.t === (this.inside ? 1 : 0); }
  jump(inside: boolean) { this.inside = inside; this.t = inside ? 1 : 0; }
  step(dt: number, seconds = CROSS) {
    const was = this.t, d = Math.max(0, dt) / seconds;
    this.t = this.inside ? Math.min(1, was + d) : Math.max(0, was - d);
    return this.t !== was;
  }
}

type Vec = { x: number; y: number; z: number };
type Val = number | Vec;
const isNum = (v: unknown): v is number => typeof v === 'number';

export class Sides {
  private out: Record<string, Val> = {};
  private inn: Record<string, Val> = {};
  private known = [false, false];

  forget() { this.known[0] = this.known[1] = false; }
  has(inside: boolean) { return this.known[+inside]; }

  keep(inside: boolean, look: Record<string, { value: Val }>) {
    const to = inside ? this.inn : this.out;
    for (const n in look) {
      const v = look[n].value, s = to[n];
      if (isNum(v)) to[n] = v;
      else if (s && !isNum(s)) { s.x = v.x; s.y = v.y; s.z = v.z; }
      else to[n] = { x: v.x, y: v.y, z: v.z };
    }
    this.known[+inside] = true;
  }

  mix(look: Record<string, { value: Val }>, k: number, inside?: boolean) {
    if (!this.known[0] || !this.known[1]) return;
    if (inside === undefined ? k <= 0 || k >= 1 : k === (inside ? 1 : 0)) return;
    for (const n in look) {
      const a = this.out[n], b = this.inn[n], u = look[n];
      if (a === undefined || b === undefined) continue;
      if (isNum(a)) u.value = lerp(a, b as number, k);
      else { const v = u.value as Vec, c = b as Vec; v.x = lerp(a.x, c.x, k); v.y = lerp(a.y, c.y, k); v.z = lerp(a.z, c.z, k); }
    }
  }
}

export class Stagger {
  private queue: number[] = [];
  get busy() { return this.queue.length > 0; }
  ask(n: number, most = n - 1) {
    for (let i = 1; i <= Math.min(most, n - 1); i++) if (!this.queue.includes(i)) this.queue.push(i);
    this.queue.sort((a, b) => a - b);
  }
  next(drawn?: (i: number) => boolean): number {
    while (this.queue.length) {
      const i = this.queue.shift()!;
      if (!drawn?.(i)) return i;
    }
    return -1;
  }
  clear() { this.queue.length = 0; }
}
