// Optical UI stylesheet builder.
// Host-page overrides stay unlayered with !important where host Tailwind/app styles compete;
// plugin-owned elements (.agy-opt-*, ::highlight, sticky headers) use @layer agy-optical-own + light-dark().

export function buildOpticalCss(LIGHT_PALETTES, DARK_PALETTES, paletteBlock) {
  const lightSelector = (name) =>
    `html[data-agy-opt-light="${name}"]:has(> body.theme-light), html[data-agy-opt-light="${name}"][style*="color-scheme: light"], html[data-agy-opt-light="${name}"]:has(> body.theme-light) > body`;
  const darkSelector = (name) =>
    `html[data-agy-opt-dark="${name}"]:has(> body.theme-dark), html[data-agy-opt-dark="${name}"][style*="color-scheme: dark"], html[data-agy-opt-dark="${name}"]:has(> body.theme-dark) > body`;

  return `
/* Agy Prism UI — Optical UI (clean-room macOS Smoked Glass + Gemini Prism) */
@layer agy-optical-own;

html[data-agy-opt-any="1"] body:not([data-has-browser-hole="true"]) {
  background-color: var(--body-background, var(--background)) !important;
  color: var(--foreground) !important;
  -webkit-font-smoothing: antialiased;
}
html[data-agy-opt-any="1"] body[data-has-browser-hole="true"] {
  --body-background: transparent !important;
  background-color: transparent !important;
  background-image: none !important;
}
html[data-agy-opt-any="1"] div:has(+ .agy-inset-shell),
html[data-agy-opt-any="1"] div:has(+ .agy-inset-shell) > div {
  background-color: var(--shell, var(--background)) !important;
}
html[data-agy-opt-any="1"] :is(.agy-shell, .agy-inset-shell) {
  --shell-canvas: var(--sidebar) !important;
}
html[data-agy-opt-any="1"]:not([data-agy-hm-open="1"]) [data-testid="conversation-row-sidebar"][data-selected="true"],
html[data-agy-opt-any="1"]:not([data-agy-hm-open="1"]) .agy-sidebar-row.bg-sidebar-secondary,
html[data-agy-opt-any="1"]:not([data-agy-hm-open="1"]) [data-testid="sidebar-navigation-items"] :is(a, button).bg-sidebar-secondary:not(#agy-heatmap-nav-btn),
html[data-agy-opt-any="1"] #agy-heatmap-nav-btn[data-active="true"] {
  background-color: var(--background) !important;
  --row-bg: var(--background) !important;
  color: var(--foreground) !important;
  box-shadow: inset 0 0 0 1px var(--border) !important;
}
html[data-agy-hm-open="1"] [data-testid="sidebar-navigation-items"] :is(a, button).bg-sidebar-secondary:not(#agy-heatmap-nav-btn) {
  background-color: transparent !important;
  color: var(--secondary-foreground) !important;
  box-shadow: none !important;
}
html[data-agy-hm-open="1"] [data-testid="sidebar-navigation-items"] :is(a, button).bg-sidebar-secondary:not(#agy-heatmap-nav-btn):hover {
  background-color: var(--sidebar-muted) !important;
  color: var(--foreground) !important;
}
html[data-agy-hm-open="1"] [data-testid="conversation-row-sidebar"][data-selected="true"],
html[data-agy-hm-open="1"] .agy-sidebar-row.bg-sidebar-secondary {
  background-color: transparent !important;
  --row-bg: transparent !important;
  box-shadow: none !important;
}
html[data-agy-hm-open="1"] [data-testid="conversation-row-sidebar"][data-selected="true"]:hover,
html[data-agy-hm-open="1"] .agy-sidebar-row.bg-sidebar-secondary:hover {
  background-color: var(--sidebar-muted) !important;
  --row-bg: var(--sidebar-muted) !important;
}
html[data-agy-opt-any="1"] [data-testid="new-conversation-button"],
html[data-agy-opt-any="1"] body[data-agy-theme] [data-testid="new-conversation-button"].agy-sidebar-raised {
  background-color: var(--card) !important;
  color: var(--foreground) !important;
  box-shadow: inset 0 1px 0 var(--agy-opt-spec), inset 0 0 0 1px var(--card-border), 0 1px 2px light-dark(rgba(15, 23, 42, 0.06), rgba(0, 0, 0, 0.34)) !important;
}
html[data-agy-opt-any="1"] [data-testid="new-conversation-button"]:hover,
html[data-agy-opt-any="1"] body[data-agy-theme] [data-testid="new-conversation-button"].agy-sidebar-raised:hover {
  background-color: color-mix(in srgb, var(--foreground) 2.5%, var(--card)) !important;
  box-shadow: inset 0 1px 0 var(--agy-opt-spec), inset 0 0 0 1px color-mix(in srgb, var(--foreground) 12%, var(--card-border)), 0 2px 5px -1px light-dark(rgba(15, 23, 42, 0.09), rgba(0, 0, 0, 0.44)) !important;
}
html[data-agy-hm-open="1"] [data-testid="new-conversation-button"]:is(.bg-card, .agy-sidebar-raised) {
  background-color: var(--background) !important;
  box-shadow: inset 0 1px 0 var(--agy-opt-spec), inset 0 0 0 1px var(--border) !important;
}
html[data-agy-hm-open="1"] [data-testid="new-conversation-button"]:is(.bg-card, .agy-sidebar-raised):hover {
  background-color: var(--card) !important;
  box-shadow: inset 0 1px 0 var(--agy-opt-spec), inset 0 0 0 1px var(--card-border), 0 1px 2px light-dark(rgba(15, 23, 42, 0.06), rgba(0, 0, 0, 0.34)) !important;
}

${lightSelector('crystal')} { ${paletteBlock(LIGHT_PALETTES.crystal)} --agy-opt-spec: rgba(255, 255, 255, 0.92); --agy-opt-elev: 0 1px 2px rgba(15, 23, 42, 0.045), 0 10px 26px -10px rgba(15, 35, 75, 0.10); --agy-opt-menu-elev: 0 4px 12px -2px rgba(15, 23, 42, 0.07), 0 18px 38px -10px rgba(15, 35, 75, 0.16); --agy-opt-bubble-bg: color-mix(in srgb, #EBF1F8 64%, #FFFFFF); --agy-opt-rim-hover: 0.26; --agy-opt-rim-focus: 0.36; --agy-opt-bloom-hover: 0.34; --agy-opt-bloom-focus: 0.46; --agy-opt-rim-halo: rgba(37, 99, 235, 0.14); }
${lightSelector('alabaster')} { ${paletteBlock(LIGHT_PALETTES.alabaster)} --agy-opt-spec: rgba(255, 255, 255, 0.88); --agy-opt-elev: 0 1px 2px rgba(42, 32, 20, 0.05), 0 10px 26px -10px rgba(68, 52, 32, 0.11); --agy-opt-menu-elev: 0 4px 12px -2px rgba(42, 32, 20, 0.08), 0 18px 38px -10px rgba(68, 52, 32, 0.16); --agy-opt-bubble-bg: color-mix(in srgb, #ECE6DC 64%, #FDFBF7); --agy-opt-rim-hover: 0.24; --agy-opt-rim-focus: 0.34; --agy-opt-bloom-hover: 0.32; --agy-opt-bloom-focus: 0.44; --agy-opt-rim-halo: rgba(180, 83, 9, 0.12); }
${darkSelector('obsidian')} { ${paletteBlock(DARK_PALETTES.obsidian)} --agy-opt-spec: rgba(255, 255, 255, 0.085); --agy-opt-elev: 0 1px 2px rgba(0, 0, 0, 0.42), 0 14px 32px -12px rgba(0, 0, 0, 0.56); --agy-opt-menu-elev: 0 4px 14px -2px rgba(0, 0, 0, 0.48), 0 22px 44px -10px rgba(0, 0, 0, 0.68); --agy-opt-bubble-bg: color-mix(in srgb, #141721 82%, #1E2436); --agy-opt-rim-hover: 0.32; --agy-opt-rim-focus: 0.42; --agy-opt-bloom-hover: 0.40; --agy-opt-bloom-focus: 0.54; --agy-opt-rim-halo: rgba(91, 164, 255, 0.18); }
${darkSelector('warm')} { ${paletteBlock(DARK_PALETTES.warm)} --agy-opt-spec: rgba(255, 245, 230, 0.075); --agy-opt-elev: 0 1px 2px rgba(0, 0, 0, 0.42), 0 14px 32px -12px rgba(0, 0, 0, 0.56); --agy-opt-menu-elev: 0 4px 14px -2px rgba(0, 0, 0, 0.48), 0 22px 44px -10px rgba(0, 0, 0, 0.68); --agy-opt-bubble-bg: color-mix(in srgb, #1D1B18 82%, #292520); --agy-opt-rim-hover: 0.30; --agy-opt-rim-focus: 0.40; --agy-opt-bloom-hover: 0.38; --agy-opt-bloom-focus: 0.50; --agy-opt-rim-halo: rgba(224, 145, 69, 0.16); }

/* 1. Gemini Prism-Spectrum Halo Marquee (GPU-composited transform rotation + whisper 1px hairline + tight restrained halo aura; Queued takes priority over Composer) */
@keyframes agy-opt-prism-rotate {
  from { transform: translate3d(-50%, -50%, 0) scale(6.5) rotate(0deg); }
  to { transform: translate3d(-50%, -50%, 0) scale(6.5) rotate(360deg); }
}
html[data-agy-opt-prism="1"] .surface-composer {
  transition: box-shadow 420ms cubic-bezier(0.22, 1, 0.36, 1) !important;
}
html[data-agy-opt-prism="1"] .surface-composer::before {
  content: '';
  position: absolute;
  inset: 0;
  padding: 1px;
  border-radius: inherit;
  pointer-events: none;
  z-index: 0;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  opacity: 0;
  transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
  background: radial-gradient(280px circle at var(--agy-px, 50%) var(--agy-py, 50%), rgba(56, 189, 248, 0.45), rgba(66, 133, 244, 0.34) 40%, rgba(155, 114, 203, 0.24) 70%, transparent 88%);
}
html[data-agy-opt-prism="1"] .surface-composer::after {
  content: '';
  position: absolute;
  inset: -3.5px;
  border-radius: inherit;
  pointer-events: none;
  z-index: 0;
  filter: blur(9px);
  opacity: 0;
  transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
  background: radial-gradient(260px circle at var(--agy-px, 50%) var(--agy-py, 50%), rgba(56, 189, 248, 0.42), rgba(66, 133, 244, 0.32) 40%, rgba(155, 114, 203, 0.22) 70%, transparent 90%);
}

@layer agy-optical-own {
  html[data-agy-opt-prism="1"] .agy-opt-prism-rim {
    position: absolute;
    inset: 0;
    padding: 1px;
    border-radius: inherit;
    pointer-events: none;
    overflow: hidden;
    z-index: 0;
    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    -webkit-mask-composite: xor;
    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
    mask-composite: exclude;
    opacity: 0;
    transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  html[data-agy-opt-prism="1"] .agy-opt-prism-queue-rim {
    z-index: 1;
    transition: opacity 380ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  html[data-agy-opt-prism="1"] .agy-opt-prism-bloom {
    position: absolute;
    inset: -3.5px;
    border-radius: inherit;
    pointer-events: none;
    overflow: hidden;
    z-index: 0;
    filter: blur(9px);
    opacity: 0;
    transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  html[data-agy-opt-prism="1"] .agy-opt-prism-queue-bloom {
    top: calc(var(--agy-q-top, 0px) - 3.5px);
    left: calc(var(--agy-q-left, 0px) - 3.5px);
    right: auto;
    bottom: auto;
    width: calc(var(--agy-q-width, 100%) + 7px);
    height: calc(var(--agy-q-height, 100%) + 7px);
    border-radius: 20px;
    z-index: -1;
  }
  html[data-agy-opt-prism="1"] .agy-opt-prism-rotor {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 240px;
    height: 240px;
    pointer-events: none;
    transform: translate3d(-50%, -50%, 0) scale(6.5) rotate(0deg);
  }
  html[data-agy-opt-prism="1"] .agy-opt-prism-rotor-rim {
    background: conic-gradient(from 0deg, transparent 0deg, transparent 150deg, rgba(56, 189, 248, 0.36) 210deg, rgba(66, 133, 244, 0.56) 268deg, rgba(155, 114, 203, 0.46) 318deg, rgba(255, 255, 255, 0.45) 348deg, transparent 360deg);
  }
  html[data-agy-opt-prism="1"] .agy-opt-prism-rotor-bloom {
    background: conic-gradient(from 0deg, transparent 0deg, transparent 175deg, rgba(56, 189, 248, 0.36) 225deg, rgba(66, 133, 244, 0.56) 275deg, rgba(155, 114, 203, 0.46) 322deg, rgba(56, 189, 248, 0.16) 348deg, transparent 360deg);
  }
  html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"] > .agy-opt-prism-rim,
  html[data-agy-opt-prism="1"][data-agy-opt-running="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer > .agy-opt-prism-rim {
    opacity: var(--agy-opt-rim-focus, 0.36);
    transition: opacity 480ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"] > .agy-opt-prism-bloom,
  html[data-agy-opt-prism="1"][data-agy-opt-running="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer > .agy-opt-prism-bloom {
    opacity: var(--agy-opt-bloom-focus, 0.46);
    transition: opacity 480ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"] > :is(.agy-opt-prism-rim, .agy-opt-prism-bloom) > .agy-opt-prism-rotor,
  html[data-agy-opt-prism="1"][data-agy-opt-running="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer > :is(.agy-opt-prism-rim, .agy-opt-prism-bloom) > .agy-opt-prism-rotor {
    will-change: transform;
    animation: agy-opt-prism-rotate 4.2s linear infinite;
  }
  html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"] > .agy-opt-prism-rim,
  html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"]) > .agy-opt-prism-rim {
    top: calc(var(--agy-card-top, 1px) - 1px);
  }
  html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"] > .agy-opt-prism-bloom,
  html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"]) > .agy-opt-prism-bloom {
    top: calc(var(--agy-card-top, 1px) - 4.5px);
  }
  html[data-agy-opt-prism="1"][data-agy-opt-running="1"] [data-testid="queued-messages-card"] > .agy-opt-prism-queue-rim {
    opacity: var(--agy-opt-rim-focus, 0.36);
    transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  html[data-agy-opt-prism="1"][data-agy-opt-running="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"]) > .agy-opt-prism-queue-bloom {
    opacity: var(--agy-opt-bloom-focus, 0.46);
    transition: opacity 480ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  html[data-agy-opt-prism="1"][data-agy-opt-running="1"] [data-testid="queued-messages-card"] > .agy-opt-prism-queue-rim > .agy-opt-prism-rotor,
  html[data-agy-opt-prism="1"][data-agy-opt-running="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"]) > .agy-opt-prism-queue-bloom > .agy-opt-prism-rotor {
    will-change: transform;
    animation: agy-opt-prism-rotate 4.2s linear infinite;
  }

  /* Plugin-owned Streaming Ink Fade & Fold Button */
  html[data-agy-opt-motion="1"]::highlight(agy-ink-1) {
    color: color-mix(in srgb, var(--foreground, currentColor) 34%, transparent);
  }
  html[data-agy-opt-motion="1"]::highlight(agy-ink-2) {
    color: color-mix(in srgb, var(--foreground, currentColor) 64%, transparent);
  }
  html[data-agy-opt-motion="1"]::highlight(agy-ink-3) {
    color: color-mix(in srgb, var(--foreground, currentColor) 86%, transparent);
  }
  .agy-opt-fold-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: 1px solid var(--border, light-dark(rgba(25, 45, 85, 0.14), rgba(200, 220, 255, 0.14)));
    background: color-mix(in srgb, var(--card, light-dark(#ffffff, #141721)) 75%, transparent);
    color: var(--muted-foreground, light-dark(#64748b, #94a3b8));
    border-radius: 6px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 500;
    line-height: 1.4;
    cursor: pointer;
    margin-left: 6px;
    flex-shrink: 0;
    transition: color 120ms ease, border-color 120ms ease;
  }
  .agy-opt-fold-btn:hover {
    color: var(--primary, light-dark(#2563eb, #5ba4ff));
    border-color: color-mix(in srgb, var(--primary, light-dark(#2563eb, #5ba4ff)) 45%, transparent);
  }
  .agy-opt-fold-bar {
    display: flex;
    justify-content: flex-end;
    margin-top: 4px;
  }
}

/* Host element layout overrides remain unlayered so unlayered host rules cannot defeat them */
html[data-agy-opt-any="1"] :is([data-testid="agent-response"], [data-testid="planner-response-text"]) :has(> table) {
  max-width: 100%;
  overflow-x: auto;
}
html[data-agy-opt-code="1"] [data-agy-opt-sticky-head="1"] {
  position: sticky;
  top: 0;
  z-index: 6;
  background: color-mix(in srgb, var(--card, light-dark(#ffffff, #141721)) 88%, transparent);
  backdrop-filter: blur(8px);
}

html[data-agy-opt-prism="1"] .surface-composer[data-agy-opt-near="1"]::before {
  opacity: calc(var(--agy-near-alpha, 0) * var(--agy-opt-rim-hover, 0.26));
  transition: opacity 160ms ease-out;
}
html[data-agy-opt-prism="1"] .surface-composer[data-agy-opt-near="1"]::after {
  opacity: calc(var(--agy-near-alpha, 0) * var(--agy-opt-bloom-hover, 0.34));
  transition: opacity 160ms ease-out;
}
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"],
html[data-agy-opt-prism="1"][data-agy-opt-running="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer {
  box-shadow: 0 10px 28px -12px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.14)) !important;
}
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"]::before,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"]::after,
html[data-agy-opt-prism="1"][data-agy-opt-running="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer::before,
html[data-agy-opt-prism="1"][data-agy-opt-running="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer::after {
  opacity: 0;
}
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"]::before,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"])::before {
  top: calc(var(--agy-card-top, 1px) - 1px);
}
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"]::after,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"])::after {
  top: calc(var(--agy-card-top, 1px) - 4.5px);
}

/* 2. macOS Smoked Glass Specular Surfaces + Queued Messages Card (Priority Marquee Owner) */
html[data-agy-opt-glass="1"] .surface-composer-card {
  box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.10)), var(--agy-opt-elev, 0 8px 24px -8px rgba(0, 0, 0, 0.14)) !important;
}
html[data-agy-opt-glass="1"] [data-testid="queued-messages-card"] {
  position: relative !important;
  z-index: 1 !important;
  backdrop-filter: blur(18px) saturate(1.2);
  box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.85)), var(--agy-opt-elev, 0 10px 26px -10px rgba(15, 35, 75, 0.12)) !important;
  transition: box-shadow 380ms cubic-bezier(0.22, 1, 0.36, 1) !important;
}
html[data-agy-opt-prism="1"] [data-testid="queued-messages-card"] {
  position: relative !important;
  z-index: 1 !important;
}
html[data-agy-opt-prism="1"] [data-testid="queued-messages-card"]::before {
  content: '';
  position: absolute;
  inset: 0;
  padding: 1px;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  opacity: 0;
  transition: opacity 380ms cubic-bezier(0.22, 1, 0.36, 1);
  background: radial-gradient(280px circle at var(--agy-px, 50%) var(--agy-py, 50%), rgba(56, 189, 248, 0.45), rgba(66, 133, 244, 0.34) 40%, rgba(155, 114, 203, 0.24) 70%, transparent 88%);
}
html[data-agy-opt-prism="1"] [data-testid="queued-messages-card"][data-agy-opt-near="1"]::before {
  opacity: calc(var(--agy-near-alpha, 0) * var(--agy-opt-rim-hover, 0.26));
  transition: opacity 160ms ease-out;
}
html[data-agy-opt-prism="1"][data-agy-opt-running="1"] [data-testid="queued-messages-card"]::before {
  opacity: 0;
}
html[data-agy-opt-prism="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"]) {
  position: relative;
  isolation: isolate;
}
html[data-agy-opt-prism="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"])::after {
  content: '';
  position: absolute;
  top: calc(var(--agy-q-top, 0px) - 3.5px);
  left: calc(var(--agy-q-left, 0px) - 3.5px);
  width: calc(var(--agy-q-width, 100%) + 7px);
  height: calc(var(--agy-q-height, 100%) + 7px);
  border-radius: 20px;
  pointer-events: none;
  z-index: -1;
  filter: blur(9px);
  opacity: 0;
  transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
  background: radial-gradient(260px circle at calc(var(--agy-px, 50%) + 3.5px) calc(var(--agy-py, 50%) + 3.5px), rgba(56, 189, 248, 0.42), rgba(66, 133, 244, 0.32) 40%, rgba(155, 114, 203, 0.22) 70%, transparent 90%);
}
html[data-agy-opt-prism="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"][data-agy-opt-near="1"])::after {
  opacity: calc(var(--agy-near-alpha, 0) * var(--agy-opt-bloom-hover, 0.34));
  transition: opacity 160ms ease-out;
}
html[data-agy-opt-prism="1"][data-agy-opt-running="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"])::after {
  opacity: 0;
}
html[data-agy-opt-prism="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"]):not([data-agy-opt-q-ready="1"])::after,
html[data-agy-opt-prism="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"]):not([data-agy-opt-q-ready="1"]) > .agy-opt-prism-queue-bloom {
  opacity: 0 !important;
}
html[data-agy-opt-glass="1"] .agy-user-bubble-frame {
  box-shadow: var(--agy-opt-elev, 0 4px 14px -4px rgba(0, 0, 0, 0.10)) !important;
}
html[data-agy-opt-glass="1"] .agy-user-bubble {
  background: var(--agy-opt-bubble-bg, var(--card)) !important;
  box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.10)) !important;
}
html[data-agy-opt-glass="1"] pre {
  box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.06)) !important;
  border-radius: 10px;
}
html[data-agy-opt-glass="1"] :is(.surface-glass, [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]) {
  box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.85)), var(--agy-opt-menu-elev, 0 16px 36px -10px rgba(0, 0, 0, 0.22)) !important;
  backdrop-filter: blur(18px) saturate(1.2);
}
html[data-agy-opt-prism="1"] :is(.surface-glass, [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]) {
  box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.85)), 0 0 22px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.20)), var(--agy-opt-menu-elev, 0 16px 36px -10px rgba(0, 0, 0, 0.22)) !important;
  transition: box-shadow 280ms cubic-bezier(0.22, 1, 0.36, 1) !important;
}
html[data-agy-opt-prism="1"] :is(.surface-glass, [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]):hover {
  box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, 0.85)), 0 0 28px -4px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.28)), var(--agy-opt-menu-elev, 0 16px 36px -10px rgba(0, 0, 0, 0.22)) !important;
}
html[data-agy-opt-prism="1"] :is(.surface-glass, [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"])::before {
  content: '';
  position: absolute;
  inset: 0;
  padding: 1px;
  border-radius: inherit;
  pointer-events: none;
  z-index: 1;
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
  opacity: 0.24;
  transition: opacity 280ms cubic-bezier(0.22, 1, 0.36, 1);
  background: radial-gradient(260px circle at var(--agy-mx, 50%) var(--agy-my, 10%), rgba(56, 189, 248, 0.45), rgba(66, 133, 244, 0.34) 38%, rgba(155, 114, 203, 0.22) 70%, transparent 90%);
}
html[data-agy-opt-prism="1"] :is(.surface-glass, [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]):hover::before {
  opacity: 0.38;
}

/* 3. Host Button Micro-motion & Folded Pre Override */
html[data-agy-opt-motion="1"] .agy-button:not([role="switch"]) {
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 160ms cubic-bezier(0.22, 1.08, 0.36, 1) !important;
}
html[data-agy-opt-motion="1"] .agy-button:not([role="switch"]):active:not(:disabled) {
  transform: scale(0.985);
}
html[data-agy-opt-code="1"] pre[data-agy-opt-folded="1"] {
  max-height: 240px !important;
  overflow: hidden !important;
  -webkit-mask-image: linear-gradient(to bottom, #000 72%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 72%, transparent 100%);
}

@media (prefers-reduced-motion: reduce) {
  html[data-agy-opt-prism="1"] .agy-opt-prism-rotor {
    animation: none !important;
    will-change: auto !important;
  }
  html[data-agy-opt-motion="1"] .agy-button:not([role="switch"]) {
    transition: none !important;
  }
}
html[data-agy-opt-hidden="1"] .agy-opt-prism-rotor {
  animation-play-state: paused !important;
  will-change: auto !important;
}
`;
}
