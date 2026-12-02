// A browser's localStorage for persistence tests, shared between simulated
// tabs: each `openTab` runs its own Persist over the same storage, and a write
// in one tab fires a `storage` event in every OTHER tab, as a browser does.
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { runPersistStackInContext } from './persist-stack.mjs';

/**
 * @param {Record<string, string>} [seed]
 * @param {{ maxChars?: number, eventsAsTasks?: boolean }} [opts]  maxChars: throw QuotaExceededError
 *   past this many stored chars. eventsAsTasks: as Chrome does it, each tab reads its own copy of
 *   the storage, and another tab's write reaches that copy only with its `storage` event, each
 *   event a task of its own, in order. A tab then reads the storage as of the last event it has
 *   heard, and its microtasks run between two events from one burst of writes. The default
 *   is one storage every tab reads, and events delivered synchronously, inside the write.
 */
export function makeBrowserStorage(seed, opts = {}) {
  const m = new Map(Object.entries(seed || {}));
  const tabs = new Set();
  const views = new Map(); // tab → the storage as that tab has heard it (eventsAsTasks)
  const limit = () => (opts.maxChars == null ? Infinity : opts.maxChars);
  let writer = null;
  const used = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  function broadcast(key, newValue = null) {
    if (opts.eventsAsTasks && writer && views.has(writer)) {
      const own = views.get(writer);
      if (key === null) own.clear();
      else if (newValue === null) own.delete(key);
      else own.set(key, newValue);
    }
    for (const tab of tabs) {
      if (tab === writer) continue;
      const deliver = () => {
        const view = views.get(tab);
        if (view) {
          if (key === null) view.clear();
          else if (newValue === null) view.delete(key);
          else view.set(key, newValue);
        }
        for (const fn of tab.listeners) fn({ key, newValue, storageArea: tab.storage });
      };
      if (opts.eventsAsTasks) setTimeout(deliver, 0);
      else deliver();
    }
  }
  const storage = {
    get length() { return m.size; },
    key(i) { return i >= 0 && i < m.size ? [...m.keys()][i] : null; },
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) {
      k = String(k); v = String(v);
      const next = used() - (m.has(k) ? k.length + m.get(k).length : 0) + k.length + v.length;
      if (next > limit()) {
        const err = new Error('quota');
        err.name = 'QuotaExceededError';
        throw err;
      }
      m.set(k, v);
      broadcast(k, v);
    },
    removeItem(k) {
      if (!m.delete(k)) return;
      broadcast(k);
    },
    clear() { m.clear(); broadcast(null); },
    /** Test access: the raw map, and the tabs attached. */
    map: m,
    tabs,
    /** Change the quota mid-test (null: unlimited). */
    set maxChars(n) { opts.maxChars = n; },
  };
  // Each tab's `storage` must be the same object the store compares against.
  storage._attach = (tab) => {
    tabs.add(tab);
    if (opts.eventsAsTasks) views.set(tab, new Map(m));
  };
  /** What `tab` reads: its own copy under eventsAsTasks, else the one storage. */
  storage._viewOf = (tab) => views.get(tab) || null;
  storage._as = (tab, fn) => { const prev = writer; writer = tab; try { return fn(); } finally { writer = prev; } };
  return storage;
}

/**
 * Open a "tab": a fresh vm realm running the Persist bundle over `storage`.
 * Returns { P, S, ctx, tab, fire }. Every write through this tab's storage is heard
 * by the other tabs as a `storage` event, and not by this one.
 */
export function openTab(storage, extras = {}) {
  const listeners = new Set();
  const others = new Map(); // every other event the page listens for: type → listeners
  const tab = { listeners, storage: null };
  // Writes made while this tab's code runs are this tab's: other tabs hear them.
  const scoped = new Proxy(storage, {
    get(target, prop) {
      if (prop === 'setItem' || prop === 'removeItem' || prop === 'clear') {
        return (...args) => storage._as(tab, () => target[prop](...args));
      }
      const view = storage._viewOf(tab);
      if (view) {
        if (prop === 'getItem') return (k) => (view.has(String(k)) ? view.get(String(k)) : null);
        if (prop === 'key') return (i) => (i >= 0 && i < view.size ? [...view.keys()][i] : null);
        if (prop === 'length') return view.size;
      }
      const v = target[prop];
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  tab.storage = scoped;
  storage._attach(tab);
  const ctx = vm.createContext({
    clearTimeout,
    setTimeout,
    queueMicrotask,
    TextEncoder,
    crypto: webcrypto,
    localStorage: scoped,
    addEventListener(type, fn) {
      if (type === 'storage') listeners.add(fn);
      else others.set(type, (others.get(type) || []).concat(fn));
    },
    removeEventListener(type, fn) { if (type === 'storage') listeners.delete(fn); },
    ...extras,
  });
  ctx.globalThis = ctx;
  runPersistStackInContext(ctx);
  /** Fire a page event (pagehide, pageshow, ...) at this tab, as the browser would. */
  const fire = (type, event = {}) => { for (const fn of others.get(type) || []) fn(event); };
  return { P: ctx.Persist, S: ctx.Settings, ctx, tab, fire };
}

/** A value from a vm realm, copied into this one (so deepEqual compares data, not prototypes). */
export function here(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}
