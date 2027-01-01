import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { CAP_AT, HAND_AT, Mascot, PLINTH, piece } from '../props.ts';
import type { GaugePanel } from '../../../packs.ts';
import { reached } from '../../../packs/story/beats.ts';
import type { Line } from '../../../packs/story/cast.ts';
import { anim } from '../../../packs/story/hooks.ts';
import type { Person } from '../../../packs/story/person.ts';
import { clamp, toPath } from '../../../packs/story/rules.ts';
import { kit, type Step } from '../../../plan.ts';
import { PARTY, TIRES, type Call, type Variant } from '../contract.ts';
import { ALERT, GOLD, GOOD, task } from '../kit.ts';
import { forced } from '../plan.ts';
import { Voice, type Mood } from '../../../play-patience/patience.ts';
import { Glue, setTime, SPRINT, STEADIED, type Way } from './rules.ts';
import { footingOf } from '../footing.ts';
import { claim, lotOf, putDown, shift, stand as keep } from '../../../play-world/finale/keep.ts';
import { ahead, beside, clear, type Gust, outing, pace, Props, recall, walk } from './scene.ts';

interface Guard { c: Gust; s: number; home: XZ; post: XZ; out: boolean; done: boolean }
interface Set { props: Props; mascot: Mascot; plinth: THREE.Object3D; stand: XZ; goal: XZ; ways: Record<Way, Path>; gates: Record<Way, XZ>; guards: Guard[] }

const WORN = 0.66, SCARE = 1.5;
const mascots = new WeakMap<THREE.Object3D, Mascot>();
const par = (c: { heat: number }) => 17 + c.heat * 2;
const CRACKS: Record<Mood, Line[]> = {
  easy: ['Arlo: Easy does it. He’s papier-mâché, not luggage.'],
  sore: ['Arlo: That was a crack. An acorn crack.', 'Arlo: Gently! His cap just filed a complaint.'],
  cross: ['Arlo: Sir Acorn has seen things.', 'Arlo: I’m holding him together with belief.'],
  done: ['Arlo: At this point he’s a mosaic. A very expensive mosaic.'],
};

function detour(c: Call, a: XZ, b: XZ, direct: Path): Path {
  const len = direct.length, mid = direct.sample(len * 0.45), yaw = kit.yawTo(a, b), flip = c.rng() < 0.5 ? 1 : -1;
  let best: Path | null = null, low = Infinity;
  for (const k of [0.4, 0.3]) for (const side of [flip, -flip]) {
    const q = c.ground(mid.at, Math.max(10, len * k), yaw + side * Math.PI / 2);
    if (direct.project(q).d < 6) continue;
    const p = walk(c.st, a, b, q), cost = Math.abs(p.length - len * 1.3) + (dist(p.sample(7).at, direct.sample(7).at) < 4 ? 20 : 0);
    if (cost < low) { low = cost; best = p; }
    if (cost < 6) return p;
  }
  return best ?? direct;
}

function prepare(c: Call) {
  const st = c.st, props = new Props(c), out = outing(c, c.spot, c.by([30, 32, 34]));
  const stand = out.sample(out.length).at, goal = c.spot, party = c.past.fund === PARTY;
  const plinth = keep(c, 'plinth', stand, 0, () => piece('plinth'));
  const o = keep(c, 'mascot', stand, kit.yawTo(stand, goal), () => { const m = new Mascot(); mascots.set(m.o, m); return m.o; }, {
    up: PLINTH, reset: (q) => mascots.get(q)!.mend(party),
    rest: (q) => {
      if (q.parent === lotOf(c)?.set.root && Math.hypot(q.position.x - plinth.position.x, q.position.z - plinth.position.z) < 0.1) return;
      const at = q.getWorldPosition(new THREE.Vector3()), P = st.P, was: XZ = q.parent ? [at.x, at.z] : [P.position.x, P.position.z];
      const by = ahead([P.position.x, P.position.z], P.yaw ?? 0, 1);
      putDown(q, dist(was, [P.position.x, P.position.z]) < 1 && !st.s.sites.blocked(by, 0.3) ? by : was, 0.8);
    },
  });
  const mascot = mascots.get(o)!;
  mascot.mend(party);
  const back = toPath(out.points.map((q) => q.at).reverse(), 2);
  c.data.set = { props, mascot, plinth, stand, goal, ways: { bold: back, safe: back }, gates: { bold: stand, safe: stand }, guards: [] } satisfies Set;
  c.member().stand('wave', c.stop.lane);
}

