import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Session } from '../../packs.ts';
import { Crew, quietSpot } from './cast.ts';
import { hostAt, HOSTS } from './hosts.ts';
import { aura, flagPole, NAVY, ORANGE, pennant, Scoreboard, TEAL, trail, volleyball, volleyLines, volleyNet, WHITE, type Halo } from './props.ts';
import { aimReturn, along, arc, clamp, fence, formOn, rivalGets, gradeTouch, medal, playerPace, rivalForm, rivalPace, smashPace, stretch, timeTo, VOLLEY, volleyScore, type Arc, type Play, type Touch } from './rules.ts';
import { Stage } from './stage.ts';
import { toWorld, type NetCourt } from './venues.ts';

export const RIVAL = HOSTS.volley.name;
const TRAIL = 14, R = 0.17;
const LINES = {
  loses: ['That was my warm-up. All of these are warm-ups.', 'I let you have that. For morale.', 'Okay, who taught you that?', 'Lucky bounce. I’m blaming the wind.', 'I’m protesting to the ref. Oh wait, that’s me.'],
  wins: ['Too easy!', 'I’d go easy, but my mom is watching.', 'Gotta move those feet.', 'Saw that coming from across campus.', 'Were you waiting for an invitation?'],
  yours: 'Match point for you? Don’t get cocky.',
  theirs: 'One more. Want me to go easy? I won’t.',
};

export function volleyVerdict(won: boolean, mine: number, theirs: number) {
  if (won) return theirs <= 1 ? 'Okay, who trained you? I want their number.' : theirs >= VOLLEY.win - 1 ? 'One point. I’m demanding a recount.' : 'Fine, you win this one. Rematch, and I’m serious this time.';
  return mine <= 1 ? 'The ball and I had a lovely time. Join us next round?' : mine >= VOLLEY.win - 1 ? 'That was way too close. Let’s never speak of it.' : 'Not bad! Come back when you’ve stretched.';
}

export function volleyCrew(c: NetCourt) {
  const fan = (o: number): [number, number][] => [[c.hw + 2.2, -3 - o], [c.hw + 3.5, -1.5 - o], [-1 + o, -c.hl - 2.2], [c.hw + 2.2, 5.5 + o]];
  const [a, b] = [fan(0), fan(1.3)].map((l) => { const [p, ...or] = l; return { x: p[0], z: p[1], or }; });
  return new Crew(c.frame, c.frame.at, [{ x: 0, z: -c.hl * 0.6, look: { seed: 30977, shirt: '#e8550a' }, who: hostAt(HOSTS.volley, c.place) },
    { ...a, look: { seed: 6211, outfit: 'casual' } }, { ...b, look: { seed: 7188, outfit: 'student' }, optional: true }], { x: c.hw + 1.5, z0: -c.hl - 1, z1: c.hl + 1 });
}

type Who = 'me' | 'rival';

export class Rally extends Stage {
  net: NetCourt;
  state: 'serve' | 'fly' | 'dead' = 'serve';
  mine = 0; theirs = 0; rally = 0;
  server: Who = 'me'; to: Who = 'rival';
  f: Arc | null = null; wait = 0;
  px = 0; pz = 0;
  rx = 0; rz = 0;
  private vx = 0; private vz = 0; private pushX = 0; private pushZ = 0; private pushT = 0;
  private queued: { early: number; k: Play; lean: number } | null = null;
  private called: Play | null = null;
  private willGet = true; private smashed = false; private swung = false; private quality: Touch = 'good'; private lastPlay: Play = 'drive';
  private poss = { x: 0, y: 0, z: 0 }; private from = { x: 0, y: 0, z: 0 }; private blend = 1;
  private dead = { vx: 0, vy: 0, vz: 0 }; private size = 0; private hopT = 9; private told = new Set<string>();
  private m: THREE.Mesh; private glow: THREE.Sprite; private trail: THREE.InstancedMesh; private shadow: THREE.Mesh;
  private ring: Halo; private close: Halo; private aimHalo: Halo; private under: Halo;
  private board: Scoreboard; private flag: THREE.Mesh | null = null;
  private mat = new THREE.Matrix4(); private gaze = new THREE.Vector3(); private v3 = new THREE.Vector3(); private p3 = { x: 0, y: 0, z: 0 }; private spin = 8;
  private lines = 0; private spoke = -8; private limit: { x0: number; x1: number; z1: number };
  private floorMe = 0; private saved = 0; private hits = 0; private missed = false;

