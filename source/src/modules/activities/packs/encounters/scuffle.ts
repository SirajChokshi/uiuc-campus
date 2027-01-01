import { peacefulStarts } from '../../../player/peaceful-start/start.ts';
import type { XZ } from '../../../../core/data.ts';
import { fillPronouns, roleGender } from '../../../characters/api.ts';
import { thiefFightAllowed } from '../../peaceful-encounters/rules.ts';
import { noFight } from '../../peaceful-encounters/nofight.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { EngageOptions, Fighter, MeleeBody, MeleeEnd } from '../../../player/api.ts';
import { punchCue } from '../../../player/keys-fight/cues.ts';
import { ACT } from '../../../../core/keys/scheme.ts';
import { handOver, keepUp, MakeRoom } from '../../entry-thief/footing.ts';
import { shunning } from '../../entry-thief/ground.ts';
import { Panic } from '../../entry-thief/panic.ts';
import { bluffable, LONGEST, MAKE_ROOM, SLIPPED, termsFor, tires, TOUGH_BRAGS } from '../../entry-thief/terms.ts';
import { dist } from '../../graph.ts';
import { spares } from '../../peaceful-people/rules.ts';
import { calmScuffle } from '../../peaceful-people/staged.ts';
import { unseating } from '../../ncarin2/unseat.ts';
import type { Session } from '../../packs.ts';
import { kit, type Step } from '../../plan.ts';
import { bystander, fresh, type Mouth } from './banter.ts';
import { aim, onFoot, personCue, step } from './common.ts';
import { perform } from './extras.ts';
import type { Rng } from './layout.ts';
import type { Person, Stage } from './stage.ts';
import { yieldBody } from '../../play-real/sweep/encounters.ts';

export type FightEnd = MeleeEnd | 'bluffed';

export { TERMS } from '../../entry-thief/terms.ts';

const BRAGS = ['Back off! I did one semester of martial arts!', 'Warning: I carry heavy textbooks!', 'You want it? Step into my office!', 'I stretch, you know. Sometimes.'];
const SWINGS = ['Take that!', 'Feel my cardio!', 'En garde! Is that right?'];
const OUCH = ['Ow! My good hoodie!', 'Rude!', 'Hey, I have class after this!'];
const DUCKED = ['Hold still!', 'That was a warning swing!', 'I meant to do that.'];
const BOASTS = ['Ha! Did anyone film that?', 'Noodle arms? Me?'];
const CROWD = ['Get ’em!', 'Is this for extra credit?', 'I’m putting this in the group chat!'];
export const BLUFFS: [string, string][] = [
  ['I grade on a curve. A harsh one.', 'Not a curve! Take it!'],
  ['Your mom just texted me.', fillPronouns('{She} did?! Okay, okay, I’m sorry!', roleGender('mother')!)],
  ['I once fought a vending machine. I won.', 'Even the stuck one?! Fine!'],
  ['Drop it, or I report you to my group project.', 'Group work?! Fine, it’s yours!'],
];

export const canBrawl = (ctx: Ctx) => peacefulStarts() && typeof ctx.services.player?.melee?.engage === 'function' && !!ctx.services.characters?.create;

function engage(st: Stage, p: Person, ended: (why: MeleeEnd) => void, terms: EngageOptions, panic: Panic): Fighter | null {
  if (!p.ch || !peacefulStarts()) return null;
  p.stop().play('idle').face = null;
  const sites = st.host.sites, wall = (q: XZ) => sites.blocked(q, 0.3);
  const starting = wall(p.pos), blocked = (q: XZ) => !starting && wall(q);
  if (spares('scuffle') || !thiefFightAllowed()) return null;
  let f: Fighter | null = null, back = false;
  const regain = handOver(st, p);
  const body: MeleeBody = {
    brawler: true, id: p.ped.id, position: p.position,
    get yaw() { return p.yaw; },
    set yaw(y) { p.yaw = y; },
    character: () => p.ch,
    move: (vx, vz, dt) => { keepUp(p); p.nudge(vx * dt, vz * dt, blocked); },
    shuns: shunning(sites, p.pos, () => st.host.here, blocked),
    strays: (dt) => panic.strays(dt),
    changed: (state) => panic.changed(state),
    play: (a, speed) => p.borrowPose(a, speed),
    alive: () => !!p.ch && !st.gone,
    back(why) { back = true; keepUp(p); regain(); ended(why); p.unlend(); },
  };
  try { f = st.ctx.services.player.melee?.engage(body, { ...terms }) ?? null; } catch (e) { console.warn('[encounters] scuffle', e); }
  if (!f) { regain(); return null; }
  panic.bind(f);
  if (!back) { const held = f; p.lent = () => held.release(); }
  f.done.then(ended, () => ended('gone'));
  return f;
}

