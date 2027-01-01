import type { XZ } from '../../../../../core/data.ts';
import { GROUP } from '../../../../../core/physics.ts';
import type { Markers } from '../../../fx.ts';
import { dist, type Path } from '../../../graph.ts';
import type { GaugePanel } from '../../../packs.ts';
import { reached } from '../../../packs/story/beats.ts';
import type { Line } from '../../../packs/story/cast.ts';
import { anim, attempt } from '../../../packs/story/hooks.ts';
import type { Person } from '../../../packs/story/person.ts';
import { clamp, toPath } from '../../../packs/story/rules.ts';
import type { Stage } from '../../../packs/story/stage.ts';
import { kit, type Step } from '../../../plan.ts';
import { lotOf, type Extra, type Lot, type Patch } from '../../../play-world/wake/ground.ts';
import { across, COLORS, type Shout } from '../kit.ts';
import { BeatBar } from './hud.ts';
import type { Spot } from './layout.ts';
import { BEAT, coffeeMark, cupLife, huntMark, jogMark, JOG_PACE, LURE, MENU, NEAR_BEAT, THROWS, hangTime, noteCredit, NOTES, ON_BEAT, orderMark, SUGAR, tubaMark, warmth, type Way } from './ways.ts';
import { keepStory, storyLook } from '../../story-cast.ts';

type Prop = ReturnType<Stage['prop']>;

export interface Post {
  way: Way; spot: Spot;
  at: XZ; gate: XZ;
  helper: Person; stand: { o: Prop['o'] };
  extra: Extra;
  items: { at: XZ }[];
  path: Path;
}

export interface Pitch { at: XZ; side: XZ; rest: XZ; yaw: number }

export interface Play {
  st: Stage; post: Post; sal: Person; shout: Shout; rng: () => number;
  button(label: string | (() => string), on: () => boolean): () => boolean;
  say(l: Line): void;
  seen(what: string): void;
}

export interface Game {
  tick(dt: number, step: Step): number | void;
  draw?(fx: Markers): void;
  back: boolean;
  end?(): void;
}

const off = (p: XZ, yaw: number, r: number): XZ => [p[0] - Math.sin(yaw) * r, p[1] - Math.cos(yaw) * r];


function roomy(lot: Lot, from: XZ, p: XZ, r = 1) {
  const S = lot.sites, sv = lot.ctx.services;
  if (!S.inBounds(p, 4) || S.blocked(p, r) || S.onRoadway(p) || !S.clearLine(from, p) || S.fenced(from, p)) return false;
  if (attempt(() => sv.nature?.treesNear?.(p[0], p[1], r + 0.6))?.length) return false;
  if (attempt(() => sv.world?.propsNear?.(p[0], p[1], r + 0.5))?.some((q) => !/crossing|manhole|power_line/.test(q.kind))) return false;
  if (attempt(() => sv.vehicles?.near?.(p[0], p[1], r + 2))?.length) return false;
  const ph = lot.ctx.physics, d = dist(from, p);
  if (ph?.raycast && d > 0.5) {
    const y = lot.crowd.height(from) + 1;
    if (attempt(() => ph.raycast({ x: from[0], y, z: from[1] }, { x: (p[0] - from[0]) / d, y: 0, z: (p[1] - from[1]) / d }, d + r, GROUP.static | GROUP.prop))) return false;
  }
  return true;
}

function clearNear(lot: Lot, p: XZ, r: number, yaw: number, taken: XZ[] = [], gap = 2): XZ {
  for (const k of [1, 0.75, 1.3, 0.5]) for (let i = 0; i < 16; i++) {
    const q = off(p, yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4, r * k);
    if (taken.every((t) => dist(t, q) >= gap) && roomy(lot, p, q)) return q;
  }
  return lot.sites.nearby(p, r * 0.6, r, yaw);
}

