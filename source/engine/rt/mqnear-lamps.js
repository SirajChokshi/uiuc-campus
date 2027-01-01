
export const LAMPS = 3000;

export function readLamps(app, x, z) {
  const N = app.rNight;
  if (!N) return Promise.resolve();
  const job = N.ready?.on ? N.ready.at(x, z) : N.mqAhead ? N.mqAhead(x, z) : Promise.resolve();
  return Promise.resolve(job).catch(() => {});
}
