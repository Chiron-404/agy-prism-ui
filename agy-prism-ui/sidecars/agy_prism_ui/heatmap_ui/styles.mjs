// Insights Shadow DOM stylesheets (modern native CSS: @layer, @container, light-dark()).

export function createHeatmapStyles() {
  function getDayPopCss(accent, dark) {
    return `
        @keyframes hm-pop-in {
          from { opacity: 0; transform: scale(0.92) translateY(5px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .hm-cell[data-selected="true"] {
          stroke: ${accent};
          stroke-width: 1.75;
        }
        .hm-day-pop {
          position: absolute;
          width: 256px;
          padding: 12px 13px;
          border-radius: 14px;
          background: var(--glass, light-dark(rgba(255, 255, 255, 0.94), rgba(20, 23, 33, 0.94)));
          -webkit-backdrop-filter: blur(20px) saturate(1.25);
          backdrop-filter: blur(20px) saturate(1.25);
          border: 1px solid var(--glass-border, light-dark(rgba(25, 45, 85, 0.10), rgba(200, 220, 255, 0.12)));
          box-shadow: inset 0 1px 0 var(--agy-opt-spec, light-dark(rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.085))), 0 0 24px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.22)), var(--agy-opt-menu-elev, 0 4px 14px -2px light-dark(rgba(15, 23, 42, 0.08), rgba(0, 0, 0, 0.48)), 0 18px 38px -10px light-dark(rgba(15, 35, 75, 0.16), rgba(0, 0, 0, 0.68)));
          color: var(--foreground, light-dark(#0f172a, #f1f5f9));
          z-index: 60;
          box-sizing: border-box;
          animation: hm-pop-in 210ms cubic-bezier(0.22, 1, 0.36, 1);
          font-size: 12px;
        }
        .hm-day-pop[hidden] { display: none; }
        .hm-day-pop::before {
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
          background: linear-gradient(135deg, rgba(56, 189, 248, 0.45), rgba(66, 133, 244, 0.34) 45%, rgba(155, 114, 203, 0.28) 85%, transparent);
          opacity: 0.30;
        }
        .hm-hover-tip {
          position: absolute;
          pointer-events: none;
          z-index: 55;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 5px 9px;
          border-radius: 9px;
          white-space: nowrap;
          font-size: 11.5px;
          font-weight: 400;
          color: var(--foreground, light-dark(#0f172a, #f1f5f9));
          background: var(--glass, light-dark(rgba(255, 255, 255, 0.94), rgba(20, 23, 33, 0.94)));
          border: 1px solid var(--glass-border, light-dark(rgba(25, 45, 85, 0.10), rgba(200, 220, 255, 0.12)));
          -webkit-backdrop-filter: blur(18px) saturate(1.2);
          backdrop-filter: blur(18px) saturate(1.2);
          box-shadow: inset 0 1px 0 var(--agy-opt-spec, light-dark(rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.085))), 0 0 14px -5px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.16)), var(--agy-opt-menu-elev, 0 4px 12px -2px light-dark(rgba(15, 23, 42, 0.08), rgba(0, 0, 0, 0.45)), 0 16px 32px -10px light-dark(rgba(15, 35, 75, 0.15), rgba(0, 0, 0, 0.62)));
          animation: hm-pop-in 140ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .hm-hover-tip[hidden] { display: none; }
        .hm-ht-dot { width: 7px; height: 7px; border-radius: 2px; flex-shrink: 0; }
        .hm-ht-sep, .hm-ht-sub { color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
        .hm-ht-val { font-weight: 500; }
        .hm-dp-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
        .hm-dp-date-wrap { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
        .hm-dp-dot { width: 9px; height: 9px; border-radius: 2.5px; flex-shrink: 0; }
        .hm-dp-date { font-size: 12.5px; font-weight: 500; letter-spacing: -0.01em; }
        .hm-dp-wk { font-size: 11px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
        .hm-dp-close {
          width: 20px; height: 20px; border: 0; border-radius: 6px; background: transparent;
          color: var(--muted-foreground, light-dark(#64748b, #94a3b8));
          display: inline-flex; align-items: center; justify-content: center;
          font-size: 14px; line-height: 1; cursor: pointer; padding: 0;
        }
        .hm-dp-close:hover {
          background: color-mix(in srgb, ${accent} 10%, transparent);
          color: var(--foreground, light-dark(#0f172a, #f1f5f9));
        }
        .hm-dp-hero { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
        .hm-dp-total { font-size: 19px; font-weight: 500; letter-spacing: -0.02em; line-height: 1.1; }
        .hm-dp-sub { font-size: 11.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); white-space: nowrap; }
        .hm-dp-bar {
          display: flex; height: 4px; border-radius: 99px; overflow: hidden; gap: 1.5px; margin-bottom: 10px;
          background: color-mix(in srgb, var(--foreground, #0f172a) 6%, transparent);
        }
        .hm-dp-seg-in { background: light-dark(#3b82f6, #60a5fa); }
        .hm-dp-seg-ca { background: light-dark(#6366f1, #818cf8); opacity: 0.72; }
        .hm-dp-seg-out { background: light-dark(#10b981, #34d399); }
        .hm-dp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 10px; }
        .hm-dp-cell { display: flex; flex-direction: column; gap: 1px; }
        .hm-dp-grid > .hm-dp-cell:last-child:nth-child(odd) { grid-column: 1 / -1; }
        .hm-dp-k { font-size: 10.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
        .hm-dp-v { font-size: 12px; font-weight: 500; }`;
  }

  function buildFullHeatmapCss({ accent, dark, showClose, tooltipCss = '' }) {
    const shellBg = dark ? '#090a0e' : '#ebf1f8';
    const hostWrapCss = showClose
      ? `
        :host {
          color-scheme: ${dark ? 'dark' : 'light'};
          display: block;
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: var(--shell-canvas, var(--shell, var(--sidebar, ${shellBg})));
          box-sizing: border-box;
        }
        .hm-shell {
          display: flex;
          flex-direction: column;
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: var(--shell-canvas, var(--shell, var(--sidebar, ${shellBg})));
        }
        .hm-shell-bar {
          flex-shrink: 0;
          height: 46px;
          width: 100%;
          -webkit-app-region: drag;
          app-region: drag;
        }
        .hm-sheet {
          flex: 1;
          min-height: 0;
          position: relative;
          margin: 0 8px 8px var(--agy-hm-gap-left, var(--card-gap-left, 0px));
          border-radius: 12px;
          overflow: hidden;
          background: var(--background, light-dark(#f8fafc, #0b1120));
          -webkit-app-region: no-drag;
          app-region: no-drag;
          box-sizing: border-box;
        }
        .hm-sheet::after {
          content: "";
          position: absolute;
          inset: 0;
          border-radius: 12px;
          pointer-events: none;
          z-index: 45;
          box-shadow: inset 0 0 0 0.5px ${dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.12)'};
        }
        .hm-wrap {
          display: block;
          width: 100%;
          height: 100%;
          overflow: auto;
          container-type: inline-size;
          container-name: hm-page;
          background: transparent;
          color: var(--foreground, light-dark(#0f172a, #f1f5f9));
          font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
          font-variant-numeric: tabular-nums;
          -webkit-font-smoothing: antialiased;
          -webkit-app-region: no-drag;
          app-region: no-drag;
          box-sizing: border-box;
        }`
      : `
        :host, .hm-wrap {
          color-scheme: ${dark ? 'dark' : 'light'};
          display: block;
          width: 100%;
          height: 100%;
          overflow: auto;
          container-type: inline-size;
          container-name: hm-page;
          background: var(--background, light-dark(#f8fafc, #0b1120));
          color: var(--foreground, light-dark(#0f172a, #f1f5f9));
          font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
          font-variant-numeric: tabular-nums;
          -webkit-font-smoothing: antialiased;
          -webkit-app-region: no-drag;
          app-region: no-drag;
          box-sizing: border-box;
        }`;

    return `
      <style>
        @layer tokens, base, layout, components, popovers;

        @layer tokens {
          ${hostWrapCss}
        }

        @layer base {
          .hm-wrap *, .hm-wrap *::before, .hm-wrap *::after { box-sizing: border-box; }
          ${tooltipCss}
        }

        @layer layout {
          .hm-container {
            max-width: 1080px;
            margin: 0 auto;
            padding: ${showClose ? '24px 24px 28px' : '18px 22px 28px'};
            display: flex;
            flex-direction: column;
            gap: 14px;
          }
          .hm-topbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
            -webkit-app-region: no-drag;
            app-region: no-drag;
          }
          .hm-controls {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
          }
          .hm-kpi-grid {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 12px;
          }
          .hm-charts-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
          }
          @container hm-page (max-width: 780px) {
            .hm-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            .hm-charts-grid { grid-template-columns: minmax(0, 1fr); }
          }
        }

        @layer components {
          .hm-brand { display: inline-flex; align-items: center; gap: 10px; }
          .hm-logo {
            width: 30px; height: 30px; border-radius: 9px;
            background: color-mix(in srgb, ${accent} 14%, transparent);
            border: 1px solid color-mix(in srgb, ${accent} 30%, transparent);
            color: ${accent};
            display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
          }
          .hm-title { font-size: 16px; font-weight: 500; letter-spacing: -0.01em; }
          .hm-badge {
            font-size: 11.5px; padding: 2px 9px; border-radius: 99px;
            background: color-mix(in srgb, var(--foreground, #0f172a) 6%, transparent);
            color: var(--muted-foreground, light-dark(#64748b, #94a3b8));
            border: 1px solid var(--border, light-dark(rgba(15,23,42,0.08), rgba(148,163,184,0.16)));
          }
          .hm-badge[data-hm-origins="cross"] { cursor: help; border-color: color-mix(in srgb, ${accent} 32%, transparent); }
          .hm-actions { display: inline-flex; align-items: center; gap: 8px; -webkit-app-region: no-drag; app-region: no-drag; }
          .hm-live-pill {
            display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 500;
            padding: 4px 10px; border-radius: 99px;
            background: rgba(16, 185, 129, 0.12);
            color: light-dark(#059669, #34d399);
            border: 1px solid rgba(16, 185, 129, 0.28);
          }
          .hm-live-dot { width: 6px; height: 6px; border-radius: 50%; background: #10b981; }
          .hm-btn {
            border: 1px solid var(--border, light-dark(rgba(15,23,42,0.12), rgba(148,163,184,0.2)));
            background: var(--card, light-dark(#ffffff, #111827));
            color: var(--foreground, light-dark(#0f172a, #e2e8f0));
            border-radius: 8px; padding: 5px 11px; font: inherit; font-size: 12.5px; font-weight: 500;
            cursor: pointer; -webkit-app-region: no-drag; app-region: no-drag;
            transition: background 0.15s ease, border-color 0.15s ease;
          }
          .hm-btn:hover {
            border-color: ${accent};
            background: color-mix(in srgb, ${accent} 8%, var(--card, light-dark(#ffffff, #111827)));
          }
          .hm-btn[aria-expanded="true"] {
            border-color: ${accent};
            color: ${accent};
            background: color-mix(in srgb, ${accent} 10%, var(--card, light-dark(#ffffff, #171c28)));
          }
          .hm-btn[disabled] { opacity: 0.55; cursor: not-allowed; }
          .hm-btn-primary { background: ${accent}; border-color: ${accent}; color: #ffffff; }
          .hm-btn-primary:hover:not([disabled]) { background: ${accent}; filter: brightness(1.06); }
          .hm-seg {
            display: inline-flex; align-items: center; gap: 3px; padding: 3px; border-radius: 10px;
            background: var(--card, light-dark(#ffffff, #111827));
            border: 1px solid var(--border, light-dark(rgba(15,23,42,0.09), rgba(148,163,184,0.18)));
          }
          .hm-src-btn {
            border: 0; background: transparent;
            color: var(--muted-foreground, light-dark(#64748b, #94a3b8));
            padding: 5px 12px; border-radius: 7px; font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer;
          }
          .hm-src-btn[data-active="true"] {
            background: color-mix(in srgb, ${accent} 14%, transparent);
            color: ${accent};
            font-weight: 500;
          }
          .hm-palettes { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
          .hm-swatch {
            width: 17px; height: 17px; border-radius: 50%; border: 0; padding: 0; flex-shrink: 0;
            appearance: none; background: var(--hm-swatch); background-origin: border-box; background-clip: border-box;
            background-size: 100% 100%; background-repeat: no-repeat; cursor: pointer;
            transition: transform 0.15s ease;
          }
          .hm-swatch:hover { transform: scale(1.1); }
          .hm-swatch[data-active="true"] {
            box-shadow: 0 0 0 2px var(--background, light-dark(#f8fafc, #0b1120)), 0 0 0 3.6px ${accent};
          }
          .hm-card {
            background: var(--card, light-dark(#ffffff, #111827));
            border: 1px solid var(--border, light-dark(rgba(15,23,42,0.08), rgba(148,163,184,0.16)));
            border-radius: 12px;
            padding: 14px 16px;
            box-shadow: inset 0 1px 0 light-dark(rgba(255,255,255,0.88), rgba(255,255,255,0.07)), 0 1px 3px rgba(15, 23, 42, 0.05), 0 8px 20px -10px rgba(15, 35, 75, 0.08);
            transition: border-color 180ms ease, box-shadow 180ms ease;
          }
          .hm-opt-wrap, .hm-upd-wrap { position: relative; }
          .hm-upd-btn { display: inline-flex; align-items: center; gap: 5px; }
          .hm-upd-dot { width: 6px; height: 6px; border-radius: 50%; background: ${accent}; flex-shrink: 0; }
          .hm-upd-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
          .hm-upd-ver { font-weight: 500; font-size: 12.5px; }
          .hm-upd-ch { font-size: 11px; padding: 1px 7px; border-radius: 99px; background: color-mix(in srgb, ${accent} 14%, transparent); color: ${accent}; font-weight: 500; }
          .hm-upd-status {
            padding: 8px 10px; border-radius: 9px;
            background: color-mix(in srgb, var(--foreground, #0f172a) 4%, transparent);
            border: 1px solid var(--border, light-dark(rgba(15,23,42,0.08), rgba(148,163,184,0.14)));
            display: flex; flex-direction: column; gap: 4px; font-size: 11.5px;
          }
          .hm-upd-status[data-tone="avail"] { border-color: color-mix(in srgb, ${accent} 38%, transparent); background: color-mix(in srgb, ${accent} 8%, transparent); }
          .hm-upd-status[data-tone="err"] { border-color: rgba(239, 68, 68, 0.4); background: rgba(239, 68, 68, 0.08); color: light-dark(#b91c1c, #fca5a5); }
          .hm-upd-meta { font-size: 10.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
          .hm-upd-summary { font-size: 11px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); line-height: 1.4; }
          .hm-upd-link { font-size: 11px; color: ${accent}; text-decoration: none; align-self: flex-start; }
          .hm-upd-link:hover { text-decoration: underline; }
          .hm-upd-actions { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
          .hm-opt-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
          .hm-opt-lbl { color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); font-weight: 500; }
          .hm-opt-picks { display: inline-flex; gap: 3px; background: color-mix(in srgb, var(--foreground, #0f172a) 5%, transparent); padding: 2px; border-radius: 7px; }
          .hm-opt-pick {
            border: 0; background: transparent;
            color: var(--muted-foreground, light-dark(#64748b, #94a3b8));
            padding: 3px 8px; border-radius: 5px; font: inherit; font-size: 11.5px; cursor: pointer;
          }
          .hm-opt-pick[data-active="true"] {
            background: var(--card, light-dark(#ffffff, #1e2436));
            color: ${accent}; font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,0.08);
          }
          .hm-opt-checks {
            display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;
            padding-top: 6px; border-top: 1px solid var(--border, light-dark(rgba(15,23,42,0.08), rgba(148,163,184,0.14)));
          }
          .hm-opt-chk { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; color: var(--foreground, light-dark(#0f172a, #e2e8f0)); font-size: 11.5px; }
          .hm-opt-chk input { accent-color: ${accent}; margin: 0; }
          .hm-kpi-label { font-size: 12.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); margin-bottom: 6px; }
          .hm-kpi-val { font-size: 23px; font-weight: 500; letter-spacing: -0.02em; line-height: 1.15; margin-bottom: 6px; }
          .hm-kpi-sub { font-size: 12px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .hm-kpi-hover { position: relative; }
          .hm-kpi-pop-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; white-space: nowrap; }
          .hm-kpi-pop-row > span:first-child { color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
          .hm-kpi-pop-row > strong { font-weight: 500; color: var(--foreground, light-dark(#0f172a, #f1f5f9)); font-variant-numeric: tabular-nums; }
          .hm-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
          .hm-card-title { font-size: 14px; font-weight: 500; }
          .hm-card-meta { font-size: 12px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
          .hm-legend { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
          .hm-legend-box { width: 10px; height: 10px; border-radius: 2.5px; display: inline-block; }
          .hm-svg { width: 100%; height: auto; display: block; overflow: visible; }
          .hm-axis { font-size: 10px; fill: var(--muted-foreground, light-dark(#64748b, #94a3b8)); font-family: inherit; }
          .hm-cell { cursor: pointer; transition: opacity 0.1s ease; }
          .hm-cell:hover { stroke: ${accent}; stroke-width: 1.5; }
          .hm-chart-svg { width: 100%; height: auto; display: block; }
          .hm-empty { font-size: 12.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); padding: 24px 0; text-align: center; }
        }

        @layer popovers {
          .hm-opt-pop, .hm-upd-pop {
            position: absolute; top: calc(100% + 8px); right: 0; width: 304px; padding: 12px 14px; border-radius: 14px;
            background: var(--glass, light-dark(rgba(255, 255, 255, 0.94), rgba(20, 23, 33, 0.94)));
            -webkit-backdrop-filter: blur(20px) saturate(1.25); backdrop-filter: blur(20px) saturate(1.25);
            border: 1px solid var(--glass-border, light-dark(rgba(25,45,85,0.10), rgba(200,220,255,0.12)));
            box-shadow: inset 0 1px 0 var(--agy-opt-spec, light-dark(rgba(255,255,255,0.92), rgba(255,255,255,0.085))), 0 0 24px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.20)), var(--agy-opt-menu-elev, 0 16px 36px -10px rgba(0, 0, 0, 0.22));
            z-index: 40; display: flex; flex-direction: column; gap: 10px; font-size: 12px;
            transform-origin: top right; opacity: 0; transform: translateY(-6px) scale(0.95);
            visibility: hidden; pointer-events: none;
            transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 220ms;
          }
          .hm-upd-pop { width: 324px; }
          .hm-opt-pop[data-open="true"], .hm-upd-pop[data-open="true"] {
            opacity: 1; transform: translateY(0) scale(1); visibility: visible; pointer-events: auto;
            transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0s;
          }
          .hm-opt-pop::before, .hm-upd-pop::before {
            content: ''; position: absolute; inset: 0; padding: 1px; border-radius: inherit; pointer-events: none;
            -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0); -webkit-mask-composite: xor;
            mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0); mask-composite: exclude;
            background: linear-gradient(135deg, rgba(56, 189, 248, 0.45), rgba(66, 133, 244, 0.34) 45%, rgba(155, 114, 203, 0.28) 85%, transparent);
            opacity: 0.28;
          }
          .hm-kpi-pop {
            position: absolute; top: calc(100% + 6px); left: -1px; min-width: calc(100% + 2px);
            width: max-content; max-width: min(320px, calc(100vw - 32px)); box-sizing: border-box;
            padding: 12px 16px; border-radius: 12px;
            background: var(--glass, light-dark(rgba(255, 255, 255, 0.96), rgba(20, 23, 33, 0.96)));
            -webkit-backdrop-filter: blur(20px) saturate(1.25); backdrop-filter: blur(20px) saturate(1.25);
            border: 1px solid var(--glass-border, light-dark(rgba(25,45,85,0.10), rgba(200,220,255,0.12)));
            box-shadow: inset 0 1px 0 var(--agy-opt-spec, light-dark(rgba(255,255,255,0.92), rgba(255,255,255,0.085))), 0 0 24px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.20)), var(--agy-opt-menu-elev, 0 16px 36px -10px rgba(0, 0, 0, 0.22));
            z-index: 35; display: flex; flex-direction: column; gap: 5px; font-size: 12px;
            transform-origin: top center; opacity: 0; transform: translateY(-4px) scale(0.96);
            visibility: hidden; pointer-events: none;
            transition: opacity 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 200ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 200ms;
          }
          .hm-kpi-hover:hover .hm-kpi-pop,
          .hm-kpi-hover:focus-within .hm-kpi-pop {
            opacity: 1; transform: translateY(0) scale(1); visibility: visible; transition-delay: 0s;
          }
          @media (prefers-reduced-motion: reduce) {
            .hm-opt-pop, .hm-upd-pop, .hm-kpi-pop { transition: none; }
          }
          ${getDayPopCss(accent, dark)}
        }
      </style>`;
  }

  function buildHomeCardCss({ accent, dark, tooltipCss = '' }) {
    return `
      <style>
        @layer tokens, base, layout, components, popovers;

        @layer tokens {
          :host, .hm-home-card {
            color-scheme: ${dark ? 'dark' : 'light'};
          }
          :host {
            display: block;
            position: relative;
            width: 100%;
            max-width: 768px;
            margin: 0 auto 14px;
            font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            font-variant-numeric: tabular-nums;
          }
        }

        @layer base {
          .hm-home-card * { box-sizing: border-box; }
          ${tooltipCss}
        }

        @layer layout {
          .hm-home-card {
            position: relative;
            isolation: isolate;
            container-type: inline-size;
            container-name: hm-home;
            width: 100%;
            border-radius: 21px;
            padding: 7px 5px 5px;
            background: ${dark ? 'color-mix(in srgb, var(--foreground, #f1f5f9) 3.5%, var(--card, #141721))' : 'color-mix(in srgb, var(--foreground, #0f172a) 2.2%, var(--card, #ffffff))'};
            border: 1px solid var(--card-border, light-dark(rgba(25,45,85,0.085), rgba(200,220,255,0.10)));
            color: var(--foreground, light-dark(#0f172a, #f1f5f9));
            box-shadow: inset 0 1px 0 var(--agy-opt-spec, light-dark(rgba(255,255,255,0.92), rgba(255,255,255,0.085))), var(--agy-opt-elev, 0 1px 2px rgba(15, 23, 42, 0.045), 0 10px 26px -10px rgba(15, 35, 75, 0.10));
            box-sizing: border-box;
          }
          .hm-home-expanded {
            display: grid;
            grid-template-columns: minmax(260px, 319px) minmax(0, 1fr);
            gap: 14px;
            align-items: stretch;
          }
          @container hm-home (max-width: 620px) {
            .hm-home-expanded { grid-template-columns: minmax(0, 1fr); }
          }
          .hm-home-collapsed { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
        }

        @layer components {
          .hm-home-card::before {
            content: ''; position: absolute; inset: 0; padding: 1px; border-radius: inherit; pointer-events: none; z-index: 1;
            -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0); -webkit-mask-composite: xor;
            mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0); mask-composite: exclude;
            opacity: 0; transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
            background: radial-gradient(280px circle at var(--hm-px, 50%) var(--hm-py, 50%), rgba(56, 189, 248, 0.45), rgba(66, 133, 244, 0.34) 40%, rgba(155, 114, 203, 0.24) 70%, transparent 88%);
          }
          .hm-home-card::after {
            content: ''; position: absolute; inset: -3.5px; border-radius: inherit; pointer-events: none; z-index: -1;
            filter: blur(9px); opacity: 0; transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
            background: radial-gradient(260px circle at var(--hm-px, 50%) var(--hm-py, 50%), rgba(56, 189, 248, 0.42), rgba(66, 133, 244, 0.32) 40%, rgba(155, 114, 203, 0.22) 70%, transparent 90%);
          }
          .hm-home-card[data-hm-near="1"]::before { opacity: calc(var(--hm-near-alpha, 0) * ${dark ? '0.32' : '0.26'}); transition: opacity 160ms ease-out; }
          .hm-home-card[data-hm-near="1"]::after { opacity: calc(var(--hm-near-alpha, 0) * ${dark ? '0.40' : '0.34'}); transition: opacity 160ms ease-out; }
          .hm-home-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 9px; }
          .hm-home-left { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
          .hm-home-open {
            display: inline-flex; align-items: center; gap: 7px; border: 0; padding: 2px 6px 2px 2px; margin-left: -2px;
            border-radius: 7px; background: transparent; color: inherit; font: inherit; cursor: pointer;
            transition: background 140ms ease, color 140ms ease;
          }
          .hm-home-open:hover { background: color-mix(in srgb, ${accent} 10%, transparent); color: ${accent}; }
          .hm-home-ico { color: ${accent}; display: inline-flex; align-items: center; flex-shrink: 0; }
          .hm-home-title { font-size: 13.5px; font-weight: 500; letter-spacing: -0.01em; white-space: nowrap; }
          .hm-home-stats { font-size: 12px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .hm-home-upd {
            border: 1px solid color-mix(in srgb, ${accent} 32%, transparent);
            background: color-mix(in srgb, ${accent} 10%, transparent);
            color: ${accent}; border-radius: 99px; padding: 2px 8px; font: inherit; font-size: 11px; font-weight: 500;
            cursor: pointer; white-space: nowrap; flex-shrink: 0;
          }
          .hm-home-upd:hover { background: color-mix(in srgb, ${accent} 16%, transparent); }
          .hm-home-arrow {
            width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center; border-radius: 7px;
            border: 1px solid var(--border, light-dark(rgba(15,23,42,0.08), rgba(148,163,184,0.16)));
            background: transparent; color: var(--muted-foreground, light-dark(#64748b, #94a3b8));
            cursor: pointer; flex-shrink: 0;
            transition: background 140ms ease, color 140ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
          }
          .hm-home-arrow:hover { color: ${accent}; border-color: color-mix(in srgb, ${accent} 38%, transparent); background: color-mix(in srgb, ${accent} 8%, transparent); }
          .hm-home-arrow svg { transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1); transform: rotate(0deg); }
          .hm-home-card[data-collapsed="1"] .hm-home-arrow svg { transform: rotate(180deg); }
          @keyframes hm-home-swap { from { opacity: 0.35; } to { opacity: 1; } }
          .hm-home-body[data-hm-swapping="1"] > * { animation: hm-home-swap 180ms cubic-bezier(0.22, 1, 0.36, 1); }
          @media (prefers-reduced-motion: reduce) {
            .hm-home-arrow svg { transition: none; }
            .hm-home-body[data-hm-swapping="1"] > * { animation: none; }
          }
          .hm-home-body {
            margin-top: 7px; padding: 10px 12px; border-radius: 15px;
            background: var(--card, light-dark(#ffffff, #141721));
            border: 1px solid var(--border, light-dark(rgba(25,45,85,0.06), rgba(200,220,255,0.08)));
          }
          .hm-home-svg { width: 100%; height: auto; display: block; overflow: visible; }
          .hm-home-collapsed .hm-home-svg { width: min(280px, 100%); flex-shrink: 0; }
          .hm-cell { cursor: pointer; transition: opacity 100ms ease; }
          .hm-cell:hover { stroke: ${accent}; stroke-width: 1.4; }
          .hm-home-side { display: flex; flex-direction: column; justify-content: space-between; gap: 8px; min-width: 0; }
          .hm-home-kpis { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
          .hm-home-kpi {
            padding: 7px 10px; border-radius: 9px;
            background: color-mix(in srgb, var(--foreground, #0f172a) 3%, transparent);
            border: 1px solid var(--border, light-dark(rgba(15,23,42,0.06), rgba(148,163,184,0.12)));
          }
          .hm-home-kpi-l { font-size: 11px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); margin-bottom: 2px; }
          .hm-home-kpi-v { font-size: 14.5px; font-weight: 500; letter-spacing: -0.01em; }
          .hm-home-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; flex: 1; font-size: 11.5px; color: var(--muted-foreground, light-dark(#64748b, #94a3b8)); }
          .hm-home-detail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          .hm-legend { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
          .hm-legend-box { width: 9px; height: 9px; border-radius: 2px; display: inline-block; }
        }

        @layer popovers {
          ${getDayPopCss(accent, dark)}
        }
      </style>`;
  }

  return {
    getDayPopCss,
    buildFullHeatmapCss,
    buildHomeCardCss,
  };
}
