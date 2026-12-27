import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDeckInjector, buildRuntimeBundle, resolveHeatmapNavPlacement, DECK_DOM_VERSION } from '../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs';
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
