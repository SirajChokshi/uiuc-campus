import * as THREE from 'three/webgpu';
import type { SoundHandle } from '../../../audio/api.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Session } from '../../packs.ts';
import { Arena, Cast, toward } from '../../packs/quadlife/arena.ts';
import { div, DISPLAY, fade, PANEL, place, Popups, SANS, SHADE, tag } from '../../packs/quadlife/board.ts';
import { chimeFor, FAIR } from '../../packs/quadlife/recruit.ts';
import { BAD, Buffer, clamp, damp, ease, fmt, GOLDTXT, GOOD, rankOf } from '../../packs/quadlife/score.ts';
import type { Venue } from '../../packs/quadlife/venues.ts';
import { clock } from '../../store.ts';
import { asLead, standing } from '../../play-world/quad/venue.ts';
import { CLUBS } from '../../packs/quadlife/recruit.ts';
import { RIVALS, clubFor, CROWD_IDS, CROWDS, GRIPES, NO, PERKS, TAUNTS, type NewKind, type PerkId } from './kinds.ts';
import { icon, MARKS, type Look } from './marks.ts';
import { BOOTH, pilot, ROUND, Round, type Choice, type Event, type Move, type Visitor } from './round.ts';
import { furnish, raise } from './set.ts';
import { questWorld } from '../../play-world/index.ts';
import { keepLook } from '../persona.ts';
import { HOST, hostOf, judgeLook, rivalOf, standLook, visitorLook } from './people.ts';

type Tag = ReturnType<typeof tag>;
interface Body { v: Visitor; c: Cast; ui: Tag; shown: string; a: number; size: number; pop: number; sx: number; sy: number; shift: number; was: string }

const SKY = '#a9c8ff', FOE = '#ff8f7a';
const GLAD: Anim[] = ['high_five', 'receive', 'nod'];
const lookOf = (v: Visitor): Look => (v.mood !== 'keen' ? v.mood : v.deaf ? 'deaf' : v.crowd);
const HEAD = `font:italic 800 1.5em/1.1 ${DISPLAY};text-transform:uppercase`;

export class FairDay extends Arena {
  closing = 'That’s a wrap!';
  round: Round;
  get sheet() { return this.round; }
  get target() { return this.round.target; }
  club: ReturnType<typeof clubFor>;
  host: Cast | null;
  hostName = HOST;
  bodies: Body[] = [];
  waveT = 9;
  private foe: Cast | null = null; private judge: Cast | null = null;
  private pops: Popups; private ask: Tag; private askFor = ''; private askA = 0;
  private wave: THREE.Group; private waveM: THREE.MeshBasicNodeMaterial; private waveAt = [0, 0, 6];
  private pickRing: THREE.Group; private pickM: THREE.MeshBasicNodeMaterial[]; private mine: THREE.Group;
  private zone?: THREE.Group; private prey?: THREE.Group;
  private rings: { g: THREE.Group; mats: THREE.MeshBasicNodeMaterial[]; ui: Tag; fill?: HTMLElement }[] = [];
  private sheets: { m: THREE.Mesh; g: THREE.Group }[] = [];
  private furnish(id: PerkId) {
    const name = `perk:${id}`;
    if (this.field.getObjectByName(name)) return;
    const taken = this.field.children.filter((o) => o.name.startsWith('perk:')).length;
    const g = furnish(this, id, this.club.color), W = questWorld(this.s.ctx);
    g.name = name;
    if (taken) { g.position.z = [0, -5, 5, -10][taken % 4]; g.position.y = this.floor(g.position.x, g.position.z); }
    const at = this.at(g.position.x, g.position.z);
    if (!W.seen(at, 1.5)) return;
    g.visible = false;
    this.s.cleanup(W.unseen(at, () => { g.visible = true; }, 1.5));
  }
  override person(x: number, z: number, plain: Appearance, turn = 0, who?: string) {
    return super.person(x, z, keepLook(plain, { role: 'fair visitor', name: who }, this.s.ctx.services.characters), turn, who);
  }
  override roamers() { return this.bodies.map((b) => b.c); }
  override follows(c: Cast) { return c === this.foe || c === this.judge; }
  override lead(c: Cast) { return c === this.host ? 'host' : c === this.foe ? 'rival' : c === this.judge ? 'judge' : undefined; }
  private bar: HTMLElement; private barFor = ''; private barPop = 0; private top = 0;
  private word: HTMLElement; private wordT = 0;
  private side: HTMLElement; private roster: HTMLElement; private rosterFor = '';
  private bellCap: HTMLElement; private bellFill: HTMLElement; private capFor = '';
  private eBuf = new Buffer(0.25); private refused = 0; private said = 0; private stride = 0; private lastTick = 99;
  private hum?: SoundHandle; private humV = 0; private cheering = false; private taught = new Set<string>(); private beat = false;
  private faceAt: [number, number] | null = null; private faceT = 0;

