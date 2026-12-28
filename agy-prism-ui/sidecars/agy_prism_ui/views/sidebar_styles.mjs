// Standalone sidebar stylesheet builder (modern native CSS: @layer, @container, light-dark()).

export function buildSidebarStyles(presentation, devConsoleStyles = '') {
  return `
    @layer tokens, base, components, states, overrides;

    @layer tokens {
      :root {
        color-scheme: light dark;
        --agy-warn-fg: light-dark(#d97706, #d4940a);
        --agy-err-fg: light-dark(#dc2626, #e06c75);
        --agy-ok-fg: light-dark(#16a34a, #4ea84e);
        --agy-info-fg: light-dark(#2563eb, #60a5fa);
      }
      body.vscode-light { color-scheme: light; }
      body.vscode-dark { color-scheme: dark; }
      body[data-opt-surface="crystal"] {
        color-scheme: light;
        --background: #F5F8FC;
        --card: #FFFFFF;
        --border: rgba(25, 45, 85, 0.085);
        --secondary: rgba(15, 23, 42, 0.055);
        --foreground: #0D1321;
        --muted-foreground: #64748B;
        --opt-card-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 1px 2px rgba(15, 23, 42, 0.045), 0 10px 26px -10px rgba(15, 35, 75, 0.10);
      }
      body[data-opt-surface="alabaster"] {
        color-scheme: light;
        --background: #F7F4EE;
        --card: #FDFBF7;
        --border: rgba(54, 42, 26, 0.09);
        --secondary: rgba(68, 52, 32, 0.055);
        --foreground: #1C1917;
        --muted-foreground: #78716C;
        --opt-card-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.88), 0 1px 2px rgba(42, 32, 20, 0.05), 0 10px 26px -10px rgba(68, 52, 32, 0.11);
      }
      body[data-opt-surface="obsidian"] {
        color-scheme: dark;
        --background: #0E1016;
        --card: #141721;
        --border: rgba(200, 220, 255, 0.095);
        --secondary: rgba(148, 179, 255, 0.08);
        --foreground: #F1F5F9;
        --muted-foreground: #8B97AD;
        --opt-card-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 2px rgba(0, 0, 0, 0.42), 0 14px 32px -12px rgba(0, 0, 0, 0.56);
      }
      body[data-opt-surface="warm"] {
        color-scheme: dark;
        --background: #161513;
        --card: #1D1B18;
        --border: rgba(235, 215, 190, 0.095);
        --secondary: rgba(235, 200, 160, 0.08);
        --foreground: #F5F1EB;
        --muted-foreground: #9A9185;
        --opt-card-shadow: inset 0 1px 0 rgba(255, 245, 230, 0.075), 0 1px 2px rgba(0, 0, 0, 0.42), 0 14px 32px -12px rgba(0, 0, 0, 0.56);
      }
    }

    @layer base {
      * { box-sizing: border-box; }
      html, body { scrollbar-width: none; }
      html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; width: 0; height: 0; }
      body {
        margin: 0;
        padding: 0;
        font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-weight: 400;
        font-variation-settings: normal;
        font-variant-ligatures: normal;
        background: var(--background, #141414);
        color: var(--foreground, #ebebeb);
        font-size: 13.5px;
        line-height: 1.32;
        user-select: none;
        -webkit-font-smoothing: antialiased;
      }
      ${presentation.OPTICAL_TOOLTIP_CSS || ''}
    }

    @layer components {
      .panel {
        width: 100%;
        max-width: 1120px;
        margin: 0 auto;
        min-width: 0;
        padding: 4px 2px;
        container-type: inline-size;
        container-name: stats;
      }
      .stats-layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        align-items: start;
        min-width: 0;
      }
      .stats-context {
        min-width: 0;
      }
      .stats-quota {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: calc(var(--agy-section-gap, 6px) + 4px);
        align-items: start;
        min-width: 0;
      }
      .divider:has(+ #quota-root:empty) {
        display: none;
      }
      .cache-bar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        font-size: 13.5px;
        line-height: 1.35;
        padding-bottom: var(--agy-section-gap, 6px);
        margin-bottom: var(--agy-section-gap, 6px);
        border-bottom: 1px solid var(--border, rgba(142, 142, 147, 0.24));
      }
      .cache-left {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-weight: 500;
        color: var(--foreground, #ebebeb);
        color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent);
        white-space: nowrap;
      }
      .cache-left > .dot {
        width: 10px;
        height: 10px;
        flex-shrink: 0;
      }
      .cache-pct {
        margin-left: 0;
        font-variant-numeric: tabular-nums;
        font-size: 13.5px;
        white-space: nowrap;
      }
      .cache-k {
        text-align: right;
        color: var(--muted-foreground, #8e8e93);
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
        font-size: 13.5px;
        font-weight: 400;
      }
      .cache-k:empty { display: none; }
      .summary-row {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: baseline;
        gap: 12px;
        row-gap: 4px;
        margin-bottom: 6px;
      }
      .used-pct {
        font-size: 13.5px;
        font-weight: 400;
        color: var(--muted-foreground, #8e8e93);
      }
      .used-pct > #used-pct {
        font-weight: 500;
        color: var(--foreground, #ebebeb);
        color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent);
      }
      .used-fraction {
        margin-left: auto;
        white-space: nowrap;
        font-size: 13.5px;
        font-weight: 400;
        color: var(--muted-foreground, #8e8e93);
        font-variant-numeric: tabular-nums;
      }
      .progress-track {
        position: relative;
        width: 100%;
        height: 4px;
        background: rgba(142, 142, 147, 0.24);
        border-radius: 999px;
        overflow: visible;
        margin-bottom: 8px;
      }
      .progress-track-fill {
        width: 100%;
        height: 100%;
        border-radius: inherit;
        display: flex;
        gap: 1.5px;
        overflow: hidden;
      }
      .compact-mark {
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
      .seg {
        height: 100%;
        border-radius: 999px;
        transition: width 0.25s ease;
      }
      .list, .turn-bar-list {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        align-items: start;
        gap: 6px;
      }
      .turn-bar-list {
        grid-template-columns: minmax(calc((100% - 18px) / 4), max-content) minmax(0, 1fr) calc((100% - 18px) / 4) calc((100% - 18px) / 4);
      }
      .item-row, .turn-bar-item {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: center;
        column-gap: 5px;
        row-gap: 2px;
        min-width: 0;
      }
      .item-body {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .item-label, .turn-bar-label, .turn-bar-short {
        color: var(--muted-foreground, #8e8e93);
        font-size: 13.5px;
        line-height: 1.25;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .turn-bar-item[data-turn-row="requests"] { container-type: inline-size; }
      .turn-bar-short { display: none; }
      @container (max-width: 39px) {
        .turn-bar-item[data-turn-row="requests"] .turn-bar-label { display: none; }
        .turn-bar-item[data-turn-row="requests"] .turn-bar-short { display: block; }
      }
      .item-row > .dot, .turn-bar-line {
        grid-row: 1 / span 2;
        align-self: stretch;
        width: 2.5px;
        margin: 2px 0;
        border-radius: 99px;
        flex-shrink: 0;
        transition: background-color 0.25s ease, opacity 0.25s ease;
      }
      .turn-bar-line {
        background: rgba(142, 142, 147, 0.42);
        background: color-mix(in srgb, var(--muted-foreground, #8e8e93) 55%, transparent);
      }
      .dot-cached { background: #2b7fff; }
      .dot-uncached { background: #f97316; }
      .dot-meta { background: rgba(142, 142, 147, 0.55); }
      .item-row > .dot { grid-row: 1; }
      .item-k, .item-pct, .turn-bar-val {
        grid-column: 2;
        color: var(--muted-foreground, #8e8e93);
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
        font-size: 13.5px;
        font-weight: 400;
        line-height: 1.25;
      }
      .divider {
        height: 1px;
        background: var(--border, rgba(142, 142, 147, 0.24));
        margin: 8px 0;
      }
      .quota-group {
        margin-bottom: 9px;
      }
      .quota-group:last-child {
        margin-bottom: 0;
      }
      .quota-group-title {
        overflow-wrap: anywhere;
        font-size: 13.5px;
        font-weight: 500;
        color: var(--foreground, #ebebeb);
        color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent);
        margin-bottom: 4px;
      }
      .quota-bucket {
        margin-bottom: 4px;
      }
      .quota-bucket:last-child {
        margin-bottom: 0;
      }
      .quota-line1 {
        display: grid;
        grid-template-columns: 54px minmax(58px, 1fr) minmax(46px, auto);
        align-items: center;
        column-gap: 8px;
        font-size: 13.5px;
        font-variant-numeric: tabular-nums;
      }
      .quota-label {
        color: var(--muted-foreground, #8e8e93);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        min-width: 0;
      }
      .quota-mid {
        text-align: left;
        color: var(--muted-foreground, #8e8e93);
        white-space: nowrap;
      }
      .quota-right {
        display: flex;
        justify-content: flex-end;
        align-items: center;
        gap: 6px;
        color: var(--muted-foreground, #8e8e93);
        white-space: nowrap;
      }
      .settings { display: flex; flex-direction: column; gap: 0; width: 100%; }
      .sidebar-content { padding: 12px 14px; }
      .sidebar-view[hidden] { display: none; }
      .sidebar-nav { position: sticky; top: 0; z-index: 20; margin: -12px -14px 10px; padding: 8px 14px; background: color-mix(in srgb, var(--background, #141414) 86%, transparent); backdrop-filter: blur(14px) saturate(1.2); border-bottom: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 65%, transparent); }
      .sidebar-tabs { position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: center; max-width: 1120px; margin: 0 auto; padding: 3px; border-radius: 10px; background: color-mix(in srgb, var(--foreground, #ebebeb) 5%, var(--background, #141414)); border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 80%, transparent); }
      .sidebar-tabs button { position: relative; z-index: 1; min-width: 0; min-height: 26px; padding: 3px 8px; border: 0; border-radius: 7px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 12.5px; font-weight: 400; cursor: pointer; transition: color .15s ease; }
      .sidebar-tabs button[aria-selected="true"] { color: var(--foreground, #ebebeb); font-weight: 500; }
      .sidebar-tabs button:hover { color: var(--foreground, #ebebeb); }
      .sidebar-tabs button:focus-visible { outline: 2px solid #388bfd; outline-offset: 1px; }
      .sidebar-toggle-track { position: absolute; inset: 3px; border-radius: 7px; pointer-events: none; }
      .sidebar-toggle-thumb { display: block; width: calc(100% / 3); height: 100%; border-radius: 7px; background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 14%, var(--background, #141414))); box-shadow: 0 1px 3px rgba(0,0,0,.08), inset 0 0 0 1px color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 85%, transparent); transform: translateX(0); transition: transform .18s cubic-bezier(.22,1,.36,1); }
      .sidebar-tabs[data-view="settings"] .sidebar-toggle-thumb { transform: translateX(100%); }
      .sidebar-tabs[data-view="dev"] .sidebar-toggle-thumb { transform: translateX(200%); }
      @media(prefers-reduced-motion:reduce) { .sidebar-toggle-thumb { transition: none; } }
      @media(pointer:coarse) { .sidebar-tabs button { min-height: 44px; } }
      .settings-scope { margin-top: 8px; padding: 10px 0 4px; border-top: 1px solid var(--border, rgba(142,142,147,.22)); font-size: 12px; font-weight: 600; color: var(--muted-foreground, #8e8e93); letter-spacing: .01em; }
      .settings-scope.metric-setting { position: relative; }
      .settings-scope-title { font-size: 12px; font-weight: 600; color: var(--muted-foreground, #8e8e93); }
      .setting-card { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 7px 0; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 55%, transparent); background: transparent; }
      .settings > .setting-card:first-child, .settings-scope + .setting-card { border-top: 0; }
      .setting-card[data-parent-off="true"], [data-parent-off="true"] { opacity: .45; }
      [data-parent-off="true"] .setting-check,
      [data-parent-off="true"] input[type="checkbox"] { cursor: not-allowed; }
      .setting-head.setting-pair-head { justify-content: flex-start; gap: 14px; flex-wrap: nowrap; }
      .setting-pair-item { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
      .setting-pair-item .setting-check { flex: 0 1 auto; }
      .setting-speed-pair .setting-help-dot { margin-left: auto; }
      .pv-detail-pop { overflow: hidden; max-height: 120px; opacity: 1; margin: 2px 0 6px; transition: max-height .2s ease, opacity .18s ease, margin .2s ease; }
      .pv-detail-pop[data-open="false"] { max-height: 0; opacity: 0; margin: 0; pointer-events: none; }
      .pv-detail-card { padding: 7px 9px; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.28)) 70%, transparent); background: color-mix(in srgb, var(--foreground, #ebebeb) 4%, var(--background, #141414)); font-size: 11.5px; color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
      .setting-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 22px; }
      .setting-head > label, .setting-label { font-size: 13px; color: var(--foreground, #ebebeb); min-width: 0; }
      .setting-lang-label { display: inline-flex; align-items: center; gap: 5px; }
      .setting-lang-label svg { flex-shrink: 0; color: var(--muted-foreground, #8e8e93); }
      .setting-head select { width: auto; min-width: 0; max-width: 56%; margin-left: auto; padding: 3px 7px; font: inherit; font-size: 12px; color: var(--foreground, #ebebeb); background: var(--card, #222225); border: 1px solid var(--border, #444); border-radius: 5px; }
      .setting-check { flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px; cursor: pointer; }
      .setting-check input[type="checkbox"] { appearance: none; -webkit-appearance: none; position: relative; margin: 0; flex-shrink: 0; width: 28px; height: 15px; border-radius: 99px; background: color-mix(in srgb, var(--foreground, #ebebeb) 13%, transparent); border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 16%, transparent); cursor: pointer; transition: background .18s ease, border-color .18s ease; }
      .setting-check input[type="checkbox"]::after { content: ""; position: absolute; top: 1.5px; left: 1.5px; width: 10px; height: 10px; border-radius: 50%; background: var(--muted-foreground, #8e8e93); transform: translateX(0); transition: transform .18s cubic-bezier(.22,1,.36,1), background .18s ease; }
      .setting-check input[type="checkbox"]:checked { background: rgba(78, 168, 78, .24); border-color: rgba(78, 168, 78, .65); }
      .setting-check input[type="checkbox"]:checked::after { transform: translateX(13px); background: #4ea84e; }
      .setting-check input[type="checkbox"]:focus-visible { outline: 2px solid #388bfd; outline-offset: 1px; }
      .setting-check > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .setting-help-dot { flex-shrink: 0; width: 15px; height: 15px; padding: 0; border-radius: 50%; border: 1px solid var(--border, rgba(142,142,147,.4)); background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 10.5px; line-height: 13px; text-align: center; cursor: help; }
      .metric-help { position: absolute; bottom: calc(100% + 5px); left: 0; z-index: 10; box-sizing: border-box; width: 100%; max-width: 360px; padding: 10px 12px; border: 1px solid var(--glass-border, var(--border, #444)); border-radius: 10px; background: var(--glass, var(--card, #222225)); -webkit-backdrop-filter: blur(16px) saturate(1.25); backdrop-filter: blur(16px) saturate(1.25); color: var(--foreground, #ebebeb); line-height: 1.5; overflow-wrap: anywhere; box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, .08)), 0 0 18px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, .16)), var(--agy-opt-menu-elev, 0 10px 26px -8px rgba(15, 23, 42, .24)); visibility: hidden; pointer-events: none; }
      .metric-setting:not([data-help-dismissed]) .setting-head:hover ~ .metric-help,
      .metric-setting:not([data-help-dismissed]):focus-within .metric-help { visibility: visible; }
      .setting-preview { padding: 2px 0 1px; background: transparent; border: 0; font-size: 11.5px; line-height: 1.25; color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; overflow: hidden; }
      .pv-svg { width: 11px; height: 11px; flex-shrink: 0; }
      .pv-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 5px; background: var(--secondary, rgba(128,128,128,.16)); color: var(--muted-foreground, #8e8e93); white-space: nowrap; }
      /* Same-row clickable block pickers */
      .setting-opts { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
      .setting-option-card:not([data-layout="columns"]) [data-for-layout="columns"],
      .setting-option-card:not([data-layout="rows"]) [data-for-layout="rows"] { display: none; }
      .setting-option-card[data-checked="false"] .setting-opts { opacity: .45; pointer-events: none; }
      .setting-option-card .setting-help-dot { margin-left: auto; }
      .setting-opts-extra { display: inline-flex; }
      .setting-seg { display: inline-flex; flex-shrink: 0; padding: 2px; gap: 2px; border-radius: 6px; background: color-mix(in srgb, var(--foreground, #ebebeb) 6%, transparent); border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 12%, transparent); }
      .setting-seg-opt { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 17px; padding: 0; border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; cursor: pointer; transition: background .18s ease, color .18s ease, border-color .18s ease; }
      .setting-seg-opt:hover { color: var(--foreground, #ebebeb); }
      .setting-seg-opt[data-active="true"] { background: color-mix(in srgb, var(--foreground, #ebebeb) 14%, var(--card, #222225)); border-color: color-mix(in srgb, var(--foreground, #ebebeb) 18%, transparent); color: #4ea84e; }
      .setting-seg-opt:focus-visible, .pv-field-toggle:focus-visible { outline: 2px solid #388bfd; outline-offset: 1px; }
      .pv-detail-pop[data-layout="rows"] > [data-for-layout="columns"],
      .pv-detail-pop[data-layout="columns"] > [data-for-layout="rows"] { display: none; }
      .pv-fields { display: flex; flex-direction: column; }
      .pv-field-row { display: grid; grid-template-columns: 8px repeat(4, minmax(0, 1fr)) 22px; align-items: center; column-gap: 6px; padding: 1px 0; border-radius: 4px; transition: box-shadow .12s ease; }
      .pv-field-row[draggable="true"] { cursor: grab; }
      .pv-field-row[data-dragging="true"] { opacity: .5; }
      .pv-field-row[data-drop="before"] { box-shadow: inset 0 2px 0 #4ea84e; }
      .pv-field-row[data-drop="after"] { box-shadow: inset 0 -2px 0 #4ea84e; }
      .pv-field-grip { width: 6px; height: 10px; opacity: .55; background-image: radial-gradient(currentColor 1px, transparent 1.2px); background-size: 3px 3.4px; }
      .pv-field-row[data-on="false"] .pv-field-grip { visibility: hidden; }
      .pv-field-cell { min-width: 0; padding-left: 5px; border-left: 2px solid var(--pv-c); line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pv-field-row[data-on="false"] .pv-field-cell { border-left-color: transparent; text-decoration: line-through; opacity: .5; }
      .pv-field-toggle { position: relative; justify-self: end; width: 22px; height: 12px; padding: 0; border-radius: 99px; background: rgba(78, 168, 78, .24); border: 1px solid rgba(78, 168, 78, .65); cursor: pointer; transition: background .18s ease, border-color .18s ease; }
      .pv-field-toggle::after { content: ""; position: absolute; top: 1px; left: 11px; width: 8px; height: 8px; border-radius: 50%; background: #4ea84e; transition: left .18s cubic-bezier(.22,1,.36,1), background .18s ease; }
      .pv-field-toggle[aria-checked="false"] { background: color-mix(in srgb, var(--foreground, #ebebeb) 13%, transparent); border-color: color-mix(in srgb, var(--foreground, #ebebeb) 16%, transparent); }
      .pv-field-toggle[aria-checked="false"]::after { left: 1px; background: var(--muted-foreground, #8e8e93); }
      .seg-ico { display: inline-flex; width: 11px; height: 9px; }
      .seg-ico > i { background: currentColor; border-radius: 1px; }
      .seg-ico-cols { justify-content: space-between; }
      .seg-ico-cols > i { width: 1.5px; height: 100%; }
      .seg-ico-rows { flex-direction: column; justify-content: space-between; }
      .seg-ico-rows > i { width: 100%; height: 1.5px; }
      .seg-ico-marker { width: 7px; height: 7px; border-radius: 1.5px; background: currentColor; }
      .seg-ico-dot { border-radius: 50%; }
      .pv-live .item-label, .pv-live .item-k, .pv-live .item-pct, .pv-live .turn-bar-label, .pv-live .turn-bar-short, .pv-live .turn-bar-val { font-size: 11.5px; }
      .pv-live .list, .pv-live .turn-bar-list { row-gap: 4px; }
      .pv-pick-inline { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; }
      .pv-swatch { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 0; min-height: 27px; padding: 4px 6px; border-radius: 5px; border: 1px solid var(--border, rgba(142,142,147,.28)); background: var(--card, #222225); color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 11px; cursor: pointer; transition: border-color .12s ease, color .12s ease; }
      .pv-swatch-icon { min-width: 38px; padding: 4px 10px; }
      .pv-swatch:hover { background: var(--secondary, #303034); color: var(--foreground, #ebebeb); }
      .pv-swatch[data-active="true"] { border-color: #2b7fff; color: var(--foreground, #ebebeb); background: color-mix(in srgb, #2b7fff 14%, var(--card, #222225)); font-weight: 500; }
      .pv-ico-layout { display: inline-flex; align-items: flex-end; gap: 2.5px; height: 12px; flex-shrink: 0; }
      .pv-ico-layout i { display: block; width: 5px; border: 1.2px solid currentColor; border-radius: 1.5px; }
      .pv-il-tall { height: 12px; }
      .pv-il-short { height: 7.5px; }
      .pv-ico-density { display: inline-flex; flex-direction: column; justify-content: center; width: 12px; height: 12px; flex-shrink: 0; }
      .pv-ico-density i { display: block; height: 1.5px; width: 100%; background: currentColor; border-radius: 1px; }
      .pv-ico-density i:nth-child(2) { width: 75%; }
      .pv-id-compact { gap: 1.5px; }
      .pv-id-standard { gap: 2.8px; }
      .pv-id-spacious { gap: 4px; }
      .pv-ico-bar { width: 16px; height: 4px; border-radius: 99px; background: rgba(142,142,147,.3); overflow: hidden; flex-shrink: 0; }
      .pv-ico-bar i { display: block; width: 78%; height: 100%; background: #4ea84e; border-radius: inherit; }
      /* Active model highlight: state-driven */
      .pv-active-model { display: flex; flex-direction: column; gap: 4px; }
      .pv-qm-row { display: grid; grid-template-columns: 58px 1fr auto; align-items: center; gap: 6px; transition: opacity .2s ease; }
      .pv-qm-name { display: inline-flex; align-items: center; gap: 4px; color: var(--foreground, #ebebeb); font-weight: 500; }
      .pv-qm-dot { width: 4.5px; height: 4.5px; border-radius: 50%; background: #4ea84e; opacity: 0; transform: scale(.5); transition: opacity .2s ease, transform .2s ease; }
      .pv-qm-bar { height: 4px; border-radius: 99px; background: rgba(142,142,147,.24); overflow: hidden; }
      .pv-qm-bar > span { display: block; height: 100%; background: #4ea84e; border-radius: inherit; }
      .pv-qm-pct { font-size: 10.5px; }
      .pv-qm-other { opacity: 1; transition: opacity .2s ease; }
      [data-setting-card="highlightActiveModel"][data-checked="true"] .pv-qm-other { opacity: .38; }
      [data-setting-card="highlightActiveModel"][data-checked="true"] .pv-qm-dot { opacity: 1; transform: scale(1); }
      /* Hide absent quota windows: unchecked shows --%, checked hides --% while keeping 0% */
      .pv-hide-quota { display: flex; align-items: center; gap: 6px; }
      .pv-hq-pill { flex: 0 0 auto; gap: 0; }
      .pv-hq-miss, .pv-hq-zero, .pv-hq-keep { display: inline-flex; align-items: center; gap: 3px; overflow: hidden; white-space: nowrap; }
      .pv-hq-miss { max-width: 56px; opacity: 1; margin-right: 6px; transition: max-width .22s ease, opacity .18s ease, margin-right .22s ease; }
      .pv-hq-zero { margin-right: 6px; color: #ef4444; font-weight: 600; }
      [data-setting-card="hideUnavailableQuota"][data-checked="true"] .pv-hq-miss { max-width: 0; opacity: 0; margin-right: 0; }
      /* Cache expiry alert: unchecked all neutral, checked 3m+ yellow icon, 4m+ red icon */
      .pv-cache-warn { display: flex; align-items: center; gap: 6px; }
      .pv-cache-warn .pv-pill { flex: 0 0 auto; }
      .pv-cache-warn .pv-svg { transition: color .18s ease; }
      [data-setting-card="showCacheWarnings"][data-checked="true"] .pv-ca-2 .pv-svg { color: #d4940a; }
      [data-setting-card="showCacheWarnings"][data-checked="true"] .pv-ca-3 .pv-svg { color: #e06c75; }
      /* Context warning colors: normal stays neutral; only 80% / 95% of compaction line change color. */
      .pv-ctx-warn { display: flex; align-items: center; gap: 6px; }
      .pv-ctx-warn .pv-pill { flex: 0 0 auto; }
      .pv-cw-val { color: var(--muted-foreground, #8e8e93); font-weight: 400; transition: color .18s ease; }
      [data-setting-card="showContextWarnings"][data-checked="true"] .pv-cw-2 .pv-cw-val { color: #d4940a; font-weight: 600; }
      [data-setting-card="showContextWarnings"][data-checked="true"] .pv-cw-3 .pv-cw-val { color: #e06c75; font-weight: 600; }
      /* Request failure lens: unchecked hides 3rd error pill, checked shows it */
      .pv-err-strip { display: flex; align-items: center; gap: 6px; }
      .pv-err-strip .pv-pill { flex: 0 0 auto; }
      .pv-pill-err { color: #e06c75; background: rgba(224,108,117,.14); font-weight: 600; max-width: 120px; opacity: 1; overflow: hidden; transition: max-width .22s ease, opacity .18s ease, padding .22s ease; }
      [data-setting-card="showRequestErrors"][data-checked="false"] .pv-pill-err { max-width: 0; opacity: 0; padding-left: 0; padding-right: 0; }
      .pv-req-line { display: flex; }
      .pv-req-pill { flex: 1; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 8px; transition: opacity .18s ease; }
      .pv-req-pill b { font-weight: 500; color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent); }
      [data-setting-card="showRequestMetrics"][data-checked="false"] .pv-req-pill { opacity: .38; }
      /* Speed breathing & cooldown */
      .pv-speed-cap { display: flex; align-items: center; }
      .pv-speed-cap .pv-pill { gap: 5px; }
      .pv-sc-val { display: inline-flex; align-items: center; gap: 4px; max-width: 90px; opacity: 1; overflow: hidden; white-space: nowrap; transition: max-width .22s ease, opacity .18s ease, margin .22s ease; }
      [data-setting-card="showSpeed"][data-checked="false"] .pv-sc-val { max-width: 0; opacity: 0; margin-left: -5px; }
      .pv-sc-val .pv-sa-dot { display: none; }
      [data-setting-card="showSpeed"][data-speed-fx="true"] .pv-sc-val { color: var(--agy-ok-fg); font-weight: 600; }
      [data-setting-card="showSpeed"][data-speed-fx="true"] .pv-sc-val .pv-sa-dot { display: inline-block; }
      .pv-sa-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex-shrink: 0; animation: dk-speed-breathe 1.2s ease-in-out infinite; }
      [data-setting-card="showSpeed"][data-speed-fx="true"]:hover .pv-sc-val,
      [data-setting-card="showSpeed"][data-speed-fx="true"]:focus-within .pv-sc-val { animation: pv-speed-lifecycle 3.6s ease-in-out infinite; }
      @keyframes dk-speed-breathe { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .35; transform: scale(.78); } }
      @keyframes pv-speed-lifecycle { 0%,60% { color: light-dark(#16a34a, #4ea84e); } 75%,95% { color: var(--muted-foreground, #8e8e93); } 100% { color: light-dark(#16a34a, #4ea84e); } }
      .quota-meter { display: inline-block; flex: 1; min-width: 20px; max-width: none; height: 4px; background: rgba(142,142,147,.24); border-radius: 99px; overflow: hidden; }
      .quota-meter > span { display: block; height: 100%; border-radius: inherit; }
      .generation-block { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border, rgba(142,142,147,.24)); color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
      .generation-grid { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 10px; align-items: baseline; }
      .generation-row { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; font-size: 13.5px; font-weight: 400; color: var(--muted-foreground, #8e8e93); }
      [data-generation-row="speed"] { justify-self: end; }
      .generation-row > :first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .generation-row > :last-child { flex-shrink: 0; white-space: nowrap; font-weight: 500; color: var(--foreground, #ebebeb); color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent); }
      [data-generation-row="timing"] > :last-child { font-weight: 400; color: var(--muted-foreground, #8e8e93); }
      .generation-heading { margin-bottom: 8px; font-size: 13.5px; font-weight: 500; color: var(--foreground, #ebebeb); color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent); }
      .generation-row[hidden], [data-generation-group][hidden] { display: none; }
      .panel .list { row-gap: var(--agy-row-gap); }
      .panel .quota-group { margin: 0; min-width: 0; }
      .panel .quota-group-title { margin-bottom: var(--agy-row-gap); }
      .panel .quota-bucket { margin-bottom: var(--agy-row-gap); }
      .panel .quota-bucket:last-child { margin-bottom: 0; }
      .panel .generation-block { margin-top: var(--agy-section-gap); padding-top: var(--agy-section-gap); }
      .panel [data-generation-block]:not([hidden]) + [data-turn-metrics-block] { border-top: 0; padding-top: 0; margin-top: var(--agy-section-gap); }
      .panel .generation-grid { row-gap: var(--agy-row-gap); }
      .panel .generation-heading { margin-bottom: var(--agy-row-gap); }
      body[data-quota-indicator="bar"] .quota-right { min-width: 0; justify-content: flex-start; }
      body[data-quota-indicator="bar"] .quota-right > span:first-child { min-width: 34px; text-align: right; }
      body[data-quota-indicator="bar"] .quota-line1 { grid-template-columns: 54px minmax(0, 1fr) minmax(46px, auto); }
      body[data-language^="zh"] .quota-line1 { grid-template-columns: 42px minmax(58px, 1fr) minmax(46px, auto); }
      body[data-language^="zh"][data-quota-indicator="bar"] .quota-line1 { grid-template-columns: 42px minmax(0, 1fr) minmax(46px, auto); }
      .quota-group:not(:has(.quota-mid:not(:empty))) .quota-line1 { grid-template-columns: 54px minmax(0, 1fr); }
      body[data-language^="zh"] .quota-group:not(:has(.quota-mid:not(:empty))) .quota-line1 { grid-template-columns: 42px minmax(0, 1fr); }
      .quota-group:not(:has(.quota-mid:not(:empty))) .quota-mid { display: none; }
      @container stats (max-width: 419.98px) {
        .stats-quota {
          display: grid;
          grid-template-columns: minmax(42px, auto) minmax(58px, 1fr) auto;
          column-gap: 8px;
        }
        body[data-quota-indicator="bar"] .stats-quota {
          grid-template-columns: minmax(42px, auto) minmax(0, 1fr) auto;
        }
        .stats-quota > .quota-group,
        .stats-quota > .quota-group > .quota-bucket,
        .stats-quota > .quota-group > .quota-bucket > .quota-line1 {
          grid-column: 1 / -1;
          display: grid;
          grid-template-columns: subgrid;
        }
        .stats-quota > .quota-group > .quota-group-title {
          grid-column: 1 / -1;
        }
        .stats-quota > .quota-group + .quota-group {
          margin-top: 9px;
        }
      }
      @container stats (min-width: 420px) {
        .stats-layout {
          gap: calc(var(--agy-section-gap, 6px) + 6px);
        }
        .stats-context,
        .panel .quota-group {
          padding: calc(var(--agy-pad-y, 8px) + 4px) calc(var(--agy-pad-x, 10px) + 4px);
          border-radius: 14px;
          border: 1px solid var(--border, rgba(142, 142, 147, 0.24));
          background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent));
          box-shadow: var(--opt-card-shadow, none);
        }
        .divider {
          display: none;
        }
        .stats-quota {
          grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
          gap: calc(var(--agy-section-gap, 6px) + 4px);
        }
      }
      @container stats (min-width: 540px) {
        .stats-layout {
          grid-template-columns: clamp(250px, 36%, 350px) minmax(0, 1fr);
          align-items: start;
        }
        .stats-layout:has(> #quota-root:empty) {
          grid-template-columns: minmax(0, 380px);
          justify-content: center;
        }
        .stats-quota {
          grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        }
      }
      .item-label { order: var(--agy-order-label, 0); }
      .item-k { order: var(--agy-order-value, 1); }
      .item-pct { order: var(--agy-order-percent, 2); }
      .cdp-notice { max-width: 1120px; margin: 0 auto 10px; padding: 8px 10px; border-radius: 7px; border: 1px solid color-mix(in srgb, #e0a030 45%, transparent); background: color-mix(in srgb, #e0a030 8%, var(--background, #141414)); font-size: 12px; color: var(--muted-foreground, #8e8e93); }
      .cdp-notice[hidden] { display: none; }
      .cdp-notice-title { font-weight: 600; color: var(--foreground, #ebebeb); margin-bottom: 3px; }
      .cdp-notice p { margin: 0 0 4px; }
      .cdp-notice summary { cursor: pointer; color: var(--foreground, #ebebeb); }
      .cdp-notice ol { margin: 5px 0 0; padding-left: 18px; display: grid; gap: 4px; }
      .cdp-notice code { user-select: text; font-family: ui-monospace, Consolas, monospace; font-size: 11px; padding: 0 3px; border-radius: 3px; background: color-mix(in srgb, var(--foreground, #ebebeb) 8%, transparent); color: var(--foreground, #ebebeb); word-break: break-all; }
      .cdp-notice pre { margin: 4px 0 0; }
      .cdp-notice pre code { display: block; padding: 5px 7px; white-space: pre; word-break: normal; }
      .stats-history { width: 100%; min-width: 0; overflow: hidden; margin-top: calc(var(--agy-section-gap, 6px) + 6px); padding-top: calc(var(--agy-section-gap, 6px) + 4px); border-top: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-variant-numeric: tabular-nums; }
      .stats-history[hidden] { display: none; }
      .hist-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: var(--agy-section-gap, 6px); }
      .hist-badge { font-size: 11px; padding: 1px 6px; border-radius: 99px; background: rgba(212, 148, 10, 0.16); color: #d4940a; border: 1px solid rgba(212, 148, 10, 0.35); }
      .hist-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: calc(var(--agy-section-gap, 6px) + 4px); min-width: 0; }
      .hist-kpi-item { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 5px; align-items: stretch; min-width: 0; }
      .hist-kpi-line { width: 2.5px; margin: 2px 0; border-radius: 99px; background: color-mix(in srgb, var(--muted-foreground, #8e8e93) 55%, transparent); flex-shrink: 0; }
      .hist-kpi-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .hist-kpi-label { font-size: 12.5px; color: var(--muted-foreground, #8e8e93); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .hist-kpi-val { font-size: 13px; color: var(--foreground, currentColor); color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .hist-charts-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-bottom: calc(var(--agy-section-gap, 6px) + 4px); min-width: 0; }
      .hist-chart-card { padding: 7px 9px; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 72%, transparent); background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); min-width: 0; overflow: hidden; }
      .hist-chart-top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin-bottom: 4px; font-size: 12px; color: var(--foreground, currentColor); color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); font-weight: 500; }
      .hist-chart-meta { font-size: 11.5px; font-weight: 400; color: var(--muted-foreground, #8e8e93); white-space: nowrap; }
      .hist-tabs { display: inline-flex; gap: 2px; padding: 2px; border-radius: 6px; background: color-mix(in srgb, var(--foreground, currentColor) 6%, transparent); border: 1px solid color-mix(in srgb, var(--foreground, currentColor) 10%, transparent); margin-bottom: 6px; }
      .hist-tab { border: 0; border-radius: 6px; padding: 3px 9px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 12px; cursor: pointer; }
      .hist-tab[data-active="true"] { background: var(--card, color-mix(in srgb, var(--foreground, currentColor) 14%, transparent)); color: var(--foreground, currentColor); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
      .hist-list { display: flex; flex-direction: column; gap: 4px; max-height: 220px; overflow-y: auto; scrollbar-width: thin; min-width: 0; }
      .hist-turn-item { display: flex; flex-direction: column; border-radius: 8px; background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); min-width: 0; }
      .hist-row { display: grid; grid-template-columns: 36px minmax(0, 1fr) minmax(0, 1fr) auto; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 8px; background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); font-size: 12px; color: var(--muted-foreground, #8e8e93); min-width: 0; }
      .hist-row-turn { width: 100%; border: 0; margin: 0; font: inherit; font-size: 12px; text-align: left; cursor: pointer; background: transparent; grid-template-columns: 36px minmax(0, 1fr) auto; transition: background-color 120ms ease; }
      .hist-row-turn:hover { background: color-mix(in srgb, var(--foreground, currentColor) 4%, transparent); }
      .hist-row-req { width: 100%; border: 0; margin: 0; font: inherit; font-size: 12px; text-align: left; cursor: pointer; background: transparent; grid-template-columns: 36px minmax(0, 1fr) auto auto; transition: background-color 120ms ease; }
      .hist-row-req:hover { background: color-mix(in srgb, var(--foreground, currentColor) 4%, transparent); }
      .hist-turn-chev { display: inline-block; margin-left: 4px; opacity: 0.55; font-size: 10px; transition: transform 140ms ease; }
      .hist-row-turn[aria-expanded="true"] .hist-turn-chev, .hist-row-req[aria-expanded="true"] .hist-turn-chev { transform: rotate(180deg); }
      .hist-turn-detail { padding: 3px 8px 6px 50px; font-size: 11px; color: var(--muted-foreground, #8e8e93); display: flex; flex-direction: column; gap: 2px; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 55%, transparent); }
      .hist-turn-detail[hidden] { display: none; }
      .hist-turn-detail-line { display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
      .hist-turn-detail-sub { opacity: 0.85; word-break: break-word; }
      .hist-id { font-weight: 500; color: var(--foreground, currentColor); white-space: nowrap; }
      .hist-cell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .hist-ctx { white-space: nowrap; text-align: right; color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
      .hist-right { font-weight: 500; color: var(--foreground, currentColor); white-space: nowrap; text-align: right; }
      .hist-empty { font-size: 12px; color: var(--muted-foreground, #8e8e93); padding: 8px 0; text-align: center; }
      .hist-mtag { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; padding: 1px 5px; border-radius: 4px; font-size: 11px; font-weight: 500; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--foreground, currentColor); }
      .hist-mtag[data-phase="plan"] { background: rgba(99, 102, 241, 0.16); color: light-dark(#4f46e5, #818cf8); }
      .hist-mtag[data-phase="execute"] { background: rgba(16, 185, 129, 0.16); color: light-dark(#059669, #34d399); }
      .model-step-bar { display: flex; flex-direction: column; gap: 5px; padding-bottom: var(--agy-section-gap, 6px); margin-bottom: var(--agy-section-gap, 6px); border-bottom: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-variant-numeric: tabular-nums; }
      .model-step-bar[hidden] { display: none; }
      .model-step-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
      .model-step-left { display: inline-flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; }
      .model-phase-pill { flex-shrink: 0; font-size: 11px; font-weight: 500; padding: 1px 6px; border-radius: 99px; background: color-mix(in srgb, var(--foreground, currentColor) 10%, transparent); color: var(--muted-foreground, #8e8e93); }
      .model-phase-pill[data-phase="plan"] { background: rgba(99, 102, 241, 0.18); color: light-dark(#4f46e5, #818cf8); }
      .model-phase-pill[data-phase="execute"] { background: rgba(16, 185, 129, 0.18); color: light-dark(#059669, #34d399); }
      .model-phase-pill[data-phase="subagent"] { background: color-mix(in srgb, var(--foreground, currentColor) 9%, transparent); color: color-mix(in srgb, var(--foreground, currentColor) 84%, transparent); }
      .model-subagent-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; font-size: 11.5px; color: var(--muted-foreground, #8e8e93); }
      .model-subagent-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .model-parent-link { flex-shrink: 0; border: 0; padding: 1px 6px; border-radius: 5px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 11.5px; cursor: pointer; transition: background-color 120ms ease, color 120ms ease; }
      .model-parent-link:hover { background: color-mix(in srgb, var(--foreground, currentColor) 7%, transparent); color: var(--foreground, #ebebeb); }
      .stats-subagents { width: 100%; min-width: 0; overflow: hidden; margin-top: calc(var(--agy-section-gap, 6px) + 6px); padding-top: calc(var(--agy-section-gap, 6px) + 4px); border-top: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-variant-numeric: tabular-nums; }
      .stats-subagents[hidden] { display: none; }
      .sub-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: var(--agy-section-gap, 6px); }
      .sub-head-left { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
      .sub-count-badge { font-size: 11px; font-weight: 500; padding: 0 6px; line-height: 17px; border-radius: 99px; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--muted-foreground, #8e8e93); }
      .sub-running-badge { font-size: 11px; font-weight: 500; padding: 1px 7px; border-radius: 99px; background: rgba(56, 139, 253, 0.14); color: var(--agy-info-fg); white-space: nowrap; }
      .sub-list { display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow-y: auto; scrollbar-width: thin; min-width: 0; }
      .sub-item { display: flex; flex-direction: column; border-radius: 8px; background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); min-width: 0; }
      .sub-item-nested { background: color-mix(in srgb, var(--foreground, currentColor) 2%, transparent); }
      .sub-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: 6px; width: 100%; border: 0; margin: 0; padding: 5px 8px; border-radius: 8px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 12px; text-align: left; cursor: pointer; min-width: 0; transition: background-color 120ms ease; }
      .sub-row:hover { background: color-mix(in srgb, var(--foreground, currentColor) 4.5%, transparent); }
      .sub-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--muted-foreground, #8e8e93); }
      .sub-dot[data-status="running"] { background: var(--agy-info-fg); animation: dk-speed-breathe 1.3s ease-in-out infinite; }
      .sub-dot[data-status="completed"] { background: var(--agy-ok-fg); }
      .sub-dot[data-status="failed"] { background: var(--agy-err-fg); }
      .sub-dot[data-status="interrupted"] { background: var(--agy-warn-fg); }
      .sub-role { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--foreground, currentColor); font-weight: 450; }
      .sub-mtag { max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 6px; border-radius: 4px; font-size: 11px; font-weight: 500; background: color-mix(in srgb, var(--foreground, currentColor) 7%, transparent); color: color-mix(in srgb, var(--foreground, currentColor) 84%, transparent); }
      .sub-mtag[data-phase="plan"] { background: rgba(99, 102, 241, 0.16); color: light-dark(#4f46e5, #818cf8); }
      .sub-mtag[data-phase="execute"] { background: rgba(16, 185, 129, 0.16); color: light-dark(#059669, #34d399); }
      .sub-stat { white-space: nowrap; font-size: 11px; color: var(--muted-foreground, #8e8e93); text-align: right; }
      .sub-chev { display: inline-block; margin-left: 4px; opacity: 0.55; font-size: 10px; transition: transform 140ms ease; }
      .sub-row[aria-expanded="true"] .sub-chev { transform: rotate(180deg); }
      .sub-detail { padding: 5px 8px 7px 20px; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 55%, transparent); display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--muted-foreground, #8e8e93); }
      .sub-detail[hidden], .sub-wf-body[hidden] { display: none; }
      .sub-detail-kv { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; min-width: 0; }
      .sub-detail-kv > span:first-child { flex-shrink: 0; }
      .sub-detail-val { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); font-weight: 450; }
      .sub-detail-slug { font-size: 10.5px; opacity: 0.72; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; }
      .sub-detail-note { opacity: 0.85; }
      .sub-detail-err { color: var(--agy-err-fg); font-weight: 500; }
      .sub-detail-actions { display: flex; justify-content: flex-end; padding-top: 3px; }
      .sub-open-btn { display: inline-flex; align-items: center; gap: 4px; border: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.28)) 85%, transparent); border-radius: 6px; padding: 2.5px 8px; background: var(--card, transparent); color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); font: inherit; font-size: 11px; font-weight: 500; cursor: pointer; transition: background-color 120ms ease; }
      .sub-open-btn:hover { background: color-mix(in srgb, var(--foreground, currentColor) 7%, transparent); }
      .sub-wf-body { padding: 4px 5px 6px 12px; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 55%, transparent); display: flex; flex-direction: column; gap: 4px; }
      .sub-nested { margin-top: 3px; padding-top: 4px; border-top: 1px dashed color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 70%, transparent); display: flex; flex-direction: column; gap: 3px; }
      .sub-nested-title { font-size: 10.5px; font-weight: 500; opacity: 0.78; }
      .model-step-name { font-size: 13px; font-weight: 500; color: var(--foreground, #ebebeb); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .model-effort-pill { flex-shrink: 0; font-size: 11px; font-weight: 500; padding: 1px 5px; border-radius: 4px; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--muted-foreground, #8e8e93); }
      .model-effort-pill[data-effort="XHigh"] { background: rgba(168, 85, 247, 0.16); color: light-dark(#7e22ce, #c084fc); }
      .model-effort-pill[data-effort="High"] { background: rgba(56, 139, 253, 0.16); color: var(--agy-info-fg); }
      .model-effort-pill[data-effort="Medium"] { background: rgba(20, 184, 166, 0.16); color: light-dark(#0f766e, #2dd4bf); }
      .model-effort-pill[data-effort="Low"] { background: rgba(113, 113, 122, 0.16); color: light-dark(#52525b, #a1a1aa); }
      .model-effort-pill[data-effort="auto"] { background: rgba(212, 148, 10, 0.16); color: light-dark(#b45309, #f59e0b); }
      .model-step-think { font-size: 12px; color: var(--muted-foreground, #8e8e93); white-space: nowrap; flex-shrink: 0; }
      .model-routing-row { display: flex; flex-wrap: wrap; gap: 4px; }
      .model-route-chip { font-size: 11px; padding: 1px 6px; border-radius: 5px; background: color-mix(in srgb, var(--foreground, currentColor) 6%, transparent); color: var(--muted-foreground, #8e8e93); white-space: nowrap; }
      .model-route-chip[data-phase="plan"] { background: rgba(99, 102, 241, 0.12); color: light-dark(#4f46e5, #a5b4fc); }
      .model-route-chip[data-phase="execute"] { background: rgba(16, 185, 129, 0.12); color: light-dark(#059669, #6ee7b7); }
      .model-route-chip b { font-weight: 500; color: inherit; }
      @container stats (min-width: 420px) {
        .stats-subagents,
        .stats-history {
          border-top: 0;
          padding: calc(var(--agy-pad-y, 8px) + 4px) calc(var(--agy-pad-x, 10px) + 4px);
          border-radius: 14px;
          border: 1px solid var(--border, rgba(142, 142, 147, 0.24));
          background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent));
          box-shadow: var(--opt-card-shadow, none);
        }
        .hist-chart-card {
          border-radius: 10px;
        }
      }
      @container stats (min-width: 480px) {
        .hist-charts-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      @media(pointer:coarse) { .pv-swatch { min-height: 40px; } }
    }

    @layer states {
      body[data-context-tone="warning"] #used-pct { color: var(--agy-warn-fg); }
      body[data-context-tone="error"] #used-pct { color: var(--agy-err-fg); }
      body:not([data-context-layout="rows"]) .item-pct { display: none; }
      body[data-column-percent="true"]:not([data-context-layout="rows"]) .item-pct { display: block; }
      body[data-column-label="false"]:not([data-context-layout="rows"]) .item-label,
      body[data-column-value="false"]:not([data-context-layout="rows"]) .item-k { display: none; }
      body[data-context-layout="rows"] .list { grid-template-columns: auto minmax(0, 1fr) auto auto; column-gap: 8px; align-items: center; }
      body[data-context-layout="rows"] .item-row,
      body[data-turn-layout="rows"] .turn-bar-item { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
      body[data-context-layout="rows"] .item-body { grid-column: 2 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
      body[data-context-layout="rows"] .item-label { grid-column: 1; grid-row: 1; }
      body[data-context-layout="rows"] .item-pct { grid-column: 2; grid-row: 1; justify-self: end; }
      body[data-context-layout="rows"] .item-k { grid-column: 3; grid-row: 1; justify-self: end; }
      body[data-turn-layout="rows"] .turn-bar-list { grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 8px; row-gap: var(--agy-row-gap); align-items: center; }
      body[data-turn-layout="rows"] .turn-bar-label { grid-column: 2; grid-row: 1; display: block; }
      body[data-turn-layout="rows"] .turn-bar-short { display: none; }
      body[data-turn-layout="rows"] .turn-bar-item[data-turn-row="requests"] { container-type: normal; }
      body[data-context-layout="rows"] .item-pct { margin-right: 4px; }
      body[data-turn-layout="rows"] .turn-bar-val { grid-column: 3; grid-row: 1; justify-self: end; }
      body[data-context-layout="rows"] .item-row > .dot,
      body[data-turn-layout="rows"] .turn-bar-line { grid-column: 1; grid-row: 1; align-self: center; width: 10px; height: 10px; margin: 0; border-radius: 3px; }
      body[data-context-marker="dot"][data-context-layout="rows"] .item-row > .dot,
      body[data-turn-marker="dot"][data-turn-layout="rows"] .turn-bar-line { border-radius: 50%; }
      body[data-show-context-breakdown="false"] .panel .list { display: none; }
      body[data-label-case="lowercase"] .panel .cache-left,
      body[data-label-case="lowercase"] .panel .used-pct,
      body[data-label-case="lowercase"] .panel .item-label,
      body[data-label-case="lowercase"] .panel .turn-bar-label,
      body[data-label-case="lowercase"] .panel .turn-bar-short,
      body[data-label-case="lowercase"] .panel .quota-label { text-transform: lowercase; }
      .dev-box { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--border, rgba(142,142,147,0.22)); background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent)); font-size: 12px; margin-top: 6px; }
      .dev-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .dev-num { width: 72px; padding: 3px 6px; border-radius: 6px; border: 1px solid var(--border, rgba(142,142,147,0.28)); background: var(--background, transparent); color: inherit; font: inherit; text-align: right; }
      .dev-textarea { width: 100%; min-height: 82px; resize: vertical; padding: 7px 8px; border-radius: 8px; border: 1px solid var(--border, rgba(142,142,147,0.28)); background: var(--background, transparent); color: inherit; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; box-sizing: border-box; }
      .dev-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      .dev-btn { border: 1px solid var(--border, rgba(142,142,147,0.28)); background: transparent; color: inherit; border-radius: 7px; padding: 4px 10px; font: inherit; font-size: 11.5px; cursor: pointer; }
      .dev-btn:hover { border-color: #388bfd; color: #388bfd; }
      .dev-btn-primary { background: #2563eb; border-color: #2563eb; color: #fff; }
      .dev-btn-primary:hover { color: #fff; filter: brightness(1.06); }
      .dev-btn[disabled] { opacity: 0.5; cursor: not-allowed; }
      .dev-msg { font-size: 11px; color: var(--muted-foreground, #8e8e93); }
      ${devConsoleStyles}
    }

    @layer overrides {
      .sidebar-nav[hidden] { display: none !important; }
      @media (prefers-reduced-motion: reduce) {
        .setting-card *, .setting-card *::before, .setting-card *::after { animation: none !important; transition: none !important; }
      }
    }
  `;
}
