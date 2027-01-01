import type { Any } from './api.ts';
import { tripcalm } from './tripcalm-hooks.ts';
import type { Known } from './weston-known.ts';




export const NEAR = 40, CLOSE = 14;
const AT = 4;
const BRISK = 8;
export const PACE = { still: [1, 80], walk: [2, 100], hurry: [0.4, 30] } as const;
const BATCH = 80_000;
export const MOST = 2_000_000;
const GUESS = 0.0016, PATIENCE = 3000;
const LOOK = 0.25;

export type Pace = keyof typeof PACE;
interface Due { p: Any; chars: number; home?: number; ib?: number; seq?: number; westonLater?: boolean }

export const payable = (q: Any) => !!q && Array.isArray(q.B?.owed) && typeof q.B.send === 'function' && typeof q.paid === 'function' && typeof q.homed === 'number' && !!q.stats;

export function nearest(homes: readonly Any[], x: number, z: number) {
  let best: { home: Any; x: number; z: number; d: number } | null = null;
  for (const home of homes) {
    if (!home || home.here || !(home.model || home.loading)) continue;
    for (const e of home.entrances ?? []) {
      const d = Math.hypot(e.at[0] - x, e.at[1] - z);
      if (!best || d < best.d) best = { home, x: e.at[0], z: e.at[1], d };
    }
  }
  return best;
}

export function paceFor(d: number, x: number, z: number, vx: number, vz: number, still: boolean): Pace | null {
  if (d > NEAR) return null;
  if (still) return d < CLOSE ? 'hurry' : 'still';
  const speed = Math.hypot(vx, vz);
  if (speed > BRISK) return null;
  if (d < AT) return 'hurry';
  if (speed < 0.5) return d < CLOSE ? 'hurry' : 'still';
  if ((vx * x + vz * z) / (speed * d) < 0.5) return null;
  return d < CLOSE ? 'hurry' : 'walk';
}

export function restAfter(pace: Pace, took: number, owed: number, due: number) {
  const [most, least] = PACE[pace];
  let ease: number = most;
  if (owed > 0 && Number.isFinite(due)) ease = Math.max(PACE.hurry[0], Math.min(most, (due * 0.8 - owed) / owed));
  return Math.max(ease < 1 ? PACE.hurry[1] : least, Math.min(took, 500) * ease);
}

export function charge(q: Any, o: Due) {
  q.paid(o); o.p.inbindAhead = o.chars;
  if (o.home) { q.homed += o.chars; q.stats.homeK += o.chars / 1000; } else q.spent += o.chars;
}

export class Pay {
  readonly stats = { paidK: 0, binds: 0, ms: 0, worst: 0, walkedK: 0, owedK: 0 };
  private r: Any;
  private now: () => number;
  private next = 0;
  private spent = 0;
  private rate = GUESS;
  private off = false;
  guessed: Iterable<Any> = [];

  constructor(r: Any, now = () => performance.now()) { this.r = r; this.now = now; }

  owed(q: Any): Due[] {
    const list: Due[] = [], seen = new Set<Due>();
    const add = (o: Due | undefined) => { if (o?.home && !seen.has(o) && !q.peer?.known(o.p)) { seen.add(o); list.push(o); } };
    for (const o of q.B.owed as Due[]) if (o.home === 2) add(o);
    for (const p of this.guessed) { const o = q.owed?.(p); if (o && q.B.owed.includes(o)) add(o); }
    return list.sort((a, b) => +!!a.westonLater - +!!b.westonLater || (a.seq ?? 0) - (b.seq ?? 0));
  }

