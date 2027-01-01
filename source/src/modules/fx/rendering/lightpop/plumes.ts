
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { FixedLamp, FixedLamps } from '../../../render/api.ts';

export const PLUMES = 4, PER = 8;
export const CORE = 7, EDGE = 11;
const HEIGHTS = [0.8, 2.2, 3.6, 5];
export const BELOW = 3, ABOVE = 14;
const DRIFT = 1.3;
const LOOK = 0.5, EASE = 2;
const LINGER = 4;
const JUMP = 30, QUIET = 0.5;
const FAINT = 0.01;

interface Held extends FixedLamp {
  worth: number;
  now: number; aim: number;
  seen: boolean;
}

export interface Plume {
  vent: V3 | null;
  x: number; y: number; z: number;
  left: number;
  look: number;
  rev: number;
  lamps: Held[];
}

const blank = (): Held => ({ x: 0, y: 0, z: 0, range: 1, r: 0, g: 0, b: 0, knee: 0, worth: 0, now: 0, aim: 0, seen: false });
const strength = (l: FixedLamp) => l.r * 0.2126 + l.g * 0.7152 + l.b * 0.0722;

export class PlumeLamps {
  readonly plumes: Plume[] = Array.from({ length: PLUMES }, () => ({ vent: null, x: 0, y: 0, z: 0, left: 0, look: 0, rev: -1, lamps: [] }));
  level = 0;
  private src: FixedLamps;
  private always: boolean;
  private quiet = QUIET;
  private cx = NaN;
  private cz = NaN;
  private found: Held[] = [];
  private n = 0;
  private order: V3[] = [];
  private mid = { x: 0, y: 0, z: 0 };

  constructor(src: FixedLamps, ctx?: Partial<Pick<Ctx, 'config' | 'events'>>) {
    this.src = src;
    this.always = !!ctx?.config?.capture;
    ctx?.events?.on('player:teleport', () => this.cut());
  }

  cut() { this.quiet = QUIET; }

  update(dt: number, cam: V3, vents: readonly V3[], wind: { x: number; z: number }, indoors: boolean) {
    if (!(Math.hypot(cam.x - this.cx, cam.z - this.cz) < JUMP)) this.cut();
    this.cx = cam.x; this.cz = cam.z;
    const snap = this.always || this.quiet > 0;
    if (dt > 0) this.quiet = Math.max(0, this.quiet - dt);
    const level = indoors ? -1 : this.src.level();
    this.level = level > 0.001 ? Math.min(1, level) : 0;
    if (!this.level) { for (const p of this.plumes) p.vent = null; return; }

    const order = this.order;
    order.length = 0;
    for (const v of vents) order.push(v);
    if (order.length > PLUMES) {
      const far = (v: V3) => Math.hypot(v.x - cam.x, v.z - cam.z) - (this.of(v) ? 15 : 0);
      order.sort((a, b) => far(a) - far(b));
      order.length = PLUMES;
    }
    for (const p of this.plumes) {
      if (!p.vent) continue;
      p.left = order.includes(p.vent) ? LINGER : snap ? 0 : p.left - dt;
      if (p.left <= 0) p.vent = null;
    }
    const rev = this.src.revision();
    for (const v of order) {
      let p = this.of(v);
      if (!p) {
        p = this.plumes.find((q) => !q.vent) ?? this.plumes.filter((q) => !order.includes(q.vent!)).sort((a, b) => a.left - b.left)[0];
        p.vent = v; p.left = LINGER; p.lamps.length = 0;
        p.x = v.x + wind.x * DRIFT; p.y = v.y; p.z = v.z + wind.z * DRIFT;
        this.gather(p, rev, true);
      }
    }
    for (const p of this.plumes) {
      const v = p.vent;
      if (!v) continue;
      const k = snap ? 1 : 1 - Math.exp(-dt);
      p.x += (v.x + wind.x * DRIFT - p.x) * k; p.z += (v.z + wind.z * DRIFT - p.z) * k;
      if ((p.look -= dt) <= 0 || snap || (p.rev !== rev && p.look < LOOK - 0.1)) this.gather(p, rev, snap);
      if (snap) continue;
      for (let i = p.lamps.length - 1; i >= 0; i--) {
        const l = p.lamps[i], step = dt / EASE;
        l.now = l.now < l.aim ? Math.min(l.aim, l.now + step) : Math.max(l.aim, l.now - step);
        if (l.now <= 0 && l.aim <= 0) p.lamps.splice(i, 1);
      }
    }
  }

  private of(v: V3) { for (const p of this.plumes) if (p.vent === v) return p; return undefined; }

  at(x: number, y: number, z: number) {
    let sum = 0;
    for (const p of this.plumes) if (p.vent && Math.hypot(x - p.x, z - p.z) < CORE)
      for (const l of p.lamps) sum += strength(l) * l.now * this.level * this.src.falloff((l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2, l.range, l.knee);
    return sum;
  }

  private gather(p: Plume, rev: number, snap: boolean) {
    p.look = LOOK; p.rev = rev;
    const v = p.vent!, m = this.mid, src = this.src;
    m.x = v.x; m.y = v.y + 2.5; m.z = v.z;
    this.n = 0;
    src.around(m, 4, (l) => {
      let e = 0;
      for (const h of HEIGHTS) e += src.falloff((l.x - m.x) ** 2 + (l.y - v.y - h) ** 2 + (l.z - m.z) ** 2, l.range, l.knee);
      const worth = (e / HEIGHTS.length) * strength(l);
      if (!(worth > 1e-4)) return;
      const f = (this.found[this.n++] ??= blank());
      Object.assign(f, l); f.worth = worth;
    });
    const found = this.found.slice(0, this.n).sort((a, b) => b.worth - a.worth);
    const least = (found[0]?.worth ?? 0) * FAINT;
    if (snap) p.lamps.length = 0;
    for (const l of p.lamps) l.seen = false;
    for (let i = 0; i < Math.min(PER, found.length) && found[i].worth >= least; i++) {
      const f = found[i];
      let l = p.lamps.find((q) => !q.seen && Math.abs(q.x - f.x) + Math.abs(q.y - f.y) + Math.abs(q.z - f.z) < 0.5);
      if (l) {
        const was = strength(l) * l.now;
        Object.assign(l, { x: f.x, y: f.y, z: f.z, range: f.range, r: f.r, g: f.g, b: f.b, knee: f.knee });
        l.now = was / strength(l);
      } else {
        if (p.lamps.length >= PER) continue;
        l = { ...f, now: snap ? 1 : 0 };
        p.lamps.push(l);
      }
      l.worth = f.worth; l.aim = 1; l.seen = true;
    }
    for (const l of p.lamps) if (!l.seen) l.aim = 0;
  }
}
