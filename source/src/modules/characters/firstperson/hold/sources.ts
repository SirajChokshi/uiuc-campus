import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import { delicateOrder } from '../../../activities/missions/gigs.ts';
import { makeProp } from '../../../activities/missions/props.ts';
import { liftAt, Meal } from '../../../activities/nstory/meal.ts';
import { Stage as Encounters } from '../../../activities/packs/encounters/stage.ts';
import { keepsake } from '../../../activities/play-story/items.ts';
import { leftOf, liftOf } from '../../ncol1/eating.ts';
import { hand, HEAD } from '../../rig.ts';
import type { Frame } from '../types.ts';
import { heldLantern } from '../../../fx/fire/others/lanterns.ts';
import { sip, sipAt, type Sip } from './drink.ts';
import { boundsOf, LEAST, type Carry } from './fit.ts';
import { ease } from './hand.ts';
import { course, courseAt, FALL } from './meal.ts';
import { link } from './link.ts';
import { handset } from './phonescreen.ts';
import type { Lying } from './pickup.ts';
import { LANTERN_GRIP, lantern, order, paintMat, phone, thing } from './props.ts';

type Any = any;

export interface Want {
  key: unknown;
  item: THREE.Object3D;
  o: Carry;
  lent: boolean;
  use: number;
  show: number;
  left: number;
  bit: string;
  pass: number;
  other: THREE.Vector3;
  tilt: THREE.Vector3;
  course: ReturnType<typeof course> | null;
  sip: Sip | null;
  deal: number;
  giver: THREE.Vector3;
  placed: ((m: THREE.Matrix4) => void) | null;
  from: Lying | null;
}

export const want = (): Want => ({ key: null, item: null as unknown as THREE.Object3D, o: {}, lent: false, use: 0, show: 1, left: 1, bit: '', pass: 0, other: new THREE.Vector3(), deal: 0, giver: new THREE.Vector3(), tilt: new THREE.Vector3(), course: null, sip: null, placed: null, from: null });

function fill(w: Want, key: unknown, item: THREE.Object3D, o: Carry, lent = false) {
  w.key = key; w.item = item; w.o = o; w.lent = lent; w.use = 0; w.show = 1; w.left = 1; w.bit = ''; w.pass = 0; w.deal = 0; w.course = null; w.sip = null; w.placed = null; w.from = null; w.tilt.set(0, 0, 0);
  return true;
}

const opts = new Map<string, Carry>();
const opt = (k: string, make: () => Carry) => { let o = opts.get(k); if (!o) opts.set(k, (o = make())); return o; };


const UP: [number, number, number] = [0, 1, 0], FRONT: [number, number, number] = [0, 0, 1];
const FARE: Record<string, Carry> = {
  coffee: { way: 'bar', meal: 'drink', radius: 0.039, grip: [0, -0.04, 0], edge: [0, 0.075, 0.04] },
  iced: { way: 'bar', meal: 'straw', radius: 0.037, grip: [0, -0.03, 0], edge: [0.006, 0.14, 0] },
  boba: { way: 'bar', meal: 'straw', radius: 0.037, grip: [0, -0.03, 0], edge: [0.006, 0.14, 0] },
  bottle: { way: 'bar', meal: 'drink', radius: 0.033, grip: [0, -0.025, 0], edge: [0, 0.12, 0] },
  can: { way: 'bar', meal: 'drink', radius: 0.031, grip: [0, -0.025, 0], edge: [0, 0.075, 0.028] },
  burger: { way: 'clasp', meal: 'food', edge: [-0.01, 0.005, 0.05] },
  sub: { way: 'bar', meal: 'food', up: [0, 0, 1], front: [0, 1, 0], radius: 0.036, grip: [0, 0, -0.05], edge: [0, 0, 0.095] },
  wrap: { way: 'bar', meal: 'food', up: [0, 0, 1], front: [0, 1, 0], radius: 0.034, grip: [0, 0, -0.04], edge: [0, 0, 0.09] },
  slice: { way: 'pinch', meal: 'food', up: [0, 0, 1], front: [0, 1, 0], grip: [0, 0, -0.04], edge: [0, 0, 0.1] },
  bar: { way: 'pinch', meal: 'food', up: [0, 0, 1], front: [0, 1, 0], grip: [0, 0, -0.035], edge: [0, 0, 0.058] },
  donut: { way: 'pinch', meal: 'food', grip: [0.01, -0.035, 0], edge: [-0.01, 0.048, 0] },
  cookie: { way: 'pinch', meal: 'food', grip: [0.01, -0.03, 0], edge: [-0.01, 0.043, 0] },
  cone: { way: 'bar', meal: 'food', radius: 0.026, grip: [0, -0.005, 0], edge: [0, 0.06, 0.03] },
  apple: { way: 'clasp', meal: 'food', edge: [-0.015, 0.005, 0.034] },
  fries: { way: 'cradle', meal: 'dish', side: 'left', edge: [0, 0.08, 0] },
  chicken: { way: 'cradle', meal: 'dish', side: 'left', edge: [0, 0.06, 0] },
  box: { way: 'cradle', meal: 'dish', side: 'left', edge: [0, 0.06, 0] },
};
const BITS: Record<string, string> = { fries: 'fry', chicken: 'tender', box: 'sticks' };
const SIZE: Record<string, number> = { burger: 0.95, sub: 0.8, wrap: 0.85, slice: 0.8, donut: 0.85, cookie: 0.85, cone: 0.9, apple: 0.9, fries: 0.85, chicken: 0.9, box: 0.9 };
for (const k in FARE) {
  const o = FARE[k], z = (o.scale = SIZE[k] ?? 0.9);
  o.up ??= UP; o.front ??= FRONT;
  if (o.radius) o.radius *= z;
}

