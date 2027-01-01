import { plugin } from '../../phone-os/plugin.ts';
import { homesPage } from './view.ts';

const ICON = `<defs><linearGradient id="homes-i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff1dc"/></linearGradient></defs>
<path d="M30 12.5c1 0 1.9.4 2.7 1L47 25.6a2.4 2.4 0 0 1-3.1 3.7L42 27.7V43a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V27.7l-1.9 1.6A2.4 2.4 0 0 1 13 25.6l14.3-12.1c.8-.6 1.7-1 2.7-1z" fill="url(#homes-i)"/>
<path d="M30 25l-7 6v9a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 37 40v-9z" fill="#ff9f1a"/>`;

export default plugin({
  install({ hud }) {
    return {
      id: 'homes', name: 'Home', order: 40, tint: 'orange',
      icon: { bg: ['#ffc94d', '#ff8a00'], svg: ICON },
      root: (app) => homesPage(hud, app),
    };
  },
});
