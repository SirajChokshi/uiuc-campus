import type { XZ } from '../../../../../core/data.ts';
import type { V3 } from '../../../../../core/physics.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { BAD, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { pick } from '../../../sites.ts';
import type { Brief, Place, Run, Setting } from '../contract.ts';
import { clamp, mmss } from '../rules.ts';
import { Feel } from './feel.ts';

export const DEZ = 'Dez (text)';
export const fill = (t: string, p: Place | string) => t.replaceAll('{p}', typeof p === 'string' ? p : p.name);
export const pct = (v: number) => `${Math.round(clamp(v) * 100)}%`;
export const tone = (good: number) => (good > 0.6 ? GOOD : good > 0.35 ? WARN : BAD);

export const clockBar = (t: number, par: number, label = 'On time'): Bar => {
  const left = par - t;
  return { label: left > 0 ? label : 'Running late', value: left > 0 ? left / par : clamp(1 + left / par), text: mmss(Math.abs(left)), color: left > 15 ? GOOD : WARN, urgent: left > 0 && left < 8 };
};

export function start<K extends string>(b: Brief, likes: Record<K, readonly Setting[]>): { variant: K; place: Place } | null {
  const keys = Object.keys(likes) as K[], asked = keys.find((k) => k === b.variant), want = asked ?? pick(keys, b.rng);
  const ask = { from: b.from, near: 60, far: b.driving ? 360 : b.atlas.big ? 170 : 220, avoid: b.taken, like: likes[want] };
  const far = 450 * b.atlas.scale;
  const place = b.atlas.find({ ...ask, ok: (p) => dist(p.lane, b.lot.at) > far }, b.rng) ?? b.atlas.find(ask, b.rng);
  if (!place) return null;
  if (asked || likes[want].includes(place.setting)) return { variant: want, place };
  const fits = keys.filter((k) => likes[k].includes(place.setting));
  return { variant: fits.length ? pick(fits, b.rng) : want, place };
}

export function offWay(b: Brief, a: XZ, like: readonly Setting[], span: [number, number], avoid: XZ[] = [], most = 380): { place: Place; extra: number } | null {
  const z = b.lot.at, D = b.atlas.drive(a, z), cap = most * b.atlas.scale, tried = [...avoid];
  let best: { place: Place; extra: number } | null = null;
  for (let i = 0; i < 6; i++) {
    const loose = i >= 3;
    const p = b.atlas.detour(a, z, b.rng, { lo: loose ? 0 : 30, hi: loose ? 320 : 200, like, avoid: tried, along: loose ? [0.12, 0.88] : span });
    if (!p) continue;
    tried.push(p.lane);
    const more = Math.max(0, b.atlas.drive(a, p.lane) + b.atlas.drive(p.lane, z) - D);
    if (more <= cap && (more > cap * 0.15 || i >= 2)) return { place: p, extra: more };
    if (!best || more < best.extra) best = { place: p, extra: more };
    if (best.extra <= cap && i >= 2) return best;
  }
  return best && best.extra <= cap * 1.6 ? best : null;
}

export function along(path: Path, k: number): XZ {
  let best = path.length * k, low = Infinity;
  for (let o = -40; o <= 40; o += 8) {
    const s = clamp(path.length * k + o, 0, path.length), a = path.sample(s - 15), c = path.sample(s + 15);
    const bend = 1 - (a.dx * c.dx + a.dz * c.dz) + Math.abs(o) * 0.002;
    if (bend < low) { low = bend; best = s; }
  }
  return path.sample(best).at;
}

export const hood = (v: Vehicle, up = 1): V3 => {
  const f = v.size.z * 0.36;
  return { x: v.position.x - Math.sin(v.yaw) * f, y: v.position.y + up, z: v.position.z - Math.cos(v.yaw) * f };
};

export class Sensor extends Feel {
  private probe = 0;
  private r: Run;
  constructor(r: Run) { super(); this.r = r; }
  sense(dt: number) {
    const v = this.r.car;
    if (!v || !this.r.driving) { this.speed = 0; this.hush(); return; }
    this.read(v, dt);
    if ((this.probe -= dt) <= 0) {
      this.probe = 0.3;
      this.rough = /grass|dirt|mud|mulch|soil|sand|field|lawn/.test(this.r.ctx.services.world?.surfaceAt(v.position.x, v.position.z, v.position.y) ?? '');
    }
  }
}

export class Tuner {
  private key = '';
  private r: Run;
  constructor(r: Run) { this.r = r; r.cleanup(() => this.r.car?.tune?.(null)); }
  set(accel = 1, grip = 1, brake = 1) {
    const q = (n: number) => Math.round(n * 20) / 20, key = `${q(accel)},${q(grip)},${q(brake)}`;
    if (key === this.key || !this.r.car) return;
    this.key = key;
    this.r.car.tune?.({ accel: q(accel), grip: q(grip), brake: q(brake) });
  }
}

export class Passing {
  private r: Run; private at: XZ; private low = Infinity; private wait = 0; private over = 0; private onward: number;
  constructor(r: Run, at: XZ) { this.r = r; this.at = at; this.onward = this.len(at, r.lot.at); }
  private len(a: XZ, b: XZ) { return this.r.route(a, b)?.length ?? dist(a, b) * 1.3; }
  gone(dt: number) {
    const me = this.r.carAt, z = this.r.lot.at;
    if (dist(me, z) < 60) return true;
    if ((this.wait -= dt) > 0) return false;
    this.wait = 3;
    const more = this.len(me, this.at) + this.onward - this.len(me, z);
    this.low = Math.min(this.low, more);
    this.over = more > this.low + 220 * this.r.atlas.scale ? this.over + 1 : 0;
    return this.over >= 2;
  }
}

export class Careful {
  private r: Run; private path: Path | null = null; private to: XZ | null = null; private age = 0;
  constructor(r: Run) { this.r = r; }
  speed(to: XZ, top: number, bend = 6) {
    if (!this.to || dist(this.to, to) > 4 || ++this.age > 150) { this.to = to; this.age = 0; this.path = this.r.route(this.r.carAt, to); }
    const p = this.path;
    if (!p) return top;
    const s = p.project(this.r.carAt).s;
    let v = top;
    for (let q = 0; q <= 70; q += 7) {
      const a = p.sample(s + q - 6), b = p.sample(s + q + 10), turn = Math.acos(clamp(a.dx * b.dx + a.dz * b.dz, -1, 1));
      if (turn < 0.3) continue;
      const vc = Math.max(bend, top - turn * 14);
      v = Math.min(v, Math.sqrt(vc * vc + 5 * q));
    }
    return v;
  }
}
