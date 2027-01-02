import { personLook, spawned } from '../persona.ts';
import { gigHidden } from '../peaceful-gigs/index.ts';
import type { Road, XZ } from '../../../core/data.ts';
import type { Anim, Appearance } from '../../characters/api.ts';
import { hostLook } from '../packs/hosts/look.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { arriving } from '../free-roam/arrival.ts';
import { hostArrives, hostChosen, hostStays } from '../free-roam/arrival-hosts.ts';
import { dist } from '../graph.ts';
import { watchHosts } from '../play-real/justice/absence.ts';
import { keepHosts } from '../play-world/gigs/hosts.ts';
import { inSight } from '../packs/story/sight.ts';
import type { Pack, PackHost } from '../packs.ts';
import { kit, type Activity } from '../plan.ts';
import { allows } from '../../../core/peaceful.ts';
import { missionOpen } from '../peaceful-missions/guard.ts';
import { rngFrom, type Sites } from '../sites.ts';
import { hosted } from './quietmark.ts';

interface Role { look: Appearance; idle: Anim; fidget: Anim; hello: string[]; again: string; go: string; run?: boolean }

const ROLES: Record<string, Role> = {
  delivery: { look: { outfit: 'staff', occupation: 'food_service' }, idle: 'idle', fidget: 'check_watch',
    hello: ['Got a minute? We’re swamped with orders!', 'Psst! Fancy running a few deliveries?'], again: 'Our star courier is back!', go: 'You’re a lifesaver. Go, go, go!' },
  dash: { look: { outfit: 'student', backpack: true }, idle: 'phone', fidget: 'check_watch',
    hello: ['Wait, is that the time?! We have to run!', 'Hey! Are you late too?'], again: 'Running late again? Same.', go: 'Race you there!', run: true },
  taxi: { look: { outfit: 'staff', occupation: 'bus_driver' }, idle: 'phone_call', fidget: 'look_around',
    hello: ['Got a car? Go online with Cabby and make some cash!', 'Everyone wants a Cabby. Fancy driving yours?'], again: 'Back online with Cabby?', go: 'Hop in your car. Drive nice!' },
  street_race: { look: { outfit: 'casual', occupation: 'fan' }, idle: 'hands_on_hips', fidget: 'look_around',
    hello: ['Think you can keep up on this course?', 'Fresh driver! Want in on the race?'], again: 'Back for a rematch?', go: 'Let’s see what you’ve got!' },
  bike_race: { look: { outfit: 'athlete' }, idle: 'idle', fidget: 'stretch',
    hello: ['Up for a bike race? Loser buys smoothies.', 'Hey, legs! Fancy a race?'], again: 'Warmed up this time?', go: 'Pedal like you mean it!', run: true },
  tour: { look: { outfit: 'student', backpack: false }, idle: 'idle', fidget: 'look_around',
    hello: ['New around here? You should take the tour!', 'The campus tour starts right here!'], again: 'Back for another look around?', go: 'Enjoy the tour!' },
  photo: { look: { outfit: 'casual', occupation: 'visitor' }, idle: 'film', fidget: 'look_around',
    hello: ['The light is perfect today. Got a camera?', 'Want to try the photo challenge?'], again: 'Going for an even better shot?', go: 'Happy snapping!' },
  collectibles: { look: { outfit: 'student', occupation: 'grad_student' }, idle: 'idle', fidget: 'look_around',
    hello: ['Psst. There are keepsakes hidden all over.', 'Hunting keepsakes? I know where to look.'], again: 'Still hunting?', go: 'Happy hunting!' },
};