  constructor(s: Session, venue: Venue, rng: () => number, attempt: number, kind: NewKind, force: Record<string, string> = {}) {
    super(s, venue, FAIR, rng);
    const R = (this.round = new Round(kind, rng, this.kit.fine ? 14 : 12, force));
    const was = standing() as (Arena & { club?: { name: string }; round?: Round }) | null;
    this.club = CLUBS.find((c) => c.name === was?.club?.name) ?? clubFor(attempt);
    const foe = RIVALS.find((r) => r.name === was?.round?.rival?.name || rivalOf(r).name === was?.round?.rival?.name);
    if (foe && R.rival) Object.assign(R.rival, foe);
    this.dressing = `${kind}:${this.club.name}`;
    this.readyFor = 2.6; this.stance = false;
    const k = this.kit, F = this.field;
    raise(this, R.info, this.club, R.rival ?? undefined).forEach((q, i) => {
      const c = this.person(q.x, q.z, standLook(q.club, i), toward(-q.side, 0));
      if (c) { c.rest = i % 2 ? 'talk' : 'idle'; c.set(c.rest); }
    });
    const host = hostOf(this.club, this.club.color, this.s.ctx.services.characters);
    this.hostName = host.name;
    if (this.s.plan?.finale?.[0] === HOST) this.s.plan.finale = [host.name, this.s.plan.finale[1]];
    this.host = asLead('host', () => this.person(-6.2, -2.1, host.look, toward(1, 0), host.name));
    this.host?.gesture('wave', 2.2);
    for (const v of R.crowd) {
      const c = this.person(v.x, v.z, visitorLook(v.crowd, 900 + v.i * 1777 + attempt * 31, this.club, R.rival), toward(0, v.dir));
      if (c) this.bodies.push({ v, c, ui: tag(this.ui.layer, 'text-align:center'), shown: '', a: 0, size: 1, pop: 0, sx: 0, sy: 0, shift: 0, was: 'away' });
    }
    if (R.rival) {
      const foe = R.rival, r = rivalOf(foe, this.s.ctx.services.characters); foe.name = r.name;
      this.foe = asLead('rival', () => this.person(foe.x, foe.z, r.look, toward(-1, 0), foe.name));
      if (this.foe) { this.foe.cheer = false; this.foe.rest = 'hands_on_hips'; this.foe.set(this.foe.rest); }
      this.prey = k.ring(0.95, 0xff5a3c, F, 0.14, 0.2).g; this.prey.visible = false;
    }
    if (R.judge) {
      const jd = R.judge; this.judge = asLead('judge', () => this.person(jd.x, jd.z, judgeLook(this.s.ctx.services.characters), toward(0, 1)));
      this.zone = k.ring(6, 0xa56bff, F, 0.16, 0.1).g; this.zone.visible = false;
    }
    if (kind === 'herd') { this.zone = k.ring(BOOTH.r, 0xf7bb45, F, 0.14, 0.22).g; this.zone.position.set(BOOTH.x, this.floor(BOOTH.x, BOOTH.z) + 0.07, BOOTH.z); }
    if (kind === 'wind') {
      const geo = k.keep(new THREE.BoxGeometry(0.42, 0.015, 0.56)), mat = k.keep(new THREE.MeshStandardNodeMaterial({ color: 0xfff6d8, emissive: 0x665522, roughness: 0.7 }));
      for (let i = 0; i < 5; i++) { const m = this.kit.mesh(geo, F, mat, false); m.visible = false; m.userData.mark = true; const g = k.ring(0.7, 0xffd75e, F, 0.1, 0.2).g; g.visible = false; this.sheets.push({ m, g }); }
    }
    for (let i = 0; i < 3; i++) {
      const r = k.ring(1.15, 0xffffff, F, 0.14, 0.3); r.g.visible = false;
      const ui = tag(this.ui.layer, 'text-align:center;white-space:normal'); ui.o.style.zIndex = '14';
      this.rings.push({ g: r.g, mats: this.mats(r.g), ui });
    }
    if (this.foe || this.judge || kind === 'herd') { this.label = tag(this.ui.layer, `text-align:center;font:italic 800 1.3em/1 ${DISPLAY};text-transform:uppercase;color:${this.foe ? FOE : this.judge ? '#d7b8ff' : GOLDTXT};text-shadow:${SHADE}`); this.label.o.style.zIndex = '12'; }

    this.ask = tag(this.ui.layer, 'transform:none;left:1.9em;bottom:.9em'); this.ask.o.style.zIndex = '15';
    this.pops = new Popups(this.ui.layer);
    const wave = k.ring(1, 0x7cc4ff, F, 0.05, 0); this.wave = wave.g; this.waveM = wave.mat; this.wave.visible = false;
    this.pickRing = k.ring(0.6, 0xffffff, F, 0.1, 0).g; this.pickRing.visible = false; this.pickM = this.mats(this.pickRing);
    this.mine = k.ring(0.48, 0xffffff, F, 0.07, 0).g; this.mine.visible = false;

    this.side = div(this.ui.layer, 'position:absolute;right:clamp(10px,2.6vmin,48px);top:27%;width:15em;display:grid;gap:.6em');
    const bell = div(this.side, `padding:.6em .8em;${PANEL}`);
    this.bellCap = div(bell, 'display:flex;gap:.6em;align-items:center;font-weight:600');
    this.bellFill = div(div(bell, 'margin-top:.5em;height:.35em;border-radius:.2em;background:#ffffff26;overflow:hidden'), `height:100%;transform-origin:left;background:${SKY}`);
    this.roster = div(this.side, `padding:.6em .8em;${PANEL};display:grid;gap:.45em;color:#dfe4eb`);
    this.bar = div(this.ui.layer, `position:absolute;left:50%;transform:translateX(-50%);top:calc(clamp(10px,2.6vmin,48px) + 7.8em);display:flex;align-items:center;gap:.7em;padding:.4em 1em;${PANEL};font-weight:600;white-space:nowrap`);
    this.word = div(this.ui.layer, `position:absolute;left:0;right:0;text-align:center;font:600 1.2em ${SANS};text-shadow:${SHADE};opacity:0;z-index:30`);
    this.ui.setSide(clock(ROUND.seconds));
    this.ui.setNote(this.club.name);
    this.status = R.info.name;
    this.ui.moveCall('32%');
  }
  private label?: Tag;
  private labelFor = '';
  private mats(g: THREE.Group) { return g.children.map((m) => (m as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>).material); }

  pilot(): Move { return pilot(this.round); }

