const outside = new WeakSet<object>();

export function noteOrigin(v: { owner: string }) { if (v.owner !== 'traffic') outside.add(v); }

export const drivesAlone = (v: { used: boolean }) => v.used || outside.has(v);
