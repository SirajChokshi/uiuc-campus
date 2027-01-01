import type { AppHost, Photo } from '../phone-os/api.ts';
import { cameraOf, distance, hasPlace, isSelfie, longDate, NEAR, partOfDay, placeOf, sizeOf, tagsOf } from './model.ts';
import { directions, G, type Env } from './shared.ts';

export function infoPanel(env: Env, app: AppHost, p: Photo): HTMLElement[] {
  const { ui, phone } = app, name = placeOf(p), tags = tagsOf(p);
  const out: HTMLElement[] = [ui.div('photos-info-card',
    ui.div('photos-info-when', ui.div('photos-info-date', longDate(p.taken || 0)), ui.div('photos-info-time', phone.fmt.clock(p.hour))),
    ui.div('photos-info-cam', ui.glyph(isSelfie(p) ? G.selfie : 'camera'),
      ui.div('photos-info-main', ui.div('photos-info-strong', cameraOf(p)), ui.div('photos-info-dim', `${sizeOf(p)} · ${partOfDay(p.hour)}`))),
    tags.length ? ui.div('photos-info-tags', ...tags.map((t) => ui.pill(t))) : null)];
  if (!hasPlace(p.at)) return [...out, ui.div('photos-info-card', ui.div('photos-info-where', ui.div('photos-info-main', ui.div('photos-info-strong', name))))];
  const far = distance(phone.me(), p.at), here = far < NEAR;
  const map = ui.map({ center: p.at, span: 320, height: 112, me: !here, pins: [{ at: p.at, color: 'red', glyph: 'camera' }] });
  ui.tap(map, () => phone.showMap(p.at, name), { key: 'info:map', label: `Show ${name} on map` });
  const go = ui.button({ label: 'Directions', glyph: 'nav-fill', size: 'small', key: 'info:go', run: () => directions(env, app, p, name) });
  out.push(ui.div('photos-info-card photos-info-place', map,
    ui.div('photos-info-where', ui.div('photos-info-main', ui.div('photos-info-strong', name), ui.div('photos-info-dim', here ? 'You’re here' : `${phone.fmt.dist(far)} away`)), here ? null : go)));
  return out;
}
