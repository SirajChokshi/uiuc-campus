// gc-up2 rests on frames the game composes itself (`app.solo`): the street seen from indoors and doorway views.
// Those frames are drawn at full size, as the game's indoor savings and doorway blends expect.
//
//   app.up2.composed   whether gc-up2 would draw a frame the game composes; known before that frame begins
//   app.up2.rests      false keeps gc-up2 on in such frames, as before
//   app.gc.up2.rests   how often it stepped aside or came back

/** `able()` tells whether gc-up2 would draw an ordinary frame now. */
export function upindoor(app, api, able) {
  let rests = true, held = false;
  const state = api.state;
  state.rests = 0;
  Object.defineProperties(api, {
    rests: { configurable: true, enumerable: true, get: () => rests, set: (v) => { rests = !!v; } },
    composed: { configurable: true, enumerable: true, get: () => !rests && !app.skipPost && !app.only && able() },
  });
  return {
    /** Before a frame is drawn. True when the answer changed. */
    follow() {
      const s = app.solo;
      // Hidden frames that only keep the engine awake take whatever targets stand.
      if (s?.instep) return false;
      const now = rests && !!s;
      if (now === held) return false;
      held = now; state.rests++;
      return true;
    },
    /** Holds between frames too, so that a resize there keeps the size in use. */
    get held() { return held; },
  };
}
