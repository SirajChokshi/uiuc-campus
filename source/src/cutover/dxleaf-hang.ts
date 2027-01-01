
import { pacingOf } from '../core/pipelines.ts';
import { triCount } from '../modules/interiors/hillclimb/walkin-leaf-cut.ts';
import type { Any } from './api.ts';

export const shutDrawn = (c: Any) => !c.cut || (c.now ? c.src.geometry === c.was : !!c.src.visible);

export class Hang {
  private rig: Any;
  private stats: { rehung: number };
  private was: { hang: Any; sync: Any; drop: Any };
  private mine: { hang: Any; sync: Any; drop: Any };
  private swapped = new Map<Any, Any>();
  private hid = new Set<Any>();
  private culled: Any[] = [];
  private renderer: Any;
  private more: () => Any[];

  constructor(rig: Any, sync: Any, renderer: Any, more: () => Any[], stats: { rehung: number }) {
    this.rig = rig; this.stats = stats; this.renderer = renderer; this.more = more;
    this.was = { hang: rig.hang, sync, drop: rig.drop };
    this.mine = { hang: (paced?: Any) => this.hang(paced), sync: () => this.sync(), drop: () => this.drop() };
    rig.hang = this.mine.hang; rig.sync = this.mine.sync; rig.drop = this.mine.drop;
  }

  get syncOf() { return this.mine.sync; }
  get dropOf() { return this.mine.drop; }

  private hang(paced?: Any) {
    const rig = this.rig;
    if (rig.hung || rig.dead) return this.was.hang.call(rig, paced);
    if (!this.was.hang.call(rig, paced)) {
      for (const c of rig.cuts as Any[]) {
        if (!c.src.parent) { this.back(); return false; }
        if (!c.src.visible) { this.hid.add(c.src); c.src.visible = true; }
        if (c.src.geometry === c.was) continue;
        if (c.now && triCount(c.src.geometry) !== triCount(c.was)) { this.back(); return false; }
        this.swapped.set(c, c.src.geometry);
        c.src.geometry = c.was;
      }
      if (!this.was.hang.call(rig, paced)) { this.back(); return false; }
      this.stats.rehung++;
    }
    const P = this.renderer && pacingOf(this.renderer);
    if (P) {
      for (const t of rig.twins as Any[]) if (P.drew(t.src)) P.pass(t.m);
      for (const t of this.more()) if (P.drew(t.src)) P.pass(t.m);
    }
    for (const t of rig.twins as Any[]) if (t.leaf >= 0 && t.m.frustumCulled) { t.m.frustumCulled = false; this.culled.push(t.m); }
    return true;
  }

  private sync() {
    const rig = this.rig;
    if (rig.paced && rig.k > 0) rig.waited = Math.max(rig.waited, 6);
    this.was.sync.call(rig);
    this.keep();
  }

  keep() {
    const rig = this.rig;
    if (!rig.hung || rig.k <= 0) return;
    for (const c of rig.cuts as Any[]) {
      if (!shutDrawn(c)) continue;
      rig.trim(c);
      this.stats.rehung++;
    }
    if (!rig.dressed) for (const t of rig.twins as Any[]) if (t.leaf >= 0 && !t.m.visible) t.m.visible = true;
  }

  private back() {
    for (const [c, g] of this.swapped) if (c.src.geometry === c.was) c.src.geometry = g;
    for (const o of this.hid) o.visible = false;
    for (const m of this.culled) m.frustumCulled = true;
    this.swapped.clear(); this.hid.clear(); this.culled.length = 0;
  }

  private drop() { this.was.drop.call(this.rig); this.back(); }

  dispose() {
    for (const k of ['hang', 'sync', 'drop'] as const) if (this.rig[k] === this.mine[k]) this.rig[k] = this.was[k];
    const rig = this.rig;
    if (rig.hung && (this.swapped.size || this.hid.size)) rig.drop();
    this.back();
  }
}