export const mealHook = { owns: null as ((item: THREE.Object3D) => boolean) | null };

const COURSE = course(), SIPPING = sip();
function meal(f: Frame, w: Want) {
  const m = (f.ctx.services.activities as Any)?.eco?.meal;
  if (!m?.prop || m.t < 0 || !m.prop.parent) return false;
  const kind = (m.prop.name as string).slice(16), o = FARE[kind] ?? FARE.box;
  fill(w, m.prop, m.prop, o, true);
  const span = Math.max(1, m.len - 1.15), t = 0.35 + ((m.t - 0.55) / span) * (m.drink ? 2.55 : 2.9);
  w.use = m.fed ? liftOf(t) : liftAt(m.drink, t);
  w.show = m.t < m.len - 0.56 ? 1 : 0;
  if (o.meal === 'food') { w.course = courseAt(m.t, m.len, COURSE); w.use = COURSE.lift; w.show = m.t < m.len - FALL - 0.05 ? 1 : 0; }
  if (o.meal === 'drink' || o.meal === 'straw') w.sip = sipAt(m.t, m.len, SIPPING);
  if (o.meal === 'food') w.left = 1 - ((1 - leftOf(t)) / 0.3) * (1 - LEAST);
  w.bit = BITS[kind] ?? '';
  return true;
}


const clipItems = new Map<string, THREE.Object3D | null>();
function clipItem(f: Frame, name: string) {
  let o = clipItems.get(name);
  if (o !== undefined) return o;
  const I = f.roster.items as Any;
  I.get({ item: name, side: 1 }, f.rig);
  const it = I.entries?.get(name) ?? I.authored?.get(name) ?? I.builtin?.get(name);
  o = null;
  if (it) {
    o = new THREE.Group(); o.name = `fp.${name}`;
    for (const p of it.parts) { const m = new THREE.Mesh(p.geometry, p.material); if (it.fit) m.applyMatrix4(it.fit); m.raycast = () => {}; o.add(m); }
  }
  clipItems.set(name, o);
  return o;
}

const PHONE: Carry = { way: 'slab', kind: 'phone', up: UP, front: FRONT }, FILM: Carry = { ...PHONE, film: true };
const SNACK: Carry = { way: 'pinch', meal: 'food', up: UP, front: FRONT, grip: [0, -0.03, 0], edge: [0, 0.055, 0] };
const a = new THREE.Vector3(), b = new THREE.Vector3();

function nearMouth(f: Frame, side: number) {
  const r = f.rig;
  r.carry(HEAD, 0, r.rest[HEAD].y - 0.04, r.rest[HEAD].z - 0.12, a);
  return 1 - ease(0.2, 0.42, a.distanceTo(b.copy(r.at[hand(side) + 1])));
}

