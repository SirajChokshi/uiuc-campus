import { variantAllowed } from '../../../peaceful-missions/jobs/variants.ts';
import { dist } from '../../../graph.ts';
import { mix } from '../../../packs/jobs/rules.ts';
import type { Actor, CallDef, Errand, Patient, XZ } from '../api.ts';
import { legTime } from '../model.ts';
import { walkable } from '../places.ts';
import { locate, roam } from './ground.ts';
import { ROVERS, type Rover } from './tales.ts';
import { patientRole } from '../people.ts';

interface Data { name: string; tale: Rover; path: XZ[] }

export const EARSHOT = 34;
export const RUSH = 6;
export const COAX_COST = 0.12, COAX_TIME = 10;

export const wander: CallDef<Data> = {
  kind: 'wander', slot: 'any', variants: ROVERS.map((t) => t.id),
  plan(c) {
    const got = locate(c, ROVERS, (v, loose) => roam(c.roads, v, c.rng, loose, c.rough));
    if (!got) return null;
    const { venue, tale, lay } = got, name = c.name(patientRole(tale.id, venue.name, tale.outfit)), clinic = c.care[0].stop.center;
    return {
      kind: 'wander', variant: tale.id, title: tale.title, venue, stop: venue.stop, icon: tale.icon,
      radio: tale.radio.replace('{n}', name).replace('{p}', venue.name),
      work: 18 + legTime(Math.min(c.drive(venue.stop.center, clinic), 600)), end: clinic, data: { name, tale, path: lay },
    };
  },
  make(d) {
    const { name, tale, path } = d.data;
    let p: Patient, job: Errand | null = null;
    let stage: 'roam' | 'bolt' | 'escort' | 'done' = 'roam';
    let i = 0, dir = 1, rest = 0, legs = 0, bolted = false, seen = false, coaxed = false, flee = 0;
    let drain = 0, chatter = 0, calm = 0, turns = 0;

    const rush = RUSH * (1.2 - tale.skittish) * mix(1.15, 0.85, d.hard);
    const body = (): Actor | null => (p.actor && !p.actor.gone ? p.actor : null);
    const nearest = (q: XZ) => path.reduce((b, w, k) => (dist(w, q) < dist(path[b], q) ? k : b), 0);
    const step = (a: Actor) => {
      if (i + dir < 0 || i + dir >= path.length) dir = -dir;
      i += dir;
      a.walk(path[i], tale.pace);
    };
    const inEar = () => stage === 'roam' && !bolted && d.driving && d.free >= p.seats && dist(d.car, p.p) < EARSHOT && !body()?.held;

    const meet = () => {
      if (stage !== 'roam' && stage !== 'bolt') return;
      stage = 'escort';
      job?.cancel();
      if (!coaxed) d.chose('approach', 'walk');
      p.tag = 'Calmed';
      drain = p.drain; p.drain = 0;
      d.soothe(p, 0.1);
      const a = body();
      if (a) { a.stop(); a.face(d.me); a.act('nod'); }
      d.say(name, tale.calm);
      d.sound('checkpoint', 0.6);
      d.tell(`${name} trusts you`, 'Walk them back to the ambulance', 'good');
      d.escort(p, 4.2);
    };

    const bolt = (a: Actor) => {
      if (!variantAllowed('jobs-medic', 'wander', 'bolt')) {
        bolted = true; rest = 3;
        p.tag = 'Startled';
        d.soothe(p, -0.08); p.bonus -= COAX_COST / 2;
        a.stop(); a.act('startle');
        d.say(name, 'Whoa! You startled me!');
        d.tell(`${name} is startled`, 'Get out and walk up to them');
        return;
      }
      bolted = true; stage = 'bolt'; flee = 0;
      const ends = [0, path.length - 1].sort((x, y) => dist(path[y], d.car) - dist(path[x], d.car));
      const to = ends[0], from = nearest(a.p), way: XZ[] = [];
      for (let k = from; ; k += to > from ? 1 : -1) { way.push(path[k]); if (k === to) break; }
      i = to; dir = to ? -1 : 1;
      p.tag = 'Startled';
      d.soothe(p, -0.08); p.bonus -= COAX_COST / 2;
      a.act('startle');
      a.follow(way, 3.8, undefined, 'catch_breath');
      d.say(name, tale.bolt);
      d.tell(`${name} bolted!`, 'Get out and go after them on foot', 'warn');
      if (job) job.text = `Catch up with ${name} on foot`;
    };

    const coax = () => {
      if (!inEar()) return;
      if (!coaxed) { coaxed = true; d.chose('approach', 'coax'); }
      d.sound('siren_chirp', 0.5);
      const a = body();
      if (a && d.feel.speed > rush) { bolt(a); return; }
      stage = 'done';
      p.bonus -= COAX_COST; p.tag = 'Grumpy';
      d.soothe(p, -0.1);
      d.addTime(COAX_TIME);
      p.lines = { ...p.lines, hello: tale.lured };
      job?.cancel();
      d.say('You', tale.lure);
      d.tell(`${name} took the bait`, `Quick but grumpy · +${COAX_TIME}s`, 'info');
      d.board(p);
    };

    return {
      start() {
        p = d.patient({ name, outfit: tale.outfit, at: path[0], pose: 'idle', pickup: 'manual', tag: tale.tag, lines: { hello: tale.aboard, ride: tale.ride, thanks: tale.thanks } });
        job = d.errand({ text: `Find ${name}`, label: `Calm ${name} down`, at: () => p.p, how: 'walk', park: d.spec.stop.lane, radius: 3.5, dwell: 0.6, icon: tale.icon, enabled: () => d.free >= p.seats, run: meet });
      },
      act: { label: () => `${tale.call} (quick, grumpier)`, ready: inEar, run: coax, auto: (bold) => bold && d.feel.speed < 4 },
      afoot: () => stage !== 'done' && !d.driving && dist(d.me, p.p) < 120,
      tick(dt) {
        if (p.state !== 'waiting') return;
        const a = body(), gap = dist(d.me, p.p);
        if (!seen && gap < 60) { seen = true; if (job) job.text = `Calm ${name} down`; d.tell(`There’s ${name}!`, 'Coax them from the ambulance, or walk up for a better score', 'info'); }
        if (stage === 'escort') {
          if (d.driving && dist(p.p, d.car) >= 60 && (calm += dt) > 6) d.board(p);
          return;
        }
        if (!a || a.held || stage === 'done') return;
        if (stage === 'bolt') {
          if ((flee += dt) > 5 || (!a.moving && flee > 0.5)) { stage = 'roam'; rest = 3; a.stop('catch_breath'); p.tag = tale.tag; }
          return;
        }
        if (!d.driving && gap < 9) {
          if (a.moving) a.stop();
          a.face(d.me);
          return;
        }
        if (gap < 40 && (chatter -= dt) <= 0) chatter = d.chat(name, tale.mutter) ? 9 : 2;
        if (a.moving) return;
        if (rest > 0) { rest -= dt; return; }
        if (dist(a.p, path[i]) > 1.5) {
          if (!walkable(d.roads, a.p, path[i])) i = nearest(a.p);
          if (++legs > 6) { legs = 0; i = nearest(a.p); dir = -dir; step(a); } else a.walk(path[i], tale.pace);
          return;
        }
        legs = 0;
        if (i === 0 || i === path.length - 1) { if (turns++ % 2 === 0 && d.t > 2) { rest = 1.8; a.play(tale.pause, 'idle'); return; } }
        step(a);
      },
      boarded() { stage = 'done'; if (drain) p.drain = drain; },
      hint() {
        if (stage === 'done' || p.state !== 'waiting') return '';
        if (stage !== 'escort' && d.free < p.seats) return 'Drop someone off to free a seat';
        if (stage === 'escort') return d.driving ? '' : `Walk ${name} back to the ambulance`;
        if (stage === 'bolt') return d.driving ? `Get out [F] and follow ${name}` : `Follow ${name}`;
        if (!d.driving) return dist(d.me, p.p) < 14 ? `Walk up to ${name}` : `Catch up with ${name}`;
        if (inEar()) return d.feel.speed > rush ? `Slow down, or [E] will startle ${name}` : `[E] coax over: quick, +${COAX_TIME}s, lower score · [F] walk up: best score`;
        return dist(d.car, p.p) < 70 ? `Pull up near ${name}` : '';
      },
      advise(bold) {
        if (bold && stage === 'roam' && !bolted && d.driving && dist(d.car, d.spec.stop.lane) < 60 && d.free >= p.seats) {
          if (inEar()) return { wait: true };
          if (dist(d.car, d.spec.stop.lane) > 8) return { to: d.spec.stop.lane, stop: true };
        }
        return null;
      },
    };
  },
};
