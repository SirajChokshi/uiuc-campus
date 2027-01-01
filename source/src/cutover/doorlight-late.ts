import type * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';



const filled = (o: Any): boolean => !!o && (o.isMesh === true || (o.children ?? []).some(filled));

export function surveyed(I: Any, value: Any, run: () => void) {
  const d = Object.getOwnPropertyDescriptor(I, 'authoredSurvey');
  if (d && !d.configurable) { run(); return; }
  Object.defineProperty(I, 'authoredSurvey', { configurable: true, get: () => value });
  try { run(); } finally { if (d) Object.defineProperty(I, 'authoredSurvey', d); else delete I.authoredSurvey; }
}

export class LateModel {
  readonly stats = { lent: 0, waited: 0 };
  roots: () => readonly THREE.Object3D[] = () => [];
  private ctx: Ctx;
  private seen = '';
  constructor(ctx: Ctx) { this.ctx = ctx; }

  forget() { this.seen = ''; }

  private find(I: Any, id: string, name: string): Any {
    const named = (o: Any) => o?.name === name;
    const root = this.roots().find(named);
    if (root) return root;
    const h = I.heroes?.get?.(id);
    if (h?.spec?.id === id) return h.got?.group ?? h.loaded?.group ?? null;
    return I.heroInteriors?.find((q: Any) => q.id === id)?.object ?? null;
  }

  run(run: () => void) {
    const S: Any = this.ctx.services, I: Any = S.interiors, h = S.env?.host;
    if (h && !h.shared?.hallView) { run(); return; }
    const at = !h || h.state?.indoors ? I?.inside : null, s = at ? I.authoredSurvey : null;
    if (!s?.inside) { this.seen = ''; run(); return; }
    const key = `${s.id}|${at.level}`;
    if (key === this.seen) { run(); return; }
    const kids = this.ctx.scene.children, name = `authored:${s.id}`;
    const there = kids.find((o) => o.name === name);
    if (there && filled(there)) { this.seen = key; run(); return; }
    const model = there ? null : this.find(I, s.id, name);
    if (!filled(model)) {
      this.seen = ''; this.stats.waited++;
      surveyed(I, null, run);
      return;
    }
    this.seen = key; this.stats.lent++;
    const stand: Any = model.name === name ? model : { name, traverse: (f: Any) => model.traverse(f) };
    kids.push(stand);
    try { run(); } finally { const i = kids.lastIndexOf(stand); if (i >= 0) kids.splice(i, 1); }
  }
}
