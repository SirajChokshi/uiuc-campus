
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { allows } from '../../../core/peaceful.ts';
import { depthOf, Once, passingOf, spotOf, type Passage } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Appearance, Character } from '../../characters/api.ts';
import { personaFor, shownBy } from '../people-cops/persona.ts';
import type { Host, Officer } from '../tactics/host.ts';

interface Chaser { position: V3 & { set(x: number, y: number, z: number): unknown }; yaw: number; ch: Character; look?: Appearance; i: number; speed: number; n: number; sees: boolean; way?: unknown; direct?: boolean; down?: boolean }
interface Pursuit {
  squad: Chaser[]; known?: number; trail: V3[]; door: XZ; eta: number; total: number; close: boolean;
  floor?: unknown; key?: unknown; look?: number; spawned?: V3; onEnter?: () => void; halls?: { entry?(i: unknown, w: number, f: () => unknown): unknown; how?: string }; letGo?: () => void;
  enter(): void; dispose(): void; update(dt: number): void; entry?: () => unknown;
}
interface Tactics { inside: Pursuit | null; followIn(door: XZ, since: number): boolean; emerged(): void; speak?(who: string, text: string): void; toast?(t: string, s?: number): void; clinging?: boolean }
type Force = Host & { tac?: Tactics; door: XZ | null; sawEnter: boolean; level: number; onInside(b: unknown): void; doorOf(b: unknown, x: number, z: number): XZ };

const AGAIN = 20;
const HEELS = 14;

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const copy = (p: V3): V3 => ({ x: p.x, y: p.y, z: p.z });

function quietly<T>(ctx: Ctx, T: Tactics, fn: () => T): T {
  const hud = ctx.services.hud as { toast?: unknown } | undefined, undo: (() => void)[] = [];
  const mute = (o: Record<string, unknown> | undefined, k: string) => {
    if (!o || typeof o[k] !== 'function') return;
    const own = Object.prototype.hasOwnProperty.call(o, k), was = o[k];
    o[k] = () => {};
    undo.push(() => { if (own) o[k] = was; else delete o[k]; });
  };
  mute(hud as Record<string, unknown> | undefined, 'toast'); mute(T as unknown as Record<string, unknown>, 'speak');
  try { return fn(); } finally { for (const u of undo) u(); }
}

interface Left { d: Passage; t: number; I: Pursuit; out: { ch: Character; look?: Appearance; eta: number; cop?: Officer }[] }

