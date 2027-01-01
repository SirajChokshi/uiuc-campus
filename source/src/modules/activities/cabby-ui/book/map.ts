import type { XZ } from '../../../../core/data.ts';
import type { AppHost, Child, MapSpec } from '../../../hud/phone-os/api.ts';
import { liveStage } from '../livestage.ts';
import { ahead, away, fitSpan, isAt, placeLabel, sample, turn, yawAlong, yawTo } from './logic.ts';

export type MarkKind = 'pickup' | 'dropoff' | 'me';
export interface Mark { at: XZ; kind: MarkKind; label?: string; pulse?: boolean;   mine?: boolean }
export interface Scene {
  key: string;
  marks: Mark[];
  route?: { from: XZ; to: XZ; way?: () => XZ[] | undefined };
  walk?: [XZ, XZ];
  car?: { at: XZ; aboard?: boolean };
  span?: number;
  follow?: boolean;
}

const NS = 'http://www.w3.org/2000/svg';
const TOP = 100;
const ARROW = { path: 'M12 2.5 20 21l-8-4.2L4 21z', fill: true };

export function rideMap(app: AppHost) {
  const ui = app.ui, live = liveStage(ui), map = live.map;
  map.el.classList.add('cbb-map');
  const lines = document.createElementNS(NS, 'svg');
  lines.setAttribute('class', 'cbb-lines');
  const line = (cls: string) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('class', cls); lines.append(e); return e; };
  const done = line('cbb-route-done'), casing = line('cbb-route-case'), route = line('cbb-route'), walkCase = line('cbb-walk-case'), walk = line('cbb-walk');
  const layer = ui.div('cbb-marks'), tags = ui.div('cbb-marks');
  const arrow = ui.glyph(ARROW, 'cbb-arrow'), carEl = ui.div('cbb-mark cbb-mapcar', ui.div('cbb-puck', arrow, ui.glyph('car', 'cbb-caricon')));
  carEl.hidden = true;
  map.overlay.append(lines, layer, carEl, tags);

  let scene: Scene | null = null, path: XZ[] = [], marks: { m: Mark; el: HTMLElement; tag: HTMLElement | null }[] = [];
  let car: { x: number; z: number; tx: number; tz: number; yaw: number; to: number } | null = null;
  let floor = 300, zoom = 1, drift = 0, trim = 0, reroute = 0, framed: XZ[] = [], host: HTMLElement | null = null;
  const routes = new Map<string, XZ[]>();

  const routeOf = (a: XZ, b: XZ): XZ[] => {
    const k = [a[0], a[1], b[0], b[1]].map((n) => Math.round(n / 8)).join(',');
    let r = routes.get(k);
    if (!r) {
      try { r = (app.ctx.services.world?.route(a, b, 'drive') ?? []).filter(isAt); } catch { r = []; }
      r = r.length < 2 ? [a, b] : [...r];
      if (routes.size > 12) routes.clear();
      routes.set(k, r);
    }
    return r;
  };
  const wayOf = (r: NonNullable<Scene['route']>, from = r.from): XZ[] => {
    let w: XZ[] = [];
    try { w = (r.way?.() ?? []).filter(isAt); } catch {   }
    return w.length > 1 ? w : routeOf(from, r.to);
  };
  const size = () => [map.el.clientWidth || 360, map.el.clientHeight || 760];
  const d = (pts: readonly XZ[]) => pts.map((p, i) => { const [x, y] = map.project(p); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('');
  const put = (el: HTMLElement, at: XZ) => {
    const [x, y] = map.project(at);
    el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    return [x, y] as [number, number];
  };
  const placeCar = () => {
    if (!car) return;
    put(carEl, [car.x, car.z]);
    arrow.style.transform = `rotate(${(-car.yaw).toFixed(3)}rad)`;
  };
  const drawRoute = () => {
    const rest = car && path.length > 1 ? ahead(path, [car.x, car.z]).rest : path;
    const r = d(rest);
    route.setAttribute('d', r); casing.setAttribute('d', r);
  };
  const drawWalk = () => { const w = scene?.walk ? d(scene.walk) : ''; walk.setAttribute('d', w); walkCase.setAttribute('d', w); };

  const layout = () => {
    const [w, h] = size();
    for (const q of marks) if (q.m.mine) q.m = { ...q.m, at: app.phone.me() };
    if (scene?.walk && marks[0]?.m.mine) scene.walk = [marks[0].m.at, scene.walk[1]];
    const pts = marks.map(({ m, el }) => put(el, m.at));
    done.setAttribute('d', car ? d(path) : '');
    drawRoute(); drawWalk(); placeCar();
    if (!marks.some((q) => q.tag)) return;
    const along = sample(path.map((p) => map.project(p)), 8), others = car ? [...pts, map.project([car.tx, car.tz])] : pts;
    marks.forEach(({ tag }, i) => {
      if (!tag) return;
      const r = placeLabel(pts[i][0], pts[i][1], tag.offsetWidth || 110, tag.offsetHeight || 26, { x: 8, y: TOP, w: w - 16, h: Math.max(40, h - floor - TOP - 8) }, along, others.filter((_, j) => j !== i));
      tag.style.transform = `translate(${Math.round(r.x)}px,${Math.round(r.y)}px)`;
    });
  };
  app.onEnd(map.onView(layout));

  const frame = () => {
    if (!scene) return;
    const [w, h] = size(), bottom = Math.max(0, Math.min(floor, h - TOP - 60));
    const spec: MapSpec = { me: false, pins: [], zones: [], path: [], route: undefined, follow: false, center: undefined, padding: { top: TOP, bottom, left: 0, right: 0 } };
    if (scene.span || !framed.length) {
      if (scene.follow) spec.follow = true; else spec.center = scene.car?.at ?? scene.marks[0]?.at ?? app.phone.me();
      spec.span = (scene.span ?? 400) * zoom;
    } else {
      const ih = Math.max(40, h - TOP - bottom), f = fitSpan(framed, w, ih, 46, Math.min(30, ih * 0.2));
      spec.center = f.center; spec.span = f.span * zoom;
    }
    map.update(spec);
  };

  const measure = () => {
    if (!host?.isConnected) return;
    const s = host.querySelector<HTMLElement>('.cb-stage-sheet'), b = s ? Math.max(0, host.clientHeight - s.offsetTop) : 0;
    if (Math.abs(b - floor) > 2) floor = b;
    frame(); layout();
  };
  const rerouteFrom = (at: XZ) => {
    if (!scene?.route) return;
    path = wayOf(scene.route, at); framed = [...path, ...marks.map((q) => q.m.at), at];
    reroute = 4; frame(); layout();
  };

  return {
    show(s: Scene) {
      if (scene?.key === s.key) { if (s.car) this.move(s.car.at); return; }
      const same = !!car && !!s.car && away([car.x, car.z], s.car.at) < 40;
      scene = { ...s }; zoom = 1; reroute = 4;
      path = s.route ? wayOf(s.route) : [];
      marks = s.marks.filter((m) => isAt(m.at)).map((m) => ({ m, tag: m.label ? ui.div('cbb-tag', m.label) : null,
        el: ui.div('cbb-mark', ui.div(`cbb-dot cbb-dot-${m.kind}${m.pulse ? ' cbb-pulse' : ''}`)) }));
      layer.replaceChildren(...marks.map((q) => q.el));
      tags.replaceChildren(...marks.flatMap((q) => (q.tag ? [q.tag] : [])));
      carEl.hidden = !s.car;
      if (s.car) {
        carEl.classList.toggle('cbb-aboard', !!s.car.aboard);
        const [x, z] = s.car.at, yaw = path.length > 1 ? yawAlong(path, s.car.at) : car?.yaw ?? 0.6;
        car = same && car ? { ...car, tx: x, tz: z, to: path.length > 1 ? yaw : car.to } : { x, z, tx: x, tz: z, yaw, to: yaw };
      } else car = null;
      framed = [...path, ...marks.map((q) => q.m.at), ...(s.walk ?? []), ...(s.car ? [s.car.at] : [])];
      frame();
      layout();
    },
    move(at: XZ) {
      if (!car || !isAt(at)) return;
      const far = Math.hypot(at[0] - car.tx, at[1] - car.tz);
      if (far < 0.4) return;
      const jump = far > 40;
      car.to = jump ? yawAlong(path, at) : yawTo([car.tx, car.tz], at);
      car.tx = at[0]; car.tz = at[1];
      if (!jump) return;
      car.x = at[0]; car.z = at[1];
      if (scene?.route) rerouteFrom(at); else { placeCar(); drawRoute(); }
      car.yaw = car.to = path.length > 1 ? yawAlong(path, at) : car.yaw;
      placeCar();
    },
    tick(dt: number) {
      if (dt <= 0 || !scene) return;
      if ((drift -= dt) <= 0) {
        drift = 0.25;
        const mine = marks.find((q) => q.m.mine);
        if (mine && away(mine.m.at, app.phone.me()) > 1.5) layout();
      }
      if (!car) return;
      reroute -= dt;
      if (reroute <= 0 && scene.route) {
        reroute = 4;
        const at: XZ = [car.tx, car.tz];
        if (away(at, scene.route.to) > 60 && ahead(path, at).off > 45) rerouteFrom(at);
      }
      const dx = car.tx - car.x, dz = car.tz - car.z, dy = Math.abs(Math.atan2(Math.sin(car.to - car.yaw), Math.cos(car.to - car.yaw)));
      if (Math.abs(dx) + Math.abs(dz) < 0.02 && dy < 0.005) return;
      const t = 1 - Math.exp(-dt * 5);
      car.x += dx * t; car.z += dz * t; car.yaw = turn(car.yaw, car.to, 1 - Math.exp(-dt * 5));
      placeCar();
      if ((trim -= dt) <= 0) { trim = 0.15; drawRoute(); }
    },
    zoom(dir: 1 | -1) {
      if (!scene) return;
      const next = Math.min(3, Math.max(0.35, zoom * (dir > 0 ? 0.7 : 1 / 0.7)));
      zoom = Math.abs(next - 1) < 0.05 ? 1 : next;
      frame();
    },
    build(o: { top?: Child | Child[]; sheet?: Child | Child[]; cls?: string }) {
      const el = (host = live.build(o));
      queueMicrotask(() => { if (el.isConnected && el.clientHeight) measure(); });
      requestAnimationFrame(measure);
      return el;
    },
  };
}
export type RideMap = ReturnType<typeof rideMap>;
