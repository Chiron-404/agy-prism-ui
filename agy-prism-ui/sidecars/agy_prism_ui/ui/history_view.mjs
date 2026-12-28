// Session history sparklines, turn/request history tables, and live duration patching.

export function createHistoryPresentation(core) {
  const { dictionaries, formatTokens, escapeHtml, html, rawHtml, safeSvg, setSafeHtml, setTooltip } = core;
  function formatSessionSeconds(value) {
    if (!Number.isFinite(value) || value < 0) return '—';
    const seconds = Math.floor(value);
    if (seconds < 60) return seconds + 's';
    return seconds < 3600 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  }
  function speedTierColor(tps) {
    if (!Number.isFinite(tps) || tps <= 0) return '#388bfd';
    return tps >= 25 ? '#4ea84e' : tps >= 10 ? '#d4940a' : '#e06c75';
  }
  function buildContextSvg(requests = [], maxLimit = 0, { width = 280, height = 64, showDots = true, compactionLimit = 0 } = {}) {
    const pts = requests.filter(r => (r.contextTokens || 0) > 0);
    if (pts.length === 0) return '';
    const padX = 5;
    const padY = 6;
    const peak = Math.max(1, ...pts.map(p => p.contextTokens));
    const compactAt = compactionLimit || pts.at(-1)?.compactionThresholdTokens || 0;
    const ceil = maxLimit > 0 ? Math.max(peak, maxLimit) : Math.max(peak * 1.1, compactAt * 1.05);
    const coords = pts.map((p, idx) => {
      const x = pts.length === 1 ? width / 2 : padX + (idx / (pts.length - 1)) * (width - padX * 2);
      const y = height - padY - (p.contextTokens / ceil) * (height - padY * 2);
      return { x, y, ...p };
    });
    const line = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const area = coords.length > 1
      ? `${line} L${coords[coords.length - 1].x.toFixed(1)},${height - padY} L${coords[0].x.toFixed(1)},${height - padY} Z`
      : '';
    const compactLine = compactAt > 0 && compactAt < ceil * 0.98
      ? (() => {
          const cy = height - padY - (compactAt / ceil) * (height - padY * 2);
          return `<line x1="${padX}" y1="${cy.toFixed(1)}" x2="${width - padX}" y2="${cy.toFixed(1)}" stroke="#d4940a" stroke-opacity="0.65" stroke-width="1" stroke-dasharray="3 3"/>`;
        })()
      : '';
    const dots = showDots
      ? coords.map(c => {
          const color = c.compacted ? '#d4940a' : '#388bfd';
          const r = c.compacted ? 3.2 : (coords.length > 28 ? 1.5 : 2.3);
          const tip = `#${c.requestIndex + 1}: ${formatTokens(c.contextTokens)}${maxLimit > 0 ? ' / ' + formatTokens(maxLimit) : ''} (Cache ${formatTokens(c.cachedIn)})${c.compacted ? ' · Compacted' : ''}`;
          return `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${r}" fill="${color}"><title>${escapeHtml(tip)}</title></circle>`;
        }).join('')
      : '';
    return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" style="display:block;overflow:visible">`
      + `<line x1="${padX}" y1="${height - padY}" x2="${width - padX}" y2="${height - padY}" stroke="rgba(142,142,147,0.22)" stroke-width="1"/>`
      + compactLine
      + (area ? `<path d="${area}" fill="#388bfd" fill-opacity="0.16"/>` : '')
      + (coords.length > 1 ? `<path d="${line}" fill="none" stroke="#388bfd" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : '')
      + dots + `</svg>`;
  }
  function buildTpsSvg(requests = [], avgTps = null, { width = 280, height = 64, maxBars = 28 } = {}) {
    const measured = requests.filter(r => Number.isFinite(r.tps) && r.tps > 0).slice(-maxBars);
    if (measured.length === 0) return '';
    const padX = 5;
    const padY = 6;
    const maxVal = Math.max(10, ...measured.map(r => r.tps), Number(avgTps) || 0) * 1.12;
    const slotW = (width - padX * 2) / measured.length;
    const barW = Math.max(2.5, Math.min(14, slotW * 0.68));
    const bars = measured.map((r, idx) => {
      const bh = Math.max(2.5, (r.tps / maxVal) * (height - padY * 2));
      const x = padX + idx * slotW + (slotW - barW) / 2;
      const y = height - padY - bh;
      const fill = speedTierColor(r.tps);
      const timing = Number.isFinite(r.ttft) && Number.isFinite(r.duration) ? ` · TTFT ${r.ttft.toFixed(1)}s–${r.duration.toFixed(1)}s` : '';
      const streamPart = Number.isFinite(r.streamTps) ? ` · Stream ${r.streamTps.toFixed(1)} tok/s` : '';
      const tip = `#${r.requestIndex + 1}: ${r.tps.toFixed(1)} tok/s${streamPart} (${formatTokens(r.output)} tok${timing})`;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.8" fill="${fill}" fill-opacity="0.88"><title>${escapeHtml(tip)}</title></rect>`;
    }).join('');
    const avgLine = Number.isFinite(avgTps) && avgTps > 0
      ? (() => {
          const ay = height - padY - (avgTps / maxVal) * (height - padY * 2);
          return `<line x1="${padX}" y1="${ay.toFixed(1)}" x2="${width - padX}" y2="${ay.toFixed(1)}" stroke="rgba(142,142,147,0.55)" stroke-width="1" stroke-dasharray="3 3"/>`;
        })()
      : '';
    return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" style="display:block;overflow:visible">`
      + `<line x1="${padX}" y1="${height - padY}" x2="${width - padX}" y2="${height - padY}" stroke="rgba(142,142,147,0.22)" stroke-width="1"/>`
      + avgLine + bars + `</svg>`;
  }
  function sessionTotalDurationSec(summary = {}, nowMs = Date.now()) {
    const base = Number(summary.completedTurnsDurationSec) || 0;
    const runningStart = Number(summary.runningTurnStartedAtMs) || 0;
    const live = runningStart > 0 && nowMs >= runningStart ? (nowMs - runningStart) / 1000 : 0;
    const total = base + live;
    return total > 0 || summary.turnCount > 0 ? total : null;
  }
  function historyMarkup(className = 'dk-generation') {
    return `<div class="${className} dk-history-block" data-history-block hidden>`
      + `<div class="generation-grid"><div class="generation-row" data-history-row="session"><span data-i18n="sessionTotal">Session</span><span data-history="sessionText">—</span></div>`
      + `<div class="generation-row" data-generation-row="speed" data-history-row="avg"><span data-history="avgText">—</span></div></div>`
      + `<div class="dk-spark-pair"><div class="dk-spark-cell" data-history="ctxSpark"></div><div class="dk-spark-cell" data-history="tpsSpark"></div></div>`
      + `</div>`;
  }
  function renderHistory(root, history, labels = dictionaries.en, maxLimit = 0, nowMs = Date.now()) {
    const blocks = root.querySelectorAll('[data-history-block]');
    const requests = history?.requests || [];
    const summary = history?.summary || {};
    const visible = requests.length > 0;
    for (const block of blocks) {
      if (block.hidden !== !visible) block.hidden = !visible;
      if (!visible) continue;
      const totalSec = sessionTotalDurationSec(summary, nowMs);
      const durStr = formatSessionSeconds(totalSec);
      const turnsStr = summary.turnCount > 0 ? `${summary.turnCount} ${labels.turnsUnit}` : `${summary.requestCount || requests.length} ${labels.reqsUnit}`;
      const sessionText = durStr !== '—' ? `${turnsStr} · ${durStr}` : turnsStr;
      const avgText = Number.isFinite(summary.avgTps) ? `${labels.avgSpeed} ${summary.avgTps.toFixed(1)} tok/s` : '—';
      const streamText = Number.isFinite(summary.avgStreamTps) ? `${ summary.avgStreamTps.toFixed(1)} tok/s` : '—';
      const sNode = block.querySelector('[data-history="sessionText"]');
      if (sNode && sNode.textContent !== sessionText) sNode.textContent = sessionText;
      const aNode = block.querySelector('[data-history="avgText"]');
      if (aNode && aNode.textContent !== avgText) aNode.textContent = avgText;
      const sRow = block.querySelector('[data-history-row="session"]');
      if (sRow) setTooltip(sRow, `${labels.sessionTime}: ${durStr} · ${labels.modelTime}: ${formatSessionSeconds(summary.totalModelDurationSec)} · ${summary.requestCount || requests.length} ${labels.reqsUnit} · ${labels.totalUsage}: ${formatTokens(summary.totalSessionTokens || 0)}`);
      const aRow = block.querySelector('[data-history-row="avg"]');
      if (aRow) setTooltip(aRow, `${labels.avgSpeed}: ${Number.isFinite(summary.avgTps) ? summary.avgTps.toFixed(1) + ' tok/s' : '—'} · ${labels.streamSpeed}: ${streamText} · ${labels.peakSpeed}: ${Number.isFinite(summary.peakTps) ? summary.peakTps.toFixed(1) + ' tok/s' : '—'}`);
      const sparkSamples = requests.slice(-16).map(r => `${r.requestIndex}:${r.contextTokens}:${Number.isFinite(r.tps) ? r.tps.toFixed(1) : ''}`).join(',');
      const sparkKey = `${requests.length}:${maxLimit}:${summary.compactionThresholdTokens || 0}:${Number.isFinite(summary.avgTps) ? summary.avgTps.toFixed(1) : ''}:${sparkSamples}`;
      if (block.dataset.sparkKey !== sparkKey) {
        block.dataset.sparkKey = sparkKey;
        const cCell = block.querySelector('[data-history="ctxSpark"]');
        if (cCell) setSafeHtml(cCell, safeSvg(buildContextSvg(requests, maxLimit, { width: 100, height: 24, showDots: false, compactionLimit: summary.compactionThresholdTokens })));
        const tCell = block.querySelector('[data-history="tpsSpark"]');
        if (tCell) setSafeHtml(tCell, safeSvg(buildTpsSvg(requests, summary.avgTps, { width: 100, height: 24, maxBars: 16 })));
      }
    }
  }
  function renderSidebarHistory(container, history, maxLimit = 0, labels = dictionaries.en, nowMs = Date.now(), convKey = '') {
    if (!container) return;
    if (convKey && container._convKey !== convKey) {
      container._convKey = convKey;
      container._expandedTurns = new Set();
      container._expandedReqs = new Set();
      container._renderKey = '';
      const existingList = container.querySelector?.('.hist-list');
      if (existingList) existingList.scrollTop = 0;
    }
    const requests = history?.requests || [];
    const turns = history?.turns || [];
    const summary = history?.summary || {};
    if (requests.length === 0 && turns.length === 0) {
      if (!container.hidden) container.hidden = true;
      if (container._renderKey !== '') {
        container._renderKey = '';
        container.replaceChildren();
      }
      return;
    }
    if (container.hidden) container.hidden = false;
    const activeTab = container._histTab || 'turns';
    const expandedTurns = container._expandedTurns instanceof Set
      ? container._expandedTurns
      : (container._expandedTurns = new Set());
    const expandedReqs = container._expandedReqs instanceof Set
      ? container._expandedReqs
      : (container._expandedReqs = new Set());
    const totalSec = sessionTotalDurationSec(summary, nowMs);
    const durStr = formatSessionSeconds(totalSec);
    const modelDurStr = formatSessionSeconds(summary.totalModelDurationSec);
    const lastReq = requests.at(-1);
    const firstTurn = turns[0];
    const makeRenderKey = () => [
      container._convKey || '',
      activeTab,
      [...expandedTurns].sort((a, b) => a - b).join(',') + ';' + [...expandedReqs].sort((a, b) => a - b).join(','),
      labels.trendsSection,
      maxLimit,
      summary.turnCount,
      summary.requestCount,
      summary.totalSessionTokens,
      summary.compactionCount,
      summary.compactionThresholdTokens,
      lastReq?.requestIndex,
      lastReq?.contextTokens,
      lastReq?.tps?.toFixed?.(1),
      lastReq?.ttft?.toFixed?.(1),
      firstTurn?.turnNumber,
      firstTurn?.state,
      firstTurn?.requestCount,
      firstTurn?.write,
      firstTurn?.thinking,
    ].join('|');
    const renderKey = makeRenderKey();

    if (container._renderKey === renderKey) {
      const sDurNode = container.querySelector('[data-hist-live="sessionDur"]');
      if (sDurNode && sDurNode.textContent !== durStr) sDurNode.textContent = durStr;
      const sItemNode = container.querySelector('[data-hist-live="sessionItem"]');
      if (sItemNode) setTooltip(sItemNode, `${labels.sessionTime}: ${durStr}\n${labels.modelTime}: ${modelDurStr}`);
      if (activeTab === 'turns' && firstTurn && ['running', 'queued', 'unknown'].includes(firstTurn.state) && firstTurn.startedAtMs > 0) {
        const liveTurnDur = formatSessionSeconds(Math.max(0, (nowMs - firstTurn.startedAtMs) / 1000));
        const tNode = container.querySelector('[data-hist-live="turn0Dur"]');
        const nextTurnText = `${liveTurnDur} · ${firstTurn.requestCount ?? 0} ${labels.reqsUnit}`;
        if (tNode && tNode.textContent !== nextTurnText) tNode.textContent = nextTurnText;
      }
      return;
    }

    const prevScroll = container.querySelector('.hist-list')?.scrollTop || 0;
    container._renderKey = renderKey;

    const avgStr = Number.isFinite(summary.avgTps) ? summary.avgTps.toFixed(1) + ' tok/s' : '—';
    const streamStr = Number.isFinite(summary.avgStreamTps) ? summary.avgStreamTps.toFixed(1) + ' tok/s' : '—';
    const peakTpsStr = Number.isFinite(summary.peakTps) ? summary.peakTps.toFixed(1) + ' tok/s' : '—';
    const peakCtxStr = formatTokens(summary.peakContextTokens || 0);
    const limitStr = maxLimit > 0 ? formatTokens(maxLimit) : '';
    const compactAt = summary.compactionThresholdTokens || 0;
    const compactStr = compactAt > 0 ? formatTokens(compactAt) : '';
    const totalSessionStr = summary.totalSessionTokens > 0 ? formatTokens(summary.totalSessionTokens) : '';
    const hitRateStr = Number.isFinite(summary.overallCacheHitRate) && summary.totalPromptTokens > 0 ? Math.round(summary.overallCacheHitRate) + '%' : '';

    const compBadge = summary.compactionCount > 0
      ? html`<span class="hist-badge">${labels.compactedBadge.replace('{n}', summary.compactionCount)}</span>`
      : '';

    const ctxSvg = buildContextSvg(requests, maxLimit, { width: 290, height: 66, showDots: true, compactionLimit: compactAt });
    const tpsSvg = buildTpsSvg(requests, summary.avgTps, { width: 290, height: 66, maxBars: 28 });

    const phaseLabelOf = phase => phase === 'plan' ? labels.phasePlan : phase === 'execute' ? labels.phaseExec : labels.phaseDirect;
    const effortLabelOf = effort => effort === 'auto' ? labels.effortAuto : (effort || '');

    const listRows = activeTab === 'turns'
      ? turns.slice(0, 25).map((turn, idx) => {
          const turnDur = ['running', 'queued', 'unknown'].includes(turn.state) && turn.startedAtMs > 0
            ? formatSessionSeconds(Math.max(0, (nowMs - turn.startedAtMs) / 1000))
            : formatSessionSeconds(turn.duration);
          const tps = Number.isFinite(turn.avgTps) ? turn.avgTps.toFixed(1) + ' tok/s' : '—';
          const usedTags = Array.isArray(turn.modelsUsed) && turn.modelsUsed.length > 0
            ? turn.modelsUsed.map(m => m.isOrchestrator ? `${phaseLabelOf(m.phase)}·${m.shortName}` : `${m.shortName}${m.effort ? '·' + effortLabelOf(m.effort) : ''}`).join(' → ')
            : '';
          const thinkWrite = `${labels.think} ${formatTokens(turn.thinking)} · ${labels.write} ${formatTokens(turn.write)}`;
          const tipParts = [thinkWrite];
          if (usedTags) tipParts.unshift(`${labels.routingSummary}: ${usedTags}`);
          if (Number.isFinite(turn.avgStreamTps)) tipParts.push(`${labels.streamSpeed}: ${turn.avgStreamTps.toFixed(1)} tok/s · ${labels.avgSpeed}: ${tps}`);
          const liveAttr = idx === 0 ? rawHtml(' data-hist-live="turn0Dur"') : '';
          const isExpanded = expandedTurns.has(turn.turnNumber);
          return html`<div class="hist-turn-item"><button type="button" class="hist-row hist-row-turn" data-hist-turn="${turn.turnNumber}" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${tipParts.join('\n')}"><span class="hist-id">#${turn.turnNumber}</span><span class="hist-cell"${liveAttr}>${turnDur} · ${turn.requestCount ?? 0} ${labels.reqsUnit}</span><span class="hist-right">${tps}<span class="hist-turn-chev" aria-hidden="true">▾</span></span></button><div class="hist-turn-detail" data-hist-turn-detail="${turn.turnNumber}"${isExpanded ? '' : rawHtml(' hidden')}><div class="hist-turn-detail-line"><span>${thinkWrite}</span>${Number.isFinite(turn.avgStreamTps) ? html`<span>${labels.streamSpeed} ${turn.avgStreamTps.toFixed(1)} tok/s</span>` : ''}</div>${usedTags ? html`<div class="hist-turn-detail-sub">${usedTags}</div>` : ''}</div></div>`;
        })
      : [...requests].reverse().slice(0, 40).map(req => {
          const tps = Number.isFinite(req.tps) ? req.tps.toFixed(1) + ' tok/s' : '—';
          const color = speedTierColor(req.tps);
          const timing = Number.isFinite(req.ttft) && Number.isFinite(req.duration) ? `${req.ttft.toFixed(1)}s–${req.duration.toFixed(1)}s` : '—';
          const mBadge = req.modelShort
            ? html`<span class="hist-mtag" data-phase="${req.modelPhase || 'direct'}">${`${req.modelShort}${req.modelEffort && req.modelEffort !== 'auto' ? '·' + effortLabelOf(req.modelEffort) : ''}`}</span>`
            : '';
          const tipLines = [];
          if (req.modelName) tipLines.push(`${labels.stepModel}: ${req.modelName}${req.modelEffort ? ' · ' + labels.effortLabel + ': ' + effortLabelOf(req.modelEffort) : ''}`);
          if (Number.isFinite(req.streamTps)) tipLines.push(`${labels.streamSpeed}: ${req.streamTps.toFixed(1)} tok/s · TTFT ${timing}`);
          else tipLines.push(`TTFT ${timing}`);
          if (Number.isFinite(req.thinking)) tipLines.push(`${labels.think}: ${formatTokens(req.thinking)} · ${labels.reply}: ${formatTokens(req.reply)}`);
          const isExpanded = expandedReqs.has(req.requestIndex);
          const hasReplyOrThink = Number.isFinite(req.thinking) || Number.isFinite(req.reply);
          const detailLeft = hasReplyOrThink
            ? html`<span>${labels.think} ${formatTokens(req.thinking)} · ${labels.reply} ${formatTokens(req.reply)}</span><span>TTFT ${timing}</span>`
            : html`<span>TTFT ${timing}</span>`;
          const subParts = [];
          if (req.modelName) subParts.push(req.modelName);
          if (Number.isFinite(req.streamTps)) subParts.push(`${labels.streamSpeed} ${req.streamTps.toFixed(1)} tok/s`);
          return html`<div class="hist-turn-item"><button type="button" class="hist-row hist-row-req" data-hist-req="${req.requestIndex}" aria-expanded="${isExpanded ? 'true' : 'false'}" title="${tipLines.join('\n')}"><span class="hist-id">#${req.requestIndex + 1}</span><span class="hist-cell">${mBadge || html`TTFT ${timing}`}</span><span class="hist-ctx">${formatTokens(req.contextTokens)}</span><span class="hist-right" style="color:${color}">${tps}<span class="hist-turn-chev" aria-hidden="true">▾</span></span></button><div class="hist-turn-detail" data-hist-req-detail="${req.requestIndex}"${isExpanded ? '' : rawHtml(' hidden')}><div class="hist-turn-detail-line">${detailLeft}</div>${subParts.length ? html`<div class="hist-turn-detail-sub">${subParts.join(' · ')}</div>` : ''}</div></div>`;
        });

    const sessionVal = `${summary.turnCount || 0} / ${summary.requestCount || requests.length}${totalSessionStr ? ' · ' + totalSessionStr : ''}`;
    const sessionTip = `${summary.turnCount || 0} ${labels.turnsUnit} / ${summary.requestCount || requests.length} ${labels.reqsUnit}${totalSessionStr ? `\n${labels.totalUsage}: ${totalSessionStr} tokens` : ''}${hitRateStr ? ` · ${labels.cache}: ${hitRateStr}` : ''}`;
    const speedTip = `${labels.avgSpeed}: ${avgStr} (${labels.peakSpeed} ${peakTpsStr})\n${labels.streamSpeed}: ${streamStr}`;
    const peakCtxVal = limitStr ? `${peakCtxStr} / ${limitStr}` : peakCtxStr;
    const peakCtxTip = `${labels.peakCtx}: ${peakCtxVal}${compactStr && compactStr !== limitStr ? `\n${labels.autoCompactAt}: ${compactStr}` : ''}`;
    const ctxMeta = compactStr && compactStr !== limitStr
      ? `${labels.peakCtx} ${peakCtxStr} · ${labels.autoCompactAt} ${compactStr}`
      : `${labels.peakCtx} ${peakCtxVal}`;
    const speedMeta = streamStr !== '—'
      ? `${labels.streamSpeed} ${streamStr} · ${labels.peakSpeed} ${peakTpsStr}`
      : `${labels.peakSpeed} ${peakTpsStr}`;

    setSafeHtml(container, html`<div class="hist-head"><span class="quota-group-title">${labels.trendsSection}</span>${compBadge}</div><div class="hist-kpi-grid"><div class="hist-kpi-item" data-hist-live="sessionItem" title="${`${labels.sessionTime}: ${durStr}\n${labels.modelTime}: ${modelDurStr}`}"><span class="hist-kpi-line"></span><div class="hist-kpi-body"><span class="hist-kpi-label">${labels.sessionTime}</span><span class="hist-kpi-val" data-hist-live="sessionDur">${durStr}</span></div></div><div class="hist-kpi-item" title="${sessionTip}"><span class="hist-kpi-line"></span><div class="hist-kpi-body"><span class="hist-kpi-label">${labels.sessionTotal}</span><span class="hist-kpi-val">${sessionVal}</span></div></div><div class="hist-kpi-item" title="${speedTip}"><span class="hist-kpi-line"></span><div class="hist-kpi-body"><span class="hist-kpi-label">${labels.avgSpeed} / ${labels.streamSpeed}</span><span class="hist-kpi-val">${avgStr}${streamStr !== '—' ? ' · ' + streamStr.replace(' tok/s', '') : ''}</span></div></div><div class="hist-kpi-item" title="${peakCtxTip}"><span class="hist-kpi-line"></span><div class="hist-kpi-body"><span class="hist-kpi-label">${labels.peakCtx}</span><span class="hist-kpi-val">${peakCtxVal}</span></div></div></div><div class="hist-charts-grid"><div class="hist-chart-card"><div class="hist-chart-top"><span>${labels.contextTrend}</span><span class="hist-chart-meta">${ctxMeta}</span></div>${ctxSvg ? safeSvg(ctxSvg) : html`<div class="hist-empty">${labels.noHistory}</div>`}</div><div class="hist-chart-card"><div class="hist-chart-top"><span>${labels.speedTrend}</span><span class="hist-chart-meta">${speedMeta}</span></div>${tpsSvg ? safeSvg(tpsSvg) : html`<div class="hist-empty">${labels.noHistory}</div>`}</div></div><div class="hist-tabs"><button type="button" class="hist-tab" data-hist-tab="turns" data-active="${activeTab === 'turns'}">${labels.turnHistoryTab} (${turns.length})</button><button type="button" class="hist-tab" data-hist-tab="requests" data-active="${activeTab === 'requests'}">${labels.reqHistoryTab} (${requests.length})</button></div><div class="hist-list">${listRows.length ? listRows : html`<div class="hist-empty">${labels.noHistory}</div>`}</div>`);

    const listEl = container.querySelector('.hist-list');
    if (listEl && prevScroll > 0) listEl.scrollTop = prevScroll;

    for (const btn of container.querySelectorAll('[data-hist-tab]')) {
      btn.addEventListener('click', () => {
        container._histTab = btn.dataset.histTab;
        container._renderKey = '';
        renderSidebarHistory(container, history, maxLimit, labels, Date.now());
      });
    }
    for (const btn of container.querySelectorAll('[data-hist-turn]')) {
      btn.addEventListener('click', () => {
        const turnNum = Number(btn.dataset.histTurn);
        const nextOpen = !expandedTurns.has(turnNum);
        if (nextOpen) expandedTurns.add(turnNum);
        else expandedTurns.delete(turnNum);
        btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        const detail = container.querySelector(`[data-hist-turn-detail="${turnNum}"]`);
        if (detail) detail.hidden = !nextOpen;
        container._renderKey = makeRenderKey();
      });
    }
    for (const btn of container.querySelectorAll('[data-hist-req]')) {
      btn.addEventListener('click', () => {
        const reqIdx = Number(btn.dataset.histReq);
        const nextOpen = !expandedReqs.has(reqIdx);
        if (nextOpen) expandedReqs.add(reqIdx);
        else expandedReqs.delete(reqIdx);
        btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        const detail = container.querySelector(`[data-hist-req-detail="${reqIdx}"]`);
        if (detail) detail.hidden = !nextOpen;
        container._renderKey = makeRenderKey();
      });
    }
  }
  return {
    formatSessionSeconds,
    speedTierColor,
    buildContextSvg,
    buildTpsSvg,
    sessionTotalDurationSec,
    historyMarkup,
    renderHistory,
    renderSidebarHistory,
  };
}
