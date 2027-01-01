import type { Any } from './api.ts';
import type { GlCore, GlExtension, GlSubmit } from './gl-api.ts';
import { makeCulled, type CullKit } from './gl-cull.ts';

const found = import.meta.glob<Any>(['./glcull-core.ts', './glcull-prep.ts', './glcull-tiers.ts', './glcull-merge.ts']);
const own = './glcull-merge.ts' in found;
const load = (name: string): Promise<Any> | null => found[`./${name}.ts`]?.() ?? null;

export async function prepareJoined(e: GlExtension, gl: GlCore, planned: boolean) {
  const [core, prep, tiers] = e.name === 'glcull' && !own && !(e as Any).packs ? await Promise.all([load('glcull-core'), load('glcull-prep'), load('glcull-tiers')]) : [];
  if (!core?.Culler || !prep?.prepStatic || !tiers?.reachOf) { await e.prepare?.(gl); return; }
  const was = new Map<Any, number | undefined>();
  for (const L of gl.layers) for (const c of ((L.cells ?? []) as Any[])) was.set(c, c.reach);
  await e.prepare?.(gl);
  const S = gl.shared.glcullCfg;
  if (!S) return;
  gl.shared.glCullKit = { core, prep, tiers } satisfies CullKit;
  gl.config.more.thin = { ...gl.config.more.thin, heroes: 1, facades: false };
  if (!planned) return;
  for (const L of gl.layers) for (const c of (L.cells ?? []) as Any[]) {
    const r = was.get(c) ?? 400, want = tiers.reachOf(S, L.name, { ...c, reach: r });
    c.reach = want < r ? want : was.get(c);
  }
}

export function cullJoined(e: GlExtension, gl: GlCore, fallback: () => GlSubmit): GlSubmit {
  return e.name === 'glcull' && gl.shared.glCullKit ? makeCulled(gl, gl.shared.glCullKit) : e.cull!(gl, fallback);
}
