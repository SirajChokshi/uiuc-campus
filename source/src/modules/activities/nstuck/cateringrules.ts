import type { XZ } from '../../../core/data.ts';
import type { Anim, Appearance } from '../../characters/api.ts';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export const PER_OFFICE = 3;
export const SLIDE = 1.8, BRACE_COST = 10, DENT = 0.32;
export const RELIEF = 35;

export type Lurch = 'slide' | 'braced' | 'dropped' | null;

export class Load {
  trays: number;
  readonly least: number;
  shift = 0;
  side = 1;
  slide = 0;
  braced = 0;
  dropped = 0;
  loss = 0;
  private mx = 0; private mz = 0;
  private rest = 2;
  private want = false;

  constructor(trays: number, least: number) { this.trays = trays; this.least = least; }

  get weight() { return this.trays / (PER_OFFICE * 2); }
  get spare() { return this.trays > this.least; }
  get strain() { return this.trays * 1.3; }
  get drag() { return this.trays * 0.07; }
  get canBrace() { return this.slide > 0 || this.shift > 0.4; }

  settle() { this.mx = this.mz = 0; this.rest = Math.max(this.rest, 1); }
  calm() { this.slide = 0; this.shift = 0; this.want = false; }
  brace() { if (this.canBrace) this.want = true; }
  knock(by: number) { if (this.slide <= 0 && this.rest <= 0) this.shift = Math.min(1, this.shift + by * (0.5 + this.weight * 0.6)); }
  hand() { if (!this.spare) return false; this.trays--; this.shift = 0; this.slide = 0; return true; }

  step(dt: number, vx: number, vz: number, rushing: boolean, scale = 1, safe = false): Lurch {
    this.loss = 0; this.rest -= dt;
    vx *= scale; vz *= scale;
    const was = Math.hypot(this.mx, this.mz) || 1, ux = this.mx / was, uz = this.mz / was, dx = this.mx - vx, dz = this.mz - vz;
    const lat = dz * ux - dx * uz, fwd = Math.max(0, dx * ux + dz * uz);
    const k = 1 - Math.exp(-dt / 0.45);
    this.mx += (vx - this.mx) * k; this.mz += (vz - this.mz) * k;
    const want = this.want; this.want = false;

    if (want) {
      const saved = this.slide > 0;
      this.slide = 0; this.shift = 0; this.rest = 1.5;
      if (saved) { this.braced++; return 'braced'; }
      return null;
    }
    if (this.slide > 0) {
      if ((this.slide -= dt) > 0) return null;
      this.slide = 0; this.shift = 0.2; this.rest = 2.5; this.dropped++; this.loss = DENT;
      return 'dropped';
    }
    if (safe || this.rest > 0) { this.shift = Math.max(0, this.shift - dt * 0.5); return null; }
    const heft = 0.6 + this.weight * 0.6;
    const push = Math.min(4, Math.max(0, Math.hypot(lat, fwd * 0.5) - 2.2)) * 0.55 * heft;
    if (Math.abs(lat) > 1.5) this.side = Math.sign(lat);
    const creep = rushing ? 0.38 * heft : 0;
    if (this.shift < 1) this.shift = clamp(this.shift + dt * (push + creep - 0.2));
    if (this.shift < 1) return null;
    this.slide = SLIDE;
    return 'slide';
  }
}

export const porterSpots = (metres: number, first: boolean) => (metres < 70 ? [] : !first || metres < 130 ? [0.35] : [0.25, 0.55]);

export function pacing(limit: number, par: number, real: number, first: boolean) {
  const planned = Math.max(40, (limit - 17) * 4.4), leg = clamp(real || planned, Math.max(40, planned * 0.6), planned * 1.15);
  const perk = clamp(par / (planned / 4.9 + 8), 1, 1.3), k = perk > 1.05 ? perk : 1;
  const clock = Math.min(limit, Math.ceil(leg / (first ? 4.5 : 4.6) + 10));
  return { leg, limit: clock, par: Math.min(clock * 0.85, (leg / (first ? 5.3 : 5.8) + 4) * k), hot: (leg / 5.8 + 3.5) * k, hurry: 0.4 };
}

