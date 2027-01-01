import * as THREE from 'three/webgpu';
import type { App } from '../app.ts';
import { h, icon, set, show } from '../dom.ts';
import { carErrand, carLabel, pointerAt, stepsAlong } from './tocar.ts';
import './tocar.css';

const v3 = new THREE.Vector3();

interface View { e: HTMLElement; arrow: HTMLElement; d: HTMLElement; edge: boolean; steps: HTMLElement[] }
const STEPS = 10, EVERY = 3, AHEAD = 12;
const views = new WeakMap<HTMLElement, View>();

export function pointToCar(app: App, hud: HTMLElement) {
  const { ctx } = app, c = carErrand(ctx);
  let v = views.get(hud);
  if (!c || !app.nav.target || ctx.services.interiors?.inside || hud.hidden) {
    if (v && !v.e.hidden) { show(v.e, false); for (const s of v.steps) show(s, false); v.e.parentElement!.classList.remove('gc-leading'); }
    return;
  }
  if (!v) {
    const pins = hud.querySelector<HTMLElement>('.gc-pins');
    if (!pins) return;
    const arrow = h('b'), d = h('span'), e = h('div', 'gc-tocar', arrow, h('i', '', icon('car')), d);
    const steps = Array.from({ length: STEPS }, () => h('u', 'gc-tocar-step'));
    for (const s of steps) s.hidden = true;
    pins.append(...steps, e);
    views.set(hud, (v = { e, arrow, d, edge: false, steps }));
    e.hidden = true;
  }
  const p = c.car.position, line = app.nav.line(), y = ctx.services.player.position.y;
  const ground = (x: number, z: number) => ctx.services.world?.groundY?.(x, z, y) ?? ctx.geo.height(x, z);
  ctx.camera.updateMatrixWorld();
  const dots = stepsAlong(line, EVERY * 2.5, EVERY, STEPS);
  v.steps.forEach((s, i) => {
    const q = dots[i];
    if (q) {
      v3.set(q[0], ground(q[0], q[1]) + 0.15, q[1]).applyMatrix4(ctx.camera.matrixWorldInverse);
      if (v3.z < -0.5) {
        v3.applyMatrix4(ctx.camera.projectionMatrix);
        show(s, true);
        s.style.transform = `translate(${Math.round((v3.x * 0.5 + 0.5) * innerWidth)}px, ${Math.round((0.5 - v3.y * 0.5) * innerHeight)}px) scale(${(1.2 - i * 0.07).toFixed(2)})`;
        return;
      }
    }
    show(s, false);
  });
  const ahead = app.nav.left > AHEAD + 5 ? stepsAlong(line, AHEAD, 1, 1)[0] : null;
  if (ahead) v3.set(ahead[0], ground(ahead[0], ahead[1]) + 2.2, ahead[1]); else v3.set(p.x, p.y + 2.6, p.z);
  v3.applyMatrix4(ctx.camera.matrixWorldInverse);
  const behind = v3.z > -0.5, side = v3.x;
  v3.applyMatrix4(ctx.camera.projectionMatrix);
  const q = pointerAt(v3.x, v3.y, behind, side);
  if (v.e.hidden) { show(v.e, true); v.e.parentElement!.classList.add('gc-leading'); }
  v.e.style.transform = `translate(${Math.round((q.x * 0.5 + 0.5) * innerWidth)}px, ${Math.round((0.5 - q.y * 0.5) * innerHeight)}px)`;
  if (q.edge !== v.edge) { v.edge = q.edge; v.e.classList.toggle('edge', q.edge); }
  if (q.edge) v.arrow.style.transform = `rotate(${q.angle.toFixed(0)}deg)`;
  set(v.d, `${carLabel(ctx)} · ${app.fmtDist(app.nav.left)}`);
  const room = Math.min(120, innerWidth / 4), mid = (q.x * 0.5 + 0.5) * innerWidth;
  v.d.style.translate = `calc(-50% + ${Math.round(Math.min(innerWidth - room, Math.max(room, mid)) - mid)}px) 0`;
}
