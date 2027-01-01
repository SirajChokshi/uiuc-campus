import { missionAllowed } from '../peaceful-missions/index.ts';
import { partAllowed } from '../peaceful-story/gate.ts';
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import { padText } from '../../hud/pad.ts';
import type { CameraPose } from '../../player/api.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import * as ride from '../missions/gigs/welcome.ts';
import type { Leg } from '../missions/leg.ts';
import { regular } from '../missions/regulars.ts';
import type { GaugePanel, Session } from '../packs.ts';
import { parseLine } from '../packs/story/cast.ts';
import { Escort } from '../packs/story/escort.ts';
import { anim, attempt } from '../packs/story/hooks.ts';
import { Person, type Crowd } from '../packs/story/person.ts';
import { clamp, lineTime, segDist, toPath } from '../packs/story/rules.ts';
import { inSight, offstage } from '../packs/story/sight.ts';
import { crowdFor } from '../packs/story/stage.ts';
import { kit, type Plan, type Step } from '../plan.ts';
import * as L from './firstday-lines.ts';
import { linger } from './flow.ts';
import { FETCH, metCasey } from '../play-fix/tours/race.ts';
import { CaseyWorld } from '../play-world/tours/casey.ts';
import { friendlyLine, raceAllowed } from '../peaceful-missions/intro-guard.ts';

const COLOR = '#ffb020', PRIZE = 10, DRINK = 'energy';
const PACE = 5.9;
const SOLID = GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.prop;

interface Host { plan: Plan; leg: Leg; walks: number; first: number }
interface Race { phase: 'later' | 'offer' | 'run' | 'over'; way: Path; from: number; to: number; end: XZ; yaw: number; t: number; next: number; lead: number; drank: boolean; could: boolean; later: string[]; step: Step; text: string; panel: GaugePanel; still: number; mark: XZ }

export function firstDay(host: Host) {
  const { plan } = host, sc = plan.script, head = plan.steps[0];
  if (!sc || !head?.npc || host.walks < 2) return;
  const f = new FirstDay(host, head.npc), { begin, enter, tick, draw, end } = sc;
  sc.begin = (s) => { begin?.(s); f.begin(s); };
  sc.enter = (s) => { enter?.(s); f.enter(); };
  sc.tick = (s, dt) => { tick?.(s, dt); f.tick(dt); };
  sc.draw = (s, fx) => { draw?.(s, fx); f.draw(fx); };
  sc.end = (s, won) => { end?.(s, won); f.end(won); };
}

export class FirstDay {
  private host: Host;
  private post: NonNullable<Step['npc']>;
  private s!: Session;
  private crowd!: Crowd;
  casey: Person | null = null;
  private i = -1;
  private junie = false;
  private fresh: boolean;
  private cash: boolean;
  private gems: number;
  private queue: [string, string][] = [];
  private left = 0;
  private full = 0;
  private scene: { t: number; at: XZ; pose: CameraPose | null; off?: () => void; side: number } | null = null;
  private sight: L.Sight | null = null;
  private sightWay: Path | null = null;
  private race: Race | null = null;
  private spare = false;
  private gift = false;
  private prev: XZ = [0, 0];
  private burst: XZ | null = null;
  private world?: CaseyWorld;
  readonly log = { met: false, together: 0, sight: '', drank: false, race: '', said: [] as string[] };

  constructor(host: Host, post: NonNullable<Step['npc']>) {
    this.host = host; this.post = post;
    const steps = host.plan.steps.slice(0, host.walks);
    this.fresh = !!steps[0].gift;
    this.cash = steps.some((q) => q.pay);
    this.gems = Number(/(\d+) (?:of them|are) hidden/.exec(steps.find((q) => q.type === 'collect')?.intro?.[1] ?? '')?.[1] ?? 0);
    steps[0].intro = ['Casey', L.CALL];
    if (this.fresh) { delete steps[0].gift; this.gift = true; }
    for (const q of steps.slice(1)) delete q.intro;
  }

  get now() { return this.scene ? 'hello' : this.race?.phase === 'offer' ? 'offer' : this.race?.phase === 'run' ? 'race' : 'walk'; }
  get finishLine() { return this.race?.end; }