export function settleOn(lot: Lot, p: XZ, from: XZ): XZ {
  const ok = (q: XZ) => roomy(lot, q, off(q, 0, 0.6), 1.4) && roomy(lot, q, off(q, 2.1, 0.6), 1.4);
  if (ok(p)) return p;
  const yaw = kit.yawTo(p, from);
  for (const r of [2, 4, 6, 9]) for (let i = 0; i < 12; i++) {
    const q = off(p, yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.52, r);
    if (lot.sites.clearLine(p, q) && ok(q)) return q;
  }
  return p;
}

function loopFor(st: Stage, a: XZ, far: XZ, home: XZ): Path {
  const out = st.walkRoute(a, far), mid = out.sample(out.length / 2).at;
  if (dist(a, home) > 40) return toPath([...out.points.map((q) => q.at), ...st.walkRoute(far, home).points.slice(1).map((q) => q.at)], 2);
  for (const o of [14, -14, 10, -10, 7, -7]) {
    const side = across(out, out.length / 2, o);
    const lot = lotOf(st);
    if (roomy(lot, mid, side) && roomy(lot, far, side) && roomy(lot, side, home)) return toPath([...out.points.map((q) => q.at), side, home], 2);
  }
  return toPath([...out.points.map((q) => q.at), ...st.walkRoute(far, home).points.slice(1).map((q) => q.at)], 2);
}

export function pitch(patch: Patch, spot: Spot, from: XZ): Pitch {
  const all: Record<string, Pitch> = (patch.set.data.pitch ??= {});
  const had = all[spot.way.id];
  if (had) return had;
  const lot = patch.lot, at = settleOn(lot, spot.at, from);
  const side = clearNear(lot, at, 2.6, kit.yawTo(at, from) + Math.PI * 0.75);
  const rest = clearNear(lot, side, 1.5, kit.yawTo(side, at) + 1.6, [at], 2);
  return (all[spot.way.id] = { at, side, rest, yaw: kit.yawTo(rest, at) });
}

export function raise(patch: Patch, spot: Spot, from: XZ, cast: boolean) {
  const w = spot.way, p = pitch(patch, spot, from);
  const stand = patch.prop(`stand:${w.id}`, w.stand, p.rest, p.yaw);
  const C = patch.ctx?.services?.characters, who = storyLook(w.helper, C, 'helper');
  let extra = patch.person(`helper:${w.id}`, who, p.side, 'idle', p.at, cast);
  if (!keepStory(extra.p, who, C)) { extra.p.remove(); extra = patch.person(`helper:${w.id}`, who, p.side, 'idle', p.at, cast); }
  return { ...p, stand, extra };
}

export function furnish(st: Stage, patch: Patch, spot: Spot, gate: XZ, from: XZ, meet: XZ, rng: () => number): Post {
  const w = spot.way, lot = patch.lot, yaw = kit.yawTo(spot.at, gate);
  const { at, side, rest, stand, extra } = raise(patch, spot, from, true), helper = extra.p;
  let path = st.walkRoute(at, meet);
  const items: Post['items'] = [], taken: XZ[] = [at, side, rest];
  const put = (q: XZ) => { taken.push(q); items.push({ at: q }); };
  if (w.id === 'coffee') {
    [0.25, 0.5, 0.75].forEach((k, i) => {
      const c = path.sample(path.length * k).at, s = i % 2 ? 1 : -1;
      const q = [4 * s, -4 * s, 2.5 * s, -2.5 * s].map((o) => across(path, path.length * k, o)).find((p) => roomy(lot, c, p));
      if (q) put(q);
    });
  } else if (w.id === 'burrito') {
    for (let i = 0; i < 5; i++) put(clearNear(lot, at, 7, yaw + (i - 2) * 0.9, taken, 5));
  } else if (w.id === 'jog') {
    path = loopFor(st, gate, at, meet);
    for (const k of [0.3, 0.55, 0.8]) {
      const q = [0, 6, -6, 12, -12, 18, -18].map((o) => path.sample(clamp(path.length * k + o, 0, path.length)).at).find((p) => !st.s.sites.onRoadway(p));
      put(q ?? path.sample(path.length * k).at);
    }
  } else if (w.id === 'lanyard') {
    put(clearNear(lot, at, 12, kit.yawTo(at, path.sample(Math.min(15, path.length)).at) + (rng() < 0.5 ? 1 : -1) * (0.4 + rng()), taken, 8));
  }
  return { way: w, spot, at, gate, helper, stand, extra, items, path };
}


