import type { XZ } from '../../../../core/data.ts';
import type { AppHost, LiveMap, MapSpec, MapZone } from '../../../hud/phone-os/api.ts';
import type { CabbyDrive, DriveState, Hotspot, RideOffer, RideStop } from '../../cabby-core/api.ts';
import { BRAND } from '../kit/index.ts';
import { ahead, brief, busiest, clean, frame, gap, inside, labelAt, nearestSpot, onTrip, scene, shown, split, surging, surgeText, target, type Rect } from './model.ts';

const SVG = 'http://www.w3.org/2000/svg';
interface Mark { at: XZ; el: HTMLElement; label?: HTMLElement; w?: number; h?: number; zone?: boolean }
type Aim = { pts: XZ[]; near?: number; far?: number } | { at?: XZ; span: number };

export const heat = (surge: number) => (surge >= 1.6 ? '#f0442e' : surge >= 1.3 ? '#f26a0c' : '#d98a00');

export function driveMap(app: AppHost, d: CabbyDrive, live: { map: LiveMap; show(spec: MapSpec): void }) {
  const { map } = live, ui = app.ui, phone = app.phone;
  const lines = document.createElementNS(SVG, 'svg');
  lines.setAttribute('class', 'cbd-lines');
  const line = (cls: string) => { const l = document.createElementNS(SVG, 'polyline'); l.setAttribute('class', cls); lines.append(l); return l; };
  const under = line('cbd-approach-under'), over = line('cbd-approach');
  const marks = ui.div('cbd-marks');
  const me = ui.div('cbd-me', ui.div('cbd-radar', ui.div(''), ui.div(''), ui.div('')), ui.div('cbd-puck', ui.glyph({ path: 'M12 2.5 20 21l-8-4.2L4 21z', fill: true })));
  const layer = ui.div('cbd-over', lines, marks, me);
  map.overlay.append(layer);

  let list: Mark[] = [], dash: XZ[] = [], path: XZ[] = [], key = '', since = 0, zoom = 1;
  let base: MapSpec = {}, aim: Aim = { span: 400 }, framedAt: XZ = [0, 0];
  let lastX = NaN, lastY = NaN, lastYaw = NaN;
  let W = 338, H = 640, top = 100, bottom = 300;

  const road = (a: XZ, b: XZ, mode: 'drive' | 'walk' = 'drive'): XZ[] => {
    let p: XZ[] = [];
    try { p = clean(app.ctx.services.world?.route(a, b, mode)); } catch {   }
    return p.length > 1 ? p : [a, b];
  };
  const route = (o?: RideOffer): XZ[] => { try { return clean(d.route(o)); } catch { return []; } };

  const follow = (force = false) => {
    const p = phone.me(), yaw = app.ctx.services.player?.yaw ?? 0, [x, y] = map.project(p);
    if (!force && Math.abs(x - lastX) < 0.5 && Math.abs(y - lastY) < 0.5 && Math.abs(yaw - lastYaw) < 0.03) return;
    lastX = x; lastY = y; lastYaw = yaw;
    me.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    me.style.setProperty('--cbd-yaw', `${(-yaw).toFixed(2)}rad`);
  };

  const place = () => {
    const pts = list.map((m) => map.project(m.at)), [mx, my] = map.project(phone.me());
    const taken: Rect[] = [{ x: mx - 15, y: my - 15, w: 30, h: 30 }, ...pts.map(([x, y]) => ({ x: x - 10, y: y - 10, w: 20, h: 20 }))];
    const view: Rect = { x: 8, y: top - 4, w: W - 16, h: Math.max(40, H - top - bottom + 4) };
    list.forEach((m, i) => {
      let [x, y] = pts[i];
      if (m.zone) {
        if (Math.abs(x - mx) < 44 && Math.abs(y - my) < 30) y = my - 32;
        m.el.hidden = y < top - 6 || y > H - bottom + 4 || x < 20 || x > W - 20;
      }
      m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (!m.label) return;
      if (!m.w) { m.w = m.label.offsetWidth; m.h = m.label.offsetHeight; }
      const r = labelAt(x, y, m.w || 110, m.h || 21, view, taken, Math.hypot(x - mx, y - my) < 20 ? 22 : 14);
      taken.push(r);
      m.label.style.transform = `translate(${(r.x - x).toFixed(1)}px, ${(r.y - y).toFixed(1)}px)`;
    });
    const s = dash.length > 1 ? dash.map((p) => map.project(p).map((n) => n.toFixed(1)).join(',')).join(' ') : '';
    under.setAttribute('points', s); over.setAttribute('points', s);
    follow(true);
  };
  const off = map.onView(place);

  const mark = (at: XZ, cls: string, ...kids: Node[]) => {
    const el = ui.div(`cbd-mark ${cls}`, ...kids);
    marks.append(el);
    const m: Mark = { at, el };
    list.push(m);
    return m;
  };
  const stop = (s: RideStop, kind: 'pickup' | 'via' | 'dropoff', labelled: boolean) => {
    const m = mark(s.at, `cbd-stop cbd-stop-${kind}`, ui.div('cbd-stop-dot'));
    if (labelled) m.el.append((m.label = ui.div('cbd-mark-label', brief(s.name))));
  };
  const zones = (spots: readonly Hotspot[]): MapZone[] => spots.map((h) => {
    const m = mark(h.at, 'cbd-zone', ui.div('cbd-zone-tag', ui.glyph('bolt-fill'), surgeText(h.surge)));
    m.zone = true; m.el.style.setProperty('--cbd-heat', heat(h.surge));
    return { at: h.at, radius: Math.max(20, h.radius), color: heat(h.surge) };
  });

  const padding = () => ({ top, bottom, left: 8, right: 8 });
  const view = (): MapSpec => {
    const v = 'pts' in aim ? frame(aim.pts, W - 16, H - top - bottom, { air: 20, near: aim.near, far: aim.far }) : { center: aim.at, span: aim.span };
    return { center: v.center, span: v.span * zoom, follow: !v.center };
  };
  const ink = () => (phone.appearance === 'dark' ? BRAND : '#5fae0a');
  let inked = '';
  const apply = () => { inked = ink(); live.show({ me: false, color: inked, ...base, ...view() }); map.update({ padding: padding() }); place(); };
  const reframe = () => { map.update({ ...view(), padding: padding() }); place(); };

  const walk = (s: DriveState): XZ[] => {
    const r = s.car?.out ? route() : [];
    return r.length > 1 ? r : [];
  };
  const legTo = (here: XZ, to: XZ) => {
    const r = route();
    return r.length > 1 && gap(r[r.length - 1], to) < 80 ? r : road(here, to);
  };

  function draw(s: DriveState) {
    const p = shown(s), here: XZ = [...phone.me()] as XZ;
    list = []; marks.replaceChildren(); dash = []; path = []; base = {}; framedAt = here;
    layer.dataset.phase = p;
    layer.classList.toggle('cbd-walking', p === 'toCar' || (p === 'offline' && !s.car?.driving));
    if (p === 'offer' && s.offer) {
      const o = s.offer, legs = split(route(o), here, o, road);
      dash = legs.approach; path = legs.trip;
      stop(o.dropoff, 'dropoff', true);
      stop(o.pickup, 'pickup', true);
      if (o.via) stop(o.via.stop, 'via', false);
      base = { path }; aim = { pts: [here, ...dash, ...path, o.pickup.at, o.dropoff.at] };
    } else if (onTrip(p) && s.ride) {
      const r = s.ride, o = r.offer, to = target(p, r), via = o.via && !r.viaDone ? o.via.stop : null;
      if (p === 'boarding') {
        path = legTo(here, o.dropoff.at);
        stop(o.dropoff, 'dropoff', true);
        if (via) stop(via, 'via', false);
        base = { path }; aim = { pts: [here, ...path, o.dropoff.at] };
      } else if (p === 'dropoff') {
        stop(o.dropoff, 'dropoff', true);
        aim = { pts: [here, o.dropoff.at], near: 0.9 };
      } else {
        path = legTo(here, to.at);
        if (p === 'toPickup') stop(o.pickup, 'pickup', true);
        else { stop(o.dropoff, 'dropoff', true); if (via) stop(via, 'via', true); }
        base = { path: ahead(path, here).rest }; aim = { pts: [here, ...base.path!, to.at] };
      }
    } else if (p === 'toCar') {
      dash = walk(s);
      if (dash.length) {
        mark(dash[dash.length - 1], 'cbd-carmark', ui.div('cbd-carmark-dot', ui.glyph('car')));
        aim = { pts: [here, ...dash], near: 1.6 };
      } else aim = { span: 260 };
    } else if (p === 'receipt') aim = { at: here, span: 300 };
    else {
      const spots = busiest(s.hotspots, here).filter((h) => surging(h.surge));
      base = { zones: zones(spots) };
      const within = spots.find((h) => inside(h, here)), near = nearestSpot(spots, here);
      const listed = p === 'offline' ? spots.slice(0, 2).filter((h) => gap(here, h.at) < 1000) : [];
      aim = listed.length > 1 ? { pts: [here, ...listed.map((h) => h.at)], near: 0.6, far: 0.16 }
        : within ? { span: Math.min(900, Math.max(360, within.radius * 2.6)) } : near ? { pts: [here, near.at], near: 0.6, far: 0.16 } : { span: 340 };
    }
    apply();
  }

  return {
    show(s: DriveState) {
      const p = shown(s), idle = p === 'offline' || p === 'searching';
      const k = [scene(s), s.ride?.viaDone ?? '', idle || p === 'toCar' ? `${s.car?.id}${s.car?.driving}${s.car?.out}` : '', idle ? s.hotspots.map((h) => h.name + h.surge.toFixed(1)).join() : ''].join('|');
      if (k === key) return;
      if (k.split('|')[0] !== key.split('|')[0]) zoom = 1;
      key = k; since = 0;
      draw(s);
    },
    reset() { key = ''; },
    fit(t: number, b: number, force = false) {
      const w = map.el.clientWidth || W, h = map.el.clientHeight || H;
      if (!force && w === W && h === H && Math.abs(t - top) < 3 && Math.abs(b - bottom) < 3) return;
      W = w; H = h; top = t; bottom = b;
      reframe();
    },
    zoom(dir: 1 | -1) { zoom = Math.min(3, Math.max(0.4, zoom * (dir > 0 ? 0.75 : 1.33))); reframe(); },
    frame(dt: number) { since += dt; follow(); },
    tick(s: DriveState) {
      if (ink() !== inked) { inked = ink(); map.update({ color: inked }); }
      if (since < 1.5 || !('pts' in aim)) return;
      since = 0;
      const p = shown(s), here: XZ = [...phone.me()] as XZ;
      if (gap(framedAt, here) < (p === 'toCar' ? 4 : 10)) return;
      if ((p === 'toPickup' || p === 'riding') && s.ride) {
        const to = target(p, s.ride).at;
        let a = ahead(path, here);
        if (a.off > 40) { path = legTo(here, to); a = ahead(path, here); }
        framedAt = here;
        base = { path: a.rest }; aim = { pts: [here, ...a.rest, to] };
        map.update({ path: a.rest, ...view() });
        place();
      } else if (p === 'toCar') {
        const a = ahead(dash, here);
        if (a.off > 15) { draw(s); return; }
        framedAt = here; dash = a.rest; aim = { pts: [here, ...dash], near: 1.6 };
        reframe();
      } else if (gap(framedAt, here) > 60) draw(s);
    },
    dispose() { off(); layer.remove(); },
  };
}
