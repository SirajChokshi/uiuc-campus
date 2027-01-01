import type { Vehicle } from '../api.ts';
import { clamp, type Bout } from './core.ts';
import type { Exit, Flank, Near, Scan } from './hold-scan.ts';

export interface Verdict {
  kind: 'pin' | 'box';
  by: Vehicle;
  rate: number;
  rolling: boolean;
}

export interface Watch { v: Vehicle; pressed: number; struck: number; came: number }

export function pedal(v: Vehicle): number {
  if (v.kinematic) return NaN;
  const k = (v as Vehicle & { ctl?: { throttle: number; handbrake?: boolean } }).ctl;
  if (k) return k.handbrake ? 0 : k.throttle;
  return v.throttle ?? NaN;
}

export function watch(list: Watch[], v: Vehicle) {
  let w = list.find((q) => q.v === v);
  if (!w) { if (list.length > 12) list.shift(); list.push((w = { v, pressed: -9, struck: -9, came: -9 })); }
  return w;
}

export function pressure(b: Bout, n: Near, w: Watch) {
  const face = n.fx * n.nx + n.fz * n.nz, gas = pedal(n.v);
  const dx = b.me.x - n.x, dz = b.me.z - n.z, l = Math.hypot(dx, dz) || 1, mid = (n.fx * dx + n.fz * dz) / l;
  const square = (s: number) => clamp((Math.max(face * s, mid * s * 0.9) - 0.3) / 0.35);
  const closing = (n.vx - b.me.vx) * n.nx + (n.vz - b.me.vz) * n.nz;
  if (closing > 1.5 && n.gap < 1.5) w.came = b.t;
  let p = 0;
  if (gas === gas && Math.abs(gas) > 0.25) p = clamp(Math.abs(gas) * 1.4) * square(Math.sign(gas));
  if (n.v.driver !== 'player' && !p && !(gas < -0.25)) {
    const mine = pedal(b.target), back = mine === mine ? -(b.me.fx * n.nx + b.me.fz * n.nz) * mine : 0;
    if (Math.abs(face) > 0.6 || back > 0.3 || b.t - w.came < 3) p = Math.max(square(1), gas !== gas ? square(-1) * 0.8 : 0);
  }
  if (p > 0.3 && n.gap < 0.45) w.pressed = b.t;
  return p;
}

const solid = (e: Exit | Flank) => e.stuff === 'wall' || e.stuff === 'parked' || e.stuff === 'block';
const foe = (e: Exit | Flank) => (e.by?.stuff === 'foe' ? e.by : null);
const shut = (e: Exit | Flank, d: number) => e.stuff !== null && e.room < d;

export interface Mood { held: 'pin' | 'box' | null; player: boolean; rolling: boolean }

export function judge(b: Bout, S: Scan, seen: Watch[], m: Mood): Verdict | null {
  const t = b.me;
  if (!S.foes.length || (t.v.handling?.airborne && t.speed > 2)) return null;
  if (t.speed < (m.held && !m.rolling ? 5 : 3.5)) return pin(b, S, seen, m) ?? box(b, S, m) ?? (m.rolling ? roll(b, S, m) : null);
  return t.speed < (m.rolling ? 18 : 16) ? roll(b, S, m) : null;
}

