import { partOr } from '../../peaceful-story/gate.ts';
import { friendlyWay } from '../../peaceful-story/words.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { Trails } from '../../nstory/trail.ts';
import type { GaugePanel } from '../../packs.ts';
import { instruct, noticeFor, unsay } from '../../play-story/instruct.ts';
import { kit } from '../../plan.ts';
import { isCarRoad } from '../../sites.ts';
import { extra, type Line, type Who } from './cast.ts';
import { Stack } from './mayhem.ts';
import { settle, stopsAlong } from './pacing.ts';
import type { Person } from './person.ts';
import type { PropKind } from './props.ts';
import { clamp, hop, segDist } from './rules.ts';
import { toss } from './spill.ts';
import type { Goal, Stage } from './stage.ts';

const GOLD = '#ffc531', CALM = '#4fd8ff', ALERT = '#ff5148', R = 2.5, BEFORE = 45, AFTER = 15;

export type Cue = 'grab' | 'honk' | 'easy' | 'smash';

export interface Wayside {
  title: string;
  label: string;
  cues: Cue[];
  prop?: PropKind;
  icon?: Icon;
  every?: number;
  bonus?: number;
  limit?: number;
  jolt?(st: Stage): void;
  intro?: Partial<Record<Cue, Line>>;
  say?: Line[];
  praise?: Partial<Record<Cue, Line[]>>;
  miss?: Line[];
  cheers?: string[];
  hint?: Partial<Record<Cue, string>>;
  yays?: Partial<Record<Cue, string>>;
  forgive?: boolean;
}

interface Item {
  cue: Cue; s: number; side: number; at: XZ; y: number;
  o?: THREE.Object3D; who?: Person; fan?: Who; stack?: Stack;
  t: number; from?: { x: number; y: number; z: number };
  told: boolean; end: '' | 'got' | 'lost'; k: number;
  rode?: boolean;
}

const CHEERS = ['Go, Gerald!', 'Best car on campus!', 'Honk again sometime!', 'Love the commitment!'];
export const NAMES = ['Priya', 'Marcus', 'Tess', 'Omar', 'Lena', 'Dev', 'Grace', 'Nadia'];

export class EnRoute {
  readonly items: Item[] = [];
  got = 0;
  lost = 0;
  private skipped = 0;
  get scored() { return this.total - this.skipped; }
  readonly own: GaugePanel;
  readonly path: Path;
  private w: Wayside;
  private heard = new Set<Cue>();
  private said: Line[];
  private praise: Partial<Record<Cue, Line[]>>;
  private missed: Line[];
  private honked = -9;
  private st: Stage;

  static ahead(st: Stage, key: object, path: Path, w: Wayside) { st.world?.laid.set(key, new EnRoute(st, path, w, true, true)); }
  static claim(st: Stage, key: object, path: Path, w: Wayside): EnRoute | null {
    const e = st.world?.laid.get(key) as EnRoute | undefined;
    if (!e) return null;
    st.world!.laid.delete(key);
    const same = Math.abs(e.path.length - path.length) < 120 && [0.25, 0.5, 0.75].every((k) => path.project(e.path.sample(e.path.length * k).at).d < 12);
    if (!same) { e.clear(); return null; }
    e.w = friendlyWay(w);
    if (e.trails) st.s.data.trails = e.trails;
    return e;
  }
  trails?: Trails;

