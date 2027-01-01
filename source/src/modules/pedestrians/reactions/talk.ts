import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { line } from '../chatter.ts';
import { businessChannel, type Channel } from '../density.ts';
import { pick } from '../util.ts';
import { calm, far, type Crowd } from './crowd.ts';
import type { Tip } from './host.ts';
import { bark, fresh } from './lines.ts';
import { compass, mindOf, walkAway, type Act } from './mind.ts';

interface Turn { ask: string; say: () => { text: string; pose?: Anim; toward?: Tip } }

const MOOD: Record<Channel, string[]> = {
  campus: ['Pretty good. One more class and I\'m free.', 'Tired. Stayed up way too late on a problem set.', 'Great, actually. I think I aced that quiz.', 'Surviving. Mostly on coffee and hope.', 'Busy, but it\'s a good kind of busy.'],
  leisure: ['Can\'t complain. Just enjoying the break.', 'Doing well! Needed some fresh air.', 'Honestly the best part of my day is right now.'],
  home: ['Not bad. Heading home to unwind.', 'Good! Just moved in around here recently.', 'All right. Neighbors were loud last night.'],
  shop: ['Fine, just running errands.', 'Good. Found exactly what I was after.', 'My wallet\'s having a worse day than I am.'],
  food: ['Hungry! Where are you eating?', 'Much better now that I\'ve had coffee.', 'Great. Food always fixes my mood.'],
  night: ['Amazing! What a night!', 'Having the best time. You should come along!', 'Doing great. The night\'s just starting!'],
  work: ['Long day, but I\'m getting through it.', 'Good, thanks. Sneaking out for a quick break.', 'Can\'t complain. Thanks for asking.'],
  sport: ['Feeling strong! Just finished a workout.', 'Sore everywhere, so... great?', 'Pumped for the game this weekend!'],
};
const STUDY = [
  'Engineering. I build things and then debug them.', 'Biology. I can name every tree on this path now.', 'Business. Ask me about my five-year plan!',
  'Music. My neighbors know my whole recital.', 'Psychology. Don\'t worry, I\'m not analyzing you. Much.', 'Agriculture. Never had so many feelings about soil.',
  'Still deciding! I\'m trying a bit of everything.', 'Architecture. I spend a lot of time staring at buildings.',
];
const FUNNY = [
  'A squirrel carried off a whole slice of pizza earlier. Impressive.', 'I waved back at someone who was waving at the person behind me.',
  'My roommate set six alarms and slept through all of them.', 'Saw a dog in a tiny raincoat this morning. Made my week.',
];
const WHO: Record<Channel, string> = { campus: 'Student', leisure: 'Local', home: 'Neighbor', shop: 'Shopper', food: 'Passerby', night: 'Night owl', work: 'Commuter', sport: 'Athlete' };

export function whoIs(a: Agent) {
  if (a.jogger) return 'Jogger';
  return a.look.outfit === 'student' ? 'Student' : a.look.outfit === 'staff' ? 'Staff member' : a.look.outfit === 'athlete' ? 'Athlete' : WHO[a.ch];
}

export function gist(note: string | undefined) {
  const s = note?.trim().match(/^.+?[.!?](?=\s+[A-Z]|$)/)?.[0] ?? note?.trim();
  return s && s.length <= 120 ? s : undefined;
}

interface Chat { a: Agent; turns: Turn[]; until: number; speak: number }

export class Talk {
  private c: Crowd;
  chat: Chat | null = null;
  private told = new Set<string>();

  constructor(c: Crowd) { this.c = c; }

  get partner() { return this.chat?.a ?? null; }
  get prompt() { return this.chat?.turns[0]?.ask ?? null; }

  open(a: Agent) {
    const k = a.mind?.act?.kind;
    return k ? k === 'meet' || k === 'glance' || k === 'shelter' || k === 'talk' : calm(a.state) && a.state !== 'cross';
  }

