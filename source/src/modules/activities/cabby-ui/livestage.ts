import type { Child, Kit, LiveMap, MapSpec } from '../../hud/phone-os/api.ts';
import { stage } from './kit/index.ts';

const CLEAR: Partial<MapSpec> = { center: undefined, span: undefined, pins: [], zones: [], path: [], route: undefined, follow: false, me: true, color: undefined };

export function liveStage(ui: Kit) {
  const map: LiveMap = ui.liveMap({ height: 'fill' });
  let bottom = 260, top = 90;
  const pad = () => ({ top, bottom, left: 8, right: 8 });
  return {
    map,
    show(spec: MapSpec) { map.update({ ...CLEAR, ...spec, height: 'fill', padding: pad() }); },
    build(o: { top?: Child | Child[]; sheet?: Child | Child[]; cls?: string }): HTMLElement {
      const el = stage(ui, { ...o, map: map.el });
      requestAnimationFrame(() => {
        const s = el.querySelector<HTMLElement>('.cb-stage-sheet'), h = el.querySelector<HTMLElement>('.cb-stage-top');
        const b = s ? Math.max(0, el.clientHeight - s.offsetTop) + 8 : 0, t = h ? h.offsetTop + h.offsetHeight : 50;
        if (el.isConnected && (Math.abs(b - bottom) > 4 || Math.abs(t - top) > 4)) { bottom = b; top = t; map.update({ padding: pad() }); }
      });
      return el;
    },
  };
}
