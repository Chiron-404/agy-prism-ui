import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOpticalThemeEngine, getOpticalThemeScript } from '../agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs';
import { createSettingsStore, DEFAULT_SETTINGS } from '../agy-prism-ui/sidecars/agy_prism_ui/settings.mjs';

test('optical theme defaults and clean-room CSS cover all 4 palettes and visual layers safely', () => {
  const engine = createOpticalThemeEngine();
  assert.equal(engine.version, 23);
  assert.equal(typeof engine.refreshPointer, 'function');
  assert.ok(getOpticalThemeScript().includes('__agyPrismOptical?.dispose?.()'));
  assert.deepEqual(engine.DEFAULT_OPTICAL, {
    opticalLightTheme: 'crystal',
    opticalDarkTheme: 'obsidian',
    opticalPrismRim: true,
    opticalGlass: true,
    opticalMotion: true,
    opticalCodeTools: true,
  });

  const css = engine.buildCss();
  assert.ok(css.includes('#EBF1F8'));
  assert.ok(css.includes('#ECE6DC'));
  assert.ok(css.includes('#090A0E'));
  assert.ok(css.includes('#11100F'));
  assert.ok(css.includes('data-has-browser-hole="true"'));
  assert.ok(css.includes('div:has(+ .agy-inset-shell)'));
  assert.ok(css.includes('[data-testid="conversation-row-sidebar"][data-selected="true"]'));
  assert.ok(css.includes('[data-testid="sidebar-navigation-items"] :is(a, button).bg-sidebar-secondary:not(#agy-heatmap-nav-btn)'));
  assert.ok(css.includes('#agy-heatmap-nav-btn[data-active="true"]'));
  assert.ok(css.includes('html[data-agy-hm-open="1"]'));
  assert.ok(css.includes('--onyx-frame:'));
  assert.ok(css.includes('--onyx-raised:'));
  assert.ok(css.includes('--onyx-selected: #F5F8FC !important;'));
  assert.ok(css.includes('--shell: #EBF1F8 !important;'));
  assert.ok(css.includes('--shell-canvas: var(--sidebar) !important;'));
  assert.ok(css.includes('[data-testid="new-conversation-button"].agy-sidebar-raised'));
  assert.ok(!css.includes('[data-testid="new-conversation-button"] svg'));
  assert.ok(css.includes('[data-testid="new-conversation-button"]:is(.bg-card, .agy-sidebar-raised)'));
  assert.ok(css.includes('@property --agy-prism-angle'));
  assert.ok(css.includes('conic-gradient(from var(--agy-prism-angle)'));
  assert.ok(css.includes('mask-composite: exclude'));
  assert.ok(!css.includes('z-index: 2;\n  -webkit-mask'));
  assert.ok(css.includes('.surface-composer::after'));
  assert.ok(css.includes('filter: blur(9px)'));
  assert.ok(css.includes('padding: 1px'));
  assert.ok(css.includes('border-radius: inherit'));
  assert.ok(css.includes('[data-testid="queued-messages-card"]'));
  assert.ok(css.includes(':not([data-agy-opt-has-queue="1"])'));
  assert.ok(css.includes('isolation: isolate'));
  assert.ok(css.includes('z-index: -1'));
  assert.ok(css.includes('calc(var(--agy-px, 50%) + 3.5px)'));
  assert.ok(css.includes('.hidden-if-empty:has(> [data-testid="queued-messages-card"])::after'));
  assert.ok(css.includes('--agy-q-top'));
  assert.ok(css.includes('data-agy-opt-q-ready="1"'));
  assert.ok(css.includes(':not([data-agy-opt-q-ready="1"])::after'));
  assert.ok(css.includes('.surface-glass'));
  assert.ok(css.includes('[role="menu"]'));
  assert.ok(css.includes('data-agy-opt-near="1"'));
  assert.ok(css.includes('data-agy-opt-typing="1"'));
  assert.ok(css.includes('data-agy-opt-typing-box="1"'));
  assert.ok(css.includes('--agy-card-top'));
  assert.ok(!css.includes(':focus-within::before'));
  assert.ok(css.includes('rgba(66, 133, 244,'));
  assert.ok(css.includes('rgba(155, 114, 203,'));
  assert.ok(css.includes('::highlight(agy-ink-1)'));
  assert.ok(css.includes('::highlight(agy-ink-3)'));
  assert.ok(css.includes('data-agy-opt-sticky-head="1"'));
  assert.ok(css.includes('data-agy-opt-folded="1"'));
  assert.ok(css.includes('.agy-button:not([role="switch"])'));
  assert.ok(css.includes('html[data-agy-opt-hidden="1"]'));
  assert.ok(css.includes('animation-play-state: paused !important;'));
  assert.ok(css.includes(':has(> table)'));
});

