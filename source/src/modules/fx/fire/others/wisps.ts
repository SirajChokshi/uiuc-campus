import type { Fire } from '../api.ts';
import type { FireLayer } from '../layer.ts';
import type { PuffPool } from '../smoke/pool.ts';

const small = new Map<Fire, number>();

export function keepSmall(fire: Fire, most: number) { small.set(fire, most); }

export function shrinkPuffs(layers: readonly FireLayer[]) {
  if (!small.size) return;
  for (const f of small.keys()) if (!f.alive) small.delete(f);
  const layer = layers.find((l) => (l as FireLayer & { pool?: PuffPool }).pool?.src) as (FireLayer & { pool: PuffPool; srcs?: { id: number }[] }) | undefined;
  if (!layer?.srcs) return;
  const { pool, srcs } = layer, p = pool.f;
  for (const [f, most] of small) {
    const k = srcs.findIndex((s) => s.id === f.id);
    if (k < 0) continue;
    for (let j = 0; j < pool.count; j++) {
      const i = pool.order[j];
      if (pool.src[i] !== k) continue;
      if (p.s0[i] > most) {
        const r = most / p.s0[i];
        p.s0[i] *= r; p.s1[i] *= r; p.size[i] *= r;
        p.ox[i] *= r; p.oz[i] *= r; p.vx[i] *= r; p.vz[i] *= r;
        p.rise[i] *= 0.5 + r * 0.5;
      }
      if (p.steam[i] > 0 && p.life[i] > 1.5) p.life[i] = Math.max(1.5, p.age[i] + 0.3);
    }
  }
}
