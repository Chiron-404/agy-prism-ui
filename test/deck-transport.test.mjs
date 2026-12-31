import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDeckInjector, buildRuntimeBundle, resolveHeatmapNavPlacement, createPdfMeasureTextGuard, DECK_DOM_VERSION } from '../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs';
import { buildDeckLensCss } from '../agy-prism-ui/sidecars/agy_prism_ui/deck/lens_styles.mjs';
import { DEFAULT_SETTINGS } from '../agy-prism-ui/sidecars/agy_prism_ui/settings.mjs';
import { createOverviewRenderer, OVERVIEW_UI_VERSION, getOverviewRendererScript } from '../agy-prism-ui/sidecars/agy_prism_ui/overview_ui.mjs';
import { createPresentation, PRESENTATION_VERSION, getPresentationScript } from '../agy-prism-ui/sidecars/agy_prism_ui/ui.mjs';
import { UI_HTML, UI_VERSION } from '../agy-prism-ui/sidecars/agy_prism_ui/server.mjs';

test('CDP installs code once, skips unchanged payloads, updates on navigation, and releases closed pages', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cdp-'));
  const file = join(dir, 'port'); writeFileSync(file, '12345\n');
  const originals = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket, now: Date.now };
  const owner = Date.now(), hash = buildRuntimeBundle(owner).hash;
  let now = owner, installed = false, path = '/', pageExists = true, hasFooter = true, inspections = 0, injections = 0, pushes = 0, lists = 0, next = { contextTokens: 100 };
  const connections = [];
  class FakeSocket {
    constructor() { this.readyState = 0; connections.push(this); queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    send(raw) {
      const { id, params: { expression } } = JSON.parse(raw);
      let value;
      if (expression.includes('function installRuntime')) { injections++; installed = true; value = true; }
      else if (expression.includes('.readState(')) value = installed ? { owner, hash, path, hasFooter } : null;
      else if (expression.includes('.apply(')) { pushes++; value = true; }
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value } } }) }));
    }
    close() { if (this.readyState === 3) return; this.readyState = 3; queueMicrotask(() => this.onclose?.()); }
  }
  globalThis.WebSocket = FakeSocket;
  Date.now = () => now;
  globalThis.fetch = async () => { lists++; return { ok: true, json: async () => pageExists ? [{ id: 'page', type: 'page', url: 'https://127.0.0.1:5351/', webSocketDebuggerUrl: 'ws://test' }] : [] }; };
  let injector;
  try {
    injector = startDeckInjector(async () => { inspections++; return next; }, { portFile: file, instanceTs: owner });
    await injector.tick(); assert.equal(injections, 1); assert.equal(pushes, 1);
    await injector.tick(); assert.equal(injections, 1); assert.equal(pushes, 1); assert.equal(lists, 1);
    const count = inspections; hasFooter = false; await injector.tick(); assert.equal(inspections, count, 'Non-composer windows must not change the selected conversation'); hasFooter = true;
    next = { contextTokens: 200 }; await injector.tick(); assert.equal(pushes, 2);
    path = '/c/00000000-0000-0000-0000-000000000000'; await injector.tick(); assert.equal(pushes, 3);
    now += 5000; pageExists = false; await injector.tick(); assert.equal(connections[0].readyState, 3);
    pageExists = true; installed = false; now += 5000; await injector.tick(); assert.equal(injections, 2);
    // Closing a socket must flush its pending evaluation instead of waiting 3s.
    connections.at(-1).send = function () { this.close(); };
    let timeout;
    try { await Promise.race([injector.tick(), new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Pending evaluation was not released')), 300); })]); }
    finally { clearTimeout(timeout); }
  } finally {
    await injector?.stop();
    globalThis.fetch = originals.fetch; globalThis.WebSocket = originals.WebSocket; Date.now = originals.now;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lens overflow priority keeps token speed visible ahead of context and weekly quota', () => {
  const { code } = buildRuntimeBundle(1);
  assert.ok(code.includes('dk-hide-ctx-metric'));
  assert.ok(code.includes("const ctxHideCls = !pillSpeed.hidden ? 'dk-hide-ctx-metric' : 'dk-hide-cval';"));
  assert.ok(!code.includes("!mode.classes.includes('dk-hide-speed') ? ['dk-hide-speed', ...mode.classes]"));
});

test('Insights nav button preserves hover feedback, mutually exclusive active state, and escapes flex-row wrappers', () => {
  const { code } = buildRuntimeBundle(1);
  assert.ok(code.includes('HM_NAV_IDLE_CLS'));
  assert.ok(code.includes('HM_NAV_ACTIVE_CLS'));
  assert.ok(code.includes('gap-2 px-2.5 rounded-lg py-1.5'));
  assert.ok(code.includes('bg-transparent text-foreground hover:bg-sidebar-muted'));
  assert.ok(code.includes('stroke-width="1.55"'));
  assert.ok(code.includes("navBtn.dataset.iconVer !== HM_NAV_ICON_VER"));
  assert.ok(code.includes('bindOpticalTooltips'));
  assert.ok(code.includes('OPTICAL_TOOLTIP_CSS'));
  assert.ok(code.includes('shrink-0 w-full'));
  assert.ok(!code.includes('flex-grow w-full'));
  assert.ok(code.includes('dataset.agyHmOpen'));
  assert.ok(!code.includes('.replace(/\\bbg-sidebar-muted\\b/g'));

  // Simulate Antigravity 2.38.0 sidebar where Plugins is inside a flex-row wrapper
  // nested under the vertical [data-testid="sidebar-navigation-items"] list.
  const makeNode = (tag, { id = '', attrs = {}, text = '', style = { display: 'flex', flexDirection: 'column' } } = {}) => {
    const node = {
      tagName: tag.toUpperCase(),
      id,
      attrs,
      textContent: text,
      style,
      parentElement: null,
      children: [],
      getAttribute(k) { return this.attrs[k] ?? null; },
      append(...kids) {
        for (const k of kids) {
          k.parentElement = this;
          this.children.push(k);
        }
      },
      contains(target) {
        let cur = target;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (sel.includes('a') && c.tagName === 'A') out.push(c);
            else if (sel.includes('button') && c.tagName === 'BUTTON') out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
      querySelector(sel) {
        if (sel === '[data-testid="sidebar-navigation-items"]') {
          const findAttr = (n) => {
            for (const c of n.children) {
              if (c.getAttribute('data-testid') === 'sidebar-navigation-items') return c;
              const hit = findAttr(c);
              if (hit) return hit;
            }
            return null;
          };
          return findAttr(this);
        }
        return this.querySelectorAll(sel)[0] || null;
      },
    };
    return node;
  };

  const body = makeNode('body');
  const navList = makeNode('div', { attrs: { 'data-testid': 'sidebar-navigation-items' }, style: { display: 'flex', flexDirection: 'column' } });
  const newChat = makeNode('button', { text: 'New Conversation' });
  const automations = makeNode('a', { attrs: { href: '/automations' }, text: 'Automations' });
  const rowWrapper = makeNode('div', { style: { display: 'flex', flexDirection: 'row' } });
  const pluginsAnchor = makeNode('a', { attrs: { href: '/customizations' }, text: 'Plugins' });
  rowWrapper.append(pluginsAnchor);
  navList.append(newChat, automations, rowWrapper);
  body.append(navList);

  const doc = {
    body,
    documentElement: body,
    querySelector: (sel) => body.querySelector(sel),
    querySelectorAll: (sel) => body.querySelectorAll(sel),
  };
  const placed = resolveHeatmapNavPlacement(doc, (el) => el.style);
  assert.equal(placed.cust, pluginsAnchor);
  assert.equal(placed.navParent, navList);
  assert.equal(placed.anchorRow, rowWrapper);

  // Also climbs out of a single-item column wrapper inside navList
  const innerWrap = makeNode('div', { style: { display: 'flex', flexDirection: 'column' } });
  const row2 = makeNode('div', { style: { display: 'flex', flexDirection: 'row' } });
  const pluginsV2 = makeNode('a', { attrs: { href: '/plugins' }, text: 'Plugins' });
  row2.append(pluginsV2);
  innerWrap.append(row2);
  navList.children = [newChat, automations, innerWrap];
  innerWrap.parentElement = navList;
  const placedNested = resolveHeatmapNavPlacement(doc, (el) => el.style);
  assert.equal(placedNested.navParent, navList);
  assert.equal(placedNested.anchorRow, innerWrap);

  // Transient frame when Plugins disappears keeps navParent on navList
  navList.children = [newChat, automations];
  const fallback = resolveHeatmapNavPlacement(doc, (el) => el.style);
  assert.equal(fallback.cust, null);
  assert.equal(fallback.navParent, navList);
  assert.equal(fallback.anchorRow, automations);
});

test('context lens pins on click, expands to Overview telemetry via top-right button, and renders compaction marker', () => {
  const { code } = buildRuntimeBundle(1);
  assert.ok(code.includes('__agyPrismHostSelectors'));
  assert.ok(code.includes('pill.left + (pill.width - width) / 2'));
  assert.ok(code.includes('openOverviewTelemetry'));
  assert.ok(code.includes('btnOpenOverview'));
  assert.ok(code.includes('openOverviewTelemetry?.({ forceOpen: true })'));
  assert.ok(code.includes('!opts?.forceOpen && isOvOpen && overviewExpanded'));
  assert.ok(!code.includes("if (grp.dataset.el === 'grpCtx')"));
  assert.ok(code.includes('dk-track-fill'));
  assert.ok(code.includes('dk-compact-mark'));
  assert.ok(code.includes('agy-overview-telemetry-host'));
  assert.ok(code.includes('toggle-overview-panel'));
  assert.ok(code.includes('overview-panel'));
  assert.ok(code.includes('__agyPrismOverviewUI'));
  assert.ok(!code.includes('openPrismSidebar'));
  assert.ok(!code.includes('agy-prism-ui:select-view'));
  assert.ok(!code.includes('data-agy-prism-silent-menu'));
  assert.ok(!UI_HTML.includes('agy-prism-ui:select-view'));
  assert.ok(UI_HTML.includes('progress-track-fill'));
  assert.ok(UI_HTML.includes('id="compact-mark"'));
  assert.ok(UI_HTML.includes('id="subagents-root"'));

  const overview = createOverviewRenderer();
  assert.match(OVERVIEW_UI_VERSION, /^[0-9a-f]{12}$/);
  assert.equal(overview.version, OVERVIEW_UI_VERSION);
  assert.ok(getOverviewRendererScript().includes(`version !== ${JSON.stringify(OVERVIEW_UI_VERSION)}`));
  assert.match(DECK_DOM_VERSION, /^[0-9a-f]{12}$/);
  assert.ok(code.includes(`const DECK_DOM_VERSION=${JSON.stringify(DECK_DOM_VERSION)};`));
  assert.ok(code.includes("root.getAttribute('data-deck-ver') !== DECK_DOM_VERSION"));
  const ovSrc = createOverviewRenderer.toString();
  assert.ok(ovSrc.includes('ov-context-card'));
  assert.ok(ovSrc.includes('ov-subagents-root'));
  assert.ok(ovSrc.includes('ov-history-root'));
  assert.ok(code.includes('navigateToConversation'));
  assert.ok(code.includes('resolveActiveStepModel'));
  assert.ok(code.includes('data-phase="subagent"'));
  assert.ok(ovSrc.includes('progress-track-fill'));
  assert.ok(ovSrc.includes('ov-compact-mark'));
  assert.ok(ovSrc.includes('contain: inline-size'));
  assert.ok(ovSrc.includes("titleEl.textContent = 'Telemetry'"));
  assert.ok(!ovSrc.includes('会话遥测'));
  assert.ok(!ovSrc.includes('aria-expanded="true"] .ov-title'));
  assert.ok(!/\.ov-head:hover\s*\{\s*background:/.test(ovSrc));
  assert.match(ovSrc, /\.ov-head:hover\s+\.ov-title,\s*\.ov-head:focus-visible\s+\.ov-title\s*\{\s*opacity:\s*1;\s*\}/);
  assert.match(ovSrc, /@media\s*\(hover:\s*hover\)\s*\{\s*\.ov-chev\s*\{\s*opacity:\s*0;\s*\}\s*\}/);
  assert.ok(ovSrc.includes('transform: rotate(90deg);'));
  assert.ok(!/\.ov-chev\s*\{[^}]*margin-left:\s*auto/.test(ovSrc));
  assert.ok(!ovSrc.includes('@media (min-width: 360px)'));
  assert.ok(code.includes("host.style.contain = 'inline-size'"));
  assert.ok(!code.includes('width: min(404px'));
  assert.ok(!code.includes('.animate-overview-panel:has(#agy-overview-telemetry-host[data-expanded="true"])'));
  assert.ok(code.includes('if(globalThis.__agyPrismDeck){try{globalThis.__agyPrismDeck.dispose();}catch{}}'));
  assert.ok(!ovSrc.includes('quota-bucket'));
  assert.ok(!ovSrc.includes('quota-root'));
  assert.ok(!ovSrc.includes('quotaGroups'));
  assert.ok(createPresentation);
});

test('toView renders --% for null quota remainingFraction, computes compactMarkPct, and drops unused context fields', async () => {
  const { toView } = await import('../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs');
  const view = toView({
    contextTokens: 108_000,
    maxContextTokens: 1_000_000,
    compactionThresholdTokens: 512_000,
    quotaGroups: [{ displayName: 'Gemini', buckets: [{ window: '5h', remainingFraction: null }] }],
  });
  assert.equal(view.compactMarkPct, 51.2);
  assert.equal(toView({ contextTokens: 1000, maxContextTokens: 1_000_000, compactionThresholdTokens: 840_000 }).compactMarkPct, 84);
  assert.equal(toView({ contextTokens: 1000, maxContextTokens: 200_000, compactionThresholdTokens: 200_000 }).compactMarkPct, null);
  assert.equal(toView({ contextTokens: 1000, maxContextTokens: 1_000_000 }).compactMarkPct, null);
  const est = { modelKey: 'gemini-4-neon', modelLabel: 'Gemini 4 Neon', family: 'gemini', probs: [0.98, 0.9, 0.85, 0.8, 0.72, 0.65, 0.55, 0.45, 0.02], warnSec: 600, coldSec: 3600, totalSamples: 42, crossMinSamples: 20, source: 'learned' };
  const estView = toView({ contextTokens: 1000, maxContextTokens: 1_000_000, cacheEstimate: est });
  assert.equal(estView.cache.cacheEstimate.modelKey, 'gemini-4-neon');
  assert.equal(view.quotaSummaryGroups[0].q5h, '--%');
  assert.ok(view.quotaHtml.includes('dk-q-pct notranslate" translate="no">--%</span>'));
  assert.equal('usedPctText' in view, false);
  assert.equal('valRead' in view, false);
});

test('Overview turn & request history rows hide details until expanded, preserve tooltip, and reset across conversations', () => {
  const ui = createPresentation();
  assert.match(PRESENTATION_VERSION, /^[0-9a-f]{12}$/);
  assert.equal(ui.version, PRESENTATION_VERSION);
  assert.ok(getPresentationScript().includes(`version !== ${JSON.stringify(PRESENTATION_VERSION)}`));
  assert.equal(ui.localeWidthClass('en'), 'wide');
  assert.equal(ui.localeWidthClass('ja'), 'wide');
  assert.equal(ui.localeWidthClass('zh-CN'), 'compact');
  const { code } = buildRuntimeBundle(1);
  assert.ok(code.includes('--dk-ctx-pop-width'));
  assert.ok(code.includes('data-lang-width="wide"'));
  assert.ok(code.includes('display: flex; flex-wrap: wrap; justify-content: space-between;'));
  assert.ok(code.includes('[data-history-row="session"] > [data-i18n="sessionTotal"] { display: none; }'));
  const labels = ui.dictionaries['zh-CN'];
  const history = {
    summary: { turnCount: 1, requestCount: 12, totalSessionTokens: 450000, compactionCount: 0, avgTps: 109.2, avgStreamTps: 215.5, peakTps: 215.5, peakContextTokens: 422000 },
    requests: [{ requestIndex: 0, contextTokens: 422000, tps: 109.2, ttft: 5.5, duration: 10.2, thinking: 11800, reply: 25000, modelShort: 'Hydrogen', modelEffort: 'High', modelPhase: 'execute' }],
    turns: [{ turnNumber: 45, state: 'done', duration: 536, requestCount: 24, thinking: 11800, write: 25400, avgTps: 109.2, avgStreamTps: 215.5, modelsUsed: [{ phase: 'plan', shortName: 'Neon', isOrchestrator: true }, { phase: 'execute', shortName: 'Hydrogen', isOrchestrator: true }] }],
  };

  let html = '';
  let turnBtns = [];
  let reqBtns = [];
  let turnDetails = new Map();
  let reqDetails = new Map();
  const makeBtn = (m) => {
    const attrs = m[1] + ' ' + m[3];
    const expandedMatch = /aria-expanded="(true|false)"/.exec(attrs);
    const titleMatch = /title="([^"]*)"/.exec(attrs);
    const listeners = {};
    return {
      dataset: { histTurn: m[2], histReq: m[2] },
      innerHtml: m[4],
      title: titleMatch ? titleMatch[1] : '',
      attrs: { 'aria-expanded': expandedMatch ? expandedMatch[1] : 'false' },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      addEventListener(ev, fn) { listeners[ev] = fn; },
      click() { listeners.click?.(); },
    };
  };
  const container = {
    hidden: false,
    _renderKey: '',
    get innerHTML() { return html; },
    set innerHTML(val) {
      html = val;
      turnBtns = [...val.matchAll(/<button([^>]*)data-hist-turn="(\d+)"([^>]*)>([\s\S]*?)<\/button>/g)].map(makeBtn);
      reqBtns = [...val.matchAll(/<button([^>]*)data-hist-req="(\d+)"([^>]*)>([\s\S]*?)<\/button>/g)].map(makeBtn);
      turnDetails = new Map();
      for (const m of val.matchAll(/<div class="hist-turn-detail" data-hist-turn-detail="(\d+)"([^>]*)>([\s\S]*?)<\/div>\s*<\/div>/g)) {
        turnDetails.set(m[1], { hidden: /\bhidden\b/.test(m[2]), html: m[3] });
      }
      reqDetails = new Map();
      for (const m of val.matchAll(/<div class="hist-turn-detail" data-hist-req-detail="(\d+)"([^>]*)>([\s\S]*?)<\/div>\s*<\/div>/g)) {
        reqDetails.set(m[1], { hidden: /\bhidden\b/.test(m[2]), html: m[3] });
      }
    },
    replaceChildren() {},
    querySelector(sel) {
      const tm = /^\[data-hist-turn-detail="(\d+)"\]$/.exec(sel);
      if (tm) return turnDetails.get(tm[1]) || null;
      const rm = /^\[data-hist-req-detail="(\d+)"\]$/.exec(sel);
      if (rm) return reqDetails.get(rm[1]) || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-hist-turn]') return turnBtns;
      if (sel === '[data-hist-req]') return reqBtns;
      return [];
    },
  };

  ui.renderSidebarHistory(container, history, 1000000, labels, Date.now(), '/c/conv-a');
  assert.equal(turnBtns.length, 1);
  assert.ok(!turnBtns[0].innerHtml.includes(labels.think));
  assert.ok(!turnBtns[0].innerHtml.includes(labels.write));
  assert.ok(turnBtns[0].title.includes(labels.think));
  assert.ok(turnBtns[0].title.includes(labels.write));

  const detail = turnDetails.get('45');
  assert.equal(detail.hidden, true);
  assert.ok(detail.html.includes(labels.think));
  assert.ok(detail.html.includes(labels.write));

  turnBtns[0].click();
  assert.equal(turnBtns[0].getAttribute('aria-expanded'), 'true');
  assert.equal(detail.hidden, false);
  const keyAfterOpen = container._renderKey;
  assert.ok(keyAfterOpen.includes('/c/conv-a'));

  ui.renderSidebarHistory(container, history, 1000000, labels, Date.now(), '/c/conv-b');
  assert.equal(turnBtns[0].getAttribute('aria-expanded'), 'false');
  assert.equal(turnDetails.get('45').hidden, true);

  container._histTab = 'requests';
  ui.renderSidebarHistory(container, history, 1000000, labels, Date.now(), '/c/conv-b');
  assert.equal(reqBtns.length, 1);
  assert.ok(reqBtns[0].innerHtml.includes('#1'));
  assert.ok(reqBtns[0].innerHtml.includes('Hydrogen·High'));
  assert.ok(reqBtns[0].innerHtml.includes('422K'));
  assert.ok(reqBtns[0].innerHtml.includes('109.2 tok/s'));
  assert.ok(!reqBtns[0].innerHtml.includes(labels.thinkShort));
  assert.ok(reqBtns[0].title.includes(labels.think));
  assert.ok(reqBtns[0].title.includes(labels.reply));

  const reqDetail = reqDetails.get('0');
  assert.equal(reqDetail.hidden, true);
  assert.ok(reqDetail.html.includes(labels.think));
  assert.ok(reqDetail.html.includes(labels.reply));
  assert.ok(reqDetail.html.includes('TTFT'));

  reqBtns[0].click();
  assert.equal(reqBtns[0].getAttribute('aria-expanded'), 'true');
  assert.equal(reqDetail.hidden, false);

  reqBtns[0].click();
  assert.equal(reqBtns[0].getAttribute('aria-expanded'), 'false');
  assert.equal(reqDetail.hidden, true);
});

test('deck injector elevates composer ancestor stacking context while popovers are open and cleans up on release', () => {
  const { code } = buildRuntimeBundle(1);
  assert.ok(code.includes('data-agy-dk-elevated'));
  assert.ok(code.includes('z-index: 9999 !important'));
  assert.ok(code.includes('clearElevation'));
  assert.ok(code.includes('_elevatedAncestors'));
});

test('context overload coloring covers sidebar, overview (including collapsed), and deck popover', () => {
  assert.ok(UI_HTML.includes('body[data-context-tone="warning"] #used-pct'));
  assert.ok(UI_HTML.includes('body[data-context-tone="error"] #used-pct'));
  assert.match(UI_VERSION, /^[0-9a-f]{12}$/);
  const uiVersionCheck = UI_HTML.match(/d\.uiVersion !== "([0-9a-f]{12})"/)?.[1];
  assert.equal(uiVersionCheck, UI_VERSION);
  assert.ok(UI_HTML.includes('color-scheme: light;'));
  assert.ok(UI_HTML.includes('color-scheme: dark;'));

  const overview = createOverviewRenderer();
  const ovSrc = createOverviewRenderer.toString();
  assert.ok(ovSrc.includes('.ov-wrap[data-context-tone="warning"]'));
  assert.ok(ovSrc.includes('.ov-wrap[data-context-tone="error"]'));
  assert.ok(ovSrc.includes('wrap.dataset.contextTone'));
  assert.ok(ovSrc.includes('dotCachedEl._agyLastSvg !== cache.iconSvg'));

  const { code } = buildRuntimeBundle(1);
  assert.ok(code.includes('root._layoutSig === layoutSig'));
  assert.ok(code.includes('pillSpeed.dataset.motion'));
  assert.ok(code.includes('dotCached._agyLastSvg !== d.cacheIconSvg'));
  assert.ok(code.includes('quotaPop._agyLastHtml !== d.quotaHtml'));
  assert.ok(code.includes('if (navBtn.dataset.active !== nextActive) navBtn.dataset.active = nextActive;'));
  assert.ok(code.includes("if ('agyHmOpen' in document.documentElement.dataset)"));
  assert.ok(code.includes('[data-context-tone="warning"] [data-k="usedPctText"]'));
  assert.ok(code.includes('[data-context-tone="error"] [data-k="usedPctText"]'));

  // Verify collapsed Overview still receives data-context-tone when overloaded.
  let wrapNode = null;
  let badgeNode = { textContent: '' };
  let titleNode = { textContent: '' };
  let btnNode = { attrs: {}, getAttribute(k) { return this.attrs[k] ?? null; }, setAttribute(k, v) { this.attrs[k] = String(v); } };
  let bodyNode = { hidden: true };
  wrapNode = {
    dataset: { ovVer: OVERVIEW_UI_VERSION },
    style: { getPropertyValue: () => '', setProperty: () => {}, removeProperty: () => {} },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const shadow = {
    getElementById: (id) => ({ 'ov-telemetry-wrap': wrapNode, 'ov-toggle-btn': btnNode, 'ov-title': titleNode, 'ov-badge': badgeNode }[id] || null),
    querySelector: (sel) => sel === '[data-ov-body]' ? bodyNode : null,
    querySelectorAll: () => [],
  };
  const host = { shadowRoot: shadow, dataset: {} };
  const ok = overview.renderOverviewTelemetry(host, {
    contextTokens: 490_000,
    maxContextTokens: 1_000_000,
    compactionThresholdTokens: 512_000,
    prefs: { showContextWarnings: true, language: 'en' },
  }, { expanded: false, presentation: createPresentation() });
  assert.equal(ok, true);
  assert.equal(wrapNode.dataset.contextTone, 'error');
  assert.equal(badgeNode.textContent, '49%');

  // Verify Insights overlay clears stale appRegion, mirrors collapsed sidebar gap, and guards turn_ui tooltips cleanly.
  assert.ok(code.includes("if (pageHost.style.webkitAppRegion) pageHost.style.webkitAppRegion = '';"));
  assert.ok(code.includes("if (pageHost.style.appRegion) pageHost.style.appRegion = '';"));
  assert.ok(code.includes('--agy-hm-gap-left'));
  assert.ok(code.includes("removeProperty('--agy-hm-gap-left')"));
  assert.ok(code.includes("attributeFilter: ['data-sidebar-closed']"));
  assert.ok(code.includes('const isKeyboardClick = event.detail === 0;'));

  const pres = createPresentation();
  let tipVal = '';
  let tipAttr = null;
  let titleSetCalls = 0;
  let valSetCalls = 0;
  let metricVal = 'old';
  const metricNode = {
    dataset: { turnMetric: 'elapsed' },
    get textContent() { return metricVal; },
    set textContent(v) { metricVal = v; valSetCalls++; },
  };
  const rowNode = {
    dataset: { turnRow: 'elapsed' },
    hasAttribute: (k) => k === 'title' && Boolean(tipVal),
    getAttribute: (k) => (k === 'data-agy-tip' ? tipAttr : null),
    set title(v) { tipVal = v; titleSetCalls++; },
    get title() { return tipVal; },
  };
  const turnBlock = {
    hidden: true,
    querySelectorAll: (sel) => {
      if (sel === '[data-turn-metric]') return [metricNode];
      if (sel === '[data-turn-row]') return [rowNode];
      return [];
    },
  };
  const fakeRoot = { querySelectorAll: () => [turnBlock] };

  // First render sets values and title; simulate optical tooltip scrub moving title -> data-agy-tip.
  pres.renderTurnMetrics(fakeRoot, { duration: 5, requestCount: 1, write: 10, thinking: 5 }, pres.dictionaries.en, { showTurnMetrics: true });
  assert.equal(turnBlock.hidden, false);
  assert.equal(metricVal, '5s');
  assert.equal(valSetCalls, 1);
  assert.equal(titleSetCalls, 1);
  tipAttr = tipVal;
  tipVal = '';

  // Unchanged refresh after tooltip conversion performs zero writes.
  pres.renderTurnMetrics(fakeRoot, { duration: 5, requestCount: 1, write: 10, thinking: 5 }, pres.dictionaries.en, { showTurnMetrics: true });
  assert.equal(valSetCalls, 1);
  assert.equal(titleSetCalls, 1);

  // Changed metric value updates text without redundant title write; toggling visibility updates hidden.
  pres.renderTurnMetrics(fakeRoot, { duration: 9, requestCount: 1, write: 10, thinking: 5 }, pres.dictionaries.en, { showTurnMetrics: true });
  assert.equal(metricVal, '9s');
  assert.equal(valSetCalls, 2);
  assert.equal(titleSetCalls, 1);
  pres.renderTurnMetrics(fakeRoot, { duration: 9, requestCount: 1, write: 10, thinking: 5 }, pres.dictionaries.en, { showTurnMetrics: false });
  assert.equal(turnBlock.hidden, true);

  // Verify request failure popover is widened, selectable, smaller gray detail text, and drag-selection safe.
  assert.ok(code.includes('min(340px, var(--dk-pop-max-width'));
  assert.ok(code.includes('user-select: text'));
  assert.ok(code.includes('.dk-error-detail { font-size: 12px;'));
  assert.ok(code.includes('.dk-error-diagnostic { margin-top: 8px;'));
  assert.ok(code.includes('font-size: 11px;'));
  assert.ok(code.includes('_onOutsidePointerDown'));
});

function createDeckVmHarness({
  pathname = '/c/11111111-1111-1111-1111-111111111111',
  hasToggleBtn = true,
  hasOverviewPanel = false,
  toggleInitialPressed = 'false',
} = {}) {
  const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', 'ellipse', 'path', 'circle', 'polyline', 'rect', 'line']);
  const camelToData = (k) => 'data-' + String(k).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
  const dataToCamel = (attr) => attr.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());

  const splitTopLevel = (str, sepChar) => {
    const out = [];
    let cur = '';
    let bracket = 0;
    let paren = 0;
    let quote = '';
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (quote) {
        cur += ch;
        if (ch === quote && str[i - 1] !== '\\') quote = '';
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
      if (ch === '[') bracket++;
      else if (ch === ']' && bracket > 0) bracket--;
      else if (ch === '(') paren++;
      else if (ch === ')' && paren > 0) paren--;
      else if (ch === sepChar && bracket === 0 && paren === 0) {
        if (cur.trim()) out.push(cur.trim());
        cur = '';
        continue;
      }
      cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };

  const matchCompound = (el, compound, scopeEl) => {
    if (!el || el.nodeType !== 1) return false;
    let rest = compound.trim();
    if (!rest) return false;
    if (rest.startsWith('*')) rest = rest.slice(1);
    const tagMatch = /^([a-zA-Z][a-zA-Z0-9-]*)/.exec(rest);
    if (tagMatch) {
      if (el.tagName.toLowerCase() !== tagMatch[1].toLowerCase()) return false;
      rest = rest.slice(tagMatch[0].length);
    }
    while (rest.length > 0) {
      if (rest[0] === '#') {
        const m = /^#([A-Za-z0-9_-]+)/.exec(rest);
        if (!m || el.id !== m[1]) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '.') {
        const m = /^\.([A-Za-z0-9_-]+)/.exec(rest);
        if (!m || !el.classList.contains(m[1])) return false;
        rest = rest.slice(m[0].length);
      } else if (rest[0] === '[') {
        const end = rest.indexOf(']');
        if (end < 0) return false;
        const body = rest.slice(1, end).trim();
        rest = rest.slice(end + 1);
        const opMatch = /^([A-Za-z0-9_:-]+)\s*(\^=|\$=|\*=|=)?\s*(.*)$/.exec(body);
        if (!opMatch) return false;
        const attr = opMatch[1];
        const op = opMatch[2] || '';
        let expected = (opMatch[3] || '').trim();
        if ((expected.startsWith('"') && expected.endsWith('"')) || (expected.startsWith("'") && expected.endsWith("'"))) {
          expected = expected.slice(1, -1);
        }
        const actual = el.getAttribute(attr);
        if (!op) {
          if (!el.hasAttribute(attr)) return false;
        } else if (actual === null) {
          return false;
        } else if (op === '=' && actual !== expected) {
          return false;
        } else if (op === '^=' && !actual.startsWith(expected)) {
          return false;
        } else if (op === '$=' && !actual.endsWith(expected)) {
          return false;
        } else if (op === '*=' && !actual.includes(expected)) {
          return false;
        }
      } else if (rest.startsWith(':scope')) {
        if (el !== scopeEl) return false;
        rest = rest.slice(6);
      } else if (rest.startsWith(':first-child')) {
        const siblings = el.parentElement?.children;
        if (!siblings || siblings[0] !== el) return false;
        rest = rest.slice(12);
      } else if (rest.startsWith(':last-child')) {
        const siblings = el.parentElement?.children;
        if (!siblings || siblings[siblings.length - 1] !== el) return false;
        rest = rest.slice(11);
      } else if (rest.startsWith(':hover')) {
        if (!el._hover) return false;
        rest = rest.slice(6);
      } else if (rest.startsWith(':not(')) {
        let depth = 0;
        let closeIdx = -1;
        for (let i = 4; i < rest.length; i++) {
          if (rest[i] === '(') depth++;
          else if (rest[i] === ')') {
            depth--;
            if (depth === 0) { closeIdx = i; break; }
          }
        }
        if (closeIdx < 0) return false;
        const inner = rest.slice(5, closeIdx);
        rest = rest.slice(closeIdx + 1);
        if (splitTopLevel(inner, ',').some((sub) => matchCompound(el, sub, scopeEl))) return false;
      } else {
        return false;
      }
    }
    return true;
  };

  const tokenizeComplex = (branch) => {
    const tokens = [];
    let cur = '';
    let bracket = 0;
    let paren = 0;
    let quote = '';
    for (let i = 0; i < branch.length; i++) {
      const ch = branch[i];
      if (quote) {
        cur += ch;
        if (ch === quote && branch[i - 1] !== '\\') quote = '';
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
      if (ch === '[') bracket++;
      else if (ch === ']' && bracket > 0) bracket--;
      else if (ch === '(') paren++;
      else if (ch === ')' && paren > 0) paren--;
      else if (bracket === 0 && paren === 0 && (ch === '>' || /\s/.test(ch))) {
        if (cur) { tokens.push(cur); cur = ''; }
        if (ch === '>') {
          if (tokens[tokens.length - 1] === ' ') tokens.pop();
          if (tokens[tokens.length - 1] !== '>') tokens.push('>');
        } else if (tokens.length > 0 && tokens[tokens.length - 1] !== '>' && tokens[tokens.length - 1] !== ' ') {
          tokens.push(' ');
        }
        continue;
      }
      cur += ch;
    }
    if (cur) tokens.push(cur);
    if (tokens[tokens.length - 1] === ' ') tokens.pop();
    return tokens;
  };

  const matchComplex = (el, tokens, idx, scopeEl) => {
    if (idx < 0) return true;
    if (!matchCompound(el, tokens[idx], scopeEl)) return false;
    if (idx === 0) return true;
    const comb = tokens[idx - 1];
    if (comb === '>') {
      return el.parentElement ? matchComplex(el.parentElement, tokens, idx - 2, scopeEl) : false;
    }
    let anc = el.parentElement;
    while (anc) {
      if (matchComplex(anc, tokens, idx - 2, scopeEl)) return true;
      anc = anc.parentElement;
    }
    return false;
  };

  const matchesSelector = (el, selector, scopeEl = el) => {
    if (!el || el.nodeType !== 1 || !selector) return false;
    for (const branch of splitTopLevel(selector, ',')) {
      const tokens = tokenizeComplex(branch);
      if (tokens.length > 0 && matchComplex(el, tokens, tokens.length - 1, scopeEl)) return true;
    }
    return false;
  };

  let doc;
  const animations = [];
  const rafCallbacks = new Map();
  let nextRafId = 1;
  let totalRafScheduled = 0;
  const intervals = new Set();
  const intervalCallbacks = new Map();
  const timeouts = new Set();
  const docListeners = new Map();
  const winListeners = new Map();
  const activeMutationObservers = new Set();
  const activeResizeObservers = new Set();

  class MockSVGElement {}

  const createStyle = () => {
    const props = new Map();
    const target = {
      setProperty(k, v) {
        if (v == null || v === '') props.delete(k);
        else props.set(k, String(v));
      },
      getPropertyValue(k) { return props.get(k) || ''; },
      removeProperty(k) { const prev = props.get(k) || ''; props.delete(k); return prev; },
      get cssText() { return Array.from(props.entries()).map(([k, v]) => `${k}:${v}`).join(';'); },
      set cssText(val) {
        props.clear();
        for (const decl of String(val || '').split(';')) {
          const idx = decl.indexOf(':');
          if (idx > 0) props.set(decl.slice(0, idx).trim(), decl.slice(idx + 1).trim());
        }
      },
    };
    return new Proxy(target, {
      get(obj, prop) {
        if (prop in obj) {
          const v = obj[prop];
          return typeof v === 'function' ? v.bind(obj) : v;
        }
        return props.get(prop) || '';
      },
      set(obj, prop, value) {
        if (prop === 'cssText') { obj.cssText = value; return true; }
        if (value == null || value === '') props.delete(prop);
        else props.set(prop, String(value));
        return true;
      },
    });
  };

  const parseHtmlInto = (container, markup) => {
    container.children = [];
    container._ownText = '';
    const stack = [container];
    let i = 0;
    const len = markup.length;
    while (i < len) {
      if (markup.startsWith('<!--', i)) {
        const end = markup.indexOf('-->', i + 4);
        i = end < 0 ? len : end + 3;
        continue;
      }
      if (markup[i] === '<') {
        if (markup[i + 1] === '/') {
          const closeEnd = markup.indexOf('>', i + 2);
          if (closeEnd < 0) break;
          const closeTag = markup.slice(i + 2, closeEnd).trim().toLowerCase();
          for (let s = stack.length - 1; s > 0; s--) {
            if (stack[s].tagName.toLowerCase() === closeTag) {
              stack.length = s;
              break;
            }
          }
          i = closeEnd + 1;
          continue;
        }
        const tagEnd = markup.indexOf('>', i + 1);
        if (tagEnd < 0) break;
        const rawTag = markup.slice(i + 1, tagEnd);
        const selfClosing = rawTag.endsWith('/');
        const cleanTag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag.trim();
        const spaceIdx = cleanTag.search(/\s/);
        const tagName = (spaceIdx < 0 ? cleanTag : cleanTag.slice(0, spaceIdx)).toLowerCase();
        const attrStr = spaceIdx < 0 ? '' : cleanTag.slice(spaceIdx + 1);
        const el = doc.createElement(tagName);
        const attrRe = /([A-Za-z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
        let m;
        while ((m = attrRe.exec(attrStr)) !== null) {
          const rawVal = m[2] ?? m[3] ?? m[4] ?? '';
          const val = rawVal.replace(/&(quot|#39|lt|gt|amp);/g, (_, ent) => ({ quot: '"', '#39': "'", lt: '<', gt: '>', amp: '&' }[ent]));
          el.setAttribute(m[1], val);
        }
        stack[stack.length - 1].appendChild(el);
        i = tagEnd + 1;
        if (tagName === 'style' && !selfClosing) {
          const endStyle = markup.toLowerCase().indexOf('</style>', i);
          if (endStyle >= 0) {
            el._ownText = markup.slice(i, endStyle);
            i = endStyle + 8;
          }
        } else if (!selfClosing && !VOID_TAGS.has(tagName)) {
          stack.push(el);
        }
        continue;
      }
      const nextTag = markup.indexOf('<', i);
      const text = markup.slice(i, nextTag < 0 ? len : nextTag);
      if (text) stack[stack.length - 1]._ownText += text;
      i = nextTag < 0 ? len : nextTag;
    }
  };

  const makeNode = (tagName, isShadow = false) => {
    const attrs = new Map();
    const listeners = new Map();
    const style = createStyle();
    const node = {
      nodeType: isShadow ? 11 : 1,
      tagName: isShadow ? '#shadow-root' : tagName.toUpperCase(),
      children: [],
      parentNode: null,
      parentElement: null,
      shadowRoot: null,
      host: null,
      _ownText: '',
      _rect: null,
      _hover: false,
      style,
      get id() { return attrs.get('id') || ''; },
      set id(v) { if (v) attrs.set('id', String(v)); else attrs.delete('id'); },
      get className() { return attrs.get('class') || ''; },
      set className(v) { if (v) attrs.set('class', String(v)); else attrs.delete('class'); },
      get hidden() { return attrs.has('hidden'); },
      set hidden(v) { if (v) attrs.set('hidden', ''); else attrs.delete('hidden'); },
      get title() { return attrs.get('title') || ''; },
      set title(v) { if (v == null || v === '') attrs.delete('title'); else attrs.set('title', String(v)); },
      get lang() { return attrs.get('lang') || ''; },
      set lang(v) { if (v) attrs.set('lang', String(v)); else attrs.delete('lang'); },
      get textContent() {
        if (this.children.length === 0) return this._ownText;
        return this._ownText + this.children.map((c) => c.textContent).join('');
      },
      set textContent(v) {
        this.children = [];
        this._ownText = v == null ? '' : String(v);
      },
      get innerHTML() { return ''; },
      set innerHTML(val) { parseHtmlInto(this, String(val || '')); },
      get firstElementChild() { return this.children[0] || null; },
      get lastElementChild() { return this.children[this.children.length - 1] || null; },
      get nextElementSibling() {
        const list = this.parentNode?.children;
        if (!list) return null;
        const idx = list.indexOf(this);
        return idx >= 0 ? (list[idx + 1] || null) : null;
      },
      get previousElementSibling() {
        const list = this.parentNode?.children;
        if (!list) return null;
        const idx = list.indexOf(this);
        return idx > 0 ? list[idx - 1] : null;
      },
      get isConnected() {
        let cur = this;
        while (cur) {
          if (cur === doc.documentElement || cur === doc) return true;
          cur = cur.parentNode || cur.host || null;
        }
        return false;
      },
      getRootNode() {
        let cur = this;
        while (cur.parentNode) cur = cur.parentNode;
        return cur === doc.documentElement ? doc : cur;
      },
      attachShadow({ mode }) {
        const sr = makeNode('#shadow-root', true);
        sr.mode = mode;
        sr.host = this;
        this.shadowRoot = sr;
        return sr;
      },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      removeAttribute(k) { attrs.delete(k); },
      hasAttribute(k) { return attrs.has(k); },
      classList: {
        add(...names) {
          const set = new Set((attrs.get('class') || '').split(/\s+/).filter(Boolean));
          for (const n of names) if (n) set.add(n);
          attrs.set('class', [...set].join(' '));
        },
        remove(...names) {
          const rm = new Set(names);
          const next = (attrs.get('class') || '').split(/\s+/).filter((c) => c && !rm.has(c));
          if (next.length) attrs.set('class', next.join(' '));
          else attrs.delete('class');
        },
        toggle(name, force) {
          const has = this.contains(name);
          const next = force === undefined ? !has : Boolean(force);
          if (next) this.add(name);
          else this.remove(name);
          return next;
        },
        contains(name) {
          return (attrs.get('class') || '').split(/\s+/).includes(name);
        },
      },
      dataset: new Proxy({}, {
        get(_t, prop) { return typeof prop === 'string' ? attrs.get(camelToData(prop)) : undefined; },
        set(_t, prop, val) { if (typeof prop === 'string') attrs.set(camelToData(prop), String(val)); return true; },
        deleteProperty(_t, prop) { if (typeof prop === 'string') attrs.delete(camelToData(prop)); return true; },
        has(_t, prop) { return typeof prop === 'string' && attrs.has(camelToData(prop)); },
        ownKeys() {
          return Array.from(attrs.keys()).filter((k) => k.startsWith('data-')).map(dataToCamel);
        },
        getOwnPropertyDescriptor(_t, prop) {
          const k = typeof prop === 'string' ? camelToData(prop) : '';
          return attrs.has(k) ? { enumerable: true, configurable: true, value: attrs.get(k) } : undefined;
        },
      }),
      appendChild(child) {
        if (!child) return child;
        child.remove?.();
        child.parentNode = this;
        child.parentElement = this.nodeType === 1 ? this : null;
        this.children.push(child);
        return child;
      },
      append(...items) {
        for (const item of items) {
          if (item && typeof item === 'object') this.appendChild(item);
        }
      },
      replaceChildren(...items) {
        for (const c of [...this.children]) { c.parentNode = null; c.parentElement = null; }
        this.children = [];
        this._ownText = '';
        this.append(...items);
      },
      remove() {
        const list = this.parentNode?.children;
        if (list) {
          const idx = list.indexOf(this);
          if (idx >= 0) list.splice(idx, 1);
        }
        this.parentNode = null;
        this.parentElement = null;
      },
      insertAdjacentElement(pos, el) {
        if (!el || !this.parentNode) return null;
        el.remove?.();
        const list = this.parentNode.children;
        const idx = list.indexOf(this);
        if (idx < 0) return null;
        el.parentNode = this.parentNode;
        el.parentElement = this.parentNode.nodeType === 1 ? this.parentNode : null;
        list.splice(pos === 'beforebegin' ? idx : idx + 1, 0, el);
        return el;
      },
      contains(target) {
        let cur = target;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parentNode;
        }
        return false;
      },
      closest(sel) {
        let cur = this;
        while (cur && cur.nodeType === 1) {
          if (matchesSelector(cur, sel, cur)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const c of n.children) {
            if (matchesSelector(c, sel, this)) out.push(c);
            walk(c);
          }
        };
        walk(this);
        return out;
      },
      querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
      },
      getElementById(id) {
        const walk = (n) => {
          for (const c of n.children) {
            if (c.id === id) return c;
            const hit = walk(c);
            if (hit) return hit;
          }
          return null;
        };
        return walk(this);
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent(rawEv = {}) {
        const path = [];
        let p = this;
        while (p) {
          path.push(p);
          p = p.parentNode || p.host || null;
        }
        path.push(doc);
        const ev = {
          type: rawEv.type || 'click',
          bubbles: rawEv.bubbles !== false,
          detail: rawEv.detail ?? 1,
          button: rawEv.button ?? 0,
          key: rawEv.key || '',
          clientX: rawEv.clientX ?? 0,
          clientY: rawEv.clientY ?? 0,
          target: this,
          defaultPrevented: false,
          cancelBubble: false,
          stopPropagation() { this.cancelBubble = true; },
          preventDefault() { this.defaultPrevented = true; },
          composedPath() { return path; },
        };
        for (let i = 0; i < path.length; i++) {
          const cur = path[i];
          ev.currentTarget = cur;
          if (cur === doc) {
            for (const fn of [...(docListeners.get(ev.type) || [])]) fn(ev);
          } else {
            const set = cur._listeners?.get(ev.type);
            if (set) for (const fn of [...set]) fn(ev);
          }
          if (ev.cancelBubble || !ev.bubbles) break;
        }
        return !ev.defaultPrevented;
      },
      click() {
        return this.dispatchEvent({ type: 'click', bubbles: true, detail: 1, button: 0 });
      },
      dblclick() {
        return this.dispatchEvent({ type: 'dblclick', bubbles: true, detail: 2, button: 0 });
      },
      getBoundingClientRect() {
        if (!this.isConnected) return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
        for (let cur = this; cur && cur.nodeType === 1; cur = cur.parentElement) {
          if (cur.hidden || cur.style.display === 'none') {
            return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
          }
        }
        return this._rect || { left: 20, top: 744, right: 120, bottom: 772, width: 100, height: 28 };
      },
      get clientWidth() { return this.getBoundingClientRect().width; },
      get scrollWidth() { return this.clientWidth; },
      get clientLeft() { return 0; },
      getClientRects() { return this.getBoundingClientRect().width > 0 ? [this.getBoundingClientRect()] : []; },
      animate() {
        const anim = {
          finished: false,
          cancelled: false,
          onfinish: null,
          cancel() { this.cancelled = true; },
        };
        animations.push(anim);
        return anim;
      },
      getAnimations() { return []; },
      _scrollIntoViewCalls: 0,
      scrollIntoView() { this._scrollIntoViewCalls = (this._scrollIntoViewCalls || 0) + 1; },
      _listeners: listeners,
    };
    return node;
  };

  doc = {
    nodeType: 9,
    hidden: false,
    documentElement: null,
    head: null,
    body: null,
    createElement: (tag) => makeNode(tag, false),
    createElementNS: (_ns, tag) => makeNode(tag, false),
    getElementById: (id) => doc.documentElement.getElementById(id),
    querySelector: (sel) => doc.documentElement.querySelector(sel),
    querySelectorAll: (sel) => doc.documentElement.querySelectorAll(sel),
    hasFocus: () => true,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent(ev) {
      for (const fn of [...(docListeners.get(ev.type) || [])]) fn(ev);
    },
  };

  const htmlEl = doc.createElement('html');
  const headEl = doc.createElement('head');
  const bodyEl = doc.createElement('body');
  doc.documentElement = htmlEl;
  doc.head = headEl;
  doc.body = bodyEl;
  htmlEl.append(headEl, bodyEl);

  const shell = doc.createElement('div');
  shell.className = 'agy-inset-shell';
  const shellInner = doc.createElement('div');
  const sidebar = doc.createElement('aside');
  const navItems = doc.createElement('div');
  navItems.setAttribute('data-testid', 'sidebar-navigation-items');
  const newChatBtn = doc.createElement('button');
  newChatBtn.setAttribute('data-testid', 'new-conversation-button');
  newChatBtn.textContent = 'New Conversation';
  const pluginsLink = doc.createElement('a');
  pluginsLink.setAttribute('href', '/plugins');
  pluginsLink.textContent = 'Plugins';
  navItems.append(newChatBtn, pluginsLink);
  sidebar.appendChild(navItems);

  const mainEl = doc.createElement('main');
  const composerSurface = doc.createElement('div');
  composerSurface.className = 'surface-composer';
  const composerCard = doc.createElement('div');
  composerCard.className = 'surface-composer-card';
  const footer = doc.createElement('div');
  footer.className = 'agy-composer-footer';
  footer._rect = { left: 0, top: 740, right: 600, bottom: 780, width: 600, height: 40 };
  const footerLeft = doc.createElement('div');
  footerLeft._rect = { left: 0, top: 740, right: 420, bottom: 780, width: 420, height: 40 };
  const modelBtn = doc.createElement('button');
  modelBtn.textContent = 'Gemini';
  modelBtn._rect = { left: 4, top: 744, right: 64, bottom: 772, width: 60, height: 28 };
  footerLeft.appendChild(modelBtn);
  const sendBtn = doc.createElement('button');
  sendBtn.textContent = 'Send';
  sendBtn._rect = { left: 480, top: 744, right: 590, bottom: 772, width: 110, height: 28 };
  footer.append(footerLeft, sendBtn);
  composerCard.appendChild(footer);
  composerSurface.appendChild(composerCard);
  mainEl.appendChild(composerSurface);

  const heatmapPane = doc.createElement('div');
  shellInner.append(sidebar, mainEl, heatmapPane);
  shell.appendChild(shellInner);
  bodyEl.appendChild(shell);

  const createOvPanel = () => {
    const panel = doc.createElement('aside');
    panel.setAttribute('data-testid', 'overview-panel');
    const hdr = doc.createElement('div');
    hdr.textContent = 'Overview';
    const scrollBody = doc.createElement('div');
    panel.append(hdr, scrollBody);
    return panel;
  };
  let ovPanel = hasOverviewPanel ? createOvPanel() : null;
  if (ovPanel) shellInner.appendChild(ovPanel);

  let ovBtnClickCount = 0;
  let ovBtn = null;
  if (hasToggleBtn) {
    ovBtn = doc.createElement('button');
    ovBtn.setAttribute('data-testid', 'toggle-overview-panel');
    if (toggleInitialPressed !== null) ovBtn.setAttribute('aria-pressed', toggleInitialPressed);
    ovBtn.addEventListener('click', () => {
      ovBtnClickCount++;
      const nowOpen = ovBtn.getAttribute('aria-pressed') === 'true' || Boolean(ovPanel && ovPanel.isConnected && ovPanel.getBoundingClientRect().width > 0);
      if (nowOpen) {
        ovBtn.setAttribute('aria-pressed', 'false');
        ovPanel?.remove();
      } else {
        ovBtn.setAttribute('aria-pressed', 'true');
        if (!ovPanel) ovPanel = createOvPanel();
        ovPanel.hidden = false;
        ovPanel.removeAttribute('aria-hidden');
        ovPanel.style.display = '';
        if (ovPanel.parentElement && ovPanel.parentElement !== shellInner) {
          ovPanel.parentElement.hidden = false;
          ovPanel.parentElement.style.display = '';
        }
        if (!ovPanel.isConnected) shellInner.appendChild(ovPanel);
      }
    });
    mainEl.appendChild(ovBtn);
  }

  const storage = new Map();
  const sandbox = {
    globalThis: null,
    window: null,
    document: doc,
    SVGElement: MockSVGElement,
    location: { pathname, href: 'https://127.0.0.1' + pathname },
    history: {
      pushState(_s, _t, next) {
        sandbox.location.pathname = String(next);
        sandbox.location.href = 'https://127.0.0.1' + sandbox.location.pathname;
      },
    },
    PopStateEvent: class PopStateEvent { constructor(type) { this.type = type; } },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => { storage.set(k, String(v)); },
      removeItem: (k) => { storage.delete(k); },
    },
    navigator: { language: 'en-US', languages: ['en-US'] },
    getComputedStyle: (el) => ({
      display: el?._computedDisplay || el?.style?.display || 'block',
      visibility: 'visible',
      position: el?.style?.position || 'static',
      overflowX: el?.style?.overflowX || 'visible',
      contain: 'none',
      paddingRight: '0',
      columnGap: '4px',
      getPropertyValue: () => '',
    }),
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (cb) => {
      const id = nextRafId++;
      totalRafScheduled++;
      rafCallbacks.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id) => { rafCallbacks.delete(id); },
    MutationObserver: class {
      constructor(cb) { this.cb = cb; this.targets = []; }
      observe(target, opts) { this.targets.push({ target, opts }); activeMutationObservers.add(this); }
      disconnect() { this.targets = []; activeMutationObservers.delete(this); }
      takeRecords() { return []; }
    },
    ResizeObserver: class {
      constructor(cb) { this.cb = cb; this.targets = []; }
      observe(target) { this.targets.push(target); activeResizeObservers.add(this); }
      unobserve(target) {
        this.targets = this.targets.filter((t) => t !== target);
        if (this.targets.length === 0) activeResizeObservers.delete(this);
      }
      disconnect() { this.targets = []; activeResizeObservers.delete(this); }
    },
    setTimeout: (fn, ms, ...args) => {
      const t = setTimeout(() => { timeouts.delete(t); fn(...args); }, ms);
      timeouts.add(t);
      return t;
    },
    clearTimeout: (t) => { timeouts.delete(t); clearTimeout(t); },
    setInterval: (fn, ms, ...args) => {
      const i = setInterval(fn, ms, ...args);
      intervals.add(i);
      intervalCallbacks.set(i, () => fn(...args));
      return i;
    },
    clearInterval: (i) => { intervals.delete(i); intervalCallbacks.delete(i); clearInterval(i); },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { winListeners.get(type)?.delete(fn); },
    dispatchEvent(ev) {
      for (const fn of [...(winListeners.get(ev.type) || [])]) fn(ev);
    },
    innerWidth: 1200,
    innerHeight: 800,
    URL, URLSearchParams, Intl, Date, Math, JSON, Number, String, Boolean, Array, Object, Map, Set, WeakMap, Symbol, RegExp, Error, console,
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;

  const makePayload = (overrides = {}) => ({
    uiVersion: UI_VERSION,
    contextTokens: 210_000,
    maxContextTokens: 1_000_000,
    compactionThresholdTokens: 512_000,
    cachedIn: 140_000,
    turn0Tokens: 20_000,
    totalOutputTokens: 25_000,
    totalThinkingTokens: 15_000,
    lastStepEpochMs: Date.now(),
    generation: { requestIndex: 1, tps: 125.9, output: 400, ttft: 1, streaming: 2, duration: 3 },
    turnSpeed: { userStepIndex: 1, generation: { requestIndex: 1, tps: 125.9 }, hasActiveStep: false, completedAtMs: Date.now() },
    prefs: { ...DEFAULT_SETTINGS, language: 'en', showSpeed: true },
    quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: '5h', remainingFraction: 0.9 }] }],
    ...overrides,
  });

  return {
    doc,
    sandbox,
    shellInner,
    mainEl,
    footerLeft,
    animations,
    activeMutationObservers,
    activeResizeObservers,
    get ovBtn() { return ovBtn; },
    set ovBtn(v) { ovBtn = v; },
    get ovPanel() { return ovPanel; },
    set ovPanel(v) { ovPanel = v; },
    createOvPanel,
    get ovBtnClickCount() { return ovBtnClickCount; },
    set ovBtnClickCount(v) { ovBtnClickCount = v; },
    get totalRafScheduled() { return totalRafScheduled; },
    get pendingRafCount() { return rafCallbacks.size; },
    mount(owner = 1) {
      return vm.runInNewContext(buildRuntimeBundle(owner).code, sandbox);
    },
    tickRuntime() {
      for (const cb of [...intervalCallbacks.values()]) cb();
    },
    apply(overrides = {}, path = sandbox.location.pathname, owner = 1) {
      return sandbox.__agyPrismDeck.apply(makePayload(overrides), path, owner);
    },
    applySubagent(overrides = {}, convId, path = sandbox.location.pathname, owner = 1) {
      return sandbox.__agyPrismDeck.applySubagent(makePayload(overrides), convId, path, owner);
    },
    addSubagentPane(subConvId, title = 'Codebase Researcher') {
      const subPane = doc.createElement('section');
      const headerRow = doc.createElement('div');
      headerRow.setAttribute('data-cascade-id', subConvId);
      const titleSpan = doc.createElement('span');
      titleSpan.textContent = title;
      const fullViewBtn = doc.createElement('button');
      fullViewBtn.textContent = 'Full View';
      headerRow.append(titleSpan, fullViewBtn);
      const subComposer = doc.createElement('div');
      subComposer.className = 'surface-composer';
      const subCard = doc.createElement('div');
      subCard.className = 'surface-composer-card';
      const subFooter = doc.createElement('div');
      subFooter.className = 'agy-composer-footer';
      subFooter._rect = { left: 0, top: 740, right: 600, bottom: 780, width: 600, height: 40 };
      const subFl = doc.createElement('div');
      subFl._rect = { left: 0, top: 740, right: 420, bottom: 780, width: 420, height: 40 };
      const subBadge = doc.createElement('button');
      subBadge.textContent = 'self';
      subBadge._rect = { left: 4, top: 744, right: 54, bottom: 772, width: 50, height: 28 };
      subFl.appendChild(subBadge);
      const subSend = doc.createElement('button');
      subSend.textContent = 'Send';
      subSend._rect = { left: 480, top: 744, right: 590, bottom: 772, width: 110, height: 28 };
      subFooter.append(subFl, subSend);
      subCard.appendChild(subFooter);
      subComposer.appendChild(subCard);
      subPane.append(headerRow, subComposer);
      shellInner.appendChild(subPane);
      return { subPane, subFl };
    },
    flushRafs() {
      const batch = [...rafCallbacks.entries()];
      rafCallbacks.clear();
      for (const [, cb] of batch) cb(Date.now());
    },
    strip() {
      return doc.getElementById('agy-prism-host')?.shadowRoot?.getElementById('deck-metrics-strip') || null;
    },
    dispose() {
      sandbox.__agyPrismDeck?.dispose?.();
      for (const i of [...intervals]) clearInterval(i);
      for (const t of [...timeouts]) clearTimeout(t);
      intervals.clear();
      intervalCallbacks.clear();
      timeouts.clear();
      rafCallbacks.clear();
    },
  };
}

test('VM runtime: Context & Speed pill pin, btnOpenOverview click, dblclick shortcut, and openOverviewTelemetry state guards', (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: true, hasOverviewPanel: false });
  t.after(() => h.dispose());

  assert.equal(h.mount(1), true);
  assert.equal(h.apply(), true);

  const root = h.strip();
  assert.ok(root, 'expected #deck-metrics-strip inside #agy-prism-host shadowRoot');
  const ctxGrp = root.querySelector('[data-el="grpCtx"]');
  const ctxPill = ctxGrp.querySelector('.dk-pill');
  const btnOpenOverview = root.querySelector('[data-el="btnOpenOverview"]');
  assert.ok(ctxPill && btnOpenOverview);

  // 1) Single-click on grpCtx .dk-pill preserves pin/unpin contract
  ctxPill.click();
  assert.equal(ctxGrp.getAttribute('data-pinned'), 'true');
  assert.equal(root.getAttribute('data-pinned'), 'true');
  assert.equal(ctxPill.getAttribute('aria-expanded'), 'true');

  // 2) Clicking btnOpenOverview dismisses popover, clicks closed toggle-overview-panel, and expands Telemetry
  btnOpenOverview.click();
  assert.equal(ctxGrp.dataset.dismissed, 'true');
  assert.equal(ctxGrp.getAttribute('data-pinned'), null);
  assert.equal(root.getAttribute('data-pinned'), null);
  assert.equal(ctxPill.getAttribute('aria-expanded'), 'false');
  assert.equal(h.ovBtnClickCount, 1);
  const ovHost = h.doc.getElementById('agy-overview-telemetry-host');
  assert.ok(ovHost, 'expected #agy-overview-telemetry-host to mount inside overview-panel');
  assert.equal(ovHost.dataset.expanded, 'true');

  // 3) Double-clicking grpCtx .dk-pill (realistic click+click+dblclick sequence) dismisses popover and opens Overview & Telemetry
  h.ovBtn.click(); // close Overview panel cleanly
  assert.equal(h.ovPanel.isConnected, false);
  const clicksBeforeDbl = h.ovBtnClickCount;
  ctxPill.click();
  ctxPill.click();
  ctxPill.dblclick();
  assert.equal(ctxGrp.dataset.dismissed, 'true');
  assert.equal(ctxGrp.getAttribute('data-pinned'), null);
  assert.equal(ctxPill.getAttribute('aria-expanded'), 'false');
  assert.equal(h.ovBtnClickCount, clicksBeforeDbl + 1);
  assert.equal(h.ovPanel.isConnected, true);
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host')?.dataset.expanded, 'true');

  // 4) openOverviewTelemetry does NOT re-close an already-open overview-panel when aria-pressed is missing/stale
  for (const caseSetup of [
    () => { h.ovBtn.removeAttribute('aria-pressed'); h.ovBtn.setAttribute('aria-expanded', 'true'); h.ovBtn.removeAttribute('data-state'); },
    () => { h.ovBtn.removeAttribute('aria-pressed'); h.ovBtn.removeAttribute('aria-expanded'); h.ovBtn.setAttribute('data-state', 'open'); },
    () => { h.ovBtn.setAttribute('aria-pressed', 'false'); h.ovBtn.removeAttribute('aria-expanded'); h.ovBtn.removeAttribute('data-state'); },
  ]) {
    caseSetup();
    const before = h.ovBtnClickCount;
    assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
    assert.equal(h.ovBtnClickCount, before, 'must not click toggle-overview-panel when overview-panel is already open');
    assert.equal(h.ovPanel.isConnected, true);
    assert.equal(h.doc.getElementById('agy-overview-telemetry-host')?.dataset.expanded, 'true');
  }

  // 5) openOverviewTelemetry closes Insights (heatmapOpen) if open
  const hmNavBtn = h.doc.getElementById('agy-heatmap-nav-btn');
  assert.ok(hmNavBtn);
  hmNavBtn.click();
  assert.equal(h.sandbox.__agyPrismDeck.readState(1).heatmapOpen, true);
  assert.equal(h.doc.documentElement.dataset.agyHmOpen, '1');
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.sandbox.__agyPrismDeck.readState(1).heatmapOpen, false);
  assert.equal('agyHmOpen' in h.doc.documentElement.dataset, false);

  // 6) When toggle-overview-panel is absent but overview-panel is visible, openOverviewTelemetry still expands & returns true
  h.ovBtn.remove();
  assert.equal(h.doc.querySelector('[data-testid="toggle-overview-panel"]'), null);
  assert.equal(h.ovPanel.isConnected, true);
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host')?.dataset.expanded, 'true');

  // 7) When overview-panel is also hidden/absent, openOverviewTelemetry returns false
  h.ovPanel.hidden = true;
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), false);
});

