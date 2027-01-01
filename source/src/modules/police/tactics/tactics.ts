
import type { XZ } from '../../../core/data.ts';
import { slideKey, tipKey } from '../keys-drive/tips.ts';
import { kneel } from '../bugenter/pullout.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { Wind } from '../nreact/wind.ts';
import { Callout } from '../npolice/callout.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Crews, Pursuer } from '../crew.ts';
import { juked } from '../bugactors/juked.ts';
import type { CueName } from '../../feedback/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { Temper } from '../npolice/temper.ts';
import type { ChaseOptions, ChaseStatus, Crime, Tactic } from '../api.ts';
import { Cover } from '../bugactors/cover.ts';
import { GETAWAY, LEVEL_TEXT } from '../chatter.ts';
import { driverOf, shownBy, suspectGender } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import { FootCops } from '../footcops/index.ts';
import { GRIP, Lunge } from '../bugactors/lunge.ts';
import type { DriveGoal } from '../driver.ts';
import { clamp, dist, isStreet, laneOf, Path, type Snap } from '../nav.ts';
import { RESPONSE, THRESHOLDS } from '../wanted.ts';
import { GiveUp, PLAIN } from '../npolice/giveup.ts';
import { Sweep } from '../npolice/sweep.ts';
import { Cover as Conceal } from '../npolice/cover.ts';
import { watchBumps } from '../nchase/incoming.ts';
import { Box } from './box.ts';
import { Team } from '../nchase2/team.ts';
import { Bumper, BUMPS, type Bump } from './bumps.ts';
import { Breather, Footwork, slipped, Tackle, tumbling, type Jink } from './footwork.ts';
import { armOf, Cutoff, junctions } from './cutoff.ts';
import { rememberJumps } from '../people-police/dodge.ts';
import { outrun } from '../people-police/outrun.ts';
import { Deck } from './deck.ts';
import { channelOf } from '../nhome/channel.ts';
import { cover, hiddenRate, hiddenSight, type Look } from './disguise.ts';
import { GLIMPSE, Guess } from './guess.ts'; import { Cordon } from '../nreact/cordon.ts';
import type { Cruiser, Host, Officer } from './host.ts';
import { Overruns } from '../bugdrive/overrun.ts';
import { Indoors } from './indoors.ts';
import { credit as creditMove, gauge } from '../nhome/gauge.ts';
import { Jolt } from './jolt.ts';
import { Intercepts } from '../bugtraffic/intercepts.ts';
import { meetings, type Meeting } from './meetings.ts';
import { formation } from '../bugactors/formation.ts';
import { bikePatrol } from '../ncol4/patrol.ts';
import { Pacer, stretch, type Ground, type Quarry, type Unit } from './pacer.ts';
import { chaseSpeed, Cling, Evasion, lost, PRESSURE, SLIP, tired, type Move } from './pressure.ts';
import { tuneUnit } from '../bugtraffic/units.ts';
import { callsign, compass, ON_FOOT, Radio, shortStreet, type Scene, type Topic } from './radio.ts';
import { Respray } from './respray.ts';
import { freshSide, RUN, runShare, Squad, surge, opening, windFor } from './runners.ts';
import { footing } from '../bugactors/footing.ts';
import { Hideouts, shelter, shelterCool, shelterReach, type Shelter, type ShelterKind } from './shelter.ts';
import { Party } from '../people-search/party.ts';
import { Hiding } from '../people-search/hide.ts';
import { installPursuit } from '../pursuit/index.ts';
import { onMission } from '../people-soak/mission.ts';

const HEAVY = new Set(['bus', 'truck', 'firetruck', 'ambulance']);
const SHELTER_TEXT: Record<ShelterKind, string> = { alley: 'Hiding in an alley', covered: 'Under cover', garage: 'Hiding in a garage', lot: 'Lying low in a lot', nook: 'Tucked out of sight' };
const GARAGE = shelter('garage', 'deck');

const NAMES: Record<string, string> = { suv: 'SUV', sports: 'sports car', police: 'stolen cruiser', firetruck: 'fire truck' };
const MOVES: Record<Move | 'dodge', string> = { corner: 'Sharp turn', slide: 'Nice slide', reverse: 'Doubled back', shortcut: 'Good shortcut', dodge: 'Nice dodge' };
const JINKS: Record<Jink, string> = { cut: 'Quick cut', duck: 'Ducked out of sight', vault: 'Nice vault', dodge: 'Dodged the tackle' };
const describe = (v: Vehicle | null) => (v ? NAMES[v.kind] ?? (v.name || v.kind).toLowerCase() : ON_FOOT);

export class Tactics {
  readonly pacer: Pacer;
  opts: ChaseOptions = {};
  clinging = false;
  pinned = false;
  private ctx: Ctx;
  private h: Host;
  readonly screen: Cover;
  private rng: () => number;
  private radio: Radio;
  private cling = new Cling();
  readonly evasion = new Evasion();
  readonly respray: Respray;
  readonly cutoff: Cutoff<Cruiser>;
  readonly bumper: Bumper;
  readonly box: Box<Cruiser>;
  readonly team: Team<Cruiser>;
  private fled = 0;
  private footT = 0;
  private temper: Temper | null = null;
  private fumble = -1;
  private effort = 0;
  private dawdle = 0;
  lazy = false;
  readonly footwork = new Footwork();
  readonly breath = new Breather();
  readonly wind: Wind;
  readonly tackle: Tackle<Officer>;
  private scrambleOn = false;
  private tackler: Officer | null = null;
  private hot = 0;
  private lunge: Lunge;
  private moving = 0;
  readonly squad: Squad<Officer>; readonly cordon: Cordon;
  readonly hideouts: Hideouts;
  readonly deck: Deck;
  readonly overruns: Overruns;
  readonly guess = new Guess();
  readonly status: ChaseStatus = { state: 'responding', left: Infinity, shake: 0, sight: 0, foundAt: -99 };
  jolt: Jolt | null = null;
  refuge: Shelter | null = null;
  private dark = 0;
  private sightCheck = 0;
  private rate = 1;
  private arm = 1;
  readonly cuts: Intercepts;
  private nextMuster = 0;
  private live = 0;
  private blind = 0;
  private shaken = false;
  private decoy: { at: XZ; dir: XZ } | null = null;
  private known: Look | null = null;
  private arranged = false;
  private look = ON_FOOT;
  private unmasked = 0;
  cover = 0;
  private hunted = 0;
  private nextFront = 0;
  private age = 0;
  private idle = 0;
  private hushed = false;
  private crime: Crime | null = null;
  private queue: { t: number; who: string; text: string; any?: boolean } | null = null;
  private spokeAt = -9;
  private beat = 0;
  private think = 0;
  private street: string | undefined;
  private taught = new Set<string>();
  inside: Indoors | null = null;
  readonly feet: FootCops;
  readonly quit: GiveUp;
  readonly veil: Conceal;
  readonly sweep: Sweep;
  private wasVehicle: Vehicle | null = null;
  private q: Quarry | null = null;
  private fx = 0;
  private fz = -1;
  private slowYaw = 0;
  private turn = 0;
  private shown: Unit | null = null;

