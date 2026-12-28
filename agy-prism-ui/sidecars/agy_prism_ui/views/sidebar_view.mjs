import { createHash } from 'node:crypto';
import { buildSidebarStyles } from './sidebar_styles.mjs';

const PV_SVG = {
  db: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/></svg>',
  clock: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
  cal: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  warn: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><circle cx="12" cy="17" r=".8" fill="currentColor"/></svg>',
  ring: '<svg width="13" height="13" viewBox="0 0 18 18" style="transform:rotate(-90deg);flex-shrink:0"><circle cx="9" cy="9" r="6.5" fill="none" stroke="rgba(142,142,147,0.28)" stroke-width="2.4"/><circle cx="9" cy="9" r="6.5" fill="none" stroke="#4ea84e" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="40.84" stroke-dashoffset="6.1"/></svg>',
};

const PV_CARD_PREVIEW = {
  highlightActiveModel: `<div class="pv-active-model">
    <div class="pv-qm-row pv-qm-active"><span class="pv-qm-name">Gemini<span class="pv-qm-dot"></span></span><span class="pv-qm-bar"><span style="width:85%"></span></span><span class="pv-qm-pct">85%</span></div>
    <div class="pv-qm-row pv-qm-other"><span class="pv-qm-name">Claude</span><span class="pv-qm-bar"><span style="width:60%"></span></span><span class="pv-qm-pct">60%</span></div>
  </div>`,
  hideUnavailableQuota: `<div class="pv-hide-quota">
    <span class="pv-pill pv-hq-pill"><span class="pv-hq-miss">${PV_SVG.clock}<span>--%</span></span><span class="pv-hq-keep">${PV_SVG.cal}<span>85%</span></span></span>
    <span class="pv-pill pv-hq-pill"><span class="pv-hq-zero">${PV_SVG.clock}<span>0%</span></span><span class="pv-hq-keep">${PV_SVG.cal}<span>85%</span></span></span>
  </div>`,
  showCacheWarnings: `<div class="pv-cache-warn">
    <span class="pv-pill pv-ca-1">${PV_SVG.db}<span>&lt;3m</span></span>
    <span class="pv-pill pv-ca-2">${PV_SVG.db}<span>3m+</span></span>
    <span class="pv-pill pv-ca-3">${PV_SVG.db}<span>4m+</span></span>
  </div>`,
  showContextWarnings: `<div class="pv-ctx-warn">
    <span class="pv-pill pv-cw-1">${PV_SVG.db}<span class="pv-cw-val">40%</span></span>
    <span class="pv-pill pv-cw-2">${PV_SVG.db}<span class="pv-cw-val">80%</span></span>
    <span class="pv-pill pv-cw-3">${PV_SVG.db}<span class="pv-cw-val">95%</span></span>
  </div>`,
  showRequestErrors: `<div class="pv-err-strip">
    <span class="pv-pill">${PV_SVG.db}<span>42%</span></span>
    <span class="pv-pill">${PV_SVG.clock}<span>85%</span></span>
    <span class="pv-pill pv-pill-err">${PV_SVG.warn}<span>429</span></span>
  </div>`,
  showRequestMetrics: `<div class="pv-req-line">
    <div class="pv-pill pv-req-pill"><span>TTFT 1.0s–3.0s</span><span><b>100.0 tok/s</b></span></div>
  </div>`,
};

const renderCheckCard = ({ id, helpId = id, key, tip = '', checked = false, preview = PV_CARD_PREVIEW[key] || '' }) => `
  <div class="setting-card${tip ? ' metric-setting' : ''}" data-setting-card="${key}" data-checked="${checked}">
    <div class="setting-head">
      <label class="setting-check">
        <input id="${id}" name="${key}" type="checkbox"${checked ? ' checked' : ''}${tip ? ` aria-describedby="help-${helpId}"` : ''} />
        <span data-i18n="${key}"></span>
      </label>${tip ? `<span class="setting-help-dot" aria-hidden="true">?</span>` : ''}
    </div>
    ${preview ? `<div class="setting-preview" aria-hidden="true">${preview}</div>` : ''}
    ${tip ? `<div class="metric-help" id="help-${helpId}" role="tooltip" data-i18n="${tip}"></div>` : ''}
  </div>`;

const renderPickCard = (key, items) => `
  <div class="setting-card" data-setting-card="${key}">
    <div class="setting-head"><span class="setting-label" data-i18n="${key}"></span>
      <div class="pv-pick-inline">
        ${items.map(([val, labelKey, iconHtml]) => `<button type="button" class="pv-swatch pv-swatch-icon" data-pick-setting="${key}" data-pick-value="${val}" data-pick-label="${labelKey}">${iconHtml}</button>`).join('')}
      </div>
    </div>
  </div>`;

// Segmented option control styled like the settings switches.
// Icon options are labelled for screen readers via data-pick-label.
const renderSeg = (key, options) => `<div class="setting-seg" role="group">${options.map(([value, labelKey, icon]) => `<button type="button" class="setting-seg-opt" data-pick-setting="${key}" data-pick-value="${value}" data-pick-label="${labelKey}">${icon}</button>`).join('')}</div>`;
const LAYOUT_OPTIONS = [
  ['columns', 'layoutColumns', '<span class="seg-ico seg-ico-cols" aria-hidden="true"><i></i><i></i><i></i></span>'],
  ['rows', 'layoutRows', '<span class="seg-ico seg-ico-rows" aria-hidden="true"><i></i><i></i><i></i></span>'],
];
const MARKER_OPTIONS = [
  ['square', 'markerSquare', '<span class="seg-ico seg-ico-marker" aria-hidden="true"></span>'],
  ['dot', 'markerDot', '<span class="seg-ico seg-ico-marker seg-ico-dot" aria-hidden="true"></span>'],
];

