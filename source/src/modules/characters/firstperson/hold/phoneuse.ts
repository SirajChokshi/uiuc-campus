
import { clamp, ease, mix } from './hand.ts';

export const SW = 256, SH = 536;

export type App = 'chat' | 'feed' | 'map' | 'photos';
export const APPS: App[] = ['feed', 'chat', 'map', 'photos'];

export const ICON = 46, COLS = [22, 77, 132, 187], ROWS = [196, 262, 328, 394], DOCK = 462;

export interface Zone { x0: number; y0: number; x1: number; y1: number }

type Kind = 'open' | 'scroll' | 'back' | 'act' | 'pan' | 'home' | 'rest';
interface Step { kind: Kind; x: number; y: number; x2: number; y2: number; go: number; hold: number; wait: number }

const RUNS: Record<App, Kind[]> = {
  chat: ['scroll', 'act', 'act', 'scroll', 'act', 'back', 'home'],
  feed: ['scroll', 'act', 'scroll', 'scroll', 'back', 'act', 'home'],
  map: ['pan', 'act', 'pan', 'act', 'home'],
  photos: ['scroll', 'act', 'pan', 'pan', 'act', 'scroll', 'home'],
};

const glide = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
const outCubic = (t: number) => 1 - (1 - clamp(t)) ** 3;

export class PhoneUse {
  zone: Zone = { x0: 110, y0: 250, x1: 220, y1: 400 };
  x = 200; y = 330; lift = 0.5;
  press = 0;
  leanX = 0; leanY = 0;

  lit = 1;
  app: App = 'feed';
  open = 0;
  icon = 0;
  scroll = 0; panX = 0;
  acts = 0; since = 9;
  actX = 0; actY = 0; actPan = 0;
  markX = 0; markY = 0; mark = 9;
  down = false;
  t = 0;
  stamp = 0;

  private step: Step = { kind: 'rest', x: 0, y: 0, x2: 0, y2: 0, go: 0, hold: 0, wait: 0 };
  private at = 0; private fromX = 0; private fromY = 0; private fromLift = 0.5;
  private fired = false; private n = 0; private turn = 0; private seed = 1;
  private vel = 0; private velX = 0; private goal = 0; private s0 = 0; private p0 = 0;
  private icons: number[] = [];
  private restX = 200; private restY = 330;

  private rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  fit(z: Zone, rx: number, ry: number) { this.zone = z; this.restX = rx; this.restY = ry; }

  start(n: number, busy = true) {
    this.turn = n; this.seed = 7919 + n * 104729;
    this.t = 0; this.lit = 0; this.open = this.goal = 0; this.scroll = this.panX = this.vel = this.velX = 0;
    this.acts = 0; this.since = this.mark = 9; this.down = false; this.press = this.leanX = this.leanY = 0; this.n = 0;
    this.x = this.restX; this.y = this.restY; this.lift = 0.5;
    const z = this.zone, cx = (z.x0 + z.x1) / 2, cy = (z.y0 + z.y1) / 2;
    const miss = (i: number) => { const [x, y] = iconAt(i); return Math.hypot(Math.max(z.x0 - x, 0, x - z.x1), Math.max(z.y0 - y, 0, y - z.y1)); };
    const all = Array.from({ length: 20 }, (_, i) => i).sort((a, b) => miss(a) - miss(b) || Math.hypot(iconAt(a)[0] - cx, iconAt(a)[1] - cy) - Math.hypot(iconAt(b)[0] - cx, iconAt(b)[1] - cy));
    this.icons = all.filter((i, k) => k < 2 || (k < 4 && miss(i) < 8));
    this.icon = this.icons[n % this.icons.length];
    this.app = this.appOf(this.icon)!;
    this.begin(busy ? 'open' : 'rest');
    this.stamp++;
  }

  appOf(i: number): App | null {
    const k = this.icons.indexOf(i), m = this.icons.length;
    return k < 0 ? null : APPS[(this.turn + ((k - (this.turn % m) + m) % m)) % APPS.length];
  }