  talk(a: Agent) {
    const c = this.c;
    if (this.chat?.a === a) return this.advance();
    this.end();
    const m = mindOf(a), f = c.f;
    if (c.now - m.grudge < 90 || c.sim.wanted >= 2) {
      c.say(a, c.now - m.grudge < 90 ? 'refuse' : 'avoid');
      if (a.state !== 'sit' && c.free(a)) { const act = c.start(a, 'avoid', 2, 'shake_head'); if (act) c.retreat(a, act, f.x, f.z, 2, 2); }
      return;
    }
    if (!this.open(a)) return;
    const walking = a.state === 'walk';
    let act: Act | null = null;
    if (a.state !== 'sit') {
      act = c.start(a, 'talk', 600, 'idle', { show: 'greet' });
      if (act) c.flash(act, 'wave', 1.3);
    }
    const local = c.host.quip(a, c.host.topic(a) === 'lawn' ? 'leisure' : c.host.topic(a), a.ch === 'work' ? 0.2 : 0.35);
    const known = !m.talked && (c.out.fame?.() ?? 1) >= 4 && c.rng() < 0.5;
    const hello = m.talked ? bark(c.rng, 'again') : known ? bark(c.rng, 'known') : local?.text ?? line(c.rng, 'greet');
    m.talked++;
    const hurried = walking && (a.jogger || !!m.errand || m.social < 0.2);
    const turns = this.plan(a, hurried);
    this.chat = { a, turns, until: c.now + 14, speak: c.now + 2.5 };
    if (local?.cheer && act) c.flash(act, 'cheer', 1.8);
    if (a.state === 'sit') c.gaze(a, f, 20);
    if (!act) c.out.reacted?.(a, 'talk');
    this.speak(a, hello, true);
  }

  private speak(a: Agent, text: string, hello = false) {
    const c = this.c;
    c.host.quiet(6);
    a.lastSaid = c.now;
    c.floor(a, Math.max(3, 1.5 + text.length * 0.065));
    if (!c.out.caption) c.sim.say(a, text, 'greet');
    else c.out.caption(a, whoIs(a), text, hello);
  }

  private advance() {
    const c = this.c, ch = this.chat!, a = ch.a, turn = ch.turns.shift()!, r = turn.say(), act = a.mind?.act;
    ch.until = c.now + 14; ch.speak = c.now + 1.2 + r.text.length * 0.05;
    if (act?.kind === 'talk') {
      act.look = c.f;
      if (r.toward) {
        act.look = null; act.lx = r.toward.at[0]; act.lz = r.toward.at[1];
        c.flash(act, 'point', 2);
        c.after(1.8, null, () => { act.look = c.f; });
      } else if (r.pose) c.flash(act, r.pose, 2);
      else if (c.rng() < 0.4) c.flash(act, 'nod', 1);
    }
    this.speak(a, r.text);
    if (!ch.turns.length) {
      this.chat = null;
      if (act?.kind === 'talk') { act.kind = 'glance'; c.next(act, 1.4, 'wave'); }
    }
  }

  update() {
    const ch = this.chat;
    if (!ch) return;
    const c = this.c, f = c.f, a = ch.a;
    if (!a.alive || !f.onFoot || f.inside || c.now > ch.until || far(a.position, f.x, f.z) > 3.6 || (a.state !== 'sit' && a.mind?.act?.kind !== 'talk')) this.end();
    else c.host.quiet(2);
  }
  tick(a: Agent, act: Act) {
    if (this.chat?.a !== a) return this.c.end(a);
    act.pose = this.c.now < this.chat.speak ? 'talk' : 'idle';
  }
  left(a: Agent) { if (this.chat?.a === a) this.chat = null; }
  end() {
    const a = this.chat?.a;
    this.chat = null;
    if (a && a.mind?.act?.kind === 'talk') this.c.end(a);
  }