  get rival() { return this.crew.host ?? HOSTS.volley.name; }
  constructor(s: Session, c: NetCourt, crew: Crew) {
    super(s, c.frame, c.frame.at, VOLLEY, VOLLEY.win * 2, { at: c.frame.at, r: 30 }, crew);
    this.net = c; this.wide = true; this.lingers = true;
    this.lines = Math.floor(s.ctx.rng(`pastimes:volley-talk:${Math.round(s.ctx.time * 10)}`)() * 1000);
    const P = this.props;
    this.pz = c.hl * 0.65; this.rz = -c.hl * 0.6;
    const open = (x: number, z: number) => { const p = toWorld(c.frame, x, z); return !s.sites.onRoadway(p) && !s.sites.blocked(p, 0.3) && !s.sites.fenced(p, c.start); };
    const room = (x: number, z: number, dx: number) => (open(x + dx, z) && open(x + dx, 1.5) ? 0.8 : 0);
    this.limit = { x0: -c.hw - room(-c.hw, c.hl, -0.8), x1: c.hw + room(c.hw, c.hl, 0.8), z1: c.hl + (open(0, c.hl + 0.8) && open(c.hw - 1, c.hl + 0.8) && open(1 - c.hw, c.hl + 0.8) ? 0.8 : 0) };

    const rig = P.group(this.field);
    volleyNet(P, rig, c.span, Math.min(c.hw, c.span - 0.8), !c.own);
    if (c.own) volleyLines(P, this.field, this.floor, c.hw, c.hl);
    this.m = volleyball(P, R); this.field.add(this.m);
    this.glow = aura(P, 0.65); this.field.add(this.glow);
    this.trail = trail(P, TRAIL, 0xfff1b0, this.field);
    this.shadow = P.mesh(new THREE.CircleGeometry(R * 1.1, 20).rotateX(-Math.PI / 2), P.glow(0x000000, 0.35), this.field, false);
    this.ring = P.halo(1.3, TEAL, 0.13, this.field, 0.25);
    this.close = P.halo(1.3, 0xffffff, 0.09, this.field, 0);
    this.aimHalo = P.halo(0.6, ORANGE, 0.1, this.field, 0.2);
    this.under = P.halo(0.55, TEAL, 0.08, this.field, 0);

    const seat = quietSpot(s.sites, c.frame, c.frame.at, [[c.hw + 2.5, 2.5], [c.hw + 3.5, 1.5], [c.hw + 2.5, -1.5], [1.5, -c.hl - 2.5]]), [bx, bz] = seat ?? [0, 0];
    this.board = new Scoreboard(P, this.field, 'Volleyball', 1);
    this.board.g.position.set(bx, this.floor(bx, bz), bz); this.board.g.rotation.y = -Math.PI / 2;
    this.board.g.visible = !!seat;
    const post = quietSpot(s.sites, c.frame, c.frame.at, [[c.span + 1, 0], [c.span + 1.8, 0.5]]);
    if (post) {
      const [fx, fz] = post;
      const g = P.group(this.field), b = P.parts();
      g.position.set(fx, this.floor(fx, fz), fz);
      flagPole(b, 0, 0, 0, 3.2);
      b.slab(NAVY, 0.2, 0.25, 0.9, 0.7, 0.5, 0.45, 0.05); b.slab(WHITE, 0.2, 0.53, 0.9, 0.73, 0.08, 0.48, 0.03);
      P.mesh(b, P.paint, g); this.flag = pennant(P); g.add(this.flag); this.flag.position.y = 2.9;
    }
    this.lamp(0, 7, 0, 24, 10);
    this.ui.versus('You', this.rival);
    this.scoreboard();
  }
  get goal(): XZ | null { return null; }