function lay(c: Call, set: Set) {
  const { st } = c, { goal, props } = set, F = footingOf(st);
  if (!F.reaches(goal, set.stand)) {
    const d = Math.max(16, dist(goal, set.stand) * 0.8), yaw = kit.yawTo(goal, set.stand);
    const to = [0, 1, -1, 2, -2, 3].map((o) => c.ground(goal, d, yaw + o)).find((q) => dist(q, goal) > 10 && F.reaches(goal, q));
    if (to) {
      const y = st.set.crowd.height(to), back = toPath([to, goal], 2);
      set.stand = to; set.ways = { bold: back, safe: back };
      shift(set.plinth, to, y);
      set.mascot.o.rotation.y = kit.yawTo(to, goal); shift(set.mascot.o, to, y, PLINTH);
    }
  }
  const stand = set.stand, direct = walk(st, stand, goal);
  set.ways = { bold: direct, safe: detour(c, stand, goal, direct) };
  const reach = Math.min(7, direct.length * 0.3);
  set.gates = { bold: direct.sample(reach).at, safe: set.ways.safe.sample(reach).at };
  if (dist(set.gates.bold, set.gates.safe) < 4.5) {
    const yaw = kit.yawTo(stand, set.gates.bold);
    set.gates.safe = [1.4, -1.4, 2, -2].map((o) => ahead(stand, yaw + o, 6)).find((q) => clear(st, stand, q, 1)) ?? c.ground(stand, 6, yaw + 1.4);
    set.ways.safe = toPath([stand, set.gates.safe, ...walk(st, set.gates.safe, goal).points.map((q) => q.at)], 2);
  }
  const n = c.by([2, 2, 3]);
  for (let i = 0; i < n; i++) {
    const s = reach + 4 + (Math.max(0, direct.length - reach - 11) * (i + 0.5)) / n, k = i % 2 ? 1 : -1, mid = direct.sample(s).at;
    const home = [3.5 * k, -3.5 * k, 2.5 * k, -2.5 * k].map((o) => beside(direct, s, o)).find((q) => clear(st, mid, q, 0.6));
    if (home) set.guards.push({ c: props.gust(home, mid), s, home, post: mid, out: false, done: false });
  }
}

function strap(st: Call['st'], car: NonNullable<Call['st']['car']>) {
  const bed = car.kind === 'pickup';
  for (const o of car.object.children.filter((q) => q.name === 'story-load')) o.removeFromParent();
  st.mount('rider', car, 'story-load', 0, car.size.z * (bed ? 0.3 : 0.08), bed ? 1.1 : 0.8);
}

