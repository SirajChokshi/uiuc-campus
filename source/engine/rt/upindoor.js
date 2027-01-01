



export function upindoor(app, api, able) {
  let rests = true, held = false;
  const state = api.state;
  state.rests = 0;
  Object.defineProperties(api, {
    rests: { configurable: true, enumerable: true, get: () => rests, set: (v) => { rests = !!v; } },
    composed: { configurable: true, enumerable: true, get: () => !rests && !app.skipPost && !app.only && able() },
  });
  return {
    follow() {
      const s = app.solo;
      if (s?.instep) return false;
      const now = rests && !!s;
      if (now === held) return false;
      held = now; state.rests++;
      return true;
    },
    get held() { return held; },
  };
}