test('VM runtime: btnOpenOverview hides when Overview controls are absent, reveals on route update, and stays idempotent', (t) => {
  const h = createDeckVmHarness({ pathname: '/', hasToggleBtn: false, hasOverviewPanel: false });
  t.after(() => h.dispose());

  assert.equal(h.mount(1), true);
  assert.equal(h.apply({}, '/', 1), true);

  const btnOpenOverview = h.strip().querySelector('[data-el="btnOpenOverview"]');
  assert.ok(btnOpenOverview);
  assert.equal(btnOpenOverview.hidden, true);

  let hiddenWrites = 0;
  let backingHidden = btnOpenOverview.hidden;
  Object.defineProperty(btnOpenOverview, 'hidden', {
    configurable: true,
    get() { return backingHidden; },
    set(v) {
      hiddenWrites++;
      backingHidden = Boolean(v);
      if (backingHidden) btnOpenOverview.setAttribute('hidden', '');
      else btnOpenOverview.removeAttribute('hidden');
    },
  });

  // Repeated idle pass on Home performs 0 hidden writes
  assert.equal(h.apply({ contextTokens: 220_000 }, '/', 1), true);
  assert.equal(hiddenWrites, 0);
  assert.equal(btnOpenOverview.hidden, true);

  // Route transition to conversation where overview-panel appears reveals btnOpenOverview once
  h.sandbox.history.pushState({}, '', '/c/22222222-2222-2222-2222-222222222222');
  const panel = h.createOvPanel();
  h.shellInner.appendChild(panel);
  assert.equal(h.apply({ contextTokens: 230_000 }, '/c/22222222-2222-2222-2222-222222222222', 1), true);
  assert.equal(btnOpenOverview.hidden, false);
  assert.equal(hiddenWrites, 1);

  // Subsequent pass with overview-panel still present performs 0 additional writes
  assert.equal(h.apply({ contextTokens: 240_000 }, '/c/22222222-2222-2222-2222-222222222222', 1), true);
  assert.equal(hiddenWrites, 1);

  // Switching to toggle-overview-panel only keeps button visible (0 writes); removing both hides it again
  panel.remove();
  const toggleBtn = h.doc.createElement('button');
  toggleBtn.setAttribute('data-testid', 'toggle-overview-panel');
  h.mainEl.appendChild(toggleBtn);
  assert.equal(h.apply({ contextTokens: 245_000 }, '/c/22222222-2222-2222-2222-222222222222', 1), true);
  assert.equal(btnOpenOverview.hidden, false);
  assert.equal(hiddenWrites, 1);

  toggleBtn.remove();
  assert.equal(h.apply({ contextTokens: 250_000 }, '/c/22222222-2222-2222-2222-222222222222', 1), true);
  assert.equal(btnOpenOverview.hidden, true);
  assert.equal(hiddenWrites, 2);
});

