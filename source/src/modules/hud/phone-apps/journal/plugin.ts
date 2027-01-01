import './journal.css';
import { plugin } from '../../phone-os/plugin.ts';
import { journalApp } from './view.ts';

const ICON = `<path d="M30 19C25 13 17 11 10 12v30c7-1 15 1 20 7Z" fill="#f2607a"/>
<path d="M30 19c5-6 13-8 20-7v30c-7-1-15 1-20 7Z" fill="#8a6cf5"/>
<path d="M30 19c-4-3-9-4-14-4v24c5 0 10 2 14 6Z" fill="#fff" opacity=".28"/>
<path d="M30 19c4-3 9-4 14-4v24c-5 0-10 2-14 6Z" fill="#fff" opacity=".22"/>
<path d="M30 19v30" stroke="#fff" stroke-width="1.2" opacity=".7"/>`;

export default plugin({
  install({ os, hud }) {
    const all = () => hud.ctx.services.activities?.discoveries ?? [];
    return {
      id: 'journal', name: 'Journal', order: 50, tint: 'indigo',
      icon: { bg: ['#2a2140', '#120e1f'], svg: ICON },
      available: () => all().length > 0,
      root: journalApp({ hud, still: os.still, all }),
    };
  },
});
