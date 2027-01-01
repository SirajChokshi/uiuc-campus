
type Any = any;

export function alignCascades(C: Any, every: number, reused: boolean) {
  const cycle: number[] | undefined = C?.cycle, phase: number[] | undefined = C?.phase;
  if (!cycle || !phase || typeof C.tick !== 'number' || !Number.isInteger(every) || every < 2) return false;
  const t = C.tick + 1;
  let moved = false;
  for (let i = 1; i < cycle.length; i++) {
    const e = cycle[i];
    if (!(e > 1) || e % every !== 0) continue;
    const at = (((t + e - phase[i]) % e) + e) % e;
    if (reused || at % every !== 0) continue;
    phase[i] = (phase[i] + 1) % e;
    if (C.slots?.[i]) C.slots[i].early = false;
    moved = true;
  }
  return moved;
}
