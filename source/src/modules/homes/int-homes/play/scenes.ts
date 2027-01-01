import type { Action } from '../../../../core/input.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type { MenuItem, Trip } from '../../../hud/api.ts';
import type { Estate } from '../../estate.ts';
import type { P3 } from '../../meta.ts';
import { besideDoors, type Beside } from './ajar.ts';
import { fixtureOf } from './fixture.ts';
import { fridgeLeaves, fridgeNodes, keepFridgesOpen, shutFridges } from './fridge.ts';
import { detailedModel, survey, unchanged } from './footing.ts';
import { authored, given, HIGH, placingsFor, type Placing, type Shown } from './placings.ts';

interface SceneUnit { estate?: Estate; off: (() => void)[]; spots: { act: string; at: V3; room?: string }[]; site: { prof: { snacks: { name: string; stamina?: number }[] } } }
export interface SceneHost { ctx: Ctx; ready: boolean; busy: boolean; dead: boolean; unit: SceneUnit | null; wait(sec: number): Promise<void>; fade(to: number, sec: number): Promise<void> }

interface Move { clip: Anim; from: number; to: number; rate: number }
interface Plan { lead: Move; tail: Move | null; dark: number }
interface Choice { unit: SceneUnit; e: Estate; p: Placing; floor: number; spot: Spot }
interface Scene extends Choice {
  ch: Character; body: V3; yaw: number; stood: V3; move: Move; t: number; since: number; last: number;
  held: boolean; skipped: boolean; over: boolean; released: boolean; off: () => void;
}

const MENUS: Record<string, Shown> = { 'Bed: rest and save': 'sleep', Desk: 'desk', Fridge: 'fridge', Microfridge: 'fridge' };
const MOVE_KEYS: readonly Action[] = ['forward', 'back', 'left', 'right', 'jump'];
const FOV: Record<Shown, number> = { sleep: 55, desk: 50, fridge: 45 };
const FADE_OUT = 0.3, FADE_IN = 0.35;
const PIVOT: Record<Shown, [number, number]> = { sleep: [0.71, 0.8], desk: [0.7, -0.2], fridge: [0, 0] };

const armed = new WeakMap<SceneHost, Choice>();
const scenes = new WeakMap<SceneHost, Scene>();
const fitted = new WeakMap<object, Map<object, Placing | null>>();
const safe = <T>(f: () => T, fallback: T): T => { try { return f(); } catch (e) { console.error('[homes]', e); return fallback; } };
const ease = (a: number, b: number, t: number) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
const length = (m: Move) => (m.to - m.from) / m.rate;
const acting = (pl: { readonly performing?: Anim | null }, clip: Anim) => pl.performing === clip;

function recorded(ctx: Ctx, clip: string) {
  return ctx.assets.find('animations').some((a) => { const c = a.extra?.clips; return !!c && typeof c === 'object' && clip in c; });
}
const has = (ctx: Ctx, clip: Anim) => !!ctx.services.characters?.clipInfo?.(clip);
const selfFitted = (ctx: Ctx) => has(ctx, 'home_lie_tight' as Anim);

function world({ e, p, floor }: Choice, v: P3): V3 { return e.W([p.target[0] + v[0], floor + v[1], p.target[2] + v[2]]); }

export function crowded(ctx: Ctx, body: V3, eye: V3, look: V3) {
  const dx = look.x - eye.x, dz = look.z - eye.z, l2 = dx * dx + dz * dz || 1;
  return (ctx.services.indoorlife?.dwellers?.() ?? []).some((d) => {
    const u = Math.min(1, Math.max(0, ((d.x - eye.x) * dx + (d.z - eye.z) * dz) / l2));
    return Math.hypot(d.x - body.x, d.z - body.z) < 0.9 || Math.hypot(d.x - look.x, d.z - look.z) < 0.7 || Math.hypot(d.x - eye.x - dx * u, d.z - eye.z - dz * u) < 0.5;
  });
}