  constructor(ctx: Ctx, host: Host) {
    juked(this, ctx, host, () => this.tackler);
    this.ctx = ctx; this.h = host;
    this.screen = new Cover(host, ctx.camera, () => ctx.services.player.position, (x, z) => !ctx.services.vehicles.near(x, z, 3).length, ctx.rng('police-cover'));
    this.rng = ctx.rng('police-tactics');
    this.breath.rng = this.rng;
    this.wind = new Wind(ctx, host, { teach: (k, t, s) => this.teach(k, t, s), winded: (g) => this.winded(g) });
    this.respray = new Respray(ctx, host.roads, () => (this.canRespray() ? host.wanted.level : 0), (paint) => {
      this.shakeOff(0.5);
      this.rumble(0.25, 200);
      this.S.audio?.play('car_lock', { volume: 0.6 });
      this.toast(`Fresh ${paint} paint. Police are looking for the old color`, 3.5);
    });
    this.radio = new Radio(this.rng);
    this.lunge = new Lunge({ chars: () => this.S.characters, runner: () => this.P, free: (x, z) => host.obs.free(x, z, 0.3), ground: (x, z, y) => host.groundY(x, z, y), anim: (c, a, s) => host.anim(c as Officer, a, s) });
    this.tackle = new Tackle({
      wind: (c) => {
        this.S.audio?.play('whistle', { at: c.position, volume: 0.9 });
        this.cue('warn', 0.6, 0.3, 200);
        c.ch.oneShot?.('point', { seconds: 0.6 });
        this.say('tackle', 14, true, 'Officer');
        this.teach('tackle', `Tackle coming! Jump (${tipKey(ctx.input, 'jump', 'Space', 'A')}) or cut sideways`, 3);
      },
      hit: (c) => this.tackled(c),
      miss: (c) => {
        c.state = 'down'; c.timer = 2.6; c.speed = 0; c.sees = false; c.push = [-Math.sin(c.yaw) * 3, -Math.cos(c.yaw) * 3];
        if (!this.lunge.miss(c)) this.h.anim(c, 'down');
        this.S.audio?.play('body_fall', { at: c.position, volume: 0.7 });
        for (const o of this.h.cops) if (o !== c && o.state === 'chase' && dist(o.position.x, o.position.z, c.position.x, c.position.z) < 8) o.timer = Math.max(o.timer, 2);
        this.say('whiff', 12, true, 'Officer');
        this.jink(this.footwork.gain('dodge', this.W.level));
      },
    });
    this.overruns = new Overruns(host, (c) => this.S.audio?.play('screech', { at: c.v.position, volume: 0.7 }));
    this.cutoff = new Cutoff(host.roads);
    this.cuts = new Intercepts(this);
    this.squad = new Squad(host.obs);
    const geo = ctx.geo;
    this.hideouts = new Hideouts(ctx.data, host.roads, host.obs, (b) => ctx.services.buildings?.entrances(b) ?? b.entrances ?? [], geo?.nearestRoad ? (x, z, r, f) => geo.nearestRoad(x, z, r, f) : undefined); this.cordon = new Cordon(this, ctx, host, () => this.tackler, () => { this.say('cutoff', 25, true, 'Officer'); });
    this.deck = new Deck(ctx, this.hideouts, () => this.unseen && !this.holding && !this.W.gaveUp, () => {
      this.dropTrail(); this.W.escape = Math.max(this.W.escape, 0.35); this.refuge = GARAGE;
      this.cue('exit', 0.5, 0.2, 150);
      this.toast('Tucked away out of sight. Sit tight', 3);
    });
    const ground: Ground = {
      roads: host.roads,
      street: (x, z) => host.onStreet(x, z, 2),
      bodies: (u) => {
        const me = this.P.vehicle;
        return host.bodies(u as Cruiser, true).filter((b) => !me || b.x !== me.position.x || b.z !== me.position.z);
      },
    };
    bikePatrol(this, ctx, host);
    this.feet = new FootCops(ctx, host, (who, text) => this.speak(who, text), (topic, gap) => { this.say(topic, gap, true, 'Officer', undefined, ON_FOOT); }, () => this.inside);
    this.feet.dismiss = (c) => this.screen.dismiss(c);
    this.pacer = new Pacer(ground);
    this.quit = new GiveUp(ctx, host, {
      say: (t) => this.speak('Officer', t),
      toast: (t, s) => this.toast(t, s),
      teach: (key, t) => { this.teach(key, t, 4); },
      cue: (k) => { if (k >= 1) this.cue('near_miss', 0.7, 0.3, 200); else this.S.feedback?.cue?.('trick', { strength: 0.3 + k * 0.4, pitch: 0.9 + k * 0.4 }); },
      release: () => { this.dropTrail(); this.W.escape = Math.min(this.W.escape, 0.2); this.hushed = true; },
      again: () => { this.h.lostTrail = false; },
      busy: (c) => this.feet.busy(c),
      fighting: () => this.feet.scuffle.busy,
    });
    const carry = this.carry.bind(this);
    this.carry = (c, dt) => carry(c, dt) || this.quit.hold(c, dt);
    this.veil = new Conceal(ctx, host);
    this.quit.screened = (c) => !this.veil.clear(c.position.x, c.position.y, c.position.z, PLAIN * 1.5);
    this.sweep = Sweep.of(ctx, host, this.hideouts);
    this.bumper = new Bumper(ground, {
      begin: (k, u) => this.winding(k, u as Cruiser),
      hit: (k, u, spin) => this.bump(k, u as Cruiser, spin),
      miss: (k, u) => this.dodged(k, u as Cruiser),
    }, this.rng);
    footing(this, ctx, host, () => this.shaken);
    this.team = new Team(ground);
    this.box = new Box(ground, {
      begin: (u, free) => {
        const c = u as Cruiser;
        this.ctx.events.emit('police:tactic', { tactic: 'box', at: [c.d.x, c.d.z] });
        this.S.audio?.play('siren_chirp', { at: c.v.position, volume: 0.9 });
        this.cue('warn', 0.7, 0.35, 250);
        this.speak(callsign(c.v.id), this.radio.line('box', this.scene()));
        this.teach('box', `Boxed in! Steer ${free > 0 ? 'right' : 'left'} round them or boost with ${tipKey(ctx.input, 'sprint', 'Shift', 'B', 'drive')}`, 3.5);
        this.evasion.shaken(2);
      },
      broken: (u) => {
        this.say('boxBroken', 10, true, callsign(u.v.id));
        this.bumper.rest = Math.max(this.bumper.rest, 5);
        if (this.evasion.off < 0) { this.evasion.gain(this.W.level, 1.2 + this.team.bonus(this.W.level)); this.credit('dodge', this.evasion.share(this.W.level)); }
      },
    });
    formation(this, ctx, host, () => this.tackler);
    Party.attach(this, ctx, host);
    Hiding.attach(this, ctx, host);
    installPursuit(this, ctx, host);
  }

  private get S() { return this.ctx.services; }
  private get P() { return this.ctx.services.player; }
  private get W() { return this.h.wanted; }
  private get speed() { return Math.hypot(this.P.velocity.x, this.P.velocity.z); }
  private get riding() { return this.P.mode === 'drive' ? this.P.vehicle : null; }
  private get car() { const v = this.riding; return v && v.size.x >= 1.2 ? v : null; }

  start() {
    watchBumps(this.ctx, this.bumper);
    const ev = this.ctx.events;
    ev.on('police:search', ({ searching }) => {
      if (!searching || !this.W.level) return;
      this.rumble(0.2, 120);
      if (!this.W.gaveUp && this.cover < 0.7 && !this.h.indoors && !this.hushed && this.radio.due('toast-search', this.ctx.time, 12)) this.toast('Out of sight. Stay clear of the search area', 3);
    });
    ev.on('police:escaped', ({ level }) => {
      this.rumble(0.3 + level * 0.06, 260);
      this.S.feedback?.cue?.('escape', { strength: 0.4 + level * 0.12, only: ['fx'], color: '#5fc98a' });
      this.h.say('Dispatch', this.radio.line('cleared', { look: ON_FOOT, level: 0 }), true);
    });
    this.respray.start();
    this.deck.start();
    this.feet.start();
    this.veil.start();
    rememberJumps(this.tackle, ev); outrun(this, this.ctx, this.h, (t) => this.speak('Officer', t));
    ev.on('player:traverse', () => { this.quit.vault(); if (this.scrambleOn && this.W.level) { this.jink(this.footwork.gain('vault', this.W.level)); this.say('vault', 20, true, 'Officer'); } });
    ev.on('interior:exit', () => this.emerged());
    ev.on('vehicle:enter', ({ vehicle }) => this.boarded(vehicle));
    ev.on('police:busted', (e) => {
      const p = this.P;
      if (p.mode !== 'locked' || p.vehicle) return;
      if (!e?.staged && !this.feet.scuffle.floor()) kneel(this.ctx);
      this.rumble(0.5, 300);
    });
    ev.on('police:released', () => { this.P.character?.oneShot?.(null); });
    ev.on('vehicle:crash', (e) => {
      if (e.vehicle === this.car && e.force > 9 && e.other?.owner !== 'police') this.evasion.shaken();
      if (e.vehicle === this.car && this.W.level && this.h.seen && e.force > 10 && e.other?.owner !== 'police') this.say('crash', 25, true);
    });
  }

  private cue(name: CueName, k: number, fallback = 0.3, ms = 150) {
    if (this.S.feedback?.cue) this.S.feedback.cue(name, { strength: k, skip: ['sound'] }); else this.rumble(fallback, ms);
  }

  getaway(level: number) {
    const hud = this.S.hud, lines = GETAWAY[level];
    if (!hud || !lines?.length || onMission(this.S.activities)) return false;
    const stock = pronouns(lines[Math.floor(this.rng() * lines.length)], suspectGender(this.S)), line = channelOf(this.h)?.farewell(level) ?? stock;
    if (level < 2) hud.toast(`Got away! ${line}`, 3.5); else hud.banner('Got away', line);
    return true;
  }

  private toast(t: string, s = 3) { this.S.hud?.toast(t, s); }
  private teach(key: string, t: string, s = 3.5) { if (this.taught.has(key)) return false; this.taught.add(key); this.toast(t, s); return true; }
  private rumble(k: number, ms: number) { this.ctx.input.rumble?.(k, ms); }
  private allows(t: Tactic) { return !this.opts.without?.includes(t); }


  startChase(level: number, o: ChaseOptions = {}) {
    const h = this.h, w = this.W;
    if (h.bust) return;
    h.setLevel(level);
    if (!w.level) return;
    this.opts = { ...o, maxLevel: o.maxLevel === undefined ? undefined : clamp(Math.round(o.maxLevel), w.level, 5) };
    this.age = 0; this.idle = 0;
    this.hushed = false;
    if (o.at) { h.mark(o.at[0], o.at[1]); h.knownVel = [0, 0]; h.lostTrail = true; }
    this.pinned = !!o.at && !o.search;
    if (o.search) { w.grace = 0; w.unseen = w.memory + 0.1; w.searching = true; w.escape = 0; h.lostTrail = true; this.hushed = true; }
  }

  admit(crime: Crime, before: number, rose: boolean) {
    this.crime = crime;
    if (before) this.quit.offence();
    this.guess.reset(); this.deck.leave();
    this.note(); this.unmasked = 0; this.blind = 0;
    if (this.shaken && this.W.level) this.evasion.found(this.W.level, 0.5);
    this.shaken = false;
    const w = this.W, max = this.opts.maxLevel;
    if (max !== undefined && max < 5 && w.level > max) { w.level = max; w.heat = THRESHOLDS[max + 1] - 1; this.crime = null; return w.level !== before; }
    if (!rose) this.crime = null;
    return rose;
  }

  begin() { const crime = this.crime; this.reset(); this.quit.reset(); this.crime = crime; this.known = this.describe(); this.look = describe(this.riding); }

  busted() { const i = this.inside; this.inside = null; this.reset(); this.inside = i; i?.hold(); }

  update(dt: number) {
    this.respray.update(dt);
    if (!this.inside || this.W.level) { if (this.inside && !this.h.indoors && (this.inside.out -= dt) <= 0) this.emerged(); return; }
    if (this.h.bust && this.h.indoors) this.inside.update(dt);
    else { this.inside.dispose(); this.inside = null; }
  }

