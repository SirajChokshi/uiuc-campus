// How much shader code each entry point of a WGSL module reaches, in characters.

/** Returns (entry) => characters of the functions `entry` reaches. */
export function sizer(src) {
  const code = src.includes('//') ? src.replace(/\/\/[^\n]*/g, '') : src;
  const fns = new Map(), re = /\bfn\s+([A-Za-z_]\w*)\s*\(/g;
  let m;
  while ((m = re.exec(code))) {
    const a = code.indexOf('{', m.index);
    if (a < 0) break;
    let i = a + 1, depth = 1;
    for (; i < code.length && depth; i++) { const c = code.charCodeAt(i); if (c === 123) depth++; else if (c === 125) depth--; }
    fns.set(m[1], { a, b: i, calls: null });
    re.lastIndex = i;
  }
  const calls = (f) => {
    if (!f.calls) {
      const s = new Set(), body = code.slice(f.a, f.b), r = /([A-Za-z_]\w*)\s*\(/g;
      let x;
      while ((x = r.exec(body))) if (fns.has(x[1])) s.add(x[1]);
      f.calls = [...s];
    }
    return f.calls;
  };
  const memo = new Map();
  return (entry) => {
    if (!entry || !fns.has(entry)) return code.length;
    let n = memo.get(entry);
    if (n !== undefined) return n;
    n = 0;
    const seen = new Set([entry]), todo = [entry];
    while (todo.length) {
      const f = fns.get(todo.pop());
      n += f.b - f.a;
      for (const c of calls(f)) if (!seen.has(c)) { seen.add(c); todo.push(c); }
    }
    memo.set(entry, n);
    return n;
  };
}
