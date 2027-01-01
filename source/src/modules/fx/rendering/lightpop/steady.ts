import type { Ctx } from '../../../../core/types.ts';

const NEAR = 18;
export const FAR = 30;
const DUSK = 0.15, DARK = 0.3;
const IN = 0.5, OUT = 0.4, BRAKE = 0.1;
const HOLD = 0.8;
const WORTH = { tail: 1, beam: 0.75, siren: 0.6 };
const JUMP = 30, QUIET = 0.3;
const MOST = 48;

export type LampKind = 'tail' | 'beam' | 'siren';

interface Out {
  clear(): void;
  add(x: number, y: number, z: number, range: number, r: number, g: number, b: number, dx?: number, dz?: number): void;
}

interface Lamp {
  owner: object | null; kind: LampKind;
  x: number; y: number; z: number; range: number; r: number; g: number; b: number; dx: number; dz: number;
  rank: number;
  share: number;
  fade: number;
  want: boolean;
}

const blank = (): Lamp => ({ owner: null, kind: 'tail', x: 0, y: 0, z: 0, range: 1, r: 0, g: 0, b: 0, dx: 0, dz: 0, rank: 0, share: 0, fade: 0, want: false });
const ease = (t: number) => t * t * (3 - 2 * t);
const ramp = (a: number, b: number, x: number) => ease(Math.min(1, Math.max(0, (x - a) / (b - a))));

export const lampShare = (dist: number, dark: number, mine = false) => ramp(DUSK, DARK, dark) * (mine ? 1 : 1 - ramp(NEAR, FAR, dist));

export class SteadyLamps {
  private slots: Lamp[];
  private offers: Lamp[] = [];
  private order: Lamp[] = [];
  private n = 0;
  private owner: object | null = null;
  private dist = 0;
  private share = 0;
  private first = false;
  private always: boolean;
  private quiet = QUIET;
  private snapping = true;
  private cx = NaN;
  private cz = NaN;
  open = false;

  constructor(most: number, ctx?: Pick<Ctx, 'config' | 'events'>) {
    this.slots = Array.from({ length: most }, blank);
    this.always = !!ctx?.config?.capture;
    ctx?.events?.on('player:teleport', () => this.cut());
  }

  cut() { this.quiet = QUIET; }

  begin(cam: { x: number; z: number }, dt: number) {
    if (!(Math.hypot(cam.x - this.cx, cam.z - this.cz) < JUMP)) this.cut();
    this.cx = cam.x; this.cz = cam.z;
    const cut = this.quiet === QUIET;
    this.snapping = this.always || this.quiet > 0;
    this.quiet = Math.max(0, this.quiet - dt);
    this.n = 0; this.open = true;
    this.owner = this; this.dist = -2000; this.share = 1; this.first = true;
    return cut;
  }

  of(owner: object, dist: number, dark: number, mine: boolean) {
    this.owner = owner; this.first = mine; this.dist = mine ? -1000 : dist; this.share = lampShare(dist, dark, mine);
  }

  private held(owner: object | null, kind: LampKind) {
    for (const s of this.slots) if (s.owner === owner && s.kind === kind) return s;
    return null;
  }

  private free() {
    for (const s of this.slots) if (!s.owner) return s;
    return null;
  }

  add(x: number, y: number, z: number, range: number, r: number, g: number, b: number, dx = 0, dz = 0, siren = false) {
    if (this.n >= MOST || this.share <= 0) return;
    const kind: LampKind = dx || dz ? 'beam' : siren ? 'siren' : 'tail';
    const o = (this.offers[this.n] ??= blank());
    this.n++;
    o.owner = this.owner; o.kind = kind;
    o.x = x; o.y = y; o.z = z; o.range = range; o.r = r; o.g = g; o.b = b; o.dx = dx; o.dz = dz; o.share = this.share;
    o.rank = this.first ? this.dist + this.n * 0.01 : this.dist * WORTH[kind] * (this.held(o.owner, kind)?.want ? HOLD : 1);
  }

  end(out: Out, dt: number) {
    this.open = false;
    const { slots, order } = this, snap = this.snapping;
    order.length = 0;
    for (let i = 0; i < this.n; i++) order.push(this.offers[i]);
    if (order.length > slots.length) order.sort((a, b) => a.rank - b.rank);
    for (const s of slots) { s.want = false; if (snap) s.owner = null; }
    const follow = 1 - Math.exp(-dt / BRAKE);
    for (let i = 0; i < order.length; i++) {
      const o = order[i], s = this.held(o.owner, o.kind);
      if (!s) continue;
      s.want = i < slots.length;
      s.x = o.x; s.y = o.y; s.z = o.z; s.dx = o.dx; s.dz = o.dz; s.share = o.share;
      const k = s.kind === 'tail' && s.owner !== this ? follow : 1;
      s.range += (o.range - s.range) * k; s.r += (o.r - s.r) * k; s.g += (o.g - s.g) * k; s.b += (o.b - s.b) * k;
    }
    for (const s of slots) {
      if (!s.owner) continue;
      const to = s.want ? s.share : 0;
      s.fade = to > s.fade ? Math.min(to, s.fade + dt / IN) : Math.max(to, s.fade - dt / OUT);
      if (!s.want && s.fade === 0) s.owner = null;
    }
    for (let i = 0; i < Math.min(order.length, slots.length); i++) {
      const o = order[i];
      if (this.held(o.owner, o.kind)) continue;
      const s = this.free();
      if (!s) break;
      Object.assign(s, o);
      s.want = true; s.fade = snap ? s.share : Math.min(s.share, dt / IN);
    }
    out.clear();
    for (const s of slots) {
      if (!s.owner) continue;
      const k = ease(s.fade);
      out.add(s.x, s.y, s.z, s.range, s.r * k, s.g * k, s.b * k, s.dx, s.dz);
    }
  }
}