test('deck lens CSS enables hover-bridge and popover pointer-events only when unpinned and hides [hidden] expand button', () => {
  const lensCss = buildDeckLensCss(createPresentation().OPTICAL_TOOLTIP_CSS);
  const { code } = buildRuntimeBundle(1);

  for (const css of [lensCss, code]) {
    assert.match(
      css,
      /#deck-metrics-strip:not\(\[data-pinned\]\)\s*\.dk-grp:hover:not\(\[data-dismissed="true"\]\)::after,\s*#deck-metrics-strip\s*\.dk-grp\[data-pinned="true"\]:not\(\[data-dismissed="true"\]\)::after[\s\S]*?content:\s*['"]['"][\s\S]*?pointer-events:\s*auto\s*;/,
    );
    assert.match(
      css,
      /#deck-metrics-strip:not\(\[data-pinned\]\)\s*\.dk-grp:hover:not\(\[data-dismissed="true"\]\)\s*\.dk-pop\s*\{\s*pointer-events:\s*auto;\s*\}/,
    );
    assert.match(
      css,
      /#deck-metrics-strip\s*\.dk-grp\[data-pinned="true"\]\s*\.dk-pop\s*\{[^}]*pointer-events:\s*auto;/,
    );
    assert.match(
      css,
      /#deck-metrics-strip\s*\.dk-expand-btn\[hidden\]\s*\{\s*display:\s*none;\s*\}/,
    );
    // Unpinned hover rule must not grant pointer-events: auto when another lens is pinned.
    assert.doesNotMatch(
      css,
      /#deck-metrics-strip\s+\.dk-grp:hover\s+\.dk-pop\s*\{[^}]*pointer-events:\s*auto/,
    );
  }
});

