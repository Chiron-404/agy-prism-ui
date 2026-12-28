// Prism Lens Shadow DOM stylesheet builder (modern native CSS: @layer, @container, light-dark()).
// Serialized into the Electron renderer by deck_injector.mjs (buildRuntimeBundle).

export function buildDeckLensCss(tooltipCss = '') {
  return `
        @layer base, components, popovers, states, overrides;

        @layer base {
          #deck-metrics-strip, #deck-metrics-strip * { box-sizing: border-box; }
          ${tooltipCss}
        }

        @layer components {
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
          #deck-metrics-strip .dk-pill-quota { gap: 10px; }
          #deck-metrics-strip .dk-q-pair[hidden] { display: none; }
          #deck-metrics-strip .dk-grp[hidden] { display: none; }
          #deck-metrics-strip [data-el="grpError"] .dk-pill,
          #deck-metrics-strip [data-el="grpError"] .dk-val,
          #deck-metrics-strip [data-el="grpError"] .dk-svg { color: #e06c75; }
          #deck-metrics-strip .dk-error-heading { font-size: 13px; font-weight: 600; line-height: 1.35; margin-bottom: 5px; color: var(--foreground, #ddd); }
          #deck-metrics-strip .dk-error-detail { font-size: 12px; line-height: 1.45; color: var(--muted-foreground, #8e8e93); }
          #deck-metrics-strip .dk-error-diagnostic { margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-size: 11px; line-height: 1.45; color: var(--muted-foreground, #8e8e93); white-space: pre-wrap; word-break: break-word; max-height: 180px; overflow-y: auto; }
          #deck-metrics-strip .dk-error-diagnostic:empty { display: none; }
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
          #deck-metrics-strip .dk-generation { margin-top: var(--agy-section-gap, 10px); padding-top: var(--agy-section-gap, 9px); border-top: 1px solid var(--border, rgba(142,142,147,.24)); font-variant-numeric: tabular-nums; }
          #deck-metrics-strip .generation-grid { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: var(--agy-row-gap, 4px) 10px; }
          #deck-metrics-strip .generation-row { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; max-width: 100%; overflow: hidden; font-size: 13px; font-weight: 400; color: var(--muted-foreground, #8e8e93); }
          #deck-metrics-strip [data-generation-row="speed"] { margin-left: auto; }
          #deck-metrics-strip .generation-row > :first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
          #deck-metrics-strip .generation-row > :last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: var(--foreground, #18181b); color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent); }
          #deck-metrics-strip .dk-ctx-pop .dk-history-block [data-history-row="session"] > [data-i18n="sessionTotal"] { display: none; }
          #deck-metrics-strip [data-generation-row="timing"] > :last-child { font-weight: 400; color: var(--muted-foreground, #8e8e93); }
          #deck-metrics-strip .generation-heading { margin-bottom: var(--agy-row-gap, 8px); font-size: 13.5px; font-weight: 500; color: var(--foreground, #18181b); color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent); }
          #deck-metrics-strip .generation-row[hidden], #deck-metrics-strip [data-generation-group][hidden] { display: none; }
          #deck-metrics-strip .dk-q-pair { display: inline-flex; align-items: center; gap: 5px; }
          #deck-metrics-strip .dk-svg { width: 13px; height: 13px; color: var(--muted-foreground, rgba(142, 142, 147, 0.85)); flex-shrink: 0; transition: color 0.12s ease; }
          #deck-metrics-strip .dk-val { font-weight: 500; color: var(--muted-foreground, #71717a); font-variant-numeric: tabular-nums; transition: color 0.12s ease; }
          #deck-metrics-strip .dk-cache-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 13.5px; line-height: 1.35; padding-bottom: var(--agy-section-gap, 5px); margin-bottom: var(--agy-section-gap, 7.5px); border-bottom: 1px solid var(--border, rgba(142, 142, 147, 0.24)); }
          #deck-metrics-strip .dk-cache-left { display: inline-flex; align-items: center; gap: 5px; font-weight: 500; color: var(--foreground, #18181b); color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent); white-space: nowrap; }
          #deck-metrics-strip .dk-cache-left > .dk-dot { width: 10px; height: 10px; flex-shrink: 0; }
          #deck-metrics-strip .dk-cache-pct { margin-left: 0; font-variant-numeric: tabular-nums; font-size: 13.5px; white-space: nowrap; }
          #deck-metrics-strip .dk-cache-right { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; flex-shrink: 0; }
          #deck-metrics-strip .dk-cache-k { text-align: right; color: var(--muted-foreground, #8e8e93); white-space: nowrap; font-variant-numeric: tabular-nums; font-size: 13.5px; font-weight: 400; }
          #deck-metrics-strip .dk-cache-k:empty { display: none; }
          #deck-metrics-strip .dk-expand-btn { width: 22px; height: 22px; padding: 0; border: none; border-radius: 6px; background: transparent; color: var(--muted-foreground, #8e8e93); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; transition: background-color 0.12s ease, color 0.12s ease; }
          #deck-metrics-strip .dk-expand-btn:hover,
          #deck-metrics-strip .dk-expand-btn:focus-visible { background: rgba(142, 142, 147, 0.14); color: var(--foreground, #18181b); outline: none; }
          #deck-metrics-strip .dk-expand-btn:focus-visible { box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--primary, #2563eb) 60%, transparent); }
          #deck-metrics-strip .dk-expand-btn[hidden] { display: none; }
          #deck-metrics-strip .dk-summary-row { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin-bottom: 6.5px; }
          #deck-metrics-strip .dk-used-pct { font-size: 13.5px; font-weight: 400; color: var(--muted-foreground, #8e8e93); }
          #deck-metrics-strip .dk-used-pct > [data-k="usedPctText"] { font-weight: 500; color: var(--foreground, #18181b); color: color-mix(in srgb, var(--foreground, #18181b) 88%, transparent); }
          #deck-metrics-strip .dk-used-frac { font-size: 13.5px; font-weight: 400; color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
          #deck-metrics-strip .dk-track { position: relative; width: 100%; height: 4px; background: rgba(142, 142, 147, 0.24); border-radius: 999px; overflow: visible; margin-bottom: 8.5px; }
          #deck-metrics-strip .dk-track-fill { width: 100%; height: 100%; border-radius: inherit; display: flex; gap: 1.5px; overflow: hidden; }
          #deck-metrics-strip .dk-compact-mark { position: absolute; top: -3px; bottom: -3px; width: 2px; border-radius: 1px; background: #e0525c; box-shadow: 0 0 0 0.5px color-mix(in srgb, var(--card, #141721) 45%, transparent); transform: translateX(-50%); pointer-events: none; z-index: 2; }
          #deck-metrics-strip .dk-seg { height: 100%; border-radius: 999px; transition: width 0.25s ease; }
          #deck-metrics-strip .dk-list,
          #deck-metrics-strip .turn-bar-list { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: start; gap: 4px; }
          #deck-metrics-strip .dk-list { row-gap: var(--agy-row-gap); }
          #deck-metrics-strip .turn-bar-list { grid-template-columns: minmax(calc((100% - 12px) / 4), max-content) minmax(0, 1fr) calc((100% - 12px) / 4) calc((100% - 12px) / 4); }
          #deck-metrics-strip .dk-item-row,
          #deck-metrics-strip .turn-bar-item { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 5px; row-gap: 2px; min-width: 0; }
          #deck-metrics-strip .dk-item-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
          #deck-metrics-strip .dk-item-label,
          #deck-metrics-strip .turn-bar-label,
          #deck-metrics-strip .turn-bar-short { color: var(--muted-foreground, #8e8e93); font-size: 13.5px; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          #deck-metrics-strip .turn-bar-item[data-turn-row="requests"] { container-type: inline-size; }
          #deck-metrics-strip .turn-bar-short { display: none; }
          @container (max-width: 39px) {
            #deck-metrics-strip .turn-bar-item[data-turn-row="requests"] .turn-bar-label { display: none; }
            #deck-metrics-strip .turn-bar-item[data-turn-row="requests"] .turn-bar-short { display: block; }
          }
          #deck-metrics-strip .dk-item-row > .dk-dot,
          #deck-metrics-strip .turn-bar-line { grid-row: 1 / span 2; align-self: stretch; width: 2.5px; margin: 2px 0; border-radius: 99px; flex-shrink: 0; }
          #deck-metrics-strip .turn-bar-line { background: rgba(142, 142, 147, 0.42); background: color-mix(in srgb, var(--muted-foreground, #8e8e93) 55%, transparent); }
          #deck-metrics-strip .dk-item-row > .dk-dot { grid-row: 1; }
          #deck-metrics-strip .dk-item-k,
          #deck-metrics-strip .dk-item-pct,
          #deck-metrics-strip .turn-bar-val { grid-column: 2; color: var(--muted-foreground, #8e8e93); white-space: nowrap; font-variant-numeric: tabular-nums; font-size: 13.5px; font-weight: 400; line-height: 1.25; }
          #deck-metrics-strip .dk-item-label { order: var(--agy-order-label, 0); }
          #deck-metrics-strip .dk-item-k { order: var(--agy-order-value, 1); }
          #deck-metrics-strip .dk-item-pct { order: var(--agy-order-percent, 2); }
          #deck-metrics-strip [data-generation-block]:not([hidden]) + [data-turn-metrics-block] { border-top: 0; padding-top: 0; margin-top: var(--agy-section-gap); }
          #deck-metrics-strip .dk-spark-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 4px; }
          #deck-metrics-strip .dk-spark-cell { min-width: 0; overflow: hidden; }
        }

        @layer popovers {
          #deck-metrics-strip .dk-pop {
            display: none;
            position: absolute;
            bottom: calc(100% + 8px);
            left: 0;
            background: var(--glass, var(--card, light-dark(rgba(255, 255, 255, 0.96), rgba(20, 20, 22, 0.96))));
            -webkit-backdrop-filter: blur(20px) saturate(1.25);
            backdrop-filter: blur(20px) saturate(1.25);
            border: 1px solid var(--glass-border, var(--border, rgba(128, 128, 128, 0.18)));
            border-radius: 14px;
            padding: var(--agy-pad-y, 10px) var(--agy-pad-x, 12px);
            max-width: var(--dk-pop-max-width, calc(100vw - 16px));
            overflow-wrap: anywhere;
            box-shadow: inset 0 1px 0 var(--agy-opt-spec, light-dark(rgba(255, 255, 255, 0.85), rgba(255, 255, 255, 0.085))), 0 0 24px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.20)), var(--agy-opt-menu-elev, 0 4px 14px -2px rgba(15, 23, 42, 0.08), 0 18px 38px -10px rgba(15, 35, 75, 0.16));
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
          #deck-metrics-strip:not([data-pinned]) .dk-grp:hover:not([data-dismissed="true"])::after,
          #deck-metrics-strip .dk-grp[data-pinned="true"]:not([data-dismissed="true"])::after { content: ''; position: absolute; left: 0; right: 0; bottom: 100%; height: 10px; pointer-events: auto; }
          #deck-metrics-strip .dk-grp:hover .dk-pop { display: block; }
          #deck-metrics-strip:not([data-pinned]) .dk-grp:hover:not([data-dismissed="true"]) .dk-pop { pointer-events: auto; }
          #deck-metrics-strip .dk-grp[data-pinned="true"] .dk-pop { display: block; pointer-events: auto; }
          #deck-metrics-strip[data-pinned] .dk-grp:not([data-pinned="true"]):hover .dk-pop { display: none; }
          #deck-metrics-strip .dk-grp[data-dismissed="true"] .dk-pop { display: none; }
          #deck-metrics-strip .dk-ctx-pop { width: min(var(--dk-ctx-pop-width, 264px), var(--dk-pop-max-width, calc(100vw - 16px))); }
          #deck-metrics-strip[data-lang-width="wide"] .dk-ctx-pop { --dk-ctx-pop-width: 278px; }
          #deck-metrics-strip .dk-model-pop { width: 256px; font-variant-numeric: tabular-nums; }
          #deck-metrics-strip .dk-error-pop { width: min(340px, var(--dk-pop-max-width, calc(100vw - 16px))); user-select: text; -webkit-user-select: text; cursor: text; }
          #deck-metrics-strip .dk-error-pop * { user-select: text; -webkit-user-select: text; }
          #deck-metrics-strip .dk-quota-pop { width: max-content; }
          #deck-metrics-strip[data-quota-indicator="bar"] .dk-quota-pop { min-width: min(228px, var(--dk-pop-max-width, calc(100vw - 16px))); }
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
            margin-bottom: var(--agy-row-gap);
          }
          #deck-metrics-strip .dk-q-row { font-size: 13.5px; font-variant-numeric: tabular-nums; margin-bottom: var(--agy-row-gap); }
          #deck-metrics-strip .dk-q-row:last-child { margin-bottom: 0; }
          #deck-metrics-strip .dk-q-label { color: var(--muted-foreground, #8e8e93); }
          #deck-metrics-strip .dk-q-mid { grid-column: 4; text-align: left; color: var(--muted-foreground, #8e8e93); }
          #deck-metrics-strip .dk-q-right {
            grid-column: 2 / 4;
            display: grid;
            grid-template-columns: subgrid;
            align-items: center;
            column-gap: 5px;
            color: var(--muted-foreground, #8e8e93);
            white-space: nowrap;
          }
          #deck-metrics-strip .dk-q-group { margin: 0; transition: opacity .2s ease; }
          #deck-metrics-strip .dk-q-group + .dk-q-group { margin-top: calc(var(--agy-section-gap) + 4px); padding-top: 0; border-top: 0; }
          #deck-metrics-strip[data-highlight-active-model="true"] .dk-q-group[data-active="false"] { opacity: .7; }
          #deck-metrics-strip .dk-q-pct { justify-self: end; }
          #deck-metrics-strip .dk-q-meter { min-width: 24px; height: 4px; border-radius: 99px; overflow: hidden; background: rgba(142,142,147,.24); }
          #deck-metrics-strip .dk-q-meter > span { display: block; height: 100%; border-radius: inherit; }
          #deck-metrics-strip .dk-q-active { display: inline-block; width: 0; height: 4px; flex-shrink: 0; border-radius: 50%; background: currentColor; margin-left: 0; vertical-align: middle; align-self: center; opacity: 0; transform: scale(.5); transition: opacity .2s ease, transform .2s ease, width .2s ease, margin-left .2s ease; }
          #deck-metrics-strip[data-highlight-active-model="true"] .dk-q-group[data-active="true"] .dk-q-active { width: 4px; margin-left: 4px; opacity: 1; transform: scale(1); }
        }

        @layer states {
          #deck-metrics-strip[data-context-tone="warning"] [data-k="pillCtx"],
          #deck-metrics-strip[data-context-tone="warning"] [data-k="usedPctText"] { color: light-dark(#d97706, #d4940a); }
          #deck-metrics-strip[data-context-tone="error"] [data-k="pillCtx"],
          #deck-metrics-strip[data-context-tone="error"] [data-k="usedPctText"] { color: light-dark(#dc2626, #e06c75); }
          #deck-metrics-strip.dk-hide-error-label [data-el="grpError"] .dk-val,
          #deck-metrics-strip.dk-hide-ctx [data-el="grpCtx"],
          #deck-metrics-strip .dk-speed[hidden],
          #deck-metrics-strip.dk-hide-speed .dk-speed,
          #deck-metrics-strip.dk-hide-model [data-el="grpModel"] { display: none; }
          #deck-metrics-strip.dk-hide-wk [data-el="pairWk"],
          #deck-metrics-strip.dk-hide-5h [data-el="pair5h"] { display: none; }
          #deck-metrics-strip.dk-hide-wk .dk-pill-quota,
          #deck-metrics-strip.dk-hide-5h .dk-pill-quota { gap: 0; }
          #deck-metrics-strip.dk-hide-qval [data-el="grpQuota"] .dk-val { display: none; }
          #deck-metrics-strip.dk-hide-qval [data-el="grpQuota"] .dk-q-pair { gap: 0; }
          #deck-metrics-strip.dk-hide-cval [data-el="grpCtx"] .dk-val { display: none; }
          #deck-metrics-strip.dk-hide-cval [data-el="grpCtx"] .dk-pill { gap: 0; }
          #deck-metrics-strip.dk-hide-ctx-metric [data-el="ctxIconSvg"],
          #deck-metrics-strip.dk-hide-ctx-metric [data-k="pillCtx"] { display: none; }
          #deck-metrics-strip.dk-hide-ctx-metric [data-el="grpCtx"] .dk-pill { gap: 0; }
          #deck-metrics-strip.dk-hide-ctx-metric [data-el="grpCtx"] .dk-speed { padding-left: 0; }
          #deck-metrics-strip.dk-hide-quota [data-el="grpQuota"] { display: none; }
          #deck-metrics-strip[data-panel-layout="matched"] .dk-ctx-pop > .dk-panel-content { height: 100%; display: flex; flex-direction: column; justify-content: space-between; }
          #deck-metrics-strip[data-panel-layout="matched"] .dk-quota-pop > .dk-panel-content { height: 100%; align-content: space-between; }
          #deck-metrics-strip[data-label-case="lowercase"] .dk-cache-left,
          #deck-metrics-strip[data-label-case="lowercase"] .dk-used-pct,
          #deck-metrics-strip[data-label-case="lowercase"] .dk-item-label,
          #deck-metrics-strip[data-label-case="lowercase"] .turn-bar-label,
          #deck-metrics-strip[data-label-case="lowercase"] .turn-bar-short,
          #deck-metrics-strip[data-label-case="lowercase"] .dk-q-label { text-transform: lowercase; }
          #deck-metrics-strip:not([data-context-layout="rows"]) .dk-item-pct { display: none; }
          #deck-metrics-strip[data-column-percent="true"]:not([data-context-layout="rows"]) .dk-item-pct { display: block; }
          #deck-metrics-strip[data-column-label="false"]:not([data-context-layout="rows"]) .dk-item-label,
          #deck-metrics-strip[data-column-value="false"]:not([data-context-layout="rows"]) .dk-item-k { display: none; }
          #deck-metrics-strip[data-context-layout="rows"] .dk-list { grid-template-columns: auto minmax(0, 1fr) auto auto; column-gap: 8px; align-items: center; }
          #deck-metrics-strip[data-context-layout="rows"] .dk-item-row,
          #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-item { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
          #deck-metrics-strip[data-context-layout="rows"] .dk-item-body { grid-column: 2 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
          #deck-metrics-strip[data-context-layout="rows"] .dk-item-label { grid-column: 1; grid-row: 1; }
          #deck-metrics-strip[data-context-layout="rows"] .dk-item-pct { grid-column: 2; grid-row: 1; justify-self: end; margin-right: 4px; }
          #deck-metrics-strip[data-context-layout="rows"] .dk-item-k { grid-column: 3; grid-row: 1; justify-self: end; }
          #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-list { grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 8px; row-gap: var(--agy-row-gap); align-items: center; }
          #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-label { grid-column: 2; grid-row: 1; display: block; }
          #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-short { display: none; }
          #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-item[data-turn-row="requests"] { container-type: normal; }
          #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-val { grid-column: 3; grid-row: 1; justify-self: end; }
          #deck-metrics-strip[data-context-layout="rows"] .dk-item-row > .dk-dot,
          #deck-metrics-strip[data-turn-layout="rows"] .turn-bar-line { grid-column: 1; grid-row: 1; align-self: center; width: 10px; height: 10px; margin: 0; border-radius: 3px; }
          #deck-metrics-strip[data-context-marker="dot"][data-context-layout="rows"] .dk-item-row > .dk-dot,
          #deck-metrics-strip[data-turn-marker="dot"][data-turn-layout="rows"] .turn-bar-line { border-radius: 50%; }
          #deck-metrics-strip[data-show-context-breakdown="false"] .dk-list { display: none; }
        }

        @layer overrides {
          #deck-metrics-strip.dk-hide-all { display: none !important; }
          @media (prefers-reduced-motion: reduce) {
            #deck-metrics-strip .dk-speed[data-motion="active"] .dk-speed-dot { animation: none; }
            #deck-metrics-strip .dk-speed[data-motion] { transition: none; }
            #deck-metrics-strip [data-k="pillCtx"], #deck-metrics-strip [data-el="ctxIconSvg"],
            #deck-metrics-strip .dk-cache-pct, #deck-metrics-strip .dk-cache-k, #deck-metrics-strip .dk-q-group, #deck-metrics-strip .dk-q-active { transition: none; }
          }
        }
      `;
}