function panel(st: Stage, p: GaugePanel) { st.s.gauges = p; return p; }
const aim = (st: Stage, step: Step, at: XZ, mode: 'walk' | 'use' | 'wait' = 'walk') => { step.at = at; st.goal = { mode, at }; };
const cheer = (st: Stage, at: XZ, n: number) => { st.sound('collect', 0.7, undefined, 1 + n * 0.1); st.burst(at); st.feel(0.2); };

function coffee({ st, post, sal, shout, say, seen }: Play): Game {
  const life = cupLife(post.path.length), g = panel(st, { title: 'Sal’s coffee', gauges: [{ name: 'Heat', value: 1 }], line: 'Sprint to Sal. Grab sugar to keep it hot' });
  const sugar = post.items.map((i) => ({ at: i.at, age: -1 }));
  let heat = 1, n = 0, warned = false, waited = 0;
  st.sound('steam', 0.6); st.emote(anim(st.ctx, 'receive', 'interact'), 0.8, post.helper.at);
  post.helper.gesture(anim(st.ctx, 'handoff', 'wave'), 1);
  shout.say('Keep it hot!', 'Rush the coffee to Sal', post.way.color);
  seen('coffee');
  return {
    back: false,
    tick(dt, step) {
      heat = Math.max(0, heat - dt / life);
      for (const s of sugar) {
        if (s.age >= 0) { s.age += dt; continue; }
        if (reached(st, s.at, 2.4)) { s.age = 0; heat = Math.min(1, heat + SUGAR); cheer(st, s.at, ++n); g.aside = `Sugar ×${n}`; }
      }
      if (!warned && heat < 0.3) { warned = true; st.sound('timer_tick', 0.8); say('Text from Sal: Is my coffee becoming iced coffee?'); }
      g.gauges[0].value = heat;
      step.text = 'Rush the coffee to Sal'; step.progress = heat > 0.5 ? 'Piping hot' : heat > 0.15 ? 'Cooling' : 'Iced, apparently';
      const there = post.path.points[post.path.points.length - 1].at;
      if (st.d(there) < 6) waited += dt;
      const near = dist(sal.at, there) < 30 || waited > 20, to = near ? sal.at : there;
      const next = sugar.find((s) => s.age < 0 && dist(s.at, there) < st.d(there));
      aim(st, step, to, !near && st.d(there) < 3 ? 'wait' : 'walk');
      if (next) st.goal = { mode: 'walk', at: next.at };
      if (near && st.d(sal.at) < 3.5) { st.sound('drink'); sal.stand('idle', st.here); sal.gesture('drink', 2.5); return coffeeMark(heat); }
    },
    draw(fx) {
      sugar.forEach((s, i) => { if (s.age < 0.3) fx.token(s.at[0], s.at[1], post.way.color, i, s.age, 80); });
      fx.cue(sal.at[0], sal.at[1], post.way.color, 'coffee');
    },
  };
}

