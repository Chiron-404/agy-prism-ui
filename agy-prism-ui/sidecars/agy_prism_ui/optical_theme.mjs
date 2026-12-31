// Optical UI theme engine assembler. Composes modular optical/ submodules for Node and Electron renderer runtimes.
import { createHash } from 'node:crypto';
import { DEFAULT_OPTICAL, LIGHT_PALETTES, DARK_PALETTES, paletteBlock } from './optical/palettes.mjs';
import { buildOpticalCss } from './optical/styles.mjs';
import { createOpticalHaloController } from './optical/halo.mjs';
import { createOpticalStreamCodeController } from './optical/stream_code.mjs';

function assembleOpticalThemeEngine(
  {
    DEFAULT_OPTICAL,
    LIGHT_PALETTES,
    DARK_PALETTES,
    paletteBlock,
    buildOpticalCss,
    createOpticalHaloController,
    createOpticalStreamCodeController,
  },
  version,
) {
  let currentPrefs = { ...DEFAULT_OPTICAL };
  let active = false;
  let codeObserver = null;
  let codeObserverCharData = false;
  let codeTimer = 0;
  let moFlushRaf = 0;
  let moFlushTimer = 0;
  let moLastFlushAt = 0;
  let moPendingNodes = new Set();
  let moSawChildList = false;
  let moSawPreChange = false;
  let moOverflow = false;
  let moDirtyWhileHidden = false;
  let onVisibilityChange = null;
  let cachedCss = '';
  let cachedSidePanelRoot = null;
  let cachedSidePanelScroller = null;

  const MO_MIN_INTERVAL_MS = 50;

  function setDataIfChanged(el, key, val) {
    if (el && el.dataset && el.dataset[key] !== val) el.dataset[key] = val;
  }

  function setStyleIfChanged(el, prop, val) {
    if (el?.style?.setProperty && el.style.getPropertyValue?.(prop) !== val) {
      el.style.setProperty(prop, val);
    }
  }

  function hostSel(key, fallback) {
    return globalThis.__agyPrismHostSelectors?.[key] || fallback;
  }

  const getPrefs = () => currentPrefs;
  const buildCss = () => buildOpticalCss(LIGHT_PALETTES, DARK_PALETTES, paletteBlock);
  const halo = createOpticalHaloController({ getPrefs, setDataIfChanged, setStyleIfChanged });
  const streamCode = createOpticalStreamCodeController({ getPrefs, hostSel });

  function cancelPendingMutationFlush() {
    if (moFlushRaf) {
      globalThis.cancelAnimationFrame?.(moFlushRaf);
      moFlushRaf = 0;
    }
    if (moFlushTimer) {
      clearTimeout(moFlushTimer);
      moFlushTimer = 0;
    }
    moPendingNodes.clear();
    moSawChildList = false;
    moSawPreChange = false;
    moOverflow = false;
  }

  function ensureStyle() {
    if (typeof document === 'undefined' || !document.head) return null;
    const css = cachedCss || (cachedCss = buildCss());
    let el = document.getElementById('agy-optical-style');
    if (!el) {
      el = document.createElement('style');
      el.id = 'agy-optical-style';
      el.textContent = css;
      document.head.appendChild(el);
    } else if (el.textContent !== css) {
      el.textContent = css;
    }
    return el;
  }

  function removeStyle() {
    if (typeof document === 'undefined') return;
    document.getElementById('agy-optical-style')?.remove();
  }

  function getSidePanelRoot() {
    if (
      cachedSidePanelRoot
      && cachedSidePanelScroller
      && cachedSidePanelRoot.isConnected !== false
      && cachedSidePanelScroller.isConnected !== false
      && cachedSidePanelRoot.contains?.(cachedSidePanelScroller)
    ) {
      return cachedSidePanelRoot;
    }
    const scroller = document.querySelector?.('[data-testid="side-panel-tab-strip-scroller"]');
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
  }

  function hasMatchingSubtreeNode(nodes, sel) {
    if (!nodes || !nodes.length) return false;
    for (let j = 0; j < nodes.length; j++) {
      const n = nodes[j];
      if (!n || n.nodeType !== 1) continue;
      if (n.matches?.(sel)) return true;
      if (n.children?.length > 0 && n.querySelector?.(sel)) return true;
    }
    return false;
  }

  function isOwnOpticalMutation(m) {
    const t = m?.target;
    const hostEl = t?.nodeType === 3 ? t.parentElement : t;
    if (hostEl?.closest?.('[data-agy-opt-prism-layer], .agy-opt-fold-btn, .agy-opt-fold-bar, #agy-optical-style')) {
      return true;
    }
    if (m?.type === 'childList') {
      const added = m.addedNodes || [];
      const removed = m.removedNodes || [];
      const total = (added.length || 0) + (removed.length || 0);
      if (total > 0) {
        let allOwn = true;
        for (let i = 0; i < added.length; i++) {
          const n = added[i];
          if (!n?.hasAttribute?.('data-agy-opt-prism-layer') && !n?.classList?.contains?.('agy-opt-fold-btn') && !n?.classList?.contains?.('agy-opt-fold-bar')) {
            allOwn = false;
            break;
          }
        }
        if (allOwn) {
          for (let i = 0; i < removed.length; i++) {
            const n = removed[i];
            if (!n?.hasAttribute?.('data-agy-opt-prism-layer') && !n?.classList?.contains?.('agy-opt-fold-btn') && !n?.classList?.contains?.('agy-opt-fold-bar')) {
              allOwn = false;
              break;
            }
          }
        }
        if (allOwn) return true;
      }
    }
    return false;
  }

  function flushObservedMutations() {
    if (!active || typeof document === 'undefined' || !document.documentElement) return;
    if (document.hidden) {
      moDirtyWhileHidden = true;
      moPendingNodes.clear();
      moSawChildList = false;
      moSawPreChange = false;
      moOverflow = false;
      return;
    }
    moLastFlushAt = Date.now();
    const overflowed = moOverflow;
    const dirtyNodes = !overflowed && moPendingNodes.size > 0 ? new Set(moPendingNodes) : null;
    const sawChildList = moSawChildList;
    const sawPreChange = moSawPreChange;
    moPendingNodes.clear();
    moSawChildList = false;
    moSawPreChange = false;
    moOverflow = false;

    const html = document.documentElement;
    const cancelSel = hostSel('cancelButton', '[data-testid="input-cancel-button"]');
    const queueSel = hostSel('queuedMessagesCard', '[data-testid="queued-messages-card"]');
    const runningNow = !!document.querySelector(cancelSel);
    const qNow = document.querySelector(queueSel);
    const hasQueueNow = halo.reconcileQueueOnMutation(queueSel, qNow);
    if (currentPrefs.opticalPrismRim && sawChildList) {
      halo.syncPrismLayers(true, hasQueueNow ? qNow : null);
    }
    setDataIfChanged(html, 'agyOptRunning', runningNow ? '1' : '0');
    setDataIfChanged(html, 'agyOptHasQueue', hasQueueNow ? '1' : '0');
    if (currentPrefs.opticalMotion && runningNow) {
      if (overflowed) streamCode.invalidateInkRoot();
      streamCode.scanStreamingInk(true, dirtyNodes);
    }
    if (currentPrefs.opticalCodeTools && (sawChildList || sawPreChange) && !codeTimer) {
      codeTimer = setTimeout(() => {
        codeTimer = 0;
        if (!active || document.hidden) return;
        streamCode.enhanceCodeBlocks(!!document.querySelector(cancelSel));
      }, 400);
    }
  }

  function scheduleObservedFlush() {
    if (typeof globalThis.requestAnimationFrame !== 'function') {
      flushObservedMutations();
      return;
    }
    if (moFlushRaf || moFlushTimer) return;
    const elapsed = Date.now() - moLastFlushAt;
    if (elapsed >= MO_MIN_INTERVAL_MS) {
      moFlushRaf = globalThis.requestAnimationFrame(() => {
        moFlushRaf = 0;
        flushObservedMutations();
      });
    } else {
      moFlushTimer = setTimeout(() => {
        moFlushTimer = 0;
        moFlushRaf = globalThis.requestAnimationFrame(() => {
          moFlushRaf = 0;
          flushObservedMutations();
        });
      }, MO_MIN_INTERVAL_MS - elapsed);
    }
  }

  function syncVisibilityState() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const isHidden = Boolean(document.hidden);
    setDataIfChanged(document.documentElement, 'agyOptHidden', isHidden ? '1' : '0');
    if (isHidden) {
      if (moFlushRaf || moFlushTimer || moPendingNodes.size > 0 || moSawChildList || moSawPreChange) {
        moDirtyWhileHidden = true;
      }
      streamCode.clearInkHighlights();
      cancelPendingMutationFlush();
    } else if (moDirtyWhileHidden && active) {
      moDirtyWhileHidden = false;
      streamCode.resetPreCache();
      streamCode.seedStreamingInkBaseline();
      moSawChildList = true;
      flushObservedMutations();
    }
  }

  function syncVisibilityWatcher(enabled) {
    if (typeof document === 'undefined') return;
    if (!enabled) {
      if (onVisibilityChange) {
        document.removeEventListener?.('visibilitychange', onVisibilityChange);
        onVisibilityChange = null;
      }
      return;
    }
    if (!onVisibilityChange) {
      onVisibilityChange = () => syncVisibilityState();
      document.addEventListener?.('visibilitychange', onVisibilityChange, { passive: true });
    }
    syncVisibilityState();
  }

  function syncCodeObserver() {
    if (typeof document === 'undefined' || !document.body || typeof MutationObserver !== 'function') return;
    const needObserver = Boolean(currentPrefs.opticalPrismRim || currentPrefs.opticalMotion || currentPrefs.opticalCodeTools);
    const needCharData = Boolean(currentPrefs.opticalMotion || currentPrefs.opticalCodeTools);
    if (!needObserver) {
      if (codeObserver) {
        codeObserver.disconnect();
        codeObserver = null;
        codeObserverCharData = false;
      }
      cancelPendingMutationFlush();
      return;
    }
    if (codeObserver && codeObserverCharData === needCharData) return;
    if (codeObserver) {
      codeObserver.disconnect();
      codeObserver = null;
    }
    codeObserver = new MutationObserver((mutations) => {
      if (!active) return;
      if (document.hidden) {
        moDirtyWhileHidden = true;
        return;
      }
      const list = Array.isArray(mutations) ? mutations : [];
      if (list.length > 0) {
        let relevant = false;
        let sideRoot;
        let sideHasChat;
        const sideChatSel = `.surface-composer, ${hostSel('cancelButton', '[data-testid="input-cancel-button"]')}, ${hostSel('queuedMessagesCard', '[data-testid="queued-messages-card"]')}, ${hostSel('agentResponse', '[data-testid="agent-response"], [data-testid="planner-response-text"]')}, pre`;
        for (let i = 0; i < list.length; i++) {
          const m = list[i];
          if (isOwnOpticalMutation(m)) continue;
          const t = m?.target;
          const hostEl = t?.nodeType === 3 ? t.parentElement : t;
          if (hostEl?.closest?.('.textLayer, .annotationLayer, .pdfViewer, .xterm')) continue;
          if (sideRoot === undefined) sideRoot = getSidePanelRoot();
          if (sideRoot && hostEl && sideRoot.contains?.(hostEl)) {
            if (hasMatchingSubtreeNode(m.removedNodes, sideChatSel) || hasMatchingSubtreeNode(m.addedNodes, sideChatSel)) {
              sideHasChat = true;
            } else if (sideHasChat === undefined) {
              sideHasChat = Boolean(sideRoot.querySelector?.(sideChatSel));
            }
            if (!sideHasChat) continue;
          }
          relevant = true;
          if (m.type === 'childList') {
            moSawChildList = true;
            if (m.target?.closest) {
              const pre = m.target.closest('pre');
              if (pre) streamCode.invalidatePre(pre);
            }
            const added = m.addedNodes || [];
            for (let j = 0; j < added.length; j++) {
              const node = added[j];
              if (node && (node.nodeType === 1 || node.nodeType === 3)) {
                if (moPendingNodes.size < 128) moPendingNodes.add(node);
                else moOverflow = true;
              }
            }
          } else if (m.type === 'characterData') {
            if (m.target?.parentElement?.closest) {
              const pre = m.target.parentElement.closest('pre');
              if (pre) {
                streamCode.invalidatePre(pre);
                moSawPreChange = true;
              }
            }
            if (m.target) {
              if (moPendingNodes.size < 128) moPendingNodes.add(m.target);
              else moOverflow = true;
            }
          }
        }
        if (!relevant) return;
      } else {
        moSawChildList = true;
      }
      scheduleObservedFlush();
    });
    codeObserverCharData = needCharData;
    codeObserver.observe(document.body, { childList: true, subtree: true, characterData: needCharData });
  }

  function apply(prefs = {}) {
    currentPrefs = {
      opticalLightTheme: ['crystal', 'alabaster', 'native'].includes(prefs.opticalLightTheme) ? prefs.opticalLightTheme : DEFAULT_OPTICAL.opticalLightTheme,
      opticalDarkTheme: ['obsidian', 'warm', 'native'].includes(prefs.opticalDarkTheme) ? prefs.opticalDarkTheme : DEFAULT_OPTICAL.opticalDarkTheme,
      opticalPrismRim: typeof prefs.opticalPrismRim === 'boolean' ? prefs.opticalPrismRim : DEFAULT_OPTICAL.opticalPrismRim,
      opticalGlass: typeof prefs.opticalGlass === 'boolean' ? prefs.opticalGlass : DEFAULT_OPTICAL.opticalGlass,
      opticalMotion: typeof prefs.opticalMotion === 'boolean' ? prefs.opticalMotion : DEFAULT_OPTICAL.opticalMotion,
      opticalCodeTools: typeof prefs.opticalCodeTools === 'boolean' ? prefs.opticalCodeTools : DEFAULT_OPTICAL.opticalCodeTools,
      language: ['en', 'zh-CN', 'zh-TW', 'ja'].includes(prefs.language) ? prefs.language : (currentPrefs.language || 'zh-CN'),
    };

    const anyEnabled = currentPrefs.opticalLightTheme !== 'native'
      || currentPrefs.opticalDarkTheme !== 'native'
      || currentPrefs.opticalPrismRim
      || currentPrefs.opticalGlass
      || currentPrefs.opticalMotion
      || currentPrefs.opticalCodeTools;

    if (typeof document === 'undefined') return currentPrefs;
    const html = document.documentElement;
    if (!anyEnabled) {
      dispose();
      return currentPrefs;
    }

    active = true;
    ensureStyle();
    syncVisibilityWatcher(true);
    setDataIfChanged(html, 'agyOptAny', '1');
    setDataIfChanged(html, 'agyOptLight', currentPrefs.opticalLightTheme);
    setDataIfChanged(html, 'agyOptDark', currentPrefs.opticalDarkTheme);
    setDataIfChanged(html, 'agyOptPrism', currentPrefs.opticalPrismRim ? '1' : '0');
    setDataIfChanged(html, 'agyOptGlass', currentPrefs.opticalGlass ? '1' : '0');
    setDataIfChanged(html, 'agyOptMotion', currentPrefs.opticalMotion ? '1' : '0');
    setDataIfChanged(html, 'agyOptCode', currentPrefs.opticalCodeTools ? '1' : '0');

    const cancelSel = hostSel('cancelButton', '[data-testid="input-cancel-button"]');
    const queueSel = hostSel('queuedMessagesCard', '[data-testid="queued-messages-card"]');
    const isRunning = !!document.querySelector(cancelSel);
    const qCard = document.querySelector(queueSel);
    const hasQueue = halo.syncQueueGeometry(queueSel);
    halo.syncPrismLayers(currentPrefs.opticalPrismRim, hasQueue ? qCard : null);
    setDataIfChanged(html, 'agyOptRunning', isRunning ? '1' : '0');
    setDataIfChanged(html, 'agyOptHasQueue', hasQueue ? '1' : '0');

    halo.syncPointerTracker(currentPrefs.opticalPrismRim);
    streamCode.scanStreamingInk(isRunning);
    streamCode.enhanceCodeBlocks(isRunning);
    streamCode.refreshFoldLabels(currentPrefs.language);

    syncCodeObserver();

    return currentPrefs;
  }

  function dispose() {
    active = false;
    moDirtyWhileHidden = false;
    syncVisibilityWatcher(false);
    halo.dispose();
    streamCode.dispose();
    cancelPendingMutationFlush();
    if (codeTimer) {
      clearTimeout(codeTimer);
      codeTimer = 0;
    }
    if (codeObserver) {
      codeObserver.disconnect();
      codeObserver = null;
      codeObserverCharData = false;
    }
    cachedSidePanelRoot = null;
    cachedSidePanelScroller = null;
    removeStyle();
    if (typeof document !== 'undefined') {
      const html = document.documentElement;
      for (const attr of ['agyOptAny', 'agyOptLight', 'agyOptDark', 'agyOptPrism', 'agyOptGlass', 'agyOptMotion', 'agyOptCode', 'agyOptRunning', 'agyOptHasQueue', 'agyOptHidden']) {
        delete html.dataset[attr];
      }
    }
  }

  return {
    version,
    DEFAULT_OPTICAL,
    LIGHT_PALETTES,
    DARK_PALETTES,
    buildCss,
    apply,
    dispose,
    refreshPointer: halo.refreshPointer,
    isActive: () => active,
  };
}

