import type { Attachment } from '../../../hud/phone-os/api.ts';
import type { DriverProfile, DriveState, Gig, GigCategory } from '../../cabby-core/api.ts';
import { DRIVE, gigLength, gigPay, gigWhere, RIDE, stars, type Fmt } from './copy.ts';

export const CABBY = 'cabby.app', GIGS = 'gigs.app';
export const CABBY_HELLO = 'cabby.welcome', GIGS_HELLO = 'gigs.welcome';
const ORANGE = '#ff6a2b';

export const nth = <T>(list: readonly T[], n: number): T => list[((Math.floor(n) % list.length) + list.length) % list.length];
const rides = (n: number) => `${n} ${n === 1 ? 'ride' : 'rides'}`;


export const cabbyLink = (detail = 'Drive and earn around campus'): Attachment => ({ type: 'link', app: 'cabby', title: 'Drive with Cabby', detail, params: DRIVE });
export const rideLink = (): Attachment => ({ type: 'link', app: 'cabby', title: 'Book a Cabby', detail: 'Get a ride across campus', params: RIDE });

export interface Hello { text: string[]; yes: string; ask: string; answer: string[]; later: string; bye: string; link: Attachment }

export function cabbyHello(p: DriverProfile, s: DriveState, canRide: boolean): Hello {
  const car = s.car?.name;
  const ask = 'wait how does this work', answer = [
    'Go online and nearby riders send you requests. Pick them up, drop them off, get paid.',
    'Smooth driving earns tips. The potholes on Green Street are your problem now.',
    ...(canRide ? ['You can book a ride for yourself in the app too.'] : []),
  ];
  const later = 'maybe after class', bye = 'No rush. Text us whenever you want to drive.';
  if (p.legacy > 0) return {
    text: [`Welcome to Cabby! We carried over your ${rides(p.legacy)} from the old taxi shifts.`, 'Same passengers, but now you drive your own car. Nobody in Champaign had a yellow cab anyway.'],
    yes: 'about time. put me online', ask, answer, later, bye, link: cabbyLink(`${rides(p.legacy)} carried over`),
  };
  return {
    text: ['Hey, welcome to Cabby 👋', 'Got a car and a free hour? Riders all over campus need lifts, and they pay.'],
    yes: 'i could use the cash. let’s drive', ask, answer, later, bye, link: cabbyLink(car ? `${car} · ready to drive` : undefined),
  };
}

export const goOnlineLine = (n: number) => nth(['i’m free, put me online', 'need gas money. let’s drive', 'got time before class, send me some rides', 'alright who needs a ride'], n);
export const goOfflineLine = (n: number) => nth(['that’s enough driving for now', 'taking a break, sign me off'], n);
export const earningsAsk = 'how am i doing so far?';
export const rideAsk = 'actually i need a ride myself';
export const rideAnswer = 'Say less. Pick where you’re headed.';

export function onlineBlock(s: DriveState): string {
  if (s.online) return 'You’re already online';
  if (s.refusal) return s.refusal;
  if (!s.car) return 'You need a car to drive';
  if (s.car.blocked) return s.car.blocked;
  return '';
}
export const onlineHint = (s: DriveState, f: Fmt) => (s.car && s.car.callFee > 0 ? `Go online · ${f.money(s.car.callFee)} to get your car` : 'Go online');

export function onlineAnswer(s: DriveState): string {
  return s.phase === 'toCar' ? `You’re online. Hop in your car and we’ll start sending rides.` : 'You’re online. Looking for riders nearby.';
}
export const onlineFailed = (why: string) => `Couldn’t put you online${why ? `: ${why.replace(/[.!]$/, '')}` : ' right now'}. Try again in a bit.`;
export function offlineAnswer(s: DriveState, f: Fmt): string {
  if (s.ride) return 'Got it. We’ll sign you off after this ride.';
  return s.session.rides > 0 ? `Signed off. ${f.money(s.session.total)} from ${rides(s.session.rides)}. Nice work.` : 'Signed off. See you next time.';
}

export function earningsAnswer(p: DriverProfile, f: Fmt): string[] {
  const l = p.lifetime;
  if (l.rides <= 0) return ['No rides yet. Your five-star era starts whenever you’re ready.'];
  const out = [`${[rides(l.rides), l.total > 0 && `${f.money(l.total)} earned`, `★ ${stars(p.rating)} rating`].filter(Boolean).join(', ')}${p.status ? ` (${p.status})` : ''}.`];
  if (l.tips > 0) out.push(`${f.money(l.tips)} of that is tips${p.streak >= 3 ? `, and you’re on a ${p.streak}-ride streak` : ''}.`);
  else if (p.streak >= 3) out.push(`You’re on a ${p.streak}-ride streak.`);
  return out;
}