  private scoreboard() {
    const over = Math.max(this.mine, this.theirs) >= VOLLEY.win, mp = this.mine === VOLLEY.win - 1 || this.theirs === VOLLEY.win - 1, best = this.s.completions(this.s.activity.id);
    this.ui.match(this.mine, this.theirs, over ? 'Final' : mp ? 'Match point' : `First to ${VOLLEY.win}`, best ? `You’ve beaten ${this.rival} ${best}×` : `Beat ${this.rival}`);
    for (let i = 0; i < VOLLEY.win; i++) { this.ui.pip(i, i < this.mine ? 'hit' : 'wait'); this.ui.pip(VOLLEY.win + i, i < this.theirs ? 'miss' : 'wait'); }
    this.board.show(`${this.mine}:${this.theirs}`, 'YOU', this.rival.toUpperCase());
  }
  summary = () => `${this.mine}–${this.theirs}`;
  loss() { return `${this.rival} won ${this.theirs}–${this.mine}`; }
  award() { return `${medal(this.score, this.ladder).name} · You win!`; }
  keeps(won: boolean) { return won; }
  epilogue() { return this.won ? `Beat ${this.rival} ${this.summary()}` : `${this.rival} takes it ${this.theirs}–${this.mine}`; }
  shortfall(line: string) { return line; }
  intensity() { return clamp(0.4 + Math.max(this.mine, this.theirs) * 0.08 + this.rally * 0.02, 0, 0.9); }
  outcome(won: boolean) {
    for (const q of this.mates) {
      if (q === this.host) { if (won) q.gesture('clap', 'cheer', 2.2); else q.act('cheer_jump', 3); }
      else q.act('cheer', 3);
    }
    this.act(won ? 'cheer_jump' : 'shake_head', null, won ? 2 : 1.3);
    this.s.hush();
    this.s.say(this.rival, volleyVerdict(won, this.mine, this.theirs));
  }

  start() {
    super.start();
    [this.px, this.pz] = this.local(this.P.position);
    this.floorMe = this.floor(this.px, this.pz);
    if (this.host) { [this.rx, this.rz] = this.local(this.host.at); }
    this.hold(this.faceNet());
    this.ui.setHint(['Move', 'Move'], ['Space', 'Drive deep'], ['E', 'Tip short']);
    const [x, y, z] = this.net.eye;
    this.aimView(this.world(x, y, z), this.lookAt());
    for (const m of this.mates) m.c.lookAt?.(() => (this.f ? this.world(this.poss.x, this.poss.y, this.poss.z) : this.eyes));
  }
  private faceNet() { return this.yawAlong(-this.px * 0.15, -1); }
  private yawAlong(dx: number, dz: number) {
    const a = toWorld(this.frame, dx, dz), p = this.frame.at;
    return Math.atan2(-(a[0] - p[0]), -(a[1] - p[1]));
  }
  get ahead(): [number, number] { const [ex, , ez] = this.net.eye, l = Math.hypot(ex, ez); return [-ex / l, -ez / l]; }
  private stick(): [number, number] {
    const i = this.s.ctx.input, f = i.axis('back', 'forward'), r = i.axis('left', 'right');
    if (!f && !r) return [0, 0];
    const [fx, fz] = this.ahead, n = Math.max(1, Math.hypot(f, r));
    return [(fx * f - fz * r) / n, (fz * f + fx * r) / n];
  }

  begin() { this.serve('me'); this.blend = 1; }
  private form() { return formOn(this.net.hw, this.net.hl, this.rally, this.mine - this.theirs); }
  get aside() { return this.locked && this.phase === 'play' ? 'small' as const : false; }
  private get ease() { return this.theirs - this.mine >= 2 ? 1.35 : this.mine + this.theirs === 0 ? 1.25 : 1; }
  private serve(who: Who) {
    this.server = who; this.state = 'serve'; this.wait = 0; this.f = null; this.rally = 0; this.from = { ...this.poss }; this.blend = 0; this.queued = null; this.called = null;
    this.buffer.clear();
    this.ui.setInfo(who === 'me' ? 'Your serve' : `${this.rival} serves`);
    this.sound('whistle', undefined, 0.35, 1.1);
  }
  private hand(who: Who): [number, number, number] {
    const x = who === 'me' ? this.px : this.rx, z = who === 'me' ? this.pz - 0.45 : this.rz + 0.45;
    return [x, this.floor(x, z) + 1.25, z];
  }

