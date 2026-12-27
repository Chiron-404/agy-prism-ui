// Self-contained helpers for detecting & matching side-by-side subagent panes.

export function flattenSubagentsList(subagents) {
  const out = [];
  if (!subagents) return out;
  const walk = (nodes) => {
    for (const n of nodes || []) {
      if (!n || !n.conversationId) continue;
      out.push(n);
      if (Array.isArray(n.children) && n.children.length > 0) walk(n.children);
    }
  };
  walk(subagents.items);
  for (const wf of subagents.workflows || []) walk(wf?.agents);
  return out;
}

export function isSubagentComposerEl(footerLeft) {
  if (!footerLeft) return false;
  const composer = footerLeft.closest?.('.surface-composer, .surface-composer-card') || footerLeft.parentElement?.parentElement;
  if (composer) {
    // Restrict detection to placeholder attributes (never user-typed draft textContent).
    const inputs = composer.querySelectorAll?.('textarea, input, [contenteditable], [data-placeholder], [placeholder], [aria-label]') || [];
    for (const el of inputs) {
      const hint = [
        el.getAttribute?.('placeholder'),
        el.getAttribute?.('data-placeholder'),
        el.getAttribute?.('aria-label'),
      ].filter(Boolean).join(' ');
      if (/message\s+subagent/i.test(hint)) return true;
    }
  }
  const HS = globalThis.__agyPrismHostSelectors || {};
  const footerLeftSel = HS.composerFooterLeft || '.agy-composer-footer > div:first-child';
  let pane = footerLeft.parentElement;
  for (let depth = 0; depth < 12 && pane && pane !== document.body && pane !== document.documentElement; depth++) {
    if (pane.classList?.contains?.('agy-inset-shell')) break;
    if (pane.querySelector?.('[data-testid="sidebar-navigation-items"], [data-testid="conversation-row-sidebar"]')) break;
    const allFooters = pane.querySelectorAll?.(footerLeftSel);
    if (allFooters && allFooters.length > 1) break;
    for (const btn of pane.querySelectorAll?.('button, a') || []) {
      if (String(btn.textContent || '').trim() === 'Full View') return true;
    }
    pane = pane.parentElement;
  }
  return false;
}

export function resolveSubagentPaneInfo(footerLeft, subagents, parentConvId = '') {
  if (!footerLeft) return { convId: '', matchedAgent: null, footerBadgeText: '', headerTitle: '' };
  const HS = globalThis.__agyPrismHostSelectors || {};
  const footerLeftSel = HS.composerFooterLeft || '.agy-composer-footer > div:first-child';
  const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

  let footerBadgeText = '';
  for (const child of footerLeft.children || []) {
    if (child.id === 'agy-prism-host' || child.id === 'agy-prism-subagent-host') continue;
    const txt = String(child.textContent || '').trim();
    if (txt) footerBadgeText += (footerBadgeText ? ' ' : '') + txt;
  }
  footerBadgeText = footerBadgeText.replace(/^\+\s*/, '').trim();

  let pane = footerLeft.parentElement;
  let bestPane = footerLeft.parentElement;
  const hasFullViewBtn = (node) => {
    for (const btn of node?.querySelectorAll?.('button, a') || []) {
      if (String(btn.textContent || '').trim() === 'Full View') return true;
    }
    return false;
  };
  for (let depth = 0; depth < 14 && pane && pane !== document.body && pane !== document.documentElement; depth++) {
    if (pane.classList?.contains?.('agy-inset-shell')) break;
    if (pane.querySelector?.('[data-testid="sidebar-navigation-items"], [data-testid="conversation-row-sidebar"]')) break;
    const allFooters = pane.querySelectorAll?.(footerLeftSel);
    if (allFooters && allFooters.length > 1) break;
    bestPane = pane;
    if (hasFullViewBtn(pane)) break;
    pane = pane.parentElement;
  }

  const candidates = flattenSubagentsList(subagents);
  const byId = new Map(candidates.map(c => [c.conversationId.toLowerCase(), c]));

  let headerTitle = '';
  let activeTabText = '';
  let directUuid = '';

  if (bestPane) {
    const parentLower = String(parentConvId || '').toLowerCase();
    const extractNonParentUuid = (el) => {
      if (!el) return '';
      const raw = el.getAttribute?.('data-cascade-id') || el.getAttribute?.('data-conversation-id') || el.getAttribute?.('data-subagent-id') || el.getAttribute?.('href') || '';
      const m = uuidRe.exec(raw);
      return m && m[0].toLowerCase() !== parentLower ? m[0] : '';
    };
    const isInactiveOrHidden = (el) => Boolean(
      el?.getAttribute?.('aria-selected') === 'false' ||
      el?.getAttribute?.('data-state') === 'inactive' ||
      el?.getAttribute?.('hidden') !== null ||
      el?.getAttribute?.('aria-hidden') === 'true' ||
      el?.closest?.('[aria-selected="false"], [data-state="inactive"], [hidden], [aria-hidden="true"]')
    );

    // 1. Locate active subagent header row (sibling of "Full View" button) and active tab first
    let headerRowEl = null;
    for (const btn of bestPane.querySelectorAll?.('button, a') || []) {
      if (String(btn.textContent || '').trim() === 'Full View') {
        let row = btn.parentElement;
        for (let k = 0; k < 3 && row && row !== bestPane; k++) {
          const text = String(row.textContent || '').replace(/\bFull View\b/g, '').replace(/\s+/g, ' ').trim();
          if (text) {
            headerTitle = text;
            headerRowEl = row;
            break;
          }
          row = row.parentElement;
        }
        if (headerTitle) break;
      }
    }
    const activeTab = bestPane.querySelector?.('[role="tab"][aria-selected="true"], [data-state="active"]');
    if (activeTab) {
      activeTabText = String(activeTab.textContent || '').replace(/\s+/g, ' ').trim();
    }

    // 2. Prioritize UUIDs directly on the active tab or active header row
    for (const scope of [activeTab, headerRowEl]) {
      if (!scope) continue;
      const selfId = extractNonParentUuid(scope);
      if (selfId) {
        directUuid = selfId;
        break;
      }
      for (const el of scope.querySelectorAll?.('[data-cascade-id], [data-conversation-id], [data-subagent-id], a[href*="/c/"]') || []) {
        const hit = extractNonParentUuid(el);
        if (hit) {
          directUuid = hit;
          break;
        }
      }
      if (directUuid) break;
    }

    // 3. Accept a generic pane-level UUID only when unambiguous and outside inactive/hidden tabs or sidebar
    if (!directUuid) {
      const genericUuids = new Set();
      for (const el of bestPane.querySelectorAll?.('[data-cascade-id], [data-conversation-id], [data-subagent-id], a[href*="/c/"]') || []) {
        if (el.getAttribute?.('data-testid') === 'conversation-row-sidebar' || el.closest?.('[data-testid="sidebar-navigation-items"]')) continue;
        if (isInactiveOrHidden(el)) continue;
        const hit = extractNonParentUuid(el);
        if (hit) genericUuids.add(hit);
      }
      if (genericUuids.size === 1) {
        directUuid = [...genericUuids][0];
      }
    }
  }

  if (directUuid) {
    return {
      convId: directUuid,
      matchedAgent: byId.get(directUuid.toLowerCase()) || null,
      footerBadgeText,
      headerTitle,
    };
  }

  if (candidates.length === 0) {
    return { convId: '', matchedAgent: null, footerBadgeText, headerTitle };
  }

  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const hNorm = norm(headerTitle);
  const tNorm = norm(activeTabText);
  const bNorm = norm(footerBadgeText);

  let best = null;
  let bestScore = -1;
  for (const agent of candidates) {
    let score = 0;
    const rNorm = norm(agent.role);
    const tyNorm = norm(agent.typeName);
    if (rNorm && hNorm) {
      if (hNorm === rNorm) score += 300 + rNorm.length;
      else if (hNorm.includes(rNorm) || rNorm.includes(hNorm)) score += 200 + Math.min(rNorm.length, hNorm.length);
    }
    if (rNorm && tNorm) {
      if (tNorm === rNorm) score += 160 + rNorm.length;
      else if (tNorm.includes(rNorm) || rNorm.includes(tNorm)) score += 100 + Math.min(rNorm.length, tNorm.length);
    }
    if (tyNorm && bNorm && (bNorm === tyNorm || bNorm.includes(tyNorm))) {
      score += 25;
    }
    if (score > bestScore) {
      bestScore = score;
      best = agent;
    }
  }

  if (best && bestScore >= 25) {
    return { convId: best.conversationId, matchedAgent: best, footerBadgeText, headerTitle };
  }
  if (candidates.length === 1) {
    return { convId: candidates[0].conversationId, matchedAgent: candidates[0], footerBadgeText, headerTitle };
  }
  return { convId: '', matchedAgent: null, footerBadgeText, headerTitle };
}

