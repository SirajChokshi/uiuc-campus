import { wrapAngle } from '../../../core/geo.ts';
import type { Path } from '../graph.ts';
import type { GaugePanel } from '../packs.ts';
import type { Line } from '../packs/story/cast.ts';
import { clamp, turnsOf } from '../packs/story/rules.ts';
import type { Stage } from '../packs/story/stage.ts';

export const SAFE = 18;
const CRACK = 12, CRACKS = 4, PRIZE = 30;

export interface Motion { speed: number;   side: number;   brake: number; rough: boolean; wild: boolean }
export type Cause = '' | 'fast' | 'turn' | 'brake' | 'rough' | 'wild';

export function strain(m: Motion): [number, Cause] {
  const all: [number, Cause][] = [
    [m.wild ? 0.9 : 0, 'wild'],
    [Math.max(0, m.speed - SAFE - 0.5) * 0.11, 'fast'],
    [m.speed > 8 ? Math.max(0, m.side - 7.5) * 0.16 : 0, 'turn'],
    [m.speed > 8 ? Math.max(0, m.brake - 8) * 0.12 : 0, 'brake'],
    [m.rough && m.speed > 7 ? 0.35 : 0, 'rough'],
  ];
  return all.reduce((a, b) => (b[0] > a[0] ? b : a), [0, '']);
}

export class Balance {
  wobble = 0;
  cause: Cause = '';
  cracks = 0;
  t = 0;
  step(dt: number, m: Motion) {
    const [k, why] = strain(m);
    this.t += dt;
    if (k > 0.02) { this.wobble += Math.min(1, k) * dt; this.cause = why; } else { this.wobble = Math.max(0, this.wobble - 0.18 * dt); if (this.wobble < 0.15) this.cause = ''; }
    if (this.wobble < 1) return false;
    this.wobble = 0.45;
    if (this.cracks >= CRACKS) return false;
    this.cracks++;
    return true;
  }
}

export const glueTime = (p: Path) => Math.ceil(p.length / 13.5 + turnsOf(p).length * 2 + 6);

const HINT: Record<Cause, string> = { '': '', fast: 'Too fast! Ease off', turn: 'Slow down for the turn', brake: 'Brake gently', rough: 'Get back on the road', wild: 'Steady! No stunts' };
const WARN: Partial<Record<Cause, Line>> = {
  fast: 'Arlo: He’s flapping! Sir Acorn is not aerodynamic!',
  turn: 'Arlo: Corners! Take corners like a librarian!',
  brake: 'Arlo: Gentle brakes! His face nearly left without us!',
  rough: 'Arlo: Off the grass! He’s an acorn, he’ll try to take root!',
  wild: 'Arlo: This is a mascot, not a stunt double!',
};

export class Steady {
  readonly b = new Balance();
  readonly limit: number;
  left: number;
  private st: Stage;
  private hurt: (loss: number) => void;
  private panel: GaugePanel;
  private yaw: number;
  private v: number;
  private side = 0;
  private brake = 0;
  private lean = 0;
  private rough = false;
  private poll = 0;
  private warned = new Set<Cause>();
  private told = -9;
  private rattle = 0;
  private set = false;
  private over = false;

  constructor(st: Stage, route: Path, hurt: (loss: number) => void) {
    this.st = st; this.hurt = hurt; this.limit = this.left = glueTime(route);
    const v = st.car!;
    this.yaw = v.yaw; this.v = v.speed;
    this.panel = st.s.gauges ?? (st.s.gauges = { title: 'Fragile cargo', gauges: [{ name: 'Cargo', value: 1 }] });
    this.panel.gauges.push({ name: 'Steady', value: 1 }, { name: 'Wet glue', value: 1 });
    const bumps = /(\d+) mph/.exec(this.panel.line ?? '')?.[1];
    this.panel.line = `Stay under ${Math.round((SAFE * 2.237) / 5) * 5} mph${bumps ? `, ${bumps} on bumps` : ''}`;
    st.s.data.steady = this;
  }

  tick(dt: number, left: number): string | undefined {
    const st = this.st, v = st.car;
    if (!v || this.over || dt <= 0) return;
    const sp = Math.abs(v.speed), h = v.handling, k = Math.min(1, dt * 4);
    const turn = wrapAngle(v.yaw - this.yaw) / dt, side = h ? h.lateral : turn * sp, acc = h ? h.accel : (v.speed - this.v) / dt;
    this.yaw = v.yaw; this.v = v.speed;
    this.side += (side - this.side) * k; this.brake += (Math.max(0, -acc) - this.brake) * k;
    if ((this.poll -= dt) <= 0) { this.poll = 0.25; const g = st.s.sites.onRoadway(st.here) ? '' : st.ctx.services.world?.surfaceAt(st.here[0], st.here[1], v.position.y) ?? ''; this.rough = /grass|dirt|soil|gravel|mulch|sand/.test(g); }
    const m: Motion = left < 30 || this.b.t < 1.5 ? { speed: 0, side: 0, brake: 0, rough: false, wild: false }
      : { speed: sp, side: Math.abs(this.side), brake: this.brake, rough: this.rough, wild: !!h && (h.boosting || h.drift > 0.4 || (h.handbrake && sp > 8) || h.airborne) };
    const health = this.panel.gauges[0].value;
    if (this.b.step(dt, m) && health > 0.3) this.hurt(CRACK);
    const w = this.b.wobble;

    if (w > 0.5 && (this.rattle -= dt) <= 0) { this.rattle = 0.7 - w * 0.4; st.sound('impact_wood', 0.25 + w * 0.3, undefined, 1.3); st.feel(w * 0.3); }
    const line = WARN[this.b.cause];
    if (w > 0.45 && line && !this.warned.has(this.b.cause) && this.b.t - this.told > 6 && !st.busy) { this.warned.add(this.b.cause); this.told = this.b.t; st.chat([line]); }

    const o = v.object.getObjectByName('story-load');
    if (o && w > 0.05) {
      this.lean += (clamp(this.side / 12, -1, 1) - this.lean) * k;
      const a = 0.08 + w * 0.3;
      o.rotation.set(Math.sin(this.b.t * 15) * a * 0.6 - this.brake * 0.02, 0, this.lean * a + Math.cos(this.b.t * 12) * a * 0.6);
    } else if (o && this.lean) { this.lean = 0; o.rotation.set(0, 0, 0); }

    this.left = Math.max(0, this.left - dt);
    if (!this.left && !this.set) { this.set = true; st.sound('timer_tick', 0.7); st.s.hud.toast('The glue has set. Bring him in safely', 3); if (!st.busy) st.chat(['Arlo: The glue’s set. We’ll call the lean “artistic.”']); }
    this.panel.gauges[1].value = 1 - w;
    this.panel.gauges[2].value = this.left / this.limit;
    this.panel.note = this.set ? 'Glue set · no rush now' : `Glue sets in ${Math.ceil(this.left)} s · +$${PRIZE}`;
    return w > 0.35 && this.b.cause ? HINT[this.b.cause] : undefined;
  }

  finish() {
    if (this.over) return;
    this.over = true;
    const st = this.st;
    st.car?.object.getObjectByName('story-load')?.rotation.set(0, 0, 0);
    if (this.set) return;
    const pay = Math.round((PRIZE * clamp((this.panel.gauges[0].value - 0.6) / 0.35, 0, 1)) / 5) * 5;
    if (!pay) { st.s.hud.toast('In time, but too battered for a bonus', 3); return; }
    st.s.bonus += pay;
    st.s.hud.toast(`Beat the glue! +$${pay}`, 3);
  }
}
