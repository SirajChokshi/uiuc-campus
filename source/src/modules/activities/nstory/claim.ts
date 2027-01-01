import { about, storyWho } from './persona.ts';
import { partAllowed, storyText } from '../peaceful-story/gate.ts';
import { poseSign, signsUp, TABLE as SETUP } from '../peaceful-story/table.ts';
import { phrase } from '../keys-offers/words.ts';
import { spares } from '../peaceful-people/rules.ts';
import { droveOff } from '../play-fix/story/alight.ts';
import { expectOn } from '../play-world/story/plan.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { Stop } from '../packs/story/atlas.ts';
import { beat, reached, skippable } from '../packs/story/beats.ts';
import { gathering, waitingSpot } from '../packs/story/framing.ts';
import { anim, attempt, mover } from '../packs/story/hooks.ts';
import type { Person } from '../packs/story/person.ts';
import { clamp } from '../packs/story/rules.ts';
import type { Char, Stage } from '../packs/story/stage.ts';
import { kit, type Step } from '../plan.ts';
import { surroundings } from './curtain.ts';
import { HANG, rivalBanner, rivalSkirt } from './tableprops.ts';

const CREW: Char[] = ['bea', 'junie', 'arlo'];
const BARKS: [Char, string][] = [['junie', 'Timber!'], ['arlo', 'Expensed!'], ['bea', 'And scene!']];
const REACH = 2.6, TABLE = 3.2;

const rel = (c: XZ, [fx, fz]: XZ, f: number, r: number): XZ => [c[0] + fx * f - fz * r, c[1] + fz * f + fx * r];

export interface Pitch { at: XZ; yaw: number; front: XZ; guards: XZ[]; marks: XZ[]; eye: XZ }

export function pitchFor(st: Stage, to: Stop): Pitch {
  const S = st.s.sites, host = S.open(waitingSpot(to, [to.dx, to.dz], 9, 1, 3.4), 14, 1);
  const parked = { position: { x: to.lane[0], y: 0, z: to.lane[1] }, yaw: to.yaw, size: { x: 2, y: 1.5, z: 4.4 } } as unknown as Vehicle;
  const g = gathering(st, parked, 3, host), W = surroundings(st, g.mid);
  const view = kit.yawTo(g.mid, g.eye), road = kit.yawTo(g.mid, to.center);
  const lay = (at: XZ, yaw: number, loose: boolean): Pitch | null => {
    const f = yawForward(yaw), p = (a: number, b: number) => rel(at, f, a, b);
    const ok = (q: XZ, m = 0.4) => W.free(q, m) && W.reach(p(1.4, 0), q);
    const front = p(1.5, 0);
    if (!loose && ![[0, -1.9], [0, 0], [0, 1.9], [-0.8, -1.3], [-0.8, 1.3], [1.5, 0]].every(([a, b]) => W.free(p(a, b), 0.35))) return null;
    const pick = (list: number[][], taken: XZ[]) => {
      for (const [a, b] of list) { const q = p(a, b); if (ok(q) && taken.every((o) => dist(o, q) > 1.4)) return q; }
      return null;
    };
    const guards: XZ[] = [];
    for (const opts of [[[3.2, -2.3], [2.6, -2.8], [4, -1.6], [2.2, -1.8]], [[3.2, 2.3], [2.6, 2.8], [4, 1.6], [2.2, 1.8]], [[4.6, 0], [4.2, 0.9], [4.2, -0.9], [3.4, 0]]]) {
      const q = pick(opts, guards) ?? (loose ? S.nearby(front, 2, 4, yaw + guards.length * 1.3 - 1.3) : null);
      if (!q) return null;
      guards.push(q);
    }
    const marks: XZ[] = [];
    for (const opts of [[[0.6, 2.8], [1.2, 2.8], [1.8, 2.6], [0, 3]], [[0.6, -2.8], [1.2, -2.8], [1.8, -2.6], [0, -3]], [[1.4, 4.2], [1.4, -4.2], [2.4, 4], [2.4, -4], [3, 3.6], [3, -3.6]]]) {
      const q = pick(opts, [...guards, ...marks]) ?? pick(opts, marks) ?? (loose ? S.nearby(front, 2, 3.5, yaw + 1.5 * (marks.length + 1)) : null);
      if (!q) return null;
      marks.push(q);
    }
    const eye = [[7.5, 0], [7, 1.5], [7, -1.5], [6, 0], [8.5, 0]].map(([a, b]) => p(a, b)).find((q) => W.free(q, 0.4) && W.reach(q, front) && !W.clutter(q, at));
    if (!eye && !loose) return null;
    return { at, yaw, front, guards, marks, eye: eye ?? g.eye };
  };
  const f = yawForward(view);
  const spots = [rel(g.mid, f, -2.5, 0), rel(g.mid, f, -1, 0), g.mid, g.back, rel(g.mid, f, -3, 2), rel(g.mid, f, -3, -2), rel(g.mid, f, 1.5, 0)];
  const yaws = [view, view + 0.5, view - 0.5, road, road + 0.6, road - 0.6, view + Math.PI];
  for (const yaw of yaws) for (const at of spots) { const got = lay(at, yaw, false); if (got) return got; }
  return lay(g.mid, view, true)!;
}

