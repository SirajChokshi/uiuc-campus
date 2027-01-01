import { partAllowed } from '../peaceful-story/gate.ts';
import { FRIENDLY_TRAILS } from '../peaceful-story/words.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Markers } from '../fx.ts';
import type { Path } from '../graph.ts';
import type { Icon } from '../icons.ts';
import { parseLine, type Line } from '../packs/story/cast.ts';
import type { Cue, EnRoute, Wayside } from '../packs/story/enroute.ts';
import type { PropKind } from '../packs/story/props.ts';
import { clamp, segDist, turnsOf } from '../packs/story/rules.ts';
import { toss } from '../packs/story/spill.ts';
import type { Goal, Stage } from '../packs/story/stage.ts';
import { meets } from '../play-finale/road.ts';
import { isCarRoad } from '../sites.ts';

const GAP = 14, MOST = 5, LEAST = 3, R = 2.6, SEE = 210, PRIZE = 5, GOLD = '#ffc531';

interface Theme { prop: PropKind; size: number; name: string; cheer: Line }
const THEMES: Record<string, Theme> = {
  'Lost property': { prop: 'parcel', size: 1.35, name: 'Clean sweep', cheer: 'Junie: Every single one! This is what the club was born for!' },
  'Buying time': { prop: 'cutout', size: 1.15, name: 'Demolition run', cheer: 'Arlo: That was a statistically perfect amount of cardboard.' },
  'Loose pieces': { prop: 'acorn', size: 2.8, name: 'Full harvest', cheer: 'Arlo: A complete set. I’m getting emotional about inventory.' },
  'Street cred': { prop: 'suitcase', size: 1.4, name: 'Salvage streak', cheer: 'Sal: Whoa. You got all of my stuff. Even the stuff I forgot.' },
  'Early fans': { prop: 'bag', size: 2.8, name: 'Swag streak', cheer: 'Junie: That’s a whole year’s worth of free pens!' },
  'Confetti run': { prop: 'cutout', size: 1.15, name: 'Party run', cheer: 'Sal: Confetti in my ears. Worth it.' },
};

export interface Mark { cue: Cue; s: number; side: number }
export interface Span { at: number[];   into?: number; after?: boolean }

export function spansFor(p: Path, marks: readonly Mark[]): Span[] {
  const turns = turnsOf(p), out: Span[] = [];
  const clear = (s: number) => s > 70 && s < p.length - 45 && turns.every((t) => s < t.s - 22 || s > t.s + 22);
  const run = (from: number, dir: number, lo: number, hi: number) => {
    const at: number[] = [];
    for (let s = from; at.length < MOST && s >= lo && s <= hi && clear(s); s += dir * GAP) at.push(s);
    return dir < 0 ? at.reverse() : at;
  };
  const fill = (lo: number, hi: number) => {
    for (let s = lo; s <= hi - GAP * (LEAST - 1);) {
      const at = run(s, 1, lo, hi).slice(0, 4);
      if (at.length >= LEAST) { out.push({ at }); s = at[at.length - 1] + 80; } else s += 8;
    }
  };
  let floor = 75;
  marks.forEach((m, i) => {
    const grab = m.cue === 'grab' || m.cue === 'smash', next = (marks[i + 1]?.s ?? p.length - 15) - 35;
    const pre = grab ? run(m.s - GAP, -1, floor, m.s) : [];
    fill(floor + (out.length ? 15 : 0), (pre.length >= LEAST ? pre[0] : m.s) - 40);
    floor = m.s + 35;
    if (pre.length >= LEAST) out.push({ at: pre, into: i });
    else if (grab) {
      const post = run(m.s + GAP, 1, m.s, next);
      if (post.length >= LEAST) { out.push({ at: post, into: i, after: true }); floor = post[post.length - 1] + 35; }
    }
  });
  fill(floor + 15, p.length - 50);
  return out;
}

export function sweep(i: number, n: number, a: number, b: number, wave: boolean) {
  const k = n > 1 ? i / (n - 1) : 1, e = wave ? Math.cos(k * Math.PI * 2) * 0.5 + 0.5 : k * k * (3 - 2 * k);
  return a + (b - a) * e;
}

interface Bead { s: number; side: number; at: XZ; y: number; o: THREE.Object3D | null; end: '' | 'got' | 'lost' }
interface Trail { beads: Bead[]; got: number; done: boolean; into?: { end: string } }

