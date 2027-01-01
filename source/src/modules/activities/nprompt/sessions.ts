import { personLook } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { decideGender, type Anim, type Character } from '../../characters/api.ts';
import type { HudService } from '../../hud/api.ts';
import { dist, segGap, Walks, yawTo } from '../../indoorlife/grid.ts';
import { uniform, wardrobeOf, type Wardrobe } from '../../indoorlife/wardrobe.ts';
import type { FloorInfo, SurveyGrid } from '../../interiors/api.ts';
import type { CameraPose } from '../../player/api.ts';
import type { Item } from '../goods.ts';
import type { Shop } from '../sites.ts';
import { active, careFor, drillFor, family, lengthOf, Reps, REST, reward, serviceOf, type Care, type Hit, type Service } from './sessionplan.ts';
import { SessionPanel } from './sessionui.ts';
import { findStation, VIEWS, type Station } from './station.ts';
import { client, crowded, inFront, perched, SIDE_VIEWS } from '../play-fix/indoor/nails.ts';

interface Host { hud: HudService; apply(i: Item): void }
interface Run {
  s: Service; item: Item; done: ((i: Item) => string) | null; st: Station; floor: FloorInfo; from: XZ;
  phase: 'in' | 'on' | 'end' | 'out'; t: number; off: (() => void)[];
  reps?: Reps; care?: Care; step: number; passed: number; pace: number; owed: number;
  aide?: Character; ui?: SessionPanel; note: string; moved: boolean;
}

const WORD: Record<Hit, string> = { great: 'Great!', good: 'Good', miss: 'Missed' };
const FADE = 0.3;
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

export class Sessions {
  private ctx: Ctx; private host: Host;
  private run: Run | null = null;
  private rested = new Map<string, number>();
  private count = 0;
  private walks?: { g: SurveyGrid; W: Walks };
  private wardrobe?: Wardrobe;

  constructor(ctx: Ctx, host: Host) { this.ctx = ctx; this.host = host; }
  get busy() { return !!this.run; }
  get now() { const r = this.run; return r && { service: r.s, phase: r.phase, station: r.st, reps: r.reps, aide: !!r.aide }; }

  private kind(s: Shop, i: Item) { return serviceOf(s.kind, i, `${s.business.subcategory ?? ''} ${s.business.name}`, this.count); }

  wait(s: Shop, i: Item) {
    const k = this.kind(s, i), left = k ? (this.rested.get(family(k)) ?? 0) - this.ctx.time : 0;
    if (left <= 0) return '';
    const n = Math.ceil(left), t = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
    return active(k!) ? `Catch your breath, ${t}` : `Come back in ${t}`;
  }

  start(s: Shop, i: Item, done: (i: Item) => string) {
    const { ctx } = this, S = ctx.services, P = S.player, floor = S.interiors?.floor, k = this.kind(s, i);
    if (!k || this.run || !floor || !S.interiors.inside || !ctx.ui || !ctx.scene || !S.characters || !P?.character || !P.sidestep) return false;
    if (P.mode !== 'foot' || P.dead || P.vehicle || S.activities?.active || S.indoorlife?.seated) return false;
    const from: XZ = [P.position.x, P.position.z];
    const st = this.station(floor, k, from, /pedicure/i.test(i.name));
    const r: Run = this.run = { s: k, item: i, done, st, floor, from, phase: 'in', t: 0, off: [], step: -1, passed: 0, pace: 2, owed: 0, note: '', moved: dist(from, st.stand) > 0.4 };
    if (active(k)) { r.reps = new Reps(drillFor(k, st.gear)); this.count++; }
    else r.care = careFor(k, ctx.state.health < 90);
    P.setLocked(true);
    this.cover(r, () => this.enter(r, s));
    return true;
  }

  private station(f: FloorInfo, k: Service, me: XZ, feet = false): Station {
    const S = this.ctx.services, P = S.player, sv = f.survey;
    if (!sv) return { gear: 'floor', at: me, yaw: P.yaw, top: 0, floor: P.position.y, stand: me };
    if (this.walks?.g !== sv.grid) this.walks = { g: sv.grid, W: new Walks(sv.grid, f.rooms.length) };
    const st = findStation({ W: this.walks.W, items: sv.items(), rooms: f.rooms.map((r) => ({ id: r.room.id, kind: r.kind, floorY: r.floorY, unit: r.room.unit, tenant: r.room.tenant })),
      people: (S.indoorlife?.dwellers() ?? []).map((d) => [d.x, d.z] as XZ), ways: sv.ways }, k, me, P.yaw, feet);
    return Number.isFinite(st.floor) ? st : { ...st, floor: P.position.y };
  }

  private cover(r: Run, then: () => void) {
    const go = () => { if (this.run === r) then(); };
    if (!r.moved) { go(); return; }
    void this.host.hud.fade(1, FADE).then(go, go);
  }

