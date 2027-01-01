import { peacefulService } from '../../peaceful-gigs/service.ts';
import type { PhoneService, Reply } from '../../../hud/phone-os/api.ts';
import type { Gig, GigEvent, GigsService } from '../../cabby-core/api.ts';
import type { Background } from '../types.ts';
import * as C from './chat.ts';
import { calmGigs } from '../../../hud/peaceful-texts/judge.ts';
import { gigNotice, IDS, pitchGig, topGig } from './copy.ts';
import { chatty, drop, free, hush, outcome, Settle, sharedOf, mayText, wanted } from './desk.ts';
import { GIGS_SETTLE, OFFER_FOR, pitchDue, pitched, readMemory } from './pace.ts';

const HELLO = 'gigs.hello', PITCH = 'gigs.pitch', MEMORY = 'gigs.texts';

export function gigsLive(phone: PhoneService, gigs: GigsService): Background {
  gigs = peacefulService(gigs);
  const M = phone.messages, f = phone.fmt, sh = sharedOf(phone), t = new Settle(), talk = chatty(phone);
  let greeted = M.seen(C.GIGS_HELLO) || !talk, m = readMemory(phone.load(MEMORY, null));
  let wait = 1, retry = 0, open: string | null = null, turn = m.n + Math.floor(phone.played / 60);
  const keep = (next: typeof m) => { m = next; phone.store(MEMORY, m); };
  const say = (text: string | string[], quiet = false) => { M.send({ from: C.GIGS, text, quiet }); };
  const passed = () => { open = null; keep({ ...m, passed: m.passed + 1 }); };

  const block = (id: string) => {
    const g = gigs.get(id);
    if (!g) return 'This gig is gone';
    if (g.blocked) return g.blocked;
    return gigs.active() || phone.ctx?.services?.activities?.active ? 'Finish the current activity first' : '';
  };

  const pitch = (asked: boolean): boolean => {
    const g: Gig | null = pitchGig(calmGigs(gigs.list({ sort: 'best' })), m.recent);
    if (!g) { if (asked) say(C.noGigs); return false; }
    const n = turn++;
    keep(pitched(m, g.id, phone.played));
    sh.lull.spoke(phone.played);
    if (!asked) hush(phone, OFFER_FOR);
    open = g.id;
    M.send({
      from: C.GIGS, text: C.gigPitch(g, n, asked, f), attach: C.gigLink(g, f), prompt: PITCH, expires: OFFER_FOR,
      onExpire: () => { if (asked) open = null; else passed(); },
      replies: [
        { id: 'accept', intent: 'accept', text: C.gigAccept(g, n), hint: C.gigHint(g, f), leave: true, blocked: () => block(g.id),
          run() {
            open = null;
            if (gigs.accept(g.id)) { keep({ ...m, passed: 0, at: phone.played }); say(C.gigTaken(g), true); }
            else say(C.gigFailed(gigs.get(g.id)?.blocked));
          } },
        { id: 'later', intent: 'later', text: C.gigLater(n), run() { if (asked) open = null; else passed(); say(C.gigLaterBack(n)); } },
      ],
    });
    return true;
  };

  const h = C.gigsHello();
  const helloReplies = (ask: boolean): Reply[] => [
    { id: 'show', intent: 'accept', text: h.yes, hint: 'See a featured gig', run: () => { pitch(true); } },
    ...(ask ? [{ id: 'ask', intent: 'ask' as const, text: h.ask, keep: true, run: () => say(h.answer) }] : []),
    { id: 'later', intent: 'later', text: h.later, run: () => say(h.bye) },
  ];

  M.contact({
    id: C.GIGS, name: 'Gigs', service: true, about: 'Quick paid work around campus', glyph: 'briefcase', color: '#ff6a2b',
    openers: () => (gigs.active() ? [] : [{ id: 'find', intent: 'accept', text: C.gigAsk(turn), hint: 'See a featured gig', run: () => { pitch(true); } }]),
  });
  const last = M.thread(C.GIGS)?.messages.at(-1);
  if (last && !last.mine && M.seen(C.GIGS_HELLO) && phone.load<number>(HELLO, 0) === 1) M.ask(C.GIGS, helloReplies(false), { prompt: HELLO });
  const unheard = phone.ctx?.events?.on('phone:reply', (e) => { if (e.prompt === HELLO && e.intent !== 'ask') phone.store(HELLO, null); });
  sh.gigs = !!gigs.active();

  const busy = () => {
    sh.gigs = true;
    if (M.pending(HELLO)) M.withdraw(HELLO);
    if (phone.load(HELLO, 0)) phone.store(HELLO, null);
    if (!greeted) {
      greeted = true;
      M.send({ from: C.GIGS, once: C.GIGS_HELLO, text: 'Welcome to Gigs! Text here whenever you want a good one.', attach: C.gigsLink(), quiet: true, now: true });
      M.markRead(C.GIGS);
    }
  };
  const off = gigs.subscribe((e: GigEvent) => {
    switch (e.type) {
      case 'started':
        busy();
        if (open) { open = null; M.withdraw(PITCH); }
        keep({ ...m, passed: 0, at: phone.played });
        break;
      case 'ended':
        sh.gigs = false;
        keep({ ...m, passed: 0, at: phone.played });
        outcome(phone, gigNotice(e.gig, e.record, f));
        break;
      case 'changed': sh.gigs = !!gigs.active(); break;
      default: { const never: never = e; void never; }
    }
  });

  const step = (dt: number) => {
    if (!talk) return;
    if (sh.gigs && !gigs.active()) sh.gigs = false;
    t.step(dt, free(phone, sh));
    if (t.sat < GIGS_SETTLE || (retry -= dt) > 0 || !mayText(phone, sh, t.calm)) return;
    if (!greeted) {
      if (!topGig(calmGigs(gigs.list()))) { retry = 60; return; }
      greeted = true;
      sh.lull.spoke(phone.played); hush(phone, 120);
      keep({ ...m, at: phone.played });
      phone.store(HELLO, 1);
      M.send({ from: C.GIGS, once: C.GIGS_HELLO, text: h.text, attach: h.link, prompt: HELLO, replies: helloReplies(true) });
      return;
    }
    if (!pitchDue(m, phone.played, t.sat) || !wanted(phone)) return;
    const th = M.thread(C.GIGS);
    if ((th && (th.prompt || th.typing || (th.unread > 0 && m.n > 0))) || !pitch(false)) retry = 60;
  };

  return {
    tick(dt) {
      if ((wait -= dt) > 0) return;
      const gone = 1 - wait;
      wait = 1;
      step(gone);
    },
    stop() { off(); unheard?.(); drop(phone, IDS.gig); sh.gigs = false; },
  };
}