// Column-field editor shown inside the context preview: one row per field
// (name / value / percent), visible rows first in the saved order, hidden rows
// struck through at the bottom. Shared with the page script via toString().
export function renderFieldEditor(prefs, labels) {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const items = [['turn0', '#d4940a', '14.6K', '3%'], ['read', '#388bfd', '120K', '23%'], ['think', '#00b386', '30.8K', '6%'], ['write', '#e86a24', '16.1K', '3%']];
  const keys = { label: 'columnLabel', value: 'columnValue', percent: 'columnPercent' };
  const names = { label: 'fieldName', value: 'fieldValue', percent: 'fieldPercent' };
  const order = String(prefs.columnOrder || 'label,value,percent').split(',');
  const on = field => prefs[keys[field]] === true;
  const sorted = [...order.filter(on), ...order.filter(field => !on(field))];
  return sorted.map(field => `<div class="pv-field-row" data-field="${esc(field)}" data-on="${on(field)}"${on(field) ? ' draggable="true"' : ''} title="${esc(labels.fieldDragTip || '')}">`
    + `<span class="pv-field-grip" aria-hidden="true"></span>`
    + items.map(([key, color, value, pct]) => `<span class="pv-field-cell" style="--pv-c:${color}">${esc(field === 'label' ? (labels[key] || key) : field === 'value' ? value : pct)}</span>`).join('')
    + `<button type="button" class="pv-field-toggle" role="switch" aria-checked="${on(field)}" aria-label="${esc(labels[names[field]] || field)}" data-toggle-setting="${esc(keys[field])}"></button></div>`).join('');
}

const PV_CONTEXT_ITEMS = [['turn0', '#d4940a', '14.6K', '3%'], ['read', '#388bfd', '120K', '23%'], ['think', '#00b386', '30.8K', '6%'], ['write', '#e86a24', '16.1K', '3%']];
const PV_TURN_ITEMS = [['elapsed', 'turnLabel', '42s'], ['requests', 'turnReqsLabel', '2'], ['thinking', 'turnThinking', '640'], ['write', 'turnWrite', '1.4K']];

