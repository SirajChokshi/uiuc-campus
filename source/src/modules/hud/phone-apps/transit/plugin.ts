import './transit.css';
import { arrivals, frequency, MTD_CREDIT } from '../../phone.ts';
import type { AppIcon } from '../../phone-os/api.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { stopBase } from '../../util.ts';
import { Leg, paint, plural, rideOf } from './model.ts';
import { Transit, type Deps } from './pages.ts';
import { BUS } from './parts.ts';
import { widget } from './widget.ts';

const ICON: AppIcon = {
  bg: ['#3d9bff', '#0a5fe0'],
  svg: '<path d="M-4 50c14 0 16-8 30-8s18 8 38 8" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="5" stroke-linecap="round"/>'
    + '<g transform="translate(13 11) scale(1.42)"><path fill="#fff" fill-rule="evenodd" d="M7.5 2.5h9A4.5 4.5 0 0121 7v10a2 2 0 01-1.5 1.94V20.5a1 1 0 01-1 1H17a1 1 0 01-1-1V19H8v1.5a1 1 0 01-1 1H5.5a1 1 0 01-1-1v-1.56A2 2 0 013 17V7a4.5 4.5 0 014.5-4.5zM9 4.6v1.2h6V4.6zM5.4 7.6v5h13.2v-5zM7.3 14.4a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6zm9.4 0a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z"/></g>',
};

export default plugin({
  install({ os, hud }) {
    const d: Deps = {
      hud, leg: new Leg(),
      arrivals: (ids) => arrivals(hud, ids),
      frequency,
      credit: hud.ctx.data.manifest.fixture ? '' : MTD_CREDIT,
    };
    let shown = '';
    const sync = () => {
      const T = hud.ctx.services.transit, b = T?.riding;
      if (!b) { if (shown) { shown = ''; os.phone.live('transit', null); } return; }
      const r = rideOf(b, T.requested), name = r.target ? stopBase(r.target.name) : r.dest;
      const short = r.requested ? plural(r.left, 'stop') : String(b.route.shortName);
      const key = `${b.route.id}|${r.label}|${name}|${short}`;
      if (key === shown) return;
      shown = key;
      os.phone.live('transit', { app: 'transit', title: name, detail: `${r.label} · ${b.route.shortName} ${b.route.name}`, short, glyph: BUS, color: paint(b.route.color, b.route.textColor).onDark, params: { ride: true } });
    };
    for (const e of ['transit:board', 'transit:alight', 'transit:arrive', 'transit:depart', 'transit:request', 'phone:open'] as const) hud.ctx.events.on(e, sync);
    sync();
    return { id: 'transit', name: 'Transit', icon: ICON, tint: 'blue', order: 30, widget: hud.places.allLines.length ? widget(d) : undefined, root: (app) => new Transit(d, app).root() };
  },
});