function clip(f: Frame, w: Want) {
  const A = f.anim, L = A.layer, on = L && L.clip.clip.held ? L : null;
  const h = on ? (on.at < on.length - 0.25 ? on.clip.clip.held! : null) : A.cur.clip.held;
  if (!h) return false;
  const name = on ? on.clip.clip.name : A.cur.clip.name, side = h.side ? 'right' : 'left';
  if (/phone/.test(h.item)) {
    const film = name === 'film';
    return fill(w, film ? FILM : PHONE, film ? phone() : handset().item, film ? FILM : PHONE);
  }
  if (h.item === 'snack') { fill(w, SNACK, thing('snack'), SNACK); w.use = nearMouth(f, h.side); return true; }
  const o = clipItem(f, h.item);
  if (!o) return false;
  const cup = /cup|mug|bottle|drink|coffee/.test(h.item);
  fill(w, o, o, opt(`clip.${h.item}.${side}`, () => (cup ? { way: 'bar', meal: 'drink', side, up: UP, front: FRONT }
    : /umbrella/.test(h.item) ? { way: 'bar', kind: 'umbrella', side, up: UP, front: FRONT, grip: [0, 0, 0], radius: 0.018 }
    : /bag/.test(h.item) ? { way: 'both', up: [0, 0, 1], front: [1, 0, 0], most: 0.26, tall: 0.18 }
    : { kind: h.item, side })));
  if (cup) w.use = nearMouth(f, h.side);
  return true;
}


interface Pass { item: THREE.Object3D; o: Carry; give: boolean; t: number; len: number; other: THREE.Vector3; src: THREE.Object3D | null; keep: boolean; found?: boolean; from?: Lying | null; giver?: THREE.Vector3; long?: boolean }
let pass: Pass | null = null, lastSrc: unknown = null;

function copyOf(o: THREE.Object3D) {
  const c = o.clone();
  c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.setScalar(1); c.visible = true;
  c.traverse((n) => { n.castShadow = false; n.raycast = () => {}; });
  return c;
}

function startPass(src: THREE.Object3D, give: boolean, other: { x: number; y: number; z: number }, len: number, item?: THREE.Object3D, o?: Carry) {
  const it = item ?? copyOf(src);
  pass = { item: it, o: o ?? { most: 0.3, scale: 1 }, give, t: 0, len: Math.max(1.5, len), other: new THREE.Vector3(other.x, other.y, other.z), src, keep: false };
  lastSrc = src;
}

function passing(f: Frame, w: Want) {
  if (!pass) return false;
  pass.t += f.dt;
  const u = pass.t / pass.len;
  if (u >= 1) { pass = null; return false; }
  fill(w, pass, pass.item, pass.o);
  if (pass.give) { w.pass = ease(0.05, 0.4, u); w.show = u < 0.5 ? 1 : 0; }
  else { w.pass = 1 - ease(0.3, 0.7, u); w.show = pass.keep || u < 0.65 ? 1 : 0; }
  w.other.copy(pass.other);
    if (pass.found) { w.pass = 0; w.from = pass.from ?? null; }
  if (pass.giver) {
    w.deal = pass.give ? -1 : 1; w.giver.copy(pass.giver);
    if (pass.long) w.show = pass.give || pass.keep || u < 0.8 ? 1 : 0;
  }
  return true;
}

export function prolong(seconds: number) { if (pass && !pass.long) { pass.long = true; pass.len = Math.max(pass.len, seconds); } }

const near = (f: Frame, p: { x: number; z: number }, r: number) => Math.hypot(p.x - f.player.position.x, p.z - f.player.position.z) < r;
const tmp = new THREE.Vector3();


const LIKE: Record<string, string> = { Curry: 'Soup', Stew: 'Soup', Broth: 'Soup', Boxes: 'Stack', Drinks: 'Smoothies', Pastries: 'Stack' };
const KNOWN = new Set(['Cake', 'Stack', 'Smoothies', 'Shakes', 'Dumplings', 'Ramen', 'Soup']);

function orderFor(job: Any): string {
  if (!job || job.cab) return '';
  let care = '';
  for (const d of job.deals?.values?.() ?? []) { care = d.careGauge ?? ''; break; }
  if (job.fragile) { const k = LIKE[care] ?? care; return KNOWN.has(k) ? k : delicateOrder(job.shop).gauge; }
  if (care === 'Condition') return 'Trays';
  return job.shop === 'pizza' ? 'Pizza' : '';
}
let jobSeen: unknown = null, jobKind = '';
const ORDER: Record<string, Carry> = {};
const orderOpt = (k: string) => (ORDER[k] ??= { way: k === 'Soup' || k === 'Dumplings' ? 'both' : 'tray', up: UP, front: FRONT, scale: 1, most: 0.25, tall: 0.14 });

