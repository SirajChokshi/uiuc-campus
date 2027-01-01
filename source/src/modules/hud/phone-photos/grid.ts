import type { AppHost, Child, Control, Glyph, KeyHint, Page, PageSpec, Photo } from '../phone-os/api.ts';
import { anim } from '../phone-os/motion.ts';
import { Lazy } from './images.ts';
import { ALBUMS, asAlbum, count, cover, dayLabel, footnote, groups, hasPlace, inScope, placeOf, sections, signature, zoomColumns, type Album, type Scope } from './model.ts';
import { G, hintOf, openCamera, type Env } from './shared.ts';

const GLYPH: Record<Album, Glyph> = { library: G.library, favorites: 'heart', places: 'map', selfies: G.selfie };

const EMPTY: Record<Album, { title: string; text: string; camera: boolean }> = {
  library: { title: 'No Photos', text: 'Take photos around campus with the Camera and they’ll show up here.', camera: true },
  favorites: { title: 'No Favorites', text: 'Tap the heart on a photo to keep it here.', camera: false },
  places: { title: 'No Places', text: 'Photos you take are grouped by where you took them.', camera: true },
  selfies: { title: 'No Selfies', text: 'Flip to the front camera to take a selfie.', camera: true },
};

export function rootPage(env: Env, app: AppHost): PageSpec {
  const g = new Grid(env, app, (tab) => { const album = asAlbum(tab); return album === 'library' ? { album, by: env.prefs.by } : { album }; });
  const first = asAlbum(app.params.album);
  let opened = false;
  return {
    ...g.spec,
    title: 'Library',
    tabs: ALBUMS.map((a) => ({ ...a, glyph: GLYPH[a.id] })),
    onShow(p) {
      if (!opened) { opened = true; if (first !== 'library') p.tab = first; }
      g.shown(p);
    },
  };
}

function placePage(env: Env, app: AppHost, place: string): PageSpec {
  const g = new Grid(env, app, () => ({ album: 'places', place }));
  return { ...g.spec, title: place, large: false, onShow: (p) => g.shown(p) };
}

class Grid {
  readonly spec: PageSpec;
  private env: Env;
  private app: AppHost;
  private scope: (tab: string) => Scope;
  private lazy?: Lazy;
  private hints: KeyHint[] = [];

  constructor(env: Env, app: AppHost, scope: (tab: string) => Scope) {
    this.env = env; this.app = app; this.scope = scope;
    this.spec = {
      style: 'bleed', className: 'photos-page', hints: this.hints,
      live: () => `${env.images.loaded}|${signature(app.phone.photos.list)}|${env.prefs.by}|${env.prefs.cols}`,
      build: (p) => this.build(p),
      control: (c, e, p) => this.control(c, e.repeat, p),
      onClose: () => this.lazy?.reset(),
    };
  }

  shown(p: Page) {
    const id = this.env.last;
    this.env.last = '';
    const cell = id ? this.cell(p, id) : null;
    if (cell) p.focus(cell);
  }
  private cell(p: Page, id: string) { return [...p.body.querySelectorAll<HTMLElement>('.photos-cell')].find((c) => c.dataset.key === id) ?? null; }

  private build(p: Page): Child[] {
    const { ui, phone } = this.app, s = this.scope(p.tab), all = phone.photos.list, list = inScope(all, s), now = Date.now();
    this.lazy ??= new Lazy(this.env.images, p.body);
    this.lazy.reset();
    const inner = s.place !== undefined;
    if (!inner) p.setTitle(ALBUMS.find((a) => a.id === s.album)!.label);
    else if (!list.length) queueMicrotask(() => { if (p.visible) p.close(); });
    const albums = s.album === 'places' && !inner;
    this.hints.splice(0, this.hints.length,
      ...(all.length ? [hintOf('Enter', ['A'], 'Open'), hintOf('E', ['X'], 'Favorite'), hintOf(['−', '+'], ['LT', 'RT'], 'Zoom')] : []),
      ...(inner ? [] : [...(all.length ? [hintOf('R', ['Y'], 'Days / Places')] : []), hintOf(['Q', 'C'], ['LB', 'RB'], 'Albums')]),
      hintOf('⌫', ['B'], 'Back'));
    p.el.classList.toggle('photos-bare', !list.length);
    if (!list.length && !this.env.images.loaded) { void phone.photos.ready.then(() => { if (p.el.isConnected) p.refresh(); }); return []; }
    if (!list.length) return [this.empty(s.album)];
    const note = footnote(list, s, all.length, phone.photos.max, now);
    const foot = ui.div('photos-count', ui.div('photos-count-n', count(list.length)), note && ui.div('photos-count-sub', note));
    if (albums) return [...this.places(list, now), foot];
    const body = sections(all, s, now).map((g) => {
      const grid = ui.div('photos-grid', ...g.photos.map((ph) => this.tile(ph, s, now)));
      grid.style.setProperty('--n', String(this.env.prefs.cols));
      grid.classList.toggle('dense', this.env.prefs.cols > 3);
      return ui.div('photos-group', ui.div('photos-head', ui.div('photos-head-title', g.title), g.sub && ui.div('photos-head-sub', g.sub)), grid);
    });
    return [...body, foot, s.album === 'library' && this.grouping(p, s)];
  }

