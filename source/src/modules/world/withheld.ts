
import type { Object3D } from 'three/webgpu';
import type { RAPIER } from '../../core/physics.ts';
import type { Breakable } from './api.ts';

interface Piece extends Breakable { down: boolean; withheld?: boolean; cols: { c: RAPIER.Collider }[] }
interface Taken { view?: Object3D; restore(): void }
interface Hold { n: number; f: Taken; shown: boolean }

const stands = (p: Piece) => p.cols.some((o) => o.c.isValid());

export class Withheld<P extends Piece> {
  private keys = new Map<string, P>();
  private holds = new Map<P, Hold>();
  private take: (p: P) => Taken | null;

  constructor(take: (p: P) => Taken | null) { this.take = take; }

  know(p: P) {
    const k = p.key ?? p.id, was = this.keys.get(k);
    if (was !== p && !(was && this.holds.has(was))) this.keys.set(k, p);
  }

  find(key: string): P | undefined {
    const p = this.keys.get(key);
    return p && (p.down || stands(p)) ? p : undefined;
  }

  withhold(p: P): (() => void) | null {
    let h = this.holds.get(p);
    if (!h) {
      if (p.down || !stands(p)) return null;
      const f = this.take(p);
      if (!f) return null;
      h = { n: 0, f, shown: f.view?.visible ?? true };
      if (f.view) f.view.visible = false;
      this.holds.set(p, h);
      p.down = p.withheld = true;
      for (const { c } of p.cols) if (c.isValid()) c.setEnabled(false);
    }
    const mine = h;
    mine.n++;
    let done = false;
    return () => {
      if (done || this.holds.get(p) !== mine) return;
      done = true;
      if (!--mine.n) this.end(p);
    };
  }

  end(p: P): boolean {
    const h = this.holds.get(p);
    if (!h) return false;
    this.holds.delete(p);
    p.down = p.withheld = false;
    for (const { c } of p.cols) if (c.isValid()) c.setEnabled(true);
    if (h.f.view) h.f.view.visible = h.shown;
    h.f.restore();
    return true;
  }
}
