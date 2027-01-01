import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { doorExt } from './door-ext.ts';
import { Fader } from './door-split.ts';
import { door } from './door.ts';
import { walkinOff } from './walkin-base-switch.ts';
import { lightHost } from './walkin-light-host.ts';
import type { Door, Doorlight } from './walkin-light-look.ts';
import { WalkinLight, type Found, type Peer } from './walkin-light.ts';

const lit = ((): Doorlight | null => { try { return Object.values(import.meta.glob<Doorlight>('./doorlight.ts', { eager: true, import: 'doorlight' }))[0] ?? null; } catch { return null; } })();

function fader() {
  const V = doorExt.core?.views, E: Any = cut.engine;
  if (!V || !('fader' in V) || !V.I?.dev || !E?.format) return undefined;
  return (V.fader ??= new Fader(V.I.dev, E.format)).job as Promise<void>;
}

const peer = ((): Peer | null => { try { return Object.values(import.meta.glob<Peer>('../core/hillclimb/walkin-view-hooks.ts', { eager: true, import: 'doorway' }))[0] ?? null; } catch { return null; } })();

const alone = (() => { try { return Object.keys(import.meta.glob('./doorlight-scale.ts')).length > 0; } catch { return false; } })();

const found: Found = { door: door as Door, light: lit, fader, peer, alone };
const find = () => { found.light = lit ?? (globalThis as Any).__doorlight ?? null; return found; };

export const lane: Lane = {
  open(ctx: Ctx) {
    if (walkinOff || ctx.config.capture) return;
    const L = new WalkinLight(ctx, find);
    cut.notes.walkinLight = L.stats;
    (globalThis as Any).__walkinLight = L;
    lightHost.of = () => L;
  },
};
