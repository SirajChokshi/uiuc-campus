import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import type { FxKind } from '../../../../fx/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { BAD, type Bar } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp, ease, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import type { Sites } from '../../../sites.ts';
import type { PilotHint } from '../../job.ts';
import { MARSHAL, RIVALS, type Drive, type Float, type Host, type Incident, type OnRoute, type Pickup, type PlanCtx, type Result, type Spot } from '../api.ts';
import { debug } from '../debug.ts';
import type { Look } from '../looks.ts';
import { onRoute, sideStreet } from '../route.ts';
import { tuning } from '../rules.ts';
import { jostle, severity } from '../temper.ts';

export const PURPLE = '#b07cff', MEND = '#4fd6c8';
export const LEAD = 150, LIMIT = 80;

export interface Hazard<D> {
    seconds: number;
  plan(p: PlanCtx): { s: number; data: D } | null;
  make(h: Host, spot: Spot<D>): Incident;
}

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const near = (h: Host, p: XZ, r: number) => dist(h.here, p) < r;
export const other = () => debug.hasty;
export const tap = (h: Host, key: string, on = true) => (on && h.age % 0.6 < 0.15 ? [key] : []);
export const go = (h: Host, p: XZ, o: Drive = {}): PilotHint => h.drive(p, { cruise: 17, keys: [], ...o });
export const stay = (h: Host, keys: string[] = []): PilotHint => ({ goal: h.here, stop: true, keys });
export const brisk = (age: number, par: number, low = 0.7) => mix(1, low, clamp((age - par) / par));


export function straight(p: PlanCtx, span: number): OnRoute | null {
  return p.straight(span) ?? p.straight(Math.min(span, 24)) ?? (p.variant ? p.on((p.from + p.to) / 2) : null);
}
export const lane = (width: number) => clamp(width / 2 - 2, 1.6, 3);
export function clearSpot(h: Host, s: number, x: number, swap = true): XZ {
  const q = h.on(s), cars = h.sh.S.vehicles?.near(q.at[0], q.at[1], 14) ?? [];
  const room = (want: number) => {
    let off = Math.abs(want);
    for (const v of cars) {
      if (v === h.sh.ride || Math.abs(v.speed) > 1) continue;
      const p: XZ = [v.position.x, v.position.z], r = across(q, p), f = -(p[0] - q.at[0]) * Math.sin(q.yaw) - (p[1] - q.at[1]) * Math.cos(q.yaw);
      if (Math.abs(f) < 10 && r * want > 0 && Math.abs(r) > 1.5) off = Math.min(off, Math.abs(r) - 2.8);
    }
    return Math.max(0.8, off);
  };
  const a = room(x), b = swap && a < Math.min(2, Math.abs(x)) ? room(-x) : 0;
  return h.on(s, b > a ? -Math.sign(x) * b : Math.sign(x) * a).at;
}
export const across = (q: OnRoute, p: XZ) => (p[0] - q.at[0]) * Math.cos(q.yaw) - (p[1] - q.at[1]) * Math.sin(q.yaw);

export function kerb(sites: Sites, path: Path, s: number, side: number, extra = 1.8): XZ | null {
  for (const du of [0, 2, -2, 4, -4, 7, -7]) {
    const q = onRoute(path, clamp(s + du, 0, path.length));
    for (const e of [extra, extra + 1.2, extra + 2.6]) {
      const c = local(q.at, q.yaw, 0, side * (q.width / 2 + e));
      if (!sites.blocked(c, 0.5) && !sites.onRoadway(c) && !sites.fenced(q.at, c)) return c;
    }
  }
  return null;
}
export function eitherKerb(p: PlanCtx, s: number, prefer = p.rng() < 0.5 ? 1 : -1) {
  for (const side of [prefer, -prefer]) { const at = kerb(p.roads.sites, p.path, s, side); if (at) return { side, at }; }
  return null;
}
export function verge(h: Host, s: number, side: number): XZ {
  return kerb(h.roads.sites, h.path, s, side, 1.2) ?? h.on(s, side * Math.max(3, h.on(s).width / 2 - 0.6)).at;
}


