import type { EnvService, RoomLight } from '../../../render/api.ts';
import type { FloorField } from '../../hifi-field.ts';
import type { HomeLight } from '../../hifi-shade.ts';
import type { HifiLight } from '../../hifi-spec.ts';

const lum = (r: number, g: number, b: number) => r * 0.2126 + g * 0.7152 + b * 0.0722;

export function roomLight(L: HomeLight, f: FloorField, i: number, floorY: number, origin: readonly [number, number, number], yaw: number, lights: HifiLight[]): RoomLight {
  const { glow, dark, floor, chroma } = L.live;
  const day = L.day.value as { x: number; y: number; z: number };
  const baked = (A: Float32Array, k: number, on: boolean, out: Float32Array, o: number) => {
    const r = A[k * 3], g = A[k * 3 + 1], b = A[k * 3 + 2];
    if (!on) { out[o] = r; out[o + 1] = g; out[o + 2] = b; return; }
    const l = lum(r, g, b), s = 1.15 / (l * 0.45 + 1);
    out[o] = (l + (r - l) * chroma) * s; out[o + 1] = (l + (g - l) * chroma) * s; out[o + 2] = (l + (b - l) * chroma) * s;
  };
  const G = f.G, S = L.switches;
  return {
    grid: G, origin, yaw, home: true, floorY: origin[1] + floorY,
    space: (k) => f.spaceAt(k),
    stamp: () => (L.on.value as number) * 1000 + (S ? S.flips * 7919 : 0) + (L.lamp.value as number) * 31 + (L.seen.value as number) * 10 + day.y * 3 + day.x + dark.x * 5 + dark.y,
    read(k, out) {
      const on = L.on.value as number, seen = L.seen.value as number, sw = S ? S.cell(i, k) : f.sw[k], off = sw * (1 - on);
      baked(f.day, k, f.measured(k, 'day'), out, 0);
      baked(f.lamp, k, f.measured(k, 'lamp'), out, 3);
      const night = lum(out[0], out[1], out[2]) * dark.x * off;
      out[0] = (out[0] * day.x + glow[0] * night) * seen;
      out[1] = (out[1] * day.y + glow[1] * night) * seen;
      out[2] = (out[2] * day.z + glow[2] * night) * seen;
      const gate = (1 - off) * (L.lamp.value as number) * L.lampShare(G.cx(k), G.cz(k), i) * seen, base = (1 - dark.y * off) * seen;
      for (let c = 0; c < 3; c++) { out[3 + c] *= gate; out[6 + c] = floor[c] * base; }
      out[9] = f.flow[k * 2]; out[10] = f.flow[k * 2 + 1];
    },
    fixtures: lights.filter((l) => !l.outdoor && !l.daylight && l.power > 0).map((l) => ({
      x: l.p[0], y: l.p[1], z: l.p[2], power: l.power,
      lit: () => (l.switchable ? (S ? +S.burns(l.room, l.p[0], l.p[2], i) : (L.on.value as number)) : 1) * L.lampShare(l.p[0], l.p[2], i),
    })),
  };
}

export class SharedLight {
  private made = new Map<number, RoomLight>();
  private held = false;
  private make: (i: number) => RoomLight | null;
  constructor(make: (i: number) => RoomLight | null) { this.make = make; }
  ahead(i: number) {
    if (this.made.has(i)) return false;
    const l = this.make(i);
    if (l) this.made.set(i, l);
    return !!l;
  }
  show(env: EnvService | undefined, i: number) {
    if (!env?.shareRoomLight || (i < 0 && !this.held)) return;
    let l = i < 0 ? null : this.made.get(i) ?? null;
    if (i >= 0 && !l && (l = this.make(i))) this.made.set(i, l);
    env.shareRoomLight(this, l);
    this.held = !!l;
  }
}