const CARGO = 'activities.cargo';
let cargo: THREE.Object3D | null = null, cargoCopy: THREE.Object3D | null = null;
const CARGO_OPT: Carry = { way: 'both', up: UP, front: FRONT, scale: 1, most: 0.25, tall: 0.14 };
const BAG: Carry = { way: 'both', up: UP, front: FRONT, scale: 1, most: 0.26, tall: 0.24 };
function cargoOn(pack: THREE.Object3D | undefined) {
  if (pack) for (let i = 0; i < pack.children.length; i++) if (pack.children[i].name === CARGO) return pack.children[i];
  return null;
}
function uncargo() { if (cargo) { cargo.visible = true; cargo = null; } }
function copyCargo(m: THREE.Object3D) {
  const g = (m as THREE.Mesh).geometry;
  if (!cargoCopy || (cargoCopy as THREE.Mesh).geometry !== g) cargoCopy = copyOf(m);
  return cargoCopy;
}

function delivery(f: Frame, w: Want) {
  const p = (f.ctx.services.activities as Any)?.flow?.people;
  if (!p) return false;
  if (p.job && p.job !== jobSeen) { jobSeen = p.job; jobKind = orderFor(p.job); }
  const load = cargoOn(p.pack);
  if (cargo && cargo !== load) uncargo();
  if (load) { cargo = load; load.visible = false; }
  const fl = p.flying;
  if (fl && fl.m !== lastSrc) {
    const to = fl.to(), give = to !== f.player.position && !near(f, to, 0.05);
    const own = fl.m.name === CARGO;
    const kind = jobKind || (fl.m.name === 'activities.pizza' ? 'Pizza' : '');
    const me = f.player.position;
    if (give) tmp.set(to.x, to.y + 1.1, to.z); else tmp.set(fl.from.x, fl.from.y + 0.15, fl.from.z);
    tmp.x += (me.x - tmp.x) * 0.35; tmp.z += (me.z - tmp.z) * 0.35;
    if (own) startPass(fl.m, give, tmp, 0.85, copyCargo(fl.m), CARGO_OPT);
    else startPass(fl.m, give, tmp, 0.85, kind ? order(kind) : undefined, kind ? orderOpt(kind) : BAG);
    if (!kind && !own && bag && fl.m.name === 'activities.bag') pass!.item = bag;
    if (kind || own) pass!.keep = true; else if (fl.m.name !== 'activities.bag') pass!.o = { most: 0.3, scale: 1 };
    pass!.giver = give ? new THREE.Vector3(to.x, to.y, to.z) : new THREE.Vector3(fl.from.x, fl.from.y - 0.95, fl.from.z);
    offer.actor = null;
  }
  if (fl && pass?.src === fl.m) fl.m.visible = false;
  if (pass) return false;
  if ((!jobKind && !load) || !p.job || !p.pack || f.player.vehicle) return false;
  if (p.step && p.job.deals && !p.job.deals.has(p.step) && p.job.via?.step !== p.step) return false;
  if (load) {
    const c = copyCargo(load);
    fill(w, c, c, CARGO_OPT);
    w.tilt.set(load.rotation.x * 0.6, load.rotation.z * 0.6, load.position.x * 0.4);
    return true;
  }
  return fill(w, jobKind, order(jobKind), orderOpt(jobKind));
}

export const offer = { actor: null as Any, item: null as THREE.Object3D | null, o: BAG, for: null as unknown, last: null as unknown };
let bag: THREE.Object3D | null = null;
export function offering(f: Frame) {
  const p = (f.ctx.services.activities as Any)?.flow?.people, job = p?.job;
  offer.actor = null;
  if (!job || job.cab || pass || f.player.vehicle) return offer;
  const s = p.plan?.steps?.[0];
  if (!s || job.deals?.has?.(s) || !job.people?.has?.(s)) return offer;
  const a = p.step === s && !p.pack ? p.who?.a : p.pack && !p.flying ? p.handovers?.list?.[0]?.a : null;
  if (a && a !== p.who?.a && (a !== offer.last || p.step !== s && p.step !== p.plan.steps[1])) return offer;
  if (offer.for !== job) {
    offer.for = job;
    const kind = orderFor(job);
    if (kind) { offer.item = order(kind); offer.o = orderOpt(kind); }
    else if (p.item === 'bag') {
      if (!bag) { const m = makeProp('bag'); bag = new THREE.Mesh(m.geometry, m.material); bag.name = 'fp.bag'; bag.raycast = () => {}; }
      offer.item = bag; offer.o = BAG;
    } else offer.item = null;
  }
  if (offer.item && p.step === s && !p.pack) groundHook.soon?.(f, offer.item, offer.o);
  if (!a || a.vehicle || (a.state && a.state !== 'idle' && a.state !== 'walk' && a.state !== 'wait')) return offer;
  if (Math.hypot(a.position.x - f.player.position.x, a.position.z - f.player.position.z) > 22) return offer;
  if (offer.item) offer.actor = offer.last = a;
  return offer;
}