export const handPrize = (tip: number) => Math.max(3, Math.round(tip * 0.1));
export const hotPrize = (tip: number) => Math.max(6, Math.round(tip * 0.3));

export function crowdSpots(home: XZ, from: XZ, want: number, fits: (p: XZ) => boolean): XZ[] {
  const base = Math.atan2(from[0] - home[0], from[1] - home[1]), out: XZ[] = [];
  for (let i = 0; i < 36 && out.length < want; i++) {
    const k = i % 12, a = base + (k % 2 ? -1 : 1) * (1.1 + (k >> 1) * 0.38), r = 2.8 + Math.floor(i / 12) * 1.5 + (k % 3) * 0.4;
    const q: XZ = [home[0] + Math.sin(a) * r, home[1] + Math.cos(a) * r];
    if (out.every((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) > 1.4) && fits(q)) out.push(q);
  }
  return out;
}

export interface Group { name: string; look: Partial<Appearance>; waits: Anim[]; call: string[]; joy: string[] }

const G = (name: string, look: Partial<Appearance>, waits: Anim[], call: string[], joy: string[]): Group => ({ name, look: { backpack: false, role: name, ...look }, waits, call, joy });

export const GROUPS: Record<string, Group> = {
  'Committee chair': G('committee member', { outfit: 'staff', shirt: '#5b6b8c' }, ['talk', 'check_watch', 'hands_on_hips'], ['Motion to take a tray!', 'I’ll second that tray!'], ['All in favour!', 'Carried unanimously!']),
  'Chess captain': G('chess player', { outfit: 'student', shirt: '#e8e8e8' }, ['look_around', 'idle', 'talk'], ['Your move! Pass it here!', 'A sacrifice? For me?'], ['Checkmate, hunger!', 'Brilliant opening!']),
  'Event organizer': G('volunteer', { outfit: 'casual', shirt: '#2fa36b' }, ['phone', 'talk', 'wave'], ['Volunteer! I can carry!', 'Over here, I’ve got a lanyard!'], ['The event is saved!', 'Best event ever!']),
  'Frazzled intern': G('coworker', { outfit: 'staff', shirt: '#8c3b4a' }, ['check_watch', 'phone', 'hands_on_hips'], ['Quick, before the boss sees!', 'Give me one, hurry!'], ['Lunch meeting!', 'Finally, real food!']),
  'Club founder': G('club member', { outfit: 'student', shirt: '#ff5f05' }, ['cheer_pump', 'wave', 'talk'], ['Is that the free food?', 'I joined for this!'], ['Free food!', 'Best club on campus!']),
  'Lab manager': G('lab mate', { outfit: 'staff', shirt: '#f2f2f2' }, ['phone', 'idle', 'talk'], ['Sample handoff, please!', 'I have sterile hands!'], ['Morale restored!', 'To the break room!']),
};
export const groupOf = (who: string): Group => GROUPS[who] ?? G('helper', { outfit: 'casual' }, ['idle', 'talk'], ['I can take one!', 'Pass me a tray!'], ['Food’s here!', 'Lunch time!']);

export const THANKS = ['Got it!', 'I’ll take it from here!', 'Much obliged!', 'Go on, I’ve got this!'];
export const GROANS = ['Did that fall down some stairs?', 'We’ll eat around the dents.', 'Rough trip, huh?'];
export const SLIDES = ['The stack is sliding!', 'Top tray going over!', 'The trays are shifting!'];
export const SENDS = ['I’ll send a couple of people out to help carry.', 'Some of us are coming out to grab a tray. Look for us!', 'I’ve posted helpers near your route. Swing by!'];
export const HOT = ['Ours is the hot course! Get here fast for a bonus.', 'The meeting starts early. Bring it hot and I’ll tip extra!', 'Everyone’s starving. Hurry and there’s a bonus in it.'];
export const RUNNER = 'I’m sending someone to meet you halfway!';

export const stack: { now?: { rock: number; side: number; count: number; toss(to: () => { x: number; y: number; z: number }): void; drop(x: number, y: number, z: number): void; update(dt: number): void; clear(): void; leave?(): void } } = {};