function pin(b: Bout, S: Scan, seen: Watch[], m: Mood): Verdict | null {
  const t = b.me, on = m.held === 'pin', slack = on ? 0.5 : 0, tight = m.player ? 0.7 : 1;
  for (const n of S.foes) {
    const w = watch(seen, n.v), p = pressure(b, n, w);
    if (n.gap > (on ? 0.7 : 0.4)) continue;
    const since = b.t - Math.max(w.pressed, w.struck);
    if (p <= 0.3 && (since > (on ? 0.4 : 0.35) || (n.v.driver === 'player' && (pedal(n.v) || 0) * (n.fx * n.nx + n.fz * n.nz) < -0.3))) continue;
    const push = n.nx * t.fx + n.nz * t.fz, out = (rate: number): Verdict => ({ kind: 'pin', by: n.v, rate, rolling: false });
    const near = 1.1 * tight + slack;
    const away = push > 0 ? 1 : -1;
    if (Math.abs(push) > 0.55) {
      const i = away > 0 ? 0 : 3, e = S.exits[i];
      if (e.by && e.by !== n && e.stuff === 'foe') continue;
      if (shut(e, near) && e.by !== n && S.most(away) < near + 1.2) {
        if (e.stuff === 'traffic') { if (!m.player && e.room < 0.6 + slack && Math.abs(pedal(n.v) || 0) > 0.5 && (p > 0.6 || on)) return out(0.75); continue; }
        return out(1);
      }
    }
    if (Math.abs(push) < 0.6) {
      const side = n.r < 0 ? 1 : -1, F = S.flanks[side > 0 ? 1 : 0];
      const span = Math.min(t.hl, n.f + n.ef) - Math.max(-t.hl, n.f - n.ef), centre = (Math.min(t.hl, n.f + n.ef) + Math.max(-t.hl, n.f - n.ef)) / 2;
      if (shut(F, 0.9 * tight + slack) && F.broad && F.stuff !== 'foe' && F.stuff !== 'traffic' && span > 1.2 && Math.abs(centre) < t.hl * (on ? 0.8 : 0.65)) return out(1);
    }
    if (n.f > t.hl * 0.4 && S.fore.by === n && S.most(1) < near + 1) {
      const back = S.aft;
      if (shut(back, 2 * tight + slack) && solid(back) && S.most(-1) < 2.6 * tight + slack) return out(1);
      const F = S.flanks[n.r < 0 ? 1 : 0];
      if (Math.abs(n.r) > t.hw * 0.5 && shut(F, 1 * tight + slack) && solid(F) && S.most(-1) < 3.5 + slack) return out(0.9);
    }
    if (Math.abs(push) > 0.3 && Math.abs(push) < 0.85) {
      const o = S.beyond(n.nx, n.nz, near, n);
      if (o.room < near && (!o.by || (o.by.stuff !== 'foe' && o.by.stuff !== 'traffic')) && Math.min(S.most(1), S.most(-1)) < 2 + slack) return out(0.9);
    }
  }
  return null;
}

function end(S: Scan, dir: number, d: number, loose = false): Near | null {
  const i = dir > 0 ? 0 : 3, e = S.exits[i];
  if (shut(e, d) && foe(e)) return e.by;
  if (loose) for (let k = i + 1; k < i + 3; k++) { const q = S.exits[k]; if (shut(q, d * 0.6) && foe(q) && Math.abs(q.by!.r) < q.by!.er + 0.9) return q.by; }
  return null;
}

function roadblock(b: Bout, S: Scan, d: number) {
  const e = S.fore, n = e.by, t = b.me;
  if (!n || e.room > d || n.speed > 2 || S.most(1) > d + 1) return null;
  if (n.stuff === 'block') return n;
  if (n.stuff !== 'foe') return null;
  const across = Math.abs(n.fx * t.fx + n.fz * t.fz) < 0.8;
  let mates = 0, lo = n.r - n.er, hi = n.r + n.er;
  for (const o of S.near) {
    if (o === n || o.speed > 2 || (o.stuff !== 'foe' && o.stuff !== 'block') || Math.abs(o.f - n.f) > 6) continue;
    if (o.r - o.er > hi + 2.2 || o.r + o.er < lo - 2.2) continue;
    mates++; lo = Math.min(lo, o.r - o.er); hi = Math.max(hi, o.r + o.er);
  }
  return mates && across && hi - lo > 4 ? n : null;
}

