// Deck injector: mounts a compact metrics strip into the Antigravity composer
// footer (next to the model selector) via the local DevTools (CDP) endpoint.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { createPresentation, getPresentationScript } from './ui.mjs';
import { getHeatmapRendererScript } from './heatmap_ui.mjs';
import { getOpticalThemeScript } from './optical_theme.mjs';
import { getOverviewRendererScript } from './overview_ui.mjs';
import { getExtensionBusScript } from './extensions.mjs';
import { getHostSelectorsScript } from './host_selectors.mjs';
import { getRuntimeScope, normalizeScope, resolveCdpPortFile } from './wsl_env.mjs';
import { debugCatch } from './debug.mjs';

const { escapeHtml, html, rawHtml, safeSvg, setSafeHtml, formatTokens, appearance, formatReset, cacheView } = createPresentation();

const INTERVAL_MS = 1000;
const SCOPE_LEASE_MS = 15000;
const OTHER_SCOPE_BACKOFF_MS = 5000;
const INSTANCE_TS = Date.now();
const PORT_FILE =
  process.platform === 'darwin'
    ? join(homedir(), 'Library', 'Application Support', 'Antigravity', 'DevToolsActivePort')
    : process.platform === 'win32'
      ? join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Antigravity', 'DevToolsActivePort')
      : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Antigravity', 'DevToolsActivePort');

