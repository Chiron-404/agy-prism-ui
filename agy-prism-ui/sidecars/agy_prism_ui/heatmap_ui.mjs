// Insights heatmap renderer assembler. Composes modular heatmap_ui/ submodules for Node and Electron renderer runtimes.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { THEMES, DEFAULT_THEME, MONTHS, SUPPORTED_HM_LOCALES, HM_I18N } from './heatmap_ui/themes_i18n.mjs';
import { createHeatmapHelpers } from './heatmap_ui/helpers.mjs';
import { createHeatmapStyles } from './heatmap_ui/styles.mjs';
import { createDayPopoverModule } from './heatmap_ui/day_popover.mjs';
import { createFullHeatmapView } from './heatmap_ui/full_view.mjs';
import { createHomeHeatmapCard } from './heatmap_ui/home_card.mjs';

const PLUGIN_VERSION = (() => {
  try {
    return String(JSON.parse(readFileSync(new URL('../../plugin.json', import.meta.url), 'utf8')).version || '').replace(/^v/i, '');
  } catch {
    return '';
  }
})();

function assembleHeatmapRenderer(
  {
    THEMES,
    DEFAULT_THEME,
    MONTHS,
    SUPPORTED_HM_LOCALES,
    HM_I18N,
    createHeatmapHelpers,
    createHeatmapStyles,
    createDayPopoverModule,
    createFullHeatmapView,
    createHomeHeatmapCard,
  },
  defaultVersion,
  version,
) {
  const fallbackVer = String(defaultVersion || '').replace(/^v/i, '');
  const h = createHeatmapHelpers({
    THEMES,
    DEFAULT_THEME,
    MONTHS,
    SUPPORTED_HM_LOCALES,
    HM_I18N,
    fallbackVer,
  });
  const styles = createHeatmapStyles();
  const dayPop = createDayPopoverModule(h);
  const fullView = createFullHeatmapView(h, dayPop, styles);
  const homeCard = createHomeHeatmapCard(h, dayPop, styles);

  function registerTheme(id, themeDef) {
    const key = String(id || '').trim();
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(key) || !Array.isArray(themeDef?.light) || themeDef.light.length !== 6 || !Array.isArray(themeDef?.dark) || themeDef.dark.length !== 6) {
      return false;
    }
    THEMES[key] = {
      label: String(themeDef.label || key),
      swatch: String(themeDef.swatch || `linear-gradient(135deg, ${themeDef.light[2]} 0%, ${themeDef.light[5]} 100%)`),
      accent: String(themeDef.accent || themeDef.light[4]),
      accentDark: String(themeDef.accentDark || themeDef.dark[4]),
      light: themeDef.light.slice(0, 6).map(String),
      dark: themeDef.dark.slice(0, 6).map(String),
      barStops: Array.isArray(themeDef.barStops) && themeDef.barStops.length === 3 ? themeDef.barStops.slice() : [themeDef.light[2], themeDef.light[4], themeDef.light[5]],
      barStopsDark: Array.isArray(themeDef.barStopsDark) && themeDef.barStopsDark.length === 3 ? themeDef.barStopsDark.slice() : [themeDef.dark[2], themeDef.dark[4], themeDef.dark[5]],
      monthlyBar: String(themeDef.monthlyBar || themeDef.light[3]),
      monthlyBarDark: String(themeDef.monthlyBarDark || themeDef.dark[3]),
      curve: String(themeDef.curve || themeDef.light[5]),
      curveDark: String(themeDef.curveDark || themeDef.dark[5]),
    };
    return true;
  }

  function unregisterTheme(id) {
    const key = String(id || '').trim();
    if (!key || ['blue', 'sunset', 'green', 'purple', 'aurora', 'ocean'].includes(key)) return false;
    return delete THEMES[key];
  }

  try {
    const extThemes = globalThis.__agyPrismExt?.getHeatmapThemes?.();
    if (extThemes && typeof extThemes === 'object') {
      for (const [k, def] of Object.entries(extThemes)) registerTheme(k, def);
    }
  } catch {}

  return {
    version,
    SUPPORTED_HM_LOCALES: h.SUPPORTED_HM_LOCALES,
    HM_I18N: h.HM_I18N,
    resolveHmLang: h.resolveHmLang,
    hmT: h.hmT,
    THEMES: h.THEMES,
    DEFAULT_THEME: h.DEFAULT_THEME,
    fmtTok: h.fmtTok,
    fmtUsd: h.fmtUsd,
    registerTheme,
    unregisterTheme,
    buildDynamicPalette: h.buildDynamicPalette,
    buildDayPopInner: dayPop.buildDayPopInner,
    buildFullHtml: fullView.buildFullHtml,
    buildHomeHtml: homeCard.buildHomeHtml,
    renderFullHeatmap: fullView.renderFullHeatmap,
    renderHomeHeatmapCard: homeCard.renderHomeHeatmapCard,
    cleanupHeatmapRoot: dayPop.cleanupHeatmapRoot,
  };
}

const HEATMAP_BUNDLE_SOURCE = [
  `const THEMES = ${JSON.stringify(THEMES)};`,
  `const DEFAULT_THEME = ${JSON.stringify(DEFAULT_THEME)};`,
  `const MONTHS = ${JSON.stringify(MONTHS)};`,
  `const SUPPORTED_HM_LOCALES = ${JSON.stringify(SUPPORTED_HM_LOCALES)};`,
  `const HM_I18N = ${JSON.stringify(HM_I18N)};`,
  createHeatmapHelpers.toString(),
  createHeatmapStyles.toString(),
  createDayPopoverModule.toString(),
  createFullHeatmapView.toString(),
  createHomeHeatmapCard.toString(),
  assembleHeatmapRenderer.toString(),
].join('\n');

const HEATMAP_SCRIPT_TEMPLATE =
  `if (globalThis.__agyPrismHeatmapUI?.version !== __VER__) globalThis.__agyPrismHeatmapUI = (() => {\n${HEATMAP_BUNDLE_SOURCE}\nreturn assembleHeatmapRenderer({ THEMES, DEFAULT_THEME, MONTHS, SUPPORTED_HM_LOCALES, HM_I18N, createHeatmapHelpers, createHeatmapStyles, createDayPopoverModule, createFullHeatmapView, createHomeHeatmapCard }, ${JSON.stringify(PLUGIN_VERSION)}, __VER__);\n})();`;

export const HEATMAP_UI_VERSION = createHash('sha256')
  .update(HEATMAP_SCRIPT_TEMPLATE)
  .digest('hex')
  .slice(0, 12);

export function createHeatmapRenderer(
  defaultVersion = PLUGIN_VERSION,
  version = HEATMAP_UI_VERSION,
) {
  return assembleHeatmapRenderer(
    {
      THEMES,
      DEFAULT_THEME,
      MONTHS,
      SUPPORTED_HM_LOCALES,
      HM_I18N,
      createHeatmapHelpers,
      createHeatmapStyles,
      createDayPopoverModule,
      createFullHeatmapView,
      createHomeHeatmapCard,
    },
    defaultVersion,
    version,
  );
}

export const getHeatmapRendererScript = () =>
  HEATMAP_SCRIPT_TEMPLATE.replaceAll('__VER__', JSON.stringify(HEATMAP_UI_VERSION));
