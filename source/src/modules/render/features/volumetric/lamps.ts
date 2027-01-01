import * as THREE from 'three/webgpu';
import type { Host } from '../../features.ts';
import { BIN_LIGHTS } from '../../light-bins.ts';
import type { Shelter } from '../../shelter.ts';
import { T, type N } from '../../tsl.ts';
import { GlowTiles } from './glow-tiles.ts';

interface Found { x: number; y: number; z: number; range: number; r: number; g: number; b: number; away: number }

export class GlowLamps {
  readonly P: N;
  readonly C: N;
  readonly count: N = T.uniform(0, 'int');
  readonly tiles: GlowTiles | null;
  private pos: THREE.Vector4[];
  private col: THREE.Vector4[];
  private found: Found[] = [];
  private store: Found[] = [];
  private eye = new THREE.Vector3();
  private fwd = new THREE.Vector3();

  constructor(most: number, cull = false) {
    this.pos = Array.from({ length: most }, () => new THREE.Vector4());
    this.col = Array.from({ length: most }, () => new THREE.Vector4());
    const table = cull && most <= BIN_LIGHTS ? [...this.pos, ...Array.from({ length: GlowTiles.ROWS }, () => new THREE.Vector4())] : this.pos;
    this.tiles = table === this.pos ? null : new GlowTiles(table, most);
    this.P = T.uniformArray(table, 'vec4');
    this.C = T.uniformArray(this.col, 'vec4');
  }

  private add(x: number, y: number, z: number, range: number, r: number, g: number, b: number) {
    if (!Number.isFinite(x + y + z + r + g + b) || Math.max(r, g, b) < 1e-3) return;
    x -= this.eye.x; y -= this.eye.y; z -= this.eye.z;
    range = range > 1.5 && range < 500 ? Math.min(range, 40) : 22;
    if (x * this.fwd.x + y * this.fwd.y + z * this.fwd.z < -range * 0.6) return;
    const l = (this.store[this.found.length] ??= {} as Found);
    Object.assign(l, { x, y, z, range, r: Math.max(r, 0), g: Math.max(g, 0), b: Math.max(b, 0), away: Math.hypot(x, y, z) });
    this.found.push(l);
  }

  gather(h: Host, gain: number, dry = 1): number {
    this.found.length = 0;
    this.count.value = 0;
    if (gain <= 0) { this.tiles?.fill(h.ctx.camera, this.pos, 0); return 0; }
    const cam = h.ctx.camera;
    this.eye.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(this.fwd);
    const shared = h.shared.lamps;
    if (Array.isArray(shared?.pos) && Array.isArray(shared.col) && typeof shared.count === 'function') {
      const n = Math.min(Math.floor(shared.count()) || 0, shared.pos.length, shared.col.length);
      for (let i = 0; i < n; i++) {
        const p = shared.pos[i], c = shared.col[i];
        if (p && c) this.add(p.x, p.y, p.z, p.w, c.x, c.y, c.z);
      }
    } else {
      const slots = (h.lamps as N)?.slots;
      const ease = h.shared?.haloEase;
      if (Array.isArray(slots)) for (const s of slots) {
        const L = s?.light, I = ease ? L?.intensity * ease.gain(s) : L?.intensity, p = L?.position, c = L?.color;
        if (p && c && I > 0 && !s.lamp?.indoors && !s.lamp?.down) this.add(p.x, p.y, p.z, L.distance, c.r * I, c.g * I, c.b * I);
      }
      h.shared?.keptLamps?.glow(this.found, this.eye, this.fwd, this.pos.length);
    }
    const list = this.found;
    let edge = Infinity;
    if (list.length > this.pos.length) {
      list.sort((a, b) => a.away - b.away);
      edge = list[this.pos.length].away;
      list.length = this.pos.length;
    }
    const cover = dry < 1 ? (h.shared.shelter as Shelter | undefined)?.grid : undefined;
    list.forEach((l, i) => {
      const ref2 = Math.max(1, l.range / 3) ** 2, top = Math.max(l.r, l.g, l.b) / ref2;
      const fade = Math.min(1, (edge - l.away) / 12) / (1 + (l.away / 90) ** 2);
      const roofed = cover?.covers(l.x + this.eye.x, l.y + this.eye.y, l.z + this.eye.z);
      const k = ((gain / ref2) * Math.min(1, 1.6 / top)) * fade * (roofed ? dry : 1);
      this.pos[i].set(l.x, l.y, l.z, Math.min(Math.max(l.range * 0.28, 2.5), 7.5));
      this.col[i].set(l.r * k, l.g * k, l.b * k, 0);
    });
    this.tiles?.fill(cam, this.pos, list.length);
    return (this.count.value = list.length);
  }
}