export function synthesizeSubagentSnapshotFromNode(node, parentData, parentConvId = '') {
  if (!node) return null;
  const m = node.model || null;
  const stepModel = m
    ? {
        modelNum: m.modelNum || 0,
        modelId: m.modelId || '',
        displayName: m.displayName || m.shortName,
        shortName: m.shortName,
        isOrchestrator: Boolean(m.isOrchestrator),
        phase: m.isOrchestrator ? m.phase : 'subagent',
        effort: m.effort || null,
        workerModelNum: 0,
        sessionUsesOrchestrator: Boolean(m.isOrchestrator),
        liveRunning: node.status === 'running',
        stepThinkingTokens: null,
        stepReplyTokens: null,
        stepOutputTokens: null,
        thinkingRatio: null,
        thinkingDurationSec: null,
        stepDurationSec: null,
        modelBreakdown: [],
      }
    : null;
  return {
    prefs: parentData?.prefs || { language: 'en' },
    contextTokens: node.contextTokens || 0,
    maxContextTokens: node.maxContextTokens || 0,
    compactionThresholdTokens: 0,
    cachedIn: node.cachedIn || 0,
    uncachedIn: Math.max(0, (node.contextTokens || 0) - (node.cachedIn || 0)),
    turn0Tokens: 0,
    totalOutputTokens: node.totalWriteTokens || 0,
    totalThinkingTokens: node.totalThinkTokens || 0,
    lastStepEpochMs: node.endedAtMs || node.startedAtMs || 0,
    turnSpeed: Number.isFinite(node.avgTps) && node.avgTps > 0
      ? { hasActiveStep: node.status === 'running', generation: { tps: node.avgTps } }
      : (node.status === 'running' ? { hasActiveStep: true, generation: null } : null),
    generation: Number.isFinite(node.avgTps) && node.avgTps > 0 ? { tps: node.avgTps } : null,
    turnMetrics: null,
    history: null,
    stepModel,
    latestModelName: m?.displayName || '',
    latestModelId: m?.modelId || '',
    requestError: node.requestError || { kind: 'none' },
    quotaGroups: [],
    cloudPaygo: true,
    subagentMeta: {
      isSubagent: true,
      sourceKind: 'subagent',
      typeName: node.typeName || 'subagent',
      role: node.role || '',
      requestedModel: node.requestedModel || '',
      parentConversationId: parentConvId || '',
    },
  };
}

// Self-contained function executed inside the Antigravity renderer page.
