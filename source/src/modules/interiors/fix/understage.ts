const VAGUE = /^(?:|other|unknown|misc|miscellaneous)$/i;
const PIT = /\b(?:orchestra|band|music) pit\b/i;
const WORKS = /\b(?:under[- ]?stage|trap room|stage lift|fly ?loft|fly ?tower|backstage)\b/i;

export function stageKind(kind: string, name: unknown): string {
  if (!VAGUE.test(kind.trim()) || typeof name !== 'string') return kind;
  if (PIT.test(name)) return 'rehearsal_room';
  return WORKS.test(name) ? 'storage' : kind;
}
