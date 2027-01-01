import type { XZ } from '../../../../core/data.ts';
import { Grid, chunkId, segDist } from '../../util.ts';
import type { InfraPlan } from '../plan.ts';
import type { Sink } from '../types.ts';
import { GAUGE, PLATE, TIE } from './dims.ts';
import { MILES, SIGNALS, surveyed, type Guard } from './facts.ts';
import * as G from './gear.ts';
import { along, mkAt, reachOf, walk, type At, type Course, type Net, type Span, type Track, type Turnout } from './net.ts';
import { STAND, midway, sideY } from './track.ts';

export type GearKind = 'signal' | 'dwarf' | 'relay' | 'hut' | 'milepost' | 'whistle' | 'buffer' | 'stand' | 'crossing' | 'trough';
export interface Gear { kind: GearKind; x: number; y: number; z: number; yaw: number; label?: string }
interface Spot { x: number; y: number; z: number; a: At; side: number; d: number; t: Track; s: number; u: number }

const MILE = 1609.34;
const SMALL = new Set<GearKind>(['dwarf', 'stand', 'whistle', 'milepost', 'trough']);
const yawTo = (dx: number, dz: number) => Math.atan2(-dx, -dz);
const facing = (a: At, dir: number) => yawTo(a.rz * dir, -a.rx * dir);
const tieOn = (t: Track, a: At) => a.y + TIE + t.lift - a.dip;

