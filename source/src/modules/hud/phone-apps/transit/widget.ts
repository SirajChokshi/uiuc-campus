import type { WidgetSpec } from '../../phone-os/api.ts';
import { stopBase } from '../../util.ts';
import { Glance, paint, rideOf, splitHead } from './model.ts';
import type { Deps } from './pages.ts';
import { bullet, BUS, countdown, paintOf } from './parts.ts';

export function widget(d: Deps): WidgetSpec {
  const { hud } = d, glance = new Glance(d.arrivals);
  const read = () => {
    const T = hud.ctx.services.transit, b = T?.riding;
    if (b) {
      const r = rideOf(b, T.requested);
      return { key: `r|${b.route.id}|${r.label}|${r.target?.id}`, head: r.target ? r.label : 'Now riding', short: String(b.route.shortName), paint: paintOf(b.route), dest: r.target ? stopBase(r.target.name) : r.dest, when: '', live: true, note: r.requested ? `${r.left} ${r.left === 1 ? 'stop' : 'stops'}` : 'On board' };
    }
    hud.places.refreshTransit();
    const { group, next, live } = glance.read(hud.places, hud.me(), hud.ctx.time);
    if (!group || !next) return { key: `e|${group?.key ?? ''}`, head: group?.name ?? 'No buses running', short: '', paint: paint(undefined), dest: '', when: '', live, note: group ? 'No buses soon' : 'Service has ended for now' };
    return { key: `${group.key}|${next.short}|${next.headsign}|${next.when}`, head: group.name, short: next.short, paint: paint(next.color, next.fg), dest: live ? splitHead(next.headsign).dest || next.headsign : next.headsign, when: next.when, live, note: '' };
  };
  return {
    size: 'small', order: 40,
    live: () => read().key,
    build({ ui }) {
      const v = read();
      const head = ui.div('transit-w-head', ui.glyph(v.short ? BUS : 'moon-fill'), ui.el('span', '', v.head));
      if (!v.short) return ui.div('transit-w transit-w-none', head, ui.div('transit-w-note', v.note));
      return ui.div('transit-w', head,
        ui.div('transit-w-mid', bullet(ui, v.short, v.paint, 's'), ui.div('transit-w-dest', v.dest)),
        v.when ? countdown(ui, v.when, v.live).el : ui.div('transit-w-note', v.note));
    },
  };
}