export class Approach {
  h: Host; s: number; secs: number; from = 0; private top: number; private held = 0;
  constructor(h: Host, s: number, secs: number) { this.h = h; this.s = s; this.secs = secs; this.top = tuning(h.level).speed; }
  start() { this.from = this.gap; this.tick(0); }
  get gap() { return Math.max(0, this.s - this.h.lead.s); }
  get left() { return Math.max(0, this.secs - this.h.age); }
  tick(dt: number) {
    const want = this.gap / Math.max(0.5, this.left);
    this.h.pace(clamp(want / this.top, 0.2, 1.4));
    if (this.h.age > this.secs + 4) this.held += dt;
  }
  get due() { return this.gap < 1.5 || this.held > 6; }
  release() { this.h.pace(1); this.h.hold(null); }
  bar(label: string, text?: string): Bar {
    const k = clamp(this.gap / Math.max(1, this.from));
    return { label, value: k, text: text ?? `Floats ${Math.round(this.gap)} m off`, color: k < 0.3 ? BAD : PURPLE, urgent: k < 0.3 };
  }
}

export const inLine = (h: Host) => h.healthy.filter((f) => !f.out && !f.away);
export function batter(h: Host, amounts: number[], why: string) {
  inLine(h).forEach((f, i) => { if (amounts[i] > 0) h.hurt(f, amounts[i], i ? undefined : why); });
}

export function announce(h: Host, title: string, where: string, line: string) {
  h.sh.alarm(title, where, 'notify');
  h.sh.say(MARSHAL, line);
}
export const won = (score: number, title: string, note: string, say: string, more: Partial<Result> = {}): Result =>
  ({ score, title, note, say: [MARSHAL, say], tags: ['pranks-foiled'], ...more });
export const lost = (title: string, note: string, say: string, score = 0.1): Result =>
  ({ score, title, note, say: [MARSHAL, say], tags: ['pranks-landed'] });


export function prankster(h: Host, p: XZ, face: XZ, anim: Anim, knocked?: () => void): Figure | null {
  const f = h.cast('prankster', p, kit.yawTo(p, face), 'idle', { role: 'foe', name: RIVALS.short, judge: (o) => { if (o.byPlayer && severity(o) > 0.15) knocked?.(); return true; } });
  if (f) { f.play(anim, 'cheer'); f.then = f.anim; }
  return f;
}
export function helper(h: Host, p: XZ, face: XZ, anim: Anim, name: string): Figure | null {
  const f = h.cast('crew', p, kit.yawTo(p, face), 'idle', { role: 'extra', name, judge: (o) => { if (o.cause === 'punch') return false; if (o.byPlayer && o.cause === 'vehicle') jostle(h, o, 0.04, name); return true; } });
  if (f) { f.play(anim, 'idle'); f.then = f.anim; }
  return f;
}
export const here = (h: Host, f: Figure | null | undefined): f is Figure => !!f && !h.lost(f);
export function pose(h: Host, f: Figure | null, anim: Anim, or: Anim = 'idle') { if (here(h, f)) { f.play(anim, or); f.then = f.anim; } }
export function flee(h: Host, f: Figure | null) {
  if (!f || !h.sh.stage.figs.has(f)) return;
  f.callOff(); f.watch(null);
  const S = h.roads.sites, q = h.path.project(f.p), o = h.on(q.s), side = across(o, f.p) >= 0 ? 1 : -1;
  let to: XZ | null = null;
  for (const d of [22, 14, -16]) { const c = kerb(S, h.path, q.s + d, side, 2.4); if (c && S.clearLine(f.p, c) && !S.fenced(f.p, c)) { to = c; break; } }
  to ??= S.nearby(f.p, 10, 20, kit.yawTo(h.here, f.p));
  const end = to;
  f.act('startle');
  if (S.clearLine(f.p, end) && !S.onRoadway(end)) f.walk(() => end, 4.4, undefined, 'catch_breath');
  else f.play('cower', 'idle');
}

export function burst(h: Host, kind: FxKind, p: XZ, up = 1.5, count = 40, scale = 1.2, color?: string) {
  h.sh.burst(kind, h.sh.s.ground(p, up), { count, scale, color });
}
export const sfx = (h: Host, name: string, p?: XZ, volume = 0.7, pitch?: number) => h.sh.sound(name, volume, p && h.sh.s.ground(p, 1), pitch);
export const toot = (h: Host, p: XZ, pitch = 1.5) => h.sfx(pitch < 0.65 ? 'kazooSad' : 'kazoo', 0.8, p);

