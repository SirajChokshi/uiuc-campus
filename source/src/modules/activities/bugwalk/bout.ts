import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Appearance, Recurring } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Fighter, MeleeEnd } from '../../player/api.ts';
import { progressKey } from '../../player/keys-fight/cues.ts';
import { calledOff, calmBout, maySpar } from '../peaceful-people/staged.ts';
import { spares } from '../peaceful-people/rules.ts';
import { dist } from '../graph.ts';
import { lasting } from '../missions/regulars.ts';
import type { GaugePanel, Session } from '../packs.ts';
import { kit, type Plan, type Step } from '../plan.ts';
import { RING, type Ground } from './ground.ts';
import type { PackHost } from '../packs.ts';
import { questSet, type QuestSet } from '../play-world/index.ts';
import { fixRing, keepRing, member, ringSet } from '../play-world/quad/ring.ts';
import { BOUTS, COACH, STOP, grade, left, type Bout, type Boxer } from './ladder.ts';
import { sparAllowed } from '../peaceful-encounters/rules.ts';

const FANS: Recurring[] = [{ name: 'Club member', id: 'sparring:fan1', sex: 'male', outfit: 'athlete', backpack: false, shirt: '#13294b' }, { name: 'Club member', id: 'sparring:fan2', sex: 'female', outfit: 'student', backpack: false }];
const TROUPE = [COACH, ...BOUTS.flatMap((b) => b.boxers.map((x) => x.who)), ...FANS];
export const BREATHER = 30;
const OUT = 6;

export const canSpar = (ctx: Ctx) => peacefulStarts() && typeof ctx.services.player?.melee?.engage === 'function' && !!ctx.services.pedestrians?.spawnActor;
const xz = (a: { position: { x: number; z: number } }): XZ => [a.position.x, a.position.z];

function look(ctx: Ctx, who: Recurring): Appearance {
  return lasting(ctx.services.characters, who, { seed: 6100 + TROUPE.indexOf(who) * 17, outfit: 'athlete', shirt: who.shirt, backpack: false });
}

function spots(g: Ground) {
  const d = dist(g.marker, g.at) || 1, x = (g.at[0] - g.marker[0]) / d, z = (g.at[1] - g.marker[1]) / d;
  const at = (along: number, side = 0): XZ => [g.at[0] + x * along - z * side, g.at[1] + z * along + x * side];
  const edge = (turn: number, out: number) => at(Math.cos(turn) * (RING + out), Math.sin(turn) * (RING + out));
  return { at, edge };
}

function gather(set: QuestSet, ctx: Ctx, g: Ground, bout: Bout) {
  if (!maySpar() || !sparAllowed(bout.id)) return { coach: null, waiting: bout.boxers.map(() => null), fans: [] };
  const { at, edge } = spots(g);
  const one = (who: Recurring, p: XZ, anim: Anim, safe: boolean) => member(set, ctx, g.at, {
    id: who.id ?? who.name, at: p, anim,
    make: (unseen) => ctx.services.pedestrians?.spawnActor?.(p, kit.yawTo(p, g.at), { name: who.name, appearance: look(ctx, who), anim, indoor: false, greet: false, invulnerable: safe, crime: false, unseen }) ?? null,
  });
  const coach = one(COACH, edge(0.9, 1.2), 'hands_on_hips', true);
  const waiting = bout.boxers.map((b, i) => one(b.who, i ? edge(-0.9, 1.3) : at(2.5), 'guard', false));
  const fans = FANS.map((who, i) => one(who, edge(i ? -1.3 : 2.2, 1.6), 'idle', true));
  const bench = [0.3, -0.4, 1.8, -2];
  BOUTS.flatMap((b) => b.boxers).forEach((b, i) => { if (!bout.boxers.includes(b)) one(b.who, edge(bench[i % 4], 2.2), 'idle', false); });
  return { coach, waiting, fans };
}

export const fixClub = (h: PackHost, id: string, g: Ground, next: () => Bout) => (sparAllowed() ? fixRing(h, id, g.at, RING, () => maySpar() && sparAllowed() && canSpar(h.ctx), (set) => { gather(set, h.ctx, g, next()); }) : () => {});

