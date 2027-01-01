import type * as THREE from 'three/webgpu';
import { smooth } from '../weather.ts';

export const HALOS = 4;
export const HALO_REACH = 140;
const FADE = 2;
const STICK = 0.8;

export interface KeptLamp { x: number; y: number; z: number; range: number; color: THREE.Color; full: number; live: number }
export interface Glow { x: number; y: number; z: number; range: number; r: number; g: number; b: number; away: number }
type V = { x: number; y: number; z: number };

interface Held { s: number; gate: number; waited: boolean; seen: number; want: boolean; kept: boolean }
interface Item { key: number; glow: Glow | null; lamp: KeptLamp | null; x: number; y: number; z: number; away: number; rank: number; st: Held }

const spot = (x: number, y: number, z: number) => ((Math.round(x * 4) + 32768) * 65536 + (Math.round(z * 4) + 32768)) * 1024 + ((Math.round(y * 2) + 512) & 1023);
const rankOf = (away: number, range: number) => away * (1 + 6 / Math.max(range, 4));

export class KeptHalos {
  private state = new Map<number, Held>();
  private spare: Glow[] = [];
  private frame = 0;
  private dt = 0;
  private snap = true;
  private idle = true;

  tick(dt: number, snap: boolean) { this.dt += dt; this.snap ||= snap; }

  top(list: Glow[], lamps: readonly KeptLamp[], eye: V, fwd: V, budget: number) {
    const step = this.snap ? 1 : Math.min(this.dt, 0.1) / FADE, snap = this.snap;
    this.dt = 0; this.snap = false;
    const kept: Item[] = [], now = ++this.frame;
    const stateOf = (key: number, s: number, kept: boolean) => {
      let st = this.state.get(key);
      if (!st || st.kept !== kept) this.state.set(key, (st = { s, gate: this.idle ? 1 : 0, waited: false, seen: now, want: !kept, kept }));
      st.seen = now;
      return st;
    };
    for (const l of lamps) {
      const x = l.x - eye.x, y = l.y - eye.y, z = l.z - eye.z, away = Math.hypot(x, y, z);
      if (away >= HALO_REACH || l.full <= 0 || x * fwd.x + y * fwd.y + z * fwd.z < -l.range * 0.6) continue;
      const glow = list.find((g) => Math.abs(g.x - x) < 0.01 && Math.abs(g.y - y) < 0.01 && Math.abs(g.z - z) < 0.01) ?? null;
      const key = spot(l.x, l.y, l.z), st = stateOf(key, 0, true);
      kept.push({ key, glow, lamp: l, x, y, z, away, rank: rankOf(away, l.range) * (st.want ? STICK : 1), st });
    }
    if (!kept.length && this.idle) { this.state.clear(); return; }
    if (list.length > budget) return;

    const mine = new Set(kept.map((k) => k.glow));
    const others: Item[] = [];
    for (const g of list) {
      if (mine.has(g)) continue;
      const key = spot(g.x + eye.x, g.y + eye.y, g.z + eye.z);
      const st = stateOf(key, this.idle ? 1 : -1, false);
      others.push({ key, glow: g, lamp: null, x: g.x, y: g.y, z: g.z, away: g.away, rank: rankOf(g.away, g.range) * (st.want ? 1 : 1 / STICK), st });
    }

    kept.sort((a, b) => a.rank - b.rank);
    others.sort((a, b) => b.rank - a.rank);
    let used = list.length, given = 0;
    if (!snap) for (const k of kept) if (k.glow && k.st.waited && given < others.length) given++;
    kept.forEach((k, i) => {
      let want = i < HALOS;
      if (want && !k.glow) {
        if (used < budget) used++;
        else if (given < others.length && others[given].rank > k.rank) given++;
        else want = false;
      }
      k.st.want = want;
    });
    others.forEach((o, i) => { o.st.want = i >= given; });

    const move = (v: number, to: number) => (snap ? to : v < to ? Math.min(to, v + step) : Math.max(to, v - step));
    let taken = 0;
    const waiting: Item[] = [];
    for (const q of [...kept, ...others]) {
      const st = q.st;
      if (snap) { st.s = st.want ? 1 : 0; st.gate = 1; if (st.s > 0 || q.glow) taken++; continue; }
      if (q.lamp && !q.glow) st.gate = st.s > 0 ? 1 : 0;
      if (st.s > 0 || (q.lamp && q.glow && st.gate > 0)) {
        st.s = move(st.s, st.want ? 1 : 0);
        if (q.lamp && q.glow) st.gate = move(st.gate, 1);
        if (st.s > 0 || (q.lamp && q.glow)) taken++;
      } else if (st.want || (q.lamp && q.glow)) waiting.push(q);
      else st.s = 0;
    }
    for (const q of waiting) {
      const st = q.st, fresh = st.s < 0;
      st.s = 0;
      if (taken >= budget) { st.waited = true; continue; }
      if (q.lamp && q.glow) st.gate = st.waited ? move(0, 1) : 1;
      if (st.want) st.s = fresh ? 1 : move(0, 1);
      st.waited = false;
      if (st.s > 0 || (q.glow && q.lamp && st.gate > 0)) taken++;
    }

    let n = 0, busy = false;
    const scale = new Map<Glow, number>();
    for (const o of others) if (o.st.s < 1) { scale.set(o.glow!, smooth(0, 1, o.st.s)); busy = true; }
    for (const k of kept) if (k.glow && k.st.gate <= 0) scale.set(k.glow, 0);
    for (const g of list) {
      const f = scale.get(g);
      if (f === 0) continue;
      if (f !== undefined) { g.r *= f; g.g *= f; g.b *= f; }
      list[n++] = g;
    }
    list.length = n;
    let made = 0;
    for (const k of kept) {
      if (k.glow ? k.st.gate <= 0 || (k.st.s <= 0 && k.st.gate >= 1) : k.st.s <= 0) continue;
      const l = k.lamp!, c = l.color, w = smooth(0, 1, k.st.s) * (1 - smooth(HALO_REACH * 0.65, HALO_REACH, k.away));
      const live = k.glow ? l.live * smooth(0, 1, k.st.gate) : 0, I = l.full * (live + (1 - live) * w);
      if (k.glow) { k.glow.r = c.r * I; k.glow.g = c.g * I; k.glow.b = c.b * I; }
      else if (I > 1e-3) list.push(Object.assign((this.spare[made++] ??= {} as Glow), { x: k.x, y: k.y, z: k.z, range: l.range, r: c.r * I, g: c.g * I, b: c.b * I, away: k.away }));
    }
    for (const [key, st] of this.state) if (st.seen !== now) this.state.delete(key);
    this.idle = !busy && !kept.length;
  }
}