export const made = (h: Host, look: Look) => h.looks.own(look);

export const prop = (h: Host, look: Look, p: XZ, yaw = 0, scale = 1) => {
  const o = h.dress(look, p, yaw, { kind: 'exempt' });
  o.scale.setScalar(scale);
  return o;
};
export const loose = (h: Host, look: Look, p: XZ, yaw: number, what: string) => h.dress(look, p, yaw, { kind: 'scenery', what, judge: () => true });

export function sized(h: Host, o: THREE.Object3D, fn: (size: THREE.Vector3) => void, tries = 20) {
  if (!o.children.length) { if (tries > 0) h.sh.later(0.25, () => sized(h, o, fn, tries - 1)); return; }
  const c = o.children[0], b = new THREE.Box3(), m = new THREE.Matrix4();
  c.updateMatrixWorld(true);
  const inv = c.matrixWorld.clone().invert();
  c.traverse((n) => {
    const g = (n as THREE.Mesh).geometry;
    if (!g) return;
    if (!g.boundingBox) g.computeBoundingBox();
    b.union(g.boundingBox!.clone().applyMatrix4(m.multiplyMatrices(inv, n.matrixWorld)));
  });
  if (!b.isEmpty()) fn(b.getSize(new THREE.Vector3()));
}

export function slide(h: Host, o: THREE.Object3D | undefined, to: XZ, secs = 1.1, turn = 0, hop = 0.2, delay = 0) {
  if (!o?.parent) return;
  const a = o.position.clone(), b = h.sh.s.ground(to), r = o.rotation.y;
  h.sh.stage.animate(secs, (k) => {
    const u = ease(k);
    o.position.set(mix(a.x, b.x, u), mix(a.y, b.y, u) + Math.sin(u * Math.PI) * hop, mix(a.z, b.z, u));
    o.rotation.y = r + turn * u;
  }, undefined, delay);
}
export function grow(h: Host, o: THREE.Object3D | undefined, x: number, y: number, secs = 0.5, done?: () => void) {
  if (!o) return;
  const a = o.scale.clone();
  h.sh.stage.animate(secs, (k) => { const u = ease(k); o.scale.set(mix(a.x, x, u), mix(a.y, y, u), mix(a.z, x, u)); }, done);
}
export const vanish = (h: Host, o: THREE.Object3D | undefined, secs = 0.4) => grow(h, o, 0.01, 0.01, secs, () => o?.removeFromParent());

export function through(h: Host, pts: { s: number; at: XZ }[], cruise = 13, keys: string[] = []): PilotHint {
  const first = pts[0], last = pts[pts.length - 1];
  if (first.s - h.pos > 50 || first.s < h.pos - 2 || h.path.project(h.here, h.pos - 5, h.pos + 5).d > 10) return go(h, first.at, { stop: false, cruise: Math.max(cruise, 15), keys });
  const path: XZ[] = [];
  for (let u = h.pos + 8; u < first.s - 16; u += 8) path.push(h.on(u).at);
  for (const q of pts) path.push(q.at);
  const end = h.on(Math.min(h.path.length, last.s + 16)).at;
  path.push(end);
  return { goal: end, path, cruise, stop: false, keys };
}


export const MENDS = 0.35;
export function mend(h: Host, amount = MENDS): { f?: Float; got: number } {
  let left = amount, f: Float | undefined;
  for (const q of h.healthy.filter((c) => !c.out).sort((a, b) => a.hp - b.hp)) {
    const d = Math.min(left, 1 - q.hp);
    if (d <= 0.001) break;
    f ??= q; h.repair(q, d); left -= d;
  }
  return { f, got: amount - left };
}
const weakest = (h: Host) => h.healthy.reduce((m, f) => (f.out ? m : Math.min(m, f.hp)), 1);

