import { shownGender } from '../nstory/persona.ts';
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import type { CameraPose } from '../../player/api.ts';
import { Drawn } from '../../player/camrig/drawn.ts';
import { dist } from '../graph.ts';
import { clearOfReplies } from '../nrace/replies.ts';
import { attempt } from '../packs/story/hooks.ts';
import type { Person } from '../packs/story/person.ts';
import type { Stage } from '../packs/story/stage.ts';
import { fillFrom } from './lamp.ts';
import { UP, aim, choose, type Body, type Scene, type Shot, type ShotKind } from './shots.ts';

const SOLID = GROUP.ground | GROUP.static | GROUP.vehicle | GROUP.prop;
const GAP = 1.7;
const CYCLE: ShotKind[] = ['shoulder', 'pair', 'single', 'shoulder', 'pair'];
const MARK = 'gc-scene';
const CSS = `
.gc-hud.${MARK} > :is(.gc-tr, .gc-tl, .gc-bl, .gc-br, .gc-pins, .gc-radio) { opacity: 0; visibility: hidden; transition: none; }
.gc-hud.${MARK}::before, .gc-hud.${MARK}::after { content: ''; position: absolute; left: 0; right: 0; height: max(6vh, 2.2em); background: #000; pointer-events: none; }
.gc-hud.${MARK}::before { top: 0; }
.gc-hud.${MARK}::after { bottom: 0; }
.gc .gc-hud.${MARK} > .gc-bc { left: 0; right: 0; translate: none; bottom: 0; width: auto; padding-bottom: calc(max(6vh, 2.2em) + 1.2em); z-index: 1; }
.gc .gc-hud.${MARK} .gc-sub { max-width: min(32em, 90vw); }
.gc .gc-hud.${MARK} > .gc-banner { top: 6vh; transform: none; scale: 0.55; transform-origin: 50% 0; }
.gc .gc-hud.${MARK} .gc-prompts { position: absolute; right: 2em; bottom: max(3vh, 1.1em); translate: 0 50%; scale: 0.8; transform-origin: 100% 50%; }
.gc .gc-hud.${MARK} .gc-prompt { background: none; box-shadow: none; opacity: 0.85; }
.gc .gc-hud.${MARK} .gc-prompt.gc-second { display: none; }
`;
let styled = false;
let drawn: Drawn | null = null;

function curtain(root: HTMLElement | undefined, on: boolean) {
  const hud = root?.querySelector?.('.gc-hud');
  if (!hud) return;
  if (on && !styled) { styled = true; document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); }
  hud.classList.toggle(MARK, on);
}

const eyesOf = (p: Person) => (shownGender(p) === 'female' ? 1.55 : 1.64);
const bodyOf = (p: Person, at: XZ = p.at): Body => ({ x: at[0], y: p.y, z: at[1], eyes: eyesOf(p) });

class Conversation {
  private st: Stage;
  private cast: Person[];
  private state: 'wait' | 'on' | 'over' = 'wait';
  private t = 0;
  private held = 0;
  private holds = 0;
  private anchor: XZ = [0, 0];
  private marks = new Map<Person, XZ>();
  private subject: Person;
  private shot: Shot | null = null;
  private pose: CameraPose = { from: { x: 0, y: 0, z: 0 }, at: { x: 0, y: 0, z: 0 }, fov: 40 };
  private planned: XZ = [0, 0];
  private seen: V3 = { x: 0, y: 0, z: 0 };
  private side = 1;
  private n = 0;
  private left = 0;
  private age = 0;
  private asking = false;
  private shut = 0;
  private offs: (() => void)[] = [];
  private run = (dt: number) => {
    try { this.tick(dt); } catch (e) { console.warn('[story] conversation', e); this.end(); }
    return this.state !== 'over';
  };

  constructor(st: Stage, cast: Person[]) {
    this.st = st; this.cast = cast; this.subject = cast[0];
    st.set.movers.add(this.run);
    st.s.cleanupStep(() => this.end());
  }
  private get P() { return this.st.P; }
  private get aspect() { return this.st.ctx.camera.aspect || 16 / 9; }

  private tick(dt: number) {
    const { st, P } = this;
    this.t += dt;
    if (P.dead || P.vehicle || P.mode !== 'foot' || st.s.indoors) return this.end();
    if (this.state === 'wait') return this.begin();
    if (!P.cameraShotActive || dist(st.here, this.anchor) > 1.5 || !this.present(this.subject)) return this.end();

    const asking = st.goal.mode === 'choose';
    this.shut = asking && !st.ctx.input.blocked ? this.shut + dt : 0;
    if (this.shut > 0.4) return this.end();

    const left = st.lineLeft, fresh = left > this.left + 0.05 && !!st.speaker;
    this.left = left;
    this.age += dt;
    if (fresh) {
      const who = this.speaker();
      if (who && (who !== this.subject || this.age > 1.2 || this.asking)) {
        this.cut(who, CYCLE[this.n++ % CYCLE.length], this.shot?.kind);
      }
    } else if (asking && !this.asking) this.cut(this.cast.find((p) => this.present(p)) ?? this.subject, 'aside');
    else if (this.subject.mode === 'stand' && dist(this.subject.at, this.planned) > 1.2 && this.age > 1) this.cut(this.subject, this.shot!.kind);
    this.asking = asking;
    if (this.state !== 'on') return;

    if (!this.held || !P.performing) this.hold(P.performing ?? 'idle');
    this.follow(dt);
  }