  private get P() { return this.s.ctx.services.player; }
  private get steps() { return this.host.plan.steps; }
  private get onFoot() { return this.P.mode === 'foot' && !this.P.vehicle && !this.s.indoors; }

  begin(s: Session) {
    this.s = s; s.data.firstDay = this; this.prev = s.here;
    this.crowd = crowdFor(s.ctx, s.sites);
    this.world = CaseyWorld.of(s.ctx, s.sites);
    if (this.world) delete this.steps[0].npc;
    const story = s.activities.find((a) => a.id === 'story-1'), c = this.host.leg.course;
    this.junie = !!story && missionAllowed('story-1') && !s.completions('story-1') && dist(story.at, c.sample(c.length).at) < 250;
    if (this.junie) this.pointOn();
    s.prompt({ label: 'Next', at: null, priority: 8, enabled: () => !!this.scene && this.scene.t > 0.6, run: () => { this.left = 0; } });
    s.prompt({ label: 'Chug energy drink and race', at: null, priority: 8, enabled: () => this.race?.phase === 'offer' && this.onFoot && this.s.eco.num(`item.${DRINK}`) > 0, run: () => this.drink() });
  }

  private pointOn() {
    const { leg, walks, first, plan } = this.host, where = leg.name ?? 'the other side of campus';
    for (const q of plan.steps.slice(walks, first)) {
      if (q.intro?.[1] === ride.findWay(where)) q.intro = ['Casey', L.findWay(where, true)];
      else if (q.intro?.[1] === ride.takeRideBlind(leg.car ? 'car' : 'bike', where)) q.intro = ['Casey', L.takeRideBlind(leg.car ? 'car' : 'bike', where)];
    }
    const say = this.s.say.bind(this.s);
    this.s.say = (who, text) => say(who, text === ride.MIDWAY[1] ? L.MIDWAY : text === ride.LAST ? L.LAST : text);
    if (plan.finale) plan.finale = L.farewell(false, !this.mapped);
  }
  private get mapped() { return this.host.first - this.host.walks > 1; }

  private say(lines: string | string[], now = false) {
    if (now) { this.queue = []; this.left = linger(this.full, this.left); }
    this.queue.push(...[lines].flat().map(parseLine));
  }
  private get busy() { return this.queue.length > 0 || this.left > 0; }
  private hush() { this.queue = []; if (this.left > 0) this.s.hud.subtitle('', ''); this.left = 0; }

  private talk(dt: number) {
    if ((this.left -= dt) > 0) return;
    const l = this.queue.shift();
    if (!l) return;
    const [who, said] = l, text = friendlyLine(said), c = this.casey;
    if (!text) return;
    this.left = this.full = lineTime(text);
    this.log.said.push(`${who}: ${text}`);
    this.s.hud.subtitle(who, text, this.left + (this.queue.length ? 0.3 : 0.6));
    if (who === 'Casey' && c?.mode === 'stand') c.gesture('talk', this.left);
    if (this.scene) {
      if (who === 'You') this.hold('talk'); else this.hold('idle');
      this.frame(who === 'You');
    }
  }

  private way(a: XZ, b: XZ): Path {
    const S = this.s.sites;
    return toPath(dist(a, b) < 120 && S.clearLine(a, b) && !S.fenced(a, b) ? [a, b] : [a, ...this.crowd.route(a, b), b], 2);
  }
  private summon(at: XZ) {
    const look = regular(this.s.ctx.services.characters, this.post.appearance);
    const posted = !!this.world && this.i === 0;
    const make = () => new Person(this.crowd, { name: 'Casey', role: 'orientation leader', sex: 'female', pick: 0, look, kept: true }, at, posted ? this.post.yaw : kit.yawTo(at, this.s.here), posted ? this.post.anim : 'idle');
    this.casey = this.world ? this.world.call(at, kit.yawTo(at, this.s.here), make, posted) : make();
    return this.casey;
  }
  private beside(): XZ { return offstage(this.s.ctx, this.s.sites, this.s.here, [5, 7, 10]) ?? this.s.sites.nearby(this.s.here, 2.5, 4, this.P.cameraYaw + 1.2); }
  private come() {
    const c = this.casey;
    if (!c) return;
    const goal = () => this.s.step.at;
    if (c.escort) { c.escort.goal = goal; return; }
    c.accompany(new Escort(this.s.ctx, this.s.sites, (a, b) => this.way(a, b), 0, c.at, this.s.here, goal, true));
  }
  private leave() {
    const c = this.casey;
    if (!c) return;
    this.casey = null;
    if (this.world) { this.world.leave(); return; }
    c.stand('idle', this.s.here); c.gesture('wave', 1.5);
    if (!c.dismiss()) c.remove();
  }

