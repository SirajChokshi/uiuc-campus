import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { MARSHAL, RIVALS, type Cast, type Host, type OnRoute, type RivalFloat } from '../api.ts';
import { FANS, type Fans } from '../crowds.ts';
import type { Look, Who } from '../looks.ts';
import { jostle } from '../temper.ts';
import { across, free, type Layout } from './layout.ts';

export const LOOKS: Look[] = ['judges', 'table', 'chair', 'trophy', 'arch', 'cannon', 'flag', 'balloons', 'sign', 'kazoo', 'kazooFlat', 'crate'];
const IDLE: Anim[] = ['wave', 'clap', 'idle', 'hands_on_hips', 'cheer_pump'];
const JOY: Anim[] = ['cheer', 'cheer_jump', 'cheer_pump', 'dance', 'clap'];
const SOFT = { judge: () => true };

export interface Section { s: number; at: XZ; post: XZ; side: number; fans: Fans; people: Figure[]; heckler: Figure | null; stolen: boolean; won: boolean; calm: number }
export interface Prop { s: number; at: XZ; post: XZ; o?: THREE.Object3D; size: number }

export class Stage {
  h: Host; L: Layout; road: OnRoute;
  judges: Figure[] = []; sections: Section[] = []; rival: RivalFloat | null = null; riders: Figure[] = [];
  private base = 0; private taken: XZ[] = []; private t = 0; private cast: Cast;

  constructor(h: Host, L: Layout) {
    this.h = h; this.L = L; this.road = h.on(L.stand);
    this.cast = { role: 'extra', judge: (o) => { if (o.byPlayer) jostle(h, o, 0.03); return true; } };
  }

  real(l: Look) { return this.h.looks.own(l); }
  put(l: Look, p: XZ, yaw: number, k = 1, solid = true) {
    if (!this.h.looks.has(l)) return undefined;
    const o = this.h.dress(l, p, yaw, solid ? SOFT : { kind: 'exempt' });
    if (k !== 1) o.scale.setScalar(k);
    this.taken.push(p);
    return o;
  }
  open(from: XZ, p: XZ, gap = 1.2) { return free(this.h.roads.sites, from, p) && this.taken.every((q) => dist(q, p) > gap); }
  person(who: Who, p: XZ, to: XZ, anim: Anim, or: Anim = 'idle', c?: Cast) {
    const f = this.h.cast(who, p, kit.yawTo(p, to), 'idle', c ?? (who === 'prankster' ? undefined : this.cast));
    f?.play(anim, or);
    return f;
  }
  pose(f: Figure | null | undefined, a: Anim, or: Anim = 'cheer') { if (f && !this.h.lost(f) && !this.seated.has(f)) f.play((a !== 'dance' && this.acts.get(f)) || a, or); }
  private seated = new Set<Figure>();
  private acts = new Map<Figure, Anim>();
  private shown = -1;


  stand() {
    const { h, L } = this, c = L.at, face = kit.yawTo(c, this.road.at), at = (f: number, r: number) => local(c, face, f, r);
    const judge = h.looks.anim('judge');
    if (this.real('judges')) {
      const o = at(-1, 0), seats = h.looks.seats('judges');
      this.put('judges', o, face, 1, false);
      for (const s of seats) {
        const f = this.person('judge', local(o, face, -s.z, s.x), this.road.at, h.looks.anim('seated'), 'sit', this.bench);
        if (f) { f.lift = s.y; f.yaw = face + (s.yaw ?? 0); f.place(); f.watch(h.sh.ride); this.seated.add(f); this.judges.push(f); }
      }
      if (!seats.length) for (const r of [-1.6, 0, 1.6]) this.seat(at(1.6, r), judge);
    } else {
      if (this.h.looks.real('table')) for (const r of [-1.5, 1.5]) this.put('table', at(-1.3, r), face);
      else this.put('judges', at(-1.2, 0), face);
      if (this.h.looks.real('chair')) for (const r of [-3.4, 3.4]) this.put('chair', at(-1.2, r), face);
      for (const r of [-1.5, 0, 1.5]) this.seat(at(1.1, r), judge);
    }
    for (const r of [-4.6, 4.6]) {
      const p = at(0.4, r);
      if (this.open(this.road.at, p)) this.put(h.looks.has('flag') ? 'flag' : 'balloons', p, face, h.looks.has('flag') ? 1 : 1.3);
    }
    if (this.real('trophy')) { const p = at(1.4, 3); if (this.open(this.road.at, p, 0.8)) this.put('trophy', p, face, 1.6, false); }
    if (this.h.looks.real('sign')) { const p = at(1.8, -3); if (this.open(this.road.at, p, 0.8)) this.put('sign', p, face); }
    for (const r of h.sh.low ? [] : [-6, 6]) { const p = at(0.8, r); if (this.open(this.road.at, p)) { this.person('band', p, this.road.at, h.looks.anim('drum'), 'cheer'); this.taken.push(p); } }
    for (const r of [3.9, -3.9, 7.4]) {
      const p = at(1.6, r);
      if (!this.open(this.road.at, p, 0.8)) continue;
      const f = this.person('marshal', p, this.road.at, h.looks.anim('megaphone', 'wave'), 'wave', { ...this.bench, name: MARSHAL });
      f?.watch(h.sh.ride); this.taken.push(p);
      break;
    }
    if (h.looks.has('arch')) { const q = h.on(L.halt + 10); this.put('arch', q.at, q.yaw, 1, false); }
    if (this.real('cannon')) for (const r of [-3.2, 3.2]) { const p = at(2.6, r); if (this.open(this.road.at, p, 0.8)) this.put('cannon', p, face, 1, false); }
    this.taken.push(c, at(0, 3), at(0, -3));
  }
  private bench: Cast = { role: 'host', name: 'the judge', judge: (o) => { if (o.byPlayer) jostle(this.h, o, 0.04, 'Head judge'); return true; } };
  private seat(p: XZ, anim: Anim) {
    const q = free(this.h.roads.sites, this.road.at, p, 0.3) ? p : this.L.at;
    const f = this.person('judge', q, this.road.at, anim, 'idle', this.bench);
    if (f) { f.watch(this.h.sh.ride); this.judges.push(f); }
  }