let taken: { o: THREE.Object3D; t: number; at: THREE.Vector3; src: THREE.Object3D; used: boolean } | null = null, gave = false, ctx0: Ctx | null = null;
const NAMED: [RegExp, string, Carry][] = [
  [/lunch/i, 'lunch', { way: 'both', most: 0.26, tall: 0.18, load: true }], [/poster/i, 'tube', { way: 'bar', radius: 0.034, grip: [0, -0.06, 0], scale: 0.9, found: 'tube' }],
  [/backpack|messenger/i, 'backpack', { way: 'both', most: 0.26, tall: 0.18, load: true }], [/gym bag|duffel/i, 'duffel', { way: 'both', most: 0.26, tall: 0.18, load: true }],
  [/books/i, 'books', { way: 'tray', front: [1, 0, 0], load: true }], [/earbuds/i, 'earbuds', { way: 'pinch', found: 'small' }], [/keys/i, 'keys', { way: 'pinch', found: 'keys' }],
  [/phone/i, 'phone', { ...PHONE, found: 'phone' }],
];
for (const n of NAMED) { n[2].up ??= UP; n[2].front ??= FRONT; n[2].scale ??= 1; }
const KIT: Carry = { way: 'both', up: UP, front: FRONT, scale: 1, most: 0.27, tall: 0.18, load: true };
let label = '', named: [RegExp, string, Carry] | null = null, spare: THREE.Object3D | null = null, kitFor: unknown = null;

const itemOf = (n: [RegExp, string, Carry]) => (n[1] === 'phone' ? phone('lock') : thing(n[1]));
const pick = { label: '', n: null as [RegExp, string, Carry] | null, x: 0, z: 0, got: false, prop: null as THREE.Object3D | null, from: null as Lying | null, seen: 0 };

export const groundHook = {
  lay: null as ((f: Frame, item: THREE.Object3D, o: Carry, prop: THREE.Object3D) => Lying | null) | null,
  clear: null as (() => void) | null,
  soon: null as ((f: Frame, item: THREE.Object3D, o: Carry) => void) | null,
  from: null as ((f: Frame, item: THREE.Object3D, o: Carry, at: THREE.Vector3, size: number) => Lying | null) | null,
};

const sizeOf = (o: THREE.Object3D) => { boundsOf(o).getSize(tmp); return Math.max(tmp.x, tmp.y, tmp.z); };

function fetchUp(f: Frame, item: THREE.Object3D, o: Carry) {
  if (!(o.found || o.load) || !taken || taken.used || f.time - taken.t > 0.5 || f.time < taken.t) return;
  taken.used = true;
  if (!near(f, taken.at, 4.5) || taken.at.y > f.player.position.y + 0.6) return;
  const from = groundHook.from?.(f, item, o, taken.at, sizeOf(taken.o)) ?? null;
  if (!from) return;
  taken.src.visible = false;
  pass = { item, o, give: false, t: 0, len: 1.6, other: taken.at.clone(), src: null, keep: true, found: true, from };
}

const laid: { o: THREE.Object3D; at: THREE.Vector3 }[] = [];
function propAt(x: number, z: number) {
  for (let i = laid.length - 1; i >= 0; i--) {
    const l = laid[i];
    if (!l.o.parent) { laid.splice(i, 1); continue; }
    if (Math.abs(l.at.x - x) < 0.05 && Math.abs(l.at.z - z) < 0.05) return l.o;
  }
  return null;
}

