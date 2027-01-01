import type { StandIn } from '../core/seamless/tripnow-ahead.ts';
import type { Any } from './api.ts';
import { under } from './exitwarm-find.ts';

export function likeHome(s: StandIn): Any {
  const h: Any = s.home, model: Any = s.model, root: Any = s.root;
  const node = (n?: string) => (n ? model.getObjectByName(n) : undefined);
  const levels = (h.spec?.floors ?? []).flatMap((f: Any) => { const o = node(f.node); return o ? [{ s: f, o }] : []; });
  const leaves = (h.spec?.doors ?? []).flatMap((d: Any) => { const o = node(d.node); return o ? [{ o }] : []; });
  if (h.group) root.traverse((o: Any) => { if (o.isMesh) under.set(o, h.group); });
  return { model, spec: h.spec, entrances: h.entrances, levels, leaves };
}