// Self-contained helpers for detecting & matching side-by-side subagent panes.
function flattenSubagentsList(subagents) {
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

function isSubagentComposerEl(footerLeft) {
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

function resolveSubagentPaneInfo(footerLeft, subagents, parentConvId = '') {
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

function synthesizeSubagentSnapshotFromNode(node, parentData, parentConvId = '') {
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
function pageMount(d, mountOpts = {}) {
  if (window.__deckOwnerTs && d.instanceTs && d.instanceTs < window.__deckOwnerTs) {
    return 'superseded';
  }
  if (d.instanceTs) {
    window.__deckOwnerTs = d.instanceTs;
  }
  const HS = globalThis.__agyPrismHostSelectors || {};
  const footerLeftSel = HS.composerFooterLeft || '.agy-composer-footer > div:first-child';
  const cancelBtnSel = HS.cancelButton || '[data-testid="input-cancel-button"]';
  const permTriggerSel = HS.permissionsTrigger || '[data-testid="permissions-selector-trigger"]';
  const hostId = mountOpts.hostId || 'agy-prism-host';
  const cleanupKey = mountOpts.cleanupKey || '__agyPrismCleanup';
  const isSubagentHost = hostId === 'agy-prism-subagent-host';
  const footerLeft = mountOpts.footerLeft || document.querySelector(footerLeftSel);
  if (!footerLeft) {
    window[cleanupKey]?.();
    return 'no-footer';
  }
  const presentation = globalThis.__agyPrismPresentation;
  const setData = (el, k, v) => { if (el?.dataset && el.dataset[k] !== v) el.dataset[k] = v; };
  const setAttr = (el, k, v) => { if (el && el.getAttribute(k) !== v) el.setAttribute(k, v); };
  const delAttr = (el, k) => { if (el && el.hasAttribute(k)) el.removeAttribute(k); };
  const setStyle = (el, p, v) => { if (el && el.style[p] !== v) el.style[p] = v; };
  const toggleCls = (el, c, on) => { if (el && el.classList.contains(c) !== Boolean(on)) el.classList.toggle(c, Boolean(on)); };

  const release = (node) => {
    if (!node) return;
    if (Array.isArray(node._elevatedAncestors)) {
      for (const el of node._elevatedAncestors) {
        el?.removeAttribute?.('data-agy-dk-elevated');
        el?.removeAttribute?.('data-agy-dk-elevated-pos');
      }
      node._elevatedAncestors = [];
    }
    document.removeEventListener('click', node._onOutsideClick);
    if (node._onOutsidePointerDown) document.removeEventListener('pointerdown', node._onOutsidePointerDown);
    document.removeEventListener('keydown', node._onEscape);
    if (node._onResize) window.removeEventListener('resize', node._onResize);
    node._modelObserver?.disconnect();
    node._resizeObserver?.disconnect();
    node._tipDispose?.();
    node._tipDispose = null;
    if (node._layoutRaf) cancelAnimationFrame(node._layoutRaf);
    node._layoutRaf = 0;
    node._layoutForce = false;
    node._layoutSig = '';
    node._layoutFooter = null;
    node._turboTarget?.removeAttribute('data-deck-turbo-collapsed');
    const classes = ['dk-fl-squeezed', 'dk-model-squeezed', 'dk-model-squeezed-hard', 'dk-squeeze-box', 'dk-squeeze-item'];
    for (const footer of new Set([node._observedFooterLeft, footerLeft])) {
      if (!footer) continue;
      for (const element of [footer, ...footer.querySelectorAll(classes.map(c => '.' + c).join(','))]) element.classList.remove(...classes);
    }
  };
  // A late legacy injector may recreate its light-DOM strip after migration.
  // Remove it on every pass, not only when initializing the shadow host.
  if (!isSubagentHost) {
    const legacy = document.getElementById('deck-metrics-strip');
    if (legacy) { release(legacy); legacy.remove(); }
  }
  let host = document.getElementById(hostId);
  let root = host?.shadowRoot?.getElementById('deck-metrics-strip');
  if (!root) {
    window[cleanupKey]?.();
    host?.remove();
    host = document.createElement('div');
    host.id = hostId;
    host.style.display = 'contents';
    const shadow = host.attachShadow({ mode: 'open' });
    root = document.createElement('div');
    root.id = 'deck-metrics-strip';
    shadow.appendChild(root);
  }

  // Upgrade or initialize DOM structure in-place
  if (root.getAttribute('data-deck-ver') !== DECK_DOM_VERSION) {
    release(root);
    root._pinnedGroup = null;
    root.removeAttribute('data-pinned');
    root.setAttribute('data-deck-ver', DECK_DOM_VERSION);
    root._speedActivity = null;
    root._motionPrev = null;
    root._layoutSig = '';
    root._layoutFooter = null;
    root._layoutForce = false;
    root.style.cssText = [
      'display: inline-flex',
      'align-items: center',
      'flex-shrink: 0',
      'gap: 0px',
      'margin-left: 4px',
      'margin-right: 4px',
      'font-size: 12.5px',
      // Match Antigravity's native Google Sans typography.
      'font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
      'font-weight: 400',
      'font-variation-settings: normal',
      'font-variant-ligatures: normal',
      'line-height: normal',
      'color: var(--secondary-foreground, var(--foreground, #3f3f46))',
      'user-select: none',
      'position: relative',
      '-webkit-font-smoothing: antialiased',
    ].join(';');

    setSafeHtml(root, rawHtml(`
      <style>
        #deck-metrics-strip, #deck-metrics-strip * { box-sizing: border-box; }
        #deck-metrics-strip .dk-grp {
          display: inline-flex;
          align-items: center;
          /* Popovers are placed by JS relative to their group: context and
             quota start at the strip's left edge but always reach their own
             lens's right edge; the error panel right-aligns to its lens. */
          position: relative;
        }
        #deck-metrics-strip .dk-pill {
          font: inherit;
          color: inherit;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 3px 5px;
          border-radius: 6px;
          cursor: default;
          position: relative;
          background: transparent;
          border: none;
          white-space: nowrap;
          transition: background 0.12s ease, color 0.12s ease;
        }
        #deck-metrics-strip .dk-grp:hover .dk-pill,
        #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-pill {
          background: var(--secondary, rgba(128, 128, 128, 0.12));
          color: var(--foreground, #0a0a0c);
        }
        #deck-metrics-strip .dk-grp:hover .dk-val,
        #deck-metrics-strip .dk-grp:hover .dk-svg,
        #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-val,
        #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-svg {
          color: var(--foreground, #0a0a0c);
        }
        #deck-metrics-strip .dk-pill-quota {
          gap: 10px;
        }
        #deck-metrics-strip .dk-q-pair[hidden] { display: none; }
        #deck-metrics-strip .dk-grp[hidden] { display: none; }
        #deck-metrics-strip [data-el="grpError"] .dk-pill,
        #deck-metrics-strip [data-el="grpError"] .dk-val,
        #deck-metrics-strip [data-el="grpError"] .dk-svg { color: #e06c75; }
        #deck-metrics-strip .dk-error-pop { width: min(340px, var(--dk-pop-max-width, calc(100vw - 16px))); user-select: text; -webkit-user-select: text; cursor: text; }
        #deck-metrics-strip .dk-error-pop * { user-select: text; -webkit-user-select: text; }
        #deck-metrics-strip .dk-error-heading { font-size: 13px; font-weight: 600; line-height: 1.35; margin-bottom: 5px; color: var(--foreground, #ddd); }
        #deck-metrics-strip .dk-error-detail { font-size: 12px; line-height: 1.45; color: var(--muted-foreground, #8e8e93); }
        #deck-metrics-strip .dk-error-diagnostic { margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-size: 11px; line-height: 1.45; color: var(--muted-foreground, #8e8e93); white-space: pre-wrap; word-break: break-word; max-height: 180px; overflow-y: auto; }
        #deck-metrics-strip .dk-error-diagnostic:empty { display: none; }
        #deck-metrics-strip.dk-hide-error-label [data-el="grpError"] .dk-val,
        #deck-metrics-strip.dk-hide-ctx [data-el="grpCtx"] { display: none; }
        #deck-metrics-strip[data-context-tone="warning"] [data-k="pillCtx"],
        #deck-metrics-strip[data-context-tone="warning"] [data-k="usedPctText"] { color: light-dark(#d97706, #d4940a) !important; }
        #deck-metrics-strip[data-context-tone="error"] [data-k="pillCtx"],
        #deck-metrics-strip[data-context-tone="error"] [data-k="usedPctText"] { color: light-dark(#dc2626, #e06c75) !important; }
        #deck-metrics-strip .dk-speed { padding-left: 2px; font-variant-numeric: tabular-nums; }
        #deck-metrics-strip .dk-speed-dot { display: none; }
        #deck-metrics-strip .dk-speed[data-motion] { display: inline-flex; align-items: center; gap: 4px; transition: color .35s ease; }
        #deck-metrics-strip .dk-speed[data-motion] .dk-speed-dot { display: inline-block; width: 5px; height: 5px; flex-shrink: 0; border-radius: 50%; background: currentColor; }
        #deck-metrics-strip .dk-speed[data-tier="green"] { color: light-dark(#16a34a, #4ea84e); }
        #deck-metrics-strip .dk-speed[data-tier="yellow"] { color: light-dark(#d97706, #d4940a); }
        #deck-metrics-strip .dk-speed[data-tier="red"] { color: light-dark(#dc2626, #e06c75); }
        #deck-metrics-strip .dk-speed[data-motion="idle"] { color: var(--muted-foreground, #8e8e93); }
        #deck-metrics-strip .dk-pill:hover .dk-speed[data-motion="idle"],
        #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-speed[data-motion="idle"] { color: var(--foreground, #ebebeb); }
        #deck-metrics-strip .dk-speed[data-motion="active"] .dk-speed-dot { animation: dk-speed-breathe 1.2s ease-in-out infinite; }
        #deck-metrics-strip .dk-speed[data-motion="recent"] .dk-speed-dot { opacity: .9; }
        #deck-metrics-strip .dk-speed[data-motion="idle"] .dk-speed-dot { opacity: .48; }
        /* Same motion language as the settings previews: colors ease over .18s. */
        #deck-metrics-strip [data-k="pillCtx"], #deck-metrics-strip [data-el="ctxIconSvg"],
        #deck-metrics-strip .dk-cache-pct, #deck-metrics-strip .dk-cache-k { transition: color .18s ease, opacity .18s ease; }
        @keyframes dk-speed-breathe { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .35; transform: scale(.78); } }
        @media (prefers-reduced-motion: reduce) {
          #deck-metrics-strip .dk-speed[data-motion="active"] .dk-speed-dot { animation: none; }
          #deck-metrics-strip .dk-speed[data-motion] { transition: none; }
          #deck-metrics-strip [data-k="pillCtx"], #deck-metrics-strip [data-el="ctxIconSvg"],
          #deck-metrics-strip .dk-cache-pct, #deck-metrics-strip .dk-cache-k, #deck-metrics-strip .dk-q-group, #deck-metrics-strip .dk-q-active { transition: none; }
        }
        #deck-metrics-strip .dk-speed[hidden],
        #deck-metrics-strip.dk-hide-speed .dk-speed,
        #deck-metrics-strip.dk-hide-model [data-el="grpModel"] { display: none; }
        #deck-metrics-strip .dk-pill-model { gap: 5px; }
        #deck-metrics-strip .dk-model-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--muted-foreground, #8e8e93); }
        #deck-metrics-strip [data-el="grpModel"][data-phase="plan"] .dk-model-dot { background: #6366f1; }
        #deck-metrics-strip [data-el="grpModel"][data-phase="execute"] .dk-model-dot { background: #10b981; }
        #deck-metrics-strip [data-el="grpModel"][data-phase="subagent"] .dk-model-dot { background: color-mix(in srgb, var(--foreground, currentColor) 55%, transparent); }
        #deck-metrics-strip [data-el="grpModel"][data-live="true"] .dk-model-dot { animation: dk-speed-breathe 1.2s ease-in-out infinite; }
        #deck-metrics-strip [data-el="grpModel"][data-phase="plan"] [data-k="pillModel"] { color: light-dark(#4f46e5, #818cf8); }
        #deck-metrics-strip [data-el="grpModel"][data-phase="execute"] [data-k="pillModel"] { color: light-dark(#059669, #34d399); }
        #deck-metrics-strip [data-el="grpModel"][data-phase="subagent"] [data-k="pillModel"] { color: var(--foreground, #18181b); }
        #deck-metrics-strip .dk-model-effort { font-size: 11px; font-weight: 500; padding: 0 5px; line-height: 17px; border-radius: 4px; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
        #deck-metrics-strip .dk-model-effort:empty { display: none; }
        #deck-metrics-strip .dk-model-effort[data-effort="XHigh"] { background: rgba(168, 85, 247, 0.16); color: light-dark(#7e22ce, #c084fc); }
        #deck-metrics-strip .dk-model-effort[data-effort="High"] { background: rgba(56, 139, 253, 0.16); color: light-dark(#2563eb, #60a5fa); }
        #deck-metrics-strip .dk-model-effort[data-effort="Medium"] { background: rgba(20, 184, 166, 0.16); color: light-dark(#0f766e, #2dd4bf); }
        #deck-metrics-strip .dk-model-effort[data-effort="Low"] { background: rgba(113, 113, 122, 0.16); color: light-dark(#52525b, #a1a1aa); }
        #deck-metrics-strip .dk-model-effort[data-effort="auto"] { background: rgba(212, 148, 10, 0.16); color: light-dark(#b45309, #f59e0b); }
        #deck-metrics-strip .dk-model-pop { width: 256px; font-variant-numeric: tabular-nums; }
        #deck-metrics-strip .dk-model-head { display: flex; align-items: center; gap: 6px; margin-bottom: 3px; }
        #deck-metrics-strip .dk-model-phase { flex-shrink: 0; font-size: 11px; font-weight: 600; padding: 1px 6px; border-radius: 99px; background: color-mix(in srgb, var(--foreground, currentColor) 10%, transparent); color: var(--muted-foreground, #8e8e93); }
        #deck-metrics-strip .dk-model-phase[data-phase="plan"] { background: rgba(99, 102, 241, 0.18); color: light-dark(#4f46e5, #818cf8); }
        #deck-metrics-strip .dk-model-phase[data-phase="execute"] { background: rgba(16, 185, 129, 0.18); color: light-dark(#059669, #34d399); }
        #deck-metrics-strip .dk-model-phase[data-phase="subagent"] { background: color-mix(in srgb, var(--foreground, currentColor) 9%, transparent); color: color-mix(in srgb, var(--foreground, currentColor) 84%, transparent); }
        #deck-metrics-strip .dk-model-trunc { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #deck-metrics-strip .dk-model-nav-btn { display: flex; align-items: center; justify-content: center; width: 100%; border: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.28)) 85%, transparent); border-radius: 7px; padding: 4px 8px; background: transparent; color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; transition: background-color 120ms ease; }
        #deck-metrics-strip .dk-model-nav-btn:hover { background: var(--secondary, rgba(128, 128, 128, 0.12)); }
        #deck-metrics-strip .dk-model-name { font-size: 13px; font-weight: 600; color: var(--foreground, #ebebeb); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #deck-metrics-strip .dk-model-slug { font-size: 11px; color: var(--muted-foreground, #8e8e93); margin-bottom: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #deck-metrics-strip .dk-model-kv { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12.5px; color: var(--muted-foreground, #8e8e93); margin-bottom: 4px; }
        #deck-metrics-strip .dk-model-val { font-weight: 500; color: var(--foreground, #ebebeb); white-space: nowrap; }
        #deck-metrics-strip .dk-model-val[data-effort="auto"] { color: light-dark(#b45309, #f59e0b); }
        #deck-metrics-strip .dk-model-val[data-effort="XHigh"] { color: light-dark(#7e22ce, #c084fc); }
        #deck-metrics-strip .dk-model-bar { height: 4px; border-radius: 99px; overflow: hidden; background: rgba(232, 106, 36, 0.25); margin: 4px 0 6px; }
        #deck-metrics-strip .dk-model-bar > span { display: block; height: 100%; background: #00b386; border-radius: inherit; }
        #deck-metrics-strip .dk-model-note { font-size: 11.5px; line-height: 1.35; color: var(--muted-foreground, #8e8e93); margin-top: 4px; }
        #deck-metrics-strip .dk-model-sep { height: 1px; background: var(--border, rgba(142,142,147,.24)); margin: 8px 0 6px; }
        #deck-metrics-strip .dk-model-sec { font-size: 11.5px; font-weight: 500; color: var(--muted-foreground, #8e8e93); margin-bottom: 4px; }
        #deck-metrics-strip .dk-model-brow { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; margin-bottom: 3px; }
        #deck-metrics-strip .dk-model-brow:last-child { margin-bottom: 0; }
        #deck-metrics-strip .dk-model-btag { padding: 1px 5px; border-radius: 4px; font-size: 11px; font-weight: 500; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--foreground, #ebebeb); }
        #deck-metrics-strip .dk-model-btag[data-phase="plan"] { background: rgba(99, 102, 241, 0.16); color: light-dark(#4f46e5, #818cf8); }
        #deck-metrics-strip .dk-model-btag[data-phase="execute"] { background: rgba(16, 185, 129, 0.16); color: light-dark(#059669, #34d399); }
        #deck-metrics-strip .dk-model-bmeta { font-size: 11.5px; color: var(--muted-foreground, #8e8e93); white-space: nowrap; }
        #deck-metrics-strip .dk-generation { margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--border, rgba(142,142,147,.24)); font-variant-numeric: tabular-nums; }
        #deck-metrics-strip .generation-grid { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: var(--agy-row-gap, 4px) 10px; }
        #deck-metrics-strip .generation-row { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; max-width: 100%; overflow: hidden; font-size: 13px; font-weight: 400; color: var(--muted-foreground, #8e8e93); }
        #deck-metrics-strip [data-generation-row="speed"] { margin-left: auto; }
        #deck-metrics-strip .generation-row > :first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
        #deck-metrics-strip .generation-row > :last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: var(--foreground, #18181b); color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent); }
        #deck-metrics-strip .dk-ctx-pop .dk-history-block [data-history-row="session"] > [data-i18n="sessionTotal"] { display: none; }
        #deck-metrics-strip [data-generation-row="timing"] > :last-child { font-weight: 400; color: var(--muted-foreground, #8e8e93); }
        #deck-metrics-strip .generation-heading { margin-bottom: 8px; font-size: 13.5px; font-weight: 500; color: var(--foreground, #18181b); color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent); }
        #deck-metrics-strip .generation-row[hidden], #deck-metrics-strip [data-generation-group][hidden] { display: none; }
        #deck-metrics-strip.dk-hide-wk [data-el="pairWk"],
        #deck-metrics-strip.dk-hide-5h [data-el="pair5h"] {
          display: none;
        }
        #deck-metrics-strip.dk-hide-wk .dk-pill-quota,
        #deck-metrics-strip.dk-hide-5h .dk-pill-quota {
          gap: 0;
        }
        #deck-metrics-strip.dk-hide-qval [data-el="grpQuota"] .dk-val {
          display: none;
        }
        #deck-metrics-strip.dk-hide-qval [data-el="grpQuota"] .dk-q-pair {
          gap: 0;
        }
        #deck-metrics-strip.dk-hide-cval [data-el="grpCtx"] .dk-val {
          display: none;
        }
        #deck-metrics-strip.dk-hide-cval [data-el="grpCtx"] .dk-pill {
          gap: 0;
        }
        #deck-metrics-strip.dk-hide-ctx-metric [data-el="ctxIconSvg"],
        #deck-metrics-strip.dk-hide-ctx-metric [data-k="pillCtx"] {
          display: none;
        }
        #deck-metrics-strip.dk-hide-ctx-metric [data-el="grpCtx"] .dk-pill {
          gap: 0;
        }
        #deck-metrics-strip.dk-hide-ctx-metric [data-el="grpCtx"] .dk-speed {
          padding-left: 0;
        }
        #deck-metrics-strip.dk-hide-quota [data-el="grpQuota"] {
          display: none;
        }
        #deck-metrics-strip.dk-hide-all {
          display: none !important;
        }
        #deck-metrics-strip .dk-q-pair {
          display: inline-flex;
          align-items: center;
          gap: 5px;
        }
        #deck-metrics-strip .dk-svg {
          width: 13px;
          height: 13px;
          color: var(--muted-foreground, rgba(142, 142, 147, 0.85));
          flex-shrink: 0;
          transition: color 0.12s ease;
        }
        #deck-metrics-strip .dk-val {
          font-weight: 500;
          color: var(--muted-foreground, #71717a);
          font-variant-numeric: tabular-nums;
          transition: color 0.12s ease;
        }
        #deck-metrics-strip .dk-pop {
          display: none;
          position: absolute;
          bottom: calc(100% + 8px);
          left: 0;
          background: var(--glass, var(--card, rgba(20, 20, 22, 0.96)));
          -webkit-backdrop-filter: blur(20px) saturate(1.25);
          backdrop-filter: blur(20px) saturate(1.25);
          border: 1px solid var(--glass-border, var(--border, rgba(128, 128, 128, 0.18)));
          border-radius: 14px;
          padding: var(--agy-pad-y, 10px) var(--agy-pad-x, 12px);
          max-width: var(--dk-pop-max-width, calc(100vw - 16px));
          overflow-wrap: anywhere;
          box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.85)), 0 0 24px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.20)), var(--agy-opt-menu-elev, 0 4px 14px -2px rgba(15, 23, 42, 0.08), 0 18px 38px -10px rgba(15, 35, 75, 0.16));
          z-index: 999999;
          color: var(--muted-foreground, #8e8e93);
          font-size: 13.5px;
          line-height: 1.35;
          pointer-events: none;
        }
        #deck-metrics-strip .dk-pop::before {
          content: '';
          position: absolute;
          inset: 0;
          padding: 1px;
          border-radius: inherit;
          pointer-events: none;
          -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          -webkit-mask-composite: xor;
          mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
          mask-composite: exclude;
          opacity: 0.26;
          transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1);
          background: radial-gradient(240px circle at var(--dk-px, 50%) var(--dk-py, 0%), rgba(56, 189, 248, 0.45), rgba(66, 133, 244, 0.34) 38%, rgba(155, 114, 203, 0.22) 68%, transparent 88%);
        }
        #deck-metrics-strip .dk-pop:hover::before { opacity: 0.40; }
        #deck-metrics-strip .dk-grp:hover .dk-pop {
          display: block;
        }
        #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-pop { display: block; pointer-events: auto; }
        #deck-metrics-strip[data-pinned] .dk-grp:not([data-pinned="true"]):hover .dk-pop { display: none; }
        #deck-metrics-strip .dk-grp[data-dismissed="true"] .dk-pop { display: none; }
        /* Context Popover (matches plugin UI) */
        #deck-metrics-strip .dk-ctx-pop {
          width: min(var(--dk-ctx-pop-width, 264px), var(--dk-pop-max-width, calc(100vw - 16px)));
        }
        #deck-metrics-strip[data-lang-width="wide"] .dk-ctx-pop {
          --dk-ctx-pop-width: 278px;
        }
        #deck-metrics-strip .dk-cache-bar {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          font-size: 13.5px;
          line-height: 1.35;
          padding-bottom: 5px;
          margin-bottom: 7.5px;
          border-bottom: 1px solid var(--border, rgba(142, 142, 147, 0.24));
        }
        #deck-metrics-strip .dk-cache-left {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-weight: 500;
          color: var(--foreground, #18181b);
          color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent);
          white-space: nowrap;
        }
        #deck-metrics-strip .dk-cache-left > .dk-dot {
          width: 10px;
          height: 10px;
          flex-shrink: 0;
        }
        #deck-metrics-strip .dk-cache-pct {
          margin-left: 0;
          font-variant-numeric: tabular-nums;
          font-size: 13.5px;
          white-space: nowrap;
        }
        #deck-metrics-strip .dk-cache-right {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          margin-left: auto;
          flex-shrink: 0;
        }
        #deck-metrics-strip .dk-cache-k {
          text-align: right;
          color: var(--muted-foreground, #8e8e93);
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
          font-size: 13.5px;
          font-weight: 400;
        }
        #deck-metrics-strip .dk-cache-k:empty {
          display: none;
        }
        #deck-metrics-strip .dk-expand-btn {
          width: 22px;
          height: 22px;
          padding: 0;
          border: none;
          border-radius: 6px;
          background: transparent;
          color: var(--muted-foreground, #8e8e93);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: background-color 0.12s ease, color 0.12s ease;
        }
        #deck-metrics-strip .dk-expand-btn:hover,
        #deck-metrics-strip .dk-expand-btn:focus-visible {
          background: rgba(142, 142, 147, 0.14);
          color: var(--foreground, #18181b);
          outline: none;
        }
        #deck-metrics-strip .dk-expand-btn:focus-visible {
          box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--primary, #2563eb) 60%, transparent);
        }
        #deck-metrics-strip .dk-summary-row {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 6px;
          margin-bottom: 6.5px;
        }
        #deck-metrics-strip .dk-used-pct {
          font-size: 13.5px;
          font-weight: 400;
          color: var(--muted-foreground, #8e8e93);
        }
        #deck-metrics-strip .dk-used-pct > [data-k="usedPctText"] {
          font-weight: 500;
          color: var(--foreground, #18181b);
          color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent);
        }
        #deck-metrics-strip .dk-used-frac {
          font-size: 13.5px;
          font-weight: 400;
          color: var(--muted-foreground, #8e8e93);
          font-variant-numeric: tabular-nums;
        }
        #deck-metrics-strip .dk-track {
          position: relative;
          width: 100%;
          height: 4px;
          background: rgba(142, 142, 147, 0.24);
          border-radius: 999px;
          overflow: visible;
          margin-bottom: 8.5px;
        }
        #deck-metrics-strip .dk-track-fill {
          width: 100%;
          height: 100%;
          border-radius: inherit;
          display: flex;
          gap: 1.5px;
          overflow: hidden;
        }
        #deck-metrics-strip .dk-compact-mark {
          position: absolute;
          top: -3px;
          bottom: -3px;
          width: 2px;
          border-radius: 1px;
          background: #e0525c;
          box-shadow: 0 0 0 0.5px color-mix(in srgb, var(--card, #141721) 45%, transparent);
          transform: translateX(-50%);
          pointer-events: none;
          z-index: 2;
        }
        #deck-metrics-strip .dk-seg {
          height: 100%;
          border-radius: 999px;
          transition: width 0.25s ease;
        }
        #deck-metrics-strip .dk-list,
        #deck-metrics-strip .turn-bar-list {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          align-items: start;
          gap: 4px;
        }
        #deck-metrics-strip .turn-bar-list {
          grid-template-columns: minmax(calc((100% - 12px) / 4), max-content) minmax(0, 1fr) calc((100% - 12px) / 4) calc((100% - 12px) / 4);
        }
        #deck-metrics-strip .dk-item-row,
        #deck-metrics-strip .turn-bar-item {
          display: grid;
          grid-template-columns: auto minmax(0, 1fr);
          align-items: center;
          column-gap: 5px;
          row-gap: 2px;
          min-width: 0;
        }
        #deck-metrics-strip .dk-item-body {
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        #deck-metrics-strip .dk-item-label,
        #deck-metrics-strip .turn-bar-label,
        #deck-metrics-strip .turn-bar-short {
          color: var(--muted-foreground, #8e8e93);
          font-size: 13.5px;
          line-height: 1.25;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        #deck-metrics-strip .turn-bar-item[data-turn-row="requests"] {
          container-type: inline-size;
        }
        #deck-metrics-strip .turn-bar-short {
          display: none;
        }
        @container (max-width: 39px) {
          #deck-metrics-strip .turn-bar-item[data-turn-row="requests"] .turn-bar-label {
            display: none;
          }
          #deck-metrics-strip .turn-bar-item[data-turn-row="requests"] .turn-bar-short {
            display: block;
          }
        }
        #deck-metrics-strip .dk-item-row > .dk-dot,
        #deck-metrics-strip .turn-bar-line {
          grid-row: 1 / span 2;
          align-self: stretch;
          width: 2.5px;
          margin: 2px 0;
          border-radius: 99px;
          flex-shrink: 0;
        }
        #deck-metrics-strip .turn-bar-line {
          background: rgba(142, 142, 147, 0.42);
          background: color-mix(in srgb, var(--muted-foreground, #8e8e93) 55%, transparent);
        }
        #deck-metrics-strip .dk-item-row > .dk-dot { grid-row: 1; }
        #deck-metrics-strip .dk-item-k,
        #deck-metrics-strip .dk-item-pct,
        #deck-metrics-strip .turn-bar-val {
          grid-column: 2;
          color: var(--muted-foreground, #8e8e93);
          white-space: nowrap;
          font-variant-numeric: tabular-nums;
          font-size: 13.5px;
          font-weight: 400;
          line-height: 1.25;
        }
        /* Quota Popover (matches plugin UI) */
        #deck-metrics-strip .dk-quota-pop {
          width: max-content;
        }
        #deck-metrics-strip[data-quota-indicator="bar"] .dk-quota-pop {
          min-width: min(228px, var(--dk-pop-max-width, calc(100vw - 16px)));
        }
        /* One grid for the whole popover; groups, rows and the pct+indicator
           cell are subgrids, so every column lines up across all groups. */
        #deck-metrics-strip .dk-quota-pop > .dk-panel-content {
          display: grid;
          grid-template-columns: minmax(54px, max-content) max-content max-content minmax(0, max-content);
          column-gap: 8px;
          align-content: start;
        }
        #deck-metrics-strip[data-quota-indicator="bar"] .dk-quota-pop > .dk-panel-content {
          grid-template-columns: minmax(54px, max-content) max-content minmax(48px, 1fr) minmax(0, max-content);
        }
        #deck-metrics-strip[data-language^="zh"] .dk-quota-pop > .dk-panel-content {
          grid-template-columns: minmax(42px, max-content) max-content max-content minmax(0, max-content);
        }
        #deck-metrics-strip[data-language^="zh"][data-quota-indicator="bar"] .dk-quota-pop > .dk-panel-content {
          grid-template-columns: minmax(42px, max-content) max-content minmax(48px, 1fr) minmax(0, max-content);
        }
        #deck-metrics-strip .dk-q-group,
        #deck-metrics-strip .dk-q-row {
          grid-column: 1 / -1;
          display: grid;
          grid-template-columns: subgrid;
          align-items: center;
        }
        #deck-metrics-strip .dk-q-title {
          grid-column: 1 / -1;
          font-size: 13.5px;
          font-weight: 500;
          line-height: 1.25;
          color: var(--foreground, #18181b);
          color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent);
        }
        #deck-metrics-strip .dk-q-row {
          font-size: 13.5px;
          font-variant-numeric: tabular-nums;
        }
        #deck-metrics-strip .dk-q-label {
          color: var(--muted-foreground, #8e8e93);
        }
        #deck-metrics-strip .dk-q-mid {
          grid-column: 4;
          text-align: left;
          color: var(--muted-foreground, #8e8e93);
        }
        #deck-metrics-strip .dk-q-right {
          grid-column: 2 / 4;
          display: grid;
          grid-template-columns: subgrid;
          align-items: center;
          column-gap: 5px;
          color: var(--muted-foreground, #8e8e93);
          white-space: nowrap;
        }
        /* Optional presentation inspired by z21100644/agy-capsule PR #1.
           Both styles use the existing four-category telemetry, unchanged. */
        #deck-metrics-strip .dk-q-group { transition: opacity .2s ease; }
        #deck-metrics-strip[data-highlight-active-model="true"] .dk-q-group[data-active="false"] { opacity: .7; }
        #deck-metrics-strip .dk-q-pct { justify-self: end; }
        #deck-metrics-strip .dk-q-meter { min-width: 24px; height: 4px; border-radius: 99px; overflow: hidden; background: rgba(142,142,147,.24); }
        #deck-metrics-strip .dk-q-meter > span { display: block; height: 100%; border-radius: inherit; }
        #deck-metrics-strip .dk-q-active { display: inline-block; width: 0; height: 4px; flex-shrink: 0; border-radius: 50%; background: currentColor; margin-left: 0; vertical-align: middle; align-self: center; opacity: 0; transform: scale(.5); transition: opacity .2s ease, transform .2s ease, width .2s ease, margin-left .2s ease; }
        #deck-metrics-strip[data-highlight-active-model="true"] .dk-q-group[data-active="true"] .dk-q-active { width: 4px; margin-left: 4px; opacity: 1; transform: scale(1); }
        /* Shared spacing rules; indicator and marker are independent. */
        #deck-metrics-strip .dk-list { row-gap: var(--agy-row-gap); }
        #deck-metrics-strip .dk-cache-bar { padding-bottom: var(--agy-section-gap); margin-bottom: var(--agy-section-gap); }
        #deck-metrics-strip .dk-generation { margin-top: var(--agy-section-gap); padding-top: var(--agy-section-gap); }
        #deck-metrics-strip [data-generation-block]:not([hidden]) + [data-turn-metrics-block] { border-top: 0; padding-top: 0; margin-top: var(--agy-section-gap); }
        #deck-metrics-strip .dk-spark-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 4px; }
        #deck-metrics-strip .dk-spark-cell { min-width: 0; overflow: hidden; }
        #deck-metrics-strip .generation-heading { margin-bottom: var(--agy-row-gap); }
        #deck-metrics-strip .dk-q-group { margin: 0; }
        #deck-metrics-strip .dk-q-group + .dk-q-group { margin-top: calc(var(--agy-section-gap) + 4px); padding-top: 0; border-top: 0; }
        #deck-metrics-strip .dk-q-title { margin-bottom: var(--agy-row-gap); }
        #deck-metrics-strip .dk-q-row { margin-bottom: var(--agy-row-gap); }
        #deck-metrics-strip .dk-q-row:last-child { margin-bottom: 0; }
        #deck-metrics-strip[data-panel-layout="matched"] .dk-ctx-pop > .dk-panel-content { height: 100%; display: flex; flex-direction: column; justify-content: space-between; }
        #deck-metrics-strip[data-panel-layout="matched"] .dk-quota-pop > .dk-panel-content { height: 100%; align-content: space-between; }
        #deck-metrics-strip[data-label-case="lowercase"] .dk-cache-left,
        #deck-metrics-strip[data-label-case="lowercase"] .dk-used-pct,
        #deck-metrics-strip[data-label-case="lowercase"] .dk-item-label,
        #deck-metrics-strip[data-label-case="lowercase"] .turn-bar-label,
        #deck-metrics-strip[data-label-case="lowercase"] .turn-bar-short,
        #deck-metrics-strip[data-label-case="lowercase"] .dk-q-label { text-transform: lowercase; }
        /* Context breakdown / turn metrics: columns (vertical lines) or rows (marker + label + values). */
        #deck-metrics-strip:not([data-context-layout="rows"]) .dk-item-pct { display: none; }
        #deck-metrics-strip[data-column-percent="true"]:not([data-context-layout="rows"]) .dk-item-pct { display: block; }
        #deck-metrics-strip[data-column-label="false"]:not([data-context-layout="rows"]) .dk-item-label,
        #deck-metrics-strip[data-column-value="false"]:not([data-context-layout="rows"]) .dk-item-k { display: none; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-list { grid-template-columns: auto minmax(0, 1fr) auto auto; column-gap: 8px; align-items: center; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-item-row,
        #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-item { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-item-body { grid-column: 2 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-item-label { grid-column: 1; grid-row: 1; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-item-pct { grid-column: 2; grid-row: 1; justify-self: end; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-item-k { grid-column: 3; grid-row: 1; justify-self: end; }
        #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-list { grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 8px; row-gap: var(--agy-row-gap); align-items: center; }
        #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-label { grid-column: 2; grid-row: 1; display: block; }
        #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-short { display: none; }
        #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-item[data-turn-row="requests"] { container-type: normal; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-item-pct { margin-right: 4px; }
        #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-val { grid-column: 3; grid-row: 1; justify-self: end; }
        #deck-metrics-strip[data-context-layout="rows"] .dk-item-row > .dk-dot,
        #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-line { grid-column: 1; grid-row: 1; align-self: center; width: 10px; height: 10px; margin: 0; border-radius: 3px; }
        #deck-metrics-strip[data-context-marker="dot"][data-context-layout="rows"] .dk-item-row > .dk-dot,
        #deck-metrics-strip[data-turn-marker="dot"][data-turn-layout="rows"] .turn-bar-line { border-radius: 50%; }
        #deck-metrics-strip[data-show-context-breakdown="false"] .dk-list { display: none; }
        #deck-metrics-strip .dk-item-label { order: var(--agy-order-label, 0); }
        #deck-metrics-strip .dk-item-k { order: var(--agy-order-value, 1); }
        #deck-metrics-strip .dk-item-pct { order: var(--agy-order-percent, 2); }
        ${presentation.OPTICAL_TOOLTIP_CSS || ''}
      </style>

      <!-- Step Model & Thinking Effort Lens + Popover -->
      <div class="dk-grp" data-el="grpModel" hidden>
        <button type="button" class="dk-pill dk-pill-model" aria-expanded="false">
          <span class="dk-model-dot" data-el="modelDot" aria-hidden="true"></span>
          <span class="dk-val" data-k="pillModel"></span>
          <span class="dk-model-effort" data-k="pillEffort" data-el="pillEffortEl"></span>
        </button>
        <div class="dk-pop dk-model-pop" data-el="modelPop"></div>
      </div>

      <!-- Context Lens + Popover -->
      <div class="dk-grp" data-el="grpCtx">
        <button type="button" class="dk-pill" aria-expanded="false">
          <svg class="dk-svg" data-el="ctxIconSvg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/></svg>
          <span class="dk-val" data-k="pillCtx">--%</span>
          <span class="dk-speed" data-el="pillSpeed" hidden><span class="dk-speed-dot" aria-hidden="true"></span><span data-generation="speed"></span></span>
        </button>
        <div class="dk-pop dk-ctx-pop">
          <div class="dk-panel-content">
          <div class="dk-cache-bar" data-el="rowCacheHit">
            <div class="dk-cache-left"><span data-i18n="cache">Cache</span><span class="dk-cache-pct" data-k="valCacheHit" data-el="valCacheHitEl">0%</span><span class="dk-dot" data-el="dotCached" style="display:inline-flex;align-items:center;justify-content:center;background:transparent"></span></div>
            <div class="dk-cache-right">
              <div class="dk-cache-k" data-k="valCacheHitK"></div>
              <button type="button" class="dk-expand-btn" data-el="btnOpenOverview" aria-label="Open Overview Telemetry">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9.5 2.5h4v4"/><path d="M6.5 13.5h-4v-4"/><path d="M13.5 2.5L9 7"/><path d="M2.5 13.5L7 9"/>
                </svg>
              </button>
            </div>
          </div>
          <div class="dk-summary-row">
            <div class="dk-used-pct" data-context-tip="overview"><span data-k="usedPctText">0%</span> <span data-i18n="used">used</span></div>
            <div class="dk-used-frac" data-k="usedFrac" data-context-tip="overview">0 / --</div>
          </div>
          <div class="dk-track" data-context-tip="overview">
            <div class="dk-track-fill">
              <div class="dk-seg" data-el="segTurn0" style="width: 0%; background: #d4940a"></div>
              <div class="dk-seg" data-el="segRead" style="width: 0%; background: #388bfd"></div>
              <div class="dk-seg" data-el="segThink" style="width: 0%; background: #00b386"></div>
              <div class="dk-seg" data-el="segOut" style="width: 0%; background: #e86a24"></div>
            </div>
            <span class="dk-compact-mark" data-el="compactMark" aria-hidden="true" hidden></span>
          </div>
          <div class="dk-list">
            <div class="dk-item-row" data-context-tip="turn0">
              <span class="dk-dot" style="background:#d4940a"></span>
              <div class="dk-item-body"><span class="dk-item-label" data-i18n="turn0">Turn0</span><span class="dk-item-k" data-k="valTurn0K">0</span><span class="dk-item-pct" data-k="valTurn0Pct">0%</span></div>
            </div>
            <div class="dk-item-row" data-context-tip="read">
              <span class="dk-dot" style="background:#388bfd"></span>
              <div class="dk-item-body"><span class="dk-item-label" data-i18n="read">Read</span><span class="dk-item-k" data-k="valReadK">0</span><span class="dk-item-pct" data-k="valReadPct">0%</span></div>
            </div>
            <div class="dk-item-row" data-context-tip="think">
              <span class="dk-dot" style="background:#00b386"></span>
              <div class="dk-item-body"><span class="dk-item-label" data-i18n="think">Think</span><span class="dk-item-k" data-k="valThinkK">0</span><span class="dk-item-pct" data-k="valThinkPct">0%</span></div>
            </div>
            <div class="dk-item-row" data-context-tip="write">
              <span class="dk-dot" style="background:#e86a24"></span>
              <div class="dk-item-body"><span class="dk-item-label" data-i18n="write">Write</span><span class="dk-item-k" data-k="valOutK">0</span><span class="dk-item-pct" data-k="valOutPct">0%</span></div>
            </div>
          </div>
          <div class="dk-generation" data-generation-block>
            ${presentation.generationMarkup()}
          </div>
          ${presentation.turnMetricsMarkup('dk-generation')}
          ${presentation.historyMarkup('dk-generation')}
          </div>
        </div>
      </div>

      <!-- Merged Quota Lens (5h + Weekly) + Popover -->
      <div class="dk-grp" data-el="grpQuota">
        <button type="button" class="dk-pill dk-pill-quota" aria-expanded="false">
          <span class="dk-q-pair" data-el="pair5h">
            <svg class="dk-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>
            <span class="dk-val" data-k="pill5h">--%</span>
          </span>
          <span class="dk-q-pair" data-el="pairWk">
            <svg class="dk-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <span class="dk-val" data-k="pillWk">--%</span>
          </span>
        </button>
        <div class="dk-pop dk-quota-pop" data-el="quotaPop"></div>
      </div>
      <div class="dk-grp" data-el="grpError" hidden>
        <button type="button" class="dk-pill" aria-expanded="false">
          <svg class="dk-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><circle cx="12" cy="17" r=".6" fill="currentColor"/></svg>
          <span class="dk-val" data-request-error="label"></span>
        </button>
        <div class="dk-pop dk-error-pop">
          <div class="dk-error-heading" data-request-error="label"></div>
          <div class="dk-error-detail" data-request-error="detail"></div>
          <div class="dk-error-diagnostic" data-request-error="diagnostic"></div>
        </div>
      </div>
      <span class="dk-ext-lenses" data-el="extLenses" style="display:inline-flex;align-items:center;gap:4px"></span>
      <style data-el="extStyles"></style>
    `));

    // Only native layout integration stays outside the shadow boundary.
    let nativeStyle = document.getElementById('agy-prism-native-layout');
    if (!nativeStyle) {
      nativeStyle = document.createElement('style');
      nativeStyle.id = 'agy-prism-native-layout';
      document.head.appendChild(nativeStyle);
    }
    nativeStyle.textContent = `
        .agy-composer-footer button[data-deck-turbo-collapsed="true"] {
          width: 28px !important; min-width: 28px !important; max-width: 28px !important;
          padding: 6px !important; gap: 0 !important; justify-content: center !important;
        }
        .agy-composer-footer button[data-deck-turbo-collapsed="true"] > :not(:first-child) { display: none !important; }
        .agy-composer-footer button[data-deck-turbo-collapsed="true"] > svg:first-child { width: 16px !important; height: 16px !important; flex-shrink: 0 !important; }
        .agy-composer-footer .dk-fl-squeezed {
          min-width: 0 !important;
          flex-shrink: 1 !important;
        }
        .agy-composer-footer .dk-model-squeezed {
          min-width: 0 !important;
          flex: 0 1 auto !important;
          overflow: hidden !important;
          max-width: 100% !important;
        }
        .agy-composer-footer .dk-model-squeezed .dk-squeeze-box,
        .agy-composer-footer .dk-model-squeezed .dk-squeeze-item {
          min-width: 0 !important;
          max-width: 100% !important;
          overflow: hidden !important;
          text-overflow: ellipsis !important;
          white-space: nowrap !important;
        }
        .agy-composer-footer .dk-model-squeezed .dk-squeeze-box,
        .agy-composer-footer .dk-model-squeezed-hard .dk-squeeze-item {
          flex-shrink: 1 !important;
        }
        .agy-composer-footer .dk-model-squeezed svg {
          flex-shrink: 0 !important;
        }
        [data-agy-dk-elevated="1"] {
          z-index: 9999 !important;
        }
        [data-agy-dk-elevated-pos="1"] {
          position: relative !important;
        }
    `;
    root._dispose = () => {
      release(root);
      host.remove();
      const otherHostId = isSubagentHost ? 'agy-prism-host' : 'agy-prism-subagent-host';
      if (!document.getElementById(otherHostId)) {
        document.getElementById('agy-prism-native-layout')?.remove();
      }
      if (window[cleanupKey] === root._dispose) delete window[cleanupKey];
    };
    window[cleanupKey] = root._dispose;
    root._tipDispose?.();
    root._tipDispose = presentation.bindOpticalTooltips?.(root.getRootNode?.() || root.parentNode) || null;

    const clearElevation = () => {
      if (!Array.isArray(root._elevatedAncestors)) return;
      for (const el of root._elevatedAncestors) {
        el?.removeAttribute?.('data-agy-dk-elevated');
        el?.removeAttribute?.('data-agy-dk-elevated-pos');
      }
      root._elevatedAncestors = [];
    };
    const syncElevation = (forceOpen = null) => {
      const open = forceOpen !== null
        ? Boolean(forceOpen)
        : Boolean(root._pinnedGroup || root.querySelector('.dk-grp:hover:not([data-dismissed="true"])'));
      clearElevation();
      if (!open) return;
      const list = [];
      let el = host.parentElement;
      while (el && el !== document.body && el !== document.documentElement) {
        if (el.classList?.contains('agy-inset-shell') || el.tagName === 'MAIN') break;
        const rect = el.getBoundingClientRect?.();
        if (window.innerHeight > 0 && rect && rect.height > window.innerHeight * 0.58) break;
        el.setAttribute('data-agy-dk-elevated', '1');
        if (getComputedStyle(el).position === 'static') {
          el.setAttribute('data-agy-dk-elevated-pos', '1');
        }
        list.push(el);
        el = el.parentElement;
      }
      root._elevatedAncestors = list;
    };

    const closePinned = (dismiss = false) => {
      const pinned = root._pinnedGroup;
      if (pinned) {
        pinned.removeAttribute('data-pinned');
        if (dismiss) pinned.dataset.dismissed = 'true';
        pinned.querySelector('.dk-pill').setAttribute('aria-expanded', 'false');
      }
      root._pinnedGroup = null;
      root.removeAttribute('data-pinned');
      syncElevation(false);
    };
    root._layoutPopovers = (grp = root._pinnedGroup || root.querySelector('.dk-grp:hover')) => {
      const pop = grp?.querySelector('.dk-pop');
      if (!pop && root.dataset.panelLayout !== 'matched') {
        root._fitPanelHeights?.();
        return;
      }
      // Constrain width before measuring heights or positioning; moving a panel
      // alone cannot make it fit inside a narrower clipping ancestor.
      let minLeft = 8;
      let maxRight = window.innerWidth - 8;
      for (let el = root; el && el !== document.documentElement; el = el.parentElement || el.getRootNode().host) {
        const cs = getComputedStyle(el);
        if (cs.overflowX === 'visible' && !/paint|strict|content/.test(cs.contain)) continue;
        const innerLeft = el.getBoundingClientRect().left + el.clientLeft;
        minLeft = Math.max(minLeft, innerLeft + 4);
        maxRight = Math.min(maxRight, innerLeft + el.clientWidth - 4);
      }
      const limit = `${Math.max(0, maxRight - minLeft)}px`;
      if (root.style.getPropertyValue('--dk-pop-max-width') !== limit) root.style.setProperty('--dk-pop-max-width', limit);
      root._fitPanelHeights?.();
      const width = pop?.getBoundingClientRect().width;
      if (!width) return;
      const pill = grp.querySelector('.dk-pill').getBoundingClientRect();
      const centered = pill.left + (pill.width - width) / 2;
      const left = Math.max(minLeft, Math.min(centered, maxRight - width));
      pop.style.left = (left - grp.getBoundingClientRect().left) + 'px';
    };
    for (const grp of root.querySelectorAll('.dk-grp')) {
      const pop = grp.querySelector('.dk-pop');
      let popMoveRaf = 0;
      let popMovePt = null;
      pop?.addEventListener('pointermove', (ev) => {
        popMovePt = { x: ev.clientX, y: ev.clientY };
        if (typeof requestAnimationFrame === 'function') {
          if (!popMoveRaf) {
            popMoveRaf = requestAnimationFrame(() => {
              popMoveRaf = 0;
              const pt = popMovePt;
              popMovePt = null;
              if (!pt || !pop.isConnected) return;
              const r = pop.getBoundingClientRect();
              pop.style.setProperty('--dk-px', Math.round(pt.x - r.left) + 'px');
              pop.style.setProperty('--dk-py', Math.round(pt.y - r.top) + 'px');
            });
          }
        } else {
          const r = pop.getBoundingClientRect();
          pop.style.setProperty('--dk-px', Math.round(ev.clientX - r.left) + 'px');
          pop.style.setProperty('--dk-py', Math.round(ev.clientY - r.top) + 'px');
        }
      }, { passive: true });
      pop?.addEventListener('pointerleave', () => {
        if (popMoveRaf && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(popMoveRaf);
          popMoveRaf = 0;
        }
        popMovePt = null;
      }, { passive: true });
      grp.addEventListener('mouseenter', () => {
        root._refreshCacheTooltip?.();
        grp.removeAttribute('data-dismissed');
        if (!root._pinnedGroup || root._pinnedGroup === grp) {
          grp.querySelector('.dk-pill').setAttribute('aria-expanded', 'true');
          syncElevation(true);
        }
        root._layoutPopovers(root._pinnedGroup || grp);
      });
      grp.addEventListener('mouseleave', () => {
        grp.removeAttribute('data-dismissed');
        if (root._pinnedGroup === grp) return;
        grp.querySelector('.dk-pill').setAttribute('aria-expanded', 'false');
        const pop = grp.querySelector('.dk-pop');
        if (pop) pop.style.left = '';
        syncElevation();
      });
      grp.querySelector('.dk-pill').addEventListener('click', (event) => {
        event.stopPropagation();
        root._pointerDownInRoot = false;
        root._refreshCacheTooltip?.();
        const wasPinned = root._pinnedGroup === grp;
        closePinned();
        if (wasPinned) {
          grp.dataset.dismissed = 'true';
          syncElevation(false);
        } else {
          grp.removeAttribute('data-dismissed');
          grp.dataset.pinned = 'true';
          root.dataset.pinned = 'true';
          root._pinnedGroup = grp;
          grp.querySelector('.dk-pill').setAttribute('aria-expanded', 'true');
          syncElevation(true);
          root._layoutPopovers(grp);
        }
      });
    }
    const openOverviewBtn = root.querySelector('[data-el="btnOpenOverview"]');
    openOverviewBtn?.addEventListener('click', (event) => {
      event.stopPropagation();
      const ctxGrp = root.querySelector('[data-el="grpCtx"]');
      closePinned(true);
      if (ctxGrp) {
        ctxGrp.dataset.dismissed = 'true';
        ctxGrp.querySelector('.dk-pill')?.setAttribute('aria-expanded', 'false');
      }
      syncElevation(false);
      globalThis.__agyPrismDeck?.openOverviewTelemetry?.({ forceOpen: true });
    });
    const modelPopEl = root.querySelector('[data-el="modelPop"]');
    modelPopEl?.addEventListener('click', (event) => {
      const btn = event.target?.closest?.('[data-nav-conv]');
      if (!btn) return;
      event.stopPropagation();
      const targetId = btn.getAttribute('data-nav-conv');
      const mGrp = root.querySelector('[data-el="grpModel"]');
      closePinned(true);
      if (mGrp) {
        mGrp.dataset.dismissed = 'true';
        mGrp.querySelector('.dk-pill')?.setAttribute('aria-expanded', 'false');
      }
      syncElevation(false);
      if (targetId) globalThis.__agyPrismDeck?.navigateToConversation?.(targetId);
    });
    root._pointerDownInRoot = false;
    root._onOutsidePointerDown = (event) => {
      const inRoot = event.composedPath().includes(root);
      root._pointerDownInRoot = inRoot;
      if (!inRoot && event.button === 0 && root._pinnedGroup) closePinned();
    };
    root._onOutsideClick = (event) => {
      const downInRoot = root._pointerDownInRoot;
      root._pointerDownInRoot = false;
      const isKeyboardClick = event.detail === 0;
      if ((isKeyboardClick || !downInRoot) && !event.composedPath().includes(root)) closePinned();
    };
    root._onEscape = (event) => {
      if (event.key !== 'Escape') return;
      closePinned(true);
      clearElevation();
      for (const grp of root.querySelectorAll('.dk-grp')) {
        grp.dataset.dismissed = 'true';
        grp.querySelector('.dk-pill').setAttribute('aria-expanded', 'false');
      }
    };
    document.addEventListener('pointerdown', root._onOutsidePointerDown);
    document.addEventListener('click', root._onOutsideClick);
    document.addEventListener('keydown', root._onEscape);
    root._onResize = () => root._scheduleLayout?.(true);
    window.addEventListener('resize', root._onResize);
    root.querySelector('[data-el="rowCacheHit"]').addEventListener('mouseenter', () => root._refreshCacheTooltip?.());
  }

  if (!footerLeft.contains(host)) {
    footerLeft.appendChild(host);
  }
  const labels = presentation.apply(root, d.prefs);
  presentation.renderContextTooltips(root, d.contextData, labels);
  const alerts = presentation.renderAlerts(root, { ...d.contextData, requestError: d.requestError }, d.prefs, labels);
  const isSubagentView = Boolean(d.hideQuota || d.subagentMeta?.isSubagent || isSubagentHost);
  const grpQuota = root.querySelector('[data-el="grpQuota"]');
  const hideQuotaGroup = Boolean(d.cloudPaygo || isSubagentView);
  if (grpQuota && grpQuota.hidden !== hideQuotaGroup) grpQuota.hidden = hideQuotaGroup;
  if (root._pinnedGroup?.hidden) {
    root._pinnedGroup.removeAttribute('data-pinned');
    root._pinnedGroup.querySelector('.dk-pill').setAttribute('aria-expanded', 'false');
    root._pinnedGroup = null;
    root.removeAttribute('data-pinned');
  }
  root._refreshCacheTooltip = () => {
    const cacheRow = root.querySelector('[data-el="rowCacheHit"]');
    const tipText = presentation.cacheTooltip(d.cache, labels, Date.now(), d.prefs);
    if (presentation.setTooltip) presentation.setTooltip(cacheRow, tipText);
    else if (cacheRow && cacheRow.title !== tipText) cacheRow.title = tipText;
  };
  root._refreshCacheTooltip();
  presentation.renderGeneration(root.querySelector('.dk-ctx-pop'), d.generation, labels, d.prefs);
  presentation.renderTurnMetrics(root, d.turnMetrics, labels, d.prefs);
  presentation.renderHistory(root, d.history, labels, d.contextData?.maxContextTokens || 0, Date.now());
  const grpModel = root.querySelector('[data-el="grpModel"]');
  const pillSpeed = root.querySelector('[data-el="pillSpeed"]');
  const tps = d.turnSpeed?.generation?.tps;
  // Turn scope comes from persisted USER_INPUT, not cancel-button appearance.
  // Activity and the last completed request's speed are independent signals.
  const now = Date.now();
  const turnKey = location.pathname + ':' + (d.turnSpeed?.userStepIndex ?? 'none');
  const requestIndex = d.turnSpeed?.generation?.requestIndex ?? null;
  const running = !!d.turnSpeed?.hasActiveStep || !!footerLeft.parentElement.querySelector(cancelBtnSel);
  const hasSpeed = Number.isFinite(tps) && tps >= 0;
  const motionEnabled = d.prefs?.speedAnimation === true;
  const speedHidden = d.prefs?.showSpeed === false || (!d.turnSpeed && !running);
  if (pillSpeed.hidden !== speedHidden) pillSpeed.hidden = speedHidden;
  const speedValue = pillSpeed.querySelector('[data-generation="speed"]');
  const speedText = hasSpeed ? tps.toFixed(1) + ' tok/s' : '—';
  if (speedValue.textContent !== speedText) speedValue.textContent = speedText;
  let activity = root._speedActivity;
  if (!activity || activity.turnKey !== turnKey) {
    activity = root._speedActivity = { turnKey, running: false, requestIndex: null, coolUntil: 0 };
  }
  if (running) activity.coolUntil = 0;
  else if (activity.running) activity.coolUntil = now + 15000;
  else if (requestIndex !== null && requestIndex !== activity.requestIndex) {
    // Use response completion time, not unrelated tool activity.
    const recordedAt = d.turnSpeed?.completedAtMs || 0;
    if (recordedAt > 0 && recordedAt <= now) activity.coolUntil = Math.max(activity.coolUntil, recordedAt + 15000);
  }
  activity.running = running;
  activity.requestIndex = requestIndex;
  if (motionEnabled && !pillSpeed.hidden) {
    setData(pillSpeed, 'motion', running ? 'active' : activity.coolUntil > now ? 'recent' : 'idle');
    setData(pillSpeed, 'tier', hasSpeed ? (tps >= 25 ? 'green' : tps >= 10 ? 'yellow' : 'red') : 'unknown');
  } else {
    delAttr(pillSpeed, 'data-motion');
    delAttr(pillSpeed, 'data-tier');
  }
  const contextPill = root.querySelector('[data-el="grpCtx"] .dk-pill');
  setAttr(contextPill, 'aria-label', labels.context);
  for (const node of [contextPill, ...contextPill.querySelectorAll('[title]')]) delAttr(node, 'title');
  const openOverviewBtn = root.querySelector('[data-el="btnOpenOverview"]');
  if (openOverviewBtn && labels.openOverviewTelemetry) {
    if (presentation.setTooltip) presentation.setTooltip(openOverviewBtn, labels.openOverviewTelemetry);
    else if (openOverviewBtn.title !== labels.openOverviewTelemetry) openOverviewBtn.title = labels.openOverviewTelemetry;
    setAttr(openOverviewBtn, 'aria-label', labels.openOverviewTelemetry);
  }
  setAttr(root.querySelector('[data-el="grpQuota"] .dk-pill'), 'aria-label', labels.quota);

  const setK = (k, val) => {
    const el = root.querySelector(`[data-k="${k}"]`);
    if (el && el.textContent !== val) el.textContent = val;
  };

  setK('pillCtx', d.pillCtx);
  setK('usedPctText', d.pillCtx);
  setK('usedFrac', d.usedFrac);
  setK('valCacheHit', d.valCacheHit);
  setK('valCacheHitK', d.valCacheHitK || '');
  setK('valTurn0K', d.valTurn0K);
  setK('valReadK', d.valReadK);
  setK('valThinkK', d.valThinkK);
  setK('valOutK', d.valOutK);
  setK('valTurn0Pct', d.valTurn0Pct);
  setK('valReadPct', d.valReadPct);
  setK('valThinkPct', d.valThinkPct);
  setK('valOutPct', d.valOutPct);

  // Match active model to quota pills & live Orchestrator lens
  root._deckQuotas = d;
  root._deckLabels = labels;
  const readFooterModelText = () => {
    let raw = '';
    for (const child of footerLeft.children) {
      if (child !== host && child.id !== 'agy-prism-host' && child.id !== 'agy-prism-subagent-host' && child.textContent) {
        raw += ' ' + child.textContent.trim();
      }
    }
    return raw.trim();
  };
  const applyModelCapsule = () => {
    if (!grpModel) return;
    const q = root._deckQuotas || d;
    const curLabels = root._deckLabels || labels;
    const rawFooter = readFooterModelText();
    const activeModel = typeof presentation.resolveActiveStepModel === 'function'
      ? presentation.resolveActiveStepModel(q.stepModel, rawFooter, q.subagentMeta)
      : presentation.resolveActiveOrchestratorModel(q.stepModel, rawFooter);
    const mv = presentation.stepModelView(activeModel, curLabels);
    if (grpModel.hidden !== !mv) grpModel.hidden = !mv;
    if (!mv) {
      if (root._pinnedGroup === grpModel) {
        grpModel.removeAttribute('data-pinned');
        grpModel.querySelector('.dk-pill')?.setAttribute('aria-expanded', 'false');
        root._pinnedGroup = null;
        root.removeAttribute('data-pinned');
      }
      setK('pillModel', '');
      setK('pillEffort', '');
      return;
    }
    setData(grpModel, 'phase', mv.phase);
    const isLive = !mv.readyPending && (!!q.turnSpeed?.hasActiveStep || !!mv.liveRunning || !!footerLeft.parentElement?.querySelector(cancelBtnSel));
    setData(grpModel, 'live', String(isLive));
    const modelPill = grpModel.querySelector('.dk-pill');
    if (modelPill) setAttr(modelPill, 'aria-label', `${curLabels.stepModel}: ${mv.displayName}`);
    const effEl = grpModel.querySelector('[data-el="pillEffortEl"]');
    if (effEl) setData(effEl, 'effort', mv.effort || '');
    setK('pillModel', mv.pillMain);
    setK('pillEffort', mv.pillEffort);
    presentation.renderStepModelPopover(grpModel.querySelector('[data-el="modelPop"]'), activeModel, curLabels);
  };
  root._applyModelCapsule = applyModelCapsule;
  applyModelCapsule();
  // Reveals reserve their final width before fitting the footer. Animating layout
  // width from zero lets the fit check pass too early and overlap native buttons.
  // Leaving items may shrink; they never need more room than the fitted layout.
  const motion = (key, el, restore) => {
    const state = root._motionPrev || (root._motionPrev = {});
    // Still collapsing: a later re-render hiding it again must not cut the animation short.
    if (el._leaving) {
      if (el.hidden) { el.hidden = false; return; }
      el._leaving.cancel(); el._leaving = null;
    }
    const visible = !el.hidden;
    const text = el.textContent;
    const width = visible ? el.getBoundingClientRect().width : 0;
    const p = state[key];
    state[key] = { visible, text, width };
    if (!p || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (visible === p.visible && (!visible || text === p.text)) return;
    for (const a of el.getAnimations()) a.cancel();
    const gap = parseFloat(getComputedStyle(el.parentElement).columnGap) || 0;
    // Cancel the gap on the side that has a neighbour, so a leading item doesn't slide outside its lens.
    const prevSib = el.previousElementSibling;
    const side = prevSib && !prevSib.hidden && getComputedStyle(prevSib).display !== 'none' ? 'marginLeft' : 'marginRight';
    const box = (w, o, m) => ({ overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: w + 'px', minWidth: Math.min(w, width || w) + 'px', opacity: o, [side]: m + 'px' });
    const timing = { duration: 220, easing: 'ease' };
    if (visible && !p.visible) {
      el.animate([{ opacity: 0, clipPath: 'inset(0 100% 0 0)' }, { opacity: 1, clipPath: 'inset(0)' }], timing);
    } else if (!visible && p.visible) {
      el.hidden = false;
      restore?.(p.text); // collapse what was shown, not the cleared value
      const out = el.animate([{ ...box(p.width, 1, 0), minWidth: '0px' }, { ...box(0, 0, -gap), minWidth: '0px' }], { ...timing, fill: 'forwards' });
      el._leaving = out;
      out.onfinish = () => { el._leaving = null; el.hidden = true; out.cancel(); root._scheduleLayout?.(true); };
    } else if (Math.abs(width - p.width) > 0.5) {
      el.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 180, easing: 'ease' });
    }
  };
  const applyModelQuota = () => {
    let mt = '';
    for (const child of footerLeft.children) {
      if (child !== host && child.id !== 'agy-prism-host' && child.id !== 'agy-prism-subagent-host' && child.textContent) {
        mt += ' ' + child.textContent.trim();
      }
    }
    mt = mt.trim().toLowerCase();
    const q = root._deckQuotas || d;
    const hasNativeModelHint = /(gemini|claude|sonnet|opus|gpt|argon|carbon|neon|helium|hydrogen|flash|orchestrator)/i.test(mt);
    if (!hasNativeModelHint) {
      // Prefer current stepModel identity first; fall back to latestModelName/Id only when stepModel is unresolved.
      const stepModelHint = [q.stepModel?.displayName, q.stepModel?.modelId, q.stepModel?.shortName]
        .filter(v => v && v !== 'Unknown')
        .join(' ')
        .trim()
        .toLowerCase();
      const fallbackModelText = stepModelHint || [q.latestModelName, q.latestModelId]
        .filter(Boolean)
        .join(' ')
        .trim()
        .toLowerCase();
      if (fallbackModelText) mt = mt ? `${mt} ${fallbackModelText}` : fallbackModelText;
    }
    const groups = q.quotaSummaryGroups || [];

    let matched = null;
    // 1. Match specific non-generic group titles (e.g. "Gemini 4 Argon", "Gemini 4 Carbon", "Claude and GPT models")
    for (const g of groups) {
      if (g.title === 'Gemini') continue;
      if (
        (g.rawName.includes('claude') || g.rawName.includes('gpt')) &&
        (mt.includes('claude') || mt.includes('sonnet') || mt.includes('opus') || mt.includes('gpt'))
      ) {
        matched = g;
        break;
      }
      const tokens = g.rawName
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 3 && !['gemini', 'model', 'models', 'and', 'the', 'for'].includes(t));
      if (tokens.some((t) => mt.includes(t))) {
        matched = g;
        break;
      }
    }

    // 2. Match explicit "Models within this group: ..." description list
    if (!matched) {
      const modelKeys = ['carbon', 'argon', 'neon', 'helium', 'hydrogen', 'flash', 'claude', 'sonnet', 'opus', 'gpt'];
      const activeKeys = modelKeys.filter((k) => mt.includes(k));
      if (activeKeys.length > 0) {
        matched = groups.find((g) => activeKeys.some((k) => g.modelsInGroup && g.modelsInGroup.includes(k))) || null;
      }
    }

    // 3. Fallback to main Gemini group (handles Ultra where Argon is part of Gemini Models)
    if (!matched) {
      matched = groups.find((g) => g.title === 'Gemini') || groups[0] || null;
    }
    for (const group of root.querySelectorAll('.dk-q-group')) {
      setData(group, 'active', group.dataset.pool === matched?.rawName ? 'true' : 'false');
    }

    const q5hVal = matched ? matched.q5h || '--%' : '--%';
    const qWkVal = matched ? matched.qWk || '--%' : '--%';
    setK('pill5h', q5hVal);
    setK('pillWk', qWkVal);
    const hideAbsent = q.prefs?.hideUnavailableQuota === true;
    const pair5h = root.querySelector('[data-el="pair5h"]');
    const pairWk = root.querySelector('[data-el="pairWk"]');
    const nextHide5h = hideAbsent && q5hVal === '--%' && qWkVal !== '--%';
    const nextHideWk = hideAbsent && qWkVal === '--%' && q5hVal !== '--%';
    if (pair5h.hidden !== nextHide5h) pair5h.hidden = nextHide5h;
    if (pairWk.hidden !== nextHideWk) pairWk.hidden = nextHideWk;
    motion('pair5h', pair5h);
    motion('pairWk', pairWk);
    setData(root, 'preferWkOnly', q5hVal === '--%' && qWkVal !== '--%' ? '1' : '0');
    return mt;
  };
  root._applyModelQuota = applyModelQuota;
  const modelText = applyModelQuota();

  const getNativeVisualInfo = (el) => {
    let maxR = -Infinity;
    let svgClipped = false;
    const walk = (node, parentClip) => {
      const cs = getComputedStyle(node);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      if (cs.display === 'contents') {
        for (const child of node.children) walk(child, parentClip);
        return;
      }
      const tag = node.tagName ? node.tagName.toLowerCase() : '';
      const r = node.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) {
        if (tag === 'svg') {
          if (parentClip < Infinity && r.width > 0 && r.right > parentClip + 1) {
            svgClipped = true;
          }
          const visR = Math.min(r.right, parentClip);
          if (visR > maxR) maxR = visR;
          return;
        }
        const visR = Math.min(r.right, parentClip);
        if (visR > maxR) maxR = visR;
        const ownClip = cs.overflowX === 'hidden' || cs.overflowX === 'clip' ? r.right : Infinity;
        const nextClip = Math.min(parentClip, ownClip);
        if (cs.overflowX === 'visible' && node.scrollWidth > node.clientWidth + 1) {
          const overflowR = Math.min(r.left + node.scrollWidth, parentClip);
          if (overflowR > maxR) maxR = overflowR;
        }
        for (const child of node.children) walk(child, nextClip);
      } else {
        for (const child of node.children) walk(child, parentClip);
      }
    };
    walk(el, Infinity);
    return { maxR, svgClipped };
  };

  const adjustLayout = (force = false) => {
    if (root._adjustingLayout) return;
    root._adjustingLayout = true;
    try {
    const footer = footerLeft.parentElement;
    if (!footer || footer.getBoundingClientRect().width <= 0) return;
    const turbo = footer.querySelector(permTriggerSel);
    if (root._turboTarget && root._turboTarget !== turbo) delAttr(root._turboTarget, 'data-deck-turbo-collapsed');
    const rightWidths = Array.from(footer.children)
      .filter((el) => el !== footerLeft)
      .map((el) => Math.round(el.getBoundingClientRect().width))
      .join(',');
    const pillSummary = Array.from(
      root.querySelectorAll(':scope > .dk-grp > .dk-pill'),
      (el) => (el.closest('.dk-grp')?.hidden ? '' : el.textContent.replace(/\s+/g, ' ').trim()),
    ).join(';');
    const layoutSig = [
      Math.round(footer.clientWidth),
      Math.round(footerLeft.clientWidth),
      footer.children.length,
      footerLeft.children.length,
      rightWidths,
      pillSummary,
      readFooterModelText(),
      alerts.visible ? '1' : '0',
      pillSpeed.hidden ? '1' : '0',
      grpModel ? (grpModel.hidden ? '1' : '0') : '0',
      hideQuotaGroup ? '1' : '0',
      root.dataset.preferWkOnly || '',
      turbo ? '1' : '0',
      turbo === root._turboTarget ? '1' : '0',
      d.prefs?.showSpeed === false ? '0' : '1',
      d.prefs?.speedAnimation === true ? '1' : '0',
      pillSpeed.dataset.motion || '',
      pillSpeed.dataset.tier || '',
      d.prefs?.hideUnavailableQuota === true ? '1' : '0',
    ].join('|');
    if (!force && root._layoutSig === layoutSig && root._layoutFooter === footer) return;
    root._turboTarget = turbo;

    const visible = el => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };
    const children = Array.from(footerLeft.children);
    const nativeChildren = children.slice(0, children.indexOf(host)).filter(el => visible(el) || el.classList.contains('dk-model-squeezed'));
    const modelTargets = nativeChildren.filter((c) => c.textContent && c.textContent.trim().length > 0);

    const isClippedEl = (el) => {
      if (el instanceof SVGElement) return false;
      const overflow = getComputedStyle(el).overflowX;
      if (overflow !== 'hidden' && overflow !== 'clip') return false;
      if (el.scrollWidth <= el.clientWidth + 2) return false;
      const r = el.getBoundingClientRect();
      return r.height > 0 && el.getClientRects().length > 0;
    };

    const isNativeSqueezed = () => {
      for (const c of nativeChildren) {
        if (isClippedEl(c)) return true;
        for (const node of c.querySelectorAll('*')) {
          if (isClippedEl(node)) return true;
        }
      }
      return false;
    };

    const syncSqueezeClasses = (compress) => {
      toggleCls(footerLeft, 'dk-fl-squeezed', !!compress);
      for (const mt of modelTargets) {
        toggleCls(mt, 'dk-model-squeezed', !!compress);
        toggleCls(mt, 'dk-model-squeezed-hard', compress === 'hard');
        if (!compress) {
          toggleCls(mt, 'dk-squeeze-box', false);
          toggleCls(mt, 'dk-squeeze-item', false);
          for (const el of mt.querySelectorAll('.dk-squeeze-box, .dk-squeeze-item')) {
            toggleCls(el, 'dk-squeeze-box', false);
            toggleCls(el, 'dk-squeeze-item', false);
          }
          continue;
        }
        const tag = (el) => {
          const txt = el.textContent ? el.textContent.trim() : '';
          if (!txt) {
            toggleCls(el, 'dk-squeeze-box', false);
            toggleCls(el, 'dk-squeeze-item', false);
            return;
          }
          const isBoxOrLong = el.children.length > 0 || txt.length > 5;
          toggleCls(el, 'dk-squeeze-box', isBoxOrLong);
          toggleCls(el, 'dk-squeeze-item', !isBoxOrLong);
        };
        tag(mt);
        for (const el of mt.querySelectorAll('div, span, button, a, p, label')) tag(el);
      }
    };

    const compactCls = root.dataset.preferWkOnly === '1' ? 'dk-hide-5h' : 'dk-hide-wk';
    const ctxHideCls = !pillSpeed.hidden ? 'dk-hide-ctx-metric' : 'dk-hide-cval';
    const modeClasses = ['dk-hide-speed', 'dk-hide-model', 'dk-hide-wk', 'dk-hide-5h', 'dk-hide-qval', 'dk-hide-cval', 'dk-hide-ctx-metric', 'dk-hide-quota', 'dk-hide-error-label', 'dk-hide-ctx', 'dk-hide-all'];
    const modes = isSubagentView
      ? [
          { classes: [], compress: '' },
          ...(turbo ? [{ classes: [], compress: '' }] : []),
          { classes: [ctxHideCls], compress: '' },
          { classes: ['dk-hide-speed'], compress: '' },
          { classes: ['dk-hide-speed', 'dk-hide-cval'], compress: 'soft' },
          { classes: ['dk-hide-speed', 'dk-hide-ctx'], compress: 'hard' },
          { classes: ['dk-hide-speed', 'dk-hide-ctx', 'dk-hide-model'], compress: 'hard' },
          { classes: ['dk-hide-all'], compress: '' },
        ]
      : [
          { classes: [], compress: '' },
          // First reserve width by collapsing the native Turbo selector to its shield.
          // Keep it collapsed through ALL lens stages, never alternate priorities.
          ...(turbo ? [{ classes: [], compress: '' }] : []),
          { classes: [ctxHideCls], compress: '' },
          { classes: [ctxHideCls, compactCls], compress: '' },
          ...(alerts.visible ? [{ classes: [ctxHideCls, compactCls, 'dk-hide-error-label'], compress: '' }] : []),
          { classes: ['dk-hide-speed', compactCls, 'dk-hide-error-label'], compress: '' },
          { classes: ['dk-hide-speed', compactCls, 'dk-hide-model', 'dk-hide-error-label'], compress: '' },
          { classes: ['dk-hide-speed', compactCls, 'dk-hide-model', 'dk-hide-qval', 'dk-hide-error-label'], compress: '' },
          { classes: ['dk-hide-speed', compactCls, 'dk-hide-model', 'dk-hide-qval', 'dk-hide-error-label', 'dk-hide-cval'], compress: '' },
          { classes: ['dk-hide-speed', compactCls, 'dk-hide-model', 'dk-hide-qval', 'dk-hide-error-label', 'dk-hide-cval'], compress: 'soft' },
          { classes: ['dk-hide-speed', compactCls, 'dk-hide-model', 'dk-hide-qval', 'dk-hide-error-label', 'dk-hide-cval'], compress: 'hard' },
          { classes: ['dk-hide-speed', 'dk-hide-model', 'dk-hide-cval', 'dk-hide-quota', 'dk-hide-error-label'], compress: 'hard' },
          ...(alerts.visible ? [{ classes: ['dk-hide-speed', 'dk-hide-model', 'dk-hide-ctx', 'dk-hide-quota', 'dk-hide-error-label'], compress: 'hard' }] : []),
          { classes: ['dk-hide-all'], compress: '' },
        ];

    for (const [modeIndex, mode] of modes.entries()) {
      if (turbo) {
        if (modeIndex > 0) setAttr(turbo, 'data-deck-turbo-collapsed', 'true');
        else delAttr(turbo, 'data-deck-turbo-collapsed');
      }
      const classes = mode.classes;
      for (const cls of modeClasses) {
        toggleCls(root, cls, classes.includes(cls));
      }
      syncSqueezeClasses(mode.compress);
      if (mode.classes.includes('dk-hide-all')) break;

      const rootRect = root.getBoundingClientRect();
      if (rootRect.width <= 0) continue;

      const rightControls = footer
        ? Array.from(footer.children).filter((el) => {
            if (el === footerLeft || !visible(el) || !(el.textContent.trim() || el.querySelector('button, svg, img, input, a, [role="button"]'))) return false;
            const rect = el.getBoundingClientRect();
            const left = footerLeft.getBoundingClientRect();
            return rect.bottom > left.top + 2 && rect.top < left.bottom - 2;
          })
        : [];
      const rightMinLeft =
        rightControls.length > 0
          ? Math.min(...rightControls.map((el) => el.getBoundingClientRect().left))
          : Infinity;
      const footerCs = footer ? getComputedStyle(footer) : null;
      const footerRightEdge = footer
        ? footer.getBoundingClientRect().right - (parseFloat(footerCs.paddingRight) || 0)
        : Infinity;
      const flCs = getComputedStyle(footerLeft);
      const flClipRight = flCs.overflowX !== 'visible' ? footerLeft.getBoundingClientRect().right + 1 : Infinity;
      const minRightBound = Math.min(rightMinLeft, footerRightEdge, flClipRight);

      let nativeMaxRight = -Infinity;
      let anySvgClipped = false;
      for (const c of nativeChildren) {
        const info = getNativeVisualInfo(c);
        if (info.maxR > nativeMaxRight) nativeMaxRight = info.maxR;
        if (info.svgClipped) anySvgClipped = true;
      }

      const fitsRight =
        rootRect.right <= rightMinLeft - 4 &&
        rootRect.right <= footerRightEdge + 1 &&
        rootRect.right <= flClipRight;
      const fitsLeft = nativeMaxRight === -Infinity || rootRect.left >= nativeMaxRight + 1;
      const crowdedModel = !mode.compress && minRightBound - rootRect.right < 24 && isNativeSqueezed();
      if (fitsRight && fitsLeft && !(mode.compress && anySvgClipped) && !crowdedModel) break;
    }
    root._layoutSig = layoutSig;
    root._layoutFooter = footer;
    } finally {
      root._adjustingLayout = false;
    }
  };
  root._adjustLayout = (force = false) => {
    adjustLayout(force);
    root._layoutPopovers();
  };
  root._scheduleLayout = (force = true) => {
    root._layoutForce = Boolean(root._layoutForce || force);
    if (root._layoutRaf) return;
    root._layoutRaf = requestAnimationFrame(() => {
      const forceNow = Boolean(root._layoutForce);
      root._layoutRaf = 0;
      root._layoutForce = false;
      if (root.isConnected) root._adjustLayout(forceNow);
    });
  };

  if (root._observedFooterLeft !== footerLeft) {
    if (root._modelObserver) root._modelObserver.disconnect();
    if (root._resizeObserver) root._resizeObserver.disconnect();
    root._observedFooterLeft = footerLeft;

    const obs = new MutationObserver((mutations) => {
      if (mutations.every((m) => root.contains(m.target))) return;
      const lateLegacy = document.getElementById('deck-metrics-strip');
      if (lateLegacy) {
        release(lateLegacy);
        lateLegacy.remove();
        if (globalThis.__agyPrismDeck) window.__deckOwnerTs = globalThis.__agyPrismDeck.owner;
      }
      if (root._applyModelQuota) root._applyModelQuota();
      if (root._applyModelCapsule) root._applyModelCapsule();
      root._scheduleLayout?.(true);
    });
    obs.observe(footerLeft, { subtree: true, characterData: true, childList: true });
    root._modelObserver = obs;

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        root._scheduleLayout?.(true);
      });
      if (footerLeft.parentElement) ro.observe(footerLeft.parentElement);
      ro.observe(footerLeft);
      root._resizeObserver = ro;
    }
  }

  // Update progress bar & cache cooling indicator
  const segRead = root.querySelector('[data-el="segRead"]');
  const segOut = root.querySelector('[data-el="segOut"]');
  const segThink = root.querySelector('[data-el="segThink"]');
  const segTurn0 = root.querySelector('[data-el="segTurn0"]');
  const dotCached = root.querySelector('[data-el="dotCached"]');
  const ctxIconSvg = root.querySelector('[data-el="ctxIconSvg"]');

  setStyle(segRead, 'width', d.segReadW);
  setStyle(segOut, 'width', d.segOutW);
  setStyle(segThink, 'width', d.segThinkW);
  setStyle(segTurn0, 'width', d.segTurn0W);
  const compactMark = root.querySelector('[data-el="compactMark"]');
  if (compactMark) {
    if (Number.isFinite(d.compactMarkPct) && d.compactMarkPct > 0 && d.compactMarkPct < 100) {
      setStyle(compactMark, 'left', d.compactMarkPct + '%');
      if (compactMark.hidden) compactMark.hidden = false;
    } else if (!compactMark.hidden) {
      compactMark.hidden = true;
    }
  }
  setStyle(ctxIconSvg, 'color', d.ctxIconColor || '');
  if (dotCached && dotCached._agyLastSvg !== d.cacheIconSvg) {
    dotCached._agyLastSvg = d.cacheIconSvg;
    setSafeHtml(dotCached, safeSvg(d.cacheIconSvg));
  }
  const valCacheHitEl = root.querySelector('[data-el="valCacheHitEl"]');
  if (valCacheHitEl) {
    setStyle(valCacheHitEl, 'color', d.cacheValColor);
    setStyle(valCacheHitEl, 'textDecoration', d.cacheValDeco);
    setStyle(valCacheHitEl, 'opacity', d.cacheValOp);
  }
  const valCacheHitKEl = root.querySelector('[data-k="valCacheHitK"]');
  if (valCacheHitKEl) {
    setStyle(valCacheHitKEl, 'color', d.cacheValColor);
  }

  motion('speed', pillSpeed, text => { speedValue.textContent = text.trim(); });
  motion('error', root.querySelector('[data-el="grpError"]'));

  // Update Quota Popover HTML
  const quotaPop = root.querySelector('[data-el="quotaPop"]');
  if (quotaPop && quotaPop._agyLastHtml !== d.quotaHtml) {
    quotaPop._agyLastHtml = d.quotaHtml;
    setSafeHtml(quotaPop, rawHtml(d.quotaHtml));
  }
  presentation.apply(root, d.prefs);
  applyModelQuota();
  const extStylesEl = root.querySelector('[data-el="extStyles"]');
  if (extStylesEl) {
    const extCss = d.enableExtensions !== false ? (globalThis.__agyPrismExt?.getStylesCss?.() || '') : '';
    if (extStylesEl.textContent !== extCss) extStylesEl.textContent = extCss;
  }
  const extLensesEl = root.querySelector('[data-el="extLenses"]');
  if (extLensesEl) {
    const extLenses = d.enableExtensions !== false ? (globalThis.__agyPrismExt?.getLenses?.() || []) : [];
    if (!extLenses.length) {
      if (extLensesEl.innerHTML) extLensesEl.replaceChildren();
    } else {
      const html = extLenses.map(l => {
        try { return String(l.render(d, { escapeHtml }) || ''); }
        catch { return ''; }
      }).join('');
      if (extLensesEl.innerHTML !== html) extLensesEl.innerHTML = html;
    }
  }

  root._fitPanelHeights = () => {
    // Only visible lenses participate in matched panel height.
    const clearHeight = (el) => { if (el && el.style.height !== '') el.style.height = ''; };
    const errorPop = root.querySelector('.dk-error-pop');
    const pops = [root.querySelector('.dk-ctx-pop')];
    if (!quotaPop.closest('.dk-grp').hidden) pops.push(quotaPop);
    else clearHeight(quotaPop);
    if (errorPop && !errorPop.closest('.dk-grp').hidden) pops.push(errorPop);
    else if (errorPop) clearHeight(errorPop);
    if (root.dataset.panelLayout !== 'matched') {
      for (const pop of pops) clearHeight(pop);
      root._heightKey = '';
      return;
    }
    const key = JSON.stringify(d.prefs) + pops.map(pop => pop.textContent).join('|') + root.style.getPropertyValue('--dk-pop-max-width');
    if (key === root._heightKey) return;
    const previous = pops.map(pop => ({ display: pop.style.display, visibility: pop.style.visibility }));
    root.dataset.panelLayout = 'natural';
    for (const pop of pops) { pop.style.height = ''; pop.style.display = 'block'; pop.style.visibility = 'hidden'; }
    const heights = pops.map(pop => pop.getBoundingClientRect().height);
    root.dataset.panelLayout = 'matched';
    for (const [index, pop] of pops.entries()) {
      pop.style.display = previous[index].display;
      pop.style.visibility = previous[index].visibility;
      if (heights.every(height => height > 0)) pop.style.height = Math.max(...heights) + 'px';
    }
    if (heights.every(height => height > 0)) root._heightKey = key;
  };
  root._adjustLayout(false);

  return 'ok:' + modelText;
}

