// Orchestrator model routing views, subagent model popovers, and nested subagent tree renderer.

export function createModelsSubagentsPresentation(core) {
  const { dictionaries, formatTokens, html, rawHtml, setSafeHtml, setTooltip } = core;
  function parseComposerOrchestrator(footerModelText = '') {
    const raw = String(footerModelText || '').trim();
    if (!raw) return { known: false, isOrchestrator: false, plannerName: '', displayName: '', effort: '' };
    const match = /\borchestrator\b(?:\s*\(([^)]+)\))?/i.exec(raw);
    if (!match) return { known: true, isOrchestrator: false, plannerName: '', displayName: '', effort: '' };
    let plannerName = match[1] ? match[1].trim() : '';
    if (!plannerName) {
      if (/\bneon\b/i.test(raw)) plannerName = 'Neon';
      else if (/\bargon\b/i.test(raw)) plannerName = 'Argon';
      else if (/\bopus(?:\s*5\.5)?\b/i.test(raw)) plannerName = /opus\s*5\.5/i.test(raw) ? 'Opus 5.5' : 'Opus';
      else if (/\bcarbon\b/i.test(raw)) plannerName = 'Carbon';
      else if (/\bhelium\b/i.test(raw)) plannerName = 'Helium';
      else plannerName = 'Orchestrator';
    } else {
      plannerName = plannerName
        .replace(/^claude\s+/i, '')
        .replace(/^gemini\s+(?:4\s+)?(?=[a-z])/i, '')
        .replace(/\s+/g, ' ')
        .trim() || plannerName;
    }
    const effortMatch = /\b(XHigh|Extra\s*High|Extra|High|Medium|Med|Low|Minimal|Max)\b/i.exec(raw);
    const effortMap = { xhigh: 'XHigh', extrahigh: 'XHigh', extra: 'XHigh', high: 'High', medium: 'Medium', med: 'Medium', low: 'Low', minimal: 'Minimal', max: 'Max' };
    const effort = effortMatch ? (effortMap[effortMatch[1].toLowerCase().replace(/\s+/g, '')] || '') : '';
    const displayName = plannerName && plannerName.toLowerCase() !== 'orchestrator'
      ? `Orchestrator (${plannerName})${effort ? ` (${effort})` : ''}`
      : `Orchestrator${effort ? ` (${effort})` : ''}`;
    return { known: true, isOrchestrator: true, plannerName, displayName, effort };
  }
  function plannerMatchesName(stepShort = '', composerPlanner = '') {
    const a = String(stepShort || '').trim().toLowerCase();
    const b = String(composerPlanner || '').trim().toLowerCase();
    if (!b || b === 'orchestrator') return true;
    if (a === b) return true;
    // Handle 'Opus' matching 'Opus 5.5' and vice versa.
    return a.startsWith(b) || b.startsWith(a);
  }
  function resolveActiveOrchestratorModel(stepModel, footerModelText = '') {
    const composer = parseComposerOrchestrator(footerModelText);
    if (composer.known) {
      if (!composer.isOrchestrator) return null;
      const lastPlannerEntry = Array.isArray(stepModel?.modelBreakdown)
        ? [...stepModel.modelBreakdown].reverse().find(b => b.isOrchestrator && b.phase === 'plan')
        : null;
      const effortMatches = (stepEff) => !composer.effort || stepEff === composer.effort;
      const matchesActive = stepModel?.isOrchestrator && (
        (stepModel.phase === 'execute' && (
          stepModel.liveRunning ||
          !lastPlannerEntry ||
          (plannerMatchesName(lastPlannerEntry.shortName, composer.plannerName) && effortMatches(lastPlannerEntry.effort))
        )) ||
        (stepModel.phase === 'plan' &&
          plannerMatchesName(stepModel.shortName, composer.plannerName) &&
          effortMatches(stepModel.effort))
      );
      if (matchesActive) return stepModel;
      const allBreakdown = Array.isArray(stepModel?.modelBreakdown)
        ? stepModel.modelBreakdown
        : [];
      return {
        modelNum: 0,
        modelId: '',
        displayName: composer.displayName,
        shortName: composer.plannerName,
        isOrchestrator: true,
        phase: 'plan',
        effort: composer.effort || 'auto',
        workerModelNum: 0,
        sessionUsesOrchestrator: true,
        liveRunning: false,
        readyPending: true,
        stepThinkingTokens: null,
        stepReplyTokens: null,
        stepOutputTokens: null,
        thinkingRatio: null,
        thinkingDurationSec: null,
        stepDurationSec: null,
        modelBreakdown: allBreakdown,
      };
    }
    return stepModel?.isOrchestrator ? stepModel : null;
  }
  function resolveActiveStepModel(stepModel, footerModelText = '', subagentMeta = null) {
    if (!subagentMeta?.isSubagent) {
      return resolveActiveOrchestratorModel(stepModel, footerModelText);
    }
    if (stepModel?.isOrchestrator) {
      return { ...stepModel, subagentMeta };
    }
    if (stepModel?.shortName) {
      return { ...stepModel, phase: 'subagent', subagentMeta };
    }
    const fallbackName = subagentMeta.requestedModel || subagentMeta.typeName || 'Subagent';
    return {
      modelNum: 0,
      modelId: '',
      displayName: fallbackName,
      shortName: fallbackName,
      isOrchestrator: false,
      phase: 'subagent',
      effort: null,
      workerModelNum: 0,
      sessionUsesOrchestrator: false,
      liveRunning: false,
      readyPending: true,
      stepThinkingTokens: null,
      stepReplyTokens: null,
      stepOutputTokens: null,
      thinkingRatio: null,
      thinkingDurationSec: null,
      stepDurationSec: null,
      modelBreakdown: [],
      subagentMeta,
    };
  }
  function stepModelView(stepModel, t = dictionaries.en) {
    if (!stepModel || !stepModel.shortName) return null;
    const phaseLabel = stepModel.phase === 'plan'
      ? t.phasePlan
      : stepModel.phase === 'execute'
        ? t.phaseExec
        : stepModel.phase === 'subagent'
          ? (t.phaseSubagent || 'Subagent')
          : t.phaseDirect;
    const effortLabel = stepModel.effort === 'auto' ? t.effortAuto : (stepModel.effort || '');
    const thinkVal = Number.isFinite(stepModel.stepThinkingTokens) && stepModel.stepThinkingTokens > 0
      ? formatTokens(stepModel.stepThinkingTokens)
      : '';
    const thinkDur = Number.isFinite(stepModel.thinkingDurationSec) && stepModel.thinkingDurationSec > 0
      ? stepModel.thinkingDurationSec.toFixed(1) + 's'
      : '';
    const pillMain = stepModel.shortName;
    const pillEffort = effortLabel
      ? (thinkVal ? `${effortLabel} ${thinkVal}` : effortLabel)
      : (thinkVal ? `${t.thinkShort}${thinkVal}` : '');
    return {
      phase: stepModel.phase || 'direct',
      phaseLabel,
      shortName: stepModel.shortName,
      displayName: stepModel.displayName || stepModel.shortName,
      modelId: stepModel.modelId || '',
      isOrchestrator: !!stepModel.isOrchestrator,
      sessionUsesOrchestrator: !!stepModel.sessionUsesOrchestrator,
      liveRunning: !!stepModel.liveRunning,
      readyPending: !!stepModel.readyPending,
      effort: stepModel.effort || '',
      effortLabel,
      thinkVal,
      thinkDur,
      thinkingRatio: stepModel.thinkingRatio,
      replyVal: Number.isFinite(stepModel.stepReplyTokens) ? formatTokens(stepModel.stepReplyTokens) : '',
      pillMain,
      pillEffort,
      breakdown: Array.isArray(stepModel.modelBreakdown) ? stepModel.modelBreakdown : [],
      subagentMeta: stepModel.subagentMeta || null,
    };
  }
  function renderStepModelPopover(container, stepModel, t = dictionaries.en) {
    if (!container) return;
    const v = stepModelView(stepModel, t);
    if (!v) {
      container._modelPopKey = '';
      container.replaceChildren();
      return;
    }
    const sm = v.subagentMeta;
    const key = JSON.stringify([v.phase, v.modelId || '', v.displayName, v.effortLabel, v.thinkVal, v.thinkDur, v.thinkingRatio, v.replyVal, v.liveRunning, v.readyPending, v.breakdown.length, v.breakdown.map(b => `${b.phase}:${b.displayName}:${b.shortName}:${b.effort}:${b.requests}:${b.thinkingTokens}:${b.replyTokens}`).join(','), sm?.role || '', sm?.typeName || '', sm?.requestedModel || '', sm?.parentConversationId || '', t.stepModel]);
    if (container._modelPopKey === key) return;
    container._modelPopKey = key;

    const ratioPct = Number.isFinite(v.thinkingRatio) ? Math.max(0, Math.min(100, v.thinkingRatio)) : 0;
    const thinkSummary = v.thinkVal
      ? `${v.thinkVal}${Number.isFinite(v.thinkingRatio) ? ` (${v.thinkingRatio}%)` : ''}${v.thinkDur ? ` · ${v.thinkDur}` : ''}`
      : (v.readyPending ? t.readyNextTurn : v.liveRunning ? '…' : '—');
    const effortNote = v.effort === 'auto'
      ? html`<div class="dk-model-note">${t.effortAutoTip}</div>`
      : '';
    const subagentRows = sm?.isSubagent
      ? html`<div class="dk-model-sep"></div>${sm.role ? html`<div class="dk-model-kv"><span>${t.subagentRole || 'Role'}</span><span class="dk-model-val dk-model-trunc" title="${sm.role}">${sm.role}</span></div>` : ''}${sm.typeName ? html`<div class="dk-model-kv"><span>${t.subagentType || 'Type'}</span><span class="dk-model-val">${sm.typeName}</span></div>` : ''}${sm.requestedModel ? html`<div class="dk-model-kv"><span>${t.requestedModel || 'Requested'}</span><span class="dk-model-val">${sm.requestedModel} → ${v.shortName}${v.effortLabel ? ' · ' + v.effortLabel : ''}</span></div>` : ''}`
      : '';
    const breakdownRows = v.breakdown.length > 0
      ? html`<div class="dk-model-sep"></div><div class="dk-model-sec">${t.routingSummary}</div>${v.breakdown.map(b => {
            const eLbl = b.effort === 'auto' ? t.effortAuto : (b.effort || '');
            const tag = `${b.shortName}${eLbl && b.effort !== 'auto' ? ' · ' + eLbl : ''}`;
            return html`<div class="dk-model-brow"><span class="dk-model-btag" data-phase="${b.phase}">${tag}</span><span class="dk-model-bmeta">${b.requests}${t.stepsUnit} · ${t.thinkShort}${formatTokens(b.thinkingTokens)}</span></div>`;
          })}`
      : '';
    const parentAction = sm?.isSubagent && sm.parentConversationId
      ? html`<div class="dk-model-sep"></div><button type="button" class="dk-model-nav-btn" data-nav-conv="${sm.parentConversationId}"><span>← ${t.backToParent || 'Back to parent'}</span></button>`
      : '';

    setSafeHtml(container, html`<div class="dk-panel-content"><div class="dk-model-head"><span class="dk-model-phase" data-phase="${v.phase}">${v.phaseLabel}</span><span class="dk-model-name">${v.displayName}</span></div>${v.modelId ? html`<div class="dk-model-slug">${v.modelId}</div>` : ''}<div class="dk-model-kv"><span>${t.effortLabel}</span><span class="dk-model-val" data-effort="${v.effort}">${v.effortLabel || '—'}</span></div><div class="dk-model-kv"><span>${t.stepThinking}</span><span class="dk-model-val">${thinkSummary}</span></div>${v.thinkVal && Number.isFinite(v.thinkingRatio) ? html`<div class="dk-model-bar"><span style="width:${ratioPct}%"></span></div>` : ''}${effortNote}${subagentRows}${breakdownRows}${parentAction}</div>`);
  }
  function renderSidebarStepModel(container, stepModel, t = dictionaries.en, footerModelText = '', subagentMeta = null, onNavigate = null) {
    if (!container) return;
    const activeModel = resolveActiveStepModel(stepModel, footerModelText, subagentMeta);
    const v = stepModelView(activeModel, t);
    if (!v) {
      if (!container.hidden) container.hidden = true;
      if (container._stepModelKey !== '__none__') {
        container._stepModelKey = '__none__';
        container.replaceChildren();
      }
      return;
    }
    if (container.hidden) container.hidden = false;
    const sm = v.subagentMeta;
    const key = JSON.stringify([v.phase, v.modelId || '', v.displayName, v.effortLabel, v.thinkVal, v.thinkDur, v.thinkingRatio, v.liveRunning, v.readyPending, v.breakdown.map(b => `${b.phase}:${b.displayName}:${b.shortName}:${b.effort}:${b.requests}:${b.thinkingTokens}:${b.replyTokens}`).join(','), sm?.role || '', sm?.typeName || '', sm?.requestedModel || '', sm?.parentConversationId || '', typeof onNavigate === 'function', t.stepModel]);
    if (container._stepModelKey === key) return;
    container._stepModelKey = key;

    const thinkMeta = v.thinkVal
      ? `${t.thinkShort} ${v.thinkVal}${Number.isFinite(v.thinkingRatio) ? ` (${v.thinkingRatio}%)` : ''}${v.thinkDur ? ` · ${v.thinkDur}` : ''}`
      : (v.readyPending ? t.readyNextTurn : '');
    const breakdownHtml = v.breakdown.length > 0
      ? html`<div class="model-routing-row">${v.breakdown.map(b => {
          const eLbl = b.effort === 'auto' ? t.effortAuto : (b.effort || '');
          const label = `${b.shortName}${eLbl && b.effort !== 'auto' ? '·' + eLbl : ''}`;
          return html`<span class="model-route-chip" data-phase="${b.phase}" title="${`${b.displayName}: ${b.requests} ${t.stepsUnit} · ${t.think} ${formatTokens(b.thinkingTokens)} · ${t.reply} ${formatTokens(b.replyTokens)}`}">${label} <b>${b.requests}${t.stepsUnit}</b></span>`;
        })}</div>`
      : '';
    let subMetaHtml = '';
    if (sm?.isSubagent) {
      const metaParts = [sm.role, sm.typeName && sm.typeName !== sm.role ? sm.typeName : '', sm.requestedModel ? `${sm.requestedModel}→${v.shortName}` : ''].filter(Boolean);
      const backBtn = sm.parentConversationId && typeof onNavigate === 'function'
        ? html`<button type="button" class="model-parent-link" data-nav-conv="${sm.parentConversationId}">← ${t.backToParent || 'Back to parent'}</button>`
        : '';
      if (metaParts.length > 0 || backBtn) {
        subMetaHtml = html`<div class="model-subagent-row"><span class="model-subagent-meta" title="${metaParts.join(' · ')}">${metaParts.join(' · ')}</span>${backBtn}</div>`;
      }
    }

    const tipParts = [
      `${t.stepModel}: ${v.displayName}${v.modelId ? ` (${v.modelId})` : ''}`,
      `${t.effortLabel}: ${v.effortLabel || '—'}${v.effort === 'auto' ? ' — ' + t.effortAutoTip : ''}`,
    ];
    if (sm?.isSubagent) {
      if (sm.role) tipParts.push(`${t.subagentRole || 'Role'}: ${sm.role}`);
      if (sm.typeName) tipParts.push(`${t.subagentType || 'Type'}: ${sm.typeName}`);
      if (sm.requestedModel) tipParts.push(`${t.requestedModel || 'Requested'}: ${sm.requestedModel}`);
    }
    if (thinkMeta) tipParts.push(`${t.stepThinking}: ${thinkMeta}`);
    setTooltip(container, tipParts.join('\n'));
    setSafeHtml(container, html`<div class="model-step-top"><div class="model-step-left"><span class="model-phase-pill" data-phase="${v.phase}">${v.phaseLabel}</span><span class="model-step-name">${v.shortName}</span>${v.effortLabel ? html`<span class="model-effort-pill" data-effort="${v.effort}">${v.effortLabel}</span>` : ''}</div>${thinkMeta ? html`<span class="model-step-think">${thinkMeta}</span>` : ''}</div>${subMetaHtml}${breakdownHtml}`);
    const navBtn = container.querySelector('[data-nav-conv]');
    if (navBtn && typeof onNavigate === 'function') {
      navBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onNavigate(navBtn.getAttribute('data-nav-conv'));
      });
    }
  }
  function fmtSubDur(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return '—';
    if (sec < 60) return (sec < 10 ? sec.toFixed(1) : Math.round(sec)) + 's';
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    if (m < 60) return s > 0 ? `${m}m${s}s` : `${m}m`;
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return rm > 0 ? `${h}h${rm}m` : `${h}h`;
  }
  function renderSubagentsSection(container, subagents, labels = dictionaries.en, options = {}) {
    if (!container) return;
    const items = Array.isArray(subagents?.items) ? subagents.items : [];
    const workflows = Array.isArray(subagents?.workflows) ? subagents.workflows : [];
    if (!subagents || (items.length === 0 && workflows.length === 0)) {
      if (!container.hidden) container.hidden = true;
      if (container._subagentsKey !== '__empty__') {
        container._subagentsKey = '__empty__';
        container.replaceChildren();
      }
      return;
    }
    if (container.hidden) container.hidden = false;

    const convPath = String(options.convPath || '');
    const onNavigate = typeof options.onNavigate === 'function' ? options.onNavigate : null;
    if (container._subagentsConvPath !== convPath) {
      container._subagentsConvPath = convPath;
      container._expandedSubagents = new Set();
      container._expandedWorkflows = new Set();
      container._subagentsKey = '';
    }
    const expandedAgents = container._expandedSubagents || (container._expandedSubagents = new Set());
    const expandedWfs = container._expandedWorkflows || (container._expandedWorkflows = new Set());

    const fingerprintNode = (n) => [
      n.conversationId,
      n.role,
      n.typeName || '',
      n.requestedModel || '',
      n.status,
      n.exists ? 1 : 0,
      n.readable === false ? 0 : 1,
      n.model?.shortName || '',
      n.model?.displayName || '',
      n.model?.modelId || '',
      n.model?.effort || '',
      n.contextTokens || 0,
      n.maxContextTokens || 0,
      n.cacheHitPct ?? '',
      n.requestCount || 0,
      n.totalReadTokens || 0,
      n.totalThinkTokens || 0,
      n.totalWriteTokens || 0,
      n.totalTokens || 0,
      // Omit volatile per-second duration/speed while running to prevent 1Hz innerHTML rebuilds swallowing clicks;
      // running values are patched in-place on cache hits below.
      (n.status === 'running' || n.status === 'queued') ? 0 : Math.round(n.durationSec || 0),
      (n.status === 'running' || n.status === 'queued') ? '' : (Number.isFinite(n.avgTps) ? n.avgTps.toFixed(1) : ''),
      n.requestError?.kind || '',
      expandedAgents.has(n.conversationId) ? 1 : 0,
      (n.children || []).map(fingerprintNode),
    ];
    const makeKey = () => JSON.stringify([
      subagents.totalCount || 0,
      subagents.runningCount || 0,
      subagents.truncated ? 1 : 0,
      labels.subagentsSection,
      items.map(fingerprintNode),
      workflows.map(w => [
        w.id,
        w.title,
        w.status,
        w.totalCount,
        w.runningCount,
        w.failedCount || 0,
        w.completedCount || 0,
        (w.modelsSummary || []).map(m => `${m.shortName}:${m.effort || ''}:${m.count}`).join(','),
        w.totalTokens || 0,
        expandedWfs.has(w.id) ? 1 : 0,
        (w.agents || []).map(fingerprintNode),
      ]),
    ]);

    const statusLabel = (st) => labels[`subagentStatus_${st}`] || dictionaries.en[`subagentStatus_${st}`] || st;
    const nextKey = makeKey();
    if (container._subagentsKey === nextKey) {
      // Patch volatile running duration/speed text in-place without rebuilding DOM nodes or swallowing clicks.
      const patchNodeLive = (n) => {
        if (!n) return;
        const hasMax = (n.maxContextTokens || 0) > 0;
        const ctxPct = hasMax && n.contextTokens > 0 ? Math.round((n.contextTokens / n.maxContextTokens) * 100) : null;
        if (ctxPct === null) {
          const statEl = container.querySelector(`[data-sub-live-stat="${n.conversationId}"]`);
          const nextStat = Number.isFinite(n.durationSec) && n.durationSec > 0 ? fmtSubDur(n.durationSec) : statusLabel(n.status);
          if (statEl && statEl.textContent !== nextStat) statEl.textContent = nextStat;
        }
        const metaEl = container.querySelector(`[data-sub-live-meta="${n.conversationId}"]`);
        if (metaEl) {
          const nextMeta = `${n.typeName} · ${statusLabel(n.status)}${Number.isFinite(n.durationSec) ? ' · ' + fmtSubDur(n.durationSec) : ''}`;
          if (metaEl.textContent !== nextMeta) metaEl.textContent = nextMeta;
        }
        const speedEl = container.querySelector(`[data-sub-live-speed="${n.conversationId}"]`);
        if (speedEl) {
          const speedStr = Number.isFinite(n.avgTps) && n.avgTps > 0 ? `${n.avgTps.toFixed(1)} tok/s` : '';
          const nextSpeed = [speedStr, `${n.requestCount || 0} ${labels.reqsUnit}`].filter(Boolean).join(' · ');
          if (speedEl.textContent !== nextSpeed) speedEl.textContent = nextSpeed;
        }
        for (const c of n.children || []) patchNodeLive(c);
      };
      for (const item of items) patchNodeLive(item);
      for (const wf of workflows) {
        for (const a of wf.agents || []) patchNodeLive(a);
      }
      return;
    }
    container._subagentsKey = nextKey;

    const prevScroll = container.querySelector('.sub-list')?.scrollTop || 0;

    const renderAgentItem = (agent, depth = 0) => {
      const id = agent.conversationId;
      const isOpen = expandedAgents.has(id);
      const modelShort = agent.model?.shortName || '';
      const effortText = agent.model?.effort === 'auto' ? labels.effortAuto : (agent.model?.effort || '');
      const modelChipText = modelShort
        ? `${modelShort}${effortText ? ' · ' + effortText : ''}`
        : (agent.requestedModel || '—');
      const modelPhase = agent.model?.isOrchestrator ? agent.model.phase : 'subagent';
      const hasMax = (agent.maxContextTokens || 0) > 0;
      const ctxPct = hasMax && agent.contextTokens > 0
        ? Math.round((agent.contextTokens / agent.maxContextTokens) * 100)
        : null;
      const rightStat = ctxPct !== null
        ? `${ctxPct}%`
        : (Number.isFinite(agent.durationSec) && agent.durationSec > 0 ? fmtSubDur(agent.durationSec) : statusLabel(agent.status));
      const rowTip = [
        `${agent.role} (${agent.typeName})`,
        `${labels.stepModel}: ${agent.model?.displayName || modelChipText}${agent.requestedModel ? ` (${labels.requestedModel}: ${agent.requestedModel})` : ''}`,
        `${statusLabel(agent.status)}${Number.isFinite(agent.durationSec) ? ' · ' + fmtSubDur(agent.durationSec) : ''}`,
      ].join('\n');

      const detailLines = [];
      if (!agent.exists) {
        detailLines.push(html`<div class="sub-detail-note">${labels.subagentMissingDb || 'Session log not available locally.'}</div>`);
      } else if (agent.readable === false) {
        detailLines.push(html`<div class="sub-detail-note">${statusLabel(agent.status)}</div>`);
      } else {
        const modelFull = agent.model?.displayName || modelChipText;
        const reqPrefix = agent.requestedModel ? `${agent.requestedModel} → ` : '';
        detailLines.push(
          html`<div class="sub-detail-kv"><span>${labels.stepModel}</span><span class="sub-detail-val" title="${agent.model?.modelId || modelFull}">${reqPrefix + modelFull}</span></div>`
        );
        if (agent.model?.modelId && agent.model.modelId !== modelFull) {
          detailLines.push(html`<div class="sub-detail-slug">${agent.model.modelId}</div>`);
        }
        detailLines.push(
          html`<div class="sub-detail-kv"><span>${labels.subagentType} · ${labels.subagentElapsed}</span><span class="sub-detail-val" data-sub-live-meta="${id}">${agent.typeName} · ${statusLabel(agent.status)}${Number.isFinite(agent.durationSec) ? ' · ' + fmtSubDur(agent.durationSec) : ''}</span></div>`
        );
        const ctxStr = agent.contextTokens > 0
          ? `${formatTokens(agent.contextTokens)}${hasMax ? ' / ' + formatTokens(agent.maxContextTokens) : ''}${ctxPct !== null ? ` (${ctxPct}%)` : ''}`
          : '—';
        const cacheStr = agent.cacheHitPct !== null ? `${labels.cache} ${agent.cacheHitPct}%` : '';
        detailLines.push(
          html`<div class="sub-detail-kv"><span>${labels.subagentCtx}</span><span class="sub-detail-val">${[ctxStr, cacheStr].filter(Boolean).join(' · ')}</span></div>`
        );
        const speedStr = Number.isFinite(agent.avgTps) && agent.avgTps > 0 ? `${agent.avgTps.toFixed(1)} tok/s` : '';
        const reqStr = `${agent.requestCount || 0} ${labels.reqsUnit}`;
        detailLines.push(
          html`<div class="sub-detail-kv"><span>${labels.avgSpeed} · ${labels.reqHistoryTab}</span><span class="sub-detail-val" data-sub-live-speed="${id}">${[speedStr, reqStr].filter(Boolean).join(' · ')}</span></div>`
        );
        if (agent.totalTokens > 0) {
          const tokSummary = `${labels.read} ${formatTokens(agent.totalReadTokens)} · ${labels.think} ${formatTokens(agent.totalThinkTokens)} · ${labels.write} ${formatTokens(agent.totalWriteTokens)}`;
          detailLines.push(
            html`<div class="sub-detail-kv"><span>${labels.subagentTokens}</span><span class="sub-detail-val">${tokSummary}</span></div>`
          );
        }
        if (agent.requestError && agent.requestError.kind && agent.requestError.kind !== 'none') {
          const errLabel = labels[`error_${agent.requestError.kind}`] || agent.requestError.kind;
          detailLines.push(html`<div class="sub-detail-err">${labels.requestFailure}: ${errLabel}</div>`);
        }
      }

      const nestedHtml = Array.isArray(agent.children) && agent.children.length > 0
        ? html`<div class="sub-nested"><div class="sub-nested-title">${labels.subagentNested} (${agent.children.length})</div>${agent.children.map(c => renderAgentItem(c, depth + 1))}</div>`
        : '';

      const navAction = onNavigate
        ? html`<div class="sub-detail-actions"><button type="button" class="sub-open-btn" data-nav-conv="${id}"><span>${labels.openSubagent || 'Open session'}</span><span aria-hidden="true">↗</span></button></div>`
        : '';

      return html`<div class="sub-item${depth > 0 ? ' sub-item-nested' : ''}"><button type="button" class="sub-row" data-sub-toggle="${id}" aria-expanded="${isOpen ? 'true' : 'false'}" title="${rowTip}"><span class="sub-dot" data-status="${agent.status}" aria-hidden="true"></span><span class="sub-role">${agent.role}</span><span class="sub-mtag" data-phase="${modelPhase}">${modelChipText}</span><span class="sub-stat"><span data-sub-live-stat="${id}">${rightStat}</span><span class="sub-chev" aria-hidden="true">▾</span></span></button><div class="sub-detail" data-sub-detail="${id}"${isOpen ? '' : rawHtml(' hidden')}>${detailLines}${nestedHtml}${navAction}</div></div>`;
    };

    const renderWorkflowGroup = (wf) => {
      const isOpen = expandedWfs.has(wf.id);
      const countText = (labels.subagentAgentsCount || '{n} agents').replace('{n}', String(wf.totalCount));
      const modelChips = (wf.modelsSummary || []).slice(0, 2).map(m => {
        const eff = m.effort === 'auto' ? labels.effortAuto : (m.effort || '');
        return `${m.shortName}${eff ? '·' + eff : ''}`;
      }).join(', ');
      const wfTip = [
        `${labels.subagentWorkflow}: ${wf.title}`,
        `${countText} · ${statusLabel(wf.status)}${Number.isFinite(wf.durationSec) ? ' · ' + fmtSubDur(wf.durationSec) : ''}`,
        modelChips ? `${labels.stepModel}: ${modelChips}` : '',
      ].filter(Boolean).join('\n');

      return html`<div class="sub-item sub-wf-group"><button type="button" class="sub-row sub-wf-row" data-wf-toggle="${wf.id}" aria-expanded="${isOpen ? 'true' : 'false'}" title="${wfTip}"><span class="sub-dot" data-status="${wf.status}" aria-hidden="true"></span><span class="sub-role">${wf.title}</span><span class="sub-mtag" data-phase="workflow">${modelChips || countText}</span><span class="sub-stat">${String(wf.totalCount)}<span class="sub-chev" aria-hidden="true">▾</span></span></button><div class="sub-wf-body" data-wf-body="${wf.id}"${isOpen ? '' : rawHtml(' hidden')}>${(wf.agents || []).map(a => renderAgentItem(a, 1))}</div></div>`;
    };

    const runningBadge = subagents.runningCount > 0
      ? html`<span class="sub-running-badge">${(labels.subagentsRunning || '{n} running').replace('{n}', String(subagents.runningCount))}</span>`
      : '';
    const countLabel = `${subagents.totalCount || 0}${subagents.truncated ? '+' : ''}`;
    const headCount = html`<span class="sub-count-badge">${countLabel}</span>`;
    const bodyItems = [
      ...items.map(item => renderAgentItem(item, 0)),
      ...workflows.map(wf => renderWorkflowGroup(wf)),
    ];

    setSafeHtml(container, html`<div class="sub-head"><div class="sub-head-left"><span class="quota-group-title">${labels.subagentsSection || 'Subagents'}</span>${headCount}</div>${runningBadge}</div><div class="sub-list">${bodyItems}</div>`);

    const listEl = container.querySelector('.sub-list');
    if (listEl && prevScroll > 0) listEl.scrollTop = prevScroll;

    for (const btn of container.querySelectorAll('[data-sub-toggle]')) {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-sub-toggle');
        const nextOpen = !expandedAgents.has(id);
        if (nextOpen) expandedAgents.add(id);
        else expandedAgents.delete(id);
        btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        const detail = container.querySelector(`[data-sub-detail="${id}"]`);
        if (detail) detail.hidden = !nextOpen;
        container._subagentsKey = makeKey();
      });
    }
    for (const btn of container.querySelectorAll('[data-wf-toggle]')) {
      btn.addEventListener('click', () => {
        const wfId = btn.getAttribute('data-wf-toggle');
        const nextOpen = !expandedWfs.has(wfId);
        if (nextOpen) expandedWfs.add(wfId);
        else expandedWfs.delete(wfId);
        btn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        const body = container.querySelector(`[data-wf-body="${wfId}"]`);
        if (body) body.hidden = !nextOpen;
        container._subagentsKey = makeKey();
      });
    }
    if (onNavigate) {
      for (const btn of container.querySelectorAll('[data-nav-conv]')) {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onNavigate(btn.getAttribute('data-nav-conv'));
        });
      }
    }
  }
  return {
    parseComposerOrchestrator,
    resolveActiveOrchestratorModel,
    resolveActiveStepModel,
    stepModelView,
    renderStepModelPopover,
    renderSidebarStepModel,
    renderSubagentsSection,
  };
}
