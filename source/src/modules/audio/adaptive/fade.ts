
const STEPS = 8;
export const rise = (k: number) => Math.sin((Math.min(1, Math.max(0, k)) * Math.PI) / 2);
export const fall = (k: number) => Math.cos((Math.min(1, Math.max(0, k)) * Math.PI) / 2);

export class Fader {
  end = 0;
  private p: AudioParam;
  private from = 0;
  private to = 0;
  private at = 0;

  constructor(param: AudioParam, now: number) { this.p = param; this.hold(0, now); }

  value(t: number) {
    if (t >= this.end) return this.to;
    if (t <= this.at) return this.from;
    const k = (t - this.at) / (this.end - this.at);
    return this.to >= this.from ? this.from + (this.to - this.from) * rise(k) : this.to + (this.from - this.to) * fall(k);
  }

  private hold(v: number, t: number) { this.p.value = v; this.p.setValueAtTime(v, t); }

  fade(target: number, at: number, sec: number, now = at) {
    const start = Math.max(at, now), v = this.value(start), cur = this.value(now);
    this.p.cancelScheduledValues(now);
    this.p.setValueAtTime(cur, now);
    if (start > now) this.p.linearRampToValueAtTime(v, start);
    this.from = v; this.to = target; this.at = start; this.end = start + Math.max(0.005, sec);
    for (let i = 1; i <= STEPS; i++) {
      const t = start + ((this.end - start) * i) / STEPS;
      this.p.linearRampToValueAtTime(i === STEPS ? target : this.value(t), t);
    }
  }
}
