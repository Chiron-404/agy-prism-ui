import { DatabaseSync } from 'node:sqlite';
import { readdirSync, statSync, existsSync, realpathSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDeckInjector } from './deck_injector.mjs';
import { createSettingsStore, DEFAULT_SETTINGS } from './settings.mjs';
import { createPresentation, getPresentationScript } from './ui.mjs';
import { summarizeGeneration, summarizeTurnSpeed } from './metrics.mjs';
import { classifyRequestError } from './errors.mjs';
import { createSqliteSnapshotCache } from './sqlite_cache.mjs';
import { startSelfReloadWatcher } from './reload.mjs';
import { summarizeTurnMetrics } from './turn_metrics.mjs';
import { summarizeConversationHistory, requestBoundaryStep } from './history.mjs';
import { summarizeStepModelState } from './model_routing.mjs';
import { parseSubagentMeta, extractSpawnedSubagents, readSubagentSummary, collectSubagentTree, isValidUuid } from './subagents.mjs';
import { installAsyncHostRoutes, installEpipeGuard } from './host_bridge.mjs';
import { createHeatmapAggregator } from './heatmap.mjs';
import { getHeatmapRendererScript } from './heatmap_ui.mjs';
import { createUpdater } from './updater.mjs';
import { buildAiDevPrompt, createDevStore } from './dev_config.mjs';
import { buildDevConsoleMarkup, buildDevConsoleStyles, createExtensionManager, getDevConsoleClientScript, sanitizeDiagnostics } from './dev_console.mjs';
import { createQuotaPoller, startConversationActivityWatcher } from './quota_poller.mjs';
import { debugCatch } from './debug.mjs';
import { createSidebarView } from './views/sidebar_view.mjs';
import { createHeatmapPage } from './views/heatmap_page.mjs';

/**
 * @typedef {Object} QuotaBucket
 * @property {string} [window]
 * @property {string} [displayName]
 * @property {number|null} [remainingFraction]
 * @property {string} [resetTime]
 *
 * @typedef {Object} QuotaGroup
 * @property {string} [displayName]
 * @property {string} [description]
 * @property {QuotaBucket[]} [buckets]
 *
 * @typedef {Object} ContextSnapshot
 * @property {string} uiVersion
 * @property {string} conversationId
 * @property {Record<string, unknown>|null} turnSpeed
 * @property {Record<string, unknown>|null} turnMetrics
 * @property {Record<string, unknown>|null} history
 * @property {Record<string, unknown>|null} stepModel
 * @property {import('./subagents.mjs').SubagentMeta|null} subagentMeta
 * @property {import('./subagents.mjs').SubagentTree|null} subagents
 * @property {string} latestModelId
 * @property {string} latestModelName
 * @property {import('./heatmap.mjs').CacheDecayEstimate|null} cacheEstimate
 * @property {{ kind: string, diagnostic?: string }} requestError
 * @property {number|null} requestErrorStepIndex
 * @property {number} totalRequestCount
 * @property {boolean} hasActiveStep
 * @property {Record<string, unknown>|null} generation
 * @property {import('./settings.mjs').PrismSettings} prefs
 * @property {number} cachedIn
 * @property {number} uncachedIn
 * @property {number} contextTokens
 * @property {number} maxContextTokens
 * @property {number} compactionThresholdTokens
 * @property {number} lastStepEpochMs
 * @property {number} turn0Tokens
 * @property {number} totalOutputTokens
 * @property {number} totalThinkingTokens
 * @property {QuotaGroup[]} [quotaGroups]
 * @property {boolean} [cloudPaygo]
 * @property {string} [deckCdp]
 * @property {string} [composerModelText]
 */

const settingsStore = createSettingsStore();
const devStore = createDevStore();
const extManager = createExtensionManager(undefined, devStore);
const presentation = createPresentation();
const heatmapAggregator = createHeatmapAggregator();
const SIDECAR_DIR = dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = resolve(SIDECAR_DIR, '../..');
const STARTED_AT = Date.now();
let extReloadNonce = 0;
let latestConvId = '';

function readCurrentPluginVersion() {
  try {
    const manifest = JSON.parse(readFileSync(join(PLUGIN_DIR, 'plugin.json'), 'utf8'));
    if (manifest?.version) return String(manifest.version);
  } catch (err) {
    debugCatch('server', 'read_plugin_version', err);
  }
  return '0.0.0';
}

const CONV_DIR = join(homedir(), '.gemini', 'antigravity', 'conversations');

let lsConnFailures = 0;
let lastKnownCloudPaygo = false;

