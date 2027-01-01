import type { App } from '../app.ts';
import type { PhoneApp } from './api.ts';
import type { OS } from './os.ts';

export interface Plugin {
  order?: number;
  install(p: { os: OS; hud: App }): PhoneApp | PhoneApp[] | void | { apps?: PhoneApp[]; tick?(dt: number): void };
}
export const plugin = (p: Plugin) => p;
