
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Gender, GenderVoice, Pronouns } from '../../characters/api.ts';


export type Child = Node | string | number | null | undefined | false;
export type Content = Child | readonly Child[];

export type Tint = 'blue' | 'green' | 'red' | 'orange' | 'yellow' | 'pink' | 'purple' | 'indigo' | 'teal' | 'mint' | 'cyan' | 'brown' | 'gray' | 'ink';
export type Color = Tint | (string & {});

export type Glyph = string | { path: string; fill?: boolean };

export interface AppIcon {
  bg: Color | readonly [Color, Color];
  glyph?: Glyph;
  fg?: Color;
  text?: string;
  svg?: string;
}

export interface PhoneApp {
  id: string;
  name: string;
  icon: AppIcon;
  tint?: Color;
  order?: number;
  dock?: boolean;
  appearance?: 'light' | 'dark';
  available?(): boolean;
  badge?(): number;
  root?(app: AppHost): PageSpec;
  launch?(phone: PhoneService): void;
  resume?: boolean;
  widget?: WidgetSpec;
  setup?(phone: PhoneService): void;
  tick?(dt: number, phone: PhoneService): void;
  claims?: readonly string[];
  claimsActivity?(a: { id: string; kind: string; name: string }): boolean;
}

export interface WidgetSpec {
  size?: 'small' | 'wide';
  order?: number;
  build(phone: PhoneService): Content;
  live?(): string;
  params?(): Params | undefined;
}

export interface AppHost {
  readonly id: string;
  readonly ctx: Ctx;
  readonly phone: PhoneService;
  readonly ui: Kit;
  readonly params: Params;
  push(page: PageSpec): Page;
  replace(page: PageSpec): Page;
  back(): void;
  popToRoot(): void;
  sheet(page: PageSpec): Page;
  confirm(o: { title: string; text?: string; action: string; cancel?: string; destructive?: boolean; run(): void }): void;
  toast(text: string, glyph?: Glyph): void;
  leave(then?: () => void): void;
  onEnd(fn: () => void): void;
  readonly top: Page;
}

export type Params = Record<string, string | number | boolean | undefined>;

export type Control = 'up' | 'down' | 'left' | 'right' | 'select' | 'back' | 'alt' | 'alt2' | 'prev' | 'next' | 'zoomIn' | 'zoomOut';

export interface KeyHint {
  keys: string | string[];
  pad?: string[] | null;
  label: string;
}

export interface PageSpec {
  title?: string;
  subtitle?: string;
  large?: boolean;
  style?: 'grouped' | 'plain' | 'bleed' | 'full';
  chrome?: 'light' | 'dark';
  className?: string;
  build(page: Page): Content;
  footer?(page: Page): Content;
  actions?(page: Page): Content;
  tabs?: readonly { id: string; label: string; glyph: Glyph; badge?: () => number }[];
  tab?: string;
  live?(): string;
  frame?(dt: number, page: Page): void;
  control?(c: Control | null, e: { code: string; repeat: boolean }, page: Page): boolean | void;
  keyUp?(code: string, page: Page): void;
  hints?: readonly KeyHint[];
  focus?: 'first' | 'last' | 'none';
  stickToEnd?: boolean;
  onBack?(page: Page): boolean | void;
  onShow?(page: Page): void;
  onHide?(page: Page): void;
  onClose?(page: Page): void;
}

export interface Page {
  readonly app: AppHost;
  readonly ui: Kit;
  readonly el: HTMLElement;
  readonly body: HTMLElement;
  tab: string;
  readonly state: Record<string, unknown>;
  refresh(): void;
  setTitle(title: string, subtitle?: string): void;
  setChrome(c: 'light' | 'dark' | undefined): void;
  setHints(h: readonly KeyHint[] | undefined): void;
  focus(el: HTMLElement): void;
  readonly focused: HTMLElement | null;
  close(): void;
  readonly visible: boolean;
}


export interface TapOptions {
  disabled?: boolean;
  key?: string;
  autofocus?: boolean;
  adjust?(dir: -1 | 1): void;
  label?: string;
}