class Card {
  private s: Session; private g: Ground; private bout: Bout;
  private before: number;
  private coach: Actor | null = null;
  private cast: Actor[] = [];
  private fans: Actor[] = [];
  private waiting: (Actor | null)[];
  private axis: XZ;
  thrown = 0; defended = 0; taken = 0;
  private tips = new Set<string>();

  constructor(s: Session, g: Ground, bout: Bout) {
    this.s = s; this.g = g; this.bout = bout;
    const S = s.ctx.services, d = dist(g.marker, g.at) || 1;
    this.axis = [(g.at[0] - g.marker[0]) / d, (g.at[1] - g.marker[1]) / d];
    this.before = s.ctx.state.health;
    s.cleanup(() => this.close());
    S.player.heal(100);
    const set = questSet(s.ctx, ringSet(g.at, RING));
    keepRing(set, s, g.at, RING);
    const all = gather(set, s.ctx, g, bout);
    this.coach = all.coach; this.waiting = all.waiting;
    this.fans = all.fans.filter((a): a is Actor => !!a);
    this.cast = [this.coach, ...this.waiting, ...this.fans].filter((a): a is Actor => !!a);
    const mine = (e: { fighter?: Fighter }) => !!e.fighter?.actor && this.cast.includes(e.fighter.actor);
    s.on('melee:windup', (e) => { if (mine(e)) this.thrown++; });
    s.on('melee:evade', (e) => { if (mine(e)) { this.defended++; this.cheer(); } });
    s.on('melee:hit', (e) => {
      if (!mine(e)) return;
      if (e.by === 'opponent') { this.taken += e.damage; if (e.outcome === 'blocked') this.defended++; else if (this.taken > 20) this.tip('hurt', 'Stop swinging into them! Slip the punch first.'); }
      else if (e.outcome === 'blocked') this.tip('guard', 'Their guard’s up. Make them miss, then counter.');
    });
  }

  at(along: number, side = 0): XZ { const [x, z] = this.axis; return [this.g.at[0] + x * along - z * side, this.g.at[1] + z * along + x * side]; }

  private edge(turn: number, out: number) { return this.at(Math.cos(turn) * (RING + out), Math.sin(turn) * (RING + out)); }

  private tip(k: string, line: string) { if (this.tips.has(k)) return; this.tips.add(k); this.s.say(COACH.name, line); }
  private cheer() { if (this.defended % 2 === 1) { this.coach?.play('clap', 1.2); this.fans[(this.defended >> 1) % 2]?.play('cheer_pump', 1.4); } }

