import './maps.css';
import type { AppIcon } from '../../phone-os/api.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { mapsPage } from './app.ts';

const icon: AppIcon = {
  bg: '#f3efe6',
  svg: '<path d="M0 0h34L22 30 0 36z" fill="#a8e08f"/><path d="M40 34l20-8v34H30z" fill="#8fd0f7"/><path d="M0 44l26-8 6 24H0z" fill="#f6d7e4"/>'
    + '<path d="M-4 40L64 20" stroke="#fff" stroke-width="9"/><path d="M36-4L20 64" stroke="#f0c75e" stroke-width="11"/><path d="M36-4L20 64" stroke="#ffd978" stroke-width="8"/>'
    + '<path d="M-4 40l29-8.5L35.5-4" fill="none" stroke="#1a7cff" stroke-width="5" stroke-linejoin="round"/>'
    + '<circle cx="30" cy="32.5" r="12.5" fill="rgba(0,0,0,.15)"/><circle cx="30" cy="31" r="12" fill="#fff" stroke="rgba(0,0,0,.12)"/><circle cx="30" cy="31" r="10" fill="#0a84ff"/>'
    + '<path d="M30 24.5l5 11.5-5-2.8-5 2.8z" fill="#fff" stroke="#fff" stroke-width="1" stroke-linejoin="round"/>',
};

export default plugin({
  install: ({ hud }) => ({ id: 'maps', name: 'Maps', icon, order: 20, dock: true, tint: 'blue', root: (app) => mapsPage(hud, app) }),
});
