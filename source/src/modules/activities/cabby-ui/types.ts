import type { AppHost, Content, Control, KeyHint, Page, PhoneService } from '../../hud/phone-os/api.ts';
import type { CabbyService, GigsService } from '../cabby-core/api.ts';

export interface CabbyApp { app: AppHost; cabby: CabbyService }
export interface GigsApp { app: AppHost; gigs: GigsService }

export interface Tab {
  id: string;
  label: string;
  glyph: string;
  badge?(): number;
  map?: boolean;
  build(page: Page): Content;
  live?(): string;
  frame?(dt: number, page: Page): void;
  control?(c: Control | null, page: Page): boolean | void;
  hints?: readonly KeyHint[];
  onShow?(page: Page): void;
  onHide?(page: Page): void;
}

export interface Background { tick?(dt: number, phone: PhoneService): void; stop?(): void }