test('optical settings validate and persist independently alongside display settings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-optical-'));
  try {
    const store = createSettingsStore(join(dir, 'settings.json'));
    assert.equal(DEFAULT_SETTINGS.opticalLightTheme, 'crystal');
    assert.equal(DEFAULT_SETTINGS.opticalDarkTheme, 'obsidian');
    assert.equal(DEFAULT_SETTINGS.opticalPrismRim, true);
    assert.equal(DEFAULT_SETTINGS.opticalGlass, true);
    assert.equal(DEFAULT_SETTINGS.opticalMotion, true);
    assert.equal(DEFAULT_SETTINGS.opticalCodeTools, true);

    store.update({
      opticalLightTheme: 'alabaster',
      opticalDarkTheme: 'warm',
      opticalPrismRim: false,
      opticalCodeTools: false,
    });
    const next = store.read();
    assert.equal(next.opticalLightTheme, 'alabaster');
    assert.equal(next.opticalDarkTheme, 'warm');
    assert.equal(next.opticalPrismRim, false);
    assert.equal(next.opticalGlass, true);
    assert.equal(next.opticalCodeTools, false);

    store.update({
      opticalLightTheme: 'invalid',
      opticalDarkTheme: 'invalid',
      opticalMotion: 'yes',
    });
    assert.equal(store.read().opticalLightTheme, 'alabaster');
    assert.equal(store.read().opticalDarkTheme, 'warm');
    assert.equal(store.read().opticalMotion, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('optical refreshPointer ignores disabled state, updates composer CSS vars when active, and dispose clears --agy-px/--agy-py', () => {
  const prevDoc = globalThis.document;
  const makeEl = (rect) => {
    const attrs = new Map();
    const styles = new Map();
    return {
      dataset: {},
      style: {
        setProperty(k, v) { styles.set(k, String(v)); },
        getPropertyValue(k) { return styles.get(k) || ''; },
        removeProperty(k) { styles.delete(k); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() { return rect; },
      matches() { return false; },
      remove() {},
    };
  };

  const docListeners = new Map();
  const composer = makeEl({ left: 100, top: 200, right: 500, bottom: 300, width: 400, height: 100 });
  const htmlEl = makeEl({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
  const styleEl = makeEl({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
  const fakeDoc = {
    documentElement: htmlEl,
    head: { appendChild() {} },
    body: null,
    getElementById(id) { return id === 'agy-optical-style' ? styleEl : null; },
    createElement() { return styleEl; },
    querySelectorAll(sel) {
      if (sel.includes('.surface-composer')) return [composer];
      return [];
    },
    querySelector() { return null; },
    addEventListener(t, fn) { docListeners.set(t, fn); },
    removeEventListener(t, fn) { if (docListeners.get(t) === fn) docListeners.delete(t); },
  };

  globalThis.document = fakeDoc;
  try {
    const engine = createOpticalThemeEngine();
    // Calling refreshPointer while disabled must not cache coordinates.
    engine.refreshPointer({ x: 150, y: 250 });
    engine.apply({
      opticalLightTheme: 'crystal',
      opticalDarkTheme: 'obsidian',
      opticalPrismRim: true,
      opticalGlass: true,
      opticalMotion: false,
      opticalCodeTools: false,
    });
    engine.refreshPointer(null);
    assert.equal(composer.getAttribute('data-agy-opt-near'), null);

    // Explicit refreshPointer updates CSS variables and dispose cleans --agy-px / --agy-py.
    engine.refreshPointer({ x: 140, y: 240 });
    assert.equal(composer.getAttribute('data-agy-opt-near'), '1');
    assert.equal(composer.style.getPropertyValue('--agy-px'), '40px');
    assert.equal(composer.style.getPropertyValue('--agy-py'), '40px');
    assert.equal(composer.style.getPropertyValue('--agy-near-alpha'), '1.000');

    // Visibility hidden puts animations to sleep and cleans up on dispose
    assert.equal(htmlEl.dataset.agyOptHidden, '0');
    fakeDoc.hidden = true;
    docListeners.get('visibilitychange')?.();
    assert.equal(htmlEl.dataset.agyOptHidden, '1');
    fakeDoc.hidden = false;
    docListeners.get('visibilitychange')?.();
    assert.equal(htmlEl.dataset.agyOptHidden, '0');

    engine.dispose();
    assert.equal(htmlEl.dataset.agyOptHidden, undefined);
    assert.equal(composer.getAttribute('data-agy-opt-near'), null);
    assert.equal(composer.style.getPropertyValue('--agy-near-alpha'), '0');
    assert.equal(composer.style.getPropertyValue('--agy-px'), '');
    assert.equal(composer.style.getPropertyValue('--agy-py'), '');
    assert.equal(docListeners.size, 0);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('repeated optical engine.apply calls with unchanged prefs perform zero redundant dataset writes', () => {
  const prevDoc = globalThis.document;
  let attrWrites = 0;
  const datasetBacking = {};
  const datasetProxy = new Proxy(datasetBacking, {
    set(target, prop, value) {
      attrWrites++;
      target[prop] = String(value);
      return true;
    },
    deleteProperty(target, prop) {
      delete target[prop];
      return true;
    },
  });
  const htmlEl = { dataset: datasetProxy };
  const styleEl = { id: 'agy-optical-style', textContent: '', remove() {} };
  const fakeDoc = {
    hidden: false,
    documentElement: htmlEl,
    head: { appendChild() {} },
    body: null,
    getElementById(id) { return id === 'agy-optical-style' ? styleEl : null; },
    createElement() { return styleEl; },
    querySelectorAll() { return []; },
    querySelector() { return null; },
    addEventListener() {},
    removeEventListener() {},
  };

  globalThis.document = fakeDoc;
  try {
    const engine = createOpticalThemeEngine();
    const prefs = {
      opticalLightTheme: 'crystal',
      opticalDarkTheme: 'obsidian',
      opticalPrismRim: false,
      opticalGlass: true,
      opticalMotion: false,
      opticalCodeTools: false,
    };
    engine.apply(prefs);
    assert.ok(attrWrites > 0);
    attrWrites = 0;
    for (let i = 0; i < 5; i++) engine.apply(prefs);
    assert.equal(attrWrites, 0, 'repeated idle apply() must not rewrite html.dataset attributes');
    engine.dispose();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('code block header hidden on first apply becomes sticky once visible', () => {
  const prevDoc = globalThis.document;
  const node = () => ({
    attrs: {},
    dataset: {},
    style: {},
    children: [],
    classList: { contains: () => false },
    hasAttribute(k) { return k in this.attrs; },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    appendChild(el) { this.children.push(el); },
    insertAdjacentElement() {},
    addEventListener() {},
    remove() {},
  });
  let height = 0;
  const header = Object.assign(node(), { getBoundingClientRect: () => ({ height }) });
  const pre = Object.assign(node(), { textContent: 'line\n'.repeat(42), closest: () => null, previousElementSibling: header });
  const styleEl = node();
  const htmlEl = node();
  globalThis.document = {
    hidden: false,
    documentElement: htmlEl,
    head: node(),
    body: null,
    getElementById: (id) => (id === 'agy-optical-style' ? styleEl : null),
    createElement: () => node(),
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === 'pre' ? [pre] : []),
    addEventListener() {},
    removeEventListener() {},
  };
  try {
    const engine = createOpticalThemeEngine();
    const prefs = { opticalCodeTools: true, opticalPrismRim: false, opticalMotion: false };
    engine.apply(prefs);
    assert.equal(pre.hasAttribute('data-agy-opt-code-bound'), true);
    assert.equal(header.hasAttribute('data-agy-opt-sticky-head'), false);
    height = 28;
    engine.apply(prefs);
    assert.equal(header.hasAttribute('data-agy-opt-sticky-head'), true);

    // Resizing an already-checked header from >64px down to 28px also promotes it
    const tallHeader = Object.assign(node(), { getBoundingClientRect: () => ({ height: tallHeight }) });
    let tallHeight = 72;
    const pre2 = Object.assign(node(), { textContent: 'line\n'.repeat(42), closest: () => null, previousElementSibling: tallHeader });
    const origAll = globalThis.document.querySelectorAll;
    globalThis.document.querySelectorAll = (sel) => (sel === 'pre' ? [pre, pre2] : []);
    try {
      engine.apply(prefs);
      assert.equal(tallHeader.hasAttribute('data-agy-opt-sticky-head'), false);
      tallHeight = 28;
      engine.apply(prefs);
      assert.equal(tallHeader.hasAttribute('data-agy-opt-sticky-head'), true);
    } finally {
      globalThis.document.querySelectorAll = origAll;
    }
    engine.dispose();
  } finally {
    globalThis.document = prevDoc;
  }
});

test('queued-card prism halo tracks card geometry, borders, ResizeObserver/MutationObserver, zero-size recovery, and stationary pointer', () => {
  const prevDoc = globalThis.document;
  const prevRO = globalThis.ResizeObserver;
  const prevMO = globalThis.MutationObserver;
  let styleWrites = 0;
  let attrWrites = 0;
  let queuedRectReads = 0;
  let parentRectReads = 0;
  const docListeners = new Map();
  let roInstances = [];
  let moInstance = null;

  globalThis.ResizeObserver = class {
    constructor(cb) {
      this.cb = cb;
      this.observed = [];
      this.disconnected = false;
      roInstances.push(this);
    }
    observe(el) { this.observed.push(el); }
    disconnect() { this.disconnected = true; }
  };
  globalThis.MutationObserver = class {
    constructor(cb) {
      this.cb = cb;
      moInstance = this;
    }
    observe() {}
    disconnect() {}
  };

  const makeTrackedEl = (rectGetter, opts = {}) => {
    const attrs = new Map();
    const styles = new Map();
    return {
      dataset: {},
      clientTop: opts.clientTop || 0,
      clientLeft: opts.clientLeft || 0,
      childElementCount: opts.childElementCount ?? 1,
      style: {
        setProperty(k, v) { styleWrites++; styles.set(k, String(v)); },
        getPropertyValue(k) { return styles.get(k) || ''; },
        removeProperty(k) { styles.delete(k); },
      },
      setAttribute(k, v) { attrWrites++; attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      getBoundingClientRect() { opts.onRead?.(); return rectGetter(); },
      matches(sel) { return Boolean(opts.matchFn?.(sel)); },
      remove() {},
    };
  };

  let pRect = { left: 100, top: 500, right: 868, bottom: 700, width: 768, height: 200 };
  let qRect = { left: 101, top: 626, right: 869, bottom: 702, width: 768, height: 76 };
  let hasQueuedCard = true;

  const hiddenIfEmpty = makeTrackedEl(() => pRect, {
    clientTop: 2,
    clientLeft: 1,
    childElementCount: 2,
    onRead: () => { parentRectReads++; },
  });
  const queuedCard = makeTrackedEl(() => qRect, {
    matchFn: (sel) => sel.includes('queued-messages-card'),
    onRead: () => { queuedRectReads++; },
  });
  queuedCard.parentElement = hiddenIfEmpty;
  const htmlEl = makeTrackedEl(() => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }));
  const styleEl = makeTrackedEl(() => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }));

  globalThis.document = {
    hidden: false,
    documentElement: htmlEl,
    head: { appendChild() {} },
    body: { tagName: 'BODY' },
    getElementById(id) { return id === 'agy-optical-style' ? styleEl : null; },
    createElement() { return styleEl; },
    querySelector(sel) {
      if (hasQueuedCard && sel.includes('queued-messages-card')) return queuedCard;
      return null;
    },
    querySelectorAll(sel) {
      if (hasQueuedCard && sel.includes('queued-messages-card')) return [queuedCard];
      return [];
    },
    addEventListener(t, fn) { docListeners.set(t, fn); },
    removeEventListener(t, fn) { if (docListeners.get(t) === fn) docListeners.delete(t); },
  };

  try {
    const engine = createOpticalThemeEngine();
    const prefs = {
      opticalLightTheme: 'crystal',
      opticalDarkTheme: 'obsidian',
      opticalPrismRim: true,
      opticalGlass: true,
      opticalMotion: false,
      opticalCodeTools: false,
    };
    engine.apply(prefs);
    assert.equal(htmlEl.dataset.agyOptHasQueue, '1');
    // Border subtraction: (626-500-2)=124px, (101-100-1)=0px
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-top'), '124px');
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-left'), '0px');
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-width'), '768px');
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-height'), '76px');
    assert.equal(hiddenIfEmpty.getAttribute('data-agy-opt-q-ready'), '1');
    assert.equal(roInstances.length, 1);
    assert.deepEqual(roInstances[0].observed, [hiddenIfEmpty, queuedCard]);

    // Repeated apply with unchanged geometry must perform zero extra writes
    styleWrites = 0;
    attrWrites = 0;
    engine.apply(prefs);
    engine.apply(prefs);
    assert.equal(styleWrites, 0);
    assert.equal(attrWrites, 0);

    // 50 unrelated streaming characterData mutations must NOT invoke getBoundingClientRect()
    queuedRectReads = 0;
    parentRectReads = 0;
    for (let i = 0; i < 50; i++) moInstance.cb([]);
    assert.equal(queuedRectReads, 0);
    assert.equal(parentRectReads, 0);

    // Move pointer over card (clientY=646 => 20px inside qCard), then collapse banner via ResizeObserver
    docListeners.get('pointermove')({ clientX: 201, clientY: 646 });
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-py'), '20px');

    pRect = { left: 100, top: 500, right: 868, bottom: 578, width: 768, height: 78 };
    qRect = { left: 101, top: 502, right: 869, bottom: 578, width: 768, height: 76 };
    hiddenIfEmpty.childElementCount = 1;
    roInstances[0].cb();
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-top'), '0px');
    // Stationary pointer at clientY=646 is now (646 - 502) = 144px relative to shifted card!
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-py'), '144px');

    // Zero-sized queued card clears geometry & ready state, drops agyOptHasQueue to 0, then recovers via RO
    qRect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
    roInstances[0].cb();
    assert.equal(htmlEl.dataset.agyOptHasQueue, '0');
    assert.equal(hiddenIfEmpty.getAttribute('data-agy-opt-q-ready'), null);
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-height'), '');

    qRect = { left: 101, top: 502, right: 869, bottom: 578, width: 768, height: 76 };
    roInstances[0].cb();
    assert.equal(htmlEl.dataset.agyOptHasQueue, '1');
    assert.equal(hiddenIfEmpty.getAttribute('data-agy-opt-q-ready'), '1');

    // Removing the queued card clears --agy-q-*, pointer vars, and data-agy-opt-q-ready
    hasQueuedCard = false;
    moInstance.cb([]);
    assert.equal(htmlEl.dataset.agyOptHasQueue, '0');
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-top'), '');
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-px'), '');
    assert.equal(hiddenIfEmpty.getAttribute('data-agy-opt-q-ready'), null);
    assert.equal(roInstances[0].disconnected, true);

    // Re-adding queued card and calling dispose() also cleans everything up
    hasQueuedCard = true;
    engine.apply(prefs);
    assert.equal(hiddenIfEmpty.getAttribute('data-agy-opt-q-ready'), '1');
    engine.dispose();
    assert.equal(hiddenIfEmpty.style.getPropertyValue('--agy-q-top'), '');
    assert.equal(hiddenIfEmpty.getAttribute('data-agy-opt-q-ready'), null);
    assert.equal(roInstances.at(-1).disconnected, true);
  } finally {
    globalThis.document = prevDoc;
    globalThis.ResizeObserver = prevRO;
    globalThis.MutationObserver = prevMO;
  }
});