export interface RowSpec extends TapOptions {
  title: string;
  subtitle?: string;
  glyph?: Glyph;
  color?: Color;
  lead?: Child;
  value?: string | number;
  trail?: Child;
  chevron?: boolean;
  tone?: 'tint' | 'destructive' | 'muted';
  wrap?: boolean;
  run?(): void;
}

export interface ButtonSpec extends TapOptions {
  label?: string;
  glyph?: Glyph;
  kind?: 'filled' | 'tinted' | 'gray' | 'plain' | 'destructive';
  size?: 'large' | 'medium' | 'small';
  color?: Color;
  block?: boolean;
  run(): void;
}

export interface MapPin {
  at: XZ; color?: Color; glyph?: Glyph; label?: string;
  heading?: number;
  size?: number;
}
export interface MapZone { at: XZ;   radius: number; color?: Color; label?: string }
export interface MapPadding { top?: number; right?: number; bottom?: number; left?: number }
export interface MapSpec {
  center?: XZ;
  span?: number;
  height?: number | 'fill';
  pins?: readonly MapPin[];
  zones?: readonly MapZone[];
  padding?: MapPadding;
  follow?: boolean;
  path?: readonly XZ[];
  route?: { from: XZ; to: XZ; mode?: 'drive' | 'walk' };
  me?: boolean;
  color?: Color;
}

export interface LiveMap {
  readonly el: HTMLElement;
  readonly overlay: HTMLElement;
  update(o: Partial<MapSpec>): void;
  project(at: XZ): [number, number];
  unproject(x: number, y: number): XZ;
  onView(fn: () => void): () => void;
}

export interface Kit {
  el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, ...kids: Child[]): HTMLElementTagNameMap[K];
  div(cls: string, ...kids: Child[]): HTMLDivElement;
  tap<E extends HTMLElement>(el: E, run: () => void, o?: TapOptions): E;
  glyph(g: Glyph, cls?: string): SVGSVGElement;
  icon(g: Glyph, color?: Color, size?: number): HTMLElement;
  appIcon(icon: AppIcon, size?: number): HTMLElement;
  section(o: { title?: string; footer?: string } | null, ...rows: Content[]): HTMLElement;
  row(r: RowSpec): HTMLElement;
  button(b: ButtonSpec): HTMLElement;
  iconButton(g: Glyph, label: string, run: () => void, o?: TapOptions & { color?: Color }): HTMLElement;
  toggle(r: Omit<RowSpec, 'run' | 'value' | 'trail'> & { on: boolean; change(on: boolean): void }): HTMLElement;
  segmented<T extends string>(o: { options: readonly (readonly [T, string])[]; value: T; change(v: T): void }): HTMLElement;
  slider(o: { label: string; value: number; min: number; max: number; step?: number; format?(v: number): string; change(v: number): void }): HTMLElement;
  card(o: { cls?: string; run?(): void; key?: string; color?: Color } | null, ...kids: Child[]): HTMLElement;
  hero(o: { eyebrow?: string; title: string; text?: string; glyph?: Glyph; color?: Color; art?: Child }, ...kids: Child[]): HTMLElement;
  text(s: string | number, style?: 'largeTitle' | 'title' | 'title2' | 'title3' | 'headline' | 'body' | 'callout' | 'subhead' | 'footnote' | 'caption', tone?: 'secondary' | 'tertiary' | Color): HTMLElement;
  hstack(gap: number, ...kids: Child[]): HTMLElement;
  vstack(gap: number, ...kids: Child[]): HTMLElement;
  grid(cols: number, ...kids: Child[]): HTMLElement;
  spacer(): HTMLElement;
  pill(s: string, color?: Color, glyph?: Glyph): HTMLElement;
  stat(label: string, value: string | number, o?: { glyph?: Glyph; color?: Color }): HTMLElement;
  progress(v: number, color?: Color): HTMLElement;
  ring(v: number, o?: { color?: Color; size?: number; label?: string }): HTMLElement;
  stars(v: number, max?: number): HTMLElement;
  avatar(o: { name: string; color?: Color; glyph?: Glyph; emoji?: string; size?: number; gender?: Gender }): HTMLElement;
  empty(o: { glyph?: Glyph; title: string; text?: string }, ...kids: Child[]): HTMLElement;
  map(o: MapSpec): HTMLElement;
  liveMap(o: MapSpec): LiveMap;
  color(c: Color): string;
}


