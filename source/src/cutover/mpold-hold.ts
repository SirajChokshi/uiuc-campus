

export const DETAIL = 'cutover/things/detail.pak';

export const freed = { bytes: 0 };
export const holders = new Set<() => number>();

export function holdDetail(drop: () => number) { holders.add(drop); }
