import { wrapAngle, yawFromDir } from '../../../core/geo.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const SLIDE = {
  from: 3.7,
  top: 10.5,
  rest: 3, settle: 0.36,
  least: 0.35, most: 3.2,
  turn: 1.25, turnMost: 0.9,
  cool: 0.7, coolJump: 1.4, fresh: 3.5,
  cost: 8,
};

const GRIP: [RegExp, number, number][] = [
  [/(^|[^a-z])ice|icy|frozen/, 0.55, 1],
  [/snow/, 0.8, 1],
  [/mud/, 0.8, 0.9],
  [/sand(?!stone)|beach/, 1.4, 1.05],
  [/gravel|pebble|ballast|crushed|mulch|chip/, 1.25, 0.95],
  [/dirt|soil|earth|unpaved|clay/, 1.1, 0.75],
  [/leaf|leaves|foliage|litter/, 0.9, 0.75],
  [/grass|turf|lawn|meadow|moss|field/, 0.95, 0.72],
  [/carpet|rug|fabric|rubber|track|cork/, 1.3, 0.95],
  [/tile|terrazzo|epoxy|marble|polished|lino|vinyl|granite/, 0.8, 0.7],
  [/wood|parquet|plank|deck|laminate|boardwalk|timber|maple/, 0.85, 0.8],
  [/metal|steel|grate|iron|alumin/, 0.85, 0.8],
  [/cobble|sett/, 1.15, 0.9],
  [/brick|paver|paving/, 1.05, 0.88],
  [/asphalt|tarmac|road/, 1.08, 0.88],
];

export function gripOf(surface: string, wet = 0, snow = 0) {
  const n = surface.toLowerCase(), g = GRIP.find(([re]) => re.test(n));
  const dry = g ? g[1] : 1, k = dry * (1 + ((g ? g[2] : 0.85) - 1) * clamp(wet || 0, 0, 1));
  return k + (0.8 - k) * clamp(snow || 0, 0, 1) * 0.8;
}

export const burstOf = (v: number, charge = 1) => (v >= SLIDE.top ? 0 : Math.min(SLIDE.top - v, clamp(1.2 + (7.5 - v) * 0.3, 1, 2.2) * charge));

export const runOut = (v: number) => clamp(3.6 + (v - 4.3) * 0.19, 3.5, 4.2);

export const reachOf = (v: number) => clamp(3.9 + (v - 4.3) * 0.32, 3.6, 5.1);

export class SlideMotion {
  course = 0;
  speed = 0;
  t = 0;
  rate = 0;
  entry = 0;
  peak = 0;
  braking = false;
  private owed = 0;
  private turned = 0;
  private out = 4.2;
  private drag = 5;
  private dragRun = 5;
  private dragStop = 7;

  get dx() { return -Math.sin(this.course); }
  get dz() { return -Math.cos(this.course); }

  begin(vx: number, vz: number, charge = 1) {
    const v = Math.hypot(vx, vz);
    this.course = yawFromDir(vx, vz);
    this.entry = this.speed = v;
    this.owed = burstOf(v, charge);
    this.peak = v + this.owed;
    this.t = this.rate = this.turned = 0;
    this.braking = false;
    this.out = Math.min(runOut(v), this.peak * 0.8);
    this.drag = 5;
    const L = reachOf(v) * (0.75 + 0.25 * charge), e = (this.peak * this.peak) / (2 * L);
    this.dragRun = e - (this.out * this.out) / (2 * L);
    const S = L * 0.97 - (SLIDE.rest * SLIDE.settle) / 2;
    this.dragStop = (this.peak * this.peak - SLIDE.rest * SLIDE.rest) / (2 * S);
  }

  exit(running: boolean, held: boolean) { return running ? this.out * (held ? 0.85 : 1) : SLIDE.rest; }

  step(wx: number, wz: number, going: boolean, grade: number, grip: number, dt: number) {
    this.t += dt;
    let want = 0;
    this.braking = false;
    if (going) {
      const d = wrapAngle(yawFromDir(wx, wz) - this.course);
      if (Math.abs(d) > 2.1) this.braking = true;
      else {
        const room = SLIDE.turnMost - Math.sign(d) * this.turned;
        want = clamp(d * 3, -SLIDE.turn, SLIDE.turn) * clamp(room / 0.3, 0, 1) * clamp(grip, 0.7, 1.1);
      }
    }
    this.rate += (want - this.rate) * (1 - Math.exp(-10 * dt));
    this.course = wrapAngle(this.course + this.rate * dt);
    this.turned += this.rate * dt;

    if (this.owed > 0) { const b = Math.min(this.owed, 28 * dt); this.owed -= b; this.speed += b; return; }
    const base = going && !this.braking ? this.dragRun : this.dragStop;
    const slope = clamp(grade, -0.8, 0.8) * (1.9 * base + 2);
    const late = Math.max(0, this.t - 1.5) * 6;
    const drag = Math.max(base * grip + slope, -3.5) + late + (this.braking ? 7 : 0) + Math.abs(this.rate) * 0.4;
    this.drag = drag;
    this.speed = clamp(this.speed - drag * dt, 0, Math.max(SLIDE.top, this.peak));
  }

  deflect(course: number, keep: number) {
    this.course = wrapAngle(course);
    this.lose(keep);
    this.rate = 0;
  }
  lose(keep: number) { this.speed = (this.speed + this.owed) * keep; this.owed = 0; }

  left(running: boolean, held: boolean) {
    const most = SLIDE.most - this.t;
    if (this.owed > 0 || this.drag <= 0.1) return most;
    return Math.min(most, Math.max(SLIDE.least - this.t, (this.speed - this.exit(running && !this.braking, held)) / this.drag));
  }

  spent(running: boolean, held: boolean) {
    if (this.t >= SLIDE.most) return true;
    if (this.owed > 0) return false;
    const on = running && !this.braking;
    return this.speed <= this.exit(on, held) && (this.t >= SLIDE.least || this.speed < this.exit(on, held) * 0.6);
  }
}

export class Recovery {
  private wait = 0;
  private since = 99;
  get ready() { return this.wait <= 0; }
  get charge() { return clamp((this.since - 2) / (SLIDE.fresh - 2), 0, 1); }
  tick(dt: number) { this.wait = Math.max(0, this.wait - dt); this.since += dt; }
  ended(jumped: boolean) { this.wait = jumped ? SLIDE.coolJump : SLIDE.cool; this.since = 0; }
  reset() { this.wait = 0; this.since = 99; }
}
