// CDP WebSocket transport, multi-window polling, cross-scope lease arbitration, and navigation RPC.
import { readFileSync } from 'node:fs';
import { getRuntimeScope, normalizeScope, resolveCdpPortFile } from '../wsl_env.mjs';
import { debugCatch } from '../debug.mjs';
import {
  detectTargetRemoteScope,
  filterTargetsForScope,
  extractConvIdFromPath,
  PAGE_OWNERSHIP_PROBE_EXPR,
  evaluatePageOwnership,
} from './ownership.mjs';
import {
  INSTANCE_TS,
  INTERVAL_MS,
  SCOPE_LEASE_MS,
  OTHER_SCOPE_BACKOFF_MS,
  PORT_FILE,
} from './constants.mjs';

export function createStartDeckInjector({ buildRuntimeBundle }) {
return function startDeckInjector(inspect, options = {}) {
  const owner = options.instanceTs ?? INSTANCE_TS;
  const scope = normalizeScope(options.scope ?? getRuntimeScope());
  const scopeArg = JSON.stringify(scope);
  const webPort = Number(options.webPort) || 0;
  const hasConversation = typeof options.hasConversation === 'function' ? options.hasConversation : null;
  const scopeLeaseMs = Number.isFinite(options.scopeLeaseMs) ? options.scopeLeaseMs : SCOPE_LEASE_MS;
  const bundle = buildRuntimeBundle(owner, scope, { webPort, forceTakeover: false, scopeLeaseMs });
  const resolvePortFileFn = options.resolvePortFile || resolveCdpPortFile;
  const sockets = new Map();
  const rejectedTargets = new Map();
  const staleForeignPortsByTarget = new Map();
  const foreignIframeNoDeckSince = new Map();
  let cachedPages = [];
  let lastListAt = 0;
  let cachedPortInfo = options.portFile
    ? { path: options.portFile, source: options.portFileSource || 'explicit', at: Infinity }
    : { path: '', source: 'native', at: 0 };
  let lastErr = '';
  let stopped = false;
  let busy = false;
  let tickPromise = null;
  const lastUpdateKeyByTarget = new Map();
  // 'unknown' until the first lookup; the sidebar explains 'missing' / 'unreachable' / 'wsl_nat'.
  let cdpState = 'unknown';
  const footerModelByTarget = new Map();
  let latestPort = '';
  let latestVersions = null;
  let latestExtReport = null;
  const logOnce = message => {
    if (lastErr !== message) { lastErr = message; console.error('[deck]', message); }
  };
  const retire = (entry, id) => {
    if (entry.closed) return;
    entry.closed = true;
    for (const callback of entry.pending.values()) callback(undefined);
    entry.pending.clear();
    try { entry.ws.close(); } catch {}
    if (sockets.get(id) === entry) sockets.delete(id);
    lastUpdateKeyByTarget.delete(id);
    footerModelByTarget.delete(id);
  };
  const connect = async target => {
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    const entry = {
      ws,
      pending: new Map(),
      nextId: 1,
      lastPayload: '',
      lastPath: '',
      lastSubagentPayload: '',
      lastSubagentConvId: '',
      lastRuntimeId: null,
      timeouts: 0,
    };
    await new Promise((resolve, reject) => {
      const fail = message => { clearTimeout(timer); retire(entry, target.id); reject(new Error(message)); };
      const timer = setTimeout(() => fail('ws timeout'), 3000);
      ws.onopen = () => { clearTimeout(timer); resolve(); };
      ws.onerror = () => fail('ws error');
    });
    if (stopped) { retire(entry, target.id); throw new Error('injector stopped'); }
    ws.onmessage = event => {
      try {
        const message = JSON.parse(event.data);
        entry.timeouts = 0;
        const callback = entry.pending.get(message.id);
        if (callback) { entry.pending.delete(message.id); callback(message); }
      } catch (err) {
        debugCatch('deck', 'ws_onmessage_parse', err, target.id);
      }
    };
    ws.onclose = () => retire(entry, target.id);
    sockets.set(target.id, entry);
    return entry;
  };
  const evaluate = (entry, expression, id) => new Promise(resolve => {
    if (entry.ws.readyState !== 1) return resolve(undefined);
    const msgId = entry.nextId++;
    const timer = setTimeout(() => {
      entry.pending.delete(msgId);
      entry.timeouts = (entry.timeouts || 0) + 1;
      if (entry.timeouts >= 2 && id !== undefined) retire(entry, id);
      resolve(undefined);
    }, 3000);
    entry.pending.set(msgId, message => {
      clearTimeout(timer);
      entry.timeouts = 0;
      resolve(message?.result?.result?.value);
    });
    try { entry.ws.send(JSON.stringify({ id: msgId, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); }
    catch (err) { debugCatch('deck', 'ws_send', err, id); clearTimeout(timer); entry.pending.delete(msgId); resolve(undefined); }
  });
  const resolveActivePortInfo = async () => {
    if (options.portFile) return cachedPortInfo;
    const now = Date.now();
    if (cachedPortInfo.path && now - cachedPortInfo.at < 30_000) {
      return cachedPortInfo;
    }
    try {
      const info = await resolvePortFileFn();
      if (info?.path) {
        cachedPortInfo = { path: info.path, source: info.source || 'native', at: now };
        return cachedPortInfo;
      }
    } catch (err) {
      debugCatch('deck', 'resolve_port_file', err);
    }
    cachedPortInfo = { path: PORT_FILE, source: 'native', at: now };
    return cachedPortInfo;
  };
  const pages = async () => {
    if (cachedPages.length && Date.now() - lastListAt < 4000) return cachedPages;
    const portInfo = await resolveActivePortInfo();
    let port;
    try { port = readFileSync(portInfo.path || PORT_FILE, 'utf8').split(/\r?\n/)[0].trim(); latestPort = port; }
    catch {
      // Keep the 30s negative-cache TTL on cachedPortInfo.at so WSL/SSH doesn't rescan
      // every second while CDP is unavailable.
      cdpState = portInfo.source === 'ssh-headless' ? 'ssh_headless' : 'missing';
      latestPort = '';
      logOnce(
        cdpState === 'ssh_headless'
          ? 'Headless SSH session detected; desktop CDP port is on the local client machine'
          : 'DevToolsActivePort not found',
      );
      return [];
    }
    let response;
    let targets;
    try {
      response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
    } catch (error) {
      cdpState = portInfo.source === 'wsl-windows' ? 'wsl_nat' : 'unreachable';
      logOnce(
        cdpState === 'wsl_nat'
          ? 'Windows CDP unreachable from WSL (enable networkingMode=mirrored in .wslconfig): ' + error.message
          : 'CDP list failed: ' + error.message,
      );
      if (lastListAt > 0 && Date.now() - lastListAt > 15000) {
        cachedPages = [];
        for (const [id, entry] of [...sockets]) retire(entry, id);
      }
      return [];
    }
    try {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      targets = await response.json();
    } catch (error) {
      // Endpoint was reachable over TCP/HTTP, so never misdiagnose HTTP/JSON errors as WSL NAT.
      cdpState = 'unreachable';
      logOnce('CDP list failed: ' + error.message);
      if (lastListAt > 0 && Date.now() - lastListAt > 15000) {
        cachedPages = [];
        for (const [id, entry] of [...sockets]) retire(entry, id);
      }
      return [];
    }
    const rawTargets = Array.isArray(targets) ? targets : [];
    const rawIds = new Set(rawTargets.map(t => t?.id).filter(Boolean));
    cachedPages = filterTargetsForScope(rawTargets, scope);
    lastListAt = Date.now();
    cdpState = (portInfo.source === 'ssh-headless' && cachedPages.length === 0) ? 'ssh_headless' : 'ok';
    const ids = new Set(cachedPages.map(t => t.id));
    const departing = [];
    for (const [id, entry] of [...sockets]) {
      if (!ids.has(id)) {
        if (rawIds.has(id)) {
          // Target is still open but transitioned out of this scope: dispose our runtime
          // cleanly before retiring the socket so the newly eligible sidecar isn't stranded.
          departing.push((async () => {
            try {
              await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id);
            } finally {
              retire(entry, id);
            }
          })());
        } else {
          retire(entry, id);
        }
      }
    }
    if (departing.length > 0) await Promise.all(departing);
    for (const id of rejectedTargets.keys()) if (!ids.has(id)) rejectedTargets.delete(id);
    for (const id of staleForeignPortsByTarget.keys()) if (!ids.has(id)) staleForeignPortsByTarget.delete(id);
    for (const key of foreignIframeNoDeckSince.keys()) {
      const targetId = key.split(':')[0];
      if (!ids.has(targetId)) foreignIframeNoDeckSince.delete(key);
    }
    return cachedPages;
  };
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    await Promise.all([...sockets].map(async ([id, entry]) => {
      try { await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id); }
      finally { retire(entry, id); }
    }));
  };
  const supersede = async () => {
    await stop();
    (options.onSuperseded || (() => process.exit(0)))();
  };
  const targetPathname = (url) => {
    try { return new URL(url).pathname; } catch { return String(url || ''); }
  };
  const rejectOtherScope = (entry, target, livePath = '') => {
    const id = typeof target === 'string' ? target : target?.id;
    if (id) {
      const targetUrl = typeof target === 'object' ? (target?.url || '') : '';
      rejectedTargets.set(id, {
        until: Date.now() + OTHER_SCOPE_BACKOFF_MS,
        listAt: lastListAt,
        path: livePath || targetPathname(targetUrl),
        title: typeof target === 'object' ? (target?.title || '') : '',
      });
    }
    retire(entry, id);
  };
  const disposeOwnedRuntime = async (entry, id) => {
    try {
      await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id);
    } catch (err) {
      debugCatch('deck', 'dispose_owned_runtime', err, id);
    }
  };
  const isScopeConflict = (res) => res === 'other_scope' || res === 'stale_scope';
  const tick = () => {
    if (busy || stopped) return tickPromise || Promise.resolve();
    busy = true;
    const run = (async () => {
    try {
      for (const target of await pages()) {
        if (stopped) break;
        const rejected = rejectedTargets.get(target.id);
        if (rejected) {
          const listRefreshed = lastListAt > rejected.listAt;
          const sameTargetState = !listRefreshed || (rejected.path === targetPathname(target.url || '') && rejected.title === (target.title || ''));
          if (sameTargetState && Date.now() < rejected.until) continue;
          rejectedTargets.delete(target.id);
        }
        try {
          const entry = sockets.get(target.id) || await connect(target);
          let state = await evaluate(entry, `globalThis.__agyPrismDeck?.readState(${owner},${scopeArg})??null`, target.id);
          if (state === undefined || stopped) continue;
          if (state === 'superseded') return await supersede();
          if (state?.owner === owner) {
            if (state.versions) latestVersions = state.versions;
            if ('extReport' in state) latestExtReport = state.extReport;
          }

          let installCode = bundle.code;
          const getTargetStalePorts = () => {
            let set = staleForeignPortsByTarget.get(target.id);
            if (!set) {
              set = new Set();
              staleForeignPortsByTarget.set(target.id, set);
            }
            return set;
          };
          const clearNoDeckMarkers = () => {
            const prefix = `${target.id}:`;
            for (const k of foreignIframeNoDeckSince.keys()) {
              if (k.startsWith(prefix)) foreignIframeNoDeckSince.delete(k);
            }
          };
          const evaluateProbeDecision = (probe) => {
            const targetStalePorts = staleForeignPortsByTarget.get(target.id) || null;
            if (probe.hasDeck) {
              clearNoDeckMarkers();
              // If a foreign deck is actively alive with a port that was previously marked stale, unmark it.
              if (targetStalePorts && probe.deckWebPort > 0 && probe.deckScope && normalizeScope(probe.deckScope) !== scope) {
                const isAlive = !probe.deckHasLease || (typeof probe.deckLeaseAgeMs === 'number' && probe.deckLeaseAgeMs <= scopeLeaseMs);
                if (isAlive) targetStalePorts.delete(probe.deckWebPort);
              }
            }
            let decision = evaluatePageOwnership(probe, {
              scope,
              webPort,
              targetTitle: target.title,
              hasConversation,
              scopeLeaseMs,
              staleForeignPorts: targetStalePorts,
            });
            // Cleanly-disposed foreign sidecar leaving a dead iframe mounted with hasDeck === false:
            // wait scopeLeaseMs so a live foreign sidecar can install its deck; if still unclaimed, mark port stale & claim.
            if (decision.action === 'yield' && decision.reason === 'foreign_iframe' && !probe.hasDeck && decision.foreignPort > 0) {
              const key = `${target.id}:${decision.foreignPort}`;
              const now = Date.now();
              const firstSeen = foreignIframeNoDeckSince.get(key) ?? now;
              if (!foreignIframeNoDeckSince.has(key)) foreignIframeNoDeckSince.set(key, firstSeen);
              if (now - firstSeen > scopeLeaseMs) {
                foreignIframeNoDeckSince.delete(key);
                getTargetStalePorts().add(decision.foreignPort);
                decision = evaluatePageOwnership(probe, {
                  scope,
                  webPort,
                  targetTitle: target.title,
                  hasConversation,
                  scopeLeaseMs,
                  staleForeignPorts: staleForeignPortsByTarget.get(target.id),
                });
              }
            }
            return decision;
          };

          if (state === 'other_scope' || state === 'stale_scope') {
            const probe = await evaluate(entry, PAGE_OWNERSHIP_PROBE_EXPR, target.id);
            if (stopped) continue;
            if (probe && typeof probe === 'object') {
              const decision = evaluateProbeDecision(probe);
              if (decision.action === 'yield' || decision.action === 'defer') {
                rejectOtherScope(entry, target, probe.path || '');
                continue;
              }
              if (decision.action === 'takeover') {
                if (decision.reason === 'authoritative_conv' || decision.reason === 'authoritative_iframe') {
                  installCode = buildRuntimeBundle(owner, scope, {
                    webPort,
                    forceTakeover: true,
                    takeoverReason: decision.reason,
                    expectedPrevOwner: probe.deckOwner,
                    expectedPath: probe.path || '',
                    scopeLeaseMs,
                  }).code;
                } else {
                  // Stale lease / stale legacy / stale foreign iframe: use non-forced bundle so
                  // install-time lease revalidation atomically aborts if the other sidecar renewed its lease.
                  installCode = bundle.code;
                }
              }
              if (webPort > 0 && Array.isArray(probe.pluginPorts) && (decision.reason === 'stale_lease' || decision.reason === 'stale_foreign_iframe')) {
                const staleSet = getTargetStalePorts();
                for (const p of probe.pluginPorts) {
                  if (p !== webPort) staleSet.add(p);
                }
              }
            } else if (state === 'other_scope') {
              rejectOtherScope(entry, target);
              continue;
            } else {
              // Probe failed on stale_scope: retry next tick instead of blindly overwriting recovery evidence.
              continue;
            }
          } else if (!state && (webPort > 0 || hasConversation)) {
            const probe = await evaluate(entry, PAGE_OWNERSHIP_PROBE_EXPR, target.id);
            if (stopped) continue;
            if (probe === undefined) continue;
            if (probe && typeof probe === 'object') {
              const decision = evaluateProbeDecision(probe);
              if (decision.action === 'yield' || decision.action === 'defer') {
                rejectOtherScope(entry, target, probe.path || '');
                continue;
              }
              if (decision.action === 'takeover' && (decision.reason === 'authoritative_conv' || decision.reason === 'authoritative_iframe')) {
                installCode = buildRuntimeBundle(owner, scope, {
                  webPort,
                  forceTakeover: true,
                  takeoverReason: decision.reason,
                  expectedPrevOwner: probe.deckOwner,
                  expectedPath: probe.path || '',
                  scopeLeaseMs,
                }).code;
              }
              if (webPort > 0 && Array.isArray(probe.pluginPorts) && (decision.reason === 'stale_lease' || decision.reason === 'stale_foreign_iframe')) {
                const staleSet = getTargetStalePorts();
                for (const p of probe.pluginPorts) {
                  if (p !== webPort) staleSet.add(p);
                }
              }
            }
          }

          if (state?.owner !== owner || state.hash !== bundle.hash) {
            const installed = await evaluate(entry, installCode, target.id);
            if (isScopeConflict(installed)) { rejectOtherScope(entry, target); continue; }
            if (installed === 'superseded') return await supersede();
            if (!installed || stopped) continue;
            entry.lastPayload = '';
            entry.lastHeatmapSig = '';
            entry.lastSubagentPayload = '';
            entry.lastSubagentConvId = '';
            state = await evaluate(entry, `globalThis.__agyPrismDeck?.readState(${owner},${scopeArg})??null`, target.id);
          }
          if (isScopeConflict(state)) { rejectOtherScope(entry, target); continue; }
          if (state === 'superseded') return await supersede();
          if (state?.owner === owner) {
            if (state.versions) latestVersions = state.versions;
            if ('extReport' in state) latestExtReport = state.extReport;
            if (state.runtimeId != null && entry.lastRuntimeId !== state.runtimeId) {
              entry.lastPayload = '';
              entry.lastHeatmapSig = '';
              entry.lastSubagentPayload = '';
              entry.lastSubagentConvId = '';
              entry.lastRuntimeId = state.runtimeId;
            }
          }
          if (state?.owner === owner && (webPort > 0 || (scope !== 'local' && hasConversation))) {
            const rawPorts = Array.isArray(state.pluginIframePorts)
              ? [...new Set(state.pluginIframePorts.map(Number).filter(p => Number.isFinite(p) && p > 0))]
              : [];
            const targetStalePorts = staleForeignPortsByTarget.get(target.id);
            const activePorts = targetStalePorts
              ? rawPorts.filter(p => p === webPort || !targetStalePorts.has(p))
              : rawPorts;
            const uniquePort = activePorts.length === 1 ? activePorts[0] : 0;
            const iframeMatchesMe = webPort > 0 && uniquePort === webPort;
            const activeConvId = extractConvIdFromPath(state.path || '');
            const ownsActiveConvNow = Boolean(activeConvId && hasConversation && hasConversation(activeConvId));
            const iframeMatchesOther = webPort > 0 && uniquePort > 0 && uniquePort !== webPort && !ownsActiveConvNow;
            const targetRemoteScope = detectTargetRemoteScope(target.title);
            const unownedUnmarkedRemote = Boolean(
              scope !== 'local' && !targetRemoteScope && !iframeMatchesMe && activeConvId && hasConversation && !hasConversation(activeConvId),
            );
            if (iframeMatchesOther || unownedUnmarkedRemote) {
              await disposeOwnedRuntime(entry, target.id);
              rejectOtherScope(entry, target, state.path || '');
              continue;
            }
          }
          if (typeof options.updateSettings === 'function' && state?.owner === owner && state.pendingSettingsPatch) {
            const saved = options.updateSettings(state.pendingSettingsPatch);
            const savedPayload = JSON.stringify(saved);
            if (!stopped) {
              const ackArg = Number.isFinite(state.settingsPatchSeq) ? `${state.settingsPatchSeq}` : 'null';
              const appliedOpt = await evaluate(entry, `globalThis.__agyPrismDeck?.applyOptical(${savedPayload},${owner},${ackArg},${scopeArg})??false`, target.id);
              if (isScopeConflict(appliedOpt)) { rejectOtherScope(entry, target); continue; }
              if (appliedOpt === 'superseded') return await supersede();
              if (appliedOpt) entry.lastOpticalPayload = savedPayload;
            }
          } else if (typeof options.getPrefs === 'function' && state?.owner === owner) {
            const prefs = options.getPrefs();
            const prefsPayload = JSON.stringify(prefs);
            if ((state.needOpticalPrefs || entry.lastOpticalPayload !== prefsPayload) && !stopped) {
              const appliedOpt = await evaluate(entry, `globalThis.__agyPrismDeck?.applyOptical(${prefsPayload},${owner},null,${scopeArg})??false`, target.id);
              if (isScopeConflict(appliedOpt)) { rejectOtherScope(entry, target); continue; }
              if (appliedOpt === 'superseded') return await supersede();
              if (appliedOpt) entry.lastOpticalPayload = prefsPayload;
            }
          }
          if (typeof options.runUpdateAction === 'function' && state?.owner === owner && state.pendingUpdateAction) {
            const act = state.pendingUpdateAction;
            const updateKey = `${target.id}:${state.runtimeId ?? 0}:${act.seq}`;
            if (updateKey !== lastUpdateKeyByTarget.get(target.id)) {
              lastUpdateKeyByTarget.set(target.id, updateKey);
              void Promise.resolve(options.runUpdateAction(act)).catch(err => {
                logOnce('update action failed: ' + (err?.message || err));
              });
            }
            if (typeof options.getUpdateStatus === 'function' && !stopped) {
              const updPayload = JSON.stringify(options.getUpdateStatus());
              const ackArg = Number.isFinite(state.updateActionSeq) ? `${state.updateActionSeq}` : 'null';
              const appliedUpd = await evaluate(entry, `globalThis.__agyPrismDeck?.applyUpdateStatus(${updPayload},${owner},${ackArg},${scopeArg})??false`, target.id);
              if (isScopeConflict(appliedUpd)) { rejectOtherScope(entry, target); continue; }
              if (appliedUpd === 'superseded') return await supersede();
              if (appliedUpd) entry.lastUpdatePayload = updPayload;
            }
          } else if (typeof options.getUpdateStatus === 'function' && state?.owner === owner) {
            const updPayload = JSON.stringify(options.getUpdateStatus());
            if ((state.needUpdateStatus || entry.lastUpdatePayload !== updPayload) && !stopped) {
              const appliedUpd = await evaluate(entry, `globalThis.__agyPrismDeck?.applyUpdateStatus(${updPayload},${owner},null,${scopeArg})??false`, target.id);
              if (isScopeConflict(appliedUpd)) { rejectOtherScope(entry, target); continue; }
              if (appliedUpd === 'superseded') return await supersede();
              if (appliedUpd) entry.lastUpdatePayload = updPayload;
            }
          }
          if (typeof options.getDevState === 'function' && state?.owner === owner) {
            const devState = options.getDevState();
            const devPayload = JSON.stringify(devState);
            if ((state.needDevState || entry.lastDevPayload !== devPayload) && !stopped) {
              const appliedDev = await evaluate(entry, `globalThis.__agyPrismDeck?.applyDevConfig(${JSON.stringify(devState.config)},${JSON.stringify(devState.customCss || '')},${owner},${scopeArg})??false`, target.id);
              if (isScopeConflict(appliedDev)) { rejectOtherScope(entry, target); continue; }
              if (appliedDev === 'superseded') return await supersede();
              if (appliedDev) entry.lastDevPayload = devPayload;
            }
          }
          if (typeof options.getDevExtensions === 'function' && state?.owner === owner) {
            const extPayload = options.getDevExtensions();
            const extSig = String(extPayload?.hash || '');
            if ((state.needDevExt || entry.lastExtHash !== extSig) && !stopped) {
              const appliedExt = await evaluate(entry, `globalThis.__agyPrismDeck?.applyDevExtensions(${JSON.stringify(extPayload)},${owner},${scopeArg})??false`, target.id);
              if (isScopeConflict(appliedExt)) { rejectOtherScope(entry, target); continue; }
              if (appliedExt === 'superseded') return await supersede();
              if (appliedExt) {
                entry.lastExtHash = extSig;
                const nextState = await evaluate(entry, `globalThis.__agyPrismDeck?.readState(${owner},${scopeArg})??null`, target.id);
                if (nextState && typeof nextState === 'object') {
                  if (nextState.versions) latestVersions = nextState.versions;
                  if ('extReport' in nextState) latestExtReport = nextState.extReport;
                }
              }
            }
          }
          if (typeof options.getHeatmap === 'function' && state?.owner === owner && state.heatmapWantData) {
            const reqForceSeq = Number(state.heatmapForceSeq) || 0;
            const hm = await options.getHeatmap(!!state.heatmapForceRefresh);
            if (hm && !stopped) {
              const hmSig = `${hm.generatedAt || 0}:${hm.scanning ? 1 : 0}`;
              if (state.heatmapNeedsInitial || entry.lastHeatmapSig !== hmSig) {
                const appliedHm = await evaluate(entry, `globalThis.__agyPrismDeck?.applyHeatmap(${JSON.stringify(hm)},${owner},${scopeArg},${reqForceSeq})??false`, target.id);
                if (isScopeConflict(appliedHm)) { rejectOtherScope(entry, target); continue; }
                if (appliedHm === 'superseded') return await supersede();
                if (appliedHm) entry.lastHeatmapSig = hmSig;
              } else {
                const ackedHm = await evaluate(entry, `globalThis.__agyPrismDeck?.ackHeatmapPoll(${owner},${reqForceSeq},${Boolean(hm.scanning)},${scopeArg})??false`, target.id);
                if (isScopeConflict(ackedHm)) { rejectOtherScope(entry, target); continue; }
                if (ackedHm === 'superseded') return await supersede();
              }
            }
          }
          if (state?.owner !== owner || !state.path) continue;
          if (entry.lastPath && entry.lastPath !== state.path) {
            entry.lastPayload = '';
            entry.lastPath = '';
            entry.lastSubagentPayload = '';
            entry.lastSubagentConvId = '';
          }
          if (state.hasFooter === false) continue;
          const convId = extractConvIdFromPath(state.path);
          if (typeof state.footerModelText === 'string') {
            footerModelByTarget.set(target.id, {
              text: state.footerModelText,
              convId: convId ? convId.toLowerCase() : '',
              focused: Boolean(state.focused),
              updatedAt: Date.now(),
            });
          }
          const ownsConv = Boolean(convId && hasConversation && hasConversation(convId));
          const data = await inspect(convId, true);
          if (!data || data.error || stopped) continue;
          const payload = JSON.stringify(data);
          if (state.needsData || entry.lastPayload !== payload || entry.lastPath !== state.path) {
            const applied = await evaluate(entry, `globalThis.__agyPrismDeck?.apply(${payload},${JSON.stringify(state.path)},${owner},${scopeArg},${ownsConv})??false`, target.id);
            if (isScopeConflict(applied)) { rejectOtherScope(entry, target); continue; }
            if (applied === 'superseded') return await supersede();
            if (applied) { entry.lastPayload = payload; entry.lastPath = state.path; }
            else entry.lastPayload = '';
          }
          const subPaneId = typeof state.subagentPaneConvId === 'string' ? state.subagentPaneConvId : '';
          if (state.hasSubagentFooter && subPaneId && !stopped) {
            const subData = await inspect(subPaneId, true, { trackActive: false });
            if (subData && !subData.error && !stopped) {
              const subPayload = JSON.stringify(subData);
              if (entry.lastSubagentPayload !== subPayload || entry.lastSubagentConvId !== subPaneId) {
                const appliedSub = await evaluate(entry, `globalThis.__agyPrismDeck?.applySubagent(${subPayload},${JSON.stringify(subPaneId)},${JSON.stringify(state.path)},${owner},${scopeArg})??false`, target.id);
                if (isScopeConflict(appliedSub)) { rejectOtherScope(entry, target); continue; }
                if (appliedSub === 'superseded') return await supersede();
                if (appliedSub) { entry.lastSubagentPayload = subPayload; entry.lastSubagentConvId = subPaneId; }
                else { entry.lastSubagentPayload = ''; entry.lastSubagentConvId = ''; }
              }
            }
          } else {
            entry.lastSubagentPayload = '';
            entry.lastSubagentConvId = '';
          }
          rejectedTargets.delete(target.id);
          lastErr = '';
        } catch (error) {
          const entry = sockets.get(target.id);
          if (entry) retire(entry, target.id);
          logOnce('page ' + target.id + ': ' + error.message);
        }
      }
    } finally {
      busy = false;
      if (tickPromise === run) tickPromise = null;
    }
    })();
    tickPromise = run;
    return run;
  };
  const reinject = async () => {
    if (stopped) return { ok: false, reason: 'stopped' };
    if (tickPromise) {
      await Promise.race([tickPromise, new Promise(r => setTimeout(r, 3000))]).catch(() => {});
    }
    if (stopped) return { ok: false, reason: 'stopped' };
    await Promise.all([...sockets].map(async ([id, entry]) => {
      try { await evaluate(entry, `globalThis.__agyPrismDeck?.owner===${owner}&&(!globalThis.__agyPrismDeck.scope||globalThis.__agyPrismDeck.scope===${scopeArg})&&globalThis.__agyPrismDeck.dispose()`, id); }
      catch {}
      entry.lastPayload = '';
      entry.lastPath = '';
      entry.lastSubagentPayload = '';
      entry.lastSubagentConvId = '';
      entry.lastOpticalPayload = '';
      entry.lastUpdatePayload = '';
      entry.lastDevPayload = '';
      entry.lastExtHash = '';
    }));
    lastListAt = 0;
    await tick();
    return { ok: true, connectedTargets: sockets.size };
  };
  const diagnostics = () => ({
    cdpState,
    scope,
    port: latestPort,
    connectedTargets: sockets.size,
    totalPages: cachedPages.length,
    lastErr,
    versions: latestVersions,
    extReport: latestExtReport,
  });
  const navigateToConversation = async (convId, sourceConvId = '') => {
    if (stopped || typeof convId !== 'string') return false;
    const id = convId.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return false;
    const src = typeof sourceConvId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sourceConvId.trim())
      ? sourceConvId.trim().toLowerCase()
      : '';
    const liveSockets = [...sockets].filter(([, entry]) => !entry.closed && entry.ws.readyState === 1);
    if (liveSockets.length === 0) return false;

    const probed = await Promise.all(liveSockets.map(async ([targetId, entry]) => {
      const info = await evaluate(
        entry,
        `(() => ({ path: String(location.pathname || ''), focused: typeof document.hasFocus === 'function' ? Boolean(document.hasFocus()) : false, hasDeck: Boolean(globalThis.__agyPrismDeck), scope: globalThis.__agyPrismDeck?.scope || '' }))()`,
        targetId,
      );
      return { targetId, entry, info };
    }));
    const ready = probed.filter(p => p.info && p.info.hasDeck && (!p.info.scope || p.info.scope === scope));
    if (ready.length === 0) return false;

    let chosen = null;
    if (src) {
      const matching = ready.filter(p => String(p.info.path || '').toLowerCase() === `/c/${src}`);
      if (matching.length === 1) chosen = matching[0];
      else if (matching.length > 1) chosen = matching.find(p => p.info.focused) || null;
      if (!chosen) return false;
    } else if (ready.length === 1) {
      chosen = ready[0];
    } else {
      const focused = ready.filter(p => p.info.focused);
      if (focused.length === 1) chosen = focused[0];
      else return false;
    }

    const expectedPath = src ? (`/c/${src}`) : String(chosen.info.path || '').toLowerCase();
    const ok = await evaluate(
      chosen.entry,
      `(() => { const d = globalThis.__agyPrismDeck; if (!d || d.owner !== ${owner} || (d.scope && d.scope !== ${scopeArg})) return false; if (String(location.pathname || '').toLowerCase() !== ${JSON.stringify(expectedPath)}) return false; return Boolean(d.navigateToConversation?.(${JSON.stringify(id)})); })()`,
      chosen.targetId,
    );
    return Boolean(ok);
  };
  const selectedModelText = (requestedConvId = '') => {
    const req = typeof requestedConvId === 'string' ? requestedConvId.trim().toLowerCase() : '';
    const entries = [...footerModelByTarget.values()];
    if (entries.length === 0) return '';
    const pickBest = (list) => {
      if (!list.length) return null;
      list.sort((a, b) => (Number(b.focused) - Number(a.focused)) || (b.updatedAt - a.updatedAt));
      return list[0];
    };
    if (req) {
      const exact = pickBest(entries.filter(e => e.convId === req));
      if (exact) return exact.text;
    }
    const best = pickBest(entries.filter(e => e.text)) || pickBest(entries);
    return best ? best.text : '';
  };
  const timer = setInterval(tick, INTERVAL_MS);
  console.log('[deck] injector started, scope:', scope, 'port file:', options.portFile || PORT_FILE);
  return { tick, stop, reinject, diagnostics, navigateToConversation, status: () => cdpState, selectedModelText };
}
}