test('VM runtime: release()/dispose() cancels active _leaving animations and detached strip skips layout rAF', (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  assert.equal(h.mount(1), true);
  assert.equal(h.apply({ prefs: { ...DEFAULT_SETTINGS, language: 'en', showSpeed: true } }), true);
  const root = h.strip();
  const pillSpeed = root.querySelector('[data-el="pillSpeed"]');
  assert.equal(pillSpeed.hidden, false);

  // Path A: trigger leaving animation, then dispose() -> release(root) cancels active _leaving animation
  assert.equal(h.apply({ prefs: { ...DEFAULT_SETTINGS, language: 'en', showSpeed: false }, turnSpeed: null }), true);
  const anim = pillSpeed._leaving;
  assert.ok(anim, 'expected active _leaving animation on pillSpeed');
  assert.equal(anim.cancelled, false);

  h.dispose();
  assert.equal(anim.cancelled, true);
  assert.equal(pillSpeed._leaving, null);
  assert.equal(root.isConnected, false);

  // Path B: re-mount, trigger leaving animation, detach host directly before dispose, and verify onfinish skips layout rAF
  assert.equal(h.mount(2), true);
  assert.equal(h.apply({ prefs: { ...DEFAULT_SETTINGS, language: 'en', showSpeed: true } }, h.sandbox.location.pathname, 2), true);
  const root2 = h.strip();
  const pillSpeed2 = root2.querySelector('[data-el="pillSpeed"]');
  assert.equal(h.apply({ prefs: { ...DEFAULT_SETTINGS, language: 'en', showSpeed: false }, turnSpeed: null }, h.sandbox.location.pathname, 2), true);
  const anim2 = pillSpeed2._leaving;
  assert.ok(anim2);
  h.doc.getElementById('agy-prism-host').remove();
  assert.equal(root2.isConnected, false);
  const rafsBefore = h.totalRafScheduled;
  anim2.onfinish?.();
  assert.equal(pillSpeed2._leaving, null);
  assert.equal(pillSpeed2.hidden, true);
  assert.equal(anim2.cancelled, true);
  assert.equal(h.totalRafScheduled, rafsBefore);
});

