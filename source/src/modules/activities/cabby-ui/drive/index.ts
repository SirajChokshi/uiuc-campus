import type { Child, Page } from '../../../hud/phone-os/api.ts';
import type { CabbyEvent, DriverProfile, DriveState } from '../../cabby-core/api.ts';
import { carsSheet, receiptPage } from '../earn/index.ts';
import { liveStage } from '../livestage.ts';
import type { CabbyApp, Tab } from '../types.ts';
import { driveMap } from './map.ts';
import { onTrip, plural, scene, shown, signature } from './model.ts';
import { parts, put } from './parts.ts';
import * as S from './screens.ts';

const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

export function driveTab(c: CabbyApp): Tab {
  const { app, cabby } = c, d = cabby.drive, ui = app.ui, phone = app.phone, f = phone.fmt, k = parts(ui);
  const live = liveStage(ui), map = driveMap(app, d, live);
  const still = !!app.ctx.config?.capture || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

  let page: Page | undefined, screen: S.Screen = { body: [] }, root: HTMLElement | undefined, shell: HTMLElement | undefined, body: HTMLElement | undefined;
  let lifted = -1;
  let at = '', sig = '', wait = 0, scrolled = 0, prof: DriverProfile | undefined, ended = false, pending = false, earned = NaN, hinted = '';

  const now = () => d.state();
  const refresh = () => { if (page && !ended && page.visible && page.tab === 'drive') page.refresh(); };
  const soon = () => { if (pending) return; pending = true; queueMicrotask(() => { pending = false; if (!ended && signature(now()) !== sig) refresh(); }); };

  const sum = k.div('cbd-pill-sum');
  const pill = ui.tap(k.div('cbd-pill', k.div('cbd-pill-dot'), sum), () => go('earnings'), { key: 'cbd-pill', label: 'Earnings' });
  const side = k.div('cbd-side');
  const top = k.div('cbd-top', k.div('cbd-side'), pill, side);
  const go = (tab: string) => {
    if (!page) return;
    page.tab = tab;
    if (page.el.dataset.tab && page.el.dataset.tab !== tab) page.tab = 'drive';
  };
  const paintSum = (s: DriveState) => {
    if (s.session.total === earned) return;
    const up = s.session.total > earned;
    earned = s.session.total;
    put(sum, f.money(earned));
    if (up) move(pill, [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], 500);
  };

  const move = (el: Element | null | undefined, frames: Keyframe[], ms = 380, delay = 0) => {
    if (!still && el?.animate) el.animate(frames, { duration: ms, delay, easing: EASE, fill: 'backwards' });
  };

  const fail = (text: string) => { phone.sound('error'); app.toast(text, 'warning'); };
  const act: S.Actions = {
    go() {
      const s = now();
      if (s.refusal) return fail(s.refusal);
      if (!d.goOnline()) return fail(now().refusal || 'Couldn’t go online. Try again.');
      phone.sound('success'); phone.haptic(0.4);
      refresh();
    },
    offline() { d.goOffline(); if (now().receipt && !now().online) d.dismissReceipt(); refresh(); },
    cars() { app.sheet(carsSheet(c)); },
    dealer() { if (d.findDealer()) { phone.sound('success'); if (phone.isOpen && phone.current === app.id) app.leave(); } else fail('No route to a dealer right now'); },
    away() { app.leave(); },
    callCar() { if (d.callCar()) { app.toast('Your car is close by', 'car'); map.reset(); refresh(); } else fail('Couldn’t bring your car here'); },
    accept(o) {
      if (now().offer?.id !== o.id) return refresh();
      phone.haptic(0.5);
      app.leave(() => { d.accept(o.id); });
    },
    decline(o) { d.decline(o.id); refresh(); },
    cancel(r) {
      const id = r.offer.id, aboard = now().phase === 'riding';
      app.confirm({ title: `Cancel ${r.offer.rider.name}’s ride?`, text: aboard ? 'Your rider gets out here and you won’t be paid.' : 'You won’t be paid for this ride.',
        action: 'Cancel ride', cancel: 'Keep driving', destructive: true,
        run() { const s = now(); if (s.ride?.offer.id === id && s.phase !== 'dropoff') { d.cancelRide(); refresh(); } } });
    },
    stopNew() { d.goOffline(); if (now().stopping) app.toast('Going offline after this ride', 'pause'); refresh(); },
    resume() {
      if (now().stopping && d.goOnline() && !now().stopping) app.toast('Taking new requests again', 'play');
      refresh();
    },
    next() { d.dismissReceipt(); refresh(); },
    details(r) { app.push(receiptPage(c, r)); },
    head(h) { phone.route(h.at, h.name); app.toast(`Route set to ${h.name}`, 'nav-fill'); },
    account() { go('account'); },
  };
  const env: S.Env = { ui, k, phone, act, profile: () => (prof ??= d.profile()) };

  const heard = (e: CabbyEvent) => {
    if (page?.visible && page.tab === 'drive') {
      if (e.type === 'expired') app.toast('Request expired', 'timer');
      else if (e.type === 'cancelled') app.toast(e.why || 'Ride cancelled', 'close');
      else if (e.type === 'offline') {
        if (e.why) app.toast(e.why, 'power');
        else if (e.session.rides > 0 && !now().receipt) app.toast(`${f.money(e.session.total)} from ${plural(e.session.rides, 'ride')}`, 'cash');
      } else if (e.type === 'offer') phone.haptic(0.6);
    }
    soon();
  };
  const off = d.subscribe(heard);
  app.onEnd(() => { ended = true; off(); map.dispose(); });

  function make(s: DriveState): S.Screen {
    const p = shown(s);
    switch (p) {
      case 'offline': return S.offline(env, s);
      case 'toCar': return S.toCar(env, s);
      case 'searching': return S.searching(env, s);
      case 'offer': return S.offer(env, s.offer!);
      case 'toPickup': case 'boarding': case 'riding': case 'dropoff': return S.trip(env, s, p, s.ride!);
      case 'receipt': return S.receipt(env, s);
      default: { const never: never = p; return never; }
    }
  }

  const fill = (cls: string, kids: Child[] | undefined) => { const e = k.div(cls, ...(kids ?? [])); return e.childNodes.length ? e : null; };

  const frameMap = (force = false) => {
    if (!root?.isConnected) return;
    const h = root.clientHeight;
    if (lifted < 0) {
      const tabs = page?.el.querySelector<HTMLElement>(':scope > .ph-tabbar');
      lifted = tabs && getComputedStyle(tabs).position === 'absolute' ? tabs.offsetHeight : 0;
      root.style.setProperty('--cbd-under', `${lifted}px`);
    }
    const cover = shell ? Math.max(0, h - shell.offsetTop) : 0, bar = top.parentElement;
    const dock = screen.dock ? screen.dock.offsetHeight + 14 : 0, holder = screen.dock?.parentElement;
    if (holder) holder.style.bottom = `${cover + 14}px`;
    map.fit(bar ? bar.offsetTop + bar.offsetHeight : 50, Math.max(0, Math.min(h - 200, cover + 8 + dock)), force);
  };

  const paintHints = () => {
    if (!page || ended || page.tab !== 'drive' || !screen.hints) return;
    const f = page.focused, off = !!f && f.isConnected && f !== screen.main;
    const list = off ? [{ ...screen.hints[0], label: 'Select' }, ...screen.hints.slice(1)] : screen.hints;
    const k2 = JSON.stringify(list);
    if (k2 !== hinted) { hinted = k2; page.setHints(list); }
  };

  return {
    id: 'drive', label: 'Drive', glyph: 'steering', map: true,
    badge: () => (now().offer ? 1 : 0),
    live: () => signature(now()),
    build(pg) {
      page = pg; prof = undefined;
      const s = now(), p = shown(s), next = scene(s), fresh = next !== at, first = !at, was = at.split(':')[0];
      at = next; sig = signature(s);
      const held = pg.focused && root?.contains(pg.focused) ? pg.focused : null, heldKey = held?.getAttribute('data-key');
      if (fresh) scrolled = 0;
      screen = make(s);
      paintSum(s);
      pill.classList.toggle('cbd-pill-on', s.online);
      const streak = p === 'searching' || p === 'offline' || p === 'receipt' ? env.profile().streak : 0;
      side.replaceChildren(...(streak >= 2 ? [k.div('cbd-streak', ui.glyph('flame'), String(streak))] : []));

      body = k.div('cbd-body', ...screen.body);
      body.setAttribute('data-scroll', '');
      const b = body;
      b.addEventListener('scroll', () => { if (b === body && b.isConnected) scrolled = b.scrollTop; }, { passive: true });
      const sheet = k.div(`cbd-sheet cbd-${onTrip(p) ? 'trip' : p}`, b, fill('cbd-foot', screen.foot));
      map.show(s);
      root = live.build({ top, sheet, cls: 'cbd-stage' });
      shell = sheet.closest<HTMLElement>('.cb-stage-sheet') ?? undefined;
      lifted = -1;
      pg.setChrome(undefined);
      if (screen.dock) root.append(k.div('cbd-dock', screen.dock));

      hinted = '';
      paintHints();

      const el = root, main = screen.main;
      queueMicrotask(() => {
        if (root !== el || !el.isConnected) return;
        frameMap();
        if (scrolled) b.scrollTop = scrolled;
        const lost = !!held && !held.isConnected && !(heldKey && el.querySelector(`[data-key="${CSS.escape(heldKey)}"]`));
        if ((fresh || lost) && main && pg.visible) pg.focus(main);
        paintHints();
        if (fresh && !first) {
          const same = onTrip(p) && onTrip(was as typeof p);
          if (same) move(b, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 300);
          else move(shell, [{ transform: p === 'offer' ? 'translateY(100%)' : 'translateY(48px)', opacity: p === 'offer' ? 1 : 0.4 }, { transform: 'none', opacity: 1 }], p === 'offer' ? 460 : 340);
          if (screen.dock) move(screen.dock, [{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], 420, 80);
          if (p === 'receipt') b.querySelectorAll('.cbd-stars-l .cbd-on').forEach((g, i) => move(g, [{ transform: 'scale(0)', opacity: 0 }, { transform: 'scale(1.3)', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1 }], 380, 200 + i * 80));
        }
      });
      requestAnimationFrame(() => { if (root === el) frameMap(true); });
      return root;
    },
    frame(dt) {
      screen.tick?.(dt);
      map.frame(dt);
      if ((wait -= dt) > 0) return;
      wait = 0.2;
      const s = now();
      if (signature(s) !== sig) return refresh();
      paintSum(s);
      screen.paint?.(s);
      map.show(s);
      map.tick(s);
      frameMap();
    },
    control(ctl) {
      if (ctl === 'alt2' && screen.alt2) { phone.sound('back'); screen.alt2(); return true; }
      if (ctl === 'zoomIn' || ctl === 'zoomOut') { map.zoom(ctl === 'zoomIn' ? 1 : -1); return true; }
      if ((ctl === 'up' || ctl === 'down') && body && body.scrollHeight > body.clientHeight + 4 && !body.querySelector('[data-tap]')) {
        const f = page?.focused, end = body.scrollHeight - body.clientHeight;
        if (f && shell?.contains(f)) {
          if (ctl === 'up' && body.scrollTop > 0) { body.scrollTop = Math.max(0, body.scrollTop - 120); return true; }
          if (ctl === 'down' && body.scrollTop < end - 1) { body.scrollTop = Math.min(end, body.scrollTop + 120); return true; }
        }
      }
      if (ctl === 'up' || ctl === 'down' || ctl === 'left' || ctl === 'right') queueMicrotask(paintHints);
    },
    onShow(pg) {
      page = pg;
      pg.setChrome(undefined);
      hinted = '';
      paintHints();
      if (signature(now()) !== sig) pg.refresh();
      frameMap();
    },
  };
}