  play(dt: number) {
    this.move(dt);
    if (this.phase === 'over') {
      if (this.t < 1.2) this.release();
      return this.settle(dt);
    }
    this.chase(dt);
    switch (this.state) {
      case 'serve': {
        this.wait += dt;
        const k = this.choice();
        if (this.server === 'me') {
          this.ui.setHint(['Space', 'Serve deep'], ['E', 'Serve short']);
          if (k) this.called = k;
          if (this.wait > 0.4 && (this.called || this.wait > 8)) { this.strike('good', this.called ?? 'drive', this.stick()[0]); }
        } else {
          if (k && this.wait > 0.5) this.refuse('Wait for the serve');
          if (this.hits < 3) this.ui.setHint(['Move', 'Get ready']); else this.ui.setHint();
          if (this.wait > 1.3) { this.retort(); }
        }
        return;
      }
      case 'fly': {
        this.wait += dt;
        return this.to === 'me' ? this.receive() : this.attack();
      }
      case 'dead': {
        this.settle(dt);
        if ((this.wait -= dt) > 0) return;
        this.score = volleyScore(this.mine, this.theirs);
        if (this.mine >= VOLLEY.win || this.theirs >= VOLLEY.win) { this.finish('Match'); return; }
        this.serve(this.server);
        return;
      }
      default: { const never: never = this.state; void never; }
    }
  }
  private choice(): Play | null {
    const i = this.s.ctx.input;
    return !this.locked ? null : i.pressed('jump') ? 'drive' : i.pressed('interact') ? 'tip' : null;
  }

  private move(dt: number) {
    if (!this.locked) return;
    if (this.real) {
      [this.px, this.pz] = this.local(this.P.position);
      [this.vx, this.vz] = this.local([this.frame.at[0] + this.P.velocity.x, this.frame.at[1] + this.P.velocity.z]);
    }
    let [dx, dz] = this.phase === 'play' ? this.stick() : [0, 0];
    let top = this.s.ctx.input.held('sprint') ? VOLLEY.dash : VOLLEY.speed;
    let gx = NaN, gz = NaN;
    if (this.phase === 'count') { gx = 0; gz = this.net.hl * 0.65; if (Math.hypot(gx - this.px, gz - this.pz) > 4) top = 6.5; }
    else if (!dx && !dz && this.state === 'fly' && this.f && this.to === 'me') {
      const ex = this.f.bx - this.px, ez = this.f.bz + 0.4 - this.pz;
      if (Math.hypot(ex, ez) < 1.8) { gx = this.f.bx; gz = this.f.bz + 0.4; top = 2.5; }
    }
    if (!Number.isNaN(gx)) {
      const d = Math.hypot(gx - this.px, gz - this.pz);
      if (d > 0.08) { dx = (gx - this.px) / d; dz = (gz - this.pz) / d; top = Math.min(top, d * 8 + 0.5); }
    }
    if (this.real) return this.drive(dx * top, dz * top, dt);
    const wx = dx * top, wz = dz * top, acc = (dx || dz ? 45 : 40) * dt, ex = wx - this.vx, ez = wz - this.vz, e = Math.hypot(ex, ez), k = e > acc ? acc / e : 1;
    this.vx += ex * k; this.vz += ez * k;
    const nx = this.px + this.vx * dt, nz = this.pz + this.vz * dt;
    if (this.phase === 'play') { this.px = clamp(nx, Math.min(this.px, this.limit.x0), Math.max(this.px, this.limit.x1)); this.pz = clamp(nz, Math.min(this.pz, 0.8), Math.max(this.pz, this.limit.z1)); }
    else { this.px = nx; this.pz = nz; }

    const sp = Math.hypot(this.vx, this.vz);
    this.floorMe = this.floor(this.px, this.pz);
    const w = this.world(this.px, this.floorMe, this.pz);
    this.offset.set(w.x - this.P.position.x, w.z - this.P.position.z);
    this.hopT += dt;
    const u = Math.min(1, this.hopT / 0.45);
    this.hop = w.y - this.P.position.y + (u < 1 ? 4 * u * (1 - u) * 0.4 : 0);
    this.wantYaw = sp > 3.5 && this.vz < 2 ? this.yawAlong(this.vx * 0.12, -1 + this.vz * 0.05) : this.faceNet();
    if (sp > 0.5) this.pose('run', sp); else this.pose('idle');
  }

  private drive(wx: number, wz: number, dt: number) {
    if ((this.pushT -= dt) > 0) { wx += this.pushX; wz += this.pushZ; }
    if (this.phase === 'play') { wx = fence(this.px, wx, this.limit.x0, this.limit.x1, this.accel); wz = fence(this.pz, wz, 0.8, this.limit.z1, this.accel); }
    const [fx, fz] = this.frame.fwd, sp = Math.hypot(this.vx, this.vz);
    this.body?.move(fx * wz + fz * wx, fz * wz - fx * wx);
    if (this.P.grounded !== false) this.floorMe = this.P.position.y - this.base;
    this.turnTo(sp > 3.5 && this.vz < 2 ? this.yawAlong(this.vx * 0.12, -1 + this.vz * 0.05) : this.faceNet());
  }

