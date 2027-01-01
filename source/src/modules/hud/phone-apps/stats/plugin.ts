import './stats.css';
import { plugin } from '../../phone-os/plugin.ts';
import { ICON } from './art.ts';
import { statsApp } from './view.ts';

export default plugin({
  install({ os, hud }) {
    return { id: 'stats', name: 'Stats', order: 70, icon: ICON, tint: 'ink', root: statsApp(hud, os.still) };
  },
});
