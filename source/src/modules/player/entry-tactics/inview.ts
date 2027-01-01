import type { Feet } from '../brawl/api.ts';
import type { Field, MakePart } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, wrap, yawOf } from '../melee/rules.ts';
import { wanted } from '../move-steady/wanted.ts';

const NEAR = 6;
const PATIENCE = 1.0;
const QUIET = 0.4;
const TURNING = 1.8;
const STALL = 4;

interface Rig { cam?: { idle?: number } }
interface Inner { h?: { aimByView?(): boolean } }
interface Wait { since: number; asked: number; feet: Feet; drift: number; stuck: number; rest: number; x: number; z: number }

const all = new WeakMap<object, InView>();
export function inView(F: Field) { const v = all.get(F.melee); return v?.on ? v : undefined; }

const counts = (f: Foe) => f.up && !f.timid && !f.ended && f.dist < NEAR;

export class InView {
  private F: Field;
  on = false;
  half = 0.9;
  front = 0;
  private now = 0;
  private seen = new Map<Foe, Wait>();
  private loose = new Set<Foe>();
  private next: Foe | null = null;
  private nextAt = 0; private came = 0;
  private last = 0; private held = -1;
  private swung = -9;
  private lean = 0;
  private asked = 0;
  private look: { who: Foe | null; shift: number; urged: boolean } = { who: null, shift: 0, urged: false };
  private looked: Foe | null = null;

  constructor(F: Field) { this.F = F; all.set(F.melee, this); }

  get arc() { return clamp(this.half * 0.85, 0.5, 0.85); }
  private get gate() { return clamp(this.half * 0.8, 0.4, 0.75); }

  private yawTo(f: Foe) { const me = this.F.player.position; return yawOf(f.position.x - me.x, f.position.z - me.z); }
  off(f: Foe) { return wrap(this.yawTo(f) - this.F.player.cameraYaw); }
  sees(f: Foe, k = 1) { return Math.abs(this.off(f)) < this.gate * k; }

  beside(a: Foe, b: Foe) { return this.sees(b) && Math.abs(wrap(this.yawTo(a) - this.yawTo(b))) < this.gate * 1.6; }
  favours(f: Foe) { return this.next === f; }
  get calling() { return !!this.next; }

  private of(f: Foe) {
    let w = this.seen.get(f);
    if (!w) this.seen.set(f, (w = { since: -1, asked: -9, feet: { keep: 2, drift: 0, pace: 1 }, drift: 0, stuck: 0, rest: 0, x: f.position.x, z: f.position.z }));
    return w;
  }
  ended(f: Foe) { this.seen.delete(f); this.loose.delete(f); if (this.next === f) this.next = null; }

  private get free() {
    const F = this.F, P = F.player, idle = (P as Rig).cam?.idle ?? 9, mouse = !!(F.melee as unknown as Inner).h?.aimByView?.() && !F.ctx.input?.usingPad;
    return F.guarding && !P.cameraFocused && !wanted(F.ctx) && idle > (mouse ? 0.6 : 0.3);
  }

  tick(dt: number) {
    const F = this.F, P = F.player;
    let n = 0;
    if (P.firstPerson && F.foes.length > 1) for (const f of F.foes) if (!f.timid && !f.ended && f.dist < NEAR && !f.passive) n++;
    if (n < 2) { if (this.on) { this.on = false; this.next = null; this.seen.clear(); this.loose.clear(); this.held = -1; this.lean = 0; } return; }
    const cam = F.ctx.camera as { fov?: number; aspect?: number } | undefined;
    this.half = cam?.fov ? Math.atan(Math.tan((cam.fov * Math.PI) / 360) * (cam.aspect || 16 / 9)) : 0.9;
    this.now += dt;
    const act = F.melee.action;
    if (act === 'attack') this.swung = this.now;
    const focus = F.focus && counts(F.focus) ? this.yawTo(F.focus) : P.cameraYaw;
    if (!this.on) { this.on = true; this.front = focus; this.last = this.now; }
    const to = this.free ? focus : P.cameraYaw, d = wrap(to - this.front);
    if (Math.abs(d) > 0.5) this.front = wrap(this.front + clamp(d - Math.sign(d) * 0.3, -1.5 * dt, 1.5 * dt));

    let busy = false;
    for (const f of F.foes) {
      if (f.attacking || f.closing) { busy = true; this.last = this.now; this.held = -1; }
      const w = this.seen.get(f);
      if (w && w.since >= 0 && this.now - w.asked > 2) w.since = -1;
    }
    if (this.next) {
      const f = this.next;
      if (!counts(f) || !f.fights || f.state !== 'circle' || f.closing || this.now - this.nextAt > TURNING) this.drop();
      else if (this.sees(f, 0.7)) { this.came ||= this.now; if (this.now - this.came > 0.5) this.drop(); }
    } else if (!busy && this.free && act !== 'attack' && act !== 'dodge' && this.now - this.swung > 0.15) {
      let best: Foe | null = null, longest = 0, shown = false;
      for (const f of F.foes) if (counts(f) && f.fights && f.state === 'circle' && f.wait < 1 && f.dist < 3 && this.sees(f)) shown = true;
      for (const [f, w] of this.seen) {
        if (w.since < 0 || !counts(f) || f.dist > 3.2) continue;
        const t = this.now - w.since;
        if (t > (shown && this.now - this.last < 2 ? PATIENCE : QUIET) && t > longest) { longest = t; best = f; }
      }
      if (best) { this.next = best; this.nextAt = this.now; this.came = 0; }
    }
    if (this.held >= 0 && this.now - this.asked > 2.5) this.held = -1;
    if (this.loose.size && !busy) for (const f of this.loose) if (this.now - this.of(f).asked > 0.5) this.loose.delete(f);
  }
  private drop() { if (this.next) { const w = this.of(this.next); w.since = -1; } this.next = null; }