  enter() {
    const was = this.i, i = (this.i = this.steps.indexOf(this.s.step)), q = this.s.step, { walks, first } = this.host;
    this.endScene(false);
    this.stopRace();
    if (i === 0 && this.world && !this.casey) this.summon(this.post.at);
    if (i <= 0) return;
    if (i >= first) { this.give(); this.leave(); return; }
    const met = i === 1 && was === 0 && metCasey(dist(this.s.here, this.post.at), this.steps[0].radius, !!this.s.car);
    if (!this.casey) this.summon(met ? this.post.at : this.beside());
    else if (dist(this.casey.at, this.s.here) > 30) { if (this.world) this.world.rejoin(this.casey, this.beside()); else this.casey.place(this.beside()); }
    if (i >= walks) {
      this.give();
      this.queue = []; this.left = 0;
      if (i === first - 1) this.wait(q.at);
      return;
    }
    if (met) this.greet(); else this.come();
    const lines: string[] = [];
    const way = this.way(this.s.here, q.at);
    if (!this.log.sight && !this.sight) {
      this.sight = L.sightAlong(this.s.sites, way, q.type === 'go' ? q.site?.name : undefined);
      this.sightWay = way;
    }
    if (this.sight && this.sight.s < 40) lines.push(this.pointOut());
    if (q.type === 'collect') lines.push(L.keepsake(this.gems || this.s.sites.collectibles().length));
    else {
      if (this.fresh) lines.push(...L.goal(this.junie));
      this.planRace(way);
      const errand = q.type === 'buy' ? L.treat(this.where(q), this.cash) : `Casey: Stretch those travel legs. ${q.site?.name ?? 'Our next stop'} is this way.`;
      if (this.race) { this.race.later = [...(this.fresh ? L.after(this.junie) : []), errand]; if (!this.fresh) lines.push(L.onward(q.site?.name ?? 'Our next stop')); }
      else { lines.push(errand); if (this.give()) lines.push(L.GIFT); }
    }
    this.queue = this.queue.slice(0, this.scene ? 9 : 1);
    this.say(lines);
  }

  private where(q: Step) {
    const name = q.site?.name ?? 'the shop', host = this.s.sites.shops.find((o) => o.business.id === q.site?.id)?.host;
    return host ? `${name} inside ${host}` : name;
  }
  private pointOut() { const v = this.sight!; this.sight = null; this.log.sight = v.name; return v.line; }

  private wait(at: XZ) {
    const c = this.casey!, spot = this.s.sites.nearby(at, 2.5, 4, kit.yawTo(at, this.s.here) + 1.3);
    c.walk(spot, 3, () => c.stand('idle', this.s.here));
  }

  tick(dt: number) {
    const me = this.s.here, { walks } = this.host, q = this.s.step;
    if (this.i === 0 && this.world) this.casey?.update(dt, me);
    if (this.i === 0) { if (q.npc && segDist(q.at, this.prev, me) < q.radius + (this.s.car ? 10 : 0)) delete q.npc; this.prev = me; return; }
    this.prev = me;
    const c = this.casey;
    if (!c) return;
    c.update(dt, me);
    if (this.i >= walks) { if (c.mode === 'stand') c.face(me); return; }
    this.talk(dt);
    if (this.scene) { this.tendScene(dt); return; }
    if (c.mode === 'follow' && c.speed > 1 && dist(c.at, me) < 12) this.log.together += c.speed * dt;
    if (this.sight && this.sightWay && this.sightWay.project(me).s >= this.sight.s) this.say(this.pointOut());
    if (this.race) this.tendRace(this.race, dt);
  }

