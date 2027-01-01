import type { App } from '../app.ts';
import type { AppHost, PageSpec } from '../phone-os/api.ts';
import type { OS } from '../phone-os/os.ts';
import type { MessageStore } from './store.ts';

export interface Msg {
  os: OS;
  hud: App;
  store: MessageStore;
  thread(app: AppHost, id: string): PageSpec;
  info?(app: AppHost, id: string, from?: string): void;
}

export type InfoLink = (app: AppHost, id: string, from: string | undefined, open: (id: string) => void) => boolean;
export const links = new WeakMap<object, InfoLink>();
export const visited = new WeakMap<AppHost, string>();
