import { bakeClips, type Baked, type Clip } from '../../anims.ts';
import type { Character } from '../../api.ts';
import type { Animator } from '../../motion.ts';
import { WORLD } from '../../motionfx/controls.ts';
import type { Rig } from '../../rig.ts';
import { apart, facingUp, JOIN, pairFalls, type Pair } from './joins.ts';
import { twin } from './shape.ts';
import { TAKEN, VARIED, WAYS } from './takes.ts';

interface Fall { fall: Baked; rise: Baked; starts: Rig; pair: Pair }
interface Table { data: Float32Array; of: Map<Clip['pose'], (Baked | null)[]>; falls: Fall[]; spare: Rig }
let table: Table | null = null;

export function bakeBlows(library: readonly Clip[], rig: Rig) {
  const all: Clip[] = [], owners: [Clip, number][] = [];
  const down = library.find((c) => c.name === 'down' && TAKEN.has(c.pose)), up = library.find((c) => c.name === 'get_up' && TAKEN.has(c.pose));
  const pairs = down && up ? pairFalls([down, ...(VARIED.get(down.pose) ?? [])], [up, ...(VARIED.get(up.pose) ?? [])], rig) : [];
  for (const c of library) {
    const more = VARIED.get(c.pose);
    if (!more || c === down || c === up) continue;
    owners.push([c, all.length]);
    all.push(...more);
  }
  const at = all.length;
  for (const p of pairs) all.push(p.fall, p.rise);
  punches.length = 0;
  if (!all.length) { table = null; return; }
  const { table: baked, data } = bakeClips(rig, all);
  const of = new Map<Clip['pose'], (Baked | null)[]>();
  for (const [c, i] of owners) {
    const more = VARIED.get(c.pose)!;
    of.set(c.pose, WAYS[c.name].map((n) => { const k = more.findIndex((m) => m.name === n); return k < 0 ? null : baked[i + k]; }));
  }
  const falls = pairs.map((pair, i) => {
    const fall = baked[at + 2 * i], rise = baked[at + 2 * i + 1];
    return { fall, rise, pair, starts: twin(rig).read(data, rise.start) };
  });
  table = { data, of, falls, spare: twin(rig) };
}

export const fallPairs = () => table?.falls.map((f) => f.pair) ?? [];

function fallFor(t: Table, w: number) {
  return (w === 1 ? t.falls.find((f) => f.fall.clip.name === 'react_down_fwd') : null) ?? t.falls[0] ?? null;
}

function riseFor(t: Table, r: Rig) {
  const up = facingUp(r) >= 0;
  let best: Fall | null = null, near = Infinity;
  for (const f of t.falls) {
    if ((facingUp(f.starts) >= 0) !== up) continue;
    const d = apart(r, f.starts);
    if (d < near) { near = d; best = f; }
  }
  return best ?? t.falls[0] ?? null;
}

interface Punch { a: Animator; x: number; z: number; yaw: number; hook: number; age: number; at: number }
const punches: Punch[] = [];

function notePunch(a: Animator, x: number, z: number, yaw: number, dt: number) {
  const n = a.cur.clip.name;
  let p = punches.find((q) => q.a === a);
  if (n === 'punch' || n === 'punch2') {
    if (!p) { if (punches.length > 7) punches.shift(); punches.push((p = { a, x, z, yaw, hook: 0, age: 0, at: 0 })); }
    p.x = x; p.z = z; p.yaw = yaw; p.age = 0; p.at = WORLD.time;
    p.hook = n === 'punch2' ? (a.hero ? 1 : -1) : 0;
  } else if (p && (p.age += dt) > 0.3) punches.splice(punches.indexOf(p), 1);
}

function punchAt(a: Animator, x: number, z: number) {
  let best: Punch | null = null, far = 2.6;
  for (const p of punches) {
    if (p.a === a || p.a.hero === a.hero || Math.abs(WORLD.time - p.at) > 0.5) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < far) { far = d; best = p; }
  }
  return best;
}

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export function pushWay(yaw: number, dx: number, dz: number) {
  const rel = wrap(Math.atan2(-dx, -dz) - yaw), q = Math.round(rel / (Math.PI / 2));
  return q === 0 ? 1 : q === 1 ? 2 : q === -1 ? 3 : 0;
}