  private enter(r: Run, s: Shop) {
    const { ctx } = this, S = ctx.services, P = S.player, st = r.st, X = ctx.interactions;
    if (r.moved) P.sidestep!({ x: st.stand[0], y: st.floor, z: st.stand[1] });
    r.phase = 'on'; r.t = 0;
    P.character.oneShot?.(null);
    if (r.reps) {
      const d = r.reps.drill;
      this.pose(r);
      r.note = 'Press when the marker is in the green';
      r.ui = new SessionPanel(ctx.ui, d.title, d.beat, d.reps);
      r.off.push(X.add({ label: d.verb, at: null, priority: 20, enabled: () => r.phase === 'on', run: () => this.press(r) }));
      r.off.push(X.add({ label: 'Finish early', at: null, action: 'vehicle', priority: 20, enabled: () => r.phase === 'on', run: () => this.finish(r) }));
    } else {
      const c = r.care!;
      P.character.play(st.perch ? client(st.perch) : st.gear === 'floor' ? 'idle' : 'sit');
      if (st.gear !== 'floor') S.audio?.play('sit', { volume: 0.7 });
      if (st.aide) {
        this.wardrobe ??= wardrobeOf(S.characters.models?.(), (id) => ctx.assets?.get(id));
        const seed = hash(s.business.id);
        const role = c.who.toLowerCase(), gender = decideGender({ role, seed });
        const a = r.aide = S.characters.create(personLook(uniform(r.s === 'checkup' ? 'medical' : 'plain', seed, makeRng(seed, 'session')), { gender, role, seed }, S.characters));
        a.object.position.set(st.aide[0], st.floor + (st.perch ? st.perch.top - (S.characters.seatOffset?.('sit')?.y ?? 0.45) : 0), st.aide[1]);
        a.object.rotation.y = st.perch?.yaw ?? yawTo(st.aide, st.at);
        a.play(st.perch ? perched(st.perch, 'talk') : 'idle');
        ctx.scene.add(a.object);
      }
      r.ui = new SessionPanel(ctx.ui, c.title);
      r.off.push(X.add({ label: 'Skip ahead', at: null, priority: 20, enabled: () => r.phase === 'on', run: () => this.finish(r) }));
    }
    const view = this.view(r);
    if (view) P.cameraShot?.(view, { blend: r.moved ? 0 : 0.6 });
    if (r.moved) void this.host.hud.fade(0, FADE);
  }

  private view(r: Run): CameraPose | null {
    const { ctx } = this, st = r.st, C = ctx.services.interiors.clearance;
    const mid: XZ = st.perch && st.aide ? [(st.at[0] + st.aide[0]) / 2, (st.at[1] + st.aide[1]) / 2] : st.aide ? [(st.at[0] * 2 + st.aide[0]) / 3, (st.at[1] * 2 + st.aide[1]) / 3] : st.at;
    const y = st.floor + (st.gear === 'table' ? 1.35 : st.gear === 'chair' ? 1.05 : 1.2);
    const at = { x: mid[0], y, z: mid[1] }, want = r.reps ? 3.4 : 2.8;
    const crowd = (ctx.services.indoorlife?.dwellers() ?? []).map((d) => [d.x, d.z] as XZ).filter((q) => dist(q, mid) < want + 1);
    let best: CameraPose | null = null, score = -1;
    (st.perch ? SIDE_VIEWS : VIEWS).forEach((off, i) => {
      const a = st.yaw + off, dir = { x: -Math.sin(a), y: 0, z: -Math.cos(a) };
      const free = C ? C.cast(at, dir, want + 0.3, { radius: 0.15, above: 1.1 }) : ctx.physics.raycast(at, dir, want + 0.3, GROUP.static)?.dist ?? want + 0.3;
      const d = Math.min(want, free - 0.3);
      if (d < 1.3) return;
      const eye: XZ = [at.x + dir.x * d, at.z + dir.z * d];
      let v = d - i * 0.12;
      if (st.aide) v -= 6 * Math.max(0, 0.75 - segGap(st.aide, eye, st.at));
      if (st.perch) v -= crowded(crowd, eye, st.at, st.aide!, segGap);
      else for (const q of crowd) v -= 4 * Math.max(0, 0.7 - segGap(q, eye, st.at));
      if (v > score) { score = v; best = { from: { x: eye[0], y: y + 0.35, z: eye[1] }, at, fov: 55 }; }
    });
    return best;
  }

  private pose(r: Run) {
    const d = r.reps!.drill, ch = this.ctx.services.player.character;
    ch.play(d.rest, d.rep ? undefined : r.pace);
  }

  private press(r: Run) {
    if (r.t <= 1) return;
    const h = r.reps?.press();
    if (!h) return;
    const d = r.reps!.drill, { ctx } = this, ch = ctx.services.player.character;
    r.note = WORD[h];
    if (d.rep) {
      const a: Anim = d.rep === 'punch' && r.reps!.hits.length % 4 === 0 && r.s === 'spar' ? 'dodge_left' : d.rep;
      ch.oneShot?.(a, { seconds: a === 'punch' || a === 'dodge_left' ? 0.5 : d.beat * 0.9, upper: false });
    } else if (h !== 'miss') r.pace = Math.min(7, r.pace + 2);
    ctx.input.rumble?.(h === 'miss' ? 0.05 : 0.2, 70);
    ctx.services.audio?.play(h === 'miss' ? 'error' : 'checkpoint', { volume: h === 'miss' ? 0.25 : 0.35 });
  }