function fmtK(n) {
  return formatTokens(n);
}

function fmtColK(n) {
  return formatTokens(n);
}

function quotaColor(frac) {
  const clamped = Math.max(0, Math.min(1, Number(frac || 0)));
  const pctLeft = Math.round(clamped * 100);
  return pctLeft <= 10 ? '#ef4444' : pctLeft <= 25 ? '#f59e0b' : '#4ea84e';
}

function makeRingSvg(frac) {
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

function formatGroupTitle(raw) {
  const s = String(raw || '').trim();
  if (s === 'Gemini Models') return 'Gemini';
  if (s.toLowerCase().startsWith('claude')) return 'Claude';
  return s;
}

function toView(d, options = {}) {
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
function installRuntime(owner, hash, scope = 'local', webPort = 0, forceTakeover = false, scopeLeaseMs = 15000) {
  const leaseMs = Number.isFinite(scopeLeaseMs) ? scopeLeaseMs : 15000;
  const previous = globalThis.__agyPrismDeck;
  if (previous) {
    if (previous.scope && previous.scope !== scope) {
      const prevLeaseTs = typeof previous.lastPingAt === 'number'
        ? previous.lastPingAt
        : (previous.__agyLegacyWatch ? Math.max(previous.__agyLegacyObservedAt || 0, previous.__agyLegacyPingAt || 0) : null);
      const prevStale = typeof prevLeaseTs === 'number' && (Date.now() - prevLeaseTs > leaseMs);
      if (!prevStale && !forceTakeover) return 'other_scope';
    } else if (previous.owner > owner) {
      return 'superseded';
    }
  }
  previous?.dispose();
  const optical = globalThis.__agyPrismOptical;
  const hmUiRef = globalThis.__agyPrismHeatmapUI;
  try { globalThis.__agyCapsuleDeck?.dispose?.(); } catch {}
  try { globalThis.__agyCapsuleOptical?.dispose?.(); } catch {}
  try { window.__agyCapsuleCleanup?.(); } catch {}
  delete globalThis.__agyCapsuleDeck;
  delete globalThis.__agyCapsuleOptical;
  delete globalThis.__agyCapsuleHeatmapUI;
  delete globalThis.__agyCapsulePresentation;
  delete window.__agyCapsuleCleanup;
  document.getElementById('agy-capsule-host')?.remove();
  document.getElementById('agy-capsule-native-layout')?.remove();
  window.__deckOwnerTs = owner;
  const runtimeId = (globalThis.__agyPrismRuntimeSeq = (globalThis.__agyPrismRuntimeSeq || 0) + 1);
  let lastPingAt = Date.now();
  let ownsActiveConv = false;
  let data = null;
  let dataPath = '';
  let subagentData = null;
  let subagentConvId = '';
  let disposed = false;
  let heatmapData = null;
  try {
    const rawCache = localStorage.getItem('agyPrismUi.hmCacheV1') || localStorage.getItem('agyCapsule.hmCacheV1');
    if (rawCache) heatmapData = JSON.parse(rawCache);
  } catch {}
  let heatmapOpen = false;
  let heatmapOpenUpdate = false;
  let heatmapOpenedPath = '';
  let heatmapForceSeq = 0;
  let heatmapAckForceSeq = 0;
  let heatmapLastFetchAt = 0;
  let heatmapScanPolls = 0;
  let opticalPrefs = null;
  let pendingSettingsPatch = null;
  let settingsPatchSeq = 0;
  let updateStatus = null;
  let pendingUpdateAction = null;
  let updateActionSeq = 0;
  let devConfig = null;
  let customCss = '';
  let extHash = '';

  const applyDevCustomization = () => {
    if (disposed) return;
    let cssEl = document.getElementById('agy-prism-custom-css');
    const wantCss = Boolean(devConfig?.customCssEnabled && customCss);
    if (wantCss) {
      if (!cssEl && document.head) {
        cssEl = document.createElement('style');
        cssEl.id = 'agy-prism-custom-css';
        document.head.appendChild(cssEl);
      }
      if (cssEl && cssEl.textContent !== customCss) cssEl.textContent = customCss;
    } else {
      cssEl?.remove?.();
    }

    let devEl = document.getElementById('agy-prism-dev-overrides');
    const w = Number(devConfig?.overviewWidthPx) || 0;
    const scale = Number(devConfig?.uiFontScale) || 1;
    const rules = [];
    if (w >= 320 && w <= 520) {
      rules.push(`.animate-overview-panel:has([data-testid="overview-panel"]), [data-testid="overview-panel"] { width: min(${w}px, calc(100vw - 16px)) !important; max-width: min(${w}px, calc(100vw - 16px)) !important; }`);
    }
    if (Math.abs(scale - 1) >= 0.01) {
      rules.push(`#agy-prism-host { zoom: ${scale}; }`);
    }
    if (rules.length) {
      if (!devEl && document.head) {
        devEl = document.createElement('style');
        devEl.id = 'agy-prism-dev-overrides';
        document.head.appendChild(devEl);
      }
      const cssText = rules.join('\n');
      if (devEl && devEl.textContent !== cssText) devEl.textContent = cssText;
    } else {
      devEl?.remove?.();
    }
  };
  let sidebarListenerRoot = null;
  let sidebarListener = null;
  let hoveredCascadeId = '';
  let uiSyncRaf = 0;
  let uiObserver = null;
  let overviewExpanded = false;
  let overviewScrollPending = false;
  let lastOverviewHost = null;
  let lastHomeHost = null;
  let lastPageHost = null;
  const HS = globalThis.__agyPrismHostSelectors || {};
  const footerLeftSel = HS.composerFooterLeft || '.agy-composer-footer > div:first-child';
  const overviewPanelSel = HS.overviewPanel || '[data-testid="overview-panel"]';
  const overviewToggleSel = HS.overviewToggle || '[data-testid="toggle-overview-panel"]';
  const convRowSel = HS.conversationRow || '[data-testid="conversation-row-sidebar"]';
  const sidebarNavSel = HS.sidebarNavItems || '[data-testid="sidebar-navigation-items"]';
  const insetShellSel = HS.insetShell || '.agy-inset-shell';

  const locateComposerFooters = () => {
    const all = Array.from(document.querySelectorAll(footerLeftSel));
    const routeIsSubagent = Boolean(data && dataPath === location.pathname && data.subagentMeta?.isSubagent);
    if (routeIsSubagent) {
      return {
        mainFooterLeft: all[0] || null,
        subagentFooterLeft: all.length > 1 ? all[1] : null,
      };
    }
    let mainFooterLeft = null;
    let subagentFooterLeft = null;
    for (const fl of all) {
      if (isSubagentComposerEl(fl)) {
        if (!subagentFooterLeft) subagentFooterLeft = fl;
      } else if (!mainFooterLeft) {
        mainFooterLeft = fl;
      }
    }
    return { mainFooterLeft, subagentFooterLeft };
  };

  const readFooterModelText = () => {
    const { mainFooterLeft } = locateComposerFooters();
    let text = '';
    if (mainFooterLeft) {
      for (const child of mainFooterLeft.children) {
        if (child.id !== 'agy-prism-host' && child.id !== 'agy-prism-subagent-host' && child.textContent) {
          text += ' ' + child.textContent.trim();
        }
      }
    }
    return text.trim();
  };

  const currentParentConvId = () => {
    const m = String(location.pathname || '').match(/\/c\/([0-9a-f-]{36})/i);
    return m ? m[1] : '';
  };

  const mountSubagentPane = (subagentFooterLeft) => {
    if (!subagentFooterLeft) {
      window.__agyPrismSubagentCleanup?.();
      return;
    }
    const parentId = currentParentConvId();
    const activeParentData = (data && dataPath === location.pathname) ? data : null;
    const paneInfo = resolveSubagentPaneInfo(subagentFooterLeft, activeParentData?.subagents, parentId);
    const matched = paneInfo.matchedAgent;
    const resolvedId = paneInfo.convId || '';
    if (resolvedId && subagentConvId !== resolvedId) {
      subagentData = null;
      subagentConvId = resolvedId;
    }
    const liveData = (resolvedId && subagentData && subagentConvId === resolvedId) ? subagentData : null;
    const sourceData = liveData || (matched ? synthesizeSubagentSnapshotFromNode(matched, activeParentData, parentId) : null);
    if (!sourceData) {
      window.__agyPrismSubagentCleanup?.();
      return;
    }
    pageMount(
      toView(sourceData, {
        isSubagentPane: true,
        role: matched?.role || paneInfo.headerTitle || '',
        typeName: matched?.typeName || paneInfo.footerBadgeText || 'subagent',
        requestedModel: matched?.requestedModel || '',
        parentConvId: parentId,
      }),
      {
        hostId: 'agy-prism-subagent-host',
        cleanupKey: '__agyPrismSubagentCleanup',
        footerLeft: subagentFooterLeft,
      },
    );
  };

  const navigateToConversation = (convId) => {
    if (disposed || typeof convId !== 'string') return false;
    const id = convId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return false;
    if (heatmapOpen) {
      heatmapOpen = false;
      heatmapOpenUpdate = false;
      ensureHeatmapChrome();
    }
    const nextPath = '/c/' + id;
    if (location.pathname !== nextPath) {
      try {
        history.pushState({}, '', nextPath);
        window.dispatchEvent(new PopStateEvent('popstate'));
      } catch {
        return false;
      }
    }
    return true;
  };

  const syncOverviewTelemetry = () => {
    if (disposed) return;
    const ovUi = globalThis.__agyPrismOverviewUI;
    if (!ovUi) return;
    const ovPanel = document.querySelector(overviewPanelSel);
    const scrollBody = ovPanel?.children?.[1];
    if (!scrollBody) {
      if (lastOverviewHost && !lastOverviewHost.isConnected) {
        lastOverviewHost._tipDispose?.();
        lastOverviewHost._tipDispose = null;
        lastOverviewHost = null;
      }
      return;
    }
    let host = document.getElementById('agy-overview-telemetry-host');
    if (lastOverviewHost && lastOverviewHost !== host) {
      lastOverviewHost._tipDispose?.();
      lastOverviewHost._tipDispose = null;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'agy-overview-telemetry-host';
      host.className = 'p-1';
      host.style.contain = 'inline-size';
      host.style.width = '100%';
      host.style.minWidth = '0';
      host.style.maxWidth = '100%';
      host.style.boxSizing = 'border-box';
    }
    lastOverviewHost = host;
    if (host.parentElement !== scrollBody || scrollBody.lastElementChild !== host) {
      scrollBody.appendChild(host);
    }
    const activeData = (data && dataPath === location.pathname) ? data : null;
    ovUi.renderOverviewTelemetry(host, activeData, {
      prefs: activeData?.prefs || opticalPrefs,
      footerModelText: readFooterModelText(),
      convPath: location.pathname,
      expanded: overviewExpanded,
      enableExtensions: devConfig?.enableUserExtensions !== false,
      onNavigate: navigateToConversation,
      onToggle: () => {
        overviewExpanded = !overviewExpanded;
        syncOverviewTelemetry();
      },
    });
    if (overviewScrollPending && overviewExpanded) {
      overviewScrollPending = false;
      requestAnimationFrame(() => {
        host.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      });
    }
  };

  const isHomeRoute = () => {
    const p = location.pathname || '/';
    return !p.startsWith('/c/') && !p.startsWith('/customizations') && !p.startsWith('/automations');
  };

  const syncConvHoverCard = () => {
    const popup = document.querySelector('[data-hover-card-popup]');
    if (!popup) return;
    let cid = hoveredCascadeId;
    const titleText = popup.querySelector('.text-foreground')?.textContent?.trim() || '';
    if (titleText) {
      const curRow = cid ? document.querySelector(`${convRowSel}[data-cascade-id="${cid}"]`) : null;
      if (!curRow || !(curRow.textContent || '').includes(titleText)) {
        const match = [...document.querySelectorAll(`${convRowSel}[data-cascade-id]`)].find(el => (el.textContent || '').includes(titleText));
        if (match) cid = match.getAttribute('data-cascade-id') || cid;
      }
    }
    const metaList = [...popup.querySelectorAll('div')].find(el => el.classList?.contains('flex-col') && el.querySelector(':scope > .text-muted-foreground'));
    if (!metaList) return;
    const existing = popup.querySelector('[data-agy-conv-tokens]');
    const stats = cid ? heatmapData?.byConversation?.[cid] : null;
    const hmUi = globalThis.__agyPrismHeatmapUI;
    if (!stats || !(stats.t > 0) || !hmUi) {
      if (existing) existing.remove();
      return;
    }
    const parts = [`${hmUi.fmtTok(stats.t)} tokens`];
    if (stats.usd > 0) parts.push(hmUi.fmtUsd(stats.usd));
    const label = parts.join(' · ');
    if (existing && existing.getAttribute('data-agy-conv-tokens') === cid && existing.textContent === label) return;
    const row = existing || document.createElement('div');
    row.className = 'flex items-center gap-1 text-sm text-muted-foreground';
    row.setAttribute('data-agy-conv-tokens', cid);
    const existingText = existing ? row.querySelector('.truncate') : null;
    const existingSvg = existing ? row.querySelector('svg') : null;
    if (existingText && existingSvg) {
      existingText.textContent = label;
    } else {
      const iconWrap = document.createElement('span');
      iconWrap.className = 'shrink-0 flex items-center';
      const svgNs = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('width', '14');
      svg.setAttribute('height', '14');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '1.3');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');
      const ell = document.createElementNS(svgNs, 'ellipse');
      ell.setAttribute('cx', '8');
      ell.setAttribute('cy', '4.2');
      ell.setAttribute('rx', '5');
      ell.setAttribute('ry', '2.1');
      const p1 = document.createElementNS(svgNs, 'path');
      p1.setAttribute('d', 'M3 4.2v3.6c0 1.16 2.24 2.1 5 2.1s5-.94 5-2.1V4.2');
      const p2 = document.createElementNS(svgNs, 'path');
      p2.setAttribute('d', 'M3 7.8v3.8c0 1.16 2.24 2.1 5 2.1s5-.94 5-2.1V7.8');
      svg.append(ell, p1, p2);
      iconWrap.appendChild(svg);
      const textSpan = document.createElement('span');
      textSpan.className = 'truncate';
      textSpan.textContent = label;
      row.replaceChildren(iconWrap, textSpan);
      if (!existing) metaList.appendChild(row);
    }
  };

  const renderHeatmapViews = () => {
    const hmUi = globalThis.__agyPrismHeatmapUI;
    if (!hmUi) return;

    const pane = document.querySelector(`${insetShellSel} > div`)?.children?.[2];
    let pageHost = document.getElementById('agy-heatmap-page-host');
    if (heatmapOpen && pane) {
      if (!pageHost) {
        if (lastPageHost?.shadowRoot) {
          hmUi.cleanupHeatmapRoot?.(lastPageHost.shadowRoot);
        }
        pageHost = document.createElement('div');
        pageHost.id = 'agy-heatmap-page-host';
        pageHost.style.cssText = 'position:absolute;inset:0;z-index:45;display:block;';
        pageHost.attachShadow({ mode: 'open' });
      }
      lastPageHost = pageHost;
      if (pageHost.parentElement !== pane) pane.appendChild(pageHost);
      const sheet = pane.querySelector?.('.agy-sheet') || document.querySelector('.agy-sheet');
      if (sheet) {
        const nextGapLeft = sheet.hasAttribute('data-sidebar-closed') ? '8px' : '0px';
        if (pageHost.style.getPropertyValue('--agy-hm-gap-left') !== nextGapLeft) {
          pageHost.style.setProperty('--agy-hm-gap-left', nextGapLeft);
        }
      } else if (pageHost.style.getPropertyValue('--agy-hm-gap-left')) {
        pageHost.style.removeProperty('--agy-hm-gap-left');
      }
      if (pageHost.style.webkitAppRegion) pageHost.style.webkitAppRegion = '';
      if (pageHost.style.appRegion) pageHost.style.appRegion = '';
      if (pageHost.style.display !== 'block') pageHost.style.display = 'block';
      hmUi.renderFullHeatmap(pageHost.shadowRoot, heatmapData, {
        showClose: true,
        prefs: opticalPrefs,
        updateStatus,
        updOpen: heatmapOpenUpdate,
        onUpdOpenChange: (open) => {
          heatmapOpenUpdate = Boolean(open);
        },
        onUpdatePrefs: (patch) => {
          opticalPrefs = { ...(opticalPrefs || {}), ...patch };
          pendingSettingsPatch = { ...(pendingSettingsPatch || {}), ...patch };
          settingsPatchSeq++;
          if (data) {
            data = { ...data, prefs: { ...(data.prefs || {}), ...patch } };
            const { mainFooterLeft, subagentFooterLeft } = locateComposerFooters();
            if (mainFooterLeft) pageMount(toView(data), { hostId: 'agy-prism-host', cleanupKey: '__agyPrismCleanup', footerLeft: mainFooterLeft });
            if (subagentFooterLeft) {
              if (subagentData) subagentData = { ...subagentData, prefs: { ...(subagentData.prefs || {}), ...patch } };
              mountSubagentPane(subagentFooterLeft);
            }
          }
          const hh = document.getElementById('agy-heatmap-home-host')?.shadowRoot;
          if (hh) hh._hmHomeKey = '';
          globalThis.__agyPrismOptical?.apply(opticalPrefs);
          syncOverviewTelemetry();
          ensureHeatmapChrome();
        },
        onCheckUpdate: (channel) => {
          pendingUpdateAction = { type: 'check', channel: channel || opticalPrefs?.updateChannel, seq: ++updateActionSeq };
        },
        onApplyUpdate: (channel) => {
          pendingUpdateAction = { type: 'apply', channel: channel || opticalPrefs?.updateChannel, seq: ++updateActionSeq };
        },
        onRefresh: () => {
          heatmapForceSeq++;
        },
        onThemeChange: () => {
          const hh = document.getElementById('agy-heatmap-home-host')?.shadowRoot;
          if (hh) hh._hmHomeKey = '';
        },
        onClose: () => {
          heatmapOpen = false;
          heatmapOpenUpdate = false;
          ensureHeatmapChrome();
        },
      });
    } else if (pageHost) {
      if (pageHost.style.display !== 'none') {
        hmUi.cleanupHeatmapRoot?.(pageHost.shadowRoot);
        if (pageHost.shadowRoot) pageHost.shadowRoot._hmRenderKey = '';
        pageHost.style.display = 'none';
      }
    } else if (lastPageHost?.shadowRoot) {
      hmUi.cleanupHeatmapRoot?.(lastPageHost.shadowRoot);
      lastPageHost = null;
    }

    let homeHost = document.getElementById('agy-heatmap-home-host');
    const composer = document.querySelector('.surface-composer');
    const homeParent = composer?.parentElement;
    if (isHomeRoute() && !heatmapOpen && homeParent) {
      const needsAttach = !homeHost || homeHost.parentElement !== homeParent || homeHost.nextElementSibling !== composer;
      if (!homeHost) {
        if (lastHomeHost?.shadowRoot) {
          hmUi.cleanupHeatmapRoot?.(lastHomeHost.shadowRoot);
        }
        homeHost = document.createElement('div');
        homeHost.id = 'agy-heatmap-home-host';
        homeHost.style.cssText = 'width:100%;max-width:768px;margin:0 auto 14px;display:block;opacity:0;transform:translateY(6px);transition:opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);';
        homeHost.attachShadow({ mode: 'open' });
      } else if (needsAttach) {
        homeHost.style.opacity = '0';
        homeHost.style.transform = 'translateY(6px)';
      }
      lastHomeHost = homeHost;
      if (needsAttach) {
        composer.insertAdjacentElement('beforebegin', homeHost);
      }
      hmUi.renderHomeHeatmapCard(homeHost.shadowRoot, heatmapData, {
        prefs: opticalPrefs,
        updateStatus,
        defaultCollapsed: devConfig ? !devConfig.insightsDefaultExpanded : false,
        onOpenFull: () => {
          heatmapOpen = true;
          heatmapOpenUpdate = false;
          heatmapOpenedPath = location.pathname;
          if (!heatmapData || Date.now() - heatmapLastFetchAt > 30000) heatmapForceSeq++;
          ensureHeatmapChrome();
        },
        onOpenUpdate: () => {
          heatmapOpen = true;
          heatmapOpenUpdate = true;
          heatmapOpenedPath = location.pathname;
          if (!heatmapData || Date.now() - heatmapLastFetchAt > 30000) heatmapForceSeq++;
          ensureHeatmapChrome();
        },
      });
      if (needsAttach) {
        requestAnimationFrame(() => {
          if (homeHost?.isConnected) {
            homeHost.style.opacity = '1';
            homeHost.style.transform = 'translateY(0)';
            setTimeout(() => {
              if (homeHost?.isConnected && homeHost.style.opacity === '1') {
                homeHost.style.transform = '';
              }
            }, 260);
          }
        });
      }
    } else if (homeHost) {
      hmUi.cleanupHeatmapRoot?.(homeHost.shadowRoot);
      homeHost.remove();
      if (lastHomeHost === homeHost) lastHomeHost = null;
    } else if (lastHomeHost?.shadowRoot) {
      hmUi.cleanupHeatmapRoot?.(lastHomeHost.shadowRoot);
      lastHomeHost = null;
    }
  };

  const HM_NAV_BASE_CLS = 'agy-button agy-button-custom inline-flex items-center font-medium transition-colors select-none outline-none cursor-pointer disabled:opacity-50 shrink-0 w-full justify-start select-none font-normal min-w-0 gap-2 px-2.5 rounded-lg py-1.5';
  const HM_NAV_IDLE_CLS = `${HM_NAV_BASE_CLS} bg-transparent text-foreground hover:bg-sidebar-muted`;
  const HM_NAV_ACTIVE_CLS = `${HM_NAV_BASE_CLS} bg-sidebar-secondary text-foreground`;
  const HM_NAV_ICON_VER = '2';

  const ensureHeatmapChrome = () => {
    if (disposed) return;
    if (heatmapOpen && location.pathname !== heatmapOpenedPath) {
      heatmapOpen = false;
    }
    if (heatmapOpen) {
      if (document.documentElement.dataset.agyHmOpen !== '1') document.documentElement.dataset.agyHmOpen = '1';
    } else if ('agyHmOpen' in document.documentElement.dataset) {
      delete document.documentElement.dataset.agyHmOpen;
    }

    const { navParent, anchorRow } = resolveHeatmapNavPlacement(document, typeof getComputedStyle === 'function' ? getComputedStyle : null);
    if (navParent) {
      let navBtn = document.getElementById('agy-heatmap-nav-btn');
      if (!navBtn) {
        navBtn = document.createElement('button');
        navBtn.id = 'agy-heatmap-nav-btn';
        navBtn.type = 'button';
        navBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          heatmapOpen = !heatmapOpen;
          heatmapOpenedPath = location.pathname;
          if (heatmapOpen && (!heatmapData || Date.now() - heatmapLastFetchAt > 30000)) {
            heatmapForceSeq++;
          }
          ensureHeatmapChrome();
        });
      }
      if (navBtn.dataset.iconVer !== HM_NAV_ICON_VER) {
        navBtn.dataset.iconVer = HM_NAV_ICON_VER;
        setSafeHtml(navBtn, html`<span class="shrink-0 flex items-center"><span class="flex shrink-0 [&_svg]:size-4">${safeSvg('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="2.75"/><path d="M8.5 16v-4.5M12 16V8.5M15.5 16v-3"/></svg>')}</span></span><span class="truncate">Insights</span>`);
      }
      const nextCls = heatmapOpen ? HM_NAV_ACTIVE_CLS : HM_NAV_IDLE_CLS;
      if (navBtn.className !== nextCls) navBtn.className = nextCls;
      const nextActive = heatmapOpen ? 'true' : 'false';
      if (navBtn.dataset.active !== nextActive) navBtn.dataset.active = nextActive;
      if (heatmapOpen) {
        if (navBtn.getAttribute('aria-current') !== 'page') navBtn.setAttribute('aria-current', 'page');
      } else if (navBtn.hasAttribute('aria-current')) {
        navBtn.removeAttribute('aria-current');
      }
      if (anchorRow && anchorRow.parentElement === navParent) {
        if (navBtn.parentElement !== navParent || anchorRow.nextElementSibling !== navBtn) {
          anchorRow.insertAdjacentElement('afterend', navBtn);
        }
      } else if (navBtn.parentElement !== navParent) {
        navParent.appendChild(navBtn);
      }

      const insetFirst = document.querySelector(`${insetShellSel} > div`)?.children?.[0];
      const sidebarRoot = (insetFirst && insetFirst.contains(navParent))
        ? insetFirst
        : (navParent.closest('aside, nav') || navParent.parentElement?.parentElement || navParent);
      if (sidebarListenerRoot !== sidebarRoot) {
        if (sidebarListenerRoot && sidebarListener) {
          sidebarListenerRoot.removeEventListener('click', sidebarListener, true);
        }
        sidebarListenerRoot = sidebarRoot;
        sidebarListener = (ev) => {
          const hit = ev.target?.closest?.('#agy-heatmap-nav-btn');
          if (hit) return;
          if (heatmapOpen && ev.target?.closest?.(`${sidebarNavSel} a, ${sidebarNavSel} button, ${convRowSel}, a[href]`)) {
            heatmapOpen = false;
            ensureHeatmapChrome();
          }
        };
        sidebarListenerRoot.addEventListener('click', sidebarListener, true);
      }
    }

    renderHeatmapViews();
  };

  let uiSyncTimer = 0;
  let uiLastSyncAt = 0;
  let uiDirtyWhileHidden = false;
  const UI_SYNC_MIN_MS = 100;
  const runUiSyncNow = () => {
    uiLastSyncAt = Date.now();
    if (disposed) return;
    if (document.hidden) {
      uiDirtyWhileHidden = true;
      return;
    }
    uiDirtyWhileHidden = false;
    ensureHeatmapChrome();
    syncConvHoverCard();
    syncOverviewTelemetry();
  };
  const scheduleUiSync = () => {
    if (disposed) return;
    if (document.hidden) {
      uiDirtyWhileHidden = true;
      return;
    }
    if (uiSyncRaf || uiSyncTimer) return;
    const elapsed = Date.now() - uiLastSyncAt;
    if (elapsed >= UI_SYNC_MIN_MS) {
      uiSyncRaf = requestAnimationFrame(() => {
        uiSyncRaf = 0;
        runUiSyncNow();
      });
    } else {
      uiSyncTimer = setTimeout(() => {
        uiSyncTimer = 0;
        if (disposed || uiSyncRaf) return;
        if (document.hidden) {
          uiDirtyWhileHidden = true;
          return;
        }
        uiSyncRaf = requestAnimationFrame(() => {
          uiSyncRaf = 0;
          runUiSyncNow();
        });
      }, UI_SYNC_MIN_MS - elapsed);
    }
  };
  const onUiVisibilityChange = () => {
    if (!disposed && !document.hidden && uiDirtyWhileHidden) {
      uiDirtyWhileHidden = false;
      scheduleUiSync();
    }
  };
  document.addEventListener('visibilitychange', onUiVisibilityChange, { passive: true });

  const onSidebarPointerOver = (ev) => {
    const row = ev.target?.closest?.(`${convRowSel}[data-cascade-id]`);
    if (row) hoveredCascadeId = row.getAttribute('data-cascade-id') || '';
  };
  document.addEventListener('pointerover', onSidebarPointerOver, { passive: true, capture: true });

  const streamIgnoreSel = `${HS.agentResponse || '[data-testid="agent-response"], [data-testid="planner-response-text"]'}, [data-agy-opt-prism-layer]`;
  if (document.body && typeof MutationObserver === 'function') {
    uiObserver = new MutationObserver((mutations) => {
      if (disposed) return;
      if (document.hidden) {
        uiDirtyWhileHidden = true;
        return;
      }
      if (Array.isArray(mutations) && mutations.length > 0) {
        let relevant = false;
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type === 'attributes') {
            relevant = true;
            break;
          }
          const el = m.target?.nodeType === 3 ? m.target.parentElement : m.target;
          if (!el?.closest?.(streamIgnoreSel)) {
            relevant = true;
            break;
          }
        }
        if (!relevant) return;
      }
      scheduleUiSync();
    });
    uiObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-sidebar-closed'] });
  }

  const onHeatmapEscape = (ev) => {
    if (ev.key === 'Escape' && heatmapOpen) {
      heatmapOpen = false;
      ensureHeatmapChrome();
    }
  };
  document.addEventListener('keydown', onHeatmapEscape);

  const run = () => {
    if (disposed) return;
    if (globalThis.__agyPrismDeck !== api) return;
    globalThis.__agyPrismOptical?.apply(opticalPrefs || {});
    ensureHeatmapChrome();
    syncConvHoverCard();
    syncOverviewTelemetry();
    const { mainFooterLeft, subagentFooterLeft } = locateComposerFooters();
    if (!data) {
      if (!subagentFooterLeft) window.__agyPrismSubagentCleanup?.();
      return;
    }
    if (location.pathname !== dataPath) {
      data = null;
      dataPath = '';
      ownsActiveConv = false;
      api.ownsActiveConv = false;
      subagentData = null;
      subagentConvId = '';
      window.__agyPrismCleanup?.();
      window.__agyPrismSubagentCleanup?.();
      syncOverviewTelemetry();
      return;
    }
    // Installed runtimes own the page; one-off legacy mounts must not strand
    // this runtime behind a newer timestamp while leaving two visible strips.
    window.__deckOwnerTs = owner;
    if (mainFooterLeft) {
      pageMount(toView(data), { hostId: 'agy-prism-host', cleanupKey: '__agyPrismCleanup', footerLeft: mainFooterLeft });
    } else {
      window.__agyPrismCleanup?.();
    }
    mountSubagentPane(subagentFooterLeft);
  };
  const timer = setInterval(run, 1000);
  globalThis.__agyPrismOptical?.apply(opticalPrefs || {});
  ensureHeatmapChrome();
  syncOverviewTelemetry();
  const touchLease = () => {
    lastPingAt = Date.now();
    api.lastPingAt = lastPingAt;
  };
  const scopeGuard = (callerScope) => {
    if (callerScope && callerScope !== scope) {
      return (Date.now() - lastPingAt > leaseMs) ? 'stale_scope' : 'other_scope';
    }
    return null;
  };
  const readPluginIframePorts = () => {
    const visible = [];
    const all = [];
    for (const f of document.querySelectorAll('iframe[src^="plugin://agy-prism-ui--agy_prism_ui-"]')) {
      const m = /^plugin:\/\/agy-prism-ui--agy_prism_ui-(\d+)\//i.exec(f.getAttribute('src') || f.src || '');
      if (!m) continue;
      const p = Number(m[1]);
      if (!all.includes(p)) all.push(p);
      const hidden = Boolean(f.hidden || f.getAttribute?.('aria-hidden') === 'true' || f.style?.display === 'none' || f.closest?.('[hidden], [aria-hidden="true"]'));
      if (!hidden && !visible.includes(p)) visible.push(p);
    }
    return visible.length > 0 ? visible : all;
  };
  const api = {
    owner, hash, scope, runtimeId,
    webPort: Number(webPort) || 0,
    lastPingAt,
    ownsActiveConv,
    navigateToConversation,
    openOverviewTelemetry(opts = {}) {
      if (disposed) return false;
      const ovBtn = document.querySelector(overviewToggleSel);
      if (!ovBtn) return false;
      const isOvOpen = ovBtn.getAttribute('aria-pressed') === 'true';
      if (!opts?.forceOpen && isOvOpen && overviewExpanded) {
        ovBtn.click();
        return true;
      }
      overviewExpanded = true;
      overviewScrollPending = true;
      if (!isOvOpen) ovBtn.click();
      syncOverviewTelemetry();
      requestAnimationFrame(syncOverviewTelemetry);
      setTimeout(syncOverviewTelemetry, 120);
      return true;
    },
    readState(caller, callerScope = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      touchLease();
      ensureHeatmapChrome();
      syncConvHoverCard();
      syncOverviewTelemetry();
      const { mainFooterLeft, subagentFooterLeft } = locateComposerFooters();
      const activeParentData = (data && dataPath === location.pathname) ? data : null;
      const paneInfo = subagentFooterLeft
        ? resolveSubagentPaneInfo(subagentFooterLeft, activeParentData?.subagents, currentParentConvId())
        : null;
      const footerModelText = readFooterModelText();
      const heatmapOnHome = isHomeRoute() && !!document.getElementById('agy-heatmap-home-host');
      const scanBackoff = Math.min(15000, 2000 * Math.pow(2, Math.min(3, heatmapScanPolls)));
      const wantInterval = heatmapData?.scanning ? scanBackoff : ((heatmapOpen || heatmapOnHome) ? 30000 : 60000);
      const heatmapForceRefresh = heatmapForceSeq > heatmapAckForceSeq;
      const heatmapWantData = !heatmapData || heatmapForceRefresh || Date.now() - heatmapLastFetchAt > wantInterval;
      return {
        owner,
        hash,
        runtimeId,
        path: location.pathname,
        focused: typeof document.hasFocus === 'function' ? Boolean(document.hasFocus()) : false,
        needsData: !data || dataPath !== location.pathname,
        hasFooter: Boolean(mainFooterLeft || subagentFooterLeft),
        hasMainFooter: Boolean(mainFooterLeft),
        hasSubagentFooter: Boolean(subagentFooterLeft),
        subagentPaneConvId: paneInfo?.convId || '',
        footerModelText,
        pluginIframePorts: readPluginIframePorts(),
        heatmapOpen,
        heatmapOnHome,
        heatmapWantData,
        heatmapForceRefresh,
        heatmapForceSeq,
        heatmapNeedsInitial: !heatmapData,
        pendingSettingsPatch,
        settingsPatchSeq,
        needOpticalPrefs: !opticalPrefs,
        pendingUpdateAction,
        updateActionSeq,
        needUpdateStatus: !updateStatus,
        needDevState: !devConfig,
        needDevExt: !extHash,
        versions: {
          deck: '128',
          ui: globalThis.__agyPrismPresentation?.version ?? null,
          optical: globalThis.__agyPrismOptical?.version ?? null,
          heatmap: globalThis.__agyPrismHeatmapUI?.version ?? null,
          overview: globalThis.__agyPrismOverviewUI?.version ?? null,
          ext: globalThis.__agyPrismExt?.version ?? null,
        },
        extReport: (() => {
          try { return globalThis.__agyPrismExt?.getReport?.() || null; } catch { return null; }
        })(),
      };
    },
    apply(next, path, caller, callerScope = null, ownsConv = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed || path !== location.pathname) return false;
      touchLease();
      if (typeof ownsConv === 'boolean') {
        ownsActiveConv = ownsConv;
        api.ownsActiveConv = ownsConv;
      }
      data = next;
      dataPath = path;
      if (!pendingSettingsPatch && next?.prefs) opticalPrefs = next.prefs;
      if (devConfig?.enableUserExtensions !== false) {
        try { globalThis.__agyPrismExt?.emitSnapshot?.(next); } catch {}
      }
      run();
      return true;
    },
    applySubagent(next, convId, expectedPath, caller, callerScope = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed || !convId) return false;
      touchLease();
      if (expectedPath && expectedPath !== location.pathname) return false;
      const { subagentFooterLeft } = locateComposerFooters();
      if (!subagentFooterLeft) return false;
      const activeParentData = (data && dataPath === location.pathname) ? data : null;
      const paneInfo = resolveSubagentPaneInfo(subagentFooterLeft, activeParentData?.subagents, currentParentConvId());
      if (paneInfo.convId && paneInfo.convId.toLowerCase() !== String(convId).toLowerCase()) return false;
      subagentData = next;
      subagentConvId = convId;
      mountSubagentPane(subagentFooterLeft);
      return true;
    },
    applyOptical(prefs, caller, ackSeq = null, callerScope = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed) return false;
      touchLease();
      opticalPrefs = prefs || null;
      if (ackSeq === null || ackSeq === settingsPatchSeq) {
        pendingSettingsPatch = null;
      }
      globalThis.__agyPrismOptical?.apply(opticalPrefs || {});
      ensureHeatmapChrome();
      return true;
    },
    applyUpdateStatus(next, caller, ackSeq = null, callerScope = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed) return false;
      touchLease();
      updateStatus = next || null;
      if (ackSeq === null || ackSeq === updateActionSeq) {
        pendingUpdateAction = null;
      }
      ensureHeatmapChrome();
      return true;
    },
    ackHeatmapPoll(caller, ackForceSeq = 0, scanning = false, callerScope = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed) return false;
      touchLease();
      if (Number(ackForceSeq) > heatmapAckForceSeq) heatmapAckForceSeq = Number(ackForceSeq);
      heatmapLastFetchAt = Date.now();
      heatmapScanPolls = scanning ? Math.min(4, heatmapScanPolls + 1) : 0;
      return true;
    },
    applyHeatmap(next, caller, callerScope = null, ackForceSeq = 0) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed) return false;
      touchLease();
      heatmapData = next;
      if (Number(ackForceSeq) > heatmapAckForceSeq) heatmapAckForceSeq = Number(ackForceSeq);
      heatmapLastFetchAt = Date.now();
      heatmapScanPolls = next?.scanning ? Math.min(4, heatmapScanPolls + 1) : 0;
      if (!next?.scanning) {
        try { localStorage.setItem('agyPrismUi.hmCacheV1', JSON.stringify(next)); } catch {}
      }
      if (devConfig?.enableUserExtensions !== false) {
        try { globalThis.__agyPrismExt?.emitHeatmap?.(next); } catch {}
      }
      ensureHeatmapChrome();
      syncConvHoverCard();
      return true;
    },
    applyDevConfig(cfg, css, caller, callerScope = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed) return false;
      touchLease();
      devConfig = cfg || null;
      customCss = typeof css === 'string' ? css : '';
      applyDevCustomization();
      run();
      syncOverviewTelemetry();
      ensureHeatmapChrome();
      return true;
    },
    applyDevExtensions(extPayload, caller, callerScope = null) {
      const sg = scopeGuard(callerScope);
      if (sg) return sg;
      if (caller < owner) return 'superseded';
      if (caller !== owner || disposed) return false;
      touchLease();
      const payload = extPayload && typeof extPayload === 'object' ? extPayload : {};
      extHash = String(payload.hash || '');
      try { globalThis.__agyPrismExt?.runUserExtensions?.(payload); } catch {}
      run();
      syncOverviewTelemetry();
      ensureHeatmapChrome();
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(timer);
      if (uiSyncRaf) cancelAnimationFrame(uiSyncRaf);
      if (uiSyncTimer) clearTimeout(uiSyncTimer);
      if (uiObserver) uiObserver.disconnect();
      document.removeEventListener('visibilitychange', onUiVisibilityChange);
      document.removeEventListener('pointerover', onSidebarPointerOver, true);
      document.removeEventListener('keydown', onHeatmapEscape);
      if (sidebarListenerRoot && sidebarListener) {
        sidebarListenerRoot.removeEventListener('click', sidebarListener, true);
      }
      const hmCleaner = hmUiRef?.cleanupHeatmapRoot || globalThis.__agyPrismHeatmapUI?.cleanupHeatmapRoot;
      const liveHomeRoot = document.getElementById('agy-heatmap-home-host')?.shadowRoot;
      const livePageRoot = document.getElementById('agy-heatmap-page-host')?.shadowRoot;
      hmCleaner?.(liveHomeRoot);
      hmCleaner?.(livePageRoot);
      if (lastHomeHost?.shadowRoot && lastHomeHost.shadowRoot !== liveHomeRoot) hmCleaner?.(lastHomeHost.shadowRoot);
      if (lastPageHost?.shadowRoot && lastPageHost.shadowRoot !== livePageRoot) hmCleaner?.(lastPageHost.shadowRoot);
      lastHomeHost = null;
      lastPageHost = null;
      optical?.dispose();
      try { globalThis.__agyPrismExt?.dispose?.(); } catch {}
      document.getElementById('agy-prism-custom-css')?.remove();
      document.getElementById('agy-prism-dev-overrides')?.remove();
      const liveOverviewHost = document.getElementById('agy-overview-telemetry-host');
      liveOverviewHost?._tipDispose?.();
      if (liveOverviewHost) liveOverviewHost._tipDispose = null;
      if (lastOverviewHost && lastOverviewHost !== liveOverviewHost) {
        lastOverviewHost._tipDispose?.();
        lastOverviewHost._tipDispose = null;
      }
      lastOverviewHost = null;
      delete document.documentElement.dataset.agyHmOpen;
      document.getElementById('agy-heatmap-nav-btn')?.remove();
      document.getElementById('agy-heatmap-page-host')?.remove();
      document.getElementById('agy-heatmap-home-host')?.remove();
      liveOverviewHost?.remove();
      if (globalThis.__agyPrismDeck === api) {
        window.__agyPrismCleanup?.();
        window.__agyPrismSubagentCleanup?.();
        delete globalThis.__agyPrismDeck;
      }
    },
  };
  globalThis.__agyPrismDeck = api;
  return true;
}