interface Shown {
  cut: number; on: Baked | null; now: Baked | null; off: Baked | null; was: Baked | null;
  way: number;
  hold: boolean; to: number; rate: number; after: number;
  ahead: number;
  spin: number; spun: number;
  hit: Baked | null; own: boolean; since: number;
  rise: number; lead: number;
  fell: Fall | null;
  last: Baked | null; ago: number;
  join: Baked | null; from: number; joined: number; moving: number;
  swing: Baked | null; swung: number;
}

const AGAIN = 6;

function varied(s: Shown, c: Baked, b: Baked | null, more: readonly (Baked | null)[]) {
  const want = b ?? c;
  let got = b;
  if (want === s.last && s.ago < AGAIN) {
    const ways = [null, ...more.filter((m) => m && m.clip.name !== 'react_hit_fwd')];
    const i = ways.indexOf(b);
    for (let k = 1; k < ways.length; k++) {
      const o = ways[(i + k + ways.length) % ways.length];
      if ((o ?? c) !== want) { got = o; break; }
    }
  }
  s.last = got ?? c; s.ago = 0;
  return got;
}
const shown = new WeakMap<Animator, Shown>();

function choose(a: Animator, s: Shown, t: Table, x: number, z: number, facing: number, drawn: number, dx: number, dz: number) {
  const c = a.cur.clip, more = t.of.get(c.pose), was = s.on?.clip.name;
  s.hold = false;
  if (c.name !== 'down') s.spin = 0;
  const fell = s.fell;
  s.fell = null;
  if (c.name === 'down') {
    if (was !== 'hit') s.way = 0;
    s.fell = TAKEN.has(c.pose) ? fallFor(t, s.way) : null;
    if (was === 'hit') {
      s.hold = !a.hero;
      const fwd = s.fell?.fall.clip.name === 'react_down_fwd';
      s.to = fwd ? Math.PI : 0; s.rate = fwd ? 6 : 8;
    }
    return s.fell?.fall ?? null;
  }
  if (c.name === 'get_up') {
    if (!fell || was !== 'down' || !TAKEN.has(c.pose)) return null;
    s.fell = riseFor(t, t.spare.read(t.data, fell.fall.start + fell.fall.frames));
    if (s.fell?.rise.clip.name === 'react_get_up_fwd') { s.hold = !a.hero; s.to = Math.PI; s.rate = 6; }
    return s.fell?.rise ?? null;
  }
  if (!more) return null;
  const p = punchAt(a, x, z);
  if (c.name === 'stagger') {
    if (!p?.hook) return varied(s, a.cur, null, more);
    const side = Math.cos(wrap(p.yaw - facing)) < 0 ? -p.hook : p.hook;
    return varied(s, a.cur, more[side < 0 ? 0 : 1], more);
  }
  let px = 0, pz = 0;
  const b = a.ctl?.blow ?? (a.hero ? WORLD.hurt : null);
  if (p) { px = x - p.x; pz = z - p.z; }
  else if (b) { px = x - b.x; pz = z - b.z; }
  else if (Math.hypot(dx, dz) > 0.004) { px = dx; pz = dz; }
  else if (!a.hero) { px = Math.sin(facing); pz = Math.cos(facing); }
  else { s.way = 0; return varied(s, a.cur, null, more); }
  let w = pushWay(drawn, px, pz);
  if (w === 0 && p?.hook) {
    const side = Math.cos(wrap(p.yaw - drawn)) < 0 ? -p.hook : p.hook;
    w = side < 0 ? 2 : 3;
  }
  s.way = w;
  if (!a.hero) {
    s.spin = w === 2 ? 0.45 : w === 3 ? -0.45 : 0; s.spun = 0;
    s.hold = true; s.rate = 5;
    const push = Math.atan2(-px, -pz);
    const off = w === 1 ? 0 : w === 2 ? -Math.PI / 2 : w === 3 ? Math.PI / 2 : Math.PI;
    s.to = w === 0 || (p?.hook && pushWay(drawn, px, pz) === 0) ? 0 : wrap(push + off - facing);
  }
  return varied(s, a.cur, w ? more[w - 1] : null, more);
}

const falling = new WeakSet<Animator>();
export function markFall(c: Character, on: boolean) {
  const a = (c as { member?: { anim?: Animator } }).member?.anim;
  if (a && on) falling.add(a);
}

const lying = new WeakMap<Animator, number>();
export function markLying(c: Character, left: number) {
  const a = (c as { member?: { anim?: Animator } }).member?.anim;
  if (a) lying.set(a, left);
}
const LEAD = 0.9, STANDS = 1.1;
const RECOVER = 0.95;

