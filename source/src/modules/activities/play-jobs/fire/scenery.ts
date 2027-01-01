import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import { prop } from '../../packs/jobs/props.ts';
import type { Call, Form } from './api.ts';

export type PropForm = Form | 'cone' | 'chair' | 'hydrant';
const MODELS: Partial<Record<PropForm, string[]>> = {
  dumpster: ['prop_sl_dumpster_green', 'prop_sl_dumpster_brown', 'prop_sl_dumpster_blue', 'prop_dumpster'],
  bin: ['prop_wheelie_bin', 'prop_trash_can_tailgate_recycling'],
  grease: ['prop_sl_grease'],
  gas: ['prop_sl_gas_bank'],
  grill: ['prop_grill_park_charcoal'],
  table: ['prop_table_picnic_wood'],
  transformer: ['prop_sl_transformer', 'prop_utility_box'],
  cone: ['prop_traffic_cone'],
  chair: ['prop_chair_adirondack'],
  hydrant: ['prop_fire_hydrant'],
};
const FALLBACK: Partial<Record<PropForm, string>> = { dumpster: 'skip', hydrant: 'hydrant' };

const load = (ctx: Ctx, id: string) => { if (ctx.assets?.get?.(id)) ctx.assets.gltf(id, 1).catch(() => null); };
export function preload(ctx: Ctx, calls: readonly Call[]) {
  const ids = new Set(MODELS.hydrant);
  for (const c of calls) for (const s of [...c.recipe.spots, ...(c.decor ?? [])] as { form: Form; model?: string }[]) {
    if (s.model) ids.add(s.model);
    for (const id of MODELS[s.form] ?? []) ids.add(id);
  }
  for (const c of calls) for (const d of [...(c.extra?.vehicle?.dress ?? []), ...(c.recipe.extra?.dressing ?? [])] as { model?: string }[]) if (d.model) ids.add(d.model);
  for (const id of ids) load(ctx, id);
}

export function model(ctx: Ctx, form: PropForm, pick: number, id?: string): THREE.Object3D {
  const g = new THREE.Group();
  g.name = `jobs-${form}`;
  const ids = (MODELS[form] ?? []).filter((m) => ctx.assets?.get?.(m));
  const use = id && ctx.assets?.get?.(id) ? id : ids[Math.abs(Math.floor(pick)) % (ids.length || 1)];
  const spare = () => { const f = FALLBACK[form]; if (f) g.add(prop(f, false)); };
  if (!use) { spare(); return g; }
  ctx.assets.model(use, 1).then((o) => { if (o) g.add(o); else spare(); }, spare);
  return g;
}

export const FLAMES: Record<Form, [number, number]> = {
  window: [2.4, 0.7], door: [2.6, 0.8], roof: [3.4, 1.4], car: [2.3, 0.6], tank: [1.5, 0.4], dumpster: [2.8, 0.8],
  bin: [2, 0.4], grease: [2, 0.5], gas: [1.8, 0.5], grill: [2.2, 0.4], table: [2.4, 0.8], transformer: [2, 0.5],
};
export const flameOf = (f: Form): [number, number] => FLAMES[f] ?? [2.4, 0.7];
