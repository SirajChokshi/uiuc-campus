import { plugin } from '../phone-os/plugin.ts';
import { installCalm } from '../peaceful-texts/install.ts';
import { listPage } from './list.ts';
import { messagesWidget } from './list-widget.ts';
import { links, type Msg } from './shared.ts';
import type { MessageStore } from './store.ts';
import { threadPage } from './thread.ts';

export default plugin({
  order: 0,
  install({ os, hud }) {
    installCalm(os.phone);
    const x: Msg = {
      os, hud, store: os.phone.messages as MessageStore, thread: (app, id) => threadPage(x, app, id),
      info(app, id, from) {
        const open = (to: string) => { app.popToRoot(); app.push(x.thread(app, to)); };
        if (!links.get(os)?.(app, id, from, open)) os.phone.open('contacts', { contact: id });
      },
    };
    return {
      id: 'messages', name: 'Messages', icon: { bg: ['#67f07e', '#0bc42a'], glyph: 'message-fill' }, order: 0, dock: true,
      badge: () => x.store.unread,
      widget: messagesWidget(x),
      root(app) {
        if (typeof app.params.thread === 'string' && app.params.thread) app.push(x.thread(app, app.params.thread));
        return listPage(x, app);
      },
    };
  },
});