  private plan(a: Agent, hurried: boolean): Turn[] {
    const c = this.c, r = c.rng, bye: Turn = { ask: 'Say goodbye', say: () => ({ text: bark(r, 'bye'), pose: 'wave' }) };
    const where = this.directions(a);
    const e = a.mind?.errand, dest = e?.why === 'class' ? e.door.building.name : undefined;
    if (dest) {
      const run: Turn = { ask: 'Where are you off to?', say: () => ({ text: `Class in ${dest}. I'd better hurry!`, pose: 'wave' }) };
      return [run];
    }
    if (hurried) {
      if (where && mindOf(a).social > 0.5) return [where];
      const excuse = a.jogger ? 'Can\'t stop, I\'m mid-run!' : e ? 'Sorry, gotta get out of this weather!' : 'Sorry, I\'m kind of in a rush.';
      return [{ ask: 'Got a minute?', say: () => ({ text: excuse, pose: 'shrug' }) }];
    }
    const turns: Turn[] = [];
    const T = c.trouble;
    if (c.now - T.lastShock < 90 && far(a.position, T.lastShockAt.x, T.lastShockAt.z) < 70) turns.push({
      ask: 'What happened here?', say: () => ({ text: T.shock === 'fight' ? fresh(r, ['Some fight broke out. I tried to stay out of it.', 'People were throwing punches! Crazy day.']) : fresh(r, ['There was a nasty crash just now. Hope everyone\'s okay.', 'Did you hear that crash? Shook me up.']), pose: 'talk' }),
    });
    turns.push({ ask: 'How\'s your day?', say: () => this.mood(a) });
    if (where) turns.push(where);
    const news = this.news(a);
    if (news) turns.push(news);
    const tip = this.tip(a);
    if (tip) turns.push(tip);
    if (a.id % 2) turns.splice(3, 0, this.banter(a));
    turns.splice(4);
    turns.push(bye);
    return turns;
  }

  private banter(a: Agent): Turn {
    const c = this.c, r = c.rng, student = a.look.outfit === 'student' || a.ch === 'campus';
    if (c.spirit.chant && (a.ch === 'sport' || a.spot?.kind === 'party' || (student && a.id % 4 === 1))) return { ask: 'Call "I-L-L!"', say: () => ({ text: 'I-N-I!', pose: 'cheer_jump' }) };
    if (student) return { ask: 'What are you studying?', say: () => ({ text: fresh(r, STUDY), pose: 'talk' }) };
    return { ask: 'Heard anything funny today?', say: () => ({ text: fresh(r, FUNNY), pose: 'laugh' }) };
  }

  private mood(a: Agent): { text: string; pose?: Anim } {
    const c = this.c, r = c.rng, w = c.host.weather, h = c.sim.demand.hour;
    if (c.sim.wanted === 1) return { text: 'Fine, I guess. Lot of police around today.' };
    if (w === 'rain' || w === 'storm') return { text: fresh(r, ['Soaked. Otherwise fine!', 'I\'d be better somewhere dry.']) };
    if (w === 'snow') return { text: fresh(r, ['Freezing! Love the snow, though.', 'Cold. Very, very cold.']), pose: 'shiver' };
    if (w === 'fog') return { text: 'A little lost in this fog, but okay!' };
    if (a.grounded && r() < 0.6) return { text: line(r, 'lawn') };
    if (a.spot?.kind === 'bus') return { text: 'Just waiting on my bus. You know how it is.' };
    if ((h < 5 || h > 23.5) && a.ch !== 'night') return { text: 'Exhausted. I should\'ve been in bed hours ago.' };
    return { text: fresh(r, MOOD[a.ch]), pose: a.ch === 'night' && r() < 0.4 ? 'cheer' : undefined };
  }

