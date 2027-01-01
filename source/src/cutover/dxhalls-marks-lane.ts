import type { XZ } from '../core/data.ts';
import { dx } from '../core/dx-sim2.ts';
import { exitview } from '../core/exitview.ts';
import { reach } from '../core/hillclimb/walkin-folk-reach.ts';
import { Hooks } from '../core/hillclimb/walkin-hooks.ts';
import type { Ctx } from '../core/types.ts';
import { inPoly } from '../modules/interiors/geom.ts';
import { sealedNow } from '../modules/interiors/hero-open.ts';
import type { Crossing, Part, WalkIn } from '../modules/interiors/hillclimb/walkin-api.ts';
import { airy } from '../modules/interiors/hillclimb/walkin-exit-cutview.ts';
import { cut, type Any, type Lane } from './api.ts';
import { FADE, MarkFade, dim, markOf, type Layer } from './dxhalls-marks.ts';
import { walkinOff } from './walkin-base-switch.ts';

const SCAN = 0.5;
const ARROWS = 2.5;

const part = dx('halls');
const fade = new MarkFade(), hooks = new Hooks();
let w: (WalkIn & { parts?: Part[] }) | null = null, desk: Any = null, hud: Any = null;
let inside = false, of: Any = null, look = 0, since = 99, arrows = 1;
let list: Any[] = [[], [], []], rooms: Any[] = [], pin = -1;
let aheadRun = false;
const stats = part.stats;

const clear = (at: XZ) => {
  for (const r of rooms) if (at[0] >= r.b[0] && at[0] <= r.b[2] && at[1] >= r.b[1] && at[1] <= r.b[3] && inPoly(r.p, at[0], at[1])) return false;
  return true;
};
const held = (at: XZ) => !clear(at);

function roomsOf(spec: Any) {
  const out: Any[] = [];
  for (const l of spec.levels ?? []) for (const { room } of l.rooms) {
    const p = room.polygon, ring = p?.[0];
    if (!ring || ring.length < 3 || airy(`${room.kind ?? ''} ${room.use ?? ''} ${room.name ?? ''}`)) continue;
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, z] of ring) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); }
    out.push({ p, b });
  }
  return out;
}

function plain(r: Any) {
  if (!r) return false;
  const at = r.approach ? r.gate ?? r.a.at : r.plan.steps[r.i]?.at;
  if (!at || !clear(at)) return false;
  if (r.approach) return true;
  const s = r.plan.steps[r.i];
  return !s.script && !r.plan.course && !r.plan.script && s.type !== 'custom' && s.type !== 'photo';
}

function dimmed(s: number, draw: () => void) {
  const L: Layer = desk.fx, m = markOf(L);
  draw();
  dim(L, m, s);
}

function preview() {
  const p: XZ = desk.here, fx = desk.fx;
  const was = [desk.nearActs, desk.nearGems, desk.nearShops], ground = fx.ground;
  if (look <= 0) {
    look = SCAN;
    desk.scanMarks(p, true);
    list = [desk.nearActs, desk.nearGems, desk.nearShops];
  }
  [desk.nearActs, desk.nearGems, desk.nearShops] = list;
  fx.ground = (x: number, z: number) => desk.ground(x, z);
  try {
    dimmed(fade.share, () => {
      marks(p, clear);
      aheadRun = plain(desk.run) && !desk.travelling;
      if (!aheadRun) return;
      const r = desk.run, guide = r.guide;
      r.guide = undefined;
      try { run(r, p); } finally { r.guide = guide; }
    });
  } finally {
    [desk.nearActs, desk.nearGems, desk.nearShops] = was;
    fx.ground = ground;
  }
}

let marks: (p: XZ, keep?: (at: XZ) => boolean) => void, run: (r: Any, p: XZ) => void;

function pins(s: number, ahead: boolean) {
  if (!hud) return;
  hud.pinsAhead = ahead;
  const v = Math.round(s * 50);
  if (v === pin) return;
  pin = v;
  for (const q of [hud.navPin, hud.goalPin]) if (q?.e?.style) q.e.style.opacity = v >= 50 ? '' : (v / 50).toFixed(2);
}

function release() {
  hooks.off();
  list = [[], [], []]; rooms = [];
  pins(1, false);
  fade.snap(inside);
  since = 99; arrows = 1;
  stats.marks = inside ? 'off' : 'street';
}

