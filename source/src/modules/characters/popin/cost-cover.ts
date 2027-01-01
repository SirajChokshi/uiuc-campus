
import type * as THREE from 'three/webgpu';
import { occlusion } from '../../../core/occlusion.ts';
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';
import { hushMesh, unhush } from '../../../core/popin/cost-ready.ts';
import type { Choice } from '../crowds/close.ts';
import type { Member } from '../roster.ts';

export const PATIENCE = 60;
export const UNSEEN = 3;
const CARRIED = 0.5;

interface Wait { body: THREE.Object3D; born: number; met: number; asked: number }

export class Cover {
  private of: Member | null = null;
  private frame = -9;
  private full: Choice | null = null;
  private body: THREE.Object3D | null = null;
  private wait: Wait | null = null;
  private carried = false;

  recall(G: Covers, m: Member) {
    if (this.of === m) return;
    const at = m.id?.detail?.at;
    this.carried = at !== undefined && G.time() - at < CARRIED;
  }

  pick(G: Covers, m: Member, next: Choice, body: THREE.Object3D, holder: THREE.Object3D): Choice | null {
    const pace = G.pace();
    if (!pace) return next;
    const now = pace.frames, same = this.of === m, recent = same ? now - this.frame <= 1 : this.carried;
    if (!same) this.take(null, null);
    this.of = m; this.frame = now;
    if (body === this.body) { this.full = next; this.wait = null; return next; }
    if (!recent || G.ready(body, pace) || !this.holds(G, body, holder, now)) { this.wait = null; G.drop(body); return this.take(next, body); }
    const was = this.full;
    if (was && m.model!.lods.get(was.level) === was.pieces) return was;
    return this.take(null, null);
  }

  batched(G: Covers, m: Member, seen: boolean) {
    const pace = G.pace();
    if (!pace) return;
    this.of = seen ? m : null; this.frame = pace.frames;
    this.full = this.body = this.wait = null;
  }

  private take(full: Choice | null, body: THREE.Object3D | null) { this.full = full; this.body = body; return full; }

  private holds(G: Covers, body: THREE.Object3D, holder: THREE.Object3D, now: number) {
    let w = this.wait;
    if (!w || w.body !== body || now - w.asked > 1) {
      if (G.hidden(holder)) return false;
      w = this.wait = { body, born: now, met: now, asked: now }; G.stats.held++;
    }
    w.asked = now;
    if (now - w.born > PATIENCE || now - w.met > UNSEEN) { G.stats.gaveUp++; return false; }
    G.stats.frames++;
    G.submit(w, holder);
    return true;
  }
}

export class Covers {
  readonly stats = { held: 0, frames: 0, gaveUp: 0 };
  private find: () => Pacing | undefined;
  private found: Pacing | undefined;
  private ahead: Wait[] = [];
  readonly time: () => number;
  private cam: THREE.Camera;
  private note = () => {
    const pace = this.found!;
    for (const w of this.ahead) for (const o of w.body.children) if (pace.waited(o)) { w.met = pace.frames; break; }
  };

  constructor(renderer: object, cam: THREE.Camera, time: () => number, find = () => pacingOf(renderer)) { this.find = find; this.cam = cam; this.time = time; }

  hidden(holder: THREE.Object3D) {
    const e = holder.matrixWorld.elements, x = e[12], y = e[13], z = e[14];
    return !!occlusion(this.cam)?.hidesBox(x - 0.6, y, z - 0.6, x + 0.6, y + 2, z + 0.6);
  }

  pace() {
    if (!this.found && (this.found = this.find())) this.found.follow(this.note);
    return this.found?.pacing ? this.found : null;
  }

  ready(body: THREE.Object3D, pace: Pacing) {
    const parts = body.children;
    for (let i = 0; i < parts.length; i++) {
      const o = parts[i] as THREE.Mesh;
      if (!pace.drew(o) && o.visible && (o.material as THREE.Material).visible !== false) return false;
    }
    return true;
  }

  submit(w: Wait, holder: THREE.Object3D) {
    for (const o of w.body.children) hushMesh(o as THREE.Mesh);
    holder.add(w.body); w.body.updateMatrixWorld(true);
    this.ahead.push(w);
  }

  begin() {
    if (!this.ahead.length) return;
    for (const w of this.ahead) this.drop(w.body);
    this.ahead.length = 0;
  }

  drop(g: THREE.Object3D) {
    if (!this.ahead.length || !this.ahead.some((w) => w.body === g)) return;
    g.removeFromParent();
    for (const o of g.children) unhush(o as THREE.Mesh);
  }
}