  constructor(st: Stage, path: Path, w: Wayside, placed = true, early = false) {
    w = friendlyWay(w);
    this.st = st; this.path = path; this.w = w; this.said = [...(w.say ?? [])]; this.missed = [...(w.miss ?? [])];
    this.praise = Object.fromEntries(Object.entries(w.praise ?? {}).map(([k, l]) => [k, [...l]]));
    this.own = { title: w.title, aside: '', gauges: [{ name: w.label, value: 1 }], ...(w.bonus ? { line: `Each one adds ${w.bonus} s` } : {}) };
    if (placed) {
      const at = !w.every ? stopsAlong(path, path.length > 500 ? 190 : undefined) : stopsAlong(path, Math.min(110, path.length * 0.4), Math.min(90, path.length * 0.3), w.every, 120);
      at.forEach((s, i) => {
        const cue = w.cues[i % w.cues.length];
        const m = cue === 'easy' ? settle(path, s) : s;
        this.add(m < (at[i + 1] ?? Infinity) - 50 ? m : s, cue);
      });
      Trails.lay(st, this, w);
      if (early) st.s.data.trails = undefined;
    }
  }
  get total() { return this.planned || this.items.length; }
  planned = 0;

  add(s: number, cue: Cue, from?: { x: number; y: number; z: number }) {
    cue = partOr<Cue>('cue', cue, 'grab');
    const st = this.st, i = this.items.length, q = this.path.sample(s), p = (o: number): XZ => [q.at[0] - q.dz * o, q.at[1] + q.dx * o];
    const h = st.ctx.geo.nearestRoad(q.at[0], q.at[1], 10, isCarRoad), width = h?.road.width ?? 10;
    const mid = h ? (h.x - q.at[0]) * -q.dz + (h.z - q.at[1]) * q.dx : 0, half = clamp(width / 2 - 3.2, 0.6, 3.4);
    let side = mid, at = q.at;
    if (cue === 'grab' || cue === 'smash') {
      const outer = mid + half, inner = mid + (h?.road.oneway ? -half : Math.max(-0.8, half - 3.2));
      const taken = (o: number) => st.ctx.services.vehicles.near(...p(o), 3.5).some((v) => v !== st.car && Math.abs(v.speed) < 1);
      const want = i % 2 && cue === 'grab' ? inner : outer;
      side = [want, outer, inner].find((o) => !taken(o)) ?? mid;
      at = p(side);
    } else if (cue === 'honk') {
      const kerb = p(mid + width / 2 + 2.5), S = st.s.sites;
      at = S.open(kerb, 8, 0.6);
      if (dist(at, kerb) > 10 || S.fenced(p(mid), at)) { cue = 'grab'; side = mid + half; at = p(side); }
    }
    const it: Item = { cue, s, side, at, y: st.set.crowd.height(at), t: 0, from, told: false, end: '', k: 0 };
    if (cue === 'grab') {
      it.o = st.set.add(this.w.prop ?? 'parcel');
      it.o.scale.setScalar(0.01); it.o.position.set(at[0], it.y, at[1]);
      if (!from && st.world) this.pose(it, 0, s);
      else if (!from) it.o.visible = false;
    } else if (cue === 'smash') it.stack = new Stack(st, at, it.y, Math.atan2(q.dx, q.dz));
    else if (cue === 'honk') { it.fan = extra(NAMES[i % NAMES.length], 4100 + i * 37); this.greet(it); }
    this.items.push(it);
    return it;
  }

  private greet(it: Item) { if (!it.who && this.st.d(it.at) < (this.st.world ? 320 : 220)) it.who = this.st.enter(it.fan!, it.at, 'wave', this.path.sample(it.s).at); }

  next() { return this.items.find((i) => !i.end); }

