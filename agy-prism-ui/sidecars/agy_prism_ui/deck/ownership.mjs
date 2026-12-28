// Cross-scope target filtering, page ownership probe, and deterministic lease arbitration.
import { normalizeScope } from '../wsl_env.mjs';
import { SCOPE_LEASE_MS } from './constants.mjs';

export function detectTargetRemoteScope(title = '') {
  const raw = String(title || '');
  if (!raw) return null;
  // Prioritize explicit bracketed remote badges (e.g. "(WSL: Ubuntu-24.04)", "[WSL: My - Lab]", "(SSH: devbox)").
  // Scan all bracketed matches and use the last one so a project name earlier in the title cannot shadow the host badge.
  let lastBracketed = null;
  const bracketRe = /(?:\((WSL|SSH):\s*([^)\r\n]+)\)|\[(WSL|SSH):\s*([^\]\r\n]+)\])/gi;
  let m;
  while ((m = bracketRe.exec(raw)) !== null) {
    const kind = (m[1] || m[3] || '').toLowerCase();
    const target = (m[2] || m[4] || '').trim().toLowerCase();
    if (kind && target) lastBracketed = `${kind}:${target}`;
  }
  if (lastBracketed) return lastBracketed;

  // Fallback for unbracketed leading/pipe-delimited host prefixes (e.g. "WSL: Ubuntu-24.04 - Antigravity").
  const prefixMatch = /(?:^|\|\s*)(WSL|SSH):\s*([^)\]|\r\n]+?)(?=\s+-\s+|\s*\||$)/i.exec(raw);
  if (prefixMatch?.[1] && prefixMatch?.[2]) {
    return `${prefixMatch[1].toLowerCase()}:${prefixMatch[2].trim().toLowerCase()}`;
  }
  return null;
}

export function filterTargetsForScope(targets = [], scope = 'local') {
  const loopback = targets.filter(
    t => t && t.type === 'page' && /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//.test(t.url || '') && t.webSocketDebuggerUrl,
  );
  const normScope = normalizeScope(scope);
  if (normScope === 'local') {
    return loopback.filter(t => !detectTargetRemoteScope(t.title));
  }
  if (normScope === 'wsl' || normScope.startsWith('wsl:')) {
    const exact = loopback.filter(t => {
      const remote = detectTargetRemoteScope(t.title);
      if (normScope === 'wsl') return Boolean(remote && remote.startsWith('wsl:'));
      return remote === normScope;
    });
    if (exact.length > 0) return exact;
    // Only fall back to an unmarked single window when NO other Antigravity pages exist.
    return loopback.length === 1 && !detectTargetRemoteScope(loopback[0].title) ? loopback : [];
  }
  return [];
}

const CONV_PATH_UUID_RE = /\/c\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

export function extractConvIdFromPath(path = '') {
  const m = CONV_PATH_UUID_RE.exec(String(path || ''));
  return m ? m[1].toLowerCase() : '';
}

export const PAGE_OWNERSHIP_PROBE_EXPR = `(() => {
  const d = globalThis.__agyPrismDeck;
  const visiblePorts = [];
  const allPorts = [];
  for (const f of document.querySelectorAll('iframe[src^="plugin://agy-prism-ui--agy_prism_ui-"]')) {
    const m = /^plugin:\\/\\/agy-prism-ui--agy_prism_ui-(\\d+)\\//i.exec(f.getAttribute('src') || f.src || '');
    if (!m) continue;
    const p = Number(m[1]);
    if (!allPorts.includes(p)) allPorts.push(p);
    const hidden = Boolean(f.hidden || f.getAttribute?.('aria-hidden') === 'true' || f.style?.display === 'none' || f.closest?.('[hidden], [aria-hidden="true"]'));
    if (!hidden && !visiblePorts.includes(p)) visiblePorts.push(p);
  }
  const pluginPorts = visiblePorts.length > 0 ? visiblePorts : allPorts;
  const hasDeck = Boolean(d);
  const deckScope = d?.scope || '';
  const deckOwner = typeof d?.owner === 'number' ? d.owner : 0;
  let deckHasLease = typeof d?.lastPingAt === 'number';
  let deckLeaseAgeMs = deckHasLease ? (Date.now() - d.lastPingAt) : null;
  if (hasDeck && !deckHasLease && typeof d?.readState === 'function') {
    if (!d.__agyLegacyWatch) {
      const origReadState = d.readState;
      d.__agyLegacyWatch = true;
      d.__agyLegacyObservedAt = Date.now();
      d.__agyLegacyPingAt = 0;
      d.readState = function(c, cs) {
        if (c === d.owner && (!cs || cs === d.scope)) d.__agyLegacyPingAt = Date.now();
        return origReadState.apply(this, arguments);
      };
    }
    const legacyTs = Math.max(d.__agyLegacyObservedAt || 0, d.__agyLegacyPingAt || 0);
    if (legacyTs > 0) {
      deckHasLease = true;
      deckLeaseAgeMs = Date.now() - legacyTs;
    }
  }
  const deckOwnsActiveConv = Boolean(d?.ownsActiveConv);
  const deckWebPort = typeof d?.webPort === 'number' ? d.webPort : 0;
  return {
    path: String(location.pathname || ''),
    title: String(document.title || ''),
    pluginPorts,
    hasDeck,
    deckScope,
    deckOwner,
    deckHasLease,
    deckLeaseAgeMs,
    deckOwnsActiveConv,
    deckWebPort,
  };
})()`;

