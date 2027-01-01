import { fillPronouns, type Gender } from '../../characters/api.ts';
import type { Level, Result, Went } from '../brawl/api.ts';
import { fighterGender, fighterSaid } from '../voice/fighter.ts';
import { playerGender } from '../voice/gender.ts';
import { BLOWS, strikeOf, type Kind } from '../entry-attack/blows.ts';
import type { Field, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, wrap, yawOf, type Move } from '../melee/rules.ts';
import { formationOf, type Post } from './formation.ts';
import { inView } from './inview.ts';
import { behind, sentIn } from './pack.ts';
import { signal, type Signal } from './signals.ts';

const NERVE: Record<Level, number> = { easy: 0.5, street: 1, normal: 1, hard: 1.2 };
const BEATING = 2, RESCUE = 8;
const COVER = 8;
const FIRST = 6, AGAIN = 16, CUE = 0.8, BREATHER = 0.6;
const HURT = 0.4, REST = 3;
const WARN = 0.6;
const PLAIN: Kind[] = ['straight', 'hook', 'left', 'body'];

export const SHOUTS = {
  rescue: ['Leave {him} alone!', 'Hey! Pick on me!', 'Back off my friend!', 'I\'ve got you!'],
  cover: ['Get up, I\'ve got this!', 'Stay back!', 'Up you get, I\'ll hold {him}!'],
  rush: ['All together, now!', 'Rush {him}! Go!', 'Now! Everybody!'],
  back: ['I need a breather!', 'Tag in, I\'m spent!', 'Give me a second...'],
} satisfies Record<string, string[]>;
type Shout = keyof typeof SHOUTS;

export const shoutOf = (what: Shout, i: number, player: Gender, friend: Gender = player) =>
  fillPronouns(SHOUTS[what][i % SHOUTS[what].length], what === 'rescue' ? friend : player);

interface Mate {
  f: Foe; post: Post; posted: boolean; pose: object | null;
  heat: number; hitAt: number;
  tired: boolean; rest: number;
  due: number; sent: boolean; tries: number;
  vx: number; vz: number;
}

const ours = (f: Foe) => !!f.mind && !f.body.officer && !f.timid;
const share = (f: Foe) => f.health / (f.maxHealth || 1);

export class Team implements Part {
  private F: Field;
  private all = new Map<Foe, Mate>();
  private live: Mate[] = [];
  private now = 0;
  private age = 0;
  private swung = -9; private hurtAt = -9; private said = -9; private line = 0;
  private lull = 0;
  private rescueAt = 0; private coverAt = 0; private rushAt = FIRST; private calm = 0;
  private guard: { by: Mate; of: Foe; until: number; side: number } | null = null;
  private plea: Mate | null = null; private pleaAt = 0;
  private fallen: Foe | null = null; private fellAt = 0;
  private rush: { crew: Mate[]; at: number; i: number; next: number; on: Mate | null; over: number; hits: number; wait: number } | null = null;
  private eyes = { x: 0, y: 0, z: 0 };
  readonly tally = { rescue: 0, cover: 0, rush: 0, rushed: 0, back: 0 };

  constructor(F: Field) { this.F = F; }

  private mate(f: Foe) {
    let m = this.all.get(f);
    if (!m) this.all.set(f, (m = { f, post: { a: 0, r: 2, top: 2 }, posted: false, pose: null, heat: 0, hitAt: -9, tired: false, rest: 0, due: 0, sent: false, tries: 0, vx: 0, vz: 0 }));
    return m;
  }
  ended(f: Foe) {
    const m = this.all.get(f);
    if (m) { this.free(m); this.all.delete(f); }
    if (this.fallen === f) this.fallen = null;
    if (this.F.foes.every((o) => o === f || o.ended)) { this.age = 0; this.rescueAt = this.coverAt = this.calm = this.lull = 0; this.rushAt = FIRST; this.guard = this.rush = this.plea = null; this.fallen = null; }
  }

