import type { XZ } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import type { App, Route } from '../app.ts';
import { h, set, show } from '../dom.ts';
import { offeredCue, showOnce, takeCues } from '../move-guide/cues.ts';
import '../move-guide/cues.css';
import { shortStreet } from '../util.ts';
import { advise, type Maneuver as Cue, type StreetAt } from './turns.ts';
import './turnbar.css';

const ARROW: Record<Cue | 'ahead', string> = {
  ahead: 'M12 21V4M6 10l6-6 6 6',
  right: 'M7 21v-8a4 4 0 0 1 4-4h9M15 4l5 5-5 5',
  left: 'M17 21v-8a4 4 0 0 0-4-4H4M9 4L4 9l5 5',
  'bear-right': 'M9 21v-8l9-9M11 4h7v7',
  'bear-left': 'M15 21v-8L6 4M13 4H6v7',
  uturn: 'M17 21V9a5 5 0 0 0-10 0v8M3 13l4 4 4-4',
};

function turnBar(app: App, hud: HTMLElement) {
  const { ctx } = app, NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'gc-icon'); svg.setAttribute('aria-hidden', 'true'); svg.append(path);
  const far = h('b', 'gc-turn-dist'), say = h('span', 'gc-turn-say'), bar = h('div', 'gc-turn', svg, far, say);
  bar.hidden = true;
  hud.querySelector('.gc-bl')?.prepend(bar);
  const street: StreetAt = (p: XZ, d: XZ) => ctx.geo.roadsNear(p[0], p[1], 8, isDrivable).find((r) => Math.abs(r.dx * d[0] + r.dz * d[1]) > 0.8)?.road.name ?? undefined;
  let wait = 0, cue: Cue | 'ahead' | '' = '';
  takeCues(ctx);
  return (dt: number) => {
    showOnce(hud, ctx.services.activities?.objective?.progress);
    if ((wait -= dt) > 0) return;
    wait = 0.2;
    const S = ctx.services, P = S.player, v = P?.mode === 'drive' ? P.vehicle : null;
    const r: Route | null = app.goal.target ? (app.goal.prescribed ? null : app.goal) : app.nav.target ? app.nav : null;
    let a: { cue: Cue | 'ahead'; dist: number; text: string } | null = null;
    const own = S.activities?.objective ? offeredCue(ctx) : undefined;
    if (own !== undefined) {
      if (own && v && !S.interiors?.inside) {
        const name = !own.text && own.onto && own.dir ? street(own.onto, own.dir) : '';
        a = { cue: own.cue, dist: own.dist, text: own.text || (name ? shortStreet(name) : own.cue === 'left' ? 'Turn left' : 'Turn right') };
      }
    } else if (v && r && !r.direct && v.kind !== 'bike' && v.kind !== 'scooter' && !S.interiors?.inside) {
      a = advise(r.line(), yawForward(v.yaw), street, !!(r as unknown as { lead?: XZ | null }).lead);
    }
    show(bar, !!a);
    if (!a) return;
    svg.style.transform = own?.bearing ? `rotate(${own.bearing.toFixed(0)}deg)` : '';
    if (a.cue !== cue) { cue = a.cue; path.setAttribute('d', ARROW[cue]); }
    bar.style.setProperty('--c', own ? own.color || app.goal.color || '#f7bb45' : r === app.goal ? app.goal.color || '#f7bb45' : '#e2c2ff');
    set(far, a.dist < 15 ? 'Now' : app.fmtDist(a.dist));
    set(say, a.text);
  };
}

const bars = new WeakMap<HTMLElement, (dt: number) => void>();
export function showTurns(app: App, hud: HTMLElement, dt: number) {
  let tick = bars.get(hud);
  if (!tick) bars.set(hud, (tick = turnBar(app, hud)));
  tick(dt);
}