function resolveHeatmapNavPlacement(doc, getStyleFn = null) {
  if (!doc) return { cust: null, navParent: null, anchorRow: null };
  const HS = globalThis.__agyPrismHostSelectors || {};
  const navList = doc.querySelector?.(HS.sidebarNavItems || '[data-testid="sidebar-navigation-items"]') || null;
  const pluginAnchorsSel = HS.sidebarPluginAnchors || 'a[href="/customizations"], a[href="/plugins"], a, button';
  const isPluginAnchor = (el) => {
    if (!el || el.id === 'agy-heatmap-nav-btn') return false;
    const href = el.getAttribute?.('href');
    if (href === '/customizations' || href === '/plugins') return true;
    const text = String(el.textContent || '').trim();
    return text === 'Plugins' || text === 'Customizations';
  };
  const findAnchor = (scope) => {
    const nodes = scope?.querySelectorAll?.(pluginAnchorsSel) || [];
    for (const el of nodes) {
      if (isPluginAnchor(el)) return el;
    }
    return null;
  };
  const cust = (navList && findAnchor(navList)) || findAnchor(doc);

  const isHorizContainer = (el) => {
    if (!el || typeof getStyleFn !== 'function') return false;
    const cs = getStyleFn(el);
    if (!cs) return false;
    const disp = String(cs.display || '');
    const dir = String(cs.flexDirection || '');
    if ((disp === 'flex' || disp === 'inline-flex') && /^row/i.test(dir)) return true;
    if (disp === 'grid' || disp === 'inline-grid') {
      const cols = String(cs.gridTemplateColumns || '').trim();
      if (cols && cols !== 'none' && cols.split(/\s+/).length > 1) return true;
    }
    return false;
  };

  const hasOtherNavItem = (container, excludeChild) => {
    for (const child of Array.from(container?.children || [])) {
      if (child === excludeChild || child.id === 'agy-heatmap-nav-btn') continue;
      const tag = String(child.tagName || '').toUpperCase();
      if ((tag === 'A' && child.getAttribute?.('href')) || tag === 'BUTTON') return true;
      if (child.querySelector?.('a[href], button:not(#agy-heatmap-nav-btn)')) return true;
    }
    return false;
  };

  if (cust) {
    let anchorRow = cust;
    let navParent = cust.parentElement;
    while (navParent && navParent !== doc.body && navParent !== doc.documentElement) {
      if (isHorizContainer(navParent)) {
        anchorRow = navParent;
        navParent = anchorRow.parentElement;
        continue;
      }
      if (navList && navList.contains?.(navParent) && navParent !== navList && !hasOtherNavItem(navParent, anchorRow)) {
        anchorRow = navParent;
        navParent = anchorRow.parentElement;
        continue;
      }
      break;
    }
    return { cust, navParent: navParent || null, anchorRow };
  }

  if (navList) {
    const kids = Array.from(navList.children || []).filter(el => el.id !== 'agy-heatmap-nav-btn');
    return { cust: null, navParent: navList, anchorRow: kids.at(-1) || null };
  }
  return { cust: null, navParent: null, anchorRow: null };
}

