

interface Activities {
  readonly active?: object | null;
  readonly objective?: { readonly text?: string } | null;
  readonly enRoute?: boolean;
}

const ON_THE_WAY = new Set(['Head to the starting grid', 'Head to the meeting point', 'Lose the police to start', 'Get off the bus to start', 'Head outside to start', 'Finish the fight to start']);

export function onMission(A: Activities | null | undefined): boolean {
  if (!A?.active) return false;
  if (A.enRoute !== undefined) return !A.enRoute;
  const text = A.objective?.text;
  return !text || !ON_THE_WAY.has(text);
}