test('VM runtime: in-place DECK_DOM_VERSION upgrade re-attaches MutationObserver and ResizeObserver without leaking', (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  assert.equal(h.mount(1), true);
  assert.equal(h.apply(), true);

  const root = h.strip();
  assert.ok(root);
  const initialMo = root._modelObserver;
  const initialRo = root._resizeObserver;
  assert.ok(initialMo && h.activeMutationObservers.has(initialMo), 'expected _modelObserver active after initial mount');
  assert.ok(initialRo && h.activeResizeObservers.has(initialRo), 'expected _resizeObserver active after initial mount');
  const moCountBefore = h.activeMutationObservers.size;
  const roCountBefore = h.activeResizeObservers.size;

  // Simulate an in-place DECK_DOM_VERSION upgrade on the same #deck-metrics-strip root
  root.setAttribute('data-deck-ver', 'stale_0');
  assert.equal(h.apply({ contextTokens: 250_000 }), true);

  assert.equal(root.getAttribute('data-deck-ver'), DECK_DOM_VERSION);
  assert.equal(h.activeMutationObservers.has(initialMo), false, 'old _modelObserver must be disconnected');
  assert.equal(h.activeResizeObservers.has(initialRo), false, 'old _resizeObserver must be disconnected');
  assert.ok(root._modelObserver && h.activeMutationObservers.has(root._modelObserver), 'new _modelObserver must be active');
  assert.ok(root._resizeObserver && h.activeResizeObservers.has(root._resizeObserver), 'new _resizeObserver must be active');
  assert.ok(root._modelObserver.targets.some((entry) => entry.target === h.footerLeft));
  assert.ok(root._resizeObserver.targets.includes(h.footerLeft));
  assert.equal(h.activeMutationObservers.size, moCountBefore);
  assert.equal(h.activeResizeObservers.size, roCountBefore);

  h.dispose();
  assert.equal(h.activeMutationObservers.size, 0);
  assert.equal(h.activeResizeObservers.size, 0);
});