  private chase(dt: number) {
    const f = this.f, c = this.net;
    let gx = this.px * 0.35, gz = -c.hl * 0.58, top = 2.6;
    if (this.state === 'fly' && f && this.to === 'rival') {
      const form = this.form();
      if (this.wait > form.react) { gx = f.bx; gz = f.bz - 0.4; top = form.speed * (this.willGet ? 1.15 : 1); } else top = 0;
    } else if (this.state === 'serve' && this.server === 'rival') { gx = clamp(this.rx, -1.5, 1.5); gz = -c.hl + 0.4; top = 4.5; }
    else if (this.state === 'dead') top = 0;
    const h = this.host;
    if (h) {
      h.go(toWorld(this.frame, gx, gz), top, dt, this.s.ctx);
      if (!top) h.speed = 0;
      [this.rx, this.rz] = this.local(h.at);
    } else {
      const d = Math.hypot(gx - this.rx, gz - this.rz), s = Math.min(d, top * dt);
      if (d > 0.01) { this.rx += ((gx - this.rx) / d) * s; this.rz += ((gz - this.rz) / d) * s; }
    }
  }
  stir(dt: number) {
    if (!this.locked && this.phase !== 'over' && this.hold(this.faceNet())) [this.px, this.pz] = this.local(this.P.position);
    if (this.phase === 'count') { this.move(dt); this.chase(dt); }
    const me = toWorld(this.frame, this.px, this.pz);
    for (const m of this.mates) { m.idle(dt); m.face(me, dt, 8); m.place(); }
  }

  private launch(a: number[], x: number, z: number, T: number, to: Who) {
    this.from.x = this.poss.x - a[0]; this.from.y = this.poss.y - a[1]; this.from.z = this.poss.z - a[2]; this.blend = 0;
    this.f = arc(a, [x, this.floor(x, z) + VOLLEY.contact, z], T);
    this.to = to; this.state = 'fly'; this.wait = 0; this.queued = null;
    const h = to === 'me' ? this.ring : this.aimHalo;
    h.k = 0; h.g.position.set(x, this.floor(x, z) + 0.08, z);
    this.close.g.position.set(x, this.floor(x, z) + 0.1, z);
  }

  private receive() {
    const f = this.f!, early = f.T - this.wait, gap = Math.hypot(f.bx - this.px, f.bz - this.pz), k = this.choice();
    if (this.hits < 8 || this.missed) this.ui.setHint(['Space', 'Drive deep'], ['E', 'Tip short']); else this.ui.setHint();
    if (k) {
      if (early > VOLLEY.early + 0.15) { if (gap < VOLLEY.dig) this.refuse('Wait for the rings to meet'); else this.refuse('Get to the ring first'); }
      else if (gap > VOLLEY.dig + Math.max(0, early) * VOLLEY.speed) this.refuse('Too far from the ball');
      else if (!this.queued) {
        this.queued = { early, k, lean: this.stick()[0] };
        if (early > VOLLEY.sharp) { this.sound('hover', undefined, 0.6); this.rumble(0.06, 30); }
      }
    }
    const q = this.queued;
    if (q && early <= VOLLEY.sharp && gap < VOLLEY.dig) {
      const g = gradeTouch(q.early, gap, this.ease);
      this.answered(q.k);
      if (gap > 1) {
        const pull = Math.min(4, gap * 10);
        this.pushX = ((f.bx - this.px) / gap) * pull; this.pushZ = ((f.bz - this.pz) / gap) * pull; this.pushT = 0.15;
        this.vx += this.pushX; this.vz += this.pushZ;
      }
      this.rally++;
      return this.strike(g, q.k, q.lean);
    }
    if (!q && !this.smashed && early <= -0.04 && Math.hypot(this.poss.x - this.px, this.poss.z - this.pz) < 1.1 && this.saved < 2) {
      this.saved++; this.rally++; this.answered('drive');
      return this.strike('save', 'drive', 0, true);
    }
    this.grounded(f, 'rival');
  }
  private answered(k: Play) {
    this.act(k === 'drive' ? 'throw' : 'catch', null, 0.5, true);
  }

