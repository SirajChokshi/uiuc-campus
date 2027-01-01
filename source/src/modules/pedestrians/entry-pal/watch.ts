import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { Gender } from '../../characters/api.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import type { SayKind } from '../api.ts';
import { clamp, pick, type Rng } from '../util.ts';
import type { Brawl } from './brawl.ts';
import { aside, blocks, choose, passes, within, type Ground, type Scene, type XZ } from './spot.ts';
import { common, POLICE, voiceOf, type Moment, type Mood, type Voice } from './voices.ts';

export interface Pal extends Ground {
  readonly body: { id: number; position: V3; speed: number; name?: string; gender?: Gender };
  readonly me: V3 & { fx: number; fz: number; vx: number; vz: number };
  readonly indoors: boolean;
  quiet(): number;
  walk(x: number, z: number, speed: number, dt: number): void;
  stand(at: XZ, anim: Anim, dt: number): void;
  act(anim: Anim, or: Anim, t: number): void;
  has(anim: Anim): boolean;
  say(text: string, kind: SayKind): void;
}

type Act = [Anim, Anim, number];
const ACTS: Record<Mood, Record<Moment, Act[]>> = {
  cheer: {
    open: [['point', 'cheer', 1.4], ['cheer_pump', 'cheer', 1.6]],
    hit: [['cheer_pump', 'cheer', 1.6], ['cheer_jump', 'cheer', 1.5], ['clap', 'cheer', 1.5]],
    hurt: [['gasp', 'idle', 1.4], ['flinch', 'idle', 0.7]],
    dodge: [['clap', 'cheer', 1.4], ['laugh', 'cheer', 1.4]],
    urge: [['point', 'cheer', 1.4], ['cheer_pump', 'cheer', 1.5]],
    won: [['cheer_jump', 'cheer', 1.8], ['clap', 'cheer', 1.8]],
    lost: [['shake_head', 'idle', 1.2]],
    over: [['shrug', 'idle', 1.2]],
  },
  worry: {
    open: [['startle', 'cower', 1], ['gasp', 'cower', 1.4]],
    hit: [['flinch', 'cower', 0.7], ['gasp', 'cower', 1.4], ['shake_head', 'idle', 1.2]],
    hurt: [['gasp', 'cower', 1.5], ['startle', 'cower', 1]],
    dodge: [['flinch', 'cower', 0.7]],
    urge: [['calm_down', 'talk', 2], ['shake_head', 'idle', 1.2]],
    won: [['catch_breath', 'idle', 1.6], ['shake_head', 'idle', 1.2]],
    lost: [['gasp', 'idle', 1.4]],
    over: [['shrug', 'idle', 1.2], ['shake_head', 'idle', 1.2]],
  },
};

const JOIN = 9, LEAVE = 12;
const LATE = 5;

const gap = (a: XZ, b: XZ) => Math.hypot(a.x - b.x, a.z - b.z);

export class Watcher {
  readonly voice: Voice;
  on = false;
  to: XZ | null = null;
  spoke = -999;
  home: XZ | null = null;
  private b: Brawl;
  private pal: Pal;
  private rng: Rng;
  private round = 0;
  private greeted = 0;
  private closed = 0;
  private delay = 0;
  private think = 0;
  private held = 0;
  private hidden = 0;
  private going = 0;
  private lost = false;
  private again = 0;
  private from: XZ = { x: 0, z: 0 };
  private owed: Act | null = null;
  private fidget = 0;
  private posed = -9;
  private off = 0;
  private shifts = 0;
  private farewell = false;
  private look: XZ = { x: 0, z: 0 };

  constructor(b: Brawl, pal: Pal, rng: Rng) {
    this.b = b; this.pal = pal; this.rng = rng;
    this.voice = voiceOf(pal.body.name, pal.body.id, pal.body.gender);
    this.spoke = -999 + rng();
  }

  get at() { return this.look; }

  private get mood(): Mood { return this.b.police ? 'worry' : this.voice.mood; }

  drop() { this.on = false; this.to = null; this.owed = null; }

