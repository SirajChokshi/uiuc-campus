import type { AppHost, PageSpec, Photo } from '../../phone-os/api.ts';
import type { OS } from '../../phone-os/os.ts';
import { casual } from './where.ts';

const CSS = `
.life-pick .ph-content { padding: 4px 0 calc(var(--ph-bottom) + 12px); }
.life-pick .life-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 2px; }
.life-pick .life-grid.few { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.life-pick .few .life-cell { aspect-ratio: 4 / 3; }
.life-pick .life-cell { position: relative; aspect-ratio: 1; overflow: hidden; background: var(--ph-fill2); }
.life-pick .life-cell img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
.life-pick .life-cap { position: absolute; inset: auto 0 0 0; padding: 16px 6px 5px; font-size: 12px; font-weight: 600; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5); line-height: 1.2; color: #fff;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: linear-gradient(transparent, rgba(0, 0, 0, 0.62)); }
.life-pick .life-fav { position: absolute; top: 6px; right: 6px; color: #fff; font-size: 12px; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5)); }
.ph-keys .life-pick .life-cell.ph-focus { outline: none; }
.ph-keys .life-pick .life-cell.ph-focus::after { content: ''; position: absolute; inset: 0; box-shadow: inset 0 0 0 3px var(--ph-tint), inset 0 0 0 5px #fff; }
.life-pick.ph-sheet { min-height: 40%; }
`;

export function picker(os: OS) {
  const hosts = new Map<string, AppHost>();
  const wrapped = new WeakSet<object>();
  const hook = () => {
    for (const id of ['messages', 'contacts']) {
      const def = os.apps.get(id), root = def?.root;
      if (!def || !root || wrapped.has(def) || !Object.isExtensible(def) || Object.getOwnPropertyDescriptor(def, 'root')?.writable === false) continue;
      wrapped.add(def);
      def.root = (app) => { hosts.set(id, app); app.onEnd(() => { if (hosts.get(id) === app) hosts.delete(id); }); return root.call(def, app); };
    }
  };
  const front = () => (os.phone.isOpen ? hosts.get(os.phone.current ?? '') ?? null : null);

  const sheet = (list: readonly Photo[], done: (p: Photo | null) => void): PageSpec => {
    let chosen: Photo | null = null;
    return {
      title: 'Send a Photo', style: 'bleed', className: 'life-pick', focus: 'first',
      hints: [{ keys: 'Enter', label: 'Send' }, { keys: '⌫', label: 'Cancel' }],
      onClose: () => done(chosen),
      build: (page) => {
        const { ui } = page, style = ui.el('style');
        style.textContent = CSS;
        return [style, ui.div(list.length <= 6 ? 'life-grid few' : 'life-grid', ...list.filter((p) => os.phone.photos.get(p.id)).map((p) => {
          const img = ui.el('img');
          img.alt = ''; img.draggable = false;
          void os.phone.photos.url(p.id, 'thumb').then((u) => { if (u) img.src = u; });
          const cell = ui.div('life-cell', img, p.favorite ? ui.div('life-fav', ui.glyph('heart-fill')) : null, ui.div('life-cap', casual(p.place || '') || os.phone.fmt.clock(p.hour)));
          return ui.tap(cell, () => { chosen = p; page.close(); }, { key: p.id, label: `Send photo: ${p.place}` });
        }))];
      },
    };
  };

  return {
    hook,
    can: () => !!front(),
    open(list: readonly Photo[], done: (p: Photo | null) => void) {
      const app = front();
      if (!app) return null;
      const page = app.sheet(sheet(list, done));
      return () => page.close();
    },
  };
}
