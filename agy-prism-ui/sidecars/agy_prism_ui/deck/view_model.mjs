// Deck view-model projection (pure Node & Electron renderer compatible).
import { createPresentation } from '../ui.mjs';
import { INSTANCE_TS } from './constants.mjs';

const { escapeHtml, html, rawHtml, safeSvg, formatTokens, appearance, formatReset, cacheView } = createPresentation();

export function fmtK(n) {
  return formatTokens(n);
}

export function fmtColK(n) {
  return formatTokens(n);
}

export function quotaColor(frac) {
  const clamped = Math.max(0, Math.min(1, Number(frac || 0)));
  const pctLeft = Math.round(clamped * 100);
  return pctLeft <= 10 ? '#ef4444' : pctLeft <= 25 ? '#f59e0b' : '#4ea84e';
}

export function makeRingSvg(frac) {
  const clamped = Math.max(0, Math.min(1, Number(frac || 0)));
  const r = 6.5;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped);
  const color = quotaColor(clamped);
  return (
    '<svg width="16" height="16" viewBox="0 0 18 18" style="transform: rotate(-90deg); flex-shrink: 0;">' +
    '<circle cx="9" cy="9" r="' + r + '" fill="none" stroke="rgba(142,142,147,0.28)" stroke-width="2.2"/>' +
    '<circle cx="9" cy="9" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" ' +
    'stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"/>' +
    '</svg>'
  );
}

export function formatGroupTitle(raw) {
  const s = String(raw || '').trim();
  if (s === 'Gemini Models') return 'Gemini';
  if (s.toLowerCase().startsWith('claude')) return 'Claude';
  return s;
}

