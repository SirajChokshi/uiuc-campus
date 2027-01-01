
import { handOver, openPinned, pinOf, report } from './ship-read.js';
import { takes } from './ship-list.js';

let opening = null;
const join = (S) => { if (S) handOver(takes, globalThis, S); return S; };

export function openShip(base) {
  if (opening) return opening;
  if (globalThis.__shippedReady) return (opening = globalThis.__shippedReady.then(join));
  if (globalThis.__shipped) return (opening = Promise.resolve(join(globalThis.__shipped)));
  const pin = pinOf();
  if (!pin && !new URLSearchParams(location.search).has('ship')) return Promise.resolve(null);
  return (opening = openPinned(new URL('../../', new URL(base, location.href)).href, undefined, pin).then((S) => {
    if (!S) throw new Error('shipped scenery: this build pins none');
    return join(S.install());
  }).catch((e) => { report(String(e?.message ?? e)); throw e; }));
}