export interface Notice {
  app: string;
  title: string;
  body?: string;
  id?: string;
  params?: Params;
  run?(): void;
  avatar?: { name: string; color?: Color; glyph?: Glyph; emoji?: string; gender?: Gender };
  level?: 'passive' | 'active' | 'urgent';
  seconds?: number;
  sound?: string | false;
  actions?: readonly NoticeAction[];
}
export interface NoticeAction { label: string; run(): void; kind?: 'primary' | 'destructive' | 'plain' }

export interface LiveActivity {
  app: string;
  title: string;
  detail?: string;
  short?: string;
  glyph?: Glyph;
  color?: Color;
  progress?: number;
  params?: Params;
}


export interface Contact {
  id: string;
  name: string;
  about?: string;
  gender?: Gender;
  role?: string;
  identity?: string;
  voice?: GenderVoice;
  pronouns?: Pronouns;
  service?: boolean;
  color?: Color;
  glyph?: Glyph;
  emoji?: string;
  members?: readonly string[];
  pinned?: boolean;
  openers?(): readonly Reply[];
}

export type Attachment =
  | { type: 'photo'; photo?: string; art?: string; caption?: string }
  | { type: 'place'; at: XZ; name: string; detail?: string }
  | { type: 'money'; amount: number; note?: string }
  | { type: 'link'; app: string; title: string; detail?: string; params?: Params; glyph?: Glyph; color?: Color };

export interface Reply {
  id: string;
  text: string;
  hint?: string;
  intent?: 'accept' | 'decline' | 'later' | 'ask';
  blocked?: string | (() => string);
  leave?: boolean;
  keep?: boolean;
  run?(): void;
}

export interface TextSpec {
  from: string;
  by?: string;
  text?: string | readonly string[];
  attach?: Attachment;
  replies?: readonly Reply[];
  prompt?: string;
  expires?: number;
  onExpire?(): void;
  once?: string;
  now?: boolean;
  quiet?: boolean;
  urgent?: boolean;
  save?: boolean;
}

export interface Message {
  readonly id: number;
  readonly mine: boolean;
  readonly by?: string;
  readonly text: string;
  readonly attach?: Attachment;
  readonly hour: number;
  readonly at: number;
  readonly read?: boolean;
  readonly reaction?: string;
}

export interface Thread {
  readonly contact: Contact;
  readonly messages: readonly Message[];
  readonly unread: number;
  readonly typing: boolean;
  readonly replies: readonly Reply[];
  readonly prompt?: string;
}

export interface Messages {
  contact(c: Contact): void;
  get(id: string): Contact | undefined;
  words?(text: string, id: string): string;
  restored?(id: string): boolean;
  readonly contacts: readonly Contact[];
  readonly threads: readonly Thread[];
  thread(id: string): Thread | undefined;
  send(t: TextSpec): boolean;
  say(to: string, text: string, attach?: Attachment): void;
  ask(id: string, replies: readonly Reply[], o?: { prompt?: string; expires?: number; onExpire?(): void }): void;
  withdraw(prompt: string): void;
  pending(prompt: string): boolean;
  reply(id: string, replyId: string): boolean;
  react(id: string, emoji: string): void;
  seen(once: string): boolean;
  readonly unread: number;
  markRead(id: string): void;
  art(name: string, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void;
  onChange(fn: (id: string) => void): () => void;
}


export interface Photo {
  readonly id: string;
  readonly w: number;
  readonly h: number;
  readonly taken: number;
  readonly hour: number;
  readonly at: XZ;
  readonly place: string;
  readonly favorite: boolean;
  readonly selfie?: boolean;
  readonly tags?: readonly string[];
}

export interface Photos {
  readonly list: readonly Photo[];
  readonly max: number;
  readonly ready: Promise<void>;
  get(id: string): Photo | undefined;
  url(id: string, size?: 'thumb' | 'full'): Promise<string>;
  add(image: Blob, meta?: Partial<Omit<Photo, 'id'>>): Promise<Photo | null>;
  remove(id: string): Promise<void>;
  favorite(id: string, on: boolean): void;
  onChange(fn: () => void): () => void;
}


export interface PhonePrefs {
  appearance: 'auto' | 'light' | 'dark';
  wallpaper: string;
  quiet: boolean;
  sounds: boolean;
}

export interface PhoneService {
  readonly ctx: Ctx;
  readonly ui: Kit;
  register(app: PhoneApp): () => void;
  readonly apps: readonly PhoneApp[];
  app(id: string): PhoneApp | undefined;
  claimedBy(kind: string): PhoneApp | undefined;
  ownerOf(a: { id: string; kind: string; name: string }): PhoneApp | undefined;