  turn(f: Foe, counter: boolean): boolean | undefined {
    if (!this.on || f.timid) return undefined;
    const w = this.of(f), stalled = this.held >= 0 && this.now - this.held > (this.free ? STALL * 1.5 : STALL);
    let ok = this.sees(f);
    if (ok && counter) for (const o of this.F.foes) if (o !== f && (o.incoming >= 0 || o.closing) && !this.beside(o, f)) ok = false;
    if (ok && !counter && this.next && this.next !== f) return false;
    if (ok || stalled) { w.since = -1; if (ok) this.loose.delete(f); else { this.loose.add(f); w.asked = this.now; } return undefined; }
    if (counter) return false;
    if (w.since < 0) w.since = this.now;
    w.asked = this.asked = this.now;
    if (this.held < 0) this.held = this.now;
    return false;
  }

  focus(best: Foe | null) {
    const f = this.next;
    if (!this.on || !f || !best || !this.F.guarding) return best;
    const act = this.F.melee.action;
    if (act === 'attack' || act === 'dodge') { if (best !== f) this.drop(); return best; }
    return f;
  }

  unseen(f: Foe, left: number) {
    if (!this.on || f.timid || this.loose.has(f)) return false;
    const off = Math.abs(this.off(f));
    return off > this.half * 0.9 && (off > this.half * 1.5 || left < 1.6);
  }

  feet(f: Foe, g: Feet | null, dt: number): Feet | null {
    if (!this.on || !g || f.closing || f.exposed > 0 || f.timid) return g;
    if (f.arena.owed && f.arena.mark === f) return g;
    const w = this.of(f), p = f.position;
    const off = wrap(this.yawTo(f) - this.front), over = Math.abs(off) - this.arc;
    const moved = Math.hypot(p.x - w.x, p.z - w.z) / (dt || 1);
    w.x = p.x; w.z = p.z; w.rest -= dt;
    let want = 0;
    if (over > 0.05 && w.rest <= 0 && !(f === this.F.focus && this.sees(f))) {
      want = -Math.sign(off) * clamp(over * 4 + 0.6, 0, 2.4);
      w.stuck = Math.abs(w.drift) > 0.8 && moved < 0.3 ? w.stuck + dt : Math.max(0, w.stuck - dt);
      if (w.stuck > 0.6) { w.stuck = 0; w.rest = 2.5; want = 0; }
    } else if (over > -0.15 && g.drift * off > 0 && f !== this.F.focus) {
      const o = w.feet; o.keep = g.keep; o.pace = g.pace; o.ahead = g.ahead; o.drift = w.drift = 0;
      return o;
    }
    if (!want && Math.abs(w.drift) < 0.05) { w.drift = 0; return g; }
    if (!w.drift) w.drift = g.drift;
    w.drift += clamp((want || g.drift) - w.drift, -10 * dt, 10 * dt);
    if (!want && Math.abs(w.drift - g.drift) < 0.2) { w.drift = 0; return g; }
    const o = w.feet, d = f.dist || 1;
    o.keep = g.keep; o.pace = 1; o.drift = w.drift;
    o.ahead = g.ahead !== undefined ? g.ahead * g.pace : clamp((d - g.keep) * 3, -1.6, 2) * g.pace;
    return o;
  }

  gaze(f: Foe, dt: number) {
    const out = this.look;
    out.who = f; out.shift = 0; out.urged = false;
    if (!this.on) { this.lean = 0; return out; }
    const F = this.F, act = F.melee.action;
    let who = f, want = 0;
    if (act !== 'attack' && act !== 'dodge' && f.incoming < 0) {
      let coming: Foe | null = this.next;
      if (!coming) for (const o of F.foes) if (o !== f && (o.closing || o.incoming >= 0) && counts(o)) { coming = o; break; }
      if (coming && coming !== f && !f.closing && (coming === this.next || this.now - this.swung > 0.25 || !this.sees(coming))) who = coming;
    }
    if (who === f && f.up && !f.attacking && act !== 'attack' && act !== 'dodge') {
      const base = this.yawTo(f);
      let lo = 0, hi = 0;
      for (const o of F.foes) {
        if (o === f || !counts(o) || o.dist > 4) continue;
        const a = wrap(this.yawTo(o) - base);
        if (Math.abs(a) > this.half * 1.8) continue;
        lo = Math.min(lo, a); hi = Math.max(hi, a);
      }
      want = clamp((lo + hi) / 2, -this.half * 0.35, this.half * 0.35);
    }
    if (who !== this.looked) { this.lean = 0; this.looked = who; }
    this.lean += (want - this.lean) * Math.min(1, dt * 3);
    out.who = who; out.shift = this.lean; out.urged = who === this.next || who.closing || who.incoming >= 0;
    return out;
  }
}

export const inViewGate: MakePart = (F) => {
  const v = new InView(F);
  return { tick: (dt) => v.tick(dt), ended: (f) => v.ended(f), turn: (f, counter) => v.turn(f, counter) };
};
export const inViewLate: MakePart = (F) => {
  const v = all.get(F.melee);
  return v ? { focus: (best) => v.focus(best), feet: (f, g, dt) => v.feet(f, g, dt) } : {};
};
