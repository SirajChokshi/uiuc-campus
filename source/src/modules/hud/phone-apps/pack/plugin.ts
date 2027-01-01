import { phoneToPack } from '../../ninput/quickheal.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { packPage } from './view.ts';

const ICON = `<path d="M24 15v-2.5a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4V15" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"/>
<rect x="15" y="14" width="30" height="35" rx="10" fill="#fff"/>
<path d="M15 25c0-6 4.5-11 11-11h8c6.5 0 11 5 11 11v2c-5 3-25 3-30 0z" fill="#d5f0e5"/>
<rect x="28" y="26" width="4" height="7" rx="2" fill="#178a6a"/>
<rect x="21" y="36" width="18" height="9" rx="3.5" fill="#2aa67c"/>`;

export default plugin({
  install({ hud }) {
    const A = () => hud.ctx.services.activities;
    let opened = false;
    hud.ctx.events.on('phone:open', () => { opened = true; });
    hud.ctx.events.on('phone:close', () => { opened = false; });
    return {
      id: 'pack', name: 'Backpack', order: 60, tint: 'orange',
      icon: { bg: ['#3fbf8f', '#178a6a'], svg: ICON },
      available: () => !!A()?.useItem && !!A()?.inventory,
      root: (app) => packPage(hud, app, { hurried: !opened && phoneToPack(hud) }),
    };
  },
});