export function createSidebarView({
  presentation,
  getPresentationScript,
  defaultSettings,
  currentVersion = '0.0.0',
  devConsoleStyles = '',
  devConsoleMarkup = '',
  devConsoleClientScript = '',
}) {
  const UI_HTML_TEMPLATE = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Agy Prism UI</title>
  <script src="/preload.js"></script>
  <style>${buildSidebarStyles(presentation, devConsoleStyles)}</style>
</head>
<body>
  <main class="sidebar-content">
  <div class="sidebar-nav">
    <div class="sidebar-tabs" role="tablist" aria-label="Sidebar 页面" data-view="stats">
      <button type="button" id="sidebar-tab-stats" role="tab" aria-selected="true" aria-controls="sidebar-stats" tabindex="0">统计</button>
      <span class="sidebar-toggle-track" aria-hidden="true"><span class="sidebar-toggle-thumb"></span></span>
      <button type="button" id="sidebar-tab-settings" role="tab" aria-selected="false" aria-controls="sidebar-settings" tabindex="-1">设置</button>
      <button type="button" id="sidebar-tab-dev" role="tab" aria-selected="false" aria-controls="sidebar-dev" tabindex="-1">开发</button>
    </div>
  </div>
  <aside class="cdp-notice" id="cdp-notice" role="status" hidden>
    <div class="cdp-notice-title" id="cdp-notice-title" data-cdp-i18n="cdpTitle">底栏透镜未启用</div>
    <p id="cdp-notice-body" data-cdp-i18n="cdpBody"></p>
    <details id="cdp-notice-default-steps">
      <summary data-cdp-i18n="cdpHow">设置方法</summary>
      <ol>
        <li><span data-cdp-i18n="cdpScript"></span> <code>powershell -ExecutionPolicy Bypass -File scripts\\enable-cdp.ps1</code></li>
        <li><span data-cdp-i18n="cdpManual"></span> <code>--remote-debugging-port=0</code></li>
        <li data-cdp-i18n="cdpRestart"></li>
      </ol>
    </details>
    <details id="cdp-notice-wsl-steps" hidden>
      <summary data-cdp-i18n="cdpHow">设置方法</summary>
      <ol>
        <li><span data-cdp-i18n="cdpWslNatStep"></span><pre><code>[wsl2]
networkingMode=mirrored</code></pre></li>
        <li data-cdp-i18n="cdpRestart"></li>
      </ol>
    </details>
    <details id="cdp-notice-ssh-steps" hidden>
      <summary data-cdp-i18n="cdpHow">设置方法</summary>
      <ol>
        <li data-cdp-i18n="cdpSshStep1"></li>
        <li data-cdp-i18n="cdpSshStep2"></li>
      </ol>
    </details>
  </aside>
  <div class="panel sidebar-view" id="sidebar-stats" role="tabpanel" aria-labelledby="sidebar-tab-stats" tabindex="0">
    <div class="stats-layout">
      <section class="stats-context">
        <div id="model-step-bar" class="model-step-bar" hidden></div>
        <div class="cache-bar" id="row-cached">
          <div class="cache-left"><span data-i18n="cache">Cache</span><span class="cache-pct" id="val-cache-hit">0%</span><span class="dot" id="dot-cached" style="display:inline-flex;align-items:center;justify-content:center;background:transparent"></span></div>
          <div class="cache-k" id="val-cache-hit-k"></div>
        </div>

        <div class="summary-row">
          <div class="used-pct" data-context-tip="overview"><span id="used-pct">0%</span> <span data-i18n="used">used</span></div>
          <div class="used-fraction" id="used-fraction" data-context-tip="overview">0 / --</div>
        </div>

        <div class="progress-track" id="progress-track" data-context-tip="overview">
          <div class="progress-track-fill">
            <div class="seg" id="seg-turn0" style="width: 0%; background: #d4940a"></div>
            <div class="seg" id="seg-read" style="width: 0%; background: #388bfd"></div>
            <div class="seg" id="seg-think" style="width: 0%; background: #00b386"></div>
            <div class="seg" id="seg-out" style="width: 0%; background: #e86a24"></div>
          </div>
          <span class="compact-mark" id="compact-mark" aria-hidden="true" hidden></span>
        </div>

        <div class="list">
          <div class="item-row" id="row-turn0" data-context-tip="turn0">
            <span class="dot" style="background:#d4940a"></span>
            <div class="item-body"><span class="item-label" data-i18n="turn0">Turn0</span><span class="item-k" id="val-turn0-k">0</span><span class="item-pct" id="val-turn0-pct">0%</span></div>
          </div>

          <div class="item-row" id="row-read" data-context-tip="read">
            <span class="dot" style="background:#388bfd"></span>
            <div class="item-body"><span class="item-label" data-i18n="read">Read</span><span class="item-k" id="val-read-k">0</span><span class="item-pct" id="val-read-pct">0%</span></div>
          </div>

          <div class="item-row" id="row-think" data-context-tip="think">
            <span class="dot" style="background:#00b386"></span>
            <div class="item-body"><span class="item-label" data-i18n="think">Think</span><span class="item-k" id="val-think-k">0</span><span class="item-pct" id="val-think-pct">0%</span></div>
          </div>

          <div class="item-row" id="row-out" data-context-tip="write">
            <span class="dot" style="background:#e86a24"></span>
            <div class="item-body"><span class="item-label" data-i18n="write">Write</span><span class="item-k" id="val-out-k">0</span><span class="item-pct" id="val-out-pct">0%</span></div>
          </div>
        </div>

        <div class="generation-block" data-generation-block>
          ${presentation.generationMarkup()}
        </div>
        ${presentation.turnMetricsMarkup()}
      </section>
      <div class="divider"></div>
      <div id="quota-root" class="stats-quota"></div>
    </div>
    <section id="subagents-root" class="stats-subagents" hidden></section>
    <section id="history-root" class="stats-history" hidden></section>
  </div>

  <section class="settings sidebar-view" id="sidebar-settings" role="tabpanel" aria-labelledby="sidebar-tab-settings" tabindex="0" hidden>
    ${renderPickCard('settingsLanguage', [
      ['en', '', 'EN'],
      ['zh-CN', '', '简'],
      ['zh-TW', '', '繁'],
      ['ja', '', '日'],
    ])}
    ${renderPickCard('language', [
      ['en', '', 'EN'],
      ['zh-CN', '', '简'],
      ['zh-TW', '', '繁'],
      ['ja', '', '日'],
    ])}

    <div class="settings-scope" data-i18n="appearanceSection"></div>
    ${renderPickCard('panelLayout', [
      ['natural', 'naturalLayout', '<span class="pv-ico-layout"><i class="pv-il-tall"></i><i class="pv-il-short"></i></span>'],
      ['matched', 'matchedLayout', '<span class="pv-ico-layout"><i class="pv-il-tall"></i><i class="pv-il-tall"></i></span>'],
    ])}
    ${renderPickCard('density', [
      ['compact', 'compact', '<span class="pv-ico-density pv-id-compact"><i></i><i></i><i></i></span>'],
      ['standard', 'standard', '<span class="pv-ico-density pv-id-standard"><i></i><i></i><i></i></span>'],
      ['spacious', 'spacious', '<span class="pv-ico-density pv-id-spacious"><i></i><i></i><i></i></span>'],
    ])}
    ${renderPickCard('labelCase', [
      ['lowercase', 'lowercase', 'aa'],
      ['titlecase', 'titlecase', 'Aa'],
    ])}
    ${renderPickCard('quotaIndicator', [
      ['ring', 'ring', PV_SVG.ring],
      ['bar', 'bar', '<span class="pv-ico-bar"><i></i></span>'],
    ])}
    ${renderPickCard('resetFormat', [
      ['compact', 'compactTime', '4h 55m'],
      ['localized', 'localizedTime', '<span data-stats-i18n="localizedTimeSample"></span>'],
    ])}

    <div class="settings-scope" data-settings-scope="features" data-i18n="featuresSection"></div>
    ${renderCheckCard({ id: 'setting-highlight-active-model', key: 'highlightActiveModel', checked: false })}
    ${renderCheckCard({ id: 'setting-hide-unavailable-quota', key: 'hideUnavailableQuota', checked: defaultSettings.hideUnavailableQuota })}
    ${renderCheckCard({ id: 'setting-cache-warnings', key: 'showCacheWarnings', checked: true })}
    ${renderCheckCard({ id: 'setting-context-warnings', key: 'showContextWarnings', checked: true })}
    ${renderCheckCard({ id: 'setting-request-errors', key: 'showRequestErrors', checked: true })}
    <div class="setting-card setting-speed-pair metric-setting" data-setting-card="showSpeed" data-checked="true" data-speed-fx="false">
      <div class="setting-head setting-pair-head">
        <div class="setting-pair-item">
          <label class="setting-check">
            <input id="setting-show-speed" name="showSpeed" type="checkbox" checked aria-describedby="help-speed-pair" />
            <span data-i18n="showSpeed"></span>
          </label>
        </div>
        <div class="setting-pair-item" data-setting-card="speedAnimation" data-checked="false" data-parent-off="false">
          <label class="setting-check">
            <input id="setting-speed-animation" name="speedAnimation" type="checkbox" aria-describedby="help-speed-pair" />
            <span data-i18n="speedAnimation"></span>
          </label>
        </div>
        <span class="setting-help-dot" aria-hidden="true">?</span>
      </div>
      <div class="setting-preview" aria-hidden="true">
        <div class="pv-speed-cap">
          <span class="pv-pill">${PV_SVG.db}<span>42%</span><span class="pv-sc-val"><span class="pv-sa-dot"></span><span>38.4 tok/s</span></span></span>
        </div>
      </div>
      <div class="metric-help" id="help-speed-pair" role="tooltip" data-i18n="speedPairTip"></div>
    </div>
    <div class="setting-card setting-option-card" data-setting-card="showContextBreakdown" data-layout-key="contextLayout" data-checked="true" data-layout="columns">
      <div class="setting-head setting-pair-head">
        <div class="setting-pair-item"><label class="setting-check"><input id="setting-show-context-breakdown" name="showContextBreakdown" type="checkbox" checked /><span data-i18n="showContextBreakdown"></span></label></div>
        <div class="setting-opts">${renderSeg('contextLayout', LAYOUT_OPTIONS)}<span class="setting-opts-extra" data-for-layout="rows">${renderSeg('contextMarker', MARKER_OPTIONS)}</span></div>
      </div>
    </div>
    <div class="pv-detail-pop" data-preview-group="context" data-open="true" data-layout="columns">
      <div class="pv-detail-card pv-fields" data-for-layout="columns" data-field-editor data-order-setting="columnOrder">${renderFieldEditor(defaultSettings, presentation.dictionaries.en)}</div>
      <div class="pv-detail-card pv-live" data-for-layout="rows" aria-hidden="true"><div class="list">
        ${PV_CONTEXT_ITEMS.map(([key, color, value, pct]) => `<div class="item-row"><span class="dot" style="background:${color}"></span><div class="item-body"><span class="item-label" data-i18n="${key}"></span><span class="item-k">${value}</span><span class="item-pct">${pct}</span></div></div>`).join('')}
      </div></div>
    </div>
    ${renderCheckCard({ id: 'setting-show-request-metrics', helpId: 'request-metrics', key: 'showRequestMetrics', tip: 'requestSectionTip', checked: true })}
    <div class="setting-card setting-option-card metric-setting" data-setting-card="showTurnMetrics" data-layout-key="turnLayout" data-checked="${defaultSettings.showTurnMetrics}" data-layout="columns">
      <div class="setting-head setting-pair-head">
        <div class="setting-pair-item"><label class="setting-check"><input id="setting-show-turn-metrics" name="showTurnMetrics" type="checkbox"${defaultSettings.showTurnMetrics ? ' checked' : ''} aria-describedby="help-turn-metrics" /><span data-i18n="showTurnMetrics"></span></label></div>
        <div class="setting-opts">${renderSeg('turnLayout', LAYOUT_OPTIONS)}<span class="setting-opts-extra" data-for-layout="rows">${renderSeg('turnMarker', MARKER_OPTIONS)}</span></div>
        <span class="setting-help-dot" aria-hidden="true">?</span>
      </div>
      <div class="metric-help" id="help-turn-metrics" role="tooltip" data-i18n="turnSectionTip"></div>
    </div>
    <div class="pv-detail-pop" data-preview-group="turn" data-open="${defaultSettings.showTurnMetrics}" aria-hidden="true">
      <div class="pv-detail-card pv-live"><div class="turn-bar-list">
        ${PV_TURN_ITEMS.map(([key, labelKey, value]) => `<div class="turn-bar-item" data-turn-row="${key}"><span class="turn-bar-line"></span><span class="turn-bar-label" data-i18n="${labelKey}"></span>${key === 'requests' ? '<span class="turn-bar-short" data-i18n="turnReqsShort" aria-hidden="true">Re</span>' : ''}<span class="turn-bar-val">${value}</span></div>`).join('')}
      </div></div>
    </div>

    <div class="settings-scope" data-settings-scope="optical" data-i18n="opticalSection"></div>
    ${renderPickCard('opticalLightTheme', [
      ['crystal', 'optCrystal', '<span data-i18n="optCrystal"></span>'],
      ['alabaster', 'optAlabaster', '<span data-i18n="optAlabaster"></span>'],
      ['native', 'optNative', '<span data-i18n="optNative"></span>'],
    ])}
    ${renderPickCard('opticalDarkTheme', [
      ['obsidian', 'optObsidian', '<span data-i18n="optObsidian"></span>'],
      ['warm', 'optWarm', '<span data-i18n="optWarm"></span>'],
      ['native', 'optNative', '<span data-i18n="optNative"></span>'],
    ])}
    ${renderCheckCard({ id: 'setting-optical-prism', key: 'opticalPrismRim', checked: defaultSettings.opticalPrismRim })}
    ${renderCheckCard({ id: 'setting-optical-glass', key: 'opticalGlass', checked: defaultSettings.opticalGlass })}
    ${renderCheckCard({ id: 'setting-optical-motion', key: 'opticalMotion', checked: defaultSettings.opticalMotion })}
    ${renderCheckCard({ id: 'setting-optical-code', key: 'opticalCodeTools', checked: defaultSettings.opticalCodeTools })}

    <div class="settings-scope" data-settings-scope="updates" data-i18n="updatesSection"></div>
    ${renderPickCard('updateChannel', [
      ['stable', 'updateChannelStable', '<span data-i18n="updateChannelStable"></span>'],
      ['preview', 'updateChannelPreview', '<span data-i18n="updateChannelPreview"></span>'],
      ['dev', 'updateChannelDev', '<span data-i18n="updateChannelDev"></span>'],
    ])}
    ${renderCheckCard({ id: 'setting-auto-check-updates', key: 'autoCheckUpdates', checked: defaultSettings.autoCheckUpdates })}
    <div class="dev-box" data-upd-box>
      <div class="dev-row"><strong data-upd-ver>v${currentVersion}</strong><span class="dev-msg" data-upd-status>准备就绪</span></div>
      <div class="dev-actions">
        <button type="button" class="dev-btn" data-upd-btn="check">立即检查</button>
        <button type="button" class="dev-btn dev-btn-primary" data-upd-btn="apply" hidden>一键更新</button>
      </div>
    </div>
  </section>

  ${devConsoleMarkup}

  </main>
  <script>
    ${getPresentationScript()}
    const presentation = globalThis.__agyPrismPresentation;
    ${renderFieldEditor.toString()}
    let prefs = ${JSON.stringify(defaultSettings)};
    let labels = presentation.apply(document.body, prefs);
    let settingsLabels = presentation.dictionaries[prefs.settingsLanguage];
    let savingSettings = false;
    let settingsEpoch = 0;
    let lastData = null;
    const sidebarTabs = document.querySelector('.sidebar-tabs');
    let sidebarView = 'stats';
    const sidebarViews = ['stats', 'settings', 'dev'];
    const sidebarScroll = { stats: 0, settings: 0, dev: 0 };
    function apiOptions(path) {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token') || window.sidecar?.token || '';
      const query = new URLSearchParams();
      if (token) query.set('token', token);
      const sep = path.includes('?') ? '&' : '?';
      return { url: path + (query.size ? sep + query : ''), headers: token ? { 'X-Sidecar-Token': token } : {} };
    }
    function selectSidebarView(view, focus = false) {
      if (view !== 'stats' && view !== 'settings' && view !== 'dev') return;
      if (view !== sidebarView) {
        sidebarScroll[sidebarView] = window.scrollY;
        sidebarView = view;
        sidebarTabs.dataset.view = view;
        for (const name of sidebarViews) {
          const selected = name === view;
          const tab = document.getElementById('sidebar-tab-' + name);
          tab.setAttribute('aria-selected', String(selected));
          tab.tabIndex = selected ? 0 : -1;
          document.getElementById('sidebar-' + name).hidden = !selected;
        }
        renderCdpNotice();
        if (view === 'dev') {
          try { void devConsole?.refresh?.(); } catch {}
        }
        window.scrollTo({ top: sidebarScroll[view], behavior: 'instant' });
      }
      if (focus) document.getElementById('sidebar-tab-' + view).focus({ preventScroll: true });
    }
    for (const view of sidebarViews) {
      document.getElementById('sidebar-tab-' + view).addEventListener('click', () => selectSidebarView(view));
    }
    sidebarTabs.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const idx = sidebarViews.indexOf(sidebarView);
      const view = event.key === 'Home'
        ? 'stats'
        : event.key === 'End'
          ? 'dev'
          : event.key === 'ArrowLeft'
            ? sidebarViews[(idx + sidebarViews.length - 1) % sidebarViews.length]
            : sidebarViews[(idx + 1) % sidebarViews.length];
      selectSidebarView(view, true);
    });
    document.getElementById('row-cached').addEventListener('mouseenter', () => {
      if (lastData) document.getElementById('row-cached').title = presentation.cacheTooltip(lastData, labels, Date.now(), prefs);
    });
    for (const setting of document.querySelectorAll('.metric-setting')) {
      const resetHelp = () => {
        for (const other of document.querySelectorAll('.metric-setting')) other.dataset.helpDismissed = 'true';
        const help = setting.querySelector('.metric-help');
        if (help) {
          const roomAbove = setting.getBoundingClientRect().top - document.querySelector('.sidebar-nav').getBoundingClientRect().bottom;
          const below = roomAbove < help.getBoundingClientRect().height + 8;
          help.style.top = below ? 'calc(100% + 5px)' : 'auto';
          help.style.bottom = below ? 'auto' : 'calc(100% + 5px)';
        }
        setting.removeAttribute('data-help-dismissed');
      };
      setting.addEventListener('mouseenter', resetHelp);
      setting.addEventListener('focusin', resetHelp);
    }
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') for (const setting of document.querySelectorAll('.metric-setting')) setting.dataset.helpDismissed = 'true';
    });
    presentation.bindOpticalTooltips?.(document);
    function syncOpticalSurface(nextPrefs) {
      const isDark = document.body.classList.contains('vscode-dark')
        ? true
        : document.body.classList.contains('vscode-light')
          ? false
          : Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      const picked = isDark ? nextPrefs?.opticalDarkTheme : nextPrefs?.opticalLightTheme;
      const valid = isDark ? ['obsidian', 'warm'] : ['crystal', 'alabaster'];
      if (valid.includes(picked)) document.body.dataset.optSurface = picked;
      else delete document.body.dataset.optSurface;
    }
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => syncOpticalSurface(prefs));
    let lastUpdateStatus = null;
    ${devConsoleClientScript}
    function renderUpdateBox(st) {
      const box = document.querySelector('[data-upd-box]');
      if (!box || !st) return;
      lastUpdateStatus = st;
      const tDev = (k, fb) => {
        try { return devConsole?.t?.(k) || fb; } catch { return fb; }
      };
      const verEl = box.querySelector('[data-upd-ver]');
      const stEl = box.querySelector('[data-upd-status]');
      const applyBtn = box.querySelector('[data-upd-btn="apply"]');
      const checkBtn = box.querySelector('[data-upd-btn="check"]');
      if (verEl) verEl.textContent = 'v' + String(st.currentVersion || '');
      if (stEl) {
        stEl.textContent = st.applying
          ? tDev('updApplying', 'Updating...')
          : st.checking
            ? tDev('updChecking', 'Checking...')
            : st.error
              ? (tDev('updFailed', 'Failed: ') + st.error)
              : st.updateAvailable
                ? ((st.actionKind === 'switch' ? tDev('updSwitch', 'Switch to ') : tDev('updAvailable', 'New: ')) + (st.latest?.tag || ''))
                : (st.lastCheckedAt ? tDev('updUpToDate', 'Up to date') : tDev('updClickCheck', 'Click to check'));
      }
      if (applyBtn) {
        applyBtn.hidden = !st.updateAvailable || st.state === 'applied';
        applyBtn.disabled = Boolean(st.applying);
        applyBtn.textContent = st.actionKind === 'switch' ? tDev('updBtnSwitch', 'Switch') : tDev('updBtnApply', 'Update');
      }
      if (checkBtn) {
        checkBtn.disabled = Boolean(st.checking || st.applying);
        checkBtn.textContent = tDev('updBtnCheck', 'Check now');
      }
    }
    function applySettings(next) {
      prefs = { ...prefs, ...next };
      labels = presentation.apply(document.body, prefs);
      syncOpticalSurface(prefs);
      settingsLabels = presentation.dictionaries[prefs.settingsLanguage] || presentation.dictionaries['zh-CN'];
      sidebarTabs.lang = prefs.settingsLanguage;
      sidebarTabs.setAttribute('aria-label', settingsLabels.sidebarNavigation);
      document.getElementById('sidebar-tab-stats').textContent = settingsLabels.sidebarStats;
      document.getElementById('sidebar-tab-settings').textContent = settingsLabels.sidebarSettings;
      try { devConsole?.applyLocale?.(prefs.settingsLanguage || 'zh-CN'); } catch {}
      if (lastUpdateStatus) renderUpdateBox(lastUpdateStatus);
      else {
        const chkBtn = document.querySelector('[data-upd-btn="check"]');
        const stEl = document.querySelector('[data-upd-status]');
        if (chkBtn && devConsole?.t) chkBtn.textContent = devConsole.t('updBtnCheck');
        if (stEl && devConsole?.t) stEl.textContent = devConsole.t('updReady');
      }
      document.getElementById('sidebar-stats').lang = document.body.dataset.language;
      for (const select of document.querySelectorAll('.settings select[name]')) select.value = prefs[select.name];
      for (const checkbox of document.querySelectorAll('.settings input[name][type="checkbox"]')) {
        const checked = prefs[checkbox.name] === true;
        checkbox.checked = checked;
        const card = checkbox.closest('[data-setting-card]');
        if (card) card.dataset.checked = String(checked);
      }
      const speedCard = document.querySelector('[data-setting-card="showSpeed"]');
      if (speedCard) speedCard.dataset.speedFx = String(prefs.showSpeed !== false && prefs.speedAnimation === true);
      const speedAnimCard = document.querySelector('[data-setting-card="speedAnimation"]');
      if (speedAnimCard) speedAnimCard.dataset.parentOff = String(prefs.showSpeed === false);
      for (const card of document.querySelectorAll('.setting-option-card')) card.dataset.layout = prefs[card.dataset.layoutKey] === 'rows' ? 'rows' : 'columns';
      const contextPreview = document.querySelector('[data-preview-group="context"]');
      if (contextPreview) {
        contextPreview.dataset.open = String(prefs.showContextBreakdown !== false);
        contextPreview.dataset.layout = prefs.contextLayout === 'rows' ? 'rows' : 'columns';
      }
      renderFields();
      const turnPreview = document.querySelector('[data-preview-group="turn"]');
      if (turnPreview) turnPreview.dataset.open = String(prefs.showTurnMetrics !== false);
      updateControlState();
      for (const swatch of document.querySelectorAll('[data-pick-setting]')) {
        const active = String(prefs[swatch.dataset.pickSetting] === swatch.dataset.pickValue);
        swatch.dataset.active = active;
        swatch.setAttribute('aria-pressed', active);
        const label = settingsLabels[swatch.dataset.pickLabel] || ({ en: 'English', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', ja: '日本語' })[swatch.dataset.pickValue] || swatch.dataset.pickValue;
        const name = settingsLabels[swatch.dataset.pickSetting] + ': ' + label;
        swatch.setAttribute('aria-label', name);
        swatch.removeAttribute('title');
      }
      if (lastData) renderData(lastData);
    }
    async function saveSettings(patch) {
        if (savingSettings) return;
        const previous = { ...prefs };
        savingSettings = true;
        settingsEpoch++;
        applySettings(patch);
        updateControlState();
        try {
          const api = apiOptions('/api/settings');
          const res = await fetch(api.url, { method: 'POST', headers: { ...api.headers, 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
          const data = await res.json();
          if (!res.ok || data.error) throw new Error('Save failed');
          applySettings(data);
        } catch {
          applySettings(previous);
          window.alert(settingsLabels.saveFailed);
        } finally {
          settingsEpoch++;
          savingSettings = false;
          updateControlState();
        }
    }
    for (const select of document.querySelectorAll('.settings select[name], .settings input[name]')) {
      select.addEventListener('change', () => {
        const value = select.type === 'checkbox' ? select.checked : select.value;
        const patch = { [select.name]: value };
        if (select.name === 'showSpeed' && !value) patch.speedAnimation = false;
        void saveSettings(patch);
      });
    }
    const fieldEditor = document.querySelector('[data-field-editor]');
    const FIELD_KEYS = { label: 'columnLabel', value: 'columnValue', percent: 'columnPercent' };
    var fieldHtml = '';
    let draggedField = '';
    function renderFields() {
      const fieldEditor = document.querySelector('[data-field-editor]');
      if (!fieldEditor) return;
      const html = renderFieldEditor(prefs, settingsLabels);
      if (html === fieldHtml) return;
      // FLIP: animate rows from their old position so a moved row stays traceable.
      const before = new Map([...fieldEditor.children].map(row => [row.dataset.field, row.getBoundingClientRect().top]));
      fieldHtml = html;
      presentation.setSafeHtml(fieldEditor, presentation.rawHtml(html));
      for (const row of fieldEditor.children) {
        const delta = (before.get(row.dataset.field) ?? row.getBoundingClientRect().top) - row.getBoundingClientRect().top;
        if (!delta) continue;
        row.animate([{ transform: 'translateY(' + delta + 'px)' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    }
    function fieldOrder() {
      return String(prefs.columnOrder || 'label,value,percent').split(',');
    }
    function visibleOrder(order) {
      return order.filter(field => prefs[FIELD_KEYS[field]] === true);
    }
    if (fieldEditor) {
      fieldEditor.addEventListener('click', event => {
        const toggle = event.target.closest('.pv-field-toggle');
        if (!toggle) return;
        const field = toggle.closest('.pv-field-row').dataset.field;
        const turnOn = prefs[FIELD_KEYS[field]] !== true;
        const order = fieldOrder().filter(f => f !== field);
        // Hidden lines drop to the end; a re-enabled line joins the end of the visible ones.
        order.splice(turnOn ? visibleOrder(order).length : order.length, 0, field);
        void saveSettings({ [FIELD_KEYS[field]]: turnOn, columnOrder: order.join(',') });
      });
      fieldEditor.addEventListener('dragstart', event => {
        const row = event.target.closest('.pv-field-row[draggable="true"]');
        if (!row) return;
        draggedField = row.dataset.field;
        row.dataset.dragging = 'true';
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', draggedField);
      });
      const clearDrop = () => { for (const row of fieldEditor.children) { delete row.dataset.drop; delete row.dataset.dragging; } };
      const dropTarget = event => {
        const row = event.target.closest('.pv-field-row[data-on="true"]');
        if (!row || !draggedField || row.dataset.field === draggedField) return null;
        const rect = row.getBoundingClientRect();
        return { row, place: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' };
      };
      fieldEditor.addEventListener('dragover', event => {
        const target = dropTarget(event);
        for (const row of fieldEditor.children) if (row !== target?.row) delete row.dataset.drop;
        if (!target) return;
        event.preventDefault();
        target.row.dataset.drop = target.place;
      });
      fieldEditor.addEventListener('dragend', () => { clearDrop(); draggedField = ''; });
      fieldEditor.addEventListener('drop', event => {
        const target = dropTarget(event);
        clearDrop();
        if (!target) return;
        event.preventDefault();
        const order = fieldOrder().filter(f => f !== draggedField);
        order.splice(order.indexOf(target.row.dataset.field) + (target.place === 'after' ? 1 : 0), 0, draggedField);
        draggedField = '';
        void saveSettings({ columnOrder: order.join(',') });
      });
    }
    for (const swatch of document.querySelectorAll('[data-pick-setting]')) {
      swatch.addEventListener('click', () => {
        const key = swatch.dataset.pickSetting;
        const value = swatch.dataset.pickValue;
        if (prefs[key] !== value) void saveSettings({ [key]: value });
      });
    }
    async function refreshUpdateBox() {
      const box = document.querySelector('[data-upd-box]');
      if (!box) return;
      try {
        const api = apiOptions('/api/update/status');
        const res = await fetch(api.url, { headers: api.headers });
        if (!res.ok) return;
        const st = await res.json();
        renderUpdateBox(st);
      } catch {}
    }
    document.querySelector('[data-upd-btn="check"]')?.addEventListener('click', async () => {
      const api = apiOptions('/api/update/check');
      await fetch(api.url, { method: 'POST', headers: { ...api.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ channel: prefs.updateChannel }) });
      await refreshUpdateBox();
    });
    document.querySelector('[data-upd-btn="apply"]')?.addEventListener('click', async () => {
      const api = apiOptions('/api/update/apply');
      await fetch(api.url, { method: 'POST', headers: { ...api.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ channel: prefs.updateChannel }) });
      await refreshUpdateBox();
    });
    applySettings(prefs);
    try { void refreshUpdateBox(); } catch {}
    try { void devConsole?.refresh?.(); } catch {}
    function fmtK(n) {
      return presentation.formatTokens(n);
    }

    function fmtColK(n) {
      return presentation.formatTokens(n);
    }

    function makeRingSvg(frac) {
      const clamped = Math.max(0, Math.min(1, Number(frac || 0)));
      const r = 6.5;
      const c = 2 * Math.PI * r;
      const offset = c * (1 - clamped);
      const pctLeft = Math.round(clamped * 100);
      const color = pctLeft <= 10 ? '#ef4444' : (pctLeft <= 25 ? '#f59e0b' : '#4ea84e');
      return (
        '<svg width="18" height="18" viewBox="0 0 18 18" style="transform: rotate(-90deg); flex-shrink: 0;">' +
        '<circle cx="9" cy="9" r="' + r + '" fill="none" stroke="rgba(142,142,147,0.28)" stroke-width="2.2"/>' +
        '<circle cx="9" cy="9" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" ' +
        'stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"/>' +
        '</svg>'
      );
    }

    function formatGroupTitle(raw) {
      const s = String(raw || '').trim();
      if (s === 'Gemini Models') return 'Gemini';
      if (s.toLowerCase().startsWith('claude')) return 'Claude';
      return s;
    }

    function renderQuota(groups) {
      const root = document.getElementById('quota-root');
      if (!Array.isArray(groups) || groups.length === 0) {
        root.replaceChildren();
        return;
      }
      const windowOrder = { '5h': 0, weekly: 1 };
      const groupNodes = groups.map((g) => {
        const title = formatGroupTitle(g.displayName);
        const buckets = [...(g.buckets || [])].sort(
          (a, b) => (windowOrder[a.window] ?? 2) - (windowOrder[b.window] ?? 2)
        );
        const bucketNodes = buckets.map((b) => {
          const baseLabel =
            b.window === 'weekly'
              ? labels.weekly
              : b.window === '5h'
                ? labels.fiveHours
                : String(b.displayName || b.window || '')
                    .replace(/\\s*limit\\b/gi, '')
                    .replace(/\\b5h(?:ours)?\\b/gi, '5 Hours')
                    .trim();
          const resetShort = presentation.formatReset(b.resetTime, prefs);
          const pctLeft = Math.round((b.remainingFraction || 0) * 100);
          const color = pctLeft <= 10 ? '#ef4444' : pctLeft <= 25 ? '#f59e0b' : '#4ea84e';
          const indicator = presentation.appearance(prefs).quotaIndicator === 'bar'
            ? presentation.html\`<span class="quota-meter"><span style="width:\${Math.max(0, Math.min(100, pctLeft))}%;background:\${color}"></span></span>\`
            : presentation.safeSvg(makeRingSvg(b.remainingFraction));
          const tipJson = JSON.stringify({ pool: title, window: b.window, displayName: b.displayName, remainingFraction: b.remainingFraction, resetTime: b.resetTime });
          return presentation.html\`<div class="quota-bucket">  <div class="quota-line1" data-quota-tooltip="\${tipJson}">    <span class="quota-label">\${baseLabel}</span>    <span class="quota-right"><span class="notranslate" translate="no">\${pctLeft}%</span>\${indicator}</span>    <span class="quota-mid notranslate" translate="no">\${resetShort}</span>  </div></div>\`;
        });
        return presentation.html\`<div class="quota-group"><div class="quota-group-title">\${title}</div>\${bucketNodes}</div>\`;
      });
      presentation.setSafeHtml(root, presentation.html\`\${groupNodes}\`);
      presentation.applyQuotaTooltips(root, labels);
    }

    let refreshSeq = 0;
    let appliedRefreshSeq = 0;
    async function refresh() {
      const mySeq = ++refreshSeq;
      const requestedSettingsEpoch = settingsEpoch;
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const token = urlParams.get('token') || '';
        const convId = window.sidecar?.conversationId || urlParams.get('conversationId') || '';
        const qs = new URLSearchParams();
        if (convId) qs.set('conversationId', convId);
        if (token) qs.set('token', token);
        const qStr = qs.toString() ? '?' + qs.toString() : '';
        const headers = token ? { 'X-Sidecar-Token': token } : {};
        const res = await fetch('/api/context' + qStr, { method: 'GET', headers });
        const d = await res.json();
        if (mySeq < appliedRefreshSeq) return;
        appliedRefreshSeq = mySeq;
        if (d.error) return;
        if (d.uiVersion && d.uiVersion !== __AGY_UI_VERSION__) {
          window.location.reload();
          return;
        }
        lastData = d;
        if (!savingSettings && requestedSettingsEpoch === settingsEpoch) applySettings(d.prefs);
        else renderData(d);
      } catch (e) {
        console.error(e);
      }
    }

    async function navigateConversation(convId) {
      if (!convId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(convId)) return false;
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const token = urlParams.get('token') || '';
        const qStr = token ? '?token=' + encodeURIComponent(token) : '';
        const headers = { 'Content-Type': 'application/json', ...(token ? { 'X-Sidecar-Token': token } : {}) };
        const res = await fetch('/api/navigate' + qStr, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            conversationId: convId,
            sourceConversationId: lastData?.conversationId || window.sidecar?.conversationId || urlParams.get('conversationId') || '',
          }),
        });
        const body = await res.json().catch(() => null);
        return Boolean(res.ok && body?.ok);
      } catch (e) {
        console.error(e);
        return false;
      }
    }

    function renderData(d) {
        presentation.renderSidebarStepModel(document.getElementById('model-step-bar'), d.stepModel, labels, d.composerModelText, d.subagentMeta, navigateConversation);
        presentation.renderContextTooltips(document.querySelector('.panel'), d, labels);
        presentation.renderAlerts(document.body, d, prefs, labels);
        presentation.renderGeneration(document.querySelector('.panel'), d.generation, labels, prefs);
        presentation.renderTurnMetrics(document.querySelector('.panel'), d.turnMetrics, labels, prefs);
        const maxCtx = d.maxContextTokens || 0;
        const ctx = d.contextTokens || 0;
        const cached = d.cachedIn || 0;
        const out = d.totalOutputTokens || 0;
        const think = d.totalThinkingTokens || 0;
        const turn0 = d.turn0Tokens || 0;
        const read = Math.max(0, ctx - turn0 - out - think);

        const hasMax = maxCtx > 0;
        const usedPct = hasMax ? Math.round((ctx / maxCtx) * 100) : 0;
        const usedPctExact = hasMax ? Math.min(100, (ctx / maxCtx) * 100) : 0;
        const compSum = read + out + think + turn0;
        const scale = compSum > 0 ? usedPctExact / compSum : 0;

        const pctStr = (val) => (hasMax ? Math.round((val / maxCtx) * 100) + '%' : (ctx === 0 ? '0%' : '--%'));
        const readPct = pctStr(read);
        const outPct = pctStr(out);
        const thinkPct = pctStr(think);
        const turn0Pct = pctStr(turn0);

        const usedPctEl = document.getElementById('used-pct');
        usedPctEl.textContent = (hasMax ? usedPct : ctx === 0 ? '0' : '--') + '%';

        document.getElementById('used-fraction').textContent = fmtK(ctx) + ' / ' + (hasMax ? fmtK(maxCtx) : '--');

        const dotCachedEl = document.getElementById('dot-cached');
        document.getElementById('seg-read').style.width = (read * scale).toFixed(2) + '%';
        document.getElementById('seg-out').style.width = (out * scale).toFixed(2) + '%';
        document.getElementById('seg-think').style.width = (think * scale).toFixed(2) + '%';
        document.getElementById('seg-turn0').style.width = (turn0 * scale).toFixed(2) + '%';
        const compactMarkEl = document.getElementById('compact-mark');
        if (compactMarkEl) {
          const compactAt = Number(d.compactionThresholdTokens) || 0;
          if (hasMax && compactAt > 0 && compactAt < maxCtx) {
            compactMarkEl.style.left = ((compactAt / maxCtx) * 100).toFixed(2) + '%';
            compactMarkEl.hidden = false;
          } else {
            compactMarkEl.hidden = true;
          }
        }

        const cache = presentation.cacheView(d, prefs);
        const valCacheHitEl = document.getElementById('val-cache-hit');
        const valCacheHitKEl = document.getElementById('val-cache-hit-k');
        if (dotCachedEl._agyLastSvg !== cache.iconSvg) {
          dotCachedEl._agyLastSvg = cache.iconSvg;
          presentation.setSafeHtml(dotCachedEl, presentation.safeSvg(cache.iconSvg));
        }
        valCacheHitEl.style.color = cache.valColor;
        valCacheHitEl.style.textDecoration = cache.valDeco;
        valCacheHitEl.style.opacity = cache.valOp;
        valCacheHitEl.textContent = cache.text;
        if (valCacheHitKEl) {
          valCacheHitKEl.style.color = cache.valColor || 'var(--muted-foreground, #8e8e93)';
          valCacheHitKEl.textContent = cache.countdown;
        }
        document.getElementById('row-cached').title = presentation.cacheTooltip(d, labels, Date.now(), prefs);

        document.getElementById('val-turn0-k').textContent = fmtColK(turn0);
        document.getElementById('val-read-k').textContent = fmtColK(read);
        document.getElementById('val-think-k').textContent = fmtColK(think);
        document.getElementById('val-out-k').textContent = fmtColK(out);
        document.getElementById('val-turn0-pct').textContent = turn0Pct;
        document.getElementById('val-read-pct').textContent = readPct;
        document.getElementById('val-think-pct').textContent = thinkPct;
        document.getElementById('val-out-pct').textContent = outPct;

        renderQuota(d.quotaGroups);
        presentation.renderSubagentsSection?.(document.getElementById('subagents-root'), d.subagents, labels, {
          convPath: d.conversationId || '',
          onNavigate: navigateConversation,
        });
        presentation.renderSidebarHistory(document.getElementById('history-root'), d.history, maxCtx, labels, Date.now(), d.conversationId || '');
        renderCdpNotice();
    }

    // Shown on all tabs; Settings & Dev follow settingsLanguage, Statistics follows display language.
    function renderCdpNotice() {
      const notice = document.getElementById('cdp-notice');
      notice.hidden = !['missing', 'unreachable', 'wsl_nat', 'ssh_headless'].includes(lastData?.deckCdp);
      if (notice.hidden) return;
      const isWslNat = lastData?.deckCdp === 'wsl_nat';
      const isSshHeadless = lastData?.deckCdp === 'ssh_headless';
      const titleEl = document.getElementById('cdp-notice-title');
      const bodyEl = document.getElementById('cdp-notice-body');
      const defaultSteps = document.getElementById('cdp-notice-default-steps');
      const wslSteps = document.getElementById('cdp-notice-wsl-steps');
      const sshSteps = document.getElementById('cdp-notice-ssh-steps');
      if (titleEl) titleEl.dataset.cdpI18n = isWslNat ? 'cdpWslNatTitle' : isSshHeadless ? 'cdpSshHeadlessTitle' : 'cdpTitle';
      if (bodyEl) bodyEl.dataset.cdpI18n = isWslNat ? 'cdpWslNatBody' : isSshHeadless ? 'cdpSshHeadlessBody' : 'cdpBody';
      if (defaultSteps) defaultSteps.hidden = isWslNat || isSshHeadless;
      if (wslSteps) wslSteps.hidden = !isWslNat;
      if (sshSteps) sshSteps.hidden = !isSshHeadless;
      const useSettingsLang = sidebarView === 'settings' || sidebarView === 'dev';
      const dict = useSettingsLang ? settingsLabels : labels;
      notice.lang = useSettingsLang ? prefs.settingsLanguage : document.body.dataset.language;
      for (const node of notice.querySelectorAll('[data-cdp-i18n]')) {
        const value = dict?.[node.dataset.cdpI18n];
        if (value && node.textContent !== value) node.textContent = value;
      }
    }

    function updateControlState() {
      const busy = savingSettings;
      for (const control of document.querySelectorAll('.settings select, .settings input, .settings button:not(.setting-help-dot)')) {
        const optionCard = control.closest('.setting-option-card');
        const detailPop = control.closest('.pv-detail-pop');
        const parentDisabled = (control.name === 'speedAnimation' && prefs.showSpeed === false)
          || (!!optionCard && !control.closest('.setting-pair-item') && optionCard.dataset.checked === 'false')
          || (!!detailPop && detailPop.dataset.open === 'false');
        control.disabled = busy || parentDisabled;
      }
    }
    refresh();
    setInterval(refresh, 1000);
  </script>
</body>
</html>`;

  const UI_VERSION = createHash('sha256').update(UI_HTML_TEMPLATE).digest('hex').slice(0, 12);
  const UI_HTML = UI_HTML_TEMPLATE.replaceAll('__AGY_UI_VERSION__', JSON.stringify(UI_VERSION));
  return { UI_HTML, UI_VERSION };
}
