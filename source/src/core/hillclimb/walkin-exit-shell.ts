
export const exitShell = {
  follow: null as (() => void) | null,
  also: new Set<() => void>(),
  restore: null as (() => void) | null,
  whole: false,
};
