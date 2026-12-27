// Core presentation helpers: locales, formatting, cache/context/quota tooltips, alerts, generation, safe HTML.

export function createPresentationCore(baseDictionaries, SUPPORTED_LOCALES, turnFactory) {
  const dictionaries = {};
  for (const k of Object.keys(baseDictionaries)) dictionaries[k] = { ...baseDictionaries[k] };
  function localeWidthClass(lang = 'en') {
    return String(lang || '').toLowerCase().startsWith('zh') ? 'compact' : 'wide';
  }
  function locale(prefs = {}, candidates = []) {
    if (dictionaries[prefs.language]) return prefs.language;
    for (const raw of candidates) {
      const value = String(raw || '').toLowerCase().replace(/_/g, '-');
      if (!value) continue;
      if (value.startsWith('zh')) return /hant|tw|hk|mo/.test(value) ? 'zh-TW' : 'zh-CN';
      if (value.startsWith('ja') && dictionaries.ja) return 'ja';
      if (value.startsWith('en')) return 'en';
    }
    return 'en';
  }
  function systemLocale(prefs) {
    return locale(prefs, [navigator.language, ...(navigator.languages || [])]);
  }
  function formatTokens(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
    const n = Math.max(0, Number(value));
    if (n < 1000) return String(Math.round(n));
    const k = Math.round(n / 100) / 10;
    if (k < 100) return k.toFixed(1) + 'K';
    const kInt = Math.round(n / 1000);
    if (kInt < 1000) return kInt + 'K';
    const m = Math.round(n / 100000) / 10;
    return m >= 100 ? Math.round(n / 1000000) + 'M' : m.toFixed(1) + 'M';
  }
  const { dictionaries: turnDictionaries, ...turnMethods } = turnFactory(formatTokens);
  for (const language of Object.keys(dictionaries)) Object.assign(dictionaries[language], turnDictionaries[language]);
  const CACHE_CENTERS = [30, 90, 150, 240, 450, 900, 1500, 2700, 4500];
  function evaluateCacheEstimate(idleSec, est) {
    const probs = est?.probs;
    if (!Array.isArray(probs) || probs.length === 0) return null;
    const sec = Math.max(0, Number(idleSec) || 0);
    let prob = probs[probs.length - 1];
    if (sec <= CACHE_CENTERS[0]) {
      prob = probs[0];
    } else if (sec < CACHE_CENTERS[CACHE_CENTERS.length - 1]) {
      for (let i = 0; i < CACHE_CENTERS.length - 1; i++) {
        const x1 = CACHE_CENTERS[i];
        const x2 = CACHE_CENTERS[i + 1];
        if (sec >= x1 && sec <= x2 && i + 1 < probs.length) {
          const frac = (sec - x1) / (x2 - x1);
          prob = probs[i] + frac * (probs[i + 1] - probs[i]);
          break;
        }
      }
    }
    prob = Math.max(0, Math.min(1, Number(prob) || 0));
    const warnSec = Number(est.warnSec) || 180;
    const coldSec = Math.max(warnSec + 60, Number(est.coldSec) || 240);
    const status = (prob < 0.35 || sec >= coldSec)
      ? 'cold'
      : (prob < 0.70 || sec >= warnSec)
        ? 'warning'
        : 'fresh';
    const remMin = status === 'warning' ? Math.max(1, Math.ceil((coldSec - sec) / 60)) : 0;
    return { status, prob, pct: Math.round(prob * 100), remMin };
  }
  function formatCacheEstimateNote(evalRes, est, t) {
    if (!evalRes || !est) return '';
    const isLearned = est.source === 'learned' && Number(est.crossMinSamples) >= 10;
    const key = evalRes.status === 'cold'
      ? (isLearned ? 'cacheEstLearnedCold' : 'cacheEstPriorCold')
      : (isLearned ? 'cacheEstLearned' : 'cacheEstPrior');
    const tpl = t[key] || dictionaries.en[key] || '';
    return tpl
      .replace('{pct}', String(evalRes.pct))
      .replace('{model}', String(est.modelLabel || est.family || 'Model'))
      .replace('{n}', String(est.totalSamples || est.crossMinSamples || 0));
  }
  function cacheTooltip(data = {}, t = dictionaries.en, nowMs = Date.now(), prefs = {}) {
    const context = Number(data.contextTokens) || 0;
    if (context <= 0) return `0 / 0 ${t.cached} · ${t.newChat}`;
    const timestamp = Number(data.lastStepEpochMs);
    const seconds = Number.isFinite(timestamp) && timestamp > 0 ? Math.max(0, Math.floor((nowMs - timestamp) / 1000)) : null;
    const minutes = seconds === null ? null : Math.floor(seconds / 60);
    const age = minutes === null ? '—' : minutes < 1 ? '<1m' : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}`;
    const warn = prefs?.showCacheWarnings !== false && seconds !== null;
    let state = '';
    if (warn) {
      const est = data?.cacheEstimate;
      if (est && Array.isArray(est.probs) && est.probs.length > 0) {
        const evalRes = evaluateCacheEstimate(seconds, est);
        if (seconds >= 60 || evalRes?.status !== 'fresh') {
          state = formatCacheEstimateNote(evalRes, est, t);
        }
      } else {
        state = seconds >= 240 ? t.cacheCold : seconds >= 180 ? t.cacheWarning : '';
      }
    }
    return `${t.cachedInput}: ${formatTokens(data.cachedIn ?? 0)} / ${formatTokens(context)} tokens · ${t.lastActivity}: ${age}${state ? ' · ' + state : ''}`;
  }
  function cacheView(data = {}, prefs = {}, nowMs = Date.now()) {
    const ctx = data.contextTokens || 0;
    const cached = data.cachedIn || 0;
    const hitPct = ctx > 0 ? Math.round((cached / ctx) * 100) : 0;
    const warn = prefs?.showCacheWarnings !== false;
    const idleSec = warn && ctx > 0 && data.lastStepEpochMs ? Math.max(0, Math.floor((nowMs - data.lastStepEpochMs) / 1000)) : 0;
    let status = 'fresh';
    let remMin = 0;
    const est = warn && idleSec > 0 ? data?.cacheEstimate : null;
    if (est && Array.isArray(est.probs) && est.probs.length > 0) {
      const evalRes = evaluateCacheEstimate(idleSec, est);
      if (evalRes) {
        status = evalRes.status;
        remMin = evalRes.remMin;
      }
    } else if (idleSec >= 240) {
      status = 'cold';
    } else if (idleSec >= 180) {
      status = 'warning';
      remMin = Math.max(1, Math.ceil((240 - idleSec) / 60));
    }
    if (status === 'cold') {
      return {
        status: 'cold',
        iconSvg: '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="#e06c75" stroke-width="2" stroke-linecap="round"><line x1="2.2" y1="2.2" x2="9.8" y2="9.8"/><line x1="9.8" y1="2.2" x2="2.2" y2="9.8"/></svg>',
        valColor: '', valDeco: 'line-through', valOp: '0.5', text: hitPct + '%', countdown: '',
        ctxIconColor: 'rgba(208, 122, 128, 0.88)',
      };
    }
    if (status === 'warning') {
      return {
        status: 'warning',
        iconSvg: '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="#d4940a" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="4.8"/><polyline points="6 3.5 6 6 7.8 7.2"/></svg>',
        valColor: '#d4940a', valDeco: 'none', valOp: '1', text: hitPct + '%', countdown: '~' + remMin + 'm',
        ctxIconColor: 'rgba(206, 168, 92, 0.88)',
      };
    }
    return {
      status: 'fresh',
      iconSvg: '<svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="2 6.5 4.8 9.2 10 3"/></svg>',
      valColor: '', valDeco: 'none', valOp: '1', text: hitPct + '%', countdown: '',
      ctxIconColor: '',
    };
  }
  function contextTooltips(data = {}, t = dictionaries.en) {
    const context = data.contextTokens || 0;
    const limit = data.maxContextTokens || 0;
    const compactAt = data.compactionThresholdTokens || 0;
    const cached = data.cachedIn || 0;
    const turn0 = data.turn0Tokens || 0;
    const write = data.totalOutputTokens || 0;
    const think = data.totalThinkingTokens || 0;
    const read = Math.max(0, context - turn0 - write - think);
    const compactSuffix = compactAt > 0 && compactAt !== limit ? ` · ${t.autoCompactAt} ${formatTokens(compactAt)}` : '';
    const row = (key, value) => `${t[key]}: ${formatTokens(value)} tokens${limit > 0 ? ` · ${t.ofLimit.replace('{pct}', Math.round(value / limit * 100) + '%')}` : ''}\n${t[key + 'Tip']}`;
    return {
      overview: `${t.contextScope}\n${t.contextUsed} ${formatTokens(context)} / ${t.contextLimit} ${limit > 0 ? formatTokens(limit) : '—'} · ${t.contextRemaining} ${limit > 0 ? formatTokens(Math.max(0, limit - context)) : '—'}${compactSuffix}\n${t.cachedInput} ${formatTokens(cached)} · ${t.uncachedInput} ${formatTokens(data.uncachedIn ?? Math.max(0, context - cached))}`,
      turn0: row('turn0', turn0), read: row('read', read), write: row('write', write), think: row('think', think),
    };
  }
  function setDataIfChanged(el, key, val) {
    if (el?.dataset && el.dataset[key] !== val) el.dataset[key] = val;
  }
  function setTooltip(el, text) {
    if (!el) return;
    const next = String(text || '');
    if (!next) {
      if (el.hasAttribute?.('title')) el.removeAttribute('title');
      else if (el.title) el.title = '';
      if (el.hasAttribute?.('data-agy-tip')) el.removeAttribute('data-agy-tip');
      return;
    }
    if (!el.hasAttribute?.('title') && el.getAttribute?.('data-agy-tip') === next) return;
    if (el.title !== next) el.title = next;
  }
  function renderContextTooltips(root, data, t) {
    const tips = contextTooltips(data, t);
    const activeTone =
      root?.dataset?.contextTone ||
      root?.closest?.('[data-context-tone]')?.dataset?.contextTone ||
      root?.ownerDocument?.body?.dataset?.contextTone ||
      '';
    for (const node of root.querySelectorAll('[data-context-tip]')) {
      const key = node.dataset.contextTip;
      const tip = tips[key];
      if (key === 'overview') {
        node._agyCtxOverviewTip = tip;
        if (activeTone) {
          const cur = node.getAttribute?.('data-agy-tip') || '';
          if (cur.startsWith(tip + '\n')) continue;
        }
      }
      setTooltip(node, tip);
    }
  }
  function quotaTooltip(data, t = dictionaries.en) {
    const date = data.resetTime ? new Date(data.resetTime) : null;
    const pad = n => String(n).padStart(2, '0');
    return date && Number.isFinite(date.getTime())
      ? `${t.resetAt} ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`
      : t.resetUnknown;
  }
  function applyQuotaTooltips(root, t) {
    for (const row of root.querySelectorAll('[data-quota-tooltip]')) setTooltip(row, quotaTooltip(JSON.parse(row.dataset.quotaTooltip), t));
  }
  function alertView(data = {}, prefs = {}, t = dictionaries.en) {
    const kind = data.requestError?.kind || 'none';
    const compactAt = Number(data.compactionThresholdTokens) || 0;
    const maxCtx = Number(data.maxContextTokens) || 0;
    const warnLimit = compactAt > 0 && (maxCtx <= 0 || compactAt <= maxCtx) ? compactAt : maxCtx;
    const ratio = warnLimit > 0 ? (data.contextTokens || 0) / warnLimit : 0;
    const contextTone = prefs.showContextWarnings === false ? '' : kind === 'context_overflow' || ratio >= .95 ? 'error' : ratio >= .8 ? 'warning' : '';
    const contextTip = !contextTone ? '' : kind === 'context_overflow' ? t.overflowContextTip : t.highContextTip;
    const visible = prefs.showRequestErrors !== false && ['quota_exhausted', 'rate_limited', 'network_error', 'auth_error', 'service_unavailable', 'unknown'].includes(kind);
    const label = visible ? t['error_' + kind] : '';
    const wait = data.requestError?.retryAfterSec;
    const detail = visible ? t['detail_' + kind] + (kind === 'rate_limited' && typeof wait === 'number' ? ` ${t.retryAfter} ${wait}s` : '') : '';
    const diagnostic = visible ? data.requestError?.diagnostic || '' : '';
    return { contextTone, contextTip, visible, label, detail, diagnostic };
  }
  function renderAlerts(root, data, prefs, t) {
    const view = alertView(data, prefs, t);
    setDataIfChanged(root, 'contextTone', view.contextTone);
    for (const node of root.querySelectorAll('[data-context-tip="overview"]')) {
      let base = node._agyCtxOverviewTip;
      if (!base) {
        const cur = String(node.title || node.getAttribute?.('data-agy-tip') || '');
        base = view.contextTip && cur.endsWith('\n' + view.contextTip)
          ? cur.slice(0, -(view.contextTip.length + 1))
          : cur;
      }
      if (base || view.contextTip) {
        setTooltip(node, view.contextTip ? (base ? `${base}\n${view.contextTip}` : view.contextTip) : base);
      }
    }
    for (const node of root.querySelectorAll('[data-request-error]')) {
      const next = view[node.dataset.requestError];
      if (node.textContent !== next) node.textContent = next;
    }
    const group = root.querySelector('[data-el="grpError"]');
    if (group) {
      const nextHidden = !view.visible;
      if (group.hidden !== nextHidden) group.hidden = nextHidden;
      const pill = group.querySelector('.dk-pill');
      if (pill) {
        const nextLabel = `${t.requestFailure}: ${view.label}`;
        if (pill.getAttribute?.('aria-label') !== nextLabel) pill.setAttribute('aria-label', nextLabel);
        setTooltip(pill, '');
      }
    }
    return view;
  }
  function generationText(g = {}, t = dictionaries.en) {
    const seconds = n => n !== null && n !== undefined && Number.isFinite(n) ? n.toFixed(1) + 's' : '—';
    const split = g.reply !== null && g.reply !== undefined && g.thinking !== null && g.thinking !== undefined
      ? `${t.reply} ${formatTokens(g.reply)} + ${t.thinking} ${formatTokens(g.thinking)}` : '';
    const ttft = seconds(g.ttft);
    const totalTime = seconds(g.duration);
    const timing = ttft !== '—' && totalTime !== '—' ? `${ttft}–${totalTime}` : ttft;
    const outputLine = g.output !== null && g.output !== undefined
      ? `\n${t.outputTip}: ${formatTokens(g.output)} tokens${split ? ` (${split})` : ''}`
      : '';
    const timingTitle = `${t.ttftTip}\nTTFT ${ttft} · ${t.streamTime} ${seconds(g.streaming)} · ${t.totalTime} ${totalTime}`;
    const totalTimeTitle = `${t.totalTimeTip}\nTTFT ${ttft} · ${t.streamTime} ${seconds(g.streaming)} · ${t.totalTime} ${totalTime}`;
    return {
      speed: g.tps !== null && g.tps !== undefined ? g.tps.toFixed(1) + ' tok/s' : '—',
      output: formatTokens(g.output),
      ttft,
      totalTime,
      timing,
      speedTitle: `${t.speedTip}${outputLine}`,
      outputTitle: `${t.outputTip}: ${formatTokens(g.output)} tokens${split ? ` (${split})` : ''}`,
      ttftTitle: t.ttftTip,
      totalTimeTitle,
      timingTitle,
    };
  }
  function generationMarkup() {
    return `<div data-generation-group="request"><div class="generation-grid"><div class="generation-row" data-generation-row="timing"><span>TTFT</span><span data-generation="timing">—</span></div><div class="generation-row" data-generation-row="speed"><span data-generation="speed">—</span></div></div></div>`;
  }
  function renderGeneration(root, generation, labels, prefs = {}) {
    const view = generationText(generation || {}, labels);
    for (const key of ['timing', 'speed']) {
      for (const node of root.querySelectorAll(`[data-generation="${key}"]`)) {
        if (node.hidden) node.hidden = false;
        if (node.textContent !== view[key]) node.textContent = view[key];
        setTooltip(node, view[key + 'Title']);
      }
      for (const row of root.querySelectorAll(`[data-generation-row="${key}"]`)) {
        if (row.hidden) row.hidden = false;
        setTooltip(row, view[key + 'Title']);
      }
    }
    const blockHidden = prefs.showRequestMetrics === false || !generation || generation.requestIndex == null;
    for (const block of root.querySelectorAll('[data-generation-block]')) {
      if (block.hidden !== blockHidden) block.hidden = blockHidden;
    }
    return view;
  }
  function appearance(prefs = {}) {
    return { panelLayout: prefs.panelLayout || 'natural', density: prefs.density || 'compact', quotaIndicator: prefs.quotaIndicator || 'ring', labelCase: prefs.labelCase || 'lowercase', resetFormat: prefs.resetFormat === 'localized' ? 'localized' : 'compact', contextLayout: prefs.contextLayout === 'rows' ? 'rows' : 'columns', turnLayout: prefs.turnLayout === 'rows' ? 'rows' : 'columns', contextMarker: prefs.contextMarker === 'dot' ? 'dot' : 'square', turnMarker: prefs.turnMarker === 'dot' ? 'dot' : 'square', showContextBreakdown: String(prefs.showContextBreakdown !== false), columnLabel: String(prefs.columnLabel !== false), columnValue: String(prefs.columnValue !== false), columnPercent: String(prefs.columnPercent === true) };
  }
  function formatReset(isoStr, prefs = {}, now = Date.now()) {
    if (!isoStr) return '';
    const diffMs = new Date(isoStr).getTime() - now;
    if (!Number.isFinite(diffMs)) return '';
    const t = dictionaries[systemLocale(prefs)] || dictionaries.en;
    if (diffMs <= 0) return t.soon;
    const totalMin = Math.floor(diffMs / 60000);
    const d = Math.floor(totalMin / 1440);
    const h = Math.floor((totalMin % 1440) / 60);
    const m = totalMin % 60;
    if (appearance(prefs).resetFormat === 'localized') {
      const unit = (key, n) => t[key].replace('{n}', n);
      if (d > 0) return unit('resetDay', d) + t.resetJoin + unit('resetHour', h);
      if (h > 0) return unit('resetHour', h) + t.resetJoin + unit('resetMinute', m);
      return unit('resetMinuteOnly', Math.max(1, m));
    }
    if (d > 0) return d + 'd ' + String(h).padStart(2, '0') + 'h';
    if (h > 0) return h + 'h ' + String(m).padStart(2, '0') + 'm';
    return Math.max(1, m) + 'm';
  }
  function apply(root, prefs = {}) {
    if (root.style.colorScheme !== '') root.style.colorScheme = '';
    for (const key of ['--background', '--foreground', '--card', '--muted-foreground', '--secondary', '--secondary-foreground', '--border']) {
      if (root.style.getPropertyValue(key) !== '') root.style.removeProperty(key);
    }
    const visual = appearance(prefs);
    for (const [key, value] of Object.entries(visual)) setDataIfChanged(root, key, value);
    const fieldOrder = String(prefs.columnOrder || 'label,value,percent').split(',');
    for (const field of ['label', 'value', 'percent']) {
      const prop = '--agy-order-' + field;
      const val = String(Math.max(0, fieldOrder.indexOf(field)));
      if (root.style.getPropertyValue(prop) !== val) root.style.setProperty(prop, val);
    }
    const scale = { compact: [4, 6, 8, 10], standard: [6, 8, 10, 12], spacious: [8, 11, 12, 14] }[visual.density] || [4, 6, 8, 10];
    for (const [index, key] of ['--agy-row-gap', '--agy-section-gap', '--agy-pad-y', '--agy-pad-x'].entries()) {
      const val = scale[index] + 'px';
      if (root.style.getPropertyValue(key) !== val) root.style.setProperty(key, val);
    }
    setDataIfChanged(root, 'highlightActiveModel', prefs.highlightActiveModel === true ? 'true' : 'false');
    const language = systemLocale(prefs);
    setDataIfChanged(root, 'language', language);
    setDataIfChanged(root, 'langWidth', localeWidthClass(language));
    const t = dictionaries[language];
    const settingsLanguage = dictionaries[prefs.settingsLanguage] ? prefs.settingsLanguage : 'zh-CN';
    const settings = root.querySelector('.settings');
    if (settings && settings.lang !== settingsLanguage) settings.lang = settingsLanguage;
    for (const node of root.querySelectorAll('[data-i18n]')) {
      const dict = node.closest('.settings') ? dictionaries[settingsLanguage] : t;
      const value = dict[node.dataset.i18n];
      if (value && node.textContent !== value) node.textContent = value;
    }
    for (const node of root.querySelectorAll('[data-stats-i18n]')) {
      const value = t[node.dataset.statsI18n];
      if (value && node.textContent !== value) node.textContent = value;
    }
    applyQuotaTooltips(root, t);
    return t;
  }
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SAFE_HTML = Symbol.for('agyPrism.safeHtml');
  const rawHtml = (value) => Object.freeze({ [SAFE_HTML]: true, value: value == null ? '' : String(value) });
  const isSafeHtml = (value) => Boolean(value && typeof value === 'object' && value[SAFE_HTML] === true);
  const safeSvg = (svgStr) => {
    if (typeof svgStr !== 'string') return rawHtml('');
    const trimmed = svgStr.trim();
    if (!trimmed) return rawHtml('');
    if (!/^<svg[\s>][\s\S]*<\/svg>$/i.test(trimmed)) return rawHtml('');
    if ((trimmed.match(/<\/svg>/gi) || []).length !== 1) return rawHtml('');
    if (/<(?:script|foreignObject|iframe|object|embed)\b|(?:javascript|vbscript):|data:text\/html|\bon[a-z]+\s*=|\b(?:url|expression)\s*\(/i.test(trimmed)) return rawHtml('');
    return rawHtml(trimmed);
  };
  function html(strings, ...values) {
    let out = '';
    for (let i = 0; i < strings.length; i++) {
      out += strings[i];
      if (i >= values.length) continue;
      const v = values[i];
      if (v == null || v === false) continue;
      if (Array.isArray(v)) {
        for (const item of v) {
          if (item == null || item === false) continue;
          out += isSafeHtml(item) ? item.value : escapeHtml(item);
        }
      } else {
        out += isSafeHtml(v) ? v.value : escapeHtml(v);
      }
    }
    return rawHtml(out);
  }
  function setSafeHtml(el, content) {
    if (!el) return;
    const markup = isSafeHtml(content) ? content.value : escapeHtml(content ?? '');
    if (!markup) {
      if (typeof el.replaceChildren === 'function') el.replaceChildren();
      else el.textContent = '';
      return;
    }
    el.innerHTML = markup;
  }
  return {
    dictionaries,
    SUPPORTED_LOCALES,
    localeWidthClass,
    locale,
    systemLocale,
    formatTokens,
    turnMethods,
    cacheTooltip,
    cacheView,
    contextTooltips,
    setTooltip,
    renderContextTooltips,
    quotaTooltip,
    applyQuotaTooltips,
    alertView,
    renderAlerts,
    generationText,
    generationMarkup,
    renderGeneration,
    appearance,
    formatReset,
    apply,
    escapeHtml,
    html,
    rawHtml,
    safeSvg,
    setSafeHtml,
  };
}
