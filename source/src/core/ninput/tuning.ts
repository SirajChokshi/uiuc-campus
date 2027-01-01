export interface Tuning {
  deadZone: number;
  stickGainX: number | null;
  stickGainY: number | null;
  stickInvertY: boolean | null;
  stickInvertX: boolean;
  rumble: number;
  toggleSprint: boolean;
  toggleWalk: boolean;
}

export const TUNING: Tuning = { deadZone: 0.15, stickGainX: null, stickGainY: null, stickInvertY: null, stickInvertX: false, rumble: 1, toggleSprint: false, toggleWalk: false };
export const DEAD_ZONE = [0.05, 0.4] as const;

interface Look { sensitivity: number; invertY: boolean; tuning?: Tuning }
export function stickLook(i: Look, gain: number, flip: number) {
  const t = i.tuning;
  if (!t) return { x: gain, y: gain * flip };
  const c = (v: number | null) => (v === null ? gain : Math.min(5, Math.max(0.1, v)));
  return { x: c(t.stickGainX) * (t.stickInvertX ? -1 : 1), y: c(t.stickGainY) * (t.stickInvertY === null ? flip : t.stickInvertY ? -1 : 1) };
}

const REST = 0.35, COAST = 0.8, EARLY = 1;

interface Keys { down(a: string): boolean; fresh(a: string): boolean }

export class Latches {
  private on = { sprint: false, walk: false };
  private seen = { sprint: false, walk: false };
  private idle = 0;
  private moved = false;
  private layout = '';
  private board: 'ground' | 'air' | null = null;
  private ridden = 0;

  ride(air: boolean) { this.board = air ? 'air' : 'ground'; this.ridden = 3; this.on.walk = false; }

  reset() { this.on.sprint = this.on.walk = false; }

  held(t: Tuning, k: Keys, a: string): boolean | undefined {
    if (a !== 'sprint' && a !== 'walk') return undefined;
    if (!(a === 'sprint' ? t.toggleSprint : t.toggleWalk && !this.board)) return undefined;
    if (!this.seen[a] && k.fresh(a) && !(a === 'sprint' && this.board === 'air')) {
      this.seen[a] = true;
      const now = (this.on[a] = !this.on[a]);
      if (now) this.on[a === 'sprint' ? 'walk' : 'sprint'] = false;
      if (a === 'sprint') { this.idle = 0; this.moved = false; }
    }
    return this.on[a];
  }

  step(t: Tuning, k: Keys, dt: number, blocked: boolean, layout: string) {
    const drive = layout === 'drive';
    if (!t.toggleSprint) this.on.sprint = false;
    if (!t.toggleWalk) this.on.walk = false;
    if (layout !== this.layout) { this.layout = layout; this.reset(); }
    if (!blocked && (t.toggleSprint || t.toggleWalk)) {
      this.held(t, k, 'sprint'); this.held(t, k, 'walk');
      if (this.on.sprint) {
        const going = k.down('forward') || (!drive && (k.down('back') || k.down('left') || k.down('right')));
        if (going) { this.moved = true; this.idle = 0; }
        else if ((this.idle += dt) > (!this.moved ? EARLY : drive ? COAST : REST) || (drive && k.down('back'))) this.on.sprint = false;
      }
    }
    if (this.board && --this.ridden <= 0) this.board = null;
  }
  forget() { this.seen.sprint = this.seen.walk = false; }
}