function hitAt(t: number, dur: number) {
  const k = dur * 0.3;
  return t <= k ? t : k + (dur - k) * (1 - (1 - Math.min(1, (t - k) / (RECOVER - k))) ** 1.6);
}

const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const DRAW = 0.3;
function swingAt(t: number, dur: number) {
  const k = dur * 0.62;
  return t <= k ? t : k + (dur - k) * ease((t - k) / (dur - k + DRAW));
}

const rowAt = (b: Baked, sec: number) => b.start + Math.min(1, Math.max(0, sec / b.clip.dur)) * b.frames;

export function showBlow(a: Animator, N: Rig, data: Float32Array, dt: number, x: number, z: number, facing: number, drawn: number, dx: number, dz: number, fresh: boolean) {
  if (!table) return;
  if (punches.length || a.cur.clip.name.startsWith('punch')) notePunch(a, x, z, facing, dt);
  let s = shown.get(a);
  if (!s) shown.set(a, (s = { cut: -1, on: null, now: null, off: null, was: null, way: 0, hold: false, to: 0, rate: 0, after: 0, ahead: 0, spin: 0, spun: 0, hit: null, own: false, since: 0, rise: 0, lead: 0, fell: null, last: null, ago: 0, join: null, from: 0, joined: 0, moving: 0, swing: null, swung: 0 }));
  s.ago += dt;
  if (s.after > 0) s.after = Math.max(0, s.after - dt);
  const c = a.cur;
  if (s.cut !== a.cut || s.on !== c || fresh) {
    if (fresh) { s.off = s.was = s.on = null; s.way = 0; s.fell = s.last = null; }
    else if (a.leaving === s.on) { s.off = s.on; s.was = s.now; }
    s.after = fresh ? 0 : s.hold ? 3 : s.after;
    s.ahead = !fresh && c.clip.name === 'down' && s.on?.clip.name === 'hit' ? s.ahead : 0;
    if (c.clip.name !== 'hit') falling.delete(a);
    const was = s.on?.clip.name, before = s.fell;
    s.lead = !fresh && c.clip.name === 'get_up' && was === 'down' ? s.rise : 0;
    s.rise = 0;
    if (fresh || was !== 'hit' || a.leaving !== s.on || a.shown !== 'idle' || a.shotLength || !c.clip.loop) s.hit = null;
    if (c.clip.name !== 'down') lying.delete(a);
    s.now = choose(a, s, table, x, z, facing, fresh ? facing : drawn, fresh ? 0 : dx, fresh ? 0 : dz);
    if (fresh) s.hold = false;
    if (c.clip.name === 'hit' && TAKEN.has(c.clip.pose) && !falling.has(a) && !a.shotLength) { s.hit = s.now ?? c; s.own = !!s.now; s.since = 0; }
    s.join = null;
    if (c.clip.name === 'get_up' && before && s.fell) {
      if (s.lead > 0) { s.join = before.rise; s.from = (s.lead / (LEAD + STANDS)) * before.rise.clip.dur; s.moving = before.rise.clip.dur / (LEAD + STANDS); }
      else { s.join = before.fall; s.from = before.fall.clip.dur; s.moving = 0; }
      s.joined = 0;
    }
    if (!fresh && !a.hero && (c.clip.name === 'punch' || c.clip.name === 'punch2') && TAKEN.has(c.clip.pose) && !a.shotLength) { s.swing = c; s.swung = 0; }
    else if (fresh || a.leaving !== s.swing || c.clip.name !== 'guard' || a.shotLength) s.swing = null;
    s.cut = a.cut; s.on = c;
  }
  const v = s.now;
  if (a.rowB < c.start || a.rowB > c.start + c.frames) return;
  const u = (a.rowB - c.start) / c.frames, sec = u * c.clip.dur;
  if (v) N.read(table.data, v.start + u * v.frames);
  if (s.swing) {
    const w = s.swing, dur = w.clip.dur;
    if (c === w) { s.swung = a.time; N.read(data, rowAt(w, swingAt(s.swung, dur))); return; }
    s.swung += dt;
    const end = dur + DRAW;
    if (s.swung >= end) s.swing = null;
    else N.blend(table.spare.read(data, rowAt(w, swingAt(s.swung, dur))), 1 - ease((s.swung - (end - 0.15)) / 0.15));
    return;
  }
  if (s.hit && falling.has(a)) s.hit = null;
  if (s.hit) {
    const h = s.hit, d = s.own ? table.data : data;
    if (c.clip.name === 'hit') {
      s.since = a.time;
      N.read(d, rowAt(h, hitAt(s.since, h.clip.dur)));
      return;
    }
    s.since += dt;
    if (s.since >= RECOVER) s.hit = null;
    else N.blend(table.spare.read(d, rowAt(h, hitAt(s.since, h.clip.dur))), 1 - ease((s.since - (RECOVER - 0.35)) / 0.35));
    return;
  }
  if (c.clip.name === 'get_up' && s.lead > 0) {
    const g = v ?? c, from = s.lead / (LEAD + STANDS);
    N.read(v ? table.data : data, g.start + (from + (1 - from) * Math.min(1, sec / STANDS)) * g.frames);
  } else if (c.clip.name === 'hit' && falling.has(a)) {
    const d = a.clip('down'), f = d && TAKEN.has(d.clip.pose) ? fallFor(table, s.way) : null;
    if (!f) return;
    s.ahead = sec;
    N.blend(table.spare.read(table.data, rowAt(f.fall, sec)), ease(sec / JOIN));
  } else if (s.ahead > 0 && c.clip.name === 'down' && v) {
    N.read(table.data, rowAt(v, sec + s.ahead));
    const h = s.off?.clip.name === 'hit' ? s.was ?? s.off : null;
    if (h && sec + s.ahead < JOIN) N.blend(table.spare.read(s.was ? table.data : data, rowAt(h, sec + s.ahead)), 1 - ease((sec + s.ahead) / JOIN));
  }
  if (c.clip.name === 'down' && !a.hero && s.fell) {
    const left = lying.get(a);
    if (left !== undefined || s.rise > 0) {
      lying.delete(a);
      const want = left === undefined ? s.rise : a.time > 1.6 ? Math.max(0, LEAD - left) : 0;
      s.rise += Math.max(-dt, Math.min(dt, want - s.rise));
      if (s.rise > 0) {
        const g = s.fell.rise;
        N.read(table.data, g.start + (s.rise / (LEAD + STANDS)) * g.frames);
      }
    }
  }
  if (s.join) {
    s.joined += dt;
    if (s.joined >= JOIN) s.join = null;
    else N.blend(table.spare.read(table.data, rowAt(s.join, s.from + s.joined * s.moving)), 1 - ease(s.joined / JOIN));
  }
}