export function detectTargetRemoteScope(title = '') {
  const raw = String(title || '');
  if (!raw) return null;
  // Prioritize explicit bracketed remote badges (e.g. "(WSL: Ubuntu-24.04)", "[WSL: My - Lab]", "(SSH: devbox)").
  // Scan all bracketed matches and use the last one so a project name earlier in the title cannot shadow the host badge.
  let lastBracketed = null;
  const bracketRe = /(?:\((WSL|SSH):\s*([^)\r\n]+)\)|\[(WSL|SSH):\s*([^\]\r\n]+)\])/gi;
  let m;
  while ((m = bracketRe.exec(raw)) !== null) {
    const kind = (m[1] || m[3] || '').toLowerCase();
    const target = (m[2] || m[4] || '').trim().toLowerCase();
    if (kind && target) lastBracketed = `${kind}:${target}`;
  }
  if (lastBracketed) return lastBracketed;

  // Fallback for unbracketed leading/pipe-delimited host prefixes (e.g. "WSL: Ubuntu-24.04 - Antigravity").
  const prefixMatch = /(?:^|\|\s*)(WSL|SSH):\s*([^)\]|\r\n]+?)(?=\s+-\s+|\s*\||$)/i.exec(raw);
  if (prefixMatch?.[1] && prefixMatch?.[2]) {
    return `${prefixMatch[1].toLowerCase()}:${prefixMatch[2].trim().toLowerCase()}`;
  }
  return null;
}