  arrive() {
    const [bx, bz] = this.me;
    this.hold(clamp(bx, -3.5, 3.5), clamp(bz, -ROUND.edge, ROUND.edge), 0);
    this.synth.warm(['bell', 'brass', 'tuba']);
    this.ui.shout(this.round.info.name, `${this.club.name} · ${this.round.info.goal}`, GOLDTXT, 2.6);
    this.hum = this.loop('amb_crowd', 0, this.world(0, 1.5, 0));
  }
  begin() {
    this.sfx('countdown_go', 0.7); this.rumble(0.25, 120); this.music(0.4, 'drive');
    const [x, z] = this.me;
    this.round.start(x, z);
    this.hear();
  }

  private drive(dt: number) {
    const b = this.body, i = this.s.ctx.input;
    if (!b) return;
    const live = this.phase !== 'over', ux = live ? i.axis('left', 'right') : 0, uz = live ? -i.axis('back', 'forward') : 0;
    if (b.v > 0 && ux * -Math.sin(b.turn) + uz * -Math.cos(b.turn) < -0.7) b.v = 0.4;
    b.steer(ux, uz, this.round.run, dt, ROUND.half, ROUND.edge);
    if ((this.stride += b.v * dt) > 1.7) { this.stride = 0; this.sfx('step_grass', 0.5, this.vary(0.08)); }
    if (this.faceAt && (this.faceT -= dt) > 0 && b.v < 1) b.face(this.faceAt[0], this.faceAt[1], dt * 2);
  }

  override idle(dt: number) {
    this.round.mill(dt);
    if (super.settled) this.drive(dt);
    this.hints();
  }
  private hints() {
    const R = this.round;
    if (R.choice) this.ui.keys(['WASD', 'Step into a ring to choose']);
    else if (R.train.length && !R.delivered) this.ui.keys(['WASD', 'Lead them to the gold ring'], ['E', 'Sign them up there']);
    else if (this.phase === 'ready' || R.t < 12) this.ui.keys(['WASD', 'Move'], ['E', R.kind === 'herd' ? 'Invite along' : 'Recruit'], ['Space', 'Ring the bell']);
    else this.ui.keys();
  }

  play(dt: number) {
    this.drive(dt);
    if (this.phase !== 'play') { if (!this.cheering) this.round.mill(dt); return; }
    const R = this.round, [x, z] = this.me;
    this.refused -= dt; this.eBuf.tick(dt);
    R.tick(dt, x, z);
    if (!R.over) {
      if (this.hit('jump') && !R.choice && !R.ring()) this.refuse(`Bell ready in ${R.cool.toFixed(1)}s`);
      if (this.hit('interact')) {
        if (R.target) { this.faceAt = [R.target.x, R.target.z]; this.faceT = 0.5; }
        if (!R.act()) {
          if (R.choice) this.refuse('Step into one of the rings');
          else if (R.stun > 0) this.refuse('Off balance…');
          else if (R.pause > 0 || R.crowd.some((v) => R.wanted(v) && Math.hypot(v.x - x, v.z - z) < R.reach + 1.2)) this.eBuf.push();
          else { this.refuse('Nobody in reach'); this.emote('shrug', 0.5, true); }
        }
      } else if (this.eBuf.on && R.target && R.wanted(R.target) && R.pause <= 0) { this.eBuf.clear(); R.act(); }
    }
    this.hear();
    const sec = Math.ceil(R.left);
    if (sec !== this.lastTick) {
      this.lastTick = sec;
      this.ui.setSide(clock(Math.max(0, sec)), sec <= 10);
      if (sec <= 5 && sec > 0) { this.sfx('timer_tick', 0.6 + (5 - sec) * 0.08); this.rumble(0.1, 50); }
      if (sec === 10) { this.ui.shout('10 seconds', this.points < FAIR.bronze ? `${fmt(FAIR.bronze - this.points)} more for bronze` : 'Last chance', this.points < FAIR.bronze ? BAD : '#fff', 1.4); this.music(0.85, 'drive'); }
    }
    if (R.target?.deaf) this.teach('deaf', 'Headphones on', `Press ${this.ui.key('Space')} to ring your bell`, SKY);
    this.status = `${R.signed} signed up`;
    this.ui.setNote(`${R.signed} sign-up${R.signed === 1 ? '' : 's'}  ·  Streak ${R.streak}${R.mult > 1 ? `  ·  ×${R.mult}` : ''}`, R.stun > 0 ? BAD : R.mult >= 2 ? GOLDTXT : undefined);
    this.hints();
    if (R.over) { this.sfx('buzzer', 0.6); this.finish('', 'Fair’s over'); }
  }

  private refuse(t: string) {
    if (this.refused > 0) return;
    this.refused = 0.5; this.sfx('error', 0.3, this.vary(0.05)); this.rumble(0.12, 50); this.say(t, '#dfe4eb');
  }
  private say(t: string, color: string, secs = 1.4) { this.word.textContent = t; this.word.style.color = color; this.wordT = secs; }
  private teach(id: string, big: string, small: string, color: string) {
    if (this.taught.has(id)) return;
    this.taught.add(id); this.ui.shout(big, small, color, 1.8);
  }
  private head(o: { x: number; z: number }, up = 2.3) { return this.world(o.x, this.floor(o.x, o.z) + up, o.z); }
  private of(v: Visitor) { return this.bodies[v.i]; }
  private fanfare() { [392, 523, 659, 784].forEach((hz, i) => this.synth.hit('brass', 0.26, i * 0.1, hz)); }
  private chime() { if (!this.synth.hit('bell', 0.32, 0, chimeFor(this.round.streak))) this.sfx('collect', 0.5); }
  private bank() { const note = this.award(this.round.score); if (note) this.say(`${note} ${fmt(this.points)} points`, GOLDTXT, 1.8); }

  private hear() {
    const R = this.round;
    for (const e of R.events.splice(0)) this.show(e);
    this.bank();
  }

