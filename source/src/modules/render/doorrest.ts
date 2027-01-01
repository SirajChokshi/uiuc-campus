import type { N } from './tsl.ts';




const NEVER = {};

const reads = (bg: N, lost: Set<N>) => bg.bindings.some((b: N) => b.isSampledTexture && lost.has(b._texture));

function settled(bg: N, maps: N, lost: Set<N>) {
  for (const b of bg.bindings) {
    if (!b.isSampledTexture) continue;
    const t = b._texture, next = b.textureNode ? b.textureNode.value : t;
    if (!t || next !== t || !maps.has(t)) return false;
    const d = maps.get(t);
    if (!d.initialized || d.isDefaultTexture) return false;
    if (!lost.has(t) && (d.version !== t.version || b.version !== t.version || b.generation !== d.generation)) return false;
  }
  return true;
}

function owe(ro: N) {
  const m = ro._monitor;
  if (!m || m.hasNode || m.hasAnimation) return;
  const d = m.renderObjects?.get?.(ro);
  if (d) d.outputTarget = NEVER;
}

export function rebind(r: N, lost: Set<N>, now: boolean) {
  const maps = r._textures, binds = r._bindings, be = r.backend;
  if (!lost.size) return;
  const readers = new Set<N>();
  for (const x of lost) if (maps.has(x)) for (const bg of maps.get(x).bindGroups ?? []) readers.add(bg);
  const users: N[] = [];
  for (const ro of r._objects?._renderObjects ?? []) {
    let hit = false;
    for (const bg of ro._bindings ?? []) if (readers.has(bg) || reads(bg, lost)) { readers.add(bg); hit = true; }
    if (hit) users.push(ro);
  }
  const later = new Set<N>();
  for (const bg of readers) {
    if (!binds.has(bg)) continue;
    const d = be.get(bg), at = now && settled(bg, maps, lost);
    d.groups = d.versions = undefined;
    for (const b of bg.bindings) {
      if (b.isSampledTexture && lost.has(b._texture)) b.reset?.();
      if (b.groupNode && b.groupNode.updateType !== 'object') b.groupNode.needsUpdate = true;
    }
    if (at) binds._update(bg, [bg]); else later.add(bg);
  }
  if (later.size) for (const ro of users) if (ro._bindings.some((bg: N) => later.has(bg))) owe(ro);
}