const helper = (look: Appearance, idle: Anim, hello: string, go: string, fidget: Anim = 'look_around'): Role => ({ look, idle, fidget, hello: [hello], again: 'Back for more?', go });
const HELPERS: Record<string, Role> = {
  'errands-mail': helper({ outfit: 'staff', occupation: 'worker' }, 'idle', 'Parcels are piling up. Can you ride a bike?', 'Odalys will be thrilled!'),
  'errands-party': helper({ outfit: 'student' }, 'drink', 'Come to the party! We need a hand with drinks.', 'Yay! Pip’s going to love you.'),
  'errands-rover': helper({ outfit: 'staff', occupation: 'researcher' }, 'idle', 'Have you seen a runaway rover? Ines needs help!', 'Go catch that thing!', 'check_watch'),
  'explore-hunt': helper({ outfit: 'student', occupation: 'grad_student' }, 'phone', 'Good with riddles? There’s a hunt on.', 'Good luck cracking them!'),
  'explore-guide': helper({ outfit: 'casual', occupation: 'visitor' }, 'film', 'Excuse me! Are you with the tour group?', 'Wonderful, lead the way!'),
  'explore-compass': helper({ outfit: 'athlete' }, 'idle', 'Can you read a map? Try the orienteering course.', 'Don’t get lost out there!', 'stretch'),
  'explore-treasure': helper({ outfit: 'student' }, 'idle', 'They buried treasure for practice. Want in?', 'Happy digging!'),
  'explore-lantern': helper({ outfit: 'casual' }, 'idle', 'Fancy a stroll by lantern light?', 'Enjoy the walk!'),
  'quadlife-drums': helper({ outfit: 'casual', occupation: 'fan' }, 'idle', 'The drumline needs one more. Got rhythm?', 'Make some noise!', 'clap'),
  'quadlife-fair': helper({ outfit: 'student', backpack: true }, 'idle', 'Club fair’s on! Come sign some people up.', 'Go get those sign-ups!'),
  'sparring-club': helper({ outfit: 'athlete' }, 'hands_on_hips', 'Boxing club’s looking for sparring partners. Fancy a round?', 'Keep your guard up!', 'stretch'),
  'roadtrips-parking': helper({ outfit: 'staff', occupation: 'worker' }, 'hands_on_hips', 'Think you can park? Prove it.', 'Mind the mirrors!'),
  'roadtrips-exam': helper({ outfit: 'student' }, 'idle', 'Here for the driving test? I’m way too nervous.', 'You’ve got this!', 'check_watch'),
  'roadtrips-scenic': helper({ outfit: 'casual', occupation: 'visitor' }, 'film', 'They’re doing scenic drives. You should go!', 'Enjoy the sights!'),
  'veo-cross': helper({ outfit: 'athlete' }, 'idle', 'Bet you can’t beat my time across campus.', 'Clock’s ticking. Go!', 'stretch'),
  'veo-shift': helper({ outfit: 'staff', occupation: 'worker' }, 'phone', 'The bike share needs riders. Interested?', 'Thanks for pitching in!'),
};
export const ownHosts = new Set<string>();
const roleOf = (a: Activity): Role | undefined => (a.themed ? undefined : a.pack ? HELPERS[a.id] : ROLES[a.kind]);

const COME = 85, GO = 100, MOST = 3;
const HAIL = 11;

export interface Post { at: XZ; yaw: number; look: Appearance; role: Role }
interface Live { a: Activity; post: Post; who: Actor; hailed: boolean; fidget: number }

const isWay = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway' || r.kind === 'steps') && !r.tunnel;

export function postFor(sites: Sites, at: XZ, turn: number, height: (p: XZ) => number = () => 0): XZ | null {
  const y = height(at);
  let best: XZ | null = null, top = -Infinity;
  for (const r of [2.4, 3, 3.8]) {
    for (let i = 0; i < 16; i++) {
      const k = turn + (i / 16) * Math.PI * 2, q: XZ = [at[0] + Math.cos(k) * r, at[1] + Math.sin(k) * r];
      if (sites.blocked(q, 0.7) || sites.onRoadway(q) || !sites.clearLine(at, q) || sites.fenced(at, q) || Math.abs(height(q) - y) > 0.6) continue;
      let score = -r + (sites.blocked(q, 1.3) ? -2 : 0), gap = 6;
      for (const h of sites.geo.roadsNear(q[0], q[1], 6, isWay)) {
        const edge = h.dist - h.road.width / 2;
        if (h.road.kind === 'cycleway' || h.road.kind === 'steps') { if (edge < 0.6) score -= 6; continue; }
        gap = Math.min(gap, edge);
        if (edge < 0) score -= 1.5 * (1 - h.dist / (h.road.width / 2));
      }
      score -= Math.max(0, gap - 0.5) * 0.6;
      if (score > top) { top = score; best = q; }
    }
    if (best && top > -4.5) break;
  }
  return best;
}

export class Hosts {
  private h: PackHost;
  private posts = new Map<string, Post | null>();
  readonly live = new Map<string, Live>();
  private wait = 0;
  private fresh = 3;
  private last?: XZ;
  private n = 0;

  constructor(h: PackHost) {
    this.h = h;
    hosted.at = (x, z) => {
      for (const l of this.live.values()) if (l.a.at[0] === x && l.a.at[1] === z) return l.who.state === 'walk' ? h.ground(l.post.at) : l.who.position;
      return undefined;
    };
    h.ctx.events.on('player:teleport', () => { this.fresh = 2; this.wait = 0; });
    h.ctx.events.on('interior:exit', () => { this.fresh = 2; this.wait = 0; });
    h.ctx.events.on('activity:start', ({ activity }) => this.started(activity.id));
    if (!allows('mission')) { const offered = this.offered.bind(this); this.offered = (a) => missionOpen(a) && offered(a); }
    watchHosts(h.ctx, this);
  }

