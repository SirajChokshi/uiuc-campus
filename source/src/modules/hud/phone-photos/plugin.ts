import './photos.css';
import type { PhoneApp, WidgetSpec } from '../phone-os/api.ts';
import { plugin } from '../phone-os/plugin.ts';
import { rootPage } from './grid.ts';
import { Images } from './images.ts';
import { extrasOf } from './library.ts';
import { asColumns, asGrouping, dayLabel, linked, placeOf } from './model.ts';
import { ICON, type Env } from './shared.ts';
import { viewerPage } from './viewer.ts';

export default plugin({
  install({ os, hud }) {
    const { phone, ui } = os, lib = phone.photos, images = new Images(lib);
    const kept = phone.load<{ by?: unknown; cols?: unknown } | null>('photos.view', null);
    const env: Env = {
      os, hud, images, last: '',
      prefs: { by: asGrouping(kept?.by), cols: asColumns(kept?.cols) },
      save: () => phone.store('photos.view', env.prefs.by === 'day' && env.prefs.cols === 3 ? null : env.prefs),
      viewer: (app, scope, id) => viewerPage(env, app, scope, id),
    };

    const widget: WidgetSpec = {
      size: 'small', order: 30,
      live: () => lib.list[0]?.id ?? '',
      params: () => (lib.list[0] ? { photo: lib.list[0].id } : undefined),
      build() {
        const p = lib.list[0];
        if (!p) return null;
        const e = ui.div('photos-widget', images.img(p.id, 'thumb'),
          ui.div('photos-widget-cap', ui.div('photos-widget-place', placeOf(p)), ui.div('photos-widget-day', dayLabel(p.taken, Date.now()))));
        return e;
      },
    };

    const app: PhoneApp = {
      id: 'photos', name: 'Photos', icon: ICON, tint: 'blue', order: 22,
      root(host) {
        env.last = '';
        const id = linked(host.params);
        const open = () => { if (lib.get(id)) host.push(env.viewer(host, { album: 'library', by: env.prefs.by }, id)); else host.toast('Photo no longer available', 'photo'); };
        if (id) {
          if (lib.get(id)) open();
          else { let alive = true; host.onEnd(() => { alive = false; }); void lib.ready.then(() => { if (alive && phone.current === 'photos') open(); }); }
        }
        return rootPage(env, host);
      },
    };
    const offer = (a: PhoneApp) => Object.defineProperty(a, 'widget', { configurable: true, enumerable: true, get: () => (lib.list.length ? widget : undefined) });
    offer(app);
    queueMicrotask(() => { const a = os.apps.get('photos'); if (a && a !== app && a.root === app.root) offer(a); });
    void lib.ready.then(() => os.bump());
    extrasOf(lib).onFull?.(() => phone.notify({ id: 'photos.full', app: 'photos', title: 'Photo Library Full', body: 'Every photo is a favorite. Delete some to make room.', params: { album: 'favorites' }, level: 'urgent', sound: false }));
    return app;
  },
});