  tick(dt: number, leash: XZ, keep: number, top: number): 'watch' | 'back' | 'free' {
    if (!peacefulStarts()) { if (!this.on) return 'free'; this.drop(); return 'back'; }
    const b = this.b, P = this.pal, me = P.me, p = P.body.position, d = gap(p, me);
    if (!this.on) {
      if (!b.on || !b.foes.length || d > JOIN || b.now < this.again || Math.abs(p.y - me.y) > 2.5) return 'free';
      this.on = true; this.lost = false; this.to = null; this.think = 0; this.held = 0; this.hidden = 0; this.off = 0; this.shifts = 0; this.owed = null;
      this.delay = 0.1 + this.rng() * 0.25; this.fidget = 2 + this.rng() * 2;
      this.round = b.round;
    } else if (b.on) this.round = b.round;
    const s = this.scene(leash, keep);
    this.look.x = b.mid.x; this.look.z = b.mid.z;

    if (!b.on) {
      if (this.closed !== this.round) {
        this.closed = this.round; this.to = null; this.owed = null;
        this.farewell = true;
        this.pose(b.end, true);
        this.delay = d > 7 || b.police ? 0.3 : 0.8 + this.rng() * 0.4;
      }
      if (this.farewell && P.quiet() > 0.8) {
        b.floor.attend(this);
        if (b.floor.free && b.floor.turn(this)) { this.farewell = false; this.call(b.end); }
      }
      if ((this.delay -= dt) > 0 && Math.hypot(me.vx, me.vz) < 3) { this.look.x = me.x; this.look.z = me.z; P.stand(this.look, 'idle', dt); return 'watch'; }
      this.drop();
      return 'back';
    }
    if (d > LEAVE || this.lost) { this.drop(); this.again = b.now + 1.5; return 'back'; }

    this.speak();
    if ((this.delay -= dt) > 0) { P.stand(this.look, 'idle', dt); return 'watch'; }
    if (!this.to && (this.think -= dt) <= 0) { this.think = 0.3; this.held += 0.3; this.judge(s); }
    if (this.to && this.go(s, top, dt)) return 'watch';
    if (this.owed) { P.act(...this.owed); this.owed = null; this.posed = b.now; }
    else if ((this.fidget -= dt) <= 0) this.pose('urge', false);
    P.stand(this.look, this.rest(), dt);
    return 'watch';
  }

  private scene(leash: XZ, keep: number): Scene {
    const b = this.b, P = this.pal, inside = P.indoors;
    const want = (this.mood === 'cheer' ? 4.3 : 5.2) * (inside ? 0.7 : this.home ? 0.85 : 1), most = inside ? 5.5 : b.foes.length > 2 ? 8.5 : 7.5;
    const room = (x: number, z: number) => b.room(x, z), base = { self: P.body.position, me: P.me, mid: b.mid, foes: b.foes, eye: b.eye, want, most, room };
    if (this.home) return { ...base, leash: this.home, reach: 11.5 };
    return { ...base, leash, reach: keep + 6.5 };
  }

  private judge(s: Scene) {
    const p = s.self, P = this.pal, room = s.room(p.x, p.z);
    const crowded = room < s.want - 0.9;
    this.off = gap(p, s.leash) > s.reach + 1 ? this.off + 0.3 : 0;
    const stray = gap(p, s.me) > Math.min(s.most + 1.2, 9.2) || this.off > 1.5;
    const blocking = blocks(s, p.x, p.z);
    this.hidden = blocking || aside(s, p.x, p.z) > 0.85 ? this.hidden + 0.3 : 0;
    const first = this.held <= 0.3;
    const reframe = blocking ? this.hidden > 1.2 : this.hidden > 3 && this.shifts < 2;
    const poor = first ? room < s.want - 0.3 || this.hidden > 0 || P.taken(p.x, p.z) : this.held > 3 && (reframe || P.taken(p.x, p.z));
    if (!crowded && !stray && !poor) return;
    const to = choose(s, P);
    const unseen = this.hidden > 0 && !crowded && !stray;
    this.held = 0.3; this.hidden = 0; this.off = 0;
    if (to && unseen && aside(s, to.x, to.z) > 0.7) { this.think = 2; return; }
    if (!to && stray && !this.home && gap(p, s.me) > 6) this.lost = true;
    if (to && crowded && s.room(to.x, to.z) < room + 0.5) { this.think = 0.8; return; }
    if (!to || Math.hypot(to.x - p.x, to.z - p.z) < (first || crowded ? 0.8 : 1.2)) { this.think = 1; return; }
    if (unseen && !first) this.shifts++;
    this.to = to; this.going = 0; this.from = { x: p.x, z: p.z };
  }