export function evaluatePageOwnership(probe, {
  scope = 'local',
  webPort = 0,
  targetTitle = '',
  hasConversation = null,
  scopeLeaseMs = SCOPE_LEASE_MS,
  staleForeignPorts = null,
} = {}) {
  const normScope = normalizeScope(scope);
  const port = Number(webPort) || 0;
  const rawPorts = Array.isArray(probe?.pluginPorts) ? [...new Set(probe.pluginPorts.map(Number).filter(p => Number.isFinite(p) && p > 0))] : [];
  const activePorts = staleForeignPorts
    ? rawPorts.filter(p => p === port || !staleForeignPorts.has(p))
    : rawPorts;
  // Only treat an iframe as authoritative when a single unambiguous active plugin port is present.
  const uniquePort = activePorts.length === 1 ? activePorts[0] : 0;
  const iframeMatchesMe = port > 0 && uniquePort === port;
  const iframeMatchesOther = port > 0 && uniquePort > 0 && uniquePort !== port;
  const path = typeof probe?.path === 'string' ? probe.path : '';
  const convId = extractConvIdFromPath(path);
  const myConvOwned = convId && typeof hasConversation === 'function' ? Boolean(hasConversation(convId)) : null;
  const targetRemoteScope = detectTargetRemoteScope(probe?.title || targetTitle || '');
  const deckScope = probe?.deckScope ? normalizeScope(probe.deckScope) : '';
  const hasOtherDeck = Boolean(probe?.hasDeck && deckScope && deckScope !== normScope);
  const otherDeckStale = Boolean(hasOtherDeck && probe.deckHasLease && typeof probe.deckLeaseAgeMs === 'number' && probe.deckLeaseAgeMs > scopeLeaseMs);
  const foreignPort = iframeMatchesOther ? uniquePort : 0;

  if (iframeMatchesOther && !(hasOtherDeck && otherDeckStale) && !(myConvOwned === true && (!hasOtherDeck || !probe.deckOwnsActiveConv))) {
    return { action: 'yield', reason: 'foreign_iframe', convId, myConvOwned, foreignPort };
  }
  if (normScope !== 'local' && !targetRemoteScope && !iframeMatchesMe && convId && myConvOwned === false) {
    return { action: 'yield', reason: 'unowned_conv_unmarked_remote', convId, myConvOwned, foreignPort };
  }
  if (hasOtherDeck) {
    if (otherDeckStale) {
      return { action: 'takeover', reason: iframeMatchesOther ? 'stale_foreign_iframe' : 'stale_lease', convId, myConvOwned, foreignPort };
    }
    // Global precedence: a live deck serving an owned conversation DB cannot be stolen by an iframe.
    if (probe.deckOwnsActiveConv) {
      return { action: 'defer', reason: 'live_other_scope', convId, myConvOwned, foreignPort };
    }
    if (myConvOwned === true) {
      return { action: 'takeover', reason: 'authoritative_conv', convId, myConvOwned, foreignPort };
    }
    if (iframeMatchesMe && myConvOwned !== false) {
      return { action: 'takeover', reason: 'authoritative_iframe', convId, myConvOwned, foreignPort };
    }
    return { action: 'defer', reason: 'live_other_scope', convId, myConvOwned, foreignPort };
  }
  return { action: 'claim', reason: 'eligible', convId, myConvOwned, foreignPort };
}
