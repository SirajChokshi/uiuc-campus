
interface Shrub { x: number; y: number; z: number; r: number }
const MOVE = 3;

export class Parting {
  private around: (x: number, z: number) => readonly Shrub[];
  private send: (x: number, y: number, z: number, w: number) => number;
  private list: readonly Shrub[] = [];
  private from = { x: Infinity, z: Infinity, age: 0 };
  private at = { x: 0, y: -1e4, z: 0, w: 0 };
  readonly stats = { give: 0, bent: 0 };

  constructor(around: (x: number, z: number) => readonly Shrub[], send: (x: number, y: number, z: number, w: number) => number) {
    this.around = around; this.send = send;
  }

  private touches(x: number, y: number, z: number) {
    const f = this.from;
    if (!(Math.hypot(x - f.x, z - f.z) <= MOVE) || ++f.age > 120) { f.x = x; f.z = z; f.age = 0; this.list = this.around(x, z); }
    for (const s of this.list) if (Math.abs(y - s.y) < 1.5 && Math.hypot(s.x - x, s.z - z) < s.r + 1) return true;
    return false;
  }

  update(dt: number, p: { x: number; y: number; z: number } | undefined) {
    const a = this.at, on = !!p && this.touches(p.x, p.y, p.z);
    if (!on && a.w === 0) return;
    if (on) { a.x = p!.x; a.y = p!.y; a.z = p!.z; }
    a.w += ((on ? 1 : 0) - a.w) * (1 - Math.exp(-10 * Math.max(dt, 0)));
    if (!on && a.w < 0.01) a.w = 0;
    else if (on && a.w > 0.995) a.w = 1;
    this.stats.give = a.w;
    this.stats.bent = this.send(a.x, a.y, a.z, a.w);
  }
}
