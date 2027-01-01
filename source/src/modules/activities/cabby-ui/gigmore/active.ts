import type { AppHost, Kit, PhoneApp } from '../../../hud/phone-os/api.ts';
import type { ActiveGig } from '../../cabby-core/api.ts';
import type { GigsApp } from '../types.ts';
import { liveOf, offerOf, wasRefused, type Live } from './model.ts';
import { catIcon, payOf, start, whereOf } from './view.ts';


interface Watch { el: HTMLElement; paint(): void; seen: boolean; age: number }
interface Clock { list: Watch[]; wait: number; ticked: boolean; timer?: ReturnType<typeof setInterval> }
const clocks = new WeakMap<AppHost, Clock>();
const hooked = new WeakSet<PhoneApp>();
const running = new Set<Clock>();

function advance(c: Clock, dt: number) {
  if (!c.list.length || (c.wait -= dt) > 0) return;
  c.wait = 0.25;
  c.list = c.list.filter((w) => {
    w.age += 0.25;
    if (w.el.isConnected) w.seen = true;
    else if (w.seen || w.age > 2) return false;
    if (w.seen && !w.el.closest('[hidden]')) w.paint();
    return true;
  });
  if (!c.list.length) stop(c);
}
function stop(c: Clock) { c.list = []; clearInterval(c.timer); c.timer = undefined; running.delete(c); }

function watch(app: AppHost, el: HTMLElement, paint: () => void) {
  let c = clocks.get(app);
  if (!c) {
    const made: Clock = (c = { list: [], wait: 0, ticked: false });
    clocks.set(app, made);
    app.onEnd(() => stop(made));
    const def = app.phone.app(app.id);
    if (def && !hooked.has(def)) {
      hooked.add(def);
      const own = def.tick?.bind(def);
      def.tick = (dt, phone) => { own?.(dt, phone); for (const k of running) { k.ticked = true; advance(k, dt); } };
    }
  }
  const k = c;
  k.list = k.list.filter((w) => w.el.isConnected || !w.seen);
  k.list.push({ el, paint, seen: false, age: 0 });
  running.add(k);
  k.timer ??= setInterval(() => {
    if (k.ticked) { clearInterval(k.timer); k.timer = undefined; return; }
    if (app.phone.isOpen) advance(k, 0.5);
  }, 500);
}


const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const placeOf = (g: GigsApp, a: ActiveGig) => whereOf(g.app, a.gig);

export function askQuit({ app, gigs }: GigsApp, a: ActiveGig) {
  app.confirm({
    title: 'Quit this gig?',
    text: a.enRoute ? `You’ll stop heading to “${a.gig.title}”. You can pick it up again later.` : `You’ll lose your progress on “${a.gig.title}” and won’t be paid for it.`,
    action: 'Quit gig', cancel: 'Keep going', destructive: true,
    run() {
      if (gigs.active()?.gig.id !== a.gig.id) return;
      gigs.quit();
      app.top?.refresh();
      app.toast('Gig ended', 'close');
    },
  });
}

export function liveParts(g: GigsApp, a: ActiveGig) {
  const ui: Kit = g.app.ui, f = g.app.phone.fmt, where = placeOf(g, a);
  const status = ui.el('span', ''), goal = ui.div('gm-ui-goal'), prog = ui.el('span', 'gm-ui-prog');
  const time = ui.el('span', 'gm-ui-clock-v'), cap = ui.el('span', 'gm-ui-clock-l');
  const clock = ui.div('gm-ui-clock', time, cap);
  const paint = (l: Live) => {
    put(status, l.status); put(goal, l.goal); put(prog, l.progress);
    prog.hidden = !l.progress;
    put(time, f.timer(l.clock)); put(cap, l.countdown ? 'left' : 'elapsed');
    clock.classList.toggle('gm-ui-urgent', l.urgent);
  };
  paint(liveOf(a, where));
  const follow = (root: HTMLElement) => watch(g.app, root, () => {
    const now = g.gigs.active();
    if (now?.gig.id === a.gig.id) paint(liveOf(now, where));
  });
  return { status, goal, prog, clock, follow };
}

export function activeView(g: GigsApp, open: (id: string) => void): HTMLElement | null {
  const a = g.gigs.active();
  if (!a) return null;
  const { app } = g, ui = app.ui, l = liveParts(g, a);
  const head = ui.tap(ui.div('gm-ui-active-head',
    catIcon(ui, a.gig.category, 38, a.gig),
    ui.div('gm-ui-main', ui.div('gm-ui-live', ui.el('i', 'gm-ui-pulse'), l.status, l.prog, ui.el('span', 'gm-ui-live-pay', `· ${payOf(app, a.gig)}`)), ui.div('gm-ui-active-title', a.gig.title)),
    l.clock), () => open(a.gig.id), { key: 'gm-ui-active', label: `${a.gig.title}, view gig` });
  const card = ui.div('gm-ui-active', head,
    ui.div('gm-ui-active-goal', ui.glyph(a.enRoute ? 'nav-fill' : 'flag'), l.goal),
    ui.div('gm-ui-active-acts',
      ui.button({ key: 'gm-ui-resume', label: 'Resume', size: 'small', glyph: 'play', run: () => app.leave() }),
      offerOf(a.gig, a, app.phone.travelBlock(), wasRefused(g.gigs, a.gig.id)).travel
        ? ui.button({ key: 'gm-ui-jump', label: 'Travel there', size: 'small', kind: 'tinted', glyph: 'bolt-fill', run: () => { if (!app.phone.travelBlock()) start(g, a.gig.id, true); else app.top?.refresh(); } }) : null,
      ui.button({ key: 'gm-ui-quit', label: 'Quit', size: 'small', kind: 'destructive', run: () => askQuit(g, a) })));
  l.follow(card);
  return card;
}
