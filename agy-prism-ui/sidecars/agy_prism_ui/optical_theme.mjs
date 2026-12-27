import { createHash } from 'node:crypto';

export function createOpticalThemeEngine(version = typeof OPTICAL_THEME_VERSION === 'string' ? OPTICAL_THEME_VERSION : '') {
  const DEFAULT_OPTICAL = Object.freeze({
    opticalLightTheme: 'crystal',
    opticalDarkTheme: 'obsidian',
    opticalPrismRim: true,
    opticalGlass: true,
    opticalMotion: true,
    opticalCodeTools: true,
  });

  const LIGHT_PALETTES = {
    crystal: {
      sidebar: '#EBF1F8',
      sidebarMuted: 'rgba(30, 64, 130, 0.068)',
      background: '#F5F8FC',
      content: '#F5F8FC',
      card: '#FFFFFF',
      glass: 'rgba(255, 255, 255, 0.94)',
      cardBorder: 'rgba(25, 45, 85, 0.085)',
      border: 'rgba(25, 45, 85, 0.07)',
      glassBorder: 'rgba(25, 45, 85, 0.09)',
      foreground: '#0D1321',
      secondary: '#334155',
      muted: '#64748B',
      primary: '#2563EB',
    },
    alabaster: {
      sidebar: '#ECE6DC',
      sidebarMuted: 'rgba(68, 52, 32, 0.068)',
      background: '#F7F4EE',
      content: '#F7F4EE',
      card: '#FDFBF7',
      glass: 'rgba(253, 251, 247, 0.95)',
      cardBorder: 'rgba(54, 42, 26, 0.09)',
      border: 'rgba(54, 42, 26, 0.075)',
      glassBorder: 'rgba(54, 42, 26, 0.095)',
      foreground: '#1C1917',
      secondary: '#44403C',
      muted: '#78716C',
      primary: '#B45309',
    },
  };

  const DARK_PALETTES = {
    obsidian: {
      sidebar: '#090A0E',
      sidebarMuted: 'rgba(148, 179, 255, 0.075)',
      background: '#0E1016',
      content: '#0E1016',
      card: '#141721',
      glass: 'rgba(20, 23, 33, 0.94)',
      cardBorder: 'rgba(200, 220, 255, 0.09)',
      border: 'rgba(200, 220, 255, 0.075)',
      glassBorder: 'rgba(200, 220, 255, 0.10)',
      foreground: '#F1F5F9',
      secondary: '#CBD5E1',
      muted: '#8B97AD',
      primary: '#5BA4FF',
    },
    warm: {
      sidebar: '#11100F',
      sidebarMuted: 'rgba(235, 200, 160, 0.07)',
      background: '#161513',
      content: '#161513',
      card: '#1D1B18',
      glass: 'rgba(29, 27, 24, 0.94)',
      cardBorder: 'rgba(235, 215, 190, 0.09)',
      border: 'rgba(235, 215, 190, 0.075)',
      glassBorder: 'rgba(235, 215, 190, 0.10)',
      foreground: '#F5F1EB',
      secondary: '#D6CFC5',
      muted: '#9A9185',
      primary: '#E09145',
    },
  };

  function paletteBlock(p) {
    return [
      `--sidebar: ${p.sidebar} !important;`,
      `--shell: ${p.sidebar} !important;`,
      `--sidebar-muted: ${p.sidebarMuted} !important;`,
      `--background: ${p.background} !important;`,
      `--content: ${p.content} !important;`,
      `--card: ${p.card} !important;`,
      `--glass: ${p.glass} !important;`,
      `--card-border: ${p.cardBorder} !important;`,
      `--border: ${p.border} !important;`,
      `--glass-border: ${p.glassBorder} !important;`,
      `--foreground: ${p.foreground} !important;`,
      `--secondary-foreground: ${p.secondary} !important;`,
      `--muted-foreground: ${p.muted} !important;`,
      `--primary: ${p.primary} !important;`,
      `--body-background: ${p.background};`,
      `--onyx-frame: ${p.background} !important;`,
      `--onyx-well: ${p.sidebarMuted} !important;`,
      `--onyx-raised: ${p.card} !important;`,
      `--onyx-selected: ${p.background} !important;`,
      `--onyx-key: ${p.card} !important;`,
    ].join(' ');
  }

  function buildCss() {
    const lightSelector = (name) =>
      `html[data-agy-opt-light="${name}"]:has(> body.theme-light), html[data-agy-opt-light="${name}"][style*="color-scheme: light"], html[data-agy-opt-light="${name}"]:has(> body.theme-light) > body`;
    const darkSelector = (name) =>
      `html[data-agy-opt-dark="${name}"]:has(> body.theme-dark), html[data-agy-opt-dark="${name}"][style*="color-scheme: dark"], html[data-agy-opt-dark="${name}"]:has(> body.theme-dark) > body`;

    return `
/* Agy Prism UI — Optical UI (clean-room macOS Smoked Glass + Gemini Prism) */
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
  box-shadow: inset 0 1px 0 var(--agy-opt-spec), inset 0 0 0 1px var(--card-border), 0 1px 2px rgba(15, 23, 42, 0.06) !important;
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
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"]::before,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"])::before,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"] > .agy-opt-prism-rim,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"]) > .agy-opt-prism-rim {
  top: calc(var(--agy-card-top, 1px) - 1px);
}
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"]::after,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"])::after,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing="1"] > .agy-opt-prism-bloom,
html[data-agy-opt-prism="1"]:not([data-agy-opt-has-queue="1"]) .surface-composer[data-agy-opt-typing-box="1"]:not([data-agy-opt-near="1"]) > .agy-opt-prism-bloom {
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
html[data-agy-opt-prism="1"][data-agy-opt-running="1"] [data-testid="queued-messages-card"] > .agy-opt-prism-queue-rim {
  opacity: var(--agy-opt-rim-focus, 0.36);
  transition: opacity 420ms cubic-bezier(0.22, 1, 0.36, 1);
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
html[data-agy-opt-prism="1"][data-agy-opt-running="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"]) > .agy-opt-prism-queue-bloom {
  opacity: var(--agy-opt-bloom-focus, 0.46);
  transition: opacity 480ms cubic-bezier(0.22, 1, 0.36, 1);
}
html[data-agy-opt-prism="1"][data-agy-opt-running="1"] [data-testid="queued-messages-card"] > .agy-opt-prism-queue-rim > .agy-opt-prism-rotor,
html[data-agy-opt-prism="1"][data-agy-opt-running="1"] .hidden-if-empty:has(> [data-testid="queued-messages-card"]) > .agy-opt-prism-queue-bloom > .agy-opt-prism-rotor {
  will-change: transform;
  animation: agy-opt-prism-rotate 4.2s linear infinite;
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

/* 3. Zero-DOM CSS.highlights Streaming Ink Fade + Damped Spring Micro-motion */
html[data-agy-opt-motion="1"]::highlight(agy-ink-1) {
  color: color-mix(in srgb, var(--foreground, currentColor) 34%, transparent);
}
html[data-agy-opt-motion="1"]::highlight(agy-ink-2) {
  color: color-mix(in srgb, var(--foreground, currentColor) 64%, transparent);
}
html[data-agy-opt-motion="1"]::highlight(agy-ink-3) {
  color: color-mix(in srgb, var(--foreground, currentColor) 86%, transparent);
}
html[data-agy-opt-motion="1"] .agy-button:not([role="switch"]) {
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 160ms cubic-bezier(0.22, 1.08, 0.36, 1) !important;
}
html[data-agy-opt-motion="1"] .agy-button:not([role="switch"]):active:not(:disabled) {
  transform: scale(0.985);
}
html[data-agy-opt-any="1"] :is([data-testid="agent-response"], [data-testid="planner-response-text"]) :has(> table) {
  max-width: 100%;
  overflow-x: auto;
}

/* 4. Sticky Code Header & Manual Long-Code Fold */
html[data-agy-opt-code="1"] [data-agy-opt-sticky-head="1"] {
  position: sticky;
  top: 0;
  z-index: 6;
  background: color-mix(in srgb, var(--card, #141721) 88%, transparent);
  backdrop-filter: blur(8px);
}
html[data-agy-opt-code="1"] pre[data-agy-opt-folded="1"] {
  max-height: 240px !important;
  overflow: hidden !important;
  -webkit-mask-image: linear-gradient(to bottom, #000 72%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 72%, transparent 100%);
}
.agy-opt-fold-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--border, rgba(128, 128, 140, 0.22));
  background: color-mix(in srgb, var(--card, #ffffff) 75%, transparent);
  color: var(--muted-foreground, #71717a);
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
  color: var(--primary, #2563eb);
  border-color: color-mix(in srgb, var(--primary, #2563eb) 45%, transparent);
}
.agy-opt-fold-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 4px;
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

  let currentPrefs = { ...DEFAULT_OPTICAL };
  let active = false;
  let pointerBound = false;
  let lastPointer = null;
  let pendingPointer = null;
  let pointerRaf = 0;
  let onDocPointerMove = null;
  let onDocPointerLeave = null;
  let onDocInput = null;
  let typingTimer = 0;
  let typingBoxTimer = 0;
  let seenTextLengths = new WeakMap();
  let lastFullInkRoot = null;
  let inkWaves = []; // { range, stage: 1..3 }
  let inkTimer = 0;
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
  let codePreState = new WeakMap();
  let codeHeadToPre = new WeakMap();
  let codeHeadResizeObserver = null;
  let observedCodeHeads = new Set();
  let mountedPrismLayers = new WeakMap();
  let onVisibilityChange = null;
  let cachedCss = '';
  let hasInkPainted = false;
  let lastQueueParent = null;
  let queueResizeObserver = null;
  let observedQueueParent = null;
  let observedQueueCard = null;
  let observedQueueSiblingCount = -1;

  const NON_HEADER_TAGS = new Set([
    'P', 'UL', 'OL', 'PRE', 'BLOCKQUOTE', 'TABLE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'SCRIPT', 'STYLE',
  ]);
  const MAX_INK_WAVES = 48;
  const MAX_OBSERVED_CODE_HEADS = 64;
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

  function countLinesFast(str) {
    if (!str) return 1;
    let lines = 1;
    for (let i = 0; i < str.length; i++) {
      if (str.charCodeAt(i) === 10) lines++;
    }
    return lines;
  }

  function countNativeChildren(el) {
    if (!el) return -1;
    const children = el.children;
    if (!children || typeof children.length !== 'number') {
      return el.childElementCount ?? -1;
    }
    let count = 0;
    for (let i = 0; i < children.length; i++) {
      if (!children[i]?.hasAttribute?.('data-agy-opt-prism-layer')) count++;
    }
    return count;
  }

  function ensurePrismLayer(host, layerKey, wrapperClass, rotorClass) {
    if (typeof document === 'undefined' || !host || typeof host.appendChild !== 'function' || typeof document.createElement !== 'function') {
      return null;
    }
    let map = mountedPrismLayers.get(host);
    if (!map) {
      map = Object.create(null);
      mountedPrismLayers.set(host, map);
    }
    let el = map[layerKey];
    if (el && el.parentElement === host) return el;
    el = host.querySelector?.(`[data-agy-opt-prism-layer="${layerKey}"]`) || null;
    if (el && el.parentElement === host) {
      map[layerKey] = el;
      return el;
    }
    const wrapper = document.createElement('span');
    const rotor = document.createElement('span');
    if (!wrapper || !rotor || wrapper === rotor || typeof wrapper.appendChild !== 'function') {
      return null;
    }
    wrapper.className = wrapperClass;
    wrapper.setAttribute?.('data-agy-opt-prism-layer', layerKey);
    wrapper.setAttribute?.('aria-hidden', 'true');
    wrapper.setAttribute?.('role', 'presentation');
    rotor.className = `agy-opt-prism-rotor ${rotorClass}`;
    rotor.setAttribute?.('aria-hidden', 'true');
    wrapper.appendChild(rotor);
    host.appendChild(wrapper);
    map[layerKey] = wrapper;
    return wrapper;
  }

  function removePrismLayerFromHost(host, layerKey) {
    if (!host) return;
    const map = mountedPrismLayers.get(host);
    const cached = map?.[layerKey];
    if (cached) {
      cached.remove?.();
      delete map[layerKey];
    }
    const found = host.querySelector?.(`[data-agy-opt-prism-layer="${layerKey}"]`);
    if (found && found.parentElement === host) found.remove?.();
  }

  function removeAllPrismLayers(filterAttr = '') {
    if (typeof document === 'undefined') return;
    const sel = filterAttr ? `[data-agy-opt-prism-layer="${filterAttr}"]` : '[data-agy-opt-prism-layer]';
    for (const el of document.querySelectorAll(sel)) {
      el.remove?.();
    }
    if (!filterAttr) mountedPrismLayers = new WeakMap();
  }

  function syncPrismLayers(enabled, queueCard = null) {
    if (typeof document === 'undefined') return;
    if (!enabled) {
      removeAllPrismLayers();
      return;
    }
    for (const composer of document.querySelectorAll('.surface-composer')) {
      ensurePrismLayer(composer, 'composer-rim', 'agy-opt-prism-rim', 'agy-opt-prism-rotor-rim');
      ensurePrismLayer(composer, 'composer-bloom', 'agy-opt-prism-bloom', 'agy-opt-prism-rotor-bloom');
    }
    if (queueCard && queueCard.parentElement) {
      ensurePrismLayer(queueCard, 'queue-rim', 'agy-opt-prism-rim agy-opt-prism-queue-rim', 'agy-opt-prism-rotor-rim');
      ensurePrismLayer(queueCard.parentElement, 'queue-bloom', 'agy-opt-prism-bloom agy-opt-prism-queue-bloom', 'agy-opt-prism-rotor-bloom');
    } else {
      removeAllPrismLayers('queue-rim');
      removeAllPrismLayers('queue-bloom');
    }
  }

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

  function seedStreamingInkBaseline() {
    if (typeof document === 'undefined' || !currentPrefs.opticalMotion || typeof document.createTreeWalker !== 'function') {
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

  function syncVisibilityState() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const isHidden = Boolean(document.hidden);
    setDataIfChanged(document.documentElement, 'agyOptHidden', isHidden ? '1' : '0');
    if (isHidden) {
      if (moFlushRaf || moFlushTimer || moPendingNodes.size > 0 || moSawChildList || moSawPreChange) {
        moDirtyWhileHidden = true;
      }
      clearInkHighlights();
      cancelPendingMutationFlush();
    } else if (moDirtyWhileHidden && active) {
      moDirtyWhileHidden = false;
      codePreState = new WeakMap();
      seedStreamingInkBaseline();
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

  function disconnectQueueResizeObserver() {
    if (queueResizeObserver) {
      queueResizeObserver.disconnect?.();
      queueResizeObserver = null;
    }
    observedQueueParent = null;
    observedQueueCard = null;
    observedQueueSiblingCount = -1;
  }

  function clearQueueGeometry(parentEl = lastQueueParent, { keepPointer = false, keepOwner = false } = {}) {
    if (parentEl) {
      removePrismLayerFromHost(parentEl, 'queue-bloom');
      for (const prop of ['--agy-q-top', '--agy-q-left', '--agy-q-width', '--agy-q-height']) {
        parentEl.style?.removeProperty?.(prop);
      }
      if (!keepPointer) {
        for (const prop of ['--agy-px', '--agy-py', '--agy-near-alpha']) {
          parentEl.style?.removeProperty?.(prop);
        }
      }
      if (parentEl.getAttribute?.('data-agy-opt-q-ready') !== null) {
        parentEl.removeAttribute?.('data-agy-opt-q-ready');
      }
    }
    if (!keepOwner && (!parentEl || parentEl === lastQueueParent)) {
      lastQueueParent = null;
    }
  }

  function applyQueueParentGeometry(parentEl, qRect, pRect) {
    if (!parentEl) return { valid: false, changed: false };
    if (!qRect || !pRect || !Number.isFinite(qRect.width) || !Number.isFinite(qRect.height) || qRect.width <= 0 || qRect.height <= 0) {
      const wasReady = parentEl.getAttribute?.('data-agy-opt-q-ready') === '1';
      clearQueueGeometry(parentEl, { keepOwner: true });
      return { valid: false, changed: wasReady };
    }
    const fmtPx = (v) => Number(v.toFixed(1)) + 'px';
    const nextTop = fmtPx(qRect.top - pRect.top - (Number(parentEl.clientTop) || 0));
    const nextLeft = fmtPx(qRect.left - pRect.left - (Number(parentEl.clientLeft) || 0));
    const nextWidth = fmtPx(qRect.width);
    const nextHeight = fmtPx(qRect.height);
    const changed =
      parentEl.style?.getPropertyValue?.('--agy-q-top') !== nextTop ||
      parentEl.style?.getPropertyValue?.('--agy-q-left') !== nextLeft ||
      parentEl.style?.getPropertyValue?.('--agy-q-width') !== nextWidth ||
      parentEl.style?.getPropertyValue?.('--agy-q-height') !== nextHeight ||
      parentEl.getAttribute?.('data-agy-opt-q-ready') !== '1';
    setStyleIfChanged(parentEl, '--agy-q-top', nextTop);
    setStyleIfChanged(parentEl, '--agy-q-left', nextLeft);
    setStyleIfChanged(parentEl, '--agy-q-width', nextWidth);
    setStyleIfChanged(parentEl, '--agy-q-height', nextHeight);
    if (parentEl.getAttribute?.('data-agy-opt-q-ready') !== '1') {
      parentEl.setAttribute?.('data-agy-opt-q-ready', '1');
    }
    return { valid: true, changed };
  }

  function syncQueueGeometry(queueSel, { skipPointerRefresh = false } = {}) {
    if (typeof document === 'undefined') return false;
    const qCard = document.querySelector(queueSel);
    if (!currentPrefs.opticalPrismRim || !qCard) {
      clearQueueGeometry();
      removeAllPrismLayers('queue-rim');
      removeAllPrismLayers('queue-bloom');
      disconnectQueueResizeObserver();
      return Boolean(qCard);
    }
    const parent = qCard.parentElement;
    if (lastQueueParent && lastQueueParent !== parent) {
      clearQueueGeometry(lastQueueParent);
    }
    if (!parent) {
      disconnectQueueResizeObserver();
      return true;
    }
    if (typeof globalThis.ResizeObserver === 'function' && (observedQueueParent !== parent || observedQueueCard !== qCard)) {
      disconnectQueueResizeObserver();
      queueResizeObserver = new globalThis.ResizeObserver(() => {
        const visibleNow = syncQueueGeometry(queueSel);
        setDataIfChanged(document.documentElement, 'agyOptHasQueue', visibleNow ? '1' : '0');
      });
      queueResizeObserver.observe?.(parent);
      queueResizeObserver.observe?.(qCard);
      observedQueueParent = parent;
      observedQueueCard = qCard;
    }
    observedQueueSiblingCount = countNativeChildren(parent);
    const { valid, changed } = applyQueueParentGeometry(parent, qCard.getBoundingClientRect?.(), parent.getBoundingClientRect?.());
    lastQueueParent = parent;
    if (valid) {
      ensurePrismLayer(qCard, 'queue-rim', 'agy-opt-prism-rim agy-opt-prism-queue-rim', 'agy-opt-prism-rotor-rim');
      ensurePrismLayer(parent, 'queue-bloom', 'agy-opt-prism-bloom agy-opt-prism-queue-bloom', 'agy-opt-prism-rotor-bloom');
    }
    if (!valid && changed && qCard.hasAttribute?.('data-agy-opt-near')) {
      clearNearState(qCard);
    } else if (changed && !skipPointerRefresh && lastPointer && pointerBound) {
      updateTrackedNear(lastPointer.x, lastPointer.y, true);
    }
    return valid;
  }

  function clearNearState(cardEl) {
    if (!cardEl) return;
    cardEl.style.setProperty('--agy-near-alpha', '0');
    cardEl.style.removeProperty('--agy-px');
    cardEl.style.removeProperty('--agy-py');
    cardEl.removeAttribute('data-agy-opt-near');
    if (cardEl.matches?.('[data-testid="queued-messages-card"]') && cardEl.parentElement) {
      cardEl.parentElement.style.setProperty('--agy-near-alpha', '0');
      cardEl.parentElement.style.removeProperty('--agy-px');
      cardEl.parentElement.style.removeProperty('--agy-py');
    }
  }

  function updateTrackedNear(clientX, clientY, skipGeom = false) {
    if (typeof document === 'undefined') return;
    const trackedSelector = '.surface-composer, [data-testid="queued-messages-card"]';
    const PROXIMITY_RADIUS = 120;
    for (const cardEl of document.querySelectorAll(trackedSelector)) {
      const r = cardEl.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        if (cardEl.hasAttribute('data-agy-opt-near')) clearNearState(cardEl);
        continue;
      }
      const dx = Math.max(r.left - clientX, 0, clientX - r.right);
      const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
      const dist = Math.hypot(dx, dy);
      if (dist < PROXIMITY_RADIUS) {
        const isQueued = Boolean(cardEl.matches?.('[data-testid="queued-messages-card"]') && cardEl.parentElement);
        const pRect = !skipGeom && isQueued ? cardEl.parentElement.getBoundingClientRect?.() : null;
        const alpha = Math.pow(1 - dist / PROXIMITY_RADIUS, 1.35);
        const px = Math.round(clientX - r.left) + 'px';
        const py = Math.round(clientY - r.top) + 'px';
        const aStr = alpha.toFixed(3);
        setStyleIfChanged(cardEl, '--agy-px', px);
        setStyleIfChanged(cardEl, '--agy-py', py);
        setStyleIfChanged(cardEl, '--agy-near-alpha', aStr);
        if (isQueued) {
          if (!skipGeom) {
            if (lastQueueParent && lastQueueParent !== cardEl.parentElement) {
              clearQueueGeometry(lastQueueParent);
            }
            applyQueueParentGeometry(cardEl.parentElement, r, pRect);
            lastQueueParent = cardEl.parentElement;
          }
          setStyleIfChanged(cardEl.parentElement, '--agy-px', px);
          setStyleIfChanged(cardEl.parentElement, '--agy-py', py);
          setStyleIfChanged(cardEl.parentElement, '--agy-near-alpha', aStr);
        }
        if (cardEl.getAttribute('data-agy-opt-near') !== '1') {
          cardEl.setAttribute('data-agy-opt-near', '1');
        }
      } else if (cardEl.hasAttribute('data-agy-opt-near')) {
        clearNearState(cardEl);
      }
    }
  }

  function refreshPointer(pt) {
    if (!pointerBound || typeof document === 'undefined' || document.hidden) return;
    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
      lastPointer = { x: pt.x, y: pt.y };
    }
    if (lastPointer) {
      updateTrackedNear(lastPointer.x, lastPointer.y);
    }
  }

  function flushPointerMove() {
    const pt = pendingPointer;
    pendingPointer = null;
    if (!pt || !pointerBound || typeof document === 'undefined' || document.hidden) return;
    const menu = pt.target?.closest?.('.surface-glass, [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]');
    if (menu) {
      const mr = menu.getBoundingClientRect();
      if (mr.width > 0 && mr.height > 0) {
        setStyleIfChanged(menu, '--agy-mx', Math.round(pt.x - mr.left) + 'px');
        setStyleIfChanged(menu, '--agy-my', Math.round(pt.y - mr.top) + 'px');
      }
    }
    updateTrackedNear(pt.x, pt.y);
  }

  function cancelPendingPointerRaf() {
    if (pointerRaf) {
      globalThis.cancelAnimationFrame?.(pointerRaf);
      pointerRaf = 0;
    }
    pendingPointer = null;
  }

  function syncPointerTracker(enabled) {
    if (typeof document === 'undefined') return;
    const trackedSelector = '.surface-composer, [data-testid="queued-messages-card"]';
    if (!enabled) {
      cancelPendingPointerRaf();
      if (pointerBound) {
        document.removeEventListener('pointermove', onDocPointerMove);
        document.removeEventListener('pointerleave', onDocPointerLeave);
        globalThis.removeEventListener?.('blur', onDocPointerLeave);
        document.removeEventListener('input', onDocInput, true);
        pointerBound = false;
      }
      lastPointer = null;
      if (typingTimer) {
        clearTimeout(typingTimer);
        typingTimer = 0;
      }
      if (typingBoxTimer) {
        clearTimeout(typingBoxTimer);
        typingBoxTimer = 0;
      }
      for (const el of document.querySelectorAll(trackedSelector)) {
        clearNearState(el);
        el.removeAttribute('data-agy-opt-typing');
        el.removeAttribute('data-agy-opt-typing-box');
      }
      return;
    }
    if (pointerBound) return;
    pointerBound = true;

    onDocPointerMove = (e) => {
      if (document.hidden) return;
      lastPointer = { x: e.clientX, y: e.clientY };
      pendingPointer = { x: e.clientX, y: e.clientY, target: e.target || null };
      if (typeof globalThis.requestAnimationFrame === 'function') {
        if (!pointerRaf) {
          pointerRaf = globalThis.requestAnimationFrame(() => {
            pointerRaf = 0;
            flushPointerMove();
          });
        }
      } else {
        flushPointerMove();
      }
    };

    onDocPointerLeave = () => {
      cancelPendingPointerRaf();
      lastPointer = null;
      for (const cardEl of document.querySelectorAll(trackedSelector)) {
        if (cardEl.hasAttribute('data-agy-opt-near')) {
          clearNearState(cardEl);
        }
      }
    };

    onDocInput = (e) => {
      const composer = e.target?.closest?.('.surface-composer');
      if (!composer) return;
      const card = composer.querySelector('.surface-composer-card');
      if (card) {
        const topOff = Math.max(1, Math.round(card.getBoundingClientRect().top - composer.getBoundingClientRect().top));
        composer.style.setProperty('--agy-card-top', topOff + 'px');
      }
      if (composer.getAttribute('data-agy-opt-typing') !== '1') {
        composer.setAttribute('data-agy-opt-typing', '1');
      }
      if (composer.getAttribute('data-agy-opt-typing-box') !== '1') {
        composer.setAttribute('data-agy-opt-typing-box', '1');
      }
      if (typingTimer) clearTimeout(typingTimer);
      if (typingBoxTimer) {
        clearTimeout(typingBoxTimer);
        typingBoxTimer = 0;
      }
      typingTimer = setTimeout(() => {
        typingTimer = 0;
        for (const el of document.querySelectorAll('.surface-composer[data-agy-opt-typing="1"]')) {
          el.removeAttribute('data-agy-opt-typing');
        }
        typingBoxTimer = setTimeout(() => {
          typingBoxTimer = 0;
          for (const el of document.querySelectorAll('.surface-composer[data-agy-opt-typing-box="1"]')) {
            el.removeAttribute('data-agy-opt-typing-box');
          }
        }, 460);
      }, 2200);
    };

    document.addEventListener('pointermove', onDocPointerMove, { passive: true });
    document.addEventListener('pointerleave', onDocPointerLeave, { passive: true });
    globalThis.addEventListener?.('blur', onDocPointerLeave, { passive: true });
    document.addEventListener('input', onDocInput, { passive: true, capture: true });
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
    if (len === 0) return false;
    const prev = seenTextLengths.get(node) ?? 0;
    if (len <= prev) return false;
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
    if (typeof document === 'undefined' || document.hidden || !currentPrefs.opticalMotion || !isRunning || !globalThis.CSS?.highlights || typeof globalThis.Highlight !== 'function') {
      if (!isRunning || !currentPrefs.opticalMotion) lastFullInkRoot = null;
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
    if (typeof document === 'undefined' || !currentPrefs.opticalCodeTools) {
      clearCodeEnhancements();
      return;
    }
    const lang = ['en', 'zh-CN', 'zh-TW', 'ja'].includes(currentPrefs.language) ? currentPrefs.language : 'zh-CN';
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
      const foldDone = alreadyBound || Boolean(prevState?.doneFold);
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
        codePreState.set(pre, { doneFold: true, prevSib, headDone: nextHeadDone });
        continue;
      }

      const lines = countLinesFast(pre.textContent || '');
      if (lines < 36) {
        codePreState.set(pre, { doneFold: true, prevSib, headDone: nextHeadDone });
        continue;
      }

      pre.setAttribute('data-agy-opt-code-bound', '1');
      codePreState.set(pre, { doneFold: true, prevSib, headDone: nextHeadDone });
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'agy-opt-fold-btn';
      btn.dataset.agyOptLines = String(lines);
      btn.textContent = formatFoldLabel(false, lines, lang);
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const activeLang = ['en', 'zh-CN', 'zh-TW', 'ja'].includes(currentPrefs.language) ? currentPrefs.language : 'zh-CN';
        const isFolded = pre.getAttribute('data-agy-opt-folded') === '1';
        if (isFolded) {
          pre.removeAttribute('data-agy-opt-folded');
          btn.textContent = formatFoldLabel(false, lines, activeLang);
        } else {
          const topBefore = pre.getBoundingClientRect().top;
          pre.setAttribute('data-agy-opt-folded', '1');
          btn.textContent = formatFoldLabel(true, lines, activeLang);
          const delta = pre.getBoundingClientRect().top - topBefore;
          if (Math.abs(delta) > 4) pre.scrollIntoView?.({ block: 'nearest' });
        }
      });
      if (hasHead) {
        prevSib.appendChild(btn);
      } else {
        const bar = document.createElement('div');
        bar.className = 'agy-opt-fold-bar';
        bar.appendChild(btn);
        pre.insertAdjacentElement('afterend', bar);
      }
    }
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
    const parentNow = qNow?.parentElement ?? null;
    const sibCountNow = countNativeChildren(parentNow);
    let hasQueueNow;
    if (!qNow) {
      if (lastQueueParent || observedQueueCard) syncQueueGeometry(queueSel);
      hasQueueNow = false;
    } else if (qNow !== observedQueueCard || parentNow !== observedQueueParent || sibCountNow !== observedQueueSiblingCount) {
      hasQueueNow = syncQueueGeometry(queueSel);
    } else {
      hasQueueNow = currentPrefs.opticalPrismRim
        ? parentNow?.getAttribute?.('data-agy-opt-q-ready') === '1'
        : true;
    }
    if (currentPrefs.opticalPrismRim && sawChildList) {
      syncPrismLayers(true, hasQueueNow ? qNow : null);
    }
    setDataIfChanged(html, 'agyOptRunning', runningNow ? '1' : '0');
    setDataIfChanged(html, 'agyOptHasQueue', hasQueueNow ? '1' : '0');
    if (currentPrefs.opticalMotion && runningNow) {
      if (overflowed) lastFullInkRoot = null;
      scanStreamingInk(true, dirtyNodes);
    }
    if (currentPrefs.opticalCodeTools && (sawChildList || sawPreChange) && !codeTimer) {
      codeTimer = setTimeout(() => {
        codeTimer = 0;
        if (!active || document.hidden) return;
        enhanceCodeBlocks(!!document.querySelector(cancelSel));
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
        for (let i = 0; i < list.length; i++) {
          const m = list[i];
          if (isOwnOpticalMutation(m)) continue;
          relevant = true;
          if (m.type === 'childList') {
            moSawChildList = true;
            if (m.target?.closest) {
              const pre = m.target.closest('pre');
              if (pre) codePreState.delete(pre);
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
                codePreState.delete(pre);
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
    const hasQueue = syncQueueGeometry(queueSel);
    syncPrismLayers(currentPrefs.opticalPrismRim, hasQueue ? qCard : null);
    setDataIfChanged(html, 'agyOptRunning', isRunning ? '1' : '0');
    setDataIfChanged(html, 'agyOptHasQueue', hasQueue ? '1' : '0');

    syncPointerTracker(currentPrefs.opticalPrismRim);
    scanStreamingInk(isRunning);
    enhanceCodeBlocks(isRunning);
    for (const foldBtn of document.querySelectorAll('.agy-opt-fold-btn[data-agy-opt-lines]')) {
      const pre = foldBtn.closest('.agy-opt-fold-bar')?.previousElementSibling || foldBtn.parentElement?.nextElementSibling;
      const isFolded = pre?.getAttribute?.('data-agy-opt-folded') === '1';
      const n = Number(foldBtn.dataset.agyOptLines) || 0;
      const nextText = formatFoldLabel(isFolded, n, currentPrefs.language);
      if (foldBtn.textContent !== nextText) foldBtn.textContent = nextText;
    }

    syncCodeObserver();

    return currentPrefs;
  }

  function dispose() {
    active = false;
    moDirtyWhileHidden = false;
    syncVisibilityWatcher(false);
    syncPointerTracker(false);
    clearQueueGeometry();
    removeAllPrismLayers();
    disconnectQueueResizeObserver();
    clearInkHighlights();
    clearCodeEnhancements();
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
    seenTextLengths = new WeakMap();
    lastFullInkRoot = null;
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
    refreshPointer,
    isActive: () => active,
  };
}

export const OPTICAL_THEME_VERSION = createHash('sha256')
  .update(createOpticalThemeEngine.toString())
  .digest('hex')
  .slice(0, 12);

export const getOpticalThemeScript = () => `if (globalThis.__agyPrismOptical?.version !== ${JSON.stringify(OPTICAL_THEME_VERSION)}) { try { globalThis.__agyPrismOptical?.dispose?.(); } catch {} globalThis.__agyPrismOptical = (${createOpticalThemeEngine.toString()})(${JSON.stringify(OPTICAL_THEME_VERSION)}); }`;