  tick(dt: number, me: number, off: number): string | undefined {
    const st = this.st, v = st.car!, w = this.w;
    if (st.ctx.input.pressed('horn')) this.honked = st.s.elapsed;
    let hint: string | undefined;
    for (const it of this.items) {
      it.t += dt;
      if (it.end) {
        if (it.who && it.s - me < -70) { st.leave(it.who.who); it.who = undefined; }
        if (st.world) { this.leave(it); continue; }
        if (it.o && it.end === 'lost' && it.k < 1) { it.k += dt / 0.4; it.o.scale.setScalar(Math.max(0.01, 1.7 * (1 - it.k))); if (it.k >= 1) it.o.removeFromParent(); }
        if (it.stack && it.end === 'lost' && it.k < 1) { it.k += dt / 0.6; it.stack.show(1 - it.k); if (it.k >= 1) it.stack.clear(); }
        continue;
      }
      const ahead = it.s - me;
      if (it.o) this.pose(it, dt, ahead);
      it.stack?.show(st.world ? 1 : clamp((230 - ahead) / 30, 0, 1));
      if (it.fan) this.greet(it);
      if (!it.told && ahead < noticeFor(v.speed) && off < 30) {
        it.told = true;
        if (!this.heard.has(it.cue) && ahead > Math.max(15, v.speed * 1.2)) { this.heard.add(it.cue); instruct(st, w.intro?.[it.cue], true, ahead / Math.max(12, v.speed) - 5); }
      }
      let won = false, over = ahead < -10;
      if (it.cue === 'grab') won = (!it.from || it.t > 0.4) && segDist(it.at, st.prev, st.here) < R;
      else if (it.cue === 'smash') won = segDist(it.at, st.prev, st.here) < R + 0.4;
      else if (it.cue === 'honk') { won = ahead < 75 && st.d(it.at) < 85 && st.s.elapsed - this.honked < 0.6; over = ahead < -20; }
      else {
        over = ahead <= -AFTER;
        if (ahead < BEFORE && ahead > -AFTER && off < 15) {
          if (ahead < BEFORE - 20) it.rode = true;
          const fast = v.speed > (w.limit ?? 11) + 0.5;
          if (fast && ahead < BEFORE - 20) { it.k += dt; if (it.k > 0.35) over = true; }
          else it.k = Math.max(0, it.k - dt);
        } else if (over && (off < 25 || it.rode)) won = true;
      }
      if (won) { this.win(it); continue; }
      if (over) { const cut = (!!w.forgive || it.cue === 'easy') && off > 25; if (cut) this.skipped++; this.lose(it, cut); continue; }
      if (hint === undefined && off < 30) {
        if (it.cue === 'grab') hint = ahead < 110 ? w.hint?.grab ?? 'Swerve close to grab it' : '';
        else if (it.cue === 'smash') hint = ahead < 110 ? w.hint?.smash ?? 'Bowl it over!' : '';
        else if (it.cue === 'honk') hint = ahead < 90 ? st.key(`Honk hello to ${it.fan!.name} ${st.ctx.input.usingPad ? '(L3)' : '(H)'}`) : '';
        else hint = ahead < BEFORE + 60 ? `Bumpy stretch: ease off to ${Math.round((w.limit ?? 11) * 2.237)} mph` : '';
      }
    }
    this.own.aside = `${this.got}/${this.scored}`;
    this.own.gauges[0].value = this.total ? 1 - this.lost / this.total : 1;
    return hint || undefined;
  }

  private pose(it: Item, dt: number, ahead: number) {
    const o = it.o!, size = this.w.prop === 'flyer' || this.w.prop === 'cards' ? 2.6 : this.w.prop === 'bag' ? 3 : this.w.prop === 'acorn' ? 3 : 1.7;
    let x = it.at[0], z = it.at[1], y = 0, grow = 1;
    if (it.from) { const b = hop(it.t, it.from.y - it.y, 0.7, 1.8), e = b.k; x = it.from.x + (x - it.from.x) * e; z = it.from.z + (z - it.from.z) * e; y = b.y; if (!this.st.world) grow = clamp(it.t * 5, 0.05, 1); }
    else if (!this.st.world) { o.visible = ahead < 230; grow = clamp((230 - ahead) / 30, 0.05, 1); }
    const float = it.from ? clamp((it.t - 1.4) * 2, 0, 1) : 1;
    o.position.set(x, it.y + y + float * (0.8 + Math.sin(it.t * 3) * 0.15), z);
    o.rotation.y += dt * 2.4;
    o.scale.setScalar(size * grow);
  }

