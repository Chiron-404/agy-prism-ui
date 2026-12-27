// Insights full 52-week dashboard view builder and interactive Shadow DOM renderer.

export function createFullHeatmapView(h, dayPop, styles) {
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
    fmtUsd,
    fmtCountUnit,
    buildDynamicPalette,
    getScaleSignature,
    getUpdateSignature,
    getOriginsSignature,
    buildOriginsBadgeInfo,
    buildUpdatePanelHtml,
    buildLegendHtml,
    loadSavedTheme,
    saveTheme,
    detectDarkMode,
    pickDefaultDay,
    buildHeatmapSvg,
    build14DaySvg,
    buildMonthlySvg,
  } = h;
  const { bindDayPopover, cleanupHeatmapRoot } = dayPop;
  const { buildFullHeatmapCss } = styles;

  function buildFullHtml(data, { source = 'all', themeName = loadSavedTheme(), dark = detectDarkMode(), showClose = true, prefs = null, optOpen = false, hasOpticalControl = false, updateStatus = null, updOpen = false, hasUpdateControl = false } = {}) {
    const lang = resolveHmLang(prefs);
    const theme = THEMES[themeName] || THEMES[DEFAULT_THEME];
    const activeSource = ['all', 'app', 'ide', 'cli'].includes(source) ? source : 'all';
    const bucket = data?.sources?.[activeSource] || data?.sources?.all;
    const palette = buildDynamicPalette(dark ? theme.dark : theme.light, bucket?.weeks52?.scale?.levels);
    const accent = dark ? theme.accentDark : theme.accent;
    const totals = bucket?.totals || { totalTokens: 0, inputTokens: 0, cacheTokens: 0, outputTokens: 0, cacheHitRate: 0, conversationCount: 0, mainCount: 0, subagentCount: 0 };
    const activity = bucket?.activity || { activeDays: 0, currentStreak: 0, longestStreak: 0, peakDay: null };
    const defaultDay = pickDefaultDay(bucket);

    const style = buildFullHeatmapCss({
      accent,
      dark,
      showClose,
      tooltipCss: globalThis.__agyPrismPresentation?.OPTICAL_TOOLTIP_CSS || '',
    });

    const sources = [
      ['all', hmT(lang, 'sourceAll')],
      ['app', 'App'],
      ['ide', 'IDE'],
      ['cli', 'CLI'],
    ];

    const iconSvg = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.4" opacity="0.45"/><rect x="9" y="1.5" width="5.5" height="5.5" rx="1.4" opacity="0.75"/><rect x="1.5" y="9" width="5.5" height="5.5" rx="1.4" opacity="0.75"/><rect x="9" y="9" width="5.5" height="5.5" rx="1.4"/></svg>';

    const pLight = prefs?.opticalLightTheme || 'crystal';
    const pDark = prefs?.opticalDarkTheme || 'obsidian';
    const optPanel = hasOpticalControl ? `<div class="hm-opt-wrap">`
      + `<button type="button" class="hm-btn" data-hm-action="optical-toggle" aria-expanded="${optOpen ? 'true' : 'false'}">${esc(hmT(lang, 'appearance'))}</button>`
      + `<div class="hm-opt-pop" data-open="${optOpen ? 'true' : 'false'}" aria-hidden="${optOpen ? 'false' : 'true'}">`
      + `  <div class="hm-opt-row"><span class="hm-opt-lbl">${esc(hmT(lang, 'langLabel'))}</span><span class="hm-opt-picks">`
      + `    <button type="button" class="hm-opt-pick" data-opt-lang="zh-CN" data-active="${lang === 'zh-CN'}">简中</button>`
      + `    <button type="button" class="hm-opt-pick" data-opt-lang="zh-TW" data-active="${lang === 'zh-TW'}">繁中</button>`
      + `    <button type="button" class="hm-opt-pick" data-opt-lang="en" data-active="${lang === 'en'}">EN</button>`
      + `    <button type="button" class="hm-opt-pick" data-opt-lang="ja" data-active="${lang === 'ja'}">日本語</button>`
      + `  </span></div>`
      + `  <div class="hm-opt-row"><span class="hm-opt-lbl">${esc(hmT(lang, 'lightPalette'))}</span><span class="hm-opt-picks">`
      + `    <button type="button" class="hm-opt-pick" data-opt-key="opticalLightTheme" data-opt-val="crystal" title="Frost" data-active="${pLight === 'crystal'}">${esc(hmT(lang, 'optFrost'))}</button>`
      + `    <button type="button" class="hm-opt-pick" data-opt-key="opticalLightTheme" data-opt-val="alabaster" title="Ivory" data-active="${pLight === 'alabaster'}">${esc(hmT(lang, 'optIvory'))}</button>`
      + `    <button type="button" class="hm-opt-pick" data-opt-key="opticalLightTheme" data-opt-val="native" data-active="${pLight === 'native'}">${esc(hmT(lang, 'optNative'))}</button>`
      + `  </span></div>`
      + `  <div class="hm-opt-row"><span class="hm-opt-lbl">${esc(hmT(lang, 'darkPalette'))}</span><span class="hm-opt-picks">`
      + `    <button type="button" class="hm-opt-pick" data-opt-key="opticalDarkTheme" data-opt-val="obsidian" title="Noir" data-active="${pDark === 'obsidian'}">${esc(hmT(lang, 'optNoir'))}</button>`
      + `    <button type="button" class="hm-opt-pick" data-opt-key="opticalDarkTheme" data-opt-val="warm" title="Graphite" data-active="${pDark === 'warm'}">${esc(hmT(lang, 'optGraphite'))}</button>`
      + `    <button type="button" class="hm-opt-pick" data-opt-key="opticalDarkTheme" data-opt-val="native" data-active="${pDark === 'native'}">${esc(hmT(lang, 'optNative'))}</button>`
      + `  </span></div>`
      + `  <div class="hm-opt-checks">`
      + `    <label class="hm-opt-chk"><input type="checkbox" data-opt-chk="opticalPrismRim"${prefs?.opticalPrismRim !== false ? ' checked' : ''}/><span>${esc(hmT(lang, 'optPrismRim'))}</span></label>`
      + `    <label class="hm-opt-chk"><input type="checkbox" data-opt-chk="opticalGlass"${prefs?.opticalGlass !== false ? ' checked' : ''}/><span>${esc(hmT(lang, 'optGlass'))}</span></label>`
      + `    <label class="hm-opt-chk"><input type="checkbox" data-opt-chk="opticalMotion"${prefs?.opticalMotion !== false ? ' checked' : ''}/><span>${esc(hmT(lang, 'optMotion'))}</span></label>`
      + `    <label class="hm-opt-chk"><input type="checkbox" data-opt-chk="opticalCodeTools"${prefs?.opticalCodeTools !== false ? ' checked' : ''}/><span>${esc(hmT(lang, 'optCodeTools'))}</span></label>`
      + `  </div>`
      + `  <div class="hm-opt-row" style="justify-content:flex-end"><button type="button" class="hm-btn" data-hm-action="optical-reset" style="padding:3px 9px;font-size:11.5px">${esc(hmT(lang, 'optReset'))}</button></div>`
      + `</div></div>` : '';

    const updPanel = buildUpdatePanelHtml({ updateStatus, prefs, updOpen, hasUpdateControl, lang });

    const daysUnit = hmT(lang, 'kpiDaysUnit');
    const activeDaysVal = (lang === 'en' || lang === 'ja') ? `${activity.activeDays || 0}${daysUnit}` : `${activity.activeDays || 0} ${daysUnit}`;
    const peakDaySuffix = activity.peakDay ? ` · ${activity.peakDay.d.slice(5)}` : '';

    const wrapOpen = showClose
      ? '<div class="hm-shell"><div class="hm-shell-bar" aria-hidden="true"></div><div class="hm-sheet"><div class="hm-wrap">'
      : '<div class="hm-wrap">';
    const wrapClose = showClose ? '</div></div></div>' : '</div>';

    const originsBadge = buildOriginsBadgeInfo(data?.origins, lang);
    const badgeAttrs = originsBadge.title
      ? ` class="hm-badge" data-hm-origins="cross" title="${esc(originsBadge.title)}"`
      : ' class="hm-badge"';
    const livePillLabel = data?.scanning ? hmT(lang, 'scanningPill') : 'Live';

    return `${style}${wrapOpen}<div class="hm-container">`
      + `<div class="hm-topbar">`
      + `  <div class="hm-brand"><span class="hm-logo">${iconSvg}</span><span class="hm-title">Insights</span><span${badgeAttrs}>${esc(originsBadge.text)}</span></div>`
      + `  <div class="hm-actions">`
      + `    <span class="hm-live-pill"><span class="hm-live-dot"></span>${esc(livePillLabel)}</span>`
      + updPanel
      + optPanel
      + `    <button type="button" class="hm-btn" data-hm-action="refresh">${esc(hmT(lang, 'refresh'))}</button>`
      + (showClose ? `<button type="button" class="hm-btn" data-hm-action="close">${esc(hmT(lang, 'close'))}</button>` : '')
      + `  </div>`
      + `</div>`
      + `<div class="hm-controls">`
      + `  <div class="hm-seg" role="tablist">${sources.map(([k, lbl]) => {
          const cnt = Math.max(0, Number(data?.counts?.[k]) || 0);
          return `<button type="button" class="hm-src-btn" data-hm-src="${k}" data-active="${activeSource === k}">${esc(lbl)}${cnt > 0 && k !== 'all' ? ` (${cnt})` : ''}</button>`;
        }).join('')}</div>`
      + `  <div class="hm-palettes"><span>${esc(hmT(lang, 'palette'))}</span>${Object.entries(THEMES).map(([k, th]) => `<button type="button" class="hm-swatch" data-hm-theme="${k}" data-active="${themeName === k}" style="background-image:${th.swatch}" title="${esc(th.label)}"></button>`).join('')}</div>`
      + `</div>`
      + `<div class="hm-kpi-grid">`
      + `  <div class="hm-card hm-kpi-hover" tabindex="0"><div class="hm-kpi-label">${esc(hmT(lang, 'kpiTotalTokens'))}</div><div class="hm-kpi-val">${esc(fmtTok(totals.totalTokens))}</div><div class="hm-kpi-sub">In ${esc(fmtTok(totals.inputTokens))} · Cache ${esc(fmtTok(totals.cacheTokens))} · Out ${esc(fmtTok(totals.outputTokens))}</div>`
      + `    <div class="hm-kpi-pop" role="tooltip">`
      + `      <div class="hm-kpi-pop-row"><span>${esc(hmT(lang, 'kpiTotal'))}</span><strong>${esc(fmtTok(totals.totalTokens))}</strong></div>`
      + `      <div class="hm-kpi-pop-row"><span>${esc(hmT(lang, 'kpiUncachedIn'))}</span><strong>${esc(fmtTok(totals.inputTokens))}</strong></div>`
      + `      <div class="hm-kpi-pop-row"><span>${esc(hmT(lang, 'kpiCacheRead'))}</span><strong>${esc(fmtTok(totals.cacheTokens))} (${(Number(totals.cacheHitRate) || 0).toFixed(1)}%)</strong></div>`
      + `      <div class="hm-kpi-pop-row"><span>${esc(hmT(lang, 'kpiOutput'))}</span><strong>${esc(fmtTok(totals.outputTokens))}</strong></div>`
      + ((totals.thinkingTokens || 0) > 0 ? `<div class="hm-kpi-pop-row"><span>${esc(hmT(lang, 'kpiThinking'))}</span><strong>${esc(fmtTok(totals.thinkingTokens))}</strong></div>` : '')
      + ((totals.totalCostUsd || 0) > 0 ? `<div class="hm-kpi-pop-row"><span>${esc(hmT(lang, 'kpiEstCost'))}</span><strong>${esc(fmtUsd(totals.totalCostUsd))}</strong></div>` : '')
      + `    </div>`
      + `  </div>`
      + `  <div class="hm-card" title="${esc(hmFmt(lang, 'kpiLongestTitle', { max: activity.longestStreak || 0 }))}"><div class="hm-kpi-label">${esc(hmT(lang, 'kpiActiveStreak'))}</div><div class="hm-kpi-val">${esc(activeDaysVal)}</div><div class="hm-kpi-sub">${esc(hmFmt(lang, 'kpiCurStreak', { cur: activity.currentStreak || 0, max: activity.longestStreak || 0 }))}</div></div>`
      + `  <div class="hm-card"><div class="hm-kpi-label">${esc(hmT(lang, 'kpiTotalConvs'))}</div><div class="hm-kpi-val">${Math.max(0, Number(totals.conversationCount) || 0)}</div><div class="hm-kpi-sub">${esc(hmFmt(lang, 'kpiMainConvs', { main: Math.max(0, Number(totals.mainCount) || 0), sub: Math.max(0, Number(totals.subagentCount) || 0) }))}</div></div>`
      + `  <div class="hm-card"><div class="hm-kpi-label">${esc(hmT(lang, 'kpiPeakDay'))}</div><div class="hm-kpi-val">${esc(activity.peakDay ? fmtTok(activity.peakDay.t) : '0')}</div><div class="hm-kpi-sub">${esc(hmFmt(lang, 'kpiCacheHit', { pct: (Number(totals.cacheHitRate) || 0).toFixed(1), day: peakDaySuffix }))}</div></div>`
      + `</div>`
      + `<div class="hm-card" data-hm-full-card style="position:relative">`
      + `  <div class="hm-card-head"><span class="hm-card-title">${esc(hmT(lang, 'chart52w'))}</span>${buildLegendHtml(palette, bucket?.weeks52?.scale, lang)}</div>`
      + (bucket ? buildHeatmapSvg(bucket.weeks52, theme, dark, false, palette, lang) : `<div class="hm-empty">${esc(hmT(lang, 'chartLoading'))}</div>`)
      + `  <div class="hm-hover-tip" data-hm-hover-tip hidden></div>`
      + `  <div class="hm-day-pop" data-hm-day-pop hidden></div>`
      + `</div>`
      + `<div class="hm-charts-grid">`
      + `  <div class="hm-card"><div class="hm-card-head"><span class="hm-card-title">${esc(hmT(lang, 'chart14d'))}</span><span class="hm-card-meta" data-hm-meta14>${esc(bucket?.last14Days?.length ? hmFmt(lang, 'chart14dToday', { val: fmtTok(bucket.last14Days.at(-1).t) }) : '')}</span></div>${bucket ? build14DaySvg(bucket.last14Days, theme, dark, lang) : ''}</div>`
      + `  <div class="hm-card"><div class="hm-card-head"><span class="hm-card-title">${esc(hmT(lang, 'chartMonthly'))}</span><span class="hm-card-meta" data-hm-meta-mon>${esc(bucket?.monthly?.length ? hmFmt(lang, 'chartMonthlyCum', { val: fmtTok(bucket.monthly.at(-1).cum) }) : '')}</span></div>${bucket ? buildMonthlySvg(bucket.monthly, theme, dark, lang) : ''}</div>`
      + `</div>`
      + `</div>${wrapClose}`;
  }

  function renderFullHeatmap(root, data, callbacks = {}) {
    if (!root) return;
    const state = root._hmState || (root._hmState = {
      source: callbacks.source || 'all',
      theme: loadSavedTheme(),
      optOpen: false,
      updOpen: false,
    });
    if (callbacks.source) state.source = callbacks.source;
    if (typeof callbacks.updOpen === 'boolean' && callbacks.updOpen !== root._hmLastCbUpdOpen) {
      root._hmLastCbUpdOpen = callbacks.updOpen;
      state.updOpen = callbacks.updOpen;
      if (state.updOpen) state.optOpen = false;
    }
    const dark = detectDarkMode();
    const bucket = data?.sources?.[state.source] || data?.sources?.all;
    const days = bucket?.weeks52?.days || [];
    const last14 = bucket?.last14Days || [];
    const monthly = bucket?.monthly || [];
    const prefs = callbacks.prefs || null;
    const lang = resolveHmLang(prefs);
    const hasOpticalControl = typeof callbacks.onUpdatePrefs === 'function';
    const hasUpdateControl = typeof callbacks.onCheckUpdate === 'function' || typeof callbacks.onApplyUpdate === 'function';
    const prefSig = prefs ? [prefs.language, prefs.opticalLightTheme, prefs.opticalDarkTheme, prefs.opticalPrismRim, prefs.opticalGlass, prefs.opticalMotion, prefs.opticalCodeTools, prefs.updateChannel, prefs.autoCheckUpdates].join(':') : '';
    const scaleSig = getScaleSignature(bucket?.weeks52?.scale);
    const updSig = getUpdateSignature(callbacks.updateStatus);
    const originsSig = getOriginsSignature(data?.origins);
    const renderKey = JSON.stringify([39, data?.generatedAt || 0, Boolean(data?.scanning), originsSig, state.source, state.theme, dark, callbacks.showClose !== false, hasOpticalControl, hasUpdateControl, prefSig, scaleSig, updSig]);
    if (root._hmRenderKey === renderKey) {
      const uPop = root.querySelector('.hm-upd-pop');
      const uBtn = root.querySelector('[data-hm-action="update-toggle"]');
      const oPop = root.querySelector('.hm-opt-pop');
      const oBtn = root.querySelector('[data-hm-action="optical-toggle"]');
      if (uPop && uPop.getAttribute('data-open') !== (state.updOpen ? 'true' : 'false')) {
        uPop.setAttribute('data-open', state.updOpen ? 'true' : 'false');
        uPop.setAttribute('aria-hidden', state.updOpen ? 'false' : 'true');
        uBtn?.setAttribute('aria-expanded', state.updOpen ? 'true' : 'false');
      }
      if (oPop && oPop.getAttribute('data-open') !== (state.optOpen ? 'true' : 'false')) {
        oPop.setAttribute('data-open', state.optOpen ? 'true' : 'false');
        oPop.setAttribute('aria-hidden', state.optOpen ? 'false' : 'true');
        oBtn?.setAttribute('aria-expanded', state.optOpen ? 'true' : 'false');
      }
      return;
    }
    root._hmRenderKey = renderKey;
    root._tipDispose?.();
    root._tipDispose = null;

    setSafeHtml(root, rawHtml(buildFullHtml(data, {
      source: state.source,
      themeName: state.theme,
      dark,
      showClose: callbacks.showClose !== false,
      prefs,
      optOpen: state.optOpen,
      hasOpticalControl,
      updateStatus: callbacks.updateStatus || null,
      updOpen: state.updOpen,
      hasUpdateControl,
    })));

    const fullCard = root.querySelector('[data-hm-full-card]');
    const themeObj = THEMES[state.theme] || THEMES[DEFAULT_THEME];
    const palette = buildDynamicPalette(dark ? themeObj.dark : themeObj.light, bucket?.weeks52?.scale?.levels);
    bindDayPopover(root, fullCard, days, 'data-day-idx', palette, null, lang);

    const meta14 = root.querySelector('[data-hm-meta14]');
    for (const bar of root.querySelectorAll('.hm-bar14')) {
      const idx = Number(bar.getAttribute('data-b14-idx'));
      const d = last14[idx];
      if (d && meta14) {
        const convText = fmtCountUnit(d.n || 0, 'convsUnit', lang);
        bar.addEventListener('mouseenter', () => {
          meta14.textContent = `${d.label} · ${fmtTok(d.t)} · ${convText}`;
        });
      }
    }

    const metaMon = root.querySelector('[data-hm-meta-mon]');
    for (const node of root.querySelectorAll('[data-mon-idx]')) {
      const idx = Number(node.getAttribute('data-mon-idx'));
      const m = monthly[idx];
      if (m && metaMon) {
        node.addEventListener('mouseenter', () => {
          metaMon.textContent = hmFmt(lang, 'chartMonthlyMonth', { m: m.m, t: fmtTok(m.t), cum: fmtTok(m.cum) });
        });
      }
    }

    for (const btn of root.querySelectorAll('[data-hm-src]')) {
      btn.addEventListener('click', () => {
        state.source = btn.getAttribute('data-hm-src') || 'all';
        root._hmRenderKey = '';
        renderFullHeatmap(root, data, callbacks);
      });
    }

    for (const sw of root.querySelectorAll('[data-hm-theme]')) {
      sw.addEventListener('click', () => {
        state.theme = sw.getAttribute('data-hm-theme') || DEFAULT_THEME;
        saveTheme(state.theme);
        root._hmRenderKey = '';
        renderFullHeatmap(root, data, callbacks);
        callbacks.onThemeChange?.(state.theme);
      });
    }

    const optToggleBtn = root.querySelector('[data-hm-action="optical-toggle"]');
    const optPop = root.querySelector('.hm-opt-pop');
    const updToggleBtn = root.querySelector('[data-hm-action="update-toggle"]');
    const updPop = root.querySelector('.hm-upd-pop');
    const setOptOpen = (next) => {
      state.optOpen = Boolean(next);
      if (optPop) {
        optPop.setAttribute('data-open', state.optOpen ? 'true' : 'false');
        optPop.setAttribute('aria-hidden', state.optOpen ? 'false' : 'true');
      }
      if (optToggleBtn) {
        optToggleBtn.setAttribute('aria-expanded', state.optOpen ? 'true' : 'false');
      }
    };
    const setUpdOpen = (next) => {
      state.updOpen = Boolean(next);
      if (updPop) {
        updPop.setAttribute('data-open', state.updOpen ? 'true' : 'false');
        updPop.setAttribute('aria-hidden', state.updOpen ? 'false' : 'true');
      }
      if (updToggleBtn) {
        updToggleBtn.setAttribute('aria-expanded', state.updOpen ? 'true' : 'false');
      }
      callbacks.onUpdOpenChange?.(state.updOpen);
    };
    optToggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!state.optOpen && state.updOpen) setUpdOpen(false);
      setOptOpen(!state.optOpen);
    });
    updToggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!state.updOpen && state.optOpen) setOptOpen(false);
      setUpdOpen(!state.updOpen);
    });
    optPop?.addEventListener('click', (e) => e.stopPropagation());
    updPop?.addEventListener('click', (e) => e.stopPropagation());
    root.querySelector('.hm-wrap')?.addEventListener('click', () => {
      if (state.optOpen) setOptOpen(false);
      if (state.updOpen) setUpdOpen(false);
    });
    for (const chBtn of root.querySelectorAll('[data-upd-channel]')) {
      chBtn.addEventListener('click', () => {
        const ch = chBtn.getAttribute('data-upd-channel');
        if (!ch) return;
        callbacks.onUpdatePrefs?.({ updateChannel: ch });
        if (!callbacks.updateStatus?.lastCheckedAt || callbacks.updateStatus?.state === 'error') {
          callbacks.onCheckUpdate?.(ch);
        }
      });
    }
    const updChk = root.querySelector('[data-upd-chk="autoCheckUpdates"]');
    updChk?.addEventListener('change', () => {
      callbacks.onUpdatePrefs?.({ autoCheckUpdates: updChk.checked });
    });
    root.querySelector('[data-hm-action="update-check"]')?.addEventListener('click', () => {
      callbacks.onCheckUpdate?.(prefs?.updateChannel || callbacks.updateStatus?.channel || 'stable');
    });
    root.querySelector('[data-hm-action="update-apply"]')?.addEventListener('click', () => {
      callbacks.onApplyUpdate?.(prefs?.updateChannel || callbacks.updateStatus?.channel || 'stable');
    });
    for (const btn of root.querySelectorAll('[data-opt-lang]')) {
      btn.addEventListener('click', () => {
        const nextLang = btn.getAttribute('data-opt-lang');
        if (nextLang) callbacks.onUpdatePrefs?.({ language: nextLang, settingsLanguage: nextLang });
      });
    }
    for (const btn of root.querySelectorAll('[data-opt-key]')) {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-opt-key');
        const val = btn.getAttribute('data-opt-val');
        if (key && val) callbacks.onUpdatePrefs?.({ [key]: val });
      });
    }
    for (const chk of root.querySelectorAll('[data-opt-chk]')) {
      chk.addEventListener('change', () => {
        const key = chk.getAttribute('data-opt-chk');
        if (key) callbacks.onUpdatePrefs?.({ [key]: chk.checked });
      });
    }
    root.querySelector('[data-hm-action="optical-reset"]')?.addEventListener('click', () => {
      callbacks.onUpdatePrefs?.({
        opticalLightTheme: 'native',
        opticalDarkTheme: 'native',
        opticalPrismRim: false,
        opticalGlass: false,
        opticalMotion: false,
        opticalCodeTools: false,
      });
    });

    root.querySelector('[data-hm-action="refresh"]')?.addEventListener('click', () => {
      callbacks.onRefresh?.();
    });
    root.querySelector('[data-hm-action="close"]')?.addEventListener('click', () => {
      callbacks.onClose?.();
    });
    root._tipDispose = globalThis.__agyPrismPresentation?.bindOpticalTooltips?.(root) || null;
  }

  return {
    buildFullHtml,
    renderFullHeatmap,
  };
}
