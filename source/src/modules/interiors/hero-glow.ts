import * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import type { WeatherParams } from '../render/weather.ts';
import { daylight, skyOf } from './hero-daylight.ts';

export class Panes {
  private made = new Map<THREE.Material, { m: THREE.MeshStandardMaterial; glow: THREE.Color }>();
  private ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  also: (() => void) | null = null;
  get any() { return this.made.size > 0 || !!this.also; }

  dress(mesh: THREE.Mesh, src: THREE.MeshStandardMaterial, own: (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial) {
    let p = this.made.get(src);
    if (!p) {
      const m = own(src), glow = m.emissive.clone();
      if (glow.r + glow.g + glow.b === 0) {
        if (m.emissiveMap) glow.setRGB(1, 1, 1);
        else { m.emissiveMap = m.map; glow.copy(m.color).multiplyScalar(0.6); m.emissiveIntensity = 1; }
      }
      this.made.set(src, (p = { m, glow }));
      this.update();
    }
    mesh.material = p.m;
  }

  update() {
    this.also?.();
    const env = this.ctx.services.env as (Ctx['services']['env'] & { host?: { state: { weather: WeatherParams } }; model?: { now: WeatherParams }; daylight?: { color: { r: number; g: number; b: number } } }) | undefined;
    const [r, g, b] = daylight(env?.sunDirection?.y ?? 0.6, env?.host?.state.weather ?? env?.model?.now ?? skyOf(env?.weather), env?.daylight?.color).day;
    for (const { m, glow } of this.made.values()) m.emissive.setRGB(glow.r * r, glow.g * g, glow.b * b);
  }
  dispose() { for (const { m } of this.made.values()) m.dispose(); this.made.clear(); }
}