  private strike(q: Touch, k: Play, lean: number, auto = false) {
    const c = this.net, a = this.state === 'serve' ? this.hand('me') : this.at();
    if (!auto) { this.saved = 0; this.hits++; } else this.missed = true;
    const form = this.form();
    const [x, z] = aimReturn(c.hw, c.hl, this.rx, this.rz, lean, q, k, this.rng() * 2 - 1);
    const far = Math.hypot(x - a[0], z - a[2]), serve = this.state === 'serve';
    const T = playerPace(q, k) + far * 0.012 + (serve ? 0.3 : 0);
    if (serve) { a[1] += 0.5; this.act('throw', null, 0.5, true); }
    this.launch(a, x, z, T, 'rival');
    this.quality = q; this.lastPlay = k;
    const hard = stretch(Math.hypot(x - this.rx, z - (this.rz + 0.4)), T, form);
    this.willGet = serve || rivalGets(q, hard, this.mine + this.theirs === 0 ? this.rally - 1 : this.rally, this.rng());
    this.spin = q === 'perfect' ? 16 : 9;
    const w = this.world(a[0], a[1], a[2]);
    this.sound('clap', w, q === 'save' ? 0.5 : 0.9, 0.8); this.sound('ball_bounce', w, q === 'perfect' ? 0.9 : 0.6, k === 'tip' ? 1.5 : 1.25);
    if (q === 'perfect') {
      if (k === 'drive') { if (this.real) this.body?.hop(0.4); else this.hopT = 0; }
      this.sound('whoosh_post', w, 0.9); this.sound('collect', undefined, 0.35, 1.2); this.punch(0.5); this.rumble(0.4, 110);
      this.ui.shout(k === 'drive' ? 'Perfect spike!' : 'Perfect tip!', '', '#ffcc33', 0.8);
      this.s.ctx.services.fx?.burst('dust', w, { count: 6, scale: 0.4, color: '#fff3c4' });
    } else {
      this.rumble(q === 'good' ? 0.22 : 0.15, 70); if (k === 'drive' && q === 'good' && !serve) this.punch(0.15);
      if (auto) this.ui.shout('', `Weak bump · press ${this.ui.key('Space')} as the rings meet`, '#fff', 1.5);
      else if (q === 'save') this.ui.shout('', 'Just got it up', '#fff', 0.9);
    }
    (this.trail.material as THREE.MeshBasicNodeMaterial).color.set(q === 'perfect' ? 0xffc21a : 0xfff1b0);
    this.ui.setInfo(this.rally > 1 ? `Rally · ${this.rally}` : '');
  }
  private at() { const p = along(this.f!, Math.min(this.wait, this.f!.T + 0.1)); return [p.x, p.y, p.z]; }

  private attack() {
    const f = this.f!, k = this.choice();
    if (k && !this.told.has('wait')) { this.told.add('wait'); this.refuse(`Let ${this.rival} play it back`); }
    if (this.hits < 3) this.ui.setHint(['Move', 'Get back in position']); else this.ui.setHint();
    const gap = Math.hypot(f.bx - this.rx, f.bz - this.rz);
    if (this.willGet && this.wait >= f.T - 0.24 && !this.swung) { this.swung = true; this.host?.gesture('throw', 'interact', 0.5, true); }
    if (this.willGet && this.wait >= f.T && gap < 2.2) { this.swung = false; this.rally++; return this.retort(); }
    if (!this.willGet && !this.swung && f.T - this.wait < 0.15 && gap < 3.2) { this.swung = true; this.host?.gesture('startle', 'idle', 0.6); }
    this.grounded(f, 'me');
  }
  private retort() {
    const c = this.net, lead = this.mine - this.theirs, form = rivalForm(this.rally, lead), serve = this.state === 'serve';
    const a = serve ? this.hand('rival') : this.at();
    if (serve) { a[1] += 0.5; this.host?.gesture('catch', 'interact', 0.5, true); }
    const mx = c.hw - 0.9, z0 = 2.2, z1 = Math.max(z0 + 1, c.hl - 0.8);
    let best = [0, (z0 + z1) / 2], top = -Infinity;
    const smash = !serve && this.quality === 'save' && this.rng() < clamp(0.4 + lead * 0.15 + this.rally * 0.02, 0.15, 0.8);
    const want = form.spread * (serve ? 0.7 : 1) + (smash ? 1.2 : 0);
    for (let i = 0; i < 8; i++) {
      const x = (this.rng() * 2 - 1) * mx, z = z0 + this.rng() * (z1 - z0), v = -Math.abs(Math.hypot(x - this.px, z - this.pz) - want);
      if (v > top) { top = v; best = [x, z]; }
    }
    const run = Math.hypot(best[0] - this.px, best[1] - this.pz);
    this.launch(a, best[0], best[1], smash ? smashPace(run, lead) : rivalPace(this.rally, run, lead) + (serve ? 0.2 : 0), 'me');
    this.spin = smash ? -16 : -9; this.swung = false; this.smashed = smash;
    const w = this.world(a[0], a[1], a[2]);
    this.sound('clap', w, smash ? 1.1 : 0.7, 0.75); this.sound('ball_bounce', w, 0.7, 1.3);
    if (smash) { this.sound('whoosh_post', w, 1.1, 0.9); this.host?.hop(0.4); this.rumble(0.15, 90); }
    (this.trail.material as THREE.MeshBasicNodeMaterial).color.set(smash ? 0xff6a40 : 0xfff1b0);
    this.ui.setInfo(smash ? `${this.rival} smashes! Get there!` : this.rally > 1 ? `Rally · ${this.rally}` : '');
  }

