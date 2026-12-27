#!/usr/bin/env node
// One-click Antigravity Desktop host DOM selector self-check tool.
// Connects to the running Antigravity CDP endpoint via DevToolsActivePort and
// reports match counts for every selector in HOST_SELECTORS.
// Pure dev diagnostic tool (Node 24+, zero dependencies, zero runtime bundle impact).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOST_SELECTORS, HOST_SELECTORS_VERSION } from '../agy-prism-ui/sidecars/agy_prism_ui/host_selectors.mjs';
import { resolveCdpPortFile } from '../agy-prism-ui/sidecars/agy_prism_ui/wsl_env.mjs';

export const CORE_SELECTOR_KEYS = Object.freeze([
  'insetShell',
  'sidebarNavItems',
  'sidebarPluginAnchors',
  'newConversationBtn',
  'composerSurface',
  'composerCard',
  'composerFooterLeft',
]);

export function getSelectorEntries(registry = HOST_SELECTORS) {
  return Object.entries(registry).filter(([key, val]) => key !== 'version' && typeof val === 'string');
}

export function buildSelectorProbeExpression(registry = HOST_SELECTORS) {
  const entries = getSelectorEntries(registry);
  return `(() => {
    const entries = ${JSON.stringify(entries)};
    const results = {};
    for (const [key, selector] of entries) {
      try {
        const nodes = document.querySelectorAll(selector);
        const first = nodes[0] || null;
        results[key] = {
          selector,
          count: nodes.length,
          sample: first
            ? String(first.tagName || '').toLowerCase()
              + (first.id ? '#' + first.id : '')
              + (first.getAttribute?.('data-testid') ? '[data-testid="' + first.getAttribute('data-testid') + '"]' : '')
            : '',
          error: null,
        };
      } catch (err) {
        results[key] = {
          selector,
          count: -1,
          sample: '',
          error: String(err?.message || err),
        };
      }
    }
    return {
      url: String(location.href || ''),
      pathname: String(location.pathname || ''),
      title: String(document.title || ''),
      results,
    };
  })()`;
}

export function evaluateViaCdp(wsUrl, expression, { WebSocketImpl = globalThis.WebSocket, timeoutMs = 4000 } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    let ws;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws?.close(); } catch {}
      fn(val);
    };
    const timer = setTimeout(() => finish(rejectPromise, new Error(`CDP evaluation timed out (${timeoutMs}ms)`)), timeoutMs);
    try {
      ws = new WebSocketImpl(wsUrl);
    } catch (err) {
      finish(rejectPromise, err);
      return;
    }
    ws.onopen = () => {
      try {
        ws.send(JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, returnByValue: true },
        }));
      } catch (err) {
        finish(rejectPromise, err);
      }
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || ''));
        if (msg.id !== 1) return;
        if (msg.error) {
          finish(rejectPromise, new Error(msg.error.message || 'CDP protocol error'));
          return;
        }
        if (msg.result?.exceptionDetails) {
          finish(rejectPromise, new Error(msg.result.exceptionDetails.text || 'Page evaluation exception'));
          return;
        }
        finish(resolvePromise, msg.result?.result?.value ?? null);
      } catch (err) {
        finish(rejectPromise, err);
      }
    };
    ws.onerror = () => finish(rejectPromise, new Error('CDP WebSocket error'));
    ws.onclose = () => finish(rejectPromise, new Error('CDP WebSocket closed before response'));
  });
}