let lyingNow = false;
function picking(f: Frame, d: Any) {
  const l: string | undefined = d.handoff;
  if (d.hidden && l) {
    if (pick.label !== l || pick.got) { pick.label = l; pick.n = NAMED.find((n) => n[0].test(l)) ?? null; pick.got = false; pick.from = null; }
    pick.x = d.hidden[0]; pick.z = d.hidden[1]; pick.seen = f.time;
    pick.prop = propAt(pick.x, pick.z);
    pick.from = pick.n?.[2].found && pick.prop ? groundHook.lay?.(f, itemOf(pick.n), pick.n[2], pick.prop) ?? null : null;
    lyingNow = !!pick.from;
    if (pick.n?.[2].load) groundHook.soon?.(f, itemOf(pick.n), pick.n[2]);
    return;
  }
  if (!pick.label || pick.got || !pick.n) return;
  if (!near(f, pick, 4) || f.time - pick.seen > 0.5) { pick.label = ''; return; }
  pick.got = true;
  if (!pick.from && pick.n[2].found) pick.from = groundHook.from?.(f, itemOf(pick.n), pick.n[2], tmp.set(pick.x, f.player.position.y, pick.z), 0) ?? null;
  if (pick.prop && pick.from) { pick.prop.visible = false; lyingNow = true; }
  pass = { item: itemOf(pick.n), o: pick.n[2], give: false, t: 0, len: 1.6, other: new THREE.Vector3(pick.x, f.player.position.y, pick.z), src: null, keep: true, found: true, from: pick.from };
  pick.from = null; pick.prop = null;
}

function encounter(f: Frame, d: Any, run: Any, w: Want) {
  const l: string | undefined = d.handoff;
  picking(f, d);
  if (l && /^(give|return|hand|deliver|bring)/i.test(l)) {
    if (l !== label) {
      label = l; gave = false; named = NAMED.find((n) => n[0].test(l)) ?? null;
      spare = !named && taken && f.time - taken.t < 120 ? copyOf(taken.o) : null;
      if (named && !pass) fetchUp(f, itemOf(named), named[2]);
    }
    const item = named ? itemOf(named) : spare;
    if (!item) return false;
    const o = named ? named[2] : opt('spare', () => ({ most: 0.34, scale: 1 }));
    if (gave) return false;
    const A = f.anim;
    if ((A.shotLength && A.shown === 'handoff') || A.layer?.clip.clip.name === 'handoff') {
      gave = true;
      const s = run.plan.steps[run.i];
      startPass(item, true, tmp.set(s.at[0], f.player.position.y + 1.1, s.at[1]), 0.9, item, o);
      return false;
    }
    return fill(w, item, item, o);
  }
  label = '';
  const s = run.plan?.steps?.[run.i], prev = run.plan?.steps?.[run.i - 1];
  if (prev && /repair kit/i.test(prev.text) && d.needle) {
    if (kitFor !== s && Math.hypot(s.at[0] - f.player.position.x, s.at[1] - f.player.position.z) < 2.6) kitFor = s;
    if (kitFor !== s) { if (!pass) fetchUp(f, thing('toolbox'), KIT); return fill(w, KIT, thing('toolbox'), KIT); }
  }
  return false;
}


const CUP: Carry = { way: 'bar', up: UP, front: FRONT, most: 0.18, scale: 1, radius: 0.036 };
const PARCEL: Carry = { way: 'both', up: UP, front: FRONT, most: 0.26, tall: 0.18, scale: 1 };
let cup: THREE.Object3D | null = null, cupK = -1, cupOf: unknown = null;

function errand(f: Frame, e: Any, w: Want) {
  const fl = e.flights;
  if (fl?.length) for (let i = 0; i < fl.length; i++) {
    const q = fl[i];
    if (q.keep) continue;
    if (q.o !== lastSrc && q.t < 0.5) {
      const to = q.to(), take = near(f, to, 0.8), give = !take && near(f, q.from, 0.8);
      if (!take && !give) continue;
      const drink = typeof e.props?.drink === 'function' && e.guests;
      startPass(q.o, give, give ? to : q.from, 0.8, drink && give && cup ? cup : undefined, drink ? CUP : PARCEL);
    }
    if (pass?.src === q.o) q.o.visible = false;
  }
  if (pass || !e.guests || e.k < 0 || e.busy || e.done) return false;
  if (cupK !== e.k || cupOf !== e) { cupK = e.k; cupOf = e; const src: THREE.Object3D = e.props.drink(e.k); src.removeFromParent(); cup = copyOf(src); }
  return fill(w, cup, cup!, CUP);
}

