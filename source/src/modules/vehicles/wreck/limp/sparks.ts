import type { FxEmitter, FxEmitterOpts, FxService } from '../../../fx/api.ts';

const MOST = 6;

class Jet {
  readonly at = { x: 0, y: 0, z: 0 };
  readonly dir = { x: 0, y: 1, z: 0 };
  readonly velocity = { x: 0, y: 0, z: 0 };
  e: FxEmitter | null = null;
  owner: object | null = null;
  corner = 0;
  seen = false;
}

export class Sparks {
  private jets: Jet[] = [];
  private fx: FxService | null = null;

  throw(fx: FxService, owner: object, corner: number, x: number, y: number, z: number, vx: number, vz: number, ox: number, oz: number, k: number) {
    if (fx !== this.fx) { this.clear(); this.fx = fx; }
    let j: Jet | undefined, free: Jet | undefined;
    for (let i = 0; i < this.jets.length; i++) {
      const q = this.jets[i];
      if (q.owner === owner && q.corner === corner) { j = q; break; }
      if (!q.owner && !free) free = q;
    }
    if (!j) {
      j = free;
      if (!j) { if (this.jets.length >= MOST) return; this.jets.push((j = new Jet())); }
      j.owner = owner; j.corner = corner;
      const own = j;
      if (!j.e) {
        const o: FxEmitterOpts & { power: number } = { rate: 240, scale: 1.1, power: 0.5, dir: j.dir, velocity: j.velocity };
        j.e = fx.emit('sparks', () => (own.owner ? own.at : null), o);
      }
    }
    j.seen = true;
    j.at.x = x; j.at.y = y; j.at.z = z;
    j.velocity.x = vx * 0.8; j.velocity.z = vz * 0.8;
    const sp = Math.hypot(vx, vz) || 1;
    j.dir.x = -vx / sp + ox * 0.6; j.dir.y = 0.6; j.dir.z = -vz / sp + oz * 0.6;
    j.e!.strength = k;
  }

  sweep() {
    for (let i = 0; i < this.jets.length; i++) {
      const j = this.jets[i];
      if (!j.seen && j.owner) { j.owner = null; j.e!.strength = 0; }
      j.seen = false;
    }
  }

  drop(owner: object) { for (const j of this.jets) if (j.owner === owner) { j.owner = null; j.e!.strength = 0; } }
  clear() { for (const j of this.jets) j.e?.stop(); this.jets = []; this.fx = null; }
}
