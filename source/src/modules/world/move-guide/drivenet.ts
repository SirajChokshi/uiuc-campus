import type { GNode } from '../graph.ts';
import type { Router } from '../route.ts';

export interface DriveNet { router: Router;   penalty: (n: GNode) => number }

const nets = new WeakMap<object, () => DriveNet>();

export function shareDriveNet(ctx: object, router: () => Router, penalty: (n: GNode) => number) {
  let net: DriveNet | undefined;
  nets.set(ctx, () => (net ??= { router: router(), penalty }));
}

export const driveNet = (ctx: object): DriveNet | undefined => nets.get(ctx)?.();