  private win(it: Item) {
    const st = this.st, w = this.w;
    it.end = 'got'; it.k = 0; this.got++; unsay(st, w.intro?.[it.cue]);
    if (it.o) toss(st, it.o, st.car!, 0.35);
    if (it.who) { const c = w.cheers ?? CHEERS; it.who.gesture('cheer', 2.5); it.who.bark(c[(this.items.indexOf(it) + this.got) % c.length]); this.honked = -9; }
    st.sound('collect', 0.6, undefined, 1 + Math.min(this.got, 8) * 0.05);
    if (it.stack) it.stack.smash(); else { st.burst(it.at, it.cue === 'honk' ? 12 : 0); st.feel(0.2); st.accent(0.4); }
    const yay = w.yays?.[it.cue] ? `${w.yays[it.cue]} ` : '';
    if (w.bonus && st.s.time !== undefined) { st.grant(w.bonus); st.s.hud.toast(`${yay}+${w.bonus} s`, 1.6); } else { st.s.bonus += 5; if (yay) st.s.hud.toast(`${yay}+$5`, 1.4); }
    const l = st.busy ? undefined : this.praise[it.cue]?.shift() ?? this.said.shift();
    if (l) st.chat([l]);
  }
  private lose(it: Item, quiet = false) {
    it.end = 'lost'; it.k = 0;
    if (unsay(this.st, this.w.intro?.[it.cue])) this.heard.delete(it.cue);
    if (quiet) return;
    this.lost++;
    this.st.sound('error', 0.25); this.st.feel(0.15);
    if (this.missed.length && !this.st.busy) this.st.chat([this.missed.shift()!]);
    if (it.cue === 'easy') this.w.jolt?.(this.st);
  }

  settle(it: Item, won: boolean) {
    if (it.end) return;
    if (won) { this.win(it); return; }
    this.skipped++; this.lose(it, true); it.k = 1;
  }

  aim(goal: Goal, me: number, off: number): Goal {
    const it = this.next();
    if (!it || off > 15 || it.s - me > 160) return goal;
    if (it.cue === 'grab' || it.cue === 'smash') return { ...goal, lane: it.side };
    if (it.cue === 'honk') return { ...goal, honk: it.s - me < 55 };
    return { ...goal, cap: (this.w.limit ?? 11) - 1.5 };
  }

  draw(fx: Markers, me: number) {
    let n = 0;
    for (const it of this.items) {
      if (it.end || n >= 2) continue;
      const ahead = it.s - me;
      if (ahead > 220) break;
      n++;
      if (it.cue === 'grab') { if (ahead < 200) fx.beacon(it.at[0], it.at[1], R, GOLD, this.w.icon ?? 'collectibles', n === 1); }
      else if (it.cue === 'smash') { if (ahead < 200) fx.beacon(it.at[0], it.at[1], R + 0.4, '#ff7a45', 'dash', n === 1); }
      else if (it.cue === 'honk') fx.beacon(it.at[0], it.at[1], 1.8, GOLD, 'intro', n === 1);
      else for (const d of [20 - BEFORE, AFTER]) {
        const q = this.path.sample(it.s + d), e = this.path.sample(it.s + d + 5);
        if (it.s + d > me - 5) fx.gate(q.at[0], q.at[1], kit.yawTo(q.at, e.at), 10, this.st.car && this.st.car.speed > (this.w.limit ?? 11) + 0.5 ? ALERT : CALM, n === 1 && d < 0 ? 'next' : 'after', 0);
      }
    }
  }

  private leave(it: Item) {
    const w = this.st.world;
    if (!w || it.k >= 1 || it.end === 'got') return;
    it.k = 1;
    if (it.o) w.litter(it.o, it.y, this.w.prop === 'acorn' ? -0.9 : 0);
    it.stack?.leave();
  }

  clear() {
    for (const l of Object.values(this.w.intro ?? {})) unsay(this.st, l);
    for (const it of this.items) {
      if (it.o && it.end !== 'got') { if (this.st.world) this.leave(it); else it.o.removeFromParent(); }
      it.stack?.clear();
      if (it.who) this.st.leave(it.who.who);
    }
  }
}
