import * as THREE from 'three/webgpu';
import type { App } from '../app.ts';
import { h, icon, set, show } from '../dom.ts';
import { carErrand, pointerAt } from './tocar.ts';
import './tocar.css';

const v3 = new THREE.Vector3();

interface View { e: HTMLElement; arrow: HTMLElement; d: HTMLElement; edge: boolean }
const views = new WeakMap<HTMLElement, View>();

export function pointToCar(app: App, hud: HTMLElement) {
  const { ctx } = app, c = carErrand(ctx);
  let v = views.get(hud);
  if (!c || !app.nav.target || ctx.services.interiors?.inside || hud.hidden) {
    if (v && !v.e.hidden) { show(v.e, false); v.e.parentElement!.classList.remove('gc-leading'); }
    return;
  }
  if (!v) {
    const pins = hud.querySelector<HTMLElement>('.gc-pins');
    if (!pins) return;
    const arrow = h('b'), d = h('span'), e = h('div', 'gc-tocar', arrow, h('i', '', icon('car')), d);
    pins.append(e);
    views.set(hud, (v = { e, arrow, d, edge: false }));
    e.hidden = true;
  }
  const p = c.car.position;
  ctx.camera.updateMatrixWorld();
  v3.set(p.x, p.y + 2.6, p.z).applyMatrix4(ctx.camera.matrixWorldInverse);
  const behind = v3.z > -0.5, side = v3.x;
  v3.applyMatrix4(ctx.camera.projectionMatrix);
  const q = pointerAt(v3.x, v3.y, behind, side);
  if (v.e.hidden) { show(v.e, true); v.e.parentElement!.classList.add('gc-leading'); }
  v.e.style.transform = `translate(${Math.round((q.x * 0.5 + 0.5) * innerWidth)}px, ${Math.round((0.5 - q.y * 0.5) * innerHeight)}px)`;
  if (q.edge !== v.edge) { v.edge = q.edge; v.e.classList.toggle('edge', q.edge); }
  if (q.edge) v.arrow.style.transform = `rotate(${q.angle.toFixed(0)}deg)`;
  set(v.d, app.fmtDist(app.nav.left));
}
