interface P { x: number; y: number; z: number }

export function blocksView(cam: P, f: P, p: P, was: boolean) {
  if (cam.y - p.y > 4 || cam.y < p.y - 0.5) return false;
  const slack = was ? 0.15 : 0, ox = p.x - cam.x, oz = p.z - cam.z;
  if (Math.hypot(ox, oz) < 0.75 + slack && cam.y < p.y + 2.1) return true;
  const dx = f.x - cam.x, dz = f.z - cam.z, l2 = dx * dx + dz * dz;
  if (l2 < 0.25) return false;
  const t = (ox * dx + oz * dz) / l2;
  if (t <= 0 || t > 0.75) return false;
  const y = cam.y + (f.y + 1.3 - cam.y) * t - p.y;
  if (y > 1.85 + slack) return false;
  return Math.hypot(ox - dx * t, oz - dz * t) < 0.3 + 0.15 * t + slack;
}

interface Body { object: { visible: boolean } }
interface Walker { position: P; dist: number; view: unknown }
interface Crowd { agents: readonly Walker[]; focus: P }
interface Soft<B extends Body> { readonly any: boolean; begin(): void; hides(a: Walker, c: B): boolean; keep(a: Walker, c: B, hide: boolean, dt: number): void; end(dt: number): void }

export function clearView<S extends Crowd, B extends Body = Body>(view: { update(sim: S, dt: number): void }, cam: P, soft?: Soft<B>) {
  const update = view.update.bind(view);
  if (soft) {
    view.update = (sim, dt) => {
      update(sim, dt);
      soft.begin();
      for (const a of sim.agents) {
        if (a.dist > 12) continue;
        const c = (a.view as { full: B | null } | null)?.full;
        if (!c || c.object.visible) continue;
        const hide = blocksView(cam, sim.focus, a.position, soft.any && soft.hides(a, c));
        if (hide || soft.any) soft.keep(a, c, hide, dt); else c.object.visible = true;
      }
      if (soft.any) soft.end(dt);
    };
    return;
  }
  let hidden = new Set<Body>(), next = new Set<Body>();
  view.update = (sim, dt) => {
    update(sim, dt);
    for (const a of sim.agents) {
      if (a.dist > 12) continue;
      const c = (a.view as { full: Body | null } | null)?.full;
      if (!c || c.object.visible) continue;
      if (blocksView(cam, sim.focus, a.position, hidden.has(c))) next.add(c);
      else c.object.visible = true;
    }
    [hidden, next] = [next, hidden]; next.clear();
  };
}