  reset() {
    this.wind.reset();
    this.overruns.clear();
    this.feet.reset();
    this.quit.over(); this.W.afoot = false; this.veil.reset(); this.sweep.reset();
    this.pacer.reset(); this.shown = null; this.q = null;
    this.cutoff.reset(); this.bumper.reset(); this.squad.reset(); this.deck.reset(); this.guess.reset();
    this.jolt = null; this.refuge = null; this.dark = 0; this.status.foundAt = -99; this.status.shake = 0; this.status.help = this.status.warn = undefined;
    this.cling.left = 1; this.clinging = false; this.evasion.reset(); this.evasion.rest = 0; this.respray.hide(); this.blind = 0; this.shaken = false; this.decoy = null; this.known = null; this.arranged = false; this.cover = 0; this.unmasked = 0; this.live = 0; this.hunted = 0; this.nextFront = 0; this.nextMuster = this.ctx.time + 0.5;
    this.box.reset(); this.fumble = -1; this.fled = 0; this.footT = 0; this.effort = this.dawdle = 0; this.lazy = false; this.footwork.reset(); this.breath.reset(); this.tackle.reset(); this.scrambleOn = false; this.tackler = null; this.hot = this.moving = 0; this.cordon.reset();
    this.inside?.dispose(); this.inside = null; this.opts = {}; this.age = this.idle = 0; this.hushed = this.pinned = false; this.crime = null;
    this.lunge.clear(); this.queue = null; this.street = undefined; this.wasVehicle = null;
  }

  private get holding() { return !!this.opts.locked || this.age < (this.opts.minSeconds ?? 0); }

  escapeRate(rate: number) {
    if ((this.holding || this.respray.busy) && this.W.escape > 0.85) return 0;
    if (this.h.indoors) return (this.rate = rate);
    if (this.quit.on) return (this.rate = RESPONSE[this.W.level].cooldown / 6 / (1 + this.W.fatigue * 0.5));
    if (this.quit.exposed && this.W.escape > 0.9) return (this.rate = 0);
    const r = this.refuge, still = this.speed < 2;
    const lying = r && (r.kind !== 'lot' || still) ? shelterCool(r, still) : 1;
    return (this.rate = rate * Math.max(lying, this.shaken && this.speed > 4 ? (this.car ? SLIP[this.W.level].rate : 1.5) : 1, hiddenRate(this.cover, this.speed, !!this.riding), this.shaken && this.P.mode === 'foot' ? 1.5 : 1));
  }


  trace(dt: number, tracking: boolean) {
    const h = this.h;
    if (h.seen) { this.guess.reset(); this.dark = 0; return true; }
    if (!tracking) return false;
    this.dark += dt;
    if (this.dark < GLIMPSE && !this.refuge && !this.guess.path) return true;
    if (!this.guess.path) this.guess.begin(h.roads, h.obs, h.known, h.knownVel, !!this.car);
    this.guess.step(dt);
    h.known = this.guess.at;
    if (this.guess.spent && this.guess.t > 3) this.cling.left = 0;
    h.knownVel = this.guess.vel;
    return false;
  }


  private describe(): Look { const v = this.riding; return v ? { id: v.id, kind: v.kind } : { id: null, kind: '' }; }
  private note() {
    if (this.cover >= 0.7 && this.h.seen) this.unmasked = this.arranged ? 2 : 1;
    this.known = this.describe(); this.look = describe(this.riding); this.arranged = false; this.cover = 0;
  }
  private get unseen() { const w = this.W; return w.level > 0 && !this.h.seen && (w.searching || (this.h.everSeen && w.unseen > 0.3) || (this.h.lostTrail && w.grace <= 0)); }
  private canRespray() { return this.cover < 0.7 && (this.unseen || this.respray.busy) && !this.holding; }
  get disguised() { return this.W.level > 0 && !this.h.seen && this.cover >= 0.7; }

  disguise() {
    if (!this.W.level || this.h.bust || this.h.seen || this.h.arrest > 0) return false;
    this.shakeOff(0.3);
    return true;
  }

  describeOnly(v: Vehicle | null) {
    this.dropTrail();
    this.known = v ? { id: v.id, kind: v.kind } : { id: null, kind: '' };
    this.look = describe(v); this.cover = cover(this.known, this.describe());
    this.h.knownVel = [0, 0]; this.W.searching = true; this.hushed = true;
  }

  private shakeOff(lead: number, arrange = true) {
    const w = this.W;
    this.arranged ||= arrange;
    this.cover = this.arranged ? 1 : cover(this.known, this.describe());
    this.dropTrail();
    w.escape = Math.max(w.escape, lead);
  }

  private dropTrail() {
    const h = this.h, w = this.W;
    this.clinging = false; h.seen = false; h.lostTrail = true; this.guess.reset();
    for (const c of h.cars) c.sees = false;
    w.grace = 0; w.unseen = Math.max(w.unseen, w.memory);
    this.evasion.reset(); this.live = 0;
  }

  private boarded(v: Vehicle) {
    if (!this.W.level || this.respray.busy || !this.unseen || v.kind === 'police') return;
    const c = cover(this.known, { id: v.id, kind: v.kind });
    if (c < 0.7) return;
    this.shakeOff(0.2, false);
    this.rumble(0.2, 150);
    this.S.audio?.play('car_lock', { at: v.position, volume: 0.5 });
    this.toast(this.known?.id === null ? 'They are looking for someone on foot. Drive calmly' : 'New ride. Police are looking for your old car. Drive calmly', 3.5);
  }

  private hold(dt: number) {
    this.age += dt;
    if (!this.holding) return;
    const w = this.W, p = this.P.position;
    w.press(0, p.x, p.z, 0, 0, false, true);
    w.escape = Math.min(w.escape, 0.9);
    w.chased = Math.min(w.chased, RESPONSE[w.level].pressure);
    this.idle = w.searching ? this.idle + dt : 0;
    if (this.idle > 10 && !this.h.indoors && (this.opts.locked || (this.opts.minSeconds ?? 0) - this.age > 6)) {
      this.idle = 0;
      const a = this.rng() * 6.28, r = 12 + this.rng() * 15;
      this.h.known = this.h.obs.nearestFree(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.5, 20);
      this.h.knownVel = [0, 0]; this.h.lostTrail = true;
      for (const c of this.h.cars) if (c.mode === 'search') { c.age = 3; c.repath = 0; c.d.setPath([]); }
      this.h.spawnT = Math.min(this.h.spawnT, 0.5);
    }
  }


  private scene(where?: string, look = this.cover >= 0.7 ? this.look : describe(this.riding)): Scene {
    const [x, z] = this.h.known, [vx, vz] = this.h.knownVel;
    const street = shortStreet(this.S.world?.streetName?.(x, z) ?? this.h.roads.snap(x, z, 60, (e) => !!e.road.name && isStreet(e.road))?.edge.road.name);
    return { street, heading: compass(vx, vz), look, mph: Math.hypot(vx, vz) * 2.237, where: shortStreet(where), level: this.W.level, gender: channelOf(this.h)?.suspect() ?? suspectGender(this.S) };
  }

  private spotter() { return this.h.cars.find((o) => o.mode === 'chase' && o.rank === 0) ?? this.h.cars.find((o) => o.mode === 'search' || o.mode === 'chase'); }
  private speaker() { const c = this.spotter(); return c && this.car ? callsign(c.v.id) : 'Officer'; }

  private say(topic: Topic, gap: number, urgent = false, who = this.speaker(), where?: string, look?: string) {
    const now = this.ctx.time;
    if (urgent ? now - this.spokeAt < 2.5 : this.h.talkT > 0) return false;
    if (!this.radio.due(topic, now, gap)) return false;
    this.speak(who, this.radio.line(topic, this.scene(where, look)));
    return true;
  }
  private speak(who: string, text: string) {
    this.spokeAt = this.ctx.time;
    this.h.say(who, text, true);
    this.h.talkT = 8 + this.rng() * 5;
  }

  rising(level: number) {
    const crime = this.crime;
    this.crime = null; this.spokeAt = this.ctx.time;
    this.rumble(0.25 + level * 0.1, 150 + level * 40);
    if (level === 2) this.toast(LEVEL_TEXT[2], 3);
    if (level !== 1 || !crime) return null;
    const s = this.scene();
    const k = Math.floor(this.rng() * 8), near = this.spotter() ?? this.h.cars[k % Math.max(1, this.h.cars.length)];
    this.queue = { t: 3.4, who: callsign(near?.v.id ?? k), text: this.radio.line('copy', s) };
    return this.radio.line('report', s, crime);
  }

  voice(kind: 'spot' | 'found' | 'lost' | 'chase'): boolean {
    const s = () => this.scene(), drive = !!this.car;
    switch (kind) {
      case 'spot': {
        this.queue = null; this.spokeAt = this.ctx.time; this.hushed = false;
        if (!drive) return false;
        const c = this.spotter(), sc = s();
        this.S.audio?.play('siren_chirp', { at: c?.v.position, volume: 0.6 });
        this.rumble(0.3, 180);
        this.street = sc.street;
        this.speak(this.speaker(), this.radio.line('visual', sc));
        return true;
      }
      case 'found': {
        this.hushed = false; this.queue = null;
        this.rumble(0.6, 320);
        this.S.feedback?.cue?.('alert', { strength: 0.8, skip: ['rumble', 'sound'] });
        this.status.foundAt = this.ctx.time;
        this.evasion.found(this.W.level, this.shaken ? SLIP[this.W.level].carry : 0.15); this.footwork.reset(this.shaken ? 0.4 : 0.2, Math.max(3, this.W.level)); this.breath.end(this.W.level); this.breath.left = 8; this.shaken = false; this.decoy = null;
        const was = this.unmasked; this.unmasked = 0;
        const by = this.h.cars.find((c) => c.sees), eye = by ? undefined : this.h.cops.find((c) => c.sees);
        if (eye) this.S.audio?.play('whistle', { at: eye.position, volume: 0.9 });
        else this.S.audio?.play('siren_chirp', { at: (by ?? this.spotter())?.v.position, volume: 0.9 });
        if (was && drive) {
          this.toast('They recognised you!', 2.5);
          this.speak(this.speaker(), this.radio.line(was === 2 ? 'repainted' : 'unmasked', s()));
          return true;
        }
        if (this.radio.due('toast-found', this.ctx.time, 6)) this.toast('Spotted again!', 2.5);
        this.spokeAt = this.ctx.time;
        if (!drive && this.rng() < 0.6) { this.speak('Officer', this.radio.line('foundFoot', s())); return true; }
        if (!drive || this.rng() < 0.3) return false;
        this.speak(this.speaker(), this.radio.line('found', s()));
        return true;
      }
      case 'lost':
        if (this.hushed) { this.hushed = false; return true; }
        this.spokeAt = this.ctx.time;
        if (!drive || this.rng() < 0.35 || this.h.indoors) return false;
        this.speak('Dispatch', this.radio.line('lost', s()));
        return true;
      case 'chase':
        if (this.h.talkT > 0) return true;
        this.spokeAt = this.ctx.time;
        if (this.rng() < (drive ? 0.25 : 0.5)) return false;
        this.speak(this.speaker(), this.radio.line(drive ? 'chase' : 'foot', s()));
        return true;
      default: { const never: never = kind; void never; return false; }
    }
  }