interface Guard { at: XZ; o: THREE.Object3D; down: boolean; remove(): void }

function tween(st: Stage, secs: number, fn: (k: number) => void, end?: () => void) {
  let t = 0;
  fn(0);
  st.set.movers.add((dt) => { const k = clamp((t += dt) / secs, 0, 1); fn(k); if (k < 1) return true; end?.(); return false; });
}

export class Claim {
  readonly st: Stage;
  readonly pitch: Pitch;
  readonly guards: Guard[];
  readonly table: ReturnType<Stage['prop']>;
  private banner = rivalBanner();
  private skirt = rivalSkirt();
  taken = false;
  readonly calm = !partAllowed('claim:knock');
  readonly log = { knocked: 0, barged: 0, claimed: false };

  constructor(st: Stage, to: Stop) {
    this.st = st;
    const P = (this.pitch = st.world ? st.world.memo(to.curb, 'pitch', () => pitchFor(st, to)) : pitchFor(st, to));
    this.table = st.prop('banner', P.at, P.yaw);
    this.banner.position.copy(HANG);
    if (this.calm) { const sign = this.table.o.children[1]; if (sign) { sign.visible = false; sign.position.y = 0; st.s.cleanup?.(() => { sign.visible = true; sign.position.y = 0; }); } }
    else this.table.o.add(this.banner, this.skirt);
    this.guards = P.guards.map((at) => {
      if (this.calm) {
        const q = st.prop(SETUP.signs[P.guards.indexOf(at)], at, P.yaw);
        poseSign(q.o, 0);
        return { at, o: q.o, down: false, remove: () => q.remove() };
      }
      const q = st.prop('cutout', at, P.yaw + [0.3, -0.3, 0][P.guards.indexOf(at)]);
      q.o.children[0].position.y = 1;
      return { at, o: q.o, down: false, remove: () => q.remove() };
    });
    const mid = rel(P.at, yawForward(P.yaw), 3, 0);
    if (st.world) { st.world.room(mid, 5); return; }
    const free = attempt(() => st.ctx.services.pedestrians?.keepOut?.(mid[0], mid[1], 5));
    if (free) st.s.cleanup(free);
  }

