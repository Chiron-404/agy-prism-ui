// Zero-DOM CSS.highlights streaming ink fade, sticky code headers, and manual long-code folding.

export function createOpticalStreamCodeController({ getPrefs, hostSel }) {
  let seenTextLengths = new WeakMap();
  let lastFullInkRoot = null;
  let inkWaves = []; // { range, stage: 1..3 }
  let inkTimer = 0;
  let hasInkPainted = false;
  let codePreState = new WeakMap();
  let codeHeadToPre = new WeakMap();
  let codeHeadResizeObserver = null;
  let observedCodeHeads = new Set();

  const NON_HEADER_TAGS = new Set([
    'P', 'UL', 'OL', 'PRE', 'BLOCKQUOTE', 'TABLE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'SCRIPT', 'STYLE',
  ]);
  const MAX_INK_WAVES = 48;
  const MAX_OBSERVED_CODE_HEADS = 64;

  function countLinesFast(str) {
    if (!str) return 1;
    let lines = 1;
    for (let i = 0; i < str.length; i++) {
      if (str.charCodeAt(i) === 10) lines++;
    }
    return lines;
  }

  function seedStreamingInkBaseline() {
    if (typeof document === 'undefined' || !getPrefs().opticalMotion || typeof document.createTreeWalker !== 'function') {
      lastFullInkRoot = null;
      return;
    }
    const responses = document.querySelectorAll(hostSel('agentResponse', '[data-testid="agent-response"], [data-testid="planner-response-text"]'));
    const last = responses[responses.length - 1] || null;
    lastFullInkRoot = last;
    if (!last) return;
    const walker = document.createTreeWalker(last, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const len = node?.nodeValue?.length || 0;
      if (len > 0) seenTextLengths.set(node, len);
    }
  }

  function clearInkHighlights() {
    if (inkTimer) {
      clearTimeout(inkTimer);
      inkTimer = 0;
    }
    inkWaves = [];
    if (!hasInkPainted) return;
    hasInkPainted = false;
    try {
      globalThis.CSS?.highlights?.delete('agy-ink-1');
      globalThis.CSS?.highlights?.delete('agy-ink-2');
      globalThis.CSS?.highlights?.delete('agy-ink-3');
    } catch {}
  }

  function paintInkHighlights() {
    const css = globalThis.CSS;
    const HighlightCtor = globalThis.Highlight;
    if (!css?.highlights || typeof HighlightCtor !== 'function') return;
    const b1 = [];
    const b2 = [];
    const b3 = [];
    for (const w of inkWaves) {
      if (w.stage === 1) b1.push(w.range);
      else if (w.stage === 2) b2.push(w.range);
      else if (w.stage === 3) b3.push(w.range);
    }
    hasInkPainted = b1.length > 0 || b2.length > 0 || b3.length > 0;
    if (b1.length) css.highlights.set('agy-ink-1', new HighlightCtor(...b1));
    else css.highlights.delete('agy-ink-1');
    if (b2.length) css.highlights.set('agy-ink-2', new HighlightCtor(...b2));
    else css.highlights.delete('agy-ink-2');
    if (b3.length) css.highlights.set('agy-ink-3', new HighlightCtor(...b3));
    else css.highlights.delete('agy-ink-3');
  }

  function recordInkTextNode(node) {
    const len = node?.nodeValue?.length || 0;
    if (len === 0) {
      seenTextLengths.set(node, 0);
      return false;
    }
    const prev = seenTextLengths.get(node) ?? 0;
    if (len <= prev) {
      if (len < prev) seenTextLengths.set(node, len);
      return false;
    }
    seenTextLengths.set(node, len);
    try {
      const range = document.createRange();
      range.setStart(node, prev);
      range.setEnd(node, len);
      inkWaves.push({ range, stage: 1 });
      if (inkWaves.length > MAX_INK_WAVES) {
        inkWaves.splice(0, inkWaves.length - MAX_INK_WAVES);
      }
      return true;
    } catch {
      return false;
    }
  }

  function scanStreamingInk(isRunning, mutatedNodes = null) {
    if (lastFullInkRoot && lastFullInkRoot.isConnected === false) {
      lastFullInkRoot = null;
    }
    const prefs = getPrefs();
    if (typeof document === 'undefined' || document.hidden || !prefs.opticalMotion || !isRunning || !globalThis.CSS?.highlights || typeof globalThis.Highlight !== 'function') {
      if (!isRunning || !prefs.opticalMotion) lastFullInkRoot = null;
      if (!isRunning && inkWaves.length === 0) clearInkHighlights();
      return;
    }
    const responses = document.querySelectorAll(hostSel('agentResponse', '[data-testid="agent-response"], [data-testid="planner-response-text"]'));
    const last = responses[responses.length - 1];
    if (!last) {
      lastFullInkRoot = null;
      return;
    }
    let added = false;
    if (mutatedNodes && mutatedNodes.size > 0 && last === lastFullInkRoot) {
      for (const candidate of mutatedNodes) {
        if (!candidate || !last.contains?.(candidate)) continue;
        if (candidate.nodeType === 3) {
          if (recordInkTextNode(candidate)) added = true;
        } else if (candidate.nodeType === 1 && typeof document.createTreeWalker === 'function') {
          const walker = document.createTreeWalker(candidate, NodeFilter.SHOW_TEXT);
          let node;
          while ((node = walker.nextNode())) {
            if (recordInkTextNode(node)) added = true;
          }
        }
      }
    } else if (!mutatedNodes || last !== lastFullInkRoot) {
      if (mutatedNodes === null && last === lastFullInkRoot) return;
      lastFullInkRoot = last;
      if (typeof document.createTreeWalker === 'function') {
        const walker = document.createTreeWalker(last, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
          if (recordInkTextNode(node)) added = true;
        }
      }
    }
    if (added) {
      paintInkHighlights();
      if (!inkTimer) {
        const step = () => {
          inkTimer = 0;
          inkWaves = inkWaves.map(w => ({ range: w.range, stage: w.stage + 1 })).filter(w => w.stage <= 3);
          paintInkHighlights();
          if (inkWaves.length > 0) inkTimer = setTimeout(step, 85);
        };
        inkTimer = setTimeout(step, 85);
      }
    }
  }

  function disconnectCodeHeadResizeObserver() {
    if (codeHeadResizeObserver) {
      codeHeadResizeObserver.disconnect?.();
      codeHeadResizeObserver = null;
    }
    observedCodeHeads.clear();
    codeHeadToPre = new WeakMap();
  }

  function unobserveCodeHead(el) {
    if (!el) return;
    codeHeadResizeObserver?.unobserve?.(el);
    observedCodeHeads.delete(el);
    const ownerPre = codeHeadToPre.get(el);
    if (ownerPre) {
      const st = codePreState.get(ownerPre);
      if (st && st.prevSib === el) {
        codePreState.set(ownerPre, { ...st, headDone: false });
      }
      codeHeadToPre.delete(el);
    }
  }

  function observeCandidateCodeHead(headEl, ownerPre) {
    if (!headEl || typeof globalThis.ResizeObserver !== 'function') return false;
    codeHeadToPre.set(headEl, ownerPre);
    if (observedCodeHeads.has(headEl)) return true;
    if (observedCodeHeads.size >= MAX_OBSERVED_CODE_HEADS) {
      for (const el of [...observedCodeHeads]) {
        const pre = codeHeadToPre.get(el);
        if (el.isConnected === false || el.hasAttribute?.('data-agy-opt-sticky-head') || !pre || pre.previousElementSibling !== el) {
          unobserveCodeHead(el);
        }
      }
      if (observedCodeHeads.size >= MAX_OBSERVED_CODE_HEADS) {
        const oldest = observedCodeHeads.values().next().value;
        if (oldest) unobserveCodeHead(oldest);
      }
    }
    if (!codeHeadResizeObserver) {
      codeHeadResizeObserver = new globalThis.ResizeObserver((entries) => {
        for (const entry of entries || []) {
          const el = entry?.target;
          if (!el) continue;
          const pre = codeHeadToPre.get(el);
          if (!pre || pre.previousElementSibling !== el) {
            unobserveCodeHead(el);
            continue;
          }
          const h = Number.isFinite(entry.contentRect?.height) && entry.contentRect.height > 0
            ? entry.contentRect.height
            : el.getBoundingClientRect?.().height;
          if (h > 16 && h < 64) {
            if (!el.hasAttribute?.('data-agy-opt-sticky-head')) {
              el.setAttribute?.('data-agy-opt-sticky-head', '1');
            }
            codeHeadResizeObserver?.unobserve?.(el);
            observedCodeHeads.delete(el);
            codeHeadToPre.delete(el);
          }
        }
      });
    }
    codeHeadResizeObserver.observe?.(headEl);
    observedCodeHeads.add(headEl);
    return true;
  }

  function clearCodeEnhancements() {
    disconnectCodeHeadResizeObserver();
    codePreState = new WeakMap();
    if (typeof document === 'undefined') return;
    for (const btn of document.querySelectorAll('.agy-opt-fold-btn')) btn.remove();
    for (const bar of document.querySelectorAll('.agy-opt-fold-bar')) bar.remove();
    for (const el of document.querySelectorAll('[data-agy-opt-sticky-head]')) el.removeAttribute('data-agy-opt-sticky-head');
    for (const pre of document.querySelectorAll('pre[data-agy-opt-folded]')) pre.removeAttribute('data-agy-opt-folded');
    for (const pre of document.querySelectorAll('pre[data-agy-opt-code-bound]')) pre.removeAttribute('data-agy-opt-code-bound');
  }

  function formatFoldLabel(folded, lines, lang = 'zh-CN') {
    if (lang === 'en') return `${folded ? 'Expand' : 'Fold'} · ${lines} lines`;
    if (lang === 'ja') return `${folded ? '展開' : '折りたたむ'} · ${lines} 行`;
    if (lang === 'zh-TW') return `${folded ? '展開' : '摺疊'} · ${lines} 行`;
    return `${folded ? '展开' : '折叠'} · ${lines} 行`;
  }

  function enhanceCodeBlocks(isRunning) {
    const prefs = getPrefs();
    if (typeof document === 'undefined' || !prefs.opticalCodeTools) {
      clearCodeEnhancements();
      return;
    }
    const lang = ['en', 'zh-CN', 'zh-TW', 'ja'].includes(prefs.language) ? prefs.language : 'zh-CN';
    const pres = document.querySelectorAll('pre');
    if (!pres.length) return;
    const activeContainer = isRunning
      ? [...document.querySelectorAll(hostSel('agentResponse', '[data-testid="agent-response"], [data-testid="planner-response-text"]'))].at(-1)
      : null;
    for (const pre of pres) {
      if (activeContainer && activeContainer.contains?.(pre)) continue;
      if (pre.closest?.('#agy-heatmap-page-host, #agy-heatmap-home-host, #agy-prism-host, #agy-capsule-host')) continue;
      const alreadyBound = pre.hasAttribute('data-agy-opt-code-bound');
      const prevSib = pre.previousElementSibling;
      const alreadySticky = Boolean(prevSib?.hasAttribute?.('data-agy-opt-sticky-head'));
      const prevState = codePreState.get(pre);
      if (prevState?.prevSib && prevState.prevSib !== prevSib && observedCodeHeads.has(prevState.prevSib)) {
        unobserveCodeHead(prevState.prevSib);
      }
      const trackedBtn = prevState?.btn || null;
      const trackedBar = prevState?.bar || null;
      const trackedHost = prevState?.hostEl || null;
      const barIntact = Boolean(
        trackedBar
        && trackedBar.isConnected !== false
        && (pre.nextElementSibling === undefined || pre.nextElementSibling === trackedBar)
      );
      const hostIntact = Boolean(
        trackedHost
        && trackedHost.isConnected !== false
        && trackedHost === prevSib
        && (typeof trackedHost.contains !== 'function' || trackedHost.contains(trackedBtn))
      );
      const controlIntact = Boolean(
        trackedBtn
        && trackedBtn.isConnected !== false
        && (trackedBar ? barIntact : hostIntact)
      );
      let foldDone = false;
      if (alreadyBound) {
        if (controlIntact && prevState?.doneFold) {
          foldDone = true;
        } else {
          // Control was detached (e.g. header replaced) or pre was invalidated: clear stale state so it rebuilds cleanly.
          trackedBtn?.remove?.();
          trackedBar?.remove?.();
          if (pre.nextElementSibling?.classList?.contains?.('agy-opt-fold-bar')) {
            pre.nextElementSibling.remove();
          }
          if (prevSib?.querySelector) {
            for (const staleBtn of prevSib.querySelectorAll(':scope > .agy-opt-fold-btn')) staleBtn.remove();
          }
          pre.removeAttribute('data-agy-opt-code-bound');
          pre.removeAttribute('data-agy-opt-folded');
        }
      } else if (prevState?.doneFold && !trackedBtn) {
        foldDone = true;
      }
      const nonHeaderSib = !prevSib || alreadySticky || Boolean(prevSib.classList?.contains?.('agy-opt-fold-bar')) || NON_HEADER_TAGS.has(prevSib.tagName);
      const headDone = nonHeaderSib || Boolean(prevState?.headDone && prevState.prevSib === prevSib && observedCodeHeads.has(prevSib));
      if (foldDone && headDone) continue;

      let hasHead = alreadySticky;
      let nextHeadDone = headDone;
      if (!headDone) {
        const headHeight = prevSib.getBoundingClientRect?.().height ?? 0;
        hasHead = headHeight > 16 && headHeight < 64;
        if (hasHead) {
          prevSib.setAttribute('data-agy-opt-sticky-head', '1');
          nextHeadDone = true;
        } else {
          nextHeadDone = observeCandidateCodeHead(prevSib, pre);
        }
      }

      if (foldDone) {
        codePreState.set(pre, { ...(prevState || {}), doneFold: true, prevSib, headDone: nextHeadDone });
        continue;
      }

      const lines = countLinesFast(pre.textContent || '');
      if (lines < 36) {
        pre.removeAttribute('data-agy-opt-folded');
        pre.removeAttribute('data-agy-opt-code-bound');
        codePreState.set(pre, { doneFold: true, prevSib, headDone: nextHeadDone, btn: null, bar: null, hostEl: null, lines });
        continue;
      }

      pre.setAttribute('data-agy-opt-code-bound', '1');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agy-opt-fold-btn';
      btn.dataset.agyOptLines = String(lines);
      btn.textContent = formatFoldLabel(false, lines, lang);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const curLang = getPrefs().language;
        const activeLang = ['en', 'zh-CN', 'zh-TW', 'ja'].includes(curLang) ? curLang : 'zh-CN';
        const isFolded = pre.getAttribute('data-agy-opt-folded') === '1';
        const curLines = Number(btn.dataset.agyOptLines) || lines;
        if (isFolded) {
          pre.removeAttribute('data-agy-opt-folded');
          btn.textContent = formatFoldLabel(false, curLines, activeLang);
        } else {
          const topBefore = pre.getBoundingClientRect().top;
          pre.setAttribute('data-agy-opt-folded', '1');
          btn.textContent = formatFoldLabel(true, curLines, activeLang);
          const delta = pre.getBoundingClientRect().top - topBefore;
          if (Math.abs(delta) > 4) pre.scrollIntoView?.({ block: 'nearest' });
        }
      });
      let bar = null;
      let hostEl = null;
      if (hasHead) {
        prevSib.appendChild(btn);
        hostEl = prevSib;
      } else {
        bar = document.createElement('div');
        bar.className = 'agy-opt-fold-bar';
        bar.appendChild(btn);
        pre.insertAdjacentElement('afterend', bar);
      }
      codePreState.set(pre, { doneFold: true, prevSib, headDone: nextHeadDone, btn, bar, hostEl, lines });
    }
  }

  function refreshFoldLabels(lang) {
    if (typeof document === 'undefined') return;
    for (const foldBtn of document.querySelectorAll('.agy-opt-fold-btn[data-agy-opt-lines]')) {
      const pre = foldBtn.closest('.agy-opt-fold-bar')?.previousElementSibling || foldBtn.parentElement?.nextElementSibling;
      const isFolded = pre?.getAttribute?.('data-agy-opt-folded') === '1';
      const n = Number(foldBtn.dataset.agyOptLines) || 0;
      const nextText = formatFoldLabel(isFolded, n, lang);
      if (foldBtn.textContent !== nextText) foldBtn.textContent = nextText;
    }
  }

  function invalidatePre(pre) {
    if (pre) codePreState.delete(pre);
  }

  function resetPreCache() {
    codePreState = new WeakMap();
  }

  function invalidateInkRoot() {
    lastFullInkRoot = null;
  }

  function dispose() {
    clearInkHighlights();
    clearCodeEnhancements();
    seenTextLengths = new WeakMap();
    lastFullInkRoot = null;
  }

  return {
    seedStreamingInkBaseline,
    clearInkHighlights,
    scanStreamingInk,
    enhanceCodeBlocks,
    refreshFoldLabels,
    invalidatePre,
    resetPreCache,
    invalidateInkRoot,
    dispose,
  };
}