  tick(q: Any, pace: Pace | null, due = Infinity) {
    if (this.off || !pace) return;
    const B = q.B, t = this.now();
    if (t < this.next || B.off || B.busy || q.peer?.flying) return;
    const list = this.owed(q);
    if (pace === 'hurry') list.unshift(...(B.owed as Due[]).filter((o) => o.ib === 0 && !q.peer?.known(o.p)));
    else if ((B.owed as Due[]).some((o) => o.ib === 0 && !q.peer?.known(o.p) && (q.affords?.(0, o.chars) ?? true))) return;
    let all = 0;
    for (const o of list) all += o.chars;
    this.stats.owedK = Math.round(all / 1000);
    if (!list.length) { this.next = t + LOOK * 1000; return; }
    const batch: Due[] = [];
    let chars = 0;
    for (const o of list) {
      if (batch.length && chars + o.chars > BATCH) break;
      if (this.spent + chars + o.chars > MOST) break;
      batch.push(o); chars += o.chars;
    }
    if (!batch.length) { this.next = t + 2000; return; }
    for (const o of batch) charge(q, o);
    this.spent += chars;
    if (!B.send(batch)) { this.off = true; return; }
    B.busy = true;
    const S = this.stats;
    S.paidK = Math.round(this.spent / 1000); S.binds += batch.length; S.owedK = Math.round((all - chars) / 1000);
    if (Number.isFinite(due)) S.walkedK += Math.round(chars / 1000);
    let over = false, timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      if (over) return;
      over = true; clearTimeout(timer);
      const took = this.now() - t;
      B.busy = false;
      B.stats.ms += took; B.stats.worst = Math.max(B.stats.worst, took);
      q.stats.boundK += chars / 1000; q.stats.ms += took; q.stats.worst = Math.max(q.stats.worst, took);
      S.ms += Math.round(took); S.worst = Math.max(S.worst, Math.round(took));
      if (chars > 20000) this.rate = this.rate * 0.7 + Math.min(GUESS * 2, Math.max(0.00002, (took - 12) / chars)) * 0.3;
      const rest = restAfter(pace, took, (all - chars) * this.rate, due * 1000);
      this.next = this.now() + rest;
      if (typeof q.next === 'number') q.next = Math.max(q.next, this.next + 50);
    };
    timer = setTimeout(done, PATIENCE);
    (timer as Any)?.unref?.();
    this.r.backend.device.queue.onSubmittedWorkDone().then(done, done);
  }
}

export class Approach {
  readonly pay: Pay;
  private ctx: Any;
  private env: Any;
  private homes: () => readonly Any[] | null | undefined;
  private queue: () => Any;
  private look = 0;
  private at: ReturnType<typeof nearest> = null;
  private pace: Pace | null = null;
  private due = Infinity;
  private still = 0;
  private yaw = 0;
  private off = false;
  known: Known | null = null;
  near: ((q: Any, homes: readonly Any[], home: Any, x: number, z: number) => void) | null = null;

  constructor(ctx: Any, env: Any, homes: () => readonly Any[] | null | undefined, queue: () => Any, now?: () => number) {
    this.ctx = ctx; this.env = env; this.homes = homes; this.queue = queue; this.pay = new Pay(ctx.renderer, now);
  }

  tick(dt: number) {
    if (this.off) return;
    try { this.step(dt); } catch (e) { this.off = true; console.warn('[weston] paying for home shaders ahead is off', e); }
  }

  private step(dt: number) {
    const c = this.ctx, P = c.services.player;
    if (this.env.within || !P || P.mode !== 'foot' || P.vehicle || c.state?.paused) { this.pace = null; this.look = 0; this.still = 0; return; }
    const vx = P.velocity?.x ?? 0, vz = P.velocity?.z ?? 0, speed = Math.hypot(vx, vz), yaw = P.cameraYaw ?? 0;
    this.still = speed > 0.5 || Math.abs(yaw - this.yaw) > 0.002 ? 0 : this.still + dt;
    this.yaw = yaw;
    if ((this.look -= dt) <= 0) {
      this.look = LOOK;
      const p = P.position;
      const homes = this.homes() ?? [];
      this.at = nearest(homes, p.x, p.z);
      const a = this.at;
      if (a && tripcalm.leaving?.(a.home, a.d, speed > 0.5 && a.d > AT && (vx * (a.x - p.x) + vz * (a.z - p.z)) / (speed * a.d) >= 0.5)) { this.pace = null; return; }
      if (a && a.d <= NEAR && this.near) { const q = this.queue(); if (payable(q)) this.near(q, homes, a.home, a.x, a.z); }
      this.pace = a ? paceFor(a.d, a.x - p.x, a.z - p.z, vx, vz, this.still > 0.5) : null;
      this.due = a && speed > 0.5 ? a.d / speed : Infinity;
      this.pay.guessed = a && this.known ? this.known.pipes(a.home.entry?.id) : [];
    }
    if (!this.pace) return;
    const q = this.queue();
    if (!payable(q)) return;
    if (this.pace === 'hurry') this.known?.hasten(this.at!.home.model);
    this.pay.tick(q, this.pace, this.due);
  }
}