export async function inspectHostSelectors(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const WebSocketImpl = options.WebSocketImpl || globalThis.WebSocket;
  const readFileImpl = options.readFileImpl || readFileSync;
  const resolvePortFileFn = options.resolvePortFileFn || resolveCdpPortFile;
  const registry = options.registry || HOST_SELECTORS;
  const allTargets = Boolean(options.allTargets);

  let port = options.port ? String(options.port).trim() : '';
  let portSource = options.port ? 'cli-port' : 'native';
  let portFile = options.portFile || '';

  if (!port) {
    if (!portFile) {
      const info = await resolvePortFileFn();
      portFile = info?.path || '';
      portSource = info?.source || 'native';
    } else {
      portSource = 'cli-port-file';
    }
    if (!portFile) {
      throw new Error('DevToolsActivePort path could not be resolved.');
    }
    const raw = readFileImpl(portFile, 'utf8');
    port = String(raw || '').split(/\r?\n/)[0].trim();
    if (!/^\d+$/.test(port)) {
      throw new Error(`Invalid port in ${portFile}: ${JSON.stringify(port)}`);
    }
  }

  const listUrl = `http://127.0.0.1:${port}/json/list`;
  const res = await fetchImpl(listUrl, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) {
    throw new Error(`GET ${listUrl} failed with HTTP ${res.status}`);
  }
  const rawTargets = await res.json();
  const pageTargets = (Array.isArray(rawTargets) ? rawTargets : []).filter(
    (t) => t && t.type === 'page' && t.webSocketDebuggerUrl
      && (allTargets || /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+\//.test(t.url || '')),
  );

  const expr = buildSelectorProbeExpression(registry);
  const targets = [];
  for (const target of pageTargets) {
    try {
      const probe = await evaluateViaCdp(target.webSocketDebuggerUrl, expr, { WebSocketImpl });
      if (!probe || typeof probe !== 'object' || !probe.results || typeof probe.results !== 'object') {
        throw new Error('CDP probe returned empty or invalid result');
      }
      targets.push({
        id: target.id || '',
        title: probe.title || target.title || '',
        url: probe.url || target.url || '',
        pathname: probe.pathname || '',
        results: probe.results,
        error: null,
      });
    } catch (err) {
      targets.push({
        id: target.id || '',
        title: target.title || '',
        url: target.url || '',
        pathname: '',
        results: {},
        error: String(err?.message || err),
      });
    }
  }

  return {
    version: registry.version ?? HOST_SELECTORS_VERSION,
    port: Number(port),
    portSource,
    portFile,
    targets,
  };
}

export function evaluateReportStatus(report, registry = HOST_SELECTORS) {
  const targets = Array.isArray(report?.targets) ? report.targets : [];
  if (targets.length === 0) {
    return { ok: false, exitCode: 2, reason: 'no_targets', missingCore: [], invalidKeys: [], targetErrors: 0 };
  }
  const coreSet = new Set(CORE_SELECTOR_KEYS);
  const expectedKeys = getSelectorEntries(registry).map(([k]) => k);
  const missingCore = [];
  const invalidKeys = [];
  let targetErrors = 0;

  for (const target of targets) {
    if (target.error || !target.results || typeof target.results !== 'object') {
      targetErrors += 1;
      continue;
    }
    const keys = new Set([...expectedKeys, ...Object.keys(target.results)]);
    for (const key of keys) {
      const item = target.results[key];
      if (!item || typeof item !== 'object') {
        if (coreSet.has(key)) missingCore.push(key);
        continue;
      }
      if (item.error) invalidKeys.push(key);
      else if (coreSet.has(key) && !(Number(item.count) > 0)) missingCore.push(key);
    }
  }

  const ok = targetErrors === 0 && invalidKeys.length === 0 && missingCore.length === 0;
  return {
    ok,
    exitCode: ok ? 0 : 2,
    reason: ok ? 'ok' : targetErrors > 0 ? 'target_error' : invalidKeys.length > 0 ? 'invalid_selector' : 'missing_core',
    missingCore: [...new Set(missingCore)],
    invalidKeys: [...new Set(invalidKeys)],
    targetErrors,
  };
}

export function formatSelectorReport(report, registry = HOST_SELECTORS) {
  const coreSet = new Set(CORE_SELECTOR_KEYS);
  const expectedEntries = getSelectorEntries(registry);
  const lines = [
    `Agy Prism UI — HOST_SELECTORS Self-Check (hash: ${report.version})`,
    `CDP port: ${report.port} (${report.portSource}${report.portFile ? ` · ${report.portFile}` : ''})`,
    `Matched page targets: ${report.targets.length}`,
  ];
  if (report.targets.length === 0) {
    lines.push('  No Antigravity page targets found. Open an Antigravity window or pass --all-targets.');
    return lines.join('\n');
  }

  for (const [idx, target] of report.targets.entries()) {
    lines.push('');
    lines.push(`[Target ${idx + 1}] ${target.title || '(untitled)'} (${target.pathname || target.url})`);
    if (target.error || !target.results || typeof target.results !== 'object') {
      lines.push(`  ERROR: ${target.error || 'Missing selector probe results'}`);
      continue;
    }
    const seen = new Set();
    const orderedEntries = [];
    for (const [key, defaultSel] of expectedEntries) {
      seen.add(key);
      orderedEntries.push([key, target.results[key] || { selector: defaultSel, count: 0, sample: '', error: null }]);
    }
    for (const [key, item] of Object.entries(target.results)) {
      if (!seen.has(key)) orderedEntries.push([key, item]);
    }

    const missingCore = [];
    for (const [key, item] of orderedEntries) {
      const isCore = coreSet.has(key);
      const count = Number.isFinite(item?.count) ? item.count : -1;
      const status = item?.error
        ? 'INVALID'
        : count > 0
          ? 'OK'
          : isCore
            ? 'MISSING'
            : '0 (opt)';
      if (status === 'MISSING' || status === 'INVALID') missingCore.push(key);
      const sample = item?.sample ? `  [${item.sample}]` : '';
      const errNote = item?.error ? `  ERR: ${item.error}` : '';
      lines.push(`  ${status.padEnd(7)} ${String(count).padStart(4)}  ${key.padEnd(22)} ${item?.selector || ''}${sample}${errNote}`);
    }
    lines.push(
      missingCore.length > 0
        ? `  Summary: ${missingCore.length} core selector(s) missing/invalid: ${missingCore.join(', ')}`
        : '  Summary: All core structural selectors matched.',
    );
  }
  return lines.join('\n');
}

function parseCliArgs(argv = []) {
  const opts = { json: false, allTargets: false, help: false, port: '', portFile: '' };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') opts.json = true;
    else if (arg === '--all-targets') opts.allTargets = true;
    else if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--port' && argv[i + 1]) opts.port = argv[++i];
    else if (arg === '--port-file' && argv[i + 1]) opts.portFile = argv[++i];
  }
  return opts;
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log([
      'Usage: node scripts/check-host-selectors.mjs [options]',
      '',
      'Options:',
      '  --port <number>      Connect directly to a local CDP port',
      '  --port-file <path>   Override DevToolsActivePort file path',
      '  --all-targets        Inspect all page targets (not only loopback URLs)',
      '  --json               Output machine-readable JSON report',
      '  -h, --help           Show this help message',
    ].join('\n'));
    process.exit(0);
  }
  inspectHostSelectors(opts)
    .then((report) => {
      if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatSelectorReport(report));
      }
      const status = evaluateReportStatus(report);
      process.exit(status.exitCode);
    })
    .catch((err) => {
      console.error(`[check-host-selectors] ${err?.message || err}`);
      process.exit(1);
    });
}