export class Trails {
  readonly list: Trail[] = [];
  got = 0;
  full = 0;
  streak = 0;
  knocked = 0;
  private st: Stage;
  private way: EnRoute;
  private theme: Theme;
  readonly smash: boolean;
  private cheered = false;
  private t = 0;
  private icon: Icon = 'collectibles';

  static lay(st: Stage, way: EnRoute, w: Wayside) {
    const smashing = partAllowed('trail:smash'), theme = (!smashing && FRIENDLY_TRAILS[w.title]) || THEMES[w.title];
    if (!theme || !way.items.length) return;
    const tr = new Trails(st, way, theme, smashing && w.cues.includes('smash'));
    if (!tr.list.length) return;
    if (w.icon) tr.icon = w.icon;
    const tick = way.tick.bind(way), aim = way.aim.bind(way), draw = way.draw.bind(way), clear = way.clear.bind(way);
    way.tick = (dt, me, off) => { const h = tick(dt, me, off), mine = tr.tick(dt, me, off); return h && way.next()?.cue === 'honk' ? h : mine ?? h; };
    way.aim = (g, me, off) => tr.aim(aim(g, me, off), me, off);
    way.draw = (fx, me) => { draw(fx, me); tr.draw(fx, me); };
    way.clear = () => { clear(); tr.clear(); };
    st.s.data.trails = tr;
    way.trails = tr;
    if (st.world) for (const t of tr.list) t.beads.forEach((b, i) => tr.stand(b, i));
  }

  along(way: EnRoute) { return this.way === way; }

  relay(to: (s: number, i: number, n: number, end: number | undefined, wave: boolean) => number | null, only?: (first: { s: number; at: XZ }, beads: readonly { side: number }[]) => boolean) {
    const p = this.way.path;
    this.list.forEach((tr, n) => {
      if (only && (tr.done || tr.got || !only(tr.beads[0], tr.beads))) return;
      const into = tr.into as { side: number; s: number } | undefined, m = tr.beads.length + (into ? 1 : 0);
      tr.beads.forEach((b, i) => {
        const side = to(b.s, into && into.s < b.s ? m - 1 - i : i, m, into?.side, n % 2 === 1);
        if (side === null || b.end) return;
        const q = p.sample(b.s), at: XZ = [q.at[0] - q.dz * side, q.at[1] + q.dx * side];
        if (this.st.ctx.services.vehicles.near(at[0], at[1], 3).some((v) => v !== this.st.car && Math.abs(v.speed) < 1)) return;
        b.side = side; b.at = at; b.y = this.st.set.crowd.height(at);
      });
    });
  }

  bowl(v: Vehicle, speed: number, s: number, spare?: (s: number) => number | null) {
    if (!this.smash) return;
    for (const tr of [...this.list]) {
      if (tr.done || tr.beads[0].s > s + 30 || tr.beads[tr.beads.length - 1].s < s - 30) continue;
      for (const b of [...tr.beads]) {
        if (b.end || !meets(v, speed, b.at, 0.6)) continue;
        b.end = 'lost'; this.knocked++;
        tr.beads.splice(tr.beads.indexOf(b), 1);
        if (b.o) this.fling(b.o, b, v, speed);
        b.o = null;
        if (spare) this.restock(tr, spare);
      }
      if (!tr.beads.length) { tr.done = true; this.list.splice(this.list.indexOf(tr), 1); }
    }
  }

  private restock(after: Trail, spare: (s: number) => number | null) {
    const p = this.way.path, me = p.project(this.st.here).s;
    for (let i = this.list.indexOf(after) + 1; i < this.list.length; i++) {
      const tr = this.list[i], first = tr.beads[0], last = tr.beads[tr.beads.length - 1];
      if (tr.done || first.s - me < SEE || tr.beads.length > MOST + 1) continue;
      const into = tr.into as { s: number } | undefined;
      for (const s of [first.s - GAP, last.s + GAP]) {
        if (into && Math.abs(into.s - s) < GAP - 1) continue;
        if (this.way.items.some((q) => Math.abs(q.s - s) < GAP - 1) || this.list.some((o) => o !== tr && o.beads.some((q) => Math.abs(q.s - s) < 30))) continue;
        const side = spare(s);
        if (side === null) continue;
        const q = p.sample(s), at: XZ = [q.at[0] - q.dz * side, q.at[1] + q.dx * side];
        const b: Bead = { s, side, at, y: this.st.set.crowd.height(at), o: null, end: '' };
        if (s < first.s) tr.beads.unshift(b); else tr.beads.push(b);
        return;
      }
    }
  }

