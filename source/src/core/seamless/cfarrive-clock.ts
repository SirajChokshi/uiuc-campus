

type Taker = (hour: () => number, during?: string) => (() => boolean) | null;

let take: Taker | null = null;

export function onTripHour(f: Taker | null) { take = f; }

export function tripHour(hour: () => number, during?: string): (() => boolean) | undefined {
  try { return take?.(hour, during) ?? undefined; } catch (e) { console.warn('[cfarrive]', e); return undefined; }
}
