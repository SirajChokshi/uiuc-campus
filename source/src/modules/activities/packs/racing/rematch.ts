import type { PackHost } from '../../packs.ts';
import { hintRematch } from './results.ts';
import { isBike } from './run.ts';

const ARM = 1.2, OPEN = 10, PATIENCE = 10;

let offer: { id: string; age: number; held: number; off?: () => void; hint: boolean } | undefined;
let taken: string | undefined;

export function offerRematch(id: string) { dropRematch(); offer = { id, age: 0, held: 0, hint: false }; }

export function dropRematch() { offer?.off?.(); offer = undefined; }

export function takesRematch(id: string) { const yes = taken === id; if (yes) taken = undefined; return yes; }

function accept(host: PackHost, id: string) {
  dropRematch();
  const { ctx } = host, car = host.car;
  if (car && car.owner === 'activities' && car.health < 90) ctx.services.vehicles.exit();
  ctx.services.audio?.play('select', { volume: 0.6 });
  taken = id;
  try { host.start(id, true); } finally { taken = undefined; }
}

export function ageRematch(dt: number, host: PackHost) {
  const o = offer;
  if (!o) return;
  const S = host.ctx.services;
  if ((S.police?.level ?? 0) > 0 || S.player.dead || S.transit?.riding || host.indoors) { dropRematch(); return; }
  const car = host.car;
  const skids = !!car && isBike(car.kind) && Math.abs(car.speed) > 2.5;
  if (skids !== o.hint) { o.hint = skids; hintRematch(skids); }
  if (o.age >= ARM && skids && o.held < PATIENCE) { o.held += dt; return; }
  const was = o.age;
  o.age = o.age < ARM ? Math.min(ARM, o.age + dt) : o.age + dt;
  if (o.age - ARM > OPEN) { dropRematch(); return; }
  if (was < ARM && o.age >= ARM) {
    o.off = host.ctx.interactions.add({
      label: 'Rematch', at: null, priority: 3,
      enabled: () => {
        const c = host.car, mode = S.player.mode;
        return !host.active && (mode === 'foot' || mode === 'drive') && !(c && isBike(c.kind) && Math.abs(c.speed) > 2.5);
      },
      run: () => accept(host, o.id),
    });
  }
}
