import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { BAD, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { shuffled } from '../../../packs/jobs/shift.ts';
import { doublesBack } from '../../../play-popin/onward.ts';
import type { PilotHint } from '../../job.ts';
import type { Roads } from '../../../packs/jobs/roads.ts';
import { kind, type Dressing, type Cargo, type Host, type KindDef, type Live, type Needs, type Piece, type PlanCtx, type Round, type Slot, type Trial } from '../api.ts';
import { nearMiss, Owner } from '../temper.ts';
import { clockFor, dropoff, item, metres, parFor, pickCargo, pickup, round, route } from '../kit.ts';
import { warm } from '../looks.ts';
import { roundScore } from '../rules.ts';
import { beside, forked, type Branch, type Fork, type ForkOpts } from './fork.ts';
import { EASY, frame, harm, lay, touches, type Hazard, type HazardKind } from './hazards.ts';

export type Side = 'short' | 'long';

export interface Plan {
  fork: Fork | null;
  hazards: Hazard[];
    approach: number;
    short: number; long: number;
    wise: Side;
}

export interface Run {
  h: Host; r: Round<Plan>; p: Piece; fork: Fork;
  side?: Side; b?: Branch;
    s: number;
  hits: number; clean: number;
    live: { z: Hazard; o: THREE.Object3D; done: boolean; hit: boolean; crawl?: boolean }[];
}

export interface Extra extends Pick<Live, 'tick' | 'bars' | 'hint' | 'pilot' | 'crashed' | 'delivered' | 'end'> {
  began?(): void;
  chose?(side: Side): void;
  struck?(z: Hazard): boolean;
}

export interface Variant {
  title: string; pitch: string;
  cargo: Cargo[];
  needs?: Needs;
  fork?: ForkOpts;
  hazards: HazardKind[]; count: number;
    reach?: number; sting?: number;
    short: string; long: string;
    said: [string, string];
    tips: [string, string];
  ouch?: Partial<Record<HazardKind, string>>;
    bonus: number; tip: number; praise: string;
    steady: number; steadyPraise?: string; whole?: number;
    extra?: number;
  expect(r: { short: number; long: number; n: number; level: number }): { short: [number, number]; long: [number, number];   along?: number };
  live?(run: Run): Extra;
    folk?(fork: Fork, roads: Roads): NonNullable<Dressing['folk']>;
}

const HINT: Record<HazardKind, string> = {
  bump: 'Bumps ahead! Steer round, slow down or [E] brace',
  works: 'Roadworks ahead! Swing into the open lane',
  squeeze: 'Tight squeeze ahead! Thread the middle or crawl',
  arch: 'Low arch ahead! Slow right down or [E] brace',
};
const OUCH: Record<HazardKind, string> = { bump: 'Ka-thunk!', works: 'Clipped the roadworks!', squeeze: 'Scraped through!', arch: 'Bonked the arch!' };
const ICON: Record<HazardKind, Icon> = { bump: 'wrench', works: 'wrench', squeeze: 'dash', arch: 'dash' };

function trials(v: Variant, r: Round<Plan>, level: number): Trial[] {
  const d = r.data, e = v.expect({ short: d.short, long: d.long, n: d.hazards.length, level });
  const wild = clamp(1 - Math.max(0.4, d.hazards.reduce((t, z) => t + harm(z.kind, 18, false, level, v.sting), 0)) - 0.05, 0.1, 1);
  return [
    { name: 'short', time: d.short + e.short[1], condition: e.short[0], bonus: v.bonus, tip: v.tip },
    { name: 'long', time: d.long + e.long[1], condition: e.long[0], bonus: v.steady + (e.along ?? 0) },
    { name: 'reckless', time: d.short * 0.85, condition: wild, bonus: 0 },
  ];
}

function plan(id: string, name: string, v: Variant, c: PlanCtx): Round<Plan> | null {
  const [cargo] = pickCargo(c, 1, undefined, v.cargo);
  const more = { rides: true, needs: { ...cargo.needs, ...v.needs } };
  if (c.rough) {
    const from = pickup(c, cargo.from), to = from && dropoff(c, from, cargo.to, { near: Math.max(c.near, 250), far: Math.max(c.far, 400) });
    if (!from || !to) return null;
    const t = parFor(from.leg + to.leg, 2, c.level);
    return round(c, { kind: id, variant: name, title: v.title, pitch: v.pitch, items: [item(c, cargo, from, to, more)], extra: v.extra, data: { fork: null, hazards: [], approach: from.leg, short: t, long: t, wise: 'long' } });
  }
  const laid = new Map<Branch, Hazard[]>(), count = v.count + (c.level >= 6 ? 1 : 0);
  const roomy = (b: Branch) => { const z = lay(c.roads, b, v.hazards, count, c.rng); laid.set(b, z); return z.length >= 2; };
  const f = forked(c, cargo, { ...v.fork, roomy });
  if (!f) return null;
  const hazards = laid.get(f.fork.short)!;
  const approach = f.from.leg || metres(c, c.from, f.from.center);
  const S = f.fork.short.path.length, L = f.fork.long.path.length;
  const data: Plan = { fork: f.fork, hazards, approach, short: parFor(approach + S, 2, c.level), long: parFor(approach + L, 2, c.level), wise: 'long' };
  const r = round<Plan>(c, { kind: id, variant: name, title: v.title, pitch: v.pitch, items: [item(c, cargo, f.from, f.to, { ...more, leg: S })], d: approach + L, extra: v.extra, data });
  r.par = Math.ceil(parFor(approach + S + (L - S) * 0.5, 2, c.level) + (v.extra ?? 0));
  r.time = Math.max(Math.ceil(clockFor(approach + L, 2, c.level) + (v.extra ?? 0)), r.par + 20);
  const [a, b] = trials(v, r, c.level).map((t) => roundScore(t.condition, t.time, r.par, t.bonus) + (t.tip ?? 0) * 0.5);
  data.wise = c.rng() < clamp(0.5 + (a - b) * 8, 0.3, 0.7) ? 'short' : 'long';
  const into = approach > 30 ? route(c, c.from, f.from.center) : null;
  if (into) {
    const bs = doublesBack(into, f.fork.short.path), bl = doublesBack(into, f.fork.long.path);
    if (bs !== bl) data.wise = bs ? 'long' : 'short';
  }
  return r;
}

function play(v: Variant, h: Host, r: Round<Plan>): Live {
  const fork = r.data.fork;
  if (!fork) return {};
  const sh = h.sh, run: Run = { h, r, p: h.pieces[0], fork, s: 0, hits: 0, clean: 0, live: [] };
  const who = run.p.item.name, offs: (() => void)[] = [], ways: Partial<Record<Side, () => void>> = {};
  let neared = false, astray = false;
  const owner = new Owner();
  let x: Extra = {}, done = false, paid = false, tap = 0, told = false;
  const clear = () => { for (const o of offs.splice(0)) o(); };
  const want = (): Side => (h.style === 'careless' || h.style === 'short' ? 'short' : h.style === 'long' ? 'long' : r.data.wise);
  const label = (s: Side) => (s === 'short' ? v.short : v.long);

  const commit = (side: Side) => {
    if (run.side) return;
    run.side = side; run.b = fork[side]; run.s = run.b.path.project(h.here).s;
    clear(); ways[side === 'short' ? 'long' : 'short']?.();
    h.chose(side);
    sh.sound('checkpoint', 0.6);
    sh.panel.callout(label(side), side === 'short' ? WARN : GOOD, side === 'short' ? `${run.live.length} hazards. Clean run pays extra` : v.tips[1]);
    sh.say(who, v.said[side === 'short' ? 0 : 1]);
    x.chose?.(side);
  };

  const settle = () => {
    if (paid || !run.side) return;
    paid = true;
    if (run.side === 'short') {
      if (run.clean + run.hits < Math.ceil(run.live.length * 0.6)) { sh.panel.callout('Shortcut skipped', WARN, 'No bonus for the hazards missed'); }
      else if (!run.hits) { h.credit(v.bonus); h.tip(v.tip, v.praise, 'Not a scratch'); }
      else { const k = nearMiss(owner.strain(sh.s.elapsed ?? 0)); if (k > 0.1) h.credit(v.bonus * k, 'Nearly flawless'); }
    }
  };

  const strike = (o: Run['live'][number]) => {
    const z = o.z, m = h.motion;
    o.hit = true;
    const k = harm(z.kind, m.speed, m.braced, h.level, (v.sting ?? 1) * Math.max(1, 3.5 / run.live.length));
    if (k < 0.02) { h.jolt(0.3); return; }
    run.hits++;
    const mood = owner.knock(k, sh.s.elapsed ?? 0);
    h.jolt(clamp(k * 10, 0.6, 1.4));
    sh.sound(z.kind === 'works' ? 'impact_plastic' : run.p.cargo.knock[0], 0.9);
    if (z.kind === 'works' || z.kind === 'squeeze') for (const part of o.o.children) if (part.name === 'jobs-cone') {
      const a = (h.rng() - 0.5) * 3, d = 2 + h.rng() * 3, p0 = part.position.clone();
      sh.stage.animate(0.5, (u) => { part.position.set(p0.x + a * u, Math.sin(u * Math.PI) * 0.8 + 0.2 * u, p0.z - d * u); part.rotation.x = -1.5 * u; });
    }
    if (z.kind === 'arch') sh.burst('confetti', sh.s.ground(h.here, 4), { count: 24, color: '#ff7ab0' });
    if (x.struck?.(z)) return;
    h.hurt(run.p, k, v.ouch?.[z.kind] ?? OUCH[z.kind]);
    sh.remark('ouch', who, owner.say(mood, run.p.cargo.ouch), 5);
  };

  const unseen = (o: Run['live'][number]) => dist(o.z.at, h.here) < 70 && !h.stands!(o.o);
  const ahead = () => run.live.find((o) => !o.done && o.z.s > run.s - 6);

  return {
    patches: false,
    begin() {
      x = v.live?.(run) ?? {};
      warm(sh.s.ctx, ['prop_barricade']);
      for (const z of r.data.hazards) {
        if (!h.staged && dist(z.at, h.here) < 50) continue;
        const o = h.put(z.look, z.at, z.yaw);
        h.cleanup(() => sh.leaveProp(o));
        run.live.push({ z, o, done: false, hit: false });
      }
      x.began?.();
    },
    loaded() {
      for (const side of ['short', 'long'] as Side[]) {
        const b = fork[side], color = side === 'short' ? WARN : GOOD;
        ways[side] = h.way({ path: b.path, color, width: 1.8 });
        offs.push(h.mark({ at: b.gate.at, label: `${label(side)} (${side === 'short' ? 'shorter' : `+${Math.round((b.path.length / fork.short.path.length - 1) * 100)}%`})`, r: 11, color, icon: side === 'short' ? 'bolt' : 'shield', gate: { yaw: b.gate.yaw, width: b.gate.width }, pilot: want() === side, hit: () => commit(side) }));
      }
    },
    tick(dt) {
      if (run.p.state !== 'aboard') return;
      if (!run.side) {
        if (dist(h.here, fork.split) < 40) neared = true;
        for (const side of ['short', 'long'] as Side[]) {
          const b = fork[side], q = b.path.project(h.here, b.gate.s, b.to);
          if (q.d < 12 && q.s > b.gate.s + 5 && q.s < b.to - 10) { commit(side); break; }
        }
      }
      if (run.b) {
        const b = run.b, q = b.path.project(h.here, run.s - 60, run.s + 80);
        astray = false;
        if (q.d < 25) run.s = q.s; else { const g = b.path.project(h.here); if (g.d < 25) run.s = g.s; else astray = g.d > 50; }
        if (h.stands && run.live.some(unseen)) run.live = run.live.filter((o) => !unseen(o));
        for (const o of run.live) {
          if (o.done || (run.side === 'long' || o.z.s > run.s - 30) && dist(o.z.at, h.here) > 30) continue;
          const f = frame(o.z, h.here), len = o.z.kind === 'arch' ? 2.5 : 5;
          if (!o.hit && Math.abs(f.fwd) < len && touches(o.z, f.right, v.reach)) strike(o);
          if ((f.fwd > len + 2 && Math.abs(f.right) < 20) || (run.side === 'short' && run.s > o.z.s + 30)) {
            o.done = true;
            if (run.side === 'short' && !o.hit) { run.clean++; sh.sound('whoosh', 0.4); }
          }
        }
        if (!done && run.s > b.to - 5) { done = true; settle(); ways[run.side!]?.(); }
        if (run.side === 'short' && !told && run.live.length && run.live.every((o) => o.done)) { told = true; settle(); }
      }
      x.tick?.(dt);
    },
    delivered(p, d) {
      settle();
      if (run.side === 'long' && v.steady && p.condition >= (v.whole ?? 0.7)) h.credit(v.steady, v.steadyPraise ?? 'Safe and sound');
      x.delivered?.(p, d);
    },
    crashed: (f) => x.crashed?.(f),
    strain: () => (run.side === 'long' ? 0.6 : 1),
    goal() {
      if (run.p.state !== 'aboard') return undefined;
      if (!run.side) {
        const text = `Pick a way: ${v.short} or ${v.long}`;
        return { text, at: fork.lead > 60 && !neared ? fork.split : undefined };
      }
      const b = run.b!;
      if (done || astray || b.to - run.s < 40) return undefined;
      const at = b.path.sample(Math.min(b.to, b.gate.s + (Math.floor((run.s - b.gate.s + 40) / 160) + 1) * 160)).at;
      return { text: `Follow the ${label(run.side).toLowerCase()} to ${run.p.to.name}`, at };
    },
    hint() {
      if (run.p.state !== 'aboard') return undefined;
      if (!run.side) return `Gold gate: ${v.tips[0]}. Green gate: ${v.tips[1]}`;
      const own = x.hint?.();
      if (own) return own;
      const o = run.side === 'short' ? ahead() : undefined;
      if (o && o.z.s - run.s < 60) return HINT[o.z.kind];
      return undefined;
    },
    bars() {
      const out: Bar[] = [];
      if (run.side === 'short' && run.live.length && !told) out.push({ label: 'Hazards', value: run.clean / run.live.length, text: `${run.clean}/${run.live.length} clean`, color: run.hits ? BAD : WARN });
      return [...out, ...(x.bars?.() ?? [])];
    },
    pilot() {
      if (run.p.state !== 'aboard' || h.busy) return undefined;
      const wild = h.style === 'careless';
      if (!wild && h.spills.some((s) => s.live && dist(s.p, h.here) < 70)) return x.pilot?.();
      const own = x.pilot?.();
      const b = run.b ?? fork[want()];
      const q = b.path.project(h.here, run.b ? run.s - 40 : 0, run.b ? run.s + 60 : b.path.length);
      const mine = run.side === 'short' && !wild ? run.live.filter((o) => !o.done) : [];
      const cruise = !wild && run.p.needs.fade ? { cruise: 15 } : {};
      if (q.d > 20 || q.s > b.to + 10 || b.path.length - q.s < 50) return { ...cruise, ...own };
      if (!run.side) return { ...cruise, ...(b.gate.s - q.s < 30 ? { moment: 'gate' } : {}), ...own };
      if (!mine[0] || mine[0].z.s - q.s > 70) {
        const u = Math.min(b.to, (Math.floor((q.s + 30) / 100) + 1) * 100);
        return { ...cruise, ...(u - q.s > 30 && !done ? { goal: b.path.sample(u).at, stop: false } : {}), ...own };
      }
      const crawl = (o: Run['live'][number]) => o.z.kind === 'arch' || (o.crawl ??= o.z.s - q.s < 60 ? o.z.kind !== 'works' && !!sh.S.vehicles?.near?.(o.z.at[0], o.z.at[1], 45).some((u) => u !== sh.ride && Math.abs(u.speed) > 1) : undefined) === true;
      const pts: XZ[] = [];
      for (let s = q.s + 6; s < Math.min(b.path.length, q.s + 130); s += 6) {
        const i = Math.floor(s / 12), lane = wild ? 0 : Math.min(b.lanes[i] ?? 0, b.lanes[i + 1] ?? 0);
        let off = lane, w = 0;
        for (const o of mine) {
          const d = Math.abs(s - o.z.s), k = clamp(1 - (d - 8) / 24);
          if (k > w && !crawl(o)) { w = k; off = lane + (o.z.line - lane) * k; }
        }
        pts.push(beside(b.path, s, off));
      }
      const out: PilotHint = { goal: pts[pts.length - 1], stop: false, path: pts };
      Object.assign(out, cruise);
      const o = mine[0];
      if (o && o.z.s - q.s < 55) {
        const slow = crawl(o);
        out.cruise = slow ? (o.z.s - q.s < 35 ? EASY - 2 : 10) : 11;
        out.moment = o.z.kind;
        if (slow && o.z.s - q.s < 14 && !h.motion.braced && ++tap % 4 === 0) out.keys = ['KeyE'];
      }
      return { ...out, ...own };
    },
    end() { if (!run.side) h.chose('neither'); x.end?.(); },
  };
}

export function forkedKind(id: string, slots: Slot[], all: Record<string, Variant>, minLevel?: number): KindDef {
  const names = Object.keys(all);
  return kind<Plan>({
    id, slots, variants: names, minLevel,
    cargo: Object.values(all).flatMap((v) => v.cargo),
    plan(c) {
      const first = c.variant && all[c.variant] ? c.variant : shuffled(names, c.rng)[0];
      return plan(id, first, all[first], c);
    },
    play: (h, r) => play(all[r.variant], h, r),
    patches: false,
    dress: (r, roads) => (r.data.fork ? { things: r.data.hazards.map((z) => ({ look: z.look, at: z.at, yaw: z.yaw, r: 8, tall: z.kind === 'arch' ? 5 : 1.5, road: true })), folk: all[r.variant].folk?.(r.data.fork, roads) } : {}),
    trial: (r, level) => trials(all[r.variant], r, level),
  });
}
