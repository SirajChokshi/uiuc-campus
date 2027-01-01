(function (g, dir, base) {
  if (g.__packs || typeof g.fetch !== 'function') return;
  g.__packs = base;
  if (g.ServiceWorkerContainer) g.ServiceWorkerContainer.prototype.register = function () { return Promise.reject(new TypeError('service workers are off')); };
  var inner = g.fetch, home = g.location.origin, pack = /^p-[0-9a-f]{64}\.bin$/;
  g.fetch = function fetch(input, init) {
    var req = typeof Request === 'function' && input instanceof Request, raw = req ? input.url : String(input);
    if (raw.indexOf('p-') < 0) return inner.call(g, input, init);
    var u;
    try { u = new URL(raw, g.location.href); } catch (e) { return inner.call(g, input, init); }
    var name = u.pathname.slice(dir.length);
    if (u.origin !== home || u.pathname.indexOf(dir) !== 0 || !pack.test(name)) return inner.call(g, input, init);
    var o = init || {}, method = String(o.method || (req ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return Promise.reject(new TypeError('packs are read-only'));
    var range = new Headers(o.headers || (req ? input.headers : undefined)).get('range');
    var out = { method: method, mode: 'cors', credentials: 'omit' };
    if (range && /^bytes=\d+-\d*$/.test(range)) out.headers = { range: range };
    var signal = o.signal || (req ? input.signal : undefined);
    if (signal) out.signal = signal;
    var cache = o.cache || (req ? input.cache : undefined);
    if (cache && cache !== 'default' && cache !== 'only-if-cached') out.cache = cache;
    if (o.priority) out.priority = o.priority;
    return inner.call(g, base + name, out);
  };
})(globalThis, __DIR__, __BASE__);