  private show(e: Event) {
    const R = this.round;
    switch (e.k) {
      case 'choose':
        this.barPop = 1;
        this.sfx('paper', 0.7); this.host?.gesture('point', 1.2);
        e.c.options.forEach((o, i) => {
          const r = this.rings[i];
          for (const m of r.mats) m.color.set(o.tint);
          r.g.position.set(o.x, this.floor(o.x, o.z) + 0.08, o.z);
          r.ui.i.replaceChildren();
          const card = div(r.ui.i, `width:${e.c.options.length > 2 ? 11.5 : 14}em;padding:.55em .7em;margin-bottom:.4em;${PANEL};background:rgba(11,15,23,.9);border-bottom:.3em solid ${o.color}`);
          div(card, '').innerHTML = `<div style="display:flex;gap:.5em;align-items:center;justify-content:center">${o.crowd ? `<div>${icon(o.crowd, 2)}</div>` : ''}<span style="${HEAD};font-size:1.6em">${o.title}</span></div><div style="margin-top:.3em;color:${GOOD};font-weight:600">${o.gain}</div><div style="margin-top:.15em;color:${e.c.kind === 'perk' && o.id !== 'keep' ? BAD : '#c3cbd6'}">${o.cost}</div>`;
          r.fill = div(div(card, 'margin-top:.4em;height:.3em;background:#ffffff26;border-radius:.2em;overflow:hidden'), `height:100%;transform-origin:left;transform:scaleX(0);background:${o.color}`);
        });
        return;
      case 'chose': {
        const o = e.o;
        this.sfx('unlock_reward', 0.4); this.rumble(0.3, 150); this.barPop = 1;
        if (o.crowd) {
          this.ui.shout(`${o.title} it is!`, R.picks.length === 1 ? R.info.goal : CROWDS[o.crowd].blurb, GOOD, 1.5);
          this.emote('wave', 0.8, true);
        } else if (o.id === 'keep') { this.say('Budget saved. The treasurer weeps with joy.', '#dfe4eb', 2.2); this.sfx('coins', 0.5); }
        else {
          const p = PERKS[o.id as PerkId];
          this.ui.shout(p.name, p.line, GOLDTXT, 1.8); this.sfx('cash', 0.5);
          this.furnish(p.id);
          this.host?.gesture('cheer_pump', 1.4);
        }
        return;
      }
      case 'sign': {
        const b = this.of(e.v), big = e.v.mood === 'star', g = big ? 'cheer_jump' : GLAD[this.said % GLAD.length];
        b?.c.halt(); b?.c.gesture(g, big ? 1 : 0.65, false);
        this.emote(g === 'high_five' ? 'high_five' : 'handoff', 0.45, true);
        this.sfx('paper', 0.5, this.vary(0.1)); this.chime(); this.rumble(big ? 0.5 : 0.15, big ? 200 : 70);
        this.s.ctx.services.feedback?.cue?.('pickup', { at: this.head(e.v, 1.2), only: ['fx'], strength: big ? 0.9 : 0.5, color: big ? GOLDTXT : GOOD });
        const yes = CROWDS[e.v.crowd].yes, line = big ? 'I’ll bring my friends!' : e.note || (this.said % 3 === 0 ? yes[(this.said / 3) % yes.length] : '');
        this.pops.add(this.head(e.v), `+${e.points}`, big || e.note ? GOLDTXT : GOOD, line);
        this.said++; this.barPop = 0.6;
        if (e.note === 'Snatched!' && R.rival) { this.foe?.gesture('shake_head', 0.8, true); this.pops.add(this.head(R.rival, 2.6), GRIPES[R.snatched % GRIPES.length], FOE, '', false); this.accent(0.25); }
        if (big) { this.burst('confetti', this.head(e.v, 2.2), { count: 24, scale: 0.7 }); this.sfx('cheer', 0.35); this.accent(0.4); this.host?.gesture('cheer_pump', 1.5); }
        else if (this.said % 3 === 0) this.host?.gesture('clap', 1.2);
        return;
      }
      case 'join': {
        const yes = CROWDS[e.v.crowd].yes;
        this.of(e.v)?.c.gesture('nod', 0.6, true); this.emote('wave', 0.5, true);
        this.synth.hit('bell', 0.3, 0, chimeFor(R.train.length + 1)); this.rumble(0.15, 70); this.barPop = 0.6;
        this.pops.add(this.head(e.v), `${R.train.length} along`, GOOD, this.said++ % 3 === 0 ? yes[this.said % yes.length] : '');
        if (R.train.length === 3) this.teach('herd', 'Quite a crowd', 'Sign them all up in the gold ring at your booth', GOLDTXT);
        return;
      }
      case 'drop': this.pops.add(this.head(e.v), 'Gotta go!', BAD, '', false); this.sfx('error', 0.3); return;
      case 'deliver':
        for (const b of this.bodies) if (b.was === 'follow') b.c.gesture('cheer', 0.8, false);
        this.pops.add(this.here3(2.4), `+${e.points}`, GOLDTXT, `${e.n} new member${e.n > 1 ? 's' : ''}`);
        this.chime(); this.sfx('cheer', 0.2 + e.n * 0.08); this.rumble(0.2 + e.n * 0.08, 160); this.barPop = 1;
        this.burst('confetti', this.head(BOOTH, 2.4), { count: 8 + e.n * 6, scale: 0.7 });
        this.host?.gesture('cheer_jump', 1.2);
        if (e.n >= 4) { this.ui.shout('Full house!', `${e.n} at once`, GOLDTXT, 1.3); this.accent(0.35); this.fanfare(); }
        return;
      case 'nope':
        this.of(e.v)?.c.gesture('shake_head', 0.9, true); this.emote('apologize', 0.7, true);
        this.sfx('error', 0.6); this.rumble(0.45, 180); this.accent(0.35);
        this.pops.add(this.head(e.v), NO[(e.v.i + this.said++) % NO.length], BAD, '', false);
        if (e.lost >= 5) this.ui.shout('Streak lost', `${e.lost} in a row`, BAD, 1.1);
        return;
      case 'deaf': { const b = this.of(e.v); if (b) b.pop = 1; this.refuse(`Ring the bell (${this.ui.key('Space')})`); return; }
      case 'ring':
        this.waveAt = [e.x, e.z, e.r]; this.waveT = 0; this.emote('wave', 0.8, true);
        if (!e.n) { this.sfx('bike_bell', 0.35, 1.1); this.say('Nobody to stop in range', SKY); return; }
        this.sfx('bike_bell', 0.9, this.vary(0.04)); this.rumble(0.25, 140); this.taught.add('deaf');
        for (const b of this.bodies) if (b.v.state === 'stop' && b.was === 'walk') { b.pop = 1; b.c.gesture('startle', 0.5, true); }
        if (e.n > 1) this.pops.add(this.here3(2.3), `${e.n} listening!`, SKY);
        return;
      case 'star':
        this.teach('star', 'Club hopper!', 'Catch them. They count for three', GOLDTXT);
        this.synth.hit('bell', 0.25, 0, 1568); this.synth.hit('bell', 0.2, 0.09, 2093);
        return;
      case 'won': {
        const c = CROWDS[e.crowd];
        this.ui.shout(`${c.name} won over!`, `+${e.points} · ${c.perk}`, GOLDTXT, 1.8);
        this.fanfare(); this.sfx('applause', 0.4); this.burst('confetti', this.here3(2.4), { count: 30, scale: 0.8 }); this.host?.gesture('cheer_jump', 1.5);
        return;
      }
      case 'half': this.ui.shout(R.info.half[0], R.info.half[1], GOLDTXT, 1.6); this.sfx('cheer', 0.25, 1.08); this.music(0.65, 'drive'); return;
      case 'poach':
        this.of(e.v)?.c.gesture('nod', 0.8, false); this.foe?.gesture('cheer_pump', 0.8, true);
        this.pops.add(this.head(R.rival!), 'Poached!', FOE, TAUNTS[R.rival!.signed % TAUNTS.length]);
        if (!this.synth.hit('tuba', 0.3, 0, 98)) this.sfx('error', 0.35);
        this.barPop = 0.6;
        return;
      case 'daze': this.foe?.gesture('startle', 0.8, false); this.pops.add(this.head(R.rival!, 2.6), 'My ears!', FOE, '', false); return;
      case 'gust':
        this.ui.shout('Gust!', 'Grab the flyers. Sign-ups pay less while they’re loose', SKY, 1.8);
        this.sfx('gust', 0.9); this.sfx('paper', 0.8, 0.8); this.rumble(0.3, 250); this.accent(0.3);
        this.burst('leaves', this.here3(1.5), { count: 20, scale: 1.2 }); this.host?.gesture('gasp', 1);
        return;
      case 'flyer': this.sfx('paper', 0.7, this.vary(0.1)); this.synth.hit('bell', 0.25, 0, chimeFor(6 - R.loose)); this.pops.add(this.head(e.f, 1.4), `+${e.points}`, SKY); this.rumble(0.1, 50); return;
      case 'swept': this.ui.shout('Every flyer saved!', `+${e.points}`, GOLDTXT, 1.3); this.fanfare(); this.host?.gesture('clap', 1.4); return;
      case 'order': this.say(`Council order: ${e.o.text} · +${e.o.prize}`, '#d7b8ff', 2.4); this.sfx('paper', 0.7); this.barPop = 1; return;
      case 'filled': this.ui.shout('Order filled!', `+${e.o.prize}`, GOLDTXT, 1.4); this.fanfare(); this.sfx('applause', 0.35); this.host?.gesture('cheer_pump', 1.4); return;
      case 'lapsed': this.say('The council moved on. Next order coming.', BAD, 2); this.synth.hit('tuba', 0.3, 0, 98); return;
      case 'judge': this.ui.shout('Here comes the judge', 'Sign up several people inside the purple ring', '#d7b8ff', 1.8); this.sfx('ooh', 0.4); return;
      case 'judged':
        if (e.points) { this.ui.shout(e.seen >= 4 ? 'The judge is impressed' : 'The judge nods politely', `+${e.points}`, GOLDTXT, 1.5); this.sfx('applause', 0.4); this.judge?.gesture('clap', 1.5); }
        else { this.say(e.seen ? 'The judge wanted to see more.' : 'The judge saw nothing. Awkward.', BAD, 2); this.judge?.gesture('shrug', 1.2); }
        return;
      case 'verdict':
        this.beat = e.won;
        if (e.won) { this.closing = `You beat ${R.rival!.name}!`; if (this.foe) { this.foe.rest = 'idle'; this.foe.gesture('shake_head', 1.5); } }
        else { this.closing = `${R.rival!.name} out-recruited you`; if (this.foe) this.foe.cheer = true; }
        return;
      default: { const never: never = e; void never; }
    }
  }

