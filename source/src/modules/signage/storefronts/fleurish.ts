
import type { Pin } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';

export function nameHost(list: Frontage[], p: Pin, host: Frontage | undefined): Frontage | undefined {
  if (host?.id !== 'fleurish' || p.at || p.fx.type !== 'fascia_sign' || !host.ctl?.wrap || host.ctl.mount !== 'hidden') return host;
  return list.find((f) => f.side && f.ctl?.wrap && f.ctl.mount !== 'hidden') ?? host;
}