export const gigsLink = (): Attachment => ({ type: 'link', app: 'gigs', title: 'Find work on Gigs', detail: 'Quick jobs around campus', glyph: 'briefcase', color: ORANGE });
export const gigLink = (g: Gig, f: Fmt): Attachment => ({
  type: 'link', app: 'gigs', title: g.title, detail: [gigPay(g, f), gigLength(g), gigWhere(g, f)].filter(Boolean).join(' · '), params: { gig: g.id }, glyph: 'briefcase', color: ORANGE,
});

export const gigsHello = (): Hello => ({
  text: ['Hi from Gigs! Rent due? Dining dollars gone by October?', 'We’ve got quick paid jobs all over campus. Take one whenever you’ve got a few minutes.'],
  yes: 'my bank account says yes. what’s good rn',
  ask: 'is this like a real job',
  answer: ['No interviews, no schedule, no group project. Pick a gig, do it, get paid.', 'We’ll text you a good one now and then. Not often, promise.'],
  later: 'i’ll look later, buried in homework',
  bye: 'Respect. The homework will still be there. So will we.',
  link: gigsLink(),
});

const ACCEPT: Record<GigCategory, string[]> = {
  delivery: ['i’m in. fastest delivery on campus', 'say less, i’m on my way'],
  moving: ['fine, this counts as my workout', 'on it. i skipped the gym anyway'],
  errand: ['easy money, i’m on it', 'sure, beats studying'],
  driving: ['ooh i’ll drive', 'keys in hand. let’s go'],
  service: ['put me on the schedule', 'i can cover that one'],
  other: ['yeah i’ll take it', 'i’m down, let’s do it'],
};
const LATER = ['can’t rn, i have a midterm', 'maybe later, i’m supposed to be in lecture', 'not right now, my roommate needs me', 'i’ll pass for now', 'rain check? i’m running on 3 hours of sleep'];
const LATER_BACK = ['No worries. Good luck out there.', 'All good. We’ll find you another one sometime.', 'Totally fine. Go be a student.'];
const LEADS = ['Got a few minutes?', 'This one looks like your kind of thing.', 'Spotted this one for you.', 'Today’s pick just came in.', 'Quick one between classes?'];

export const gigAsk = (n: number) => nth(['got anything good for me?', 'what’s paying rn', 'need some cash, any ideas?'], n);
export const gigAccept = (g: Gig, n: number) => nth(ACCEPT[g.category] ?? ACCEPT.other, n);
export const gigLater = (n: number) => nth(LATER, n);
export const gigLaterBack = (n: number) => nth(LATER_BACK, n);
export const gigHint = (g: Gig, f: Fmt) => [g.startsHere ? 'Start' : 'Take gig', gigPay(g, f)].filter(Boolean).join(' · ');
export const noGigs = 'Nothing open for you right now. Check back in a little while.';
export const gigFailed = (why?: string) => `Ah, that one fell through${why ? `: ${why.replace(/[.!]$/, '')}` : ''}. Ask us for another anytime.`;
const place = (g: Gig) => (!g.startsHere && g.where && !/^around campus$/i.test(g.where) ? g.where : '');
export const gigTaken = (g: Gig) => (g.startsHere ? 'You’re all set. Have fun out there.' : place(g) ? `You’re booked. Head over to ${place(g)} to start.` : 'You’re booked. Follow the route to the start.');

const client = (c: string) => (/^(campus )?(fire department|move-in crew|parade committee|library circulation( desk)?|police|courier desk|motor pool|job board|security)$/i.test(c) ? `the ${c.toLowerCase()}` : /^A /.test(c) ? `a${c.slice(1)}` : c);

function gist(g: Gig) {
  const s = /^(.{12,110}?[.!?])(?:\s|$)/.exec((g.blurb ?? '').trim())?.[1] ?? '';
  return /^up next/i.test(s) ? '' : s;
}

export function gigPitch(g: Gig, n: number, asked: boolean, f: Fmt): string[] {
  const lead = asked ? nth(['We do, actually.', 'Funny you should ask.', 'Here’s our top pick.'], n) : nth(LEADS, n);
  const who = g.client ? client(g.client) : '', at = place(g) && place(g) !== g.client ? ` near ${place(g)}` : '';
  const pay = g.pay > 0 ? `${g.estimate ? 'about ' : ''}${f.money(g.pay)}` : '';
  const verb = /[^s]s$|police$/i.test(who) ? 'are' : 'is';
  const what = who ? `${who[0].toUpperCase()}${who.slice(1)} ${verb} ${pay ? `paying ${pay} for a job${at}` : `looking for help${at}`}.` : `This one${at} ${pay ? `pays ${pay}` : 'is open now'}.`;
  return [lead, [what, gist(g)].filter(Boolean).join(' ')];
}
