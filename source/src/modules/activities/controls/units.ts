
const KEY = 'commons-campus.hud.v1';
const FT = 3.28084, MILE = 1609.344;

let forced: boolean | undefined, cached = false, unset = false;

export function followUnits(capture: boolean) { unset = capture; refreshUnits(); }
export function refreshUnits() {
  if (unset) { cached = false; return; }
  try { cached = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}')?.metric === true; } catch { cached = false; }
}
export function pinUnits(metric?: boolean) { forced = metric; }
export const metric = () => forced ?? cached;

export function distance(m: number, useMetric = metric()) {
  if (useMetric) return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`;
  const mi = m / MILE;
  return mi < 0.1 ? `${Math.max(10, Math.round((m * FT) / 10) * 10)} ft` : `${mi.toFixed(mi < 10 ? 1 : 0)} mi`;
}

export function length(m: number, useMetric = metric()) {
  return useMetric ? `${Math.round(m).toLocaleString('en-US')} m` : `${Math.round(m * FT).toLocaleString('en-US')} ft`;
}

export function mileage(m: number, useMetric = metric()) {
  return useMetric ? `${(m / 1000).toFixed(1)} km` : `${(m / MILE).toFixed(1)} mi`;
}

const told = new Map<string, number>();
let shown = false;
export function tellMileage(id: string, m: number) { told.set(id, m); shown = metric(); return mileage(m); }
function retell(list: readonly { id: string; description: string }[]) {
  const now = metric();
  if (now === shown) return;
  for (const a of list) {
    const m = told.get(a.id);
    if (m !== undefined) a.description = a.description.replace(mileage(m, shown), mileage(m, now));
  }
  shown = now;
}

export class Units {
  private wait = 0;
  constructor(capture: boolean) { followUnits(capture); }
  update(dt: number, list: readonly { id: string; description: string }[]) {
    if ((this.wait -= dt) > 0) return;
    this.wait = 1;
    refreshUnits();
    retell(list);
  }
}
