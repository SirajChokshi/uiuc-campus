import './activities.css';
import { plugin } from '../../phone-os/plugin.ts';
import { ICON } from './art.ts';
import { detailPage } from './detail.ts';
import { rootPage } from './home.ts';
import { find } from './model.ts';
import { ACCENT, ID, World, type Ctx } from './view.ts';
import { widget } from './widget.ts';

export default plugin({
  install({ os, hud }) {
    const w = new World(hud, os.phone);
    let handed = '';
    return {
      id: ID, name: 'Activities', order: 10, dock: true, tint: ACCENT,
      icon: { bg: ['#ffb13d', '#f2541b'], svg: ICON },
      widget: widget(w),
      root(app) {
        const c: Ctx = { w, app, ui: app.ui, open: (a) => { app.push(detailPage(c, a)); } };
        const a = find(w.A, app.params.activity), owner = a && w.owner(a);
        if (a && owner?.root && handed !== a.id) {
          handed = a.id;
          queueMicrotask(() => { try { if (os.phone.current === ID) os.phone.open(owner.id, { activity: a.id }); } finally { handed = ''; } });
        } else if (a) c.open(a);
        else if (app.params.activity) app.toast('That activity isn’t available now', 'info');
        return rootPage(c, typeof app.params.tab === 'string' ? app.params.tab : undefined);
      },
    };
  },
});