export class Lineside {
  p: InfraPlan; net: Net; gear: Gear[] = [];
  private fences = new Grid<XZ[]>(16);
  constructor(p: InfraPlan, net: Net) {
    this.p = p; this.net = net;
    const zone = new Set<number>(), cell = (x: number, z: number) => Math.floor(x / 32) * 65536 + Math.floor(z / 32);
    for (const t of net.tracks) for (let s = 0; s < t.len + 16; s += 16) {
      const [x, z] = t.line.pt(Math.min(s, t.len));
      for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) zone.add(cell(x + i * 32, z + j * 32));
    }
    for (const b of p.M.F.barriers) for (let i = 1; i < b.pts.length; i++) {
      const a = b.pts[i - 1], c = b.pts[i];
      if (zone.has(cell(a[0], a[1])) || zone.has(cell(c[0], c[1]))) this.fences.add([a, c], Math.min(a[0], c[0]) - 3, Math.min(a[1], c[1]) - 3, Math.max(a[0], c[0]) + 3, Math.max(a[1], c[1]) + 3);
    }
    for (const it of p.M.F.items) if (it.kind === 'crossbuck' && !it.fixed) p.take(it, 'drop');
    for (const t of net.tracks) for (const e of [0, 1] as const) if (t.ends[e] === 'stop') this.buffer(t, e);
    for (const T of net.turnouts) this.turnout(T);
    this.crossings();
    this.signals();
    this.milestones();
  }
  private nearTrack(x: number, z: number, r: number) { return this.net.near(x, z, r).length > 0; }

  private add(kind: GearKind, x: number, y: number, z: number, yaw: number, draw: (o: Sink) => void, label?: string) {
    this.gear.push({ kind, x, y, z, yaw, label });
    this.p.add(x, z, (o) => { if (!o.lod || !SMALL.has(kind)) draw(o); });
  }
  private rig(kind: GearKind, x: number, y: number, z: number, yaw: number, f: (g: G.Rig) => void, o: { tall?: boolean; label?: string } = {}) {
    this.add(kind, x, y, z, yaw, (s) => { const g = new G.Rig(s, x, y, z, yaw, 0.12, o.tall); f(g); g.end(); }, o.label);
  }

  private clear(x: number, z: number, r: number) {
    if (this.nearTrack(x, z, 2.3 + r * 0.5) || this.fences.at(x, z).some(([a, b]) => segDist(x, z, a, b) < r + 0.4)) return false;
    return this.p.free(x, z, r);
  }
  private beside(c: Course, d: number, off: number, r: number, side = 1, reach = 24, either = true): Spot | null {
    const hi = reachOf(c, 2000), lo = -reachOf({ ...c, dir: -c.dir as 1 | -1 }, 2000);
    for (let i = 0; i * 3 <= reach; i++) for (const sg of i ? [1, -1] : [1]) for (const sd of either ? [side, -side] : [side]) for (const more of [0, 0.8]) {
      const q = d + i * 3 * sg;
      if (q < lo || q > hi) continue;
      const { t, s } = walk(c, q);
      if (t.bridge || t.span(s, 3) || t.laps.some((l) => !l.host && s > l.s0 - 2 && s < l.s1 + 2)) continue;
      const a = along(c, q), u = sd * (off + more), x = a.x + a.rx * u, z = a.z + a.rz * u;
      if (!this.clear(x, z, r)) continue;
      this.p.hold(x, z, r);
      return { x, z, y: sideY(this.p.M, t, s, u, x, z), a, side: sd, d: q, t, s, u };
    }
    return null;
  }

  private buffer(t: Track, e: 0 | 1) {
    if (t.bridge || this.net.chains[t.chain].len < 12) return;
    const wood = t.look.grade === 'dead', c: Course = { t, s: e ? t.len : 0, dir: e ? -1 : 1 }, a = along(c, 2.2);
    if (t.span(walk(c, 2.2).s, 3) || this.p.claimed(a.x, a.z) || this.net.near(a.x, a.z, 2.5, t).length || this.p.M.F.inBuilding(a.x, a.z, 1)) return;
    const y = tieOn(t, a), yaw = facing(a, 1), back = wood ? 0.6 : -0.2;
    this.rig('buffer', a.x, y, a.z, yaw, (g) => G.buffer(g, wood));
    this.p.box(a.x + Math.sin(yaw) * back, y - 0.3, a.z + Math.cos(yaw) * back, 2.2, wood ? 1.1 : 1.4, wood ? 2.2 : 2.6, yaw, 'rail');
  }

  private turnout(T: Turnout) {
    const d = midway(T), a = along(T.host, d), u = -T.side * STAND, { t, s } = walk(T.host, d);
    if (t.bridge || t.span(s, 2)) return;
    const x = a.x + a.rx * u, z = a.z + a.rz * u, y = tieOn(t, a) + 0.02, yaw = facing(a, T.side);
    if (!this.nearTrack(x, z, 2)) {
      this.p.hold(x, z, 1);
      this.rig('stand', x, y, z, yaw, (g) => G.stand(g, T.powered));
      this.p.box(x, y - 0.3, z, 0.6, T.powered ? 0.66 : 1.4, T.powered ? 1.3 : 0.5, yaw, 'rail');
    }
    if (!T.powered) return;
    if (T.host.t.look.welded) this.p.add(T.x, T.z, (o) => {
      if (!o.near) return;
      for (const d of [-14, T.clear + 40]) for (const c of d < 0 ? [T.host] : [T.host, T.branch]) {
        const q = along(c, d), k = walk(c, d).t;
        for (const sd of [-1, 1]) o.put('rail.splice', q.x + q.rx * sd * GAUGE, tieOn(k, q) + PLATE, q.z + q.rz * sd * GAUGE, facing(q, 1));
      }
    });
    const dw = this.beside(T.branch, T.clearB + 60, 2.7, 0.4, T.side, 20, false);
    if (dw) { this.rig('dwarf', dw.x, dw.y, dw.z, facing(dw.a, 1), (g) => G.dwarf(g, 'red')); this.p.post(dw.x, dw.y, dw.z, 0.3, 1, 'rail'); }
  }

  private crossings() {
    const done: XZ[] = [];
    const all: { t: Track; sp: Span }[] = this.net.tracks.flatMap((t) => (t.look.grade === 'dead' ? [] : t.spans.filter((sp) => sp.kind === 'road').map((sp) => ({ t, sp }))));
    for (const { t, sp } of all) for (const r of sp.roads) {
      const road = r.st.e;
      if (r.st.minor || done.some((q) => Math.hypot(q[0] - r.x, q[1] - r.z) < 30)) continue;
      done.push([r.x, r.z]);
      const [, , dx, dz] = road.line.at(road.line.project(r.x, r.z)[0]);
      const group = all.filter((o) => o.sp.roads.some((q) => Math.hypot(q.x - r.x, q.z - r.z) < 30));
      const tracks = new Set(group.map((o) => o.t.chain)).size;
      const guard: Guard = { lights: group.some((o) => o.sp.guard.lights), gate: group.some((o) => o.sp.guard.gate), bell: group.some((o) => o.sp.guard.bell) };
      const o = { ...guard, tracks, id: code(r.x, r.z) }, hut = guard.gate || road.rank >= 4;
      for (const d of road.oneway ? [1] : [1, -1]) {
        const spot = this.approach(r.x, r.z, dx * d, dz * d, road.hw);
        if (!spot) continue;
        const [x, z, fx, fz] = spot, y = this.p.ground(x, z);
        this.p.hold(x, z, 0.6);
        this.rig('crossing', x, y, z, yawTo(-fx, -fz), (g) => G.crossingPost(g, o), { tall: true, label: guard.gate ? 'gate' : guard.lights ? 'lights' : 'sign' });
        this.p.post(x, y, z, guard.lights ? 0.3 : 0.1, 3, 'crossbuck');
      }
      if (guard.lights) for (const c of [{ t, s: sp.s1, dir: 1 }, { t, s: sp.s0, dir: -1 }] as Course[]) {
        const b = hut ? this.beside(c, 14, 5.5, 2.4, 1, 12) : this.beside(c, 10, 4.6, 1.4, 1, 12);
        if (b) { this.cabinet(b, hut ? 'hut' : 'case', c); break; }
      }
      if (t.rank <= 1 && road.rank >= 3) for (const c of [{ t, s: sp.s0, dir: 1 }, { t, s: sp.s1, dir: -1 }] as Course[]) {
        if (reachOf({ ...c, dir: -c.dir as 1 | -1 }, 450) < 420) continue;
        const q = along(c, -400);
        if (this.gear.some((g) => g.kind === 'whistle' && Math.hypot(g.x - q.x, g.z - q.z) < 300)) continue;
        const w = walk(c, -400), m = w.t.mile(w.s);
        if (all.some((o) => o.t.chain === t.chain && Math.abs(o.t.mile(o.sp.s0) - m) < 80)) continue;
        const b = this.beside(c, -400, 3.4, 0.3, 1, 15);
        if (b) { const ns = /norfolk/i.test(t.look.operator); this.rig('whistle', b.x, b.y, b.z, facing(b.a, -1), (g) => G.whistle(g, ns)); this.p.post(b.x, b.y, b.z, 0.08, 2, 'rail'); }
      }
      break;
    }
  }

  private approach(x: number, z: number, dx: number, dz: number, hw: number): number[] | null {
    const { L, g, F } = this.p.M;
    for (let back = 4; back <= 30; back += 1.5) {
      let px = x - dx * back, pz = z - dz * back, fx = dx, fz = dz, w = hw;
      const h = g.near(px, pz, 6, (e) => e.cls === 'drive' && !e.hidden && !e.bridge).find((q) => Math.abs(q.dx * dx + q.dz * dz) > 0.8);
      if (h) { const k = h.dx * dx + h.dz * dz > 0 ? 1 : -1; px = h.x; pz = h.z; fx = h.dx * k; fz = h.dz * k; w = h.e.hw; } else if (back > 8) return null;
      for (const more of [0.9, 1.6, 2.4, 3.4, 4.5]) {
        const o = w + more, qx = px - fz * o, qz = pz + fx * o;
        if (this.nearTrack(qx, qz, 3.6) || L.onRoad(qx, qz, 0.6) || F.inBuilding(qx, qz, 0.5) || this.p.claimed(qx, qz)) continue;
        if (g.near(qx, qz, 4, (e) => e.cls === 'walk' && !e.hidden).some((q) => q.d < q.e.hw + 0.35) || L.band(qx, qz)?.key === 'sidewalk') continue;
        if (this.gear.some((q) => Math.hypot(q.x - qx, q.z - qz) < 3) || (F.byChunk.get(chunkId(qx, qz)) ?? []).some((it) => Math.hypot(it.x - qx, it.z - qz) < 1.2 && it.kind !== 'crossbuck')) continue;
        if (this.fences.at(qx, qz).some(([a, b]) => segDist(qx, qz, a, b) < 0.6)) continue;
        return [qx, qz, fx, fz];
      }
    }
    return null;
  }

  private cabinet(b: Spot, size: 'hut' | 'case' | 'box', c: Course) {
    const yaw = yawTo(-b.a.rx * b.side, -b.a.rz * b.side), hut = size === 'hut', [w, h, d] = hut ? [3, 2.4, 2.4] : size === 'case' ? [2.1, 1.8, 1.1] : [1.4, 1.5, 0.75];
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    let y = b.y;
    for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) {
      const px = b.x + i * w * cs + j * d * sn, pz = b.z - i * w * sn + j * d * cs;
      y = Math.max(y, sideY(this.p.M, b.t, b.s, (px - b.a.x) * b.a.rx + (pz - b.a.z) * b.a.rz, px, pz));
    }
    this.rig(hut ? 'hut' : 'relay', b.x, y, b.z, yaw, (g) => G.relay(g, w, h, d, hut), { tall: hut });
    this.p.box(b.x, y - 0.5, b.z, w, h + 1.2, d, yaw, 'rail');
    if (hut) this.p.light({ x: b.x - sn * (d / 2 + 0.8), y: y + 2.8, z: b.z - cs * (d / 2 + 0.8), color: 0xffd9a0, power: 1.2, range: 9 });
    this.p.hold(b.x, b.z, hut ? 3.5 : 1.2);
    const r = hut ? 22 : 14;
    this.trough(c, b.d - r, b.d + r, b);
  }

  private trough(c: Course, d0: number, d1: number, feed: Spot) {
    const M = this.p.M, a = mkAt(), off = feed.side * 3.3, runs: number[][][] = [];
    const at = (d: number, u: number, lift: number) => {
      const { t, s } = walk(c, d);
      along(c, d, a);
      const x = a.x + a.rx * u, z = a.z + a.rz * u;
      if (t.bridge || t.span(s, 4) || t.laps.some((l) => s > l.s0 && s < l.s1) || this.nearTrack(x, z, 2.8) || M.L.onRoad(x, z, 0.5) || M.g.near(x, z, 3, (e) => e.cls === 'walk').some((h) => h.d < h.e.hw + 0.3)) return null;
      return [x, sideY(M, t, s, u, x, z) + lift, z];
    };
    let run: number[][] = [];
    const close = () => { if (run.length > 2) runs.push(run); run = []; };
    for (let d = d0; d <= d1; d += 1.2) {
      const q = at(d, off, 0.07), prev = run[run.length - 1];
      if (!q) close(); else if (!prev || Math.hypot(prev[0] - q[0], prev[2] - q[2]) > 0.5) run.push(q);
    }
    close();
    if (!runs.length) return;
    const n = Math.ceil(Math.abs(feed.u - off)), spur: number[][] = [];
    for (let i = 0; i <= n; i++) { const q = at(feed.d, off + ((feed.u - off) * i) / Math.max(1, n), 0.06); if (q) spur.push(q); }
    if (spur.length > 1) runs.push(spur);
    const m = runs[0][runs[0].length >> 1];
    this.add('trough', m[0], m[1], m[2], 0, (o) => {
      const k = o.mid;
      for (const r of runs) for (let i = 0; i + 1 < r.length; i++) {
        const p = r[i], q = r[i + 1], gap = o.near ? 0.008 : 0, h = 0.5 + ((i * 7 + 3) % 5) * 0.03;
        const pt = (f: number, dy: number) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f + dy, p[2] + (q[2] - p[2]) * f];
        k.paint('precast', 0xffffff, h, 0.6); k.strut(pt(gap, -0.03), pt(1 - gap, -0.03), 0.36, 0.06);
        k.paint('concrete', 0xffffff, 0.4, 0.7); k.strut(pt(0, -0.2), pt(1, -0.2), 0.3, 0.3);
      }
    });
  }

  private signals() {
    const spots: { c: Course; aspects: [G.Aspect, G.Aspect]; T?: Turnout }[] = [];
    const far = (c: Course, r: number) => { const a = along(c, 0); return spots.every((q) => { const b = along(q.c, 0); return Math.hypot(a.x - b.x, a.z - b.z) > r; }); };
    const main = (t: Track) => t.look.signalled && t.look.grade === 'main';
    for (const T of this.net.turnouts) if (main(T.host.t) && far(T.host, 500)) spots.push({ c: T.host, aspects: ['green', 'green'], T });
    for (const D of this.net.diamonds) if (main(D.a) && far({ t: D.a, s: D.sa, dir: 1 }, 300)) {
      spots.push({ c: { t: D.a, s: D.sa, dir: 1 }, aspects: ['amber', 'amber'] });
      if (D.b.rank <= 1) spots.push({ c: { t: D.b, s: D.sb, dir: 1 }, aspects: ['red', 'red'] });
    }
    if (this.net.surveyed) for (const [x, z] of SIGNALS) {
      const h = this.net.near(x, z, 10).find(([t]) => main(t));
      if (h && far({ t: h[0], s: h[1], dir: 1 }, 500)) spots.push({ c: { t: h[0], s: h[1], dir: 1 }, aspects: ['green', 'red'] });
    }
    for (const ch of this.net.chains) {
      const t = ch.links[0].t;
      if (!main(t) || (this.net.surveyed && surveyed(t.name))) continue;
      const n = Math.max(1, Math.round(ch.len / 2200)), c = this.courseOf(t.chain);
      for (let i = 0; i < n; i++) { const w = walk(c, ((i + 0.5) / n) * ch.len), q: Course = { t: w.t, s: w.s, dir: 1 }; if (ch.len > 600 && far(q, 800)) spots.push({ c: q, aspects: ['green', 'amber'] }); }
    }
    for (const { c, aspects, T } of spots) ([1, -1] as const).forEach((d, i) => {
      const cc: Course = { t: c.t, s: c.s, dir: (c.dir * d) as 1 | -1 };
      const room = reachOf({ ...cc, dir: -cc.dir as 1 | -1 });
      const b = this.beside(cc, -Math.min(room - 10, T ? (d > 0 ? 45 : T.clear + 320) : 110), 3.3, 0.8, 1, 30);
      if (!b) return;
      const yaw = facing(b.a, -1), label = String(Math.round(this.mileage(b.t.chain).mile(b.t.mile(b.s)) * 5) * 2 + i), asp = aspects[i];
      this.rig('signal', b.x, b.y, b.z, yaw, (g) => G.signal(g, asp, label, T ? 2 : 1), { tall: true, label });
      this.p.post(b.x, b.y, b.z, 0.4, 6, 'rail');
      const hut = !!T && i === 0, r = this.beside(cc, b.d - 9, hut ? 6.5 : 4.8, hut ? 2.4 : 1.2, b.side, 16);
      if (r) this.cabinet(r, hut ? 'hut' : 'box', cc);
    });
  }

  private courseOf(ci: number): Course { const l = this.net.chains[ci].links[0]; return { t: l.t, s: l.dir > 0 ? 0 : l.t.len, dir: l.dir as 1 | -1 }; }
  private mileage(ci: number) {
    const ch = this.net.chains[ci], f = this.net.surveyed ? MILES.find((q) => ch.links.some((l) => l.t.name === q.line)) : undefined;
    const h = f && this.net.near(f.at[0], f.at[1], 15).find(([t]) => t.chain === ci);
    let m0 = 0, v0 = 10 + (ch.links[0].t.seed % 200) + 0.37, up = 1;
    if (f && h) {
      const a = h[0].at(h[1]);
      m0 = h[0].mile(h[1]); v0 = f.mile;
      up = ((f.up[0] - a.x) * a.rz - (f.up[1] - a.z) * a.rx) * h[0].sense > 0 ? 1 : -1;
    }
    return { mile: (m: number) => v0 + (up * (m - m0)) / MILE, m: (v: number) => m0 + up * (v - v0) * MILE };
  }

  private milestones() {
    this.net.chains.forEach((ch, ci) => {
      if (ch.len < 800 || !ch.links.some((l) => l.t.rank <= 1)) return;
      const M = this.mileage(ci), a = M.mile(0), b = M.mile(ch.len), c = this.courseOf(ci);
      for (let v = Math.ceil(Math.min(a, b)); v <= Math.max(a, b); v++) {
        const q = this.beside(c, M.m(v), 3.4, 0.4, 1, 40);
        if (!q || q.t.rank > 1) continue;
        const n = String(v);
        this.rig('milepost', q.x, q.y, q.z, facing(q.a, 1), (g) => G.milepost(g, n), { label: n });
        this.p.post(q.x, q.y, q.z, 0.1, 2.3, 'rail');
      }
    });
  }
}

const code = (x: number, z: number) => { const h = Math.abs(Math.round(x * 31 + z * 17)); return `${480000 + (h % 9000)}${'ABCDEFGHKMNPRSTWXY'[h % 18]}`; };
