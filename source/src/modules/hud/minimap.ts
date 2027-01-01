import type { XZ } from '../../core/data.ts';
import { wrapAngle } from '../../core/geo.ts';
import { onTrip, paced } from '../../core/seamless/tripcalm.ts';
import type { App } from './app.ts';
import { drawFloor, MAP } from './atlas.ts';
import { h } from './dom.ts';
import { edgePolice, searchRing } from './nhome/chasemap.ts'; import { chaseShown, shownGoal, shownLevel } from './peaceful-hud/block.ts';
import { cone, north } from './look/marks.ts';
import * as chase from './chase.ts';
import { arrow, dest, drawRoute, fit, searchZone, sprite, traffic, type ToScreen } from './draw.ts';
import { ERRAND_REACH, isErrand } from './nhome/errands.ts';
import type { Spot } from './places.ts';
import { drawReplay, isReplay, MAX_REPLAYS, replayable, yields } from './replay.ts';
import { clamp, dist } from './util.ts';
import { miniPursuers } from './move-action/indoors.ts';
import { drawLegEnds, drawLegs, indoorLegs } from './nhome/legdraw.ts';

export class Minimap {
  readonly el = h('canvas', 'gc-minimap');
  private g = this.el.getContext('2d')!;
  private app: App;
  private range = 110;
  private rot = 0;
  private marks: Spot[] = [];
  private refresh = 0;
  private w = 0;
  private hh = 0;
  private drawn = false;
  private stale = true;
  private sig = '';
  private last = { x: NaN, z: NaN, rot: NaN, range: NaN, yaw: NaN, cam: NaN, k: NaN, a: null as XZ | null, b: null as XZ | null, inside: null as unknown, room: null as unknown, level: undefined as number | undefined, wanted: 0, busy: false };
  private wasInside = false;
  private legs: ReturnType<typeof indoorLegs>;

  constructor(app: App) {
    this.app = app;
    this.legs = indoorLegs(app, () => this.marks);
    onTrip((trip) => (ms) => this.prepare(trip.x, trip.z, ms));
    new ResizeObserver(([e]) => { this.w = e.contentRect.width; this.hh = e.contentRect.height; }).observe(this.el);
  }

  invalidate() { this.refresh = 0; this.stale = true; }

  private prepare(x: number, z: number, ms: number) {
    const { w, hh, app } = this;
    if (!w || !hh) return false;
    const dpr = Math.min(devicePixelRatio || 1, 2), reach = Math.hypot(w / 2, hh * (app.settings.rotate ? 0.58 : 0.5)) * dpr + 2;
    return app.atlas.prepare(x, z, reach * 1.3, (w / 2 / 95) * dpr, ms) || app.atlas.prepare(x, z, reach * 1.3, (w / 2 / 105) * dpr, ms)
      || app.atlas.prepare(x, z, reach, (w / 2 / 32) * dpr, ms);
  }

