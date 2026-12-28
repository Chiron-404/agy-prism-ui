// Insights Home compact/expanded activity card builder and interactive Shadow DOM renderer.

export function createHomeHeatmapCard(h, dayPop, styles) {
  const {
    THEMES,
    DEFAULT_THEME,
    resolveHmLang,
    hmT,
    hmFmt,
    esc,
    rawHtml,
    setSafeHtml,
    fmtTok,
    buildDynamicPalette,
    getScaleSignature,
    getUpdateSignature,
    buildLegendHtml,
    loadSavedTheme,
    loadHomeCollapsed,
    saveHomeCollapsed,
    detectDarkMode,
    formatCompactDay,
    pickDefaultDay,
    buildHomeGridSvg,
  } = h;
  const { bindDayPopover, cleanupHeatmapRoot } = dayPop;
  const { buildHomeCardCss } = styles;

  function getHomeCells(bucket, collapsed) {
    const count = collapsed ? 14 : 84;
    const nonFuture = (Array.isArray(bucket?.weeks52?.days) ? bucket.weeks52.days : []).filter(d => d && !d.f);
    if (nonFuture.length >= count) return nonFuture.slice(-count);
    const pad = Array.from({ length: count - nonFuture.length }, () => ({ d: '', t: 0, i: 0, c: 0, o: 0, n: 0, l: 0 }));
    return pad.concat(nonFuture);
  }

  function formatHomeStatsText(data, collapsed, lang = 'zh-CN') {
    if (!data) return hmT(lang, 'homeLoading');
    const bucket = data?.sources?.all;
    const totals = bucket?.totals || { totalTokens: 0 };
    const activity = bucket?.activity || { currentStreak: 0 };
    return `${collapsed ? hmT(lang, 'homeLast14') : hmT(lang, 'homeLast12w')} · ${hmFmt(lang, 'homeCum', { val: fmtTok(totals.totalTokens) })} · ${hmFmt(lang, 'homeStreak', { n: activity.currentStreak || 0 })}`;
  }

  function buildHomeBodyHtml(bucket, { themeName, dark, collapsed, lang = 'zh-CN' }) {
    const theme = THEMES[themeName] || THEMES[DEFAULT_THEME];
    const scale = bucket?.weeks52?.scale;
    const palette = buildDynamicPalette(dark ? theme.dark : theme.light, scale?.levels);
    const totals = bucket?.totals || { totalTokens: 0, cacheHitRate: 0 };
    const activity = bucket?.activity || { currentStreak: 0, activeDays: 0, peakDay: null };
    const cells = getHomeCells(bucket, collapsed);
    const defaultDay = [...cells].reverse().find(d => d.d && d.t > 0) || pickDefaultDay(bucket);

    return collapsed
      ? `<div class="hm-home-collapsed">`
        + buildHomeGridSvg(cells, theme, dark, scale, palette, lang)
        + `  <div class="hm-home-foot"><span class="hm-home-detail" data-hm-home-detail>${esc(formatCompactDay(defaultDay, lang))}</span>${buildLegendHtml(palette, scale, lang)}</div>`
        + `</div>`
      : `<div class="hm-home-expanded">`
        + `  <div>${buildHomeGridSvg(cells, theme, dark, scale, palette, lang)}</div>`
        + `  <div class="hm-home-side">`
        + `    <div class="hm-home-kpis">`
        + `      <div class="hm-home-kpi"><div class="hm-home-kpi-l">${esc(hmT(lang, 'homeKpiTotal'))}</div><div class="hm-home-kpi-v">${esc(fmtTok(totals.totalTokens))}</div></div>`
        + `      <div class="hm-home-kpi"><div class="hm-home-kpi-l">${esc(hmT(lang, 'homeKpiActive'))}</div><div class="hm-home-kpi-v">${esc(hmFmt(lang, 'homeKpiActiveVal', { days: activity.activeDays || 0, cur: activity.currentStreak || 0 }))}</div></div>`
        + `      <div class="hm-home-kpi"><div class="hm-home-kpi-l">${esc(hmT(lang, 'homeKpiPeak'))}</div><div class="hm-home-kpi-v">${esc(activity.peakDay ? fmtTok(activity.peakDay.t) : '0')}</div></div>`
        + `      <div class="hm-home-kpi"><div class="hm-home-kpi-l">${esc(hmT(lang, 'homeKpiCache'))}</div><div class="hm-home-kpi-v">${(Number(totals.cacheHitRate) || 0).toFixed(1)}%</div></div>`
        + `    </div>`
        + `    <div class="hm-home-foot"><span class="hm-home-detail" data-hm-home-detail>${esc(formatCompactDay(defaultDay, lang))}</span>${buildLegendHtml(palette, scale, lang)}</div>`
        + `  </div>`
        + `</div>`;
  }

  function buildHomeHtml(data, { themeName = loadSavedTheme(), dark = detectDarkMode(), collapsed = loadHomeCollapsed(), updateStatus = null, prefs = null } = {}) {
    const lang = resolveHmLang(prefs);
    const theme = THEMES[themeName] || THEMES[DEFAULT_THEME];
    const accent = dark ? theme.accentDark : theme.accent;
    const bucket = data?.sources?.all;

    const style = buildHomeCardCss({
      accent,
      dark,
      tooltipCss: globalThis.__agyPrismPresentation?.OPTICAL_TOOLTIP_CSS || '',
    });

    const iconSvg = '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.4" opacity="0.45"/><rect x="9" y="1.5" width="5.5" height="5.5" rx="1.4" opacity="0.75"/><rect x="1.5" y="9" width="5.5" height="5.5" rx="1.4" opacity="0.75"/><rect x="9" y="9" width="5.5" height="5.5" rx="1.4"/></svg>';
    const arrowSvg = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';

    const bodyHtml = buildHomeBodyHtml(bucket, { themeName, dark, collapsed, lang });
    const updPill = (updateStatus?.updateAvailable && updateStatus?.actionKind === 'upgrade' && updateStatus?.latest?.tag)
      ? `<button type="button" class="hm-home-upd" data-hm-home="update" title="${esc(hmT(lang, 'updHomeTitle'))}">${esc(hmFmt(lang, 'updHomePill', { tag: updateStatus.latest.tag }))}</button>`
      : '';

    return `${style}<div class="hm-home-card" data-collapsed="${collapsed ? '1' : '0'}">`
      + `<div class="hm-home-head">`
      + `  <div class="hm-home-left">`
      + `    <button type="button" class="hm-home-open" data-hm-home="open" title="${esc(hmT(lang, 'homeOpenTitle'))}"><span class="hm-home-ico">${iconSvg}</span><span class="hm-home-title">Insights</span></button>`
      + `    <span class="hm-home-stats">${esc(formatHomeStatsText(data, collapsed, lang))}</span>`
      + `  </div>`
      + `  <div style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0">${updPill}<button type="button" class="hm-home-arrow" data-hm-home="toggle" title="${esc(collapsed ? hmT(lang, 'homeExpandTitle') : hmT(lang, 'homeCollapseTitle'))}" aria-expanded="${!collapsed}">${arrowSvg}</button></div>`
      + `</div>`
      + `<div class="hm-home-body">${bodyHtml}</div>`
      + `<div class="hm-hover-tip" data-hm-hover-tip hidden></div>`
      + `<div class="hm-day-pop" data-hm-day-pop hidden></div>`
      + `</div>`;
  }

  function renderHomeHeatmapCard(root, data, callbacks = {}) {
    if (!root) return;
    const themeName = loadSavedTheme();
    const dark = detectDarkMode();
    let curCollapsed = loadHomeCollapsed(callbacks.defaultCollapsed);
    const getHomeKey = (d, collapsedFlag, upd = callbacks.updateStatus, pr = callbacks.prefs) => JSON.stringify([
      d?.generatedAt || 0,
      themeName,
      dark,
      collapsedFlag,
      resolveHmLang(pr),
      getScaleSignature(d?.sources?.all?.weeks52?.scale),
      getUpdateSignature(upd),
      Object.keys(THEMES).sort().join(','),
    ]);
    const lang = resolveHmLang(callbacks.prefs);
    const renderKey = getHomeKey(data, curCollapsed, callbacks.updateStatus, callbacks.prefs);
    if (root._hmHomeKey === renderKey) return;
    const shellKey = JSON.stringify([themeName, dark, lang]);
    const liveCard = root.querySelector('.hm-home-card');
    if (root._hmHomeShellKey === shellKey && root._hmUpdateHomeData && liveCard && liveCard.isConnected !== false) {
      if (root._hmUpdateHomeData(data, curCollapsed, callbacks)) {
        root._hmHomeKey = renderKey;
        return;
      }
    }
    root._tipDispose?.();
    root._tipDispose = null;

    setSafeHtml(root, rawHtml(buildHomeHtml(data, { themeName, dark, collapsed: curCollapsed, updateStatus: callbacks.updateStatus || null, prefs: callbacks.prefs || null })));
    root._tipDispose = globalThis.__agyPrismPresentation?.bindOpticalTooltips?.(root) || null;

    let curData = data;
    let curCallbacks = callbacks;
    const card = root.querySelector('.hm-home-card');
    const themeObj = THEMES[themeName] || THEMES[DEFAULT_THEME];
    const basePalette = dark ? themeObj.dark : themeObj.light;
    const bindHomeCells = (targetCells, targetBucket) => {
      const activeLang = resolveHmLang(curCallbacks?.prefs);
      const detailEl = root.querySelector('[data-hm-home-detail]');
      const dynamicPalette = buildDynamicPalette(basePalette, targetBucket?.weeks52?.scale?.levels);
      bindDayPopover(root, card, targetCells, 'data-home-idx', dynamicPalette, (day) => {
        if (detailEl) detailEl.textContent = formatCompactDay(day, activeLang);
      }, activeLang);
    };
    bindHomeCells(getHomeCells(curData?.sources?.all, curCollapsed), curData?.sources?.all);

    root.querySelector('[data-hm-home="open"]')?.addEventListener('click', () => {
      curCallbacks?.onOpenFull?.();
    });
    root.querySelector('[data-hm-home="update"]')?.addEventListener('click', () => {
      curCallbacks?.onOpenUpdate?.();
    });
    if (root._hmHomeNearCleanup) {
      root._hmHomeNearCleanup();
      root._hmHomeNearCleanup = null;
    }
    let applyNearAt = null;
    let bodyAnimCleanup = null;
    const syncPointerAll = () => {
      if (root._hmLastPointer && applyNearAt) {
        applyNearAt(root._hmLastPointer.x, root._hmLastPointer.y);
      }
      globalThis.__agyPrismOptical?.refreshPointer?.(root._hmLastPointer);
    };
    if (card && typeof document !== 'undefined') {
      const PROX = 120;
      let rafId = 0;
      let moveRafId = 0;
      let pendingMove = null;
      const setCardProp = (prop, val) => {
        if (card.style.getPropertyValue(prop) !== val) card.style.setProperty(prop, val);
      };
      const clearNear = () => {
        setCardProp('--hm-near-alpha', '0');
        card.removeAttribute('data-hm-near');
      };
      applyNearAt = (clientX, clientY) => {
        if (!card.isConnected) {
          cleanupHeatmapRoot(root);
          return;
        }
        const r = card.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) { clearNear(); return; }
        const dx = Math.max(r.left - clientX, 0, clientX - r.right);
        const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
        const dist = Math.hypot(dx, dy);
        if (dist < PROX) {
          const alpha = Math.pow(1 - dist / PROX, 1.35);
          setCardProp('--hm-px', Math.round(clientX - r.left) + 'px');
          setCardProp('--hm-py', Math.round(clientY - r.top) + 'px');
          setCardProp('--hm-near-alpha', alpha.toFixed(3));
          if (card.getAttribute('data-hm-near') !== '1') card.setAttribute('data-hm-near', '1');
        } else if (card.hasAttribute('data-hm-near')) {
          clearNear();
        }
      };
      const onMove = (ev) => {
        if (document.hidden) return;
        root._hmLastPointer = { x: ev.clientX, y: ev.clientY };
        pendingMove = root._hmLastPointer;
        if (typeof requestAnimationFrame === 'function') {
          if (!moveRafId) {
            moveRafId = requestAnimationFrame(() => {
              moveRafId = 0;
              const pt = pendingMove;
              pendingMove = null;
              if (pt && !document.hidden) applyNearAt(pt.x, pt.y);
            });
          }
        } else {
          pendingMove = null;
          applyNearAt(ev.clientX, ev.clientY);
        }
      };
      const onLeave = () => {
        if (moveRafId && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(moveRafId);
          moveRafId = 0;
        }
        pendingMove = null;
        root._hmLastPointer = null;
        clearNear();
      };
      document.addEventListener('pointermove', onMove, { passive: true });
      document.addEventListener('pointerleave', onLeave, { passive: true });
      globalThis.addEventListener?.('blur', onLeave, { passive: true });
      root._hmHomeNearCleanup = () => {
        if (rafId && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (moveRafId && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(moveRafId);
          moveRafId = 0;
        }
        pendingMove = null;
        if (bodyAnimCleanup) {
          bodyAnimCleanup(true);
          bodyAnimCleanup = null;
        }
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerleave', onLeave);
        globalThis.removeEventListener?.('blur', onLeave);
      };
      if (root._hmLastPointer) {
        syncPointerAll();
        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            if (card.isConnected && root._hmLastPointer) {
              syncPointerAll();
            }
          });
        }
      }
    }
    const updateBodyUi = (nextCollapsed) => {
      const activeLang = resolveHmLang(curCallbacks?.prefs);
      const bodyEl = root.querySelector('.hm-home-body');
      const statsEl = root.querySelector('.hm-home-stats');
      const toggleBtn = root.querySelector('[data-hm-home="toggle"]');
      const nextBucket = curData?.sources?.all;
      if (!card || !bodyEl) return false;
      card.setAttribute('data-collapsed', nextCollapsed ? '1' : '0');
      if (statsEl) statsEl.textContent = formatHomeStatsText(curData, nextCollapsed, activeLang);
      if (toggleBtn) {
        toggleBtn.title = nextCollapsed ? hmT(activeLang, 'homeExpandTitle') : hmT(activeLang, 'homeCollapseTitle');
        toggleBtn.setAttribute('aria-expanded', String(!nextCollapsed));
      }
      setSafeHtml(bodyEl, rawHtml(buildHomeBodyHtml(nextBucket, { themeName, dark, collapsed: nextCollapsed, lang: activeLang })));
      bindHomeCells(getHomeCells(nextBucket, nextCollapsed), nextBucket);
      const updSt = curCallbacks?.updateStatus;
      const showUpd = Boolean(updSt?.updateAvailable && updSt?.actionKind === 'upgrade' && updSt?.latest?.tag);
      let updBtn = root.querySelector('[data-hm-home="update"]');
      if (showUpd) {
        if (!updBtn && toggleBtn?.parentElement && typeof document !== 'undefined') {
          updBtn = document.createElement('button');
          updBtn.type = 'button';
          updBtn.className = 'hm-home-upd';
          updBtn.setAttribute('data-hm-home', 'update');
          updBtn.title = hmT(activeLang, 'updHomeTitle');
          updBtn.addEventListener('click', () => curCallbacks?.onOpenUpdate?.());
          toggleBtn.parentElement.insertBefore(updBtn, toggleBtn);
        }
        if (updBtn) {
          updBtn.title = hmT(activeLang, 'updHomeTitle');
          updBtn.textContent = hmFmt(activeLang, 'updHomePill', { tag: updSt.latest.tag });
        }
      } else if (updBtn) {
        updBtn.remove?.();
      }
      return true;
    };
    root._hmUpdateHomeData = (nextData, nextCollapsed, nextCallbacks) => {
      curData = nextData;
      curCollapsed = nextCollapsed;
      if (nextCallbacks) curCallbacks = nextCallbacks;
      const updated = updateBodyUi(curCollapsed);
      if (updated && !bodyAnimCleanup) {
        syncPointerAll();
      }
      return updated;
    };
    root.querySelector('[data-hm-home="toggle"]')?.addEventListener('click', (ev) => {
      if (typeof ev?.clientX === 'number' && typeof ev?.clientY === 'number' && (ev.clientX !== 0 || ev.clientY !== 0)) {
        root._hmLastPointer = { x: ev.clientX, y: ev.clientY };
      }
      if (bodyAnimCleanup) {
        bodyAnimCleanup(false);
        bodyAnimCleanup = null;
      }
      const bodyEl = root.querySelector('.hm-home-body');
      const prevBodyH = bodyEl ? bodyEl.getBoundingClientRect().height : 0;

      curCollapsed = !curCollapsed;
      saveHomeCollapsed(curCollapsed);
      root._hmHomeKey = getHomeKey(curData, curCollapsed, curCallbacks?.updateStatus, curCallbacks?.prefs);

      if (!updateBodyUi(curCollapsed)) {
        root._hmHomeKey = '';
        root._hmHomeShellKey = '';
        root._hmUpdateHomeData = null;
        renderHomeHeatmapCard(root, curData, curCallbacks);
        return;
      }

      const reducedMotion = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
      bodyEl.style.height = '';
      bodyEl.style.overflow = '';
      bodyEl.style.transition = '';
      bodyEl.removeAttribute('data-hm-swapping');
      const nextBodyH = bodyEl.getBoundingClientRect().height;

      if (!reducedMotion && prevBodyH > 0 && Math.abs(nextBodyH - prevBodyH) > 2 && typeof requestAnimationFrame === 'function') {
        let loopRaf = 0;
        let doneTimer = 0;
        let finished = false;
        const finish = (clearStyles) => {
          if (finished) return;
          finished = true;
          if (loopRaf && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(loopRaf);
            loopRaf = 0;
          }
          if (doneTimer) {
            clearTimeout(doneTimer);
            doneTimer = 0;
          }
          bodyEl.removeEventListener('transitionend', onTransitionEnd);
          if (clearStyles) {
            bodyEl.style.height = '';
            bodyEl.style.overflow = '';
            bodyEl.style.transition = '';
            bodyEl.removeAttribute('data-hm-swapping');
            if (card.isConnected) syncPointerAll();
          }
          if (bodyAnimCleanup === finish) bodyAnimCleanup = null;
        };
        const onTransitionEnd = (te) => {
          if (te.target === bodyEl && te.propertyName === 'height') finish(true);
        };
        bodyAnimCleanup = finish;

        bodyEl.style.height = `${prevBodyH}px`;
        bodyEl.style.overflow = 'hidden';
        bodyEl.style.transition = 'none';
        bodyEl.setAttribute('data-hm-swapping', '1');
        void bodyEl.offsetHeight;
        bodyEl.style.transition = 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        bodyEl.style.height = `${nextBodyH}px`;
        bodyEl.addEventListener('transitionend', onTransitionEnd);
        doneTimer = setTimeout(() => finish(true), 260);
        syncPointerAll();

        const tick = () => {
          if (finished || !card.isConnected) return;
          syncPointerAll();
          loopRaf = requestAnimationFrame(tick);
        };
        loopRaf = requestAnimationFrame(tick);
      } else {
        syncPointerAll();
        if (typeof requestAnimationFrame === 'function') {
          let settleRaf = requestAnimationFrame(() => {
            settleRaf = 0;
            if (bodyAnimCleanup === cancelSettle) bodyAnimCleanup = null;
            if (card.isConnected) syncPointerAll();
          });
          const cancelSettle = () => {
            if (settleRaf && typeof cancelAnimationFrame === 'function') {
              cancelAnimationFrame(settleRaf);
              settleRaf = 0;
            }
            if (bodyAnimCleanup === cancelSettle) bodyAnimCleanup = null;
          };
          bodyAnimCleanup = cancelSettle;
        }
      }
    });
    root._hmHomeKey = renderKey;
    root._hmHomeShellKey = shellKey;
  }

  return {
    buildHomeHtml,
    renderHomeHeatmapCard,
  };
}