  blocked() {
    const c = this.h.cars.find((o) => o.mode === 'block');
    if (!c) return;
    this.speak('Dispatch', this.radio.line('roadblock', this.scene(this.h.roads.snap(c.d.x, c.d.z, 20)?.edge.road.name)));
    this.toast('Roadblock ahead', 2.5);
  }

  private chatter() {
    channelOf(this.h)?.tick();
    const h = this.h, w = this.W, v = this.car, { x, z } = this.P.position;
    if (w.searching) {
      if (w.escape > 0.7) this.say('winding', 40, false, 'Dispatch');
      else if (w.unseen > 7) this.say('search', 9);
      return;
    }
    if (!h.seen || !v) return;
    const sp = this.speed, s = h.streetOfTarget(x, z);
    if (!s) { if (sp > 6 && w.level >= 2 && this.hunted > 3 && !h.roads.snap(x, z, 14)) this.say('offroad', 35, true); return; }
    const r = s.edge.road;
    if (r.oneway && isStreet(r) && sp > 8 && (s.dx * this.P.velocity.x + s.dz * this.P.velocity.z) / sp < -0.7) { this.say('wrongWay', 40, true); return; }
    if (sp > 27 && this.say('fast', 45)) return;
    const name = shortStreet(r.name);
    if (name && name !== this.street && this.hunted > 4) { if (this.street) this.say('turn', 16, true); this.street = name; }
    if (w.fatigue > 0.6 && w.level > 2) this.say('winded', 90, false, 'Dispatch');
  }


  track(dt: number) {
    const h = this.h;
    const q = this.queue;
    if (q && (q.t -= dt) <= 0) { this.queue = null; if (!h.seen || q.any) this.speak(q.who, q.text); }
    const now = this.riding;
    if (h.seen && now !== this.wasVehicle && this.hunted > 2) {
      if (now) this.say('boarded', 15, true); else this.say('bail', 15, true, undefined, undefined, describe(this.wasVehicle));
    }
    if (h.seen || !h.everSeen) this.wasVehicle = now;
    if (!h.seen) this.cover = this.arranged ? 1 : cover(this.known, this.describe());
    const tucked = this.deck.update();
    if (tucked) this.refuge = GARAGE;
    else if ((this.sightCheck -= dt) <= 0) {
      this.sightCheck = 0.25;
      const { x, z } = this.P.position;
      this.refuge = h.indoors || this.P.mode === 'ride' ? null : this.hideouts.at(x, z, !!this.car);
    }
    this.feet.track(dt);
    this.W.afoot = this.quit.applies;
    this.veil.update(dt, this.W.searching && !this.W.gaveUp && !this.quit.on && !this.holding);
    this.quit.update(dt, this.lazy, !this.holding);
    this.press(dt);
    if (h.seen) { this.note(); if (!this.W.searching) this.unmasked = 0; }
    this.hold(dt);
    if ((this.beat -= dt) <= 0) {
      this.beat = 0.6; this.chatter();
      this.deck.show(!!this.car && this.W.searching && !this.holding && !tucked && !this.W.gaveUp);
      if (tucked) this.say('garage', 60, false, 'Dispatch');
      this.respray.show(this.canRespray() && (this.W.searching || this.respray.busy));
      if (this.W.searching && this.cover < 0.7 && this.W.unseen > this.W.memory + 2.5 && !h.indoors && !this.holding && !this.hushed)
        this.teach('respray', this.respray.shown ? 'Tip: swap to a parked car unseen, or get a quick respray at a green car marker' : 'Tip: getting into another car unseen helps shake the police', 4.5);
    }
    this.drive(dt); this.cordon.update(dt);
    this.cuts.update(dt);
    this.run(dt);
    this.report();
    gauge(this);
  }

  private report() {
    const h = this.h, w = this.W, s = this.status, r = this.refuge;
    s.state = w.searching ? 'searching' : h.seen ? 'chasing' : this.inside ? 'chasing' : h.everSeen ? 'losing' : 'responding';
    const rate = w.gaveUp ? 1 : this.rate * (1 + w.fatigue * 0.5), span = w.gaveUp ? this.feet.standoff.linger || 4 : RESPONSE[w.level].cooldown;
    s.left = !w.searching || rate <= 0 || (this.holding && w.escape > 0.85) ? Infinity : ((1 - w.escape) * span) / rate;
    s.shake = w.searching ? 0 : this.car ? this.evasion.share(w.level) : this.scrambleOn ? this.footwork.share(w.level) : this.quit.share;
    const { x, z } = this.P.position;
    s.help = this.quit.help ?? this.veil.help ?? (this.footwork.off >= 0 && !w.searching ? 'You shook them! Break away now' : this.breath.on && !w.searching ? 'They are winded! Go now' : !w.searching || w.gaveUp ? undefined : h.indoors ? 'Lying low indoors' : r && (r.kind !== 'lot' || this.speed < 2) ? SHELTER_TEXT[r.kind]
      : this.disguised ? 'Wrong description' : dist(x, z, h.known[0], h.known[1]) > RESPONSE[w.level].radius ? 'Clear of the search' : undefined);
    const b = this.bumper.now;
    s.warn = !w.searching && this.box.warned ? this.box.pinned ? 'Pinned! Boost to break out' : `Boxed in! Steer ${this.box.free > 0 ? 'right' : 'left'} or boost` : this.tackle.coming ? 'Tackle coming! Jump or cut aside' : w.searching || !b || (b.phase !== 'hold' && b.phase !== 'strike') ? undefined : b.kind === 'pit' ? 'Spin-out coming! Turn away' : 'Bump coming! Turn away';
    if (h.indoors) this.inside?.hunt?.report(s);
  }

  sees(range: number) { this.status.sight = this.W.searching ? Math.min(range, this.limit(false)) : 0; }

  limit(had: boolean) {
    if (this.deck.tucked && this.W.level) return 0;
    const r = this.refuge;
    if (!r || had || (!this.W.searching && (this.h.seen || !this.h.everSeen || this.dark < 1 || r.kind === 'nook'))) return Infinity;
    if (r.kind === 'lot') return this.speed < 2 && this.W.searching ? shelterReach(r, this.W.level, true) * 1.5 : Infinity;
    return this.speed > 22 ? Infinity : shelterReach(r, this.W.level, this.speed < 2);
  }


  private run(dt: number) {
    const h = this.h, p = this.P, [x, z] = h.known, [vx, vz] = h.knownVel;
    if (p.mode === 'foot') {
      this.footT += dt;
      if (this.speed > h.sprint * 0.8) { this.effort = Math.min(12, this.effort + dt * 1.5); this.dawdle = 0; }
      else if ((this.effort -= dt) <= 0) { this.effort = 0; this.dawdle += dt; }
      this.lazy = h.everSeen && !h.indoors && this.dawdle > 3;
    } else this.lazy = false;
    if (p.mode === 'foot') for (const c of h.cops) if (c.stuck > 4 && c.state === 'chase' && !h.indoors && dist(c.position.x, c.position.z, p.position.x, p.position.z) > 35 && !h.inView(c.position.x, c.position.z)) { this.screen.dismiss(c); break; }
    this.scramble(dt);
    this.squad.update(dt, this.W.level, h.cops, this.footwork.off < 0 && !this.breath.on && p.mode === 'foot' && !h.indoors && !this.W.searching && (h.seen || this.dark < 1.5) && h.everSeen, x, z, vx, vz, h.sprint);
    if (this.squad.sent) this.say('cutoff', 25, true, 'Officer');
    this.wind.update(dt, this.speed, this.lazy, this.breath.on || this.footwork.off >= 0); this.wind.tackles(this.tackle.coming, this.tackle.worn);
  }

  aimFoot(c: Officer) { return this.cordon.aim(c) ?? (this.squad.jobs.size && c !== this.tackler && c !== this.tackle.now?.c ? this.squad.aim(c) : null); }