function burrito({ st, post, shout, rng, say, seen }: Play): Game {
  const menu = MENU.map((m) => ({ m, k: rng() })).sort((a, b) => a.k - b.k).map((o) => o.m);
  const g = panel(st, { title: 'Sal’s order', aside: `0/${THROWS}`, gauges: [{ name: 'In the air', value: 1 }], line: 'Get under each throw before it lands' });
  let n = 0, caught = 0, wait = 0.6, last = -1;
  let toss: { from: XZ; at: XZ; t: number; air: number; o: Prop['o']; down: boolean } | null = null;
  shout.say('Heads up!', 'Catch Sal’s order', post.way.color); seen('burrito');
  const drop = () => { toss?.o.removeFromParent(); toss = null; };
  const lob = () => {
    const all = post.items.map((it, i) => ({ i, d: st.d(it.at) })).filter((o) => o.i !== last);
    const opts = all.filter((o) => o.d > 5 && o.d < 11);
    const pick = opts.length ? opts[Math.floor(rng() * opts.length)].i : all.sort((a, b) => Math.abs(a.d - 8) - Math.abs(b.d - 8))[0].i;
    last = pick;
    const at = post.items[pick].at, from: XZ = [post.helper.at[0], post.helper.at[1]], o = st.set.add('bag');
    o.scale.setScalar(1.4);
    toss = { from, at, t: 0, air: hangTime(st.d(at)), o, down: false };
    post.helper.face(at); post.helper.gesture(anim(st.ctx, 'throw', 'wave'), 0.9);
    st.sound('swish', 0.8, from); g.line = `Catch: ${menu[n]}`;
  };
  return {
    back: true,
    end: drop,
    tick(dt, step) {
      step.text = 'Catch Sal’s order'; step.progress = `${caught} caught`;
      if (!toss) {
        aim(st, step, st.here, 'wait');
        if ((wait -= dt) <= 0) lob();
        return;
      }
      const q = toss;
      q.t += dt;
      const k = clamp(q.t / q.air, 0, 1), x = q.from[0] + (q.at[0] - q.from[0]) * k, z = q.from[1] + (q.at[1] - q.from[1]) * k;
      q.o.position.set(x, st.set.crowd.height([x, z]) + (q.down ? 0 : 1.3 * (1 - k) + 0.9 * k + Math.sin(k * Math.PI) * 4.5), z);
      if (!q.down) q.o.rotation.y += dt * 6;
      g.gauges[0].value = 1 - k;
      aim(st, step, q.at);
      if (q.down) step.text = 'Pick Sal’s order off the grass';
      const there = reached(st, q.at, 3);
      if (!q.down && (k >= 1 || (there && k > 0.6))) {
        if (there) {
          caught++; cheer(st, q.at, caught); st.emote(anim(st.ctx, 'catch', 'cheer'), 0.6);
          shout.say('Caught!', menu[n], COLORS.good, 1.1);
        } else {
          q.down = true; st.sound('drop', 0.9, q.at); st.feel(0.3); g.line = 'Pick it up off the grass';
          shout.say('Five-second rule', 'Pick it up', COLORS.alert, 1.3);
          if (n - caught === 0) say('Luis: Five-second rule! Sal won’t notice.');
          return;
        }
      } else if (q.down && there) st.sound('pickup', 0.8);
      else return;
      drop(); n++; wait = 0.4; g.aside = `${n}/${THROWS}`;
      if (n === THROWS) return orderMark(caught);
    },
    draw(fx) { if (toss) fx.beacon(toss.at[0], toss.at[1], toss.down ? 1.6 : 2.4 - 1.2 * clamp(toss.t / toss.air, 0, 1), toss.down ? COLORS.alert : post.way.color, 'food', false); },
  };
}