export function toView(d, options = {}) {
  const maxCtx = d.maxContextTokens || 0;
  const ctx = d.contextTokens || 0;
  const cached = d.cachedIn || 0;
  const out = d.totalOutputTokens || 0;
  const think = d.totalThinkingTokens || 0;
  const turn0 = d.turn0Tokens || 0;
  const read = Math.max(0, ctx - turn0 - out - think);

  const hasMax = maxCtx > 0;
  const usedPctRound = hasMax ? Math.round((ctx / maxCtx) * 100) : 0;
  const usedPctExact = hasMax ? Math.min(100, (ctx / maxCtx) * 100) : 0;
  const compSum = read + out + think + turn0;
  const scale = compSum > 0 ? usedPctExact / compSum : 0;

  const segReadW = (read * scale).toFixed(2) + '%';
  const segOutW = (out * scale).toFixed(2) + '%';
  const segThinkW = (think * scale).toFixed(2) + '%';
  const segTurn0W = (turn0 * scale).toFixed(2) + '%';
  const compactAt = Number(d.compactionThresholdTokens) || 0;
  const compactMarkPct = hasMax && compactAt > 0 && compactAt < maxCtx
    ? Number(((compactAt / maxCtx) * 100).toFixed(2))
    : null;

  const pctStr = (val) => (hasMax ? Math.round((val / maxCtx) * 100) + '%' : (ctx === 0 ? '0%' : '--%'));
  const readPct = pctStr(read);
  const outPct = pctStr(out);
  const thinkPct = pctStr(think);
  const turn0Pct = pctStr(turn0);
  const cache = cacheView(d, d.prefs);
  const { iconSvg: cacheIconSvg, valColor: cacheValColor, valDeco: cacheValDeco, valOp: cacheValOp, text: valCacheHit, countdown: valCacheHitK, ctxIconColor } = cache;

  const quotaSummaryGroups = [];
  let quotaHtml = '<div class="dk-panel-content">';
  const windowOrder = { '5h': 0, weekly: 1 };
  for (const g of d.quotaGroups || []) {
    const rawName = String(g.displayName || '').trim().toLowerCase();
    const title = formatGroupTitle(g.displayName);
    const descMatch = String(g.description || '').match(/models within this group:\s*([^\n.]+)/i);
    const modelsInGroup = descMatch ? descMatch[1].toLowerCase() : '';
    let q5h = '--%';
    let qWk = '--%';

    // Weekly exhaustion overrides 5h; zero is not a missing window.
    const knownBuckets = (g.buckets || []).filter(b => Number.isFinite(b.remainingFraction));
    const weeklyBucket = knownBuckets.find(b => b.window === 'weekly');
    const activeBucket = knownBuckets.find(b => b.window === '5h') || weeklyBucket;
    const activeFraction = weeklyBucket && Math.round(weeklyBucket.remainingFraction * 100) <= 0 ? 0 : activeBucket?.remainingFraction;
    const activeColor = activeBucket
      ? quotaColor(activeFraction)
      : 'var(--muted-foreground, #8e8e93)';
    const quotaRows = [];
    const buckets = [...(g.buckets || [])].sort(
      (a, b) => (windowOrder[a.window] ?? 2) - (windowOrder[b.window] ?? 2)
    );
    for (const b of buckets) {
      const baseLabel =
        b.window === 'weekly'
          ? 'Weekly'
          : b.window === '5h'
            ? '5 Hours'
            : String(b.displayName || b.window || '')
                .replace(/\s*limit\b/gi, '')
                .replace(/\b5h(?:ours)?\b/gi, '5 Hours')
                .trim();
      const resetShort = formatReset(b.resetTime, d.prefs);
      const hasFrac = Number.isFinite(b.remainingFraction);
      const pctLeft = hasFrac ? Math.round(b.remainingFraction * 100) : null;
      const pctStr = hasFrac ? pctLeft + '%' : '--%';

      if (hasFrac && b.window === '5h') q5h = pctStr;
      if (hasFrac && b.window === 'weekly') qWk = pctStr;

      const labelKey = b.window === 'weekly' ? 'weekly' : b.window === '5h' ? 'fiveHours' : '';
      const color = hasFrac ? quotaColor(pctLeft / 100) : 'var(--muted-foreground, #8e8e93)';
      const indicator = !hasFrac
        ? (appearance(d.prefs).quotaIndicator === 'bar'
            ? html`<span class="dk-q-meter"><span style="width:0%;background:${color}"></span></span>`
            : safeSvg(makeRingSvg(null)))
        : appearance(d.prefs).quotaIndicator === 'bar'
          ? html`<span class="dk-q-meter"><span style="width:${Math.max(0, Math.min(100, pctLeft))}%;background:${color}"></span></span>`
          : safeSvg(makeRingSvg(b.remainingFraction));
      const tipJson = JSON.stringify({ pool: title, window: b.window, displayName: b.displayName, remainingFraction: b.remainingFraction, resetTime: b.resetTime });
      quotaRows.push(html`<div class="dk-q-row" data-quota-tooltip="${tipJson}">  <span class="dk-q-label"${labelKey ? html` data-i18n="${labelKey}"` : ''}>${baseLabel}</span>  <span class="dk-q-right"><span class="dk-q-pct notranslate" translate="no">${pctStr}</span>${indicator}</span>  <span class="dk-q-mid notranslate" translate="no">${resetShort}</span></div>`);
    }
    quotaHtml += html`<div class="dk-q-group" data-pool="${rawName}"><div class="dk-q-title">${title}<span class="dk-q-active" style="color:${activeColor}" aria-hidden="true"></span></div>${quotaRows}</div>`.value;
    quotaSummaryGroups.push({ title, rawName, modelsInGroup, q5h, qWk });
  }

  quotaHtml += '</div>';
  const isSubagentView = Boolean(options.isSubagentPane || d.subagentMeta?.isSubagent);
  let resolvedSubagentMeta = d.subagentMeta || null;
  if (options.isSubagentPane) {
    resolvedSubagentMeta = {
      isSubagent: true,
      sourceKind: resolvedSubagentMeta?.sourceKind || 'subagent',
      typeName: resolvedSubagentMeta?.typeName || options.typeName || 'subagent',
      role: resolvedSubagentMeta?.role || options.role || '',
      requestedModel: resolvedSubagentMeta?.requestedModel || options.requestedModel || '',
      parentConversationId: resolvedSubagentMeta?.parentConversationId || options.parentConvId || '',
    };
  }
  return {
    prefs: d.prefs || { language: 'en' },
    generation: d.generation || null,
    turnSpeed: d.turnSpeed || null,
    turnMetrics: d.turnMetrics || null,
    history: d.history || null,
    stepModel: d.stepModel || null,
    subagentMeta: resolvedSubagentMeta,
    subagents: d.subagents || null,
    hideQuota: isSubagentView,
    latestModelName: d.latestModelName || '',
    latestModelId: d.latestModelId || '',
    requestError: d.requestError || { kind: 'none' },
    cloudPaygo: d.cloudPaygo === true,
    cache: { contextTokens: ctx, cachedIn: cached, lastStepEpochMs: d.lastStepEpochMs || 0, cacheEstimate: d.cacheEstimate || null },
    contextData: { contextTokens: ctx, maxContextTokens: maxCtx, compactionThresholdTokens: d.compactionThresholdTokens || 0, cachedIn: cached, uncachedIn: d.uncachedIn, turn0Tokens: turn0, totalOutputTokens: out, totalThinkingTokens: think },
    pillCtx: hasMax ? usedPctRound + '%' : (ctx === 0 ? '0%' : '--%'),
    ctxIconColor,
    usedFrac: fmtK(ctx) + ' / ' + (hasMax ? fmtK(maxCtx) : '--'),
    segReadW,
    segOutW,
    segThinkW,
    segTurn0W,
    compactMarkPct,
    cacheIconSvg,
    cacheValColor,
    cacheValDeco,
    cacheValOp,
    valCacheHit,
    valCacheHitK,
    valTurn0Pct: turn0Pct,
    valTurn0K: fmtColK(turn0),
    valReadPct: readPct,
    valReadK: fmtColK(read),
    valThinkPct: thinkPct,
    valThinkK: fmtColK(think),
    valOutPct: outPct,
    valOutK: fmtColK(out),
    quotaSummaryGroups,
    quotaHtml,
    instanceTs: INSTANCE_TS,
  };
}

// Installed once in each renderer. Clocks/layout keep updating without a CDP
// payload, and navigation clears old data before the next server snapshot.
