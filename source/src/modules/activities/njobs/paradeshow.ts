import { personLook, roleAmong } from '../persona.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { roleGender, type Appearance } from '../../characters/api.ts';
import type { Path } from '../graph.ts';
import { GOOD, WARN } from '../packs/jobs/panel.ts';
import { local } from '../packs/jobs/roads.ts';
import type { ParadeLevel, Spirit } from '../packs/jobs/rules.ts';
import type { Figure, Shift } from '../packs/jobs/shift.ts';
import { kit } from '../plan.ts';
import { asksFor, CHANT, fanRole, fansOf, swingNeed, type Ask } from './paradefans.ts';
import { finaleDue } from '../play-world/gigs/finale.ts';

interface Crowd { s: number; at: XZ; yaw: number; width: number; halt: boolean; spots: XZ[]; fansOf?: { name: string; short: string }; done?: 'cheered' | 'missed'; fans?: Figure[] }
interface Host extends Shift<{ l: ParadeLevel; path: Path; crowds: Crowd[] }> { pos: number; off: number; spirit: Spirit; pause: number; }
interface Bit { ask: Ask; side: number; n: number; told: boolean; met: boolean; over: boolean }

const WHO = 'Marshal Juniper', GOLD = '#ffc23c';
const TELL: Record<Exclude<Ask, 'cheer'>, (who: string, key: string, side: string) => string> = {
  chant: (w, k) => `A chant for ${w}! Hit ${k} three times.`,
  swing: (w, _k, s) => `Swing ${s} for ${w} as you pass!`,
  honk: (w) => `Give ${w} a good honk!`,
};
const WON: Record<Exclude<Ask, 'cheer'>, string> = { chant: 'Chant complete!', swing: 'Front-row pass!', honk: 'Honk heard!' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export class Show {
  private sh: Host; private bits = new Map<Crowd, Bit>();
  private finale: Figure[] | null = null; private hailed = false;
  met = 0; asked = 0;

  constructor(sh: object) {
    this.sh = sh as Host;
    const asks = asksFor(this.sh.L.crowds.map((c) => ({ short: c.fansOf?.short, halt: c.halt })));
    this.sh.L.crowds.forEach((c, i) => {
      const right = c.spots.filter((p) => this.across(c, p) > 0).length;
      this.bits.set(c, { ask: asks[i], side: right * 2 >= c.spots.length ? 1 : -1, n: 0, told: false, met: false, over: false });
    });
  }
  private across(c: { at: XZ; yaw: number }, p: XZ) { return (p[0] - c.at[0]) * Math.cos(c.yaw) - (p[1] - c.at[1]) * Math.sin(c.yaw); }
  askOf(c: object) { return this.bits.get(c as Crowd)?.ask; }

  look(c: Crowd, usual: Appearance): Appearance {
    const C = this.sh.s.ctx.services.characters, own = personLook(usual, { role: usual.role ?? 'fan' }, C);
    if (!c.fansOf) return own;
    const k = fansOf(c.fansOf.short), i = c.fans?.length ?? 0;
    return personLook({ seed: usual.seed, outfit: k.outfit, backpack: false, ...(k.occupation && i % 2 ? { occupation: k.occupation } : { shirt: k.shirt }) }, { gender: own.gender, role: roleAmong(roleGender(own.role) ? own.role : null, roleGender(c.fansOf.name) ? c.fansOf.name : null) ?? fanRole(c.fansOf.short) }, C);
  }
  dress(c: Crowd) {
    const k = fansOf(c.fansOf?.short);
    c.fans?.forEach((f, i) => f.play(k.idle[i % k.idle.length], 'wave'));
  }

  private get current() { return this.sh.L.crowds.find((c) => { const b = this.bits.get(c)!; return !b.over && c.done !== 'missed' && b.ask !== 'cheer'; }); }

  get chanting() { const c = this.current, b = c && this.bits.get(c); return !!c && c.done === 'cheered' && b!.ask === 'chant' && !b!.met; }

  press(horn = false): boolean {
    const c = this.current, b = c && this.bits.get(c);
    if (!c || !b) return false;
    if (horn && b.ask === 'honk' && Math.abs(c.s - this.sh.pos) <= this.sh.L.l.window + 6 && !b.met) { this.win(c, b); return false; }
    if (!this.chanting) return false;
    this.beat(c, b);
    return true;
  }
  private beat(c: Crowd, b: Bit) {
    const sh = this.sh;
    b.n++;
    sh.sound('cheer', 0.5, undefined, 0.9 + b.n * 0.12);
    if (b.n >= CHANT) this.win(c, b);
    else { sh.panel.callout(['Hey!', 'Hey hey!'][b.n - 1], GOLD, `${b.n}/${CHANT} · keep chanting`); sh.feel(0.25, 120); }
  }

  cheered(c: Crowd) {
    const k = fansOf(c.fansOf?.short), b = this.bits.get(c);
    c.fans?.forEach((f, i) => f.after(0.6, () => f.play(k.joy[i % k.joy.length], 'cheer')));
    if (b?.ask === 'chant') this.beat(c, b);
  }

  private win(c: Crowd, b: Bit) {
    const sh = this.sh;
    if (b.met || b.ask === 'cheer') return;
    b.met = true; this.met++;
    sh.spirit.add(0.06);
    sh.sound('applause', 0.9); sh.sound('checkpoint', 0.6, undefined, 1.2);
    const at = b.ask === 'swing' ? local(c.at, c.yaw, 0, b.side * (c.width / 2)) : c.at;
    sh.burst('confetti', sh.s.ground(at, 3), { count: 160, scale: 2 });
    for (const f of c.fans ?? []) f.act('cheer_jump', 1.5);
    const won = WON[b.ask];
    sh.later(0.9, () => sh.award((sh.c.pay * 0.12) / sh.L.crowds.length, won, GOLD));
  }

  tick() {
    const sh = this.sh, w = sh.L.l.window;
    for (const c of sh.L.crowds) {
      const b = this.bits.get(c)!;
      if (b.over || b.ask === 'cheer') continue;
      const ahead = c.s - sh.pos;
      if (!b.told && ahead < 75 && ahead > 10) {
        b.told = true; this.asked++;
        const side = b.side > 0 ? 'right' : 'left';
        sh.panel.callout(b.ask === 'chant' ? 'Chant ahead' : b.ask === 'swing' ? `Swing ${side}` : 'Honk ahead', WARN, cap(c.fansOf?.name ?? 'the crowd'));
        sh.sound('notify', 0.6);
        if (!sh.chat(WHO, TELL[b.ask](c.fansOf?.name ?? 'the crowd', sh.useKey, side), -3)) sh.say(WHO, TELL[b.ask](c.fansOf?.name ?? 'the crowd', sh.useKey, side));
      }
      if (b.ask === 'swing' && !b.met && Math.abs(ahead) < w && sh.off <= 0 && this.across(c, sh.here) * b.side > swingNeed(c.width)) this.win(c, b);
      if (ahead < -(w + (b.ask === 'chant' ? 14 : 6)) || c.done === 'missed') b.over = true;
    }
    const left = sh.L.path.length - sh.pos;
    if (!this.finale && finaleDue(sh, left)) this.line();
    if (!this.hailed && left < 110) { this.hailed = true; sh.panel.callout('Grand finale ahead!', GOLD, 'The whole campus is waiting'); sh.sound('bowl_brass', 0.5); }
  }

  hint(usual: string) {
    const sh = this.sh, c = this.current, b = c && this.bits.get(c);
    if (!c || !b || b.met || sh.off > 0 || sh.pause > 0 || c.s - sh.pos > 70) return usual;
    if (b.ask === 'chant') return b.n ? `Keep chanting! [E] ${b.n}/${CHANT}` : 'Chant along: press [E] three times';
    if (b.ask === 'honk') return 'Honk [H] for this crowd';
    return `Swing ${b.side > 0 ? 'right' : 'left'} toward the crowd, then cheer [E]`;
  }

  paint() {
    const c = this.current, b = c && this.bits.get(c);
    if (!c || !b || b.ask !== 'swing' || b.met || c.s - this.sh.pos > 120) return;
    this.sh.beacon(b, local(c.at, c.yaw, 0, b.side * (swingNeed(c.width) + 0.6)), 2.2, GOLD, 'check', false);
  }

  private line() {
    const sh = this.sh, p = sh.L.path, s = sh.s.sites, max = sh.low ? 10 : 20, gate = p.length - 19, end = p.sample(p.length);
    this.finale = [];
    for (let i = 0; i < 60 && this.finale.length < max; i++) {
      const side = i % 2 ? 1 : -1, row = Math.floor(i / 2), u = gate - 12 + row * 2.4;
      const q0 = u > p.length ? end : p.sample(u), yaw = yawFromDir(q0.dx, q0.dz), q = { at: u > p.length ? local(end.at, yaw, u - p.length) : q0.at, width: q0.width };
      for (const extra of [1.6 + (row % 2) * 0.9, 3.4, 5]) {
        const at = local(q.at, yaw, 0, side * (q.width / 2 + extra));
        if (s.blocked(at, 0.5) || s.onRoadway(at) || s.fenced(q.at, at)) continue;
        const f = sh.person(at, kit.yawTo(at, q.at), kit.student(sh.rng, { outfit: i % 3 ? 'casual' : 'athlete', shirt: ['#f26a1b', '#1c3f7a', '#f5c518'][i % 3], backpack: false }, { role: 'fan' }), 'wave');
        if (f) { f.play(i % 5 === 0 ? 'film' : 'wave', 'wave'); f.watch(sh.ride); this.finale.push(f); }
        if (row === 4) { const o: THREE.Object3D = sh.put('balloons', local(at, yaw, 0, side * 1.2), i); o.scale.setScalar(1.5); }
        break;
      }
    }
  }

  arrive() {
    const sh = this.sh;
    this.finale?.forEach((f, i) => {
      f.after(i * 0.06, () => f.play((['cheer_jump', 'cheer', 'clap', 'cheer_pump'] as const)[i % 4], 'cheer'));
      if (i % 3 === 0) sh.later(0.2 + i * 0.08, () => sh.burst('confetti', { x: f.head.x, y: f.head.y + 2, z: f.head.z }, { count: 70, scale: 1.6 }));
    });
    if (this.met) sh.later(1.6, () => sh.panel.callout(`${this.met}/${this.asked} crowd requests`, GOOD));
  }
}