  private bearing(f: Foe) { const me = this.F.player.position; return Math.atan2(f.position.x - me.x, f.position.z - me.z); }
  private idle(m: Mate) { const f = m.f; return f.up && f.fights && f.state === 'circle' && !f.closing && !f.answering && !f.slipping && f.exposed <= 0 && !f.astray; }
  private taken(m: Mate) { return m.rest > this.now || m.due > 0 || m.sent || this.guard?.by === m || !!this.rush?.crew.includes(m); }
  private get busy() { return this.F.foes.some((f) => f.attacking || f.closing || f.answering); }
  private get owed() { for (const f of this.F.foes) { if (f.arena.owed) return true; if (f.up && f.exposed > 0 && f.went !== 'miss') return true; } return false; }
  private nerve(f: Foe) { return NERVE[f.mind!.profile.level] ?? 1; }
  private seen(f: Foe) { const V = inView(this.F); return !V || V.sees(f); }

  private show(m: Mate, s: Signal | null) {
    const p = m.f.doll.pose;
    if (m.pose && m.pose !== p) signal(m.pose, null);
    m.pose = p; signal(p, s);
  }
  private send(m: Mate, a: number, r: number, top: number, back = false) {
    m.post.a = a; m.post.r = r; m.post.top = top; m.post.back = back; m.posted = true;
    formationOf(this.F)?.post(m.f, m.post);
  }
  private free(m: Mate) {
    if (m.posted) formationOf(this.F)?.post(m.f, null);
    m.posted = false; m.due = 0; m.vx = m.vz = 0;
    this.show(m, null);
  }
  private shout(f: Foe, what: Shout, friend?: Foe) {
    if (f.scripted || (this.now - this.said < 2.5 && what !== 'rush')) return;
    this.said = this.now;
    const p = f.position, S = this.F.ctx.services, me = playerGender({ player: S?.player ?? this.F.player, characters: S?.characters, homes: S?.homes });
    const said = { text: shoutOf(what, this.line++, me, friend && fighterGender(S, friend)), x: p.x, y: p.y + 1.95, z: p.z, ped: f.ped, kind: what === 'back' ? 'pain' as const : 'annoyed' as const, ...fighterSaid(S, f) };
    this.F.ctx.events?.emit('ped:say', said);
  }

  private helper(f: Foe, far: number, strike = false) {
    let best: Mate | null = null, top = Infinity;
    const R = formationOf(this.F), a = this.bearing(f);
    for (const m of this.live) {
      const o = m.f;
      if (o === f || this.taken(m) || !this.idle(m) || o.dist > far || (R && this.live.length > 1 && !R.spare(o))) continue;
      if (strike && !this.seen(o)) continue;
      const s = o.dist + Math.abs(wrap(this.bearing(o) - a)) * (strike ? 0.2 : 1) + (behind(o) > 1.9 ? 2 : 0) + (share(o) < HURT ? 2 : 0);
      if (s < top) { top = s; best = m; }
    }
    return best;
  }

  struck(f: Foe, mv: Move, r: Result) {
    this.swung = this.now;
    if (!ours(f) || r.outcome === 'blocked' || r.outcome === 'ko') return;
    const m = this.mate(f);
    if (this.now - m.hitAt > 2.5) m.heat = 0;
    m.heat += mv.heavy ? 1.5 : 1; m.hitAt = this.now;
    if (r.outcome === 'knockdown') { m.heat = 0; this.fallen = f; this.fellAt = this.now; return; }
    if (m.heat >= BEATING && !this.plea && this.now >= this.rescueAt && this.live.length > 1 && !this.rush) { this.plea = m; this.pleaAt = this.now; }
  }