  private go(s: Scene, top: number, dt: number) {
    const p = s.self, to = this.to!, left = gap(p, to);
    this.going += dt;
    const spoiled = this.going > 0.6 && (s.room(to.x, to.z) < Math.min(s.want, 3.4) - 0.6 || (!within(s, to.x, to.z) && gap(to, s.me) > s.most + 1.5));
    if (left < 0.35 || this.going > 5 || spoiled || (this.going > 1 && this.going < 1.1 && gap(p, this.from) < 0.4)) {
      this.to = null; this.think = spoiled ? 0 : 0.5; this.held = 0.3;
      return false;
    }
    let x = to.x, z = to.z;
    const here = s.room(p.x, p.z);
    if (left > 1.5 && passes(s, x, z) < Math.min(here, 3.2) - 0.2) {
      const a = Math.atan2(p.z - s.mid.z, p.x - s.mid.x), c = Math.atan2(z - s.mid.z, x - s.mid.x);
      const turn = Math.atan2(Math.sin(c - a), Math.cos(c - a));
      if (Math.abs(turn) > 0.4) {
        const r = Math.max(gap(p, s.mid) + 0.6, s.want + 0.4), n = a + Math.sign(turn) * 0.6;
        const qx = s.mid.x + Math.cos(n) * r, qz = s.mid.z + Math.sin(n) * r;
        if (this.pal.open(qx, qz)) { x = qx; z = qz; }
      }
    }
    const hurry = here < 3 ? 4.6 : 3.6;
    this.pal.walk(x, z, Math.min(Math.max(top, 3), clamp(1 + left * 1.5, 1.2, hurry)), dt);
    return true;
  }

  private rest(): Anim {
    const v = this.voice;
    if (v.films && !this.b.police && this.pal.has('film')) return 'film';
    if (this.mood === 'worry' && this.b.room(this.pal.body.position.x, this.pal.body.position.z) < 3) return 'cower';
    return 'idle';
  }

  private pose(m: Moment, sure: boolean) {
    const b = this.b;
    if (this.voice.films && !b.police && m !== 'won' && m !== 'lost') { this.fidget = 4; return; }
    if (!sure && b.now - this.posed < 1.2) return;
    this.fidget = 3.5 + this.rng() * 3;
    const a = pick(this.rng, ACTS[this.mood][m]);
    if (this.to) this.owed = a; else { this.pal.act(...a); this.posed = b.now; }
  }

  private speak() {
    const b = this.b, F = b.floor, c = b.cue, able = this.pal.quiet() > 2.5;
    if (able) F.attend(this);
    const turn = able && F.free && F.turn(this);
    if (this.greeted !== this.round) {
      if (b.now - b.since < 0.3) return;
      this.greeted = this.round;
      this.pose('open', true);
    }
    if (b.opened !== this.round) {
      if (b.now - b.since > LATE) b.opened = this.round;
      else { if (turn) { b.opened = this.round; this.call('open'); } return; }
    }
    const may = turn && F.left > 0;
    if (c && !c.taken && b.now - c.at < 1.2) {
      if (may) { c.taken = true; if (this.call(c.what)) F.left--; this.pose(c.what, true); }
      else if (c.weight > 2 && this.rng() < 0.05) this.pose(c.what, false);
    } else if (may && b.now > F.hush + 6) { if (this.call('urge')) F.left--; this.pose('urge', true); }
  }

  private call(m: Moment) {
    const b = this.b, F = b.floor, mood = this.mood;
    const text = b.police ? F.pick(this.rng, POLICE[m]) : F.pick(this.rng, this.voice.lines[m], common(mood)[m]);
    if (!text) { this.spoke = b.now; F.hush = Math.max(F.hush, b.now + 1); return false; }
    const glad = b.police ? false : mood === 'cheer' ? m !== 'hurt' && m !== 'lost' : m === 'over' || m === 'won';
    b.hear(this.pal.body.position);
    this.pal.say(text, glad ? 'greet' : 'annoyed');
    F.used(this, text, this.rng);
    return true;
  }
}
