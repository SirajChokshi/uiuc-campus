import { defineFeature } from '../../features.ts';
import { smooth } from '../../weather.ts';
import { skyNow, type SkyNow } from './model.ts';

export interface HomeSkyApi {
  enabled: boolean;
  now(): SkyNow;
  open(x: number, y: number, z: number): number;
  fast(): boolean;
  readonly homes: Set<object>;
  tell(gain: number): void;
}

export default defineFeature({
  name: 'homesun-sky',
  order: 60,
  on: ['low', 'medium', 'high', 'ultra'],
  create(h) {
    let gain = 1, asked = -9;
    const api: HomeSkyApi = {
      enabled: true,
      homes: new Set(),
      now() {
        const d = h.env.sunDirection, D = h.env.daylight, other = h.shared.roomsbounce;
        return skyNow([d.x, d.y, d.z], h.state.weather, D ? [D.color.r, D.color.g, D.color.b] : [1, 1, 1], D?.level ?? 1, !!other && other.enabled !== false);
      },
      open(x, y, z) {
        const d = h.env.sunDirection, own = h.state.building ?? h.ctx.geo.buildingAt(x, z);
        let open = 1;
        for (let t = 4; t < 32; t *= 1.4) {
          const b = h.ctx.geo.buildingAt(x + d.x * t, z + d.z * t);
          if (b && b.id !== own?.id) open = Math.min(open, 1 - smooth(-1, 3, b.baseY + b.height - (y + Math.max(d.y, 0.05) * t)));
        }
        return open;
      },
      tell(g) { gain = g; asked = h.ctx.time; },
      fast: () => h.state.fast,
    };
    h.shared.homesunSky = api;
    const live = () => api.enabled && h.ctx.time - asked < 0.5;
    const other = h.shared.homesunBalance;
    if (other?.report) {
      const report = other.report.bind(other);
      other.report = (o: object, r: { gain: number } | null) => { if (r && live()) r.gain *= gain; report(o, r); };
    }
    return {};
  },
});
