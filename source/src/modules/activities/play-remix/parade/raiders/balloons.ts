import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { BAD, COOL, GOOD } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { PilotHint } from '../../job.ts';
import { MARSHAL, type Float, type Host, type Mark, type Spot } from '../api.ts';
import { any, CAP, FOE, PURPLE, Raid, type Plan, type Raider, type Spec } from './kit.ts';

const WATER = '#4fb8ff';
type V3 = { x: number; y: number; z: number };

interface Lob { f: Float; from: V3; t: number; len: number; at: V3; side: number; mark: Mark; off: () => void; o?: THREE.Object3D; puff: number; done: boolean }

export class Balloons extends Raid {
  private van: Raider | null = null; private lobs: Lob[] = []; private spare: THREE.Object3D[] = [];
  private thrown = 0; private most = 6; private readonly full: number; private soaked = 0; private stopped = 0; private wind = -1; private rest = 1; private aimAt?: Float;
  constructor(h: Host, spot: Spot<Plan>) { super(h, spot, 0.56); this.most = this.full = h.level >= 6 ? 6 : 5; }

  private spec(f: Float): Spec { return { ride: 'raiderVan', f, nerve: 4, lane: 1, lead: 34, duck: 2.2, honk: 0.25, box: 0.5, least: 15, reach: 30, label: 'Balloon van', weight: 1.5 }; }
  override prepare() {
    const f = this.nth(0), t = this.spot.data.enter;
    if (f && t) { this.van = this.lurk(this.spec(f), t, 50); if (this.van) this.wear(this.van, 'waterBalloons', 0.6, 0.6); }
    const s = this.spot.s + 70;
    if (s < this.h.path.length - 20) this.h.crate(this.h.on(s, -2.5).at);
  }
  open() {
    const f = this.nth(0);
    if (!f) return false;
    const was = this.van, g = (this.van = this.send(this.spec(f), was, 30));
    if (!g) return false;
    if (g !== was) this.wear(g, 'waterBalloons', 0.6, 0.6);
    g.top = 22; g.lane = this.away();
    g.struck = (how) => { if (this.wind >= 0 && (how === 'bump' || (how === 'box' && g.boxed > 1.5))) this.fumble(); };
    this.sh.alarm('Water balloon ambush!', 'A van full of balloons is pulling ahead', 'notify');
    this.sh.say(MARSHAL, 'Water balloons! Those floats are papier-mâché! Mostly!');
    this.sh.also(FOE, 'Forecast says scattered soaking!');
    return true;
  }

  private fumble() {
    const g = this.van!;
    this.wind = -1; this.rest = 2.6; this.thrown++; this.stopped++;
    this.splash(this.sh.s.ground(g.at, 2.6), 1);
    this.note('Fumbled!', 'They soaked themselves');
  }
  private splash(p: V3, k: number) {
    this.sh.burst('splash', p, { count: Math.round(40 * k), scale: 1.4 * k, color: WATER });
    this.sh.burst('confetti', p, { count: Math.round(20 * k), scale: 1, color: WATER });
    this.sh.sound(k > 1 ? 'splash_big' : 'splash', 0.7, p);
  }

  private ring(l: Lob): XZ { return this.h.on(l.f.s + 1, l.side * 3.2).at; }

  private lob(g: Raider, f: Float) {
    const v = g.r.v, from = { x: v.position.x, y: v.position.y + v.size.y + 0.4, z: v.position.z };
    const l: Lob = { f, from, t: 0, len: this.k(3, 2.5), at: { ...from }, side: this.thrown % 2 ? -g.lane : g.lane, mark: null!, off: () => {}, puff: 0, done: false };
    l.mark = { at: () => [l.at.x, l.at.z], r: 4, get up() { return Math.max(1, l.at.y - f.v.position.y); }, weight: 4, label: 'Water balloon', live: () => !l.done && l.t > 0.2, hit: () => this.pop(l, 'Popped!') };
    l.off = this.h.cannon.target(l.mark);
    if (this.h.looks.has('waterBalloon')) {
      l.o = this.spare.pop() ?? this.h.wear('waterBalloon', this.sh.root);
      l.o.visible = true; l.o.scale.setScalar(2.5); l.o.position.set(from.x, from.y, from.z);
    }
    this.lobs.push(l); this.thrown++;
    this.sh.sound('whoosh', 0.6, from, 1.2);
  }
  private end1(l: Lob) { l.done = true; l.off(); if (l.o) { l.o.visible = false; this.spare.push(l.o); } }
  private pop(l: Lob, why: string) {
    if (l.done) return;
    this.end1(l); this.stopped++;
    this.splash(l.at, 1); this.note(why, 'Float kept dry', GOOD);
    this.sh.feel(0.2, 80);
  }