export function filterTargetsForScope(targets = [], scope = 'local') {
  const loopback = targets.filter(
    t => t && t.type === 'page' && /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//.test(t.url || '') && t.webSocketDebuggerUrl,
  );
  const normScope = normalizeScope(scope);
  if (normScope === 'local') {
    return loopback.filter(t => !detectTargetRemoteScope(t.title));
  }
  if (normScope === 'wsl' || normScope.startsWith('wsl:')) {
    const exact = loopback.filter(t => {
      const remote = detectTargetRemoteScope(t.title);
      if (normScope === 'wsl') return Boolean(remote && remote.startsWith('wsl:'));
      return remote === normScope;
    });
    if (exact.length > 0) return exact;
    // Only fall back to an unmarked single window when NO other Antigravity pages exist.
    return loopback.length === 1 && !detectTargetRemoteScope(loopback[0].title) ? loopback : [];
  }
  return [];
}

const CONV_PATH_UUID_RE = /\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

function extractConvIdFromPath(path = '') {
  const m = CONV_PATH_UUID_RE.exec(String(path || ''));
  return m ? m[1].toLowerCase() : '';
}

const PAGE_OWNERSHIP_PROBE_EXPR = `(() => {
  const d = globalThis.__agyPrismDeck;
  const visiblePorts = [];
  const allPorts = [];
  for (const f of document.querySelectorAll('iframe[src^="plugin://agy-prism-ui--agy_prism_ui-"]')) {
    const m = /^plugin:\\/\\/agy-prism-ui--agy_prism_ui-(\\d+)\\//i.exec(f.getAttribute('src') || f.src || '');
    if (!m) continue;
    const p = Number(m[1]);
    if (!allPorts.includes(p)) allPorts.push(p);
    const hidden = Boolean(f.hidden || f.getAttribute?.('aria-hidden') === 'true' || f.style?.display === 'none' || f.closest?.('[hidden], [aria-hidden="true"]'));
    if (!hidden && !visiblePorts.includes(p)) visiblePorts.push(p);
  }
  const pluginPorts = visiblePorts.length > 0 ? visiblePorts : allPorts;
  const hasDeck = Boolean(d);
  const deckScope = d?.scope || '';
  const deckOwner = typeof d?.owner === 'number' ? d.owner : 0;
  let deckHasLease = typeof d?.lastPingAt === 'number';
  let deckLeaseAgeMs = deckHasLease ? (Date.now() - d.lastPingAt) : null;
  if (hasDeck && !deckHasLease && typeof d?.readState === 'function') {
    if (!d.__agyLegacyWatch) {
      const origReadState = d.readState;
      d.__agyLegacyWatch = true;
      d.__agyLegacyObservedAt = Date.now();
      d.__agyLegacyPingAt = 0;
      d.readState = function(c, cs) {
        if (c === d.owner && (!cs || cs === d.scope)) d.__agyLegacyPingAt = Date.now();
        return origReadState.apply(this, arguments);
      };
    }
    const legacyTs = Math.max(d.__agyLegacyObservedAt || 0, d.__agyLegacyPingAt || 0);
    if (legacyTs > 0) {
      deckHasLease = true;
      deckLeaseAgeMs = Date.now() - legacyTs;
    }
  }
  const deckOwnsActiveConv = Boolean(d?.ownsActiveConv);
  const deckWebPort = typeof d?.webPort === 'number' ? d.webPort : 0;
  return {
    path: String(location.pathname || ''),
    title: String(document.title || ''),
    pluginPorts,
    hasDeck,
    deckScope,
    deckOwner,
    deckHasLease,
    deckLeaseAgeMs,
    deckOwnsActiveConv,
    deckWebPort,
  };
})()`;

