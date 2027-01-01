import { underfoot } from '../../../core/paved-floors.ts';
import { hearing } from '../peaceful-audio/events.ts';
import { struckStuff } from '../nsound/struck.ts';
import { Impacts } from '../ncol1/impact.ts';
import { GROUP, RAPIER, groups, type V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { LooseThud, offFeet } from '../move-green/loose.ts';
import { attachCarFx, type CarFx } from '../carfx/index.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { attachEngines } from '../engineaudio/bank.ts';
import { wearOf } from '../nfurn/wear.ts';
import { isHeavy, isOpen, isOpenAir, type Engines } from '../engines.ts';
import { SOUNDS, surfaceOf, type SoundDef, type Surface } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import { burnOn } from '../../traffic/nchase/scene.ts';
import { crashSeverity } from '../model.ts';
import { sweep } from '../nfence/street.ts';
import { joltOf, reportedGlance, reportedStuff, spotOf, zoneCues, zoneOf, type Spot, type Touch } from './contact.ts';
import { Footfalls, treadCues, type Fall } from './footfalls.ts';
import { crossCurb } from '../ncol1/curbs.ts';
import { PASS_PEAK } from './impact-sound.ts';
import { Footwork, approach, crashCues, glancing, groundOf, handlingOf, jumpCues, landCues, panOf, scuffOf, stepCues, stuffOf, throughCabin, whooshOf, windLevel, type Cue, type Pass, type Stuff } from './model.ts';
import { Touches, sideOf } from './touches.ts';
import { Steady, grindOf, leaning } from '../ncol1/grind.ts';
import { Perspective, intoFrame, reportedView } from './view.ts';
import { Bed, reinforce, warm, type Shot } from './voicing.ts';
import { voiceKnocks } from '../ncol1/knocks.ts';

const WARM = ['stride_push', 'stride_soft', 'stride_loose', 'stride_cloth', 'stride_rattle', 'scuff_hard', 'scuff_soft', 'scuff_loose', 'body_rustle', 'touchdown_hard', 'touchdown_soft', 'whoosh_car', 'whoosh_heavy'];
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const ID = { x: 0, y: 0, z: 0, w: 1 }, STATIC = groups(GROUP.all, GROUP.static);
const top = (p: V3, h = 0.8): V3 => ({ x: p.x, y: p.y + h, z: p.z });

export class Action {
  private ctx: Ctx; private m: Mixer; private e: Engines; private shot: Shot;
  private floor: (name?: string) => Surface;
  private detail: boolean;
  private feet = new Footwork();
  private legs = new Footfalls(); private onFoot = false; private fastest = 0;
  private lean = 0; private spot: Spot = { x: 0, z: 0 }; private touches: Touches;
  private foot = 0; private under: Surface = 'concrete';
  private lastLand = -9; private lastAttack = -9; private air = 0;
  private fall: Bed;
  private loose: LooseThud;
  private car: Vehicle | null = null;
  private eye = new Perspective(); private eyeAt = { x: 0, y: 0, z: 0 };
  private vel = { x: 0, z: 0 };
  private struck = new Map<Vehicle, { c: RAPIER.Collider; force: number; t: number }>();
  private crashed = new Map<number, number>();
  private passed = new Map<object | number, number>();
  private pass: Pass = { t: 0, gap: 0, rel: 0 };
  private lastWhoosh = -9; private probeT = 0; private bumped = -9; private scraped = -9; private rubbed = -9; private peak = 0; private prev = 0;
  private steady = new Steady();
  private touch: Stuff = 'wall'; private touching = false; private rub = 0;
  private fires: { v: Vehicle; age: number; bed: Bed; at: V3 }[] = [];
  private hopping = false;
  private fx: CarFx | null = null;
  private cam = { x: 0, y: 0, z: 0 }; private o = { x: 0, y: 0, z: 0 }; private d = { x: 0, y: 0, z: 0 };

  constructor(ctx: Ctx, m: Mixer, engines: Engines, shot: Shot, floor: (name?: string) => Surface, guard: (f: () => void) => void) {
    this.ctx = ctx; this.m = m; this.e = engines; this.shot = shot; this.floor = floor;
    this.detail = m.maxVoices > 20; this.fall = new Bed(m);
    const on = <K extends keyof GameEvents>(k: K, f: (p: GameEvents[K]) => void) => hearing(ctx.events).on(k, (p) => { if (ctx.services.player) guard(() => f(p ?? ({} as GameEvents[K]))); });
    warm(m, WARM);
    guard(() => { attachEngines(m, ctx.assets); this.fx = attachCarFx(ctx, m, engines, on); if (this.fx) voiceKnocks(m); });
    this.e.cockpit.misfires = !(ctx.services.vehicles as { status?: unknown } | undefined)?.status;

    this.touches = new Touches(ctx, m, engines, (c, o) => this.play(c, o), (c) => this.stuff(c), on, guard);
    this.loose = new LooseThud(ctx, on, (c) => this.play(c));
    ctx.physics?.onImpact?.((a, b, force) => { this.hit(a, b, force); this.hit(b, a, force); });
    on('player:teleport', () => { this.feet.reset(); this.legs.reset(); this.touches.mount(this.car); this.teleported = true; });
    on('player:step', (p) => {
      if (this.onFoot && this.legs.covers(Math.abs(p.speed) || 3, this.pace())) return;
      this.step(p.surface, p.speed, this.foot ^ 1);
    });
    on('player:jump', (p) => { this.remember(p.surface); this.play(jumpCues(this.under, this.feet.pace)); });
    on('player:land', (p) => {
      const v = this.me.velocity, pace = v ? Math.hypot(v.x, v.z) : 0;
      this.remember(p.surface); this.lastLand = ctx.time; this.feet.reset(); this.legs.mark();
      const cues = landCues(this.under, p.speed || 4, pace);
      if (groundOf(this.under) === 'hard' && this.wet() > 0.6) cues.push({ name: 'puddle_splash', volume: 0.8 });
      this.play(cues);
    });
    on('player:attack', () => { this.lastAttack = ctx.time; this.shot('body_rustle', { volume: 0.9, pitch: 1.1 }); });
    on('player:damaged', (p) => {
      if (p.source === 'vehicle') { const cues = [{ name: 'body_fall', volume: 1.2, delay: 0.45 }, { name: 'scuff_hard', volume: 1.2, pitch: 0.8, delay: 0.5 }]; if (!this.loose.struck(cues)) this.play(cues); }
      else if ((p.amount ?? 1) >= 1 && !p.source?.match(/drown|fire|burn/i)) this.shot('body_rustle', { volume: 1, delay: 0.03 });
    });
    on('vehicle:enter', (p) => { if (p.vehicle && !isOpenAir(p.vehicle) && p.vehicle.kind !== 'bus') this.shot('body_rustle', { volume: 0.9, pitch: 0.85, delay: 0.25 }); });
    on('vehicle:exit', (p) => {
      if (!p.vehicle || isOpenAir(p.vehicle) || p.vehicle.kind === 'bus') return;
      const s = this.ground(p.vehicle);
      this.play([{ name: 'body_rustle', volume: 0.8, delay: 0.15 }, { name: `step_${s}`, volume: 1.1, delay: 0.35 }]);
    });
    on('vehicle:crash', (p) => this.crash(p));
    on('vehicle:wrecked', ({ vehicle: v }) => {
      if (!v || isOpen(v.kind) || this.fires.some((f) => f.v === v)) return;
      this.shot('wreck_ignite', { ...this.from(v, this.mine(v)), delay: 0.15 });
      if (this.fires.length >= 6) this.fires.shift()!.bed.stop();
      this.fires.push({ v, age: 0, bed: new Bed(m), at: { x: 0, y: 0, z: 0 } });
    });
    on('vehicle:land', ({ vehicle: v, force }) => {
      if (!v || !(force > 1.5) || isOpen(v.kind)) return;
      const mine = this.mine(v), k = smoothstep(1.5, 8, force), o = this.from(v, mine);
      if (!mine && this.m.dist(v.position) > 60) return;
      this.bumped = ctx.time;
      this.play([{ name: 'bump_suspension', volume: 0.7 + k * 0.9, pitch: isHeavy(v.kind) ? 0.75 : 0.95 - k * 0.15 }, { name: 'hit_mass', volume: k > 0.4 ? k * 0.6 : 0 }, { name: 'tire_chirp', volume: k > 0.3 && groundOf(this.ground(v)) === 'hard' ? 0.4 : 0, delay: 0.02 }], o);
    });
    on('vehicle:hop', () => this.shot('bump_bike', { volume: 0.4, pitch: 1.2 }));
    on('vehicle:fall', ({ vehicle: v, up, force }) => {
      if (up) return this.shot('body_rustle', { volume: 1 });
      const s = this.ground(v), k = clamp((force || 5) / 10, 0.4, 1.2), sc = scuffOf(s);
      { const cues = [{ name: 'touchdown_soft', volume: k, delay: 0.4 }, ...(sc ? [{ name: sc, volume: 1.3 * k, pitch: 0.75, delay: 0.45 }, { name: sc, volume: 0.8 * k, pitch: 0.7, delay: 0.8 }] : [])]; if (!this.loose.spilled(v, cues)) this.play(cues); }
      if (groundOf(s) === 'hard') this.shot('scrape', { volume: 0.5 * k, pitch: 1.4, delay: 0.25 });
    });
  }

  private impacts = new Impacts();
  private teleported = false;
  get view() { return this.eye.view; }
  private get me() { return this.ctx.services.player; }
  private mine(v?: Vehicle | null) { return !!v && v === this.me.vehicle; }
  private from(v: Vehicle, mine: boolean, p: V3 = v.position): PlayOpts { return mine ? {} : { at: top(p), outside: true }; }
  private wet() { return this.indoors() ? 0 : this.ctx.services.env?.wetness || 0; }
  private indoors() { const s = this.ctx.services; return !!(s.interiors?.inside || s.homes?.current || s.env?.indoors); }
  private ground(v: Vehicle) { const p = v.position; return surfaceOf(underfoot(this.ctx.services, this.ctx.services.world?.surfaceAt(p.x, p.z, p.y + 0.5), p.x, p.y, p.z)) ?? 'asphalt'; }
  private remember(name?: string) { this.under = this.floor(name); }
  private play(cues: Cue[], o: PlayOpts = {}, scale = 1) {
    for (const c of cues) {
      if (!(c.volume > 0.03)) continue;
      const p = { ...o, pan: panOf(c, o.pan), volume: c.volume * scale, pitch: c.pitch, delay: c.delay || undefined, force: c.force };
      this.shot(c.name, p); reinforce(this.m, c.name, p);
    }
  }
  settle(queue: { def: SoundDef; o: PlayOpts }[]) {
    this.impacts.settle(queue);
    if (!this.lean) return;
    for (const q of queue) if (!q.o.at && /^crash/.test(q.def.name)) q.o = { ...q.o, pan: this.lean };
    this.lean = 0;
  }
  private cabinCut() { return this.e.ear.cabin > 0.3 ? throughCabin(this.e.ear.cabin, 14000, 2000) : undefined; }

  private pace() { const v = this.me.velocity; return v ? Math.hypot(v.x, v.z) : 0; }
  private step(name: string | undefined, raw: number, foot: number, kind: Fall = 'step') {
    const speed = Math.abs(raw) || 3, soft = kind === 'settle';
    this.remember(name); this.foot = foot;
    const p = this.me.position, wet = this.wet();
    this.play(treadCues(this.under, raw, wet, soft ? 0.5 : 1));
    if (!soft) this.play(stepCues({ surface: this.under, speed, foot, x: p.x, z: p.z, wet, detail: this.detail }));
  }
  private underfoot(): string | undefined {
    const me = this.me as { surface?(): string };
    if (typeof me.surface === 'function') return me.surface();
    const p = this.me.position;
    return this.indoors() ? undefined : this.ctx.services.world?.surfaceAt(p.x, p.z, p.y) || 'concrete';
  }
  private walk(dt: number) {
    const me = this.me, v = me.velocity, t = this.ctx.time;
    const on = me.mode === 'foot' && !me.dead && !!v && !(this.ctx.services as { skate?: { riding?: boolean } }).skate?.riding;
    const grounded = me.grounded ?? true;
    this.air = on && !grounded ? this.air + dt : 0;
    this.fall.set('speed_wind', this.air > 0.5 ? windLevel(Math.max(0, -v.y) * 1.6, true) * 0.7 : 0, 0.9, dt);
    const off = offFeet(me);
    this.onFoot = on && !me.traversing && !off;
    if (!this.onFoot) this.legs.reset();
    if (!on) { this.feet.reset(); return; }
    const sp = Math.hypot(v.x, v.z);
    this.fastest = Math.max(sp, this.fastest - dt * 12);
    const foot = this.onFoot ? this.legs.step(dt, me.character, sp, grounded || this.air < 0.2) : -1;
    if (foot >= 0) this.step(this.underfoot(), this.legs.kind === 'brace' ? this.fastest : Math.max(0.8, sp), foot, this.legs.kind);
    const move = this.feet.step(dt, v.x, v.z, grounded && !off && t - this.lastLand > 0.25 && t - this.lastAttack > 0.6);
    if (!move) return;
    if (!this.indoors()) this.remember();
    const k = this.feet.power, sc = scuffOf(this.under), g = groundOf(this.under);
    if (move === 'start') { this.shot('body_rustle', { volume: 0.6 }); if (sc && g === 'loose') this.shot(sc, { volume: 0.35, pitch: 1.2 }); return; }
    if (sc) this.shot(sc, { volume: (0.4 + k * 0.7) * (g === 'carpet' ? 0.5 : 1), pitch: g === 'carpet' ? 0.8 : move === 'turn' ? 1.1 : 1 });
    if (k > 0.4) this.shot('body_rustle', { volume: 0.5 + k * 0.5, delay: 0.04 });
    if (k > 0.6 && this.detail) this.shot('stride_rattle', { volume: 1.2, delay: 0.05 });
  }

   
  request(def: SoundDef, o: PlayOpts): boolean { return this.loose.bailed(def.name, o) || this.revoice(def, o); }
  private revoice(def: SoundDef, o: PlayOpts): boolean {
    const v = this.ctx.services.player?.vehicle;
    if (!v || o.at || this.me.mode !== 'drive') return false;
    if (v.health < 60 && wearOf(this.m).request(v, def.name, o)) return true;
    switch (def.name) {
      case 'impact_soft': {
        const t = this.ctx.time, two = isOpen(v.kind);
        if (o.pitch === undefined) return false;
        const k = clamp(((o.volume ?? 0.8) - 0.6) / 1.4);
        if (t - this.bumped < (k > 0.6 ? 0.2 : 0.4)) return true;
        this.bumped = t;
        const vol = 0.3 + k * 0.9, pitch = two ? 1 : isHeavy(v.kind) ? 0.78 : 1;
        const s = this.e.tracks.get(v)?.surface ?? 'asphalt', soft = groundOf(s) === 'soft';
        if (!two && crossCurb(this.ctx, this.m, this.e, v, k, s)) return true;
        this.m.play(SOUNDS.get(two ? 'bump_bike' : 'bump_suspension')!, { volume: vol * (soft ? 0.7 : 1), pitch });
        if (k > 0.6 && !two) this.shot('hit_cabin', { volume: k * 0.45, pitch });
        if (soft && k > 0.3) this.shot('touchdown_soft', { volume: vol * 0.8, pitch: 0.8 });
        return true;
      }
      case 'tire_chirp': return this.e.cockpit.burn.held > 0.6;
      case 'scrape':
        return this.e.sense.scrape > 0.05 || this.touches.live || (handlingOf(v)?.scrape ?? 0) > 0;
      default: return false;
    }
  }

  private hit(a: RAPIER.Collider, b: RAPIER.Collider, force: number) {
    if (this.touches.live) return;
    const tag = this.ctx.physics.tagOf(a);
    if (tag?.kind !== 'vehicle' || !tag.ref) return;
    const v = tag.ref as Vehicle, prev = this.struck.get(v), t = this.ctx.time;
    if (prev && prev.t === t && prev.force >= force) return;
    if (this.struck.size > 64) this.struck.clear();
    if (prev) { prev.c = b; prev.force = force; prev.t = t; } else this.struck.set(v, { c: b, force, t });
  }
  private stuff(c: RAPIER.Collider): Stuff {
    const tag = c.isValid() ? this.ctx.physics.tagOf(c) : undefined, kind = tag?.kind, s = struckStuff(stuffOf, kind, tag?.id);
    if (s !== 'wall' || !kind || !c.isValid()) return s;
    return this.slim(c) && !/build|landmark|wall/.test(kind) ? 'pole' : 'wall';
  }
  private slim(c: RAPIER.Collider) {
    const t = c.shapeType(), S = RAPIER.ShapeType;
    if (t === S.Cylinder || t === S.Capsule) return c.radius() < 0.8 && c.halfHeight() > 0.6;
    if (t === S.Cuboid) { const h = c.halfExtents(); return !!h && Math.max(h.x, h.z) < 0.5 && h.y > 0.9; }
    return false;
  }
  private crash(p: GameEvents['vehicle:crash']) {
    const v = p.vehicle, t = this.ctx.time;
    if (!v || !(Math.abs(p.force) > 0) || (t - (this.crashed.get(v.id) ?? -9) < 0.25 && !p.weighed?.harder)) return;
    if (this.crashed.size > 200) this.crashed.clear();
    this.crashed.set(v.id, t); if (p.other) this.crashed.set(p.other.id, t);
    const ref = this.mine(p.other) ? p.other! : v, mine = this.mine(ref), at = Number.isFinite(p.x) ? p : ref.position;
    if (!mine && this.m.dist(at) > (this.detail ? 70 : 45)) return;
    const said = p as Touch, told = reportedStuff(said), s = p.other ? undefined : this.struck.get(v), c = s && t - s.t < 0.5 ? s.c : undefined;
    let stuff: Stuff = told ?? 'wall';
    if (told) this.touches.live = true;
    else if (p.other) stuff = isOpen(p.other.kind) ? 'fence' : 'car';
    else if (c) stuff = this.touches.stuffOf(c);
    const b = ref.body, lv = b?.isValid() ? b.linvel() : null, kept = lv ? Math.hypot(lv.x, lv.z) : Math.abs(ref.speed);
    const felt = mine && !told && !this.touches.live ? this.touches.crash(ref, ref === v ? p.other : v, c, Math.abs(p.force)) : null;
    const how = felt ?? said, second = !felt && ref !== v;
    const k = Math.max(0.05, crashSeverity(p.force)), own = second ? k : joltOf(how, k);
    const glance = reportedGlance(how, stuff) ?? ((stuff !== 'pole' && stuff !== 'tree') && glancing(ref, at, kept, Math.abs(p.force)));
    const blow = { k, shove: own, stuff, glance, heavy: isHeavy(ref.kind) || (!!p.other && isHeavy(p.other.kind)), mine: mine && !isOpenAir(ref), cabin: this.e.ear.cabin, small: isOpen(ref.kind) };
    let cues = crashCues(blow, this.detail && (mine || this.m.dist(at) < 40), this.m.rng);
    const o = this.from(ref, mine, at);
    if (mine) {
      const spot = spotOf(ref, p, ref !== v, this.spot);
      if (this.detail && !isOpen(ref.kind)) cues.push(...zoneCues(told ? (second ? undefined : said.zone) : zoneOf(spot), own));
      cues = this.impacts.take(cues, { hit: blow, kind: ref.kind, zone: told ? (second ? undefined : said.zone) : zoneOf(spot) });
      o.pan = sideOf(this.m, ref, spot, lerp(0.55, 0.3, k)); this.lean = o.pan * 0.6;
    }
    this.play(mine ? cues : this.detail ? cues : cues.slice(0, 2), o, mine ? 1 : 0.8);
    if (mine) { this.bumped = t; this.passed.set(p.other ?? ref, t); this.fx?.crash(ref, k, stuff, glance, this.lean || undefined, p.weighed?.harder); }
  }

  update(dt: number) {
    const me = this.me, v = me.vehicle, s = this.e.sense, env = this.ctx.services.env;
    if (this.teleported) { this.teleported = false; this.passed.clear(); this.lastWhoosh = this.ctx.time; }
    this.walk(dt);
    this.fx?.tick(dt);
    this.burn(dt);
    s.snow = env?.snow ?? (env?.weather === 'snow' ? 1 : 0);
    if (v !== this.car) {
      this.car = v; this.touches.mount(v); this.scraped = -9; s.scrape = this.rub = s.scrapePan = 0; s.air = s.boost = false; this.hopping = false;
      this.eye.reset();
      if (!v) Object.assign(this.e.ear, { cabin: 0, behind: 1, far: 0.4, hood: 0 });
    }
    if (!v) {
      const vel = me.velocity;
      if (me.mode === 'foot' && vel && !this.indoors()) this.nearMisses(null, me.position, vel.x, vel.z, 0.4);
      return;
    }
    this.listen(v, dt);

    const b = v.body?.isValid() && !v.kinematic ? v.body.linvel() : null;
    if (b) { this.vel.x = b.x; this.vel.z = b.z; } else { this.vel.x = -Math.sin(v.yaw) * v.speed; this.vel.z = -Math.cos(v.yaw) * v.speed; }
    const h = handlingOf(v), i = this.ctx.input, driving = me.mode === 'drive';
    const ride = driving ? this.ctx.services.vehicles?.ride : null;
    s.boost = driving && v.health > 0 && (h?.boosting ?? (i.held('sprint') && i.held('forward') && !i.held('jump')));
    s.air = !!(h?.airborne || ride?.hopping);
    if (ride && this.hopping && !ride.hopping) {
      this.bumped = this.ctx.time;
      const under = this.e.tracks.get(v)?.surface ?? 'asphalt';
      this.play([{ name: 'bump_bike', volume: 0.8 }, { name: `step_${under}`, volume: 1.4, pitch: 0.8 }]);
    }
    this.hopping = !!ride?.hopping;
    this.touches.flush();
    this.rubAlong(dt, v, driving ? h?.scrape : 0);
    this.nearMisses(v, v.position, this.vel.x, this.vel.z, (v.size?.x ?? 1.8) / 2);
  }

  private listen(v: Vehicle, dt: number) {
    const el = this.ctx.camera?.matrixWorld?.elements, yaw = this.me.cameraYaw;
    if (el) { this.eyeAt.x = el[12]; this.eyeAt.y = el[13]; this.eyeAt.z = el[14]; }
    const local = el ? intoFrame(this.eyeAt, v.position, v.object?.quaternion ?? null, v.yaw, this.cam) : null;
    this.eye.step(dt, v, local, reportedView(this.me), !isOpenAir(v), this.me.mode === 'ride', this.e.ear, yaw !== undefined && Math.cos(yaw - v.yaw) < -0.7);
  }

  private probe = new RAPIER.Ball(1.5);
  private isSlim = (c: RAPIER.Collider) => this.slim(c);
  private rubAlong(dt: number, v: Vehicle, reported: number | undefined) {
    const b = v.body, s = this.e.sense, t = this.ctx.time, r = this.touches.rub;
    let want = 0;
    if (b?.isValid() && !v.kinematic && !isOpen(v.kind)) {
      if ((want = r.at(v, t)) > 0) { if (!this.touches.live) want = grindOf(r.pace); this.touch = r.stuff; this.rubbed = t; s.scrapePan = sideOf(this.m, v, r.spot); }
      if (!this.touches.live && Math.hypot(this.vel.x, this.vel.z) > 3) {
        const last = this.struck.get(v);
        if (!want && last && t - last.t < 0.5) this.touch = this.touches.stuffOf(last.c);
        else if (!want && t - Math.max(this.scraped, this.rubbed) > 1) this.touch = 'wall';
        if (reported && reported >= this.prev) { this.peak = reported; this.scraped = t; }
        want = Math.max(want, t - this.scraped < 0.25 ? grindOf(this.peak * 25) : 0);
      }
      if (want > 0.02) s.scrapeName = this.e.cockpit.grinding.name(this.touch);
    }
    this.prev = reported ?? 0;
    this.rub = this.steady.step(dt, v, want, want <= 0 && this.rub > 0 && t - this.rubbed < 1.5 ? leaning(v, r.spot.x) : 0);
    s.scrape = this.rub;
  }

  private nearMisses(self: Vehicle | null, p: V3, vx: number, vz: number, half: number) {
    const t = this.ctx.time, all = this.ctx.services.vehicles?.all;
    const own = Math.hypot(vx, vz), min = self ? (isOpen(self.kind) ? 8 : 11) : 9;
    if (all) for (const o of all) {
      if (o === self || !o.position) continue;
      const dx = o.position.x - p.x, dz = o.position.z - p.z;
      if (Math.abs(dx) > 40 || Math.abs(dz) > 40 || Math.abs(o.position.y - p.y) > 4 || isOpen(o.kind)) continue;
      const parked = Math.abs(o.speed) < 1;
      if (parked && own < 17) continue;
      const ox = -Math.sin(o.yaw) * o.speed - vx, oz = -Math.cos(o.yaw) * o.speed - vz;
      const a = approach(dx, dz, ox, oz, this.pass);
      if (!a || a.t > 0.5 || a.rel < min) continue;
      const big = isHeavy(o.kind), pitch = clamp(0.85 + a.rel / 100, 0.85, 1.25), lead = (big ? 0.38 : PASS_PEAK) / pitch;
      const ahead = big ? Math.max(0, a.t - (o.size?.z ?? 10) * 0.25 / a.rel) : a.t;
      if (ahead > lead + 0.1 || t - (this.passed.get(o) ?? -9) < 2 || t - this.lastWhoosh < (parked ? 0.3 : 0.12)) continue;
      const w = whooshOf(a.rel, a.gap - half - (o.size?.x ?? 1.8) / 2, min);
      if (w < 0.08) continue;
      this.passed.set(o, t); this.lastWhoosh = t;
      const at = { x: p.x + dx + ox * a.t, y: p.y + 1.6, z: p.z + dz + oz * a.t };
      sweep(this.e.street, o, this.shot)(big ? 'whoosh_heavy' : 'whoosh_car', { at, volume: (0.35 + w * 0.95) * (parked ? 0.55 : 1) * (self ? lerp(1, 0.8, this.e.ear.cabin) : 0.9), pitch, delay: Math.max(0, ahead - lead) || undefined, cutoff: this.cabinCut(), range: 10, outside: false });
    }
    if (this.passed.size > 100) for (const [k, at] of this.passed) if (t - at > 3) this.passed.delete(k);
    if (self && this.detail && own > 14 && Math.abs(self.speed) > 14) this.posts(p, vx / own, vz / own, own, half);
  }

  private posts(p: V3, fx: number, fz: number, sp: number, half: number) {
    const ph = this.ctx.physics;
    if (!ph?.world) return;
    const pitch = clamp(0.8 + sp / 80, 0.9, 1.35), lead = 0.16 / pitch, reach = sp * lead, t = this.ctx.time;
    if (t < this.probeT) return;
    this.probeT = t + 0.1;
    const { o, d } = this;
    for (let side = -1; side <= 1; side += 2) {
      const sx = -fz * side * (half + 1.5), sz = fx * side * (half + 1.5);
      o.x = p.x + fx * reach + sx; o.y = p.y + 1; o.z = p.z + fz * reach + sz;
      d.x = fx; d.y = 0; d.z = fz;
      const hit = ph.world.castShape(o, ID, d, this.probe, 0, sp * 0.12, true, undefined, STATIC, undefined, undefined, this.isSlim);
      if (!hit || t - (this.passed.get(hit.collider.handle) ?? -9) < 2) continue;
      this.passed.set(hit.collider.handle, t);
      const c = hit.collider.translation(o), off = Math.abs((c.x - p.x) * -fz + (c.z - p.z) * fx) - half;
      const near = 1 - smoothstep(0.5, 3.2, off);
      if (near > 0.1) this.shot('whoosh_post', { at: { x: c.x, y: p.y + 1.6, z: c.z }, volume: (0.5 + near * 0.9) * smoothstep(10, 28, sp), pitch, delay: hit.time_of_impact / sp, range: 10, cutoff: this.cabinCut(), outside: false });
    }
  }

  private burn(dt: number) {
    let on = this.detail ? 3 : 2;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i], v = f.v;
      f.age = burnOn(v, f.age, dt);
      if (f.age > 60 || v.health > 0 || (!v.object?.parent && !this.ctx.services.vehicles?.all.includes(v))) { f.bed.stop(); this.fires.splice(i, 1); continue; }
      const l = 0.35 * (v.size?.z ?? 4.6), dist = this.m.dist(v.position);
      f.at.x = v.position.x - Math.sin(v.yaw) * l; f.at.y = v.position.y + 1; f.at.z = v.position.z - Math.cos(v.yaw) * l;
      const live = on > 0 && dist < (f.bed.loop ? 70 : 60);
      if (live) on--;
      f.bed.set('fire', live ? (1.2 - f.age / 70) * (isHeavy(v.kind) ? 1.3 : 1) : 0, isHeavy(v.kind) ? 0.85 : 1, dt, 0, f.at);
    }
  }
}