  private grounded(f: Arc, winner: Who) {
    const end = timeTo(f, this.floor(f.bx, f.bz) + R);
    if (this.wait < end) return;
    const p = along(f, end), q = along(f, end - 0.02);
    Object.assign(this.poss, p);
    this.dead = { vx: (p.x - q.x) * 12, vy: Math.min(3.5, (q.y - p.y) * 15), vz: (p.z - q.z) * 12 };
    this.state = 'dead'; this.wait = 1.7; this.server = winner; this.swung = false; this.f = null; this.queued = null;
    const w = this.world(p.x, p.y, p.z), late = winner === 'me' && (this.quality === 'perfect' || this.rally >= 6);
    this.sound(this.net.sand ? 'impact_soft' : 'ball_bounce', w, 1.2);
    this.s.ctx.services.fx?.burst('dust', w, { count: 10, scale: 0.6, color: this.net.sand ? '#d9c49a' : '#b9b2a0' });
    this.saved = 0; this.missed = winner === 'rival';
    if (winner === 'me') {
      this.mine++;
      this.ui.shout(this.quality !== 'perfect' ? 'Your point!' : this.lastPlay === 'tip' ? 'Dropped in!' : 'Winner!', this.rally >= 6 ? `${this.rally}-hit rally` : '', late ? '#ffcc33' : '#6dffae', 1.4);
      this.sound('checkpoint', undefined, 0.7); this.react(true, late); this.rumble(late ? 0.5 : 0.3, 160); this.ui.flash(late ? 'gold' : 'good', 0.6);
      if (late) { this.act('cheer_pump', null, 1.1); this.punch(0.3); }
      this.host?.gesture('shake_head', 'idle', 1.1);
      this.banter(LINES.loses);
    } else {
      const close = Math.hypot(f.bx - this.px, f.bz - this.pz) < VOLLEY.dig + 1;
      this.theirs++;
      this.ui.shout(`${this.rival}’s point`, close ? `Press ${this.ui.key('Space')} when the rings meet` : 'Move into the ring sooner', '#ff8a80', 1.5);
      this.sound('back', undefined, 0.7); this.rumble(0.2, 160); this.ui.flash('bad', 0.5);
      this.host?.gesture('cheer_pump', 'cheer', 1.2);
      if (this.mine + this.theirs > 1) this.banter(LINES.wins);
      this.act('shrug', null, 1);
    }
    if ((this.mine === VOLLEY.win - 1 || this.theirs === VOLLEY.win - 1) && Math.max(this.mine, this.theirs) < VOLLEY.win && !this.told.has('mp')) {
      this.told.add('mp'); this.s.hush(); this.s.say(this.rival, this.mine > this.theirs ? LINES.yours : LINES.theirs); this.sound('notify', undefined, 0.6);
    }
    this.ui.setInfo(''); this.ui.setHint();
    if (Math.max(this.mine, this.theirs) >= VOLLEY.win) this.wait = 0.8;
    this.scoreboard();
  }
  private banter(l: string[]) { if (this.t - this.spoke > 12 && Math.max(this.mine, this.theirs) < VOLLEY.win - 1) { this.spoke = this.t; this.s.say(this.rival, l[this.lines++ % l.length]); } }