function tuba({ st, post, shout, button, say, seen }: Play): Game {
  const bar = new BeatBar(st, NOTES, ON_BEAT / BEAT, post.way.color);
  const near = () => st.d(post.at) < 12;
  const pressed = button('Blow the tuba', () => n < NOTES && near());
  let n = 0, t = -BEAT * 0.3, credit = 0, hit = false, told = false;
  const tubaAt: XZ = [post.stand.o.position.x, post.stand.o.position.z], body = post.stand.o.children[0];
  let puff = 0;
  shout.say('On the beat!', 'Blow when the marker hits the middle', post.way.color); seen('tuba');
  post.helper.stand(anim(st.ctx, 'clap', 'cheer'), st.here);
  const pitches = [0.6, 0.7, 0.6, 0.8, 0.9];
  const score = (c: number) => {
    hit = true; credit += c; bar.mark(n, c === 1 ? COLORS.good : c ? COLORS.warm : COLORS.alert);
    if (c) { st.sound('horn', 0.7, undefined, pitches[n % 5]); st.feel(0.3); puff = 1; st.burst(tubaAt); }
    else { st.sound('error', 0.5, undefined, 0.7); if (!told) { told = true; say('Dot: That’s a note. Technically.'); } }
  };
  return {
    back: true,
    end() { bar.remove(); body.scale.setScalar(1); post.helper.stand('idle'); },
    draw(fx) { if (!near()) fx.beacon(post.at[0], post.at[1], 3, post.way.color, post.way.icon, true); },
    tick(dt, step) {
      if (!near()) { pressed(); step.text = 'Go back to the tuba'; step.progress = undefined; aim(st, step, post.at); return; }
      t += dt; puff = Math.max(0, puff - dt * 3);
      body.scale.setScalar(1 + puff * 0.18);
      const late = t - BEAT / 2;
      bar.set(clamp(t / BEAT, 0, 1));
      step.text = 'Wake Sal with the tuba'; step.progress = `Note ${Math.min(NOTES, n + 1)} of ${NOTES}`;
      aim(st, step, st.here, !hit && late > -0.08 && late < ON_BEAT ? 'use' : 'wait');
      if (pressed() && !hit && t > 0) score(noteCredit(late));
      if (!hit && late > NEAR_BEAT) score(0);
      if (t >= BEAT) {
        t -= BEAT; hit = false; n++;
        if (n === NOTES) { st.sound('bowl_brass', 0.9); st.accent(1.2); st.feel(0.7); st.burst(tubaAt, 40); return tubaMark(credit); }
      }
    },
  };
}

function jog({ st, post, sal, shout, say, seen }: Play): Game {
  const path = post.path, end = path.points[path.points.length - 1].at, top = sal.top;
  const g = panel(st, { title: 'Sal’s jog', gauges: [{ name: 'Route', value: 0 }, { name: 'Sal’s spirit', value: 1 }], line: 'Stay just ahead of Sal' });
  let wait = 0, s = 0, t = 0, kept = 0, total = 0, lost = false, nag = -9, flag = 0, going = false;
  const marks = post.items.map((i) => ({ at: i.at, s: path.project(i.at).s, got: false }));
  shout.say('Lure Sal along!', 'Stay close enough that he follows', post.way.color); seen('jog');
  st.sound('whistle', 0.8); st.emote('wave', 0.8, sal.at);
  sal.watch = true; sal.top = JOG_PACE;
  const come = () => sal.follow(() => st.here, 3.5);
  come();
  return {
    back: false,
    end() { sal.top = top; },
    tick(dt, step) {
      t += dt;
      const gap = st.d(sal.at), mine = path.project(st.here, Math.max(0, s - 10), s + 40);
      if (!going && gap < 16) { going = true; say('Sal: Ooh. A pennant. I’m coming.'); }
      if (going && !lost && gap > LURE) {
        lost = true; st.sound('timer_tick', 0.7);
        sal.stand(anim(st.ctx, 'catch_breath', 'idle'), st.here);
        if (t - nag > 6) { nag = t; say('Sal: Too far. I’ll just lie down here.'); }
      } else if (lost && gap < LURE - 5) { lost = false; come(); }
      else if (!lost && sal.mode !== 'follow') come();
      if (going) {
        total += dt;
        if (!lost) { kept += dt; s = Math.max(s, mine.s); }
      }
      for (const m of marks) if (!m.got && !lost && (reached(st, m.at, 5) || (s > m.s + 6 && mine.d < 20))) { m.got = true; cheer(st, m.at, ++flag); if (flag === 2) { post.helper.gesture('cheer', 2.5); post.helper.bark('Looking good, Sal!'); } }
      g.gauges[0].value = clamp(s / Math.max(1, path.length), 0, 1);
      g.gauges[1].value = going ? clamp(1 - (gap - 6) / (LURE - 6), 0, 1) : 1;
      step.text = `Lure Sal on a jog past ${post.spot.place}`;
      step.progress = !going ? 'Wait for Sal' : lost ? 'Too far ahead! Go back for Sal' : 'Keep Sal close';
      const next = marks.find((m) => !m.got)?.at ?? end;
      step.at = lost ? sal.at : next;
      st.goal = !going ? { mode: 'wait', at: st.here } : lost || wait > 0 ? { mode: 'walk', at: sal.at } : gap > 11 ? { mode: 'wait', at: st.here } : { mode: 'walk', at: next };
      const home = st.d(end) < 6 && !lost && (marks.every((m) => m.got) || s > path.length - 12);
      if (home) wait += dt;
      if ((home && (gap < 8 || wait > 5)) || t > 40 + path.length / 3) {
        sal.stand('idle', st.here); sal.gesture(anim(st.ctx, 'catch_breath', 'cheer'), 2.5);
        return jogMark(kept, total, path.length / 4 + 10);
      }
    },
    draw(fx) {
      const pts: [number, number][] = [];
      for (let k = s; k <= Math.min(path.length, s + 40); k += 3) { const q = path.sample(k).at; pts.push([q[0], q[1]]); }
      if (pts.length > 1) fx.trail(pts, post.way.color, 1.6, -t * 6, 0.8);
      const m = marks.find((q) => !q.got);
      if (m) fx.beacon(m.at[0], m.at[1], 2.5, post.way.color, 'dash', false);
      else fx.beacon(end[0], end[1], 3, COLORS.good, 'check', false);
      fx.cue(sal.at[0], sal.at[1], lost ? COLORS.alert : post.way.color, 'intro');
    },
  };
}