function box(b: Bout, S: Scan, m: Mood): Verdict | null {
  const t = b.me, on = m.held === 'box', slack = on ? 0.8 : 0, k = m.player ? 0.85 : 1;
  const d = 3 * k + slack, side = 1.8 * k + slack * 0.6;
  const out = (by: Near, rate = 1): Verdict => ({ kind: 'box', by: by.v, rate, rolling: false });
  const F = S.fore, B = S.aft, [L, R] = S.flanks;
  const front = end(S, 1, d, on && !m.player), rear = end(S, -1, d, on && !m.player);
  if (front && rear && front !== rear) return out(front);
  const wing = (x: Flank) => (shut(x, side) ? foe(x) : null);
  const wl = wing(L), wr = wing(R);
  const firmSide = (x: Flank) => shut(x, side) && x.stuff !== 'traffic';
  const firmEnd = (e: Exit, dir: number, far: number) => shut(e, far) && e.stuff !== 'traffic' && S.most(dir) < far + 1;

  const block = roadblock(b, S, d + 2.5 * k);
  if (block && (!m.player || S.most(-1) < 5 + slack)) {
    const chaser = S.foes.find((n) => n !== block && n.f < t.hl * 0.5 && n.gap < 6 * k + slack);
    if (chaser) return out(chaser);
    if (block.stuff === 'foe' && (firmEnd(B, -1, d + 1) || (firmSide(L) && firmSide(R) && solid(L) && solid(R)))) return out(block);
  }

  for (const [cap, other, dir] of [[front, B, -1], [rear, F, 1]] as const) {
    if (!cap) continue;
    for (const [w, far] of [[wl, R], [wr, L]] as const) {
      if (!w || w === cap) continue;
      if (firmEnd(other, dir, d + 1) || firmSide(far)) return out(cap);
      if (!m.player && dir < 0 && S.most(-1) < 5 + slack) return out(cap, 0.8);
    }
    const tight = 2.6 * k + slack;
    if (cap.gap < tight && solid(other) && firmEnd(other, dir, tight + 0.6) && S.most(-dir) < tight + 0.8 && firmSide(L) && firmSide(R) && (on || cap.speed < 3)) return out(cap, 0.9);
  }
  if (wl && wr && firmEnd(F, 1, d)) return out(wl);
  const w = wl ?? wr;
  if (w && !front && !rear && solid(F) && solid(B) && firmEnd(F, 1, 2.5 * k + slack) && firmEnd(B, -1, 2.5 * k + slack)) return out(w, 0.9);
  return null;
}

function roll(b: Bout, S: Scan, m: Mood): Verdict | null {
  const t = b.me, on = m.rolling, slack = on ? 1.2 : 0, k = m.player ? 0.75 : 1;
  const pace = t.vx * t.fx + t.vz * t.fz;
  if (pace < (on ? 1.5 : 3)) return null;
  const keeps = (n: Near) => n.fx * t.fx + n.fz * t.fz > 0.8 && Math.abs(n.vx * t.fx + n.vz * t.fz - pace) < 4 + slack * 2;
  const lead = S.fore.by;
  if (!lead || lead.stuff !== 'foe' || S.fore.room > 4.5 * k + slack || !keeps(lead) || Math.abs(lead.r) > t.hw * 1.3 + slack * 0.4) return null;
  if (!on && (lead.vx - t.vx) * t.fx + (lead.vz - t.vz) * t.fz > 2) return null;
  const out = (by: Near, rate: number): Verdict => ({ kind: 'box', by: by.v, rate: m.player ? rate * 0.7 : rate, rolling: true });
  for (const n of S.foes) {
    if (n === lead || !keeps(n)) continue;
    const abreast = Math.abs(n.f) < t.hl * 1.4 + slack && Math.abs(n.r) - t.hw - n.er < 2.2 * k + slack && Math.abs(n.r) > t.hw;
    const tail = n.f < 0 && -n.f - t.hl - n.ef < 5 * k + slack && Math.abs(n.r) < t.hw * 1.6;
    if (abreast || tail) return out(lead, 0.7);
  }
  if (!m.player) for (const F of S.flanks) if (F.stuff === 'wall' && F.room < 2.2 + slack * 0.5 && S.fore.room < 3 + slack) return out(lead, 0.55);
  return null;
}
