import { fromMetres } from '../../hud/move-guide/units.ts';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Site } from '../layout.ts';
import { normColor } from '../network.ts';
import type { Arrival } from '../sim.ts';
import type { WaitRow } from '../ui.ts';

const WALK = 200;
const EVERY = 2;

export interface GuideHost {
  near(x: number, z: number, r: number): Iterable<Site>;
  list(s: Site): Arrival[];
  goes(s: Site, a: Arrival, goal: XZ): boolean;
}

export class Guide {
  private ctx: Ctx;
  private host: GuideHost;
  private to: Site | null = null;
  private bus: Arrival | null = null;
  private from: Site | null = null;
  private goal: XZ | null = null;
  private age = 0;
  private unmark: (() => void) | null = null;

  constructor(ctx: Ctx, host: GuideHost) { this.ctx = ctx; this.host = host; }

  update(dt: number, at: Site | null, goal: XZ | null) {
    const { player } = this.ctx.services, p = player.position;
    if (!goal || player.mode !== 'foot') { this.clear(); return; }
    const same = !!this.goal && Math.hypot(goal[0] - this.goal[0], goal[1] - this.goal[1]) < 20;
    if (!at) {
      if (this.to && (!same || Math.hypot(this.to.x - p.x, this.to.z - p.z) > WALK + 60)) this.clear();
      return;
    }
    if (same && at === this.from && (this.age -= dt) > 0) return;
    this.age = EVERY; this.from = at; this.goal = [goal[0], goal[1]];
    let to: Site | null = null, bus: Arrival | null = null, best = WALK;
    const toward = (s: Site) => this.host.list(s).find((a) => this.host.goes(s, a, goal)) ?? null;
    if (!toward(at)) for (const s of this.host.near(at.x, at.z, WALK)) {
      const d = Math.hypot(s.x - at.x, s.z - at.z);
      if (s === at || d >= best) continue;
      const a = toward(s);
      if (a) { to = s; bus = a; best = d; }
    }
    this.bus = bus;
    if (to === this.to) return;
    this.unmark?.(); this.unmark = null; this.to = to;
    if (to && bus) this.unmark = this.ctx.services.hud?.addMarker({ id: 'transit:guide', at: [to.x, to.z], kind: 'destination', icon: 'bus', label: `Bus to waypoint · ${to.stop.data.name}`, color: normColor(bus.pattern.route.color, '#6fa8dc') }) ?? null;
  }

  rows(rows: WaitRow[]): WaitRow[] {
    const at = this.from;
    if (!rows.length || !at || !this.to || !this.bus) return rows;
    const m = Math.max(10, Math.round(Math.hypot(this.to.x - at.x, this.to.z - at.z) / 10) * 10);
    const name = this.to.stop.data.name, base = (n: string) => n.replace(/\s*\(.*\)$/, '');
    const across = m <= 80 && at.dx * this.to.dx + at.dz * this.to.dz < -0.5;
    const where = across ? 'across the street' : base(name) === base(at.stop.data.name) ? /\((.*)\)/.exec(name)?.[1] ?? 'another stop' : base(name);
    return [{ route: this.bus.pattern.route, text: `To waypoint: ${where}`, eta: `${fromMetres(m)} away` }, ...rows.slice(0, 2)];
  }

  clear() {
    this.unmark?.(); this.unmark = null;
    this.to = this.from = this.bus = this.goal = null;
  }
}

const guides = new WeakMap<object, Guide>();
export const guideOf = (ui: object) => guides.get(ui);
export const adviseOn = (ui: object, g: Guide) => { guides.set(ui, g); return g; };
