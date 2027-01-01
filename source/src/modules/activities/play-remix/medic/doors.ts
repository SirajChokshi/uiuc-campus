import type { XZ } from '../../../../core/data.ts';
import { RearBoarding } from '../../entry-rear/boarding.ts';
import { cabWay } from '../../entry-rear/cabway.ts';
import { along, dashSeconds, length, round, walkPace, type P } from '../../entry-rear/route.ts';
import { dist } from '../../graph.ts';
import { local, type Stop } from '../../packs/jobs/roads.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';

const REACH = 11;
const TOO_FAR = 40;

const LEG = /ankle|skate|conga|cramp|trip|tumble|hammock|ultimate|frisbee|tugofwar|finishline|movein|worm/;
const TIRED = /cram|jogger|dizzy|mascot|sunbather|napper|finals|tailgate|carsick|10k|overheated/;
export const hurtWords = (what: string) => { const w = what.toLowerCase(); return LEG.test(w) ? 'ankle' : TIRED.test(w) ? 'crammed' : w; };

interface Way { path: XZ[]; len: number }

export class Doors {
  readonly way: RearBoarding;
  private sh: Shift<unknown>;
  private busy = false;
  private queue: { f: Figure; go: () => void }[] = [];
  private now: Figure | null = null;
  private lead: { t: number; allowed: number } | null = null;
  private owed = 0;
  private off = false;

  constructor(sh: Shift<unknown>) { this.sh = sh; this.way = new RearBoarding(sh); }
  get rise() { return this.way.rise; }

  charged(dt: number) {
    if (!this.sh.driving) return this.busy && this.sh.ride.doors?.rear ? 0 : dt;
    const l = this.lead;
    if (l) { const free = Math.min(dt, Math.max(0, l.t + dt - l.allowed)); l.t += dt; this.owed += free; return dt - free; }
    return this.way.charged(dt);
  }
  refund() { const t = this.owed + this.way.refund(); this.owed = 0; return t; }

  wait(f: Figure, what: string, stop: Stop, far: number) { this.way.wait(f, hurtWords(what), stop, this.busy ? Infinity : far); }

  private route(p: XZ): Way | null {
    const sh = this.sh, v = sh.ride, rear = v.doors?.rear;
    if (!rear) return null;
    let door: XZ;
    if (rear.usable && rear.way) door = local(sh.here, v.yaw, -(rear.way.z + 1), 0.12);
    else { const d = cabWay(sh.s.ctx, v, (q) => sh.s.sites.blocked(q, 0.3)); if (!d) return null; door = [d.at.x, d.at.z]; }
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    const L = (q: XZ): P => { const x = q[0] - v.position.x, z = q[1] - v.position.z; return [x * c - z * s, x * s + z * c]; };
    const W = (q: P): XZ => [v.position.x + q[0] * c + q[1] * s, v.position.z - q[0] * s + q[1] * c];
    const path = round(L(p), L(door), v.size.x / 2, v.size.z / 2);
    return { path: path.map(W), len: length(path) };
  }

  board(f: Figure, what: string, done: (kept: boolean) => void, balk?: () => void) {
    const sh = this.sh, words = hurtWords(what), from: XZ = [f.p[0], f.p[1]];
    const dash = () => {
      const v = sh.ride, back = -(v.size.z / 2 + 0.6), a = local(sh.here, v.yaw, back, 0.5), b = local(sh.here, v.yaw, back, -0.5), goal = dist(a, f.p) < dist(b, f.p) ? a : b;
      sh.takeIn(f, goal, Math.min(4.6, Math.max(2.6, dist(f.p, goal) / 2.2)), () => done(false));
    };
    const next = () => { if (this.now === f) this.next(); };
    const inside = () => { const kept = this.way.keeps(f); if (!kept) sh.drop(f); next(); done(kept); };
    const quit = balk && (() => { const t = this.owed; this.owed = 0; if (t > 0) sh.addTime(t); next(); balk(); });
    const enter = () => {
      if (this.now !== f) return;
      this.lead = null;
      if (this.way.board(f, words, [f.p[0], f.p[1]], inside, quit)) return;
      next(); dash();
    };
    const go = () => {
      this.busy = true; this.now = f;
      if (this.way.board(f, words, from, inside, quit)) return;
      const r = this.route(f.p);
      if (!r || r.len > TOO_FAR || r.len < REACH) { next(); dash(); return; }
      const at: P = [0, 0], cut = r.len - REACH * 0.6, pts: XZ[] = [];
      let run = 0;
      for (let i = 1; i < r.path.length - 1; i++) { run += dist(r.path[i - 1], r.path[i]); if (run < cut - 0.5) pts.push(r.path[i]); }
      along(r.path, cut, at); pts.push([at[0], at[1]]);
      const speed = Math.min(4, Math.max(walkPace(cut) + 0.5, cut / 4));
      this.lead = { t: 0, allowed: dashSeconds(r.len) * (cut / r.len) };
      let i = 0;
      f.walk(() => { while (i < pts.length - 1 && dist(f.p, pts[i]) < 0.7) i++; return pts[i]; }, speed, enter);
      (f as unknown as { patience: number }).patience = cut / speed + 4;
    };
    if (this.busy) { this.queue.push({ f, go }); f.goal = undefined; f.arrive = undefined; f.play('idle'); f.face(sh.here); } else go();
  }

  private next() { this.busy = false; this.now = null; this.lead = null; if (!this.off) this.queue.shift()?.go(); }
  forget(f: Figure) { this.queue = this.queue.filter((q) => q.f !== f); if (this.now === f) this.next(); }

  retire(): () => boolean { return () => !this.way.stop(); }

  callOff() { this.off = true; this.queue = []; this.lead = null; this.way.callOff(); }
}