test('VM runtime: btnOpenOverview hidden and openOverviewTelemetry false when overview-panel is hidden or inside hidden ancestor', (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: false, hasOverviewPanel: false });
  t.after(() => h.dispose());

  const wrapper = h.doc.createElement('div');
  const panel = h.createOvPanel();
  wrapper.appendChild(panel);
  h.shellInner.appendChild(wrapper);

  assert.equal(h.mount(1), true);
  assert.equal(h.apply(), true);

  const root = h.strip();
  const ctxGrp = root.querySelector('[data-el="grpCtx"]');
  const ctxPill = ctxGrp.querySelector('.dk-pill');
  const btnOpenOverview = root.querySelector('[data-el="btnOpenOverview"]');

  const hiddenCases = [
    ['hidden attr on panel', () => { wrapper.hidden = false; wrapper.style.display = ''; panel.hidden = true; panel.removeAttribute('aria-hidden'); panel.style.display = ''; }],
    ['aria-hidden on panel', () => { panel.hidden = false; panel.setAttribute('aria-hidden', 'true'); }],
    ['display:none on panel', () => { panel.removeAttribute('aria-hidden'); panel.style.display = 'none'; }],
    ['hidden ancestor wrapper', () => { panel.style.display = ''; wrapper.hidden = true; }],
    ['display:none ancestor wrapper', () => { wrapper.hidden = false; wrapper.style.display = 'none'; }],
  ];

  ctxPill.click();
  assert.equal(ctxGrp.getAttribute('data-pinned'), 'true');

  for (const [label, applyState] of hiddenCases) {
    applyState();
    assert.equal(h.apply({ contextTokens: 215_000 }), true, label);
    assert.equal(btnOpenOverview.hidden, true, `btnOpenOverview should stay hidden for ${label}`);
    assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), false, `openOverviewTelemetry should return false for ${label}`);
    // Forced click on hidden btnOpenOverview must NOT dismiss an already-pinned popover when openOverviewTelemetry returns false.
    btnOpenOverview.click();
    assert.equal(ctxGrp.getAttribute('data-pinned'), 'true', `pinned popover must not dismiss for ${label}`);
    assert.equal(ctxGrp.dataset.dismissed, undefined, `dismissed must stay unset for ${label}`);
  }
});

test('VM runtime: openOverviewTelemetry clicks toggle-overview-panel despite stale aria-expanded or data-state when panel is absent or hidden', (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: true, hasOverviewPanel: false });
  t.after(() => h.dispose());

  assert.equal(h.mount(1), true);
  assert.equal(h.apply(), true);

  // Case A: overview-panel is absent while toggle-overview-panel has stale data-state="open"
  h.ovBtn.removeAttribute('aria-pressed');
  h.ovBtn.setAttribute('data-state', 'open');
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.ovBtnClickCount, 1);
  assert.equal(h.ovPanel.isConnected, true);
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host')?.dataset.expanded, 'true');

  // Case B: overview-panel is moved inside a hidden ancestor while toggle-overview-panel has stale aria-expanded="true"
  const hiddenWrap = h.doc.createElement('div');
  hiddenWrap.hidden = true;
  h.ovPanel.remove();
  hiddenWrap.appendChild(h.ovPanel);
  h.shellInner.appendChild(hiddenWrap);
  h.ovBtn.removeAttribute('aria-pressed');
  h.ovBtn.removeAttribute('data-state');
  h.ovBtn.setAttribute('aria-expanded', 'true');

  const clicksBefore = h.ovBtnClickCount;
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.ovBtnClickCount, clicksBefore + 1);
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host')?.dataset.expanded, 'true');
});

test('VM runtime: detached overview host skips scrollIntoView after rAF and route change clears pending expansion/scroll', (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  assert.equal(h.mount(1), true);
  assert.equal(h.apply(), true);

  const panel1 = h.ovPanel;
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  const host1 = h.doc.getElementById('agy-overview-telemetry-host');
  assert.ok(host1);
  assert.equal(host1._scrollIntoViewCalls, 0);

  // Replace overview-panel before rAF fires
  panel1.remove();
  const panel2 = h.createOvPanel();
  h.ovPanel = panel2;
  h.shellInner.appendChild(panel2);
  while (h.pendingRafCount > 0) h.flushRafs();

  const host2 = h.doc.getElementById('agy-overview-telemetry-host');
  assert.equal(host1.isConnected, false);
  assert.equal(host1._scrollIntoViewCalls, 0, 'detached host1 must never be scrolled');
  assert.ok(host2 && host2 !== host1 && host2.isConnected);
  assert.ok(host2._scrollIntoViewCalls >= 1, 'connected replacement host2 should be scrolled');

  // Navigating to a new conversation clears pending expansion & scroll so the next conversation does not inherit them
  const pathB = '/c/22222222-2222-2222-2222-222222222222';
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  h.sandbox.history.pushState({}, '', pathB);
  assert.equal(h.apply({ contextTokens: 120_000 }, pathB, 1), true);
  const callsBeforeFlush = h.doc.getElementById('agy-overview-telemetry-host')._scrollIntoViewCalls;
  h.flushRafs();

  const hostOnB = h.doc.getElementById('agy-overview-telemetry-host');
  assert.equal(hostOnB.dataset.expanded, 'false', 'route change must reset overviewExpanded');
  assert.equal(hostOnB._scrollIntoViewCalls, callsBeforeFlush, 'route change must clear pending overview scroll');
});

test('VM runtime: subagent pane overview expansion switches telemetry between subagent and parent', (t) => {
  const parentId = '11111111-1111-1111-1111-111111111111';
  const subId = '99999999-9999-9999-9999-999999999999';
  const h = createDeckVmHarness({ pathname: `/c/${parentId}`, hasToggleBtn: true, hasOverviewPanel: false });
  t.after(() => h.dispose());

  h.addSubagentPane(subId, 'Codebase Researcher');
  assert.equal(h.mount(1), true);
  assert.equal(h.apply({
    contextTokens: 210_000,
    maxContextTokens: 1_000_000,
    subagents: { items: [{ conversationId: subId, role: 'Codebase Researcher', typeName: 'self' }], workflows: [] },
  }, `/c/${parentId}`, 1), true);
  assert.equal(h.applySubagent({
    contextTokens: 780_000,
    maxContextTokens: 1_000_000,
    hideQuota: true,
    subagentMeta: { isSubagent: true, role: 'Codebase Researcher', typeName: 'self' },
  }, subId, `/c/${parentId}`, 1), true);

  const subStrip = h.doc.getElementById('agy-prism-subagent-host')?.shadowRoot?.getElementById('deck-metrics-strip');
  const mainStrip = h.doc.getElementById('agy-prism-host')?.shadowRoot?.getElementById('deck-metrics-strip');
  assert.ok(subStrip && mainStrip);

  // Open Overview from subagent lens (btnOpenOverview click) -> renders subagent telemetry (78%)
  subStrip.querySelector('[data-el="btnOpenOverview"]').click();
  let ovShadow = h.doc.getElementById('agy-overview-telemetry-host')?.shadowRoot;
  assert.ok(ovShadow);
  assert.equal(ovShadow.getElementById('ov-used-pct').textContent, '78%');

  // Open Overview from parent lens (dblclick on ctxPill) -> switches back to parent telemetry (21%)
  mainStrip.querySelector('[data-el="grpCtx"] .dk-pill').dblclick();
  ovShadow = h.doc.getElementById('agy-overview-telemetry-host')?.shadowRoot;
  assert.equal(ovShadow.getElementById('ov-used-pct').textContent, '21%');

  // Re-open from subagent lens (dblclick on subagent ctxPill) -> switches back to subagent telemetry (78%)
  subStrip.querySelector('[data-el="grpCtx"] .dk-pill').dblclick();
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host')?.shadowRoot.getElementById('ov-used-pct').textContent, '78%');
});

test('transport invalidates subagent cache on runtimeId or bundle replacement', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cdp-subcache-'));
  const file = join(dir, 'port');
  writeFileSync(file, '12345\n');
  const originals = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };
  const owner = Date.now();
  const bundleHash = buildRuntimeBundle(owner).hash;
  const parentId = '11111111-1111-1111-1111-111111111111';
  const subId = '99999999-9999-9999-9999-999999999999';
  let runtimeId = 1;
  let installed = false;
  let reportedOwner = owner;
  let reportedHash = bundleHash;
  let subagentApplies = 0;

  class FakeSocket {
    constructor() { this.readyState = 0; queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    send(raw) {
      const { id, params: { expression } } = JSON.parse(raw);
      let value;
      if (expression.includes('function installRuntime')) {
        installed = true;
        reportedOwner = owner;
        reportedHash = bundleHash;
        runtimeId++;
        value = true;
      } else if (expression.includes('.readState(')) {
        value = installed ? {
          owner: reportedOwner,
          hash: reportedHash,
          runtimeId,
          path: `/c/${parentId}`,
          hasFooter: true,
          hasMainFooter: true,
          hasSubagentFooter: true,
          subagentPaneConvId: subId,
        } : null;
      } else if (expression.includes('.applySubagent(')) {
        subagentApplies++;
        value = true;
      } else if (expression.includes('.apply(')) {
        value = true;
      }
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value } } }) }));
    }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  globalThis.WebSocket = FakeSocket;
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ id: 'page', type: 'page', url: 'https://127.0.0.1:5351/', webSocketDebuggerUrl: 'ws://test' }] });

  let injector;
  try {
    injector = startDeckInjector(
      async (convId) => (convId === subId ? { contextTokens: 780 } : { contextTokens: 210 }),
      { portFile: file, instanceTs: owner },
    );
    await injector.tick();
    assert.equal(subagentApplies, 1);

    // Unchanged runtimeId & payload skips redundant applySubagent
    await injector.tick();
    assert.equal(subagentApplies, 1);

    // Case 1: runtimeId changes in-page (new runtime instance) -> must re-deliver unchanged subagent payload immediately
    runtimeId++;
    await injector.tick();
    assert.equal(subagentApplies, 2);

    // Case 2: foreign owner/hash replaced in-page -> injector re-installs its bundle -> must re-deliver unchanged subagent payload
    reportedOwner = owner + 99;
    reportedHash = 'stale_hash';
    await injector.tick();
    assert.equal(subagentApplies, 3);
  } finally {
    await injector?.stop();
    globalThis.fetch = originals.fetch;
    globalThis.WebSocket = originals.WebSocket;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('transport navigateToConversation aborts when target path changes between probe and final eval', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cdp-navrace-'));
  const file = join(dir, 'port');
  writeFileSync(file, '12345\n');
  const originals = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };
  const owner = Date.now();
  const bundleHash = buildRuntimeBundle(owner).hash;
  const sourceId = '11111111-1111-1111-1111-111111111111';
  const targetId = '22222222-2222-2222-2222-222222222222';
  const thirdId = '33333333-3333-3333-3333-333333333333';
  let livePath = `/c/${sourceId}`;
  let simulateRace = true;
  const navigatedTo = [];

  class FakeSocket {
    constructor() { this.readyState = 0; queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    send(raw) {
      const { id, params: { expression } } = JSON.parse(raw);
      let value;
      if (expression.includes('function installRuntime')) {
        value = true;
      } else if (expression.includes('.readState(')) {
        value = { owner, hash: bundleHash, runtimeId: 1, path: livePath, hasFooter: false };
      } else if (expression.includes('hasDeck:') && expression.includes('location.pathname')) {
        value = { path: livePath, focused: true, hasDeck: true, scope: 'local' };
        if (simulateRace) livePath = `/c/${thirdId}`;
      } else if (expression.includes('navigateToConversation')) {
        const pageSandbox = {
          location: { pathname: livePath },
          globalThis: {
            __agyPrismDeck: {
              owner,
              scope: 'local',
              navigateToConversation(conv) {
                navigatedTo.push(conv);
                return true;
              },
            },
          },
        };
        value = vm.runInNewContext(expression, pageSandbox);
      }
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value } } }) }));
    }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  globalThis.WebSocket = FakeSocket;
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ id: 'page', type: 'page', url: 'https://127.0.0.1:5351/', webSocketDebuggerUrl: 'ws://test' }] });

  let injector;
  try {
    injector = startDeckInjector(async () => ({ contextTokens: 100 }), { portFile: file, instanceTs: owner });
    await injector.tick();

    const racedOk = await injector.navigateToConversation(targetId, sourceId);
    assert.equal(racedOk, false);
    assert.deepEqual(navigatedTo, []);

    // Control: without path switch between probe and final eval, navigation succeeds
    livePath = `/c/${sourceId}`;
    simulateRace = false;
    const steadyOk = await injector.navigateToConversation(targetId, sourceId);
    assert.equal(steadyOk, true);
    assert.deepEqual(navigatedTo, [targetId]);
  } finally {
    await injector?.stop();
    globalThis.fetch = originals.fetch;
    globalThis.WebSocket = originals.WebSocket;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('VM runtime: hidden overview-panel preserves pending scroll until visible on 120ms retry', async (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  // Simulate toggle-overview-panel keeping overview-panel display:none right after click (async reveal)
  h.ovPanel.style.display = 'none';
  h.ovBtn.addEventListener('click', () => { h.ovPanel.style.display = 'none'; });
  assert.equal(h.mount(1), true);
  assert.equal(h.apply(), true);

  // Open while overview-panel is display:none -> flush rAFs -> must NOT scroll while hidden
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  while (h.pendingRafCount > 0) h.flushRafs();
  const host = h.doc.getElementById('agy-overview-telemetry-host');
  assert.ok(host);
  assert.equal(host._scrollIntoViewCalls, 0);

  // Reveal panel before the 120ms retry timer fires -> scrollIntoView fires once
  h.ovPanel.style.display = '';
  await new Promise((resolve) => setTimeout(resolve, 160));
  while (h.pendingRafCount > 0) h.flushRafs();
  assert.equal(host._scrollIntoViewCalls, 1);
});

test('VM runtime: non-forced collapse followed by route change starts clean on new route', (t) => {
  const pathA = '/c/11111111-1111-1111-1111-111111111111';
  const pathB = '/c/22222222-2222-2222-2222-222222222222';
  const subId = '99999999-9999-9999-9999-999999999999';
  const h = createDeckVmHarness({ pathname: pathA, hasToggleBtn: true, hasOverviewPanel: false });
  t.after(() => h.dispose());

  h.addSubagentPane(subId, 'Codebase Researcher');
  assert.equal(h.mount(1), true);
  assert.equal(h.apply({
    contextTokens: 210_000,
    maxContextTokens: 1_000_000,
    subagents: { items: [{ conversationId: subId, role: 'Codebase Researcher', typeName: 'self' }], workflows: [] },
  }, pathA, 1), true);
  assert.equal(h.applySubagent({
    contextTokens: 780_000,
    maxContextTokens: 1_000_000,
    hideQuota: true,
    subagentMeta: { isSubagent: true, role: 'Codebase Researcher', typeName: 'self' },
  }, subId, pathA, 1), true);

  const subStrip = h.doc.getElementById('agy-prism-subagent-host').shadowRoot.getElementById('deck-metrics-strip');
  subStrip.querySelector('[data-el="btnOpenOverview"]').click();
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host').dataset.expanded, 'true');
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host').shadowRoot.getElementById('ov-used-pct').textContent, '78%');

  // Non-forced collapse closes Overview
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: false }), true);
  assert.equal(h.ovPanel.isConnected, false);

  // Navigate to route B and open via native toggle-overview-panel click
  h.sandbox.history.pushState({}, '', pathB);
  assert.equal(h.apply({ contextTokens: 120_000, maxContextTokens: 1_000_000 }, pathB, 1), true);
  h.ovBtn.click();
  assert.equal(h.apply({ contextTokens: 120_000, maxContextTokens: 1_000_000 }, pathB, 1), true);

  const hostB = h.doc.getElementById('agy-overview-telemetry-host');
  assert.ok(hostB);
  assert.equal(hostB.dataset.expanded, 'false', 'route B must start collapsed after non-forced collapse on route A');
  assert.equal(hostB.shadowRoot.getElementById('ov-badge').textContent.includes('12%'), true);
});

