// Deck injector assembler & public entrypoint.
// Composes modular deck/ submodules for both Node CDP transport and Electron renderer bundles.
import { createHash } from 'node:crypto';
import { getPresentationScript } from './ui.mjs';
import { getHeatmapRendererScript } from './heatmap_ui.mjs';
import { getOpticalThemeScript } from './optical_theme.mjs';
import { getOverviewRendererScript } from './overview_ui.mjs';
import { getExtensionBusScript } from './extensions.mjs';
import { getHostSelectorsScript } from './host_selectors.mjs';
import { normalizeScope } from './wsl_env.mjs';
import { buildDeckLensCss } from './deck/lens_styles.mjs';
import {
  flattenSubagentsList,
  isSubagentComposerEl,
  resolveSubagentPaneInfo,
  synthesizeSubagentSnapshotFromNode,
} from './deck/subagent_pane.mjs';
import { fmtK, fmtColK, quotaColor, makeRingSvg, formatGroupTitle, toView } from './deck/view_model.mjs';
import { pageMount, isOverviewPanelVisible, DECK_DOM_VERSION } from './deck/page_mount.mjs';
import { createPdfMeasureTextGuard } from './deck/pdf_perf.mjs';
import { installRuntime, resolveHeatmapNavPlacement } from './deck/runtime.mjs';
import {
  detectTargetRemoteScope,
  filterTargetsForScope,
  evaluatePageOwnership,
} from './deck/ownership.mjs';
import { createStartDeckInjector } from './deck/transport.mjs';
import { INSTANCE_TS, SCOPE_LEASE_MS } from './deck/constants.mjs';

export { DECK_DOM_VERSION };

export function buildRuntimeBundle(owner = INSTANCE_TS, scope = 'local', options = {}) {
  const normScope = normalizeScope(scope);
  const webPort = Number(options?.webPort) || 0;
  const forceTakeover = Boolean(options?.forceTakeover);
  const takeoverReason = typeof options?.takeoverReason === 'string' ? options.takeoverReason : '';
  const expectedPrevOwner = Number(options?.expectedPrevOwner) || 0;
  const expectedPath = typeof options?.expectedPath === 'string' ? options.expectedPath : '';
  const scopeLeaseMs = Number.isFinite(options?.scopeLeaseMs) ? options.scopeLeaseMs : SCOPE_LEASE_MS;
  const functions = [
    fmtK,
    fmtColK,
    quotaColor,
    makeRingSvg,
    formatGroupTitle,
    buildDeckLensCss,
    resolveHeatmapNavPlacement,
    flattenSubagentsList,
    isSubagentComposerEl,
    resolveSubagentPaneInfo,
    synthesizeSubagentSnapshotFromNode,
    toView,
    isOverviewPanelVisible,
    pageMount,
    createPdfMeasureTextGuard,
    installRuntime,
  ].map(fn => fn.toString()).join('\n');
  const presentationBindings = 'const {escapeHtml,html,rawHtml,safeSvg,setSafeHtml,formatTokens,appearance,formatReset,cacheView}=globalThis.__agyPrismPresentation;';
  const runtimeTail = 'return installRuntime(INSTANCE_TS,__HASH__,SCOPE,WEB_PORT,FORCE_TAKEOVER,__LEASE__);';
  const source = [
    getHostSelectorsScript(),
    getPresentationScript(),
    getHeatmapRendererScript(),
    getOpticalThemeScript(),
    getOverviewRendererScript(),
    getExtensionBusScript(),
    DECK_DOM_VERSION,
    presentationBindings,
    functions,
    runtimeTail,
  ].join('\n');
  const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const code = `(()=>{const INSTANCE_TS=${Number(owner)};const SCOPE=${JSON.stringify(normScope)};const WEB_PORT=${webPort};const FORCE_TAKEOVER=${forceTakeover};const TAKEOVER_REASON=${JSON.stringify(takeoverReason)};const EXPECTED_PREV_OWNER=${expectedPrevOwner};const EXPECTED_PATH=${JSON.stringify(expectedPath)};const _d=globalThis.__agyPrismDeck;if(_d){if(_d.scope&&_d.scope!==SCOPE){const _ts=typeof _d.lastPingAt==='number'?_d.lastPingAt:(_d.__agyLegacyWatch?Math.max(_d.__agyLegacyObservedAt||0,_d.__agyLegacyPingAt||0):null);const _stale=typeof _ts==='number'&&(Date.now()-_ts>${scopeLeaseMs});let _allow=_stale;if(!_allow&&FORCE_TAKEOVER){if(EXPECTED_PREV_OWNER&&_d.owner!==EXPECTED_PREV_OWNER){_allow=false;}else if(TAKEOVER_REASON==='authoritative_conv'){_allow=!_d.ownsActiveConv&&(!EXPECTED_PATH||String(location.pathname||'').toLowerCase()===EXPECTED_PATH.toLowerCase());}else if(TAKEOVER_REASON==='authoritative_iframe'){const _vp=[],_ap=[];for(const _f of document.querySelectorAll('iframe[src^="plugin://agy-prism-ui--agy_prism_ui-"]')){const _m=/^plugin:\\/\\/agy-prism-ui--agy_prism_ui-(\\d+)\\//i.exec(_f.getAttribute('src')||_f.src||'');if(!_m)continue;const _p=Number(_m[1]);if(!_ap.includes(_p))_ap.push(_p);const _h=Boolean(_f.hidden||_f.getAttribute?.('aria-hidden')==='true'||_f.style?.display==='none'||_f.closest?.('[hidden],[aria-hidden="true"]'));if(!_h&&!_vp.includes(_p))_vp.push(_p);}const _ps=_vp.length?_vp:_ap;_allow=!_d.ownsActiveConv&&(!EXPECTED_PATH||String(location.pathname||'').toLowerCase()===EXPECTED_PATH.toLowerCase())&&WEB_PORT>0&&_ps.length===1&&_ps[0]===WEB_PORT;}else if(!TAKEOVER_REASON){_allow=true;}}if(!_allow)return 'other_scope';}else if(_d.owner>INSTANCE_TS){return 'superseded';}}if(globalThis.__agyPrismDeck){try{globalThis.__agyPrismDeck.dispose();}catch{}}${getHostSelectorsScript()}\n${getPresentationScript()}\n${getHeatmapRendererScript()}\n${getOpticalThemeScript()}\n${getOverviewRendererScript()}\n${getExtensionBusScript()}\n${presentationBindings}\nconst DECK_DOM_VERSION=${JSON.stringify(DECK_DOM_VERSION)};\n${functions}\nreturn installRuntime(INSTANCE_TS,${JSON.stringify(hash)},SCOPE,WEB_PORT,FORCE_TAKEOVER,${scopeLeaseMs});})()`;
  return { code, hash };
}

export const startDeckInjector = createStartDeckInjector({ buildRuntimeBundle });

export {
  pageMount,
  toView,
  resolveHeatmapNavPlacement,
  createPdfMeasureTextGuard,
  isSubagentComposerEl,
  resolveSubagentPaneInfo,
  detectTargetRemoteScope,
  filterTargetsForScope,
  evaluatePageOwnership,
};
