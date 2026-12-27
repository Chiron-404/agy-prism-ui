// Insights interactive day hover tip, pinned day detail popover, and Shadow DOM listener cleanup.

export function createDayPopoverModule(h) {
  const {
    hmT,
    hmFmt,
    html,
    rawHtml,
    safeCssColor,
    clearEl,
    setSafeHtml,
    fmtTok,
    fmtUsd,
    getLevelColor,
    fmtCountUnit,
    formatCompactDay,
    getWeekdayLabel,
  } = h;
  function buildDayPopSafe(day, palette, lang = 'zh-CN') {
    const t = Math.max(0, Number(day.t) || 0);
    const i = Math.max(0, Number(day.i) || 0);
    const c = Math.max(0, Number(day.c) || 0);
    const o = Math.max(0, Number(day.o) || 0);
    const sum = Math.max(1, i + c + o);
    const hitPct = i + c > 0 ? ((c / (i + c)) * 100).toFixed(1) : '0.0';
    const dotColor = safeCssColor(palette[Math.max(0, Math.min(palette.length - 1, day.l || 0))] || palette[0]);
    const wk = getWeekdayLabel(day.d, lang);
    const convCount = Math.max(0, Number(day.n) || 0);
    const reqs = Math.max(0, Number(day.r ?? day.reqs) || 0);
    const think = Math.max(0, Number(day.th ?? day.k) || 0);
    const convLabel = fmtCountUnit(convCount, 'convsUnit', lang);
    const reqLabel = fmtCountUnit(reqs, 'reqsUnit', lang);
    const subParts = [convLabel];
    if (reqs > 0) subParts.push(reqLabel);
    const costLabel = day.usd > 0 ? fmtUsd(day.usd) : '';
    const cacheText = c > 0 ? `${fmtTok(c)} (${hitPct}%)` : '0';
    const outText = think > 0 ? `${fmtTok(o)} (${hmFmt(lang, 'inclThink', { val: fmtTok(think) })})` : fmtTok(o);

    const cells = t > 0
      ? [
          html`<div class="hm-dp-cell"><span class="hm-dp-k">${hmT(lang, 'dpInput')}</span><span class="hm-dp-v">${fmtTok(i)}</span></div>`,
          ...(c > 0 ? [html`<div class="hm-dp-cell"><span class="hm-dp-k">${hmT(lang, 'dpCache')}</span><span class="hm-dp-v">${cacheText}</span></div>`] : []),
          html`<div class="hm-dp-cell"><span class="hm-dp-k">${hmT(lang, 'dpOutput')}</span><span class="hm-dp-v">${outText}</span></div>`,
          ...(costLabel ? [html`<div class="hm-dp-cell"><span class="hm-dp-k">${hmT(lang, 'dpEstCost')}</span><span class="hm-dp-v">${costLabel}</span></div>`] : []),
        ]
      : [];

    return html`<div class="hm-dp-head">  <div class="hm-dp-date-wrap"><span class="hm-dp-dot" style="background:${dotColor}"></span><span class="hm-dp-date">${day.d}</span>${wk ? html`<span class="hm-dp-wk">${wk}</span>` : ''}</div>  <button type="button" class="hm-dp-close" data-hm-dp-close aria-label="${hmT(lang, 'close')}">×</button></div><div class="hm-dp-hero"><span class="hm-dp-total">${fmtTok(t)}</span><span class="hm-dp-sub">${subParts.join(' · ')}</span></div>${t > 0 ? html`<div class="hm-dp-bar"><span class="hm-dp-seg-in" style="width:${(i / sum * 100).toFixed(1)}%"></span><span class="hm-dp-seg-ca" style="width:${(c / sum * 100).toFixed(1)}%"></span><span class="hm-dp-seg-out" style="width:${(o / sum * 100).toFixed(1)}%"></span></div>` : ''}${cells.length ? html`<div class="hm-dp-grid">${cells}</div>` : ''}`;
  }

  function buildDayPopInner(day, palette, lang = 'zh-CN') {
    return buildDayPopSafe(day, palette, lang).value;
  }

  function bindDayPopover(root, containerEl, cells, attrName, palette, onHover, lang = 'zh-CN') {
    const pop = root.querySelector('[data-hm-day-pop]');
    const tip = root.querySelector('[data-hm-hover-tip]');
    if (!pop || !containerEl) return;
    let openCell = null;

    const restoreHostZ = () => {
      if (!root.host || root.host.dataset.hmOrigZ === undefined) return;
      root.host.style.zIndex = root.host.dataset.hmOrigZ;
      delete root.host.dataset.hmOrigZ;
    };
    const raiseHostZ = (minZ) => {
      if (!root.host) return;
      if (root.host.dataset.hmOrigZ === undefined) {
        root.host.dataset.hmOrigZ = root.host.style.zIndex || '';
      }
      const cur = Number(root.host.style.zIndex);
      if (!Number.isFinite(cur) || cur < minZ) {
        root.host.style.zIndex = String(minZ);
      }
    };

    const hideTip = () => {
      if (tip) {
        tip.hidden = true;
        clearEl(tip);
      }
      if (pop.hidden) restoreHostZ();
    };

    const showTipForCell = (cell, day) => {
      if (!tip || !pop.hidden) return;
      raiseHostZ(20);
      const dotColor = safeCssColor(palette[Math.max(0, Math.min(palette.length - 1, day.l || 0))] || palette[0]);
      const convCount = Math.max(0, Number(day.n) || 0);
      const convText = fmtCountUnit(convCount, 'convsUnit', lang);
      setSafeHtml(tip, html`<span class="hm-ht-dot" style="background:${dotColor}"></span><span>${day.d}</span><span class="hm-ht-sep">·</span><span class="hm-ht-val">${fmtTok(day.t)}</span><span class="hm-ht-sub">· ${convText}</span>`);
      tip.hidden = false;
      const cRect = containerEl.getBoundingClientRect();
      const sRect = cell.getBoundingClientRect();
      const tipW = tip.offsetWidth || 180;
      const tipH = tip.offsetHeight || 28;
      let left = sRect.left - cRect.left + sRect.width / 2 - tipW / 2;
      left = Math.max(8, Math.min(Math.max(8, cRect.width - tipW - 8), left));
      let top = sRect.top - cRect.top - tipH - 7;
      if (top < 6 || sRect.top - tipH - 7 < 8) {
        top = sRect.bottom - cRect.top + 7;
      }
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
    };

    const closePop = () => {
      pop.hidden = true;
      clearEl(pop);
      restoreHostZ();
      if (openCell) {
        openCell.removeAttribute('data-selected');
        openCell = null;
      }
    };

    const showForCell = (cell, day) => {
      hideTip();
      if (openCell === cell && !pop.hidden) {
        closePop();
        return;
      }
      if (openCell) openCell.removeAttribute('data-selected');
      openCell = cell;
      cell.setAttribute('data-selected', 'true');
      raiseHostZ(30);
      setSafeHtml(pop, buildDayPopSafe(day, palette, lang));
      pop.hidden = false;

      const cRect = containerEl.getBoundingClientRect();
      const sRect = cell.getBoundingClientRect();
      const popW = pop.offsetWidth || 256;
      const popH = pop.offsetHeight || 168;
      let left = sRect.left - cRect.left + sRect.width / 2 - popW / 2;
      left = Math.max(8, Math.min(Math.max(8, cRect.width - popW - 8), left));
      const preferBelow = (sRect.top - cRect.top < popH + 14) && (sRect.bottom - cRect.top + popH + 14 <= Math.max(cRect.height + 16, 220));
      let top = preferBelow ? (sRect.bottom - cRect.top + 8) : (sRect.top - cRect.top - popH - 8);
      if (sRect.top + (top - (sRect.top - cRect.top)) < 12) {
        top = sRect.bottom - cRect.top + 8;
      }
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;

      pop.querySelector('[data-hm-dp-close]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closePop();
      });
    };

    for (const cell of root.querySelectorAll('.hm-cell')) {
      const idx = Number(cell.getAttribute(attrName));
      const day = cells[idx];
      if (!day || !day.d) continue;
      cell.addEventListener('mouseenter', () => {
        onHover?.(day);
        showTipForCell(cell, day);
      });
      cell.addEventListener('mouseleave', hideTip);
      cell.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onHover?.(day);
        showForCell(cell, day);
      });
    }

    hideTip();
    if (!pop.hidden) closePop();
    if (!pop.dataset.hmPopClickBound) {
      pop.dataset.hmPopClickBound = '1';
      pop.addEventListener('click', (ev) => ev.stopPropagation());
    }
    if (root._hmOutsidePopHandler) {
      if (typeof document !== 'undefined') document.removeEventListener('click', root._hmOutsidePopHandler);
      root.removeEventListener('click', root._hmOutsidePopHandler);
    }
    let lastHandledClick = null;
    root._hmOutsidePopHandler = (ev) => {
      if (ev && ev === lastHandledClick) return;
      lastHandledClick = ev || null;
      if (root.host && root.host.isConnected === false) {
        cleanupHeatmapRoot(root);
        return;
      }
      hideTip();
      if (!pop.hidden) closePop();
    };
    root.addEventListener('click', root._hmOutsidePopHandler);
    if (typeof document !== 'undefined') document.addEventListener('click', root._hmOutsidePopHandler);
  }

  function cleanupHeatmapRoot(root) {
    if (!root) return;
    if (root._hmOutsidePopHandler) {
      if (typeof document !== 'undefined') document.removeEventListener('click', root._hmOutsidePopHandler);
      root.removeEventListener?.('click', root._hmOutsidePopHandler);
      root._hmOutsidePopHandler = null;
    }
    if (root._hmHomeNearCleanup) {
      root._hmHomeNearCleanup();
      root._hmHomeNearCleanup = null;
    }
    if (root._tipDispose) {
      root._tipDispose();
      root._tipDispose = null;
    }
    root._hmHomeShellKey = '';
    root._hmUpdateHomeData = null;
    root._hmLastPointer = null;
    if (root.host && root.host.dataset?.hmOrigZ !== undefined) {
      root.host.style.zIndex = root.host.dataset.hmOrigZ;
      delete root.host.dataset.hmOrigZ;
    }
  }

  return {
    buildDayPopSafe,
    buildDayPopInner,
    bindDayPopover,
    cleanupHeatmapRoot,
  };
}