  readonly isOpen: boolean;
  readonly current: string | null;
  open(app?: string, params?: Params): boolean;
  close(): void;
  home(): void;
  refresh(): void;

  notify(n: Notice): string;
  dismiss(id: string): void;
  readonly showing: string | null;
  noticeState(id: string): 'showing' | 'queued' | 'stored' | 'gone';
  live(key: string, a: LiveActivity | null): void;

  readonly messages: Messages;
  readonly photos: Photos;

  readonly appearance: 'light' | 'dark';
  readonly prefs: Readonly<PhonePrefs>;
  setPrefs(p: Partial<PhonePrefs>): void;

  load<T>(key: string, fallback: T): T;
  store(key: string, value: unknown): void;

  readonly idle: boolean;
  readonly played: number;
  keyName(): string;

  me(): XZ;
  hour(): number;
  placeName(at?: XZ): string;
  fmt: { money(v: number): string; dist(m: number): string; clock(hour: number): string; duration(sec: number): string; timer(sec: number): string };
  route(at: XZ | null, name?: string): void;
  showMap(at?: XZ, name?: string): void;
  travelBlock(): string;
  travel(at: XZ, name: string): void;
  sound(name: PhoneSound | (string & {})): void;
  haptic(strength?: number): void;
}

export type PhoneSound = 'tap' | 'back' | 'toggle' | 'notify' | 'receive' | 'send' | 'shutter' | 'unlock' | 'lock' | 'success' | 'error' | 'pay';


interface Registry { apps: Map<string, PhoneApp>; host?: (app: PhoneApp) => () => void; drop?(app: PhoneApp): void; waiting: ((p: PhoneService) => void)[]; service?: PhoneService }
const KEY = Symbol.for('campus.phone.registry');
const reg = (): Registry => ((globalThis as Record<symbol, unknown>)[KEY] ??= { apps: new Map(), waiting: [] }) as Registry;

export const defineApp = (app: PhoneApp): PhoneApp => app;

export function registerApp(app: PhoneApp): () => void {
  const r = reg();
  if (r.host) return r.host(app);
  r.apps.set(app.id, app);
  return () => { if (r.apps.get(app.id) === app) { r.apps.delete(app.id); r.drop?.(app); } };
}

export function whenPhone(fn: (p: PhoneService) => void): void {
  const r = reg();
  if (r.service) fn(r.service); else r.waiting.push(fn);
}

export function attachPhone(service: PhoneService, host: (app: PhoneApp) => () => void, drop: (app: PhoneApp) => void): void {
  const r = reg();
  r.service = service; r.host = host; r.drop = drop;
  for (const a of r.apps.values()) host(a);
  for (const fn of r.waiting.splice(0)) { try { fn(service); } catch (e) { console.error('[phone]', e); } }
}

declare module '../../../core/types.ts' {
  interface Services {
    phone?: PhoneService;
  }
  interface GameEvents {
    'phone:open': { app: string | null };
    'phone:close': {};
    'phone:app': { app: string | null };
    'phone:message': { contact: string; text: string };
    'phone:reply': { contact: string; prompt?: string; reply: string; intent?: Reply['intent'] };
    'phone:photo': { photo: Photo };
    'phone:notice': { id: string; app: string; state: 'shown' | 'hidden'; action?: number };
  }
}
