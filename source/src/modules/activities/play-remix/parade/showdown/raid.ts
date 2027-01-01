import type { XZ } from '../../../../../core/data.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { type Float, type Host, type Mark, type Rail } from '../api.ts';
import type { RideLook } from '../looks.ts';
import { across } from './layout.ts';
import type { Stage } from './stage.ts';

export interface Raider {
  r: Rail | null; ride?: RideLook; f: Figure | null; home: XZ;
    o: number; dir: number;
    lead: number;
  float: Float; hits: number; need: number; on: number; puff: number; bump: number; dealt: number; cap: number;
  state: 'wait' | 'come' | 'wind' | 'hit' | 'gone'; held: boolean; wait: number; dodge: number; beaten: boolean; m: Mark; prank: boolean;
}

const WIND = 1.2;

export class Raid {
  st: Stage; h: Host; gang: Raider[] = []; dealt = 0;
  private used = 0; private lurkers: Figure[] = [];
  onBeat?: (q: Raider) => void; onHit?: (q: Raider) => void;

  constructor(st: Stage) { this.st = st; this.h = st.h; }

  prepare(rides: RideLook[]) {
    const { h } = this, e = this.st.L.entry;
    if (e) {
      const hold = Math.max(0, e.lead - 40);
      rides.forEach((ride, i) => {
        const cut = Math.max(0, hold - i * 8), path = cut > 1 ? kit.trim(e.path, cut, e.path.length) : e.path;
        const r = h.raider(ride, path, 0);
        if (!r) return;
        r.park(i % 2 ? 1.6 : -1.6); r.yields = false;
        this.gang.push(this.make({ r, ride, o: e.join + e.lead - (e.path.length - path.length), dir: -1, lead: e.lead - (e.path.length - path.length) }));
      });
      return;
    }
    const L = this.st.L;
    rides.forEach((_, i) => {
      const q = h.on(L.halt - 8 - i * 16), p = h.kerb(q.s, 12).find((k) => this.st.open(q.at, k, 2) && this.st.sections.every((c) => dist(c.at, k) > 5));
      const f = p && this.st.person('prankster', p, q.at, 'hands_on_hips');
      if (f) this.lurkers.push(f);
    });
  }

  private make(o: Partial<Raider>): Raider {
    const q: Raider = { r: null, f: null, home: [0, 0], o: 0, dir: 1, lead: 0, float: this.h.lead, hits: 0, need: 2, on: 0, puff: 0, bump: 0, dealt: 0, cap: 0, state: 'wait', held: false, wait: 0, dodge: 0, beaten: false, prank: false, m: null as unknown as Mark, ...o };
    q.m = { at: () => this.at(q), r: 2, up: 1.4, weight: 4, label: 'Drive off the raider', live: () => this.live(q) && !q.held && q.wait <= 0 && q.dodge <= 0, hit: () => this.hit(q) };
    return q;
  }
  at(q: Raider): XZ { return q.r ? q.r.at : q.f!.p; }
  live(q: Raider) { return q.state === 'come' || q.state === 'wind' || q.state === 'hit'; }
  get active() { return this.gang.filter((q) => this.live(q)); }
  owns(v?: Vehicle) { return !!v && this.gang.some((q) => q.r?.v === v); }
  private s(q: Raider) { return q.o + q.dir * q.r!.s; }

  private targets() { return this.h.healthy.filter((f) => !f.out && !f.away).sort((a, b) => b.hp - a.hp); }
  private pick(q: Raider, fleet: Float[], taken: Float[]) {
    const cost = (f: Float) => Math.abs(f.s - (q.r ? this.s(q) : this.h.path.project(q.home).s)) + (taken.includes(f) ? 20 : 0) + (1 - f.hp) * 60;
    return [...fleet].sort((a, b) => cost(a) - cost(b))[0];
  }

  launch(n: number, rides: RideLook[], need: number, damage: number, held = false, stagger = 0): Raider[] {
    const { h } = this, fleet = this.targets(), out: Raider[] = [];
    if (!fleet.length) return out;
    for (let i = 0; i < n; i++) {
      const want = rides[i % rides.length], q0 = this.gang.find((g) => g.state === 'wait' && g.ride === want);
      let q = q0 ?? this.gang.find((g) => g.state === 'wait');
      if (!q) q = this.behind(want, i) ?? this.afoot();
      if (!q) break;
      q.float = this.pick(q, fleet, out.map((x) => x.float));
      q.need = need + (q.ride === 'raiderVan' ? 2 : q.ride === 'raiderCar' ? 1 : 0);
      q.cap = damage / n; q.prank = i === 0 && this.used === 0; q.state = 'come'; q.held = held; q.wait = i * stagger;
      if (q.r) { q.r.side = this.lane(i) * q.dir; q.r.speed = Math.max(q.r.speed, 12); }
      h.cannon.target(q.m); out.push(q);
    }
    this.used += out.length;
    return out;
  }
  private lane(i: number) { return (i % 2 ? -1 : 1) * this.st.L.side * clamp(this.st.L.lane, 2.6, 3.2); }
  private clear(q: Raider) {
    const r = q.r!, s = this.s(q), open = this.st.L.side * q.dir, h = this.h;
    if (this.st.rival && Math.abs(s - this.st.rivalS) < 22) { if (r.side * open < 0) r.side = open * 2.8; return; }
    const ahead = (h.pos - s) * q.dir;
    if (ahead < 0 || ahead > 30 || q.state === 'wind' || q.state === 'hit') return;
    const me = across(h.on(h.pos), h.here) * q.dir;
    if (Math.abs(me - r.side) < 2.2) r.side = (me > 0 ? -1 : 1) * 2.8;
  }