test('VM runtime: hidden subagent pane immediately reverts Overview telemetry to parent', (t) => {
  const parentId = '11111111-1111-1111-1111-111111111111';
  const subId = '99999999-9999-9999-9999-999999999999';
  const path = `/c/${parentId}`;
  const h = createDeckVmHarness({ pathname: path, hasToggleBtn: true, hasOverviewPanel: false });
  t.after(() => h.dispose());

  const { subPane } = h.addSubagentPane(subId, 'Codebase Researcher');
  assert.equal(h.mount(1), true);
  const parentPayload = {
    contextTokens: 210_000,
    maxContextTokens: 1_000_000,
    subagents: { items: [{ conversationId: subId, role: 'Codebase Researcher', typeName: 'self' }], workflows: [] },
  };
  assert.equal(h.apply(parentPayload, path, 1), true);
  assert.equal(h.applySubagent({
    contextTokens: 780_000,
    maxContextTokens: 1_000_000,
    hideQuota: true,
    subagentMeta: { isSubagent: true, role: 'Codebase Researcher', typeName: 'self' },
  }, subId, path, 1), true);

  const subStrip = h.doc.getElementById('agy-prism-subagent-host').shadowRoot.getElementById('deck-metrics-strip');
  subStrip.querySelector('[data-el="btnOpenOverview"]').click();
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host').shadowRoot.getElementById('ov-used-pct').textContent, '78%');

  // Hide the subagent pane container and sync -> Overview reverts to parent telemetry (21%)
  subPane.hidden = true;
  assert.equal(h.apply(parentPayload, path, 1), true);
  assert.equal(h.doc.getElementById('agy-overview-telemetry-host').shadowRoot.getElementById('ov-used-pct').textContent, '21%');
});

test('VM runtime: parent and subagent Overview switches separate history rendering despite identical history fingerprints', (t) => {
  const parentId = '11111111-1111-1111-1111-111111111111';
  const subId = '99999999-9999-9999-9999-999999999999';
  const path = `/c/${parentId}`;
  const h = createDeckVmHarness({ pathname: path, hasToggleBtn: true, hasOverviewPanel: false });
  t.after(() => h.dispose());

  const makeHistory = (modelShort) => ({
    summary: {
      turnCount: 1,
      requestCount: 1,
      totalSessionTokens: 50_000,
      compactionCount: 0,
      avgTps: 100.0,
      avgStreamTps: 150.0,
      peakTps: 100.0,
      peakContextTokens: 50_000,
      completedTurnsDurationSec: 5,
      totalModelDurationSec: 4,
    },
    requests: [{
      requestIndex: 0,
      contextTokens: 50_000,
      tps: 100.0,
      ttft: 0.5,
      duration: 4.0,
      thinking: 1000,
      reply: 2000,
      modelShort,
      modelName: modelShort,
    }],
    turns: [{
      turnNumber: 1,
      state: 'done',
      duration: 5,
      requestCount: 1,
      thinking: 1000,
      write: 2000,
      avgTps: 100.0,
      avgStreamTps: 150.0,
      modelsUsed: [{ phase: 'direct', shortName: modelShort, isOrchestrator: false }],
    }],
  });

  h.addSubagentPane(subId, 'Codebase Researcher');
  assert.equal(h.mount(1), true);
  assert.equal(h.apply({
    contextTokens: 210_000,
    maxContextTokens: 1_000_000,
    history: makeHistory('ParentModel'),
    subagents: { items: [{ conversationId: subId, role: 'Codebase Researcher', typeName: 'self' }], workflows: [] },
  }, path, 1), true);
  assert.equal(h.applySubagent({
    contextTokens: 780_000,
    maxContextTokens: 1_000_000,
    hideQuota: true,
    history: makeHistory('AgentModel'),
    subagentMeta: { isSubagent: true, role: 'Codebase Researcher', typeName: 'self' },
  }, subId, path, 1), true);

  const mainStrip = h.doc.getElementById('agy-prism-host').shadowRoot.getElementById('deck-metrics-strip');
  const subStrip = h.doc.getElementById('agy-prism-subagent-host').shadowRoot.getElementById('deck-metrics-strip');
  const readHistModels = () => {
    const histRoot = h.doc.getElementById('agy-overview-telemetry-host').shadowRoot.getElementById('ov-history-root');
    const turnTitle = histRoot.querySelector('[data-hist-turn]')?.getAttribute('title') || '';
    const turnText = histRoot.textContent || '';
    return `${turnTitle}\n${turnText}`;
  };

  // Parent -> renders ParentModel only
  mainStrip.querySelector('[data-el="btnOpenOverview"]').click();
  assert.equal(readHistModels().includes('ParentModel'), true);
  assert.equal(readHistModels().includes('AgentModel'), false);

  // Subagent -> switches to AgentModel only (even though summary/lastReq fingerprints match)
  subStrip.querySelector('[data-el="btnOpenOverview"]').click();
  assert.equal(readHistModels().includes('AgentModel'), true);
  assert.equal(readHistModels().includes('ParentModel'), false);

  // Back to Parent -> switches cleanly back to ParentModel only
  mainStrip.querySelector('[data-el="btnOpenOverview"]').click();
  assert.equal(readHistModels().includes('ParentModel'), true);
  assert.equal(readHistModels().includes('AgentModel'), false);
});