export function evaluatePageOwnership(probe, {
  scope = 'local',
  webPort = 0,
  targetTitle = '',
  hasConversation = null,
  scopeLeaseMs = SCOPE_LEASE_MS,
  staleForeignPorts = null,
} = {}) {
  const normScope = normalizeScope(scope);
  const port = Number(webPort) || 0;
  const rawPorts = Array.isArray(probe?.pluginPorts) ? [...new Set(probe.pluginPorts.map(Number).filter(p => Number.isFinite(p) && p > 0))] : [];
  const activePorts = staleForeignPorts
    ? rawPorts.filter(p => p === port || !staleForeignPorts.has(p))
    : rawPorts;
  // Only treat an iframe as authoritative when a single unambiguous active plugin port is present.
  const uniquePort = activePorts.length === 1 ? activePorts[0] : 0;
  const iframeMatchesMe = port > 0 && uniquePort === port;
  const iframeMatchesOther = port > 0 && uniquePort > 0 && uniquePort !== port;
  const path = typeof probe?.path === 'string' ? probe.path : '';
  const convId = extractConvIdFromPath(path);
  const myConvOwned = convId && typeof hasConversation === 'function' ? Boolean(hasConversation(convId)) : null;
  const targetRemoteScope = detectTargetRemoteScope(probe?.title || targetTitle || '');
  const deckScope = probe?.deckScope ? normalizeScope(probe.deckScope) : '';
  const hasOtherDeck = Boolean(probe?.hasDeck && deckScope && deckScope !== normScope);
  const otherDeckStale = Boolean(hasOtherDeck && probe.deckHasLease && typeof probe.deckLeaseAgeMs === 'number' && probe.deckLeaseAgeMs > scopeLeaseMs);
  const foreignPort = iframeMatchesOther ? uniquePort : 0;

  if (iframeMatchesOther && !(hasOtherDeck && otherDeckStale) && !(myConvOwned === true && (!hasOtherDeck || !probe.deckOwnsActiveConv))) {
    return { action: 'yield', reason: 'foreign_iframe', convId, myConvOwned, foreignPort };
  }
  if (normScope !== 'local' && !targetRemoteScope && !iframeMatchesMe && convId && myConvOwned === false) {
    return { action: 'yield', reason: 'unowned_conv_unmarked_remote', convId, myConvOwned, foreignPort };
  }
  if (hasOtherDeck) {
    if (otherDeckStale) {
      return { action: 'takeover', reason: iframeMatchesOther ? 'stale_foreign_iframe' : 'stale_lease', convId, myConvOwned, foreignPort };
    }
    // Global precedence: a live deck serving an owned conversation DB cannot be stolen by an iframe.
    if (probe.deckOwnsActiveConv) {
      return { action: 'defer', reason: 'live_other_scope', convId, myConvOwned, foreignPort };
    }
    if (myConvOwned === true) {
      return { action: 'takeover', reason: 'authoritative_conv', convId, myConvOwned, foreignPort };
    }
    if (iframeMatchesMe && myConvOwned !== false) {
      return { action: 'takeover', reason: 'authoritative_iframe', convId, myConvOwned, foreignPort };
    }
    return { action: 'defer', reason: 'live_other_scope', convId, myConvOwned, foreignPort };
  }
  return { action: 'claim', reason: 'eligible', convId, myConvOwned, foreignPort };
}

export const DECK_DOM_VERSION = createHash('sha256')
  .update(pageMount.toString())
  .digest('hex')
  .slice(0, 12);

export function buildRuntimeBundle(owner = INSTANCE_TS, scope = 'local', options = {}) {
  const normScope = normalizeScope(scope);
  const webPort = Number(options?.webPort) || 0;
  const forceTakeover = Boolean(options?.forceTakeover);
  const takeoverReason = typeof options?.takeoverReason === 'string' ? options.takeoverReason : '';
  const expectedPrevOwner = Number(options?.expectedPrevOwner) || 0;
  const expectedPath = typeof options?.expectedPath === 'string' ? options.expectedPath : '';
  const scopeLeaseMs = Number.isFinite(options?.scopeLeaseMs) ? options.scopeLeaseMs : SCOPE_LEASE_MS;
  const functions = [fmtK, fmtColK, quotaColor, makeRingSvg, formatGroupTitle, resolveHeatmapNavPlacement, flattenSubagentsList, isSubagentComposerEl, resolveSubagentPaneInfo, synthesizeSubagentSnapshotFromNode, toView, pageMount, installRuntime].map(fn => fn.toString()).join('\n');
  const source = getHostSelectorsScript() + '\n' + getPresentationScript() + '\n' + getHeatmapRendererScript() + '\n' + getOpticalThemeScript() + '\n' + getOverviewRendererScript() + '\n' + getExtensionBusScript() + '\n' + DECK_DOM_VERSION + '\n' + functions;
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const code = `(()=>{const INSTANCE_TS=${Number(owner)};const SCOPE=${JSON.stringify(normScope)};const WEB_PORT=${webPort};const FORCE_TAKEOVER=${forceTakeover};const TAKEOVER_REASON=${JSON.stringify(takeoverReason)};const EXPECTED_PREV_OWNER=${expectedPrevOwner};const EXPECTED_PATH=${JSON.stringify(expectedPath)};const _d=globalThis.__agyPrismDeck;if(_d){if(_d.scope&&_d.scope!==SCOPE){const _ts=typeof _d.lastPingAt==='number'?_d.lastPingAt:(_d.__agyLegacyWatch?Math.max(_d.__agyLegacyObservedAt||0,_d.__agyLegacyPingAt||0):null);const _stale=typeof _ts==='number'&&(Date.now()-_ts>${scopeLeaseMs});let _allow=_stale;if(!_allow&&FORCE_TAKEOVER){if(EXPECTED_PREV_OWNER&&_d.owner!==EXPECTED_PREV_OWNER){_allow=false;}else if(TAKEOVER_REASON==='authoritative_conv'){_allow=!_d.ownsActiveConv&&(!EXPECTED_PATH||String(location.pathname||'').toLowerCase()===EXPECTED_PATH.toLowerCase());}else if(TAKEOVER_REASON==='authoritative_iframe'){const _vp=[],_ap=[];for(const _f of document.querySelectorAll('iframe[src^="plugin://agy-prism-ui--agy_prism_ui-"]')){const _m=/^plugin:\\/\\/agy-prism-ui--agy_prism_ui-(\\d+)\\//i.exec(_f.getAttribute('src')||_f.src||'');if(!_m)continue;const _p=Number(_m[1]);if(!_ap.includes(_p))_ap.push(_p);const _h=Boolean(_f.hidden||_f.getAttribute?.('aria-hidden')==='true'||_f.style?.display==='none'||_f.closest?.('[hidden],[aria-hidden="true"]'));if(!_h&&!_vp.includes(_p))_vp.push(_p);}const _ps=_vp.length?_vp:_ap;_allow=!_d.ownsActiveConv&&WEB_PORT>0&&_ps.length===1&&_ps[0]===WEB_PORT;}else if(!TAKEOVER_REASON){_allow=true;}}if(!_allow)return 'other_scope';}else if(_d.owner>INSTANCE_TS){return 'superseded';}}if(globalThis.__agyPrismDeck){try{globalThis.__agyPrismDeck.dispose();}catch{}}${getHostSelectorsScript()}\n${getPresentationScript()}\n${getHeatmapRendererScript()}\n${getOpticalThemeScript()}\n${getOverviewRendererScript()}\n${getExtensionBusScript()}\nconst {escapeHtml,html,rawHtml,safeSvg,setSafeHtml,formatTokens,appearance,formatReset,cacheView}=globalThis.__agyPrismPresentation;\nconst DECK_DOM_VERSION=${JSON.stringify(DECK_DOM_VERSION)};\n${functions}\nreturn installRuntime(INSTANCE_TS,${JSON.stringify(hash)},SCOPE,WEB_PORT,FORCE_TAKEOVER,${scopeLeaseMs});})()`;
  return { code, hash };
}

export { pageMount, toView, resolveHeatmapNavPlacement, isSubagentComposerEl, resolveSubagentPaneInfo };