async function loadQuotaFromLs() {
  const lsAddr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!lsAddr || !csrf) return { ok: true, skipped: true };
  const request = method => fetch(`http://${lsAddr}/exa.language_server_pb.LanguageServerService/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-codeium-csrf-token': csrf },
    body: '{}',
    signal: AbortSignal.timeout(3000),
  });
  try {
    const res = await request('RetrieveUserQuotaSummary');
    lsConnFailures = 0;
    if (!res.ok) return { ok: false };
    const data = await res.json();
    const groups = data?.response?.groups ?? data?.groups;
    const quotaGroups = Array.isArray(groups) ? groups : [];
    let cloudPaygo = false;
    if (quotaGroups.length === 0) {
      // A missing summary alone is not a billing-mode signal. The local user
      // status identifies Cloud pay-as-you-go separately from subscriptions.
      cloudPaygo = lastKnownCloudPaygo;
      try {
        const status = await request('GetUserStatus');
        if (status.ok) cloudPaygo = (await status.json())?.userStatus?.userTier?.id === 'agy-business-paygo-tier';
      } catch (err) {
        debugCatch('server', 'ls_user_status', err);
      } // Optional detection must not restart the sidecar.
    }
    lastKnownCloudPaygo = cloudPaygo;
    return { ok: true, quota: { quotaGroups, cloudPaygo } };
  } catch (err) {
    debugCatch('server', 'ls_quota_rpc', err);
    lsConnFailures++;
    if (lsConnFailures >= 2) {
      process.exit(0);
    }
    return { ok: false };
  }
}

const quotaPoller = createQuotaPoller(loadQuotaFromLs);

function fetchQuota(signals) {
  return quotaPoller.getQuota(signals);
}

function readVarint(buf, offset) {
  let val = 0n;
  let shift = 0n;
  let i = offset;
  while (i < buf.length && shift <= 63n) {
    const b = buf[i++];
    val |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) {
      return [Number(val), i];
    }
    shift += 7n;
  }
  return [null, buf.length];
}

function parsePbMap(buf) {
  const fields = new Map();
  let i = 0;
  while (i < buf.length) {
    try {
      const [tag, nextI] = readVarint(buf, i);
      if (tag === null || nextI <= i) break;
      i = nextI;
      const fn = tag >>> 3;
      const wt = tag & 7;
      if (fn === 0) break;
      if (!fields.has(fn)) fields.set(fn, []);
      if (wt === 0) {
        const [val, nI] = readVarint(buf, i);
        if (val === null || nI <= i) break;
        i = nI;
        fields.get(fn).push(val);
      } else if (wt === 2) {
        const [len, nI] = readVarint(buf, i);
        if (len === null || nI <= i) break;
        i = nI;
        if (len < 0 || i + len > buf.length) break;
        fields.get(fn).push(buf.subarray(i, i + len));
        i += len;
      } else if (wt === 5) {
        if (i + 4 > buf.length) break;
        fields.get(fn).push(buf.subarray(i, i + 4));
        i += 4;
      } else if (wt === 1) {
        if (i + 8 > buf.length) break;
        fields.get(fn).push(buf.subarray(i, i + 8));
        i += 8;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return fields;
}

function recordedTokenUsage(fields, confirmedZero = false) {
  const reported = confirmedZero || [2, 3, 5, 9, 10].some(key => fields.has(key));
  const value = key => fields.get(key)?.[0] || 0;
  const splitMatches = value(3) === value(9) + value(10);
  return {
    read: reported ? value(2) + value(5) : null,
    cachedRead: reported ? value(5) : null,
    uncachedRead: reported ? value(2) : null,
    write: reported && splitMatches ? value(10) : null,
    thinking: reported && splitMatches ? value(9) : null,
  };
}

function resolveModelContextTokens(modelId = '', modelName = '', compactionThresholdTokens = 0, usedClaude = false) {
  const tag = `${modelId} ${modelName}`.toLowerCase();
  if (tag.includes('gemini')) return 1_000_000;
  if (tag.includes('claude') || usedClaude) {
    return compactionThresholdTokens > 200_000 ? 1_000_000 : (compactionThresholdTokens || 200_000);
  }
  if (tag.includes('gpt-5') || tag.includes('codex')) {
    return Math.max(400_000, compactionThresholdTokens);
  }
  if (compactionThresholdTokens === 512_000 || compactionThresholdTokens === 840_000) {
    return 1_000_000;
  }
  return compactionThresholdTokens;
}

function parseGenRow(idx, data, includeTurnMetrics = true) {
  if (!data || !Buffer.isBuffer(data)) data = Buffer.from(data || []);
  const top = parsePbMap(data);
  if (!top.has(1) || !Buffer.isBuffer(top.get(1)[0])) return null;
  const stepIndices = [];
  for (const value of top.get(2) || []) {
    if (typeof value === 'number') stepIndices.push(value);
    else if (Buffer.isBuffer(value)) for (let offset = 0; offset < value.length;) {
      const [idx, next] = readVarint(value, offset);
      if (idx === null || next <= offset) break;
      stepIndices.push(idx);
      offset = next;
    }
  }
  const m1 = parsePbMap(top.get(1)[0]);
  const usageBuf = m1.has(4) && Buffer.isBuffer(m1.get(4)[0]) ? m1.get(4)[0] : Buffer.alloc(0);
  const usage = parsePbMap(usageBuf);

  const uncachedIn = usage.has(2) ? usage.get(2)[0] : 0;
  const cachedIn = usage.has(5) ? usage.get(5)[0] : 0;
  const thinkTokens = usage.has(9) ? usage.get(9)[0] : 0;
  const outTokens = usage.has(10) ? usage.get(10)[0] : 0;
  const contextTokens = uncachedIn + cachedIn;
  const duration = field => {
    if (!m1.has(field)) return null;
    const fields = parsePbMap(m1.get(field)[0]);
    return (fields.get(1)?.[0] || 0) + (fields.get(2)?.[0] || 0) / 1e9;
  };
  const ttft = duration(11);
  const streaming = duration(12);
  // Verified against the installed ChatModelMetadata/RetryInfo descriptors and
  // 11 real RPC retry errors: ChatModelMetadata.retry_infos=17, RetryInfo.error=3.
  // Read the FINAL retry only; an earlier failed attempt must not survive success.
  const lastRetry = m1.get(17)?.at(-1);
  const retryError = lastRetry ? parsePbMap(lastRetry).get(3)?.[0] : null;
  const requestError = classifyRequestError(Buffer.isBuffer(retryError) ? retryError.toString('utf8') : '');
  // Proto usage.3 is TOTAL output; usage.9 and .10 are thinking and reply.
  // Missing usage/preflight rows must not become a fake zero-token result.
  const hasOutput = m1.has(4) && (usage.has(3) || (ttft !== null && streaming !== null));
  const retries = m1.get(17) || [];
  const rawRetry = m1.get(14)?.[0] || 0;
  const safeRetry = Number.isFinite(rawRetry) && rawRetry > 0 ? Math.min(rawRetry, 32) : 0;
  const hasAttempt = retries.length > 0 || hasOutput || ttft !== null || streaming !== null || top.has(5) || safeRetry > 0;
  const attemptCount = hasAttempt ? Math.max(retries.length, safeRetry + 1) : 0;
  let attempts = [];
  let pendingAttempt = false;
  if (includeTurnMetrics) {
    attempts = retries.map((value, index) => {
      const info = parsePbMap(value);
      const counters = parsePbMap(info.get(2)?.[0] || Buffer.alloc(0));
      const finalSuccess = index === retries.length - 1 && !info.get(3)?.[0]?.length && hasOutput;
      const reported = [2, 3, 5, 9, 10].some(key => counters.has(key));
      return { usage: recordedTokenUsage(finalSuccess && !reported ? usage : counters, finalSuccess) };
    });
    if (hasAttempt && attempts.length === 0) attempts.push({ usage: recordedTokenUsage(usage, hasOutput) });
    const expectedAttempts = hasAttempt ? Math.max(attempts.length, safeRetry + 1) : 0;
    while (attempts.length < expectedAttempts) attempts.unshift({ usage: recordedTokenUsage(new Map()) });
    pendingAttempt = !hasAttempt && stepIndices.length > 0;
  }

  let compactionThresholdTokens = 0;
  if (m1.has(9)) {
    const m9 = parsePbMap(m1.get(9)[0]);
    if (m9.has(10)) {
      const m10 = parsePbMap(m9.get(10)[0]);
      if (m10.has(4)) {
        compactionThresholdTokens = m10.get(4)[0];
      }
    }
  }

  const modelNum = m1.get(3)?.[0] || usage.get(1)?.[0] || 0;
  const modelId = m1.has(19) && Buffer.isBuffer(m1.get(19)[0]) ? m1.get(19)[0].toString('utf8').trim() : '';
  const modelName = m1.has(21) && Buffer.isBuffer(m1.get(21)[0]) ? m1.get(21)[0].toString('utf8').trim() : '';
  let configSlug = '';
  let workerModelNum = 0;
  if (top.has(3) && Buffer.isBuffer(top.get(3)[0])) {
    const m3 = parsePbMap(top.get(3)[0]);
    if (m3.has(28) && Buffer.isBuffer(m3.get(28)[0])) {
      configSlug = m3.get(28)[0].toString('utf8').trim();
    }
    if (m3.has(60) && Buffer.isBuffer(m3.get(60)[0])) {
      workerModelNum = parsePbMap(m3.get(60)[0]).get(1)?.[0] || 0;
    }
  }

  let lastStepIndex = -1;
  let usedClaude = false;
  if (m1.has(20)) {
    for (const kvBuf of m1.get(20)) {
      const kv = parsePbMap(kvBuf);
      const key = kv.has(1) ? kv.get(1)[0].toString('utf8') : '';
      if (key === 'last_step_index' && kv.has(2)) {
        const n = Number(kv.get(2)[0].toString('utf8'));
        if (Number.isFinite(n)) lastStepIndex = n;
      } else if (key === 'used_claude' && kv.has(2)) {
        usedClaude = kv.get(2)[0].toString('utf8') === 'true';
      }
    }
  }

  const maxContextTokens = resolveModelContextTokens(modelId, modelName, compactionThresholdTokens, usedClaude);

  return {
    turn: idx,
    uncachedIn,
    cachedIn,
    contextTokens,
    outTokens,
    thinkTokens,
    maxContextTokens,
    compactionThresholdTokens,
    modelNum,
    modelId,
    modelName,
    configSlug,
    workerModelNum,
    usedClaude,
    lastStepIndex,
    stepIndices,
    requestError,
    attemptCount,
    attempts,
    pendingAttempt,
    generation: {
      requestIndex: idx, ttft, streaming,
      output: hasOutput ? usage.get(3)?.[0] || 0 : null,
      reply: hasOutput ? outTokens : null,
      thinking: hasOutput ? thinkTokens : null,
    },
  };
}

let lastDeckConvId = null; // '' when on New Conversation page, or uuid when on /c/<uuid>

function resolveLatestConvId() {
  if (!existsSync(CONV_DIR)) return '';
  const files = readdirSync(CONV_DIR)
    .filter((f) => f.endsWith('.db'))
    .map((f) => ({
      id: basename(f, '.db'),
      mtimeMs: statSync(join(CONV_DIR, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (files.length === 0) return '';
  // Always follow the most recently modified conversation DB so switching
  // or starting a new chat in Desktop automatically updates the panel.
  return files[0].id;
}

/**
 * @returns {Promise<ContextSnapshot>}
 */
async function makeEmptyContextResult() {
  return {
    uiVersion: UI_VERSION,
    conversationId: '',
    turnSpeed: null,
    turnMetrics: null,
    history: null,
    stepModel: null,
    subagentMeta: null,
    subagents: null,
    latestModelId: '',
    latestModelName: '',
    cacheEstimate: null,
    requestError: classifyRequestError(),
    requestErrorStepIndex: null,
    totalRequestCount: 0,
    hasActiveStep: false,
    generation: summarizeGeneration(),
    prefs: settingsStore.read(),
    cachedIn: 0,
    uncachedIn: 0,
    contextTokens: 0,
    maxContextTokens: 0,
    compactionThresholdTokens: 0,
    lastStepEpochMs: 0,
    turn0Tokens: 0,
    totalOutputTokens: 0,
    totalThinkingTokens: 0,
    ...await fetchQuota({ active: false }),
  };
}

/**
 * @param {string} [convId]
 * @param {boolean} [exact]
 * @param {{ trackActive?: boolean }} [options]
 * @returns {Promise<ContextSnapshot>}
 */
async function inspectConversation(convId, exact = false, options = {}) {
  const safeConvId = typeof convId === 'string' && /^[0-9a-zA-Z_-]+$/.test(convId) ? convId : '';
  const trackActive = options?.trackActive !== false;
  let targetId = '';
  if (exact) {
    if (trackActive) lastDeckConvId = safeConvId;
    if (!safeConvId || !existsSync(join(CONV_DIR, `${safeConvId}.db`))) {
      return await makeEmptyContextResult();
    }
    targetId = safeConvId;
  } else {
    if (safeConvId && existsSync(join(CONV_DIR, `${safeConvId}.db`))) {
      targetId = safeConvId;
    } else if (lastDeckConvId !== null) {
      if (!lastDeckConvId || !existsSync(join(CONV_DIR, `${lastDeckConvId}.db`))) {
        return await makeEmptyContextResult();
      }
      targetId = lastDeckConvId;
    } else {
      targetId = resolveLatestConvId();
    }
    if (!targetId) {
      return await makeEmptyContextResult();
    }
  }

  const prefs = settingsStore.read();
  const snapshot = conversationCache.read(join(CONV_DIR, `${targetId}.db`), prefs.showTurnMetrics);
  if (!snapshot) return await makeEmptyContextResult();
  const { _spawnedSubagentRefs, ...publicSnapshot } = snapshot;
  const subagents = readMemoizedSubagentTree(targetId, _spawnedSubagentRefs);
  return {
    uiVersion: UI_VERSION,
    conversationId: targetId,
    ...publicSnapshot,
    subagents,
    cacheEstimate: heatmapAggregator.getCacheEstimate(snapshot.latestModelId, snapshot.latestModelName),
    prefs,
    ...await fetchQuota({
      convId: targetId,
      active: Boolean(snapshot?.turnSpeed?.hasActiveStep || snapshot?.hasActiveStep || snapshot?.turnMetrics?.state === 'running'),
      stepEpochMs: Number(snapshot?.lastStepEpochMs) || 0,
      requestCount: Number(snapshot?.totalRequestCount ?? snapshot?.turnMetrics?.knownRequestCount ?? snapshot?.turnMetrics?.requestCount ?? 0) || 0,
      errorKey: snapshot?.requestError?.kind && snapshot.requestError.kind !== 'none'
        ? `${snapshot.requestError.kind}:${snapshot.requestErrorStepIndex ?? ''}`
        : '',
    }),
  };
}

const conversationCache = createSqliteSnapshotCache(readConversationSnapshot);
const subagentSummaryCache = createSqliteSnapshotCache(
  (childDbPath) => readSubagentSummary(childDbPath, {
    parseGenRow,
    resolveModelContextTokens,
    classifyRequestError,
  }),
  { maxEntries: 128 },
);
const subagentTreeMemo = new Map();

function spawnedRefsSignature(refs) {
  if (!refs) return '';
  const directSig = (refs.direct || [])
    .map(r => `${r.conversationId}:${r.role || ''}:${r.typeName || ''}:${r.requestedModel || ''}:${r.killedByParent ? 1 : 0}:${r.createdAtMs || 0}:${r.completedAtMs || 0}`)
    .join(',');
  const wfSig = (refs.workflows || [])
    .map(w => `${w.stepIdx}:${w.title || ''}:${w.stepStatus || 0}:${w.createdAtMs || 0}:${w.completedAtMs || 0}:${(w.agents || []).map(a => `${a.conversationId}:${a.role || ''}:${a.typeName || ''}`).join(';')}`)
    .join(',');
  return `${directSig}|${wfSig}`;
}

function readMemoizedSubagentTree(targetId, spawnedRefs) {
  const sig = spawnedRefsSignature(spawnedRefs);
  if (sig === '|') {
    subagentTreeMemo.delete(targetId);
    return null;
  }
  const now = Date.now();
  const cached = subagentTreeMemo.get(targetId);
  if (cached && cached.sig === sig && now < cached.expiresAt) {
    return cached.value;
  }
  const value = collectSubagentTree({
    parentConvId: targetId,
    spawnedRefs,
    convDir: CONV_DIR,
    readSummary: (childPath) => subagentSummaryCache.read(childPath, false),
  });
  // Throttle active-subagent tree scans to avoid blocking the sidecar loop at 2Hz
  // across overlapping CDP ticks and Sidebar refreshes.
  const ttlMs = (value?.runningCount || 0) > 0 ? 2500 : 4000;
  subagentTreeMemo.delete(targetId);
  subagentTreeMemo.set(targetId, { sig, value, expiresAt: now + ttlMs });
  if (subagentTreeMemo.size > 16) subagentTreeMemo.delete(subagentTreeMemo.keys().next().value);
  return value;
}

function readConversationSnapshot(dbPath, includeTurnMetrics = true) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  let rawRows = [];
  let cpRows = [];
  let lastStepEpochMs = 0;
  let userStepIndex = null;
  let allSteps = [];
  let turnSteps = [];
  let metricsUserStepIndex = null;
  let executors = [];
  let latestThinkingDurationSec = null;
  let latestCompletedCpPayload = null;
  let subagentMeta = null;
  let spawnedSubagentRefs = { direct: [], workflows: [] };
  const selfConvId = basename(dbPath, '.db');
  try {
    try {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='trajectory_metadata_blob'").get()) {
        const blobRow = db.prepare("SELECT data FROM trajectory_metadata_blob WHERE id = 'main'").get();
        if (blobRow?.data) subagentMeta = parseSubagentMeta(Buffer.from(blobRow.data), selfConvId);
      }
    } catch (err) {
      debugCatch('server', 'read_meta_blob', err, selfConvId);
    }
    rawRows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx ASC').all();
    cpRows = db.prepare('SELECT idx, status FROM steps WHERE step_type = 23 ORDER BY idx DESC').all();
    const latestCompletedCpRow = cpRows.find((cp) => cp.status === 3);
    if (latestCompletedCpRow) {
      try {
        latestCompletedCpPayload = db.prepare('SELECT step_payload FROM steps WHERE idx = ?').get(latestCompletedCpRow.idx)?.step_payload ?? null;
      } catch (err) {
        debugCatch('server', 'read_checkpoint_payload', err, selfConvId);
      }
    }
    // A queued user input is not a new running turn until AGY consumes it.
    userStepIndex = db.prepare('SELECT idx FROM steps WHERE step_type = 14 AND status != 11 ORDER BY idx DESC LIMIT 1').get()?.idx ?? null;
    metricsUserStepIndex = db.prepare('SELECT idx FROM steps WHERE step_type = 14 ORDER BY idx DESC LIMIT 1').get()?.idx ?? null;
    const firstTurnStep = userStepIndex ?? metricsUserStepIndex;
    const epoch = value => { const parts = parsePbMap(value || Buffer.alloc(0)); return parts.has(1) ? parts.get(1)[0] * 1000 + (parts.get(2)?.[0] || 0) / 1e6 : null; };
    const spawnStepIndices = [];
    allSteps = db.prepare('SELECT idx, step_type, status, metadata FROM steps ORDER BY idx').all().map(step => {
      const fields = parsePbMap(Buffer.from(step.metadata || []));
      const stamp = fields.get(7)?.[0] || fields.get(8)?.[0];
      const time = stamp ? parsePbMap(stamp) : new Map();
      const transitions = (parsePbMap(fields.get(26)?.[0] || Buffer.alloc(0)).get(1) || []).map(value => parsePbMap(value));
      const terminal = transitions.filter(item => [3, 6, 7, 12].includes(item.get(1)?.[0])).map(item => epoch(item.get(2)?.[0])).filter(value => value !== null);
      const toolCall = fields.has(4) && Buffer.isBuffer(fields.get(4)[0]) ? parsePbMap(fields.get(4)[0]) : null;
      const toolName = Buffer.isBuffer(toolCall?.get(2)?.[0]) ? toolCall.get(2)[0].toString('utf8') : '';
      const toolArgsJson = Buffer.isBuffer(toolCall?.get(3)?.[0]) ? toolCall.get(3)[0].toString('utf8') : '';
      const usageMeta = fields.has(9) && Buffer.isBuffer(fields.get(9)[0]) ? parsePbMap(fields.get(9)[0]) : null;
      if (
        step.step_type === 132 &&
        (toolName === 'invoke_subagent' || toolName === 'run_workflow' || toolName === 'manage_subagents')
      ) {
        spawnStepIndices.push(step.idx);
      }
      return {
        idx: step.idx,
        step_type: step.step_type,
        status: step.status,
        completedAtMs: (time.get(1)?.[0] || 0) * 1000 + (time.get(2)?.[0] || 0) / 1e6,
        recordedCompletedAtMs: epoch(fields.get(8)?.[0]),
        createdAtMs: epoch(fields.get(1)?.[0]),
        terminalAtMs: terminal.length ? Math.max(...terminal) : null,
        executionId: fields.get(12)?.[0]?.toString('utf8') || '',
        modelNum: fields.get(11)?.[0] || 0,
        toolName,
        toolArgsJson,
        thinkingTokens: usageMeta?.has(9) ? usageMeta.get(9)[0] : null,
        replyTokens: usageMeta?.has(10) ? usageMeta.get(10)[0] : null,
      };
    });
    if (spawnStepIndices.length > 0) {
      try {
        const byIdx = new Map(allSteps.map(s => [s.idx, s]));
        const payloadStmt = db.prepare('SELECT step_payload FROM steps WHERE idx = ?');
        const spawnRows = [];
        for (const idx of spawnStepIndices) {
          const s = byIdx.get(idx);
          const payload = payloadStmt.get(idx)?.step_payload ?? null;
          if (s) spawnRows.push({ ...s, stepPayload: payload ? Buffer.from(payload) : null });
        }
        spawnedSubagentRefs = extractSpawnedSubagents(spawnRows, selfConvId);
      } catch (err) {
        debugCatch('server', 'extract_spawned_refs', err, selfConvId);
      }
    }
    if (firstTurnStep !== null) {
      turnSteps = allSteps.filter(step => step.idx >= firstTurnStep);
    }
    try {
      const latestStepPayload = db.prepare('SELECT step_payload FROM steps WHERE step_type = 15 ORDER BY idx DESC LIMIT 1').get();
      if (latestStepPayload?.step_payload) {
        const pl = parsePbMap(Buffer.from(latestStepPayload.step_payload));
        if (pl.has(20) && Buffer.isBuffer(pl.get(20)[0])) {
          const p20 = parsePbMap(pl.get(20)[0]);
          if (p20.has(11) && Buffer.isBuffer(p20.get(11)[0])) {
            const td = parsePbMap(p20.get(11)[0]);
            const sec = (td.get(1)?.[0] || 0) + (td.get(2)?.[0] || 0) / 1e9;
            if (sec > 0) latestThinkingDurationSec = sec;
          }
        }
      }
    } catch (err) {
      debugCatch('server', 'read_thinking_duration', err, selfConvId);
    }
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='executor_metadata'").get()) {
      executors = db.prepare('SELECT data FROM executor_metadata ORDER BY idx').all().map(row => {
        const fields = parsePbMap(Buffer.from(row.data || []));
        return { reason: fields.get(1)?.[0] || 0, lastStepIndex: fields.size ? (fields.get(3)?.[0] ?? 0) : -1, executionId: fields.get(9)?.[0]?.toString('utf8') || '' };
      });
    }
    const stepRow = db.prepare('SELECT metadata FROM steps ORDER BY idx DESC LIMIT 1').get();
    if (stepRow?.metadata) {
      const sm = parsePbMap(Buffer.from(stepRow.metadata));
      if (sm.has(1)) {
        const tsMap = parsePbMap(sm.get(1)[0]);
        if (tsMap.has(1)) {
          lastStepEpochMs = Number(tsMap.get(1)[0]) * 1000;
        }
      }
    }
  } finally {
    db.close();
  }
  if (!lastStepEpochMs) {
    try {
      lastStepEpochMs = Math.max(statSync(dbPath).mtimeMs, existsSync(dbPath + '-wal') ? statSync(dbPath + '-wal').mtimeMs : 0);
    } catch {}
  }

  const turns = [];
  let maxContextTokens = 0;
  let compactionThresholdTokens = 0;
  let latestModelId = '';
  let latestModelName = '';
  let latestUsedClaude = false;
  let latestGeneration = null;
  let latestRequestError = classifyRequestError();
  let latestErrorReqStep = -1;
  const parsedRequests = [];

  for (const row of rawRows) {
    let parsed = null;
    try {
      parsed = parseGenRow(row.idx, row.data, true);
    } catch (err) {
      debugCatch('server', 'parse_gen_row', err, `${selfConvId}#${row.idx}`);
      continue;
    }
    if (!parsed) continue;
    parsedRequests.push(parsed);
    latestGeneration = parsed.generation;
    latestRequestError = parsed.requestError;
    latestErrorReqStep = requestBoundaryStep(parsed);
    if (parsed.compactionThresholdTokens > 0) {
      compactionThresholdTokens = parsed.compactionThresholdTokens;
    }
    if (parsed.modelId) latestModelId = parsed.modelId;
    if (parsed.modelName) latestModelName = parsed.modelName;
    if (parsed.usedClaude) latestUsedClaude = true;
    if (parsed.maxContextTokens > 0) {
      maxContextTokens = parsed.maxContextTokens;
    }
    if (parsed.contextTokens === 0) continue;
    turns.push(parsed);
  }

  const resolvedMax = resolveModelContextTokens(latestModelId, latestModelName, compactionThresholdTokens, latestUsedClaude);
  if (resolvedMax > 0) maxContextTokens = resolvedMax;

  // Start accumulating from the latest compaction checkpoint so pre-compaction
  // output/thinking tokens do not inflate the active context breakdown.
  let epochStart = 0;
  if (turns.length > 0) {
    for (const cp of cpRows) {
      if (cp.status !== undefined && cp.status !== 3) continue;
      const postIdx = turns.findIndex((t) => requestBoundaryStep(t) >= cp.idx);
      if (postIdx >= 0) {
        epochStart = postIdx;
        break;
      }
    }
    for (let i = epochStart + 1; i < turns.length; i++) {
      if (turns[i].contextTokens < turns[i - 1].contextTokens * 0.7) {
        epochStart = i;
      }
    }
  }

  const latest = turns[turns.length - 1] || {
    uncachedIn: 0,
    cachedIn: 0,
    contextTokens: 0,
    outTokens: 0,
    thinkTokens: 0,
  };
  if (turns.length === 0 || latest.contextTokens === 0) {
    lastStepEpochMs = 0;
  }

  // latest.contextTokens is the prompt sent *before* latest generated its output/thinking,
  // so only accumulate prior turns within the active compaction epoch.
  let rawOut = 0;
  let rawThink = 0;
  for (let i = epochStart; i < turns.length - 1; i++) {
    rawOut += turns[i].outTokens;
    rawThink += turns[i].thinkTokens;
  }

  const turn0Tokens = Math.min(turns[epochStart]?.contextTokens || 0, latest.contextTokens);
  const availGen = Math.max(0, latest.contextTokens - turn0Tokens);
  const genSum = rawOut + rawThink;
  const genScale = genSum > availGen && genSum > 0 ? availGen / genSum : 1;
  const totalOutputTokens = Math.round(rawOut * genScale);
  const totalThinkingTokens = Math.round(rawThink * genScale);
  const cpSummaries = cpRows.map((cp) => ({ idx: cp.idx, status: cp.status }));
  const history = summarizeConversationHistory(parsedRequests, allSteps, executors, cpSummaries);
  const stepModel = summarizeStepModelState(parsedRequests, allSteps, latestThinkingDurationSec, {
    fallbackModelNum: subagentMeta?.configuredModelNum || 0,
  });

  let activeCachedIn = latest.cachedIn;
  let activeUncachedIn = latest.uncachedIn;
  let activeContextTokens = latest.contextTokens;
  let activeTurn0Tokens = turn0Tokens;
  let activeOutputTokens = totalOutputTokens;
  let activeThinkingTokens = totalThinkingTokens;
  let activeLastStepEpochMs = lastStepEpochMs;
  let activeRequestError = latestRequestError;

  const latestGenStep = turns.length > 0 ? requestBoundaryStep(latest) : -1;
  const latestCompletedCp = cpRows.find((cp) => cp.status === 3);
  if (turns.length > 0 && latestGenStep >= 0 && latestCompletedCp && latestCompletedCp.idx > latestGenStep) {
    const cpStep = allSteps.find((s) => s.idx === latestCompletedCp.idx);
    let summaryTokens = cpStep?.replyTokens > 0 ? cpStep.replyTokens : 0;
    if (summaryTokens <= 0 && latestCompletedCpPayload) {
      const pl = parsePbMap(Buffer.from(latestCompletedCpPayload));
      const p30 = pl.has(30) && Buffer.isBuffer(pl.get(30)[0]) ? parsePbMap(pl.get(30)[0]) : null;
      const summaryBytes = p30?.has(5) && Buffer.isBuffer(p30.get(5)[0]) ? p30.get(5)[0].length : 0;
      if (summaryBytes > 0) summaryTokens = Math.round(summaryBytes / 4);
    }
    if (summaryTokens > 0) {
      const minTurnCtx = turns.reduce(
        (m, t) => (t.contextTokens > 0 && (m === 0 || t.contextTokens < m) ? t.contextTokens : m),
        0,
      );
      const basePrompt = Math.min(minTurnCtx, 32_000);
      const postCompactCtx = Math.min(latest.contextTokens, Math.max(0, basePrompt + summaryTokens));
      activeContextTokens = postCompactCtx;
      activeCachedIn = 0;
      activeUncachedIn = postCompactCtx;
      activeTurn0Tokens = postCompactCtx;
      activeOutputTokens = 0;
      activeThinkingTokens = 0;
      activeLastStepEpochMs =
        cpStep?.recordedCompletedAtMs || cpStep?.completedAtMs || cpStep?.createdAtMs || lastStepEpochMs;
      if (
        activeRequestError?.kind === 'context_overflow' &&
        latestErrorReqStep >= 0 &&
        latestErrorReqStep < latestCompletedCp.idx
      ) {
        activeRequestError = classifyRequestError('');
      }
    }
  }

  const totalRequestCount = parsedRequests.reduce(
    (sum, req) => sum + (Number.isFinite(req.attemptCount) ? req.attemptCount : (Array.isArray(req.attempts) ? req.attempts.length : 0)),
    0,
  );
  const lastTerminalExecutorStep = executors.reduce(
    (maxIdx, item) => (![0, 7, 12].includes(item.reason) && item.lastStepIndex > maxIdx ? item.lastStepIndex : maxIdx),
    -1,
  );
  const activeScopeStart = Math.max(userStepIndex ?? metricsUserStepIndex ?? -1, lastTerminalExecutorStep);
  const hasActiveStep = allSteps.some(
    step => step.idx > activeScopeStart && step.step_type !== 14 && [1, 2, 8, 9, 11].includes(step.status),
  );
  const requestErrorStepIndex = activeRequestError?.kind && activeRequestError.kind !== 'none' && latestErrorReqStep >= 0
    ? latestErrorReqStep
    : null;

  return {
    turnSpeed: summarizeTurnSpeed(parsedRequests, turnSteps, userStepIndex),
    turnMetrics: includeTurnMetrics ? summarizeTurnMetrics(parsedRequests, turnSteps.map(step => ({ ...step, completedAtMs: step.recordedCompletedAtMs })), metricsUserStepIndex, executors) : null,
    totalRequestCount,
    hasActiveStep,
    history,
    stepModel,
    subagentMeta,
    _spawnedSubagentRefs: spawnedSubagentRefs,
    latestModelId: latest.modelId || '',
    latestModelName: latest.modelName || '',
    requestError: activeRequestError,
    requestErrorStepIndex,
    generation: summarizeGeneration(latestGeneration),
    cachedIn: activeCachedIn,
    uncachedIn: activeUncachedIn,
    contextTokens: activeContextTokens,
    maxContextTokens,
    compactionThresholdTokens,
    lastStepEpochMs: activeLastStepEpochMs,
    turn0Tokens: activeTurn0Tokens,
    totalOutputTokens: activeOutputTokens,
    totalThinkingTokens: activeThinkingTokens,
  };
}

