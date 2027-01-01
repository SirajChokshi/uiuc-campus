import type { NpcOptions, PedestriansService } from '../../../pedestrians/api.ts';

export type Spawners = Partial<Pick<PedestriansService, 'spawnActor' | 'spawnNpc'>>;

export function asking<T>(peds: Spawners | null | undefined, ask: <O extends NpcOptions>(o: O | undefined) => O | undefined, make: () => T): T {
  if (!peds) return make();
  const actor = peds.spawnActor, npc = peds.spawnNpc, ownActor = Object.hasOwn(peds, 'spawnActor'), ownNpc = Object.hasOwn(peds, 'spawnNpc');
  const withActor = actor && ((at: Parameters<typeof actor>[0], yaw: number, o?: Parameters<typeof actor>[2]) => actor.call(peds, at, yaw, ask(o)));
  const withNpc = npc && ((at: Parameters<typeof npc>[0], yaw: number, o?: NpcOptions) => npc.call(peds, at, yaw, ask(o)));
  try {
    if (withActor) peds.spawnActor = withActor;
    if (withNpc) peds.spawnNpc = withNpc;
  } catch { return make(); }
  try { return make(); } finally {
    if (withActor && peds.spawnActor === withActor) { if (ownActor) peds.spawnActor = actor; else delete peds.spawnActor; }
    if (withNpc && peds.spawnNpc === withNpc) { if (ownNpc) peds.spawnNpc = npc; else delete peds.spawnNpc; }
  }
}
