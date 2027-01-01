import { peaceful } from '../../../core/peaceful.ts';

export const MORE_HIDDEN = [
  '[class*="gc-pursuit-"]', '[class*="gc-pmap"]', '.gc-guard', '[class^="fr-"]', '[class*=" fr-"]', '[data-fight-echo]', '[class^="td-"]',
  '[data-chase]', '[data-pursuit]', '[data-brawl]', '[data-takedown]', '[data-wanted]',
].join(', ');

const ANY = /fight|fray|brawl|melee|foe|pursu|busted|knockout|wanted|threat|takedown|thief|theft|suspect|suspicion|roadblock|hideout|getaway|heist|sparring|breakin|carjack|witness|car-?alarm/i;
const ROUGH = /(^|[-_])(fight|fights|fighter|fray|brawl|brawls|melee|foe|foes|pursuit|pursuer|pursuers|busted|knockout|wanted|threat|threats|takedown|thief|theft|suspect|suspicion|roadblock|hideout|getaway|heist|sparring|breakin|carjack|witness|car-?alarm)([-_]|$)/i;
const PLAY = /fire|snow|water|food|rover|parade|kazoo|skate|race|racing|cabby|veo|errand|explore|pastime|quadlife|story|ghost|disco|dance|song|confetti|balloon/i;
const KEEP = '.gc-prompts, .gc-prompt, .gcw, [class*="gcw-"], [class*="ph-"], .gc-hud, .gc, .gc-tl, .gc-tr, .gc-bl, .gc-br, .gc-bc, .gc-pins, .gc-obj, .gc-toast, .gc-banner, .gc-bark, .gc-wpin, .gc-tocar, .gc-mapbox, .gc-icon, .gc-row, .gc-card, svg';
const INSIDE = '.gc-prompts, .gc-screens, .gcw, [class*="gcw-"], .gc-pins, .gc-mapbox';
const OFF = 'data-calm-off';

export function roughLayer(cls: string): boolean {
  if (!ANY.test(cls)) return false;
  for (const c of cls.split(/\s+/)) if (c.includes('-') && ROUGH.test(c) && !PLAY.test(c)) return true;
  return false;
}

function look(e: Element) {
  const c = e.getAttribute('class');
  const off = !!c && roughLayer(c) && !e.matches(KEEP) && !e.closest(INSIDE);
  if (off !== e.hasAttribute(OFF)) e.toggleAttribute(OFF, off);
}

export function hideMoreLayers() {
  if (!peaceful() || typeof document === 'undefined' || document.getElementById('peaceful-hud-more')) return;
  const st = document.createElement('style');
  st.id = 'peaceful-hud-more';
  st.textContent = `${MORE_HIDDEN}, [${OFF}] { display: none !important; }
.gc .gc-hud.gc-busted > :is(.gc-tl, .gc-bl, .gc-br, .gc-pins, .gc-radio) { opacity: 1 !important; visibility: visible !important; }`;
  document.head.append(st);
  if (typeof MutationObserver === 'undefined') return;
  const scan = (n: Node) => {
    if (n.nodeType !== 1) return;
    const e = n as Element;
    look(e);
    if (!e.firstElementChild || e.closest(INSIDE)) return;
    const all = e.getElementsByTagName('div');
    for (let i = 0; i < all.length; i++) look(all[i]);
  };
  const start = () => {
    scan(document.body);
    new MutationObserver((list) => {
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (m.type === 'attributes') look(m.target as Element);
        else for (let j = 0; j < m.addedNodes.length; j++) scan(m.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  };
  if (document.body) start(); else addEventListener('DOMContentLoaded', start, { once: true });
}
