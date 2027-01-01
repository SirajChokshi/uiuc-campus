
export class Lap {
  slowest = '';
  ms = 0;
  private at = 0;
  private clock: () => number;
  constructor(clock: () => number = () => performance.now()) { this.clock = clock; }
  start() { this.slowest = ''; this.ms = 0; this.at = this.clock(); }
  mark() { this.at = this.clock(); }
  end(name: string, tail = '') {
    const t = this.clock(), d = t - this.at;
    this.at = t;
    if (d > this.ms) { this.ms = d; this.slowest = name; this.tail = tail; }
  }
  private tail = '';
  get name() { return this.slowest ? this.slowest + this.tail : ''; }
}
