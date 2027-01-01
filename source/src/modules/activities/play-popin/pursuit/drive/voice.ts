import type { Vehicle } from '../../../../vehicles/api.ts';
import { GOOD, WARN } from '../../../packs/jobs/panel.ts';
import type { Scene } from '../contract.ts';

export type Trick = 'boost' | 'swerve' | 'feint' | 'brake';

export const TRICK_CALLS: Record<Trick, [string, string]> = {
  boost: ['Panic boost!', 'Stay with them'],
  swerve: ['Sudden turn!', 'Cut them off'],
  feint: ['They’re faking!', 'Don’t bite. Hold your line'],
  brake: ['Brake check!', 'Swerve round them'],
};
export const KNOWN = new Set<string>(Object.keys(TRICK_CALLS));

export const TAUNTS: Record<Trick, string[]> = {
  boost: ['Emergency espresso! For the car!', 'I found the turbo button! It’s the radio!', 'Beep beep! I have a 9 a.m.!'],
  swerve: ['Plot twist! Literally!', 'Scenic route! Don’t follow!', 'Left! Or right! One of those!'],
  feint: ['Look over there! A free pizza!', 'Made you look! …Did I?', 'This is my sneaky blinker!'],
  brake: ['Oops, dropped my fries!', 'Who put the brakes there?!', 'Surprise inspection!'],
};

const speaker = (n: string) => { const s = n.replace(/^the /, ''); return s[0].toUpperCase() + s.slice(1); };

export class Voice {
  sc: Scene; v: Vehicle;
  constructor(sc: Scene, v: Vehicle) { this.sc = sc; this.v = v; }
  private get who() { const s = this.sc.chase?.suspect; return s ? speaker(s.who.name) : ''; }
  announce(t: Trick) {
    const [a, b] = TRICK_CALLS[t];
    this.sc.emit('pursuit:trick', { trick: t, vehicle: this.v });
    this.sc.sh.alarm(a, b, t === 'brake' ? 'handbrake' : 'timer_tick');
    this.v.honk?.();
  }
  taunt(t: Trick, r: number) { const l = TAUNTS[t]; if (this.who) this.sc.sh.chat(this.who, l[Math.floor(r * l.length)], -1); }
  sound(name: string, vol = 0.7) { this.sc.sh.sound(name, vol, this.v.position); }
  smoke(n = 8) {
    const v = this.v;
    this.sc.sh.burst('smoke', { x: v.position.x + Math.sin(v.yaw) * v.size.z * 0.4, y: v.position.y + 0.3, z: v.position.z + Math.cos(v.yaw) * v.size.z * 0.4 }, { count: n, scale: 0.7 });
  }
  judged(t: Trick, good: boolean, text: string, note: string) {
    this.sc.choose(t, good ? 'read' : 'fooled', good);
    this.sc.sh.panel.callout(text, good ? GOOD : WARN, note, true);
    if (good) { this.sc.sh.sound('checkpoint', 0.5); this.sc.sh.touch('checkpoint', 0.4); }
  }
}