  private settle(dt: number) {
    if (this.state !== 'dead') return;
    const p = this.poss, v = this.dead, g = this.floor(p.x, p.z) + R;
    v.vy -= 9.8 * dt; p.x += v.vx * dt; p.y += v.vy * dt; p.z += v.vz * dt;
    if (Math.abs(p.z) < 0.2 && p.y > VOLLEY.netLow) v.vz *= -0.5;
    if (p.y < g) { p.y = g; v.vy = v.vy < -1.5 ? -v.vy * (this.net.sand ? 0.2 : 0.45) : 0; const d = Math.exp(-6 * dt); v.vx *= d; v.vz *= d; }
  }

  private lookAt(): V3 { return this.world(-0.3, 2.0, (this.poss.z || 0) * 0.12); }
  rest() { this.m.visible = false; }

  view(dt: number) {
    const t = this.s.ctx.time, live = this.phase === 'play', f = this.f, fly = live && this.state === 'fly' && !!f;
    if (this.flag) this.flag.rotation.set(0, Math.sin(t * 2) * 0.4, -0.2 + Math.sin(t * 5) * 0.1, 'YXZ');
    if (this.locked) {
      const [x, y, z] = this.net.eye, l = this.lookAt();
      this.gaze.lerp(this.v3.set(l.x, l.y, l.z), this.gaze.lengthSq() ? Math.min(1, dt * 3) : 1);
      this.aimView(this.world(x, y, z), this.gaze);
    }
    this.size = clamp(this.size + (live ? 4 : -4) * dt, 0, 1);
    this.m.visible = this.shadow.visible = this.glow.visible = this.size > 0;
    this.trail.visible = fly;
    this.under.show(live, dt); const [ux, uz] = this.real && this.locked ? this.local(this.feet) : [this.px, this.pz];
    this.under.g.position.set(ux, this.floorMe + 0.07, uz);
    const incoming = fly && this.to === 'me';
    this.ring.show(incoming, dt); this.close.show(incoming && !this.queued, dt); this.aimHalo.show(fly && this.to === 'rival', dt);
    if (this.size <= 0) return;
    if (live && this.state === 'serve') {
      const h = this.hand(this.server);
      this.blend = Math.min(1, this.blend + dt * 2.2);
      const u = this.blend;
      this.poss.x = this.from.x + (h[0] - this.from.x) * u; this.poss.z = this.from.z + (h[2] - this.from.z) * u;
      this.poss.y = this.from.y + (h[1] - this.from.y) * u + Math.sin(Math.PI * u) * 3 + Math.abs(Math.sin(this.wait * 4)) * 0.15 * u;
    } else if (fly) {
      along(f, this.wait, this.poss);
      this.blend = Math.min(1, this.blend + dt * 10);
      const u = 1 - this.blend;
      this.poss.x += this.from.x * u; this.poss.y += this.from.y * u; this.poss.z += this.from.z * u;
      this.m.rotation.x += this.spin * dt;
      for (let k = 0; k < TRAIL; k++) {
        const s = along(f, Math.max(0, this.wait - (k + 1) * 0.022), this.p3), r = 0.1 * (1 - k / TRAIL) * (this.wait > k * 0.022 ? 1 : 0);
        this.trail.setMatrixAt(k, this.mat.makeScale(r, r, r).setPosition(s.x, s.y, s.z));
      }
      this.trail.instanceMatrix.needsUpdate = true;
      if (incoming) {
        const early = f.T - this.wait;
        this.close.g.scale.setScalar(1 + clamp(early / 1.2, 0, 1) * 1.0);
        this.ring.tint(this.queued ? 0xffffff : Math.abs(early) <= VOLLEY.sharp * this.ease ? 0x6dffae : this.smashed ? 0xff7a40 : TEAL);
      }
    }
    const p = this.poss, g = this.floor(p.x, p.z);
    this.m.position.set(p.x, p.y, p.z); this.m.scale.setScalar(this.size);
    this.glow.position.copy(this.m.position); this.glow.material.opacity = this.size * 0.45;
    this.shadow.position.set(p.x, g + 0.06, p.z); this.shadow.scale.setScalar(this.size * clamp(1.3 - (p.y - g) * 0.1, 0.6, 1.3));
  }
}