  private present(p: Person) { return p.visible && this.st.set.people.get(p.who.name) === p && dist(p.at, this.st.here) < 12; }
  private speaker() { const p = this.st.set.people.get(this.st.speaker); return p && this.present(p) ? p : undefined; }

  private hold(anim: Anim) {
    const P = this.P, me = this.st.here, to = this.marks.get(this.subject) ?? this.subject.at;
    const id = (this.held = ++this.holds);
    void P.perform!(anim, 600, { face: yawFromDir(to[0] - me[0], to[1] - me[1]), hold: true }).then(() => { if (this.held === id) this.held = 0; });
    return !!P.performing;
  }

  private begin() {
    const { st, P } = this;
    if (this.t > 1.5) return this.end();
    if ((P.performing || P.boarding) && this.t < 0.5) return;
    if (!st.speaker && this.t < 0.3) return;
    const who = this.speaker() ?? this.cast.find((p) => this.present(p));
    if (!who) return this.end();
    this.subject = who;
    if (!this.hold('idle')) return;
    this.anchor = st.here;
    if (st.ctx.scene?.children) { drawn ??= new Drawn(); drawn.count = 0; attempt(() => drawn!.gather(st.ctx.scene, P.position)); }
    this.gather();
    this.hold('idle');

    const ctx = st.ctx, lead = this.marks.get(this.cast[0]) ?? this.cast[0].at, cam = ctx.camera.position, me = this.anchor;
    this.side = (cam.x - me[0]) * -(lead[1] - me[1]) + (cam.z - me[1]) * (lead[0] - me[0]) >= 0 ? 1 : -1;
    this.left = st.lineLeft;
    this.state = 'on';
    const walking = who.mode === 'walk';
    this.cut(who, !walking ? CYCLE[0] : this.where(who) === who.at ? 'single' : 'pair');
    this.n = walking ? 0 : 1;
    if (this.state !== 'on') return;
    curtain(ctx.ui, true);
    const f = this.shot!.from, to = this.seen;
    this.offs.push(fillFrom({ x: to.x + (f.x - to.x) * 0.7, y: P.position.y + 2.8, z: to.z + (f.z - to.z) * 0.7 }));
    const keep = attempt(() => ctx.services.pedestrians?.keepOut?.(me[0], me[1], 4.5));
    if (keep) this.offs.push(keep);
    this.offs.push(ctx.events.on('player:knocked', () => this.end()), ctx.events.on('player:damaged', (e) => { if (e.amount >= 5) this.end(); }));
    attempt(() => P.character?.lookAt?.(() => (this.state === 'on' ? this.seen : null)));
  }

  private gather() {
    const { st } = this, me = this.anchor, S = st.s.sites, taken: number[] = [];
    const road = S.onRoadway(me), y = this.P.position.y;
    for (const p of this.cast) {
      if (!this.present(p)) continue;
      const d = dist(me, p.at), a = d > 0.2 ? Math.atan2(p.at[1] - me[1], p.at[0] - me[0]) : 0;
      const apart = (b: number) => taken.every((o) => Math.abs(Math.atan2(Math.sin(b - o), Math.cos(b - o))) > 0.75);
      const stays = d > 0.9 && (d > (p === this.cast[0] ? 6 : 4) || (d > 1.1 && d < 2.5 && apart(a)));
      if (p.mode === 'stand' && stays) { taken.push(a); continue; }
      const r = GAP + taken.length * 0.25;
      const spot = [0, 0.4, -0.4, 0.85, -0.85, 1.3, -1.3].map((o) => a + o).filter(apart)
        .map((b) => ({ b, q: [me[0] + Math.cos(b) * r, me[1] + Math.sin(b) * r] as XZ }))
        .find(({ q }) => !S.blocked(q, 0.4) && (road || !S.onRoadway(q)) && !S.fenced(me, q) && Math.abs(st.set.crowd.height(q, y) - y) < 0.5
          && this.clear({ x: me[0], y: y + 1, z: me[1] }, { x: q[0], y: y + 1, z: q[1] }));
      if (!spot) { taken.push(a); continue; }
      taken.push(spot.b);
      this.marks.set(p, spot.q);
      const far = dist(p.at, spot.q);
      p.walk(spot.q, far > 2.5 ? 3.4 : 2, () => {
        p.stand('idle', st.here);
        if (this.state === 'on' && st.speaker === p.who.name && st.lineLeft > 0.6) p.gesture('talk', st.lineLeft);
      }, true);
    }
  }