  private rescue() {
    const m = this.plea!, t = this.now - this.pleaAt;
    if (t > 1.2 || !m.f.up || this.rush || this.live.length < 2) { this.plea = null; return; }
    if ((this.owed && t < 0.6) || this.F.foes.some((o) => o.attacking) || this.now - this.hurtAt < 0.8) return;
    const h = this.helper(m.f, 3.6, true);
    if (!h) return;
    this.plea = null;
    this.rescueAt = this.now + 1.5;
    if (h.f.rng() > 0.6 * this.nerve(h.f)) return;
    this.rescueAt = this.now + RESCUE; m.heat = 0;
    this.tally.rescue++;
    this.shout(h.f, 'rescue', m.f);
    h.due = this.now + 1.3; h.tries = 2;
  }

  private arrive(m: Mate) {
    const f = m.f;
    if (this.now > m.due || !f.up || !f.fights || f.state === 'stagger' || f.closing || f.attacking) { this.free(m); return false; }
    if (!this.idle(m)) return true;
    if (f.dist < 2.5 && (m.tries === 0 || this.now > m.due - 0.4) && !this.F.foes.some((o) => o !== f && (o.attacking || o.closing))) {
      if (m.posted) { formationOf(this.F)?.post(f, null); m.posted = false; }
      f.reply(0); m.sent = true; m.due = 0; sentIn.add(f);
      this.show(m, null);
      return true;
    }
    this.send(m, this.bearing(f), 1.6, 3.2);
    return true;
  }

  private cover() {
    const f = this.fallen;
    if (!f) return;
    if (f.up || f.ended || f.health <= 0 || this.now - this.fellAt > 1.2) { this.fallen = null; return; }
    if (this.now < this.coverAt || this.guard || this.rush || this.now - this.swung > 4) { this.fallen = null; return; }
    if (this.now - this.fellAt < 0.3 || f.dist < 1.7) return;
    const h = this.helper(f, 4.5);
    if (!h) return;
    this.fallen = null;
    const a = this.bearing(f), off = wrap(this.bearing(h.f) - a);
    if (Math.abs(off) > 2.4) return;
    this.coverAt = this.now + COVER;
    if (h.f.rng() > 0.6 * this.nerve(h.f)) return;
    this.guard = { by: h, of: f, until: this.now + 2.2, side: off < 0 ? -1 : 1 };
    this.tally.cover++;
    this.shout(h.f, 'cover');
  }
  private hold() {
    const G = this.guard!, m = G.by, f = m.f, o = G.of;
    const done = this.now > G.until || o.up || o.ended || !f.up || !f.fights || f.state === 'stagger' || f.exposed > 0 || f.closing || f.attacking || o.dist < 1.3;
    if (done) { this.guard = null; this.free(m); f.wait = Math.max(f.wait, 0.4); return; }
    const r = clamp(o.dist - 1.1, 1.3, 2.4);
    let a = this.bearing(o) + G.side * (0.45 / r);
    const R = formationOf(this.F);
    if (R && this.live.length > 1) a = R.spot(a, r, this.bearing(f));
    this.send(m, a, r, 3);
    this.show(m, 'shield');
  }

  private tire() {
    for (const m of this.live) {
      const f = m.f;
      if (m.rest > 0) {
        if (this.now > m.rest || f.state === 'stagger' || f.exposed > 0 || f.attacking || !this.live.some((o) => o !== m && o.rest <= 0 && o.f.fights)) { m.rest = 0; this.free(m); f.wait = Math.max(f.wait, 0.5); continue; }
        if (f.answering) f.unsettle();
        this.show(m, 'winded');
        continue;
      }
      if (m.tired || share(f) > HURT || this.taken(m) || !this.idle(m) || this.now - m.hitAt < 0.4) continue;
      if (f.arena.owed && f.arena.mark === f) continue;
      const fresh = this.live.find((o) => o !== m && o.rest <= 0 && share(o.f) > HURT + 0.15 && o.f.fights);
      if (!fresh || this.live.some((o) => o.rest > 0)) continue;
      const R = formationOf(this.F);
      if (!R) continue;
      const a = R.spot(this.bearing(f), 3.2), r = Math.min(3.3, R.reach(a));
      m.tired = true;
      if (r < 2.7) continue;
      m.rest = this.now + REST;
      this.tally.back++;
      this.shout(f, 'back');
      this.send(m, a, r, 2.4, true);
      if (R.waits(fresh.f)) R.call(fresh.f, undefined, fresh.f);
    }
  }