  private greet() {
    const c = this.casey!, me = this.s.here;
    this.log.met = true;
    if (!this.fresh) { this.come(); this.say(L.AGAIN); return; }
    this.say(L.HELLO);
    this.s.hush();
    const P = this.P;
    if (!this.onFoot || !P.perform || !P.cameraShot) { this.come(); return; }
    const d = dist(me, c.at) || 1, spot: XZ = [me[0] + ((c.at[0] - me[0]) / d) * 1.8, me[1] + ((c.at[1] - me[1]) / d) * 1.8];
    const cam = this.s.ctx.camera.position, side = (cam.x - me[0]) * -(c.at[1] - me[1]) + (cam.z - me[1]) * (c.at[0] - me[0]) >= 0 ? 1 : -1;
    this.scene = { t: 0, at: [me[0], me[1]], pose: null, side };
    if (!this.hold('idle')) { this.scene = null; this.come(); return; }
    if (d > 2.4 && !this.s.sites.blocked(spot, 0.4)) c.walk(spot, 2.2, () => { c.stand('idle', this.s.here); if (this.scene && this.log.said.at(-1)?.startsWith('Casey')) c.gesture('talk', this.left); }, true);
    else c.stand('idle', me);
    this.scene.off = this.world ? this.world.room(me) : attempt(() => this.s.ctx.services.pedestrians?.keepOut?.(me[0], me[1], 4));
  }
  private hold(a: Anim) {
    void attempt(() => this.P.perform?.(a, 30, { face: kit.yawTo(this.s.here, this.casey!.at), hold: true }));
    return !!this.P.performing;
  }
  private clear(a: V3, b: V3) {
    const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z);
    return d < 0.1 || !this.s.ctx.physics?.raycast(a, { x: x / d, y: y / d, z: z / d }, d + 0.3, SOLID);
  }
  private frame(mine: boolean) {
    const sc = this.scene!, c = this.casey!, me = sc.at;
    let them: XZ = c.at;
    const d0 = dist(me, them) || 1;
    if (c.mode === 'walk' && d0 > 1.8) them = [me[0] + ((them[0] - me[0]) / d0) * 1.8, me[1] + ((them[1] - me[1]) / d0) * 1.8];
    const d = dist(me, them) || 1, ux = (them[0] - me[0]) / d, uz = (them[1] - me[1]) / d, y = this.P.position.y;
    const [back, front, k] = mine ? [them, me, -1] : [me, them, 1];
    const at: V3 = { x: front[0], y: y + 1.5, z: front[1] };
    for (const side of [sc.side, -sc.side]) for (const [r, o] of [[1.5, 0.95], [1.1, 1.3], [0.2, 2.6]]) {
      const p: XZ = [back[0] - ux * k * r - uz * o * side, back[1] - uz * k * r + ux * o * side], from: V3 = { x: p[0], y: y + 1.65, z: p[1] };
      if (this.s.sites.solidAt(p[0], p[1]) || !this.clear(at, from)) continue;
      sc.side = side;
      const first = !sc.pose;
      sc.pose = { from, at: { x: at.x + (back[0] - at.x) * 0.15, y: at.y - 0.08, z: at.z + (back[1] - at.z) * 0.15 }, fov: 42 };
      if (first) attempt(() => this.P.cameraShot?.(() => this.scene?.pose ?? null, { blend: 0.5, collide: true }));
      return;
    }
  }
  private tendScene(dt: number) {
    const sc = this.scene!;
    sc.t += dt;
    if (this.casey!.mode === 'stand') this.casey!.face(this.s.here);
    if (!this.busy || !this.onFoot || dist(this.s.here, sc.at) > 1.5 || sc.t > 25 || (this.P.performing === null && sc.t > 0.5 && !this.hold('idle'))) this.endScene(true);
    else if (this.log.said.length > L.HELLO.length) this.endScene(true);
  }
  private endScene(on: boolean) {
    const sc = this.scene;
    if (!sc) return;
    this.scene = null;
    sc.off?.();
    const P = this.P;
    if (P.performing) attempt(() => void P.perform?.('idle', 0));
    if (sc.pose && P.cameraShotActive) attempt(() => P.cameraShot?.(null, { blend: 0.7 }));
    if (!on) return;
    this.come();
    const to = this.way(this.s.here, this.s.step.at).sample(15).at;
    attempt(() => P.focusCamera?.(this.s.ground(to, 1.5), { seconds: 1.5 }));
  }

  private planRace(way: Path) {
    const len = way.length;
    if (len < 110 || !this.casey || !partAllowed('story:firstday-race') || !raceAllowed(`Race Casey toward ${this.s.step.site?.name ?? 'the finish'}`)) return;
    const S = this.s.sites, from = clamp(len * 0.15, 12, 30);
    let to = Math.min(len - 25, from + 125);
    for (let k = from + 85; k < to + 4; k += 3) if (S.onRoadway(way.sample(k).at)) { to = k - 10; break; }
    while (to > from + 60 && (S.onRoadway(way.sample(to).at) || S.blocked(way.sample(to).at, 1))) to -= 4;
    if (to - from < 55) return;
    const e = way.sample(to);
    this.race = { phase: 'later', way, from, to, end: e.at, yaw: yawFromDir(e.dx, e.dz), t: 0, next: 0, lead: 0, drank: false, could: false, later: [], step: this.s.step, text: this.s.step.text,
      panel: { title: 'Race Casey', gauges: [{ name: 'Stamina', value: 1 }], aside: '', line: '', note: '' }, still: 0, mark: e.at };
  }

  private words(t: string) { return this.s.ctx.input.usingPad ? padText(t) : t; }

  private drink() {
    const r = this.race;
    if (r?.phase !== 'offer' || !this.s.eco.use(DRINK)) return;
    this.drank(r);
    this.start(r);
  }
  private drank(r: Race) {
    r.drank = this.log.drank = true;
    if (this.fresh) { this.spare = true; this.s.eco.bump(`item.${DRINK}`); }
  }
  private start(r: Race) {
    const c = this.casey!;
    r.phase = 'run'; r.t = 0; r.next = 0.5; r.mark = [c.at[0], c.at[1]];
    r.from = Math.min(r.way.project(this.s.here).s, r.to - 40);
    r.step.text = `Race Casey toward ${r.step.site?.name ?? 'the finish'}`;
    this.say(r.drank ? L.DRANK : r.could ? L.GO : L.GO_PLAIN, true);
    this.s.eco.cue('countdown_go', 0.7);
    c.walk(r.end, PACE + 1);
    r.panel.note = this.words('Hold Shift to sprint');
    r.panel.line = `Winner gets $${PRIZE}`;
  }

  private tendRace(r: Race, dt: number) {
    const me = this.s.here, c = this.casey!, mine = r.way.project(me), st = this.s.ctx.state;
    r.t += dt;
    if (r.phase === 'over') { if (r.t > 4 && this.s.gauges === r.panel) this.s.gauges = null; if (r.t > 2.5 && (dist(me, c.at) < 8 || r.t > FETCH) && c.mode === 'stand') this.come(); return; }
    if (r.phase !== 'run' && (mine.s > r.to - 50 || this.s.indoors)) { this.stopRace(); return; }
    if (!this.onFoot) { if (r.phase === 'run') this.stopRace(); return; }
    r.panel.gauges[0].value = clamp(st.stamina / 100, 0, 1);
    if (r.phase === 'later') {
      if (mine.s < r.from * 0.4 || (this.busy && mine.s < Math.min(r.from + 25, r.to - 75))) return;
      if (dist(c.at, me) > 15) return;
      const given = this.give(), drink = this.s.eco.num(`item.${DRINK}`) > 0;
      r.phase = 'offer'; r.t = 0; r.could = drink; r.mark = [me[0], me[1]];
      this.s.gauges = r.panel;
      r.panel.line = `Winner gets $${PRIZE}`;
      r.panel.note = this.words(drink ? 'Press E to chug your energy drink' : 'Get ready');
      this.say(L.dare(drink, PRIZE, given), true);
      return;
    }
    if (r.phase === 'offer') {
      if (this.s.eco.effects.some((e) => e.name === 'Supercharged') && !this.s.eco.num(`item.${DRINK}`)) { this.drank(r); this.start(r); return; }
      const drink = this.s.eco.num(`item.${DRINK}`) > 0;
      if (r.t > (drink ? 9 : 4.5) || (r.t > 2.5 && dist(me, r.mark) > (drink ? 30 : 12))) this.start(r);
      return;
    }
    const theirs = r.way.project(c.at);
    r.lead = mine.d > 25 ? dist(me, r.end) - dist(c.at, r.end) : theirs.s - mine.s;
    r.panel.aside = r.lead < -1.5 ? '1st' : '2nd';
    r.panel.line = r.lead < -1.5 ? 'You’re in the lead!' : r.lead < 4 ? 'Neck and neck' : 'Catch up to Casey';
    if (dist(me, r.end) < 6 || (mine.s >= r.to && mine.d < 20) || dist(me, r.step.at) < dist(r.end, r.step.at)) { this.finish(r, true); return; }
    if (dist(c.at, r.end) < 3 || theirs.s >= r.to - 2 || (c.mode === 'stand' && dist(c.at, r.end) < 8)) { this.finish(r, false); return; }
    if ((r.next -= dt) > 0) return;
    r.next = 0.6;
    if (dist(c.at, r.mark) < 0.6) { if ((r.still += 0.6) > 5) { this.stopRace(); return; } } else r.still = 0;
    r.mark = [c.at[0], c.at[1]];
    const closing = r.to - Math.max(mine.s, theirs.s) < 25;
    const pace = r.t < 2.5 ? PACE + 1.5 : closing ? clamp(PACE - 0.5 - r.lead * 0.08, 4.4, 6.2) : clamp(PACE + 0.8 - r.lead * 0.25, 4.4, 8.6);
    if (c.mode !== 'walk') c.walk(r.end, pace); else c.setPace(pace);
  }

  private finish(r: Race, won: boolean) {
    const c = this.casey!;
    r.phase = 'over'; r.t = 0;
    this.log.race = won ? 'won' : 'lost';
    r.step.text = r.text;
    r.panel.aside = won ? '1st' : '2nd';
    r.panel.line = won ? `You won $${PRIZE}!` : 'Casey got there first';
    r.panel.note = '';
    if (won) {
      this.s.bonus += PRIZE; this.burst = r.end;
      this.s.eco.cue('collect');
      attempt(() => this.s.ctx.services.fx?.burst('confetti', this.s.ground(r.end, 2.2), { count: 50, radius: 2 }));
    }
    const lines = [won ? L.won(PRIZE) : L.LOST];
    if (this.spare) lines.push(L.SPARE);
    this.say([...lines, ...r.later], true);
    const pose = won ? anim(this.s.ctx, 'catch_breath', 'idle') : 'cheer';
    if (c.mode === 'walk' && dist(c.at, r.end) < 15) c.walk(r.end, 5, () => { c.stand('idle', this.s.here); c.gesture(pose, 2.5); });
    else if (c.mode === 'stand') { c.face(this.s.here); c.gesture(pose, 2.5); }
    else this.come();
  }

  private give() {
    if (!this.gift) return false;
    this.gift = false;
    const eco = this.s.eco;
    if (eco.num('intro.gift')) return false;
    eco.set('intro.gift', 1); eco.bump(`item.${DRINK}`); eco.cue('pickup');
    eco.hud.toast('Energy drink added to your backpack', 3);
    return true;
  }

  private stopRace() {
    const r = this.race;
    this.spare = false;
    if (!r) return;
    this.give();
    this.race = null;
    r.step.text = r.text;
    if (this.s.gauges === r.panel) this.s.gauges = null;
    if (this.s.step !== r.step) return;
    if (r.phase !== 'over') this.say(r.later.slice(-1));
    if (r.phase !== 'later') this.come();
  }

  draw(fx: Markers) {
    if (this.burst) { const b = this.s.ground(this.burst); fx.burst(b.x, b.y, b.z, COLOR); this.burst = null; }
    const r = this.race;
    if (r?.phase === 'run') fx.gate(r.end[0], r.end[1], r.yaw, 6, COLOR, 'finish', 0);
  }

  end(won: boolean) {
    this.endScene(false);
    this.stopRace();
    this.hush();
    if (won && this.junie) this.host.plan.finale = L.farewell(/Fast finish/.test(this.s.note), !this.mapped);
    const c = this.casey;
    if (c && !this.world && !inSight(this.s.ctx, c.at)) { c.remove(); this.casey = null; } else this.leave();
  }
}
