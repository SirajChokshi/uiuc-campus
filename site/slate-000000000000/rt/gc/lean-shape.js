// Reads the numbers out of look code that gc-lean and others stand in for, so that retuning it carries over.

const NUM = /(?<![\w.])\d+(?:\.\d+)?(?:e-?\d+)?/g;
const bare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(NUM, (n) => `\u0001${n}\u0002`).replace(/[\s()]/g, '');
const made = new Map();

/**
 * The numbers of `text` when it has the shape of `like`, spacing and parentheses aside, or null.
 * `like` is written with today's numbers; each of them may differ in `text`.
 */
export function numbers(text, like) {
  if (!text) return null;
  let re = made.get(like);
  if (!re) {
    const parts = bare(like).split(/\u0001[^\u0002]*\u0002/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    made.set(like, (re = new RegExp(`^${parts.join('\u0001([^\u0002]*)\u0002')}$`)));
  }
  const m = re.exec(bare(text));
  return m && m.slice(1);
}

/** Whether `text` has the shape of `like`. */
export const same = (text, like) => !!text && bare(text) === bare(like);

/** `e` without parentheses around the whole of it. */
export function unwrap(e) {
  e = e.trim();
  while (e.startsWith('(') && e.endsWith(')')) {
    let d = 0, i = 0;
    for (; i < e.length; i++) { if (e[i] === '(') d++; else if (e[i] === ')' && !--d) break; }
    if (i < e.length - 1) break;
    e = e.slice(1, -1).trim();
  }
  return e;
}

/** Names an expression reads, leaving out fields and calls of `known` functions. */
export const names = (e) => [...new Set(e.replace(/(?<![\w.])\d[\w.]*/g, ' ').replace(/\.\s*\w+/g, '').match(/[A-Za-z_]\w*/g) ?? [])];

/** The numbers of `text` by the names given in `like` as {name}; other numbers there must stay as written. */
export function pick(text, like) {
  if (!text) return null;
  const keys = [];
  const plain = like.replace(/\{(\w+)\}/g, (_, k) => { keys.push(k); return '\u0003'; });
  const got = numbers(text, plain.replaceAll('\u0003', '7.77'));
  if (!got) return null;
  const want = bare(plain.replaceAll('\u0003', '7.77')).match(/\u0001([^\u0002]*)\u0002/g).map((x) => x.slice(1, -1));
  const out = {}; let k = 0;
  for (let i = 0; i < got.length; i++) {
    if (want[i] === '7.77') { const n = keys[k++]; if (n in out && out[n] !== got[i]) return null; out[n] = got[i]; } else if (want[i] !== got[i]) return null;
  }
  return out;
}
