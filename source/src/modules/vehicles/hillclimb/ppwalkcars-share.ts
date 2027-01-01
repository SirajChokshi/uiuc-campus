import type { Assets } from '../../../core/assets.ts';
import { texelsHeld, tiersOf } from '../../../core/hifi.ts';
import type { Model } from '../model.ts';

type Stream = NonNullable<Model['stream']>;
interface P3 { x: number; y: number; z: number }
export interface Mover { position: P3; yaw: number; speed: number; spec: { two?: unknown; l: number }; model: Model }
export interface Eye { position: P3; matrixWorld?: { elements: ArrayLike<number> } }
type Library = Pick<Assets, 'entries'> & Partial<Pick<Assets, 'capOf'>>;

const BEHIND = 0.4;
const CONE = 0.5;
const HOLD = 0.7, SHOWN = 0.6;
const SOON = 1.2;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function passTime(rx: number, rz: number, vx: number, vz: number, span: number) {
  const vv = vx * vx + vz * vz;
  return vv < 1e-6 ? 0 : Math.min(span, Math.max(0, -(rx * vx + rz * vz) / vv));
}

export function expectedMB(assets: Library, m: Model, maxTex: number) {
  const e = assets.entries.get(m.key);
  if (!e?.lods?.length) return 0;
  const all = [...new Set(e.lods.filter((l) => l.path).map((l) => l.level))].sort((a, b) => a - b);
  const two = !!m.spec?.two, most = maxTex <= 512 ? 60000 : maxTex > 1024 ? 300000 : 200000;
  const best = tiersOf(e, most * (two ? 0.3 : 1), two ? 10000 : 15000, all)[0] ?? 0;
  const l = e.lods.filter((q) => q.path && q.level <= best).pop();
  if (!l?.texels) return 0;
  const cap = Math.min(maxTex || Infinity, assets.capOf?.(e, l.path!) || maxTex);
  return Math.max(1, (texelsHeld(l, cap) * 4 * 1.33) / 1e6);
}

export interface Shelf {
  budget: number;
  slots: number;
  guess: number;
  fetch(m: Model): void;
  free(m: Model): void;
}
interface Claim { m: Model; rank: number; mb: number }

export class WalkShare {
  latency = 1;
  private on = false;
  private reach: number;
  private eye: Eye;
  private expect: (m: Model) => number;
  private displayed: (m: Model) => boolean;
  private clock: () => number;
  private x = 0; private z = 0; private at = NaN; private vx = 0; private vz = 0;
  private ranks = new Map<Stream, number>();
  private shown = new Set<Stream>();
  private sizes = new Map<string, number>();
  private started = new Map<Stream, number>();

  constructor(reach: number, expect: (m: Model) => number, eye: Eye, displayed: (m: Model) => boolean = () => false, clock = () => performance.now() / 1000) {
    this.reach = reach; this.expect = expect; this.eye = eye; this.displayed = displayed; this.clock = clock;
  }

  static of(assets: Library, q: { lod: readonly number[]; maxTex: number }, eye: Eye, displayed: (m: Model) => boolean) {
    return new WalkShare(q.lod[0], (m) => expectedMB(assets, m, q.maxTex), eye, displayed);
  }

  get active() { return this.on; }

  follow(aboard: boolean, cars: readonly Mover[], now: number) {
    if (aboard) {
      if (this.on) { this.on = false; this.at = NaN; this.ranks.clear(); this.shown.clear(); this.started.clear(); }
      return;
    }
    this.on = true;
    this.look(cars, now);
  }

  private took(seconds: number) { if (seconds > 0 && seconds < 30) this.latency += (seconds - this.latency) * 0.3; }

  private size(m: Model, guess: number) {
    if (m.stream!.mb) return m.stream!.mb;
    let s = this.sizes.get(m.key);
    if (s === undefined) this.sizes.set(m.key, (s = this.expect(m)));
    return s || guess;
  }

