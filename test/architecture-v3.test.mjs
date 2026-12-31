import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { UI_HTML, UI_VERSION } from '../agy-prism-ui/sidecars/agy_prism_ui/server.mjs';
import { createPresentation, PRESENTATION_VERSION, getPresentationScript } from '../agy-prism-ui/sidecars/agy_prism_ui/ui.mjs';
import { createOpticalThemeEngine, OPTICAL_THEME_VERSION, getOpticalThemeScript } from '../agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs';
import { createHeatmapRenderer, HEATMAP_UI_VERSION, getHeatmapRendererScript } from '../agy-prism-ui/sidecars/agy_prism_ui/heatmap_ui.mjs';
import { createOverviewRenderer, OVERVIEW_UI_VERSION, getOverviewRendererScript } from '../agy-prism-ui/sidecars/agy_prism_ui/overview_ui.mjs';
import { buildRuntimeBundle, DECK_DOM_VERSION } from '../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs';
import { buildDeckLensCss } from '../agy-prism-ui/sidecars/agy_prism_ui/deck/lens_styles.mjs';
import { parseReleaseVersion, compareVersions, selectReleaseForChannel } from '../agy-prism-ui/sidecars/agy_prism_ui/updater.mjs';

const SIDECAR_ROOT = fileURLToPath(new URL('../agy-prism-ui/sidecars/agy_prism_ui', import.meta.url));