function hook() {
  if (hooks.on) return;
  const fx = desk.fx;
  marks = desk.drawMarks.bind(desk);
  run = desk.drawRun.bind(desk);
  hooks.wrap(fx, 'begin', (was: Any) => (dt: number, cam: Any, night: number) => {
    was(dt, cam, night);
    look -= dt;
    if (inside && fade.k > 0 && w?.owner.inside) preview();
  });
  hooks.put(desk, 'drawMarks', (p: XZ) => {
    if (fade.k >= 1 && fade.late >= 1) { marks(p); return; }
    dimmed(fade.share, () => marks(p, clear));
    if (fade.late > 0) dimmed(fade.later, () => marks(p, held));
  });
  hooks.put(desk, 'drawRun', (r: Any, p: XZ) => {
    const s = aheadRun ? fade.share : fade.later;
    dimmed(s, () => run(r, p));
  });
  hooks.wrap(desk.flow, 'draw', (was: Any) => (f: Any) => dimmed(fade.later, () => was(f)));
  hooks.wrap(fx, 'guide', (was: Any) => (...a: Any[]) => {
    if (arrows >= 1) { was(...a); return; }
    if (arrows === 0) arrows = 0.001;
    dimmed(arrows * arrows * (3 - 2 * arrows), () => was(...a));
  });
}

function enter(hero: Any, onFoot: boolean) {
  if (of !== hero || !rooms.length) { of = hero; rooms = roomsOf(hero.spec); }
  if (!hooks.on) { hook(); fade.snap(!onFoot); }
  inside = true; look = 0;
  if (onFoot) { aheadRun = plain(desk.run) && !desk.travelling; fade.step(0, true, false, 0, Infinity); }
  else fade.snap(true);
  pins(fade.share, fade.k > 0);
}

function leave() {
  inside = false; of = null; since = 0; arrows = 0;
  desk.refresh = 0;
  desk.scanMarks(desk.here, true);
  stats.markExits = +(stats.markExits ?? 0) + 1;
  pins(fade.share, false);
}

function follow(dt: number, ctx: Ctx) {
  const S: Any = ctx.services, I = S.interiors, hero = I?.inside ? I.hero : null;
  if (!part.on || (!hero && I?.inside)) { inside = !!I?.inside; of = null; if (hooks.on) release(); return; }
  if (hero) {
    if (!inside || !hooks.on || of !== hero) enter(hero, false);
    const l = hero.here?.l, shut = !l || sealedNow(l) || !w?.serves?.(hero);
    const leaving = !shut && (exitview.near || !!w?.now?.inside);
    fade.step(dt, true, leaving, shut ? Infinity : exitview.far, shut ? Infinity : exitview.due);
    pins(fade.share, fade.k > 0);
    stats.marks = fade.k >= 1 ? 'ahead' : fade.k > 0 ? 'fading' : 'off';
    return;
  }
  if (inside) { inside = false; of = null; release(); return; }
  if (!hooks.on) return;
  since += dt;
  fade.step(dt, false, false, 0, Infinity);
  if (arrows > 0) arrows = Math.min(1, arrows + dt / FADE);
  else if (since > ARROWS) arrows = 1;
  pins(fade.share, false);
  stats.marks = fade.k >= 1 ? 'street' : 'fading';
  if (fade.k >= 1 && fade.late >= 1 && arrows >= 1) release();
}

export const lane: Lane = {
  start(ctx) {
    if (walkinOff || ctx.config.capture) return;
    const S: Any = ctx.services;
    desk = S.activities;
    if (typeof desk?.drawMarks !== 'function' || !desk.fx?.glow) return;
    w = S.interiors?.walkIn ?? null;
    if (!w?.parts) return;
    hud = reach<Any>(ctx, 'hudoverlay') ?? null;
    inside = !!S.interiors.inside;
    fade.snap(inside);
    stats.markExits = 0; stats.marks = inside ? 'off' : 'street';
    cut.notes.dxhallsMarks = stats;
    w.parts.push({
      crossed: (c: Crossing) => {
        if (!part.on) return;
        if (c.inside) enter(c.door.hero, true);
        else if (inside && hooks.on) leave();
      },
      rest: () => { if (hooks.on) { inside = !!S.interiors?.inside; of = null; release(); } },
    });
  },
  lateUpdate(dt, ctx) {
    if (!w?.parts || !desk?.fx) return;
    follow(dt, ctx);
  },
};