  section(s: number, side: number, n: number, i: number, heckle = false): Section {
    const h = this.h, fits = FANS.filter((f) => f.at.includes(h.place(this.road.at).kind));
    const pool = [...fits, ...FANS.filter((f) => !fits.includes(f))];
    let best = { s, side, spots: [] as XZ[] };
    search: for (const d of [0, 6, -6, 12, -12]) for (const sd of [side, -side]) {
      const u = clamp(s + d, 10, h.path.length - 6), q = h.on(u);
      const spots = h.kerb(u, 24).filter((p) => across(q, p) * sd > 0 && this.taken.every((t) => dist(t, p) > 2.5) && this.sections.every((x) => dist(x.at, p) > 9));
      if (spots.length > best.spots.length) best = { s: u, side: sd, spots };
      if (spots.length >= n) break search;
    }
    const q = h.on(best.s), spots = best.spots.slice(0, n);
    const at: XZ = spots.length ? [spots.reduce((a, p) => a + p[0], 0) / spots.length, spots.reduce((a, p) => a + p[1], 0) / spots.length] : h.on(best.s, best.side * (q.width / 2 + 1.5)).at;
    const sec: Section = { s: best.s, at, post: q.at, side: best.side, fans: pool[(i + Math.floor(this.L.stand)) % pool.length], people: [], heckler: null, stolen: false, won: false, calm: 0 };
    spots.forEach((p, k) => {
      const band = k % 3 === 1, who: Who = band ? 'band' : k % 3 === 2 ? 'cheerleader' : 'crew', idle = IDLE[(k + i) % IDLE.length];
      const act = band ? h.looks.anim('drum') : h.looks.anim(who === 'cheerleader' ? 'cheer' : 'waveFlag', idle);
      const f = this.person(who, p, q.at, act, 'wave');
      if (f && act !== idle) this.acts.set(f, act);
      if (f) { f.watch(h.sh.ride); sec.people.push(f); }
    });
    if (heckle) {
      const p = best.spots[n] ?? h.on(best.s + 5, best.side * (q.width / 2 + 1.4)).at;
      if (this.open(q.at, p)) sec.heckler = this.person('prankster', p, at, 'hands_on_hips');
    }
    for (const d of [-1, 1]) {
      const p = h.on(best.s + d * (n * 0.9 + 2.5), best.side * (q.width / 2 + 1.6)).at;
      if (!this.open(q.at, p, 2)) continue;
      const l: Look = h.looks.has('flag') ? 'flag' : 'balloons';
      this.put(l, p, kit.yawTo(p, q.at), l === 'balloons' ? 1.15 : 1);
      if (h.sh.low) break;
    }
    this.sections.push(sec);
    return sec;
  }

  prop(l: Look, s: number, side: number, k: number): Prop {
    const h = this.h;
    for (const d of [0, 5, -5, 10, -10, 15]) for (const sd of [side, -side]) {
      const q = h.on(clamp(s + d, 10, h.path.length - 4));
      for (const out of [1.8, 3, 4.2]) {
        const p = local(q.at, q.yaw, 0, sd * (q.width / 2 + out));
        if (this.open(q.at, p, 3) && this.sections.every((x) => dist(x.at, p) > 6)) return { s: q.s, at: p, post: q.at, size: k, o: this.put(l, p, kit.yawTo(p, q.at), k, false) };
      }
    }
    const q = h.on(s);
    return { s, at: local(q.at, q.yaw, 0, side * q.width / 2), post: q.at, size: k };
  }

