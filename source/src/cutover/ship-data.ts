
import { assetUrl } from '../core/load.ts';
import { patientFetch } from '../core/net.ts';
import { shipHook } from './ship-hook.ts';
import { fault, handOver, holdFor, openShipped, pinOf, report, WORKERS, type Shipped } from './ship-read.js';

const ABI = 1;

const pin = typeof document === 'undefined' ? null : pinOf();
let opened: Promise<Shipped> | null = null;

if (pin) {
  const root = new URL(assetUrl('') || './', location.href).href;
  const opening = new Promise<Shipped>((ok, no) => {
    shipHook.opened = (base, packs, why) => {
      shipHook.opened = undefined;
      if (!packs) { no(fault(`the asset library did not open${why ? `: ${(why as Error)?.message ?? why}` : ''}`)); return; }
      openShipped({ base: root, lib: new URL(`${base}/`, location.href).href, packs, pin: { ...pin, abi: ABI }, onFault: (m) => report(m), get: (u, i) => patientFetch(u, i) }).then(ok, no);
    };
    if (new URLSearchParams(location.search).has('noassets')) no(fault('?noassets leaves out the library this build reads'));
  });
  opened = holdFor(root, opening);
  const workers = new Set(WORKERS.map((w) => `${root}slate/rt/${w}`));
  opened.then((S) => handOver((href) => workers.has(href), globalThis, S), (e) => report(String(e?.message ?? e)));
}

export const shipped = () => opened;

export const shipFault = (): string | undefined => (globalThis as { __shipFault?: string }).__shipFault;

export async function needShipped() {
  if (!opened) return;
  await opened;
  const f = shipFault();
  if (f) throw new Error(f);
}