  update(dt: number) {
    const r = this.run;
    if (!r) return;
    const S = this.ctx.services, P = S.player;
    const held = r.phase === 'in' ? r.from : r.st.stand;
    if (P.dead || P.mode !== 'locked' || S.interiors.floor !== r.floor || Math.hypot(P.position.x - held[0], P.position.z - held[1]) > 1) { this.drop(r); return; }
    r.t += dt;
    r.aide?.update(dt);
    if (r.phase === 'end') { if (r.t > 1.8) this.leave(r); return; }
    if (r.phase !== 'on') return;
    if (r.reps) {
      const q = r.reps;
      if (!q.drill.rep) { r.pace = Math.max(2.2, r.pace - dt * 0.9); this.pose(r); }
      if (r.t > 1 && q.step(dt)) r.note = WORD.miss;
      r.ui!.show(r.t > 1 ? q.at : 0, r.note, q.hits);
      if (q.over) this.finish(r);
      return;
    }
    const c = r.care!, len = lengthOf(c);
    this.pass(r, (dt / len) * c.minutes);
    let i = 0, end = c.steps[0].len;
    while (r.t >= end && i < c.steps.length) { i++; end += c.steps[i]?.len ?? 0; }
    if (i >= c.steps.length) { this.finish(r); return; }
    if (i !== r.step) {
      r.step = i;
      const s = c.steps[i];
      r.aide?.play(r.st.perch ? perched(r.st.perch, s.anim) : s.anim === 'kneel' && (r.st.gear === 'floor' || !inFront(r.st.at, r.st.yaw, r.st.aide)) ? 'interact' : s.anim);
      this.host.hud.subtitle(c.who, s.say, s.len);
    }
    r.ui!.show(r.t / len, c.steps[i].note);
  }

  private pass(r: Run, minutes: number, all = false) {
    const env = this.ctx.services.env;
    r.passed += minutes; r.owed += minutes;
    if (!all && r.owed < 3) return;
    if (env && env.timeScale > 0 && r.owed > 0) env.setTime((env.time + r.owed / 60) % 24);
    r.owed = 0;
  }

  private finish(r: Run) {
    if (r.phase !== 'on') return;
    const ch = this.ctx.services.player.character, score = r.reps ? r.reps.score : null;
    this.settle(r);
    if (!r.reps) { this.hush(r); this.pass(r, Math.max(0, r.care!.minutes - r.passed), true); this.leave(r); return; }
    this.pass(r, 20, true);
    r.phase = 'end'; r.t = 0;
    r.ui!.show(1, score! >= 0.75 ? 'Strong session. Your boost lasts longer.' : 'Session done', r.reps.hits);
    if (r.reps.drill.rep) ch.play(score! >= 0.75 ? 'cheer_pump' : 'catch_breath');
    else if (!r.reps.drill.rep) ch.play(r.reps.drill.rest === 'run' ? 'walk' : 'ride', 1.2);
  }

  private settle(r: Run) {
    const got = reward(r.item, r.reps ? r.reps.score : null);
    this.host.apply(got);
    this.rested.set(family(r.s), this.ctx.time + REST);
    if (r.done) this.host.hud.toast(r.done(got), 3);
    r.done = null;
  }

  private leave(r: Run) {
    r.phase = 'out';
    this.cover(r, () => {
      const P = this.ctx.services.player;
      if (r.moved && r.care) P.sidestep!({ x: r.from[0], y: r.st.floor, z: r.from[1] });
      this.clear(r);
      if (r.moved) void this.host.hud.fade(0, FADE);
    });
  }

  private drop(r: Run) {
    if (r.phase === 'on') this.hush(r);
    if (r.done && !this.ctx.services.player.dead) this.settle(r);
    if (r.moved && (r.phase === 'in' || r.phase === 'out')) void this.host.hud.fade(0, FADE);
    this.clear(r);
  }

  private hush(r: Run) { if (r.care && r.step >= 0 && r.t < lengthOf(r.care)) this.host.hud.subtitle('', ''); }

  private clear(r: Run) {
    const P = this.ctx.services.player;
    this.run = null;
    for (const off of r.off) off();
    r.ui?.remove();
    if (r.aide) { r.aide.object.removeFromParent(); r.aide.dispose(); }
    P.cameraShot?.(null, { blend: r.moved ? 0 : 0.4 });
    if (P.mode === 'locked') P.setLocked(false);
    if (!P.dead) { P.character.oneShot?.(null); P.character.play('idle'); }
  }

  late() {
    const r = this.run;
    if (!r || r.phase === 'in') return;
    const S = this.ctx.services, o = S.player.character.object, st = r.st;
    const hip = st.gear === 'bike' ? S.characters.seatOffset?.('ride')?.y ?? 0.9 : st.gear === 'table' || st.gear === 'chair' ? S.characters.seatOffset?.('sit')?.y ?? 0.45 : 0;
    o.position.set(st.at[0], st.floor + st.top - hip, st.at[1]);
    o.rotation.set(0, st.yaw, 0);
  }
}