const OPTICAL_BUNDLE_SOURCE = [
  `const DEFAULT_OPTICAL = Object.freeze(${JSON.stringify(DEFAULT_OPTICAL)});`,
  `const LIGHT_PALETTES = ${JSON.stringify(LIGHT_PALETTES)};`,
  `const DARK_PALETTES = ${JSON.stringify(DARK_PALETTES)};`,
  paletteBlock.toString(),
  buildOpticalCss.toString(),
  createOpticalHaloController.toString(),
  createOpticalStreamCodeController.toString(),
  assembleOpticalThemeEngine.toString(),
].join('\n');

const OPTICAL_SCRIPT_TEMPLATE =
  `if (globalThis.__agyPrismOptical?.version !== __VER__) { try { globalThis.__agyPrismOptical?.dispose?.(); } catch {} globalThis.__agyPrismOptical = (() => {\n${OPTICAL_BUNDLE_SOURCE}\nreturn assembleOpticalThemeEngine({ DEFAULT_OPTICAL, LIGHT_PALETTES, DARK_PALETTES, paletteBlock, buildOpticalCss, createOpticalHaloController, createOpticalStreamCodeController }, __VER__);\n})(); }`;

export const OPTICAL_THEME_VERSION = createHash('sha256')
  .update(OPTICAL_SCRIPT_TEMPLATE)
  .digest('hex')
  .slice(0, 12);

export function createOpticalThemeEngine(version = OPTICAL_THEME_VERSION) {
  return assembleOpticalThemeEngine(
    {
      DEFAULT_OPTICAL,
      LIGHT_PALETTES,
      DARK_PALETTES,
      paletteBlock,
      buildOpticalCss,
      createOpticalHaloController,
      createOpticalStreamCodeController,
    },
    version,
  );
}

export const getOpticalThemeScript = () =>
  OPTICAL_SCRIPT_TEMPLATE.replaceAll('__VER__', JSON.stringify(OPTICAL_THEME_VERSION));