  override summary() {
    const R = this.round;
    return `${fmt(this.points)} points · ${R.signed} members${R.rival ? ` · ${R.rival.name} ${R.rival.signed}` : ''}`;
  }
  override finish(lost = '', title = 'Time!') {
    if (this.phase !== 'play') return;
    const R = this.round, r = rankOf(this.points, FAIR), who = this.s.plan.finale?.[0] ?? this.hostName;
    this.s.plan.finale = [who, R.rival && !this.beat ? `${R.rival.name} ${R.rival.signed === R.signed ? 'tied us' : 'edged us out'}. We’ll get them next time. With better snacks.` : R.info.bye[r === 3 ? 0 : 1]];
    super.finish(lost, title);
    this.cheering = !lost && r > 0;
  }

  private catching = new Set<Cast>();
  private follow(c: Cast, o: { x: number; z: number; v: number }, dt: number, look?: [number, number]) {
    const dx = o.x - c.x, dz = o.z - c.z, far = Math.hypot(dx, dz);
    if (far > 1.2 || (this.catching.has(c) && far > 0.2)) { this.catching.add(c); c.go(o.x, o.z, 3, dt, { through: true }); return; }
    this.catching.delete(c);
    c.x = o.x; c.z = o.z; c.y = this.floor(o.x, o.z); c.v = o.v;
    if (o.v > 0.2 && Math.hypot(dx, dz) > 1e-4) { c.faceTo(toward(dx, dz), dt, 9); c.set(o.v > 2.6 ? 'run' : 'walk', Math.max(0.5, o.v)); }
    else { if (c.moving) c.halt(); if (look) c.face(look[0], look[1], dt * 1.5); }
  }

