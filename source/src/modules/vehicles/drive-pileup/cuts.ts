
const HOLD = 20;
export const ALLOW = 4;
const PILEUP = 3;
export const BACKLOG = 2.5;

interface Used { used: number }
interface Job<V> { level: V }
interface Due { w: object; wait: number; given: boolean }

export class Room<K, V extends Used> {
  private marks = new Float64Array(HOLD);
  private at = 0;
  private framed = false;
  private spent = 0;
  private crowded = false;
  private waiting = false;

  frame(levels: Map<K, V>, jobs: readonly Job<V>[], clock: number, keep: number): K | undefined {
    this.framed = true; this.spent = 0;
    if (this.crowded && !this.waiting) this.crowded = false;
    this.waiting = false;
    this.at = (this.at + 1) % HOLD;
    this.marks[this.at] = clock;
    return levels.size > keep ? this.spare(levels, jobs) : undefined;
  }

  spare(levels: Map<K, V>, jobs: readonly Job<V>[]): K | undefined {
    const since = this.framed ? this.marks[(this.at + 1) % HOLD] : Infinity;
    let key: K | undefined, t = Infinity;
    for (const [k, v] of levels) {
      if (v.used >= t || v.used > since || (this.framed && busy(jobs, v))) continue;
      t = v.used; key = k;
    }
    return key;
  }

  settle<O, D extends Due>(o: O, settle: (this: O, d: D, force: boolean) => boolean, due: readonly D[], d: D, patience: number) {
    if (d.given) return settle.call(o, d, false);
    this.waiting = true;
    if (d.wait <= patience) return settle.call(o, d, false);
    if (!this.crowded && due.length >= PILEUP) this.crowded = pileup(due, d.w);
    if ((this.crowded && d.wait < BACKLOG) || this.spent >= ALLOW) return settle.call(o, d, false);
    const t = performance.now(), done = settle.call(o, d, true);
    this.spent += performance.now() - t;
    return done;
  }
}

function busy<V>(jobs: readonly Job<V>[], v: V) {
  for (let i = 0; i < jobs.length; i++) if (jobs[i].level === v) return true;
  return false;
}

function pileup(due: readonly Due[], first: object) {
  let second: object | null = null;
  for (let i = 0; i < due.length; i++) {
    const w = due[i].w;
    if (due[i].given || w === first || w === second) continue;
    if (second) return true;
    second = w;
  }
  return false;
}