test('transport source-less navigateToConversation aborts when pathname changes between probe and final eval', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cdp-navsourceless-'));
  const file = join(dir, 'port');
  writeFileSync(file, '12345\n');
  const originals = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };
  const owner = Date.now();
  const bundleHash = buildRuntimeBundle(owner).hash;
  const convA = '11111111-1111-1111-1111-111111111111';
  const targetId = '22222222-2222-2222-2222-222222222222';
  const convC = '33333333-3333-3333-3333-333333333333';
  let livePath = `/c/${convA}`;
  let simulateRace = true;
  const navigatedTo = [];

  class FakeSocket {
    constructor() { this.readyState = 0; queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    send(raw) {
      const { id, params: { expression } } = JSON.parse(raw);
      let value;
      if (expression.includes('function installRuntime')) {
        value = true;
      } else if (expression.includes('.readState(')) {
        value = { owner, hash: bundleHash, runtimeId: 1, path: livePath, hasFooter: false };
      } else if (expression.includes('hasDeck:') && expression.includes('location.pathname')) {
        value = { path: livePath, focused: true, hasDeck: true, scope: 'local' };
        if (simulateRace) livePath = `/c/${convC}`;
      } else if (expression.includes('navigateToConversation')) {
        const pageSandbox = {
          location: { pathname: livePath },
          globalThis: {
            __agyPrismDeck: {
              owner,
              scope: 'local',
              navigateToConversation(conv) {
                navigatedTo.push(conv);
                return true;
              },
            },
          },
        };
        value = vm.runInNewContext(expression, pageSandbox);
      }
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value } } }) }));
    }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  globalThis.WebSocket = FakeSocket;
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ id: 'page', type: 'page', url: 'https://127.0.0.1:5351/', webSocketDebuggerUrl: 'ws://test' }] });

  let injector;
  try {
    injector = startDeckInjector(async () => ({ contextTokens: 100 }), { portFile: file, instanceTs: owner });
    await injector.tick();

    // Source-less call: path changes A -> C between probe and final eval -> must abort
    const racedOk = await injector.navigateToConversation(targetId);
    assert.equal(racedOk, false);
    assert.deepEqual(navigatedTo, []);

    // Control: steady path succeeds
    livePath = `/c/${convA}`;
    simulateRace = false;
    const steadyOk = await injector.navigateToConversation(targetId);
    assert.equal(steadyOk, true);
    assert.deepEqual(navigatedTo, [targetId]);
  } finally {
    await injector?.stop();
    globalThis.fetch = originals.fetch;
    globalThis.WebSocket = originals.WebSocket;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('VM runtime: repeated openOverviewTelemetry({ forceOpen: true }) during pending async reveal does not double-click toggle button', async (t) => {
  const h = createDeckVmHarness({ hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  h.ovPanel.style.display = 'none';
  h.ovBtn.addEventListener('click', () => { h.ovPanel.style.display = 'none'; });
  assert.equal(h.mount(1), true);
  assert.equal(h.apply(), true);

  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.ovBtnClickCount, 1);
  assert.equal(h.ovBtn.getAttribute('aria-pressed'), 'true');

  // Second forceOpen while async reveal is still display:none and ovBtn acknowledges aria-pressed="true"
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.ovBtnClickCount, 1, 'must not re-click toggle-overview-panel while pending async reveal is active');

  // Reveal panel and flush rAF + 120ms retry
  h.ovPanel.style.display = '';
  await new Promise((resolve) => setTimeout(resolve, 160));
  while (h.pendingRafCount > 0) h.flushRafs();

  assert.equal(h.ovBtnClickCount, 1);
  assert.equal(h.ovPanel.isConnected, true);
  assert.equal(h.ovPanel.style.display, '');
  const host = h.doc.getElementById('agy-overview-telemetry-host');
  assert.equal(host?.dataset.expanded, 'true');
  assert.equal(host?._scrollIntoViewCalls, 1);
});

test('VM runtime: stale-data route cleanup preserves Overview opening state already owned by current pathname', async (t) => {
  const pathA = '/c/11111111-1111-1111-1111-111111111111';
  const pathB = '/c/22222222-2222-2222-2222-222222222222';
  const h = createDeckVmHarness({ pathname: pathA, hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  h.ovPanel.style.display = 'none';
  h.ovBtn.addEventListener('click', () => { h.ovPanel.style.display = 'none'; });
  assert.equal(h.mount(1), true);
  assert.equal(h.apply({ contextTokens: 210_000 }, pathA, 1), true);

  // Navigate to conversation B before B's payload arrives, then open Overview on B with async reveal
  h.sandbox.history.pushState({}, '', pathB);
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.ovBtnClickCount, 1);
  assert.equal(h.ovBtn.getAttribute('aria-pressed'), 'true');

  // Allow run() timer tick to discard stale A data while location.pathname === pathB
  h.tickRuntime();
  assert.equal(h.sandbox.__agyPrismDeck.readState(1).needsData, true);

  // Apply B's payload and call openOverviewTelemetry({ forceOpen: true }) again before panel reveals
  assert.equal(h.apply({ contextTokens: 320_000 }, pathB, 1), true);
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.ovBtnClickCount, 1, 'must preserve Overview openingPending on pathB after stale-A cleanup');

  // Reveal panel and flush 120ms retry + rAFs
  h.ovPanel.style.display = '';
  await new Promise((resolve) => setTimeout(resolve, 160));
  while (h.pendingRafCount > 0) h.flushRafs();

  assert.equal(h.ovBtnClickCount, 1);
  assert.equal(h.ovPanel.isConnected, true);
  assert.equal(h.ovPanel.style.display, '');
  const host = h.doc.getElementById('agy-overview-telemetry-host');
  assert.equal(host?.dataset.expanded, 'true');
  assert.equal(host?._scrollIntoViewCalls, 1);
  assert.equal(host?.shadowRoot?.getElementById('ov-used-pct')?.textContent, '32%');
});

test('VM runtime: cross-route async reveal preserves openingPending across route A to route B without double-clicking toggle button', async (t) => {
  const pathA = '/c/11111111-1111-1111-1111-111111111111';
  const pathB = '/c/22222222-2222-2222-2222-222222222222';
  const h = createDeckVmHarness({ pathname: pathA, hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  h.ovPanel.style.display = 'none';
  h.ovBtn.addEventListener('click', () => { h.ovPanel.style.display = 'none'; });
  assert.equal(h.mount(1), true);
  assert.equal(h.apply({ contextTokens: 210_000 }, pathA, 1), true);

  // 1) Open Overview on route A while overview-panel remains display:none
  assert.equal(h.sandbox.__agyPrismDeck.openOverviewTelemetry({ forceOpen: true }), true);
  assert.equal(h.ovBtnClickCount, 1);
  assert.equal(h.ovBtn.getAttribute('aria-pressed'), 'true');

  // 2) Navigate to route B before async reveal completes
  h.sandbox.history.pushState({}, '', pathB);

  // 3) Click btnOpenOverview on B while still hidden, then apply B's payload (32%), reveal panel, and flush 120ms retry + rAFs
  h.strip().querySelector('[data-el="btnOpenOverview"]').click();
  assert.equal(h.ovBtnClickCount, 1, 'must not double-click shared native toggle-overview-panel across route A -> B while async reveal is in flight');
  assert.equal(h.apply({ contextTokens: 320_000 }, pathB, 1), true);

  h.ovPanel.style.display = '';
  await new Promise((resolve) => setTimeout(resolve, 160));
  while (h.pendingRafCount > 0) h.flushRafs();

  // 4) Verify single click, panel visible/connected, expanded Telemetry with 32%, and single scrollIntoView
  assert.equal(h.ovBtnClickCount, 1);
  assert.equal(h.ovPanel.isConnected, true);
  assert.equal(h.ovPanel.style.display, '');
  const host = h.doc.getElementById('agy-overview-telemetry-host');
  assert.equal(host?.dataset.expanded, 'true');
  assert.equal(host?.shadowRoot?.getElementById('ov-used-pct')?.textContent, '32%');
  assert.equal(host?._scrollIntoViewCalls, 1);
});

test('createPdfMeasureTextGuard isolates 0x0 connected canvas measureText, honors save/restore/reset/resize, and restores cleanly on dispose', () => {
  const prevDoc = globalThis.document;
  const prevCtx = globalThis.CanvasRenderingContext2D;
  const prevHtmlCanvas = globalThis.HTMLCanvasElement;
  const nativeFontSets = [];
  const nativeMeasureCalls = [];
  const nativeFillCalls = [];

  class FakeHTMLCanvas {
    constructor({ width = 300, height = 150, isConnected = false, ownerDocument = null } = {}) {
      this._width = width;
      this._height = height;
      this.isConnected = isConnected;
      this.ownerDocument = ownerDocument;
      this._ctx = null;
    }
    get width() { return this._width; }
    set width(v) {
      this._width = Number(v) || 0;
      if (this._ctx) this._ctx._resetNative();
    }
    get height() { return this._height; }
    set height(v) {
      this._height = Number(v) || 0;
      if (this._ctx) this._ctx._resetNative();
    }
    getContext(type) {
      if (type !== '2d') return null;
      if (!this._ctx) this._ctx = new FakeCtx2D(this);
      return this._ctx;
    }
  }

  class FakeCtx2D {
    constructor(canvas) {
      this.canvas = canvas;
      this._resetNative();
    }
    _resetNative() {
      this._font = '10px sans-serif';
      this._stack = [];
      this._direction = 'inherit';
      this.letterSpacing = '0px';
      this.textAlign = 'start';
    }
    get font() { return this._font; }
    set font(v) {
      const s = String(v).trim();
      nativeFontSets.push({ canvas: this.canvas, v: s });
      if (/invalid-font|^-/i.test(s)) return;
      if (s === '1.5em serif') { this._font = '30px serif'; return; }
      this._font = s;
    }
    get direction() { return this._direction; }
    set direction(v) { this._direction = String(v); }
    save() { this._stack.push(this._font); }
    restore() { if (this._stack.length) this._font = this._stack.pop(); }
    reset() { this._resetNative(); }
    measureText(text) {
      if (arguments.length === 0) throw new TypeError('1 argument required');
      const s = String(text);
      nativeMeasureCalls.push({ canvas: this.canvas, font: this._font, letterSpacing: this.letterSpacing, text: s });
      return { width: s.length * (parseFloat(this._font) || 10) * 0.5 + (parseFloat(this.letterSpacing) || 0) };
    }
    fillText(text, x, y) {
      nativeFillCalls.push({ canvas: this.canvas, font: this._font, text, x, y });
    }
    strokeText() {}
  }

  let detachedCanvas = null;
  globalThis.HTMLCanvasElement = FakeHTMLCanvas;
  globalThis.CanvasRenderingContext2D = FakeCtx2D;
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        detachedCanvas = new FakeHTMLCanvas({ width: 300, height: 150, isConnected: false, ownerDocument: globalThis.document });
        return detachedCanvas;
      }
      return {};
    },
  };

  const origMeasure = FakeCtx2D.prototype.measureText;
  const origFill = FakeCtx2D.prototype.fillText;
  const origStroke = FakeCtx2D.prototype.strokeText;
  const origSave = FakeCtx2D.prototype.save;
  const origRestore = FakeCtx2D.prototype.restore;
  const origReset = FakeCtx2D.prototype.reset;
  const origFontDesc = Object.getOwnPropertyDescriptor(FakeCtx2D.prototype, 'font');

  try {
    const guard = createPdfMeasureTextGuard();
    assert.equal(guard.isActive(), true);

    // Duplicate install must stay blocked even if a third-party wrapper sits on top of measureText
    const wrappedBeforeThirdParty = FakeCtx2D.prototype.measureText;
    const thirdPartyWrapper = function (...args) { return wrappedBeforeThirdParty.apply(this, args); };
    FakeCtx2D.prototype.measureText = thirdPartyWrapper;
    assert.equal(createPdfMeasureTextGuard().isActive(), false);
    FakeCtx2D.prototype.measureText = wrappedBeforeThirdParty;

    // 1. 0x0 connected PDF.js measurement canvas: absolute font + measureText redirect to detached canvas
    const pdfCanvas = new FakeHTMLCanvas({ width: 0, height: 0, isConnected: true, ownerDocument: globalThis.document });
    const pdfCtx = pdfCanvas.getContext('2d');
    pdfCtx.letterSpacing = '2px';
    pdfCtx.font = '18.5px sans-serif';
    assert.equal(pdfCtx.font, '18.5px sans-serif');
    const metrics = pdfCtx.measureText('Hello');
    assert.equal(metrics.width, 5 * 18.5 * 0.5 + 2);
    assert.equal(nativeFontSets.some(e => e.canvas === pdfCanvas), false, 'connected 0x0 canvas font setter must not touch live DOM');
    assert.equal(nativeMeasureCalls.some(e => e.canvas === pdfCanvas), false, 'connected 0x0 canvas measureText must not touch live DOM');
    assert.ok(detachedCanvas && nativeMeasureCalls.some(e => e.canvas === detachedCanvas && e.letterSpacing === '2px'));

    // 2. save/restore/reset and canvas.width self-assignment match native Canvas2D semantics
    pdfCtx.save();
    pdfCtx.font = '24px sans-serif';
    assert.equal(pdfCtx.font, '24px sans-serif');
    pdfCtx.restore();
    assert.equal(pdfCtx.font, '18.5px sans-serif');
    pdfCtx.reset();
    assert.equal(pdfCtx.font, '10px sans-serif');

    pdfCtx.font = '17px sans-serif';
    pdfCanvas.width = pdfCanvas.width; // native spec resets context to 10px sans-serif
    assert.equal(pdfCtx.font, '10px sans-serif');

    // 3. Relative line-height/em/negative fonts pass through natively without corrupting prior font
    pdfCtx.font = '1.5em serif';
    assert.equal(pdfCtx.font, '30px serif');
    pdfCtx.font = '-9px serif';
    assert.equal(pdfCtx.font, '30px serif');
    pdfCtx.font = '1em/20px serif';
    assert.equal(nativeFontSets.some(e => e.canvas === pdfCanvas && e.v === '1em/20px serif'), true);

    // 4. Re-entrant object toString() and 0-arg measureText() stay spec-safe
    const pdfCanvasB = new FakeHTMLCanvas({ width: 0, height: 0, isConnected: true, ownerDocument: globalThis.document });
    const pdfCtxB = pdfCanvasB.getContext('2d');
    pdfCtx.font = '18px sans-serif';
    pdfCtxB.font = '30px sans-serif';
    const reentrantW = pdfCtx.measureText({
      toString() {
        pdfCtxB.measureText('inner');
        return 'outer';
      },
    }).width;
    assert.equal(reentrantW, 5 * 18 * 0.5);
    assert.throws(() => pdfCtx.measureText(), TypeError);

    // 5. Resizing 0x0 canvas to nonzero resets context to default font per HTML spec
    pdfCtx.font = '14px monospace';
    pdfCanvas.width = 400;
    pdfCanvas.height = 200;
    pdfCtx.fillText('draw', 0, 0);
    assert.equal(nativeFillCalls.at(-1)?.font, '10px sans-serif');

    // 6. Hot-reload dispose() commits pending fonts on surviving 0x0 connected contexts
    pdfCtxB.font = '22px serif';
    guard.dispose();
    assert.equal(guard.isActive(), false);
    assert.equal(pdfCtxB.font, '22px serif', 'dispose must flush live pending fonts before restoring descriptors');
    assert.equal(FakeCtx2D.prototype.measureText, origMeasure);
    assert.equal(FakeCtx2D.prototype.fillText, origFill);
    assert.equal(FakeCtx2D.prototype.strokeText, origStroke);
    assert.equal(FakeCtx2D.prototype.save, origSave);
    assert.equal(FakeCtx2D.prototype.restore, origRestore);
    assert.equal(FakeCtx2D.prototype.reset, origReset);
    const restoredDesc = Object.getOwnPropertyDescriptor(FakeCtx2D.prototype, 'font');
    assert.equal(restoredDesc.get, origFontDesc.get);
    assert.equal(restoredDesc.set, origFontDesc.set);
  } finally {
    globalThis.document = prevDoc;
    globalThis.CanvasRenderingContext2D = prevCtx;
    globalThis.HTMLCanvasElement = prevHtmlCanvas;
  }
});

test('VM runtime: nav placement fast-path invalidates on sidebar mutation and uiObserver catches side-panel overview mounts while ignoring PDF churn', (t) => {
  const h = createDeckVmHarness({ pathname: '/c/11111111-1111-1111-1111-111111111111', hasToggleBtn: true, hasOverviewPanel: true });
  t.after(() => h.dispose());

  const navList = h.doc.querySelector('[data-testid="sidebar-navigation-items"]');
  assert.ok(navList, 'harness must provide sidebar-navigation-items');

  const auxSplit = h.doc.createElement('div');
  auxSplit.setAttribute('data-testid', 'aux-pane-split');
  const sideRight = h.doc.createElement('div');
  const scroller = h.doc.createElement('div');
  scroller.setAttribute('data-testid', 'side-panel-tab-strip-scroller');
  const pdfBox = h.doc.createElement('div');
  pdfBox.className = 'textLayer';
  const pdfSpan = h.doc.createElement('span');
  pdfBox.appendChild(pdfSpan);
  sideRight.appendChild(scroller);
  sideRight.appendChild(pdfBox);
  auxSplit.appendChild(sideRight);
  h.doc.body.appendChild(auxSplit);

  let styleCalls = 0;
  const origGetStyle = h.sandbox.getComputedStyle;
  h.sandbox.getComputedStyle = (el) => {
    if (el === navList) styleCalls++;
    return origGetStyle(el);
  };

  assert.equal(h.mount(1), true);
  const callsAfterMount = styleCalls;
  assert.ok(callsAfterMount > 0, 'initial nav placement should inspect sidebar container');
  assert.ok(h.doc.getElementById('agy-heatmap-nav-btn'), 'Insights nav button must mount');

  // Repeated readState() calls must reuse cached nav placement with zero extra getComputedStyle calls
  for (let i = 0; i < 5; i++) {
    h.sandbox.__agyPrismDeck.readState(1);
  }
  assert.equal(styleCalls, callsAfterMount, 'cached nav placement must skip repeated getComputedStyle walks');

  // Triggering mutations inside the right side panel PDF textLayer must NOT schedule uiSync rAFs
  while (h.pendingRafCount > 0) h.flushRafs();
  assert.equal(h.pendingRafCount, 0);
  const uiMo = [...h.activeMutationObservers].find((o) => o.targets.some((entry) => entry.target === h.doc.body));
  assert.ok(uiMo, 'uiObserver must observe document.body');
  uiMo.cb([{ type: 'childList', target: pdfBox, addedNodes: [pdfSpan], removedNodes: [] }]);
  assert.equal(h.pendingRafCount, 0, 'side-panel PDF preview mutations must not schedule uiSync');

  // Inserting a subtree containing overview-panel inside sideRight MUST schedule uiSync
  const ovWrap = h.doc.createElement('div');
  const nestedOv = h.doc.createElement('div');
  nestedOv.setAttribute('data-testid', 'overview-panel');
  ovWrap.appendChild(nestedOv);
  uiMo.cb([{ type: 'childList', target: sideRight, addedNodes: [ovWrap], removedNodes: [] }]);
  assert.ok(h.pendingRafCount > 0, 'appending overview-panel inside side panel must schedule uiSync');
  while (h.pendingRafCount > 0) h.flushRafs();

  // Mutating the sidebar invalidates nav placement cache so next readState re-evaluates placement
  uiMo.cb([{ type: 'childList', target: navList, addedNodes: [], removedNodes: [] }]);
  h.sandbox.__agyPrismDeck.readState(1);
  assert.ok(styleCalls > callsAfterMount, 'sidebar mutation must invalidate cached nav placement');
});