  get left() { return this.guards.filter((g) => !g.down); }
  nearest() { return this.left.reduce<Guard | undefined>((m, g) => (!m || this.st.d(g.at) < this.st.d(m.at) ? g : m), undefined); }

   
  stand(g: Guard) {
    if (g.down) return;
    const st = this.st, n = this.log.knocked++;
    g.down = true;
    st.emote(anim(st.ctx, 'pick_up', 'interact'), 0.8, g.at);
    st.sound('pickup', 0.8, g.at, 1 + n * 0.1); st.feel(0.15); st.burst(g.at);
    const [who, text] = SETUP.cheers[n % SETUP.cheers.length], p = st.get(who);
    if (p?.visible) { if (n < 2) p.bark(text); if (p.mode === 'stand') p.gesture(anim(st.ctx, 'cheer_pump', 'cheer'), 1.4); }
    tween(st, 0.5, (k) => poseSign(g.o, 1 - (1 - k) ** 2));
  }
  knock(g: Guard, barged = false) {
    if (g.down || this.calm) return;
    if (spares('cardboard-guard')) return;
    const st = this.st, n = this.log.knocked++;
    g.down = true;
    if (barged) this.log.barged++;
    const me = st.here, away = dist(me, g.at) > 0.2 ? kit.yawTo(g.at, me) : g.o.rotation.y;
    if (!barged) st.emote(anim(st.ctx, n === 2 ? 'shove' : 'punch', 'punch'), 0.7, g.at);
    const fall = () => {
      const body = g.o.children[0];
      g.o.rotation.y = away;
      st.sound('wood_break', 0.7, g.at, 1 + n * 0.12); st.sound('impact_wood', 0.8, g.at); st.feel(0.35); st.burst(g.at);
      const [who, text] = BARKS[n % BARKS.length], p = st.get(who);
      if (p?.visible) { if (n < 2) p.bark(text); if (p.mode === 'stand') p.gesture(anim(st.ctx, 'cheer_pump', 'cheer'), 1.4); }
      tween(st, 0.75, (k) => {
        const drop = Math.min(1, k / 0.7), bounce = k > 0.7 ? Math.sin(((k - 0.7) / 0.3) * Math.PI) * 0.18 : 0;
        const a = (drop * drop * Math.PI) / 2 * 0.97 - bounce;
        body.rotation.x = a; body.position.set(0, Math.cos(a) + 0.05 + Math.sin(drop * Math.PI) * 0.25, Math.sin(a) + drop * 0.5);
      });
    };
    if (barged) fall(); else st.after(0.22, fall);
  }

  take() {
    if (this.taken) return;
    const st = this.st, P = this.pitch;
    this.taken = this.log.claimed = true;
    if (this.calm) {
      st.emote(anim(st.ctx, 'handoff', 'interact'), 0.9, P.at);
      st.after(0.3, () => {
        const sign = this.table.o.children[1];
        if (sign) { sign.visible = true; tween(st, 0.7, (k) => { sign.position.y = -1.2 * (1 - k) ** 2; }); }
        st.burst(P.front, 110); st.sound('cheer', 0.8); st.sound('applause', 0.6);
      });
      return;
    }
    st.emote(anim(st.ctx, 'throw', 'interact'), 0.9, P.at);
    st.after(0.3, () => {
      st.sound('gust', 1, P.at); st.sound('paper', 1, P.at); st.feel(0.5);
      const b = this.banner;
      if (st.world) {
        tween(st, 1.1, (k) => {
          b.position.set(HANG.x + k * 3.2, HANG.y + Math.sin(k * Math.PI) * 1.2 - k * k * (HANG.y - 0.08), HANG.z - k * 1.2);
          b.rotation.set((k * Math.PI) / 2, k * 0.8, -k * 0.6 * (1 - k));
          this.skirt.position.set(0, 0.02 * k, -k * 0.9);
          this.skirt.scale.set(1, Math.max(0.05, 1 - k * 1.5), 1);
        });
        st.burst(P.front, 110); st.sound('cheer', 0.8); st.sound('applause', 0.6);
        return;
      }
      tween(st, 1.1, (k) => {
        b.position.set(HANG.x + k * 3.5, HANG.y + Math.sin(k * Math.PI) * 1.6 - k * 1.5, HANG.z - k * 1.2);
        b.rotation.set(k * 2.5, k * 1.5, -k * 5);
        b.scale.setScalar(Math.max(0.01, 1 - k * k));
        this.skirt.scale.set(1, Math.max(0.01, 1 - k * 3), 1);
      }, () => { b.removeFromParent(); this.skirt.removeFromParent(); });
      const o = this.table.o;
      tween(st, 0.6, (k) => o.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.08));
      st.burst(P.front, 110); st.sound('cheer', 0.8); st.sound('applause', 0.6);
      for (const g of this.guards) g.remove();
    });
  }
}

