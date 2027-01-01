export interface Offer { title: string; deal: string; how: string; color: string }

export class ChoiceCard {
  private el: HTMLElement | null = null;
  constructor(parent: HTMLElement | undefined, title: string, offers: Offer[]) {
    if (!parent || typeof document === 'undefined') return;
    const el = (css: string, to?: HTMLElement, text = '') => { const e = document.createElement('div'); e.style.cssText = css; e.textContent = text; to?.append(e); return e; };
    this.el = el('position:absolute;right:2.5%;top:36%;display:grid;gap:.5em;color:#f4f6f9;font:600 clamp(12px,calc(1.3vmin + 5px),26px)/1.3 system-ui,sans-serif;pointer-events:none');
    this.el.dataset.encounter = 'choice';
    el('font:italic 800 1.6em/1.1 "GC Display","Arial Narrow",sans-serif;text-transform:uppercase;color:#ffb84d;text-shadow:0 1px 3px #000,0 0 8px #000a', this.el, title);
    const row = el('display:grid;gap:.5em', this.el);
    for (const o of offers) {
      const c = el(`width:17em;padding:.55em .8em;border-left:.3em solid ${o.color};border-radius:.25em;background:rgba(11,15,23,.88)`, row);
      el(`font-weight:800;font-size:1.15em;color:${o.color}`, c, o.title);
      el('margin-top:.2em;font-weight:500;color:#dfe4eb', c, o.deal);
      el('margin-top:.35em;font-size:.9em;color:#aab4c2', c, o.how);
    }
    parent.prepend(this.el);
    this.el.animate?.([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: 'ease-out' });
  }
  remove() { this.el?.remove(); this.el = null; }
}
