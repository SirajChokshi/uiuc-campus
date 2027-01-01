
import { outlook, thinOutdoors } from '../../../core/outlook.ts';
import { refreshQueries, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { lookOut } from '../hero-outlook.ts';
import type { Doorway } from './walkin-api.ts';
import { modelsAt, shellsOf } from './walkin-portal-site.ts';

export class HostShell {
  private ctx: Ctx; private d: Doorway; private ids: string[];
  hidden: boolean;
  inside: boolean;
  private off: RAPIER.Collider[] = []; private on: RAPIER.Collider[] = [];
  private thinned = false;
  private mine: RAPIER.Collider[] | null = null;

  constructor(ctx: Ctx, d: Doorway, inside: boolean) {
    this.ctx = ctx; this.d = d; this.ids = shellsOf(d); this.inside = inside;
    this.hidden = inside && (ctx.services.buildings?.isHidden?.(this.ids[0]) ?? true);
  }

  private took: RAPIER.Collider[] | null = null;

  private draw(hide: boolean) {
    const S = this.ctx.services;
    this.restore();
    const live = hide && !this.hidden ? this.colliders().filter((c) => c.isEnabled()) : null;
    for (const id of this.ids) { S.buildings?.setHidden(id, hide); S.signage?.setHidden?.(id, hide); }
    this.hidden = hide;
    if (live) this.took = live.filter((c) => c.isValid() && !c.isEnabled());
  }

  private restore() {
    for (const c of this.off) if (c.isValid()) c.setEnabled(true);
    for (const c of this.on) if (c.isValid()) c.setEnabled(false);
    if (this.off.length || this.on.length) refreshQueries(this.ctx.physics);
    this.off = []; this.on = [];
  }

  private colliders(): RAPIER.Collider[] {
    if (this.mine) return this.mine.filter((c) => c.isValid());
    const ph = this.ctx.physics, S = this.ctx.services, ids = new Set(this.ids), fronts = new Set<string>(), out = new Set<RAPIER.Collider>();
    for (const id of this.ids) { for (const f of S.signage?.forBuilding(id) ?? []) fronts.add(f.business.id); const l = S.landmarks?.get(id); if (l) ids.add(l.key); }
    for (const h of modelsAt(this.ctx, this.d)) {
      ids.add(h.id); if (h.landmark) ids.add(h.landmark);
      for (const id of h.spec.buildings ?? []) ids.add(id);
      const c = (h as { collider?: RAPIER.Collider | null }).collider;
      if (c?.isValid?.()) out.add(c);
    }
    ph.world.forEachCollider((c) => {
      const t = ph.tagOf(c);
      if (!t?.id) return;
      if ((t.kind === 'building' || t.kind === 'landmark') ? ids.has(t.id) : t.kind === 'storefront' && fronts.has(t.id)) out.add(c);
    });
    return (this.mine = [...out]);
  }

  set(inside: boolean, eyeInside: boolean) {
    this.inside = inside;
    if (this.hidden !== eyeInside) {
      this.draw(eyeInside);
      const cs = (this.ctx.services.env as unknown as { sun?: { cascades?: { dirty: boolean } | null } } | undefined)?.sun?.cascades;
      if (cs) cs.dirty = true;
    }
    if (inside === eyeInside) { this.restore(); this.street(false); return; }
    if (!this.off.length && !this.on.length) {
      if (inside) for (const c of this.colliders()) { if (c.isEnabled()) { c.setEnabled(false); this.off.push(c); } }
      else for (const c of this.took ?? this.colliders()) if (c.isValid() && !c.isEnabled()) { c.setEnabled(true); this.on.push(c); }
      if (this.off.length || this.on.length) refreshQueries(this.ctx.physics);
    }
    this.street(inside);
  }

  before() { this.restore(); }

  entered(eyeInside: boolean) {
    this.inside = true;
    this.restore();
    if (this.ctx.services.buildings?.isHidden?.(this.ids[0]) ?? eyeInside) { this.hidden = true; this.took = null; return; }
    this.draw(false);
    this.set(true, eyeInside);
  }

  left(eyeInside: boolean) {
    this.inside = false; this.thinned = false;
    this.restore();
    this.hidden = false;
    this.set(false, eyeInside);
  }

  private street(keep: boolean) {
    if (keep && outlook.thin) { this.thinned = true; thinOutdoors(false); }
    else if (!keep && this.thinned) {
      this.thinned = false;
      const h = this.d.hero;
      if (this.inside && h.here) lookOut(h.e, h.spec, h.here.l, (q) => !!h.got?.nodes.get(q.level)?.visible, this.ctx.services.vehicles?.all, this.ctx);
    }
  }
  follow() { if (this.inside && !this.hidden) this.street(true); }

  end(inside: boolean) {
    this.restore();
    if (this.hidden !== inside) this.draw(inside);
    this.inside = inside;
    this.street(false);
  }
}
