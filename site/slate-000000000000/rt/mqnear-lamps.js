// Street lamps, lamp pools and shop light around a place, read before the view there is shown.

/** Longest wait in ms for lamps once the scenery is in. Behind the loading screen it comes out of the shared cap. */
export const LAMPS = 3000;

/** Resolves once the lamps around (x, z) are read. `app.rNight.ready` is used where it exists. */
export function readLamps(app, x, z) {
  const N = app.rNight;
  if (!N) return Promise.resolve();
  const job = N.ready?.on ? N.ready.at(x, z) : N.mqAhead ? N.mqAhead(x, z) : Promise.resolve();
  return Promise.resolve(job).catch(() => {});
}