const LANTERN: Carry = { way: 'hang', up: UP, front: FRONT, grip: [0, LANTERN_GRIP, 0], scale: 1 };
let lamp: Any = null;
const lampAt = new THREE.Vector3();
function moveGlow() {
  const g = lamp?.props?.glow;
  if (!g?.n) return;
  const p: Float32Array = g.pos, k = 0.3;
  const cx = (p[0] + p[6]) / 2, cy = (p[1] + p[7]) / 2, cz = (p[2] + p[8]) / 2;
  for (let i = 0; i < 12; i += 3) { p[i] = lampAt.x + (p[i] - cx) * k; p[i + 1] = lampAt.y + (p[i + 1] - cy) * k; p[i + 2] = lampAt.z + (p[i + 2] - cz) * k; }
  g.g.attributes.position.needsUpdate = true;
}
const moveLamp = (m: THREE.Matrix4) => { lampAt.set(0, -0.05, 0).applyMatrix4(m); };
function outing(e: Any, w: Want) {
  const o: THREE.Object3D | undefined = e.hand?.o;
  if (!o || !e.ready || !o.visible || !o.parent || !e.hand.lamp) return false;
  if (!e.fpLamp) {
    e.fpLamp = true;
    const draw = e.draw.bind(e);
    e.draw = (fx: Any) => { draw(fx); if (lamp === e) moveGlow(); };
  }
  lamp = e;
  for (let i = 0; i < o.children.length; i++) o.children[i].visible = false;
  const held = lantern(e.hand.lamp);
  heldLantern(e.hand.lamp, held);
  fill(w, LANTERN, held, LANTERN);
  w.placed = moveLamp;
  return true;
}
function unlamp() { if (lamp) { for (const c of lamp.hand.o.children) c.visible = true; lamp = null; } }

const KEEP: Record<string, Carry> = {
  cards: { way: 'pinch', up: UP, front: [0, 0, -1], grip: [0, 0.03, 0.01], scale: 1 },
  umbrella: { way: 'bar', kind: 'umbrella', up: UP, front: FRONT, grip: [0, 0, 0], radius: 0.022, scale: 1 },
  guitar: { way: 'bar', kind: 'guitar', up: [0.5, 1, 0], front: [0, 0, -1], grip: [0, 0.42, -0.02], radius: 0.026, scale: 0.8 },
};
const kept = new Map<string, THREE.Object3D>();
function keep(k: string) {
  let o = kept.get(k);
  if (!o) {
    o = keepsake(k as 'cards'); o.traverse((n) => { n.castShadow = false; });
    if (k === 'umbrella') o.children[1].scale.set(0.1, 2, 0.1);
    kept.set(k, o);
  }
  return o;
}
let stepSeen: unknown = null, stepKeeps = '', gaveStep: unknown = null;
function story(f: Frame, st: Any, run: Any, w: Want) {
  const s = run.plan?.steps?.[run.i];
  if (s !== stepSeen) {
    stepSeen = s;
    const t: string = s?.text ?? '';
    stepKeeps = /^(return|rush|bring|give|deliver|get|take|carry)\b/i.test(t) ? (/\b(cards|umbrella)\b/i.exec(t)?.[1].toLowerCase() ?? '') : '';
  }
  const kids: THREE.Object3D[] | undefined = st.set?.root?.children;
  if (kids) for (let i = 0; i < kids.length; i++) {
    const o = kids[i];
    if (o === lastSrc || !o.name.startsWith('story-held-') || !near(f, o.position, 0.9)) continue;
    const k = o.name.slice(11), g = st.goal?.at;
    if (!KEEP[k]) continue;
    const to = g && Math.hypot(g[0] - f.player.position.x, g[1] - f.player.position.z) > 0.5 ? tmp.set(g[0], f.player.position.y + 1.15, g[1]) : f.camera.getWorldDirection(tmp).multiplyScalar(1.5).add(f.eye).setY(f.player.position.y + 1.15);
    startPass(o, true, to, 0.9, keep(k), KEEP[k]);
    gaveStep = s;
  }
  if (pass?.src) pass.src.visible = pass.t / pass.len > 0.75;
  const props: Any[] | undefined = st.set?.props;
  if (props) for (let i = 0; i < props.length; i++) {
    const g = props[i].go;
    if (g?.to && g.t < 0.1 && props[i].o !== lastSrc && near(f, g, 4)) { lastSrc = props[i].o; link.ask?.('take', tmp.set(g.x, g.y + 0.4, g.z), { low: true, seconds: 0.6 }); }
  }
  if (pass || !stepKeeps || gaveStep === s || f.player.vehicle) return false;
  return fill(w, KEEP[stepKeeps], keep(stepKeeps), KEEP[stepKeeps]);
}