const of = (st: Stage, to: Stop): Claim => (st.s.data.claim ??= new Claim(st, to));

export function stakeTable(st: Stage, to: Stop) {
  if (!st.prop || (st as { rehearsing?: boolean }).rehearsing) return;
  const c = of(st, to), P = c.pitch;
  st.enter(storyWho('bea', st.ctx.services.characters), P.marks[0], 'wave', to.lane);
}

export function claimTable(to: Stop): Step {
  let c: Claim, phase: 'arrive' | 'clear' | 'claim' | 'cheer' = 'arrive', t = 0, braking = 0, out = false, crew: Person[] = [];
  const alight = (st: Stage) => {
    if (out) return;
    out = true;
    st.unload();
    CREW.forEach((w, i) => { const p = st.need(storyWho(w, st.ctx.services.characters), c.pitch.marks[i]); st.send(p, c.pitch.marks[i], i ? anim(st.ctx, 'hands_on_hips', 'idle') : 'wave', i ? c.pitch.front : st.here, 5.5, true); });
  };
  const celebrate = (st: Stage) => {
    phase = 'cheer'; t = 0; step.text = 'Celebrate with the club';
    skippable(st);
    const P = c.pitch, f = yawForward(P.yaw), me: XZ = [st.here[0], st.here[1]];
    const across = (me[0] - P.at[0]) * -f[1] + (me[1] - P.at[1]) * f[0], ahead = clamp((me[0] - P.at[0]) * f[0] + (me[1] - P.at[1]) * f[1], 0.8, 3);
    const W = surroundings(st, P.at), side = across > 0 ? -1 : 1;
    const spots: XZ[] = [], used = [0];
    for (const o of [1.3, -1.3, 2.5, -2.5, 3.6, -3.6]) for (const a of [0, -0.4, 0.6]) {
      const b = o * side, q = rel(P.at, f, ahead + a, across + b);
      if (spots.length < 3 && used.every((u) => Math.abs(u - b) > 1.1) && W.free(q, 0.3) && W.reach(me, q)) { spots.push(q); used.push(b); }
    }
    const mid = rel(P.at, f, ahead * 0.6, across * 0.5);
    const from = st.s.ground(P.eye, 1.8), at = st.s.ground(mid, 1.35);
    let k = 0, joined = false;
    st.frame(null);
    st.shoot({ from, at: () => at, fov: 52 }, 1, (dt) => {
      k += dt;
      const m = (dt / 60) * clamp(1.2 - k / 10, 0, 1);
      from.x += (at.x - from.x) * m; from.z += (at.z - from.z) * m;
      if (st.P.vehicle || st.d(me) > 3) { st.cut(0.6); return; }
      if (!joined && k > 1.2) { joined = true; attempt(() => mover(st.ctx).perform?.(anim(st.ctx, 'cheer_pump', 'cheer'), 2, { face: kit.yawTo(st.here, P.eye), hold: true })); }
    });
    crew = CREW.map((w, i) => {
      const p = st.need(storyWho(w, st.ctx.services.characters), P.marks[i]), cheer = anim(st.ctx, ['cheer_jump', 'cheer_pump', 'clap'][i], 'cheer');
      st.send(p, spots[i] ?? P.marks[i], cheer, P.eye, 4, true);
      return p;
    });
    st.after(2, () => st.burst(P.front, 70));
    st.say(c.calm ? SETUP.end : ['Bea: I held off Chip for ten minutes with a dramatic monologue.', 'Text from Chip: My cutouts! Those were load-bearing synergies.'], true);
  };
  const step = beat({ text: 'Save the table' }, {
    at: to.curb, radius: REACH,
    past: { crew: CREW, after: (st) => { stakeTable(st, to); const k = of(st, to); for (const g of k.left) { g.down = true; if (k.calm) poseSign(g.o, 1); } const sign = k.table.o.children[1]; if (k.calm && sign) sign.visible = true; k.taken = k.log.claimed = true; } },
    open(st, s) {
      c = of(st, to); phase = 'arrive'; t = braking = 0; out = false; crew = [];
      s.at = c.pitch.front;
      st.carry([c.calm ? SETUP.arrive : 'Bea: And the cavalry arrives! Get out here and evict these cardboard Chips!']);
      st.s.cleanupStep(st.s.prompt({
        label: () => (c.calm ? (phase === 'claim' ? SETUP.hang : SETUP.sign) : phase === 'claim' ? 'Take back the table' : 'Knock over cardboard Chip'), at: null, priority: 2,
        enabled: () => st.onFoot && ((phase === 'clear' && !!c.nearest() && st.d(c.nearest()!.at) < REACH) || (phase === 'claim' && st.d(c.pitch.front) < TABLE)),
        run: () => {
          if (phase === 'clear') { const g = c.nearest(); if (g) { if (c.calm) c.stand(g); else c.knock(g); } }
          else if (phase === 'claim') { c.take(); celebrate(st); }
        },
      }));
    },
    tick(st, dt, s) {
      const v = st.P.vehicle;
      if (v && phase !== 'cheer') {
        if (phase === 'arrive') st.brake(v, dt);
        braking += dt;
        if (Math.abs(v.speed) < 0.8 || braking > 3.5) alight(st);
        if (phase !== 'arrive' && droveOff(st.d(c.pitch.front))) { s.progress = 'Drive back to the table'; st.goal = { mode: 'drive', at: to.lane }; return; }
        s.progress = phrase('vehicle', 'drive', (k) => `Get out of the car (${k})`, () => st.key('Get out of the car (F)'));
        st.goal = { mode: 'exit', at: c.pitch.front };
        return;
      }
      if (phase === 'cheer') {
        t += dt; s.progress = undefined;
        st.goal = { mode: 'talk', at: st.here };
        return t > 3 && !st.busy && (crew.every((p) => p.mode === 'stand') || t > 9);
      }
      if (!st.onFoot) return;
      alight(st);
      if (phase === 'arrive') { phase = 'clear'; st.frame(c.pitch.at, 2.5); }
      const sp = Math.hypot(st.P.velocity.x, st.P.velocity.z);
      if (sp > 5.5 && partAllowed('claim:barge')) for (const g of c.left) if (reached(st, g.at, 0.9)) c.knock(g, true);
      const g = c.nearest();
      if (g) {
        s.at = g.at; s.text = storyText('Knock over Chip’s cardboard guards');
        s.progress = c.calm ? signsUp(c.log.knocked, c.guards.length) : `${c.log.knocked}/${c.guards.length} flattened`;
        st.goal = { mode: st.d(g.at) < REACH - 0.6 ? 'use' : 'walk', at: g.at };
        return;
      }
      if (phase === 'clear') { phase = 'claim'; st.say(c.calm ? SETUP.ready : about('chip', 'Junie: Now rip {his} banner off our table!'), true); }
      s.at = c.pitch.front; s.text = storyText('Take back the club’s table'); s.progress = undefined;
      st.goal = { mode: st.d(c.pitch.front) < 1.6 ? 'use' : 'walk', at: c.pitch.front };
    },
    hide: () => phase === 'cheer',
    draw(st, fx) {
      if (phase === 'cheer') return;
      if (phase === 'claim') { fx.cue(c.pitch.front[0], c.pitch.front[1], st.s.color, st.s.icon); return; }
      const g = c.nearest();
      if (g) fx.cue(g.at[0], g.at[1], st.s.color, st.s.icon);
    },
    close(st) { st.frame(null); },
  });
  return expectOn(step, { at: to.curb, uses: CREW, set: (st) => stakeTable(st, to) });
}
