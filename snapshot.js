// lab11/snapshot.js: PURE helpers for the orb's state snapshot / restore (the exact seek of the timeline's ?sync=1 path). No DOM, no GL.
//  deepClone(x): a structured copy that keeps SHARED identity inside one call (an engine event that is also in the ledger stays ONE object in the copy), cycles, typed arrays, Map / Set, class instances
//  (prototype kept) and functions (by reference: a closure such as a surface event's dir(t) is the orb's own and still valid after a restore into the same orb).
//  restoreInto(dst, src): replaces the CONTENTS of dst by src's (src is a fresh clone), so the identity of dst (an array / typed array / object other code holds) never changes; functions that dst owns stay.
//  maxDiff(a, b): the largest absolute difference of every numeric leaf (a path report for the tests); approxBytes(x): the memory a snapshot holds.
export function deepClone(x, seen = new Map()) {
  if (x === null || typeof x !== 'object') return x;   // primitives and functions: by value / reference
  if (seen.has(x)) return seen.get(x);
  let c;
  if (ArrayBuffer.isView(x)) { c = x.slice(); seen.set(x, c); return c; }
  if (Array.isArray(x)) { c = new Array(x.length); seen.set(x, c); for (let i = 0; i < x.length; i++) c[i] = deepClone(x[i], seen); return c; }
  if (x instanceof Map) { c = new Map(); seen.set(x, c); for (const [k, v] of x) c.set(deepClone(k, seen), deepClone(v, seen)); return c; }
  if (x instanceof Set) { c = new Set(); seen.set(x, c); for (const v of x) c.add(deepClone(v, seen)); return c; }
  c = Object.create(Object.getPrototypeOf(x)); seen.set(x, c);
  for (const k of Object.keys(x)) c[k] = deepClone(x[k], seen);
  return c;
}
export function restoreInto(dst, src) {
  if (ArrayBuffer.isView(dst)) { dst.set(src); return dst; }
  if (Array.isArray(dst)) { dst.length = 0; for (let i = 0; i < src.length; i++) dst.push(src[i]); return dst; }
  if (dst instanceof Map) { dst.clear(); for (const [k, v] of src) dst.set(k, v); return dst; }
  if (dst instanceof Set) { dst.clear(); for (const v of src) dst.add(v); return dst; }
  for (const k of Object.keys(dst)) if (!(k in src) && typeof dst[k] !== 'function') delete dst[k];
  for (const k of Object.keys(src)) dst[k] = src[k];
  return dst;
}
// the largest |a - b| over all numeric leaves; non-numeric leaves must be equal (a mismatch counts as Infinity). Returns { d, at } (at = the path of the worst leaf).
export function maxDiff(a, b, path = '', out = { d: 0, at: '', list: null }, seen = new Set()) {   // out.list (an array, optional) collects every differing leaf { at, d }
  const bad = (p) => { out.d = Infinity; out.at = p; };
  if (typeof a === 'number' && typeof b === 'number') { const d = a === b || (a !== a && b !== b) ? 0 : Math.abs(a - b); if (d > 0 && out.list) out.list.push({ at: path, d }); if (d > out.d) { out.d = d; out.at = path; } return out; }
  if (typeof a === 'function' || typeof b === 'function') return out;   // closures are by reference: not state
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') { if (a !== b && !(a === undefined && b === undefined) && !(typeof a === 'string' && typeof b === 'string' && path.endsWith('.id') && /^e\d+$/.test(a) && /^e\d+$/.test(b))) bad(path); return out; }   // the ledger's 'e<n>' ids come from a process-wide counter (debugstate.js idOf): two rigs in one process number the same events differently; that is not state
  if (seen.has(a)) return out; seen.add(a);
  if (ArrayBuffer.isView(a)) { if (a.length !== b.length) return bad(path + '.length'), out; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > 0 && out.list && out.list.length < 200) out.list.push({ at: `${path}[${i}]`, d }); if (d > out.d || (d !== d && out.d !== Infinity)) { out.d = d !== d ? Infinity : d; out.at = `${path}[${i}]`; } } return out; }
  if (Array.isArray(a)) { if (!Array.isArray(b) || a.length !== b.length) return bad(path + '.length'), out; for (let i = 0; i < a.length; i++) maxDiff(a[i], b[i], `${path}[${i}]`, out, seen); return out; }
  if (a instanceof Map) { if (!(b instanceof Map) || a.size !== b.size) return bad(path + '.size'), out; for (const [k, v] of a) maxDiff(v, b.get(k), `${path}<${k}>`, out, seen); return out; }
  if (a instanceof Set) { if (!(b instanceof Set) || a.size !== b.size) bad(path + '.size'); return out; }
  const ka = Object.keys(a).filter((k) => typeof a[k] !== 'function'), kb = Object.keys(b).filter((k) => typeof b[k] !== 'function');
  if (ka.length !== kb.length) { const miss = ka.find((k) => !(k in b)) || kb.find((k) => !(k in a)); bad(`${path}.${miss} (keys ${ka.length} vs ${kb.length})`); return out; }
  for (const k of ka) { if (!(k in b)) { bad(`${path}.${k}`); continue; } maxDiff(a[k], b[k], `${path}.${k}`, out, seen); }
  return out;
}
export function approxBytes(x, seen = new Set()) {
  if (x === null || typeof x !== 'object') return typeof x === 'number' ? 8 : typeof x === 'string' ? 2 * x.length : 4;
  if (seen.has(x)) return 0; seen.add(x);
  if (ArrayBuffer.isView(x)) return x.byteLength;
  let n = 16;
  if (Array.isArray(x)) { for (const v of x) n += 8 + approxBytes(v, seen); return n; }
  if (x instanceof Map) { for (const [k, v] of x) n += 16 + approxBytes(k, seen) + approxBytes(v, seen); return n; }
  if (x instanceof Set) { for (const v of x) n += 8 + approxBytes(v, seen); return n; }
  for (const k of Object.keys(x)) n += 8 + approxBytes(x[k], seen);
  return n;
}
