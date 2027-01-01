import { bodyGender } from '../activities/phone-offers/people.ts';
import { barkName, speakerGender, spoken } from './phone-messages/dialogue.ts';
import { hasParked } from '../../core/peaceful-saves/index.ts';
import { followControls } from './keys-text/follow.ts';
import { keymap } from '../../core/keymap.ts';
import { startWheel } from './keys-wheel/index.ts';
import { hintTrip, OWN } from '../../core/seamless/tripready-stash.ts';
import { guideTo } from './nsave/guide.ts';
import { showUnits } from './move-guide/units.ts';
import { fitColumn } from './move-guide/column.ts';
import { companionTags } from './companions/tags.ts';
import { shareLayout } from './move-layout/layout.ts';
import { pointToCar } from './move-guide/tocarview.ts';
import { Lessons } from './move-guide/lessons.ts';
import { dropCar, errandNow, leadToCars } from './move-guide/tocar.ts';
import { setCurtain } from '../../core/warmup.ts';
import './api.ts';
import './hud.css';
import './look/look.css';
import './diagnostics.css';
import './indoor/indoor.css';
import './update.css';
import type { XZ } from '../../core/data.ts';
import { BINDINGS } from '../../core/input.ts';
import { update } from '../../core/release.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import { voiceMenus } from './nsound/cues.ts';
import { lend } from '../../core/hillclimb/walkin-folk-reach.ts';
import { blackouts } from './ncol3/blackout.ts';
import type { Marker, TripCover } from './api.ts';
import { loadSettings, SENSITIVITY, Route, type App, type Screen } from './app.ts';
import { arrive } from './arrival.ts';
import { expectArrival } from '../heroes/arrival.ts';
import { abandon, setDown, setOut, type Trip as Ride } from './nsave/ride.ts';
import { Atlas, MAP } from './atlas.ts';
import { holdMaps } from './memcap/maps.ts';
import { toDesk } from './nsave/desk.ts';
import { Billing } from './nhome/billing.ts'; import { calmNotices } from './peaceful-hud/notices.ts';
import { hushInFights } from './move-action/fight.ts'; import { actShown, chaseShown, hideRoughLayers, shownGoal, shownLevel, shownMarks } from './peaceful-hud/block.ts'; import { watchActs } from './peaceful-hud/view.ts';
import { BigMap } from './bigmap.ts';
import { holdLock, inTransit, lockFades, watchLock } from '../../core/seamless/lock.ts';
import { GoalRoute } from './course.ts';
import { clicks, color, device, h } from './dom.ts';
import { setUiScale } from './draw.ts';
import { menuScreen } from './menu.ts';
import { tieName } from './nhome/markname.ts';
import { Unplugged } from './ninput/unplugged.ts';
import { Overlay } from './overlay.ts';
import { MenuKeys } from './ninput/carried.ts';
import { MenuPad, rawPad } from './pad.ts';
import { PauseMenu, type PauseHooks } from './pause.ts';
import { QuickHeal } from './ninput/quickheal.ts';
import { createPhone, tickPhone } from './phone-os/index.ts';
import { startKeys, toggles } from './ninput/rebind.ts';
import { guardDoubleClicks } from './ninput/twice.ts';
import { ScreenKeys } from './keys-world/screens.ts';
import { loadTuning } from './ninput/tuning.ts';
import { Places, type Spot } from './places.ts';
import { restorePrefs } from './nsave/prefs.ts';
import { walkWithPhone } from './ninput/phonewalk.ts';
import { clamp, distance, dist, isXZ, money } from './util.ts';
import { covers } from './travelui/cover.ts';
import { FadeClock } from './seamless/tripflow-pace.ts';
import { UpdateNotice } from './update.ts';
import { Vista } from './vista.ts';
import { ROAM_WORDS, RoamLessons } from '../activities/free-roam/waits/lessons.ts';
import { PadHold } from './move-popin/hold.ts';

let frame: (dt: number) => void = () => {};