  draw(dt: number) {
    const { w, hh, g, app } = this, { ctx } = app, S = ctx.services, pl = S.player;
    if (!w || !hh || !pl) return;
    const inside = S.interiors?.inside, floor = inside?.interior?.floors?.find((f) => f.level === inside.level);
    const me = app.me(), sp = Math.hypot(pl.velocity?.x || 0, pl.velocity?.z || 0);
    const moving = pl.mode === 'drive' || pl.mode === 'ride';
    const zone = inside || !chaseShown() ? undefined : S.police?.searchArea;
    const want = Math.max(zone && dist(zone.at, me) < zone.radius * 1.6 ? Math.min(260, zone.radius * 1.45) : 0, inside ? 32 : moving ? 130 + clamp(sp, 0, 35) * 5 : 95 + clamp(sp, 0, 10) * 2);
    const snap = !this.drawn || (Math.abs(want - this.range) > 60 && !!inside !== this.wasInside);
    this.drawn = true; this.wasInside = !!inside;
    this.range += (want - this.range) * (snap ? 1 : 1 - Math.exp(-dt * 1.8));
    const cam = app.settings.rotate ? pl.cameraYaw || 0 : 0;
    this.rot = snap ? cam : this.rot + wrapAngle(cam - this.rot) * (1 - Math.exp(-dt * 16));
    const rot = wrapAngle(this.rot);
    if ((this.refresh -= dt) <= 0) {
      app.places.refreshTransit(); this.marks = app.places.markers(app.markers); this.refresh = 0.5;
      let sig = app.places.liveTransit ? String(app.places.served.size) : '';
      for (const s of this.marks) { const at = s.moving?.() ?? s.at; sig += `|${s.id}${s.color}${s.icon}${isReplay(s) ? (s.activity && replayable(s.activity) ? 2 : 1) : 0}${Math.round(at[0])},${Math.round(at[1])}`; }
      if (sig !== this.sig) { this.sig = sig; this.stale = true; }
    }
    if (this.legs.update(dt, me)) this.stale = true;
    const L = this.last, k = w / 2 / this.range, moved = (Math.abs(me[0] - L.x) + Math.abs(me[1] - L.z)) * k;
    const flevel = inside?.level, wanted = shownLevel(S.police), busy = !!shownGoal(S.activities);
    const changed = this.stale || !(moved < 0.1) || Math.abs(wrapAngle(rot - L.rot)) > 0.002 || Math.abs(this.range - L.range) > 0.1 || Math.abs(pl.yaw - L.yaw) > 0.02 || Math.abs((pl.cameraYaw || 0) - L.cam) > 0.04 || w + hh !== L.k
      || L.a !== app.nav.target || L.b !== app.goal.target || L.inside !== (inside?.interior ?? null) || L.room !== (inside?.room ?? null) || wanted !== L.wanted || wanted > 0 || busy !== L.busy || !!S.transit?.riding || L.level !== flevel;
    if (!changed) return;
    this.stale = false;
    L.x = me[0]; L.z = me[1]; L.rot = rot; L.range = this.range; L.yaw = pl.yaw; L.cam = pl.cameraYaw || 0; L.k = w + hh;
    L.a = app.nav.target; L.b = app.goal.target; L.inside = inside?.interior ?? null; L.room = inside?.room ?? null; L.level = flevel; L.wanted = wanted; L.busy = busy;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const u = clamp(w / 250, 1, 1.5);

    const dpr = fit(this.el, w, hh), ox = w / 2, oy = hh * (app.settings.rotate ? 0.58 : 0.5);
    const to: ToScreen = (p) => { const x = (p[0] - me[0]) * k, z = (p[1] - me[1]) * k; return [ox + x * cos - z * sin, oy + x * sin + z * cos]; };

    g.setTransform(1, 0, 0, 1, ox * dpr, oy * dpr);
    g.rotate(rot);
    const reach = Math.hypot(w / 2, oy) * dpr + 2;
    this.stale = !app.atlas.draw(g, me[0], me[1], reach, reach, k * dpr, paced(app.tileBudget, app.tileBudget * 4));
    if (floor) {
      g.fillStyle = 'rgba(10,12,16,.6)'; g.fillRect(-reach, -reach, reach * 2, reach * 2);
      g.scale(k * dpr, k * dpr); g.translate(-me[0], -me[1]);
      drawFloor(g, floor, inside!.building?.polygon, inside!.room, 1 / k);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!searchRing(g, ctx, to, k)) searchZone(g, ctx, to, k);
    if (wanted > 0 && !chase.wash(g, ctx, w, hh)) {
      const pulse = S.police.searching ? 0 : Math.floor(ctx.time * 2) % 2;
      g.fillStyle = S.police.searching ? 'rgba(70,110,220,.10)' : pulse ? 'rgba(230,50,70,.13)' : 'rgba(60,110,240,.13)';
      g.fillRect(0, 0, w, hh);
    }
    if (!inside) {
      g.fillStyle = '#7fa6cc'; g.globalAlpha = 0.7; g.beginPath();
      if (this.range < 140) for (const s of app.places.stops.values()) {
        if (Math.abs(s.at[0] - me[0]) > this.range * 1.5 || Math.abs(s.at[1] - me[1]) > this.range * 1.5 || !app.places.served.has(s.stop!.id)) continue;
        const [x, y] = to(s.at); g.moveTo(x + 2.4, y); g.arc(x, y, 2.4, 0, Math.PI * 2);
      }
      g.fill(); g.globalAlpha = 1;
    }
    if (this.legs.on) drawLegs(g, this.legs, to, 3.5 * u);
    else {
      drawRoute(g, app.nav, MAP.waypoint, to, 3.5 * u);
      drawRoute(g, app.goal, app.goal.color || MAP.objective, to, 3.5 * u);
    }

    const m = 11 * u;
    const edge = (x: number, y: number): [number, number, boolean] => {
      const dx = x - ox, dy = y - oy;
      const f = Math.min(dx > 0 ? (w - m - ox) / dx : dx < 0 ? (m - ox) / dx : 9, dy > 0 ? (hh - m - oy) / dy : dy < 0 ? (m - oy) / dy : 9);
      return f >= 1 ? [x, y, false] : [ox + dx * f, oy + dy * f, true];
    };

    const riding = S.transit?.riding?.route?.id;
    traffic(g, ctx, to, ctx.time, (id) => id === riding, 3.5 * u);
    edgePolice(g, ctx, to, edge, u);
    let pinned = 0, shown = 0, replays = 0;
    const job = !!app.goal.target || busy || (wanted > 0 && !!S.police.status?.chart), quick = moving && sp >= 6;
    const near: { s: Spot; at: XZ; far: number }[] = [];
    for (const s of this.marks) {
      if (s.cat === 'activity' && (job || quick)) continue;
      if (isReplay(s) && !(s.activity && replayable(s.activity))) continue;
      const at = s.moving?.() ?? s.at, far = dist(at, me);
      if (inside && far >= 15 && s.icon !== 'target') continue;
      if (far > 1200 && s.icon !== 'target' && far > this.range * 2) continue;
      near.push({ s, at, far });
    }
    near.sort((a, b) => Number(yields(a.s)) - Number(yields(b.s)) || a.far - b.far);
    const placed: [number, number][] = [];
    if (app.goal.target) placed.push(to(app.goal.target));
    for (const { s, at, far } of near) {
      const [x, y, out] = edge(...to(at));
      const later = yields(s);
      if (later && (out || replays >= MAX_REPLAYS)) continue;
      if (placed.some((q) => Math.hypot(q[0] - x, q[1] - y) < 18 * u)) continue;
      if (out && far > (s.cat === 'home' ? (job ? 300 : 1200) : s.icon === 'target' ? Infinity : isErrand(s.id) ? ERRAND_REACH : s.cat === 'activity' || s.moving ? 350 : 0)) continue;
      if (s.cat === 'activity' && (out ? ++pinned > 2 : ++shown > 6)) continue;
      if (app.goal.target && dist(at, app.goal.target) < 6) continue;
      placed.push([x, y]);
      if (later) replays++;
      g.globalAlpha = out ? 0.85 : 1;
      if (isReplay(s)) drawReplay(g, x, y, (later || out ? 7.5 : 8.5) * u, s.color);
      else sprite(g, x, y, (out ? 7.5 : 8.5) * u, s.color, s.icon, s.glyph, dpr);
      g.globalAlpha = 1;
    }
    if (this.legs.on) drawLegEnds(g, this.legs, to, edge, u, dpr);
    else for (const [r, c] of [[app.nav, MAP.waypoint], [app.goal, app.goal.color || MAP.objective]] as const) if (r.target) { const [x, y, out] = edge(...to(r.target)); dest(g, x, y, (out ? 6.5 : 7.5) * u, c); }

    cone(g, ox, oy, rot - (pl.cameraYaw || 0), 44 * u);
    miniPursuers(g, ctx, to, ox, oy, edge, u);
    arrow(g, ox, oy, rot - (pl.yaw || 0), u);
    const [nx, ny] = edge(ox + sin * 1000, oy - cos * 1000);
    north(g, nx, ny, u);
  }
}