export function pursueThrough(ctx: Ctx) {
  if (!allows('police')) return null;
  const F = ctx.services.police as unknown as Force | undefined, T = F?.tac;
  if (!F || !T || typeof F.onInside !== 'function' || typeof T.followIn !== 'function' || typeof T.emerged !== 'function') return null;
  const P = passingOf(ctx), once = new Once(30);
  let left: Left | null = null, now: { I: Pursuit; d: Passage } | null = null;

  const post = (d: Passage): XZ => { const s = spotOf(d, 2.5); return F.obs.nearestFree(s.x, s.z, 0.6, 20); };
  const nearest = (d: Passage) => {
    let best: Officer | null = null, bd = Infinity;
    for (const c of F.cops) { if (c.state === 'down' || c.state === 'leave') continue; const r = flat(c.position, d.at); if (r < bd) { bd = r; best = c; } }
    return { cop: best, r: bd };
  };
  const forget = () => { if (left) { for (const o of left.out) if (!o.cop) { o.ch.object.removeFromParent(); o.ch.dispose(); } left = null; } };
  ctx.events.on('police:level', (e) => { if (!e.level) { once.clear(); if (!F.bust) forget(); } });

  const fit = (I: Pursuit, d: Passage) => {
    now = { I, d };
    const enter = I.enter.bind(I), start = I.trail[0], coming = new Set<Chaser>();
    if (!start || flat(start, d.at) > 3 || typeof I.entry !== 'function') return;
    const gate = spotOf(d, 1.8), land = copy(d.in);
    I.enter = () => {
      const n = I.squad.length;
      if (I.trail[0] !== start) { enter(); return; }
      const entry = I.entry!, halls = I.halls, via = halls?.entry;
      I.entry = () => (halls ? { at: land, i: 0 } : land);
      if (halls && via) halls.entry = () => ({ at: land, i: 0 });
      I.spawned = land;
      try { enter(); } finally { delete I.entry; if (I.entry !== entry) I.entry = entry; if (halls && via) { delete halls.entry; if (halls.entry !== via) halls.entry = via; } }
      const r = I.squad[n];
      if (!r) return;
      r.position.set(gate.x, gate.y, gate.z); r.i = 0; r.speed = 4; r.yaw = yawFromDir(-d.nx, -d.nz);
      r.ch.object.position.set(gate.x, gate.y, gate.z); r.ch.object.rotation.y = r.yaw;
      r.ch.play('run', 4);
      coming.add(r);
    };
    const update = I.update.bind(I);
    I.update = (dt) => {
      if (!coming.size) { update(dt); return; }
      const held: Chaser[] = [];
      for (const r of [...coming]) {
        if (!I.squad.includes(r)) { coming.delete(r); continue; }
        const k = depthOf(d, r.position.x, r.position.z) - 4 * dt, end = depthOf(d, land.x, land.z), s = spotOf(d, Math.max(k, end));
        r.position.set(s.x, s.y, s.z);
        r.ch.object.position.set(s.x, s.y, s.z); r.ch.object.rotation.y = r.yaw;
        if (k <= end || flat(r.position, ctx.services.player.position) < 1.2 && k < -0.3) { coming.delete(r); r.i = 0; r.way = null; I.look = 0; continue; }
        r.ch.update(dt); held.push(r);
      }
      if (!held.length) { update(dt); return; }
      const all = I.squad.slice(), eta = I.eta;
      I.squad.splice(0, I.squad.length, ...all.filter((r) => !held.includes(r)));
      I.eta = Infinity;
      const trail = I.trail;
      try { update(dt); } finally {
        if (I.trail === trail) { I.squad.splice(0, I.squad.length, ...all); I.eta = eta - dt; I.close = I.close || held.some((r) => flat(r.position, ctx.services.player.position) < 15); }
        else { for (const r of held) { r.ch.object.removeFromParent(); r.ch.dispose(); } coming.clear(); }
      }
    };
  };

  const onInside = F.onInside.bind(F), doorOf = F.doorOf.bind(F), followIn = T.followIn.bind(T), emerged = T.emerged.bind(T);

  F.onInside = (b) => {
    const d = P.crossing;
    if (!d || !F.level) { onInside(b); return; }
    const grip = F.arrest, warned = F.warnedArrest, again = !once.fresh(d.hero, ctx.time);
    F.doorOf = () => post(d);
    try { if (again) quietly(ctx, T, () => onInside(b)); else onInside(b); } finally { F.doorOf = doorOf; }
    if (T.inside || nearest(d).r < 4) { F.arrest = Math.max(F.arrest, grip); F.warnedArrest = warned; }
  };

  T.followIn = (door, since) => {
    const d = P.crossing;
    if (!d) return followIn(door, since);
    const was = left && left.d.hero === d.hero && left.d.level === d.level && ctx.time - left.t < AGAIN ? left : null;
    if (was) {
      left = null;
      const I = was.I, gapT = ctx.time - was.t, g = ctx.services.interiors?.floor?.group ?? null;
      for (const o of was.out) {
        const k = I.squad.findIndex((q) => q.ch === o.ch), r = I.squad[k];
        if (!r) continue;
        if (o.cop) {
          if (!F.cops.includes(o.cop) || o.cop.state === 'down') { I.squad.splice(k, 1); continue; }
          F.cops.splice(F.cops.indexOf(o.cop), 1);
          const s = spotOf(d, 0.4); r.position.set(s.x, s.y, s.z);
        }
        r.ch.object.position.set(r.position.x, r.position.y, r.position.z);
        ctx.scene.add(r.ch.object);
        r.i = 0; r.way = null; r.sees = false;
        (r as Chaser & { anim?: string }).anim = '';
      }
      I.squad.forEach((r, k) => { r.n = k; });
      if ('key' in I && I.halls) I.key = g; else I.floor = g;
      I.eta = Math.max(0.3, I.eta - gapT);
      const p = ctx.services.player.position, last = I.trail[I.trail.length - 1];
      if (last && flat(last, p) > 1) I.trail.push(copy(p));
      I.look = 0;
      T.inside?.dispose();
      T.inside = I; F.knownVel = [0, 0];
      now = { I, d };
      return true;
    }
    forget();
    if (!followIn(door, since) || !T.inside) return false;
    const I = T.inside, { r } = nearest(d);
    if (r < HEELS && I.halls?.how !== 'check') I.eta = Math.min(I.eta, Math.max(0.4, r / 6));
    fit(I, d);
    return true;
  };

  T.emerged = () => {
    const d = P.crossing, I = T.inside;
    if (!d || !I || F.bust || !F.level || now?.I !== I) { now = null; emerged(); return; }
    now = null;
    forget();
    I.letGo?.();
    I.known = Infinity;
    const dispose = I.dispose;
    I.dispose = () => {};
    try { emerged(); } finally { delete (I as Partial<Pursuit>).dispose; if (I.dispose !== dispose) I.dispose = dispose; }
    const L: Left = { d, t: ctx.time, I, out: [] };
    I.squad.forEach((r, k) => {
      r.ch.object.removeFromParent();
      L.out.push({ ch: r.ch, look: r.look, eta: r.down ? Infinity : Math.min(8, flat(r.position, d.at) / 5.5) + k * 0.5 });
    });
    left = L;
  };

  return {
    rest: forget,
    tick(dt: number) {
      const L = left;
      if (!L) return;
      if (!F.level || F.bust || ctx.time - L.t > AGAIN) { forget(); return; }
      if (ctx.services.interiors?.inside) return;
      for (const o of L.out) {
        if (o.cop || (o.eta -= dt) > 0) continue;
        const s = spotOf(L.d, 0.8), [x, z] = F.obs.nearestFree(s.x, s.z, 0.4, 6);
        const spare = F.cops.filter((c) => c.state !== 'down' && !L.out.some((q) => q.cop === c)).sort((a, b) => flat(a.position, s) - flat(b.position, s))[0];
        if (spare && (F.cops.length >= F.q.cops || flat(spare.position, s) < 25) && !F.inView(spare.position.x, spare.position.z)) F.dropCop(spare);
        else if (spare && flat(spare.position, s) < 6) { o.eta = Infinity; continue; }
        const C = ctx.services.characters, look = shownBy(C, o.ch, o.look);
        const c = (F.makeCop as (x: number, z: number, yaw: number, s: 'chase', car: null, from: null, who: Appearance | null) => Officer)(x, z, yawFromDir(L.d.nx, L.d.nz), 'chase', null, null, look);
        c.ch.object.removeFromParent(); c.ch.dispose();
        c.ch = o.ch; c.anim = '';
        if (look) { const { gender, name } = personaFor(C, look, o.ch); Object.assign(c, { look, gender, name }); } c.speed = 3; c.sees = true;
        c.ch.object.position.set(c.position.x, c.position.y, c.position.z);
        ctx.scene.add(c.ch.object);
        o.cop = c;
      }
    },
  };
}