function create(ctx: Ctx) {
  const S = ctx.services, input = ctx.input, st = ctx.state, params = ctx.config.params, capture = ctx.config.capture;
  const canSave = !capture && !params.has('fresh');
  const hasSave = canSave && (Object.keys(st.flags ?? {}).length > 0 || hasParked(st) || st.money !== 250 || !!st.waypoint || !!st.position);
  const settings = loadSettings(!capture);
  const padHold = new PadHold(ctx);
  showUnits(() => settings.metric);
  const root = h('div', 'gc');
  if (capture) root.classList.add('gc-still');
  const screens = h('div', 'gc-screens');
  guardDoubleClicks(screens);
  hushInFights(ctx); hideRoughLayers(); watchActs(() => S.activities);
  const fadeEl = h('div', 'gc-fade');
  ctx.ui.prepend(root);

  let stack: Screen[] = [], visible = true, relock = false, pausedByUs = false, openedAt = -1, ticks = 0, travelling = false, resetting = false, closedAt = -99;

  const me = (): XZ => (S.player ? [S.player.position.x, S.player.position.z] : ctx.data.manifest.spawn.at);

  let fadeV = 0, fadeFrom = 0, fadeTo = 0, fadeT = 0, fadeLen = 0, fadeDone: (() => void)[] = [];
  const clock = new FadeClock();
  const paintFade = () => { fadeEl.style.opacity = fadeV.toFixed(3); fadeEl.hidden = fadeV <= 0.001; setCurtain(fadeV); };
  paintFade();
  const endFade = () => { fadeV = fadeTo; paintFade(); const d = fadeDone; fadeDone = []; d.forEach((f) => f()); };
  const plainFade = (to: number, sec = 0.4) => new Promise<void>((res) => {
    fadeDone.push(res);
    fadeFrom = fadeV; fadeTo = clamp(Number(to) || 0, 0, 1); fadeT = 0; fadeLen = Math.max(0, Number(sec) || 0); clock.start();
    if (!fadeLen || Math.abs(fadeTo - fadeFrom) < 0.001) endFade();
  });
  const shut = lockFades(ctx, plainFade);
  let fade = shut;
  const tickFade = (dt: number) => {
    if (!fadeDone.length) return;
    fadeT += dressed?.hurried ? clock.step(dt) : dt;
    if (fadeT >= fadeLen - 1e-6) return endFade();
    const t = fadeT / fadeLen;
    fadeV = fadeFrom + (fadeTo - fadeFrom) * t * t * (3 - 2 * t);
    paintFade();
  };

  const menuPad = new MenuPad();
  const setPaused = (p: boolean) => {
    if (p === pausedByUs) return;
    pausedByUs = p;
    st.paused = p;
    ctx.events.emit('game:pause', { paused: p });
  };
  const sync = () => {
    const top = stack[stack.length - 1];
    for (const s of stack) s.el.hidden = s !== top;
    root.classList.toggle('gc-open', !!top);
    const hidden = !visible || stack.some((s) => s.cover);
    overlay.el.hidden = hidden;
    if (!top) overlay.closeMenus();
    root.classList.toggle('gc-phone-open', !!top && (top === phone || top === menu));
    setPaused(stack.some((s) => s.pause));
    menuPad.reset();
    if (top) { input.blocked = true; input.unlock(); }
    else {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      input.clear(); input.endFrame();
      input.blocked = false;
    }
  };
  const top = () => stack[stack.length - 1] as Screen | undefined;

  const app: App = {
    ctx, settings, me,
    atlas: new Atlas(ctx.data, ctx.config.quality === 'low'),
    places: new Places(ctx),
    nav: new Route(ctx), goal: new GoalRoute(ctx), markers: shownMarks<Marker>(() => S.activities),
    tileBudget: capture ? Infinity : 2,
    fmtDist: (m) => distance(m, settings.metric),
    sound: (name = 'click') => { try { S.audio?.play(name, { volume: 0.5 }); } catch {   } },
    push(s) {
      if (stack.includes(s)) return;
      if (!stack.length && ticks - closedAt > 3) relock = input.locked;
      if (!stack.length) menuPad.carried.open(input.pad);
      const prev = top();
      if (prev) releaseKeys(prev);
      const under = s.pause ? -1 : stack.findIndex((q) => q.pause);
      if (under < 0) stack.push(s); else stack.splice(under, 0, s);
      screens.append(s.el);
      openedAt = ticks;
      if (s === map) app.sound('map_open');
      sync();
      s.onShow?.();
      s.frame?.(0);
    },
    close(s) {
      if (!stack.includes(s)) return;
      stack = stack.filter((q) => q !== s);
      if (s === map && !stack.length) app.sound('map_close');
      if (s === menu) closedAt = ticks;
      s.onClose?.();
      s.el.remove();
      sync();
    },
    closeAll() { [...stack].reverse().forEach((s) => app.close(s)); },
    toast: (t, sec) => overlay.toast(t, sec, stack.length > 0),
    setWaypoint(at, name = '', arrived = false) {
      if (dropCar(ctx) && !at) { app.nav.reset(); syncRoutes(0); return; }
      st.waypoint = at ? [at[0], at[1]] : null;
      if (at && name) st.flags['hud.waypoint'] = JSON.stringify([Math.round(at[0]), Math.round(at[1]), name]); else delete st.flags['hud.waypoint'];
      app.nav.reset();
      syncRoutes(0);
      ctx.events.emit('hud:waypoint', { at: st.waypoint, ...(arrived && { arrived }) });
    },
    travelBlock() {
      if (!S.player) return 'Unavailable';
      if ((S.police?.level ?? 0) > 0) return 'Lose the police first';
      if (S.player.mode === 'ride') return 'Get off the bus first';
      if (S.activities?.holdsTravel) return 'Finish or abandon the timed activity first';
      if (S.player.mode === 'locked' || S.player.dead || travelling || inTransit(ctx)) return 'Not available right now';
      return '';
    },
    travel(s) {
      const why = app.travelBlock();
      if (why) return app.toast(why);
      app.closeAll();
      void travel(s);
    },
    openMap(f) { if (S.activities?.active?.kind === 'intro') lessons.opened(); map.focus(f); app.push(map); hintTrip(ctx, OWN); },
  };

  async function travel(s: Spot) {
    travelling = true;
    const free = holdLock(ctx, 'travel');
    let own = false, cover: TripCover | null = null, ride: Ride | undefined, said = '';
    try {
      own = !(s.home && S.homes);
      ride = setOut(ctx, s.at, own);
      if (own) { cover = dressed?.travel(s, ride.hour) ?? null; expectArrival(() => app.places.arrival(toDesk(s), false)); }
      if (!own) await S.homes.goHome(s.home!.id);
      else {
        await fade(1, 0.35);
        if (S.player.vehicle) { S.vehicles?.exit(); if (S.player.vehicle) S.player.attach(null); }
        if (S.interiors?.inside) await S.interiors.exit();
        await arrive(ctx, app.places, toDesk(s));
      }
      said = setDown(ctx, ride, app.fmtDist);
      if (app.nav.target && dist(app.nav.target, s.at) < 60) app.setWaypoint(null);
      app.nav.reset(); app.goal.reset(); overlay.relocated();
    } catch (e) {
      console.error('[hud] fast travel failed', e); cover?.cancel();
      app.toast('Could not travel there');
    } finally {
      travelling = false; abandon(ride); free();
      if (own) await fade(0, 0.5);
      if (said) app.toast(said, 4);
    }
  }

  let armed = false, goalTint: string | undefined;
  const isObjectiveMark = (p: XZ) => {
    for (const m of app.markers) if (m.kind === 'objective' && isXZ(m.at) && dist(m.at, p) < 2) return true;
    return false;
  };
  const waypointName = (p: XZ) => {
    const plain = st.flags['hud.waypoint'];
    if (typeof plain === 'string' && plain && !plain.startsWith('[')) return plain;
    try { const [x, z, n] = JSON.parse(String(st.flags['hud.waypoint'] ?? '')); return Math.abs(x - p[0]) <= 1 && Math.abs(z - p[1]) <= 1 ? String(n) : ''; } catch { return ''; }
  };
  function syncRoutes(dt: number) {
    const here = me(), goal = S.activities?.objective?.target;
    let wp = isXZ(st.waypoint) ? st.waypoint : null;
    tieName(st.flags, wp);
    const errand = errandNow(ctx, here, wp);
    if (errand) { wp = null; app.nav.name = errand.name; }
    if (wp && S.activities?.objective && ((isXZ(goal) && dist(wp, goal) < 2) || isObjectiveMark(wp))) wp = null;
    if (wp && (!app.nav.target || dist(wp, app.nav.target) >= 1)) { armed = false; app.nav.name = waypointName(wp); }
    app.nav.set(errand ? errand.at : wp);
    app.nav.update(dt, here);
    app.goal.follow(shownGoal(S.activities));
    const tint = S.activities?.active?.color;
    if (tint !== goalTint || !app.goal.color) { goalTint = tint; app.goal.color = color(tint, MAP.objective); }
    app.goal.update(dt, here);
    if (wp && dt > 0) {
      const d = Math.min(dist(wp, here), app.nav.approach ? dist(app.nav.approach, here) : Infinity), reach = S.player?.mode === 'drive' ? 30 : 20;
      if (d > reach + 15) armed = true;
      else if (armed && d < reach) { app.setWaypoint(null, '', true); app.toast('You have arrived'); }
    }
  }

  const overlay = lend(ctx, 'hudoverlay', new Overlay(app));
  const phone = createPhone(app);
  const quick = new QuickHeal(app, overlay.el.querySelector<HTMLElement>('.gc-bars')!);
  const map = new BigMap(app);
  ScreenKeys.watch(app, input);
  if (!capture) holdMaps({ views: app.atlas.views, mini: overlay.map.el, full: map.picture, open: () => stack.includes(map), me });
  walkWithPhone(app, phone);
  root.append(overlay.el, fadeEl, screens, overlay.menuToasts);
  fitColumn(overlay.el);
  const shared = shareLayout(ctx.ui, overlay.el, capture);
  voiceMenus(app, phone, (s) => s instanceof PauseMenu);
  const dressed = covers(app, fadeEl, () => overlay.location);
  if (dressed) fade = dressed.wrap(shut);

  let menu: Screen | undefined;
  const hooks: PauseHooks = {
    location: () => overlay.location, persist: !capture, canSave, hasSave, baseScale: S.env?.timeScale ?? 0,
    baseDensity: { traffic: S.traffic?.density ?? 0, peds: S.pedestrians?.density ?? 0 },
    applySettings() {
      root.style.setProperty('--scale', String(clamp(settings.scale, 0.7, 1.4)));
      overlay.map.invalidate();
      if (settings.sensitivity !== null) input.sensitivity = clamp(settings.sensitivity, ...SENSITIVITY);
      input.invertY = settings.invertY;
      input.vibration = settings.vibration;
      if (S.audio && settings.volume !== null) S.audio.volume = clamp(settings.volume, 0, 1);
    },
    reset() { resetting = true; st.reset(); const u = new URL(location.href); u.searchParams.delete('at'); history.replaceState(history.state, '', u); location.reload(); },
  };
  loadTuning(input, !capture);
  hooks.applySettings();
  startKeys(!capture, () => overlay.deviceChanged());
  const wheel = startWheel({ app, root: overlay.el, free: () => !stack.length && !input.blocked && visible && !st.paused, openMap: () => app.openMap(), openPhone: () => { phone.focus(overlay.dismissFind()); app.push(phone); } });
  let keysSeen = keymap.version;
  const followKeys = followControls(ctx, () => overlay.deviceChanged());
  const fitScreens = () => {
    const k = Math.max(1, Math.round(Math.min(innerHeight / 800, innerWidth / 1280, 2.4) * 100) / 100);
    setUiScale(k);
    screens.style.setProperty('--ui', String(k));
    screens.classList.toggle('gc-scaled', k > 1);
  };
  fitScreens(); restorePrefs(ctx, hooks);
  addEventListener('resize', fitScreens);
  for (const f of ['500 12px "GC Sans"', '600 12px "GC Sans"', '700 12px "GC Sans"']) void document.fonts?.load(f).then(() => overlay.map.invalidate(), () => {});

  const bump = (k: string, d = 1) => { st.flags[`hud.${k}`] = (Number(st.flags[`hud.${k}`]) || 0) + d; };
  let last = me(), autosave = 60;
  const visited = new Set(String(st.flags['hud.visitedIds'] ?? '').split(',').filter(Boolean));
  const save = () => { if (canSave && !resetting && started) try { st.save(); } catch {   } };
  addEventListener('pagehide', save);
  guideTo(app.nav, app.places);
  leadToCars(ctx);

  const openPause = () => {
    save();
    hooks.baseScale ||= S.env?.timeScale ?? 0;
    app.push(new PauseMenu(app, hooks, false));
  };

  calmNotices(overlay, ctx); const billing = new Billing(overlay);
  const autoBanner = (title: string, sub: string, t: string) => billing.outcome(ctx.time, t, [title, sub]);
  const ev = ctx.events;
  ev.on('money:change', ({ delta, reason }) => { overlay.moneyChanged(delta, reason); if (delta > 0) bump('earned', delta); else bump('spent', -delta); });
  ev.on('player:damaged', ({ amount }) => overlay.hurtFlash(amount));
  ev.on('player:teleport', ({ x, z }) => { last = [x, z]; app.nav.reset(); app.goal.reset(); overlay.relocated(); });
  const blackout = blackouts(ctx, overlay.el);
  ev.on('player:died', () => { dropMenus(); autoBanner('Wiped out', blackout.down(), 'bad'); });
  ev.on('police:level', ({ level }) => { if (chaseShown() && level > (Number(st.flags['hud.wanted']) || 0)) st.flags['hud.wanted'] = clamp(Math.round(level), 0, 5); });
  ev.on('police:escaped', () => { if (chaseShown()) billing.outcome(ctx.time, 'good'); });
  ev.on('police:busted', ({ fine }) => { if (!chaseShown()) return; bump('busted'); dropMenus(); autoBanner('Busted', fine > 0 ? `Fined ${money(fine)}` : '', 'bad'); });
  ev.on('activity:start', () => { overlay.map.invalidate(); billing.started(); });
  ev.on('activity:end', ({ activity, success }) => {
    overlay.map.invalidate();
    billing.ended();
    if (success) { bump('completed'); if (!activity || actShown(S.activities, activity)) autoBanner('Activity complete', [activity?.name, activity?.reward > 0 ? money(activity.reward) : ''].filter(Boolean).join(' · '), 'good'); }
  });
  ev.on('activity:discovered', ({ id, found, total }) => { const d = S.activities?.discoveries?.find((q) => q.id === id); if (d) overlay.discovered(d, found, total); });
  ev.on('audio:station', ({ station }) => {
    if (S.player?.mode === 'drive') overlay.tuned(station, S.audio?.stations?.find((q) => q.name === station)?.genre);
  });
  ev.on('transit:board', () => bump('rides'));
  ev.on('interior:enter', ({ building, interior }) => {
    overlay.relocated(); app.nav.reset(); app.goal.reset();
    const id = String(building?.id ?? interior?.id ?? '');
    if (!id || visited.has(id)) return;
    visited.add(id); bump('visited');
    if (visited.size <= 1500) st.flags['hud.visitedIds'] = [...visited].join(',');
  });
  ev.on('interior:exit', () => { map.forgetPlan(); overlay.relocated(); app.nav.reset(); app.goal.reset(); });
  ev.on('ped:say', ({ text, x, y, z, name, kind, ped, gender }) => {
    if (text && dist([x, z], me()) < (name ? 20 : kind === 'chatter' ? 9 : 18)) { const g = gender ?? bodyGender(ped, S.characters) ?? (name ? speakerGender(ctx, name) : null); overlay.speakerGender = g; overlay.say(spoken(ctx, text, g, name), x, y, z, barkName(name, g), ped?.position); overlay.speakerGender = null; }
  });
  ev.on('game:ready', () => { hooks.baseScale ||= S.env?.timeScale ?? 0; last = me(); overlay.relocated(); app.places.addLandmarks(); });
  const lessons = new Lessons(), roam = new RoamLessons(ctx);
  const mouse = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;
  function teach(dt: number) {
    const o = shownGoal(S.activities);
    if (S.activities?.active?.kind !== 'intro' || !o) {
      if (stack.includes(phone)) roam.did('phone');
      if (stack.includes(map)) roam.did('map');
      const l = roam.tick(dt, !vista && !stack.length && S.player.mode === 'foot' && !S.interiors?.inside && !S.homes?.current, device.pad || mouse);
      return overlay.teach(l === 'look', l === 'map', l && l !== 'look' && l !== 'map' ? [l, ROAM_WORDS[l]] : undefined);
    }
    const l = lessons.tick(dt, o, !vista && S.player.mode === 'foot' && !S.interiors?.inside);
    overlay.teach(l.look && (device.pad || mouse), l.map);
  }

  function dropMenus() { if (menu) app.close(menu); app.close(phone); }
  watchLock(ctx, (on) => { if (on && stack.includes(phone)) app.close(phone); });

  const hit = (a: 'map' | 'phone' | 'pause') => { for (const c of BINDINGS[a]) if (input.keyPressed(c)) return true; return false; };
  const is = (a: 'map' | 'phone' | 'pause', code: string) => (BINDINGS[a] as readonly string[]).includes(code);
  const downNow = new Set<string>(), menuKeys = new MenuKeys();
  function releaseKeys(s: Screen) { downNow.forEach((c) => s.keyUp?.(c)); }
  const back = (s: Screen) => (s.back ? s.back() : app.close(s));
  const restoreLock = (code?: string) => {
    if (!stack.length && relock && !capture && code !== 'Escape' && !input.usingPad) { relock = false; input.lock(); }
  };

  addEventListener('keydown', (e) => {
    const s = top();
    if (!s) return;
    input.usingPad = false;
    if (e.metaKey || e.ctrlKey || /^F\d+$/.test(e.code)) { e.stopPropagation(); return; }
    const code = e.code;
    if (!menuKeys.take(code, e.repeat)) { e.preventDefault(); e.stopPropagation(); return; }
    downNow.add(code);
    const r = s.key?.(code, e.repeat, e) ?? false;
    if (r === 'pass') return;
    if (!r && !e.repeat) {
      if (s.toggle && toggles(s.toggle, code)) app.close(s);
      else if (is('pause', code)) back(s);
    }
    e.preventDefault();
    e.stopPropagation();
    restoreLock(code);
  }, true);
  addEventListener('keyup', (e) => { downNow.delete(e.code); menuKeys.lift(e.code); top()?.keyUp?.(e.code); }, true);
  screens.addEventListener('pointerdown', () => { input.usingPad = false; });
  addEventListener('blur', () => { const s = top(); if (s) releaseKeys(s); downNow.clear(); menuKeys.clear(); });
  addEventListener('click', () => restoreLock());
  clicks.after = () => restoreLock();

  document.addEventListener('pointerlockchange', () => {
    if (input.locked) { if (stack.length) { relock = true; input.unlock(); } return; }
    if (!stack.length && !input.blocked && !capture && visible && !st.paused) { openPause(); relock = true; }
  });
  const unplugged = new Unplugged(input);

  ctx.services.hud = {
    toast: (t, sec) => overlay.toast(t, sec),
    banner(title, sub) {
      billing.raise(title, sub);
    },
    subtitle(who, t, sec, gender) {
      const g = gender ?? (who ? speakerGender(ctx, who) : null);
      overlay.speakerGender = g;
      overlay.subtitle(who, t ? spoken(ctx, String(t), g, who) : t, sec);
      overlay.speakerGender = null;
    },
    addMarker(m: Marker) {
      for (const o of app.markers) if (o.id === m.id) app.markers.delete(o);
      app.markers.add(m); overlay.map.invalidate();
      return () => { app.markers.delete(m); overlay.map.invalidate(); };
    },
    menu(title, items, opts) {
      if (menu) app.close(menu);
      menu = menuScreen(app, title, items, opts);
      app.push(menu);
    },
    fade,
    trip: (t) => dressed?.trip(t) ?? null,
    setVisible(v) { visible = !!v; overlay.el.hidden = !visible || stack.some((s) => s.cover); overlay.menuToasts.classList.toggle('gc-off', !visible); },
  };

  let started = capture && !params.has('title'), vista: Vista | null = null;
  if (!started) {
    const s: Screen = new PauseMenu(app, hooks, true);
    ctx.chunks.preamble = () => (started ? null : new Vista(ctx).yaw);
    ev.on('game:ready', () => { if (!started) vista = new Vista(ctx); root.classList.toggle('gc-arriving', !capture && !!vista?.active); });
    ev.on('player:teleport', () => { if (started) vista?.release(true); });
    s.onClose = () => {
      started = true;
      if (vista?.active) { vista.release(capture); if (!capture) { void fade(0.6, 0); void fade(0, 0.5); } }
    };
    app.push(s);
  }

  const news = capture ? null : new UpdateNotice(app, overlay.noticeSpot, canSave);
  const company = companionTags(ctx, overlay.el, () => stack.length > 0 || wheel.open || travelling || !started);
  let wall = performance.now(), foreign = false;
  frame = (dt) => {
    ticks++;
    const now = performance.now(), real = capture ? 0 : clamp((now - wall) / 1000, 0, 0.05);
    wall = now;
    const ui = st.paused ? real : dt;
    tickFade(st.paused ? (capture ? 1 / 30 : real) : dt);
    dressed?.tick(st.paused ? (capture ? 1 / 30 : real) : dt);

    const pad = !!input.usingPad, layout = input.padLayout ?? 'foot';
    if (device.pad !== pad || (pad && device.layout !== layout)) { device.pad = pad; device.layout = layout; root.classList.toggle('gc-using-pad', pad); overlay.deviceChanged(); }
    device.layout = layout;
    if (keysSeen !== keymap.version) { keysSeen = keymap.version; overlay.deviceChanged(); }
    followKeys();
    if (unplugged.lost() && !capture && visible && !st.paused && (stack.length || !input.blocked)) openPause();
    const s = top();
    if (vista) {
      vista.update(started ? dt : ui);
      root.classList.toggle('gc-arriving', !capture && vista.arriving);
      if (!vista.active) vista = null;
    }
    if (s) {
      input.blocked = true;
      if (ticks - openedAt > 1) {
        if (s.toggle && hit(s.toggle) && !(s.toggle === 'phone' && device.pad && BINDINGS.phone.some((c) => /^(Arrow|Enter|Backspace)/.test(c) && input.keyPressed(c)))) app.close(s);
        else if (hit('pause')) back(s);
        else {
          for (const c of ['Enter', 'Backspace', 'KeyE', 'KeyF']) if (input.keyPressed(c) && top() === s) s.key?.(!device.pad ? c : c === 'KeyE' ? (s === map ? 'PadX' : c) : c === 'KeyF' ? 'PadY' : c, false);
          if (top() === s) menuPad.poll(Math.max(ui, 1 / 60), (c) => input.keyDown(c), (c) => input.keyPressed(c), device.pad ? rawPad(input) : [],
            (c, r) => { if (top() === s) s.key?.(c, r); }, (c) => s.keyUp?.(c));
        }
      }
    } else if (!input.blocked && !foreign && visible && !st.paused) {
      if (hit('pause')) openPause();
      else if (hit('map')) app.openMap();
      else if (hit('phone') && !S.player?.dead) { phone.focus(overlay.dismissFind()); app.push(phone); }
    }

    if (dt > 0 && S.player) {
      const here = me(), d = dist(here, last), mode = S.player.mode;
      last = here;
      bump('played', dt);
      if (d < 8 && !travelling) { if (mode === 'foot' && d > 0) bump('walked', d); else if (mode === 'drive' && d > 0) bump('driven', d); }
      const sp = mode === 'drive' ? Math.abs(S.player.vehicle?.speed ?? 0) : 0;
      if (sp < 120 && sp > (Number(st.flags['hud.topSpeed']) || 0) + 0.2) st.flags['hud.topSpeed'] = Math.round(sp * 10) / 10;
      billing.tick(ctx.time);
      teach(dt);
      if ((autosave -= dt) <= 0) { autosave = 60; save(); }
    }
    foreign = input.blocked && !stack.length;
    top()?.frame?.(ui);
    tickPhone(dt);
    syncRoutes(dt);
    padHold.update(dt);
    quick.update(dt);
    wheel.update(dt);
    overlay.tickToasts(ui);
    pointToCar(app, overlay.el);
    if (news && update.ready) news.tick(dt, started && !stack.length && !input.blocked && visible && !st.paused && !vista && !travelling && fadeV <= 0.001,
      !S.activities?.objective && !(shownLevel(S.police) > 0) && S.player?.mode !== 'locked' && !S.player?.dead);
    if (dt > 0) input.stepLatches?.(dt);
    overlay.update(dt, !overlay.el.hidden);
    company(dt);
    shared?.tick(dt);
    blackout.update(dt, fadeTo > 0.5);
  };
}

export default defineModule({
  name: 'hud',
  order: 120,
  init: (ctx) => create(ctx),
  lateUpdate: (dt) => frame(dt),
});
