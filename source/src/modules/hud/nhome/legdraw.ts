import type { App, Route } from '../app.ts';
import { MAP } from '../atlas.ts';
import { color } from '../dom.ts';
import { dest, drawRoute, sprite, type ToScreen } from '../draw.ts';
import { SIGN } from '../indoor/paint.ts';
import type { Spot } from '../places.ts';
import { HomeLegs } from './homelegs.ts';
import { IndoorLegs } from './legs.ts';

export const indoorLegs = (app: App, marks: () => readonly Spot[]) => new IndoorLegs(app.ctx, app.nav, app.goal, { nav: MAP.waypoint, goal: MAP.objective }, color, marks, new HomeLegs(app.ctx, marks));

export function drawLegs(g: CanvasRenderingContext2D, L: IndoorLegs, to: ToScreen, w: number) {
  for (const s of L.list) drawRoute(g, s as unknown as Route, s.color, to, w);
}

export function drawLegEnds(g: CanvasRenderingContext2D, L: IndoorLegs, to: ToScreen, edge: (x: number, y: number) => [number, number, boolean], u: number, dpr: number) {
  for (const s of L.list) {
    const [x, y, out] = edge(...to(s.at));
    if (!s.way) { dest(g, x, y, (out ? 6.5 : 7.5) * u, s.color); continue; }
    const r = (out ? 7 : 8) * u;
    sprite(g, x, y, r, s.color, s.way.up === undefined ? SIGN[s.way.kind].icon : s.way.up ? 'floorup' : 'floordown', undefined, dpr);
  }
}