  private begin(kind: Kind) {
    const z = this.zone, S = this.step, w = z.x1 - z.x0, h = z.y1 - z.y0, r = () => this.rnd();
    S.kind = kind; S.go = 0.2; S.hold = 0.1; S.wait = 0.25;
    S.x = z.x0 + w * (0.3 + 0.5 * r()); S.y = z.y0 + h * (0.2 + 0.45 * r());
    switch (kind) {
      case 'open': [S.x, S.y] = iconAt(this.icon); S.x = clamp(S.x, z.x0, z.x1); S.y = clamp(S.y, z.y0, z.y1); S.go = this.t < 0.1 ? 0.36 : 0.3; S.hold = 0.11; S.wait = 0.24; break;
      case 'scroll': S.x = z.x0 + w * (0.5 + 0.4 * r()); S.y = z.y1 - h * (0.08 + 0.1 * r()); S.x2 = S.x - w * (0.2 + 0.25 * r()); S.y2 = z.y0 + h * 0.1 * r(); S.go = 0.2; S.hold = 0.3 + 0.08 * r(); S.wait = 0.25 + 0.3 * r(); break;
      case 'back': S.x = z.x0 + w * (0.2 + 0.3 * r()); S.y = z.y0 + h * 0.1; S.x2 = S.x + w * 0.2; S.y2 = z.y1 - h * 0.15; S.go = 0.24; S.hold = 0.3; S.wait = 0.5 + 0.4 * r(); break;
      case 'pan': S.x = z.x1 - w * 0.05; S.y = z.y0 + h * (0.4 + 0.3 * r()); S.x2 = z.x0; S.y2 = S.y - h * (this.app === 'map' ? 0.35 : 0.05); S.go = 0.22; S.hold = 0.28; S.wait = 0.4 + 0.3 * r(); break;
      case 'act':
        if (this.app === 'chat') { S.x = z.x1 - w * (0.1 + 0.3 * r()); S.y = z.y1 - h * (0.1 + 0.1 * r()); }
        S.go = 0.22; S.hold = 0.12; S.wait = 0.4 + 0.4 * r(); break;
      case 'home': S.x = z.x0 + w * 0.1; S.y = z.y1; S.x2 = z.x0 + w * 0.3; S.y2 = z.y0 + h * 0.2; S.go = 0.25; S.hold = 0.22; S.wait = 0.6 + 0.6 * r(); break;
      case 'rest': S.x = this.restX; S.y = this.restY; S.go = 0.4; S.hold = 0; S.wait = 1e9; break;
      default: { const never: never = kind; void never; }
    }
    if (!swipes(kind)) { S.x2 = S.x; S.y2 = S.y; }
    this.at = 0; this.fromX = this.x; this.fromY = this.y; this.fromLift = this.lift; this.fired = false;
  }

  private next() {
    const run = RUNS[this.app];
    if (this.step.kind === 'home') {
      this.n = 0;
      const k = (this.icons.indexOf(this.icon) + 1) % this.icons.length;
      this.icon = this.icons[k]; this.app = this.appOf(this.icon)!;
      this.begin('open');
      return;
    }
    this.begin(run[Math.min(this.n++, run.length - 1)]);
  }

