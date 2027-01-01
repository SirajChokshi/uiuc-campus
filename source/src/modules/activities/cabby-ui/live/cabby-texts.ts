import type { PhoneService, Reply } from '../../../hud/phone-os/api.ts';
import type { CabbyService } from '../../cabby-core/api.ts';
import { friendly, kept } from '../../peaceful-cabby/index.ts';
import * as C from './chat.ts';
import { LIVE_GREEN } from './copy.ts';
import { chatty, free, hush, Settle, sharedOf, mayText } from './desk.ts';
import { CABBY_SETTLE } from './pace.ts';

const HELLO = 'cabby.hello';

export function cabbyTexts(phone: PhoneService, cabby: CabbyService) {
  const M = phone.messages, d = cabby.drive, f = phone.fmt, sh = sharedOf(phone), t = new Settle();
  let greeted = M.seen(C.CABBY_HELLO) || !chatty(phone), n = Math.floor(phone.played / 60), asked = -Infinity, linked = -Infinity;
  const say = (text: string | string[], quiet = false) => { M.send({ from: C.CABBY, text: Array.isArray(text) ? kept(text) : friendly(text), quiet }); };

  const goOnline = (text: string): Reply => ({
    id: 'online', intent: 'accept', text, hint: C.onlineHint(d.state(), f), leave: true, blocked: () => C.onlineBlock(d.state()),
    run() {
      n++;
      if (d.goOnline()) say(C.onlineAnswer(d.state()), true);
      else say(C.onlineFailed(d.state().refusal));
    },
  });

  const helloReplies = (h: C.Hello, ask: boolean): Reply[] => [
    goOnline(h.yes),
    ...(ask ? [{ id: 'ask', intent: 'ask' as const, text: h.ask, keep: true, run: () => say(h.answer) }] : []),
    { id: 'later', intent: 'later', text: h.later, run: () => say(h.bye) },
  ];
  const hello = () => C.cabbyHello(d.profile(), d.state(), !!cabby.booking);

  M.contact({
    id: C.CABBY, name: 'Cabby', service: true, about: 'Rideshare around campus', glyph: 'car', color: LIVE_GREEN,
    openers() {
      const s = d.state(), out: Reply[] = [];
      if (!s.online) out.push(goOnline(C.goOnlineLine(n)));
      else if (!s.stopping) out.push({ id: 'offline', intent: 'decline', text: C.goOfflineLine(n), hint: s.ride ? 'Go offline after this ride' : 'Go offline', run() { n++; d.goOffline(); say(C.offlineAnswer(d.state(), f)); } });

      const b = cabby.booking;
      if (phone.played - asked > 120 && d.profile().lifetime.rides > 0) out.push({ id: 'stats', intent: 'ask', text: C.earningsAsk, run() { asked = phone.played; say(C.earningsAnswer(d.profile(), f)); } });
      else if (b && !s.online && b.state().phase === 'idle' && phone.played - linked > 120)
        out.push({ id: 'ride', intent: 'ask', text: C.rideAsk, run: () => { linked = phone.played; M.send({ from: C.CABBY, text: C.rideAnswer, attach: C.rideLink() }); } });
      return out;
    },
  });

  const last = M.thread(C.CABBY)?.messages.at(-1);
  if (last && !last.mine && M.seen(C.CABBY_HELLO) && phone.load<number>(HELLO, 0) === 1) M.ask(C.CABBY, helloReplies(hello(), false), { prompt: HELLO });
  const off = phone.ctx?.events?.on('phone:reply', (e) => { if (e.prompt === HELLO && e.intent !== 'ask') phone.store(HELLO, null); });

  return {
    online() {
      if (M.pending(HELLO)) M.withdraw(HELLO);
      if (phone.load(HELLO, 0)) phone.store(HELLO, null);
      if (!greeted) {
        greeted = true;
        M.send({ from: C.CABBY, once: C.CABBY_HELLO, text: 'Welcome to Cabby! Text here anytime to go online or check your earnings.', attach: C.cabbyLink(), quiet: true, now: true });
        M.markRead(C.CABBY);
      }
    },
    step(dt: number) {
      if (greeted) return;
      t.step(dt, free(phone, sh));
      if (t.sat < CABBY_SETTLE || !mayText(phone, sh, t.calm)) return;
      const s = d.state();
      if (!s.car && !s.cars.length) { t.sat = CABBY_SETTLE - 60; return; }
      greeted = true;
      sh.lull.spoke(phone.played); hush(phone, 120);
      const h = hello();
      phone.store(HELLO, 1);
      M.send({ from: C.CABBY, once: C.CABBY_HELLO, text: h.text, attach: h.link, prompt: HELLO, replies: helloReplies(h, true) });
    },
    stop() { off?.(); },
  };
}