  float(from: number) {
    const { h, L } = this;
    this.base = Math.min(from, L.rival - 6);
    const r = (this.rival = h.rivalFloat(h.stretch(this.base, L.rival), 0, 0));
    if (!r) return;
    r.park(-L.side * L.lane);
    for (const n of h.sh.low ? [0] : [0, 1]) {
      const s = r.spot(n);
      const f = h.cast('prankster', r.at, r.v.yaw, 'idle');
      if (!f) continue;
      f.carried = true; f.play(h.looks.anim('kazoo'), 'cheer');
      f.each = () => {
        const v = r.v;
        f.p = local([v.position.x, v.position.z], v.yaw, -s.z, s.x); f.yaw = v.yaw + (s.yaw ?? Math.PI + s.x);
        f.ch.object.position.set(f.p[0], v.position.y + s.y, f.p[1]); f.ch.object.rotation.y = f.yaw;
      };
      f.each(0); this.riders.push(f);
    }
  }


  get rivalS() { return this.rival ? this.base + this.rival.s : this.L.rival; }
  get rivalAt(): XZ { return this.rival?.at ?? this.h.on(this.L.rival).at; }
  roll(s: number, top = 9) { if (this.rival) this.rival.cruise = clamp((Math.min(s, this.L.rival) - this.rivalS) * 0.7, 0, top); }
  gloat(a: Anim, or: Anim = 'cheer') { for (const f of this.riders) this.pose(f, a, or); }

  burst(p: XZ, k = 1, color?: string, up = 2.5) { this.h.sh.burst('confetti', this.h.sh.s.ground(p, up), { count: Math.round(90 * k), scale: 1.2 + 0.6 * k, ...(color ? { color } : {}) }); }
  purple(p: XZ, k = 1, up = 3) { this.burst(p, k, RIVALS.shirt, up); }
  spray(k = 1) {
    const v = this.h.sh.ride, vel = { x: -Math.sin(v.yaw) * v.speed, y: 0, z: -Math.cos(v.yaw) * v.speed };
    for (const s of [-1, 1]) this.h.sh.burst('confetti', this.h.sh.s.ground(local(this.h.here, v.yaw, 3, s), v.size.y + 0.4), { count: Math.round(60 * k), scale: 1.5, velocity: vel, dir: { x: Math.cos(v.yaw) * s * 0.8, y: 1, z: -Math.sin(v.yaw) * s * 0.8 } });
  }

  steal(c: Section) { c.stolen = true; c.won = false; c.calm = 0; c.people.forEach((f) => this.pose(f, 'dance')); this.pose(c.heckler, this.h.looks.anim('kazoo')); }
  win(c: Section) {
    c.stolen = false; c.won = true; c.calm = 0;
    c.people.forEach((f, i) => f.after(i * 0.06, () => this.pose(f, JOY[i % JOY.length])));
    const x = c.heckler;
    if (x && !this.h.lost(x)) {
      x.play('cower');
      const q = this.h.on(c.s - 16), to = local(q.at, q.yaw, 0, c.side * (q.width / 2 + 2));
      if (this.open(q.at, to, 0.5) && this.h.roads.sites.clearLine(x.p, to)) x.after(1, () => x.walk(() => to, 4, undefined, 'hands_on_hips'));
    }
  }
  roar(p: XZ, r = 35) {
    for (const c of this.sections) if (!c.stolen && dist(c.at, p) < r) { c.people.forEach((f, i) => this.pose(f, JOY[(i + 1) % JOY.length])); if (!c.won) c.calm = this.t + 3; }
  }
  judge(mood: 'pleased' | 'sour' | 'calm') {
    const a = mood === 'pleased' ? 'clap' : mood === 'sour' ? 'hands_on_hips' : this.h.looks.anim('judge');
    this.judges.forEach((f) => { this.pose(f, a, 'cheer'); if (mood === 'sour' && !this.h.lost(f)) f.act('shake_head'); });
  }
  score(k: number) {
    const n = Math.round(k * 10);
    if (n === this.shown) return;
    this.shown = n;
    for (const f of this.seated) this.h.looks.score(f.ch, k);
  }
  tick(dt: number) {
    this.t += dt;
    for (const c of this.sections) if (c.calm && this.t > c.calm) { c.calm = 0; c.people.forEach((f, i) => this.pose(f, IDLE[i % IDLE.length], 'wave')); }
  }
}