  private look(cars: readonly Mover[], now: number) {
    const eye = this.eye.position, dt = now - this.at;
    if (dt > 0 && dt < 2) {
      const vx = (eye.x - this.x) / dt, vz = (eye.z - this.z) / dt;
      if (vx * vx + vz * vz > 80 * 80) this.vx = this.vz = 0;
      else { const k = 1 - Math.exp(-dt * 3); this.vx += (vx - this.vx) * k; this.vz += (vz - this.vz) * k; }
    } else if (dt !== 0) this.vx = this.vz = 0;
    if (dt !== 0) { this.x = eye.x; this.z = eye.z; this.at = now; }
    this.ranks.clear(); this.shown.clear();
    const e = this.eye.matrixWorld?.elements;
    let fx = e ? -e[8] : 0, fz = e ? -e[10] : 0;
    const fl = Math.hypot(fx, fz), facing = fl > 0.2;
    if (facing) { fx /= fl; fz /= fl; }
    const lead = Math.min(6, 1.5 * Math.max(1, this.latency * 1.5));
    for (const v of cars) {
      const m = v.model, st = m.stream;
      if (!st) continue;
      const p = v.position, rx = p.x - eye.x, ry = p.y - eye.y, rz = p.z - eye.z, d = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (!(d < 300)) continue;
      const s = v.spec, fine = this.reach * (s.two ? 0.45 : s.l > 7 ? 1.5 : 1) * m.detail * (m.dense?.near ?? 1);
      const sp = v.speed || 0, vx = (sp ? -Math.sin(v.yaw) * sp : 0) - this.vx, vz = (sp ? -Math.cos(v.yaw) * sp : 0) - this.vz;
      const t = passTime(rx, rz, vx, vz, lead) || lead / 2;
      let r = Math.hypot(rx + vx * t, ry, rz + vz * t) / fine;
      if (facing) {
        const c = (rx * fx + rz * fz) / Math.max(1, Math.hypot(rx, rz));
        if (d < fine && c > CONE - 0.1) this.shown.add(st);
        r += BEHIND * clamp01((CONE - c) / 0.6) * clamp01((d / fine - 0.3) / 0.3);
      }
      if (r < (this.ranks.get(st) ?? Infinity)) this.ranks.set(st, r);
    }
  }

  private rank(m: Model, now: number) {
    const st = m.stream!, idle = now - st.seen, wanted = idle <= 1, plain = st.need / (this.reach * 0.65);
    let r = this.ranks.get(st);
    if (r === undefined) r = wanted ? plain : 10;
    else if (wanted && this.displayed(m)) r = Math.min(r, plain);
    return wanted ? r : Math.max(r, 1.2) + Math.min(5, idle / 20);
  }

  admit(all: readonly Model[], now: number, S: Shelf) {
    for (const [st, from] of this.started) {
      if (st.state === 'loading') continue;
      if (st.state === 'ready') this.took(this.clock() - from);
      this.started.delete(st);
    }
    const held: Claim[] = [], ask: Claim[] = [];
    let total = 0;
    for (const m of all) {
      const st = m.stream!;
      if (st.state === 'loading') total += this.size(m, S.guess);
      else if (st.state === 'ready') {
        const r = this.rank(m, now);
        held.push({ m, rank: r > 0 ? r * HOLD * (this.shown.has(st) ? SHOWN : 1) : r, mb: st.mb });
        total += st.mb;
      } else if (now - st.seen <= 1) ask.push({ m, rank: this.rank(m, now), mb: this.size(m, S.guess) });
    }
    held.sort((a, b) => b.rank - a.rank);
    ask.sort((a, b) => a.rank - b.rank);
    const drop = (h: Claim) => { S.free(h.m); total -= h.mb; };
    while (total > S.budget && held.length) drop(held.shift()!);
    let slots = S.slots;
    for (const a of ask) {
      if (slots <= 0) break;
      let room = S.budget - total, n = 0;
      if (room < a.mb && a.rank > SOON) continue;
      while (room < a.mb && n < held.length && held[n].rank > a.rank) room += held[n++].mb;
      if (room < a.mb) continue;
      held.splice(0, n).forEach(drop);
      this.started.set(a.m.stream!, this.clock());
      S.fetch(a.m); total += a.mb; slots--;
    }
  }
}