export class RepairKit {
  h: Host; item?: Pickup; got = false; bonus = 0; private off?: () => void; private going = 0;
  constructor(h: Host) { this.h = h; }
  get open() { return !!this.item && !this.item.taken && !this.going; }
  get at() { return this.item?.at; }
  lay(p: XZ, from?: XZ) {
    const h = this.h;
    const it = (this.item = h.pickup('repair', p, () => this.take(), { color: MEND, r: 4.5, label: 'Repair kit' }));
    if (from) {
      const a = h.sh.s.ground(from, 0.8), b = it.o.position.clone();
      h.sh.stage.animate(0.8, (k) => { const u = ease(k); it.o.position.set(mix(a.x, b.x, u), mix(a.y, b.y, u) + Math.sin(u * Math.PI) * 2.2, mix(a.z, b.z, u)); });
    }
    this.off = h.mark(p, 'Repair kit (optional)', MEND, 'wrench');
  }
  private take() {
    const h = this.h, { f, got } = mend(h);
    this.got = true; this.off?.();
    h.sfx('repair', 0.8);
    if (f) {
      h.cheer(f); burst(h, 'confetti', f.at, 3, 60, 1.3, MEND);
      h.sh.cheerUp('Float patched up!', `${cap(f.name)} · +${Math.round(got * 100)}%`);
    } else {
      this.bonus = 0.03; h.mood(0.04);
      h.sh.cheerUp('Spare parts stowed!', 'The floats were already spotless');
    }
  }
  stow(dt: number) {
    if (!this.item || this.item.taken) return true;
    this.going += dt;
    this.item.o.scale.setScalar(Math.max(0.01, 1 - this.going / 0.4));
    if (this.going < 0.4) return false;
    this.item.remove(); this.off?.();
    return true;
  }
  paint() { if (this.open && this.item) this.h.sh.cue(this, this.item.at, MEND, 'wrench'); }
  add(r: Result): Result { return this.bonus ? { ...r, pay: (r.pay ?? 0.05 * r.score) + this.bonus } : r; }
}

const offered = new WeakSet<object>();
export function withKit(h: Host, spot: Spot, inc: Incident): Incident {
  const k = new RepairKit(h);
  let result: Result | null = null, wait = 0;
  const done = h.done.bind(h);
  h.done = (r) => {
    if (result) return;
    if (r.skip || r.score < 0.35 || !k.open || h.busy || dist(h.here, k.at!) > 90 || h.age > LIMIT - 12) { done(k.add(r)); return; }
    result = r; wait = 9;
    h.pace(1); h.hold(null);
    h.sh.cheerUp(r.title, 'A repair kit is still waiting nearby');
  };
  const spotFor = (): XZ => {
    const way = sideStreet(h.roads.sites, h.path, spot.s - 50, 80, h.rng);
    if (way && way.length > 40) {
      const j = h.path.project(way.points[0].at).s, p = way.sample(38).at;
      if (j > spot.s - 100 && j < spot.s + 30 && h.path.project(p).d > 15) return p;
    }
    const q = h.on(spot.s + 45);
    return h.on(q.s, Math.max(1.5, q.width / 2 - 1.6)).at;
  };
  return {
    ...inc,
    prepare() {
      inc.prepare?.();
      if (!offered.has(h.tags) && weakest(h) < 0.8) { offered.add(h.tags); k.lay(spotFor()); }
    },
    tick(dt) {
      if (!result) { inc.tick(dt); return; }
      wait -= dt;
      if (h.busy) wait = 0;
      if (k.got || ((wait <= 0 || !k.open || dist(h.here, k.at!) > 110) && k.stow(dt))) done(k.add(result));
    },
    lingering: () => !!result,
    goal: () => (result ? 'Grab the repair kit, or drive on' : inc.goal()),
    hint: () => (result ? 'Optional: drive over the kit to patch up your weakest float' : (inc.hint?.() ?? '') + (k.open && near(h, k.at!, 70) ? ' · Repair kit nearby' : '')),
    target: () => (result ? k.at : inc.target?.()),
    paint(fx) {
      k.paint();
      if (result) return;
      if (inc.paint) inc.paint(fx);
      else { const p = inc.target?.(); if (p) h.sh.beacon(inc, p, 6, PURPLE, 'bolt', true); }
    },
    bar: () => (result ? undefined : inc.bar?.()),
    act: () => (result ? undefined : inc.act?.()),
    honk: () => !result && !!inc.honk?.(),
    pilot: () => (result ? (k.open ? go(h, k.at!, { stop: false, cruise: 14 }) : stay(h)) : inc.pilot?.() ?? stay(h)),
    end(r) { inc.end?.(r); },
  };
}