function choiceFor(h: SceneHost, act: Shown): Choice | null {
  const unit = h.unit, e = unit?.estate, pl = h.ctx.services.player;
  if (!unit || !e || !h.ready || h.busy || h.dead || pl.dead || pl.mode !== 'foot' || !pl.cameraShot || pl.cameraShotActive) return null;
  const gap = (a: V3) => Math.hypot(a.x - pl.position.x, a.y - pl.position.y, a.z - pl.position.z);
  const live = unit.spots.filter((s) => s.act === act && (!e.here?.room || !s.room || s.room === e.here.room) && gap(s.at) < 1.6).sort((a, b) => gap(a.at) - gap(b.at))[0];
  const spot = live && e.spec.spots.find((s) => s.act === act && Math.hypot(e.W(s.p).x - live.at.x, e.W(s.p).y - live.at.y, e.W(s.p).z - live.at.z) < 0.02);
  const p = spot && fit(e, act, spot);
  return spot && p ? { unit, e, p: withVariant(h.ctx, p), floor: spot.p[1], spot } : null;
}

type Spot = Estate['spec']['spots'][number];

function fit(e: Estate, act: Shown, spot: Spot): Placing | null {
  const own = authored(e.entry.extra, e.spec, spot);
  if (own !== undefined && own !== null) return given(own, act, spot.target, spot.p[1]);
  const list = placingsFor(e.entry.id, act, spot.target), model = list.length ? detailedModel(e) : null;
  if (!model) return null;
  let known = fitted.get(model);
  if (!known) fitted.set(model, (known = new Map()));
  if (known.has(spot)) return known.get(spot)!;
  let found: Placing | null = null, read = false;
  for (const p of list) {
    const now = survey(e.spec, e.entry.extra, e.group, model, spot.level, spot.p[1], p);
    if (now) read = true;
    if (now && unchanged(p, now)) { found = p; break; }
  }
  if (read) known.set(spot, found);
  return found;
}

const bedClips = (p: Placing) => ['home_lie_down', 'home_lie', 'home_get_up'].map((c) => `${c}${p.variant ? `_${p.variant}` : ''}${p.left ? '_left' : ''}` as Anim);

function withVariant(ctx: Ctx, p: Placing): Placing {
  if (!p.variant) return p;
  if (!bedClips(p).every((c) => has(ctx, c))) return { ...p, variant: undefined };
  return { ...p, show: undefined, origin: [p.origin[0], p.origin[1] - (p.variant === 'high' ? HIGH : 0), p.origin[2]] };
}

function planFor(p: Placing): Plan {
  if (p.act === 'desk') return { lead: { clip: 'home_study', from: 0, to: 1.6, rate: 1 }, tail: null, dark: 0.3 };
  const [down, lie, up] = bedClips(p);
  if (p.show === 'resting') return { lead: { clip: lie, from: 0, to: 1.1, rate: 1 }, tail: { clip: lie, from: 0, to: 0.8, rate: 1 }, dark: 0.4 };
  if (p.show === 'seated') return { lead: { clip: down, from: 0.8, to: 2, rate: 1.15 }, tail: { clip: up, from: 0, to: 1.2, rate: 1.15 }, dark: 0.3 };
  return { lead: { clip: down, from: 0, to: 2, rate: 1.4 }, tail: { clip: up, from: 0, to: 2, rate: 1.4 }, dark: 0.3 };
}

export function withScenes(h: SceneHost, title: string, items: MenuItem[]): MenuItem[] {
  const act = MENUS[title];
  const c = act && safe(() => choiceFor(h, act), null);
  if (!c) return items;
  return items.map((it) => ({ ...it, run: () => {
    if (act === 'fridge') {
      it.run();
      const snack = c.unit.site.prof.snacks.find((s) => s.name === it.label);
      if (snack) safe(() => eat(h, c, (snack.stamina ?? 0) >= 15), undefined);
      return;
    }
    armed.set(h, c);
    try { it.run(); } finally { armed.delete(h); }
  } }));
}