  stride(c: Officer, gap: number, resting: boolean, dt: number) {
    const w = this.W, role = this.cordon.hurries(c) ? 'cut' : this.squad.role(c), pace = this.speed / this.h.sprint, idle = resting && !this.lazy;
    if (this.footwork.off >= 0) return 0.4;
    if (this.breath.on && !this.lazy) { c.stamina = Math.min(1, c.stamina + dt / 6); return clamp(0.45 + (gap - 10) * 0.02, 0.45, 0.7); }
    if (this.tackler === c || this.tackle.now?.c === c) { c.repath = Math.min(c.repath, 0.15); if (!this.tackle.now) return Math.max(0.95, Math.min(1.1, pace + 0.15 + (this.hot - 22) / 300)); return Math.max(1.15, pace + 0.3); }
    const sp = runShare(w.level, gap, w.fatigue, idle, role, surge(w.level, w.chased, c.id), pace, this.lazy);
    const had = c.stamina;
    if (!resting && !this.lazy && (gap < (opening(w.level, w.chased) ? 20 : 50) || w.chased > 14)) c.stamina -= dt / windFor(w.level);
    if (!resting && gap > 16 && gap < 30 && w.level >= 2 && this.speed > 5) this.say('dash', 30, false, 'Officer');
    return this.lazy || role === 'lead' || role === 'cut' ? sp : this.wind.stride(c, sp, had - c.stamina, gap, pace, resting, dt);
  }
  private scramble(dt: number) {
    const h = this.h, w = this.W, p = this.P, L = w.level, F = this.footwork, K = this.tackle, B = this.breath;
    this.scrambleOn = L >= 3 && p.mode === 'foot' && h.everSeen && !h.indoors && !w.searching && !w.gaveUp && !onMission(this.S.activities);
    this.tackler = null;
    if (!this.scrambleOn) { K.cancel(); F.off = -1; if (B.on) B.end(L); F.open = false; if (p.mode !== 'foot') F.score = 0; return; }
    const { x, y, z } = p.position, free = (c: Officer) => c.state === 'chase' && c.wait <= 0 && Math.abs(c.position.y - y) < 1.5 && !this.feet.busy(c);
    this.moving = this.speed > 2.5 ? 1 : this.moving - dt;
    this.hot += dt;
    let near: Officer | null = null, gap = Infinity, close = 99;
    for (const c of h.cops) {
      const d = dist(c.position.x, c.position.z, x, z);
      if (c.state === 'chase' && c.wait <= 0 && Math.abs(c.position.y - y) < 1.5) close = Math.min(close, d);
      if (d < gap && free(c)) { gap = d; near = c; }
    }
    const loose = !K.now && !this.lazy && !this.feet.scuffle.busy && F.off < 0 && !this.clinging;
    if (B.tick(dt, L, loose && !!near && gap < 25 && this.speed > 3) && near) {
      this.say('puff', 15, true, 'Officer');
      this.S.audio?.play('checkpoint', { volume: 0.3, pitch: 1.1 });
      this.cue('trick', 0.6, 0.2, 150);
      this.teach('breath', 'Cut behind a building, turn corners or vault while they catch their breath', 4.5);
    }
    if (B.on && (this.lazy || this.feet.scuffle.busy)) B.end(L);
    F.open = B.on;
    const keenOn = F.off < 0 && !B.on && !this.lazy && this.hot > 16;
    if (near && gap < 16 && h.seen && K.rest <= 0 && keenOn && near.timer <= 0) this.tackler = near;
    const ready = h.seen && keenOn;
    if (tumbling(p.wipingOut, K, F, dt) && F.off < 0) return;
    K.update(dt, L, ready, near, gap, x, z, p.velocity.x, p.velocity.z, p.grounded === false || !!p.traversing, this.hot, (c) => h.cops.includes(c) && c.state === 'chase' && !this.feet.busy(c));
    if (K.holding || this.lazy || this.feet.scuffle.busy) return;
    this.jink(F.tick(dt, L, p.velocity.x, p.velocity.z, h.seen));
    const covered = B.on && !h.seen && !!near && gap > 5 && !h.obs.sees(near.position.x, near.position.z, x, z);
    if (B.covered(dt, L, covered, F.share(L), this.speed)) { this.breakAway(); return; }
    if (F.off < 0) return;
    K.cancel();
    if (B.on) B.end(L);
    if (slipped(F.off, close, this.dark, this.speed, L)) this.breakAway();
    else if (F.off > 14) F.reset(0.5, L);
  }

  private breakAway() {
    const h = this.h, w = this.W;
    this.dropTrail();
    for (const c of h.cops) c.sees = false;
    this.blind = 4; this.shaken = true; this.footwork.reset(); this.breath.end(w.level);
    this.nextMuster = this.ctx.time + 15;
    w.escape = Math.max(w.escape, 0.35);
  }

  private jink(m: Jink | null) {
    if (!m) return;
    creditMove(this, m);
    const F = this.footwork, k = F.share(this.W.level), fb = this.S.feedback;
    if (F.off >= 0) {
      this.nextMuster = this.ctx.time + 15;
      for (const c of this.h.cops) if (c.state === 'chase' && dist(c.position.x, c.position.z, this.P.position.x, this.P.position.z) < 40) c.wait = Math.max(c.wait, 1.2);
      this.toast('You shook them! Get out of sight', 2.5);
      this.speak('Officer', this.radio.line('muddle', this.scene(undefined, ON_FOOT)));
      this.cue('near_miss', 0.8, 0.35, 250);
      return;
    }
    if (fb?.cue) fb.cue('trick', { strength: 0.3 + k * 0.5, pitch: 0.9 + k * 0.4 });
    else this.rumble(0.15, 80);
    if (this.teach('jink', 'Mix it up to shake them off: cut round corners, duck out of sight, vault and dodge', 4.5)) return;
    if (k >= 0.6 && this.radio.due('toast-shaky', this.ctx.time, 12)) this.toast(`${JINKS[m]}! They are nearly lost`, 2);
  }

  private tackled(c: Officer) {
    const p = this.P, final = this.tackle.worn >= 1;
    void p.perform?.('stumble', final ? 2 : 1, { hold: true });
    this.S.audio?.play('body_fall', { at: p.position, volume: 0.6 });
    this.rumble(0.5, 250); p.shake(0.3);
    this.footwork.score *= 0.5; this.footwork.settle = 3;
    c.ch.oneShot?.(null); this.h.warnedArrest = true;
    if (!final) { this.say('tackled', 10, true, 'Officer'); this.toast(this.tackle.worn > 0.5 ? 'Tackled! One more and they have you' : 'Tackled! Shake them off', 2.5); }
  }

  grip(fill: number) {
    if (!this.scrambleOn || this.P.mode !== 'foot') return fill;
    const K = this.tackle, h = this.h, rate = RESPONSE[this.W.level].hold;
    if (K.holding) return h.arrest < K.worn ? 0.8 * rate : 1e-6;
    if (this.lazy || (fill > 0 && this.moving <= 0)) return fill;
    return 0;
  }

  carry(c: Officer, dt: number) {
    if (this.feet.evasion.move(c, dt)) return true;
    const n = this.tackle.now;
    if (!n || n.c !== c || n.phase === 'wind' || c.state !== 'chase') return this.lunge.carry(c, dt);
    const h = this.h, o = c.position, p = this.P.position, dive = n.phase === 'dive';
    const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1;
    const step = dive ? n.pace * dt : Math.min(Math.max(0, d - GRIP), 10 * dt);
    const ux = dive ? n.dx : dx / d, uz = dive ? n.dz : dz / d;
    const nx = o.x + ux * step, nz = o.z + uz * step;
    if (step > 0 && h.obs.free(nx, nz, 0.3) && !h.obs.crosses(o.x, o.z, nx, nz, false)) { o.x = nx; o.z = nz; o.y = h.groundY(nx, nz, o.y); }
    c.yaw = yawFromDir(dive ? ux : dx, dive ? uz : dz); c.age += dt; c.speed = dive ? n.pace : 0; c.path = null; c.repath = 0; c.stuck = 0; c.anchor = [o.x, o.z];
    this.lunge.show(n, dt);
    return true;
  }

  winded(gap: number) { if (gap < 30) this.say('huff', 30, false, 'Officer'); }

  searchSpot(c: Officer, x: number, z: number, r: number): XZ | null {
    const list = this.h.cops, [vx, vz] = this.h.knownVel, n = list.length;
    const spot = this.W.gaveUp ? null : this.sweep.next(c, c.position.x, c.position.z, x, z, vx, vz, r, list.filter((o) => o.state === 'search').length);
    if (spot) return spot;
    if (n < 2) return null;
    const base = Math.hypot(vx, vz) > 1.5 ? Math.atan2(vz, vx) : 0;
    return this.squad.sweep(list.indexOf(c) + (this.rng() < 0.25 ? 1 : 0), n, x, z, base, r, this.rng());
  }

  wears(fleeing: boolean) { return fleeing && !(this.lazy && this.W.level <= 2); }