function lanyard({ st, post, shout, rng, say, seen }: Play): Game {
  const at = post.items[0].at, d0 = st.d(at), par = d0 / 4 + 5, range = Math.max(26, d0 + 8);
  const zone = off(at, rng() * 6.28, 7);
  const g = panel(st, { title: 'Lanyard hunt', gauges: [{ name: 'Jingle', value: 0 }], line: 'Warmer means closer' });
  let t = 0, ping = 0, was = d0, trend = '', look = 0, found: Prop | null = null;
  shout.say('Hot and cold', 'Follow the jingle', post.way.color); seen('lanyard');
  return {
    back: true,
    end() { found?.remove(); },
    tick(dt, step) {
      t += dt;
      const d = st.d(at), w = warmth(d, range);
      g.gauges[0].value = w;
      if ((look -= dt) <= 0) { look = 0.6; trend = d < was - 0.5 ? 'Warmer' : d > was + 0.5 ? 'Colder' : trend; was = d; }
      if ((ping -= dt) <= 0) { ping = 1.3 - w; st.sound('coins', 0.25 + w * 0.6, at, 0.9 + w * 0.6); if (w > 0.6) st.feel(w * 0.3); }
      if (!found && (d < 6 || t > par * 1.6)) { found = st.prop('cards', at, 0, true); found.o.children[0].scale.setScalar(1.3); if (d >= 6) say('Wen: Over there! I see something shiny.'); }
      g.line = w > 0.75 ? 'Red hot!' : w > 0.5 ? 'Warm' : w > 0.25 ? 'Cool' : 'Cold';
      step.text = 'Find Sal’s lucky lanyard'; step.progress = trend || 'Listen for the jingle';
      step.at = found ? at : zone;
      st.goal = { mode: 'walk', at: found || t > 1.5 ? at : zone };
      if (reached(st, at, 2.4)) { cheer(st, at, 3); found?.remove(() => st.here); found = null; return huntMark(t, par); }
    },
    draw(fx) {
      if (found) fx.beacon(at[0], at[1], 1.4, post.way.color, 'collectibles', true);
      else fx.beacon(zone[0], zone[1], 11, warmth(st.d(at), range) > 0.5 ? COLORS.warm : post.way.color, 'collectibles', false);
    },
  };
}

export function gameFor(p: Play): Game {
  const id = p.post.way.id;
  switch (id) {
    case 'coffee': return coffee(p);
    case 'burrito': return burrito(p);
    case 'tuba': return tuba(p);
    case 'jog': return jog(p);
    case 'lanyard': return lanyard(p);
    default: { const never: never = id; return never; }
  }
}
