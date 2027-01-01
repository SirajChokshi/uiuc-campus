export const SIDE = 'destination';
export const markKind = (at: unknown) => (typeof at === 'function' ? SIDE : 'goal');