  get total() { return this.list.reduce((n, t) => n + t.beads.length, 0); }

  private constructor(st: Stage, way: EnRoute, theme: Theme, smash: boolean) {
    this.st = st; this.way = way; this.theme = theme; this.smash = smash;
    const p = way.path;
    spansFor(p, way.items).forEach((sp, n) => {
      const into = sp.into === undefined ? undefined : way.items[sp.into];
      const beads: Bead[] = [];
      sp.at.forEach((s, i) => {
        const q = p.sample(s), h = st.ctx.geo.nearestRoad(q.at[0], q.at[1], 10, isCarRoad);
        if (!h) return;
        const mid = (h.x - q.at[0]) * -q.dz + (h.z - q.at[1]) * q.dx, half = clamp(h.road.width / 2 - 2.4, 0.8, 5);
        const outer = mid + half, inner = mid + (h.road.oneway ? -half : Math.max(-1.2, half - 5));
        const b = into ? into.side : n % 2 ? inner : outer, a = Math.abs(b - outer) < Math.abs(b - inner) ? inner : outer;
        const m = sp.at.length + (into ? 1 : 0), side = sweep(sp.after ? m - 1 - i : i, m, a, b, n % 2 === 1);
        const at: XZ = [q.at[0] - q.dz * side, q.at[1] + q.dx * side];
        if (st.ctx.services.vehicles.near(at[0], at[1], 3).some((v) => v !== st.car && Math.abs(v.speed) < 1)) return;
        beads.push({ s, side, at, y: st.set.crowd.height(at), o: null, end: '' });
      });
      if (beads.length >= LEAST) this.list.push({ beads, got: 0, done: false, into });
    });
  }

  private tick(dt: number, me: number, off: number): string | undefined {
    const st = this.st;
    this.t += dt;
    let hint: string | undefined;
    for (const tr of this.list) {
      if (tr.done) continue;
      const first = tr.beads[0].s - me;
      if (first > SEE + 20) { if (st.world && this.t < 1) for (const q of this.list) for (const b of q.beads) if (b.o && b.s - me > SEE) b.o.position.set(b.at[0], b.y + (this.smash ? this.theme.size : 0.5), b.at[1]); break; }
      tr.beads.forEach((b, i) => {
        if (b.end) return;
        const ahead = b.s - me;
        if (segDist(b.at, st.prev, st.here) < R) { this.take(tr, b); return; }
        if (ahead < -8) { b.end = 'lost'; this.drop(b); b.o = null; if (off < 25) this.streak = 0; return; }
        if (ahead > SEE) return;
        const o = (b.o ??= st.set.add(this.theme.prop)), k = st.world ? this.theme.size : this.theme.size * clamp((SEE - ahead) / 30, 0.05, 1) * clamp(1 + (ahead - 40) / 160, 1, 1.7);
        if (this.smash) { o.position.set(b.at[0], b.y + k, b.at[1]); o.rotation.set(0, Math.atan2(st.here[0] - b.at[0], st.here[1] - b.at[1]), Math.sin(this.t * 4 + i) * 0.08); }
        else { o.position.set(b.at[0], b.y + 0.5 + Math.sin(this.t * 3 - i * 0.8) * 0.15, b.at[1]); o.rotation.y = this.t * 2.4 + i * 0.6; }
        o.scale.setScalar(k);
      });
      if (tr.beads.every((b) => b.end) && (!tr.into || tr.into.end || me > tr.beads[tr.beads.length - 1].s + GAP + 12)) this.close(tr);
      else if (!hint && off < 30 && first < 70) hint = tr.got ? `Trail ${tr.got}/${tr.beads.length}` : this.smash ? 'Flatten the row!' : 'Follow the trail!';
    }
    this.way.own.note = `Trail ${this.got}/${this.total}${this.streak > 2 ? ` · streak ${this.streak}` : ''}`;
    return hint;
  }