  round(i: number, step: Step) {
    if (spares('spar')) return calledOff(this.s);
    const s = this.s, b: Boxer = this.bout.boxers[i], P = s.ctx.services.player, M = P.melee!, name = b.who.name;
    const who = this.waiting[i];
    if (!who) { s.fail('Nobody turned up to spar'); return () => false; }
    if (!peacefulStarts()) { s.fail('The bout was called off'); return () => false; }
    if (i > 0) P.heal(BREATHER);
    if (i > 0 || dist(xz(who), this.g.at) > RING - 1) void who.walkTo(this.at(1.5), { within: 1.5 }).then(() => { if (s.live && !f) who.face(s.here); }); else who.face(s.here);
    s.hush(); s.say(name, b.hello);
    const panel: GaugePanel = { title: this.bout.boxers.length > 1 ? `Round ${i + 1} of ${this.bout.boxers.length}` : this.bout.name, gauges: [{ name: 'You', value: 1 }, { name, value: 1 }], aside: '' };
    s.gauges = panel;
    let f: Fighter | null = null, end: MeleeEnd | null = null, t = 0, out = 0, over = -1;
    const lose = (why: string, line?: [string, string]) => { f?.release(); s.gauges = null; if (line) { s.hush(); s.hud.subtitle(line[0], line[1], 3); } s.fail(why); };
    s.cleanupStep(() => { if (f && !end) f.release(); s.gauges = null; if (over < 0 && i < this.bout.boxers.length - 1) void who.walkTo(this.edge(1.6, 1.8)).then(() => { if (s.live) who.face(this.g.at); }); });
    return (dt: number) => {
      t += dt;
      if (!peacefulStarts()) { lose('The bout was called off'); return false; }
      if (over < 0 || i < this.bout.boxers.length - 1) s.ctx.input?.controls?.claim('fight');
      if (over >= 0) return (over -= dt) < 0;
      const hp = s.ctx.state.health;
      panel.gauges[0].value = left(hp);
      panel.aside = this.defended ? `${this.defended} defended` : '';
      if (!f) {
        step.progress = 'Get ready';
        if (t < (i ? 3 : 1.8) || P.mode !== 'foot' || (t < 10 && dist(xz(who), this.g.at) > RING + 2)) return false;
        f = !spares('spar') && sparAllowed(this.bout.id) ? M.engage(who, b.terms) : null;
        if (!f) { lose('The bout was called off'); return false; }
        f.done.then((w) => (end ??= w));
        s.eco.cue('countdown_go');
        s.data.foe = f;
        return false;
      }
      panel.gauges[1].value = f.health / f.maxHealth;
      if (f.health <= 0 || end === 'ko') {
        over = i < this.bout.boxers.length - 1 ? 3.4 : 2.2; step.progress = ''; panel.gauges[1].value = 0;
        for (const a of [this.coach, ...this.fans]) a?.play('cheer', 2);
        s.hush(); s.say(name, b.beaten);
        if (i === this.bout.boxers.length - 1) {
          s.score = grade(hp, this.defended, this.thrown);
          s.note = this.taken < 1 ? 'Untouched' : `${this.defended} of ${this.thrown} blows defended`;
        }
        return false;
      }
      if (hp <= STOP || end === 'player_down') { lose(`${COACH.name} stopped the bout`, [name, b.wins]); return false; }
      if (end) { lose('You left the ring'); return false; }
      out = dist(s.here, this.g.at) > RING + 4 || P.vehicle ? out + dt : 0;
      if (out > OUT) { lose('You left the ring'); return false; }
      step.progress = out > 0 ? `Back in the ring! ${Math.ceil(OUT - out)}` : this.defended || this.bout !== BOUTS[0] ? '' : `${progressKey('jump', !!s.ctx.input.usingPad, s.ctx.input.usingPad ? 'A' : 'Space')} to dodge, hold to block`;
      return false;
    };
  }

  private close() {
    const S = this.s.ctx.services;
    for (const a of this.cast) S.player.melee?.fighter(a)?.release();
    this.cast = [];
    if (!S.player.dead && this.s.ctx.state.health > 0) this.s.ctx.state.health = this.before;
  }
}

export function planBout(g: Ground, bout: Bout, attempt: number, won: (s: Session) => void): Plan {
  const reward = kit.wage(bout.seconds, bout.rate);
  const walk: Step = { type: 'custom', text: `Step into the ring for the ${bout.name.toLowerCase()}`, at: g.at, radius: 3 };
  const rounds: Step[] = bout.boxers.map((b, i) => ({ type: 'custom', text: bout.boxers.length > 1 ? `Beat ${b.who.name} (round ${i + 1})` : `Beat ${b.who.name}`, at: g.at, radius: RING, refill: true, quiet: true }));
  if (attempt < 0 || !sparAllowed(bout.id)) return { reward, steps: [walk, ...rounds] };
  let card: Card | null = null;
  walk.intro = [COACH.name, bout.brief];
  walk.script = { draw() {}, tick: (s) => { if (!peacefulStarts()) { s.fail('The bout was called off'); return false; } return s.ctx.services.player.mode === 'foot' && dist(s.here, g.at) < RING - 2; } };
  rounds.forEach((r, i) => {
    let tick: ((dt: number) => boolean) | null = null;
    r.script = { hide: () => true, draw() {}, enter: () => { tick = card?.round(i, r) ?? null; }, tick: (_s, dt) => tick?.(dt) ?? false };
  });
  calmBout([walk, ...rounds]);
  const next = BOUTS[BOUTS.indexOf(bout) + 1];
  return {
    reward, steps: [walk, ...rounds], finale: [COACH.name, next ? `Nice work. Come back for the ${next.name.toLowerCase()}.` : 'Ladies and gentlemen, our new champion!'],
    script: { police: false, skate: false, fastTravel: false, stage: (w, h) => { if (!peacefulStarts()) return; const set = w.take(ringSet(g.at, RING)); keepRing(set, h, g.at, RING); gather(set, h.ctx, g, bout); }, begin: (s) => { if (!peacefulStarts()) return; card = s.data.card = new Card(s, g, bout); }, end: (s, ok) => { if (ok) won(s); } },
  };
}
