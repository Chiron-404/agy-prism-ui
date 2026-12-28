// Insights formatting, safe HTML, dynamic palette interpolation, update panel, legends, and SVG chart builders.

export function createHeatmapHelpers({ THEMES, DEFAULT_THEME, MONTHS, SUPPORTED_HM_LOCALES, HM_I18N, fallbackVer }) {
  function resolveHmLang(prefs = null) {
    const req = String(prefs?.language || '');
    return HM_I18N[req] ? req : 'zh-CN';
  }
  function hmT(lang, key) {
    return HM_I18N[lang]?.[key] ?? HM_I18N['zh-CN'][key] ?? key;
  }
  function hmFmt(lang, key, vars = {}) {
    let s = String(hmT(lang, key));
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v ?? ''));
    return s;
  }

  function esc(v) {
    return String(v ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  const SAFE_HTML = Symbol.for('agyPrism.safeHtml');
  const rawHtml = (v) => Object.freeze({ [SAFE_HTML]: true, value: v == null ? '' : String(v) });
  const isSafeHtml = (v) => Boolean(v && typeof v === 'object' && v[SAFE_HTML] === true);
  function safeCssColor(color, fallback = 'transparent') {
    const s = String(color || '').trim();
    return /^(?:#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\([0-9.,%\s/+-]+\)|var\(--[a-zA-Z0-9_-]+(?:,\s*#[0-9a-fA-F]{3,8})?\)|transparent|currentColor)$/.test(s)
      ? s
      : fallback;
  }
  function html(strings, ...values) {
    let out = '';
    for (let i = 0; i < strings.length; i++) {
      out += strings[i];
      if (i >= values.length) continue;
      const v = values[i];
      if (v == null || v === false) continue;
      if (Array.isArray(v)) {
        for (const item of v) {
          if (item == null || item === false) continue;
          out += isSafeHtml(item) ? item.value : esc(item);
        }
      } else {
        out += isSafeHtml(v) ? v.value : esc(v);
      }
    }
    return rawHtml(out);
  }
  function clearEl(el) {
    if (!el) return;
    if (typeof el.replaceChildren === 'function') el.replaceChildren();
    else el.textContent = '';
  }
  function setSafeHtml(el, content) {
    if (!el) return;
    const markup = isSafeHtml(content) ? content.value : esc(content ?? '');
    if (!markup) {
      clearEl(el);
      return;
    }
    el.innerHTML = markup;
  }

  function fmtTok(n) {
    const v = Number(n) || 0;
    if (v >= 1e9) return (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(2).replace(/\.00$/, '') + 'K';
    return String(Math.round(v));
  }

  function fmtUsd(n) {
    const v = Number(n) || 0;
    return '$' + v.toFixed(2);
  }

  function parseHexColor(hex) {
    const raw = String(hex || '').trim();
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw);
    if (!m) return [0, 0, 0];
    const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255,
    ];
  }

  function srgbToLinear(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(c) {
    const cl = Math.max(0, Math.min(1, c));
    return cl <= 0.0031308 ? cl * 12.92 : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
  }

  function rgbToHex(r, g, b) {
    const ch = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
    return `#${ch(r)}${ch(g)}${ch(b)}`;
  }

  function buildDynamicPalette(basePalette, levelCount) {
    const base = Array.isArray(basePalette) && basePalette.length >= 2 ? basePalette : THEMES[DEFAULT_THEME].light;
    const stops = base.slice(1);
    const n = Math.max(1, Math.min(12, Math.round(Number(levelCount) || stops.length)));
    if (n === stops.length) return base.slice();
    if (n === 1) return [base[0], stops[stops.length - 1]];
    const linStops = stops.map(hex => parseHexColor(hex).map(srgbToLinear));
    const sampled = [];
    for (let i = 0; i < n; i++) {
      if (i === 0) {
        sampled.push(stops[0]);
        continue;
      }
      if (i === n - 1) {
        sampled.push(stops[stops.length - 1]);
        continue;
      }
      const pos = (i / (n - 1)) * (stops.length - 1);
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const a = linStops[idx];
      const b = linStops[Math.min(linStops.length - 1, idx + 1)];
      const r = linearToSrgb(a[0] + (b[0] - a[0]) * frac);
      const g = linearToSrgb(a[1] + (b[1] - a[1]) * frac);
      const bl = linearToSrgb(a[2] + (b[2] - a[2]) * frac);
      sampled.push(rgbToHex(r, g, bl));
    }
    return [base[0], ...sampled];
  }

  function getLevelColor(palette, level) {
    const idx = Math.max(0, Math.min(palette.length - 1, Number(level) || 0));
    return palette[idx] || palette[0];
  }

  function getScaleSignature(scale) {
    if (!scale) return '';
    const thr = Array.isArray(scale.thresholds) ? scale.thresholds.join(',') : '';
    return `${scale.levels || 0}:${scale.min || 0}:${scale.max || 0}:${thr}`;
  }

  function getUpdateSignature(upd) {
    if (!upd) return '';
    return [
      upd.currentVersion || '',
      upd.channel || '',
      upd.autoCheckUpdates ? 1 : 0,
      upd.state || '',
      upd.updateAvailable ? 1 : 0,
      upd.actionKind || '',
      upd.latest?.tag || '',
      upd.lastCheckedAt || 0,
      upd.error || '',
    ].join('|');
  }

  function getOriginsSignature(origins) {
    if (!origins?.crossBoundary || !Array.isArray(origins.items)) return '';
    return origins.items
      .map(it => `${it.id}:${it.label}:${it.conversations}:${it.tokens}:${it.status}`)
      .join('|');
  }

  function buildOriginsBadgeInfo(origins, lang = 'zh-CN') {
    if (!origins?.crossBoundary || !Array.isArray(origins.items) || origins.items.length === 0) {
      return { text: hmT(lang, 'readonlyBadge'), title: '', cross: false };
    }
    const cachedSuffix = hmT(lang, 'originCachedSuffix');
    const lines = [hmT(lang, 'originsTooltipHead')];
    for (const it of origins.items) {
      const convStr = fmtCountUnit(it.conversations, 'convsUnit', lang);
      const suffix = it.status === 'cached' ? cachedSuffix : '';
      lines.push(`${it.label} · ${convStr} · ${fmtTok(it.tokens)}${suffix}`);
    }
    return {
      text: hmT(lang, 'readonlyBadgeCross'),
      title: lines.join('\n'),
      cross: true,
    };
  }

  function fmtCheckTime(ms, lang = 'zh-CN') {
    const v = Number(ms) || 0;
    if (!v) return hmT(lang, 'updNotChecked');
    const d = new Date(v);
    if (!Number.isFinite(d.getTime())) return hmT(lang, 'updNotChecked');
    const p = n => String(n).padStart(2, '0');
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function buildUpdatePanelHtml({ updateStatus, prefs, updOpen, hasUpdateControl, lang = 'zh-CN' }) {
    if (!hasUpdateControl) return '';
    const upd = updateStatus || {};
    const curVer = String(upd.currentVersion || fallbackVer).replace(/^v/i, '');
    const channel = ['stable', 'preview', 'dev'].includes(prefs?.updateChannel || upd.channel) ? (prefs?.updateChannel || upd.channel) : 'stable';
    const autoCheck = prefs?.autoCheckUpdates !== undefined ? prefs.autoCheckUpdates !== false : upd.autoCheckUpdates !== false;
    const latest = upd.latest || null;
    const isChecking = Boolean(upd.checking || upd.state === 'checking');
    const isApplying = Boolean(upd.applying || upd.state === 'applying');
    const isApplied = upd.state === 'applied';
    const hasBadge = Boolean(upd.updateAvailable && !isApplying && !isApplied);
    const chNames = {
      stable: hmT(lang, 'chStable'),
      preview: hmT(lang, 'chPreview'),
      dev: hmT(lang, 'chDev'),
    };

    let statusTone = '';
    let statusText = hmT(lang, 'updIdle');
    if (isApplying) {
      statusTone = 'info';
      statusText = hmFmt(lang, 'updApplying', { tag: latest?.tag || '' });
    } else if (isApplied) {
      statusTone = 'ok';
      statusText = hmFmt(lang, 'updApplied', { tag: upd.appliedVersion || latest?.tag || '' });
    } else if (isChecking) {
      statusTone = 'info';
      statusText = hmFmt(lang, 'updChecking', { ch: chNames[channel] || channel });
    } else if (upd.error) {
      statusTone = 'err';
      statusText = hmFmt(lang, 'updError', { err: upd.error });
    } else if (upd.updateAvailable && latest) {
      statusTone = 'avail';
      statusText = upd.actionKind === 'switch'
        ? hmFmt(lang, 'updSwitchAvail', { ch: chNames[channel] || channel, tag: latest.tag })
        : hmFmt(lang, 'updNewAvail', { tag: latest.tag });
    } else if (upd.state === 'up-to-date' || upd.lastCheckedAt > 0) {
      statusTone = 'ok';
      statusText = hmFmt(lang, 'updUpToDate', { tag: latest?.tag || ('v' + curVer) });
    }

    const nextText = autoCheck
      ? hmFmt(lang, 'updNextAuto', { time: upd.nextCheckLabel || '09:00 / 19:00' })
      : hmT(lang, 'updAutoOff');
    const metaText = hmFmt(lang, 'updLast', { time: fmtCheckTime(upd.lastCheckedAt, lang), next: nextText });
    const applyLabel = isApplying
      ? hmT(lang, 'updBtnApplying')
      : (upd.actionKind === 'switch' ? hmT(lang, 'updBtnSwitch') : hmT(lang, 'updBtnApply'));

    return `<div class="hm-upd-wrap">`
      + `<button type="button" class="hm-btn hm-upd-btn" data-hm-action="update-toggle" aria-expanded="${updOpen ? 'true' : 'false'}">${esc(hmT(lang, 'updates'))}${hasBadge ? '<span class="hm-upd-dot" aria-hidden="true"></span>' : ''}</button>`
      + `<div class="hm-upd-pop" data-open="${updOpen ? 'true' : 'false'}" aria-hidden="${updOpen ? 'false' : 'true'}">`
      + `  <div class="hm-upd-head"><span class="hm-upd-ver">${curVer ? esc(hmFmt(lang, 'updCurrent', { ver: curVer })) : ''}</span><span class="hm-upd-ch">${esc(chNames[channel] || channel)}</span></div>`
      + `  <div class="hm-opt-row"><span class="hm-opt-lbl">${esc(hmT(lang, 'updChannelLabel'))}</span><span class="hm-opt-picks">`
      + `    <button type="button" class="hm-opt-pick" data-upd-channel="stable" data-active="${channel === 'stable'}">${esc(chNames.stable)}</button>`
      + `    <button type="button" class="hm-opt-pick" data-upd-channel="preview" data-active="${channel === 'preview'}">${esc(chNames.preview)}</button>`
      + `    <button type="button" class="hm-opt-pick" data-upd-channel="dev" data-active="${channel === 'dev'}">${esc(chNames.dev)}</button>`
      + `  </span></div>`
      + `  <label class="hm-opt-chk"><input type="checkbox" data-upd-chk="autoCheckUpdates"${autoCheck ? ' checked' : ''}/><span>${esc(hmT(lang, 'updAutoCheck'))}</span></label>`
      + `  <div class="hm-upd-status" data-tone="${statusTone}"><div>${esc(statusText)}</div><div class="hm-upd-meta">${esc(metaText)}</div>`
      + (latest?.summary ? `<div class="hm-upd-summary">${esc(latest.summary)}</div>` : '')
      + (latest?.htmlUrl ? `<a class="hm-upd-link" href="${esc(latest.htmlUrl)}" target="_blank" rel="noopener">${esc(hmT(lang, 'updReleaseLink'))}</a>` : '')
      + `  </div>`
      + `  <div class="hm-upd-actions">`
      + (upd.updateAvailable && !isApplied ? `<button type="button" class="hm-btn hm-btn-primary" data-hm-action="update-apply"${isApplying ? ' disabled' : ''}>${esc(applyLabel)}</button>` : '')
      + `    <button type="button" class="hm-btn" data-hm-action="update-check"${isChecking || isApplying ? ' disabled' : ''}>${esc(isChecking ? hmT(lang, 'updBtnChecking') : hmT(lang, 'updBtnCheck'))}</button>`
      + `  </div>`
      + `</div></div>`;
  }

  function fmtScaleBound(n) {
    const v = Number(n) || 0;
    if (v >= 1e3) return fmtTok(v);
    if (Number.isInteger(v)) return String(v);
    return String(Number(v.toPrecision(3)));
  }

  function buildLegendHtml(palette, scale, lang = 'zh-CN') {
    const thresholds = Array.isArray(scale?.thresholds) ? scale.thresholds : null;
    const hasBounds = Boolean(thresholds && thresholds.length >= palette.length - 1 && Number(scale?.max) > 0);
    const boxes = palette.map((c, idx) => {
      let tip;
      if (idx === 0) {
        tip = hmT(lang, 'noActivity');
      } else if (hasBounds) {
        if (idx === 1) {
          tip = `≤ ${fmtScaleBound(thresholds[0])}`;
        } else {
          const prev = Number(thresholds[idx - 2]);
          const cur = Number(thresholds[idx - 1]);
          if (idx === palette.length - 1 && cur <= prev) {
            tip = `= ${fmtScaleBound(scale.max)}`;
          } else if (cur <= prev) {
            tip = hmFmt(lang, 'scaleNone', { val: fmtScaleBound(cur) });
          } else {
            tip = `${fmtScaleBound(prev)} – ${fmtScaleBound(cur)}`;
          }
        }
      } else {
        tip = `Lv ${idx}`;
      }
      return `<i class="hm-legend-box" style="background:${c}" title="${esc(tip)}"></i>`;
    }).join('');
    return `<span class="hm-legend">${esc(hmT(lang, 'legendLess'))} ${boxes} ${esc(hmT(lang, 'legendMore'))}</span>`;
  }

  function loadSavedTheme() {
    try {
      const saved = globalThis.localStorage?.getItem('agy-prism-ui-heatmap-theme')
        || globalThis.localStorage?.getItem('agy-capsule-heatmap-theme');
      if (saved && THEMES[saved]) return saved;
    } catch {}
    return DEFAULT_THEME;
  }

  function saveTheme(name) {
    if (!THEMES[name]) return;
    try { globalThis.localStorage?.setItem('agy-prism-ui-heatmap-theme', name); } catch {}
  }

  let homeCollapsedFallback = null;
  let homeCollapsedStorageFailed = false;

  function loadHomeCollapsed(defaultCollapsed = false) {
    if (homeCollapsedStorageFailed && homeCollapsedFallback !== null) {
      return homeCollapsedFallback;
    }
    try {
      const cur = globalThis.localStorage?.getItem('agy-prism-ui-heatmap-home-collapsed');
      if (cur !== null && cur !== undefined) return cur === '1';
      const legacy = globalThis.localStorage?.getItem('agy-capsule-heatmap-home-collapsed');
      if (legacy !== null && legacy !== undefined) return legacy === '1';
      return homeCollapsedFallback ?? Boolean(defaultCollapsed);
    } catch {
      return homeCollapsedFallback ?? Boolean(defaultCollapsed);
    }
  }

  function saveHomeCollapsed(val) {
    homeCollapsedFallback = Boolean(val);
    try {
      globalThis.localStorage?.setItem('agy-prism-ui-heatmap-home-collapsed', val ? '1' : '0');
      homeCollapsedStorageFailed = false;
    } catch {
      homeCollapsedStorageFailed = true;
    }
  }

  function detectDarkMode() {
    try {
      const cs = globalThis.getComputedStyle?.(document.documentElement);
      const scheme = cs?.colorScheme || '';
      if (scheme.includes('dark') && !scheme.includes('light')) return true;
      if (scheme.includes('light') && !scheme.includes('dark')) return false;
      const bg = cs?.backgroundColor || cs?.getPropertyValue('--background') || '';
      const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(bg);
      if (m) {
        const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
        return lum < 128;
      }
      if (bg.startsWith('#')) {
        const hex = bg.slice(1);
        const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
        if (full.length >= 6) {
          const r = parseInt(full.slice(0, 2), 16);
          const g = parseInt(full.slice(2, 4), 16);
          const b = parseInt(full.slice(4, 6), 16);
          return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 128;
        }
      }
      return Boolean(globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches);
    } catch {
      return false;
    }
  }

  function fmtCountUnit(count, key, lang = 'zh-CN') {
    const n = Math.max(0, Number(count) || 0);
    if (lang === 'ja') return `${n}${hmT(lang, key)}`;
    if (lang === 'en' && n === 1) {
      if (key === 'convsUnit') return '1 chat';
      if (key === 'reqsUnit') return '1 req';
    }
    return `${n} ${hmT(lang, key)}`;
  }

  function formatCompactDay(day, lang = 'zh-CN') {
    if (!day || !day.d) return hmT(lang, 'clickForDetail');
    const parts = [`${day.d}`, fmtTok(day.t), fmtCountUnit(day.n || 0, 'convsUnit', lang)];
    if (day.usd > 0) parts.push(fmtUsd(day.usd));
    return parts.join(' · ');
  }

  function getWeekdayLabel(dateStr, lang = 'zh-CN') {
    if (!dateStr) return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) return '';
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const list = HM_I18N[lang]?.weekdays || HM_I18N['zh-CN'].weekdays;
    return list[dt.getDay()] || '';
  }
  function pickDefaultDay(bucket) {
    const days = Array.isArray(bucket?.weeks52?.days) ? bucket.weeks52.days : [];
    const active = days.filter(d => d && !d.f && d.t > 0);
    if (active.length > 0) return active[active.length - 1];
    return bucket?.activity?.peakDay || days.find(d => d && !d.f) || null;
  }

  function buildHeatmapSvg(weeks52, theme, dark, compact = false, paletteOverride = null, lang = 'zh-CN') {
    const days = weeks52?.days || [];
    if (!days.length) return '';
    const palette = paletteOverride || buildDynamicPalette(dark ? theme.dark : theme.light, weeks52?.scale?.levels);
    const cell = compact ? 10 : 12;
    const gap = compact ? 2.6 : 3.2;
    const step = cell + gap;
    const leftPad = compact ? 26 : 30;
    const topPad = compact ? 15 : 18;
    const width = leftPad + 52 * step + 2;
    const height = topPad + 7 * step + 2;

    const monthLabels = [];
    let lastMonth = -1;
    for (let col = 0; col < 52; col++) {
      const idx = col * 7;
      const cellData = days[idx];
      if (!cellData || typeof cellData.d !== 'string') continue;
      const m = parseInt(cellData.d.slice(5, 7), 10) - 1;
      if (m !== lastMonth) {
        if (col === 0 || col >= 2) {
          monthLabels.push(`<text x="${leftPad + col * step}" y="${topPad - 5}" class="hm-axis">${MONTHS[m] || ''}</text>`);
        }
        lastMonth = m;
      }
    }

    const rowLabels = [
      [0, 'Sun'],
      [2, 'Tue'],
      [4, 'Thu'],
      [6, 'Sat'],
    ].map(([row, label]) => `<text x="0" y="${topPad + row * step + cell - 2}" class="hm-axis">${label}</text>`).join('');

    const rects = [];
    for (let idx = 0; idx < days.length; idx++) {
      const d = days[idx];
      const col = Math.floor(idx / 7);
      const row = idx % 7;
      const x = (leftPad + col * step).toFixed(1);
      const y = (topPad + row * step).toFixed(1);
      const fill = d.f ? 'transparent' : getLevelColor(palette, d.l);
      const op = d.f ? '0.18' : '1';
      const stroke = d.f ? (dark ? '#334155' : '#e2e8f0') : (dark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.05)');
      rects.push(
        `<rect class="hm-cell" data-day-idx="${idx}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${fill}" fill-opacity="${op}" stroke="${stroke}" stroke-width="0.6" />`,
      );
    }

    return `<svg viewBox="0 0 ${width.toFixed(1)} ${height.toFixed(1)}" class="hm-svg" role="img" aria-label="${esc(hmT(lang, 'chart52w'))}">${monthLabels.join('')}${rowLabels}${rects.join('')}</svg>`;
  }

  function buildHomeGridSvg(cells, theme, dark, scale = null, paletteOverride = null, lang = 'zh-CN') {
    const list = Array.isArray(cells) ? cells : [];
    if (!list.length) return '';
    const palette = paletteOverride || buildDynamicPalette(dark ? theme.dark : theme.light, scale?.levels);
    const cols = 14;
    const rows = Math.max(1, Math.ceil(list.length / cols));
    const cell = 18;
    const gap = 5;
    const step = cell + gap;
    const width = cols * cell + (cols - 1) * gap + 2;
    const height = rows * cell + (rows - 1) * gap + 2;
    const rects = [];
    for (let idx = 0; idx < list.length; idx++) {
      const d = list[idx];
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = (1 + col * step).toFixed(1);
      const y = (1 + row * step).toFixed(1);
      const fill = getLevelColor(palette, d?.l);
      const stroke = dark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
      rects.push(
        `<rect class="hm-cell" data-home-idx="${idx}" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="0.6" />`,
      );
    }
    return `<svg viewBox="0 0 ${width} ${height}" class="hm-home-svg" role="img" aria-label="${esc(hmT(lang, 'homeAria'))}">${rects.join('')}</svg>`;
  }

  function build14DaySvg(last14Days, theme, dark, lang = 'zh-CN') {
    const items = Array.isArray(last14Days) ? last14Days : [];
    if (!items.length) return `<div class="hm-empty">${esc(hmT(lang, 'chart14dEmpty'))}</div>`;
    const W = 420;
    const H = 138;
    const padL = 6;
    const padR = 6;
    const padT = 18;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(1, ...items.map(d => d.t || 0));
    const stops = dark ? theme.barStopsDark : theme.barStops;
    const slotW = plotW / items.length;
    const barW = Math.max(10, Math.min(20, slotW * 0.64));

    const bars = items.map((d, idx) => {
      const val = d.t || 0;
      const h = val > 0 ? Math.max(3, (val / maxVal) * plotH) : 2;
      const x = (padL + idx * slotW + (slotW - barW) / 2).toFixed(1);
      const y = (padT + plotH - h).toFixed(1);
      const fill = val > 0 ? 'url(#hmBarGrad)' : (dark ? '#334155' : '#cbd5e1');
      const op = val > 0 ? '0.96' : '0.3';
      return `<rect class="hm-bar14" data-b14-idx="${idx}" x="${x}" y="${y}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${fill}" fill-opacity="${op}" />`;
    }).join('');

    const first = items[0]?.label || '';
    const mid = items[Math.floor((items.length - 1) / 2)]?.label || '';
    const last = items[items.length - 1]?.label || '';
    const midX = (padL + Math.floor((items.length - 1) / 2) * slotW + slotW / 2).toFixed(1);

    return `<svg viewBox="0 0 ${W} ${H}" class="hm-chart-svg">`
      + `<defs><linearGradient id="hmBarGrad" gradientUnits="userSpaceOnUse" x1="0" y1="${padT + plotH}" x2="0" y2="${padT}">`
      + `<stop offset="0%" stop-color="${stops[0]}"/><stop offset="52%" stop-color="${stops[1]}"/><stop offset="100%" stop-color="${stops[2]}"/>`
      + `</linearGradient></defs>`
      + `<text x="${padL}" y="12" class="hm-axis">${esc(fmtTok(maxVal))}</text>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="currentColor" stroke-opacity="0.1"/>`
      + bars
      + `<text x="${padL + slotW / 2}" y="${H - 5}" text-anchor="middle" class="hm-axis">${esc(first)}</text>`
      + `<text x="${midX}" y="${H - 5}" text-anchor="middle" class="hm-axis">${esc(mid)}</text>`
      + `<text x="${(W - padR - slotW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" class="hm-axis">${esc(last)}</text>`
      + `</svg>`;
  }

  function buildMonthlySvg(monthly, theme, dark, lang = 'zh-CN') {
    const items = Array.isArray(monthly) ? monthly : [];
    if (!items.length) return `<div class="hm-empty">${esc(hmT(lang, 'chartMonthlyEmpty'))}</div>`;
    const W = 420;
    const H = 138;
    const padL = 6;
    const padR = 8;
    const padT = 18;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxCum = Math.max(1, ...items.map(m => m.cum || 0), ...items.map(m => m.t || 0));
    const maxMonth = Math.max(1, ...items.map(m => m.t || 0));
    const barColor = dark ? theme.monthlyBarDark : theme.monthlyBar;
    const lineColor = dark ? theme.curveDark : theme.curve;
    const slotW = plotW / items.length;
    const barW = Math.max(10, Math.min(20, slotW * 0.56));

    const pts = [];
    const bars = [];
    const dots = [];
    items.forEach((m, idx) => {
      const cx = padL + idx * slotW + slotW / 2;
      const barH = m.t > 0 ? Math.max(3, (m.t / maxMonth) * plotH * 0.92) : 1.5;
      const bx = (cx - barW / 2).toFixed(1);
      const by = (padT + plotH - barH).toFixed(1);
      bars.push(`<rect class="hm-barmon" data-mon-idx="${idx}" x="${bx}" y="${by}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="2.5" fill="${barColor}" />`);
      const py = (padT + plotH - (m.cum / maxCum) * plotH * 0.94).toFixed(1);
      pts.push(`${cx.toFixed(1)},${py}`);
      dots.push(`<circle class="hm-dotmon" data-mon-idx="${idx}" cx="${cx.toFixed(1)}" cy="${py}" r="2.8" fill="${lineColor}" />`);
    });

    const first = items[0]?.label || '';
    const mid = items[Math.floor((items.length - 1) / 2)]?.label || '';
    const last = items[items.length - 1]?.label || '';
    const midX = (padL + Math.floor((items.length - 1) / 2) * slotW + slotW / 2).toFixed(1);

    return `<svg viewBox="0 0 ${W} ${H}" class="hm-chart-svg">`
      + `<text x="${padL}" y="12" class="hm-axis">${esc(fmtTok(maxCum))}</text>`
      + `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="currentColor" stroke-opacity="0.1"/>`
      + bars.join('')
      + `<polyline fill="none" stroke="${lineColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${pts.join(' ')}"/>`
      + dots.join('')
      + `<text x="${padL + slotW / 2}" y="${H - 5}" text-anchor="middle" class="hm-axis">${esc(first)}</text>`
      + `<text x="${midX}" y="${H - 5}" text-anchor="middle" class="hm-axis">${esc(mid)}</text>`
      + `<text x="${(W - padR - slotW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" class="hm-axis">${esc(last)}</text>`
      + `</svg>`;
  }

  return {
    THEMES,
    DEFAULT_THEME,
    MONTHS,
    SUPPORTED_HM_LOCALES,
    HM_I18N,
    fallbackVer,
    resolveHmLang,
    hmT,
    hmFmt,
    esc,
    rawHtml,
    isSafeHtml,
    safeCssColor,
    html,
    clearEl,
    setSafeHtml,
    fmtTok,
    fmtUsd,
    buildDynamicPalette,
    getLevelColor,
    getScaleSignature,
    getUpdateSignature,
    getOriginsSignature,
    buildOriginsBadgeInfo,
    fmtCheckTime,
    buildUpdatePanelHtml,
    fmtScaleBound,
    buildLegendHtml,
    loadSavedTheme,
    saveTheme,
    loadHomeCollapsed,
    saveHomeCollapsed,
    detectDarkMode,
    fmtCountUnit,
    formatCompactDay,
    getWeekdayLabel,
    pickDefaultDay,
    buildHeatmapSvg,
    buildHomeGridSvg,
    build14DaySvg,
    buildMonthlySvg,
  };
}
