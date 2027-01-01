(function (g, at, size) {
  if (g.__unzip || typeof g.fetch !== 'function') return;
  g.__unzip = at;
  var inner = g.fetch, home = g.location.origin;
  g.fetch = function fetch(input, init) {
    var req = typeof Request === 'function' && input instanceof Request, raw = req ? input.url : String(input);
    if (raw.indexOf('manifest.json') < 0) return inner.call(g, input, init);
    var u;
    try { u = new URL(raw, g.location.href); } catch (e) { return inner.call(g, input, init); }
    if (u.origin !== home || u.pathname !== at) return inner.call(g, input, init);
    var o = init || {}, method = String(o.method || (req ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return inner.call(g, input, init);
    var ask = { method: method };
    var signal = o.signal || (req ? input.signal : undefined);
    if (signal) ask.signal = signal;
    var cache = o.cache || (req ? input.cache : undefined);
    if (cache && cache !== 'default' && cache !== 'only-if-cached') ask.cache = cache;
    if (o.priority) ask.priority = o.priority;
    return inner.call(g, home + at, ask).then(function (r) {
      if (r.status !== 200 || /html/i.test(r.headers.get('content-type') || '')) return r;
      var h = new Headers(r.headers);
      h.set('content-type', 'application/json');
      h.set('content-length', String(size));
      h.delete('content-encoding');
      var body = method === 'HEAD' || !r.body ? null : r.body.pipeThrough(new DecompressionStream('gzip'));
      var out = new Response(body, { status: 200, statusText: 'OK', headers: h });
      var mark = function (x) {
        Object.defineProperty(x, 'url', { value: u.href });
        Object.defineProperty(x, 'type', { value: r.type });
        var clone = x.clone.bind(x);
        x.clone = function () { return mark(clone()); };
        return x;
      };
      return mark(out);
    });
  };
})(globalThis, __AT__, __SIZE__);