  private stand(b: Bead, i: number) {
    const o = (b.o = this.st.set.add(this.theme.prop)), k = this.theme.size, q = this.way.path.sample(b.s);
    o.scale.setScalar(k);
    o.position.set(b.at[0], b.y + (this.smash ? k : 0.5), b.at[1]);
    o.rotation.y = this.smash ? Math.atan2(-q.dx, -q.dz) : i * 0.6;
  }
  private drop(b: Bead, flat = false) {
    const w = this.st.world;
    if (!b.o) return;
    if (w) w.litter(b.o, b.y, this.smash ? (flat ? 0.05 : this.theme.size) : this.theme.prop === 'acorn' ? -0.3 * this.theme.size : 0, flat); else b.o.removeFromParent();
  }

  private take(tr: Trail, b: Bead) {
    const st = this.st, o = b.o;
    b.end = 'got'; b.o = null; tr.got++; this.got++; this.streak++;
    if (o) { if (this.smash) this.fling(o, b); else toss(st, o, st.car!, 0.3); }
    st.sound(this.smash ? 'impact_wood' : 'collect', 0.5, undefined, 1 + Math.min(this.streak, 10) * 0.06);
    if (this.smash) st.sound('collect', 0.3, undefined, 1 + Math.min(this.streak, 10) * 0.06);
    st.feel(0.12);
  }

  private fling(o: THREE.Object3D, b: Bead, by?: Vehicle, speed = 0) {
    const st = this.st, v = by ?? st.car!, sp = Math.max(8, by ? speed : Math.abs(v.speed)), fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    const out = ((b.at[0] - v.position.x) * -fz + (b.at[1] - v.position.z) * fx >= 0 ? 1 : -1) * (by ? 7 : 4);
    let t = 0, vy = 6;
    st.ctx.services.fx?.burst('confetti', st.s.ground(b.at, 1), { count: 10 });
    if (by) st.sound('impact_wood', 0.5, b.at);
    st.set.movers.add((dt) => {
      t += dt; vy -= 16 * dt;
      o.position.x += (fx * sp * 1.3 - fz * out) * dt; o.position.z += (fz * sp * 1.3 + fx * out) * dt; o.position.y = Math.max(b.y + 0.3, o.position.y + vy * dt);
      o.rotation.x += 7 * dt; o.rotation.z += 5 * dt;
      if (!st.world) o.scale.setScalar(Math.max(0.01, this.theme.size * clamp((1.4 - t) / 0.4, 0, 1)));
      if (t < 1.4) return;
      if (st.world) st.world.litter(o, undefined, 0.05, true); else o.removeFromParent();
      return false;
    });
  }

  private close(tr: Trail) {
    const st = this.st;
    tr.done = true;
    if (tr.got < tr.beads.length - (tr.beads.length >= MOST ? 1 : 0) || tr.into?.end === 'lost') return;
    this.full++;
    st.s.bonus += PRIZE;
    st.s.hud.toast(`${this.theme.name}! +$${PRIZE}`, 1.8);
    st.sound('checkpoint', 0.5, undefined, 1.1);
    st.burst(st.here, 24); st.accent(0.6); st.feel(0.3);
    if (!this.cheered && !st.busy && st.set.people.get(parseLine(this.theme.cheer)[0])?.seat) { this.cheered = true; st.chat([this.theme.cheer]); }
  }

  private aim(g: Goal, me: number, off: number): Goal {
    if (off > 15) return g;
    for (const tr of this.list) {
      if (tr.done) continue;
      const b = tr.beads.find((q) => !q.end);
      if (b) return b.s - me < 90 ? { ...g, lane: b.side } : g;
    }
    return g;
  }

  private draw(fx: Markers, me: number) {
    for (const tr of this.list) {
      if (tr.done) continue;
      if (tr.beads[0].s - me > SEE) break;
      const left = tr.beads.filter((b) => !b.end);
      left.forEach((b, i) => { if (b.s - me < 160) fx.beacon(b.at[0], b.at[1], 1.7, this.smash ? '#ff7a45' : GOLD, this.smash ? 'dash' : this.icon, i === 0 && !tr.into); });
    }
  }

  private clear() { for (const tr of this.list) for (const b of tr.beads) { this.drop(b); b.o = null; } }
}