  private clear = (a: V3, b: V3) => {
    const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z);
    if (d < 0.05) return true;
    const dir = { x: x / d, y: y / d, z: z / d };
    if (this.st.ctx.physics.raycast(a, dir, d + 0.2, SOLID)) return false;
    return !drawn?.count || drawn.cast(a, dir, d + 0.2) >= d + 0.2;
  };

  private scene(who: Person): Scene {
    const { st, P } = this, pos = P.position, others: XZ[] = [];
    for (const p of [...st.set.people.values(), ...st.set.leaving]) if (p !== who && p.visible && dist(p.at, this.anchor) < 10) others.push(this.marks.get(p) ?? p.at);
    for (const q of st.ctx.services.pedestrians?.near(pos.x, pos.z, 7) ?? []) if (q.state !== 'npc' && !q.name) others.push([q.position.x, q.position.z]);
    const h = P.character?.height;
    return { me: { x: pos.x, y: pos.y, z: pos.z, eyes: h > 1.2 && h < 2.2 ? h * 0.93 : 1.62 }, them: bodyOf(who, this.where(who)), others, aspect: this.aspect, clear: this.clear };
  }
  private where(p: Person): XZ { const m = this.marks.get(p); return m && p.mode === 'walk' && dist(m, p.at) < 3 ? m : p.at; }

  private cut(who: Person, kind: ShotKind, avoid?: ShotKind) {
    const P = this.P, s = this.scene(who);
    const lead = this.cast[0].at, me = this.anchor, at = this.where(who);
    const behind = (lead[0] - me[0]) * (at[0] - me[0]) + (lead[1] - me[1]) * (at[1] - me[1]) < 0;
    const shot = choose(s, kind, behind ? -this.side : this.side, avoid);
    if (!shot) { if (!this.shot || who !== this.subject) this.end(); return; }
    const first = !this.shot, turned = who !== this.subject;
    this.subject = who; this.shot = shot; this.age = 0; this.planned = [s.them.x, s.them.z];
    if (!behind) this.side = shot.side;
    this.seen = { x: who.at[0], y: who.y + s.them.eyes, z: who.at[1] };
    this.pose = { from: { ...shot.from }, at: { ...shot.at }, fov: shot.fov };
    this.follow(0);
    if (turned) this.hold(P.performing ?? 'idle');
    if (first) {
      attempt(() => P.focusCamera?.({ x: at[0], y: who.y + 1.3, z: at[1] }, { seconds: 20 }));
    }
    P.cameraShot!(() => (this.state === 'on' ? this.pose : null), { blend: 0 });
  }

  private follow(dt: number) {
    const shot = this.shot!, who = this.subject, k = dt ? 1 - Math.exp(-dt * 5) : 1, v = this.seen;
    v.x += (who.at[0] - v.x) * k; v.y += (who.y + eyesOf(who) - v.y) * k; v.z += (who.at[1] - v.z) * k;
    const creep = 0.06 * (1 - Math.exp(-this.age / 5)), f = shot.from, a = shot.at;
    this.pose.from = { x: f.x + (a.x - f.x) * creep, y: f.y, z: f.z + (a.z - f.z) * creep };
    if (Number.isFinite(shot.across)) this.pose.at = aim(this.pose.from, v, shot.fov, this.aspect, shot.across, UP);
    else this.pose.at = { x: a.x + (v.x - this.planned[0]) * 0.5, y: a.y, z: a.z + (v.z - this.planned[1]) * 0.5 };
    if (this.st.goal.mode === 'choose') this.pose.at = clearOfReplies(shot, this.pose.from, v, this.aspect);
  }

  end() {
    if (this.state === 'over') return;
    const was = this.state, { st, P } = this;
    this.state = 'over';
    st.set.movers.delete(this.run);
    for (const off of this.offs.splice(0)) attempt(off);
    if (this.held && P.performing) attempt(() => void P.perform!('idle', 0));
    this.held = 0;
    if (was !== 'on') return;
    curtain(st.ctx.ui, false);
    attempt(() => P.character?.lookAt?.(null));
    attempt(() => P.focusCamera?.(null));
    if (P.cameraShotActive) attempt(() => P.cameraShot!(null, { blend: 0.6 }));
  }
}

export function stageTalk(st: Stage, people: Person[]) {
  attempt(() => {
    const P = st.P;
    if (!P?.cameraShot || !P.perform || P.vehicle || P.mode !== 'foot' || !st.set?.movers || !st.ctx.physics || !st.ctx.camera) return;
    const cast = people.filter((p) => p.visible);
    if (cast.length) new Conversation(st, cast);
  });
}
