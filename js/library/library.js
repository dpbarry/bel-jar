(() => {
  // js/library/library-search.mjs
  var global = globalThis;
  var SEARCH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
  function normalizeQuery(q) {
    return String(q || "").trim().toLowerCase();
  }
  function metadataHay(entry) {
    return [
      entry.label,
      entry.description || "",
      entry.path || "",
      entry.pathLabel || "",
      entry.sectionLabel || ""
    ].join(" ").toLowerCase();
  }
  function snippetFromContent(text, query2) {
    var q = normalizeQuery(query2);
    if (!q || text == null) return null;
    var src = String(text);
    var lower = src.toLowerCase();
    var idx = lower.indexOf(q);
    if (idx === -1) return null;
    var lineStart = src.lastIndexOf("\n", idx - 1) + 1;
    var lineEnd = src.indexOf("\n", idx);
    if (lineEnd === -1) lineEnd = src.length;
    var line = src.slice(lineStart, lineEnd);
    var rel = idx - lineStart;
    var pad = 42;
    var start = Math.max(0, rel - pad);
    var end = Math.min(line.length, rel + q.length + pad);
    var snippet = line.slice(start, end);
    if (start > 0) snippet = "\u2026" + snippet;
    if (end < line.length) snippet = snippet + "\u2026";
    return {
      snippet,
      line: src.slice(0, lineStart).split("\n").length
    };
  }
  function rankHit(hit, q) {
    var label = String(hit.entry.label || "").toLowerCase();
    if (label.indexOf(q) === 0) return 0;
    if (label.indexOf(q) !== -1) return 1;
    if (hit.metaMatch) return 2;
    return 3;
  }
  function searchEntries(entries, query2, fetchContent, opts) {
    opts = opts || {};
    var q = normalizeQuery(query2);
    if (!q) return Promise.resolve([]);
    var limit = opts.limit;
    if (limit == null) limit = 24;
    var metaHits = [];
    var pending = [];
    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var hay = entry.hay || metadataHay(entry);
      if (hay.indexOf(q) !== -1) {
        metaHits.push({ entry, metaMatch: true, snippet: null, line: null });
      } else if (typeof fetchContent === "function" && entry.path) {
        pending.push(entry);
      }
    }
    if (!pending.length) {
      metaHits.sort(function(a, b) {
        var dr = rankHit(a, q) - rankHit(b, q);
        return dr !== 0 ? dr : a.entry.label.localeCompare(b.entry.label);
      });
      return Promise.resolve(limit < 1 ? metaHits : metaHits.slice(0, limit));
    }
    var contentHits = [];
    var left = pending.length;
    return new Promise(function(resolve) {
      function finish() {
        left -= 1;
        if (left > 0) return;
        var out = metaHits.concat(contentHits);
        out.sort(function(a, b) {
          var dr = rankHit(a, q) - rankHit(b, q);
          return dr !== 0 ? dr : a.entry.label.localeCompare(b.entry.label);
        });
        resolve(limit < 1 ? out : out.slice(0, limit));
      }
      for (var j = 0; j < pending.length; j++) {
        (function(entry2) {
          fetchContent(entry2.path).then(function(text) {
            var sn = snippetFromContent(text, q);
            if (sn) {
              contentHits.push({
                entry: entry2,
                metaMatch: false,
                snippet: sn.snippet,
                line: sn.line
              });
            }
            finish();
          }).catch(finish);
        })(pending[j]);
      }
    });
  }
  function renderHit(container, hit, layout, onSelect) {
    var entry = hit.entry;
    var ext = entry.ext || entry.item && entry.item.ext || "bel";
    var label = entry.label || entry.item && entry.item.label || "";
    var pathLabel = entry.pathLabel || "";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "library-find__hit library-find__hit--" + ext + (layout === "stack" ? " library-find__hit--stack" : " library-find__hit--inline");
    btn.setAttribute("role", "option");
    var head = document.createElement("span");
    head.className = "library-find__hit-head";
    var name = document.createElement("span");
    name.className = "library-find__hit-name";
    name.textContent = label;
    head.appendChild(name);
    if (pathLabel && layout === "inline") {
      var path = document.createElement("span");
      path.className = "library-find__hit-path";
      path.textContent = pathLabel;
      head.appendChild(path);
    }
    if (hit.snippet && layout === "inline") {
      var sn = document.createElement("span");
      sn.className = "library-find__snippet library-find__snippet--inline";
      sn.textContent = hit.snippet;
      head.appendChild(sn);
    }
    btn.appendChild(head);
    if (pathLabel && layout === "stack") {
      var path2 = document.createElement("span");
      path2.className = "library-find__hit-path";
      path2.textContent = pathLabel;
      btn.appendChild(path2);
    }
    if (hit.snippet && layout === "stack") {
      if (hit.line) {
        var meta = document.createElement("span");
        meta.className = "library-find__snippet-meta";
        meta.textContent = "Line " + hit.line;
        btn.appendChild(meta);
      }
      var snap = document.createElement("div");
      snap.className = "library-find__snippet library-find__snippet--block";
      snap.textContent = hit.snippet;
      btn.appendChild(snap);
    }
    btn.addEventListener("click", function() {
      if (typeof onSelect === "function") onSelect(hit);
    });
    container.appendChild(btn);
  }
  function renderResults(container, hits, layout, onSelect) {
    container.innerHTML = "";
    for (var i = 0; i < hits.length; i++) {
      renderHit(container, hits[i], layout, onSelect);
    }
  }
  global.LibrarySearch = {
    SEARCH_ICON,
    normalizeQuery,
    metadataHay,
    snippetFromContent,
    searchEntries,
    renderResults
  };
  global.BelJarLibrarySearch = global.LibrarySearch;

  // js/explorer/explorer-search.mjs
  var global2 = globalThis;
  function baseName(name) {
    var i = String(name).lastIndexOf("/");
    return i === -1 ? String(name) : String(name).slice(i + 1);
  }
  function dirName(name) {
    var i = String(name).lastIndexOf("/");
    return i === -1 ? "" : String(name).slice(0, i);
  }
  function extOf(name) {
    var b = baseName(name);
    var d = b.lastIndexOf(".");
    return d === -1 ? "" : b.slice(d + 1).toLowerCase();
  }
  function init(opts) {
    opts = opts || {};
    var wrap = opts.wrap;
    var input = opts.input;
    var ac = opts.ac;
    if (!wrap || !input || !ac) return null;
    var LS = global2.LibrarySearch;
    var HS = global2.HeaderSearch;
    var hits = [];
    var activeIndex = -1;
    var token = 0;
    var timer = null;
    var controller = null;
    function listFiles() {
      return typeof opts.listFiles === "function" ? opts.listFiles() || [] : [];
    }
    function getText(id) {
      try {
        return typeof opts.getFileText === "function" ? String(opts.getFileText(id) == null ? "" : opts.getFileText(id)) : "";
      } catch (_) {
        return "";
      }
    }
    function buildEntries() {
      var files = listFiles();
      var byPath = /* @__PURE__ */ Object.create(null);
      var entries = [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        if (!f || !f.name) continue;
        byPath[f.name] = f.id;
        var entry = {
          id: f.id,
          label: baseName(f.name),
          path: f.name,
          pathLabel: dirName(f.name),
          ext: extOf(f.name) || "bel"
        };
        entry.hay = LS ? LS.metadataHay(entry) : (entry.label + " " + f.name).toLowerCase();
        entries.push(entry);
      }
      return { entries, byPath };
    }
    function fetchContentFor(byPath) {
      return function(path) {
        var id = byPath[path];
        return Promise.resolve(id != null ? getText(id) : "");
      };
    }
    function clearAc() {
      ac.hidden = true;
      ac.textContent = "";
      hits = [];
      activeIndex = -1;
    }
    function renderHitRow(hit, index) {
      var entry = hit.entry;
      var item = document.createElement("button");
      item.type = "button";
      item.className = "hsearch-ac-item hsearch-ac-item--" + (entry.ext || "bel") + (index === activeIndex ? " is-active" : "");
      item.setAttribute("role", "option");
      var head = document.createElement("span");
      head.className = "hsearch-ac-head";
      var name = document.createElement("span");
      name.className = "hsearch-ac-name";
      name.textContent = entry.label;
      head.appendChild(name);
      if (entry.pathLabel) {
        var path = document.createElement("span");
        path.className = "hsearch-ac-path";
        path.textContent = entry.pathLabel;
        head.appendChild(path);
      }
      item.appendChild(head);
      if (hit.snippet) {
        var snip = document.createElement("span");
        snip.className = "hsearch-ac-snippet";
        snip.textContent = hit.snippet;
        item.appendChild(snip);
      }
      item.addEventListener("mousedown", function(e) {
        e.preventDefault();
      });
      item.addEventListener("click", function(e) {
        pick(hit, e);
      });
      return item;
    }
    function renderAc() {
      ac.textContent = "";
      var q = input.value.trim();
      if (!hits.length) {
        if (!q) {
          clearAc();
          return;
        }
        var empty = document.createElement("div");
        empty.className = "hsearch-ac-empty";
        empty.textContent = "No files match.";
        ac.appendChild(empty);
        ac.hidden = false;
        return;
      }
      for (var i = 0; i < hits.length; i++) ac.appendChild(renderHitRow(hits[i], i));
      ac.hidden = false;
    }
    function setActiveIndex(i) {
      if (!hits.length) return;
      activeIndex = (i % hits.length + hits.length) % hits.length;
      var rows = ac.querySelectorAll(".hsearch-ac-item");
      for (var k = 0; k < rows.length; k++) rows[k].classList.toggle("is-active", k === activeIndex);
      if (rows[activeIndex]) rows[activeIndex].scrollIntoView({ block: "nearest" });
    }
    function pick(hit) {
      if (!hit) return;
      if (typeof opts.onOpenFile === "function") {
        opts.onOpenFile(hit.entry.id, { line: hit.line || null });
      }
      if (controller) controller.close(true);
      clearAc();
    }
    function run() {
      var q = LS ? LS.normalizeQuery(input.value) : String(input.value || "").trim().toLowerCase();
      if (!q) {
        clearAc();
        return;
      }
      var built = buildEntries();
      var myToken = ++token;
      if (!LS) {
        hits = built.entries.filter(function(en) {
          return en.hay.indexOf(q) !== -1;
        }).slice(0, 24).map(function(en) {
          return { entry: en, snippet: null, line: null };
        });
        activeIndex = hits.length ? 0 : -1;
        renderAc();
        return;
      }
      LS.searchEntries(built.entries, q, fetchContentFor(built.byPath), { limit: 24 }).then(function(res) {
        if (myToken !== token) return;
        hits = res;
        activeIndex = hits.length ? 0 : -1;
        renderAc();
      });
    }
    function schedule() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, 140);
    }
    controller = HS ? HS.init({
      host: wrap,
      input,
      header: opts.header || wrap.closest(".panel-header"),
      keepOpenFor: function(el6) {
        return ac.contains(el6);
      },
      onInput: schedule,
      onClose: clearAc,
      onKeydown: function(e) {
        if (!hits.length) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setActiveIndex(activeIndex + 1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setActiveIndex(activeIndex - 1);
        } else if (e.key === "Enter") {
          e.preventDefault();
          pick(activeIndex >= 0 ? hits[activeIndex] : hits[0]);
        }
      }
    }) : null;
    if (!controller) input.addEventListener("input", schedule);
    return {
      open: function() {
        if (controller) controller.open();
      },
      close: function() {
        if (controller) controller.close(true);
        clearAc();
      }
    };
  }
  global2.ExplorerSearch = { init };
  global2.BelJarExplorerSearch = global2.ExplorerSearch;

  // js/library/records.mjs
  var g = typeof window !== "undefined" ? window : globalThis;
  var RECORDS_URL = "/library/records.json";
  function fileUrl(record, path) {
    return "/library/data/" + record.folder.split("/").map(encodeURIComponent).join("/") + "/" + String(path).split("/").map(encodeURIComponent).join("/");
  }
  function shapeRecords(data) {
    const records = (data && Array.isArray(data.records) ? data.records : []).filter((r) => r && r.id && r.title);
    const byId = new Map(records.map((r) => [r.id, r]));
    const fundamentals = (data && data.fundamentals || []).map((id) => byId.get(id)).filter(Boolean);
    return { fundamentals, records, byId };
  }
  var loading = null;
  var loaded = null;
  function loadRecords(doFetch = (...a) => g.fetch(...a)) {
    if (!loading) {
      loading = Promise.resolve(doFetch(RECORDS_URL)).then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      }).then((data) => {
        loaded = shapeRecords(data);
        return loaded;
      }).catch((err) => {
        loading = null;
        throw err;
      });
    }
    return loading;
  }
  function loadedRecords() {
    return loaded;
  }
  var texts = /* @__PURE__ */ new Map();
  function fetchFile(record, path, doFetch = (...a) => g.fetch(...a)) {
    if (record.published) {
      const f = (record.files || []).find((x) => x.path === path);
      return Promise.resolve(f && typeof f.text === "string" ? f.text : "");
    }
    const url = fileUrl(record, path);
    if (!texts.has(url)) {
      texts.set(url, Promise.resolve(doFetch(url)).then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.text();
      }).then((t) => t.replace(/\r\n?/g, "\n")).catch((err) => {
        texts.delete(url);
        throw err;
      }));
    }
    return texts.get(url);
  }
  var LIBRARY_API = "/api/library";
  function countLines(text) {
    if (typeof text !== "string" || !text) return 0;
    const n = text.split("\n").length;
    return text.endsWith("\n") ? n - 1 : n;
  }
  function publishedRecord(e) {
    if (!e || !e.id || !e.title || !Array.isArray(e.files)) return null;
    const listed = e.verdict && (e.verdict.level === "checked" || e.verdict.level === "types");
    const files = e.files.map((f) => {
      const out = { path: f.path, lines: countLines(f.text), items: [] };
      if (typeof f.text === "string") out.text = f.text.replace(/\r\n?/g, "\n");
      return out;
    });
    const record = {
      id: e.id,
      title: e.title,
      summary: e.summary || "",
      tags: Array.isArray(e.tags) ? e.tags.slice() : [],
      authors: [],
      handles: Array.isArray(e.handles) ? e.handles.filter(Boolean) : [],
      lines: files.reduce((n, f) => n + f.lines, 0),
      files,
      published: true,
      at: Number(e.at) || 0,
      version: e.version
    };
    if (listed) record.verdict = { level: e.verdict.level, label: e.verdict.label };
    if (listed && Array.isArray(e.verdict.reasons)) record.reasons = e.verdict.reasons;
    if (e.suites && typeof e.suites === "object") record.suites = e.suites;
    return record;
  }
  function withPublished(data, list) {
    const pub = (list || []).filter((r) => r && !data.byId.has(r.id));
    if (!pub.length) return data;
    const records = pub.concat(data.records);
    return { fundamentals: data.fundamentals, records, byId: new Map(records.map((r) => [r.id, r])) };
  }
  var published = null;
  var publishedLoading = null;
  function loadPublished(doFetch = (...a) => g.fetch(...a)) {
    if (!publishedLoading) {
      publishedLoading = Promise.resolve().then(() => doFetch(LIBRARY_API, { cache: "no-store", credentials: "omit" })).then((res) => res && res.ok ? res.json() : []).then((list) => {
        published = (Array.isArray(list) ? list : []).map(publishedRecord).filter(Boolean);
        return published;
      }, () => {
        publishedLoading = null;
        return [];
      });
    }
    return publishedLoading;
  }
  function libraryData(bundled) {
    return published ? withPublished(bundled, published) : bundled;
  }
  async function fetchListing(id, doFetch = (...a) => g.fetch(...a)) {
    let res;
    try {
      res = await doFetch(LIBRARY_API + "/" + encodeURIComponent(id), { cache: "no-store", credentials: "omit" });
    } catch (_) {
      return { why: "network" };
    }
    if (res.status === 404) return { why: "gone" };
    if (res.status === 413) return { why: "too-large" };
    if (res.status !== 200) return { why: "network" };
    try {
      const record = publishedRecord(await res.json());
      return record ? { record } : { why: "network" };
    } catch (_) {
      return { why: "network" };
    }
  }
  function whenServer(fn) {
    const A = g.Account;
    if (A && typeof A.available === "function" && A.available()) {
      fn();
      return;
    }
    if (typeof g.addEventListener !== "function") return;
    g.addEventListener("beljar:account", () => {
      const B = g.Account;
      if (B && typeof B.available === "function" && B.available()) fn();
    }, { once: true });
  }
  async function recordEntries(record, doFetch, only) {
    let r = record;
    if (r.published && !(r.files || []).every((f) => typeof f.text === "string")) {
      const got = await fetchListing(r.id, doFetch);
      if (!got.record) throw new Error(got.why);
      r = got.record;
    }
    const wanted = only ? new Set(only) : null;
    const files = (r.files || []).filter((f) => !wanted || wanted.has(f.path));
    return Promise.all(files.map(async (f) => ({ name: f.path, text: await fetchFile(r, f.path, doFetch) })));
  }
  function rebase(path, from, into) {
    const rest = from && path.startsWith(from + "/") ? path.slice(from.length + 1) : path;
    return into ? into + "/" + rest : rest;
  }
  function dirOf(path) {
    const i = String(path || "").lastIndexOf("/");
    return i === -1 ? "" : path.slice(0, i);
  }
  function openingFile(record) {
    const files = record.files || [];
    if (record.open && files.some((f) => f.path === record.open)) return record.open;
    const bel = files.find((f) => /\.bel$/i.test(f.path));
    return (bel || files[0] || {}).path || null;
  }
  function surname(name) {
    const parts = String(name).trim().split(/\s+/);
    return parts[parts.length - 1];
  }
  function whoShort(record) {
    if (record.handles && record.handles.length) return "@" + record.handles[0];
    const a = record.authors || [];
    if (!a.length) return "";
    if (a.length === 1) return a[0];
    if (a.length === 2) return surname(a[0]) + " and " + surname(a[1]);
    return surname(a[0]) + " et al.";
  }
  function filesWords(n) {
    return n === 1 ? "1 file" : n + " files";
  }
  function linesWords(n) {
    return Number(n || 0).toLocaleString("en-US") + (n === 1 ? " line" : " lines");
  }
  function tagCounts(records) {
    const n = /* @__PURE__ */ new Map();
    for (const r of records) for (const t of r.tags || []) n.set(t, (n.get(t) || 0) + 1);
    return [...n].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "en", { sensitivity: "base" }));
  }
  function withTag(records, tag) {
    return tag ? records.filter((r) => (r.tags || []).includes(tag)) : records;
  }
  var SORTS = Object.freeze([
    { id: "added", label: "Recently added" },
    { id: "title", label: "Title" }
  ]);
  function titleKey(t) {
    return String(t || "").replace(/^(the|a|an)\s+/i, "");
  }
  function sortRecords(records, how) {
    const list = records.slice();
    if (how === "title") {
      return list.sort((a, b) => titleKey(a.title).localeCompare(titleKey(b.title), "en", { sensitivity: "base" }));
    }
    const at = (r) => r.published ? Number(r.at || 0) : -1;
    return list.map((r, i) => ({ r, i })).sort((a, b) => at(b.r) - at(a.r) || a.i - b.i).map((x) => x.r);
  }
  function queryWords(q) {
    return fold(q).split(/\s+/).map((w) => w.replace(/^@+/, "")).filter(Boolean);
  }
  function peopleOf(record) {
    if (record.handles && record.handles.length) return record.handles.map((h) => ({ label: "@" + h, query: "@" + h }));
    return (record.authors || []).map((a) => ({ label: a, query: a }));
  }
  function fold(s) {
    return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }
  function foldedHas(text, w) {
    const t = fold(text);
    if (t.includes(w)) return true;
    if (w === "lambda") return t.includes("\u03BB");
    if (w === "\u03BB") return t.includes("lambda");
    return false;
  }
  function searchRecords(records, q) {
    const words = queryWords(q);
    if (!words.length) return records.map((record) => ({ record, hit: null }));
    const out = [];
    records.forEach((record, order) => {
      const people = (record.authors || []).concat(record.handles || []).join(" ");
      const fields = {
        title: record.title,
        tags: (record.tags || []).join(" "),
        people,
        source: record.source || "",
        summary: record.summary || ""
      };
      let score = 0;
      let insideOnly = true;
      let hit = null;
      for (const w of words) {
        let found = false;
        if (foldedHas(fields.title, w)) {
          score += 8;
          found = true;
        }
        if (foldedHas(fields.tags, w)) {
          score += 4;
          found = true;
        }
        if (foldedHas(fields.people, w) || foldedHas(fields.source, w)) {
          score += 3;
          found = true;
        }
        if (foldedHas(fields.summary, w)) {
          score += 2;
          found = true;
        }
        if (found) insideOnly = false;
        for (const f of record.files || []) {
          const item = (f.items || []).find(([name]) => foldedHas(name, w));
          if (item) {
            if (!hit || hit.name == null) hit = { path: f.path, name: item[0], line: item[1] };
            score += 1;
            found = true;
            break;
          }
          if (foldedHas(f.path, w)) {
            if (!hit) hit = { path: f.path, name: null, line: null };
            score += 1;
            found = true;
            break;
          }
        }
        if (!found) return;
      }
      out.push({ record, hit: insideOnly ? hit : null, score, order });
    });
    return out.sort((a, b) => b.score - a.score || a.order - b.order).map(({ record, hit }) => ({ record, hit }));
  }
  function markRuns(text, words) {
    const src = String(text || "");
    if (!words || !words.length || !src) return src ? [{ text: src, mark: false }] : [];
    const folded = fold(src);
    if (folded.length !== src.length) return [{ text: src, mark: false }];
    const on = new Array(src.length).fill(false);
    for (const w of words) {
      if (!w) continue;
      for (let at = folded.indexOf(w); at !== -1; at = folded.indexOf(w, at + 1)) {
        for (let i = at; i < at + w.length; i++) on[i] = true;
      }
    }
    const runs = [];
    for (let i = 0; i < src.length; ) {
      let j = i;
      while (j < src.length && on[j] === on[i]) j++;
      runs.push({ text: src.slice(i, j), mark: on[i] });
      i = j;
    }
    return runs;
  }

  // js/library/library-icons.mjs
  var ICONS = Object.freeze({
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    expand: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5"/>',
    sort: '<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
    "copy-plus": '<line x1="15" x2="15" y1="12" y2="18"/><line x1="12" x2="18" y1="15" y2="15"/><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    "badge-check": '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>',
    "badge-alert": '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
    file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    "chevron-right": '<path d="m9 18 6-6-6-6"/>'
  });
  function iconSvg(name, extra) {
    return '<svg class="lib-i' + (extra ? " " + extra : "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-icon="' + name + '">' + (ICONS[name] || "") + "</svg>";
  }

  // js/library/library-menu.mjs
  var g2 = globalThis;
  function menu() {
    return g2.Menu && typeof g2.Menu.open === "function" ? g2.Menu : null;
  }
  function marked(row) {
    if (!row) return () => {
    };
    row.classList.add("is-menu-open");
    return () => row.classList.remove("is-menu-open");
  }
  function openMenuFrom(button, items, row) {
    const M = menu();
    if (!M || !items || !items.length) return;
    const done = marked(row || button.closest(".lib-tree__row, .lib-prow, .lib-row, .lib-card"));
    M.open({ anchor: button, side: "bottom", align: "start", items, onClose: done });
  }
  function menuRowOf(target, root) {
    for (let n = target; n && n !== root && n.nodeType === 1; n = n.parentElement) {
      if (typeof n.libraryMenu === "function") return n;
    }
    return null;
  }
  function bindRowMenus(root) {
    if (!root || root.libraryMenusBound) return;
    root.libraryMenusBound = true;
    root.addEventListener("contextmenu", (e) => {
      const M = menu();
      if (!M) return;
      const row = menuRowOf(e.target, root);
      if (!row) return;
      const items = row.libraryMenu();
      if (!items || !items.length) return;
      e.preventDefault();
      let x = e.clientX;
      let y = e.clientY;
      if (!x && !y) {
        const r = row.getBoundingClientRect();
        x = r.left + 16;
        y = r.bottom;
      }
      const done = marked(row);
      M.openContext({ x, y, items, target: row, onClose: done });
    });
  }
  function copyWith(text, say) {
    const nav = g2.navigator;
    const p = nav && nav.clipboard ? nav.clipboard.writeText(text) : Promise.reject(new Error("clipboard"));
    return p.catch(() => {
      if (say) say("Couldn\u2019t copy. Your browser didn\u2019t allow it.", "warn");
    });
  }

  // js/library/catalogue-view.mjs
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function iconButton(cls, label, name) {
    const b = el("button", cls);
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.dataset.tooltip = label;
    b.innerHTML = iconSvg(name);
    return b;
  }
  function marked2(tag, cls, text, words) {
    const n = el(tag, cls);
    for (const r of markRuns(text, words)) n.appendChild(r.mark ? el("mark", null, r.text) : document.createTextNode(r.text));
    return n;
  }
  function openChoices(anchor, items, onPick) {
    const host = anchor.closest(".lib-cat__head, .lib-panel__sec") || anchor.parentNode;
    const old = host.querySelector(".lib-choices");
    if (old) {
      old.remove();
      anchor.setAttribute("aria-expanded", "false");
      return;
    }
    const list = el("div", "lib-choices");
    list.setAttribute("role", "menu");
    for (const it of items) {
      const b = el("button", "lib-choices__item" + (it.on ? " is-on" : ""));
      b.type = "button";
      b.setAttribute("role", "menuitemradio");
      b.setAttribute("aria-checked", it.on ? "true" : "false");
      b.appendChild(el("span", "lib-choices__label", it.label));
      if (it.count != null) b.appendChild(el("span", "lib-choices__count", String(it.count)));
      b.addEventListener("click", () => close(it));
      list.appendChild(b);
    }
    const box = anchor.getBoundingClientRect();
    const hostBox = host.getBoundingClientRect();
    list.style.setProperty("--lib-choices-right", Math.max(0, hostBox.right - box.right) + "px");
    host.appendChild(list);
    anchor.setAttribute("aria-expanded", "true");
    const first = list.querySelector(".is-on") || list.firstChild;
    if (first) first.focus();
    function onKey(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(null);
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const all = [...list.querySelectorAll(".lib-choices__item")];
        const i = all.indexOf(document.activeElement);
        const next = all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length];
        if (next) next.focus();
      }
    }
    function onAway(e) {
      if (!list.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) close(null);
    }
    function close(it) {
      list.remove();
      anchor.setAttribute("aria-expanded", "false");
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onAway, true);
      if (it) onPick(it);
      else anchor.focus();
    }
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onAway, true);
  }
  function drawCatalogue(root, opts) {
    const state = Object.assign({ query: "", tag: null, sort: "added" }, opts.state || {});
    let data = opts.data || { fundamentals: [], records: [] };
    root.classList.add("lib-cat");
    root.dataset.where = opts.where || "page";
    root.replaceChildren();
    bindRowMenus(root);
    if (opts.where !== "window") root.appendChild(el("h1", "lib-cat__title", "Library"));
    const search = el("label", "lib-search");
    search.innerHTML = iconSvg("search");
    const input = el("input", "lib-search__input");
    input.type = "search";
    input.setAttribute("aria-label", "Search the library");
    input.autocomplete = "off";
    input.spellcheck = false;
    input.value = state.query;
    search.appendChild(input);
    const clear = iconButton("lib-search__clear", "Clear", "x");
    search.appendChild(clear);
    if (opts.where !== "window") {
      const kbd = el("kbd", "lib-search__key", "/");
      kbd.setAttribute("aria-hidden", "true");
      search.appendChild(kbd);
    }
    root.appendChild(search);
    const body = el("div", "lib-cat__body");
    root.appendChild(body);
    function changed() {
      if (typeof opts.onState === "function") opts.onState(Object.assign({}, state));
    }
    function open2(record, e) {
      if (typeof opts.onOpen === "function") opts.onOpen(record, e);
    }
    function holder(cls, record) {
      const href = typeof opts.href === "function" ? opts.href(record) : null;
      const n = el(href ? "a" : "button", cls);
      if (href) n.href = href;
      else n.type = "button";
      n.dataset.record = record.id;
      if (typeof opts.menu === "function") n.libraryMenu = () => opts.menu(record);
      n.addEventListener("click", (e) => {
        if (href && (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) return;
        if (typeof opts.onOpen !== "function") return;
        e.preventDefault();
        open2(record, e);
      });
      return n;
    }
    function row(record, words, hit, fundamental) {
      const li = el("li");
      const a = holder("lib-row", record);
      const title = el("span", "lib-row__title");
      title.appendChild(marked2("span", "lib-row__name", record.title, words));
      if (fundamental) title.appendChild(el("span", "lib-row__kind", "Fundamental"));
      a.appendChild(title);
      const who = el("span", "lib-row__who" + (record.handles && record.handles.length ? " is-handle" : ""), whoShort(record) || record.source || "");
      a.appendChild(who);
      a.appendChild(marked2("span", "lib-row__sum", record.summary, words));
      a.appendChild(el("span", "lib-row__size", filesWords((record.files || []).length)));
      if (hit) {
        const h = el("span", "lib-row__hit");
        h.innerHTML = iconSvg("file");
        h.appendChild(document.createTextNode(hit.path + (hit.name ? " \xB7 " : "")));
        if (hit.name) h.appendChild(marked2("span", "lib-row__thm", hit.name, words));
        a.appendChild(h);
      }
      li.appendChild(a);
      return li;
    }
    function head(label, count) {
      const h = el("div", "lib-cat__head");
      const h2 = el("h2", "lib-cat__h", label);
      h.appendChild(h2);
      if (count != null) h.appendChild(el("span", "lib-cat__count", String(count)));
      return h;
    }
    function toolButton(label, name, cls) {
      const b = el("button", "lib-tool" + (cls ? " " + cls : ""));
      b.type = "button";
      b.setAttribute("aria-haspopup", "menu");
      b.setAttribute("aria-expanded", "false");
      b.innerHTML = iconSvg(name);
      b.appendChild(el("span", "lib-tool__label", label));
      return b;
    }
    function drawResults() {
      const words = queryWords(state.query);
      const found = searchRecords(data.records, state.query);
      const fund = new Set(data.fundamentals.map((r) => r.id));
      const h = head(found.length === 1 ? "1 result" : found.length + " results");
      body.appendChild(h);
      if (!found.length) {
        body.appendChild(el("p", "lib-cat__none", "Nothing in the library matches \u201C" + state.query.trim() + "\u201D."));
        return;
      }
      const ul = el("ul", "lib-rows");
      for (const { record, hit } of found) ul.appendChild(row(record, words, hit, fund.has(record.id)));
      body.appendChild(ul);
    }
    function drawShelf() {
      body.appendChild(head("Fundamentals", data.fundamentals.length));
      const ol = el("ol", "lib-fund");
      data.fundamentals.forEach((record, i) => {
        const li = el("li");
        const a = holder("lib-fund__item", record);
        a.appendChild(el("span", "lib-fund__n", String(i + 1).padStart(2, "0")));
        const t = el("span", "lib-fund__title", record.title);
        a.appendChild(t);
        a.appendChild(el("span", "lib-fund__sum", record.summary));
        li.appendChild(a);
        ol.appendChild(li);
      });
      body.appendChild(ol);
    }
    function drawEverything() {
      const narrowed = withTag(data.records, state.tag);
      const sorted = sortRecords(narrowed, state.sort);
      const h = head("Everything", narrowed.length);
      const tools = el("div", "lib-cat__tools");
      const tagBtn = toolButton(state.tag || "Tags", "tag", state.tag ? "is-on" : "");
      tagBtn.dataset.tool = "tags";
      tagBtn.addEventListener("click", () => {
        const tags = tagCounts(data.records);
        openChoices(tagBtn, [{ label: "All", value: null, on: !state.tag }].concat(tags.map((t) => ({ label: t.tag, value: t.tag, count: t.count, on: t.tag === state.tag }))), (it) => {
          state.tag = it.value;
          changed();
          draw();
          const again = body.querySelector('[data-tool="tags"]');
          if (again) again.focus();
        });
      });
      const sortBtn = toolButton((SORTS.find((s) => s.id === state.sort) || SORTS[0]).label, "sort");
      sortBtn.dataset.tool = "sort";
      sortBtn.addEventListener("click", () => {
        openChoices(sortBtn, SORTS.map((s) => ({ label: s.label, value: s.id, on: s.id === state.sort })), (it) => {
          state.sort = it.value;
          changed();
          draw();
          const again = body.querySelector('[data-tool="sort"]');
          if (again) again.focus();
        });
      });
      tools.appendChild(tagBtn);
      tools.appendChild(sortBtn);
      h.appendChild(tools);
      body.appendChild(h);
      const ul = el("ul", "lib-rows");
      for (const r of sorted) ul.appendChild(row(r, [], null, false));
      body.appendChild(ul);
    }
    function draw() {
      body.replaceChildren();
      search.classList.toggle("has-text", !!state.query);
      if (state.query.trim()) drawResults();
      else {
        drawShelf();
        drawEverything();
      }
    }
    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.query = input.value;
        changed();
        draw();
      }, 80);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && input.value) {
        e.preventDefault();
        e.stopPropagation();
        input.value = "";
        state.query = "";
        changed();
        draw();
      } else if (e.key === "ArrowDown") {
        const first = body.querySelector(".lib-row, .lib-fund__item");
        if (first) {
          e.preventDefault();
          first.focus();
        }
      } else if (e.key === "Enter") {
        const first = body.querySelector(".lib-row");
        if (first && state.query.trim()) {
          e.preventDefault();
          first.click();
        }
      }
    });
    clear.addEventListener("click", () => {
      input.value = "";
      state.query = "";
      changed();
      draw();
      input.focus();
    });
    body.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const all = [...body.querySelectorAll(".lib-fund__item, .lib-row")];
      const i = all.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      if (e.key === "ArrowUp" && i === 0) input.focus();
      else {
        const next = all[i + (e.key === "ArrowDown" ? 1 : -1)];
        if (next) next.focus();
      }
    });
    draw();
    return {
      input,
      focusSearch() {
        input.focus();
        try {
          input.select();
        } catch (_) {
        }
      },
      setData(next) {
        data = next;
        draw();
      },
      state: () => Object.assign({}, state)
    };
  }

  // js/library/panel-view.mjs
  function el2(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function marked3(cls, text, words) {
    const n = el2("span", cls);
    for (const r of markRuns(text, words)) n.appendChild(r.mark ? el2("mark", null, r.text) : document.createTextNode(r.text));
    return n;
  }
  function smallButton(cls, label, name) {
    const b = el2("button", cls);
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.dataset.tooltip = label;
    b.innerHTML = iconSvg(name);
    return b;
  }
  function drawPanel(root, opts) {
    const data = opts.data || { fundamentals: [], records: [] };
    const words = queryWords(opts.query || "");
    root.classList.add("lib-panel");
    root.replaceChildren();
    bindRowMenus(root);
    function row(record, hit, fundamental) {
      const li = el2("li", "lib-prow");
      li.dataset.record = record.id;
      const head = el2("div", "lib-prow__head");
      if (typeof opts.rowMenu === "function") head.libraryMenu = () => opts.rowMenu(record);
      const main = el2("button", "lib-prow__main");
      main.type = "button";
      const title = el2("span", "lib-prow__title");
      title.appendChild(marked3("lib-prow__name", record.title, words));
      if (fundamental) title.appendChild(el2("span", "lib-prow__kind", "Fundamental"));
      main.appendChild(title);
      main.appendChild(marked3("lib-prow__sum", record.summary, words));
      if (hit) {
        const h = el2("span", "lib-prow__hit");
        h.innerHTML = iconSvg("file");
        h.appendChild(document.createTextNode(hit.path.slice(hit.path.lastIndexOf("/") + 1) + (hit.name ? " \xB7 " : "")));
        if (hit.name) h.appendChild(marked3("", hit.name, words));
        main.appendChild(h);
      }
      main.addEventListener("click", () => opts.onOpen(record));
      head.appendChild(main);
      li.appendChild(head);
      return li;
    }
    function section(label, tool) {
      const h = el2("div", "lib-panel__sec");
      h.appendChild(el2("span", "library-section-label lib-panel__label", label));
      if (tool) h.appendChild(tool);
      root.appendChild(h);
    }
    function list(items) {
      const ul = el2("ul", "lib-panel__list");
      for (const it of items) ul.appendChild(it);
      root.appendChild(ul);
    }
    if (words.length) {
      const fund = new Set(data.fundamentals.map((r) => r.id));
      const found = searchRecords(data.records, opts.query);
      section(found.length === 1 ? "1 result" : found.length + " results");
      if (!found.length) root.appendChild(el2("p", "lib-panel__none", "Nothing in the library matches."));
      else list(found.map(({ record, hit }) => row(record, hit, fund.has(record.id))));
      return;
    }
    section("Fundamentals");
    list(data.fundamentals.map((r) => row(r, null, false)));
    const narrowed = withTag(data.records, opts.tag);
    const tagBtn = smallButton("lib-panel__tool" + (opts.tag ? " is-on" : ""), opts.tag ? "Tag: " + opts.tag : "Tags", "tag");
    tagBtn.setAttribute("aria-haspopup", "menu");
    tagBtn.setAttribute("aria-expanded", "false");
    tagBtn.addEventListener("click", () => {
      const tags = tagCounts(data.records);
      openChoices(tagBtn, [{ label: "All", value: null, on: !opts.tag }].concat(tags.map((t) => ({ label: t.tag, value: t.tag, count: t.count, on: t.tag === opts.tag }))), (it) => {
        opts.onTag(it.value);
      });
    });
    section(opts.tag ? opts.tag : "Everything", tagBtn);
    list(narrowed.map((r) => row(r, null, false)));
  }

  // js/ui/dialog.mjs
  var DIALOG_ROOT_CLASS = "jar-dialog";
  var dialogs = /* @__PURE__ */ new WeakMap();
  var SURFACE_SEARCH_SELECTOR = 'input[type="search"]:not([disabled]), [data-surface-find]';
  var PALETTE_PREFIXES = "/@>%#!?:";
  function isRecordingChordTarget(e) {
    const t = e && e.target || (typeof document !== "undefined" ? document.activeElement : null);
    return !!(t && t.classList && t.classList.contains("jar-kb__chord") && t.classList.contains("is-recording"));
  }
  function isFindEvent(e) {
    const KB = globalThis.Keybindings;
    if (KB && typeof KB.matchesId === "function") return KB.matchesId(e, "edit.find");
    if (!e || e.altKey || e.shiftKey) return false;
    if (!(e.ctrlKey || e.metaKey)) return false;
    return String(e.key).toLowerCase() === "f";
  }
  function findSurfaceSearchInput(root) {
    if (!root || typeof root.querySelector !== "function") return null;
    const el6 = root.querySelector(SURFACE_SEARCH_SELECTOR);
    if (!el6 || el6.disabled) return null;
    return el6;
  }
  function capturingSearchInput() {
    if (typeof document === "undefined") return null;
    const open2 = document.querySelectorAll("dialog." + DIALOG_ROOT_CLASS + "[open]:not(.is-leaving)");
    for (let i = open2.length - 1; i >= 0; i--) {
      const input = findSurfaceSearchInput(open2[i]);
      if (input) return input;
    }
    const palette = document.querySelector(".jar-palette.is-open");
    return palette ? findSurfaceSearchInput(palette) : null;
  }
  function focusSurfaceSearch(input) {
    if (!input || typeof input.focus !== "function") return false;
    input.focus();
    const v = String(input.value || "");
    if (input.classList && input.classList.contains("jar-palette-input")) {
      const start = v.length && PALETTE_PREFIXES.includes(v[0]) ? 1 : 0;
      try {
        input.setSelectionRange(start, v.length);
      } catch (_) {
      }
      return true;
    }
    try {
      input.select();
    } catch (_) {
    }
    return true;
  }
  function onCapturingFind(e) {
    if (!e || e.isComposing || e.defaultPrevented) return;
    if (isRecordingChordTarget(e)) return;
    if (!isFindEvent(e)) return;
    const input = capturingSearchInput();
    if (!input) return;
    e.preventDefault();
    e.stopPropagation();
    focusSurfaceSearch(input);
  }
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", onCapturingFind, true);
  }
  function parseMs(cssValue, fallback) {
    const n = parseFloat(String(cssValue || "").trim());
    return Number.isFinite(n) ? n : fallback;
  }
  function closeDurationMs() {
    return parseMs(getComputedStyle(document.documentElement).getPropertyValue("--dialog-ms-out"), 132);
  }
  function dialogInfo(dialogEl) {
    return dialogs.get(dialogEl);
  }
  function registerDialog(dialogEl, removeOnClose) {
    if (!dialogEl || dialogs.has(dialogEl)) return dialogEl || null;
    const info = {
      removeOnClose: !!removeOnClose,
      isClosing: false,
      timer: null
    };
    dialogEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target !== dialogEl) return;
      function cleanup() {
        document.removeEventListener("pointerup", onPointerUp);
        document.removeEventListener("pointercancel", cleanup);
      }
      function onPointerUp(upE) {
        if (upE.target === dialogEl) requestDialogClose(dialogEl);
        cleanup();
      }
      document.addEventListener("pointerup", onPointerUp);
      document.addEventListener("pointercancel", cleanup);
    });
    dialogEl.addEventListener("cancel", (e) => {
      e.preventDefault();
      requestDialogClose(dialogEl);
    });
    dialogEl.addEventListener("close", () => {
      info.isClosing = false;
      if (info.timer) {
        clearTimeout(info.timer);
        info.timer = null;
      }
      dialogEl.classList.remove("is-leaving");
      if (info.removeOnClose) {
        dialogs.delete(dialogEl);
        dialogEl.remove();
      }
    });
    dialogs.set(dialogEl, info);
    return dialogEl;
  }
  function openDialog(dialogEl) {
    if (!dialogEl) return null;
    registerDialog(dialogEl);
    const info = dialogInfo(dialogEl);
    if (!info) return dialogEl;
    info.isClosing = false;
    dialogEl.classList.remove("is-leaving");
    if (info.timer) {
      clearTimeout(info.timer);
      info.timer = null;
    }
    if (!dialogEl.open) dialogEl.showModal();
    return dialogEl;
  }
  function requestDialogClose(dialogEl) {
    if (!dialogEl) return;
    const info = dialogInfo(dialogEl);
    if (!info || !dialogEl.open || info.isClosing) return;
    info.isClosing = true;
    dialogEl.classList.add("is-leaving");
    if (info.timer) {
      clearTimeout(info.timer);
      info.timer = null;
    }
    const ms = closeDurationMs();
    info.timer = setTimeout(() => {
      info.timer = null;
      if (dialogEl.open) dialogEl.close();
    }, ms);
  }
  function applyDialogBodyContent(body, opts) {
    const c = opts.content;
    const isNode = c != null && typeof c === "object" && typeof c.nodeType === "number";
    if (isNode) {
      body.appendChild(c);
    } else if (opts.htmlContent != null) {
      body.innerHTML = String(opts.htmlContent);
    } else if (c != null) {
      body.textContent = String(c);
    }
  }
  function createDialog(opts) {
    opts = opts || {};
    const className = opts.className || "";
    const cardClass = opts.cardClass || "";
    const title = opts.title;
    const closeButton = opts.closeButton !== false;
    const closeLabel = opts.closeLabel || "Close dialog";
    const removeOnClose = opts.removeOnClose !== false;
    const dialogEl = document.createElement("dialog");
    dialogEl.className = [DIALOG_ROOT_CLASS, className].filter(Boolean).join(" ");
    const card = document.createElement("div");
    card.className = ["jar-dialog__card", cardClass].filter(Boolean).join(" ");
    if (closeButton) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "jar-dialog__close icon-btn";
      btn.setAttribute("aria-label", closeLabel);
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        requestDialogClose(dialogEl);
      });
      card.appendChild(btn);
    }
    const headerExtra = opts.headerExtra instanceof Node ? opts.headerExtra : null;
    if (title || headerExtra) {
      let titleEl = null;
      if (title) {
        titleEl = document.createElement("div");
        titleEl.className = "jar-dialog__title";
        titleEl.id = "jar-dialog-title-" + Math.random().toString(36).slice(2);
        titleEl.textContent = title;
        dialogEl.setAttribute("aria-labelledby", titleEl.id);
      }
      if (headerExtra) {
        const header = document.createElement("div");
        header.className = "jar-dialog__header";
        if (titleEl) header.appendChild(titleEl);
        header.appendChild(headerExtra);
        card.appendChild(header);
      } else {
        card.appendChild(titleEl);
      }
    } else if (opts.ariaLabel) {
      dialogEl.setAttribute("aria-label", opts.ariaLabel);
    }
    const body = document.createElement("div");
    body.className = "jar-dialog__body";
    applyDialogBodyContent(body, opts);
    card.appendChild(body);
    dialogEl.appendChild(card);
    document.body.appendChild(dialogEl);
    registerDialog(dialogEl, removeOnClose);
    return dialogEl;
  }
  function closeAllDialogs() {
    document.querySelectorAll(`dialog.${DIALOG_ROOT_CLASS}[open]`).forEach((dlg) => {
      requestDialogClose(dlg);
    });
  }
  function setDialogFooterError(root, message) {
    if (!root) return;
    const foot = root.querySelector("[data-dialog-foot]") || (root.matches && root.matches("[data-dialog-foot]") ? root : null);
    if (!foot) return;
    const preview = foot.querySelector("[data-dialog-foot-preview]");
    const warn = foot.querySelector("[data-dialog-foot-warning]");
    if (!preview || !warn) return;
    if (message) {
      warn.textContent = message;
      warn.hidden = false;
      preview.hidden = true;
    } else {
      warn.textContent = "";
      warn.hidden = true;
      preview.hidden = false;
    }
  }
  var Dialog = {
    registerDialog,
    openDialog,
    requestDialogClose,
    createDialog,
    closeAllDialogs,
    setDialogFooterError,
    findSurfaceSearchInput,
    focusSurfaceSearch
  };
  var g3 = typeof window !== "undefined" ? window : globalThis;
  g3.Dialog = Dialog;
  g3.BelJarDialog = g3.Dialog;

  // js/frame/routes.mjs
  var g4 = typeof window !== "undefined" ? window : globalThis;
  var PROJECT_ID = /^p_[0-9a-hjkmnp-tv-z]{26}$/;
  var EDIT_SHORT = /(?:^|\/)edit\/?$/;
  var EDIT_ANY = /(?:^|\/)edit(?:\.html)?\/?$/;
  var PRIVACY_ANY = /(?:^|\/)privacy(?:\.html)?\/?$/;
  var SHARE_PATH = /(?:^|\/)s\/([^/]*)\/?$/;
  var SHARE_PAGE = /(?:^|\/)share(?:\.html)?\/?$/;
  var LIBRARY_PATH = /(?:^|\/)library(?:\/([^/.]*))?\/?$/;
  var RECORD_ID = /^(?:[a-z0-9][a-z0-9-]{0,47}|[A-Za-z0-9_-]{22})$/;
  var SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
  function short() {
    if (g4.BELJAR_DEPLOYED) return true;
    const path = g4.location && typeof g4.location.pathname === "string" ? g4.location.pathname : "";
    return EDIT_SHORT.test(path) || SHARE_PATH.test(path) || LIBRARY_PATH.test(path);
  }
  function query(pairs) {
    const parts = [];
    for (const [k, v] of pairs) if (v) parts.push(k + "=" + encodeURIComponent(v));
    return parts.length ? "?" + parts.join("&") : "";
  }
  function startsOnLast() {
    const S = g4.Settings;
    try {
      return !!S && typeof S.get === "function" && S.get("startPage") === "last";
    } catch (_) {
      return false;
    }
  }
  function homeUrl(opts) {
    const base = short() ? "/" : "index.html";
    if (opts && opts.open) return base + query([["open", opts.open]]);
    if (opts && opts.copy) return base + query([["copy", opts.copy]]);
    if (opts && opts.join) return base + query([["join", opts.join]]);
    return base + (startsOnLast() ? "?home" : "");
  }
  function editUrl(pid) {
    return (short() ? "/edit" : "edit.html") + query([["p", pid]]);
  }
  function privacyUrl() {
    return short() ? "/privacy" : "privacy.html";
  }
  function shareUrl(id, absolute) {
    const rel = short() ? "/s/" + encodeURIComponent(id) : "share.html" + query([["s", id]]);
    if (!absolute) return rel;
    try {
      return new URL(rel, g4.location && g4.location.href ? g4.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function libraryUrl(id, absolute) {
    const rel = short() ? "/library" + (id ? "/" + encodeURIComponent(id) : "") : "index.html?library" + (id ? "=" + encodeURIComponent(id) : "");
    if (!absolute) return rel;
    try {
      return new URL(rel, g4.location && g4.location.href ? g4.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function joinUrl(id, absolute) {
    const rel = short() ? "/j/" + encodeURIComponent(id) : "index.html" + query([["join", id]]);
    if (!absolute) return rel;
    try {
      return new URL(rel, g4.location && g4.location.href ? g4.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function signInUrl(loc) {
    const l = loc || g4.location;
    const back = l ? String(l.pathname || "/") + String(l.search || "") : "/";
    return "/api/auth/github/start" + query([["return", back]]);
  }
  function pageOf(loc) {
    const p = String(loc && loc.pathname || "");
    if (EDIT_ANY.test(p)) return "edit";
    if (SHARE_PATH.test(p) || SHARE_PAGE.test(p)) return "share";
    if (LIBRARY_PATH.test(p)) return "library";
    if (!EDIT_ANY.test(p) && !PRIVACY_ANY.test(p) && hasParam(loc, "library")) return "library";
    return PRIVACY_ANY.test(p) ? "privacy" : "home";
  }
  function projectParam(loc, name) {
    const pairs = String(loc && loc.search || "").replace(/^\?/, "").split("&");
    for (const pair of pairs) {
      const eq = pair.indexOf("=");
      if (eq === -1 || pair.slice(0, eq) !== name) continue;
      let v = pair.slice(eq + 1);
      try {
        v = decodeURIComponent(v);
      } catch (_) {
        return null;
      }
      return PROJECT_ID.test(v) ? v : null;
    }
    return null;
  }
  function projectOf(loc) {
    return pageOf(loc) === "edit" ? projectParam(loc, "p") : null;
  }
  function hasParam(loc, name) {
    return String(loc && loc.search || "").replace(/^\?/, "").split("&").some((pair) => pair === name || pair.startsWith(name + "="));
  }
  function param(loc, name) {
    for (const pair of String(loc && loc.search || "").replace(/^\?/, "").split("&")) {
      const eq = pair.indexOf("=");
      if (eq === -1 || pair.slice(0, eq) !== name) continue;
      try {
        return decodeURIComponent(pair.slice(eq + 1));
      } catch (_) {
        return null;
      }
    }
    return null;
  }
  function shareOf(loc) {
    if (pageOf(loc) !== "share") return null;
    const m = SHARE_PATH.exec(String(loc.pathname || ""));
    let id = m ? m[1] : param(loc, "s");
    if (m) {
      try {
        id = decodeURIComponent(id);
      } catch (_) {
        return null;
      }
    }
    return id && SHARE_ID.test(id) ? id : null;
  }
  function recordOf(loc) {
    if (pageOf(loc) !== "library") return null;
    const m = LIBRARY_PATH.exec(String(loc.pathname || ""));
    let id = m && m[1] ? m[1] : param(loc, "library");
    if (m && m[1]) {
      try {
        id = decodeURIComponent(id);
      } catch (_) {
        return null;
      }
    }
    return id && RECORD_ID.test(id) ? id : null;
  }
  function copyOf(loc) {
    if (pageOf(loc) !== "home") return null;
    const id = param(loc, "copy");
    return id && SHARE_ID.test(id) ? id : null;
  }
  function joinOf(loc) {
    if (pageOf(loc) !== "home") return null;
    const id = param(loc, "join");
    return id && SHARE_ID.test(id) ? id : null;
  }
  function pendingOf(loc) {
    return pageOf(loc) === "home" ? projectParam(loc, "open") : null;
  }
  var ISSUES_URL = "https://github.com/dpbarry/bel-jar/issues";
  var CONTACT_EMAIL = "dean.barry@mail.mcgill.ca";
  var CONTACT_URL = "mailto:" + CONTACT_EMAIL;
  function reportIssue() {
    if (typeof g4.open === "function") g4.open(ISSUES_URL, "_blank", "noopener");
  }
  function go(url, opts) {
    if (!g4.location) return;
    if (opts && opts.replace) g4.location.replace(url);
    else g4.location.assign(url);
  }
  function settle(url) {
    const h = g4.history;
    const l = g4.location;
    if (!h || !l || typeof h.replaceState !== "function") return false;
    const u = String(url);
    h.replaceState(h.state, "", u.includes("#") ? u : u + String(l.hash || ""));
    return true;
  }
  function show(url) {
    const h = g4.history;
    if (!h || typeof h.pushState !== "function") return false;
    h.pushState(null, "", url);
    return true;
  }
  function nameProject(pid) {
    const l = g4.location;
    if (!l || pageOf(l) !== "edit" || projectOf(l) === pid) return false;
    return settle(editUrl(pid));
  }
  var Routes = {
    PROJECT_ID,
    SHARE_ID,
    RECORD_ID,
    ISSUES_URL,
    CONTACT_URL,
    homeUrl,
    editUrl,
    privacyUrl,
    shareUrl,
    joinUrl,
    libraryUrl,
    signInUrl,
    pageOf,
    projectOf,
    pendingOf,
    shareOf,
    copyOf,
    joinOf,
    recordOf,
    go,
    show,
    settle,
    nameProject,
    reportIssue
  };
  g4.Routes = Routes;

  // js/library/file-tree.mjs
  function el3(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function treeOf(files) {
    const root = { name: "", path: "", dirs: [], files: [] };
    const byPath = /* @__PURE__ */ new Map([["", root]]);
    function folder(path) {
      if (byPath.has(path)) return byPath.get(path);
      const slash = path.lastIndexOf("/");
      const parent = folder(slash === -1 ? "" : path.slice(0, slash));
      const made = { name: path.slice(slash + 1), path, dirs: [], files: [] };
      parent.dirs.push(made);
      byPath.set(path, made);
      return made;
    }
    for (const f of files || []) {
      const slash = f.path.lastIndexOf("/");
      folder(slash === -1 ? "" : f.path.slice(0, slash)).files.push(f);
    }
    (function sort(d) {
      d.dirs.sort((a, b) => a.name.localeCompare(b.name));
      d.dirs.forEach(sort);
    })(root);
    return root;
  }
  function pathsUnder(dir) {
    const out = dir.files.map((f) => f.path);
    for (const d of dir.dirs) out.push(...pathsUnder(d));
    return out;
  }
  function drawFileTree(ul, record, opts = {}) {
    const closed = opts.closed || /* @__PURE__ */ new Set();
    const tree = treeOf(record.files || []);
    ul.classList.add("lib-tree");
    ul.setAttribute("role", "tree");
    function row(node, depth, label, iconName, li) {
      const r = el3("div", "lib-tree__row");
      r.style.setProperty("--depth", String(depth));
      const b = el3("button", "lib-tree__item");
      b.type = "button";
      b.setAttribute("role", "treeitem");
      b.dataset.kind = node.kind;
      b.dataset.path = node.path;
      const icon = el3("span", "lib-tree__icon");
      icon.innerHTML = iconSvg(iconName);
      b.appendChild(icon);
      b.appendChild(el3("span", "lib-tree__name", label));
      r.appendChild(b);
      if (typeof opts.add === "function") {
        const add = el3("button", "lib-tree__add");
        add.type = "button";
        const words = opts.addLabel || "Add to this project";
        add.setAttribute("aria-label", words);
        add.dataset.tooltip = words;
        add.setAttribute("aria-haspopup", "menu");
        add.innerHTML = iconSvg("plus");
        add.addEventListener("click", (e) => {
          e.stopPropagation();
          opts.add(node, add);
        });
        r.appendChild(add);
      }
      if (typeof opts.menu === "function") r.libraryMenu = () => opts.menu(node);
      li.appendChild(r);
      return b;
    }
    function drawDir(dir, depth, into) {
      for (const d of dir.dirs) {
        const li = el3("li", "lib-tree__node");
        const node = { kind: "folder", path: d.path, paths: pathsUnder(d) };
        const shut = closed.has(d.path);
        const b = row(node, depth, d.name, "chevron-right", li);
        b.setAttribute("aria-expanded", shut ? "false" : "true");
        const kids = el3("ul", "lib-tree__kids");
        kids.setAttribute("role", "group");
        kids.hidden = shut;
        b.addEventListener("click", () => {
          const open2 = kids.hidden;
          kids.hidden = !open2;
          b.setAttribute("aria-expanded", open2 ? "true" : "false");
          if (open2) closed.delete(d.path);
          else closed.add(d.path);
        });
        drawDir(d, depth + 1, kids);
        li.appendChild(kids);
        into.appendChild(li);
      }
      for (const f of dir.files) {
        const li = el3("li", "lib-tree__node");
        const node = { kind: "file", path: f.path, paths: [f.path] };
        const b = row(node, depth, f.path.slice(f.path.lastIndexOf("/") + 1), "file", li);
        b.setAttribute("aria-current", f.path === opts.current ? "true" : "false");
        b.addEventListener("click", () => {
          if (typeof opts.onFile === "function") opts.onFile(f.path);
        });
        into.appendChild(li);
      }
    }
    ul.replaceChildren();
    drawDir(tree, 0, ul);
    return {
      setCurrent(path) {
        for (const b of ul.querySelectorAll('.lib-tree__item[data-kind="file"]')) {
          b.setAttribute("aria-current", b.dataset.path === path ? "true" : "false");
        }
        let li = ul.querySelector('.lib-tree__item[aria-current="true"]');
        li = li && li.closest(".lib-tree__kids");
        while (li && ul.contains(li)) {
          if (li.hidden) {
            li.hidden = false;
            const head = li.parentElement.querySelector(":scope > .lib-tree__row > .lib-tree__item");
            if (head) {
              head.setAttribute("aria-expanded", "true");
              closed.delete(head.dataset.path);
            }
          }
          li = li.parentElement && li.parentElement.closest(".lib-tree__kids");
        }
      }
    };
  }

  // js/verify/checks.mjs
  function reasonKind(r) {
    if (!r || !r.theorem) return null;
    if (/has no totality declaration/.test(r.words)) return "total";
    if (/is trusted \(\/ trust \/\)/.test(r.words)) return "trust";
    const h = /has (\d+) holes? open/.exec(r.words);
    if (h) return "holes:" + h[1];
    return null;
  }
  function checksOf(functions, reasons) {
    const byFn = /* @__PURE__ */ new Map();
    const notes = [];
    for (const r of reasons || []) {
      const kind = reasonKind(r);
      if (!kind) {
        notes.push(noteOf(r));
        continue;
      }
      const key = r.file + "\0" + r.line + "\0" + r.theorem;
      if (!byFn.has(key)) byFn.set(key, [r.file, r.line, r.theorem, kind]);
      else if (kind.startsWith("holes:")) byFn.get(key)[3] = kind;
    }
    return { functions, unchecked: [...byFn.values()], notes };
  }
  function noteOf(r) {
    const words = String(r.words || "");
    if (/^With coverage checked everywhere/.test(words)) {
      const at = /File "([^"]+)", line (\d+)/.exec(words);
      return at ? [at[1], Number(at[2]), "Not every case is covered"] : [r.file || null, null, "Not every case is covered"];
    }
    return [r.file || null, Number.isInteger(r.line) ? r.line : null, words];
  }
  function whyWords(why) {
    if (why === "total") return "No totality declaration";
    if (why === "trust") return "Trusted";
    const n = Number(String(why).split(":")[1]) || 0;
    return n === 1 ? "1 hole open" : n + " holes open";
  }
  function checksSentence(c, level) {
    const n = c.functions;
    const done = Math.max(0, n - c.unchecked.length);
    const fns = n === 1 ? "function" : "functions";
    if (!n) return level === "checked" ? "Beluga checked every type. There are no functions whose termination it could check." : "There are no functions whose termination Beluga could check.";
    if (level === "checked") return n === 1 ? "Beluga checked termination and coverage for its one function." : `Beluga checked termination and coverage for all ${n} ${fns}.`;
    if (!c.unchecked.length) return n === 1 ? "Beluga checked termination for its one function." : `Beluga checked termination for all ${n} ${fns}.`;
    return `Beluga checked termination for ${done} of ${n} ${fns}.`;
  }
  function notesSentence(c) {
    const cover = c.notes.filter((n) => n[2] === "Not every case is covered").length;
    const other = c.notes.length - cover;
    const out = [];
    if (cover) out.push(cover === 1 ? "With coverage checked, one place has cases not covered." : `With coverage checked, ${cover} places have cases not covered.`);
    if (other) out.push(other === 1 ? "One more thing was not checked." : `${other} more things were not checked.`);
    return out.join(" ");
  }

  // js/library/record-view.mjs
  function el4(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function verdictWords(verdict) {
    if (!verdict) return "";
    if (verdict.level === "checked") return "Beluga checked types, coverage and termination for every theorem.";
    if (verdict.level === "types") return "Beluga accepts it, and some of what it proves was not checked for coverage or termination.";
    return "";
  }
  function drawRecord(root, record, opts) {
    root.classList.add("lib-rec");
    root.dataset.where = opts.where || "page";
    root.dataset.record = record.id;
    root.replaceChildren();
    bindRowMenus(root);
    if (opts.back) {
      const back = el4(opts.back.href ? "a" : "button", "lib-back");
      if (opts.back.href) back.href = opts.back.href;
      else back.type = "button";
      back.innerHTML = iconSvg("back");
      back.appendChild(document.createTextNode(opts.back.label || "Library"));
      back.addEventListener("click", (e) => {
        if (typeof opts.back.run !== "function") return;
        if (opts.back.href && (e.metaKey || e.ctrlKey || e.shiftKey)) return;
        e.preventDefault();
        opts.back.run();
      });
      root.appendChild(back);
    }
    const top = el4("div", "lib-rec__top");
    const heading = el4("div", "lib-rec__heading");
    heading.appendChild(el4("h1", "lib-rec__title", record.title));
    const people = peopleOf(record);
    if (people.length || record.source) {
      const p = el4("p", "lib-rec__by");
      const byHandle = !!(record.handles && record.handles.length);
      people.forEach((who, i) => {
        if (i) p.appendChild(document.createTextNode(i === people.length - 1 ? " and " : ", "));
        const n = el4(typeof opts.onPerson === "function" ? "button" : "span", "lib-rec__who" + (byHandle ? " is-handle" : ""), who.label);
        if (n.tagName === "BUTTON") {
          n.type = "button";
          n.dataset.tooltip = "More by " + who.label;
          n.addEventListener("click", () => opts.onPerson(who.query));
        }
        p.appendChild(n);
      });
      if (people.length && record.source) p.appendChild(el4("span", "lib-rec__dot", " \xB7 "));
      if (record.source) p.appendChild(document.createTextNode(record.source));
      heading.appendChild(p);
    }
    top.appendChild(heading);
    const acts = el4("div", "lib-rec__acts");
    if (opts.linkUrl) {
      const link = el4("button", "lib-iconbtn");
      link.type = "button";
      link.setAttribute("aria-label", "Copy link");
      link.dataset.tooltip = "Copy link";
      link.dataset.action = "link";
      link.innerHTML = iconSvg("link");
      link.addEventListener("click", () => {
        Promise.resolve(opts.copyText ? opts.copyText(opts.linkUrl) : navigator.clipboard.writeText(opts.linkUrl)).then(() => {
          link.innerHTML = iconSvg("check");
          link.classList.add("is-done");
          setTimeout(() => {
            link.innerHTML = iconSvg("link");
            link.classList.remove("is-done");
          }, 1400);
        }, () => {
        });
      });
      acts.appendChild(link);
    }
    for (const a of opts.actions || []) {
      const b = el4("button", "lib-btn" + (a.primary ? " lib-btn--primary" : ""));
      b.type = "button";
      b.dataset.action = a.id;
      b.innerHTML = iconSvg(a.icon);
      b.appendChild(el4("span", null, a.label));
      b.addEventListener("click", () => a.run(b));
      acts.appendChild(b);
    }
    top.appendChild(acts);
    root.appendChild(top);
    const facts = el4("div", "lib-rec__facts");
    if (record.verdict) {
      const pill = el4("span", "lib-verdict");
      pill.dataset.level = record.verdict.level;
      pill.dataset.tooltip = verdictWords(record.verdict);
      pill.innerHTML = iconSvg(record.verdict.level === "checked" ? "badge-check" : "badge-alert");
      pill.appendChild(document.createTextNode(record.verdict.label));
      facts.appendChild(pill);
    }
    for (const t of record.tags || []) {
      const chip = el4(typeof opts.onTag === "function" ? "button" : "span", "lib-chip", t);
      if (chip.tagName === "BUTTON") {
        chip.type = "button";
        chip.dataset.tooltip = "Everything tagged " + t;
        chip.addEventListener("click", () => opts.onTag(t));
      }
      facts.appendChild(chip);
    }
    if (facts.childNodes.length) root.appendChild(facts);
    if (record.summary) root.appendChild(el4("p", "lib-rec__sum", record.summary));
    const checksBox = el4("section", "lib-checks");
    checksBox.setAttribute("aria-label", "What Beluga checked");
    checksBox.hidden = true;
    root.appendChild(checksBox);
    const main = el4("div", "lib-rec__body");
    const nav = el4("nav", "lib-toc");
    nav.setAttribute("aria-label", "Files");
    const tocHead = el4("div", "lib-toc__head");
    tocHead.appendChild(el4("b", null, filesWords((record.files || []).length)));
    tocHead.appendChild(el4("span", null, linesWords(record.lines || 0)));
    nav.appendChild(tocHead);
    const toc = el4("ul", "lib-toc__list");
    nav.appendChild(toc);
    main.appendChild(nav);
    const pane = el4("section", "lib-code");
    const bar = el4("div", "lib-code__bar");
    const barName = el4("span", "lib-code__name");
    bar.appendChild(barName);
    const copyBtn = el4("button", "lib-code__copy");
    copyBtn.type = "button";
    copyBtn.setAttribute("aria-label", "Copy this file");
    copyBtn.dataset.tooltip = "Copy this file";
    copyBtn.innerHTML = iconSvg("copy");
    bar.appendChild(copyBtn);
    pane.appendChild(bar);
    const box = el4("div", "lib-code__box");
    box.tabIndex = 0;
    pane.appendChild(box);
    main.appendChild(pane);
    root.appendChild(main);
    let current = null;
    let currentText = "";
    let token = 0;
    const tree = drawFileTree(toc, record, {
      current: null,
      onFile: (path) => choose(path),
      add: typeof opts.partAdd === "function" ? opts.partAdd : null,
      menu: typeof opts.partMenu === "function" ? opts.partMenu : null
    });
    function goToLine(n) {
      const line = n && box.querySelector('[data-line="' + n + '"]');
      for (const was of box.querySelectorAll(".is-target")) was.classList.remove("is-target");
      if (typeof pane.scrollIntoView === "function") pane.scrollIntoView({ block: "nearest" });
      if (!line) return;
      line.classList.add("is-target");
      const at = line.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
      box.scrollTo({ top: Math.max(0, at - box.clientHeight / 3) });
    }
    function drawChecks(c) {
      if (!c || !record.verdict) return;
      checksBox.replaceChildren();
      const line = el4("p", "lib-checks__line");
      line.appendChild(el4("span", null, checksSentence(c, record.verdict.level)));
      const more = notesSentence(c);
      if (more) line.appendChild(el4("span", null, " " + more));
      checksBox.appendChild(line);
      const rows = c.unchecked.map(([file, at, name, why]) => ({ file, at, name, why: whyWords(why) })).concat(c.notes.map(([file, at, words]) => ({ file, at, name: null, why: words })));
      if (rows.length) {
        const toggle = el4("button", "lib-checks__toggle");
        toggle.type = "button";
        toggle.setAttribute("aria-expanded", "false");
        toggle.innerHTML = iconSvg("chevron-right");
        toggle.appendChild(el4("span", null, "What wasn\u2019t checked"));
        checksBox.appendChild(toggle);
        const list = el4("ul", "lib-checks__list");
        list.hidden = true;
        for (const r of rows) {
          const li = el4("li");
          const b = el4("button", "lib-checks__item");
          b.type = "button";
          if (r.file) b.dataset.file = r.file;
          if (r.at) b.dataset.line = String(r.at);
          b.appendChild(el4("span", "lib-checks__name" + (r.name ? "" : " is-note"), r.name || r.why));
          if (r.name) b.appendChild(el4("span", "lib-checks__why", r.why));
          b.appendChild(el4("span", "lib-checks__at", r.file ? r.file.slice(r.file.lastIndexOf("/") + 1) + (r.at ? ":" + r.at : "") : ""));
          if (r.file) {
            b.addEventListener("click", async () => {
              if (current !== r.file) await choose(r.file);
              goToLine(r.at);
            });
          } else b.disabled = true;
          li.appendChild(b);
          list.appendChild(li);
        }
        toggle.addEventListener("click", () => {
          list.hidden = !list.hidden;
          toggle.setAttribute("aria-expanded", list.hidden ? "false" : "true");
        });
        checksBox.appendChild(list);
      }
      checksBox.hidden = false;
    }
    if (record.checks) drawChecks(record.checks);
    else if (record.verdict && Array.isArray(record.reasons) && typeof opts.countFunctions === "function") {
      Promise.resolve(opts.ready).then(() => {
        let n = 0;
        for (const f of record.files || []) {
          const k = opts.countFunctions(f.path, f.text || "");
          if (k == null) return;
          n += k;
        }
        drawChecks(checksOf(n, record.reasons));
      });
    }
    async function choose(path, quiet) {
      const f = (record.files || []).find((x) => x.path === path);
      if (!f) return;
      const mine = ++token;
      current = path;
      barName.textContent = path;
      tree.setCurrent(path);
      box.replaceChildren(el4("p", "lib-code__wait", "Loading\u2026"));
      let text;
      try {
        text = await fetchFile(record, path);
      } catch (_) {
        if (mine !== token) return;
        box.replaceChildren(el4("p", "lib-code__wait", "Couldn\u2019t load this file."));
        return;
      }
      if (mine !== token) return;
      if (opts.ready) await opts.ready;
      if (mine !== token) return;
      currentText = text;
      opts.code(box, { path, text });
      box.scrollTop = 0;
      box.scrollLeft = 0;
      if (!quiet && typeof opts.onFile === "function") opts.onFile(path);
      const cur = toc.querySelector('[aria-current="true"]');
      if (cur && typeof cur.scrollIntoView === "function" && nav.scrollHeight > nav.clientHeight) cur.scrollIntoView({ block: "nearest" });
    }
    copyBtn.addEventListener("click", () => {
      Promise.resolve(opts.copyText ? opts.copyText(currentText) : navigator.clipboard.writeText(currentText)).then(() => {
        copyBtn.innerHTML = iconSvg("check");
        setTimeout(() => {
          copyBtn.innerHTML = iconSvg("copy");
        }, 1400);
      }, () => {
      });
    });
    const first = opts.file && (record.files || []).some((f) => f.path === opts.file) ? opts.file : openingFile(record);
    choose(first, true);
    return {
      choose,
      current: () => current,
      focus() {
        const primary = root.querySelector(".lib-btn--primary") || root.querySelector(".lib-back");
        if (primary) primary.focus();
      }
    };
  }

  // js/library/code-lines.mjs
  function runsByLine(runs) {
    const lines = [[]];
    for (const r of runs) {
      const parts = String(r.text).split("\n");
      parts.forEach((part, i) => {
        if (i > 0) lines.push([]);
        if (part) lines[lines.length - 1].push({ text: part, cls: r.cls || "" });
      });
    }
    return lines;
  }
  function drawLines(box, all, { plain = false } = {}) {
    const lines = all.length > 1 && !all[all.length - 1].length ? all.slice(0, -1) : all;
    const pre = document.createElement("pre");
    pre.className = "lib-lines" + (plain ? " is-plain" : "");
    lines.forEach((runs, i) => {
      const line = document.createElement("div");
      line.className = "lib-line";
      line.dataset.line = String(i + 1);
      const n = document.createElement("span");
      n.className = "lib-line__n";
      n.textContent = String(i + 1);
      line.appendChild(n);
      const code = document.createElement("span");
      code.className = "lib-line__text";
      for (const r of runs) {
        if (r.cls) {
          const s = document.createElement("span");
          s.className = r.cls;
          s.textContent = r.text;
          code.appendChild(s);
        } else code.appendChild(document.createTextNode(r.text));
      }
      if (!runs.length) code.appendChild(document.createTextNode("\u200B"));
      line.appendChild(code);
      pre.appendChild(line);
    });
    box.replaceChildren(pre);
  }

  // js/library/code-loader.mjs
  var g5 = typeof window !== "undefined" ? window : globalThis;
  var CODE_SCRIPT = "/js/library-code.js";
  var loading2 = null;
  function loadCodeDrawer() {
    if (g5.LibraryCode && typeof g5.LibraryCode.draw === "function") return Promise.resolve(g5.LibraryCode.draw);
    if (!loading2) {
      loading2 = new Promise((resolve) => {
        const s = document.createElement("script");
        s.src = CODE_SCRIPT;
        s.async = true;
        s.onload = () => resolve(g5.LibraryCode && typeof g5.LibraryCode.draw === "function" ? g5.LibraryCode.draw : null);
        s.onerror = () => {
          loading2 = null;
          s.remove();
          resolve(null);
        };
        document.head.appendChild(s);
      });
    }
    return loading2;
  }
  function plainCode(box, { text }) {
    drawLines(box, runsByLine([{ text: String(text || ""), cls: "" }]), { plain: true });
    return null;
  }
  function drawCode(box, file) {
    const draw = g5.LibraryCode && typeof g5.LibraryCode.draw === "function" ? g5.LibraryCode.draw : null;
    return draw ? draw(box, file) : plainCode(box, file);
  }
  function countFunctions(path, text) {
    const f = g5.LibraryCode && typeof g5.LibraryCode.functions === "function" ? g5.LibraryCode.functions : null;
    return f ? f(path, text) : null;
  }

  // js/library/library-window.mjs
  var open = null;
  var catalogueState = { query: "", tag: null, sort: "added" };
  function el5(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function openLibraryWindow(opts = {}) {
    const body = el5("div", "lib-window__body");
    const inner = el5("div", "lib-window__inner");
    body.appendChild(inner);
    if (open) requestDialogClose(open);
    if (typeof opts.query === "string" && opts.query.trim()) catalogueState = Object.assign({}, catalogueState, { query: opts.query });
    const dialogEl = createDialog({
      ariaLabel: "Library",
      title: "Library",
      content: body,
      className: "lib-window-wrap",
      cardClass: "lib-window",
      closeLabel: "Close",
      removeOnClose: true
    });
    dialogEl.addEventListener("close", () => {
      if (open === dialogEl) open = null;
    });
    open = dialogEl;
    openDialog(dialogEl);
    let scrollWas = 0;
    let catalogue = null;
    function showCatalogue(data, focus) {
      inner.replaceChildren();
      const box = el5("div");
      inner.appendChild(box);
      catalogue = drawCatalogue(box, {
        data,
        where: "window",
        href: null,
        onOpen: (r) => {
          scrollWas = body.scrollTop;
          openRecord(data, r);
        },
        state: catalogueState,
        onState: (s) => {
          catalogueState = s;
        },
        menu: typeof opts.recordMenu === "function" ? (r) => opts.recordMenu(r, () => {
          scrollWas = body.scrollTop;
          openRecord(data, r);
        }) : null
      });
      body.scrollTop = scrollWas;
      if (focus) catalogue.focusSearch();
    }
    function openRecord(data, r, file) {
      if (!r.published) {
        showRecord(data, r, true, file);
        return;
      }
      fetchListing(r.id).then((got) => {
        if (open !== dialogEl) return;
        if (got.record) showRecord(data, got.record, true, file);
        else {
          inner.replaceChildren(el5("p", "lib-cat__none", got.why === "gone" ? "This is no longer in the library." : "Couldn\u2019t load this. Check the connection and try again."));
        }
      });
    }
    function showRecord(data, record, focus, file) {
      inner.replaceChildren();
      const box = el5("div");
      inner.appendChild(box);
      body.scrollTop = 0;
      const actions = [];
      if (typeof opts.onAdd === "function") {
        actions.push({ id: "add", label: "Add to this project", icon: "plus", run: (b) => opts.onAdd(record, b) });
      }
      if (typeof opts.onCopy === "function") {
        actions.push({ id: "copy", label: "Open a copy", icon: "copy-plus", primary: true, run: () => {
          requestDialogClose(dialogEl);
          opts.onCopy(record);
        } });
      }
      const view = drawRecord(box, record, {
        where: "window",
        back: { label: "Library", run: () => showCatalogue(data, true) },
        linkUrl: Routes.libraryUrl(record.id, true),
        actions,
        ready: loadCodeDrawer(),
        code: drawCode,
        countFunctions,
        file: file || null,
        partMenu: typeof opts.partMenu === "function" ? (node) => opts.partMenu(record, node) : null,
        onTag: (t) => {
          catalogueState = Object.assign({}, catalogueState, { query: "", tag: t });
          scrollWas = 0;
          showCatalogue(data, true);
        },
        onPerson: (q) => {
          catalogueState = Object.assign({}, catalogueState, { query: q });
          scrollWas = 0;
          showCatalogue(data, true);
        },
        partAdd: typeof opts.partAdd === "function" ? (node, b) => opts.partAdd(record, node, b) : null
      });
      if (focus) view.focus();
    }
    loadRecords().then((bundled) => {
      if (open !== dialogEl) return;
      const data = libraryData(bundled);
      const record = opts.record ? data.byId.get(opts.record) : null;
      if (record) openRecord(data, record, opts.file);
      else showCatalogue(data, true);
      whenServer(() => loadPublished().then((list) => {
        if (open !== dialogEl || !list.length || !catalogue || !inner.contains(catalogue.input)) return;
        catalogue.setData(libraryData(bundled));
      }));
    }, () => {
      inner.appendChild(el5("p", "lib-cat__none", "Couldn\u2019t load the library. Check the connection and try again."));
    });
    return dialogEl;
  }
  function closeLibraryWindow() {
    if (open) requestDialogClose(open);
  }

  // js/library/library-panel.mjs
  var global3 = globalThis;
  function addedPaths(record, paths) {
    if (paths.length <= 1) return paths.slice();
    return paths.map((p) => record.id + "/" + p);
  }
  function activeSuites(files, activeCfgsForDir) {
    const names = new Set(files.map((f) => f.name));
    const dirs = new Set(files.filter((f) => /\.cfg$/i.test(f.name)).map((f) => dirOf(f.name)));
    const out = [];
    for (const dir of dirs) {
      for (const cfgPath of activeCfgsForDir(dir) || []) {
        if (!cfgPath || !names.has(cfgPath)) continue;
        const base = cfgPath.slice(cfgPath.lastIndexOf("/") + 1);
        out.push({ dir, cfgPath, label: dir ? dir + "/" + base : base });
      }
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  }
  function madeBy(plan) {
    return (plan.create || []).map((c) => c.name).concat((plan.replace || []).map((r) => r.name)).concat(...(plan.replaceFolder || []).map((r) => r.entries.map((e) => e.name)));
  }
  function addedWords(made, { what, kind, into, suite } = {}) {
    if (!made.length) return "";
    const base = (p) => p.slice(p.lastIndexOf("/") + 1);
    const at = suite ? suite : into ? into + "/" : "this project";
    if (kind === "folder") {
      const rest = into && made[0].startsWith(into + "/") ? made[0].slice(into.length + 1) : made[0];
      return "Added " + rest.split("/")[0] + "/ to " + at + ".";
    }
    if (made.length === 1) return "Added " + base(made[0]) + " to " + at + ".";
    return "Added " + (what || made.length + " files") + " to this project, in " + made[0].split("/")[0] + "/.";
  }
  function isSource(path) {
    return /\.(bel|elf|lf)$/i.test(path);
  }
  function init2(opts) {
    opts = opts || {};
    const container = opts.container;
    const searchEl = opts.searchEl;
    if (!container) return null;
    const searchWrap = document.getElementById("library-search-wrap");
    const expandBtn = document.getElementById("library-expand");
    let data = null;
    let query2 = "";
    let tag = null;
    let failed = false;
    function toast(msg, kind) {
      if (msg && typeof opts.showToast === "function") opts.showToast(msg, { kind: kind || "info" });
    }
    function prepare(code, path) {
      if (!/\.(bel|elf)$/i.test(path) || typeof global3.BelEditor === "undefined") return code;
      const BE = global3.BelEditor;
      const expanded = typeof BE.maybeExpandBelAliases === "function" ? BE.maybeExpandBelAliases(code) : code;
      if (typeof BE.formatSource !== "function") return expanded;
      return BE.formatSource(expanded, { quiet: true }) ?? expanded;
    }
    async function entriesOf(record, at) {
      const raw = await recordEntries(record);
      const names = at(record, raw.map((e) => e.name));
      return raw.map((e, i) => ({ name: names[i], text: prepare(e.text, e.name) }));
    }
    function resolvePlan(incoming, existing) {
      const NC = global3.NameConflicts;
      const CD = global3.ConflictDialog;
      if (!NC) return Promise.resolve({ create: incoming.slice(), replace: [], replaceFolder: [] });
      const roots = typeof NC.uploadFolderBatchRoots === "function" ? NC.uploadFolderBatchRoots(incoming) : [];
      const conflicts = NC.detectUploadConflicts(existing, incoming, { folderBatchRoots: roots });
      if (!conflicts.length) return Promise.resolve(NC.applyResolutions(existing, incoming, [], []));
      if (!CD) {
        const names = existing.map((f) => f.name);
        const renamed = incoming.map((entry) => {
          const name = NC.nameConflict(existing, entry.name) ? NC.suggestNewPath(entry.name, names) : entry.name;
          names.push(name);
          return { name, text: entry.text };
        });
        return Promise.resolve(NC.applyResolutions(existing, renamed, [], []));
      }
      return CD.resolveConflicts(conflicts, { context: "library" }).then((resolutions) => {
        if (resolutions === null) return null;
        return NC.applyResolutions(existing, incoming, conflicts, resolutions);
      });
    }
    function syncActiveCfgs() {
      const P = global3.Persist;
      const PS = global3.ProjectSource;
      if (!P || !PS || typeof PS.inferActiveCfgByDir !== "function" || typeof P.backfillActiveCfgByDir !== "function") return;
      P.backfillActiveCfgByDir(PS.inferActiveCfgByDir(P.listFiles(), (id) => P.getFileText(id)));
    }
    async function addToProject(record, button) {
      const P = global3.Persist;
      if (!P || typeof opts.applyUploadPlan !== "function") return;
      if (button) button.disabled = true;
      try {
        const incoming = await entriesOf(record, addedPaths);
        const plan = await resolvePlan(incoming, P.listFiles());
        if (!plan) return;
        const was = activeFile();
        opts.applyUploadPlan(plan);
        syncActiveCfgs();
        if (typeof opts.onProjectChanged === "function") {
          opts.onProjectChanged({ modifiedActive: !!(was && (plan.replace || []).some((r) => r.id === was.id)) });
        }
        if (typeof opts.afterSuiteEdit === "function") opts.afterSuiteEdit(incoming.length > 1 ? record.id : "");
        toast(addedWords(madeBy(plan), { what: record.title }), "success");
      } catch (_) {
        toast("Couldn\u2019t add it. Check the connection and try again.", "warn");
      } finally {
        if (button) button.disabled = false;
      }
    }
    async function openCopy(record, node) {
      if (typeof opts.onExportAsNewProject !== "function") return;
      try {
        if (!node) {
          const entries2 = await entriesOf(record, (r, paths) => paths);
          opts.onExportAsNewProject({ defaultName: record.title, entries: entries2, activeRelPath: openingFile(record) });
          return;
        }
        const from = node.kind === "folder" ? node.path : dirOf(node.path);
        const raw = await recordEntries(record, void 0, node.paths);
        const entries = raw.map((e) => ({ name: rebase(e.name, from, ""), text: prepare(e.text, e.name) }));
        const name = node.path.slice(node.path.lastIndexOf("/") + 1);
        opts.onExportAsNewProject({
          defaultName: node.kind === "folder" ? name : name.replace(/\.[^.]+$/, ""),
          entries,
          activeRelPath: node.kind === "file" ? entries[0].name : null
        });
      } catch (_) {
        toast("Couldn\u2019t make a copy of this. Check the connection and try again.", "warn");
      }
    }
    function files() {
      const P = global3.Persist;
      return P && typeof P.listFiles === "function" ? P.listFiles() : [];
    }
    function activeFile() {
      const id = typeof opts.getActiveFileId === "function" ? opts.getActiveFileId() : null;
      return id ? files().find((f) => f.id === id) || null : null;
    }
    function openFolder() {
      const f = activeFile();
      const dir = f ? dirOf(f.name) : "";
      return dir || null;
    }
    function suites() {
      if (typeof opts.activeCfgsForDir !== "function") return [];
      return activeSuites(files(), opts.activeCfgsForDir);
    }
    function editor() {
      const ed = typeof opts.getEditor === "function" ? opts.getEditor() : null;
      const f = activeFile();
      return ed && f && isSource(f.name) && typeof ed.insertTop === "function" ? ed : null;
    }
    async function addPart(record, node, into, suite) {
      const P = global3.Persist;
      if (!P || typeof opts.applyUploadPlan !== "function") return;
      try {
        const raw = await recordEntries(record, void 0, node.paths);
        const from = dirOf(node.path);
        const incoming = raw.map((e) => ({ name: rebase(e.name, from, suite ? suite.dir : into), text: prepare(e.text, e.name) }));
        const plan = await resolvePlan(incoming, P.listFiles());
        if (!plan) return;
        const was = activeFile();
        opts.applyUploadPlan(plan);
        syncActiveCfgs();
        const made = madeBy(plan);
        let inSuite = !!suite;
        if (suite && made.length === 1 && typeof P.prependEntryToCfg === "function") {
          if (!P.prependEntryToCfg(suite.cfgPath, made[0])) {
            inSuite = false;
            toast("It\u2019s already in " + suite.label + ".", "warn");
          }
        }
        const dir = suite ? suite.dir : made.length > 1 ? dirOf(made[0]) : into;
        if (typeof opts.afterSuiteEdit === "function") opts.afterSuiteEdit(dir || "");
        if (typeof opts.onProjectChanged === "function") {
          opts.onProjectChanged({ modifiedActive: !!(was && (plan.replace || []).some((r) => r.id === was.id)) });
        }
        if (!suite || inSuite) {
          toast(addedWords(made, { kind: node.kind, into: suite ? "" : into, suite: suite ? suite.label : null }), "success");
        }
      } catch (_) {
        toast("Couldn\u2019t add it. Check the connection and try again.", "warn");
      }
    }
    async function insertPart(record, node, where) {
      try {
        const raw = await recordEntries(record, void 0, [node.path]);
        const ed = editor();
        if (!ed || !raw.length) return;
        const code = prepare(raw[0].text, node.path);
        closeLibraryWindow();
        if (where === "top") ed.insertTop(code);
        else if (where === "bottom") ed.insertBottom(code);
        else if (typeof ed.insertAtSelection === "function") ed.insertAtSelection(code);
        if (typeof ed.focus === "function") ed.focus();
      } catch (_) {
        toast("Couldn\u2019t load this file. Check the connection and try again.", "warn");
      }
    }
    function copyPart(record, node) {
      recordEntries(record, void 0, [node.path]).then((raw) => copyWith(raw.length ? raw[0].text : "", toast), () => {
        toast("Couldn\u2019t load this file. Check the connection and try again.", "warn");
      });
    }
    function fileLink(record, path) {
      return Routes.libraryUrl(record.id, true) + (path ? "#" + encodeURI(path) : "");
    }
    function partMenu(record, node) {
      const folderOpen = openFolder();
      const items = [
        { label: "Add to this project", onSelect: () => addPart(record, node, "") },
        {
          label: folderOpen ? "Add to " + folderOpen + "/" : "Add to the open file\u2019s folder",
          disabled: !folderOpen,
          onSelect: () => addPart(record, node, folderOpen)
        }
      ];
      if (node.kind === "file") {
        const list = isSource(node.path) ? suites() : [];
        items.push(list.length ? { label: "Add to a suite", submenu: list.map((sv) => ({ label: sv.label, onSelect: () => addPart(record, node, "", sv) })) } : { label: "Add to a suite", disabled: true });
        const ed = isSource(node.path) ? editor() : null;
        items.push({ type: "separator" });
        items.push({ label: "Insert at cursor", disabled: !ed, onSelect: () => insertPart(record, node, "cursor") });
        items.push({ label: "Insert at top", disabled: !ed, onSelect: () => insertPart(record, node, "top") });
        items.push({ label: "Insert at bottom", disabled: !ed, onSelect: () => insertPart(record, node, "bottom") });
      }
      items.push({ type: "separator" });
      items.push({ label: "Open a copy", onSelect: () => {
        closeLibraryWindow();
        openCopy(record, node);
      } });
      if (node.kind === "file") {
        items.push({ label: "Copy contents", onSelect: () => copyPart(record, node) });
        items.push({ label: "Copy link", onSelect: () => copyWith(fileLink(record, node.path), toast) });
      }
      return items;
    }
    function partAdd(record, node, button) {
      openMenuFrom(button, partMenu(record, node));
    }
    function recordMenu(record, open2) {
      return [
        { label: "Open", onSelect: open2 },
        { label: "Add to this project", onSelect: () => addToProject(record) },
        { label: "Open a copy", onSelect: () => {
          closeLibraryWindow();
          openCopy(record);
        } },
        { type: "separator" },
        { label: "Copy link", onSelect: () => copyWith(fileLink(record, null), toast) }
      ];
    }
    function openWindow(id, file) {
      openLibraryWindow({
        record: id || null,
        file: file || null,
        query: id ? "" : query2,
        onAdd: addToProject,
        onCopy: openCopy,
        recordMenu,
        partMenu,
        partAdd
      });
    }
    function render() {
      if (!data) {
        const p = document.createElement("p");
        p.className = "lib-panel__none";
        p.textContent = failed ? "Couldn\u2019t load the library." : "";
        container.replaceChildren(p);
        return;
      }
      const keep = container.scrollTop;
      drawPanel(container, {
        data,
        query: query2,
        tag,
        onTag: (t) => {
          tag = t;
          render();
          const again = container.querySelector(".lib-panel__tool");
          if (again) again.focus();
        },
        onOpen: (r) => openWindow(r.id),
        rowMenu: (r) => recordMenu(r, () => openWindow(r.id))
      });
      container.scrollTop = keep;
    }
    let timer = null;
    function onInput() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        query2 = searchEl ? searchEl.value : "";
        container.scrollTop = 0;
        render();
      }, 80);
    }
    if (searchEl && searchWrap && global3.HeaderSearch) {
      global3.HeaderSearch.init({ host: searchWrap, input: searchEl, onInput });
    } else if (searchEl) {
      searchEl.addEventListener("input", onInput);
    }
    if (expandBtn) expandBtn.addEventListener("click", () => openWindow(null));
    container.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const all = [...container.querySelectorAll(".lib-prow__main")];
      const i = all.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      const next = all[i + (e.key === "ArrowDown" ? 1 : -1)];
      if (next) next.focus();
    });
    if (global3.CommandPalette && typeof global3.CommandPalette.setProvider === "function") {
      global3.CommandPalette.setProvider("library", () => {
        const b = loadedRecords();
        const d = b ? libraryData(b) : null;
        return d ? d.records.map((r) => ({ title: r.title, detail: whoShort(r) || r.summary, kind: "library", run: () => openWindow(r.id) })) : [];
      });
    }
    loadRecords().then((bundled) => {
      data = libraryData(bundled);
      render();
      whenServer(() => loadPublished().then((list) => {
        if (!list.length) return;
        data = libraryData(bundled);
        render();
      }));
    }, () => {
      failed = true;
      render();
    });
    render();
    return {
      refresh: render,
      /** The panel closed: its search starts empty next time. */
      reset() {
        if (searchEl && searchEl.value) {
          searchEl.value = "";
          query2 = "";
          render();
        }
      },
      reload: render,
      openWindow,
      addToProject,
      openCopy
    };
  }
  var Library = { init: init2 };
  global3.Library = Library;
})();