export function startDeckInjector(inspect, options = {}) {
  const owner = options.instanceTs ?? INSTANCE_TS;
  const scope = normalizeScope(options.scope ?? getRuntimeScope());
  const scopeArg = JSON.stringify(scope);
  const webPort = Number(options.webPort) || 0;
  const hasConversation = typeof options.hasConversation === 'function' ? options.hasConversation : null;
  const scopeLeaseMs = Number.isFinite(options.scopeLeaseMs) ? options.scopeLeaseMs : SCOPE_LEASE_MS;
  const bundle = buildRuntimeBundle(owner, scope, { webPort, forceTakeover: false, scopeLeaseMs });
  const resolvePortFileFn = options.resolvePortFile || resolveCdpPortFile;
  const sockets = new Map();
  const rejectedTargets = new Map();
  const staleForeignPortsByTarget = new Map();
  const foreignIframeNoDeckSince = new Map();
  let cachedPages = [];
  let lastListAt = 0;
  let cachedPortInfo = options.portFile
    ? { path: options.portFile, source: options.portFileSource || 'explicit', at: Infinity }
    : { path: '', source: 'native', at: 0 };
  let lastErr = '';
  let stopped = false;
  let busy = false;
  let tickPromise = null;
  let activeUpdateKey = '';
  // 'unknown' until the first lookup; the sidebar explains 'missing' / 'unreachable' / 'wsl_nat'.
  let cdpState = 'unknown';
  let latestFooterModelText = '';
  let latestPort = '';
  let latestVersions = null;
  let latestExtReport = null;
  const logOnce = message => {
    if (lastErr !== message) { lastErr = message; console.error('[deck]', message); }
  };
  const retire = (entry, id) => {
    if (entry.closed) return;
    entry.closed = true;
    for (const callback of entry.pending.values()) callback(undefined);
    entry.pending.clear();
    try { entry.ws.close(); } catch {}
    if (sockets.get(id) === entry) sockets.delete(id);
  };
  const connect = async target => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const entry = { ws, pending: new Map(), nextId: 1, lastPayload: '', lastPath: '', timeouts: 0 };
    await new Promise((resolve, reject) => {
      const fail = message => { clearTimeout(timer); retire(entry, target.id); reject(new Error(message)); };
      const timer = setTimeout(() => fail('ws timeout'), 3000);
      ws.onopen = () => { clearTimeout(timer); resolve(); };
      ws.onerror = () => fail('ws error');
    });
    if (stopped) { retire(entry, target.id); throw new Error('injector stopped'); }
    ws.onmessage = event => {
      try {
        const message = JSON.parse(event.data);
        entry.timeouts = 0;
        const callback = entry.pending.get(message.id);
        if (callback) { entry.pending.delete(message.id); callback(message); }
      } catch (err) {
        debugCatch('deck', 'ws_onmessage_parse', err, target.id);
      }
    };
    ws.onclose = () => retire(entry, target.id);
    sockets.set(target.id, entry);
    return entry;
  };
  const evaluate = (entry, expression, id) => new Promise(resolve => {
    if (entry.ws.readyState !== 1) return resolve(undefined);
    const msgId = entry.nextId++;
    const timer = setTimeout(() => {
      entry.pending.delete(msgId);
      entry.timeouts = (entry.timeouts || 0) + 1;
      if (entry.timeouts >= 2 && id !== undefined) retire(entry, id);
      resolve(undefined);
    }, 3000);
    entry.pending.set(msgId, message => {
      clearTimeout(timer);
      entry.timeouts = 0;
      resolve(message?.result?.result?.value);
    });
    try { entry.ws.send(JSON.stringify({ id: msgId, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); }
    catch (err) { debugCatch('deck', 'ws_send', err, id); clearTimeout(timer); entry.pending.delete(msgId); resolve(undefined); }
  });
  const resolveActivePortInfo = async () => {
    if (options.portFile) return cachedPortInfo;
    const now = Date.now();
    if (cachedPortInfo.path && now - cachedPortInfo.at < 30_000) {
      return cachedPortInfo;
    }
    try {
      const info = await resolvePortFileFn();
      if (info?.path) {
        cachedPortInfo = { path: info.path, source: info.source || 'native', at: now };
        return cachedPortInfo;
      }
    } catch (err) {
      debugCatch('deck', 'resolve_port_file', err);
    }
    cachedPortInfo = { path: PORT_FILE, source: 'native', at: now };
    return cachedPortInfo;
  };
  const pages = async () => {
    if (cachedPages.length && Date.now() - lastListAt < 4000) return cachedPages;
    const portInfo = await resolveActivePortInfo();
    let port;
    try { port = readFileSync(portInfo.path || PORT_FILE, 'utf8').split(/\r?\n/)[0].trim(); latestPort = port; }
    catch {
      // Keep the 30s negative-cache TTL on cachedPortInfo.at so WSL/SSH doesn't rescan
      // every second while CDP is unavailable.
      cdpState = portInfo.source === 'ssh-headless' ? 'ssh_headless' : 'missing';
      latestPort = '';
      logOnce(
        cdpState === 'ssh_headless'
          ? 'Headless SSH session detected; desktop CDP port is on the local client machine'
          : 'DevToolsActivePort not found',
      );
      return [];
    }
    let response;
    let targets;
    try {
      response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
    } catch (error) {
      cdpState = portInfo.source === 'wsl-windows' ? 'wsl_nat' : 'unreachable';
      logOnce(
        cdpState === 'wsl_nat'
          ? 'Windows CDP unreachable from WSL (enable networkingMode=mirrored in .wslconfig): ' + error.message
          : 'CDP list failed: ' + error.message,
      );
      if (lastListAt > 0 && Date.now() - lastListAt > 15000) {
        cachedPages = [];
        for (const [id, entry] of [...sockets]) retire(entry, id);
      }
      return [];
    }
    try {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      targets = await response.json();
    } catch (error) {
      // Endpoint was reachable over TCP/HTTP, so never misdiagnose HTTP/JSON errors as WSL NAT.
      cdpState = 'unreachable';
      logOnce('CDP list failed: ' + error.message);
      if (lastListAt > 0 && Date.now() - lastListAt > 15000) {
        cachedPages = [];
        for (const [id, entry] of [...sockets]) retire(entry, id);
      }
      return [];
    }
    const rawTargets = Array.isArray(targets) ? targets : [];
    const rawIds = new Set(rawTargets.map(t => t?.id).filter(Boolean));
    cachedPages = filterTargetsForScope(rawTargets, scope);
    lastListAt = Date.now();
    cdpState = (portInfo.source === 'ssh-headless' && cachedPages.length === 0) ? 'ssh_headless' : 'ok';
    const ids = new Set(cachedPages.map(t => t.id));
    const departing = [];
    for (const [id, entry] of [...sockets]) {
      if (!ids.has(id)) {
        if (rawIds.has(id)) {
          // Target is still open but transitioned out of this scope: dispose our runtime
          // cleanly before retiring the socket so the newly eligible sidecar isn't stranded.
          departing.push((async () => {
            try {
              await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id);
            } finally {
              retire(entry, id);
            }
          })());
        } else {
          retire(entry, id);
        }
      }
    }
    if (departing.length > 0) await Promise.all(departing);
    for (const id of rejectedTargets.keys()) if (!ids.has(id)) rejectedTargets.delete(id);
    for (const id of staleForeignPortsByTarget.keys()) if (!ids.has(id)) staleForeignPortsByTarget.delete(id);
    for (const key of foreignIframeNoDeckSince.keys()) {
      const targetId = key.split(':')[0];
      if (!ids.has(targetId)) foreignIframeNoDeckSince.delete(key);
    }
    return cachedPages;
  };
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    await Promise.all([...sockets].map(async ([id, entry]) => {
      try { await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id); }
      finally { retire(entry, id); }
    }));
  };
  const supersede = async () => {
    await stop();
    (options.onSuperseded || (() => process.exit(0)))();
  };
  const targetPathname = (url) => {
    try { return new URL(url).pathname; } catch { return String(url || ''); }
  };
  const rejectOtherScope = (entry, target, livePath = '') => {
    const id = typeof target === 'string' ? target : target?.id;
    if (id) {
      const targetUrl = typeof target === 'object' ? (target?.url || '') : '';
      rejectedTargets.set(id, {
        until: Date.now() + OTHER_SCOPE_BACKOFF_MS,
        listAt: lastListAt,
        path: livePath || targetPathname(targetUrl),
        title: typeof target === 'object' ? (target?.title || '') : '',
      });
    }
    retire(entry, id);
  };
  const disposeOwnedRuntime = async (entry, id) => {
    try {
      await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id);
    } catch (err) {
      debugCatch('deck', 'dispose_owned_runtime', err, id);
    }
  };
  const isScopeConflict = (res) => res === 'other_scope' || res === 'stale_scope';
  const tick = () => {
    if (busy || stopped) return tickPromise || Promise.resolve();
    busy = true;
    const run = (async () => {
      try {
        for (const target of await pages()) {
          if (stopped) break;
          const rejected = rejectedTargets.get(target.id);
          if (rejected) {
            const listRefreshed = lastListAt > rejected.listAt;
            const sameTargetState = !listRefreshed || (rejected.path === targetPathname(target.url || '') && rejected.title === (target.title || ''));
            if (sameTargetState && Date.now() < rejected.until) continue;
            rejectedTargets.delete(target.id);
          }
          try {
            const entry = sockets.get(target.id) || await connect(target);
            let state = await evaluate(entry, `globalThis.__agyPrismDeck?.readState(${owner},${scopeArg})??null`, target.id);
            if (state === undefined || stopped) continue;
            if (state === 'superseded') return await supersede();
            if (state?.owner === owner) {
              if (state.versions) latestVersions = state.versions;
              if ('extReport' in state) latestExtReport = state.extReport;
            }

            let installCode = bundle.code;
            const getTargetStalePorts = () => {
              let set = staleForeignPortsByTarget.get(target.id);
              if (!set) {
                set = new Set();
                staleForeignPortsByTarget.set(target.id, set);
              }
              return set;
            };
            const clearNoDeckMarkers = () => {
              const prefix = `${target.id}:`;
              for (const k of foreignIframeNoDeckSince.keys()) {
                if (k.startsWith(prefix)) foreignIframeNoDeckSince.delete(k);
              }
            };
            const evaluateProbeDecision = (probe) => {
              const targetStalePorts = staleForeignPortsByTarget.get(target.id) || null;
              if (probe.hasDeck) {
                clearNoDeckMarkers();
                if (targetStalePorts && probe.deckWebPort > 0 && probe.deckScope && normalizeScope(probe.deckScope) !== scope) {
                  const isAlive = !probe.deckHasLease || (typeof probe.deckLeaseAgeMs === 'number' && probe.deckLeaseAgeMs <= scopeLeaseMs);
                  if (isAlive) targetStalePorts.delete(probe.deckWebPort);
                }
              }
              let decision = evaluatePageOwnership(probe, {
                scope,
                webPort,
                targetTitle: target.title,
                hasConversation,
                scopeLeaseMs,
                staleForeignPorts: targetStalePorts,
              });
              if (decision.action === 'yield' && decision.reason === 'foreign_iframe' && !probe.hasDeck && decision.foreignPort > 0) {
                const key = `${target.id}:${decision.foreignPort}`;
                const now = Date.now();
                const firstSeen = foreignIframeNoDeckSince.get(key) ?? now;
                if (!foreignIframeNoDeckSince.has(key)) foreignIframeNoDeckSince.set(key, firstSeen);
                if (now - firstSeen > scopeLeaseMs) {
                  foreignIframeNoDeckSince.delete(key);
                  getTargetStalePorts().add(decision.foreignPort);
                  decision = evaluatePageOwnership(probe, {
                    scope,
                    webPort,
                    targetTitle: target.title,
                    hasConversation,
                    scopeLeaseMs,
                    staleForeignPorts: staleForeignPortsByTarget.get(target.id),
                  });
                }
              }
              return decision;
            };

            if (state === 'other_scope' || state === 'stale_scope') {
              const probe = await evaluate(entry, PAGE_OWNERSHIP_PROBE_EXPR, target.id);
              if (stopped) continue;
              if (probe && typeof probe === 'object') {
                const decision = evaluateProbeDecision(probe);
                if (decision.action === 'yield' || decision.action === 'defer') {
                  rejectOtherScope(entry, target, probe.path || '');
                  continue;
                }
                if (decision.action === 'takeover') {
                  if (decision.reason === 'authoritative_conv' || decision.reason === 'authoritative_iframe') {
                    installCode = buildRuntimeBundle(owner, scope, {
                      webPort,
                      forceTakeover: true,
                      takeoverReason: decision.reason,
                      expectedPrevOwner: probe.deckOwner,
                      expectedPath: probe.path || '',
                      scopeLeaseMs,
                    }).code;
                  } else {
                    installCode = bundle.code;
                  }
                }
                if (webPort > 0 && Array.isArray(probe.pluginPorts) && (decision.reason === 'stale_lease' || decision.reason === 'stale_foreign_iframe')) {
                  const staleSet = getTargetStalePorts();
                  for (const p of probe.pluginPorts) {
                    if (p !== webPort) staleSet.add(p);
                  }
                }
              } else if (state === 'other_scope') {
                rejectOtherScope(entry, target);
                continue;
              } else {
                continue;
              }
            } else if (!state && (webPort > 0 || hasConversation)) {
              const probe = await evaluate(entry, PAGE_OWNERSHIP_PROBE_EXPR, target.id);
              if (stopped) continue;
              if (probe === undefined) continue;
              if (probe && typeof probe === 'object') {
                const decision = evaluateProbeDecision(probe);
                if (decision.action === 'yield' || decision.action === 'defer') {
                  rejectOtherScope(entry, target, probe.path || '');
                  continue;
                }
                if (decision.action === 'takeover' && (decision.reason === 'authoritative_conv' || decision.reason === 'authoritative_iframe')) {
                  installCode = buildRuntimeBundle(owner, scope, {
                    webPort,
                    forceTakeover: true,
                    takeoverReason: decision.reason,
                    expectedPrevOwner: probe.deckOwner,
                    expectedPath: probe.path || '',
                    scopeLeaseMs,
                  }).code;
                }
                if (webPort > 0 && Array.isArray(probe.pluginPorts) && (decision.reason === 'stale_lease' || decision.reason === 'stale_foreign_iframe')) {
                  const staleSet = getTargetStalePorts();
                  for (const p of probe.pluginPorts) {
                    if (p !== webPort) staleSet.add(p);
                  }
                }
              }
            }

            if (state?.owner !== owner || state.hash !== bundle.hash) {
              const installed = await evaluate(entry, installCode, target.id);
              if (isScopeConflict(installed)) { rejectOtherScope(entry, target); continue; }
              if (installed === 'superseded') return await supersede();
              if (!installed || stopped) continue;
              entry.lastPayload = '';
              entry.lastHeatmapSig = '';
              state = await evaluate(entry, `globalThis.__agyPrismDeck?.readState(${owner},${scopeArg})??null`, target.id);
            }
            if (isScopeConflict(state)) { rejectOtherScope(entry, target); continue; }
            if (state === 'superseded') return await supersede();
            if (state?.owner === owner) {
              if (state.versions) latestVersions = state.versions;
              if ('extReport' in state) latestExtReport = state.extReport;
            }
            if (state?.owner === owner && (webPort > 0 || (scope !== 'local' && hasConversation))) {
              const rawPorts = Array.isArray(state.pluginIframePorts)
                ? [...new Set(state.pluginIframePorts.map(Number).filter(p => Number.isFinite(p) && p > 0))]
                : [];
              const targetStalePorts = staleForeignPortsByTarget.get(target.id);
              const activePorts = targetStalePorts
                ? rawPorts.filter(p => p === webPort || !targetStalePorts.has(p))
                : rawPorts;
              const uniquePort = activePorts.length === 1 ? activePorts[0] : 0;
              const iframeMatchesMe = webPort > 0 && uniquePort === webPort;
              const activeConvId = extractConvIdFromPath(state.path || '');
              const ownsActiveConvNow = Boolean(activeConvId && hasConversation && hasConversation(activeConvId));
              const iframeMatchesOther = webPort > 0 && uniquePort > 0 && uniquePort !== webPort && !ownsActiveConvNow;
              const targetRemoteScope = detectTargetRemoteScope(target.title);
              const unownedUnmarkedRemote = Boolean(
                scope !== 'local' && !targetRemoteScope && !iframeMatchesMe && activeConvId && hasConversation && !hasConversation(activeConvId),
              );
              if (iframeMatchesOther || unownedUnmarkedRemote) {
                await disposeOwnedRuntime(entry, target.id);
                rejectOtherScope(entry, target, state.path || '');
                continue;
              }
            }
            if (typeof options.updateSettings === 'function' && state?.owner === owner && state.pendingSettingsPatch) {
              const saved = options.updateSettings(state.pendingSettingsPatch);
              const savedPayload = JSON.stringify(saved);
              if (!stopped) {
                const ackArg = Number.isFinite(state.settingsPatchSeq) ? `${state.settingsPatchSeq}` : 'null';
                const appliedOpt = await evaluate(entry, `globalThis.__agyPrismDeck?.applyOptical(${savedPayload},${owner},${ackArg},${scopeArg})??false`, target.id);
                if (isScopeConflict(appliedOpt)) { rejectOtherScope(entry, target); continue; }
                if (appliedOpt === 'superseded') return await supersede();
                if (appliedOpt) entry.lastOpticalPayload = savedPayload;
              }
            } else if (typeof options.getPrefs === 'function' && state?.owner === owner) {
              const prefs = options.getPrefs();
              const prefsPayload = JSON.stringify(prefs);
              if ((state.needOpticalPrefs || entry.lastOpticalPayload !== prefsPayload) && !stopped) {
                const appliedOpt = await evaluate(entry, `globalThis.__agyPrismDeck?.applyOptical(${prefsPayload},${owner},null,${scopeArg})??false`, target.id);
                if (isScopeConflict(appliedOpt)) { rejectOtherScope(entry, target); continue; }
                if (appliedOpt === 'superseded') return await supersede();
                if (appliedOpt) entry.lastOpticalPayload = prefsPayload;
              }
            }
            if (typeof options.runUpdateAction === 'function' && state?.owner === owner && state.pendingUpdateAction) {
              const act = state.pendingUpdateAction;
              const updateKey = `${state.runtimeId ?? 0}:${act.seq}`;
              if (updateKey !== activeUpdateKey) {
                activeUpdateKey = updateKey;
                void Promise.resolve(options.runUpdateAction(act)).catch(err => {
                  logOnce('update action failed: ' + (err?.message || err));
                });
              }
              if (typeof options.getUpdateStatus === 'function' && !stopped) {
                const updPayload = JSON.stringify(options.getUpdateStatus());
                const ackArg = Number.isFinite(state.updateActionSeq) ? `${state.updateActionSeq}` : 'null';
                const appliedUpd = await evaluate(entry, `globalThis.__agyPrismDeck?.applyUpdateStatus(${updPayload},${owner},${ackArg},${scopeArg})??false`, target.id);
                if (isScopeConflict(appliedUpd)) { rejectOtherScope(entry, target); continue; }
                if (appliedUpd === 'superseded') return await supersede();
                if (appliedUpd) entry.lastUpdatePayload = updPayload;
              }
            } else if (typeof options.getUpdateStatus === 'function' && state?.owner === owner) {
              const updPayload = JSON.stringify(options.getUpdateStatus());
              if ((state.needUpdateStatus || entry.lastUpdatePayload !== updPayload) && !stopped) {
                const appliedUpd = await evaluate(entry, `globalThis.__agyPrismDeck?.applyUpdateStatus(${updPayload},${owner},null,${scopeArg})??false`, target.id);
                if (isScopeConflict(appliedUpd)) { rejectOtherScope(entry, target); continue; }
                if (appliedUpd === 'superseded') return await supersede();
                if (appliedUpd) entry.lastUpdatePayload = updPayload;
              }
            }
            if (typeof options.getDevState === 'function' && state?.owner === owner) {
              const devState = options.getDevState();
              const devPayload = JSON.stringify(devState);
              if ((state.needDevState || entry.lastDevPayload !== devPayload) && !stopped) {
                const appliedDev = await evaluate(entry, `globalThis.__agyPrismDeck?.applyDevConfig(${JSON.stringify(devState.config)},${JSON.stringify(devState.customCss || '')},${owner},${scopeArg})??false`, target.id);
                if (isScopeConflict(appliedDev)) { rejectOtherScope(entry, target); continue; }
                if (appliedDev === 'superseded') return await supersede();
                if (appliedDev) entry.lastDevPayload = devPayload;
              }
            }
            if (typeof options.getDevExtensions === 'function' && state?.owner === owner) {
              const extPayload = options.getDevExtensions();
              const extSig = String(extPayload?.hash || '');
              if ((state.needDevExt || entry.lastExtHash !== extSig) && !stopped) {
                const appliedExt = await evaluate(entry, `globalThis.__agyPrismDeck?.applyDevExtensions(${JSON.stringify(extPayload)},${owner},${scopeArg})??false`, target.id);
                if (isScopeConflict(appliedExt)) { rejectOtherScope(entry, target); continue; }
                if (appliedExt === 'superseded') return await supersede();
                if (appliedExt) {
                  entry.lastExtHash = extSig;
                  const nextState = await evaluate(entry, `globalThis.__agyPrismDeck?.readState(${owner},${scopeArg})??null`, target.id);
                  if (nextState && typeof nextState === 'object') {
                    if (nextState.versions) latestVersions = nextState.versions;
                    if ('extReport' in nextState) latestExtReport = nextState.extReport;
                  }
                }
              }
            }
            if (typeof options.getHeatmap === 'function' && state?.owner === owner && state.heatmapWantData) {
              const reqForceSeq = Number(state.heatmapForceSeq) || 0;
              const hm = await options.getHeatmap(!!state.heatmapForceRefresh);
              if (hm && !stopped) {
                const hmSig = `${hm.generatedAt || 0}:${hm.scanning ? 1 : 0}`;
                if (state.heatmapNeedsInitial || entry.lastHeatmapSig !== hmSig) {
                  const appliedHm = await evaluate(entry, `globalThis.__agyPrismDeck?.applyHeatmap(${JSON.stringify(hm)},${owner},${scopeArg},${reqForceSeq})??false`, target.id);
                  if (isScopeConflict(appliedHm)) { rejectOtherScope(entry, target); continue; }
                  if (appliedHm === 'superseded') return await supersede();
                  if (appliedHm) entry.lastHeatmapSig = hmSig;
                } else {
                  const ackedHm = await evaluate(entry, `globalThis.__agyPrismDeck?.ackHeatmapPoll(${owner},${reqForceSeq},${Boolean(hm.scanning)},${scopeArg})??false`, target.id);
                  if (isScopeConflict(ackedHm)) { rejectOtherScope(entry, target); continue; }
                  if (ackedHm === 'superseded') return await supersede();
                }
              }
            }
            if (state?.owner !== owner || !state.path) continue;
            if (entry.lastPath && entry.lastPath !== state.path) {
              entry.lastPayload = '';
              entry.lastPath = '';
              entry.lastSubagentPayload = '';
              entry.lastSubagentConvId = '';
            }
            if (state.hasFooter === false) continue;
            if (typeof state.footerModelText === 'string') latestFooterModelText = state.footerModelText;
            const convId = extractConvIdFromPath(state.path);
            const ownsConv = Boolean(convId && hasConversation && hasConversation(convId));
            const data = await inspect(convId, true);
            if (!data || data.error || stopped) continue;
            const payload = JSON.stringify(data);
            if (state.needsData || entry.lastPayload !== payload || entry.lastPath !== state.path) {
              const applied = await evaluate(entry, `globalThis.__agyPrismDeck?.apply(${payload},${JSON.stringify(state.path)},${owner},${scopeArg},${ownsConv})??false`, target.id);
              if (isScopeConflict(applied)) { rejectOtherScope(entry, target); continue; }
              if (applied === 'superseded') return await supersede();
              if (applied) { entry.lastPayload = payload; entry.lastPath = state.path; }
              else entry.lastPayload = '';
            }
            const subPaneId = typeof state.subagentPaneConvId === 'string' ? state.subagentPaneConvId : '';
            if (state.hasSubagentFooter && subPaneId && !stopped) {
              const subData = await inspect(subPaneId, true, { trackActive: false });
              if (subData && !subData.error && !stopped) {
                const subPayload = JSON.stringify(subData);
                if (entry.lastSubagentPayload !== subPayload || entry.lastSubagentConvId !== subPaneId) {
                  const appliedSub = await evaluate(entry, `globalThis.__agyPrismDeck?.applySubagent(${subPayload},${JSON.stringify(subPaneId)},${JSON.stringify(state.path)},${owner},${scopeArg})??false`, target.id);
                  if (isScopeConflict(appliedSub)) { rejectOtherScope(entry, target); continue; }
                  if (appliedSub === 'superseded') return await supersede();
                  if (appliedSub) { entry.lastSubagentPayload = subPayload; entry.lastSubagentConvId = subPaneId; }
                  else { entry.lastSubagentPayload = ''; entry.lastSubagentConvId = ''; }
                }
              }
            } else {
              entry.lastSubagentPayload = '';
              entry.lastSubagentConvId = '';
            }
            rejectedTargets.delete(target.id);
            lastErr = '';
          } catch (error) {
            const entry = sockets.get(target.id);
            if (entry) retire(entry, target.id);
            logOnce('page ' + target.id + ': ' + error.message);
          }
        }
      } finally {
        busy = false;
        if (tickPromise === run) tickPromise = null;
      }
    })();
    tickPromise = run;
    return run;
  };
  const reinject = async () => {
    if (stopped) return { ok: false, reason: 'stopped' };
    if (tickPromise) {
      await Promise.race([tickPromise, new Promise(r => setTimeout(r, 3000))]).catch(() => {});
    }
    if (stopped) return { ok: false, reason: 'stopped' };
    await Promise.all([...sockets].map(async ([id, entry]) => {
      try { await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id); }
      catch {}
      entry.lastPayload = '';
      entry.lastPath = '';
      entry.lastSubagentPayload = '';
      entry.lastSubagentConvId = '';
      entry.lastOpticalPayload = '';
      entry.lastUpdatePayload = '';
      entry.lastDevPayload = '';
      entry.lastExtHash = '';
    }));
    lastListAt = 0;
    await tick();
    return { ok: true, connectedTargets: sockets.size };
  };
  const diagnostics = () => ({
    cdpState,
    scope,
    port: latestPort,
    connectedTargets: sockets.size,
    totalPages: cachedPages.length,
    lastErr,
    versions: latestVersions,
    extReport: latestExtReport,
  });
  const navigateToConversation = async (convId, sourceConvId = '') => {
    if (stopped || typeof convId !== 'string') return false;
    const id = convId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return false;
    const src = typeof sourceConvId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sourceConvId.trim())
      ? sourceConvId.trim().toLowerCase()
      : '';
    const liveSockets = [...sockets].filter(([, entry]) => !entry.closed && entry.ws.readyState === 1);
    if (liveSockets.length === 0) return false;

    const probed = await Promise.all(liveSockets.map(async ([targetId, entry]) => {
      const info = await evaluate(
        entry,
        `(() => ({ path: String(location.pathname || ''), focused: typeof document.hasFocus === 'function' ? Boolean(document.hasFocus()) : false, hasDeck: Boolean(globalThis.__agyPrismDeck), scope: globalThis.__agyPrismDeck?.scope || '' }))()`,
        targetId,
      );
      return { targetId, entry, info };
    }));
    const ready = probed.filter(p => p.info && p.info.hasDeck && (!p.info.scope || p.info.scope === scope));
    if (ready.length === 0) return false;

    let chosen = null;
    if (src) {
      const matching = ready.filter(p => String(p.info.path || '').toLowerCase() === `/c/${src}`);
      if (matching.length === 1) chosen = matching[0];
      else if (matching.length > 1) chosen = matching.find(p => p.info.focused) || null;
      if (!chosen) return false;
    } else if (ready.length === 1) {
      chosen = ready[0];
    } else {
      const focused = ready.filter(p => p.info.focused);
      if (focused.length === 1) chosen = focused[0];
      else return false;
    }

    const ok = await evaluate(
      chosen.entry,
      `(() => { const d = globalThis.__agyPrismDeck; if (!d || d.owner !== ${owner} || (d.scope && d.scope !== ${scopeArg})) return false; return Boolean(d.navigateToConversation?.(${JSON.stringify(id)})); })()`,
      chosen.targetId,
    );
    return Boolean(ok);
  };
  const timer = setInterval(tick, INTERVAL_MS);
  console.log('[deck] injector started, scope:', scope, 'port file:', options.portFile || PORT_FILE);
  return { tick, stop, reinject, diagnostics, navigateToConversation, status: () => cdpState, selectedModelText: () => latestFooterModelText };
}