  view(dt: number) {
    const R = this.round, me = this.me, live = this.phase === 'play';
    if (this.phase === 'walk') {
      R.mill(dt);
      for (const b of this.bodies) if (Math.hypot(b.c.x - b.v.x, b.c.z - b.v.z) > 1) { b.v.x = b.c.x; b.v.z = b.c.z; }
    }
    for (const b of this.bodies) {
      const v = b.v;
      if (this.cheering) { b.c.face(me[0], me[1], dt); continue; }
      const foe = R.rival?.prey === v ? R.rival : null;
      this.follow(b.c, v, dt, v.state === 'away' ? undefined : foe ? [foe.x, foe.z] : me);
      b.was = v.state;
    }
    if (this.foe && R.rival) this.follow(this.foe, live && !R.choice ? R.rival : { x: R.rival.x, z: R.rival.z, v: 0 }, dt, R.rival.prey ? [R.rival.prey.x, R.rival.prey.z] : me);
    if (this.judge && R.judge) this.follow(this.judge, live && !R.choice ? R.judge : { x: R.judge.x, z: R.judge.z, v: 0 }, dt, me);
    if (this.hum && this.humV < 1) { this.humV = Math.min(1, this.humV + dt * 0.5); this.hum.setVolume(0.45 * this.humV); }
    const b = this.body;
    if (b) {
      const C = live ? R.choice : null, cx = b.x * 0.4, cz = C ? clamp((b.z + C.options[0].z) / 2 + 1.5, -6, 7) : clamp(b.z * 0.6 + 0.5, -4.5, 6.5);
      this.shot(cx, b.y + 9, cz + 10, cx, b.y + 0.5, cz - 2.8, 4, dt);
      this.mine.visible = true; this.mine.position.set(b.x, b.y + 0.05, b.z);
    }
    if (!this.ui.shown && this.phase === 'walk') return;
    this.props(dt);
    this.panels(dt);
  }

  private props(dt: number) {
    const R = this.round, live = this.phase === 'play', t = R.target, C = live ? R.choice : null;
    this.pickRing.visible = !!t;
    if (t) { this.pickRing.position.set(t.x, this.floor(t.x, t.z) + 0.07, t.z); for (const m of this.pickM) m.color.set(MARKS[lookOf(t)].col); }
    this.waveT += dt;
    const w = this.waveT / 0.55;
    this.wave.visible = w < 1;
    if (w < 1) { const [x, z, r] = this.waveAt; this.wave.position.set(x, this.floor(x, z) + 0.1, z); this.wave.scale.setScalar(0.5 + (r - 0.5) * (1 - (1 - w) ** 2)); this.waveM.opacity = 0.9 * (1 - w); }
    this.rings.forEach((r, i) => {
      r.g.visible = !!C?.options[i];
      if (C?.options[i]) r.g.scale.setScalar(C.at === i ? 1 - 0.25 * (C.dwell / ROUND.dwell) : 1 + Math.sin(this.s.ctx.time * 5 + i) * 0.05);
    });
    if (this.prey) {
      const p = live && !C ? R.rival?.prey : null;
      this.prey.visible = !!p;
      if (p) { this.prey.position.set(p.x, this.floor(p.x, p.z) + 0.08, p.z); this.prey.scale.setScalar(1.3 - 0.6 * clamp(R.rival!.pitch / 1.1, 0, 1)); }
    }
    if (this.zone) {
      if (R.judge) { this.zone.visible = live && !C && R.judge.on; this.zone.position.set(R.judge.x, this.floor(R.judge.x, R.judge.z) + 0.08, R.judge.z); }
      else { this.zone.visible = live && !C; this.zone.scale.setScalar(R.train.length ? 1 + Math.sin(this.s.ctx.time * 6) * 0.06 : 1); }
    }
    this.sheets.forEach((s, i) => {
      const f = live ? R.flyers[i] : undefined;
      s.m.visible = !!f && f.t > 0 && f.got < 0.3; s.g.visible = !!f && f.t > 0.6 && f.got < 0;
      if (!f || !s.m.visible) return;
      const u = ease(f.t / 1.1), x = f.fx + (f.x - f.fx) * u, z = f.fz + (f.z - f.fz) * u, y = this.floor(x, z);
      s.m.position.set(x, y + 0.12 + (1 - u) * 0.8 + Math.sin(u * Math.PI) * 1.6 + Math.max(0, f.got) * 3, z);
      s.m.rotation.set(u < 1 ? f.t * 9 : 0.1 * Math.sin(f.t * 8), f.t * (u < 1 ? 6 : 0.8) + i, 0);
      s.m.scale.setScalar(f.got > 0 ? Math.max(0.01, 1 - f.got / 0.3) : clamp(f.life * 2, 0.01, 1));
      s.g.position.set(f.x, y + 0.07, f.z);
    });
  }