export function brawl(text: string, st: Stage, foe: () => Person | null, rng: Rng, mouth: Mouth, won: (s: Session, how: FightEnd, reply?: string) => void): Step {
  if (!thiefFightAllowed()) return noFight(text, foe()?.pos ?? [0, 0]);
  let f: Fighter | null = null, end: MeleeEnd | null = null, reply: string | null = null, pause = 2.6, t = 0, over = -1, hush = 1, cheered = false;
  let terms: EngageOptions = {}, panic: Panic | null = null, offered = false, note = '', noteUntil = 0;
  const room = new MakeRoom();
  const ripe = () => !!f && panic?.mood === 'cornered' && bluffable(f, t);
  const tell = (line: string, secs = 3.5) => { note = line; noteUntil = t + secs; };
  const callOff = (why: MeleeEnd) => { if (f && !end) { end = why; f.release(); } };
  const bark = (lines: readonly string[]) => { if (t < hush || end) return; hush = t + 2.5; foe()?.say(fresh(lines, rng), 'annoyed'); };
  const finish = (s: Session, how: FightEnd) => {
    if (how !== 'ko' && how !== 'bluffed') callOff(how);
    over = how === 'ko' || how === 'bluffed' ? 1 : 0.3;
    b.progress = '';
    won(s, how, reply ?? undefined);
  };
  const b: Step = step(text, foe()?.pos ?? [0, 0], 3, {
    refill: true,
    enter(s) {
      if (!peacefulStarts()) return;
      s.data.route = undefined; s.data.brawl = true;
      s.cleanupStep(() => { s.data.brawl = false; callOff('released'); });
      const p = foe();
      if (p) { aim(b, p.pos); p.stop().play('guard').face = () => st.host.here; }
      s.ctx.services.audio?.setIntensity?.(0.9, 'chase');
      const caught = Math.max(s.completions(s.activity.id), s.completions('encounters-chase') + s.completions('encounters-bike'));
      terms = termsFor(caught, rng, s.retried);
      mouth.cut('Thief', terms.difficulty === 'hard' ? TOUGH_BRAGS : BRAGS);
      if (terms.difficulty === 'hard') tell('This one’s tougher than most');
      s.data.bluff = 'Bluff the thief';
      s.cleanupStep(() => { s.data.bluff = undefined; });
      s.cleanupStep(s.prompt({ label: s.data.bluff, at: null, enabled: () => !!f && !end && !reply && over < 0 && ripe() && onFoot(s) && !!foe() && dist(s.here, foe()!.pos) < 6, run: () => {
        const q = foe()!;
        if (!f || end || f.state === 'out') return;
        const [line, answer] = fresh(BLUFFS, rng);
        reply = answer; callOff('gave_up');
        mouth.cut('You', line);
        perform(s.ctx, 'point', 1, kit.yawTo(s.here, q.pos));
        q.play('idle').face = () => s.here;
      } }));
      const mine = (e: { fighter?: Fighter }) => !!f && e.fighter === f;
      const off: (() => void)[] = [], ev = s.ctx.events;
      s.cleanupStep(() => off.forEach((o) => o()));
      off.push(ev.on('melee:windup', (e) => { if (mine(e)) bark(SWINGS); }));
      off.push(ev.on('melee:evade', (e) => { if (mine(e)) { panic?.stirred(true); bark(DUCKED); } }));
      off.push(ev.on('melee:slip', (e) => { if (mine(e)) { panic?.stirred(); bark(SLIPPED); } }));
      off.push(ev.on('melee:hit', (e) => {
        if (!mine(e) || e.outcome === 'ko') return;
        panic?.stirred(e.by === 'opponent' && e.outcome === 'blocked');
        bark(e.by === 'player' ? OUCH : BOASTS);
        if (!cheered && e.by === 'player' && foe()) cheered = bystander(s.ctx, foe()!.pos, CROWD, rng);
      }));
    },
    tick(s, dt) {
      const p = foe();
      if (!p) return true;
      aim(b, p.pos);
      if (over >= 0) return (over -= dt) < 0;
      if (!peacefulStarts()) { p.play('idle'); finish(s, 'gone'); return; }
      if (reply) { b.progress = ''; if ((pause -= dt) < 0) finish(s, 'bluffed'); return; }
      const gap = dist(s.here, p.pos);
      if (gap < 12) s.ctx.input?.controls?.claim('fight');
      if (!f) {
        if (s.car) b.progress = 'Get off';
        if (s.stepTime > 40 || gap > 50) { s.fail('The thief got away'); return; }
        if (!onFoot(s) || s.stepTime < 0.5 || unseating(p)) return;
        yieldBody(st, p);
        if (room.busy(st, p, s.here, dt, () => p.say(fresh(MAKE_ROOM, rng), 'annoyed'))) { b.progress = ''; return; }
        panic = new Panic(st, p, mouth, rng);
        f = engage(st, p, (why) => { end ??= why; }, terms, panic);
        if (!f) { finish(s, 'gone'); return; }
      }
      if (f.state === 'out') end ??= 'ko';
      switch (end) {
        case 'player_down': s.fail('The thief got the better of you'); return;
        case 'escaped': s.fail('The thief got away'); return;
        case 'ko': case 'released': case 'gave_up': case 'gone': finish(s, end); return;
        case null: break;
        default: { const never: never = end; void never; finish(s, 'gave_up'); return; }
      }
      t += dt;
      const hurt = f.health < f.maxHealth, down = f.state === 'down' || f.state === 'rising';
      if ((tires(f, t) && !down && !panic?.away) || t > LONGEST + 10) { finish(s, 'gave_up'); return; }
      const was = panic!.mood;
      if (panic!.mood === 'steady' && s.ctx.input?.pressed?.(ACT.heavy)) panic!.swung();
      panic!.tick(dt);
      if (panic!.mood !== was) hush = t + 3;
      if (!offered && ripe()) { offered = true; tell('Try a bluff now!'); }
      b.progress = s.car ? 'Get off' : panic!.note || (gap > 20 ? 'Don’t let them go!' : t < noteUntil ? note : !hurt && !s.completions(s.activity.id) ? punchCue(s.ctx.input.usingPad) : '');
    },
    draw: (s, fx) => { const p = foe(); if (p && (!f || dist(s.here, p.pos) > (panic?.away ? 5 : 10))) personCue(() => p.pos)(s, fx); },
  });
  calmScuffle(b, (s) => { const p = foe(); if (p) { p.stop().play('idle').face = () => st.host.here; won(s, 'gave_up'); } });
  return b;
}