  private tile(ph: Photo, s: Scope, now: number) {
    const { ui, phone } = this.app;
    const e = ui.div('photos-cell', this.lazy!.img(ph.id), ph.favorite ? ui.glyph('heart-fill', 'photos-heart') : null);
    return ui.tap(e, () => this.app.push(this.env.viewer(this.app, s, ph.id)), { key: ph.id, label: `${placeOf(ph)}, ${dayLabel(ph.taken, now)} ${phone.fmt.clock(ph.hour)}` });
  }

  private places(list: Photo[], now: number): Child[] {
    const { ui } = this.app, sets = groups(list, 'place', now);
    const pins = sets.map((g) => g.photos.find((ph) => hasPlace(ph.at))).filter((ph) => !!ph).map((ph) => ({ at: ph.at, color: 'red', glyph: 'camera' }));
    const map = pins.length ? ui.map({ pins, height: 168, padding: { bottom: 22 } }) : null;
    if (map) ui.tap(map, () => this.app.phone.showMap(), { key: 'map', label: 'Show on map' });
    return [
      map && ui.div('photos-atlas', map, ui.div('photos-atlas-tag', ui.glyph(G.pin), count(sets.length, 'Place'))),
      ui.div('photos-albums', ...sets.map((g) => {
        const c = cover(g.photos);
        return ui.tap(ui.div('photos-album',
          ui.div('photos-cover', this.lazy!.img(c.id)),
          ui.div('photos-album-name', g.title),
          ui.div('photos-album-n', String(g.photos.length))),
        () => this.app.push(placePage(this.env, this.app, g.title)), { key: g.key, autofocus: g === sets[0], label: `${g.title}, ${count(g.photos.length)}` });
      })),
    ];
  }

  private empty(album: Album) {
    const { ui } = this.app, e = EMPTY[album];
    const art = album === 'library'
      ? ui.div('photos-stack', ui.div('photos-card a', ui.div('photos-sun'), ui.div('photos-hill')), ui.div('photos-card b', ui.div('photos-sun'), ui.div('photos-hill')))
      : ui.glyph(GLYPH[album], 'photos-empty-glyph');
    return ui.div('photos-empty', art, ui.text(e.title, 'title2'), ui.text(e.text, 'subhead', 'secondary'),
      e.camera ? ui.button({ label: 'Open Camera', glyph: 'camera', size: 'medium', key: 'camera', run: () => openCamera(this.app) }) : null);
  }

  private grouping(p: Page, s: Scope) {
    const { ui } = this.app;
    const opt = (by: 'day' | 'place', label: string) => {
      const o = ui.div(`photos-by-opt${s.by === by ? ' on' : ''}`, label);
      o.addEventListener('click', (e) => { e.stopPropagation(); this.group(p, by); });
      return o;
    };
    return ui.tap(ui.div('photos-by', opt('day', 'Days'), opt('place', 'Places')), () => this.group(p, s.by === 'day' ? 'place' : 'day'), { key: 'by', label: 'Group by day or place' });
  }

  private group(p: Page, by: 'day' | 'place') {
    if (this.env.prefs.by === by) return;
    this.env.prefs.by = by; this.env.save();
    this.app.phone.sound('toggle');
    const onCell = p.focused?.classList.contains('photos-cell');
    p.refresh();
    p.body.scrollTop = 0;
    const first = onCell && p.body.querySelector<HTMLElement>('.photos-cell');
    if (first) p.focus(first);
    anim(p.body, [{ opacity: 0.3 }, { opacity: 1 }], 220);
  }

  private control(c: Control | null, repeat: boolean, p: Page) {
    const { phone } = this.app, s = this.scope(p.tab), f = p.focused, id = f?.classList.contains('photos-cell') ? f.dataset.key! : '';
    if (c === 'alt' && id) {
      const ph = phone.photos.get(id);
      if (ph && !repeat) {
        phone.photos.favorite(id, !ph.favorite); phone.sound('toggle'); phone.haptic(0.2);
        p.refresh();
        const h = this.cell(p, id)?.querySelector('.photos-heart');
        if (h) anim(h, [{ transform: 'scale(0.3)' }, { transform: 'scale(1.35)' }, { transform: 'none' }], 320);
      }
      return true;
    }
    if (c === 'alt2' && s.album === 'library' && phone.photos.list.length) { if (!repeat) this.group(p, s.by === 'day' ? 'place' : 'day'); return true; }
    if ((c === 'zoomIn' || c === 'zoomOut') && p.body.querySelector('.photos-grid')) {
      const n = zoomColumns(this.env.prefs.cols, c === 'zoomIn' ? 1 : -1);
      if (n !== this.env.prefs.cols && !repeat) {
        this.env.prefs.cols = n; this.env.save(); phone.sound('move');
        p.refresh();
        const cell = id ? this.cell(p, id) : null;
        if (cell) p.focus(cell);
        anim(p.body, [{ opacity: 0.5, transform: `scale(${c === 'zoomIn' ? 0.96 : 1.04})` }, { opacity: 1, transform: 'none' }], 240);
      }
      return true;
    }
    if ((c === 'left' || c === 'right') && id && f) {
      const cells = [...p.body.querySelectorAll<HTMLElement>('.photos-cell')], to = cells[cells.indexOf(f) + (c === 'left' ? -1 : 1)];
      if (to) { p.focus(to); phone.sound('move'); }
      return true;
    }
    return false;
  }
}