  private choose(a: Agent, list: readonly Tip[], near = 40, reach = 600) {
    const ok = list.filter((t) => t.name && t.name.length < 40).map((t) => ({ t, d: far(a.position, t.at[0], t.at[1]) })).filter((o) => o.d > near && o.d < reach).sort((p, q) => p.d - q.d);
    const pool = (ok.some((o) => !this.told.has(o.t.name)) ? ok.filter((o) => !this.told.has(o.t.name)) : ok).slice(0, 4);
    if (!pool.length) return undefined;
    const t = pick(this.c.rng, pool).t;
    this.told.add(t.name);
    return t;
  }
  private how(a: Agent, t: Tip) {
    const dx = t.at[0] - a.position.x, dz = t.at[1] - a.position.z, d = Math.hypot(dx, dz);
    return `${walkAway(d)}, ${compass(dx, dz)} of here`;
  }
  private offer(t: Tip) {
    const c = this.c;
    if (this.chat && c.out.guide && !c.out.guiding?.()) this.chat.turns.unshift({ ask: `Mark ${t.name} on map`, say: () => { c.out.guide!(t); return { text: fresh(c.rng, ['There you go. You can\'t miss it.', 'Marked it for you. Enjoy!', 'Head that way. Have fun!']), pose: 'wave', toward: t }; } });
  }

  private directions(a: Agent): Turn | null {
    const c = this.c, data = c.host.data, night = c.sim.demand.hour >= 21 || c.sim.demand.hour < 2;
    const want: Channel = night && (a.ch === 'night' || mindOf(a).social > 0.6) ? 'night' : 'food';
    const fromData = (ch: Channel) => (data.businesses ?? []).filter((b) => b.at && Math.abs(b.at[0] - a.position.x) < 500 && Math.abs(b.at[1] - a.position.z) < 500 && businessChannel(b) === ch && (c.sim.spots.around.open?.(b.id) ?? true)).map((b) => ({ name: b.name, at: b.at }));
    if (want === 'night') {
      const t = this.choose(a, fromData('night'), 30, 500);
      if (t) return { ask: 'Where\'s everyone going tonight?', say: () => { this.offer(t); return { text: `A lot of people head to ${t.name}. It's ${this.how(a, t)}.`, toward: t }; } };
    }
    const t = this.choose(a, c.out.food?.(a.position.x, a.position.z) ?? fromData('food'), 30, 500);
    if (!t) return null;
    return { ask: 'Know a place to grab a bite?', say: () => { this.offer(t); return { text: `Try ${t.name}. It's ${this.how(a, t)}.`, toward: t }; } };
  }

  private news(a: Agent): Turn | null {
    const c = this.c, t = this.choose(a, c.out.happenings?.(a.position.x, a.position.z) ?? [], 25, 900);
    if (!t) return null;
    const race = /^(\w+ race): (.+)$/.exec(t.name);
    const lead = race ? `I heard there's a ${race[1].toLowerCase()} going on. The start is` : t.kind === 'discovery' ? `Go look for "${t.name}". It's` : `You should try "${t.name}". It's`;
    return { ask: 'Anything going on nearby?', say: () => { this.offer(t); return { text: `${lead} ${this.how(a, t)}.`, toward: t }; } };
  }

  private tip(a: Agent): Turn | null {
    const c = this.c, places = (c.host.data.places ?? []).filter((p) => p?.at && p.kind !== 'district');
    const all = places.map((p) => ({ name: p.name, at: p.at, note: gist(p.fact) }));
    const t = this.choose(a, all.filter((p) => p.note), 20, 400) ?? this.choose(a, all, 20, 450);
    if (t) return { ask: 'What should I see around here?', say: () => (t.note ? { text: `${t.name}? ${t.note}`, toward: t } : { text: `Go check out ${t.name}. It's ${this.how(a, t)}.`, toward: t }) };
    const q = c.host.quip(a, a.ch, 1);
    return q ? { ask: 'Any local tips?', say: () => ({ text: q.text, pose: q.cheer ? 'cheer' : undefined }) } : null;
  }
}
