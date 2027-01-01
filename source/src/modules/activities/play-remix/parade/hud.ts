import type { Ctx } from '../../../../core/types.ts';
import { BAD, GOOD, healthColor } from '../../packs/jobs/panel.ts';
import { paradeFights } from '../../peaceful-missions/jobs/parade.ts';

const el = (p: HTMLElement, css: string, t = '') => { const e = document.createElement('div'); e.style.cssText = css; e.textContent = t; p.append(e); return e; };

export interface FloatCell { name: string; hp: number; state: '' | 'hit' | 'pranked' | 'bare' | 'out' }
const NOTE: Record<FloatCell['state'], string> = { '': '', hit: 'Under attack', pranked: 'Pranked', bare: 'Topper off', out: 'Wrecked' };

export class FleetHud {
  private root?: HTMLElement; private list?: HTMLElement; private shots?: HTMLElement; private cap?: HTMLElement; private aim?: HTMLElement;
  private cells: { row: HTMLElement; fill: HTMLElement; note: HTMLElement; key: string }[] = [];
  private shown = '';
  constructor(ctx: Ctx) {
    const layer = ctx.ui?.querySelector<HTMLElement>('.jobs-layer');
    if (!layer || !paradeFights()) return;
    this.root = el(layer, 'position:absolute;right:max(var(--pad,20px),2em);top:34%;width:15em;padding:.6em .8em;border-radius:.4em;background:rgba(11,15,23,.74);display:grid;gap:.45em');
    this.list = el(this.root, 'display:grid;gap:.35em');
    const gun = el(this.root, 'border-top:1px solid #ffffff22;padding-top:.4em');
    this.cap = el(gun, 'font-size:.9em;margin-bottom:.25em');
    this.shots = el(gun, 'display:flex;gap:.15em;height:.6em');
    this.aim = el(gun, `font-size:.85em;margin-top:.25em;color:${GOOD};min-height:1.1em`);
  }
  show(cells: FloatCell[], ammo: number, max: number, key: string, aim: string) {
    if (!this.list) return;
    cells.forEach((c, i) => {
      let q = this.cells[i];
      if (!q) {
        const row = el(this.list!, '');
        const head = el(row, 'display:flex;justify-content:space-between;gap:.5em;font-size:.85em;white-space:nowrap');
        el(head, 'overflow:hidden;text-overflow:ellipsis', c.name.replace(/^the /, '').replace(/^.*’s /, '').replace(/^./, (m) => m.toUpperCase()));
        const note = el(head, `color:${BAD}`);
        const fill = el(el(row, 'height:.4em;background:#ffffff22;border-radius:.2em;overflow:hidden;margin-top:.15em'), 'height:100%;transform-origin:left;transition:transform .2s');
        q = this.cells[i] = { row, fill, note, key: '' };
      }
      const k = `${Math.round(c.hp * 50)}${c.state}`;
      if (k === q.key) return;
      q.key = k; q.fill.style.transform = `scaleX(${c.hp})`; q.fill.style.background = healthColor(c.hp);
      q.note.textContent = NOTE[c.state]; q.note.style.color = c.state === 'pranked' ? '#c9a2ff' : BAD;
      q.row.style.opacity = c.state === 'out' ? '0.45' : '1';
    });
    const k = `${ammo}/${max}${key}${aim}`;
    if (k === this.shown) return;
    this.shown = k;
    this.cap!.textContent = `Confetti ${ammo}/${max} · ${key}`;
    this.shots!.replaceChildren();
    for (let i = 0; i < max; i++) el(this.shots!, `flex:1;border-radius:.1em;background:${i < ammo ? (ammo <= 2 ? BAD : GOOD) : '#ffffff22'}`);
    this.aim!.textContent = ammo ? aim : 'Empty · find a green crate';
  }
  get up() { return !!this.root; }
}
