import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { createDevStore } from '../agy-prism-ui/sidecars/agy_prism_ui/dev_config.mjs';
import { createExtensionManager, DEV_CONSOLE_I18N, sanitizeDiagnostics } from '../agy-prism-ui/sidecars/agy_prism_ui/dev_console.mjs';
import { UI_HTML } from '../agy-prism-ui/sidecars/agy_prism_ui/server.mjs';

function buildDomFromHtml(html) {
  const VOID_TAGS = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'path', 'circle', 'rect', 'ellipse']);
  function makeNode(tagName, attrs = {}) {
    const listeners = new Map();
    const node = {
      tagName: tagName.toUpperCase(),
      attributes: { ...attrs },
      children: [],
      parentElement: null,
      style: {
        _props: {},
        getPropertyValue(k) { return this._props[k] || ''; },
        setProperty(k, v) { this._props[k] = String(v); },
        removeProperty(k) { delete this._props[k]; },
      },
      hidden: 'hidden' in attrs,
      checked: 'checked' in attrs,
      disabled: 'disabled' in attrs,
      value: attrs.value ?? '',
      tabIndex: attrs.tabindex !== undefined ? Number(attrs.tabindex) : 0,
      lang: attrs.lang || '',
      _text: '',
      get id() { return this.attributes.id || ''; },
      set id(v) { this.attributes.id = String(v); },
      get name() { return this.attributes.name || ''; },
      get type() { return this.attributes.type || ''; },
      get className() { return this.attributes.class || ''; },
      set className(v) { this.attributes.class = String(v); },
      classList: {
        contains: (c) => String(node.attributes.class || '').split(/\s+/).includes(c),
        add: (c) => { const s = new Set(String(node.attributes.class || '').split(/\s+/).filter(Boolean)); s.add(c); node.attributes.class = [...s].join(' '); },
        remove: (c) => { const s = new Set(String(node.attributes.class || '').split(/\s+/).filter(Boolean)); s.delete(c); node.attributes.class = [...s].join(' '); },
      },
      dataset: new Proxy({}, {
        get(_, prop) {
          const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
          return node.attributes[attr];
        },
        set(_, prop, val) {
          const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
          node.attributes[attr] = String(val);
          return true;
        },
        deleteProperty(_, prop) {
          const attr = 'data-' + String(prop).replace(/[A-Z]/g, m => '-' + m.toLowerCase());
          delete node.attributes[attr];
          return true;
        },
      }),
      get textContent() { return this._text; },
      set textContent(v) { this._text = String(v ?? ''); },
      set innerHTML(v) { this._html = String(v ?? ''); this.children = []; },
      get innerHTML() { return this._html || ''; },
      getAttribute(k) {
        if (k === 'hidden') return this.hidden ? '' : null;
        return this.attributes[k] ?? null;
      },
      setAttribute(k, v) {
        if (k === 'hidden') this.hidden = true;
        else if (k === 'tabindex') this.tabIndex = Number(v);
        this.attributes[k] = String(v);
      },
      removeAttribute(k) {
        if (k === 'hidden') this.hidden = false;
        delete this.attributes[k];
      },
      appendChild(child) {
        child.parentElement = this;
        this.children.push(child);
        return child;
      },
      replaceChildren(...items) {
        this.children = [];
        for (const it of items) this.appendChild(it);
      },
      addEventListener(ev, fn) {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      async dispatch(ev, extra = {}) {
        const event = { type: ev, target: this, preventDefault() {}, stopPropagation() {}, ...extra };
        let cur = this;
        while (cur) {
          for (const fn of (cur._listeners?.get(ev) || [])) {
            await fn(event);
          }
          cur = cur.parentElement;
        }
      },
      _listeners: listeners,
      focus() {},
      getBoundingClientRect: () => ({ top: 100, bottom: 120, left: 0, right: 200, width: 200, height: 20 }),
      closest(sel) {
        let cur = this;
        while (cur) {
          if (matchesSimpleSelector(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const parts = sel.split(',').map(s => s.trim()).filter(Boolean);
        const visit = (root) => {
          for (const c of root.children) {
            if (parts.some(p => matchesSelectorChain(c, p, this))) out.push(c);
            visit(c);
          }
        };
        visit(this);
        return out;
      },
    };
    return node;
  }

  function matchesSimpleSelector(el, sel) {
    let s = sel.trim();
    const notMatch = /:not\(([^)]+)\)/.exec(s);
    if (notMatch) {
      if (matchesSimpleSelector(el, notMatch[1])) return false;
      s = s.replace(notMatch[0], '');
    }
    const attrRe = /\[([^\]=]+)(?:="([^"]*)")?\]/g;
    let m;
    while ((m = attrRe.exec(s)) !== null) {
      const k = m[1];
      const expected = m[2];
      const actual = el.getAttribute(k);
      if (expected === undefined) {
        if (actual === null && !(k === 'type' && el.type)) return false;
      } else {
        const val = k === 'type' ? el.type : k === 'name' ? el.name : actual;
        if (val !== expected) return false;
      }
    }
    s = s.replace(attrRe, '');
    const idRe = /#([a-zA-Z0-9_-]+)/g;
    while ((m = idRe.exec(s)) !== null) {
      if (el.id !== m[1]) return false;
    }
    s = s.replace(idRe, '');
    const clsRe = /\.([a-zA-Z0-9_-]+)/g;
    while ((m = clsRe.exec(s)) !== null) {
      if (!el.classList.contains(m[1])) return false;
    }
    s = s.replace(clsRe, '').trim();
    if (s && s !== '*') {
      if (el.tagName.toLowerCase() !== s.toLowerCase()) return false;
    }
    return true;
  }

  function matchesSelectorChain(el, chain, scopeRoot) {
    const tokens = chain.split(/\s+/).filter(Boolean);
    if (!tokens.length) return false;
    if (!matchesSimpleSelector(el, tokens[tokens.length - 1])) return false;
    let cur = el.parentElement;
    for (let i = tokens.length - 2; i >= 0; i--) {
      if (tokens[i] === '>') { i--; continue; }
      while (cur && cur !== scopeRoot && !matchesSimpleSelector(cur, tokens[i])) {
        cur = cur.parentElement;
      }
      if (!cur || (cur === scopeRoot && !matchesSimpleSelector(cur, tokens[i]))) return false;
      cur = cur.parentElement;
    }
    return true;
  }

  const bodyStart = html.indexOf('<body>');
  const scriptStart = html.indexOf('<script>');
  const bodyHtml = html.slice(bodyStart + 6, scriptStart);
  const body = makeNode('body', {});
  const stack = [body];
  const tagRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  let match;
  while ((match = tagRe.exec(bodyHtml)) !== null) {
    const full = match[0];
    const tag = match[1].toLowerCase();
    const attrStr = match[2] || '';
    if (full.startsWith('</')) {
      while (stack.length > 1) {
        const popped = stack.pop();
        if (popped.tagName.toLowerCase() === tag) break;
      }
      continue;
    }
    const attrs = {};
    const aRe = /([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g;
    let am;
    while ((am = aRe.exec(attrStr)) !== null) {
      if (am[1] === '/') continue;
      attrs[am[1]] = am[2] !== undefined ? am[2] : '';
    }
    const el = makeNode(tag, attrs);
    stack[stack.length - 1].appendChild(el);
    const selfClose = attrStr.trim().endsWith('/') || VOID_TAGS.has(tag);
    if (!selfClose) stack.push(el);
  }

  const doc = {
    body,
    createElement: (tag) => makeNode(tag, {}),
    getElementById: (id) => body.querySelector('#' + id),
    querySelector: (sel) => body.querySelector(sel),
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    addEventListener: (ev, fn) => body.addEventListener(ev, fn),
  };
  return { doc, body };
}

test('DEV_CONSOLE_I18N maintains 100% key parity across en, zh-CN, zh-TW, and ja', () => {
  const baseKeys = Object.keys(DEV_CONSOLE_I18N.en).sort();
  for (const loc of ['en', 'zh-CN', 'zh-TW', 'ja']) {
    assert.ok(DEV_CONSOLE_I18N[loc], `missing locale ${loc}`);
    assert.deepEqual(Object.keys(DEV_CONSOLE_I18N[loc]).sort(), baseKeys, `key mismatch for ${loc}`);
    for (const k of baseKeys) {
      assert.equal(typeof DEV_CONSOLE_I18N[loc][k], 'string');
      assert.ok(DEV_CONSOLE_I18N[loc][k].length > 0, `empty translation ${loc}.${k}`);
    }
  }
});

test('createExtensionManager scans, filters, toggles, generates samples, and detects payload hash changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ext-mgr-'));
  const extDir = join(dir, 'extensions');
  try {
    const devStore = createDevStore(join(dir, 'dev_config.json'), join(dir, 'custom.css'));
    const mgr = createExtensionManager(extDir, devStore);

    assert.deepEqual(mgr.listFiles(), { dir: extDir, exists: false, files: [] });

    const sample1 = mgr.createSampleExtension();
    assert.equal(sample1.ok, true);
    assert.equal(sample1.created, true);
    assert.equal(sample1.name, 'hello-lens.js');
    assert.ok(readFileSync(sample1.path, 'utf8').includes('registerLens'));

    const sample2 = mgr.createSampleExtension();
    assert.equal(sample2.created, false);

    writeFileSync(join(extDir, 'bad name!.js'), 'console.log(1);');
    writeFileSync(join(extDir, 'huge.js'), 'x'.repeat(70000));

    const listing = mgr.listFiles();
    assert.equal(listing.exists, true);
    assert.equal(listing.files.length, 3);
    assert.equal(listing.files.find(f => f.name === 'hello-lens.js').enabled, true);
    assert.equal(listing.files.find(f => f.name === 'bad name!.js').skippedReason, 'invalid_name');
    assert.equal(listing.files.find(f => f.name === 'huge.js').skippedReason, 'too_large');

    const p1 = mgr.buildPayload(devStore.readConfig(), 0);
    assert.equal(p1.enabled, true);
    assert.equal(p1.scripts.length, 1);

    const toggled = mgr.toggleExtension('hello-lens.js', false);
    assert.equal(toggled.ok, true);
    const p2 = mgr.buildPayload(devStore.readConfig(), 0);
    assert.equal(p2.scripts.length, 0);
    assert.notEqual(p2.hash, p1.hash);

    mgr.toggleExtension('hello-lens.js', true);
    const p3 = mgr.buildPayload(devStore.readConfig(), 1);
    assert.equal(p3.scripts.length, 1);
    assert.notEqual(p3.hash, p1.hash);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sanitizeDiagnostics strips secrets, camelCase tokens, free-text bearer/query secrets, and home paths', () => {
  const home = homedir();
  const res = sanitizeDiagnostics({
    path: join(home, '.gemini', 'config'),
    token: 'secret-tok',
    csrfToken: 'camel-csrf',
    accessToken: 'camel-access',
    errText: 'Authorization: Bearer my.secret.jwt https://localhost:9000/x?token=abc123&ok=1',
    nested: { authorization: 'Bearer 123', ok: 'fine' },
  });
  assert.equal(res.path.startsWith('~'), true);
  assert.equal(res.path.includes(home), false);
  assert.equal('token' in res, false);
  assert.equal('csrfToken' in res, false);
  assert.equal('accessToken' in res, false);
  assert.equal('authorization' in res.nested, false);
  assert.equal(res.errText.includes('my.secret.jwt'), false);
  assert.equal(res.errText.includes('abc123'), false);
  assert.ok(res.errText.includes('Bearer [REDACTED]'));
  assert.equal(res.nested.ok, 'fine');
});

test('UI_HTML inline script boots with zero errors, loads Statistics, wires Settings, localizes Dev in 4 languages, and handles Dev failures safely', async () => {
  const { doc } = buildDomFromHtml(UI_HTML);
  const scriptStart = UI_HTML.indexOf('<script>');
  const scriptEnd = UI_HTML.lastIndexOf('</script>');
  const js = UI_HTML.slice(scriptStart + '<script>'.length, scriptEnd);

  const fetchCalls = [];
  const intervals = [];
  let failDevOps = false;
  let currentSettings = {
    language: 'en',
    settingsLanguage: 'zh-CN',
    showContextBreakdown: true,
    showSpeed: true,
    updateChannel: 'dev',
  };
  let devCfg = { customCssEnabled: false, overviewWidthPx: 0, uiFontScale: 1, insightsDefaultExpanded: false, enableUserExtensions: true };
  let devCss = '.initial-css { color: red; }';

  const mockFetch = async (url, init = {}) => {
    const path = String(url).split('?')[0];
    fetchCalls.push({ url: String(url), path, method: init.method || 'GET', body: init.body });
    if (failDevOps && path.startsWith('/api/dev/')) {
      return { ok: false, status: 500, async json() { return { ok: false, error: 'boom' }; } };
    }
    const jsonResp = (obj) => ({ ok: true, status: 200, async json() { return obj; } });
    if (path === '/api/context') {
      return jsonResp({
        contextTokens: 120000,
        maxContextTokens: 1000000,
        compactionThresholdTokens: 512000,
        cachedIn: 90000,
        uncachedIn: 30000,
        turn0Tokens: 10000,
        totalOutputTokens: 5000,
        totalThinkingTokens: 2000,
        quotaGroups: [],
        prefs: currentSettings,
        deckCdp: 'ok',
        generation: { tps: 42.5, ttft: 1.2, duration: 3.1, output: 120 },
      });
    }
    if (path === '/api/settings') {
      if (init.method === 'POST') currentSettings = { ...currentSettings, ...JSON.parse(init.body) };
      return jsonResp(currentSettings);
    }
    if (path === '/api/update/status') return jsonResp({ currentVersion: '2.1.1-pre-dev', updateAvailable: false, lastCheckedAt: 1000 });
    if (path === '/api/dev/diagnostics') {
      return jsonResp({ sidecar: { pid: 123, uptimeSec: 12, port: 4444 }, cdp: { cdpState: 'ok', connectedTargets: 1, totalPages: 1, versions: { deck: '128' } }, quotaPoller: { activeConvCount: 1 }, sqliteCacheSize: 2 });
    }
    if (path === '/api/dev/extensions') return jsonResp({ dir: '~/.gemini/config/agy-prism-ui/extensions', exists: true, files: [] });
    if (path === '/api/dev/config') {
      if (init.method === 'POST') devCfg = { ...devCfg, ...JSON.parse(init.body) };
      return jsonResp(devCfg);
    }
    if (path === '/api/dev/custom-css') {
      if (init.method === 'POST') devCss = JSON.parse(init.body).css || '';
      return jsonResp({ css: devCss });
    }
    if (path === '/api/dev/reinject') return jsonResp({ ok: true });
    return jsonResp({});
  };

  const sandbox = {
    globalThis: {},
    window: {
      location: { search: '?token=testtok&conversationId=conv-1' },
      scrollY: 0,
      scrollTo() {},
      matchMedia: () => ({ matches: false, addEventListener() {} }),
      sidecar: { token: 'testtok' },
    },
    document: doc,
    navigator: { clipboard: { writeText: async () => {} } },
    fetch: mockFetch,
    URLSearchParams,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    Map,
    Set,
    Promise,
    Error,
    console: { log() {}, error() {}, warn() {} },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return intervals.length; },
    setTimeout,
    clearTimeout,
  };
  sandbox.window.document = doc;
  sandbox.globalThis = sandbox;

  // 1) Boot must throw ZERO errors (TDZ crash regression guard)
  assert.doesNotThrow(() => vm.runInNewContext(js, sandbox));
  await new Promise(r => setTimeout(r, 40));

  // 2) Statistics loaded & polling registered
  assert.ok(fetchCalls.some(c => c.path === '/api/context'), 'initial /api/context fetch must run');
  assert.equal(intervals.length, 1);
  assert.equal(intervals[0].ms, 1000);
  assert.equal(doc.getElementById('used-pct').textContent, '12%');

  // 3) Dev tab was localized cleanly to zh-CN at boot
  assert.equal(doc.getElementById('sidebar-tab-dev').textContent, '开发');
  assert.equal(doc.querySelector('[data-dev-i18n="runtimeTitle"]').textContent, '运行时诊断与运维');

  // 4) Settings toggle & language switch work and POST /api/settings
  const jaPick = doc.querySelector('[data-pick-setting="settingsLanguage"][data-pick-value="ja"]');
  assert.ok(jaPick);
  await jaPick.dispatch('click');
  await new Promise(r => setTimeout(r, 20));
  assert.ok(fetchCalls.some(c => c.path === '/api/settings' && c.method === 'POST' && c.body.includes('"ja"')));
  assert.equal(doc.getElementById('sidebar-tab-dev').textContent, '開発');
  assert.equal(doc.querySelector('[data-dev-i18n="runtimeTitle"]').textContent, 'ランタイム診断・運用');

  // 5) Lab dirty draft protection: user edits CSS, switching to Dev tab & refreshing must NOT clobber draft
  const cssArea = doc.querySelector('#sidebar-dev [data-dev-css]');
  cssArea.value = '.user-unsaved-draft { opacity: 0.9; }';
  await cssArea.dispatch('input');
  await doc.getElementById('sidebar-tab-dev').dispatch('click');
  await new Promise(r => setTimeout(r, 25));
  assert.equal(cssArea.value, '.user-unsaved-draft { opacity: 0.9; }');

  // 6) Dev API failure shows error feedback without breaking Statistics or Settings
  failDevOps = true;
  await doc.querySelector('[data-dev-op="reinject"]').dispatch('click');
  await new Promise(r => setTimeout(r, 20));
  assert.equal(doc.querySelector('[data-dev-runtime-msg]').textContent, DEV_CONSOLE_I18N.ja.msgActionFailed);

  const chk = doc.getElementById('setting-context-warnings');
  chk.checked = false;
  await chk.dispatch('change');
  await new Promise(r => setTimeout(r, 20));
  assert.ok(fetchCalls.some(c => c.path === '/api/settings' && c.method === 'POST' && c.body.includes('"showContextWarnings":false')));
});
