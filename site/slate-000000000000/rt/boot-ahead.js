/* boot bundle */
// ship-read.js
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const rotl = (x, r) => x << r | x >>> 32 - r;
const mix = (h) => {
	h = Math.imul(h ^ h >>> 16 | 0, 0x85ebca6b);
	h = Math.imul(h ^ h >>> 13 | 0, 0xc2b2ae35);
	return h ^ h >>> 16 | 0;
};
/** src/core/pack-slots.ts `checksum`. */
const PIECE$1 = 16384, piece = new Int32Array(PIECE$1), pieceBytes = new Uint8Array(piece.buffer);
function checksum(u) {
	const len = u.byteLength, n = len >>> 2, whole = n & -4, off = u.byteOffset & 3, step = off ? PIECE$1 : whole || 4;
	const w = off ? piece : new Int32Array(u.buffer, u.byteOffset, n);
	let a = 625341585 ^ len, c = 0x9e3779b9 ^ len, d = 0x7f4a7c15, e = 0x6a09e667, i = 0;
	for (; i < whole; i += step) {
		const m = Math.min(step, whole - i);
		if (off) pieceBytes.set(new Uint8Array(u.buffer, u.byteOffset + i * 4, m * 4));
		for (let k = 0; k < m; k += 4) {
			a = Math.imul(rotl(a + Math.imul(w[k], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			c = Math.imul(rotl(c + Math.imul(w[k + 1], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			d = Math.imul(rotl(d + Math.imul(w[k + 2], 0x85ebca6b) | 0, 13), 0x9e3779b1);
			e = Math.imul(rotl(e + Math.imul(w[k + 3], 0x85ebca6b) | 0, 13), 0x9e3779b1);
		}
	}
	for (i = whole; i < n; i++) a = Math.imul(rotl(a + Math.imul(u[i * 4] | u[i * 4 + 1] << 8 | u[i * 4 + 2] << 16 | u[i * 4 + 3] << 24, 0x85ebca6b) | 0, 17), 668265263);
	for (let k = n * 4; k < len; k++) c = Math.imul(rotl(c + Math.imul(u[k], 374761393) | 0, 11), 0x9e3779b1);
	const x = mix(rotl(a, 1) + rotl(c, 7) + rotl(d, 12) + rotl(e, 18) | 0), y = mix(Math.imul(a ^ d, 0x85ebca6b) ^ Math.imul(c ^ e, 0xc2b2ae35) ^ x | 0);
	let s = "";
	for (let k = 0; k < 30; k += 6) s += ABC[x >>> k & 63] + ABC[y >>> k & 63];
	return s;
}
/** Where each top folder of a drop appears under the build. Decoders are modules and ship with the build. */
const MOUNTS = {
	data: "slate-000000000000/data/",
	cutover: "cutover/"
};
/** Folders under those that belong to the client build. */
const CLIENT = ["cutover/stall/", "cutover/boot/files.bin"];
const GAP$1 = 131072, MOST$1 = 16 << 20, KEEP$1 = 48 << 20, WAIT = 8, STREAMS = 8;
const TYPES = {
	json: "application/json",
	webp: "image/webp",
	jpg: "image/jpeg",
	png: "image/png",
	js: "text/javascript",
	mjs: "text/javascript",
	txt: "text/plain"
};
/** A fault no retry mends. */
const fault = (why) => Object.assign(/* @__PURE__ */ new Error(`shipped scenery: ${why}`), {
	final: true,
	shipped: true
});
/** Gives back memory nobody reads any more. */
const free = (x) => {
	const b = x.buffer ?? x;
	if (b.byteLength && b.transfer) try {
		b.transfer(0);
	} catch {}
};
/** A Response holding `b`, which is the caller's alone. */
const reply = (b, init) => {
	const r = new Response(b, init);
	free(b);
	return r;
};
const inflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
const plain = async (u, codec, size) => {
	if (!codec) return u;
	if (codec !== "d" && codec !== "z") throw fault(`unknown codec ${codec}`);
	let b;
	try {
		b = await inflate(u);
	} catch {
		throw fault("a cell does not unpack");
	}
	if (size !== void 0 && b.length !== size) throw fault("short cell");
	return b;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tally = () => ({
	requests: 0,
	bytes: 0,
	peak: 0
});
async function range(get, url, lo, len, fresh, stats) {
	for (let i = 0;; i++) {
		let wait = 200 * (i + 1);
		try {
			stats.requests++;
			const r = await get(url, {
				headers: { range: `bytes=${lo}-${lo + len - 1}` },
				...fresh && { cache: "reload" }
			});
			if (r.status === 429) wait = Math.min(1e4, Math.max(1e3, (+r.headers.get("retry-after") || 0) * 1e3));
			if (!r.ok) throw Object.assign(/* @__PURE__ */ new Error(`${url}: ${r.status}`), { final: r.status < 500 && r.status !== 429 });
			const b = new Uint8Array(await r.arrayBuffer());
			stats.bytes += b.length;
			const out = r.status === 200 ? b.subarray(lo, lo + len) : b;
			if (out.length !== len) throw new Error(`${url}: short read`);
			return out;
		} catch (e) {
			if (e.final || i >= 4) throw e;
			await sleep(wait);
		}
	}
}
/** One checked download of [lo, hi) of a pack. `list`: [at, stored, sum, what]. */
async function checked(get, url, lo, hi, list, stats) {
	const bad = (b) => list.find(([at, n, sum]) => sum && checksum(b.subarray(at - lo, at - lo + n)) !== sum);
	let b = await range(get, url, lo, hi - lo, false, stats);
	if (!bad(b)) return b;
	free(b);
	b = await range(get, url, lo, hi - lo, true, stats);
	const x = bad(b);
	if (x) throw fault(`${x[3] ? `library file ${x[3]}` : url} holds other bytes; the release was replaced or the file changed`);
	return b;
}
/** Lets at most STREAMS downloads of this thread run at once. */
function gate(stats) {
	const later = [];
	let busy = 0;
	return async (job) => {
		if (busy >= STREAMS) await new Promise((ok) => later.push(ok));
		else busy++;
		stats.peak = Math.max(stats.peak ?? 0, busy);
		try {
			return await job();
		} finally {
			const next = later.shift();
			if (next) next();
			else busy--;
		}
	};
}
/**
* Reads stored cells. Cells asked for in the same moment, by any caller, travel together when they lie close;
* a cell already on its way is not asked for twice. Each cell is checked.
*/
function store(urls, get, stats, wait = 0, slot = gate(stats)) {
	const flying = /* @__PURE__ */ new Map();
	let queue = [], timer = null;
	const send = async (r) => {
		try {
			const b = await slot(() => checked(get, urls[r.u], r.lo, r.hi, r.m.map(({ c }) => [
				c[1],
				c[2],
				c[5]
			]), stats));
			const out = await Promise.all(r.m.map(({ c }) => plain(b.subarray(c[1] - r.lo, c[1] - r.lo + c[2]), c[4], c[3])));
			if (r.m.every(({ c }) => c[4])) free(b);
			r.m.forEach((q, i) => {
				flying.delete(q.k);
				q.ok(out[i]);
			});
		} catch (e) {
			for (const q of r.m) {
				flying.delete(q.k);
				q.no(e);
			}
		}
	};
	const flush = () => {
		timer = null;
		const list = queue.sort((p, q) => p.c[0] - q.c[0] || p.c[1] - q.c[1]);
		queue = [];
		const runs = [];
		let g = null;
		for (const q of list) {
			const [u, at, n] = q.c;
			if (g && g.u === u && at - g.hi <= GAP$1 && at + n - g.lo <= MOST$1) {
				g.hi = Math.max(g.hi, at + n);
				g.m.push(q);
			} else runs.push(g = {
				u,
				lo: at,
				hi: at + n,
				m: [q]
			});
		}
		runs.forEach(send);
	};
	return (list) => {
		const all = list.map((c) => {
			const k = `${c[0]}:${c[1]}:${c[2]}`;
			let p = flying.get(k);
			if (!p) {
				p = new Promise((ok, no) => queue.push({
					k,
					c,
					ok,
					no
				}));
				flying.set(k, p);
			}
			return p;
		});
		if (queue.length && !timer) {
			if (wait) timer = setTimeout(flush, wait);
			else flush();
		}
		return Promise.all(all);
	};
}
const hrefOf = (input, root) => {
	try {
		const u = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url, root);
		return u.origin + u.pathname;
	} catch {
		return "";
	}
};
const mounted = (root) => {
	const mounts = Object.values(MOUNTS).map((m) => root + m), own = CLIENT.map((m) => root + m);
	return (href) => mounts.some((m) => href.startsWith(m)) && !own.some((m) => href.startsWith(m));
};
const rangeOf = (input, init) => /^bytes=(\d+)-(\d*)$/.exec(new Headers(init?.headers ?? (typeof input === "object" ? input.headers : void 0)).get("range") ?? "");
const CELL = 7, ROW = 4, SUMLEN = 10;
/** Whole numbers below 2^31 take four bytes; anything else takes eight. */
const column = (list) => list.every((v) => (v | 0) === v) ? Int32Array.from(list) : Float64Array.from(list);
const usual = (s) => typeof s === "string" && s.length === SUMLEN;
/** Checksums side by side in one string; unusual ones apart. */
function sumsOf(list) {
	const odd = {}, parts = new Array(list.length);
	for (let i = 0; i < list.length; i++) if (usual(list[i])) parts[i] = list[i];
	else {
		parts[i] = " ".repeat(SUMLEN);
		odd[i] = list[i];
	}
	return {
		text: parts.join(""),
		odd
	};
}
const sumAt = (S, i) => Object.hasOwn(S.odd, i) ? S.odd[i] : S.text.slice(i * SUMLEN, (i + 1) * SUMLEN);
/** `table` as `openShipped` builds it, in columns. */
function flatten({ root, urls, addrs, files, libs, outside }) {
	const names = Object.keys(files), keys = Object.keys(libs), codecs = [], codecOf = /* @__PURE__ */ new Map();
	const size = [], first = [0], cells = [], sums = [], lsize = [], lfirst = [0], rows = [], lsums = [];
	for (const f of names) {
		const [n, spans] = files[f];
		size.push(n);
		for (const s of spans) {
			let c = codecOf.get(s[5]);
			if (c === void 0) codecOf.set(s[5], c = codecs.push(s[5]) - 1);
			cells.push(s[0], s[1], s[2], s[3], s[4], c, s[7]);
			sums.push(s[6]);
		}
		first.push(sums.length);
	}
	for (const k of keys) {
		const [n, list] = libs[k];
		lsize.push(n);
		for (const r of list) {
			rows.push(r[0], r[1], r[2], r[3]);
			lsums.push(r[4]);
		}
		lfirst.push(lsums.length);
	}
	return {
		root,
		urls,
		addrs,
		outside,
		flat: {
			names,
			size: column(size),
			first: Int32Array.from(first),
			cells: column(cells),
			sums: sumsOf(sums),
			codecs,
			keys,
			lsize: column(lsize),
			lfirst: Int32Array.from(lfirst),
			rows: column(rows),
			lsums: sumsOf(lsums)
		}
	};
}
/** Reads a flattened table. */
function view(F) {
	const { names, size, first, cells: C, sums, codecs, keys, lsize, lfirst, rows: L, lsums } = F;
	const at = /* @__PURE__ */ new Map(), lat = /* @__PURE__ */ new Map();
	names.forEach((f, i) => at.set(f, i));
	keys.forEach((k, i) => lat.set(k, i));
	const cell = (i) => {
		const o = i * CELL;
		return [
			C[o],
			C[o + 1],
			C[o + 2],
			C[o + 3],
			C[o + 4],
			codecs[C[o + 5]],
			sumAt(sums, i),
			C[o + 6]
		];
	};
	const row = (i) => {
		const o = i * ROW;
		return [
			L[o],
			L[o + 1],
			L[o + 2],
			L[o + 3],
			sumAt(lsums, i)
		];
	};
	const list = (a, b, of) => {
		const out = [];
		for (let i = a; i < b; i++) out.push(of(i));
		return out;
	};
	/** The first cell of file `k` that ends past `lo`. */
	const find = (k, lo) => {
		let a = first[k], b = first[k + 1];
		while (a < b) {
			const m = a + b >> 1, o = m * CELL;
			if (C[o] + C[o + 4] <= lo) a = m + 1;
			else b = m;
		}
		return a;
	};
	return {
		has: (f) => at.has(f),
		size: (f) => size[at.get(f)],
		/** Cells of `f` that reach into [lo, hi). */
		span(f, lo, hi) {
			const k = at.get(f), out = [];
			for (let i = find(k, lo), e = first[k + 1]; i < e && C[i * CELL] < hi; i++) out.push(cell(i));
			return out;
		},
		/** [address, offset] of one plain cell holding all of [off, off + len), or null. */
		place(f, off, len) {
			const k = at.get(f);
			if (k === void 0 || !(len > 0)) return null;
			const i = find(k, off), o = i * CELL;
			if (i >= first[k + 1] || codecs[C[o + 5]] || off < C[o] || off + len > C[o] + C[o + 4]) return null;
			return [C[o + 6], C[o + 2] + off - C[o]];
		},
		/** Calls `file` and `lib` for every plain cell and library range, keeping no copy of them. */
		plain(file, lib) {
			for (let o = 0; o < C.length; o += CELL) if (!codecs[C[o + 5]]) file(C[o + 6], C[o + 2], C[o + 3]);
			for (let o = 0; o < L.length; o += ROW) lib(L[o + 2], L[o + 3], L[o + 1]);
		},
		lib(key) {
			const k = lat.get(typeof key === "string" ? key : String(key));
			return k === void 0 ? null : [lsize[k], list(lfirst[k], lfirst[k + 1], row)];
		},
		/** [length, address, offset] of a recorded library range, or null. */
		libRange(key, inner, len) {
			const k = lat.get(typeof key === "string" ? key : String(key));
			if (k === void 0) return null;
			const n = len > 0 ? len : lsize[k] - inner;
			for (let i = lfirst[k], e = lfirst[k + 1]; i < e; i++) {
				const o = i * ROW;
				if (L[o] === inner && L[o + 1] === n) return [
					n,
					L[o + 2],
					L[o + 3]
				];
			}
			return null;
		},
		file: (k) => [size[k], list(first[k], first[k + 1], cell)],
		/**
		* Per address, the plain cells and library ranges behind it in stored order: [at, len, sum, what, path, off].
		* The first claim on a stored range wins.
		*/
		back(n) {
			const by = Array.from({ length: n }, () => []), total = first[names.length];
			const owner = new Int32Array(total + lfirst[keys.length]);
			const A = (j) => j < total ? C[j * CELL + 2] : L[(j - total) * ROW + 3], N = (j) => j < total ? C[j * CELL + 3] : L[(j - total) * ROW + 1];
			for (let k = 0; k < names.length; k++) for (let i = first[k]; i < first[k + 1]; i++) if (!codecs[C[i * CELL + 5]]) {
				owner[i] = k;
				by[C[i * CELL + 6]].push(i);
			}
			for (let k = 0; k < keys.length; k++) for (let i = lfirst[k]; i < lfirst[k + 1]; i++) {
				owner[total + i] = k;
				by[L[i * ROW + 2]].push(total + i);
			}
			return by.map((l) => {
				l.sort((p, q) => A(p) - A(q) || N(p) - N(q));
				const ids = [];
				for (let i = 0; i < l.length; i++) if (!i || A(l[i]) !== A(l[i - 1]) || N(l[i]) !== N(l[i - 1])) ids.push(l[i]);
				const m = ids.length, K = C instanceof Int32Array && L instanceof Int32Array && ids.every((j) => (A(j) + N(j) | 0) === A(j) + N(j)) ? Int32Array : Float64Array;
				const from = new K(m), len = new K(m), reach = new K(m), who = Int32Array.from(ids);
				let far = 0;
				for (let i = 0; i < m; i++) {
					from[i] = A(ids[i]);
					len[i] = N(ids[i]);
					reach[i] = far = Math.max(far, from[i] + len[i]);
				}
				return {
					length: m,
					from,
					len,
					reach,
					lib: (i) => who[i] >= total && !!keys[owner[who[i]]],
					file: (i) => who[i] < total,
					get(i) {
						const j = who[i];
						return j < total ? [
							from[i],
							len[i],
							sumAt(sums, j),
							"",
							names[owner[j]],
							C[j * CELL]
						] : [
							from[i],
							len[i],
							sumAt(lsums, j - total),
							keys[owner[j]],
							null,
							0
						];
					}
				};
			});
		}
	};
}
/** The plain shape of a flattened table, built only for whoever looks inside. */
function shown(T, V) {
	const F = T.flat, files = {}, seen = /* @__PURE__ */ new Map();
	const file = (k) => {
		let e = seen.get(k);
		if (!e) seen.set(k, e = V.file(k));
		return e;
	};
	F.names.forEach((f, k) => Object.defineProperty(files, f, {
		enumerable: true,
		configurable: true,
		get: () => file(k)
	}));
	const out = {
		root: T.root,
		urls: T.urls,
		addrs: T.addrs,
		files,
		outside: T.outside
	};
	let libs = null;
	const all = () => {
		const l = {};
		for (const k of F.keys) Object.defineProperty(l, k, {
			enumerable: true,
			configurable: true,
			get: () => V.lib(k)
		});
		return l;
	};
	Object.defineProperty(out, "libs", {
		enumerable: true,
		configurable: true,
		get: () => libs ??= all()
	});
	Object.defineProperty(out, "plain", { value: V.plain });
	return out;
}
/** The flattened table behind each reader and each plain view of it. */
const packed = /* @__PURE__ */ new WeakMap();
/** A reader over a table `openShipped` made, plain or flattened. */
function serve(table, get = globalThis.fetch.bind(globalThis), stats = tally(), onFault = () => {}) {
	const T = table.flat ? table : packed.get(table) ?? flatten(table);
	const { root, urls, addrs, outside } = T, V = view(T.flat), slot = gate(stats), read = store(urls, get, stats, WAIT, slot);
	const mine = mounted(root), direct = root + "ship/", far = new Set(outside);
	const address = addrs.map((_, i) => direct + i);
	let back = null, held = 0, plainTable = null;
	const kept = /* @__PURE__ */ new Map();
	const id = (s) => `${s[1]}:${s[2]}`;
	async function bytes(f, lo, hi) {
		const want = V.span(f, lo, hi);
		const got = /* @__PURE__ */ new Map(), need = [];
		for (const s of want) {
			const k = id(s);
			if (kept.has(k)) got.set(k, kept.get(k));
			else need.push(s);
		}
		(await read(need.map((s) => s.slice(1, 7)))).forEach((c, i) => got.set(id(need[i]), c));
		const out = new Uint8Array(hi - lo);
		for (const s of want) {
			const c = got.get(id(s)), from = Math.max(lo, s[0]), to = Math.min(hi, s[0] + s[4]);
			out.set(c.subarray(from - s[0], to - s[0]), from - lo);
			if (to - from < s[4] && !kept.has(id(s))) {
				kept.set(id(s), c.byteLength === c.buffer.byteLength ? c : c.slice());
				held += c.length;
				for (const [k, v] of kept) {
					if (held <= KEEP$1) break;
					kept.delete(k);
					held -= v.length;
				}
			}
		}
		return out.buffer;
	}
	const name = (input) => {
		const href = hrefOf(input, root);
		if (href.startsWith(root)) {
			const f = decodeURIComponent(href.slice(root.length));
			if (mine(href) || far.has(f)) return f;
		}
		return null;
	};
	/**
	* For readers that merge ranges themselves: [address, offset] where one whole stored range lies, or null.
	* Reads at that address are checked like any other.
	*/
	function place(url, off, len) {
		const f = name(url), q = f !== null ? V.place(f, off, len) : null;
		return q && [address[q[0]], q[1]];
	}
	/** [address, offset, length] of a library range the bake recorded. */
	function lib(key, inner = 0, len) {
		const r = V.libRange(key, inner, len);
		if (!r) throw fault(`library range ${key}@${inner}+${len ?? "rest"} is not one this bake recorded`);
		return [
			address[r[1]],
			r[2],
			r[0]
		];
	}
	const number = (url) => typeof url === "string" && url.startsWith(direct) ? +url.slice(direct.length) : -1;
	const index = () => back ??= V.back(addrs.length);
	const under = (l, at) => {
		let a = 0, b = l.length;
		while (a < b) {
			const m = a + b >> 1;
			if (l.reach[m] <= at) a = m + 1;
			else b = m;
		}
		return a;
	};
	/** The reverse of `place`: [path under the build, offset]. */
	function origin(url, at) {
		const a = number(url);
		if (a < 0) return null;
		const l = index()[a];
		if (!l) return null;
		for (let i = under(l, at); i < l.length && l.from[i] <= at; i++) if (l.file(i) && at < l.from[i] + l.len[i]) {
			const x = l.get(i);
			return [x[4], x[5] + at - x[0]];
		}
		return null;
	}
	/** One span a caller planned is one download, widened to whole cells so that each can be checked. Only spans past MOST are split. */
	async function placed(a, lo, hi) {
		const l = index()[a];
		if (!l) throw fault(`no address ${a}`);
		const list = [];
		let from = lo, to = hi;
		for (let i = under(l, lo); i < l.length && l.from[i] < hi; i++) {
			const x0 = l.from[i], x1 = x0 + l.len[i];
			if (x1 <= lo) continue;
			if ((x0 < lo || x1 > hi) && l.lib(i)) continue;
			list.push(l.get(i));
			from = Math.min(from, x0);
			to = Math.max(to, x1);
		}
		const url = urls[addrs[a][0]];
		if (to - from <= MOST$1 || list.length < 2) {
			const b = await slot(() => checked(get, url, from, to, list, stats));
			if (lo === from && hi === to && b.byteLength === b.buffer.byteLength) return b.buffer;
			const out = b.buffer.slice(b.byteOffset + lo - from, b.byteOffset + hi - from);
			free(b);
			return out;
		}
		const runs = [];
		let g = null;
		for (const x of list) if (g && (x[0] < g.hi || x[0] + x[1] - g.lo <= MOST$1)) {
			g.hi = Math.max(g.hi, x[0] + x[1]);
			g.list.push(x);
		} else runs.push(g = {
			lo: x[0],
			hi: x[0] + x[1],
			list: [x]
		});
		const out = new Uint8Array(hi - lo);
		await Promise.all(runs.map(async (r) => {
			const b = await slot(() => checked(get, url, r.lo, r.hi, r.list, stats)), s = Math.max(lo, r.lo), e = Math.min(hi, r.hi);
			out.set(b.subarray(s - r.lo, e - r.lo), s - lo);
			free(b);
		}));
		return out.buffer;
	}
	async function answer(input, init) {
		const a = number(input);
		if (a >= 0) {
			const m = rangeOf(input, init);
			if (!m || !m[2]) return new Response(null, { status: 400 });
			const lo = +m[1], hi = +m[2] + 1;
			return reply(await placed(a, lo, hi), {
				status: 206,
				headers: { "content-length": String(hi - lo) }
			});
		}
		const f = name(input);
		if (f === null || far.has(f) && !rangeOf(input, init)) return get(input, init);
		if (!V.has(f)) return new Response(null, { status: 404 });
		const size = V.size(f);
		const type = {
			"content-type": TYPES[f.slice(f.lastIndexOf(".") + 1)] ?? "application/octet-stream",
			"accept-ranges": "bytes"
		};
		const m = rangeOf(input, init);
		if (!m) return reply(await bytes(f, 0, size), {
			status: 200,
			headers: {
				...type,
				"content-length": String(size)
			}
		});
		const lo = +m[1], hi = Math.min(size, m[2] ? +m[2] + 1 : size);
		if (lo >= hi) return new Response(null, { status: 416 });
		return reply(await bytes(f, lo, hi), {
			status: 206,
			headers: {
				...type,
				"content-length": String(hi - lo),
				"content-range": `bytes ${lo}-${hi - 1}/${size}`
			}
		});
	}
	const told = (e) => {
		if (e?.shipped) onFault(e.message);
		throw e;
	};
	const fetch = (input, init) => answer(input, init).catch(told);
	/** Answers every fetch of this thread for shipped files. */
	function install(G = globalThis) {
		G.fetch = fetch;
		G.__shipped = api;
		return api;
	}
	const api = {
		get table() {
			if (!plainTable) packed.set(plainTable = shown(T, V), T);
			return plainTable;
		},
		fetch,
		bytes,
		install,
		stats,
		place,
		origin,
		lib: (k, i, n) => {
			try {
				return lib(k, i, n);
			} catch (e) {
				return told(e);
			}
		},
		has: (f) => V.has(f),
		apart: (url) => addrs[number(url)]?.[1] === 1
	};
	packed.set(api, T);
	return api;
}
/** Records the first fault of a page and announces it. */
function report(message, G = globalThis) {
	if (G.__shipFault) return;
	G.__shipFault = message;
	console.error(`[ship] ${message}`);
	if (typeof G.dispatchEvent === "function" && typeof CustomEvent === "function") G.dispatchEvent(new CustomEvent("shipfault", { detail: message }));
}
/** Workers that carry the listener in an unbundled engine. */
const WORKERS = ["load-plan.js", "boot-ahead.js"];
/** Hands the table to each worker started from here whose script `takes` accepts. */
function handOver(takes, G = globalThis, S = G.__shipped) {
	if (typeof G.Worker !== "function") return;
	if (G.__shippedWorkers) {
		G.__shippedWorkers.push(takes);
		return;
	}
	const all = G.__shippedWorkers = [takes];
	const here = G.location?.href ?? S.table.root, table = packed.get(S) ?? S.table;
	G.Worker = new Proxy(G.Worker, { construct(C, args, to) {
		const w = Reflect.construct(C, args, to);
		const href = hrefOf(String(args[0]), here);
		if (all.some((t) => t(href))) {
			w.addEventListener?.("message", (e) => {
				if (e.data?.shipFault) {
					e.stopImmediatePropagation();
					report(e.data.shipFault, G);
				}
			});
			w.postMessage({ shipped: table });
		}
		return w;
	} });
}
/**
* In a worker: takes the table the page sent ahead of every other message. Import this first. Other wrappers of
* fetch set up before the table arrives keep working, because the table is looked up on each call.
*/
function listen(takes = () => false, G = globalThis) {
	if (typeof G.addEventListener !== "function" || typeof document !== "undefined" || G.__shippedListen) return;
	G.__shippedListen = true;
	const inner = G.fetch.bind(G);
	let S = null;
	G.fetch = (input, init) => S ? S.fetch(input, init) : inner(input, init);
	G.addEventListener("message", (e) => {
		if (!e.data?.shipped) return;
		e.stopImmediatePropagation();
		S = serve(e.data.shipped, inner, tally(), (m) => G.postMessage({ shipFault: m }));
		G.__shipped = S;
		handOver(takes, G, S);
	});
}
// ship-list.js
/** Worker modules, relative to rt/. Filled in by tools/cutover/boot/bundle.mjs. */
const LIST = [
	"boot-ahead.js",
	"load-work.js",
	"load-plan.js",
	"ultra/plug-work.js"
];
const names = new Set((Array.isArray(LIST) ? LIST : WORKERS).map((f) => new URL(f, new URL("./ship-list.js", import.meta.url).href).href));
const takes = (href) => names.has(href);
// ship-work.js
listen(takes);
// scale-survey.js
const I$3 = 7;
/** Steps per unit of each packed instance column. */
const STEPS = [
	1,
	10,
	10,
	10,
	100,
	1e3,
	1e3
];
function unpackInsts(q) {
	const n = q[0].length, a = new Float64Array(n * I$3);
	for (let k = 0; k < I$3; k++) {
		const col = q[k], s = STEPS[k];
		let v = 0;
		for (let j = 0; j < n; j++) {
			v += col[j];
			a[j * I$3 + k] = v / s;
		}
	}
	return a;
}
const read = (b) => JSON.parse(new TextDecoder().decode(b));
/** Reads the regions handed on with `index` into its `cells` and `exact`. */
function open(index) {
	if (!index.parts) return index;
	index.cells = { ...index.cells };
	index.exact = { ...index.exact };
	for (const b of index.parts) {
		const R = read(b);
		for (const k in R.cells) {
			const c = R.cells[k];
			if (c.q) {
				c.i = unpackInsts(c.q);
				delete c.q;
			}
			index.cells[k] = c;
		}
		Object.assign(index.exact, R.exact);
	}
	index.parts = null;
	return index;
}
function boxOf(c) {
	if (c.ibox) return c.ibox;
	const a = c.s.i, b = [
		1e400,
		1e400,
		-1e400,
		-1e400
	];
	for (let i = 0; i < a.length; i += I$3) {
		const x = a[i + 1], z = a[i + 3];
		if (x < b[0]) b[0] = x;
		if (x > b[2]) b[2] = x;
		if (z < b[1]) b[1] = z;
		if (z > b[3]) b[3] = z;
	}
	return c.ibox = b;
}
/** A number standing for a spot. Spots that share one are told apart by their coordinates. */
const hashOf = (base, x, y, z) => Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(y * 10) | 0, 19349663) ^ Math.imul(Math.round(z * 10) | 0, 83492791) ^ Math.imul(base, 0x9e3779b1) | 0;
/**
* Instances grouped by layer and place, as lists [cell, i, ...], for every place some live cell uses. Lists and
* their order are those of one pass over all cells.
*/
function spotsFor(cells, open) {
	const want = /* @__PURE__ */ new Set(), area = /* @__PURE__ */ new Map();
	for (const c of open) {
		const a = c.s?.i;
		if (!a?.length) continue;
		const b = boxOf(c), u = area.get(c.modelBase);
		if (u) {
			u[0] = Math.min(u[0], b[0]);
			u[1] = Math.min(u[1], b[1]);
			u[2] = Math.max(u[2], b[2]);
			u[3] = Math.max(u[3], b[3]);
		} else area.set(c.modelBase, b.slice());
		for (let i = 0; i < a.length; i += I$3) want.add(hashOf(c.modelBase, a[i + 1], a[i + 2], a[i + 3]));
	}
	const out = [];
	if (!want.size) return out;
	const at = /* @__PURE__ */ new Map();
	for (const c of cells) {
		const a = c.s?.i;
		if (!a?.length) continue;
		const u = area.get(c.modelBase), live = open.has(c);
		if (!u) continue;
		if (!live) {
			const b = boxOf(c);
			if (b[0] > u[2] || b[2] < u[0] || b[1] > u[3] || b[3] < u[1]) continue;
		}
		for (let i = 0; i < a.length; i += I$3) {
			const x = a[i + 1], y = a[i + 2], z = a[i + 3];
			if (!live && (x < u[0] || x > u[2] || z < u[1] || z > u[3])) continue;
			const h = hashOf(c.modelBase, x, y, z);
			if (!live && !want.has(h)) continue;
			let l = at.get(h), head = l;
			while (l) {
				const q = l[0].s.i, j = l[1];
				if (l[0].modelBase === c.modelBase && q[j + 1] === x && q[j + 2] === y && q[j + 3] === z) break;
				l = l.other;
			}
			if (!l) {
				l = [c, i];
				l.live = live;
				if (head) l.other = head;
				at.set(h, l);
				out.push(l);
			} else {
				l.push(c, i);
				if (live) l.live = true;
			}
		}
	}
	return out.filter((l) => l.live);
}
// steady-latefade-walls-first.js
const WALL = {
	far: -.3,
	mid: -.3,
	near: -.2,
	full: -.1
};
/** Shift of a cell's rank, lower first. */
function wallShift(layer, tier) {
	if (/^(u-)?facade$|^u-shops-hero$/.test(layer ?? "")) return WALL[tier] ?? (tier === "roof" ? .3 : 0);
	return /^u-(r-dayfront|shops-signs)$/.test(layer ?? "") ? .3 : 0;
}
const SEEN = 1, CASTS = 2, FADES = 4, INF$1 = 1e9;
/** Metres the eye may stray from a planned position. */
const SLACK$2 = 4;
/** Everything this close loads whichever way the view faces. */
const AROUND = 24;
/** Extra angle either side of the view. */
const TURN = .2;
/** Within this distance fine levels are kept whatever the budget. */
const KEEP = 8;
/** Nearer than this a stand-in is at most one level coarser. */
const HOP = 60;
/** Unreplaceable content beyond SCRAP_FROM metres and under SCRAP bytes may wait for the fill. */
const SCRAP_FROM = 120, SCRAP = 6e3;
/** Longest shadow followed from a caster outside the view. */
const SHADE$1 = 160;
const farOf$1 = (v) => v > 0 && v < 1e8 ? v : INF$1;
const gap$3 = (e, x0, y0, z0, x1, y1, z1) => Math.hypot(Math.max(x0 - e.x, 0, e.x - x1), Math.max(y0 - e.y, 0, e.y - y1), Math.max(z0 - e.z, 0, e.z - z1));
const same = (a, b) => Math.abs(a - b) < .05;
function sight$1(view) {
	const lod = view.lod || 1, fade = view.fade ?? .1, fadeAll = !!view.fadeAll;
	const eyes = view.eyes.map(([x, y, z, dx, dz, half]) => {
		const n = Math.hypot(dx, dz) || 1;
		return {
			x,
			y,
			z,
			dx: dx / n,
			dz: dz / n,
			half: half + TURN,
			all: half >= Math.PI
		};
	});
	const s = view.sun ?? [
		0,
		1,
		0
	], sh = Math.hypot(s[0], s[2]);
	const lean = sh > .001 && s[1] > .05 ? sh / s[1] : 0, sx = sh > .001 ? -s[0] / sh : 0, sz = sh > .001 ? -s[2] / sh : 0;
	const faces = (e, x, z, r) => {
		const ox = x - e.x, oz = z - e.z, d = Math.hypot(ox, oz);
		if (e.all || d < r + AROUND) return true;
		const c = (ox * e.dx + oz * e.dz) / d;
		return Math.acos(Math.max(-1, Math.min(1, c))) < e.half + Math.asin(Math.min(1, (r + SLACK$2) / d));
	};
	/** Distance range from eye e to the rectangle of group points. */
	const span = (e, x0, z0, x1, z1) => {
		const nx = Math.max(x0 - e.x, 0, e.x - x1), nz = Math.max(z0 - e.z, 0, e.z - z1);
		const fx = Math.max(Math.abs(e.x - x0), Math.abs(e.x - x1)), fz = Math.max(Math.abs(e.z - z0), Math.abs(e.z - z1));
		return [Math.hypot(nx, nz) * lod, Math.hypot(fx, fz) * lod];
	};
	const inBand = (lo, hi, near, far, flags) => {
		const w = fadeAll || flags & FADES ? fade : 0;
		return hi + SLACK$2 >= near * (1 - w) && lo - SLACK$2 < far * (1 + w);
	};
	return {
		eyes,
		span,
		inBand,
		/** 2 seen, 1 only its shadow may be seen, 0 neither. */
		sees(e, x0, y0, z0, x1, y1, z1, flags) {
			const x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = Math.hypot(x1 - x0, z1 - z0) / 2;
			if (flags & SEEN && faces(e, x, z, r)) return 2;
			if (!(flags & CASTS) || !lean) return 0;
			const len = Math.min(SHADE$1, Math.max(2, y1 - y0) * lean);
			for (let t = 0; t <= len + 1e-6; t += Math.max(8, len / 6)) if (faces(e, x + sx * t, z + sz * t, r)) return 1;
			return 0;
		}
	};
}
/**
* scene: { cells: [{ len, x, z, half, reach, s }], models: [{ levels: [{ len, near, far, s }] }], base: per cell }
* Each cell.s is a survey entry; cell.modelBase indexes scene.models.
* Returns { cells: Map(cell -> { models: Set, stand: [] }), levels: Map(model -> Set(level)), stands, bytes }.
*/
function pick(scene, view) {
	const V = sight$1(view), budget = view.budget ?? 15e6, margin = view.margin ?? 16;
	const live = [], byId = /* @__PURE__ */ new Map();
	const near = (c) => V.eyes.some((e) => Math.hypot(Math.max(Math.abs(e.x - c.x) - c.half, 0), Math.max(Math.abs(e.z - c.z) - c.half, 0)) < c.reach + margin);
	for (const c of scene.cells) {
		for (let o = 0; c.s && o < c.s.g.length; o += 16) if (c.s.g[o + 14] >= 0) byId.set(c.s.g[o + 14], {
			c,
			o
		});
		if (near(c)) live.push(c);
	}
	const want = /* @__PURE__ */ new Set(), opts = /* @__PURE__ */ new Map();
	const need = (c) => want.add(c);
	for (const c of live) {
		if (!c.s) {
			need(c);
			continue;
		}
		const g = c.s.g;
		let scrap = 0;
		if (c.s.i) {
			if (c.len < 2e5 || !g.length) need(c);
		}
		for (let o = 0; o < g.length; o += 16) {
			let how = 0, d = 1e400;
			const far = farOf$1(g[o + 5]);
			for (const e of V.eyes) {
				const [lo, hi] = V.span(e, g[o], g[o + 1], g[o + 2], g[o + 3]);
				if (!V.inBand(lo, hi, g[o + 4], far, g[o + 12])) continue;
				const h = V.sees(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11], g[o + 12]);
				if (h) {
					how = Math.max(how, h);
					d = Math.min(d, gap$3(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11]));
				}
			}
			if (!how) continue;
			const edge = d;
			if (g[o + 15] >= 0 && byId.has(g[o + 15]) && edge > KEEP) {
				let q = opts.get(c);
				if (!q) opts.set(c, q = {
					c,
					cost: c.len,
					d: 1e400,
					groups: []
				});
				q.d = Math.min(q.d, how === 2 ? edge : edge + 400);
				q.groups.push(o);
			} else if (view.walls && edge < 600 && wallShift(c.L?.name, c.e?.tier) < -.25) need(c);
			else if (edge > SCRAP_FROM) scrap += g[o + 13];
			else need(c);
		}
		if (scrap > 0 && (scrap > SCRAP || scrap > c.len * .05)) need(c);
	}
	const chains = [];
	const open = new Set(live);
	for (const list of spotsFor(scene.cells, open)) {
		const steps = [];
		for (let j = 0; j < list.length; j += 2) {
			const c = list[j], i = list[j + 1], a = c.s.i;
			const m = scene.models[c.modelBase + a[i]];
			if (!m || a[i] >= c.nModel) continue;
			m.levels.forEach((l, k) => {
				const n0 = Math.max(a[i + 5], l.near), f0 = Math.min(farOf$1(a[i + 6]), farOf$1(l.far));
				if (f0 > n0) steps.push({
					c,
					m,
					k,
					l,
					near: n0,
					far: f0,
					i,
					seen: (l.s?.[6] ?? 3) & SEEN
				});
			});
		}
		if (steps.length > 1) {
			steps.sort((p, q) => p.near - q.near);
			for (const st of steps) {
				if (st.far >= INF$1) continue;
				let next = null, n = 0, twins = 0;
				for (const q of steps) {
					if (q.seen !== st.seen) continue;
					if (q !== st && same(q.near, st.far)) {
						next = q;
						n++;
					}
					if (same(q.far, st.far)) twins++;
				}
				if (n === 1 && twins === 1 && next.l.len < st.l.len * .7 && st.l.s && next.l.s) st.next = next;
			}
		}
		chains.push({ steps });
	}
	const lv = /* @__PURE__ */ new Map();
	for (const ch of chains) for (const st of ch.steps) {
		if (!open.has(st.c)) continue;
		const a = st.c.s.i, i = st.i, b = st.l.s ?? [
			-5,
			0,
			-5,
			5,
			10,
			5,
			3
		], s = a[i + 4];
		const r = Math.max(Math.abs(b[0]), Math.abs(b[2]), Math.abs(b[3]), Math.abs(b[5])) * s;
		let how = 0, d = 1e400;
		for (const e of V.eyes) {
			const q = Math.hypot(a[i + 1] - e.x, a[i + 3] - e.z) * (view.lod || 1);
			if (!V.inBand(q, q, st.near, st.far, b[6])) continue;
			const box = [
				a[i + 1] - r,
				a[i + 2] + b[1] * s,
				a[i + 3] - r,
				a[i + 1] + r,
				a[i + 2] + b[4] * s,
				a[i + 3] + r
			];
			const h = V.sees(e, ...box, b[6]);
			if (h) {
				how = Math.max(how, h);
				d = Math.min(d, Math.max(q * .5, gap$3(e, ...box)));
			}
		}
		if (!how) continue;
		let u = lv.get(st.l);
		if (!u) lv.set(st.l, u = {
			st,
			cost: st.l.len,
			d: 1e400,
			must: false,
			uses: []
		});
		u.uses.push({
			ch,
			st
		});
		u.d = Math.min(u.d, how === 2 ? d : d + 400);
		if (!st.next || d < KEEP || (st.l.raw ?? st.l.len * 2) < 5e4) u.must = true;
	}
	let bytes = 0;
	const taken = /* @__PURE__ */ new Set();
	const take = (u) => {
		if (!taken.has(u)) {
			taken.add(u);
			bytes += u.cost;
		}
	};
	for (const c of want) bytes += c.len;
	for (const u of lv.values()) if (u.must) take(u);
	const all = [...[...opts.values()].filter((q) => !want.has(q.c)), ...[...lv.values()].filter((u) => !u.must)];
	const had = view.had, cap = bytes + (view.total ? Math.max(Math.min(budget, 4e6), Math.min(budget, view.total - bytes)) : budget);
	for (const q of all) if (had && (q.c ? had.cells.has(q.c.key) : had.levels.has(q.st.l.key))) take(q);
	const rank = (q) => (q.d + 10) * Math.sqrt(q.cost / 1e5 + 1) * (view.walls && q.c ? 1 + wallShift(q.c.L?.name, q.c.e?.tier) : 1);
	all.sort((p, q) => rank(p) - rank(q));
	for (const q of all) if (!taken.has(q) && bytes + q.cost <= cap) take(q);
	const cells = /* @__PURE__ */ new Map(), levels = /* @__PURE__ */ new Map(), stands = [];
	const cellOf = (c) => cells.get(c) ?? cells.set(c, { models: /* @__PURE__ */ new Set() }).get(c);
	const useLevel = (c, m, k) => {
		cellOf(c).models.add(m);
		(levels.get(m) ?? levels.set(m, /* @__PURE__ */ new Set()).get(m)).add(k);
	};
	for (const c of want) cellOf(c);
	for (const q of opts.values()) {
		if (want.has(q.c) || taken.has(q)) {
			cellOf(q.c);
			continue;
		}
		for (const o of q.groups) {
			const g = q.c.s.g;
			let id = g[o + 15], n = byId.get(id);
			for (let hop = 0; hop < 1 && q.d > HOP; hop++) {
				const h = opts.get(n.c), more = n.c.s.g[n.o + 15];
				if (!h || taken.has(h) || want.has(n.c) || !byId.has(more)) break;
				id = more;
				n = byId.get(more);
			}
			cellOf(n.c);
			stands.push({
				kind: "group",
				fine: q.c,
				coarse: n.c,
				id,
				seen: !!(g[o + 12] & SEEN),
				near: g[o + 4]
			});
		}
	}
	const extra = /* @__PURE__ */ new Set();
	for (const u of lv.values()) {
		if (taken.has(u)) {
			for (const { ch, st } of u.uses) useLevel(st.c, st.m, st.k);
			continue;
		}
		for (const { ch, st } of u.uses) {
			let n = st.next;
			const held = (l) => taken.has(lv.get(l));
			if (!held(n.l) && n.next && u.d > HOP && n.l.len > 1e5 && !extra.has(n.l)) n = n.next;
			if (!held(n.l) && !extra.has(n.l)) {
				extra.add(n.l);
				bytes += n.l.len;
			}
			useLevel(st.c, n.m, n.k);
			stands.push({
				kind: "inst",
				c: st.c,
				i: st.i / 7,
				fine: st,
				coarse: n
			});
		}
	}
	return {
		cells,
		levels,
		stands: stands.filter((t) => t.kind !== "group" || !cells.has(t.fine)),
		bytes
	};
}
/** Keys under which the survey may hold a coarse copy of texture entry `e`. */
function texKeys(K, L, e) {
	const keys = [];
	if (Array.isArray(e.lib) && (e.src === void 0 || e.src[0] === "/")) keys.push(`lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len ?? -1}`);
	if (e.src !== void 0 || !keys.length) keys.push(K.of(L, e).key);
	return keys;
}
function coarseOf(index, K, L, e) {
	for (const k of texKeys(K, L, e)) if (index.tex[k]) return index.tex[k];
	return null;
}
/** Key of a range in the survey: its file relative to the data root. */
function keyer(base, moved) {
	const root = decodeURI(new URL(base).pathname);
	const rel = (url) => {
		const p = decodeURI(new URL(url).pathname);
		return p.startsWith(root) ? p.slice(root.length) : p;
	};
	const S = globalThis.__shipped;
	/** Where a range is stored. Shipped scenery moves ranges; their keys stay. */
	const place = (url, off, len) => {
		const q = S?.place(url, off, len);
		return q ? {
			url: q[0],
			off: q[1]
		} : {
			url,
			off
		};
	};
	return {
		rel,
		at: place,
		key(url, off, len) {
			const q = S?.origin(url, off);
			return q ? `${rel(new URL(q[0], S.table.root).href)}:${q[1]}:${len}` : `${rel(url)}:${off}:${len}`;
		},
		of(L, e) {
			const src = e.src ?? L.pack ?? "pack.bin", at = moved && src[0] === "/" ? moved.at[`${src}:${e.off ?? 0}:${e.len ?? -1}`] : void 0;
			const url = at === void 0 ? new URL(src, L.dir).href : moved.url, off = at ?? e.off ?? 0, key = `${rel(url)}:${off}:${e.len}`;
			if (!S) return {
				url,
				off,
				key
			};
			if (Array.isArray(e.lib) && typeof e.lib[0] === "string" && e.lib[0]) {
				const q = S.lib(e.lib[0], e.lib[1] ?? 0, e.len);
				return {
					url: q[0],
					off: q[1],
					key
				};
			}
			return {
				...place(url, off, e.len),
				key
			};
		}
	};
}
/** The scene `pick` reads, from layer descriptions. */
function sceneOf(layers, index, K) {
	open(index);
	const cells = [], models = [];
	for (const L of layers) {
		const modelBase = models.length, nModel = L.models?.length ?? 0;
		for (const m of L.models ?? []) models.push({
			L,
			levels: (m.levels ?? []).filter((l) => l.len > 0).map((l) => {
				const k = K.of(L, l);
				return {
					...k,
					len: l.len,
					raw: l.raw,
					near: l.near ?? 0,
					far: l.far ?? 1e9,
					s: index.levels[k.key]
				};
			})
		});
		for (const c of L.cells ?? []) if (c.len > 0) {
			const k = K.of(L, c);
			cells.push({
				...k,
				L,
				e: c,
				len: c.len,
				x: c.x,
				z: c.cz ?? c.z,
				half: (c.size ?? 128) / 2,
				reach: c.reach ?? 400,
				modelBase,
				nModel,
				s: index.cells[k.key]
			});
		}
	}
	return {
		cells,
		models
	};
}
Object.freeze([]);
// boot-read.js
const K = 1024;
/** Spans planned ahead. A few megabytes of bridged gaps buy back many requests, and most of what is bridged
* for the opening view is read by the fill anyway. */
const HOLD = {
	gap: 256 * K,
	most: 8e6,
	span: 6 << 20
};
/** The same over a scenery laid out by need, where gaps hold mostly what the fill reads next. */
const HOLD_LAID = {
	gap: 768 * K,
	most: 8e6,
	span: 8 << 20,
	credit: .8,
	early: 12e6,
	reach: 2 << 20
};
const order = (p, q) => p.f < q.f ? -1 : p.f > q.f ? 1 : p.off - q.off;
/**
* Groups ranges into spans. `list`: [{ f, off, len, rank }]. The narrowest gaps are bridged first, each up to
* `gap` and all together up to `most` bytes.
* `later`: ranges that will be read after these. Their bytes inside a gap cost only `1 - credit` of their size,
* and at most `early` of them are taken ahead of time.
* Entries marked `maybe` join a span beside real reads but never make one of their own.
*/
function spansOf(list, { gap, most = 1e400, least = 16 * K, span = 6 << 20, later = null, credit = .8, early = 1e400, reach = gap }) {
	const a = list.slice().sort(order);
	if (later || a.some((e) => e.maybe)) return spansAhead(a, {
		gap,
		most,
		least,
		span,
		later: later ?? [],
		credit,
		early,
		reach
	});
	let cut = gap;
	if (most < 1e400) {
		const gaps = [];
		let hi = 0;
		for (let i = 0; i < a.length; i++) if (i && a[i].f === a[i - 1].f) {
			const g = a[i].off - hi;
			if (g > least && g <= gap) gaps.push(g);
			hi = Math.max(hi, a[i].off + a[i].len);
		} else hi = a[i].off + a[i].len;
		gaps.sort((p, q) => p - q);
		cut = least;
		let spent = 0;
		for (const g of gaps) {
			if ((spent += g) > most) break;
			cut = g;
		}
	}
	const out = [];
	let s = null;
	for (const e of a) {
		if (!s || s.f !== e.f || e.off - s.hi > cut || e.off + e.len - s.lo > span && e.off >= s.hi) out.push(s = {
			f: e.f,
			lo: e.off,
			hi: e.off + e.len,
			rank: e.rank ?? 0,
			list: []
		});
		s.hi = Math.max(s.hi, e.off + e.len);
		s.rank = Math.min(s.rank, e.rank ?? 0);
		s.list.push(e);
	}
	return out;
}
function spansAhead(a, { gap, most, least, span, later, credit, early, reach }) {
	const L = later.slice().sort(order);
	let li = 0;
	/** Bytes of later ranges inside [lo, hi). Called in ascending order. */
	const inside = (f, lo, hi) => {
		while (li < L.length && (L[li].f < f || L[li].f === f && L[li].off < lo)) li++;
		let n = 0, end = lo;
		for (; li < L.length && L[li].f === f && L[li].off < hi; li++) {
			const e = L[li], to = Math.min(hi, e.off + e.len);
			if (to > end) {
				n += to - Math.max(end, e.off);
				end = to;
			}
		}
		return n;
	};
	const segs = [];
	let s = null;
	for (const e of a) {
		if (s && s.f === e.f && e.off <= s.hi) {
			s.hi = Math.max(s.hi, e.off + e.len);
			s.list.push(e);
			if (!e.maybe) s.real = true;
			continue;
		}
		const n = {
			f: e.f,
			lo: e.off,
			hi: e.off + e.len,
			list: [e],
			real: !e.maybe,
			cost: 1e400,
			free: 0,
			join: false
		};
		if (s && s.f === e.f) {
			const g = e.off - s.hi;
			n.free = L.length && g <= reach ? inside(e.f, s.hi, e.off) : 0;
			n.cost = g - n.free * credit;
		}
		segs.push(s = n);
	}
	let spent = 0, ahead = 0;
	for (const n of segs.filter((q) => q.cost <= gap).sort((p, q) => p.cost - q.cost)) {
		if (n.cost > least && spent + n.cost > most) continue;
		if (n.free && ahead + n.free > early && n.cost + n.free * credit > least) continue;
		spent += n.cost;
		ahead += n.free;
		n.join = true;
	}
	const out = [];
	for (let i = 0; i < segs.length;) {
		let j = i + 1;
		while (j < segs.length && segs[j].join) j++;
		let first = i, last = j - 1;
		while (first <= last && !segs[first].real) first++;
		while (last >= first && !segs[last].real) last--;
		if (first <= last) {
			const lo = segs[first].lo, hi = segs[last].hi;
			while (first > i && lo - segs[first - 1].lo <= reach) first--;
			while (last < j - 1 && segs[last + 1].hi - hi <= reach) last++;
			let g = null;
			for (let k = first; k <= last; k++) {
				const q = segs[k];
				if (!g || q.hi - g.lo > span) out.push(g = {
					f: q.f,
					lo: q.lo,
					hi: q.hi,
					rank: 1e400,
					list: [],
					real: false
				});
				g.hi = q.hi;
				if (q.real) g.real = true;
				for (const e of q.list) {
					g.list.push(e);
					if (!e.maybe) g.rank = Math.min(g.rank, e.rank ?? 0);
				}
			}
		}
		i = j;
	}
	return out.filter((g) => g.real);
}
async function fetchSpan(url, lo, hi, count) {
	for (let i = 0;; i++) {
		let pause = 200 * (i + 1);
		try {
			count?.();
			const r = await fetch(url, { headers: { range: `bytes=${lo}-${hi - 1}` } });
			if (r.status === 429) pause = Math.min(1e4, Math.max(1e3, (+r.headers.get("retry-after") || 0) * 1e3) * (i + 1));
			if (!r.ok) {
				const e = /* @__PURE__ */ new Error(`${url}: ${r.status}`);
				e.final = r.status < 500 && r.status !== 429;
				e.busy = r.status === 429;
				throw e;
			}
			const b = await r.arrayBuffer();
			if (r.status === 200) return b.slice(lo, hi);
			if (b.byteLength !== hi - lo) throw new Error(`${url}: short read`);
			return b;
		} catch (e) {
			if (e.final || i >= (e.busy ? 4 : 2)) throw e;
			await new Promise((ok) => setTimeout(ok, pause));
		}
	}
}
// boot-layout.js
/**
* T: { file, at: { file: [off, len, to, ...] }, lib: { key: to }, bootParts?: [[file, start], ...] }.
* With parts, `to` counts through all of them as if they were one file.
*/
function layoutOf(T, base) {
	if (!T) return null;
	const root = decodeURI(new URL(base).pathname), url = new URL(T.file, base).href, maps = /* @__PURE__ */ new Map();
	const parts = (T.bootParts ?? [[T.file, 0]]).map(([f, start]) => [new URL(f, base).href, start]);
	const rel = (u) => {
		const p = decodeURI(new URL(u).pathname);
		return p.startsWith(root) ? p.slice(root.length) : p;
	};
	const map = (name) => {
		let m = maps.get(name);
		if (m === void 0) {
			const a = T.at[name];
			m = a ? /* @__PURE__ */ new Map() : null;
			if (a) for (let i = 0; i < a.length; i += 3) m.set(`${a[i]}:${a[i + 1]}`, a[i + 2]);
			maps.set(name, m);
		}
		return m;
	};
	const names = /* @__PURE__ */ new Map();
	return {
		url,
		/** The file and offset behind `to`. */
		place(to) {
			let i = parts.length - 1;
			while (i > 0 && parts[i][1] > to) i--;
			return {
				url: parts[i][0],
				off: to - parts[i][1]
			};
		},
		/** New offset of a range, or undefined. */
		find(u, off, len) {
			let m = names.get(u);
			if (m === void 0) names.set(u, m = map(rel(u)));
			return m?.get(`${off}:${len}`);
		},
		/** The same for a texture entry, which may be named by its library key. */
		tex(e) {
			return Array.isArray(e?.lib) && (e.src === void 0 || e.src[0] === "/") ? T.lib[`lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len ?? -1}`] : void 0;
		}
	};
}
/** Resolves ranges for the worker that fetches ahead. Without a table the keyer `K` has already placed them. */
function resolver(K, base, T) {
	const Y = layoutOf(T, base);
	const to = (url, off, len, e) => {
		const o = Y ? (e && Y.tex(e)) ?? Y.find(url, off, len) : void 0;
		return o === void 0 ? {
			url,
			off,
			len
		} : {
			...Y.place(o),
			len
		};
	};
	return {
		low: (r) => ({
			...Y.place(r[0]),
			len: r[1]
		}),
		piece: (p) => to(p.url, p.off, p.len),
		tex(L, e) {
			const q = K.of(L, e);
			return to(q.url, q.off, e.len, e);
		},
		/** Whether a texture named only by its library key has a copy here. */
		has: (e) => !!Y && Y.tex(e) !== void 0
	};
}
// ultra/r-mat-over.js
const PIECE = [
	"off",
	"len",
	"raw",
	"z",
	"tris",
	"verts",
	"clusters",
	"insts",
	"objects",
	"iobjects"
];
const SLOTS = [
	"color",
	"normal",
	"orm",
	"emissive"
];
/** dir: folder of the overlay relative to the data root, ending in '/'. Returns the number of materials changed. */
function applyOverlay(app, over, dir) {
	let changed = 0;
	for (const name of over.baked ?? []) if ((app.layers ?? []).some((l) => l.name === name)) changed++;
	for (const [name, O] of Object.entries(over.layers ?? {})) {
		const L = (app.layers ?? []).find((l) => l.name === name);
		if (!L) continue;
		const at = (src) => "../" + dir + src;
		const was = L.rmat ??= {
			count: L.materials.length,
			texCount: L.textures.length
		};
		if (O.count != null && O.count !== was.count || O.texCount != null && O.texCount !== was.texCount) {
			console.warn(`r-mat: overlay in ${dir} was made for another ${name}; skipped`);
			continue;
		}
		const shift = L.textures.length - was.texCount, tex = (t) => t >= was.texCount ? t + shift : t;
		for (const [k, t] of Object.entries(O.textures ?? {})) {
			const was = L.textures[tex(+k)];
			L.textures[tex(+k)] = {
				...was?.where && { where: was.where },
				...t,
				src: t.lib && !t.src ? void 0 : at(t.src)
			};
		}
		for (const [k, m] of Object.entries(O.materials ?? {})) {
			const now = {
				...L.materials[+k],
				...m
			};
			if (m.tex) {
				now.tex = {};
				for (const s of SLOTS) if (m.tex[s] != null && m.tex[s] >= 0) now.tex[s] = tex(m.tex[s]);
			}
			L.materials[+k] = now;
			changed++;
		}
		const piece = (p, e) => {
			if (!p) return;
			for (const k of PIECE) if (e[k] !== void 0) p[k] = e[k];
			p.src = at(e.src);
			if (L.codec || p.codec || e.codec) p.codec = e.codec ?? null;
		};
		for (const [k, e] of Object.entries(O.cells ?? {})) piece(L.cells[+k], e);
		for (const [k, e] of Object.entries(O.levels ?? {})) {
			const [a, b] = k.split(".").map(Number);
			piece(L.models[a]?.levels[b], e);
		}
		if (L.over) Object.assign(L, L.over);
	}
	return changed;
}
const BUILDINGS = /facade|hero|landmark/;
const LEVELS = /* @__PURE__ */ new Set([
	"full",
	"close",
	"near",
	"mid",
	"far"
]);
const COARSE = /far|mid|distant|impostor/;
/** Order in which the neighbourhood loads: roads, coarse levels, walls, trees, props and signs. Walls come before what hangs on them. */
function rankOf(c) {
	const L = c.sc?.L?.name ?? "", tier = c.sc?.e?.tier ?? "", hangs = /furn|sign|prop|detail|dayfront/.test(L);
	if (/road|ground/.test(L)) return 0;
	if (COARSE.test(tier)) return hangs ? 1.5 : 1;
	if (BUILDINGS.test(L) && !hangs) return 2;
	if (/tree/.test(L)) return 2.5;
	return hangs ? 3 : 4;
}
/** Cell -> the cells of the same level of its buildings, itself included. */
function levelsOf(cells) {
	const groups = /* @__PURE__ */ new Map(), of = /* @__PURE__ */ new Map();
	for (const c of cells) {
		const L = c.sc?.L?.name, e = c.sc?.e;
		if (!L || !e || !BUILDINGS.test(L) || !LEVELS.has(e.tier)) continue;
		const keys = [];
		for (const [k] of [...e.objects ?? [], ...e.iobjects ?? []]) {
			const key = `${L}|${String(k).replace(/^o:/, "")}|${e.id ?? e.tier}`;
			keys.push(key);
			const g = groups.get(key);
			if (g) g.push(c);
			else groups.set(key, [c]);
		}
		of.set(c, keys);
	}
	return (c) => {
		const keys = of.get(c);
		if (!keys) return null;
		const out = /* @__PURE__ */ new Set([c]);
		for (const k of keys) for (const o of groups.get(k)) out.add(o);
		return out;
	};
}
/** Opening cameras further off than this are not followed. */
const FURTHEST = 160;
/** Share by which cross-fades widen a band, with some room. */
const FADE = .1;
/** Floats per instance of the survey (boot-pick.js). */
const I = 7;
/** Most bytes fetched ahead for the neighbourhood, and the rank its reads start from behind the opening set's. */
const MOST = 64e6, AFTER = 10;
const INF = 1e9;
const farOf = (v) => v > 0 && v < 1e8 ? v : INF;
const gap = (cx, cz, half, x, z) => Math.hypot(Math.max(Math.abs(cx - x) - half, 0), Math.max(Math.abs(cz - z) - half, 0));
/** Order of a cell: its layer's rank in mqnear.js, then distance. Levels loaded ahead come last. */
const orderOf = (c, d, ahead) => ahead ? 600 + Math.min(d, 400) : rankOf(c) * 100 + Math.min(1, d / 250) * 99;
/** Where the camera may be: around (x, z) and on the way there from each of `eyes`. */
function sight(x, z, eyes = [], lod = 1, fade = 0) {
	const ways = [];
	for (const e of eyes) {
		const dx = e[0] - x, dz = e[2] - z, d = Math.hypot(dx, dz);
		if (d > 1 && d <= FURTHEST) ways.push([
			dx,
			dz,
			d * d
		]);
	}
	const k = lod > 0 ? lod : 1, w = Math.max(FADE, fade || 0);
	return (px, pz, out) => {
		const ox = px - x, oz = pz - z, d = Math.hypot(ox, oz);
		let lo = d, hi = d;
		for (const [dx, dz, n] of ways) {
			const t = Math.min(1, Math.max(0, (ox * dx + oz * dz) / n));
			lo = Math.min(lo, Math.hypot(ox - dx * t, oz - dz * t));
			hi = Math.max(hi, Math.hypot(ox - dx, oz - dz));
		}
		out[0] = Math.max(0, lo - 50) * k / (1 + w);
		out[1] = (hi + 50) * k / (1 - w);
		return d;
	};
}
/**
* Levels of each model that can show. `each(f)` calls f(model, x, z, near, far) for every instance. Every model
* met keeps the level nearest to showing. Returns Map(model -> Set of level indices).
*/
function showing(S, each, into = /* @__PURE__ */ new Map()) {
	const s = [0, 0];
	each((m, x, z, near, far) => {
		const L = m.levels;
		let ks = into.get(m);
		if (!ks) into.set(m, ks = /* @__PURE__ */ new Set());
		if (L.length < 2) {
			if (L.length) ks.add(0);
			return;
		}
		S(x, z, s);
		let best = 0, off = 1e400;
		for (let k = 0; k < L.length; k++) {
			const a = Math.max(near || 0, L[k].near || 0), b = Math.min(farOf(far), farOf(L[k].far));
			if (!(b > a)) continue;
			const o = s[1] < a ? a - s[1] : s[0] >= b ? s[0] - b + .001 : 0;
			if (!o) ks.add(k);
			if (o < off) {
				off = o;
				best = k;
			}
		}
		ks.add(best);
	});
	return into;
}
/** Calls f for each surveyed instance of scene cell `c`. */
function surveyed(scene, c, f) {
	const a = c.s?.i;
	if (a) {
		for (let i = 0; i < a.length; i += I) if (a[i] < c.nModel) {
			const m = scene.models[c.modelBase + a[i]];
			if (m) f(m, a[i + 1], a[i + 3], a[i + 5], a[i + 6]);
		}
	}
}
/** The cells mqnear.js completes around (x, z), in order: [{ c, order, whole }]. `whole` marks building levels. */
function around(cells, x, z, levels, due) {
	const set = /* @__PURE__ */ new Set(), d = (c) => gap(c.x, c.z0 ?? c.z, c.half, x, z);
	for (const c of cells) {
		if (d(c) > 250) continue;
		set.add(c);
		const same = levels(c);
		if (same) {
			for (const o of same) if (d(o) <= 290) set.add(o);
		}
	}
	const out = [];
	for (const c of set) {
		const whole = !!levels(c), now = due(c, d(c));
		if (now || whole) out.push({
			c,
			whole,
			order: orderOf(c, d(c), !now)
		});
	}
	return out.sort((a, b) => a.order - b.order);
}
/**
* Reads the neighbourhood around `at` ([x, z, lod?]) will make, in the order it loads: [{ f, off, len, rank }].
* `piece(p)` gives { url, off }; `tex(L, i, add)` calls add(url, off, len) for what texture i is read from.
*/
function readsAround(scene, view, at, piece, tex) {
	const [x, z, lod = view.lod] = at, S = sight(x, z, view.eyes, lod, view.fade), margin = view.margin ?? 16;
	const list = /* @__PURE__ */ new Map();
	let rank = 0;
	const add = (f, off, len) => {
		const k = `${f}:${off}`;
		if (len > 0 && !list.has(k)) list.set(k, {
			f,
			off,
			len,
			rank
		});
	};
	const mats = (L, m) => {
		for (const i of m ?? []) {
			const t = L.materials[i]?.tex;
			if (t) for (const k in t) tex(L, t[k], add);
		}
	};
	const put = (p) => {
		const q = piece(p);
		add(q.url, q.off, p.len);
	};
	const near = scene.cells.filter((c) => gap(c.x, c.z, c.half, x, z) <= 290).map((c) => ({
		x: c.x,
		z: c.z,
		half: c.half,
		sc: c
	}));
	const base = lod > 1 ? lod : 1;
	for (const { c: { sc: c }, whole, order } of around(near, x, z, levelsOf(near), (o, d) => d < o.sc.reach / base + margin + (base > 1 ? 16 : 0))) {
		rank = order;
		put(c);
		mats(c.L, c.s?.m);
		for (const i of c.e?.tex ?? []) tex(c.L, i, add);
		const ks = showing(S, (f) => surveyed(scene, c, f));
		for (const [m, set] of ks) m.levels.forEach((l, k) => {
			if (whole || set.has(k)) {
				put(l);
				mats(m.L, l.s?.[8]);
			}
		});
	}
	let total = 0;
	return [...list.values()].filter((e) => (total += e.len) <= MOST);
}
/**
* Spans for the opening set `first` and the neighbourhood `more` together, so that gaps bridged between the
* opening set's reads carry the neighbourhood's. Spans holding any of the opening set go first.
*/
function spansWith(first, more, spansOf, how) {
	const had = new Set(first.map((e) => `${e.f}:${e.off}`));
	const rest = more.filter((e) => !had.has(`${e.f}:${e.off}`)).map((e) => ({
		...e,
		rank: AFTER + e.rank
	}));
	return spansOf(first.concat(rest), how).sort((a, b) => a.rank - b.rank);
}
// boot-ahead.js
const READS = 6;
let port, queue = [], busy = 0, stopped = false, ready = false, fetched = 0, requests = 0;
const byId = /* @__PURE__ */ new Map();
function end() {
	port.postMessage({ end: true });
	close();
}
function pump() {
	while (busy < READS && queue.length) {
		const g = queue.shift();
		byId.delete(g.id);
		busy++;
		fetchSpan(g.f, g.lo, g.hi, () => requests++).then((b) => {
			fetched += b.byteLength;
			port.postMessage({
				id: g.id,
				buf: b
			}, [b]);
		}).catch(() => port.postMessage({ drop: [g.id] })).finally(() => {
			busy--;
			port.postMessage({
				fetched,
				requests
			});
			pump();
			if (stopped && !busy && !queue.length) end();
		});
	}
}
/** What the fill will read around the view once the opening set is in. */
function rest(scene, view, A) {
	const out = [], had = /* @__PURE__ */ new Set(), models = /* @__PURE__ */ new Set(), [x, , z] = view.eyes[0];
	const add = ({ url, off, len }) => {
		const k = `${url}:${off}`;
		if (len > 0 && !had.has(k)) {
			had.add(k);
			out.push({
				f: url,
				off,
				len
			});
		}
	};
	const tex = (L, i) => {
		const e = L.textures?.[i];
		if (e?.len > 0) add(A.tex(L, e));
	};
	const mats = (L, m) => {
		for (const i of m ?? []) {
			const t = L.materials[i]?.tex;
			if (t) for (const k in t) tex(L, t[k]);
		}
	};
	for (const c of scene.cells) {
		if (Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z) - c.half, 0)) >= c.reach + (view.margin ?? 16)) continue;
		add(A.piece(c));
		for (const i of c.e.tex ?? []) tex(c.L, i);
		mats(c.L, c.s?.m);
		const a = c.s?.i ?? [];
		for (let i = 0; i < a.length; i += 7) {
			const m = a[i] < c.nModel && scene.models[c.modelBase + a[i]];
			if (!m || models.has(m)) continue;
			models.add(m);
			for (const l of m.levels) {
				add(A.piece(l));
				mats(m.L, l.s?.[8]);
			}
		}
	}
	return out;
}
onmessage = async ({ data: m }) => {
	port = m.port;
	port.onmessage = ({ data }) => {
		if (data.want) {
			for (const k of data.want) {
				const g = byId.get(k), i = g ? queue.indexOf(g) : -1;
				if (i > 0) {
					queue.splice(i, 1);
					queue.unshift(g);
				}
			}
			return;
		}
		if (data.go) {
			stopped = true;
			if (ready && !queue.length && !busy) end();
			return;
		}
		stopped = true;
		port.postMessage({ drop: queue.map((g) => g.id) });
		queue = [];
		byId.clear();
		if (!busy) end();
	};
	try {
		const { layers, index, base, moved, view } = m;
		console.warn = () => {};
		for (const [dir, over] of m.overlays ?? []) applyOverlay({ layers }, over, dir);
		const K = keyer(base, moved), scene = sceneOf(layers, index, K), R = pick(scene, view);
		const list = [], seen = /* @__PURE__ */ new Set(), texUrl = new URL("boot/tex.bin", base).href;
		const A = resolver(K, base, index.layout);
		const add = (url, off, len, key, rank, e) => {
			if (seen.has(key)) return;
			seen.add(key);
			const q = !index.layout ? {
				url,
				off
			} : url === texUrl ? A.low([off, len]) : e ? A.tex(e[0], e[1]) : A.piece({
				url,
				off,
				len
			});
			list.push({
				f: q.url,
				off: q.off,
				len,
				rank
			});
		};
		const tex = (L, mats) => {
			for (const i of mats ?? []) {
				const t = L.materials[i]?.tex;
				if (t) for (const k in t) {
					const e = L.textures[t[k]];
					if (!e) continue;
					const r = coarseOf(index, K, L, e);
					if (r) {
						const q = K.at(texUrl, r[0], r[1]);
						add(q.url, q.off, r[1], `t${r[0]}`, 1);
					} else if (e.len > 0 && e.len < 256e3 && (e.src !== void 0 || !e.lib || globalThis.__shipped || A.has(e))) {
						const q = K.of(L, e);
						add(q.url, q.off, e.len, q.key, 1, [L, e]);
					}
				}
			}
		};
		for (const c of R.cells.keys()) {
			add(c.url, c.off, c.len, c.key, 0);
			tex(c.L, c.s?.m);
		}
		for (const [mod, ks] of R.levels) for (const k of ks) {
			const l = mod.levels[k];
			add(l.url, l.off, l.len, l.key, 0);
			tex(mod.L, mod.levels[k].s?.[8]);
		}
		let total = 0;
		const some = list.filter((e) => (total += e.len) <= m.most);
		const how = index.wide ? {
			...HOLD_LAID,
			later: rest(scene, view, A)
		} : HOLD;
		let around = null;
		if (view.near) try {
			around = readsAround(scene, view, view.near, A.piece, (L, i, put) => {
				const e = L.textures?.[i];
				if (!e) return;
				const r = coarseOf(index, K, L, e);
				if (r && !R.sharp?.has(r[0])) {
					const q = index.layout ? A.low([r[0], r[1]]) : K.at(texUrl, r[0], r[1]);
					put(q.url, q.off, r[1]);
				} else if (e.len > 0 && (e.src !== void 0 || !e.lib || globalThis.__shipped || A.has(e))) {
					const q = A.tex(L, e);
					put(q.url, q.off, e.len);
				}
			});
		} catch (e) {
			console.warn("boot: neighbourhood not read ahead", e?.message ?? e);
		}
		queue = around ? spansWith(some, around, spansOf, how) : spansOf(some, how).sort((a, b) => a.rank - b.rank);
		queue.forEach((g, id) => {
			g.id = id;
			g.list = null;
			byId.set(id, g);
		});
		port.postMessage({ plan: queue.map((g) => [
			g.id,
			g.f,
			g.lo,
			g.hi
		]) });
		ready = true;
		pump();
		if (stopped && !busy) end();
	} catch {
		port.postMessage({ plan: [] });
		end();
	}
};