  private rally() {
    if (this.age < this.rushAt || this.guard || this.now - this.swung > 4 || this.live.length < 2) { this.lull = 0; return; }
    if (!this.lull) this.lull = this.now;
    if (this.now - this.lull > 1.8) { this.lull = 0; this.rushAt = this.age + 4; return; }
    this.calm = Math.max(this.calm, this.now + 0.05);
    if (this.busy || this.now - this.hurtAt < 1 || this.F.melee.action === 'hurt') return;
    const R = formationOf(this.F), V = inView(this.F);
    const crew = this.live.filter((m) => !this.taken(m) && this.idle(m) && m.f.dist < 3.4 && (!R || R.spare(m.f)) && this.seen(m.f) && behind(m.f) < 2);
    if (crew.length < 2) return;
    crew.sort((p, q) => behind(p.f) + p.f.dist * 0.3 - behind(q.f) - q.f.dist * 0.3);
    const lead = crew[0], pick = [lead];
    for (const m of crew.slice(1)) {
      if (pick.length >= 3) break;
      if (V && !V.beside(lead.f, m.f)) continue;
      if (pick.some((o) => Math.abs(wrap(this.bearing(o.f) - this.bearing(m.f))) < 0.45)) continue;
      pick.push(m);
    }
    if (pick.length < 2) return;
    this.lull = 0;
    this.rushAt = this.age + AGAIN / this.nerve(lead.f) + lead.f.rng() * 4;
    this.rush = { crew: pick, at: this.now, i: 0, next: this.now + CUE, on: null, over: this.now + CUE + 1.6 * pick.length + 0.5, hits: 0, wait: 0 };
    this.tally.rush++;
    this.shout(lead.f, 'rush');
    pick.forEach((m, i) => { this.send(m, this.bearing(m.f), clamp(m.f.dist + 0.3, 2.1, 2.6), 1.5); this.show(m, i ? 'brace' : 'rally'); });
  }
  private charge() {
    const R = this.rush!;
    const end = () => {
      for (const m of R.crew) { this.free(m); if (m.f.answering && m.sent) m.f.unsettle(); m.sent = false; }
      this.rush = null; this.calm = this.now + BREATHER;
    };
    if (this.now > R.over) return end();
    if (this.now < R.at + CUE) { if (R.crew.filter((m) => m.f.up && m.f.state !== 'stagger').length < 2) end(); return; }
    if (R.on) {
      const m = R.on, f = m.f;
      if (m.due > 0) { if (!this.arrive(m)) { R.on = null; R.next = Math.max(this.now, R.wait); } return; }
      if (f.answering || f.closing || f.state === 'windup') return;
      m.sent = false;
      R.on = null; R.next = Math.max(this.now, R.wait);
    }
    if (this.now < R.next) return;
    while (R.i < R.crew.length && !this.idle(R.crew[R.i])) {
      const m = R.crew[R.i++];
      this.free(m);
      if (m.f.attacking || m.f.closing || m.f.answering) { R.on = m; this.tally.rushed++; return; }
    }
    if (R.i >= R.crew.length) return end();
    R.on = R.crew[R.i++];
    R.on.due = this.now + 1.1; R.on.tries = 0;
    this.tally.rushed++;
    this.arrive(R.on);
  }

