import type * as THREE from 'three/webgpu';
import type { Appearance } from '../../../../characters/api.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { WARN } from '../../../packs/jobs/panel.ts';
import { local, type Stop } from '../../../packs/jobs/roads.ts';
import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import { inView, type Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import type { Cargo, Host, Look, Piece, PlanCtx, Setting } from '../api.ts';
import { metres, near, route } from '../kit.ts';
import { keepLook } from '../../persona.ts';

export const one = <T>(c: PlanCtx, list: readonly T[]): T => list[Math.floor(c.rng() * list.length)];
export const variantOf = <T extends string>(c: PlanCtx, all: readonly T[]): T => (all.includes(c.variant as T) ? (c.variant as T) : one(c, all));
export const wild = (h: Host) => h.style === 'careless';
export const noPets = (k: Cargo) => k.id !== 'fishtank' && !k.tags.includes('pet') && k.size === 1;

export const short = (n: string) => (n.length <= 26 ? n : n.replace(/ Center for the Performing Arts/, ' Center').replace(/University of Illinois /, '').replace(/ Engineering Library/, ' Library').replace(/ Building$/, '').replace(/ Laboratory/, ' Lab'));

export function along(c: PlanCtx, a: Stop, b: Stop, k: number): { at: XZ; path: Path | null } {
  const path = c.rough ? null : route(c, a.center, b.center);
  if (path && path.length > 60) return { at: path.sample(path.length * k).at, path };
  return { at: [mix(a.center[0], b.center[0], k), mix(a.center[1], b.center[1], k)], path: null };
}

export const fitting = (s: Stop) => !/nuclear|radiation|kiln|vivarium|meat|school$|power plant|transportation/i.test(s.name);

export function aside(c: PlanCtx, at: XZ, lo: number, hi: number, keep: Stop[], want?: readonly Setting[], came?: XZ): Stop | null {
  const ok = (s: Stop) => fitting(s) && keep.every((k) => dist(k.center, s.center) > 70 && k.name !== s.name);
  const s = near(c, at, lo, hi, { want, came, avoid: [...c.avoid, ...keep.map((k) => k.center)], accept: ok }) ?? near(c, at, lo, hi * 1.4, { avoid: keep.map((k) => k.center), accept: ok });
  if (!s) return null;
  if (!(s.leg > 0)) s.leg = metres(c, at, s.center);
  return s;
}

export const rush = (d: number, level: number) => Math.ceil(d / mix(9.5, 11, hardness(level)) + 7);

export const midway = (h: Host, p: Piece) => p.state === 'aboard' && p.aboard > 5 && (dist(h.here, p.item.from.center) > Math.min(110, dist(p.item.from.center, p.to.center) * 0.35) || p.aboard > 14);

export class Offer {
  left = 0; full = 1;
  open(sec: number) { this.left = this.full = Math.max(1, sec); }
  get on() { return this.left > 0; }
  tick(dt: number) { if (this.left <= 0) return false; this.left -= dt; return this.left <= 0; }
  close() { this.left = 0; }
  bar(label: string, color = WARN) { return { label, value: clamp(this.left / this.full), text: `${Math.ceil(this.left)}s`, color, urgent: this.left < 8 }; }
}

export function kerbside(h: Pick<Host, 'roads'>, st: Stop, n: number, from = 6, ahead = 0): XZ[] {
  const sites = h.roads.sites, out: XZ[] = [];
  const ox = st.curb[0] - st.center[0], oz = st.curb[1] - st.center[1], d = Math.hypot(ox, oz) || 1;
  for (let i = 0; i < 24 && out.length < n; i++) {
    const u = ahead ? ahead * (from + i * 1.3) : (from + Math.floor(i / 2) * 1.7) * (i % 2 ? -1 : 1), back = (i % 3) * 0.7;
    const q0 = local(st.curb, st.yaw, u), q: XZ = [q0[0] + (ox / d) * back, q0[1] + (oz / d) * back];
    if (!sites.blocked(q, 0.6) && !sites.onRoadway(q) && !sites.fenced(st.curb, q)) out.push(q);
  }
  return out;
}

export class Scene {
  h: Host; folk: Figure[] = []; things: THREE.Object3D[] = [];
  constructor(h: Host) { this.h = h; h.cleanup(() => this.clear()); }
  unseen(at: XZ) { if (this.h.staged) return true; const d = dist(this.h.here, at); return d > 160 || (d > 40 && !inView(this.h.sh.s.ctx, at)); }
  person(at: XZ, face: XZ, look?: Appearance) {
    const f = this.h.sh.person(at, kit.yawTo(at, face), keepLook(look ?? kit.student(this.h.rng, { outfit: 'casual', backpack: false }), { role: 'spectator' }), 'idle');
    if (f) { f.watch(this.h.sh.ride); this.folk.push(f); }
    return f;
  }
  thing(l: Look, at: XZ, yaw = 0, k = 1) { const o = this.h.put(l, at, yaw, k); this.things.push(o); return o; }
  cheer(who: readonly Figure[] = this.folk) {
    who.forEach((f, i) => { if (f.moving) return; f.face(this.h.here); f.play(i % 3 === 2 ? 'clap' : i % 3 ? 'cheer_jump' : 'cheer', 'cheer'); });
  }
  clear() {
    for (const f of this.folk.splice(0)) { f.watch(null); this.h.sh.dismiss(f, f.anim === 'idle' ? 'wave' : f.anim, 3); }
    for (const o of this.things.splice(0)) this.h.sh.leaveProp(o);
  }
}

export function brief<R extends { par: number }>(c: PlanCtx, most: number, make: () => R | null): R | null {
  let best: R | null = null;
  for (let i = 0; i < (c.rough ? 1 : 4); i++) {
    const r = make();
    if (r && (!best || r.par < best.par)) best = r;
    if (best && best.par <= most) break;
  }
  return best;
}

export function onWay(c: PlanCtx, a: Stop, b: Stop, k: number, keep: Stop[], want: readonly Setting[] | undefined, slack: number, room = 100): Stop | null {
  const { at } = along(c, a, b, k), direct = metres(c, a.center, b.center);
  const ok = (s: Stop) => fitting(s) && keep.every((q) => dist(q.center, s.center) > 70 && q.name !== s.name)
    && dist(s.center, b.center) > room && dist(a.center, s.center) + dist(s.center, b.center) < dist(a.center, b.center) + slack;
  for (let i = 0; i < (c.rough ? 1 : 3); i++) {
    const s = near(c, at, 0, 90 + slack * 0.6 + i * 40, { want, avoid: keep.map((q) => q.center), accept: ok });
    if (!s) return null;
    s.leg = metres(c, a.center, s.center);
    if (s.leg + metres(c, s.center, b.center) <= direct + slack * (1 + i * 0.3)) return s;
  }
  return null;
}
