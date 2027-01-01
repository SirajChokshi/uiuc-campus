
import type { Pin } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';

const OVER_WINDOW = 2.33;

export function overSideWindow(pins: Map<Frontage, Pin[]>) {
  for (const [f, list] of pins) {
    if (f.id !== 'rons-campus-locksmith' || !f.side || f.detail.openings !== 's0.4 w3.1 s0.8 w3.1 s0.34') continue;
    for (const p of list) {
      if (p.fx.id !== 'prop_req2_sign_rons_locksmith' || p.fx.type !== 'fascia_sign' || !p.at) continue;
      if (Math.hypot(p.at[0] + 403.66, p.at[1] + 324.05) < 0.05) p.at = [f.ox + f.tx * OVER_WINDOW, f.oz + f.tz * OVER_WINDOW];
    }
  }
}