  private behind(ride: RideLook, i: number): Raider | undefined {
    const { h } = this, tail = Math.min(h.pos, ...h.healthy.map((f) => f.s));
    for (const d of [62, 80, 100, 130, 170, 220]) {
      const s = Math.max(2, tail - d - i * 8);
      if (h.seen(h.on(s).at)) continue;
      const r = h.raider(ride, h.stretch(s, h.path.length), 12);
      if (!r) return undefined;
      r.park(this.st.L.side * 2.8); r.yields = false; r.speed = 14;
      const q = this.make({ r, ride, o: s, dir: 1 }); this.gang.push(q);
      return q;
    }
    return undefined;
  }
  private afoot(): Raider | undefined {
    const f = this.lurkers.shift();
    if (!f || this.h.lost(f)) return undefined;
    const q = this.make({ f, home: f.p }); this.gang.push(q);
    return q;
  }

  creep() {
    this.gang.filter((q) => q.state === 'wait' && q.r).forEach((q, i) => {
      const to = q.lead - 22 - i * 8;
      q.r!.cruise = clamp((to - q.r!.s) * 0.8, 0, 8);
    });
  }
  hit(q: Raider) {
    if (!this.live(q)) return;
    q.hits++; this.onHit?.(q);
    if (q.f) q.f.act('flinch');
    if (q.hits >= q.need) { q.beaten = true; this.leave(q); this.onBeat?.(q); return; }
    q.dodge = q.ride === 'raiderVan' ? 0.25 : 0.6;
    if (q.r) q.r.side = Math.sign(q.r.side || 1) * (Math.abs(q.r.side) > 3 ? 2.5 : 3.6);
    if (q.state === 'hit') { q.state = 'wind'; q.on = WIND * 0.3; }
  }
  bump(v: Vehicle | undefined, now: number) {
    const q = this.gang.find((g) => g.r?.v === v);
    if (q && this.live(q) && now - q.bump > 1) { q.bump = now; this.hit(q); }
  }
  leave(q: Raider) {
    if (q.state === 'gone') return;
    q.state = 'gone';
    if (q.r) {
      q.r.yields = true; q.r.cruise = 15;
    } else if (q.f && !this.h.lost(q.f)) {
      const f = q.f, home = q.home;
      f.walk(() => home, 4.2, undefined, q.beaten ? 'cower' : 'cheer');
    }
  }

  tick(dt: number) {
    const { h } = this;
    for (const q of this.gang) {
      if (q.r && q.state !== 'wait') this.clear(q);
      if (!this.live(q)) continue;
      if (q.float.out || q.float.away) {
        const f = this.targets()[0];
        if (!f) { this.leave(q); continue; }
        q.float = f; q.state = 'come';
      }
      if (q.f && h.lost(q.f) && !q.held) { q.hits = q.need; q.beaten = true; this.leave(q); this.onBeat?.(q); continue; }
      let gap: number;
      if (q.r) {
        gap = (q.float.s - this.s(q)) * q.dir;
        if (gap < -8) { const f = this.targets().find((c) => (c.s - this.s(q)) * q.dir > 0); if (f) { q.float = f; gap = (f.s - this.s(q)) * q.dir; } }
        const follow = q.float.speed * q.dir;
        q.r.cruise = clamp(follow + Math.sign(gap) * Math.min(Math.abs(gap), Math.sqrt(8 * Math.abs(gap))), 0, 20);
      } else {
        const f = q.f!, to = () => {
          const c = q.float, sd = (q.home[0] - c.at[0]) * Math.cos(c.yaw) - (q.home[1] - c.at[1]) * Math.sin(c.yaw) < 0 ? -1 : 1;
          return local(c.at, c.yaw, 0, sd * 2.4);
        };
        gap = dist(f.p, to());
        if (gap > 2 && !f.goal) f.walk(to, 4.6, undefined, h.looks.anim('prank'));
      }
      q.dodge -= dt;
      if (!q.held && q.wait > 0) q.wait -= dt;
      if (q.held || q.wait > 0) { if (q.r && gap < 45) q.r.cruise = clamp(q.float.speed * q.dir + (gap - (q.held ? 36 : 30)), 0, 20); continue; }
      if (q.state === 'come') {
        if (Math.abs(gap) < 8) { q.state = 'wind'; q.on = 0; h.sfx('kazoo', 0.7); }
        continue;
      }
      q.on += dt;
      if ((q.puff -= dt) <= 0) {
        q.puff = q.state === 'wind' ? 0.5 : 0.8;
        this.st.purple(this.at(q), q.state === 'wind' ? 0.25 : 0.5, 2);
        if (q.f) q.f.act(h.looks.anim('throw'), h.looks.windup ? q.puff : undefined);
      }
      if (q.state === 'wind') { if (q.on >= WIND) { q.state = 'hit'; if (q.prank && !q.float.pranked) { q.prank = false; h.prank(q.float); } } continue; }
      const d = Math.min(q.cap / 4 * dt, q.cap - q.dealt, Math.max(0, (q.float.hp - 0.1) / h.bite));
      if (d > 0) { q.dealt += d; this.dealt += d; h.hurt(q.float, d, 'Raiders on the float!'); }
    }
  }
}
