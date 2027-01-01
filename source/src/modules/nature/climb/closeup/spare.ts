import type * as THREE from 'three/webgpu';

interface Spare { maps: Map<THREE.Texture, number>; free: () => void; at: number; far: () => number }

export const KEEP = 10;

export class Spares {
  private list: Spare[] = [];

  add(maps: Map<THREE.Texture, number>, free: () => void, at: number, far: () => number) { this.list.push({ maps, free, at, far }); }

  bytes(shown: Map<THREE.Texture, number>) {
    const seen = new Set<THREE.Texture>();
    let n = 0;
    for (const s of this.list) for (const [t, b] of s.maps) if (!shown.has(t) && !seen.has(t)) { seen.add(t); n += b; }
    return n;
  }

  trim(now: number, room: number, shown: Map<THREE.Texture, number>, wanted?: (t: THREE.Texture) => boolean) {
    if (!this.list.length) return;
    const kept: Spare[] = [], due: Spare[] = [];
    for (const s of this.list) {
      let idle = false, asked = false;
      for (const t of s.maps.keys()) if (!shown.has(t)) { idle = true; if (wanted?.(t)) asked = true; }
      if (asked) due.push(s);
      else if (!idle || now - s.at > KEEP || !Number.isFinite(s.far())) s.free();
      else kept.push(s);
    }
    kept.sort((a, b) => a.far() - b.far());
    this.list = [...due, ...kept];
    while (this.list.length > due.length && this.bytes(shown) > room) this.list.pop()!.free();
  }
}
