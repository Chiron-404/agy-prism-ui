// Composer footer Prism Lens Shadow DOM mount, popovers, overflow arbitration, and live updates.
// Serialized into the Electron renderer by deck_injector.mjs (buildRuntimeBundle).
import { createHash } from 'node:crypto';
import { createPresentation } from '../ui.mjs';
import { buildDeckLensCss } from './lens_styles.mjs';

const _nodePresentation = createPresentation();
const { escapeHtml, html, rawHtml, safeSvg, setSafeHtml } = _nodePresentation;

export function isOverviewPanelVisible(el) {
  if (!el) return false;
  let cur = el;
  for (let d = 0; d < 16 && cur && (cur.nodeType == null || cur.nodeType === 1); d++) {
    if (cur.hidden || cur.getAttribute?.('aria-hidden') === 'true') return false;
    if (typeof getComputedStyle === 'function') {
      const cs = getComputedStyle(cur);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse')) return false;
    }
    cur = cur.parentElement;
  }
  if (typeof el.getClientRects === 'function' && typeof getComputedStyle === 'function') {
    const docRect = document.documentElement?.getBoundingClientRect?.();
    if (docRect && (docRect.width > 0 || docRect.height > 0) && el.getClientRects().length === 0) return false;
  }
  return true;
}

export function pageMount(d, mountOpts = {}) {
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
  const overviewToggleSel = HS.overviewToggle || '[data-testid="toggle-overview-panel"]';
  const overviewPanelSel = HS.overviewPanel || '[data-testid="overview-panel"]';
  const hostId = mountOpts.hostId || 'agy-prism-host';
  const cleanupKey = mountOpts.cleanupKey || '__agyPrismCleanup';
  const isSubagentHost = hostId === 'agy-prism-subagent-host';
  const footerLeft = mountOpts.footerLeft || document.querySelector(footerLeftSel);
  if (!footerLeft) {
    window[cleanupKey]?.();
    return 'no-footer';
  }
  const presentation = globalThis.__agyPrismPresentation || (typeof _nodePresentation !== 'undefined' ? _nodePresentation : null);
  const setData = (el, k, v) => { if (el?.dataset && el.dataset[k] !== v) el.dataset[k] = v; };
  const setAttr = (el, k, v) => { if (el && el.getAttribute(k) !== v) el.setAttribute(k, v); };
  const delAttr = (el, k) => { if (el && el.hasAttribute(k)) el.removeAttribute(k); };
  const setStyle = (el, p, v) => { if (el && el.style[p] !== v) el.style[p] = v; };
  const toggleCls = (el, c, on) => { if (el && el.classList.contains(c) !== Boolean(on)) el.classList.toggle(c, Boolean(on)); };

  const release = (node) => {
    if (!node) return;
    if (node._leavingEls) {
      for (const el of node._leavingEls) {
        if (el?._leaving) {
          try { el._leaving.cancel(); } catch {}
          el._leaving = null;
        }
      }
      node._leavingEls.clear();
    }
    for (const el of node.querySelectorAll?.('[data-el]') || []) {
      if (el?._leaving) {
        try { el._leaving.cancel(); } catch {}
        el._leaving = null;
      }
    }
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
    node._onOutsideClick = null;
    node._onOutsidePointerDown = null;
    node._onEscape = null;
    node._onResize = null;
    node._modelObserver?.disconnect();
    node._modelObserver = null;
    node._resizeObserver?.disconnect();
    node._resizeObserver = null;
    node._tipDispose?.();
    node._tipDispose = null;
    if (node._layoutRaf) cancelAnimationFrame(node._layoutRaf);
    node._layoutRaf = 0;
    node._layoutForce = false;
    node._layoutSig = '';
    node._layoutFooter = null;
    node._heightKey = '';
    node._turboTarget?.removeAttribute('data-deck-turbo-collapsed');
    node._turboTarget = null;
    const classes = ['dk-fl-squeezed', 'dk-model-squeezed', 'dk-model-squeezed-hard', 'dk-squeeze-box', 'dk-squeeze-item'];
    for (const footer of new Set([node._observedFooterLeft, footerLeft])) {
      if (!footer) continue;
      for (const element of [footer, ...footer.querySelectorAll(classes.map(c => '.' + c).join(','))]) element.classList.remove(...classes);
    }
    node._observedFooterLeft = null;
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
      <style>${buildDeckLensCss(presentation.OPTICAL_TOOLTIP_CSS || '')}</style>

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
        pinned.querySelector('.dk-pill')?.setAttribute('aria-expanded', 'false');
      }
      root._pinnedGroup = null;
      root.removeAttribute('data-pinned');
      syncElevation(false);
    };
    root._closePinned = closePinned;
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
    const openOverviewFromCtx = (event) => {
      event.stopPropagation();
      const fromSubagent = isSubagentHost || root.getRootNode?.()?.host?.id === 'agy-prism-subagent-host';
      const opened = fromSubagent
        ? globalThis.__agyPrismDeck?.openOverviewTelemetry?.({ forceOpen: true, sourcePane: 'subagent' })
        : globalThis.__agyPrismDeck?.openOverviewTelemetry?.({ forceOpen: true });
      if (!opened) return;
      const ctxGrp = root.querySelector('[data-el="grpCtx"]');
      closePinned(true);
      if (ctxGrp) {
        ctxGrp.dataset.dismissed = 'true';
        ctxGrp.querySelector('.dk-pill')?.setAttribute('aria-expanded', 'false');
      }
      syncElevation(false);
    };
    const openOverviewBtn = root.querySelector('[data-el="btnOpenOverview"]');
    openOverviewBtn?.addEventListener('click', openOverviewFromCtx);
    const ctxPill = root.querySelector('[data-el="grpCtx"] .dk-pill');
    ctxPill?.addEventListener('dblclick', openOverviewFromCtx);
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
    root._closePinned?.(false);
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
  const hideOpenOverview = !(document.querySelector(overviewToggleSel) || isOverviewPanelVisible(document.querySelector(overviewPanelSel)));
  if (openOverviewBtn && openOverviewBtn.hidden !== hideOpenOverview) openOverviewBtn.hidden = hideOpenOverview;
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
        root._closePinned?.(false);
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
      root._leavingEls?.delete(el);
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
      (root._leavingEls || (root._leavingEls = new Set())).add(el);
      out.onfinish = () => { root._leavingEls?.delete(el); el._leaving = null; el.hidden = true; out.cancel(); if (root.isConnected) root._scheduleLayout?.(true); };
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
      const extHtml = extLenses.map(l => {
        try { return String(l.render(d, { escapeHtml }) || ''); }
        catch { return ''; }
      }).join('');
      if (extLensesEl.innerHTML !== extHtml) extLensesEl.innerHTML = extHtml;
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

export const DECK_DOM_VERSION = createHash('sha256')
  .update(`${buildDeckLensCss.toString()}\n${isOverviewPanelVisible.toString()}\n${pageMount.toString()}`)
  .digest('hex')
  .slice(0, 12);