export function readLeaving(a: Animator, r: Rig, data: Float32Array) {
  const s = shown.get(a), f = a.leaving;
  const v = !s || !f ? null : s.on === f && s.cut !== a.cut ? s.now : s.off === f ? s.was : null;
  if (v && f && table) return r.read(table.data, v.start + ((a.rowA - f.start) / f.frames) * v.frames);
  return r.read(data, a.rowA);
}

export function heldYaw(a: Animator, yaw: number, turned: number, dt: number) {
  const s = shown.get(a);
  if (!s?.hold || s.on !== a.cur) return null;
  const y = wrap(yaw - turned);
  let to = s.to;
  if (a.cur.clip.name === 'get_up' && s.to === Math.PI) to = Math.PI * (1 - 0.45 * ease((a.time - 0.4) / 0.8));
  if (s.spin && (s.ahead > 0 || a.cur.clip.name === 'down')) {
    s.spun += dt;
    to += s.spin * ease(s.spun / 0.2) * (1 - ease((s.spun - 0.35) / 0.5));
  }
  return wrap(y + wrap(to - y) * (1 - Math.exp(-dt * s.rate)));
}

export const turnsAfter = (a: Animator) => !!shown.get(a)?.after && !a.cur.clip.stride;
export const AFTER_TURN = 2.4;
export const blowOf = (a: Animator) => shown.get(a)?.now?.clip.name;
export const begunFall = (a: Animator) => (shown.get(a)?.ahead ?? 0) > 0;
export function carriesOn(a: Animator) {
  const s = shown.get(a);
  if (!s || s.on !== a.cur) return false;
  const n = a.cur.clip.name;
  return (n === 'down' && s.ahead > 0) || (n === 'get_up' && !!s.join) || (!!s.hit && n !== 'hit') || (!!s.swing && a.cur !== s.swing);
}
export function recovering(a: Animator) { const s = shown.get(a); return !!s?.hit && s.on === a.cur; }
