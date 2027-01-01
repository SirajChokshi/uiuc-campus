export const homeLeave: { chosen?: () => void } = {};

export function leavingHome<T>(go: () => T): T {
  homeLeave.chosen?.();
  return go();
}
