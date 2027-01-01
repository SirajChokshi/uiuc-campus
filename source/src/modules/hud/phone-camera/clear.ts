
interface Thing { name: string; visible: boolean; layers?: { mask: number }; children: readonly Thing[] }

const GROUPS = new Set(['activities']);
const MESHES = new Set(['veo_chevrons', 'veo_pins']);

export function clearMarkers(scene: Thing | undefined): () => void {
  const undo: (() => void)[] = [];
  for (const o of scene?.children ?? []) {
    if (GROUPS.has(o.name) && o.visible) { o.visible = false; undo.push(() => { o.visible = true; }); }
    else if (MESHES.has(o.name) && o.layers) { const l = o.layers, m = l.mask; l.mask = 0; undo.push(() => { l.mask = m; }); }
  }
  return () => { for (const f of undo.splice(0)) f(); };
}
