import type { Any } from './api.ts';



const KEYS = ['beginRender', 'finishRender', 'clear'] as const;

export function spareCanvas(env: Any) {
  const stats = { spared: 0 };
  let joined: Any = null;

  const join = (rig: Any) => {
    const A = rig?.ahead, be = A?.r?.backend;
    if (!A || A === joined || typeof A.dry !== 'function' || !be?.isWebGPUBackend || KEYS.some((k) => typeof be[k] !== 'function')) return;
    joined = A;
    const dry = A.dry;
    A.dry = function (draw: () => void) {
      const was = KEYS.map((k) => be[k]), own = KEYS.map((k) => Object.hasOwn(be, k));
      const [begin, finish, clear] = was;
      be.beginRender = function (rc: Any) { if (rc.textures === null) { stats.spared++; return; } return begin.call(this, rc); };
      be.finishRender = function (rc: Any) { if (rc.textures !== null) return finish.call(this, rc); };
      be.clear = function (c: boolean, d: boolean, s: boolean, rc: Any = null) { if (rc === null) { stats.spared++; return; } return clear.call(this, c, d, s, rc); };
      try { return dry.call(this, draw); } finally {
        KEYS.forEach((k, i) => { if (own[i]) be[k] = was[i]; else delete be[k]; });
      }
    };
  };

  const furnish = env.furnish;
  if (typeof furnish === 'function') env.furnish = function (...a: Any[]) { const rig = furnish.apply(this, a); join(rig); return rig; };
  join(env.indoor);
  return stats;
}
