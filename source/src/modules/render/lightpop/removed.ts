import { LampHandover } from '../lamp-handover.ts';
import type { Lamp } from '../lamps.ts';

const SAME = 0.75;
const MOST = 2048;

interface Slot { lamp: Lamp | null; fade: number; gone?: boolean }
type Pass = (old: Lamp, heir: Lamp | null) => void;

interface Fading { slot: Slot; lamp: Lamp; score: number }

export class FadingHandover extends LampHandover {
  private slots: readonly Slot[];
  private fading: Fading[] = [];
  private late: Lamp[] = [];
  private instant = true;

  constructor(slots: readonly Slot[]) { super(); this.slots = slots; }

  override came(lamp: Lamp) {
    super.came(lamp);
    if (this.fading.length && lamp.power > 0 && this.late.length < MOST) this.late.push(lamp);
  }

  frame(instant: boolean) { this.instant = instant; }

  override settle(alive: (l: Lamp) => boolean, pass: Pass) {
    if (this.fading.length) {
      this.fading = this.fading.filter((f) => f.slot.lamp === f.lamp && f.slot.gone);
      if (!this.instant) for (const heir of this.late) {
        if (!this.fading.length) break;
        if (heir.slot >= 0 || !alive(heir)) continue;
        const i = this.fading.findIndex(({ lamp: a }) => a.indoors === heir.indoors && Math.abs(a.x - heir.x) <= SAME && Math.abs(a.y - heir.y) <= SAME && Math.abs(a.z - heir.z) <= SAME);
        if (i < 0) continue;
        const f = this.fading[i];
        this.fading.splice(i, 1);
        f.lamp.score = f.score; f.slot.gone = false;
        pass(f.lamp, heir);
      }
    }
    this.late.length = 0;
    super.settle(alive, pass);
  }

  keep(old: Lamp) {
    const slot = this.slots[old.slot];
    if (this.instant || !slot || slot.fade <= 0 || old.power <= 0) return false;
    this.fading.push({ slot, lamp: old, score: old.score });
    slot.gone = true; old.score = Infinity;
    return true;
  }
}