const { UI_HTML, UI_VERSION } = createSidebarView({
  presentation,
  getPresentationScript,
  defaultSettings: DEFAULT_SETTINGS,
  currentVersion: readCurrentPluginVersion(),
  devConsoleStyles: buildDevConsoleStyles(),
  devConsoleMarkup: buildDevConsoleMarkup({ version: readCurrentPluginVersion(), extensionsDir: extManager.dir }),
  devConsoleClientScript: getDevConsoleClientScript(),
});

export { inspectConversation, UI_HTML, UI_VERSION, parseGenRow, readConversationSnapshot };

const HEATMAP_HTML = createHeatmapPage({ getHeatmapRendererScript });

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) installEpipeGuard();
let deckInjector = null;
let shutdownHandler = null;
const hasSidecarRuntime = isMain && (process.env.ANTIGRAVITY_SIDECAR_WEB_PORT || process.env.ANTIGRAVITY_LS_ADDRESS);
const updater = hasSidecarRuntime ? createUpdater({
  pluginDir: PLUGIN_DIR,
  currentVersion: readCurrentPluginVersion(),
  getPrefs: () => settingsStore.read(),
  onUpdateApplied: () => void shutdownHandler?.('self-update'),
}) : null;
if (isMain && process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
  const { SidecarApp } = await import('sidecar_sdk');
  const app = new SidecarApp();
  app.page('/', () => UI_HTML);
  app.page('/ui.html', () => UI_HTML);
  app.page('/heatmap', () => HEATMAP_HTML);
  app.api('/api/context', async (data) => {
    const reqConvId = data?.conversationId || app.config.conversationId || '';
    if (reqConvId) latestConvId = reqConvId;
    const result = await inspectConversation(reqConvId);
    return {
      ...result,
      deckCdp: deckInjector?.status?.() ?? 'unknown',
      composerModelText: deckInjector?.selectedModelText?.(result?.conversationId || reqConvId) || '',
    };
  }, 'GET');
  app.api('/api/heatmap', async (data) => await heatmapAggregator.getProgressiveSnapshotAsync({ force: data?.force === '1' || data?.force === true, waitMs: 400 }), 'GET');
  app.api('/api/settings', () => settingsStore.read(), 'GET');
  app.api('/api/settings', (data) => settingsStore.update(data), 'POST');
  app.api('/api/navigate', async (data) => {
    const cid = typeof data?.conversationId === 'string' ? data.conversationId.trim() : '';
    if (!isValidUuid(cid)) return { ok: false, error: 'invalid conversationId' };
    const rawSource = typeof data?.sourceConversationId === 'string' ? data.sourceConversationId.trim() : '';
    const sourceCid = isValidUuid(rawSource) ? rawSource : '';
    const ok = await deckInjector?.navigateToConversation?.(cid, sourceCid);
    return { ok: Boolean(ok) };
  }, 'POST');
  app.api('/api/update/status', (data) => updater.getStatus(data?.channel), 'GET');
  app.api('/api/update/check', async (data) => await updater.checkForUpdates({ channel: data?.channel, manual: true }), 'POST');
  app.api('/api/update/apply', async (data) => await updater.applyUpdate({ channel: data?.channel }), 'POST');
  app.api('/api/dev/config', () => devStore.readConfig(), 'GET');
  app.api('/api/dev/config', (data) => devStore.updateConfig(data), 'POST');
  app.api('/api/dev/custom-css', () => ({ css: devStore.readCustomCss() }), 'GET');
  app.api('/api/dev/custom-css', (data) => ({ css: devStore.writeCustomCss(data?.css || '') }), 'POST');
  app.api('/api/dev/diagnostics', () => sanitizeDiagnostics({
    sidecar: {
      pid: process.pid,
      port: Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) || null,
      version: readCurrentPluginVersion(),
      uptimeSec: Math.round((Date.now() - STARTED_AT) / 1000),
      node: process.version,
    },
    cdp: deckInjector?.diagnostics?.() || { cdpState: deckInjector?.status?.() ?? 'unknown' },
    quotaPoller: quotaPoller.getState(),
    sqliteCacheSize: conversationCache.size(),
    update: updater?.getStatus?.() || null,
    extensions: extManager.listFiles(),
    devConfig: devStore.readConfig(),
  }), 'GET');
  app.api('/api/dev/reinject', async () => {
    if (!deckInjector?.reinject) return { ok: false };
    return await deckInjector.reinject();
  }, 'POST');
  app.api('/api/dev/clear-cache', () => {
    conversationCache.clear();
    heatmapAggregator.clearCache();
    updater?.clearCache?.();
    return { ok: true };
  }, 'POST');
  app.api('/api/dev/restart', () => {
    if (updater?.getStatus?.()?.applying) {
      return { ok: false, error: 'Update is currently applying; restart blocked.' };
    }
    setTimeout(() => { void shutdownHandler?.('dev-console-restart'); }, 150).unref?.();
    return { ok: true, restarting: true };
  }, 'POST');
  app.api('/api/dev/extensions', () => extManager.listFiles(), 'GET');
  app.api('/api/dev/extensions/toggle', (data) => extManager.toggleExtension(data?.name, data?.enabled !== false), 'POST');
  app.api('/api/dev/extensions/sample', (data) => extManager.createSampleExtension(data?.name || 'hello-lens.js'), 'POST');
  app.api('/api/dev/extensions/reload', () => {
    extReloadNonce++;
    return { ok: true, reloadNonce: extReloadNonce };
  }, 'POST');
  app.api('/api/dev/prompt', async (data) => {
    let schemaSample = null;
    if (data?.includeSchema === '1' || data?.includeSchema === true) {
      try {
        const convId = data?.conversationId || app.config.conversationId || latestConvId || '';
        const snap = await inspectConversation(convId);
        schemaSample = sanitizeDiagnostics({
          contextTokens: snap?.contextTokens,
          maxContextTokens: snap?.maxContextTokens,
          compactionThresholdTokens: snap?.compactionThresholdTokens,
          stepModel: snap?.stepModel,
          turnMetrics: snap?.turnMetrics,
          quotaGroups: (snap?.quotaGroups || []).slice(0, 1),
          requestError: snap?.requestError,
        });
      } catch {}
    }
    return {
      prompt: buildAiDevPrompt({
        pluginDir: PLUGIN_DIR,
        extensionsDir: extManager.dir,
        version: readCurrentPluginVersion(),
        schemaSample,
      }),
    };
  }, 'GET');
  app.run();
  installAsyncHostRoutes(app);
}
if (hasSidecarRuntime) {
  const injector = deckInjector = startDeckInjector(inspectConversation, {
    webPort: Number(process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) || 0,
    hasConversation: (convId) => typeof convId === 'string' && /^[0-9a-zA-Z_-]+$/.test(convId) && existsSync(join(CONV_DIR, `${convId}.db`)),
    getHeatmap: (force) => heatmapAggregator.getProgressiveSnapshotAsync({ force, waitMs: 250 }),
    getPrefs: () => settingsStore.read(),
    updateSettings: (patch) => settingsStore.update(patch),
    getDevState: () => ({ config: devStore.readConfig(), customCss: devStore.readCustomCss() }),
    getDevExtensions: () => extManager.buildPayload(devStore.readConfig(), extReloadNonce),
    getUpdateStatus: () => updater.getStatus(),
    runUpdateAction: async (action) => {
      if (action?.type === 'apply') return await updater.applyUpdate({ channel: action.channel });
      return await updater.checkForUpdates({ channel: action?.channel, manual: true });
    },
  });
  updater?.startScheduler();
  const stopConvWatcher = startConversationActivityWatcher(CONV_DIR, (convId) => quotaPoller.recordConversationWrite(convId));
  let stopping = false;
  const shutdown = async (reason) => {
    if (stopping) return;
    stopping = true;
    stopWatching();
    stopConvWatcher();
    updater?.stopScheduler();
    console.log('[agy-prism-ui] restarting/stopping:', reason);
    try { await injector.stop(); }
    finally { process.exit(0); }
  };
  shutdownHandler = shutdown;
  const stopWatching = startSelfReloadWatcher(SIDECAR_DIR, () => void shutdown('plugin files changed'));
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => void shutdown(signal));
}