  tick(dt: number) {
    const F = this.F;
    if (F.foes.length < 2 && !this.all.size) return;
    this.now += dt;
    const live = this.live;
    live.length = 0;
    let n = 0, mixed = false;
    for (const f of F.foes) {
      if (f.body.officer) mixed = true;
      if (!ours(f) || f.passive || f.dist > 7) continue;
      n++;
      const m = this.mate(f);
      if (f.up && f.fights) live.push(m);
    }
    if (n < 2 || mixed || !F.guarding) {
      for (const m of this.all.values()) { if (m.posted || m.due || m.rest) { m.rest = 0; this.free(m); } m.sent = false; }
      this.guard = this.rush = this.plea = null; this.fallen = null;
      return;
    }
    this.age += dt;
    if (F.melee.action === 'attack') this.swung = this.now;
    for (const m of this.all.values()) {
      if (!m.f.up || !m.f.fights) { if (m.posted || m.due || m.rest) { m.rest = 0; this.free(m); } m.sent = false; continue; }
      if (m.sent && !m.f.answering && !m.f.attacking) {
        m.sent = false; sentIn.delete(m.f);
        if (m.f.state === 'circle' && m.tries++ < 3) m.due = this.now + 0.6;
      }
      if (m.due > 0 && this.rush?.on !== m) this.arrive(m);
      if ((m.posted || this.rush || this.now < this.calm) && m.f.state === 'circle') m.f.wait = Math.max(m.f.wait, 0.2);
    }
    if (this.plea) this.rescue();
    this.cover();
    if (this.guard) this.hold();
    if (this.rush) this.charge(); else this.rally();
    if (live.length > 1) this.tire();
    else for (const m of live) if (m.rest > 0) { m.rest = 0; this.free(m); }
  }

  strays(f: Foe, dt: number) {
    const m = this.all.get(f);
    if (!m?.posted || f.state !== 'circle' || f.closing || f.answering || f.exposed > 0 || !f.fights) return false;
    const R = formationOf(this.F);
    if (R && this.live.length > 1 && R.post(f, m.post)) return false;
    const me = this.F.player.position, p = f.position, P = m.post;
    const here = this.bearing(f), da = clamp(wrap(P.a - here), -0.6, 0.6), a = here + da;
    const tx = me.x + Math.sin(a) * P.r - p.x, tz = me.z + Math.cos(a) * P.r - p.z, l = Math.hypot(tx, tz);
    const sp = l < 0.15 ? 0 : Math.min(P.top, l * 5) / l, k = Math.min(1, dt * 10);
    m.vx += (tx * sp - m.vx) * k; m.vz += (tz * sp - m.vz) * k;
    f.walk(m.vx, m.vz, dt);
    const turn = wrap(yawOf(me.x - p.x, me.z - p.z) - f.body.yaw);
    f.body.yaw = wrap(f.body.yaw + Math.sign(turn) * Math.min(Math.abs(turn), (Math.abs(turn) * 8 + 1) * dt));
    this.eyes.x = me.x; this.eyes.y = me.y + 1.55; this.eyes.z = me.z;
    f.doll.stance = f.guarding ? 'block' : 'guard'; f.doll.look = this.eyes;
    f.body.play('guard', 0);
    return true;
  }

  choose(f: Foe, mv: Move, _counter: boolean, second: boolean): Move {
    const m = this.all.get(f);
    if (!m?.sent || second) return mv;
    const k = strikeOf(mv);
    return k && PLAIN.includes(k.kind) ? mv : BLOWS[PLAIN[Math.floor(f.rng() * PLAIN.length) % PLAIN.length]];
  }
  harm(f: Foe, _mv: Move, damage: number) { return this.all.get(f)?.sent ? damage * 0.85 : damage; }
  lead(f: Foe, _mv: Move, lead: number) { return this.all.get(f)?.sent ? Math.max(lead, WARN) : lead; }
  threw(f: Foe, _mv: Move, went: Went, again: boolean) {
    if (went === 'hit') this.hurtAt = this.now;
    const m = this.all.get(f);
    if (!m) return again;
    if (went === 'hit' && this.rush?.on === m) { if (++this.rush.hits >= 2) this.rush.over = 0; else this.rush.wait = this.now + 1.1; }
    if (!m.sent) return again;
    m.sent = false; sentIn.delete(f);
    return false;
  }
}