  private barText(): string {
    const R = this.round;
    if (R.choice) return `<span style="${HEAD}">${R.choice.title}</span><span>${R.choice.kind === 'court' ? 'Worth 50% more' : 'Spend points or save them'}</span><span style="color:#a3adbb">${Math.ceil(R.choice.left)}</span>`;
    const court = R.courted ? `${icon(R.courted, 1.8, GOLDTXT)}<span>${CROWDS[R.courted].name} ×${ROUND.court}</span><span style="color:#ffffff40">|</span>` : '';
    switch (R.kind) {
      case 'rival': return `${court}<span style="${HEAD};color:${GOOD}">You ${R.signed}</span><span style="color:#a3adbb">vs</span><span style="${HEAD};color:${FOE}">${R.rival!.signed} ${R.rival!.name}</span>`;
      case 'herd': return court + (R.train.length ? `<span style="${HEAD};color:${GOLDTXT}">${R.train.length} following</span><span>Booth pays ${fmt(R.haul)}</span>` : '<span>Invite people, then lead them to your booth</span>');
      case 'wind': return court + (R.loose ? `<span style="${HEAD};color:${SKY}">${R.loose} flyer${R.loose > 1 ? 's' : ''} loose</span><span style="color:${BAD}">Sign-ups −30%</span>` : '<span>All flyers safe</span>');
      case 'judges': {
        const o = R.order;
        if (!o) return `${court}<span>Next order coming…</span>`;
        return court + '<span style="color:#d7b8ff">Order</span>' + CROWD_IDS.filter((c) => o.need[c]).map((c) => `${icon(c, 1.6)}<span style="color:${o.got[c] >= o.need[c]! ? GOOD : '#fff'}">${o.got[c]}/${o.need[c]}</span>`).join('') + `<span style="color:${GOLDTXT}">+${o.prize}</span><span style="color:${o.left < 5 ? BAD : '#a3adbb'}">${Math.ceil(o.left)}s</span>`;
      }
      default: { const never: never = R.kind; return never; }
    }
  }

  private panels(dt: number) {
    const R = this.round, t = R.target, home = R.atBooth;
    this.askA = clamp(this.askA + (t || home ? dt * 12 : -dt * 8), 0, 1); fade(this.ask.o, this.askA);
    if (t || home) {
      const k = !t ? 'E' : t.deaf ? 'Space' : t.mood === 'nope' ? '' : 'E';
      const verb = !t ? `Sign up ${R.train.length} · ${fmt(R.haul)}` : t.deaf ? 'Ring bell' : !k ? 'Not interested' : R.kind === 'herd' ? 'Invite along' : `Recruit · ${R.worth(t)}`, sig = verb + this.ui.key(k);
      if (sig !== this.askFor) { this.askFor = sig; this.ask.i.innerHTML = `<div style="display:flex;gap:.45em;align-items:center;padding:.25em .65em .25em ${k ? '.25em' : '.65em'};min-height:1.5em;${PANEL};font:600 1em ${SANS};color:${k ? '#f4f6f9' : BAD}">${k ? this.ui.cap(k) : ''}<span>${verb}</span></div>`; }
    }
    const html = this.barText();
    if (html !== this.barFor) { this.barFor = html; this.bar.innerHTML = html; }
    this.barPop = Math.max(0, this.barPop - dt * 4);
    this.bar.style.transform = `translateX(-50%) scale(${(1 + 0.08 * this.barPop).toFixed(3)})`;
    this.bar.style.top = `${this.ui.panel.offsetTop + this.ui.panel.offsetHeight + 6}px`;
    this.top = this.bar.offsetTop + this.bar.offsetHeight;
    this.wordT = Math.max(0, this.wordT - dt); this.word.style.top = `${this.top + 6}px`; fade(this.word, this.wordT * 3);
    if (this.phase === 'over') { fade(this.bar, (this.t - 2) * 3.4); fade(this.side, (this.t - 2) * 3.4); }

    const cap = this.ui.key('Space');
    if (cap !== this.capFor) { this.capFor = cap; this.bellCap.innerHTML = `${this.ui.cap('Space')}<span>${R.has('megaphone') ? 'Megaphone' : 'Recruiting bell'}</span>`; }
    this.bellFill.style.transform = `scaleX(${clamp(1 - R.cool / R.cooldown, 0, 1).toFixed(3)})`;

    const sig = `${CROWD_IDS.map((c) => R.buzz[c])}${R.courted}${[...R.perks]}`;
    if (sig !== this.rosterFor) {
      this.rosterFor = sig; this.capFor = '';
      this.roster.innerHTML = CROWD_IDS.map((c) => {
        const won = R.won.has(c), n = Math.min(ROUND.buzz, R.buzz[c]), on = won || c === R.courted;
        return `<div style="display:grid;grid-template-columns:1.7em 1fr;gap:.6em;align-items:center;opacity:${on || !R.courted ? 1 : 0.55}">${icon(c, 1.7, c === R.courted ? GOLDTXT : '#f4f6f9')}<div><div style="display:flex;justify-content:space-between;font-weight:600;color:${c === R.courted ? GOLDTXT : '#dfe4eb'}"><span>${CROWDS[c].name}</span><span>${won ? '✓' : `${n}/${ROUND.buzz}`}</span></div><div style="height:.3em;margin-top:.2em;background:#ffffff26;border-radius:.2em;overflow:hidden"><div style="height:100%;width:${(100 * n) / ROUND.buzz}%;background:${won ? GOLDTXT : CROWDS[c].color}"></div></div></div></div>`;
      }).join('') + `<div style="display:flex;gap:.6em;align-items:center;color:#a3adbb">${icon('nope', 1.3)}<span>Avoid, breaks streak</span></div>`
        + [...R.perks].map((p) => `<div style="color:${GOLDTXT};font-weight:600">★ ${PERKS[p].name}</div>`).join('');
    }
  }

  private pin(o: HTMLElement, x: number, y: number, z: number) {
    const p = this.screen(this.world(x, this.floor(x, z) + y, z));
    place(o, { x: clamp(p.x, 0.1, 0.9), y: clamp(p.front ? p.y : 0.9, this.top / innerHeight + 0.08, 0.9), on: true });
  }

