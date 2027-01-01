import { fitFrame, frameClear, leastGate, lane, post, span, type Frame, type Open, type Scenery } from '../../clearance/scenery.ts';
import { clamp, type Chassis, type Track } from './track.ts';

export * from '../../clearance/scenery.ts';
export { SELF_CLEARED } from '../../clearance/layout.ts';

export function clearLine(t: Track, sc: Scenery, s: number, x: number, z: number, r: number, y: number, done: Set<string>) {
  let changed = false;
  const w = lane(t.ch);
  const mid = { s: 0, o: 0, d: 0 };
  const look = (fx: number, fz: number, rad: number) => {
    const p = t.project(fx, fz, s, r + 5, r + 5, mid), i = t.i(p.s);
    if (p.s < 0 || p.s > t.length) return;
    if (p.d > 10 || p.o - rad - w >= t.hi[i] || p.o + rad + w <= t.lo[i]) return;
    const key = `${Math.round(fx * 4)},${Math.round(fz * 4)}`;
    if (done.has(key)) return;
    done.add(key);
    t.block(fx, fz, rad, p.s, rad, true);
    changed = true;
  };
  for (const f of sc.gather(x, z, r, y)) {
    const l = Math.hypot(f.bx - f.ax, f.bz - f.az), n = Math.max(0, Math.ceil(l / 1.5));
    for (let k = 0; k <= n; k++) { const u = n ? k / n : 0; look(f.ax + (f.bx - f.ax) * u, f.az + (f.bz - f.az) * u, f.r); }
  }
  if (changed) t.settle();
  return changed;
}

const approach = (ch: Chassis) => (ch.bike ? [8, 4] : [16, 8]);

export function widenLine(t: Track, sc: Scenery, s: number, y: number) {
  const [back, on] = approach(t.ch), w = span(t.ch) + 0.1, at = t.at(s), mid = { s: 0, o: 0, d: 0 };
  if (lineClear(sc, t, s - back, s + on, y, w)) return;
  const i0 = t.i(s - back), i1 = t.i(s + on), ease = Math.max(1, Math.round((t.ch.bike ? 12 : 30) / t.gap));
  const want = new Float32Array(i1 - i0 + 1);
  const spots: [number, number, number][] = [];
  for (const f of sc.gather(at.x, at.z, back + 10, y)) {
    const n = Math.ceil(Math.hypot(f.bx - f.ax, f.bz - f.az) / 1);
    for (let k = 0; k <= n; k++) {
      const u = n ? k / n : 0, p = t.project(f.ax + (f.bx - f.ax) * u, f.az + (f.bz - f.az) * u, s, back + 10, on + 10, mid);
      if (p.d < 12) spots.push([p.s, p.o, f.r]);
    }
  }
  let any = false;
  for (let i = i0; i <= i1; i++) {
    let o = t.line[i];
    for (let pass = 0; pass < 2; pass++) for (const q of spots as unknown as [number, number, number][]) {
      const gap = Math.max(0, Math.abs(q[0] - i * t.gap) - t.ch.halfL), r = q[2] + w;
      if (gap >= r) continue;
      const need = Math.sqrt(r * r - gap * gap), d = o - q[1];
      if (Math.abs(d) < need) o = q[1] + (d < 0 ? -need : need);
    }
    want[i - i0] = clamp(o, t.lo[i], t.hi[i]) - t.line[i];
    any ||= want[i - i0] !== 0;
  }
  if (!any) return;
  let by = 0;
  for (const v of want) if (Math.abs(v) > Math.abs(by)) by = v;
  const a = Math.max(0, i0 - ease), b = Math.min(t.n - 1, i1 + ease), old = t.line.slice(a, b + 1);
  for (let i = a; i <= b; i++) {
    const u = 1 - Math.max(0, i0 - i, i - i1) / ease, k = u * u * (3 - 2 * u);
    t.line[i] = clamp(t.line[i] + by * k, t.lo[i], t.hi[i]);
  }
  if (!lineClear(sc, t, s - back, s + on, y, span(t.ch) - 0.2)) t.line.set(old, a);
}

export function lineClear(o: Open, t: Track, from: number, to: number, y?: number, w = t.ch.halfW) {
  const stride = Math.max(t.gap, w);
  for (let s = Math.max(0, from); s <= Math.min(t.length, to); s += stride) {
    const i = t.i(s), p = t.at(s, t.line[i]);
    if (o.blocked(p.x, p.z, t.yaw(s), w, stride * 0.6, y)) return false;
  }
  return true;
}

export function fitGate(o: Open, t: Track, s: number, want: number, slides: readonly number[], was?: Frame, y?: number, also?: (f: Frame) => boolean): (Frame & { s: number }) | null {
  const ch = t.ch, least = Math.min(want, leastGate(ch));
  if (was && slides.includes(0)) {
    const i = t.i(s), p = t.at(s, t.line[i]), off = (p.x - was.x) * Math.cos(was.yaw) - (p.z - was.z) * Math.sin(was.yaw);
    const [back, on] = approach(ch);
    if (Math.abs(off) <= was.width / 2 - lane(ch) - post(was.width) / 2 && frameClear(o, was, ch.halfL, y) && lineClear(o, t, s - back, s + on, y, span(ch) - 0.2)) return { ...was, s };
  }
  const floors = want > 7.5 ? [8, least] : [Math.max(least + 0.01, Math.min(want, 4)), least];
  for (const floor of also ? floors.slice(0, 1) : floors) {
    for (const d of slides) {
      const at = s + d;
      if (at < 0 || at > t.length || (d && Math.abs(t.k[t.i(at)]) > (ch.bike ? 0.08 : 0.03))) continue;
      const i = t.i(at), p = t.at(at, t.line[i]);
      const f = fitFrame(o, p.x, p.z, Math.atan2(-p.dx, -p.dz), want, floor, ch, y);
      if (!f || (also && !also(f))) continue;
      const [back, on] = approach(ch);
      if (floor > least ? !lineClear(o, t, at - back, at + on, y, span(ch) - 0.2) : d && !lineClear(o, t, at - ch.halfL * 4, at + ch.halfL * 2, y)) continue;
      return { ...f, s: at };
    }
  }
  return null;
}