function play(c: Call): Step[] {
  if (!c.data.set) prepare(c);
  lay(c, c.data.set);
  const { props, mascot, stand, goal, ways, gates, guards } = c.data.set as Set, st = c.st, m = mascot.o;
  let phase: 'fetch' | 'choose' | 'carry' | 'hand' = 'fetch', glue: Glue | null = null, way: Way = 'bold', ally: Person | undefined;
  let worn = false, t = 0, s = 0, left = 0, total = 1, late = false, air = false, nag = 0, panel: GaugePanel, offs: (() => void)[] = [];
  let dodge: { g: Guard; at: XZ } | null = null, eased = false, held = 0;

  const wear = () => {
    const P = st.P, body = P.character?.object;
    if (!body || P.vehicle || P.dead) { m.removeFromParent(); return; }
    if (m.parent !== body) body.add(m);
    const k = (P.character.height || 1.75) / 1.78, w = glue?.wobble ?? 0, shake = Math.sin(t * 24) * (0.03 + w * 0.3);
    m.position.set(0, 0.95 * k + Math.abs(Math.sin(t * 11)) * 0.02 * Math.min(1, pace(st) / 4), 0.4 * k);
    m.rotation.set(-0.1, Math.PI, shake, 'YXZ'); m.scale.setScalar(WORN * k);
    mascot.cap.position.set(CAP_AT.x + shake * 0.3, CAP_AT.y + w * 0.12, CAP_AT.z); mascot.cap.rotation.z = shake * 1.5 + Math.min(0.35, (glue?.wear ?? 0) * 0.25);
    mascot.hand.position.set(HAND_AT.x + w * 0.15, HAND_AT.y - Math.min(0.15, (glue?.wear ?? 0) * 0.05), HAND_AT.z);
  };
  const unwear = () => {
    worn = false; props.each = null;
    if (m.parent && m.parent !== props.root) {
      m.updateWorldMatrix(true, false);
      const p = new THREE.Vector3(); m.getWorldPosition(p);
      m.removeFromParent(); m.position.copy(p); m.rotation.set(0, 0, 0, 'XYZ'); props.root.add(m);
    } else if (!m.parent) { m.position.copy(props.chest()); props.root.add(m); }
  };
  const letGo = () => { worn = false; props.each = null; };
  st.s.cleanup(letGo);
  c.cleanup(letGo);

  const voice = new Voice(() => c.rng());
  const felt = (e: '' | 'crack') => {
    if (e !== 'crack') return;
    st.sound('wood_break', 0.6, undefined, 1.3); st.feel(0.5); st.accent(0.4);
    st.s.hud.toast('Crack! Ease off', 2);
    st.say(voice.say(CRACKS[glue!.mood]), true);
  };
  const choose = (w: Way) => {
    way = w; phase = 'carry';
    for (const f of offs.splice(0)) f();
    const party = c.past.fund === PARTY;
    const sal = c.ally === 'sal' && ally ? STEADIED : { cushion: 1, settle: 1 };
    glue = new Glue(w, c.heat, (party ? 0.8 : 1) * sal.cushion, (c.ally === 'bea' && ally ? 1.35 : 1) * sal.settle);
    s = ways[w].project(st.here).s;
    total = left = setTime(Math.max(5, ways[w].length - s - 4) + guards.length * 3, c.heat) + (c.past.fund === TIRES ? 2 : 0);
    panel = { title: 'Wet glue', aside: 'Pristine', gauges: [{ name: 'Steady', value: 1 }, ...(w === 'bold' ? [{ name: 'Time before it sets', value: 1 }] : [])],
      line: w === 'bold' ? 'Sprint in bursts, jog to steady him' : 'Jog. Sprinting shakes him apart',
      note: w === 'bold' ? 'Steer around the gusts' : 'Follow the long way round' };
    st.s.gauges = panel;
    st.sound(w === 'bold' ? 'race_start' : 'pickup', 0.6);
    c.retime(Math.max(par(c), (st.clock ? st.s.elapsed - st.clock.from : 6) + (ways[w].length - s) / (w === 'bold' ? 4.5 : 3.8) + 3));
    if (w === 'bold') {
      st.say('Arlo: The short way! Beat the glue, dodge the gusts!', true);
      if (c.ally === 'bea' && ally && guards.length) {
        const g = guards[0]; g.done = true; g.c.calm();
        st.sound('cloth', 0.8); st.carry(['Bea: I shall shield you from that gust, darling!']);
      }
    } else {
      for (const g of guards) { g.done = true; g.c.calm(); }
      st.say('Arlo: The scenic route. A sound investment.', true);
      if (c.ally === 'bea' && ally) st.carry(['Bea: I’ll fan him with a flyer. Very avant-garde.']);
    }
    if (c.ally === 'sal' && ally) st.carry(['Sal: I’ll walk alongside and keep him chill. Chill is contagious.']);
    if (ally) st.follow(ally, 0, () => goal, true);
  };

  return [task({ text: 'Fetch Sir Acorn', icon: 'delivery' }, {
    at: stand, on: 'foot', heat: () => (glue ? glue.wobble : 0),
    start() {
      ally = c.bringAlly();
      st.say(recall(c, 'Arlo: Fetch Sir Acorn! The change from Gerald’s tires bought slower glue.', 'Arlo: Fetch Sir Acorn! Our $28 balloons are cushioning his wet glue.', 'Arlo: I re-glued Sir Acorn. Fetch him before the wind does!'), true);
    },
    tick(_st, dt, step) {
      t += dt;
      const arlo = c.member();
      if (phase === 'fetch') {
        st.goal = { mode: 'walk', at: stand };
        if (!reached(st, stand, 2.8)) return;
        phase = 'choose';
        st.sound('pickup', 0.8); st.feel(0.2);
        props.fly(m, props.chest, 0.35, 0.6, WORN, () => { if (phase !== 'hand' && !props.over && st.s.live) { worn = true; wear(); props.each = () => { if (worn) wear(); }; } });
        step.text = 'Choose how to carry Sir Acorn'; step.at = gates[forced.pick ?? 'bold'];
        offs.push(st.s.marker({ id: 'arlo-bold', at: gates.bold, kind: 'goal', label: 'Short cut through the gusts', color: GOLD }));
        offs.push(st.s.marker({ id: 'arlo-safe', at: gates.safe, kind: 'goal', label: 'Long, calm way round', color: GOOD }));
        st.say('Arlo: The gusty short cut, or the long calm way?', true);
        return;
      }
      if (phase === 'choose') {
        step.text = 'Choose how to carry Sir Acorn'; step.progress = undefined;
        st.s.gauges ??= { title: 'Pick a way back', gauges: [], line: 'Gold: short cut, race the glue', note: 'Green: long way, take it slow' };
        const aim = gates[forced.pick ?? 'bold'];
        step.at = aim; st.goal = { mode: 'walk', at: aim };
        for (const w of ['bold', 'safe'] as Way[]) if (reached(st, gates[w], 2.6)) { choose(w); return; }
        if (ways.bold.project(st.here).s > 14) choose('bold');
        return;
      }
      if (phase === 'hand') { st.goal = { mode: 'wait', at: st.here }; return (held += dt) > 0.8; }

      const g = glue!, path = ways[way], v = pace(st);
      s = path.project(st.here, Math.max(0, s - 8), s + 25).s;
      if (path.project(st.here, s, s + 0.1).d > 6) s = path.project(st.here).s;
      felt(g.tick(dt, v));
      const up = st.P.grounded === false;
      if (up && !air) felt(g.jolt(0.3));
      air = up;
      nag -= dt;
      if (g.wobble > 0.65 && v > SPRINT && nag <= 0) { nag = 4; arlo.bark('Easy! He’s wobbling!'); st.sound('timer_tick', 0.5); }
      if (way === 'bold') {
        left = Math.max(0, left - dt);
        if (left <= 0 && !late) { late = true; st.sound('error', 0.6); st.s.hud.toast('The glue set crooked!', 2.5); st.say('Arlo: It set! He’s winking now. Permanently.', true); }
        panel.gauges[1].value = left / total;
        for (const q of guards) {
          if (q.done) continue;
          if (!q.out && q.s - s < 13) { q.out = true; q.c.idle = false; q.c.puff(14); st.sound('gust', 0.9, q.c.at, 1.15); }
          if (q.out) q.c.run(q.post, 6, dt);
          if (q.out && st.d(q.c.at) < SCARE) {
            q.done = true; felt(g.jolt(0.4)); q.c.calm();
            q.c.puff(16); st.sound('gust', 1.2, undefined, 1.2); st.feel(0.3); st.s.hud.toast('Caught by a gust!', 1.8);
          } else if (s > q.s + 3) { q.done = true; q.c.calm(); }
        }
      } else if (path.project(st.here).d > 8) {
        if (v > 1) felt(g.jolt(0.3 * dt));
        if (nag <= 0) { nag = 5; arlo.bark('Stay on the calm path!'); }
      }
      panel.gauges[0].value = clamp(1 - g.wobble, 0, 1);
      panel.aside = !g.hurt ? 'Pristine' : g.wear < 1.5 ? 'Scuffed' : 'Battered';
      if (reached(st, goal, 4.5)) {
        phase = 'hand'; held = 0;
        unwear(); claim(m);
        for (const q of guards) q.c.calm();
        const car = c.rank < 2 && st.car && st.d([st.car.position.x, st.car.position.z]) < 40 ? st.car : null;
        arlo.gesture(anim(st.ctx, 'receive', 'interact'), 1);
        if (car) props.fly(m, () => new THREE.Vector3(car.position.x, car.position.y + car.size.y, car.position.z), 0.75, 1.6, 0.64, () => { m.removeFromParent(); if (st.s.live) strap(st, car); st.sound('drop', 0.8); }, 6);
        else props.fly(m, () => new THREE.Vector3(arlo.at[0], arlo.y + 1.1, arlo.at[1]), 0.5, 0.6, 0.05, () => m.removeFromParent());
        st.sound('collect', 0.7); st.burst(goal, g.hurt || late ? 0 : 25);
        return;
      }
      step.text = way === 'bold' ? 'Rush Sir Acorn to Arlo' : 'Carry Sir Acorn the long way';
      step.progress = g.wobble > 0.6 ? 'Steady! Stop sprinting' : way === 'bold' && !late ? `Sets in ${Math.ceil(left)} s` : undefined;
      const off = path.project(st.here).d > 5;
      const next = off || path.length - s < 9 || (way === 'bold' && !eased) ? goal : path.sample(s + 7).at;
      step.at = way === 'safe' && path.length - s > 14 ? path.sample(s + 12).at : goal;
      if (g.wobble > 0.7) eased = true; else if (g.wobble < 0.25) eased = false;
      let aim: XZ = next;
      const q = way === 'bold' && !off ? guards.find((x) => !x.done && x.s > s && x.s - s < 9) : undefined;
      if (q) {
        if (dodge?.g !== q) {
          const m0 = path.sample(q.s), mid = m0.at, k = (q.home[0] - mid[0]) * -m0.dz + (q.home[1] - mid[1]) * m0.dx > 0 ? -1 : 1;
          const at = [3 * k, -3 * k, 2.4 * k, -2.4 * k].map((o) => beside(path, q.s + 2, o)).find((p) => clear(st, mid, p, 0.6) && clear(st, st.here, p, 0.5));
          dodge = at ? { g: q, at } : null;
        }
        if (dodge && st.d(dodge.at) > 1.5) aim = dodge.at;
      } else dodge = null;
      st.goal = { mode: 'walk', at: aim };
    },
    finish() {
      const g = glue!;
      if (way === 'bold' && !late && !g.hurt) { st.s.bonus += 20; st.s.hud.toast('Flawless dash! +$20', 2.5); }
      c.result(g.score(late), { choice: way, note: late ? 'Sir Acorn set crooked' : g.hurt ? 'Sir Acorn a little cracked' : way === 'bold' ? 'Sir Acorn rushed in spotless' : 'Sir Acorn carried in gently' });
      st.say(g.hurt || late ? 'Arlo: Dented. Bea would call that character.' : 'Arlo: Not a scratch. I’m framing the glue receipt.', true);
    },
    close() { for (const f of offs.splice(0)) f(); if (worn) letGo(); },
    draw(_st, fx) {
      if (phase === 'fetch') { fx.beacon(stand[0], stand[1], 1.6, st.s.color, 'delivery', true); return; }
      if (phase === 'hand') return;
      const line = (p: Path, from: number, col: string) => {
        const pts: [number, number][] = [];
        for (let d = from; d < Math.min(p.length, from + 40); d += 3) pts.push(p.sample(d).at);
        if (pts.length > 1) fx.guide(pts, col, 1.4, from);
      };
      if (phase === 'choose') {
        line(ways.bold, 2, GOLD); line(ways.safe, 2, GOOD);
        fx.beacon(gates.bold[0], gates.bold[1], 2, GOLD, 'dash', false);
        fx.beacon(gates.safe[0], gates.safe[1], 2, GOOD, 'shield', false);
        return;
      }
      line(ways[way], s + 1, way === 'bold' ? GOLD : GOOD);
      for (const q of guards) if (q.out && !q.done) fx.beacon(q.c.x, q.c.z, SCARE, ALERT, 'bolt', false);
      fx.beacon(goal[0], goal[1], 2.5, st.s.color, 'delivery', false);
    },
  })];
}

export const glue: Variant = {
  id: 'wet-glue', title: 'Sir Acorn’s glue is wet', onFoot: true,
  plea: ['Text from Arlo: Sir Acorn’s cap fell off. I re-glued it. I need steady hands.', 'Text from Arlo: The glue is wet and the wind is picking up around Sir Acorn.', 'Text from Arlo: I’m out of glue, nerve and receipts. Sir Acorn needs you.'],
  places: ['Mumford Hall', 'Psychology Building', 'Davenport Hall'],
  par, prepare, play,
  way: () => ({ title: 'Loose pieces', label: 'Spare parts', cues: ['grab', 'easy'], prop: 'acorn', bonus: 2, limit: 15, yays: { grab: 'Spare part!', easy: 'Smooth!' },
    hint: { grab: 'Grab a spare acorn!' }, intro: { grab: 'Junie: Spare acorns for Arlo. He’ll want a receipt.', easy: 'Junie: Easy over the bumps. Practice for carrying Sir Acorn.' },
    praise: { grab: ['Junie: Premium oak, Arlo would say.'] } }),
  aboard: 'Arlo: Sir Acorn is secured. Nobody sneeze.',
};