  post(a: Activity): Post | null {
    if (!missionOpen(a)) return null;
    const had = this.posts.get(a.id);
    if (had !== undefined) return had;
    const role = roleOf(a);
    let p: Post | null = null;
    if (role) {
      const rng = rngFrom(`host:${a.id}`), seed = 20000 + Math.floor(rng() * 90000);
      const at = postFor(this.h.sites, a.at, rng() * 6.28, (q) => this.h.ground(q).y);
      if (at) p = { at, yaw: kit.yawTo(at, a.at), look: personLook(hostLook(a, role.look, seed), {}, this.h.ctx.services.characters), role };
    }
    this.posts.set(a.id, p);
    return p;
  }

  private clip(anim: Anim, or: Anim): Anim { const c = this.h.ctx.services.characters; return !c?.clipInfo || c.clipInfo(anim) ? anim : or; }
  private seen(p: XZ) { return inSight(this.h.ctx, p, 90); }
  private leave(l: Live, delay = 0, run = false) {
    this.live.delete(l.a.id);
    if (l.who.dismiss && this.seen([l.who.position.x, l.who.position.z])) void l.who.dismiss({ delay, run }); else l.who.remove();
  }

  private started(id: string) {
    this.fresh = 0;
    for (const l of [...this.live.values()]) {
      if (l.a.id !== id) { this.leave(l); continue; }
      l.who.face(this.h.here);
      l.who.play(this.clip('cheer_pump', 'cheer'), 1.6);
      l.who.say(l.post.role.go);
      this.leave(l, 1.8, l.post.role.run);
    }
  }

  update(dt: number) {
    this.fresh -= dt;
    if ((this.wait -= dt) > 0) return;
    const step = 0.4;
    this.wait = step;
    const h = this.h, S = h.ctx.services, here = h.here;
    if (this.last && dist(this.last, here) > 40) this.fresh = 2;
    this.last = here;
    const open = !h.active && !h.indoors && (S.police?.level ?? 0) === 0;
    for (const l of [...this.live.values()]) {
      const d = dist(l.a.at, here);
      if (l.who.state === 'removed') { this.live.delete(l.a.id); continue; }
      if (d > GO || h.indoors) { this.live.delete(l.a.id); l.who.remove(); continue; }
      if (!open || !this.offered(l.a)) { this.leave(l); continue; }
      hostStays(h.ctx, l.a.id);
      this.tend(l, here, d, step);
    }
    const paced = arriving(h.ctx);
    if (!open || (this.live.size >= MOST && !paced) || !S.pedestrians?.spawnActor) return;
    const near = h.activities.filter((a) => roleOf(a) && !this.live.has(a.id) && dist(a.at, here) < COME && this.offered(a))
      .sort((a, b) => dist(a.at, here) - dist(b.at, here));
    for (const a of near) {
      const post = this.post(a);
      if (!post || (this.live.size >= MOST && !hostChosen(h.ctx, a.at, post.at)) || !hostArrives(h.ctx, a.id, a.at, post.at)) continue;
      const d = dist(post.at, here);
      const shy = this.fresh <= 0 && d < 60 && this.seen(post.at);
      const cast = spawned(personLook(post.look, {}, S.characters));
      const who = S.pedestrians.spawnActor(post.at, post.yaw, { ...cast, gender: cast.gender, role: cast.role, anim: this.clip(post.role.idle, 'idle'), indoor: false, greet: true, invulnerable: true, unseen: shy });
      if (!who) { this.posts.set(a.id, null); continue; }
      this.live.set(a.id, { a, post, who, hailed: false, fidget: 4 });
      break;
    }
  }

  private offered(a: Activity) { return !gigHidden(a) && !ownHosts.has(a.id) && !(a.kind === 'collectibles' && a.done) && (!a.available || !!this.h.ctx.services.activities?.list.some((q) => q.id === a.id)); }

  private tend(l: Live, here: XZ, d: number, dt: number) {
    const { who, post } = l, r = post.role;
    if (who.state && who.state !== 'idle') return;
    const walking = this.h.ctx.services.player.mode === 'foot';
    if (d > 30) l.hailed = false;
    if (!l.hailed && walking && d < HAIL) {
      l.hailed = true; l.fidget = 6;
      who.face(here);
      who.play('wave', 2);
      who.say(l.a.done ? r.again : r.hello[this.n++ % r.hello.length]);
      return;
    }
    if (l.hailed && walking && d < HAIL) { who.face(here); return; }
    if ((l.fidget -= dt) > 0) return;
    l.fidget = 7 + (this.n++ % 4);
    if (l.hailed) who.face(l.a.at);
    who.play(this.clip(r.fidget, 'idle'), 2.5);
  }
}

export const hostsPack: Pack & { hosts?: Hosts } = {
  setup(h) {
    const q = h.ctx.config.params;
    hostsPack.hosts = q.has('guide') || (!h.ctx.config.capture && !q.has('noguide')) ? keepHosts(h, new Hosts(h)) : undefined;
  },
  update(dt) { hostsPack.hosts?.update(dt); },
};