test('v3.0 modular directories exist and all assembled browser scripts execute cleanly in isolated VMs', () => {
  for (const rel of [
    'views/sidebar_view.mjs',
    'views/sidebar_styles.mjs',
    'views/heatmap_page.mjs',
    'ui/locales.mjs',
    'ui/core.mjs',
    'ui/history_view.mjs',
    'ui/models_subagents_view.mjs',
    'ui/tooltips.mjs',
    'optical/palettes.mjs',
    'optical/styles.mjs',
    'optical/halo.mjs',
    'optical/stream_code.mjs',
    'heatmap_ui/themes_i18n.mjs',
    'heatmap_ui/helpers.mjs',
    'heatmap_ui/styles.mjs',
    'heatmap_ui/day_popover.mjs',
    'heatmap_ui/full_view.mjs',
    'heatmap_ui/home_card.mjs',
    'deck/constants.mjs',
    'deck/lens_styles.mjs',
    'deck/subagent_pane.mjs',
    'deck/view_model.mjs',
    'deck/page_mount.mjs',
    'deck/pdf_perf.mjs',
    'deck/runtime.mjs',
    'deck/ownership.mjs',
    'deck/transport.mjs',
  ]) {
    assert.equal(existsSync(join(SIDECAR_ROOT, rel)), true, `missing modular file: ${rel}`);
  }

  // Evaluate each serialized browser script inside a clean VM with zero module imports.
  const sandbox = {
    globalThis: {},
    URL,
    URLSearchParams,
    Intl,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    WeakMap,
    Symbol,
    RegExp,
    Error,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(getPresentationScript(), sandbox);
  assert.equal(sandbox.__agyPrismPresentation.version, PRESENTATION_VERSION);
  assert.equal(typeof sandbox.__agyPrismPresentation.renderSubagentsSection, 'function');
  assert.equal(typeof sandbox.__agyPrismPresentation.bindOpticalTooltips, 'function');

  vm.runInNewContext(getOpticalThemeScript(), sandbox);
  assert.equal(sandbox.__agyPrismOptical.version, OPTICAL_THEME_VERSION);
  assert.equal(typeof sandbox.__agyPrismOptical.buildCss, 'function');

  vm.runInNewContext(getHeatmapRendererScript(), sandbox);
  assert.equal(sandbox.__agyPrismHeatmapUI.version, HEATMAP_UI_VERSION);
  assert.equal(typeof sandbox.__agyPrismHeatmapUI.buildFullHtml, 'function');
  assert.equal(typeof sandbox.__agyPrismHeatmapUI.buildHomeHtml, 'function');

  vm.runInNewContext(getOverviewRendererScript(), sandbox);
  assert.equal(sandbox.__agyPrismOverviewUI.version, OVERVIEW_UI_VERSION);

  const bundle = buildRuntimeBundle(12345, 'local');
  assert.ok(bundle.code.includes(DECK_DOM_VERSION));
  assert.ok(bundle.code.includes('function buildDeckLensCss('));
  assert.ok(bundle.code.includes('function createPdfMeasureTextGuard('));
  assert.match(UI_VERSION, /^[0-9a-f]{12}$/);
  assert.match(DECK_DOM_VERSION, /^[0-9a-f]{12}$/);
});

test('v3.0 modern native CSS uses @layer, @container, and light-dark() across Shadow DOM and sidebar while preserving host overrides', () => {
  // 1. Sidebar view CSS
  assert.ok(UI_HTML.includes('@layer tokens, base, components, states, overrides;'));
  assert.ok(UI_HTML.includes('body.vscode-dark { color-scheme: dark; }'));
  assert.ok(UI_HTML.includes('@container stats (min-width: 420px)'));
  assert.ok(UI_HTML.includes('light-dark('));
  assert.ok(UI_HTML.includes('body[data-context-tone="warning"] #used-pct { color: var(--agy-warn-fg); }'));
  assert.ok(!UI_HTML.includes('body[data-context-tone="warning"] #used-pct { color: light-dark(#d97706, #d4940a) !important; }'));

  // 2. Prism Lens Shadow DOM CSS
  const lensCss = buildDeckLensCss(createPresentation().OPTICAL_TOOLTIP_CSS);
  assert.ok(lensCss.includes('@layer base, components, popovers, states, overrides;'));
  assert.ok(lensCss.includes('@container (max-width: 39px)'));
  assert.ok(lensCss.includes('light-dark('));
  assert.ok(!lensCss.includes('light-dark(#d97706, #d4940a) !important'));
  assert.ok(!lensCss.includes('light-dark(#dc2626, #e06c75) !important'));

  // 3. Insights full dashboard & Home card Shadow DOM CSS
  const hm = createHeatmapRenderer();
  const fullHtml = hm.buildFullHtml({ sources: { all: { totals: {}, activity: {} } } }, { dark: true, showClose: true });
  assert.ok(fullHtml.includes('@layer tokens, base, layout, components, popovers;'));
  assert.ok(fullHtml.includes('container-name: hm-page;'));
  assert.ok(fullHtml.includes('@container hm-page (max-width: 780px)'));
  assert.ok(fullHtml.includes('color-scheme: dark;'));
  assert.ok(fullHtml.includes('light-dark('));
  assert.ok(!fullHtml.includes('@media (max-width: 780px)'));

  const homeHtml = hm.buildHomeHtml({ sources: { all: { totals: {}, activity: {} } } }, { dark: false, collapsed: false });
  assert.ok(homeHtml.includes('@layer tokens, base, layout, components, popovers;'));
  assert.ok(homeHtml.includes('container-name: hm-home;'));
  assert.ok(homeHtml.includes('@container hm-home (max-width: 620px)'));
  assert.ok(homeHtml.includes('color-scheme: light;'));
  assert.ok(homeHtml.includes('light-dark('));
  assert.ok(!homeHtml.includes('@media (max-width: 620px)'));

  const standaloneFull = hm.buildFullHtml({ sources: { all: { totals: {}, activity: {} } } }, { dark: true, showClose: false });
  assert.match(standaloneFull, /:host,\s*\.hm-wrap\s*\{\s*color-scheme:\s*dark;/);

  // 4. Overview Telemetry Shadow DOM CSS
  const ovSrc = createOverviewRenderer.toString();
  assert.ok(ovSrc.includes('@layer base, components, states;'));
  assert.ok(ovSrc.includes('@layer states {'));
  assert.ok(ovSrc.includes('contain: inline-size;'));

  // 5. Optical theme keeps host overrides unlayered while layering plugin-owned rules
  const optCss = createOpticalThemeEngine().buildCss();
  assert.ok(optCss.includes('@layer agy-optical-own;'));
  assert.ok(optCss.includes('@layer agy-optical-own {'));
  assert.ok(optCss.includes('--sidebar: #EBF1F8 !important;'));
  assert.ok(optCss.includes('animation-play-state: paused !important;'));
});

test('updater classifies v3.0.0-pre on the preview channel without affecting stable users', () => {
  const parsed = parseReleaseVersion('v3.0.0-pre');
  assert.deepEqual(parsed, {
    raw: 'v3.0.0-pre',
    major: 3,
    minor: 0,
    patch: 0,
    preTag: 'pre',
    preNum: 0,
    channel: 'preview',
  });
  assert.ok(compareVersions('v3.0.0-pre', 'v2.3.3') > 0);
  assert.ok(compareVersions('v3.0.0', 'v3.0.0-pre') > 0);

  const mkZip = (tag) => [{ name: `agy-prism-ui-${tag}.zip`, browser_download_url: `https://github.com/Chiron-404/agy-prism-ui/releases/download/${tag}/agy-prism-ui-${tag}.zip` }];
  const releases = [
    { tag_name: 'v3.0.0-pre', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre') },
    { tag_name: 'v2.3.3', prerelease: false, draft: false, assets: mkZip('v2.3.3') },
    { tag_name: 'v2.3.3-dev', prerelease: true, draft: false, assets: mkZip('v2.3.3-dev') },
  ];
  assert.equal(selectReleaseForChannel(releases, 'preview')?.tag, 'v3.0.0-pre');
  assert.equal(selectReleaseForChannel(releases, 'stable')?.tag, 'v2.3.3');
  assert.equal(selectReleaseForChannel(releases, 'dev')?.tag, 'v2.3.3-dev');

  // Dev prerelease tag v3.0.0-pre-dev routes to dev channel and orders between v2.3.3-dev and v3.0.0-dev
  assert.equal(parseReleaseVersion('v3.0.0-pre-dev')?.channel, 'dev');
  assert.ok(compareVersions('v3.0.0-pre-dev', 'v2.3.3-dev') > 0);
  assert.ok(compareVersions('v3.0.0-dev', 'v3.0.0-pre-dev') > 0);
  const devReleases = [
    { tag_name: 'v3.0.0-pre-dev', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre-dev') },
    ...releases,
  ];
  assert.equal(selectReleaseForChannel(devReleases, 'dev')?.tag, 'v3.0.0-pre-dev');
  assert.equal(selectReleaseForChannel(devReleases, 'preview')?.tag, 'v3.0.0-pre');

  // Pre-release iteration v3.0.0-pre2 / v3.0.0-pre2-dev outranks v3.0.0-pre / v3.0.0-pre-dev while staying below v3.0.0 / v3.0.0-dev
  assert.equal(parseReleaseVersion('v3.0.0-pre2')?.channel, 'preview');
  assert.ok(compareVersions('v3.0.0-pre2', 'v3.0.0-pre') > 0);
  assert.ok(compareVersions('v3.0.0', 'v3.0.0-pre2') > 0);
  assert.equal(parseReleaseVersion('v3.0.0-pre2-dev')?.channel, 'dev');
  assert.ok(compareVersions('v3.0.0-pre2-dev', 'v3.0.0-pre-dev') > 0);
  assert.ok(compareVersions('v3.0.0-dev', 'v3.0.0-pre2-dev') > 0);
  const pre2Releases = [
    ...devReleases,
    { tag_name: 'v3.0.0-pre2', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre2') },
    { tag_name: 'v3.0.0-pre2-dev', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre2-dev') },
  ];
  assert.equal(selectReleaseForChannel(pre2Releases, 'preview')?.tag, 'v3.0.0-pre2');
  assert.equal(selectReleaseForChannel(pre2Releases, 'dev')?.tag, 'v3.0.0-pre2-dev');
  assert.equal(selectReleaseForChannel(pre2Releases, 'stable')?.tag, 'v2.3.3');

  // Pre-release iteration v3.0.0-pre3 / v3.0.0-pre3-dev outranks pre2 while staying below v3.0.0 / v3.0.0-dev
  assert.equal(parseReleaseVersion('v3.0.0-pre3')?.channel, 'preview');
  assert.ok(compareVersions('v3.0.0-pre3', 'v3.0.0-pre2') > 0);
  assert.ok(compareVersions('v3.0.0', 'v3.0.0-pre3') > 0);
  assert.equal(parseReleaseVersion('v3.0.0-pre3-dev')?.channel, 'dev');
  assert.ok(compareVersions('v3.0.0-pre3-dev', 'v3.0.0-pre2-dev') > 0);
  assert.ok(compareVersions('v3.0.0-dev', 'v3.0.0-pre3-dev') > 0);
  const pre3Releases = [
    ...pre2Releases,
    { tag_name: 'v3.0.0-pre3', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre3') },
    { tag_name: 'v3.0.0-pre3-dev', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre3-dev') },
  ];
  assert.equal(selectReleaseForChannel(pre3Releases, 'preview')?.tag, 'v3.0.0-pre3');
  assert.equal(selectReleaseForChannel(pre3Releases, 'dev')?.tag, 'v3.0.0-pre3-dev');
  assert.equal(selectReleaseForChannel(pre3Releases, 'stable')?.tag, 'v2.3.3');

  // Pre-release iteration v3.0.0-pre4 / v3.0.0-pre4-dev outranks pre3 while staying below v3.0.0 / v3.0.0-dev
  assert.equal(parseReleaseVersion('v3.0.0-pre4')?.channel, 'preview');
  assert.ok(compareVersions('v3.0.0-pre4', 'v3.0.0-pre3') > 0);
  assert.ok(compareVersions('v3.0.0', 'v3.0.0-pre4') > 0);
  assert.equal(parseReleaseVersion('v3.0.0-pre4-dev')?.channel, 'dev');
  assert.ok(compareVersions('v3.0.0-pre4-dev', 'v3.0.0-pre3-dev') > 0);
  assert.ok(compareVersions('v3.0.0-dev', 'v3.0.0-pre4-dev') > 0);
  const pre4Releases = [
    ...pre3Releases,
    { tag_name: 'v3.0.0-pre4', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre4') },
    { tag_name: 'v3.0.0-pre4-dev', prerelease: true, draft: false, assets: mkZip('v3.0.0-pre4-dev') },
  ];
  assert.equal(selectReleaseForChannel(pre4Releases, 'preview')?.tag, 'v3.0.0-pre4');
  assert.equal(selectReleaseForChannel(pre4Releases, 'dev')?.tag, 'v3.0.0-pre4-dev');
  assert.equal(selectReleaseForChannel(pre4Releases, 'stable')?.tag, 'v2.3.3');
});

test('serialized Insights renderFullHeatmap and renderHomeHeatmapCard bind all interactive buttons without ReferenceError', () => {
  const mkNode = (attrs = {}) => {
    const listeners = new Map();
    const el = {
      dataset: {},
      style: {
        _map: new Map(),
        setProperty(k, v) { this._map.set(k, String(v)); },
        getPropertyValue(k) { return this._map.get(k) || ''; },
      },
      hidden: false,
      checked: true,
      isConnected: true,
      textContent: '',
      title: '',
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      setAttribute(k, v) { attrs[k] = String(v); },
      removeAttribute(k) { delete attrs[k]; },
      hasAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k); },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const list = listeners.get(type);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      dispatch(type, ev = {}) {
        const event = { stopPropagation() {}, preventDefault() {}, ...ev };
        for (const fn of [...(listeners.get(type) || [])]) fn(event);
      },
      clearListeners() { listeners.clear(); },
      replaceChildren() {},
      getBoundingClientRect() { return { left: 0, top: 0, right: 320, bottom: 200, width: 320, height: 200 }; },
    };
    return el;
  };

  const sandbox = {
    globalThis: {},
    document: {
      hidden: false,
      documentElement: mkNode(),
      createRange() { return { createContextualFragment(s) { return { _html: s }; } }; },
      addEventListener() {},
      removeEventListener() {},
    },
    URL,
    URLSearchParams,
    Intl,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    WeakMap,
    Symbol,
    RegExp,
    Error,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(getPresentationScript(), sandbox);
  vm.runInNewContext(getHeatmapRendererScript(), sandbox);

  const sampleData = {
    generatedAt: 1798391896000,
    counts: { all: 5, app: 3, ide: 2, cli: 0 },
    sources: {
      all: {
        totals: { totalTokens: 12000, inputTokens: 2000, cacheTokens: 8000, outputTokens: 2000, cacheHitRate: 80, conversationCount: 5, mainCount: 4, subagentCount: 1 },
        activity: { activeDays: 2, currentStreak: 1, longestStreak: 2, peakDay: { d: '2026-12-27', t: 8000 } },
        weeks52: { days: [{ d: '2026-12-27', t: 8000, i: 1500, c: 5000, o: 1500, n: 3, l: 2 }], scale: { levels: [0, 1000, 5000, 10000, 50000] } },
        last14Days: [{ d: '2026-12-27', label: '12/27', t: 8000, n: 3 }],
        monthly: [{ m: '2026-12', t: 12000, cum: 12000 }],
      },
      app: {
        totals: { totalTokens: 8000, inputTokens: 1500, cacheTokens: 5000, outputTokens: 1500, cacheHitRate: 76.9, conversationCount: 3, mainCount: 3, subagentCount: 0 },
        activity: { activeDays: 1, currentStreak: 1, longestStreak: 1, peakDay: { d: '2026-12-27', t: 8000 } },
        weeks52: { days: [{ d: '2026-12-27', t: 8000, i: 1500, c: 5000, o: 1500, n: 3, l: 2 }], scale: { levels: [0, 1000, 5000, 10000, 50000] } },
        last14Days: [{ d: '2026-12-27', label: '12/27', t: 8000, n: 3 }],
        monthly: [{ m: '2026-12', t: 8000, cum: 8000 }],
      },
    },
  };

  // Full Insights dashboard interactive binding verification
  const nodes = {
    '[data-hm-full-card]': mkNode(),
    '[data-hm-day-pop]': mkNode(),
    '[data-hm-hover-tip]': mkNode(),
    '[data-hm-meta14]': mkNode(),
    '[data-hm-meta-mon]': mkNode(),
    '[data-hm-action="optical-toggle"]': mkNode(),
    '.hm-opt-pop': mkNode(),
    '[data-hm-action="update-toggle"]': mkNode(),
    '.hm-upd-pop': mkNode(),
    '.hm-wrap': mkNode(),
    '[data-hm-action="refresh"]': mkNode(),
    '[data-hm-action="close"]': mkNode(),
    '[data-hm-action="update-check"]': mkNode(),
    '[data-hm-action="update-apply"]': mkNode(),
    '[data-hm-action="optical-reset"]': mkNode(),
    '[data-upd-chk="autoCheckUpdates"]': mkNode(),
  };
  const bar14 = mkNode({ 'data-b14-idx': '0' });
  const monNode = mkNode({ 'data-mon-idx': '0' });
  const srcAppBtn = mkNode({ 'data-hm-src': 'app' });
  const swatchBtn = mkNode({ 'data-hm-theme': 'ember' });
  const optLangBtn = mkNode({ 'data-opt-lang': 'en' });
  const fullRoot = mkNode();
  fullRoot.replaceChildren = () => {
    for (const node of [...Object.values(nodes), bar14, monNode, srcAppBtn, swatchBtn, optLangBtn]) {
      node.clearListeners();
    }
  };
  fullRoot.querySelector = (sel) => nodes[sel] || null;
  fullRoot.querySelectorAll = (sel) => {
    if (sel === '.hm-bar14') return [bar14];
    if (sel === '[data-mon-idx]') return [monNode];
    if (sel === '[data-hm-src]') return [srcAppBtn];
    if (sel === '[data-hm-theme]') return [swatchBtn];
    if (sel === '[data-opt-lang]') return [optLangBtn];
    return [];
  };

  const events = [];
  sandbox.__agyPrismHeatmapUI.renderFullHeatmap(fullRoot, sampleData, {
    prefs: { language: 'zh-CN', updateChannel: 'preview' },
    onRefresh: () => events.push('refresh'),
    onClose: () => events.push('close'),
    onThemeChange: (th) => events.push(`theme:${th}`),
    onUpdatePrefs: (patch) => events.push(`prefs:${Object.keys(patch).join(',')}`),
    onCheckUpdate: (ch) => events.push(`check:${ch}`),
    onApplyUpdate: (ch) => events.push(`apply:${ch}`),
    onUpdOpenChange: (open) => events.push(`updOpen:${open}`),
  });

  bar14.dispatch('mouseenter');
  assert.ok(nodes['[data-hm-meta14]'].textContent.includes('12/27'));
  monNode.dispatch('mouseenter');
  assert.ok(nodes['[data-hm-meta-mon]'].textContent.includes('2026-12'));

  nodes['[data-hm-action="optical-toggle"]'].dispatch('click');
  assert.equal(nodes['.hm-opt-pop'].getAttribute('data-open'), 'true');
  nodes['[data-hm-action="update-toggle"]'].dispatch('click');
  assert.equal(nodes['.hm-upd-pop'].getAttribute('data-open'), 'true');
  assert.equal(nodes['.hm-opt-pop'].getAttribute('data-open'), 'false');

  nodes['[data-hm-action="refresh"]'].dispatch('click');
  nodes['[data-hm-action="close"]'].dispatch('click');
  nodes['[data-hm-action="update-check"]'].dispatch('click');
  nodes['[data-hm-action="update-apply"]'].dispatch('click');
  optLangBtn.dispatch('click');
  swatchBtn.dispatch('click');
  srcAppBtn.dispatch('click');

  assert.deepEqual(events, [
    'updOpen:true',
    'refresh',
    'close',
    'check:preview',
    'apply:preview',
    'prefs:language,settingsLanguage',
    'theme:ember',
  ]);
  assert.equal(fullRoot._hmState.source, 'app');

  // Home Insights card interactive binding verification
  const homeNodes = {
    '.hm-home-card': mkNode(),
    '.hm-home-body': mkNode(),
    '.hm-home-stats': mkNode(),
    '[data-hm-home-detail]': mkNode(),
    '[data-hm-day-pop]': mkNode(),
    '[data-hm-hover-tip]': mkNode(),
    '[data-hm-home="open"]': mkNode(),
    '[data-hm-home="toggle"]': mkNode(),
    '[data-hm-home="update"]': mkNode(),
  };
  const homeRoot = mkNode();
  homeRoot.querySelector = (sel) => homeNodes[sel] || null;
  homeRoot.querySelectorAll = () => [];
  const homeEvents = [];
  sandbox.__agyPrismHeatmapUI.renderHomeHeatmapCard(homeRoot, sampleData, {
    prefs: { language: 'zh-CN' },
    onOpenFull: () => homeEvents.push('open'),
    onOpenUpdate: () => homeEvents.push('update'),
  });
  homeNodes['[data-hm-home="open"]'].dispatch('click');
  homeNodes['[data-hm-home="update"]'].dispatch('click');
  homeNodes['[data-hm-home="toggle"]'].dispatch('click');
  assert.deepEqual(homeEvents, ['open', 'update']);
  assert.equal(typeof homeRoot._tipDispose, 'function', 'Home card must keep its optical tooltip disposer active');
  sandbox.__agyPrismHeatmapUI.cleanupHeatmapRoot(homeRoot);
  sandbox.__agyPrismHeatmapUI.cleanupHeatmapRoot(fullRoot);

  // Collapsed Home SVG rule must sit in @layer components after .hm-home-svg so it is not overridden by width: 100%
  const homeHtml = sandbox.__agyPrismHeatmapUI.buildHomeHtml(sampleData, { dark: false, collapsed: true });
  const compLayerIdx = homeHtml.indexOf('@layer components {');
  const genericSvgIdx = homeHtml.indexOf('.hm-home-svg { width: 100%;');
  const collapsedSvgIdx = homeHtml.indexOf('.hm-home-collapsed .hm-home-svg { width: min(280px, 100%);');
  assert.ok(compLayerIdx > 0 && genericSvgIdx > compLayerIdx && collapsedSvgIdx > genericSvgIdx);
});

test('runtime preserves pending user actions on unsolicited sync, discards malformed cache, and revalidates iframe takeover path', () => {
  // 1) authoritative_iframe takeover must abort when navigation moved away from EXPECTED_PATH
  const takeoverBundle = buildRuntimeBundle(2000, 'wsl:Ubuntu', {
    webPort: 55111,
    forceTakeover: true,
    takeoverReason: 'authoritative_iframe',
    expectedPrevOwner: 1000,
    expectedPath: '/',
  });
  const iframeEl = {
    getAttribute: () => 'plugin://agy-prism-ui--agy_prism_ui-55111/ui.html',
    hidden: false,
    style: {},
    closest: () => null,
  };
  let disposedPrev = false;
  const navSandbox = {
    globalThis: {},
    location: { pathname: '/c/11111111-2222-3333-4444-555555555555' },
    document: { querySelectorAll: () => [iframeEl] },
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
  };
  navSandbox.globalThis = navSandbox;
  navSandbox.__agyPrismDeck = {
    owner: 1000,
    scope: 'local',
    lastPingAt: Date.now(),
    ownsActiveConv: false,
    dispose() { disposedPrev = true; },
  };
  const takeoverResult = vm.runInNewContext(takeoverBundle.code, navSandbox);
  assert.equal(takeoverResult, 'other_scope');
  assert.equal(disposedPrev, false);

  // 2) Runtime discards malformed cached heatmap JSON and preserves pending actions across unsolicited background pushes
  let removedBadCache = false;
  const docEl = { dataset: {}, style: { setProperty() {}, getPropertyValue() { return ''; } }, addEventListener() {}, removeEventListener() {} };
  const rtSandbox = {
    globalThis: {},
    window: {},
    location: { pathname: '/' },
    localStorage: {
      getItem: (k) => (k === 'agyPrismUi.hmCacheV1' ? JSON.stringify({ sources: { all: { weeks52: { days: [null] } } } }) : null),
      setItem() {},
      removeItem: (k) => { if (k === 'agyPrismUi.hmCacheV1') removedBadCache = true; },
    },
    document: {
      hidden: false,
      documentElement: docEl,
      body: null,
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
      addEventListener() {},
      removeEventListener() {},
    },
    URL,
    URLSearchParams,
    Intl,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    WeakMap,
    Symbol,
    RegExp,
    Error,
    console,
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 1,
    clearInterval() {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  };
  rtSandbox.globalThis = rtSandbox;
  rtSandbox.window = rtSandbox;
  const rtBundle = buildRuntimeBundle(3000, 'local', { webPort: 55111 });
  assert.equal(vm.runInNewContext(rtBundle.code, rtSandbox), true);
  assert.equal(removedBadCache, true, 'malformed cached heatmap payload must be discarded');
  assert.equal(rtSandbox.__agyPrismDeck.applyOptical({ language: 'en' }, 3000, null, 'local'), true);
  assert.equal(rtSandbox.__agyPrismDeck.applyUpdateStatus({ state: 'idle' }, 3000, null, 'local'), true);
  rtSandbox.__agyPrismDeck.dispose();
});
