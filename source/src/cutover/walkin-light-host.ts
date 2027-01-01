
type Any = any;

export interface LightKit {
  w: Any;
  prepare(hero: Any, level: number, door: Any): Any;
  prepared(): Any;
  freshen(load: Any, on: boolean): void;
}

export interface LightHost {
  readonly view: null;
  readonly easing: boolean;
  hold(place: Any): void;
  before(): void;
  after(): void;
  rest(): void;
  part(kit: LightKit): Any;
}

export const lightHost: { of: ((ctx: Any) => LightHost | null) | null } = { of: null };
