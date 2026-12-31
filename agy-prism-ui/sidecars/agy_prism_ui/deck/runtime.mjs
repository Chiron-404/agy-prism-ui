// In-page Electron renderer runtime: polling, subagent panes, Overview Telemetry, Insights chrome, and heartbeat lease.
// Serialized into the Electron renderer by deck_injector.mjs (buildRuntimeBundle).
import { createPresentation } from '../ui.mjs';
import {
  isSubagentComposerEl,
  resolveSubagentPaneInfo,
  synthesizeSubagentSnapshotFromNode,
} from './subagent_pane.mjs';
import { toView } from './view_model.mjs';
import { pageMount, isOverviewPanelVisible, DECK_DOM_VERSION } from './page_mount.mjs';
import { createPdfMeasureTextGuard } from './pdf_perf.mjs';

const { html, safeSvg, setSafeHtml } = createPresentation();

export function installRuntime(owner, hash, scope = 'local', webPort = 0, forceTakeover = false, scopeLeaseMs = 15000) {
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
    if (rawCache) {
      const parsed = JSON.parse(rawCache);
      const isValidBucket = (b) => {
        if (!b || typeof b !== 'object') return false;
        const days = b.weeks52?.days;
        if (days !== undefined && (!Array.isArray(days) || !days.every(d => d && typeof d === 'object' && typeof d.d === 'string'))) return false;
        const l14 = b.last14Days;
        if (l14 !== undefined && (!Array.isArray(l14) || !l14.every(d => d && typeof d === 'object'))) return false;
        const mon = b.monthly;
        if (mon !== undefined && (!Array.isArray(mon) || !mon.every(m => m && typeof m === 'object'))) return false;
        return true;
      };
      if (parsed && typeof parsed === 'object' && parsed.sources && typeof parsed.sources === 'object'
        && Object.values(parsed.sources).every(b => b == null || isValidBucket(b))) {
        heatmapData = parsed;
      } else {
        try { localStorage.removeItem('agyPrismUi.hmCacheV1'); } catch {}
      }
    }
  } catch {
    try { localStorage.removeItem('agyPrismUi.hmCacheV1'); } catch {}
  }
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
  let overviewNavToken = 0;
  let overviewPendingToken = 0;
  let overviewPendingPath = '';
  let overviewOwnerPath = '';
  let overviewOpeningAt = 0;
  let overviewSourcePane = 'main';
  let overviewTargetSubagentId = '';
  let overviewScrollRaf = 0;
  let overviewOpenRaf = 0;
  let overviewOpenTimer = 0;
  let homeAttachRaf = 0;
  let homeAttachTimer = 0;
  let lastOverviewHost = null;
  let lastHomeHost = null;
  let lastPageHost = null;
  let cachedNavParent = null;
  let cachedAnchorRow = null;
  let cachedNavAuthoritative = false;
  let cachedSidePanelRoot = null;
  let cachedSidePanelScroller = null;
  let pdfMeasureGuard = null;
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
      const subCandidate = all.length > 1 ? all[1] : null;
      return {
        mainFooterLeft: all[0] || null,
        subagentFooterLeft: isOverviewPanelVisible(subCandidate) ? subCandidate : null,
      };
    }
    let mainFooterLeft = null;
    let subagentFooterLeft = null;
    for (const fl of all) {
      if (isSubagentComposerEl(fl)) {
        if (!subagentFooterLeft && isOverviewPanelVisible(fl)) subagentFooterLeft = fl;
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

  const resolveActiveSubagentData = (subagentFooterLeft) => {
    if (!subagentFooterLeft) return { convId: '', sourceData: null, paneInfo: null, matched: null, parentId: '' };
    const parentId = currentParentConvId();
    const activeParentData = (data && dataPath === location.pathname) ? data : null;
    const paneInfo = resolveSubagentPaneInfo(subagentFooterLeft, activeParentData?.subagents, parentId);
    const matched = paneInfo.matchedAgent;
    const resolvedId = paneInfo.convId || '';
    const liveData = (resolvedId && subagentData && subagentConvId === resolvedId) ? subagentData : null;
    const sourceData = liveData || (matched ? synthesizeSubagentSnapshotFromNode(matched, activeParentData, parentId) : null);
    return { convId: resolvedId, sourceData, paneInfo, matched, parentId };
  };

  const mountSubagentPane = (subagentFooterLeft) => {
    if (!subagentFooterLeft) {
      window.__agyPrismSubagentCleanup?.();
      return;
    }
    const { convId: resolvedId, sourceData, paneInfo, matched, parentId } = resolveActiveSubagentData(subagentFooterLeft);
    if (resolvedId && subagentConvId !== resolvedId) {
      subagentData = null;
      subagentConvId = resolvedId;
    }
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
    if ((overviewPendingToken && location.pathname !== overviewPendingPath) || (overviewOwnerPath && location.pathname !== overviewOwnerPath)) {
      overviewPendingToken = 0;
      overviewPendingPath = '';
      overviewOwnerPath = '';
      overviewExpanded = false;
      overviewSourcePane = 'main';
      overviewTargetSubagentId = '';
    }
    const ovUi = globalThis.__agyPrismOverviewUI;
    if (!ovUi) return;
    const ovPanel = document.querySelector(overviewPanelSel);
    if (isOverviewPanelVisible(ovPanel)) {
      overviewOpeningAt = 0;
    }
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
    let activeData = (data && dataPath === location.pathname) ? data : null;
    let footerModelText = readFooterModelText();
    let overviewConvPath = location.pathname;
    if (overviewSourcePane === 'subagent') {
      const { subagentFooterLeft } = locateComposerFooters();
      const subInfo = resolveActiveSubagentData(subagentFooterLeft);
      if (subagentFooterLeft && isOverviewPanelVisible(subagentFooterLeft) && subInfo.sourceData && (!overviewTargetSubagentId || subInfo.convId === overviewTargetSubagentId)) {
        activeData = subInfo.sourceData;
        const effectiveSubId = subInfo.convId || overviewTargetSubagentId || '';
        overviewConvPath = effectiveSubId ? ('/c/' + effectiveSubId) : (location.pathname + '#subagent');
        let subText = '';
        for (const child of subagentFooterLeft.children) {
          if (child.id !== 'agy-prism-host' && child.id !== 'agy-prism-subagent-host' && child.textContent) {
            subText += ' ' + child.textContent.trim();
          }
        }
        footerModelText = subText.trim() || footerModelText;
      } else {
        overviewSourcePane = 'main';
        overviewTargetSubagentId = '';
      }
    }
    ovUi.renderOverviewTelemetry(host, activeData, {
      prefs: activeData?.prefs || opticalPrefs,
      footerModelText,
      convPath: overviewConvPath,
      expanded: overviewExpanded,
      enableExtensions: devConfig?.enableUserExtensions !== false,
      onNavigate: navigateToConversation,
      onToggle: () => {
        overviewExpanded = !overviewExpanded;
        overviewOwnerPath = location.pathname;
        if (!overviewExpanded) {
          overviewPendingToken = 0;
          overviewPendingPath = '';
          overviewOpeningAt = 0;
          overviewSourcePane = 'main';
          overviewTargetSubagentId = '';
        }
        syncOverviewTelemetry();
      },
    });
    if (overviewPendingToken && overviewExpanded && location.pathname === overviewPendingPath && isOverviewPanelVisible(ovPanel)) {
      const tok = overviewPendingToken;
      const targetPath = overviewPendingPath;
      if (overviewScrollRaf) cancelAnimationFrame(overviewScrollRaf);
      overviewScrollRaf = requestAnimationFrame(() => {
        overviewScrollRaf = 0;
        const livePanel = document.querySelector(overviewPanelSel);
        const hostConnected = host.isConnected !== undefined ? Boolean(host.isConnected) : Boolean(host.parentElement);
        if (disposed || !hostConnected || !isOverviewPanelVisible(livePanel) || overviewPendingToken !== tok || location.pathname !== targetPath) return;
        overviewPendingToken = 0;
        overviewPendingPath = '';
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
        if (homeAttachRaf) cancelAnimationFrame(homeAttachRaf);
        if (homeAttachTimer) clearTimeout(homeAttachTimer);
        homeAttachRaf = requestAnimationFrame(() => {
          homeAttachRaf = 0;
          if (!disposed && homeHost?.isConnected) {
            homeHost.style.opacity = '1';
            homeHost.style.transform = 'translateY(0)';
            homeAttachTimer = setTimeout(() => {
              homeAttachTimer = 0;
              if (!disposed && homeHost?.isConnected && homeHost.style.opacity === '1') {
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

    const existingBtn = document.getElementById('agy-heatmap-nav-btn');
    const canReuseNav = Boolean(
      existingBtn
      && cachedNavAuthoritative
      && cachedNavParent
      && cachedAnchorRow
      && cachedNavParent.isConnected !== false
      && cachedAnchorRow.isConnected !== false
      && existingBtn.parentElement === cachedNavParent
      && cachedAnchorRow.parentElement === cachedNavParent
      && cachedAnchorRow.nextElementSibling === existingBtn,
    );
    const { cust, navParent, anchorRow } = canReuseNav
      ? { cust: true, navParent: cachedNavParent, anchorRow: cachedAnchorRow }
      : resolveHeatmapNavPlacement(document, typeof getComputedStyle === 'function' ? getComputedStyle : null);
    if (navParent) {
      cachedNavParent = navParent;
      cachedAnchorRow = anchorRow || null;
      cachedNavAuthoritative = Boolean(cust && anchorRow);
      let navBtn = existingBtn;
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
    } else {
      cachedNavParent = null;
      cachedAnchorRow = null;
      cachedNavAuthoritative = false;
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
  const sideKeepSel = `.agy-composer-footer, ${overviewPanelSel}`;
  const nodeMatchesOrContains = (nodes, sel) => {
    if (!nodes || !nodes.length) return false;
    for (let j = 0; j < nodes.length; j++) {
      const n = nodes[j];
      if (!n || n.nodeType !== 1) continue;
      if (n.matches?.(sel)) return true;
      if (n.children?.length > 0 && n.querySelector?.(sel)) return true;
    }
    return false;
  };
  const getSidePanelRoot = () => {
    if (
      cachedSidePanelRoot
      && cachedSidePanelScroller
      && cachedSidePanelRoot.isConnected !== false
      && cachedSidePanelScroller.isConnected !== false
      && cachedSidePanelRoot.contains?.(cachedSidePanelScroller)
    ) {
      return cachedSidePanelRoot;
    }
    const scroller = document.querySelector('[data-testid="side-panel-tab-strip-scroller"]');
    if (!scroller) {
      cachedSidePanelRoot = null;
      cachedSidePanelScroller = null;
      return null;
    }
    const auxSplit = scroller.closest?.('[data-testid="aux-pane-split"]');
    let cur = scroller;
    if (auxSplit) {
      while (cur && cur.parentElement && cur.parentElement !== auxSplit) cur = cur.parentElement;
    } else {
      cur = scroller.parentElement?.parentElement || scroller;
    }
    cachedSidePanelScroller = scroller;
    cachedSidePanelRoot = cur || null;
    return cachedSidePanelRoot;
  };
  if (document.body && typeof MutationObserver === 'function') {
    uiObserver = new MutationObserver((mutations) => {
      if (disposed) return;
      if (document.hidden) {
        uiDirtyWhileHidden = true;
        return;
      }
      if (Array.isArray(mutations) && mutations.length > 0) {
        let relevant = false;
        let sideRoot;
        for (let i = 0; i < mutations.length; i++) {
          const m = mutations[i];
          if (m.type === 'attributes') {
            cachedNavAuthoritative = false;
            relevant = true;
            break;
          }
          const el = m.target?.nodeType === 3 ? m.target.parentElement : m.target;
          if (el && ((sidebarListenerRoot && sidebarListenerRoot.contains?.(el)) || (cachedNavParent && cachedNavParent.contains?.(el)))) {
            cachedNavAuthoritative = false;
          }
          if (el?.closest?.(streamIgnoreSel)) continue;
          if (sideRoot === undefined) sideRoot = getSidePanelRoot();
          if (
            sideRoot
            && el
            && sideRoot.contains?.(el)
            && !el.closest?.(sideKeepSel)
            && !nodeMatchesOrContains(m.addedNodes, sideKeepSel)
            && !nodeMatchesOrContains(m.removedNodes, sideKeepSel)
          ) {
            continue;
          }
          relevant = true;
          break;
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
      const overviewBelongsHere = overviewOwnerPath === location.pathname
        || (overviewPendingToken && overviewPendingPath === location.pathname);
      if (!overviewBelongsHere) {
        overviewExpanded = false;
        overviewPendingToken = 0;
        overviewPendingPath = '';
        overviewOwnerPath = '';
        overviewSourcePane = 'main';
        overviewTargetSubagentId = '';
      }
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
  let timer = 0;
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
      const ovPanelEl = document.querySelector(overviewPanelSel);
      const panelVisible = isOverviewPanelVisible(ovPanelEl);
      if (!ovBtn && !panelVisible) return false;
      if (heatmapOpen) {
        heatmapOpen = false;
        heatmapOpenUpdate = false;
        ensureHeatmapChrome();
      }
      const isOvOpen = panelVisible;
      if (!opts?.forceOpen && isOvOpen && overviewExpanded) {
        overviewExpanded = false;
        overviewPendingToken = 0;
        overviewPendingPath = '';
        overviewOwnerPath = location.pathname;
        overviewOpeningAt = 0;
        overviewSourcePane = 'main';
        overviewTargetSubagentId = '';
        if (ovBtn) ovBtn.click();
        syncOverviewTelemetry();
        return true;
      }
      if (opts?.sourcePane === 'subagent') {
        const { subagentFooterLeft } = locateComposerFooters();
        const subInfo = resolveActiveSubagentData(subagentFooterLeft);
        const resolvedSubId = subInfo.convId || subagentConvId || '';
        if (subagentFooterLeft && (subInfo.sourceData || resolvedSubId)) {
          overviewSourcePane = 'subagent';
          overviewTargetSubagentId = resolvedSubId;
        } else {
          overviewSourcePane = 'main';
          overviewTargetSubagentId = '';
        }
      } else {
        overviewSourcePane = 'main';
        overviewTargetSubagentId = '';
      }
      const tok = ++overviewNavToken;
      const targetPath = location.pathname;
      const ovBtnAcknowledgesOpen = Boolean(
        ovBtn && (
          ovBtn.getAttribute?.('aria-pressed') === 'true' ||
          ovBtn.getAttribute?.('aria-expanded') === 'true' ||
          ovBtn.getAttribute?.('data-state') === 'open'
        ),
      );
      const openingPending = Boolean(
        overviewOpeningAt &&
        (Date.now() - overviewOpeningAt) < 1000 &&
        ovBtnAcknowledgesOpen,
      );
      overviewExpanded = true;
      overviewPendingToken = tok;
      overviewPendingPath = targetPath;
      overviewOwnerPath = targetPath;
      if (ovBtn && !isOvOpen && !openingPending) {
        overviewOpeningAt = Date.now();
        ovBtn.click();
      }
      syncOverviewTelemetry();
      if (overviewOpenRaf) cancelAnimationFrame(overviewOpenRaf);
      overviewOpenRaf = requestAnimationFrame(() => {
        overviewOpenRaf = 0;
        if (disposed || overviewPendingToken !== tok || location.pathname !== targetPath) return;
        syncOverviewTelemetry();
      });
      if (overviewOpenTimer) clearTimeout(overviewOpenTimer);
      overviewOpenTimer = setTimeout(() => {
        overviewOpenTimer = 0;
        if (disposed || overviewPendingToken !== tok || location.pathname !== targetPath) return;
        syncOverviewTelemetry();
      }, 120);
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
          deck: DECK_DOM_VERSION,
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
      const incoming = prefs && typeof prefs === 'object' ? prefs : null;
      if (ackSeq !== null && ackSeq === settingsPatchSeq) {
        pendingSettingsPatch = null;
        opticalPrefs = incoming;
      } else if (pendingSettingsPatch) {
        opticalPrefs = incoming
          ? { ...incoming, ...pendingSettingsPatch }
          : { ...(opticalPrefs || {}), ...pendingSettingsPatch };
      } else {
        opticalPrefs = incoming;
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
      if (ackSeq !== null && ackSeq === updateActionSeq) {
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
      overviewPendingToken = 0;
      overviewPendingPath = '';
      overviewOwnerPath = '';
      overviewOpeningAt = 0;
      if (timer) { clearInterval(timer); timer = 0; }
      if (uiSyncRaf) { cancelAnimationFrame(uiSyncRaf); uiSyncRaf = 0; }
      if (uiSyncTimer) { clearTimeout(uiSyncTimer); uiSyncTimer = 0; }
      if (overviewScrollRaf) { cancelAnimationFrame(overviewScrollRaf); overviewScrollRaf = 0; }
      if (overviewOpenRaf) { cancelAnimationFrame(overviewOpenRaf); overviewOpenRaf = 0; }
      if (overviewOpenTimer) { clearTimeout(overviewOpenTimer); overviewOpenTimer = 0; }
      if (homeAttachRaf) { cancelAnimationFrame(homeAttachRaf); homeAttachRaf = 0; }
      if (homeAttachTimer) { clearTimeout(homeAttachTimer); homeAttachTimer = 0; }
      try {
        if (uiObserver) uiObserver.disconnect();
      } finally {
        try { pdfMeasureGuard?.dispose?.(); } catch {}
        pdfMeasureGuard = null;
        cachedNavParent = null;
        cachedAnchorRow = null;
        cachedNavAuthoritative = false;
        cachedSidePanelRoot = null;
        cachedSidePanelScroller = null;
      }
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
  try {
    pdfMeasureGuard = typeof createPdfMeasureTextGuard === 'function' ? createPdfMeasureTextGuard() : null;
    timer = setInterval(run, 1000);
    globalThis.__agyPrismOptical?.apply(opticalPrefs || {});
    ensureHeatmapChrome();
    syncOverviewTelemetry();
  } catch (err) {
    api.dispose();
    throw err;
  }
  globalThis.__agyPrismDeck = api;
  return true;
}

export function resolveHeatmapNavPlacement(doc, getStyleFn = null) {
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
