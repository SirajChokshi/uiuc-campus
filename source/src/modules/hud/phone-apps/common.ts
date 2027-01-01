import type { App } from '../app.ts';
import type { Spot } from '../places.ts';
import type { AppHost, RowSpec } from '../phone-os/api.ts';

export function busy(hud: App): string {
  const A = hud.ctx.services.activities as (App['ctx']['services']['activities'] & { enRoute?: boolean }) | undefined;
  if (A?.objective && !A.enRoute) return 'Finish or abandon the current activity first';
  return (hud.ctx.services.police?.level ?? 0) > 0 ? 'Lose the police first' : '';
}

export function placeRows(hud: App, app: AppHost, s: Spot, o: { route?: boolean; travel?: boolean; map?: boolean } = {}): RowSpec[] {
  const why = hud.travelBlock(), out: RowSpec[] = [];
  if (o.route ?? true) out.push({ title: 'Directions', glyph: 'nav-fill', color: 'blue', chevron: false, run: () => app.leave(() => { hud.setWaypoint(s.at, s.name); hud.toast(`Route set to ${s.name}`); }) });
  if (o.travel) out.push({ title: 'Fast travel', subtitle: why || undefined, glyph: 'bolt-fill', color: 'purple', chevron: false, disabled: !!why, run: () => hud.travel(s) });
  if (o.map ?? true) out.push({ title: 'Show on map', glyph: 'map', color: 'green', run: () => hud.openMap(s) });
  return out;
}

export const garageHint = (text: string, button: string) => (button && text.includes('H on foot')
  ? text.replace(/\bwith H on foot\b/g, `when you hold ${button} on foot`).replace(/\(H on foot\)/g, `(hold ${button} on foot)`) : text);
