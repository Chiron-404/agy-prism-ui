// Shared presentation assembler. Composes modular ui/ submodules for both Node and Electron renderer runtimes.
import { createHash } from 'node:crypto';
import { createTurnPresentation } from './turn_ui.mjs';
import { DICTIONARIES, SUPPORTED_LOCALES } from './ui/locales.mjs';
import { createPresentationCore } from './ui/core.mjs';
import { createHistoryPresentation } from './ui/history_view.mjs';
import { createModelsSubagentsPresentation } from './ui/models_subagents_view.mjs';
import { OPTICAL_TOOLTIP_CSS, bindOpticalTooltips } from './ui/tooltips.mjs';

function assemblePresentation(
  {
    DICTIONARIES,
    SUPPORTED_LOCALES,
    OPTICAL_TOOLTIP_CSS,
    bindOpticalTooltips,
    createPresentationCore,
    createHistoryPresentation,
    createModelsSubagentsPresentation,
  },
  turnFactory,
  version,
) {
  const core = createPresentationCore(DICTIONARIES, SUPPORTED_LOCALES, turnFactory);
  const history = createHistoryPresentation(core);
  const models = createModelsSubagentsPresentation(core);
  const { turnMethods, ...corePublic } = core;
  return {
    version,
    ...corePublic,
    ...history,
    ...models,
    OPTICAL_TOOLTIP_CSS,
    bindOpticalTooltips,
    ...turnMethods,
  };
}

const PRESENTATION_BUNDLE_SOURCE = [
  `const DICTIONARIES = ${JSON.stringify(DICTIONARIES)};`,
  `const SUPPORTED_LOCALES = ${JSON.stringify(SUPPORTED_LOCALES)};`,
  `const OPTICAL_TOOLTIP_CSS = ${JSON.stringify(OPTICAL_TOOLTIP_CSS)};`,
  bindOpticalTooltips.toString(),
  createPresentationCore.toString(),
  createHistoryPresentation.toString(),
  createModelsSubagentsPresentation.toString(),
  createTurnPresentation.toString(),
  assemblePresentation.toString(),
].join('\n');

const PRESENTATION_SCRIPT_TEMPLATE =
  `if (globalThis.__agyPrismPresentation?.version !== __VER__) globalThis.__agyPrismPresentation = (() => {\n${PRESENTATION_BUNDLE_SOURCE}\nreturn assemblePresentation({ DICTIONARIES, SUPPORTED_LOCALES, OPTICAL_TOOLTIP_CSS, bindOpticalTooltips, createPresentationCore, createHistoryPresentation, createModelsSubagentsPresentation }, createTurnPresentation, __VER__);\n})();`;

export const PRESENTATION_VERSION = createHash('sha256')
  .update(PRESENTATION_SCRIPT_TEMPLATE)
  .digest('hex')
  .slice(0, 12);

export function createPresentation(
  turnFactory = createTurnPresentation,
  version = PRESENTATION_VERSION,
) {
  return assemblePresentation(
    {
      DICTIONARIES,
      SUPPORTED_LOCALES,
      OPTICAL_TOOLTIP_CSS,
      bindOpticalTooltips,
      createPresentationCore,
      createHistoryPresentation,
      createModelsSubagentsPresentation,
    },
    turnFactory,
    version,
  );
}

export const getPresentationScript = () =>
  PRESENTATION_SCRIPT_TEMPLATE.replaceAll('__VER__', JSON.stringify(PRESENTATION_VERSION));
