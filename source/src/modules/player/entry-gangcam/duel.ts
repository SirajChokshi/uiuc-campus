import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Arena } from '../brawl/api.ts';
import { clamp, ramp } from '../camrig/math.ts';
import type { Shot } from '../fray/api.ts';
import type { Fighter, MeleeService } from '../melee/api.ts';
import type { FightFrame, FrameView } from '../melee/frame.ts';
import { chased } from './chased.ts';

type Seen = Pick<Fighter, 'position' | 'state'> & Partial<Pick<Fighter, 'health' | 'maxHealth'>>;
type View = FrameView & Partial<Pick<Arena, 'world' | 'owed'>> & Partial<Pick<MeleeService, 'combo'>>;

const HIDDEN = 0.3, CLEAR = 0.6;
const MOST = 2.4;
const FOLLOW = 1.0;

const floored = (f: Seen) => f.state === 'down' || f.state === 'out';

export class DuelView {
  private last: Seen | null = null;
  private fell = 0;

  aim(s: Shot, m: View) {
    const S = m.world?.services;
    if (m.fromEyes || S?.interiors?.inside || S?.homes?.current || chased(m)) { this.last = null; return; }
    const f = m.target as Seen | null;
    if (f) { this.last = f; this.fell = 0; } else this.fell += s.dt;
    const who = this.last;
    if (!who) return;
    const down = floored(who);
    if (!f && (!down || this.fell > FOLLOW)) return;
    const p: V3 = who.position, dx = p.x - s.me.x, dz = p.z - s.me.z, d = Math.hypot(dx, dz);
    if (d < 0.3 || d > 6) return;
    const off = wrapAngle(yawFromDir(dx, dz) - s.yaw), F = s.who as FightFrame;

    if (!f) {
      s.across = clamp((dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)) * 0.45, -1.1, 1.1);
      s.far = Math.max(s.far, d + 0.6);
    }
    if (s.free <= 0) return;
    if (F.crossing) return;
    const hand = F.hand;

    const weak = who.maxHealth ? 1 - ramp(0.2, 0.5, (who.health ?? 0) / who.maxHealth) : 0;
    const soon = down ? 0.6 : Math.max(m.action === 'attack' ? 0.7 : 0, (m.combo ?? 0) >= 2 ? 1 : 0, m.owed ? 1 : 0, weak * 0.6, who.state === 'windup' ? 0.5 : 0);
    if (soon <= 0) return;
    const stood = -hand * off, sep = Math.min(d, 1.1) * Math.sin(clamp(stood, 0, 1.57));
    const hid = (1 - ramp(HIDDEN, CLEAR, sep)) * ramp(0.3, 0.6, d);
    if (hid <= 0) return;
    const push = hand * MOST * hid * soon * Math.min(1, s.free * 2.5);
    if (push * hand > s.goal * hand) s.goal = push;
  }
}