let stack: THREE.Group | null = null, stackN = 0, stackOf: unknown = null;
const STACK: Carry = { way: 'tray', up: UP, front: FRONT, scale: 1 };
function books(f: Frame, g: Any, w: Want) {
  const list: Any[] = g.shift.books;
  let n = 0;
  for (let i = 0; i < list.length; i++) if (list[i].held) n++;
  if (g !== stackOf) { stackOf = g; stackN = 0; stack = null; }
  const fl: Any[] = g.flying ?? [];
  if (n !== stackN) {
    const q = fl[fl.length - 1];
    const next = new THREE.Group(); next.name = 'fp.books';
    for (const c of stack?.children.slice(0, n) ?? []) next.add(c.clone());
    if (n > stackN && q) {
      while (next.children.length < n) {
        const m = new THREE.Mesh(q.m.geometry, paintMat()), i = next.children.length;
        m.scale.set(0.55, 0.55, 0.4); m.rotation.set(-Math.PI / 2, 0, Math.PI / 2 + i * 0.12 - 0.1); m.position.y = i * 0.042;
        m.raycast = () => {};
        next.add(m);
      }
      if (!stackN) link.ask?.('take', q.from, { seconds: 0.8 });
    } else if (n === 0 && q) link.ask?.('give', q.to(), { seconds: 0.9 });
    stack = next; stackN = n;
  }
  for (let i = 0; i < fl.length; i++) fl[i].m.visible = false;
  return n > 0 && !!stack?.children.length && g.phase !== 'over' && fill(w, stack, stack, STACK);
}

const BALL: Carry = { way: 'ball', scale: 1 };
function sport(g: Any, w: Want) {
  const h = g.hand, o: THREE.Object3D | undefined = h?.isObject3D ? h : h?.m;
  if (!o?.isObject3D || !o.parent || !(g.state === 'set' || g.state === 'carry' || g.state === 'charge')) return false;
  fill(w, o, o, BALL, true);
  w.use = g.hands?.form?.lift ?? g.rise ?? 0;
  return true;
}

const PHOTO = { ...FILM };

export function find(f: Frame, w: Want): boolean {
  lyingNow = false;
  const got = seek(f, w);
  if (!lyingNow) { pick.from = null; groundHook.clear?.(); }
  if (lamp && !(got && w.placed === moveLamp)) unlamp();
  return got;
}
function seek(f: Frame, w: Want): boolean {
  if (meal(f, w)) return true;
  const A = f.ctx.services.activities as Any, r = A?.run;
  let got = false;
  if (A?.flow?.people) got = delivery(f, w);
  if (r) {
    const d = r.session?.data;
    if (d) {
      if (d.errand) got = errand(f, d.errand, w);
      else if (d.explore) got = outing(d.explore, w);
      else if (d.story) got = story(f, d.story, r, w);
      else if (d.game?.shift?.books) got = books(f, d.game, w);
      else if (d.game && 'hand' in d.game && 'state' in d.game) got = sport(d.game, w);
      else got = encounter(f, d, r, w);
    } else if (!got && r.photo) got = fill(w, PHOTO, phone(), PHOTO);
  } else { label = ''; pick.label = ''; }
  if (pass && passing(f, w)) return true;
  return got || clip(f, w);
}

export function forget() {
  if (pass?.src) pass.src.visible = true;
  pass = null; unlamp(); uncargo(); pick.from = null; groundHook.clear?.();
}

export function listen(ctx: Ctx) {
  ctx0 = ctx;
  const M = Meal.prototype as Any, place = M.place;
  if (place && !place.fpHooked) {
    M.place = function (this: Any) {
      place.call(this);
      if (this.prop && mealHook.owns?.(this.prop)) this.hand.visible = false;
    };
    M.place.fpHooked = true;
  }
  const E = Encounters.prototype as Any, take = E.take, put = E.prop;
  if (put && !put.fpHooked) {
    E.prop = function (this: Any, o: THREE.Object3D, ...rest: Any[]) {
      const r = put.call(this, o, ...rest);
      for (let i = laid.length - 1; i >= 0; i--) if (!laid[i].o.parent) laid.splice(i, 1);
      if (o && laid.length < 64) laid.push({ o, at: o.position.clone() });
      return r;
    };
    E.prop.fpHooked = true;
  }
  if (take && !take.fpHooked) {
    E.take = function (this: Any, o: THREE.Object3D | null) {
      if (o?.parent && ctx0) {
        const p = ctx0.services.player.position;
        if (Math.hypot(o.position.x - p.x, o.position.z - p.z) < 6) taken = { o: copyOf(o), t: ctx0.time, at: o.position.clone(), src: o, used: false };
      }
      return take.call(this, o);
    };
    E.take.fpHooked = true;
  }
}