function begin(h: SceneHost, c: Choice, move: Move, held: boolean, seconds: number, by?: Beside | null): Scene | null {
  const { ctx } = h, pl = ctx.services.player, ch = pl.character;
  if (scenes.has(h) || h.unit !== c.unit || h.dead || pl.dead || pl.mode !== 'foot' || pl.cameraShotActive || !ch?.object) return null;
  const yaw = by?.yaw ?? c.e.f.yaw + c.p.yaw, [py, pz] = selfFitted(ctx) ? [0, c.p.act === 'desk' ? PIVOT.desk[1] : 0] : PIVOT[c.p.act];
  const k = 1 - Math.min(1.15, Math.max(0.85, (ch.height || 1.725) / 1.725));
  const o = by?.at ?? world(c, c.p.origin), body = { x: o.x + pz * k * Math.sin(yaw), y: o.y + py * k, z: o.z + pz * k * Math.cos(yaw) };
  const from = by?.from ?? world(c, c.p.eye), at = by?.look ?? world(c, c.p.look);
  if (crowded(ctx, body, from, at)) return null;
  const { x, y, z } = pl.position;
  const s: Scene = { ...c, ch, body, yaw, stood: { x, y, z }, move, t: move.from, since: ctx.time, last: ctx.time, held, skipped: false, over: false, released: false, off: () => {} };
  if (!held) {
    if (pl.performing) return null;
    ch.oneShot?.(null);
    void pl.perform?.(move.clip, length(move) + 0.5);
    if (!acting(pl, move.clip)) return null;
  } else {
    pl.setLocked(true);
    s.off = ctx.interactions.add({ label: 'Skip', at: null, priority: 10, enabled: () => !s.skipped && !s.over, run: () => { s.skipped = true; } });
  }
  pl.cameraShot?.({ from, at, fov: by ? 60 : FOV[c.p.act] }, { blend: 0, seconds: seconds + 3 });
  scenes.set(h, s);
  play(s, move);
  place(s);
  return s;
}

function play(s: Scene, m: Move) {
  s.move = m; s.t = m.from;
  if (s.held) { s.ch.oneShot?.(null); s.ch.play(m.clip); }
  if (m.from > 0 || s.p.act === 'desk' || s.p.show === 'resting') s.ch.update(m.from || 0.5);
}

function place(s: Scene) {
  const o = s.ch.object, a = s.p.aside;
  let dx = 0, dz = 0;
  if (a) {
    const w = s.move.clip.startsWith('home_lie_down') ? 1 - ease(1, 1.8, s.t) : s.move.clip.startsWith('home_get_up') ? ease(0.2, 1, s.t) : 0;
    const c = Math.cos(s.e.f.yaw), n = Math.sin(s.e.f.yaw);
    dx = (a[0] * c + a[1] * n) * w; dz = (a[1] * c - a[0] * n) * w;
  }
  o.position.set(s.body.x + dx, s.body.y, s.body.z + dz);
  o.rotation.set(0, s.yaw, 0);
}

function end(h: SceneHost, s: Scene) {
  if (s.over) return;
  s.over = true; s.off();
  if (scenes.get(h) === s) scenes.delete(h);
  const pl = h.ctx.services.player;
  if (pl.cameraShotActive) pl.cameraShot?.(null, { blend: 0 });
  if (s.held && pl.mode === 'locked') pl.setLocked(false);
  if (pl.dead) return;
  if (s.held) { s.ch.play('idle'); s.ch.update(0.4); } else if (pl.performing === s.move.clip) void pl.perform?.(s.move.clip, 0);
  s.ch.object.position.set(pl.position.x, pl.position.y, pl.position.z);
  s.ch.object.rotation.set(0, pl.yaw, 0);
}

function eat(h: SceneHost, c: Choice, drink: boolean) {
  const clip: Anim = drink ? 'drink' : 'home_eat';
  if (h.busy || !has(h.ctx, clip) || !h.ctx.services.player.perform || (!drink && !recorded(h.ctx, clip))) return;
  const move: Move = drink ? { clip, from: 0, to: 1.8, rate: 1 } : { clip, from: 0.2, to: 2.2, rate: 1.2 };
  const by = safe(() => beside(c), null);
  const s = by && begin(h, c, move, false, 2, by);
  if (s) { s.off = keepFridgesOpen(); return; }
  if (begin(h, c, move, false, 2)) shutFridges();
}

