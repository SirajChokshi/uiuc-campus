import type { AgilePose } from '../../characters/api.ts';
import { SprintIntent } from '../move-pad/intent.ts';
import type { Player } from '../player.ts';
import type {} from './api.ts';
import { feel } from './feel-part.ts';
import { footing } from './gait.ts';
import type { Host, Maker, Part } from './host.ts';
import { SlideKey } from './keys.ts';
import { landings } from './land.ts';
import { slide } from './slide.ts';
import { follow } from './view.ts';

const PARTS: Maker[] = [slide, landings, footing, follow, feel];

export class Agility {
  private h: Host;
  private parts: Part[];
  readonly pose: AgilePose | null;
  readonly key: SlideKey;
  readonly intent: SprintIntent;
  asked = false;
  private driver: Part | null = null;
  private easing = 0;

  constructor(h: Host) {
    this.h = h;
    this.pose = h.character.agile?.() ?? null;
    this.key = new SlideKey(h.ctx);
    this.intent = new SprintIntent(h);
    this.parts = PARTS.map((m) => m(h, this.pose)).filter((p): p is Part => !!p);
  }
  static of(p: Player) { return new Agility(p as unknown as Host); }

  get driving() { return !!this.driver; }
  get low() { for (const p of this.parts) if (p.low) return true; return false; }
  get quiet() { for (const p of this.parts) if (p.quiet) return true; return false; }

  read() { this.asked = this.intent.read(this.key); }
  frame(dt: number) {
    if (this.easing > 0) { const h = this.h; if (h.vehicle && !h.doors.seq && !h.mount) { this.easing = 0; this.pose?.stop(0); } else this.easing -= dt; }
    for (const p of this.parts) p.frame?.(dt);
  }
  drive(dt: number) {
    this.driver = null;
    for (const p of this.parts) if (p.drive?.(dt)) { this.driver = p; return true; }
    return false;
  }
  after(dt: number) { for (const p of this.parts) p.after?.(dt); }
  face() { return this.driver?.face?.() ?? null; }
  land(speed: number, drop: number) {
    for (const p of this.parts) p.touched?.(speed, drop);
    for (const p of this.parts) if (p.land?.(speed, drop)) return true;
    return false;
  }
  show(dt: number) { for (const p of this.parts) if (p.show?.(dt)) return true; return false; }
  late(dt: number) { for (const p of this.parts) p.late?.(dt); }
  reset(fade = 0) { this.driver = null; this.intent.reset(); this.easing = fade ? fade + 0.5 : 0; for (const p of this.parts) p.reset?.(fade); }
}
