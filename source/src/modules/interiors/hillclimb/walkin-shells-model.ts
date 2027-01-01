
import { GROUP, RAPIER, groups, refreshQueries, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Exterior } from './walkin-shells-door.ts';

interface Apart { ground?(x: number, z: number): boolean }
const apartDoor = () => (globalThis as { __door?: Apart }).__door;

export function stands(x: number, z: number) {
  try { return apartDoor()?.ground?.(x, z) !== false; } catch { return true; }
}

const ID = { x: 0, y: 0, z: 0, w: 1 };

export function collidersAt(ctx: Pick<Ctx, 'physics'>, X: Exterior, p: V3, r = 4): RAPIER.Collider[] {
  const ph = ctx.physics, out = new Set<RAPIER.Collider>();
  const own = (X.hero as { collider?: RAPIER.Collider | null } | undefined)?.collider;
  if (own?.isValid?.()) out.add(own);
  if (!ph?.world) return [...out];
  ph.world.intersectionsWithShape({ x: p.x, y: p.y + 1, z: p.z }, ID, new RAPIER.Ball(r), (c) => {
    const t = ph.tagOf(c);
    if (t?.id && X.tags.has(t.id) && (t.kind === 'building' || t.kind === 'landmark')) out.add(c);
    return true;
  }, undefined, groups(GROUP.all, GROUP.static | GROUP.prop));
  return [...out];
}

export function hiddenNow(ctx: Pick<Ctx, 'services'>, X: Exterior): boolean | undefined {
  const S = ctx.services, h = (X.hero as { hidden?: unknown } | undefined)?.hidden;
  if (typeof h === 'boolean') return h;
  if (X.mark && typeof X.mark.hidden === 'boolean') return X.mark.hidden;
  return S.buildings?.isHidden?.(X.id);
}

export class Presence {
  readonly stats = { mended: 0, cleared: 0, stuck: 0 };
  private ctx: Ctx;
  private X: Exterior;
  private stood: RAPIER.Collider[] = [];
  private off: RAPIER.Collider[] = [];

  constructor(ctx: Ctx, X: Exterior) { this.ctx = ctx; this.X = X; }

  note(p: V3) { for (const c of collidersAt(this.ctx, this.X, p)) if (c.isEnabled() && !this.stood.includes(c)) this.stood.push(c); }

  private ask(hide: boolean) { try { this.ctx.services.buildings?.setHidden(this.X.id, hide); } catch (e) { console.warn('[inwalk] shell', e); } }

  hide(): boolean {
    const ph = this.ctx.physics;
    if (hiddenNow(this.ctx, this.X) === false) { this.ask(true); this.stats.mended++; }
    const live = this.stood.filter((c) => c.isValid());
    for (const c of live) if (c.isEnabled()) { c.setEnabled(false); this.off.push(c); this.stats.cleared++; }
    if (ph) refreshQueries(ph);
    if (hiddenNow(this.ctx, this.X) === false) { this.stats.stuck++; return false; }
    return true;
  }

  show(): boolean {
    const ph = this.ctx.physics;
    for (const c of this.off.splice(0)) if (c.isValid() && !c.isEnabled()) c.setEnabled(true);
    if (hiddenNow(this.ctx, this.X) === true) { this.ask(false); this.stats.mended++; }
    if (ph) refreshQueries(ph);
    if (hiddenNow(this.ctx, this.X) === true) { this.stats.stuck++; return false; }
    return true;
  }

  release() {
    if (!this.off.length) return;
    for (const c of this.off.splice(0)) if (c.isValid() && !c.isEnabled()) c.setEnabled(true);
    refreshQueries(this.ctx.physics);
  }
}