  override overlay(dt: number) {
    if (this.phase === 'walk') return;
    const R = this.round, live = this.phase === 'play', C = live ? R.choice : null;
    this.marks(dt);
    this.pops.tick(dt, (q) => this.screen(q));
    this.rings.forEach((r, i) => {
      const o = C?.options[i]; fade(r.ui.o, o ? 1 : 0);
      if (!o) return;
      const p = this.screen(this.world(o.x, this.floor(o.x, o.z) + 0.3, o.z - 1.1)), mid = this.screen(this.world(0, this.floor(0, o.z), o.z)).x, n = C!.options.length;
      const w = (r.ui.i.firstElementChild as HTMLElement).offsetWidth / innerWidth + 0.012, o0 = C!.options[0], far = (mid - this.screen(this.world(o0.x, this.floor(o0.x, o0.z), o0.z)).x) / ((n - 1) / 2), off = (i - (n - 1) / 2) * Math.max(w, far);
      place(r.ui.o, { x: clamp(mid, w * n / 2, 1 - w * n / 2) + off, y: clamp(p.y, this.top / innerHeight + 0.24, 0.9), on: true });
      if (r.fill) r.fill.style.transform = `scaleX(${i === C!.at ? clamp(C!.dwell / ROUND.dwell, 0, 1) : 0})`;
    });
    if (this.label) {
      let at: { x: number; z: number } | null = null, text = '';
      if (live && !C) {
        if (R.rival) { at = R.rival; text = R.rival.name; }
        else if (R.judge?.on) { at = R.judge; text = `Judge · ${R.judge.seen}`; }
        else if (R.train.length) { at = BOOTH; text = `Booth +${fmt(R.haul)}`; }
      }
      fade(this.label.o, at ? 1 : 0);
      if (at) { if (text !== this.labelFor) { this.labelFor = text; this.label.i.textContent = text; } this.pin(this.label.o, at.x, at === BOOTH ? 0.6 : 0, at === BOOTH ? at.z : at.z + 1.2); }
    }
    const t = R.target ? this.of(R.target) : undefined;
    if (R.atBooth) this.pin(this.ask.o, BOOTH.x, 1.6, BOOTH.z);
    if (t) place(this.ask.o, { x: t.sx / innerWidth, y: (t.sy - t.shift) / innerHeight, on: t.sy > -innerHeight });
  }

  private marks(dt: number) {
    const R = this.round, W = innerWidth, H = innerHeight, list: Body[] = [], gap = Math.max(30, H * 0.055);
    for (const b of this.bodies) {
      const v = b.v, tail = v.state === 'follow' && !R.choice, show = this.phase === 'play' && (R.open(v) || tail);
      b.a = clamp(b.a + (show ? dt * 4 : -dt * 7), 0, 1);
      if (b.a <= 0) { fade(b.ui.o, 0); continue; }
      const on = v === R.target, hot = v.mood === 'keen' && v.crowd === R.courted, fought = R.rival?.prey === v;
      if (show) {
        const key = lookOf(v), sig = `${key}${on}${hot}${fought}${tail}`;
        if (sig !== b.shown) {
          b.shown = sig;
          b.ui.i.innerHTML = icon(key, tail ? 1.3 : 2.3, tail ? GOOD : fought ? '#ff5a3c' : hot ? GOLDTXT : '#f4f6f9') + '<div style="width:0;height:0;margin:-.05em auto 0;border:.4em solid transparent;border-top-color:#f4f6f9;border-bottom:0"></div>';
          b.ui.o.style.zIndex = on ? '10' : key === 'star' || hot ? '5' : '1';
        }
      }
      const p = this.screen(this.world(b.c.x, b.c.y + b.c.c.height + 0.35, b.c.z));
      b.sx = p.x * W; b.sy = p.y * H;
      if (v.mood !== 'nope') { if (!p.front) { b.sx = W / 2; b.sy = H; } b.sx = clamp(b.sx, W * 0.1, W * 0.9); b.sy = clamp(b.sy, this.top + gap, H * 0.88); }
      else if (!p.on) b.sy = -999;
      list.push(b);
    }
    list.sort((a, b) => (b.v === R.target ? 1 : 0) - (a.v === R.target ? 1 : 0) || b.sy - a.sy);
    list.forEach((b, i) => {
      const v = b.v;
      let y = b.sy;
      for (let pass = 0; pass < 2; pass++) for (let j = 0; j < i; j++) { const o = list[j], oy = o.sy - o.shift; if (Math.abs(o.sx - b.sx) < gap && Math.abs(oy - y) < gap) y = oy - gap; }
      b.shift += (clamp(b.sy - y, -gap * 2, gap * 2) - b.shift) * damp(12, dt);
      const far = clamp(1.1 - Math.max(0, this.me[1] - v.z) * 0.025, 0.8, 1.1);
      const want = v === R.target ? 1.25 : v.mood === 'star' ? 1.25 + Math.sin(this.s.ctx.time * 8) * 0.08 : v.mood === 'nope' ? far * 0.8 : v.crowd === R.courted ? far + 0.12 : far * 0.92;
      b.size += (want - b.size) * damp(16, dt); b.pop = Math.max(0, b.pop - dt * 4);
      const due = v.state === 'stop' ? v.wait : v.state === 'walk' && v.mood !== 'nope' ? v.life : 9, blink = due < 1.6 && R.rival?.prey !== v ? 0.6 + 0.4 * Math.cos(due * 12) : 1;
      place(b.ui.o, { x: b.sx / W, y: (b.sy - b.shift) / H, on: b.sy > -H });
      fade(b.ui.o, b.a * blink);
      b.ui.i.style.transform = `translateX(-50%) scale(${(b.size * (0.6 + 0.4 * ease(b.a)) * (1 + 0.35 * b.pop)).toFixed(3)})`;
    });
  }
}