const besides = new WeakMap<Spot, Beside | null>();
function beside({ e, spot }: Choice) {
  const leaves = fridgeLeaves();
  if (!leaves.length) return null;
  if (besides.has(spot)) return besides.get(spot)!;
  const f = fixtureOf(e, { ...e.spots()[e.spec.spots.indexOf(spot)], at: e.W(spot.p) }, fridgeNodes()), b = besideDoors(f, leaves);
  if (f.patch.count) besides.set(spot, b);
  return b;
}

export function showRest(h: SceneHost, fn: () => Promise<void>, trip?: Trip): Promise<void> | null {
  const c = armed.get(h);
  if (!c || trip?.kind !== 'rest' || h.busy) return null;
  armed.delete(h);
  return safe(() => {
    const plan = planFor(c.p), moves = plan.tail ? [plan.lead, plan.tail] : [plan.lead];
    if (!recorded(h.ctx, c.p.act === 'desk' ? 'home_study' : 'home_lie') || !moves.every((m) => has(h.ctx, m.clip))) return null;
    const s = begin(h, c, plan.lead, true, moves.reduce((a, m) => a + length(m), plan.dark + 1));
    if (!s) return null;
    h.busy = true;
    return run(h, s, plan, fn, trip);
  }, null);
}

async function run(h: SceneHost, s: Scene, plan: Plan, fn: () => Promise<void>, trip: Trip) {
  const until = async (sec: number) => {
    const stop = h.ctx.time + sec;
    while (h.ctx.time < stop - 1e-6 && !s.skipped && !s.over) await h.wait(Math.min(0.05, stop - h.ctx.time));
  };
  try {
    await until(length(plan.lead) - FADE_OUT);
    h.ctx.services.hud?.trip?.(trip);
    await h.fade(1, s.skipped || s.over ? 0.15 : FADE_OUT);
    try { await fn(); } catch (e) { console.error('[homes]', e); }
    await until(plan.dark);
    const pl = h.ctx.services.player;
    if (plan.tail && !s.skipped && !s.over && !crowded(h.ctx, s.body, world(s, s.p.eye), world(s, s.p.look)) && !pl.dead) {
      play(s, plan.tail); place(s);
      void h.fade(0, FADE_IN);
      await until(length(plan.tail));
    }
  } catch (e) { console.error('[homes]', e); }
  finally {
    safe(() => end(h, s), undefined);
    await h.fade(0, s.skipped ? 0.25 : 0.4);
    h.busy = false;
  }
}

export function stepScene(h: SceneHost) {
  const s = scenes.get(h);
  if (!s) return;
  if (!safe(() => { step(h, s); return true; }, false)) { s.skipped = true; safe(() => end(h, s), undefined); }
}

function step(h: SceneHost, s: Scene) {
  const { ctx } = h, pl = ctx.services.player, i = ctx.input, dt = Math.max(0, ctx.time - s.last);
  s.last = ctx.time;
  const gone = h.unit !== s.unit || h.dead || pl.dead || pl.character !== s.ch || !pl.cameraShotActive || pl.mode !== (s.held ? 'locked' : 'foot')
    || Math.hypot(pl.position.x - s.stood.x, pl.position.z - s.stood.z) > 0.3;
  if (gone) { s.skipped = true; end(h, s); return; }
  const push = Math.max(...MOVE_KEYS.map((k) => (i.pressed(k) ? 1 : i.value?.(k) ?? 0)));
  if (push < 0.2) s.released = true;
  else if (s.released && push > 0.5 && ctx.time - s.since > 0.2) s.skipped = true;
  if (!s.held && (pl.performing !== s.move.clip || i.blocked || h.busy || i.pressed('interact') || s.t >= s.move.to)) s.skipped = true;
  if (!s.held && s.skipped) { end(h, s); return; }
  if (s.move.rate !== 1 && dt > 0) s.ch.update(dt * (s.move.rate - 1));
  s.t += dt * s.move.rate;
  place(s);
}