  muster(): boolean {
    const h = this.h, w = this.W, L = w.level, want = Math.min(RUN[L].squad, h.q.cops);
    const coming = !h.everSeen && w.grace > 0 && !this.pinned && this.footT > 1;
    if (!want || this.breath.on || this.footwork.off >= 0 || (L >= 3 && this.hot > 45 + (L - 3) * 5) || this.ctx.time < this.nextMuster || this.P.mode !== 'foot' || !(h.seen || coming) || h.indoors || w.searching || w.spent || w.fatigue > (L <= 2 ? 0.5 : 0.7)) return false;
    this.nextMuster = this.ctx.time + 1.5;
    const moving = this.speed > 3, [x, z] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz) || 1;
    const gap = (c: Officer) => dist(c.position.x, c.position.z, x, z), fore = (c: Officer) => ((c.position.x - x) * vx + (c.position.z - z) * vz) / (sp * (gap(c) || 1));
    const near = h.cops.filter((c) => c.state !== 'down' && c.state !== 'return' && gap(c) < 70);
    if (!moving && (near.length || h.everSeen)) return false;
    const short = near.length < want;
    const lag = h.cops.filter((o) => o.state === 'chase' && gap(o) > (short ? 80 : 12) && (!this.screen.shows(o) || (!short && h.cops.length < h.q.cops && !h.inView(o.position.x, o.position.z)))).sort((a, b) => gap(b) - gap(a))[0];
    const front = !short && L >= 2 && moving && !!lag && fore(lag) < 0 && !near.some((c) => fore(c) > 0.4);
    const late = !short && !front && moving && !!lag && gap(lag) > 28 && opening(L, w.chased) && !near.some((c) => gap(c) < 28 || fore(c) > 0);
    if (!short && !front && !late) return false;
    if (short && !lag && h.cops.length >= h.q.cops) return false;
    const head = Math.atan2(vz, vx), least = 30;
    const spread = moving ? 2.6 : 6.283;
    let spots = this.screen.spots(x + vx * 1.5, z + vz * 1.5, least, 70, head, spread, 8), far = false;
    const others = near.map((c): XZ => [c.position.x, c.position.z]);
    for (let t = 0; t < 6; t++) {
      if (!far && (t >= 3 || !spots.length)) { if (late) break; far = true; spots = this.screen.distant(x, z, head, spread); t = 3; }
      if (!spots.length) break;
      const s = freshSide(spots, x, z, others, vx, vz)!;
      spots.splice(spots.indexOf(s), 1);
      const way = new Path(h.obs.findPath(s[0], s[1], x, z, 0.4, 2, 1500));
      if (dist(way.end[0], way.end[1], x, z) > 5) continue;
      const c = far ? s : this.screen.edge(way, least);
      if (!c || way.len - way.project(c[0], c[1], 0, way.len).s > (late ? 45 : far ? 100 : 85) || (late && ((c[0] - x) * vx + (c[1] - z) * vz) / sp < -8)) continue;
      this.nextMuster = this.ctx.time + (near.length + 1 < want ? 2 : !h.everSeen ? 3 : [0, 20, 12, 9, 8, 8][L]);
      if (lag && (front || late || h.cops.length >= h.q.cops)) this.screen.dismiss(lag);
      const o = h.makeCop(c[0], c[1], yawFromDir(x - c[0], z - c[1]), 'chase', null);
      o.speed = 6;
      return true;
    }
    return false;
  }

  followIn(door: XZ, sinceSeen: number) {
    const h = this.h, L = this.W.level;
    const how = this.feet.doors.judge(door, sinceSeen);
    if (how === 'hide') return false;
    let gap = 80;
    for (const c of h.cops) gap = Math.min(gap, dist(c.position.x, c.position.z, door[0], door[1]));
    for (const c of h.cars) if (c.mode === 'chase') gap = Math.min(gap, dist(c.d.x, c.d.z, door[0], door[1]) + 10);
    this.inside?.dispose();
    h.knownVel = [0, 0]; this.queue = null;
    this.inside = new Indoors(this.ctx, L, [door[0], door[1]], gap, () => {
      this.speak('Officer', this.radio.line('hall', this.scene()));
      this.S.audio?.play('whistle', { volume: 0.5 });
      this.rumble(0.3, 180);
    });
    const by = (x: number, z: number) => dist(x, z, door[0], door[1]);
    const C = this.S.characters, crews = (h as Host & { crews?: Crews }).crews;
    this.inside.faces = [...(h.cops as readonly Pursuer[]).filter((c) => c.state !== 'down' && (c.ch?.appearance || c.look)).map((c) => [by(c.position.x, c.position.z), shownBy(C, c.ch, c.look)!] as const),
      ...h.cars.filter((c) => c.mode === 'chase' && C.driver && (c as { crew?: number }).crew !== 0).map((c) => [by(c.d.x, c.d.z) + 10, crews ? crews.driver(C, c.v) : driverOf(C, c.v)] as const)]
      .sort((a, b) => a[0] - b[0]).slice(0, 2).map((q) => q[1]);
    this.inside.known = this.inside.faces.length;
    this.feet.enlist(this.inside);
    if (this.feet.doors.begin(this.inside, how, gap)) return true;
    this.speak('Dispatch', this.radio.line('inside', this.scene()));
    this.toast('They saw you go in and are following you inside!', 4);
    return true;
  }

  private callout?: Callout<Indoors>;
  callIn(door: XZ) {
    this.callout ??= new Callout<Indoors>(this.ctx, this.h, (at) => {
      const i = new Indoors(this.ctx, this.W.level, [at[0], at[1]], 40, () => {
        this.speak('Officer', this.radio.line('hall', this.scene()));
        this.S.audio?.play('whistle', { volume: 0.5 });
      });
      this.feet.enlist(i); this.queue = null;
      return i;
    });
    this.inside = this.callout.report(this.inside, door);
  }

  private emerged() {
    const i = this.inside, h = this.h, w = this.W;
    if (!i) return;
    (h as Host & { crews?: Crews }).crews?.came(i.faces.slice(i.known));
    if (this.callout?.left(i)) { this.feet.doors.leave(i); i.dispose(); this.inside = null; this.clinging = false; return; }
    this.feet.doors.leave(i); i.dispose(); this.inside = null; this.clinging = false;
    if (h.bust || !w.level) return;
    const { x, z } = this.P.position;
    h.knownVel = [0, 0];
    if (i.close || dist(x, z, i.door[0], i.door[1]) < 20) { h.mark(x, z); h.lostTrail = false; w.unseen = 0; return; }
    h.known = i.door; h.lostTrail = true;
    h.seen = false;
    for (const c of h.cars) c.sees = false;
    for (const c of h.cops) c.sees = false;
    w.grace = 0; w.unseen = w.memory; w.searching = true; w.escape = 0;
    this.radio.due('toast-search', this.ctx.time, 0);
    this.toast('Out the other side. Keep moving', 3);
  }

  indoorFill() {
    if (!this.inside) return 0;
    return this.feet.doors.fill(this.inside, this.speed);
  }

  private press(dt: number) {
    const h = this.h, w = this.W, v = this.car;
    if (this.overruns.any) this.overruns.update(!!v && !h.indoors && (this.evasion.off >= 0 || this.shaken));
    if (this.inside && h.indoors) this.inside.update(dt);
    if (this.inside && h.indoors && this.feet.doors.over(this.inside)) { this.inside.dispose(); this.inside = null; }
    this.clinging = !!this.inside || this.feet.standoff.holding;
    this.blind = Math.max(0, this.blind - dt);
    if (this.fumble >= 0 && (this.evasion.off < 0 || w.searching || !v || h.indoors)) this.fumble = -1;
    if (!v || h.indoors || !h.everSeen) { this.live = 0; return; }
    const { x, z } = v.position, E = this.evasion, L = w.level;
    if (this.speed > 3 && w.grace <= 0) { this.hunted += dt; w.chased = Math.max(0, w.chased - dt * (1 - PRESSURE[L].wear)); }
    const s = h.streetOfTarget(x, z), off = !s || !isStreet(s.edge.road);
    let gap = Infinity;
    for (const c of h.cars) if (c.mode === 'chase') gap = Math.min(gap, dist(c.d.x, c.d.z, x, z));

    if (L === 1 && h.seen && (this.opts.maxLevel ?? 5) > 1 && E.off < 0 && !this.holding && !w.spent && this.h.canReport() && !onMission(this.S.activities)) this.provoke(dt);
    if (L > 1 && L < (this.opts.maxLevel ?? 5) && E.off < 0 && !this.holding && !w.spent && !w.gaveUp && h.canReport() && !onMission(this.S.activities)) (this.temper ??= new Temper(this.ctx, h, (who, text) => this.speak(who, text))).update(dt, E.share(L));
    if (!w.searching && !w.gaveUp && this.hunted > (L === 1 ? 3 : 5) && !this.jolt && !this.box.warned) {
      E.ease = tired(this.hunted - 5, L);
      const H = v.handling, move = E.tick(dt, L, this.P.velocity.x, this.P.velocity.z, off, !!H && H.drift > 0.3);
      if (move && E.off >= 0) {
        this.decoy = { at: [x, z], dir: [E.was[0] * 15, E.was[1] * 15] };
        this.overruns.start(x, z, E.was, this.P.velocity.x, this.P.velocity.z, L, (c) => { if (this.pacer.unit === c) this.pacer.drop(4); if (this.bumper.unit === c) this.bumper.end(4); if (this.box.has(c)) this.box.reset(); });
        this.toast('They overshot! Keep going', 2.5);
        this.speak(this.speaker(), this.radio.line('lose', this.scene()));
        this.S.audio?.play('screech', { at: this.spotter()?.v.position, volume: 0.5 });
        if (this.S.feedback?.cue) this.S.feedback.cue('near_miss', { strength: 0.8 });
        else { this.S.audio?.play('pass_by', { volume: 0.5 }); this.rumble(0.35, 250); }
      } else if (move) this.credit(move, E.share(L));
      if (this.fumble < 0 && E.off >= 0 && lost(E.off, gap, this.dark, this.speed, L)) this.fumble = 0;
      if (this.fumble >= 0) {
        this.blind = 1;
        this.fumble += dt;
        if (this.dark >= 0.6 && this.fumble > 0.6) { this.fumble = -1; this.slipAway(); return; }
      } else if (E.off > 18) { E.found(L, 0.8); this.decoy = null; }
    }
    this.live += ((E.off >= 0 ? 1 : 0) - this.live) * Math.min(1, dt * 3);

    if (h.seen) { this.cling.tick(dt, L, true); return; }
    if (w.searching || h.lostTrail || w.spent || w.gaveUp) return;
    const adrift = dist(x, z, h.known[0], h.known[1]), tucked = !!this.refuge && this.refuge.kind !== 'lot';
    this.clinging = this.cling.tick(dt, L, false, gap, off, clamp((E.share(L) - 0.6) * 2, 0, 0.6) + (tucked ? 0.5 : 0), w.fatigue, adrift);
  }

  private provoke(dt: number) {
    const was = this.fled;
    if (this.speed > 15) this.fled += dt;
    if (was < 15 && this.fled >= 15) { this.speak(this.speaker(), this.radio.line('stopNow', this.scene())); }
    if (this.fled < 25) return;
    this.fled = 0;
    const w = this.W;
    w.level = 2; w.heat = THRESHOLDS[2]; w.chased *= 0.3;
    this.h.changed(1);
  }

  private credit(move: Move | 'dodge', k: number) {
    creditMove(this, move);
    const fb = this.S.feedback;
    if (k < 0.3 && this.taught.has('evade1')) return;
    if (fb?.cue) fb.cue('trick', { strength: 0.3 + k * 0.5, pitch: 0.9 + k * 0.4 });
    else { this.rumble(0.1 + k * 0.15, 80); this.S.audio?.play('checkpoint', { volume: 0.25, pitch: 0.9 + k * 0.4 }); }
    if (this.teach('evade1', `Quick moves shake the police. Tap ${slideKey(this.ctx.input, this.S.vehicles?.ride)} while steering to slide round corners`, 5)) return;
    if (k >= 0.7 && this.radio.due('toast-shaky', this.ctx.time, 15)) this.toast(`${MOVES[move]}! They are nearly off your tail`, 2.2);
    if (k >= 0.5) this.say('shaky', 10, true);
  }

  private slipAway() {
    const h = this.h, v = this.car, decoy = this.decoy;
    this.dropTrail();
    const G = SLIP[this.W.level];
    this.blind = G.blind; this.shaken = true; this.nextFront = this.ctx.time + 15; this.decoy = null;
    this.W.escape = Math.max(this.W.escape, G.head);
    if (!v || !decoy) return;
    const [vx, vz] = [this.P.velocity.x / this.speed, this.P.velocity.z / this.speed], [dx, dz] = decoy.dir;
    h.known = decoy.at;
    h.knownVel = (dx * vx + dz * vz) / 15 < 0.3 ? decoy.dir : [-vx * 15, -vz * 15];
  }

  sight(range: number) {
    const hide = Math.min(this.shaken && this.speed > 4 ? (this.car ? SLIP[this.W.level].sight : 0.35) : 1, hiddenSight(this.cover, this.speed, !!this.riding, this.W.level));
    if (this.quit.on) return 0;
    if (this.blind > 0) return 0;
    if (!this.car) {
      if (this.quit.applies) return Math.max(range * hide, PLAIN / 0.8);
      return this.footwork.off >= 0 || this.breath.on ? Math.min(range, 30) * hide : range * hide;
    }
    if (this.respray.busy) return 0;
    if (this.W.searching) return range * 1.1 * hide;
    if (this.cover >= 0.7) return range * hide;
    const env = this.S.env, murk = (1 - 0.3 * (env?.night ?? 0)) * (env?.weather === 'fog' ? 0.5 : 1);
    const far = PRESSURE[this.W.level].sight * murk * (1 - 0.6 * this.W.fatigue);
    return Math.max(range, far);
  }

  airSight() { return this.blind <= 0 && !this.refuge?.roofed && !this.respray.busy && !(this.W.searching && this.cover >= 0.7 && this.speed < 18); }

  pace(base: number, speed: number, gap: number) {
    return this.car ? chaseSpeed(this.W.level, base, speed, gap, this.W.fatigue) * (1 - 0.75 * this.live) : base;
  }

  tune(c: Cruiser, g: DriveGoal) {
    if (!this.car) { c.d.bite = 15; return; }
    const k = PRESSURE[this.W.level], ease = (1 - this.W.fatigue * 0.25) * (1 - 0.35 * this.live);
    g.accel = Math.max(g.accel ?? 0, k.accel * ease); g.grip = Math.max(g.grip ?? 0, k.grip * ease);
    c.d.bite = Math.max(15, g.grip * 1.2);
    tuneUnit(c, g);
  }

  tailGap(base: number, rank: number) {
    return this.car ? PRESSURE[this.W.level].gap + this.W.fatigue * 10 + (this.W.level >= 3 && this.bumper.rest > BUMPS[this.W.level].rest - 2 ? 4 : 0) + Math.min(rank, 4) * (this.W.level >= 3 ? 7 : 10) : base;
  }

  private drive(dt: number) {
    const h = this.h, w = this.W, v = this.car, pc = this.pacer, L = w.level;
    pc.rest -= dt;
    const u = pc.unit as Cruiser | null, sp = this.speed, seen = h.seen || this.clinging;
    const usable = (c: Cruiser) => h.cars.includes(c) && c.v.kinematic !== false && c.mode === 'chase';
    if (u && (!usable(u) || !seen || this.live > 0.5)) pc.drop(this.live > 0.5 ? 4 : 1);
    const j = this.jolt;
    if (j && (j.v !== v || !j.step(dt, this.ctx.input.axis('right', 'left') * -j.way > 0.3))) this.jolt = null;
    this.team.lead(this.bumper, this.box, h.obs).tick(dt, (c) => !!v && usable(c) && !w.searching && !this.cutoff.posts.has(c), h.seen && this.live < 0.3 && !this.box.now);
    this.bumper.update(dt, (c) => !!v && usable(c as Cruiser) && !w.searching && (h.seen || this.dark < 1 || this.bumper.now?.phase === 'back'));
    this.box.update(dt, v && sp <= 4 ? { x: v.position.x, z: v.position.z, vx: 0, vz: 0, hw: v.size.x / 2, hl: v.size.z / 2 } : this.q, this.fx, this.fz, sp, !!v && v.handling?.boosting === true, (c) => !!v && usable(c) && !w.searching && this.live < 0.3, this.box.now ? this.ctx.input.axis('left', 'right') : 0);
    if (!v || h.indoors || w.searching || L < 1) { this.q = null; this.shown = null; if (pc.unit) pc.drop(0); if (this.cutoff.posts.size) this.cutoff.reset(); return; }
    const first = !this.q;
    if (sp > 2) {
      const fx = this.P.velocity.x / sp, fz = this.P.velocity.z / sp;
      if (first) { this.fx = fx; this.fz = fz; this.slowYaw = yawFromDir(fx, fz); this.turn = 0; }
      else {
        const k = Math.min(1, dt * 8), nx = this.fx + (fx - this.fx) * k, nz = this.fz + (fz - this.fz) * k, l = Math.hypot(nx, nz) || 1;
        this.fx = nx / l; this.fz = nz / l;
        const lag = wrapAngle(yawFromDir(this.fx, this.fz) - this.slowYaw);
        this.slowYaw = wrapAngle(this.slowYaw + lag * Math.min(1, dt * 2.5));
        this.turn = Math.abs(lag) * 2.5;
      }
    }
    this.q = { x: v.position.x, z: v.position.z, vx: this.P.velocity.x, vz: this.P.velocity.z, hw: v.size.x / 2, hl: v.size.z / 2 };
    const busy = (c: Cruiser) => c === pc.unit || c === this.bumper.unit || this.box.has(c) || this.cuts.cut.has(c) || c.v.kinematic === false;
    if (this.allows('intercept') && seen) {
      const [kx, kz] = h.known, [kvx, kvz] = h.knownVel, ksp = Math.hypot(kvx, kvz);
      const cut = ksp > 4 ? this.cutoff.update(dt, L, w.fatigue < 0.7 && this.live < 0.3 ? h.streetOfTarget(kx, kz) : null, kx, kz, kvx / ksp, kvz / ksp, ksp, h.cars, busy) : null;
      if (cut) this.announce(cut.u, cut.m);
    } else if (this.cutoff.posts.size) this.cutoff.reset();
    if ((this.think -= dt) > 0) return;
    this.think = 0.4;
    const [vx, vz] = yawForward(v.yaw);
    const B = this.box, heavy = HEAVY.has(v.kind) || v.size.z > 6.5;
    const press = L >= 3 && this.hunted > 5 && w.fatigue < 0.75 && !onMission(this.S.activities);
    if (h.seen && this.live < 0.3 && this.turn < 0.5 && !B.now && (press || this.bumper.want || B.want)) {
      const free = h.cars.filter((c) => usable(c) && !c.pulling && !busy(c) && !this.cutoff.posts.has(c));
      const front = u && pc.now?.up && !pc.now.join ? u : null;
      if (this.allows('box') && !this.bumper.now && (B.want || (press && !this.bumper.want && this.fx * vx + this.fz * vz > 0.9 && (sp < 17 || this.team.keen || (this.bumper.rest <= 0 && this.rng() < 0.4)))) && B.start(this.q, this.fx, this.fz, sp, L, heavy, free, front, this.rng)) {
        if (front && B.has(front)) { pc.now = null; this.shown = null; pc.rest = 3; }
        return;
      }
      if (this.bumper.start(this.q, this.fx, this.fz, sp, v.yaw, L, heavy, free, (k) => this.allows(k))) { B.rest = Math.max(B.rest, 5); return; }
    }
    if (press && h.seen && this.live < 0.3 && !B.now && !heavy && this.allows('pit') && this.allows('flank')) this.team.pick(this.q, this.fx, this.fz, sp, h.cars.filter((c) => usable(c) && !c.pulling && !busy(c) && !this.cutoff.posts.has(c)));
    if (!pc.unit && !B.now && seen && this.live < 0.3 && sp > 8 && this.fx * vx + this.fz * vz > 0.8 && this.turn < 0.5 && this.hunted > (L < 2 ? 8 : 0.5) && w.fatigue < 0.8 && this.allows('flank'))
      pc.pick(this.q, h.cars.filter((c) => usable(c) && !c.pulling && !busy(c) && !this.team.has(c) && !this.cutoff.posts.has(c)), this.fx, this.fz);
    const lead = pc.unit as Cruiser | null;
    if (lead && pc.now?.up && lead !== this.shown) {
      this.shown = lead;
      if (this.radio.due('flanked', this.ctx.time, 10)) {
        this.ctx.events.emit('police:tactic', { tactic: 'flank', at: [lead.d.x, lead.d.z] });
        this.S.audio?.play('siren_blip', { at: lead.v.position, volume: 0.7 });
        this.say('flank', 30, false, callsign(lead.v.id));
      }
    }
  }

  private announce(c: Cruiser, m: { x: number; z: number; name?: string }) {
    this.ctx.events.emit('police:tactic', { tactic: 'intercept', at: [m.x, m.z] });
    this.say('intercept', 25, this.W.level >= 3 && this.ctx.time - this.spokeAt > 8, callsign(c.v.id), m.name);
    return c;
  }

  get boxed() { return this.box.warned; }
  braced(c: Cruiser) { return this.box.warned && this.box.has(c); }

  aim(c: Cruiser) { return this.cutoff.posts.size ? this.cutoff.aim(c) : null; }

  private winding(k: Bump, c: Cruiser) {
    this.ctx.events.emit('police:tactic', { tactic: k, at: [c.d.x, c.d.z] });
    this.S.audio?.play('siren_chirp', { at: c.v.position, volume: 0.9 });
    this.cue('warn', 0.6, 0.3, 200);
    this.speak(callsign(c.v.id), this.radio.line(k, this.scene()));
    this.teach(k, k === 'pit' ? 'They want to spin you! Swerve off or brake hard' : 'Bumper bump incoming! Swerve off', 3);
  }

  private bump(k: Bump, c: Cruiser, spin: number) {
    const v = this.car;
    if (!v) return;
    const L = Math.max(3, this.W.level), bulk = clamp(9.5 / Math.max(1, v.size.x * v.size.z * 1.1), 0.65, 1.15);
    this.jolt = k === 'pit' ? new Jolt(v, spin, BUMPS[L].twist * bulk, 0.4) : new Jolt(v, this.rng() < 0.5 ? 1 : -1, 0.1 + L * 0.04, 0.25);
    this.evasion.shaken(1.5);
    const at = { x: (c.d.x + v.position.x) / 2, y: v.position.y + 0.6, z: (c.d.z + v.position.z) / 2 };
    this.S.audio?.play(k === 'pit' ? 'crash' : 'crash_light', { at, volume: 0.7 });
    if (k === 'pit') this.S.audio?.play('screech', { at: v.position, volume: 0.6 });
    this.S.fx?.burst('sparks', at, { count: k === 'pit' ? 10 : 6, velocity: this.P.velocity });
    this.P.shake(k === 'pit' ? 0.45 : 0.35);
    this.rumble(0.6, 250);
    this.queue = { t: 1, who: callsign(c.v.id), text: this.radio.line(k === 'pit' ? 'pitHit' : 'ramHit', this.scene()), any: true };
  }

  private dodged(k: Bump, c: Cruiser) {
    this.say(k === 'pit' ? 'pitMiss' : 'ramMiss', 10, true, callsign(c.v.id));
    const E = this.evasion;
    if (E.off < 0 && this.hunted > 5) { E.gain(this.W.level, 0.6 + this.team.bonus(this.W.level)); this.credit('dodge', E.share(this.W.level)); }
  }

  steer(c: Cruiser, dt: number) {
    if (this.overruns.any && this.overruns.drive(c, dt)) return true;
    if (!this.q) return false;
    if (this.cuts.steer(c, dt)) return true;
    const L = this.W.level, k = PRESSURE[L];
    if (this.team.has(c) && this.team.drive(c, dt, this.q, this.fx, this.fz, this.speed, k.top, k.accel)) return true;
    if (this.box.has(c)) return this.box.drive(c, dt, this.q, this.speed, k.top, k.accel);
    if (this.bumper.unit === c) return this.bumper.drive(c, dt, this.q, this.fx, this.fz, this.speed, this.turn, k.top, k.accel);
    if (this.pacer.unit !== c) return false;
    return this.pacer.drive(c, dt, this.q, this.fx, this.fz, this.speed, { level: L, top: k.top, accel: k.accel });
  }

  reinforce(active: number): Cruiser | null {
    const led = this.cutoff.lead?.arrive(active); if (led !== undefined) return led;
    const h = this.h, w = this.W, every = PRESSURE[w.level].front;
    if (!every || active < 1 || !(h.seen || this.clinging) || !this.car || w.fatigue > 0.7 || this.live > 0.3 || this.speed < 8) return null;
    if (this.ctx.time < this.nextFront) return null;
    const [vx, vz] = h.knownVel, [kx, kz] = h.known, s = h.onStreet(kx, kz, 3);
    if (!s || !isStreet(s.edge.road) || s.edge.road.tunnel) return null;
    const fwd = s.dx * vx + s.dz * vz > 0;
    const ok = (q: Snap) => {
      const d = dist(q.x, q.z, kx, kz);
      if (w.level === 1 && d > 160) return false;
      return d > 80 && h.obs.inBounds(q.x, q.z, 10) && !q.edge.road.tunnel && !q.edge.road.bridge && (d > 290 || !h.inView(q.x, q.z)) && !this.S.vehicles.near(q.x, q.z, 10).length;
    };
    const make = (q: Snap, dx: number, dz: number, off = 0) => {
      const c = h.makeCar(q.x - dz * off, q.z + dx * off, yawFromDir(dx, dz), 'chase');
      if (c) { h.enlist(c); c.d.speed = 14; this.nextFront = this.ctx.time + every; }
      return c;
    };
    const legal = (q: Snap & { fwd: boolean }) => q.edge.road.width >= 6.5 && (!q.edge.road.oneway || q.fwd);
    const lead = () => {
      if (this.pacer.unit || !this.allows('flank')) return null;
      for (const m of meetings(h.roads, s, fwd, clamp(this.speed * 5.5, 90, 160), 260).slice(0, 5)) {
        if (!m.side) continue;
        const out = dist(m.side.x, m.side.z, m.x, m.z), on = h.roads.ahead(m.edge, m.edge.dx * m.dx + m.edge.dz * m.dz > 0, 90, true);
        if (!on || !legal(on) || dist(on.x, on.z, m.x, m.z) < 50) continue;
        const q = [22, 34, out].map((r) => h.roads.ahead(m.side!, !m.side!.fwd, Math.max(0, out - r))).find((o) => o && legal(o) && ok(o));
        if (!q) continue;
        const pts = h.roads.route(q, on, { wrongWay: 20 });
        if (pts.length < 2 || new Path(pts).len > 170) continue;
        const k = q.fwd ? 1 : -1, c = make(q, q.dx * k, q.dz * k);
        if (c) { c.d.speed = 10; this.pacer.lead(c, 2, { pts, to: [m.x, m.z], fx: m.dx, fz: m.dz }); }
        return c;
      }
      for (const len of [130, 180, 230, 300]) {
        const q = h.roads.ahead(s, fwd, len);
        if (!q || !legal(q) || !ok(q) || stretch(h.roads, q, q.fwd, 80).length < 2) continue;
        const k = q.fwd ? 1 : -1, c = make(q, q.dx * k, q.dz * k);
        if (c) { c.d.speed = 6; this.pacer.lead(c, Math.max(1.2, q.edge.road.width / 2 - c.d.hw)); }
        return c;
      }
      return null;
    };
    const meet = () => {
      if (!this.allows('intercept') || w.level === 1 || this.cutoff.paceOnly) return null;
      const timed = this.cuts.arrive(s, fwd, ok, make); if (timed) return timed;
      const aim = clamp(this.speed * 5, 100, 170);
      const cost = (m: Meeting) => Math.abs(m.len - aim) + (armOf(m) === this.arm ? 60 : 0) + ([...this.cutoff.posts.values()].some((p) => p.m.x === m.x) ? 200 : 0);
      for (const m of junctions(h.roads, s, fwd, 70, 280).sort((p, q) => cost(p) - cost(q)).slice(0, 6)) {
        const side = m.side!, q = [side, h.roads.ahead(side, side.fwd, 25, true), h.roads.ahead(side, side.fwd, 50, true)].find((o) => o && ok(o));
        if (!q) continue;
        const back = q.fwd ? -1 : 1;
        const c = make(q, q.dx * back, q.dz * back);
        if (!c) return null;
        this.arm = armOf(m);
        const eta = dist(q.x, q.z, m.x, m.z) / 16, due = m.len / Math.max(10, this.speed);
        c.d.speed = clamp(dist(q.x, q.z, m.x, m.z) / Math.max(2, due), 8, 22);
        if (eta < due + 3) this.cutoff.post(c, m);
        return this.announce(c, m);
      }
      for (const len of [240, 305]) {
        const q = h.roads.ahead(s, fwd, len);
        if (!q || q.edge.road.oneway || q.edge.road.width < 8 || !ok(q)) continue;
        const k = q.fwd ? -1 : 1, c = make(q, q.dx * k, q.dz * k, laneOf(q.edge.road));
        return c && this.announce(c, { x: q.x, z: q.z, name: q.edge.road.name });
      }
      return null;
    };
    const tuck = () => {
      if (w.level !== 1) return null;
      for (const len of [70, 95]) {
        const q = h.roads.ahead(s, !fwd, len);
        if (!q || q.edge.road.tunnel || (q.edge.road.oneway && q.fwd) || h.inView(q.x, q.z) || this.S.vehicles.near(q.x, q.z, 10).length || !h.obs.sees(q.x, q.z, kx, kz)) continue;
        const k = q.fwd ? -1 : 1, c = make(q, q.dx * k, q.dz * k);
        if (c) c.d.speed = this.speed;
        return c;
      }
      return null;
    };
    const c = w.level === 1 ? lead() ?? tuck() : w.level >= 3 && this.pacer.unit && this.rng() < 0.75 ? meet() ?? lead() : lead() ?? meet();
    if (!c) this.nextFront = this.ctx.time + 1.5;
    return c;
  }

  late(chasers: Cruiser[]) {
    const w = this.W, c = chasers[0];
    return !!this.car && !this.h.everSeen && w.grace > 0 && !this.pinned && !this.opts.at && chasers.length === 1 && c.age > 4 &&
      dist(c.d.x, c.d.z, this.h.known[0], this.h.known[1]) > 110 && this.radio.due('late', this.ctx.time, 3);
  }

  recycle() {
    const h = this.h, w = this.W;
    if (!PRESSURE[w.level].front || !this.car || this.ctx.time < this.nextFront || w.searching) return;
    const pack = h.cars.filter((c) => c.mode === 'chase');
    if (pack.length < Math.min(RESPONSE[w.level].cars, h.q.cars)) return;
    const [x, z] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz) || 1;
    let worst: Cruiser | null = null, far = this.pacer.unit ? (w.level >= 3 ? 75 : 110) : 45;
    for (const c of pack) {
      const ox = c.d.x - x, oz = c.d.z - z, d = Math.hypot(ox, oz);
      if (d > far && -(ox * vx + oz * vz) / sp > 0 && c.age > 4 && c !== this.pacer.unit && c !== this.bumper.unit && !this.box.has(c) && !this.cutoff.posts.has(c) && !h.inView(c.d.x, c.d.z)) { far = d; worst = c; }
    }
    const handed = w.level === 1 && far > 80 && h.seen && this.hunted < 45 && this.evasion.share(1) < 0.6 && (!worst?.d.path || worst.d.remaining > 130 || worst.d.speed < this.speed * 0.7);
    if (worst && (handed || far > 110 && w.level > 1 || w.level >= 3 && pack.some((c) => c !== worst && dist(c.d.x, c.d.z, x, z) < 80)) && this.reinforce(pack.length)) h.dropCar(worst, true);
  }
}