  update(dt: number, awake = true) {
    if (dt <= 0) return;
    const S = this.step, was = this.lit + this.open + this.scroll + this.panX + this.acts;
    this.t += dt; this.since += dt; this.mark += dt;
    this.lit = clamp(this.lit + (awake ? dt * 6 : -dt * 6));
    this.at += dt;
    const sw = swipes(S.kind), a = this.at - S.go, b = a - S.hold;
    let lx = 0, ly = 0;
    if (S.kind === 'rest') {
      const u = glide(this.at / S.go);
      this.x = mix(this.fromX, S.x, u); this.y = mix(this.fromY, S.y, u); this.lift = mix(this.fromLift, 0.45, u);
      this.down = false;
    } else if (a < 0) {
      const go = Math.min(S.go, 0.26), u = clamp(1 + a / go), e = glide(u);
      this.x = mix(this.fromX, S.x, e); this.y = mix(this.fromY, S.y, e);
      this.lift = mix(this.fromLift, 0, e) + Math.sin(Math.PI * u) * (1 - this.fromLift * 0.5);
      this.down = false;
    } else if (b < 0) {
      if (!this.down) { this.down = true; this.s0 = this.scroll; this.p0 = this.panX; this.vel = this.velX = 0; this.markX = S.x; this.markY = S.y; this.mark = 0; }
      const u = a / S.hold, e = sw ? u * (0.8 + 0.2 * u) : 0;
      this.x = mix(S.x, S.x2, e); this.y = mix(S.y, S.y2, e); this.lift = 0;
      if (sw) {
        this.markX = this.x; this.markY = this.y; this.mark = 0.05;
        if (S.kind === 'home') { this.open = 1 - 0.35 * e; this.goal = this.open; }
        else {
          const gain = 2.3;
          this.scroll = Math.max(-40, this.s0 + (S.y - this.y) * gain);
          if (S.kind === 'pan') this.panX = this.p0 + (S.x - this.x) * gain;
        }
        lx = (S.x2 - S.x) / 100 * Math.sin(Math.PI * u); ly = (S.y - S.y2) / 120 * Math.sin(Math.PI * u);
      }
    } else {
      if (!this.fired) { this.fired = true; this.down = false; this.x = S.x2; this.y = S.y2; this.release(); }
      const u = glide(b / Math.min(S.wait, 0.4));
      const k = sw ? 0.8 : 0.9;
      this.x = mix(S.x2, sw ? this.restX : this.zone.x1, u * k); this.y = mix(S.y2, sw ? this.restY : mix(this.restY, this.zone.y1, 0.5), u * k);
      this.lift = mix(0, 0.6, outCubic(b / 0.18));
    }
    this.press += ((this.down ? 1 : 0) - this.press) * (1 - Math.exp(-dt * 30));
    this.leanX += (clamp(lx, -1, 1) - this.leanX) * (1 - Math.exp(-dt * 12));
    this.leanY += (clamp(ly, -1, 1) - this.leanY) * (1 - Math.exp(-dt * 12));

    if (!this.down || !sw) {
      this.open = this.goal > this.open ? Math.min(this.goal, this.open + dt * 3.6) : Math.max(this.goal, this.open - dt * 4);
      if (this.app === 'photos' && this.acts % 2 === 1) {
        this.vel = 0;
        this.panX += (Math.round(this.panX / SW) * SW - this.panX) * (1 - Math.exp(-dt * 12));
      } else {
        this.scroll += this.vel * dt; this.panX += this.velX * dt;
        const f = Math.exp(-dt * 4.5); this.vel *= f; this.velX *= f;
        if (Math.abs(this.vel) < 2) this.vel = 0;
        if (Math.abs(this.velX) < 2) this.velX = 0;
      }
      if (this.scroll < 0 && this.app !== 'map') { this.scroll *= Math.exp(-dt * 12); if (this.scroll > -0.5) this.scroll = 0; this.vel = Math.max(0, this.vel); }
    }
    if (this.lit + this.open + this.scroll + this.panX + this.acts !== was || this.since < 1.6 || this.mark < 0.45 || this.down) this.stamp++;
    if (b >= S.wait) this.next();
  }

  private release() {
    const S = this.step, speed = (1.5 * 2.3) / Math.max(S.hold, 0.1);
    switch (S.kind) {
      case 'open': this.goal = 1; this.scroll = this.panX = this.vel = this.velX = 0; this.acts = 0; this.since = 9; this.mark = 0.1; break;
      case 'scroll': case 'back': this.vel = (S.y - S.y2) * speed * 0.8; this.mark = 0.2; break;
      case 'pan':
        if (this.app === 'photos') this.panX = Math.round(this.p0 / SW) * SW + SW * 0.6;
        else { this.vel = (S.y - S.y2) * speed * 0.6; this.velX = (S.x - S.x2) * speed * 0.4; }
        this.mark = 0.2; break;
      case 'act':
        this.acts++; this.since = 0; this.actX = S.x; this.actY = S.y + this.scroll; this.actPan = this.panX; this.mark = 0.1;
        if (this.app === 'photos') this.panX = 0;
        break;
      case 'home': this.goal = 0; this.mark = 0.3; break;
      case 'rest': break;
      default: { const never: never = S.kind; void never; }
    }
  }

  get shown() { return this.goal >= this.open ? outCubic(this.open) : ease(0, 1, this.open); }
}

const swipes = (k: Kind) => k === 'scroll' || k === 'back' || k === 'pan' || k === 'home';

export function iconAt(i: number): [number, number] {
  return [COLS[i % 4] + ICON / 2, (i < 16 ? ROWS[i >> 2] : DOCK) + ICON / 2];
}