  step(dt: number) {
    const g = this.van!;
    for (const l of this.lobs) {
      if (l.done) continue;
      l.t += dt;
      const k = clamp(l.t / l.len), to = this.sh.s.ground(l.f.at, 2.6);
      l.at = { x: mix(l.from.x, to.x, k), y: mix(l.from.y, to.y, k) + Math.sin(k * Math.PI) * 9, z: mix(l.from.z, to.z, k) };
      if (l.o) { l.o.position.set(l.at.x, l.at.y, l.at.z); l.o.rotation.x += dt * 6; }
      else if ((l.puff -= dt) <= 0) { l.puff = 0.1; this.sh.burst('splash', l.at, { count: 10, scale: 1.5, color: WATER }); this.sh.burst('confetti', l.at, { count: 6, scale: 1, color: WATER }); }
      if (l.f.out) { this.end1(l); continue; }
      if (k > 0.6 && dist(this.h.here, this.ring(l)) < 4.5) { this.splash(this.sh.s.ground(this.h.here, 1.8), 0.8); this.pop(l, 'Caught on the roof!'); continue; }
      if (k >= 1) {
        this.end1(l); this.soaked++;
        this.splash(to, 1.4);
        this.hurt(l.f, this.budget / this.full, 'Soaked!');
      }
    }
    this.lobs = this.lobs.filter((l) => !l.done);

    if (g.live) {
      const lead = this.nth(0);
      if (!lead) { this.timeUp(); return; }
      g.f = lead;
      g.station(dt, Math.sin(this.t * 0.5) * 4);
      const ready = g.arrived && this.line().some((f) => dist(g.at, f.at) < 55);
      if (this.thrown < this.most) {
        if (this.wind >= 0) {
          this.wind += dt / this.k(1.3, 1);
          if (this.wind >= 1) { this.wind = -1; this.rest = this.k(1.9, 1.3); if (this.aimAt && !this.aimAt.out) this.lob(g, this.aimAt); }
        } else if (ready && (this.rest -= dt) <= 0) {
          const l = this.line().filter((f) => dist(g.at, f.at) < 60);
          this.aimAt = l[this.thrown % Math.min(3, l.length)] ?? lead;
          this.wind = 0; this.toot(g.at, 0.5);
        }
      } else if (!this.lobs.length) g.leave(false);
      if (this.t > CAP - 4 && this.wind < 0 && this.thrown) this.most = this.thrown;
    }
    if ((!g.live || this.thrown >= this.most) && !this.lobs.length) this.timeUp();
  }

  timeUp() {
    const share = this.soaked / this.full;
    if (this.soaked <= 2 && (this.stopped > 0 || this.hows.length)) {
      const s = this.soaked === 0 ? 1 : clamp(1 - this.soaked * 0.17, 0.5, 1);
      this.finish(s, this.soaked ? 'Mostly dry!' : 'Bone dry!', this.stopped ? `${this.stopped} balloon${this.stopped > 1 ? 's' : ''} stopped` : this.mostly, any(['Not today, weather!', 'The papier-mâché lives to march again.'], this.h.rng));
    } else if (!this.thrown) this.finish(0.6, 'Balloons never came', '', 'I think they forgot the water.');
    else this.finish(clamp(0.45 - share * 0.5, 0.05, 0.3), 'The floats got drenched', `${this.soaked} direct hits`, 'It’s fine. Soggy is a look. A sad, heavy look.');
  }

  override honk() {
    const g = this.van;
    if (g?.live && this.wind >= 0 && g.d < 32) { this.fumble(); return true; }
    return super.honk();
  }
  override owns(m: Mark) { return this.lobs.some((l) => l.mark === m); }
  goal() { return 'Keep the water balloons off the floats'; }
  hint() {
    if (this.wind >= 0) return 'They’re winding up! Honk [H] to make them fumble';
    if (this.lobs.length) return 'Pop balloons with [Fire] or catch them in the blue ring';
    return 'Fire [Fire] at the balloon van or box it in';
  }
  override target() { return this.van?.live ? this.van.at : this.lobs[0]?.f.at; }
  override paint() {
    if (this.van?.live) this.flag(this.van, !this.lobs.length);
    for (const l of this.lobs) {
      this.sh.beacon(l, this.ring(l), 4, COOL, 'shield', false);
      if (!l.o) this.sh.icon(l.mark, l.at, 1.1, 'cross');
    }
  }
  bar() {
    const left = Math.max(0, this.most - this.thrown);
    return { label: 'Water balloons', value: left / this.most, color: this.wind >= 0 ? BAD : this.van?.live ? COOL : PURPLE, text: `${left} left · ${this.soaked} hit`, urgent: this.wind >= 0 };
  }
  override pilot(): PilotHint {
    const g = this.van, l = this.lobs[0];
    const keys = this.keys();
    if (g?.live && this.wind > 0.3 && g.d < 30 && this.thrown % 2 === 0) keys.push('KeyH');
    if (l && (this.thrown % 2 === 1 || this.h.cannon.ammo <= 1)) return this.escort(l.f.s + 1, l.f.speed, l.side * 3.2, this.h.cannon.ammo <= 1 ? keys : [], true);
    if (!g?.live) return this.idle();
    return this.escort(Math.max(this.h.lead.s + 4, (g.arrived ? g.s : this.h.lead.s + 30) - 16), this.h.lead.speed, -g.lane * 3.4, keys);
  }
  override close() { for (const l of this.lobs) this.end1(l); for (const o of this.spare) o.removeFromParent(); }
}
