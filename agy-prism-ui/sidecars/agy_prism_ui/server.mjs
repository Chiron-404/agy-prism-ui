import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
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

const PV_SVG = {
  db: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5"/><path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3"/></svg>',
  clock: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
  cal: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
  warn: '<svg class="pv-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><circle cx="12" cy="17" r=".8" fill="currentColor"/></svg>',
  ring: '<svg width="13" height="13" viewBox="0 0 18 18" style="transform:rotate(-90deg);flex-shrink:0"><circle cx="9" cy="9" r="6.5" fill="none" stroke="rgba(142,142,147,0.28)" stroke-width="2.4"/><circle cx="9" cy="9" r="6.5" fill="none" stroke="#4ea84e" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="40.84" stroke-dashoffset="6.1"/></svg>',
};

const PV_CARD_PREVIEW = {
  highlightActiveModel: `<div class="pv-active-model">
    <div class="pv-qm-row pv-qm-active"><span class="pv-qm-name">Gemini<span class="pv-qm-dot"></span></span><span class="pv-qm-bar"><span style="width:85%"></span></span><span class="pv-qm-pct">85%</span></div>
    <div class="pv-qm-row pv-qm-other"><span class="pv-qm-name">Claude</span><span class="pv-qm-bar"><span style="width:60%"></span></span><span class="pv-qm-pct">60%</span></div>
  </div>`,
  hideUnavailableQuota: `<div class="pv-hide-quota">
    <span class="pv-pill pv-hq-pill"><span class="pv-hq-miss">${PV_SVG.clock}<span>--%</span></span><span class="pv-hq-keep">${PV_SVG.cal}<span>85%</span></span></span>
    <span class="pv-pill pv-hq-pill"><span class="pv-hq-zero">${PV_SVG.clock}<span>0%</span></span><span class="pv-hq-keep">${PV_SVG.cal}<span>85%</span></span></span>
  </div>`,
  showCacheWarnings: `<div class="pv-cache-warn">
    <span class="pv-pill pv-ca-1">${PV_SVG.db}<span>&lt;3m</span></span>
    <span class="pv-pill pv-ca-2">${PV_SVG.db}<span>3m+</span></span>
    <span class="pv-pill pv-ca-3">${PV_SVG.db}<span>4m+</span></span>
  </div>`,
  showContextWarnings: `<div class="pv-ctx-warn">
    <span class="pv-pill pv-cw-1">${PV_SVG.db}<span class="pv-cw-val">40%</span></span>
    <span class="pv-pill pv-cw-2">${PV_SVG.db}<span class="pv-cw-val">80%</span></span>
    <span class="pv-pill pv-cw-3">${PV_SVG.db}<span class="pv-cw-val">95%</span></span>
  </div>`,
  showRequestErrors: `<div class="pv-err-strip">
    <span class="pv-pill">${PV_SVG.db}<span>42%</span></span>
    <span class="pv-pill">${PV_SVG.clock}<span>85%</span></span>
    <span class="pv-pill pv-pill-err">${PV_SVG.warn}<span>429</span></span>
  </div>`,
  showRequestMetrics: `<div class="pv-req-line">
    <div class="pv-pill pv-req-pill"><span>TTFT 1.0s–3.0s</span><span><b>100.0 tok/s</b></span></div>
  </div>`,
};

const renderCheckCard = ({ id, helpId = id, key, tip = '', checked = false, preview = PV_CARD_PREVIEW[key] || '' }) => `
  <div class="setting-card${tip ? ' metric-setting' : ''}" data-setting-card="${key}" data-checked="${checked}">
    <div class="setting-head">
      <label class="setting-check">
        <input id="${id}" name="${key}" type="checkbox"${checked ? ' checked' : ''}${tip ? ` aria-describedby="help-${helpId}"` : ''} />
        <span data-i18n="${key}"></span>
      </label>${tip ? `<span class="setting-help-dot" aria-hidden="true">?</span>` : ''}
    </div>
    ${preview ? `<div class="setting-preview" aria-hidden="true">${preview}</div>` : ''}
    ${tip ? `<div class="metric-help" id="help-${helpId}" role="tooltip" data-i18n="${tip}"></div>` : ''}
  </div>`;

const renderPickCard = (key, items) => `
  <div class="setting-card" data-setting-card="${key}">
    <div class="setting-head"><span class="setting-label" data-i18n="${key}"></span>
      <div class="pv-pick-inline">
        ${items.map(([val, labelKey, iconHtml]) => `<button type="button" class="pv-swatch pv-swatch-icon" data-pick-setting="${key}" data-pick-value="${val}" data-pick-label="${labelKey}">${iconHtml}</button>`).join('')}
      </div>
    </div>
  </div>`;

// Segmented option control styled like the settings switches.
// Icon options are labelled for screen readers via data-pick-label.
const renderSeg = (key, options) => `<div class="setting-seg" role="group">${options.map(([value, labelKey, icon]) => `<button type="button" class="setting-seg-opt" data-pick-setting="${key}" data-pick-value="${value}" data-pick-label="${labelKey}">${icon}</button>`).join('')}</div>`;
const LAYOUT_OPTIONS = [
  ['columns', 'layoutColumns', '<span class="seg-ico seg-ico-cols" aria-hidden="true"><i></i><i></i><i></i></span>'],
  ['rows', 'layoutRows', '<span class="seg-ico seg-ico-rows" aria-hidden="true"><i></i><i></i><i></i></span>'],
];
const MARKER_OPTIONS = [
  ['square', 'markerSquare', '<span class="seg-ico seg-ico-marker" aria-hidden="true"></span>'],
  ['dot', 'markerDot', '<span class="seg-ico seg-ico-marker seg-ico-dot" aria-hidden="true"></span>'],
];
// Column-field editor shown inside the context preview: one row per field
// (name / value / percent), visible rows first in the saved order, hidden rows
// struck through at the bottom. Shared with the page script via toString().
function renderFieldEditor(prefs, labels) {
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const items = [['turn0', '#d4940a', '14.6K', '3%'], ['read', '#388bfd', '120K', '23%'], ['think', '#00b386', '30.8K', '6%'], ['write', '#e86a24', '16.1K', '3%']];
  const keys = { label: 'columnLabel', value: 'columnValue', percent: 'columnPercent' };
  const names = { label: 'fieldName', value: 'fieldValue', percent: 'fieldPercent' };
  const order = String(prefs.columnOrder || 'label,value,percent').split(',');
  const on = field => prefs[keys[field]] === true;
  const sorted = [...order.filter(on), ...order.filter(field => !on(field))];
  return sorted.map(field => `<div class="pv-field-row" data-field="${esc(field)}" data-on="${on(field)}"${on(field) ? ' draggable="true"' : ''} title="${esc(labels.fieldDragTip || '')}">`
    + `<span class="pv-field-grip" aria-hidden="true"></span>`
    + items.map(([key, color, value, pct]) => `<span class="pv-field-cell" style="--pv-c:${color}">${esc(field === 'label' ? (labels[key] || key) : field === 'value' ? value : pct)}</span>`).join('')
    + `<button type="button" class="pv-field-toggle" role="switch" aria-checked="${on(field)}" aria-label="${esc(labels[names[field]] || field)}" data-toggle-setting="${esc(keys[field])}"></button></div>`).join('');
}
const PV_CONTEXT_ITEMS = [['turn0', '#d4940a', '14.6K', '3%'], ['read', '#388bfd', '120K', '23%'], ['think', '#00b386', '30.8K', '6%'], ['write', '#e86a24', '16.1K', '3%']];
const PV_TURN_ITEMS = [['elapsed', 'turnLabel', '42s'], ['requests', 'turnReqsLabel', '2'], ['thinking', 'turnThinking', '640'], ['write', 'turnWrite', '1.4K']];

const UI_HTML_TEMPLATE = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Agy Prism UI</title>
  <script src="/preload.js"></script>
  <style>
    * { box-sizing: border-box; }
    html, body { scrollbar-width: none; }
    html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; width: 0; height: 0; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-weight: 400;
      font-variation-settings: normal;
      font-variant-ligatures: normal;
      background: var(--background, #141414);
      color: var(--foreground, #ebebeb);
      font-size: 13.5px;
      line-height: 1.32;
      user-select: none;
      -webkit-font-smoothing: antialiased;
    }
    body[data-opt-surface="crystal"] {
      color-scheme: light;
      --background: #F5F8FC;
      --card: #FFFFFF;
      --border: rgba(25, 45, 85, 0.085);
      --secondary: rgba(15, 23, 42, 0.055);
      --foreground: #0D1321;
      --muted-foreground: #64748B;
      --opt-card-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 1px 2px rgba(15, 23, 42, 0.045), 0 10px 26px -10px rgba(15, 35, 75, 0.10);
    }
    body[data-opt-surface="alabaster"] {
      color-scheme: light;
      --background: #F7F4EE;
      --card: #FDFBF7;
      --border: rgba(54, 42, 26, 0.09);
      --secondary: rgba(68, 52, 32, 0.055);
      --foreground: #1C1917;
      --muted-foreground: #78716C;
      --opt-card-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.88), 0 1px 2px rgba(42, 32, 20, 0.05), 0 10px 26px -10px rgba(68, 52, 32, 0.11);
    }
    body[data-opt-surface="obsidian"] {
      color-scheme: dark;
      --background: #0E1016;
      --card: #141721;
      --border: rgba(200, 220, 255, 0.095);
      --secondary: rgba(148, 179, 255, 0.08);
      --foreground: #F1F5F9;
      --muted-foreground: #8B97AD;
      --opt-card-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 1px 2px rgba(0, 0, 0, 0.42), 0 14px 32px -12px rgba(0, 0, 0, 0.56);
    }
    body[data-opt-surface="warm"] {
      color-scheme: dark;
      --background: #161513;
      --card: #1D1B18;
      --border: rgba(235, 215, 190, 0.095);
      --secondary: rgba(235, 200, 160, 0.08);
      --foreground: #F5F1EB;
      --muted-foreground: #9A9185;
      --opt-card-shadow: inset 0 1px 0 rgba(255, 245, 230, 0.075), 0 1px 2px rgba(0, 0, 0, 0.42), 0 14px 32px -12px rgba(0, 0, 0, 0.56);
    }
    ${presentation.OPTICAL_TOOLTIP_CSS || ''}
    .panel {
      width: 100%;
      max-width: 1120px;
      margin: 0 auto;
      min-width: 0;
      padding: 4px 2px;
      container-type: inline-size;
      container-name: stats;
    }
    .stats-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      min-width: 0;
    }
    .stats-context {
      min-width: 0;
    }
    .stats-quota {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: calc(var(--agy-section-gap, 6px) + 4px);
      align-items: start;
      min-width: 0;
    }
    .divider:has(+ #quota-root:empty) {
      display: none;
    }
    .cache-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      font-size: 13.5px;
      line-height: 1.35;
      padding-bottom: var(--agy-section-gap, 6px);
      margin-bottom: var(--agy-section-gap, 6px);
      border-bottom: 1px solid var(--border, rgba(142, 142, 147, 0.24));
    }
    .cache-left {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-weight: 500;
      color: var(--foreground, #ebebeb);
      color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent);
      white-space: nowrap;
    }
    .cache-left > .dot {
      width: 10px;
      height: 10px;
      flex-shrink: 0;
    }
    .cache-pct {
      margin-left: 0;
      font-variant-numeric: tabular-nums;
      font-size: 13.5px;
      white-space: nowrap;
    }
    .cache-k {
      text-align: right;
      color: var(--muted-foreground, #8e8e93);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      font-size: 13.5px;
      font-weight: 400;
    }
    .cache-k:empty { display: none; }
    .summary-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      row-gap: 4px;
      margin-bottom: 6px;
    }
    .used-pct {
      font-size: 13.5px;
      font-weight: 400;
      color: var(--muted-foreground, #8e8e93);
    }
    .used-pct > #used-pct {
      font-weight: 500;
      color: var(--foreground, #ebebeb);
      color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent);
    }
    body[data-context-tone="warning"] #used-pct { color: light-dark(#d97706, #d4940a) !important; }
    body[data-context-tone="error"] #used-pct { color: light-dark(#dc2626, #e06c75) !important; }
    .used-fraction {
      margin-left: auto;
      white-space: nowrap;
      font-size: 13.5px;
      font-weight: 400;
      color: var(--muted-foreground, #8e8e93);
      font-variant-numeric: tabular-nums;
    }
    .progress-track {
      position: relative;
      width: 100%;
      height: 4px;
      background: rgba(142, 142, 147, 0.24);
      border-radius: 999px;
      overflow: visible;
      margin-bottom: 8px;
    }
    .progress-track-fill {
      width: 100%;
      height: 100%;
      border-radius: inherit;
      display: flex;
      gap: 1.5px;
      overflow: hidden;
    }
    .compact-mark {
      position: absolute;
      top: -3px;
      bottom: -3px;
      width: 2px;
      border-radius: 1px;
      background: #e0525c;
      box-shadow: 0 0 0 0.5px color-mix(in srgb, var(--card, #141721) 45%, transparent);
      transform: translateX(-50%);
      pointer-events: none;
      z-index: 2;
    }
    .seg {
      height: 100%;
      border-radius: 999px;
      transition: width 0.25s ease;
    }
    .list, .turn-bar-list {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      align-items: start;
      gap: 6px;
    }
    .turn-bar-list {
      grid-template-columns: minmax(calc((100% - 18px) / 4), max-content) minmax(0, 1fr) calc((100% - 18px) / 4) calc((100% - 18px) / 4);
    }
    .item-row, .turn-bar-item {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      column-gap: 5px;
      row-gap: 2px;
      min-width: 0;
    }
    .item-body {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .item-label, .turn-bar-label, .turn-bar-short {
      color: var(--muted-foreground, #8e8e93);
      font-size: 13.5px;
      line-height: 1.25;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .turn-bar-item[data-turn-row="requests"] { container-type: inline-size; }
    .turn-bar-short { display: none; }
    @container (max-width: 39px) {
      .turn-bar-item[data-turn-row="requests"] .turn-bar-label { display: none; }
      .turn-bar-item[data-turn-row="requests"] .turn-bar-short { display: block; }
    }
    .item-row > .dot, .turn-bar-line {
      grid-row: 1 / span 2;
      align-self: stretch;
      width: 2.5px;
      margin: 2px 0;
      border-radius: 99px;
      flex-shrink: 0;
      transition: background-color 0.25s ease, opacity 0.25s ease;
    }
    .turn-bar-line {
      background: rgba(142, 142, 147, 0.42);
      background: color-mix(in srgb, var(--muted-foreground, #8e8e93) 55%, transparent);
    }
    .dot-cached { background: #2b7fff; }
    .dot-uncached { background: #f97316; }
    .dot-meta { background: rgba(142, 142, 147, 0.55); }
    .item-row > .dot { grid-row: 1; }
    .item-k, .item-pct, .turn-bar-val {
      grid-column: 2;
      color: var(--muted-foreground, #8e8e93);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      font-size: 13.5px;
      font-weight: 400;
      line-height: 1.25;
    }
    .divider {
      height: 1px;
      background: var(--border, rgba(142, 142, 147, 0.24));
      margin: 8px 0;
    }
    .quota-group {
      margin-bottom: 9px;
    }
    .quota-group:last-child {
      margin-bottom: 0;
    }
    .quota-group-title {
      overflow-wrap: anywhere;
      font-size: 13.5px;
      font-weight: 500;
      color: var(--foreground, #ebebeb);
      color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent);
      margin-bottom: 4px;
    }
    .quota-bucket {
      margin-bottom: 4px;
    }
    .quota-bucket:last-child {
      margin-bottom: 0;
    }
    .quota-line1 {
      display: grid;
      grid-template-columns: 54px minmax(58px, 1fr) minmax(46px, auto);
      align-items: center;
      column-gap: 8px;
      font-size: 13.5px;
      font-variant-numeric: tabular-nums;
    }
    .quota-label {
      color: var(--muted-foreground, #8e8e93);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }
    .quota-mid {
      text-align: left;
      color: var(--muted-foreground, #8e8e93);
      white-space: nowrap;
    }
    .quota-right {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 6px;
      color: var(--muted-foreground, #8e8e93);
      white-space: nowrap;
    }
    .settings { display: flex; flex-direction: column; gap: 0; width: 100%; }
    .sidebar-content { padding: 12px 14px; }
    .sidebar-view[hidden] { display: none; }
    .sidebar-nav[hidden] { display: none !important; }
    .sidebar-nav { position: sticky; top: 0; z-index: 20; margin: -12px -14px 10px; padding: 8px 14px; background: color-mix(in srgb, var(--background, #141414) 86%, transparent); backdrop-filter: blur(14px) saturate(1.2); border-bottom: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 65%, transparent); }
    .sidebar-tabs { position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: center; max-width: 1120px; margin: 0 auto; padding: 3px; border-radius: 10px; background: color-mix(in srgb, var(--foreground, #ebebeb) 5%, var(--background, #141414)); border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 80%, transparent); }
    .sidebar-tabs button { position: relative; z-index: 1; min-width: 0; min-height: 26px; padding: 3px 8px; border: 0; border-radius: 7px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 12.5px; font-weight: 400; cursor: pointer; transition: color .15s ease; }
    .sidebar-tabs button[aria-selected="true"] { color: var(--foreground, #ebebeb); font-weight: 500; }
    .sidebar-tabs button:hover { color: var(--foreground, #ebebeb); }
    .sidebar-tabs button:focus-visible { outline: 2px solid #388bfd; outline-offset: 1px; }
    .sidebar-toggle-track { position: absolute; inset: 3px; border-radius: 7px; pointer-events: none; }
    .sidebar-toggle-thumb { display: block; width: calc(100% / 3); height: 100%; border-radius: 7px; background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 14%, var(--background, #141414))); box-shadow: 0 1px 3px rgba(0,0,0,.08), inset 0 0 0 1px color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 85%, transparent); transform: translateX(0); transition: transform .18s cubic-bezier(.22,1,.36,1); }
    .sidebar-tabs[data-view="settings"] .sidebar-toggle-thumb { transform: translateX(100%); }
    .sidebar-tabs[data-view="dev"] .sidebar-toggle-thumb { transform: translateX(200%); }
    @media(prefers-reduced-motion:reduce) { .sidebar-toggle-thumb { transition: none; } }
    @media(pointer:coarse) { .sidebar-tabs button { min-height: 44px; } }
    .settings-scope { margin-top: 8px; padding: 10px 0 4px; border-top: 1px solid var(--border, rgba(142,142,147,.22)); font-size: 12px; font-weight: 600; color: var(--muted-foreground, #8e8e93); letter-spacing: .01em; }
    .settings-scope.metric-setting { position: relative; }
    .settings-scope-title { font-size: 12px; font-weight: 600; color: var(--muted-foreground, #8e8e93); }
    .setting-card { position: relative; display: flex; flex-direction: column; gap: 6px; padding: 7px 0; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.24)) 55%, transparent); background: transparent; }
    .settings > .setting-card:first-child, .settings-scope + .setting-card { border-top: 0; }
    .setting-card[data-parent-off="true"], [data-parent-off="true"] { opacity: .45; }
    [data-parent-off="true"] .setting-check,
    [data-parent-off="true"] input[type="checkbox"] { cursor: not-allowed; }
    .setting-head.setting-pair-head { justify-content: flex-start; gap: 14px; flex-wrap: nowrap; }
    .setting-pair-item { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
    .setting-pair-item .setting-check { flex: 0 1 auto; }
    .setting-speed-pair .setting-help-dot { margin-left: auto; }
    .pv-detail-pop { overflow: hidden; max-height: 120px; opacity: 1; margin: 2px 0 6px; transition: max-height .2s ease, opacity .18s ease, margin .2s ease; }
    .pv-detail-pop[data-open="false"] { max-height: 0; opacity: 0; margin: 0; pointer-events: none; }
    .pv-detail-card { padding: 7px 9px; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--border, rgba(142,142,147,.28)) 70%, transparent); background: color-mix(in srgb, var(--foreground, #ebebeb) 4%, var(--background, #141414)); font-size: 11.5px; color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
    .setting-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 22px; }
    .setting-head > label, .setting-label { font-size: 13px; color: var(--foreground, #ebebeb); min-width: 0; }
    .setting-lang-label { display: inline-flex; align-items: center; gap: 5px; }
    .setting-lang-label svg { flex-shrink: 0; color: var(--muted-foreground, #8e8e93); }
    .setting-head select { width: auto; min-width: 0; max-width: 56%; margin-left: auto; padding: 3px 7px; font: inherit; font-size: 12px; color: var(--foreground, #ebebeb); background: var(--card, #222225); border: 1px solid var(--border, #444); border-radius: 5px; }
    .setting-check { flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px; cursor: pointer; }
    .setting-check input[type="checkbox"] { appearance: none; -webkit-appearance: none; position: relative; margin: 0; flex-shrink: 0; width: 28px; height: 15px; border-radius: 99px; background: color-mix(in srgb, var(--foreground, #ebebeb) 13%, transparent); border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 16%, transparent); cursor: pointer; transition: background .18s ease, border-color .18s ease; }
    .setting-check input[type="checkbox"]::after { content: ""; position: absolute; top: 1.5px; left: 1.5px; width: 10px; height: 10px; border-radius: 50%; background: var(--muted-foreground, #8e8e93); transform: translateX(0); transition: transform .18s cubic-bezier(.22,1,.36,1), background .18s ease; }
    .setting-check input[type="checkbox"]:checked { background: rgba(78, 168, 78, .24); border-color: rgba(78, 168, 78, .65); }
    .setting-check input[type="checkbox"]:checked::after { transform: translateX(13px); background: #4ea84e; }
    .setting-check input[type="checkbox"]:focus-visible { outline: 2px solid #388bfd; outline-offset: 1px; }
    .setting-check > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .setting-help-dot { flex-shrink: 0; width: 15px; height: 15px; padding: 0; border-radius: 50%; border: 1px solid var(--border, rgba(142,142,147,.4)); background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 10.5px; line-height: 13px; text-align: center; cursor: help; }
    .metric-help { position: absolute; bottom: calc(100% + 5px); left: 0; z-index: 10; box-sizing: border-box; width: 100%; max-width: 360px; padding: 10px 12px; border: 1px solid var(--glass-border, var(--border, #444)); border-radius: 10px; background: var(--glass, var(--card, #222225)); -webkit-backdrop-filter: blur(16px) saturate(1.25); backdrop-filter: blur(16px) saturate(1.25); color: var(--foreground, #ebebeb); line-height: 1.5; overflow-wrap: anywhere; box-shadow: inset 0 1px 0 var(--agy-opt-spec, rgba(255, 255, 255, .08)), 0 0 18px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, .16)), var(--agy-opt-menu-elev, 0 10px 26px -8px rgba(15, 23, 42, .24)); visibility: hidden; pointer-events: none; }
    .metric-setting:not([data-help-dismissed]) .setting-head:hover ~ .metric-help,
    .metric-setting:not([data-help-dismissed]):focus-within .metric-help { visibility: visible; }
    .setting-preview { padding: 2px 0 1px; background: transparent; border: 0; font-size: 11.5px; line-height: 1.25; color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; overflow: hidden; }
    .pv-svg { width: 11px; height: 11px; flex-shrink: 0; }
    .pv-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border-radius: 5px; background: var(--secondary, rgba(128,128,128,.16)); color: var(--muted-foreground, #8e8e93); white-space: nowrap; }
    /* Same-row clickable block pickers */
    .setting-opts { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
    .setting-option-card:not([data-layout="columns"]) [data-for-layout="columns"],
    .setting-option-card:not([data-layout="rows"]) [data-for-layout="rows"] { display: none; }
    .setting-option-card[data-checked="false"] .setting-opts { opacity: .45; pointer-events: none; }
    .setting-option-card .setting-help-dot { margin-left: auto; }
    .setting-opts-extra { display: inline-flex; }
    .setting-seg { display: inline-flex; flex-shrink: 0; padding: 2px; gap: 2px; border-radius: 6px; background: color-mix(in srgb, var(--foreground, #ebebeb) 6%, transparent); border: 1px solid color-mix(in srgb, var(--foreground, #ebebeb) 12%, transparent); }
    .setting-seg-opt { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 17px; padding: 0; border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; cursor: pointer; transition: background .18s ease, color .18s ease, border-color .18s ease; }
    .setting-seg-opt:hover { color: var(--foreground, #ebebeb); }
    .setting-seg-opt[data-active="true"] { background: color-mix(in srgb, var(--foreground, #ebebeb) 14%, var(--card, #222225)); border-color: color-mix(in srgb, var(--foreground, #ebebeb) 18%, transparent); color: #4ea84e; }
    .setting-seg-opt:focus-visible, .pv-field-toggle:focus-visible { outline: 2px solid #388bfd; outline-offset: 1px; }
    .pv-detail-pop[data-layout="rows"] > [data-for-layout="columns"],
    .pv-detail-pop[data-layout="columns"] > [data-for-layout="rows"] { display: none; }
    .pv-fields { display: flex; flex-direction: column; }
    .pv-field-row { display: grid; grid-template-columns: 8px repeat(4, minmax(0, 1fr)) 22px; align-items: center; column-gap: 6px; padding: 1px 0; border-radius: 4px; transition: box-shadow .12s ease; }
    .pv-field-row[draggable="true"] { cursor: grab; }
    .pv-field-row[data-dragging="true"] { opacity: .5; }
    .pv-field-row[data-drop="before"] { box-shadow: inset 0 2px 0 #4ea84e; }
    .pv-field-row[data-drop="after"] { box-shadow: inset 0 -2px 0 #4ea84e; }
    .pv-field-grip { width: 6px; height: 10px; opacity: .55; background-image: radial-gradient(currentColor 1px, transparent 1.2px); background-size: 3px 3.4px; }
    .pv-field-row[data-on="false"] .pv-field-grip { visibility: hidden; }
    .pv-field-cell { min-width: 0; padding-left: 5px; border-left: 2px solid var(--pv-c); line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .pv-field-row[data-on="false"] .pv-field-cell { border-left-color: transparent; text-decoration: line-through; opacity: .5; }
    .pv-field-toggle { position: relative; justify-self: end; width: 22px; height: 12px; padding: 0; border-radius: 99px; background: rgba(78, 168, 78, .24); border: 1px solid rgba(78, 168, 78, .65); cursor: pointer; transition: background .18s ease, border-color .18s ease; }
    .pv-field-toggle::after { content: ""; position: absolute; top: 1px; left: 11px; width: 8px; height: 8px; border-radius: 50%; background: #4ea84e; transition: left .18s cubic-bezier(.22,1,.36,1), background .18s ease; }
    .pv-field-toggle[aria-checked="false"] { background: color-mix(in srgb, var(--foreground, #ebebeb) 13%, transparent); border-color: color-mix(in srgb, var(--foreground, #ebebeb) 16%, transparent); }
    .pv-field-toggle[aria-checked="false"]::after { left: 1px; background: var(--muted-foreground, #8e8e93); }
    .seg-ico { display: inline-flex; width: 11px; height: 9px; }
    .seg-ico > i { background: currentColor; border-radius: 1px; }
    .seg-ico-cols { justify-content: space-between; }
    .seg-ico-cols > i { width: 1.5px; height: 100%; }
    .seg-ico-rows { flex-direction: column; justify-content: space-between; }
    .seg-ico-rows > i { width: 100%; height: 1.5px; }
    .seg-ico-marker { width: 7px; height: 7px; border-radius: 1.5px; background: currentColor; }
    .seg-ico-dot { border-radius: 50%; }
    .pv-live .item-label, .pv-live .item-k, .pv-live .item-pct, .pv-live .turn-bar-label, .pv-live .turn-bar-short, .pv-live .turn-bar-val { font-size: 11.5px; }
    .pv-live .list, .pv-live .turn-bar-list { row-gap: 4px; }
    .pv-pick-inline { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; }
    .pv-swatch { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-width: 0; min-height: 27px; padding: 4px 6px; border-radius: 5px; border: 1px solid var(--border, rgba(142,142,147,.28)); background: var(--card, #222225); color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 11px; cursor: pointer; transition: border-color .12s ease, color .12s ease; }
    .pv-swatch-icon { min-width: 38px; padding: 4px 10px; }
    .pv-swatch:hover { background: var(--secondary, #303034); color: var(--foreground, #ebebeb); }
    .pv-swatch[data-active="true"] { border-color: #2b7fff; color: var(--foreground, #ebebeb); background: color-mix(in srgb, #2b7fff 14%, var(--card, #222225)); font-weight: 500; }
    .pv-ico-layout { display: inline-flex; align-items: flex-end; gap: 2.5px; height: 12px; flex-shrink: 0; }
    .pv-ico-layout i { display: block; width: 5px; border: 1.2px solid currentColor; border-radius: 1.5px; }
    .pv-il-tall { height: 12px; }
    .pv-il-short { height: 7.5px; }
    .pv-ico-density { display: inline-flex; flex-direction: column; justify-content: center; width: 12px; height: 12px; flex-shrink: 0; }
    .pv-ico-density i { display: block; height: 1.5px; width: 100%; background: currentColor; border-radius: 1px; }
    .pv-ico-density i:nth-child(2) { width: 75%; }
    .pv-id-compact { gap: 1.5px; }
    .pv-id-standard { gap: 2.8px; }
    .pv-id-spacious { gap: 4px; }
    .pv-ico-bar { width: 16px; height: 4px; border-radius: 99px; background: rgba(142,142,147,.3); overflow: hidden; flex-shrink: 0; }
    .pv-ico-bar i { display: block; width: 78%; height: 100%; background: #4ea84e; border-radius: inherit; }
    /* Active model highlight: state-driven */
    .pv-active-model { display: flex; flex-direction: column; gap: 4px; }
    .pv-qm-row { display: grid; grid-template-columns: 58px 1fr auto; align-items: center; gap: 6px; transition: opacity .2s ease; }
    .pv-qm-name { display: inline-flex; align-items: center; gap: 4px; color: var(--foreground, #ebebeb); font-weight: 500; }
    .pv-qm-dot { width: 4.5px; height: 4.5px; border-radius: 50%; background: #4ea84e; opacity: 0; transform: scale(.5); transition: opacity .2s ease, transform .2s ease; }
    .pv-qm-bar { height: 4px; border-radius: 99px; background: rgba(142,142,147,.24); overflow: hidden; }
    .pv-qm-bar > span { display: block; height: 100%; background: #4ea84e; border-radius: inherit; }
    .pv-qm-pct { font-size: 10.5px; }
    .pv-qm-other { opacity: 1; transition: opacity .2s ease; }
    [data-setting-card="highlightActiveModel"][data-checked="true"] .pv-qm-other { opacity: .38; }
    [data-setting-card="highlightActiveModel"][data-checked="true"] .pv-qm-dot { opacity: 1; transform: scale(1); }
    /* Hide absent quota windows: unchecked shows --%, checked hides --% while keeping 0% */
    .pv-hide-quota { display: flex; align-items: center; gap: 6px; }
    .pv-hq-pill { flex: 0 0 auto; gap: 0; }
    .pv-hq-miss, .pv-hq-zero, .pv-hq-keep { display: inline-flex; align-items: center; gap: 3px; overflow: hidden; white-space: nowrap; }
    .pv-hq-miss { max-width: 56px; opacity: 1; margin-right: 6px; transition: max-width .22s ease, opacity .18s ease, margin-right .22s ease; }
    .pv-hq-zero { margin-right: 6px; color: #ef4444; font-weight: 600; }
    [data-setting-card="hideUnavailableQuota"][data-checked="true"] .pv-hq-miss { max-width: 0; opacity: 0; margin-right: 0; }
    /* Cache expiry alert: unchecked all neutral, checked 3m+ yellow icon, 4m+ red icon */
    .pv-cache-warn { display: flex; align-items: center; gap: 6px; }
    .pv-cache-warn .pv-pill { flex: 0 0 auto; }
    .pv-cache-warn .pv-svg { transition: color .18s ease; }
    [data-setting-card="showCacheWarnings"][data-checked="true"] .pv-ca-2 .pv-svg { color: #d4940a; }
    [data-setting-card="showCacheWarnings"][data-checked="true"] .pv-ca-3 .pv-svg { color: #e06c75; }
    /* Context warning colors: normal stays neutral; only 80% / 95% of compaction line change color. */
    .pv-ctx-warn { display: flex; align-items: center; gap: 6px; }
    .pv-ctx-warn .pv-pill { flex: 0 0 auto; }
    .pv-cw-val { color: var(--muted-foreground, #8e8e93); font-weight: 400; transition: color .18s ease; }
    [data-setting-card="showContextWarnings"][data-checked="true"] .pv-cw-2 .pv-cw-val { color: #d4940a; font-weight: 600; }
    [data-setting-card="showContextWarnings"][data-checked="true"] .pv-cw-3 .pv-cw-val { color: #e06c75; font-weight: 600; }
    /* Request failure lens: unchecked hides 3rd error pill, checked shows it */
    .pv-err-strip { display: flex; align-items: center; gap: 6px; }
    .pv-err-strip .pv-pill { flex: 0 0 auto; }
    .pv-pill-err { color: #e06c75; background: rgba(224,108,117,.14); font-weight: 600; max-width: 120px; opacity: 1; overflow: hidden; transition: max-width .22s ease, opacity .18s ease, padding .22s ease; }
    [data-setting-card="showRequestErrors"][data-checked="false"] .pv-pill-err { max-width: 0; opacity: 0; padding-left: 0; padding-right: 0; }
    .pv-req-line { display: flex; }
    .pv-req-pill { flex: 1; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 8px; transition: opacity .18s ease; }
    .pv-req-pill b { font-weight: 500; color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent); }
    [data-setting-card="showRequestMetrics"][data-checked="false"] .pv-req-pill { opacity: .38; }
    /* Speed breathing & cooldown */
    .pv-speed-cap { display: flex; align-items: center; }
    .pv-speed-cap .pv-pill { gap: 5px; }
    .pv-sc-val { display: inline-flex; align-items: center; gap: 4px; max-width: 90px; opacity: 1; overflow: hidden; white-space: nowrap; transition: max-width .22s ease, opacity .18s ease, margin .22s ease; }
    [data-setting-card="showSpeed"][data-checked="false"] .pv-sc-val { max-width: 0; opacity: 0; margin-left: -5px; }
    .pv-sc-val .pv-sa-dot { display: none; }
    [data-setting-card="showSpeed"][data-speed-fx="true"] .pv-sc-val { color: light-dark(#16a34a, #4ea84e); font-weight: 600; }
    [data-setting-card="showSpeed"][data-speed-fx="true"] .pv-sc-val .pv-sa-dot { display: inline-block; }
    .pv-sa-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; flex-shrink: 0; animation: dk-speed-breathe 1.2s ease-in-out infinite; }
    [data-setting-card="showSpeed"][data-speed-fx="true"]:hover .pv-sc-val,
    [data-setting-card="showSpeed"][data-speed-fx="true"]:focus-within .pv-sc-val { animation: pv-speed-lifecycle 3.6s ease-in-out infinite; }
    @keyframes dk-speed-breathe { 0%,100% { opacity: 1; transform: scale(1); } 50% { opacity: .35; transform: scale(.78); } }
    @keyframes pv-speed-lifecycle { 0%,60% { color: light-dark(#16a34a, #4ea84e); } 75%,95% { color: var(--muted-foreground, #8e8e93); } 100% { color: light-dark(#16a34a, #4ea84e); } }
    @media (prefers-reduced-motion: reduce) {
      .setting-card *, .setting-card *::before, .setting-card *::after { animation: none !important; transition: none !important; }
    }
    .quota-meter { display: inline-block; flex: 1; min-width: 20px; max-width: none; height: 4px; background: rgba(142,142,147,.24); border-radius: 99px; overflow: hidden; }
    .quota-meter > span { display: block; height: 100%; border-radius: inherit; }
    .generation-block { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border, rgba(142,142,147,.24)); color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
    .generation-grid { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 10px; align-items: baseline; }
    .generation-row { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; font-size: 13.5px; font-weight: 400; color: var(--muted-foreground, #8e8e93); }
    [data-generation-row="speed"] { justify-self: end; }
    .generation-row > :first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .generation-row > :last-child { flex-shrink: 0; white-space: nowrap; font-weight: 500; color: var(--foreground, #ebebeb); color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent); }
    [data-generation-row="timing"] > :last-child { font-weight: 400; color: var(--muted-foreground, #8e8e93); }
    .generation-heading { margin-bottom: 8px; font-size: 13.5px; font-weight: 500; color: var(--foreground, #ebebeb); color: color-mix(in srgb, var(--foreground, #ebebeb) 88%, transparent); }
    .generation-row[hidden], [data-generation-group][hidden] { display: none; }
    .panel .list { row-gap: var(--agy-row-gap); }
    .panel .quota-group { margin: 0; min-width: 0; }
    .panel .quota-group-title { margin-bottom: var(--agy-row-gap); }
    .panel .quota-bucket { margin-bottom: var(--agy-row-gap); }
    .panel .quota-bucket:last-child { margin-bottom: 0; }
    .panel .generation-block { margin-top: var(--agy-section-gap); padding-top: var(--agy-section-gap); }
    .panel [data-generation-block]:not([hidden]) + [data-turn-metrics-block] { border-top: 0; padding-top: 0; margin-top: var(--agy-section-gap); }
    .panel .generation-grid { row-gap: var(--agy-row-gap); }
    .panel .generation-heading { margin-bottom: var(--agy-row-gap); }
    body[data-quota-indicator="bar"] .quota-right { min-width: 0; justify-content: flex-start; }
    body[data-quota-indicator="bar"] .quota-right > span:first-child { min-width: 34px; text-align: right; }
    body[data-quota-indicator="bar"] .quota-line1 { grid-template-columns: 54px minmax(0, 1fr) minmax(46px, auto); }
    body[data-language^="zh"] .quota-line1 { grid-template-columns: 42px minmax(58px, 1fr) minmax(46px, auto); }
    body[data-language^="zh"][data-quota-indicator="bar"] .quota-line1 { grid-template-columns: 42px minmax(0, 1fr) minmax(46px, auto); }
    .quota-group:not(:has(.quota-mid:not(:empty))) .quota-line1 { grid-template-columns: 54px minmax(0, 1fr); }
    body[data-language^="zh"] .quota-group:not(:has(.quota-mid:not(:empty))) .quota-line1 { grid-template-columns: 42px minmax(0, 1fr); }
    .quota-group:not(:has(.quota-mid:not(:empty))) .quota-mid { display: none; }
    @container stats (max-width: 419.98px) {
      .stats-quota {
        display: grid;
        grid-template-columns: minmax(42px, auto) minmax(58px, 1fr) auto;
        column-gap: 8px;
      }
      body[data-quota-indicator="bar"] .stats-quota {
        grid-template-columns: minmax(42px, auto) minmax(0, 1fr) auto;
      }
      .stats-quota > .quota-group,
      .stats-quota > .quota-group > .quota-bucket,
      .stats-quota > .quota-group > .quota-bucket > .quota-line1 {
        grid-column: 1 / -1;
        display: grid;
        grid-template-columns: subgrid;
      }
      .stats-quota > .quota-group > .quota-group-title {
        grid-column: 1 / -1;
      }
      .stats-quota > .quota-group + .quota-group {
        margin-top: 9px;
      }
    }
    @container stats (min-width: 420px) {
      .stats-layout {
        gap: calc(var(--agy-section-gap, 6px) + 6px);
      }
      .stats-context,
      .panel .quota-group {
        padding: calc(var(--agy-pad-y, 8px) + 4px) calc(var(--agy-pad-x, 10px) + 4px);
        border-radius: 14px;
        border: 1px solid var(--border, rgba(142, 142, 147, 0.24));
        background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent));
        box-shadow: var(--opt-card-shadow, none);
      }
      .divider {
        display: none;
      }
      .stats-quota {
        grid-template-columns: repeat(auto-fit, minmax(195px, 1fr));
        gap: calc(var(--agy-section-gap, 6px) + 4px);
      }
    }
    @container stats (min-width: 540px) {
      .stats-layout {
        grid-template-columns: clamp(250px, 36%, 350px) minmax(0, 1fr);
        align-items: start;
      }
      .stats-layout:has(> #quota-root:empty) {
        grid-template-columns: minmax(0, 380px);
        justify-content: center;
      }
      .stats-quota {
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      }
    }
    body:not([data-context-layout="rows"]) .item-pct { display: none; }
    body[data-column-percent="true"]:not([data-context-layout="rows"]) .item-pct { display: block; }
    body[data-column-label="false"]:not([data-context-layout="rows"]) .item-label,
    body[data-column-value="false"]:not([data-context-layout="rows"]) .item-k { display: none; }
    body[data-context-layout="rows"] .list { grid-template-columns: auto minmax(0, 1fr) auto auto; column-gap: 8px; align-items: center; }
    body[data-context-layout="rows"] .item-row,
    body[data-turn-layout="rows"] .turn-bar-item { grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
    body[data-context-layout="rows"] .item-body { grid-column: 2 / -1; display: grid; grid-template-columns: subgrid; align-items: center; }
    body[data-context-layout="rows"] .item-label { grid-column: 1; grid-row: 1; }
    body[data-context-layout="rows"] .item-pct { grid-column: 2; grid-row: 1; justify-self: end; }
    body[data-context-layout="rows"] .item-k { grid-column: 3; grid-row: 1; justify-self: end; }
    body[data-turn-layout="rows"] .turn-bar-list { grid-template-columns: auto minmax(0, 1fr) auto; column-gap: 8px; row-gap: var(--agy-row-gap); align-items: center; }
    body[data-turn-layout="rows"] .turn-bar-label { grid-column: 2; grid-row: 1; display: block; }
    body[data-turn-layout="rows"] .turn-bar-short { display: none; }
    body[data-turn-layout="rows"] .turn-bar-item[data-turn-row="requests"] { container-type: normal; }
    body[data-context-layout="rows"] .item-pct { margin-right: 4px; }
    body[data-turn-layout="rows"] .turn-bar-val { grid-column: 3; grid-row: 1; justify-self: end; }
    body[data-context-layout="rows"] .item-row > .dot,
    body[data-turn-layout="rows"] .turn-bar-line { grid-column: 1; grid-row: 1; align-self: center; width: 10px; height: 10px; margin: 0; border-radius: 3px; }
    body[data-context-marker="dot"][data-context-layout="rows"] .item-row > .dot,
    body[data-turn-marker="dot"][data-turn-layout="rows"] .turn-bar-line { border-radius: 50%; }
    body[data-show-context-breakdown="false"] .panel .list { display: none; }
    .item-label { order: var(--agy-order-label, 0); }
    .item-k { order: var(--agy-order-value, 1); }
    .item-pct { order: var(--agy-order-percent, 2); }
    body[data-label-case="lowercase"] .panel .cache-left,
    body[data-label-case="lowercase"] .panel .used-pct,
    body[data-label-case="lowercase"] .panel .item-label,
    body[data-label-case="lowercase"] .panel .turn-bar-label,
    body[data-label-case="lowercase"] .panel .turn-bar-short,
    body[data-label-case="lowercase"] .panel .quota-label { text-transform: lowercase; }
    .cdp-notice { max-width: 1120px; margin: 0 auto 10px; padding: 8px 10px; border-radius: 7px; border: 1px solid color-mix(in srgb, #e0a030 45%, transparent); background: color-mix(in srgb, #e0a030 8%, var(--background, #141414)); font-size: 12px; color: var(--muted-foreground, #8e8e93); }
    .cdp-notice[hidden] { display: none; }
    .cdp-notice-title { font-weight: 600; color: var(--foreground, #ebebeb); margin-bottom: 3px; }
    .cdp-notice p { margin: 0 0 4px; }
    .cdp-notice summary { cursor: pointer; color: var(--foreground, #ebebeb); }
    .cdp-notice ol { margin: 5px 0 0; padding-left: 18px; display: grid; gap: 4px; }
    .cdp-notice code { user-select: text; font-family: ui-monospace, Consolas, monospace; font-size: 11px; padding: 0 3px; border-radius: 3px; background: color-mix(in srgb, var(--foreground, #ebebeb) 8%, transparent); color: var(--foreground, #ebebeb); word-break: break-all; }
    .cdp-notice pre { margin: 4px 0 0; }
    .cdp-notice pre code { display: block; padding: 5px 7px; white-space: pre; word-break: normal; }
    .stats-history { width: 100%; min-width: 0; overflow: hidden; margin-top: calc(var(--agy-section-gap, 6px) + 6px); padding-top: calc(var(--agy-section-gap, 6px) + 4px); border-top: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-variant-numeric: tabular-nums; }
    .stats-history[hidden] { display: none; }
    .hist-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: var(--agy-section-gap, 6px); }
    .hist-badge { font-size: 11px; padding: 1px 6px; border-radius: 99px; background: rgba(212, 148, 10, 0.16); color: #d4940a; border: 1px solid rgba(212, 148, 10, 0.35); }
    .hist-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin-bottom: calc(var(--agy-section-gap, 6px) + 4px); min-width: 0; }
    .hist-kpi-item { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 5px; align-items: stretch; min-width: 0; }
    .hist-kpi-line { width: 2.5px; margin: 2px 0; border-radius: 99px; background: color-mix(in srgb, var(--muted-foreground, #8e8e93) 55%, transparent); flex-shrink: 0; }
    .hist-kpi-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .hist-kpi-label { font-size: 12.5px; color: var(--muted-foreground, #8e8e93); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .hist-kpi-val { font-size: 13px; color: var(--foreground, currentColor); color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .hist-charts-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; margin-bottom: calc(var(--agy-section-gap, 6px) + 4px); min-width: 0; }
    .hist-chart-card { padding: 7px 9px; border-radius: 7px; border: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 72%, transparent); background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); min-width: 0; overflow: hidden; }
    .hist-chart-top { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin-bottom: 4px; font-size: 12px; color: var(--foreground, currentColor); color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); font-weight: 500; }
    .hist-chart-meta { font-size: 11.5px; font-weight: 400; color: var(--muted-foreground, #8e8e93); white-space: nowrap; }
    .hist-tabs { display: inline-flex; gap: 2px; padding: 2px; border-radius: 6px; background: color-mix(in srgb, var(--foreground, currentColor) 6%, transparent); border: 1px solid color-mix(in srgb, var(--foreground, currentColor) 10%, transparent); margin-bottom: 6px; }
    .hist-tab { border: 0; border-radius: 6px; padding: 3px 9px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 12px; cursor: pointer; }
    .hist-tab[data-active="true"] { background: var(--card, color-mix(in srgb, var(--foreground, currentColor) 14%, transparent)); color: var(--foreground, currentColor); font-weight: 500; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
    .hist-list { display: flex; flex-direction: column; gap: 4px; max-height: 220px; overflow-y: auto; scrollbar-width: thin; min-width: 0; }
    .hist-turn-item { display: flex; flex-direction: column; border-radius: 8px; background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); min-width: 0; }
    .hist-row { display: grid; grid-template-columns: 36px minmax(0, 1fr) minmax(0, 1fr) auto; align-items: center; gap: 6px; padding: 5px 8px; border-radius: 8px; background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); font-size: 12px; color: var(--muted-foreground, #8e8e93); min-width: 0; }
    .hist-row-turn { width: 100%; border: 0; margin: 0; font: inherit; font-size: 12px; text-align: left; cursor: pointer; background: transparent; grid-template-columns: 36px minmax(0, 1fr) auto; transition: background-color 120ms ease; }
    .hist-row-turn:hover { background: color-mix(in srgb, var(--foreground, currentColor) 4%, transparent); }
    .hist-row-req { width: 100%; border: 0; margin: 0; font: inherit; font-size: 12px; text-align: left; cursor: pointer; background: transparent; grid-template-columns: 36px minmax(0, 1fr) auto auto; transition: background-color 120ms ease; }
    .hist-row-req:hover { background: color-mix(in srgb, var(--foreground, currentColor) 4%, transparent); }
    .hist-turn-chev { display: inline-block; margin-left: 4px; opacity: 0.55; font-size: 10px; transition: transform 140ms ease; }
    .hist-row-turn[aria-expanded="true"] .hist-turn-chev, .hist-row-req[aria-expanded="true"] .hist-turn-chev { transform: rotate(180deg); }
    .hist-turn-detail { padding: 3px 8px 6px 50px; font-size: 11px; color: var(--muted-foreground, #8e8e93); display: flex; flex-direction: column; gap: 2px; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 55%, transparent); }
    .hist-turn-detail[hidden] { display: none; }
    .hist-turn-detail-line { display: flex; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
    .hist-turn-detail-sub { opacity: 0.85; word-break: break-word; }
    .hist-id { font-weight: 500; color: var(--foreground, currentColor); white-space: nowrap; }
    .hist-cell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .hist-ctx { white-space: nowrap; text-align: right; color: var(--muted-foreground, #8e8e93); font-variant-numeric: tabular-nums; }
    .hist-right { font-weight: 500; color: var(--foreground, currentColor); white-space: nowrap; text-align: right; }
    .hist-empty { font-size: 12px; color: var(--muted-foreground, #8e8e93); padding: 8px 0; text-align: center; }
    .hist-mtag { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; padding: 1px 5px; border-radius: 4px; font-size: 11px; font-weight: 500; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--foreground, currentColor); }
    .hist-mtag[data-phase="plan"] { background: rgba(99, 102, 241, 0.16); color: light-dark(#4f46e5, #818cf8); }
    .hist-mtag[data-phase="execute"] { background: rgba(16, 185, 129, 0.16); color: light-dark(#059669, #34d399); }
    .model-step-bar { display: flex; flex-direction: column; gap: 5px; padding-bottom: var(--agy-section-gap, 6px); margin-bottom: var(--agy-section-gap, 6px); border-bottom: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-variant-numeric: tabular-nums; }
    .model-step-bar[hidden] { display: none; }
    .model-step-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
    .model-step-left { display: inline-flex; align-items: center; gap: 5px; min-width: 0; overflow: hidden; }
    .model-phase-pill { flex-shrink: 0; font-size: 11px; font-weight: 500; padding: 1px 6px; border-radius: 99px; background: color-mix(in srgb, var(--foreground, currentColor) 10%, transparent); color: var(--muted-foreground, #8e8e93); }
    .model-phase-pill[data-phase="plan"] { background: rgba(99, 102, 241, 0.18); color: light-dark(#4f46e5, #818cf8); }
    .model-phase-pill[data-phase="execute"] { background: rgba(16, 185, 129, 0.18); color: light-dark(#059669, #34d399); }
    .model-phase-pill[data-phase="subagent"] { background: color-mix(in srgb, var(--foreground, currentColor) 9%, transparent); color: color-mix(in srgb, var(--foreground, currentColor) 84%, transparent); }
    .model-subagent-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; font-size: 11.5px; color: var(--muted-foreground, #8e8e93); }
    .model-subagent-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .model-parent-link { flex-shrink: 0; border: 0; padding: 1px 6px; border-radius: 5px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 11.5px; cursor: pointer; transition: background-color 120ms ease, color 120ms ease; }
    .model-parent-link:hover { background: color-mix(in srgb, var(--foreground, currentColor) 7%, transparent); color: var(--foreground, #ebebeb); }
    .stats-subagents { width: 100%; min-width: 0; overflow: hidden; margin-top: calc(var(--agy-section-gap, 6px) + 6px); padding-top: calc(var(--agy-section-gap, 6px) + 4px); border-top: 1px solid var(--border, rgba(142, 142, 147, 0.24)); font-variant-numeric: tabular-nums; }
    .stats-subagents[hidden] { display: none; }
    .sub-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: var(--agy-section-gap, 6px); }
    .sub-head-left { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
    .sub-count-badge { font-size: 11px; font-weight: 500; padding: 0 6px; line-height: 17px; border-radius: 99px; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--muted-foreground, #8e8e93); }
    .sub-running-badge { font-size: 11px; font-weight: 500; padding: 1px 7px; border-radius: 99px; background: rgba(56, 139, 253, 0.14); color: light-dark(#2563eb, #60a5fa); white-space: nowrap; }
    .sub-list { display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow-y: auto; scrollbar-width: thin; min-width: 0; }
    .sub-item { display: flex; flex-direction: column; border-radius: 8px; background: color-mix(in srgb, var(--foreground, currentColor) 3%, transparent); min-width: 0; }
    .sub-item-nested { background: color-mix(in srgb, var(--foreground, currentColor) 2%, transparent); }
    .sub-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: 6px; width: 100%; border: 0; margin: 0; padding: 5px 8px; border-radius: 8px; background: transparent; color: var(--muted-foreground, #8e8e93); font: inherit; font-size: 12px; text-align: left; cursor: pointer; min-width: 0; transition: background-color 120ms ease; }
    .sub-row:hover { background: color-mix(in srgb, var(--foreground, currentColor) 4.5%, transparent); }
    .sub-dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; background: var(--muted-foreground, #8e8e93); }
    .sub-dot[data-status="running"] { background: light-dark(#2563eb, #60a5fa); animation: dk-speed-breathe 1.3s ease-in-out infinite; }
    .sub-dot[data-status="completed"] { background: light-dark(#16a34a, #4ea84e); }
    .sub-dot[data-status="failed"] { background: light-dark(#dc2626, #e06c75); }
    .sub-dot[data-status="interrupted"] { background: light-dark(#d97706, #d4940a); }
    .sub-role { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--foreground, currentColor); font-weight: 450; }
    .sub-mtag { max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 6px; border-radius: 4px; font-size: 11px; font-weight: 500; background: color-mix(in srgb, var(--foreground, currentColor) 7%, transparent); color: color-mix(in srgb, var(--foreground, currentColor) 84%, transparent); }
    .sub-mtag[data-phase="plan"] { background: rgba(99, 102, 241, 0.16); color: light-dark(#4f46e5, #818cf8); }
    .sub-mtag[data-phase="execute"] { background: rgba(16, 185, 129, 0.16); color: light-dark(#059669, #34d399); }
    .sub-stat { white-space: nowrap; font-size: 11px; color: var(--muted-foreground, #8e8e93); text-align: right; }
    .sub-chev { display: inline-block; margin-left: 4px; opacity: 0.55; font-size: 10px; transition: transform 140ms ease; }
    .sub-row[aria-expanded="true"] .sub-chev { transform: rotate(180deg); }
    .sub-detail { padding: 5px 8px 7px 20px; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 55%, transparent); display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--muted-foreground, #8e8e93); }
    .sub-detail[hidden], .sub-wf-body[hidden] { display: none; }
    .sub-detail-kv { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; min-width: 0; }
    .sub-detail-kv > span:first-child { flex-shrink: 0; }
    .sub-detail-val { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); font-weight: 450; }
    .sub-detail-slug { font-size: 10.5px; opacity: 0.72; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; }
    .sub-detail-note { opacity: 0.85; }
    .sub-detail-err { color: light-dark(#dc2626, #e06c75); font-weight: 500; }
    .sub-detail-actions { display: flex; justify-content: flex-end; padding-top: 3px; }
    .sub-open-btn { display: inline-flex; align-items: center; gap: 4px; border: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.28)) 85%, transparent); border-radius: 6px; padding: 2.5px 8px; background: var(--card, transparent); color: color-mix(in srgb, var(--foreground, currentColor) 88%, transparent); font: inherit; font-size: 11px; font-weight: 500; cursor: pointer; transition: background-color 120ms ease; }
    .sub-open-btn:hover { background: color-mix(in srgb, var(--foreground, currentColor) 7%, transparent); }
    .sub-wf-body { padding: 4px 5px 6px 12px; border-top: 1px solid color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 55%, transparent); display: flex; flex-direction: column; gap: 4px; }
    .sub-nested { margin-top: 3px; padding-top: 4px; border-top: 1px dashed color-mix(in srgb, var(--border, rgba(142, 142, 147, 0.24)) 70%, transparent); display: flex; flex-direction: column; gap: 3px; }
    .sub-nested-title { font-size: 10.5px; font-weight: 500; opacity: 0.78; }
    .model-step-name { font-size: 13px; font-weight: 500; color: var(--foreground, #ebebeb); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .model-effort-pill { flex-shrink: 0; font-size: 11px; font-weight: 500; padding: 1px 5px; border-radius: 4px; background: color-mix(in srgb, var(--foreground, currentColor) 8%, transparent); color: var(--muted-foreground, #8e8e93); }
    .model-effort-pill[data-effort="XHigh"] { background: rgba(168, 85, 247, 0.16); color: light-dark(#7e22ce, #c084fc); }
    .model-effort-pill[data-effort="High"] { background: rgba(56, 139, 253, 0.16); color: light-dark(#2563eb, #60a5fa); }
    .model-effort-pill[data-effort="Medium"] { background: rgba(20, 184, 166, 0.16); color: light-dark(#0f766e, #2dd4bf); }
    .model-effort-pill[data-effort="Low"] { background: rgba(113, 113, 122, 0.16); color: light-dark(#52525b, #a1a1aa); }
    .model-effort-pill[data-effort="auto"] { background: rgba(212, 148, 10, 0.16); color: light-dark(#b45309, #f59e0b); }
    .model-step-think { font-size: 12px; color: var(--muted-foreground, #8e8e93); white-space: nowrap; flex-shrink: 0; }
    .model-routing-row { display: flex; flex-wrap: wrap; gap: 4px; }
    .model-route-chip { font-size: 11px; padding: 1px 6px; border-radius: 5px; background: color-mix(in srgb, var(--foreground, currentColor) 6%, transparent); color: var(--muted-foreground, #8e8e93); white-space: nowrap; }
    .model-route-chip[data-phase="plan"] { background: rgba(99, 102, 241, 0.12); color: light-dark(#4f46e5, #a5b4fc); }
    .model-route-chip[data-phase="execute"] { background: rgba(16, 185, 129, 0.12); color: light-dark(#059669, #6ee7b7); }
    .model-route-chip b { font-weight: 500; color: inherit; }
    @container stats (min-width: 420px) {
      .stats-subagents,
      .stats-history {
        border-top: 0;
        padding: calc(var(--agy-pad-y, 8px) + 4px) calc(var(--agy-pad-x, 10px) + 4px);
        border-radius: 14px;
        border: 1px solid var(--border, rgba(142, 142, 147, 0.24));
        background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent));
        box-shadow: var(--opt-card-shadow, none);
      }
      .hist-chart-card {
        border-radius: 10px;
      }
    }
    @container stats (min-width: 480px) {
      .hist-charts-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media(pointer:coarse) { .pv-swatch { min-height: 40px; } }
    .dev-box { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--border, rgba(142,142,147,0.22)); background: var(--card, color-mix(in srgb, var(--foreground, #ebebeb) 3%, transparent)); font-size: 12px; margin-top: 6px; }
    .dev-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .dev-num { width: 72px; padding: 3px 6px; border-radius: 6px; border: 1px solid var(--border, rgba(142,142,147,0.28)); background: var(--background, transparent); color: inherit; font: inherit; text-align: right; }
    .dev-textarea { width: 100%; min-height: 82px; resize: vertical; padding: 7px 8px; border-radius: 8px; border: 1px solid var(--border, rgba(142,142,147,0.28)); background: var(--background, transparent); color: inherit; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; box-sizing: border-box; }
    .dev-actions { display: flex; flex-wrap: wrap; gap: 6px; }
    .dev-btn { border: 1px solid var(--border, rgba(142,142,147,0.28)); background: transparent; color: inherit; border-radius: 7px; padding: 4px 10px; font: inherit; font-size: 11.5px; cursor: pointer; }
    .dev-btn:hover { border-color: #388bfd; color: #388bfd; }
    .dev-btn-primary { background: #2563eb; border-color: #2563eb; color: #fff; }
    .dev-btn-primary:hover { color: #fff; filter: brightness(1.06); }
    .dev-btn[disabled] { opacity: 0.5; cursor: not-allowed; }
    .dev-msg { font-size: 11px; color: var(--muted-foreground, #8e8e93); }
    ${buildDevConsoleStyles()}
  </style>
</head>
<body>
  <main class="sidebar-content">
  <div class="sidebar-nav">
    <div class="sidebar-tabs" role="tablist" aria-label="Sidebar 页面" data-view="stats">
      <button type="button" id="sidebar-tab-stats" role="tab" aria-selected="true" aria-controls="sidebar-stats" tabindex="0">统计</button>
      <span class="sidebar-toggle-track" aria-hidden="true"><span class="sidebar-toggle-thumb"></span></span>
      <button type="button" id="sidebar-tab-settings" role="tab" aria-selected="false" aria-controls="sidebar-settings" tabindex="-1">设置</button>
      <button type="button" id="sidebar-tab-dev" role="tab" aria-selected="false" aria-controls="sidebar-dev" tabindex="-1">开发</button>
    </div>
  </div>
  <aside class="cdp-notice" id="cdp-notice" role="status" hidden>
    <div class="cdp-notice-title" id="cdp-notice-title" data-cdp-i18n="cdpTitle">底栏透镜未启用</div>
    <p id="cdp-notice-body" data-cdp-i18n="cdpBody"></p>
    <details id="cdp-notice-default-steps">
      <summary data-cdp-i18n="cdpHow">设置方法</summary>
      <ol>
        <li><span data-cdp-i18n="cdpScript"></span> <code>powershell -ExecutionPolicy Bypass -File scripts\\enable-cdp.ps1</code></li>
        <li><span data-cdp-i18n="cdpManual"></span> <code>--remote-debugging-port=0</code></li>
        <li data-cdp-i18n="cdpRestart"></li>
      </ol>
    </details>
    <details id="cdp-notice-wsl-steps" hidden>
      <summary data-cdp-i18n="cdpHow">设置方法</summary>
      <ol>
        <li><span data-cdp-i18n="cdpWslNatStep"></span><pre><code>[wsl2]
networkingMode=mirrored</code></pre></li>
        <li data-cdp-i18n="cdpRestart"></li>
      </ol>
    </details>
    <details id="cdp-notice-ssh-steps" hidden>
      <summary data-cdp-i18n="cdpHow">设置方法</summary>
      <ol>
        <li data-cdp-i18n="cdpSshStep1"></li>
        <li data-cdp-i18n="cdpSshStep2"></li>
      </ol>
    </details>
  </aside>
  <div class="panel sidebar-view" id="sidebar-stats" role="tabpanel" aria-labelledby="sidebar-tab-stats" tabindex="0">
    <div class="stats-layout">
      <section class="stats-context">
        <div id="model-step-bar" class="model-step-bar" hidden></div>
        <div class="cache-bar" id="row-cached">
          <div class="cache-left"><span data-i18n="cache">Cache</span><span class="cache-pct" id="val-cache-hit">0%</span><span class="dot" id="dot-cached" style="display:inline-flex;align-items:center;justify-content:center;background:transparent"></span></div>
          <div class="cache-k" id="val-cache-hit-k"></div>
        </div>

        <div class="summary-row">
          <div class="used-pct" data-context-tip="overview"><span id="used-pct">0%</span> <span data-i18n="used">used</span></div>
          <div class="used-fraction" id="used-fraction" data-context-tip="overview">0 / --</div>
        </div>

        <div class="progress-track" id="progress-track" data-context-tip="overview">
          <div class="progress-track-fill">
            <div class="seg" id="seg-turn0" style="width: 0%; background: #d4940a"></div>
            <div class="seg" id="seg-read" style="width: 0%; background: #388bfd"></div>
            <div class="seg" id="seg-think" style="width: 0%; background: #00b386"></div>
            <div class="seg" id="seg-out" style="width: 0%; background: #e86a24"></div>
          </div>
          <span class="compact-mark" id="compact-mark" aria-hidden="true" hidden></span>
        </div>

        <div class="list">
          <div class="item-row" id="row-turn0" data-context-tip="turn0">
            <span class="dot" style="background:#d4940a"></span>
            <div class="item-body"><span class="item-label" data-i18n="turn0">Turn0</span><span class="item-k" id="val-turn0-k">0</span><span class="item-pct" id="val-turn0-pct">0%</span></div>
          </div>

          <div class="item-row" id="row-read" data-context-tip="read">
            <span class="dot" style="background:#388bfd"></span>
            <div class="item-body"><span class="item-label" data-i18n="read">Read</span><span class="item-k" id="val-read-k">0</span><span class="item-pct" id="val-read-pct">0%</span></div>
          </div>

          <div class="item-row" id="row-think" data-context-tip="think">
            <span class="dot" style="background:#00b386"></span>
            <div class="item-body"><span class="item-label" data-i18n="think">Think</span><span class="item-k" id="val-think-k">0</span><span class="item-pct" id="val-think-pct">0%</span></div>
          </div>

          <div class="item-row" id="row-out" data-context-tip="write">
            <span class="dot" style="background:#e86a24"></span>
            <div class="item-body"><span class="item-label" data-i18n="write">Write</span><span class="item-k" id="val-out-k">0</span><span class="item-pct" id="val-out-pct">0%</span></div>
          </div>
        </div>

        <div class="generation-block" data-generation-block>
          ${presentation.generationMarkup()}
        </div>
        ${presentation.turnMetricsMarkup()}
      </section>
      <div class="divider"></div>
      <div id="quota-root" class="stats-quota"></div>
    </div>
    <section id="subagents-root" class="stats-subagents" hidden></section>
    <section id="history-root" class="stats-history" hidden></section>
  </div>

  <section class="settings sidebar-view" id="sidebar-settings" role="tabpanel" aria-labelledby="sidebar-tab-settings" tabindex="0" hidden>
    ${renderPickCard('settingsLanguage', [
      ['en', '', 'EN'],
      ['zh-CN', '', '简'],
      ['zh-TW', '', '繁'],
      ['ja', '', '日'],
    ])}
    ${renderPickCard('language', [
      ['en', '', 'EN'],
      ['zh-CN', '', '简'],
      ['zh-TW', '', '繁'],
      ['ja', '', '日'],
    ])}

    <div class="settings-scope" data-i18n="appearanceSection"></div>
    ${renderPickCard('panelLayout', [
      ['natural', 'naturalLayout', '<span class="pv-ico-layout"><i class="pv-il-tall"></i><i class="pv-il-short"></i></span>'],
      ['matched', 'matchedLayout', '<span class="pv-ico-layout"><i class="pv-il-tall"></i><i class="pv-il-tall"></i></span>'],
    ])}
    ${renderPickCard('density', [
      ['compact', 'compact', '<span class="pv-ico-density pv-id-compact"><i></i><i></i><i></i></span>'],
      ['standard', 'standard', '<span class="pv-ico-density pv-id-standard"><i></i><i></i><i></i></span>'],
      ['spacious', 'spacious', '<span class="pv-ico-density pv-id-spacious"><i></i><i></i><i></i></span>'],
    ])}
    ${renderPickCard('labelCase', [
      ['lowercase', 'lowercase', 'aa'],
      ['titlecase', 'titlecase', 'Aa'],
    ])}
    ${renderPickCard('quotaIndicator', [
      ['ring', 'ring', PV_SVG.ring],
      ['bar', 'bar', '<span class="pv-ico-bar"><i></i></span>'],
    ])}
    ${renderPickCard('resetFormat', [
      ['compact', 'compactTime', '4h 55m'],
      ['localized', 'localizedTime', '<span data-stats-i18n="localizedTimeSample"></span>'],
    ])}

    <div class="settings-scope" data-settings-scope="features" data-i18n="featuresSection"></div>
    ${renderCheckCard({ id: 'setting-highlight-active-model', key: 'highlightActiveModel', checked: false })}
    ${renderCheckCard({ id: 'setting-hide-unavailable-quota', key: 'hideUnavailableQuota', checked: DEFAULT_SETTINGS.hideUnavailableQuota })}
    ${renderCheckCard({ id: 'setting-cache-warnings', key: 'showCacheWarnings', checked: true })}
    ${renderCheckCard({ id: 'setting-context-warnings', key: 'showContextWarnings', checked: true })}
    ${renderCheckCard({ id: 'setting-request-errors', key: 'showRequestErrors', checked: true })}
    <div class="setting-card setting-speed-pair metric-setting" data-setting-card="showSpeed" data-checked="true" data-speed-fx="false">
      <div class="setting-head setting-pair-head">
        <div class="setting-pair-item">
          <label class="setting-check">
            <input id="setting-show-speed" name="showSpeed" type="checkbox" checked aria-describedby="help-speed-pair" />
            <span data-i18n="showSpeed"></span>
          </label>
        </div>
        <div class="setting-pair-item" data-setting-card="speedAnimation" data-checked="false" data-parent-off="false">
          <label class="setting-check">
            <input id="setting-speed-animation" name="speedAnimation" type="checkbox" aria-describedby="help-speed-pair" />
            <span data-i18n="speedAnimation"></span>
          </label>
        </div>
        <span class="setting-help-dot" aria-hidden="true">?</span>
      </div>
      <div class="setting-preview" aria-hidden="true">
        <div class="pv-speed-cap">
          <span class="pv-pill">${PV_SVG.db}<span>42%</span><span class="pv-sc-val"><span class="pv-sa-dot"></span><span>38.4 tok/s</span></span></span>
        </div>
      </div>
      <div class="metric-help" id="help-speed-pair" role="tooltip" data-i18n="speedPairTip"></div>
    </div>
    <div class="setting-card setting-option-card" data-setting-card="showContextBreakdown" data-layout-key="contextLayout" data-checked="true" data-layout="columns">
      <div class="setting-head setting-pair-head">
        <div class="setting-pair-item"><label class="setting-check"><input id="setting-show-context-breakdown" name="showContextBreakdown" type="checkbox" checked /><span data-i18n="showContextBreakdown"></span></label></div>
        <div class="setting-opts">${renderSeg('contextLayout', LAYOUT_OPTIONS)}<span class="setting-opts-extra" data-for-layout="rows">${renderSeg('contextMarker', MARKER_OPTIONS)}</span></div>
      </div>
    </div>
    <div class="pv-detail-pop" data-preview-group="context" data-open="true" data-layout="columns">
      <div class="pv-detail-card pv-fields" data-for-layout="columns" data-field-editor data-order-setting="columnOrder">${renderFieldEditor(DEFAULT_SETTINGS, presentation.dictionaries.en)}</div>
      <div class="pv-detail-card pv-live" data-for-layout="rows" aria-hidden="true"><div class="list">
        ${PV_CONTEXT_ITEMS.map(([key, color, value, pct]) => `<div class="item-row"><span class="dot" style="background:${color}"></span><div class="item-body"><span class="item-label" data-i18n="${key}"></span><span class="item-k">${value}</span><span class="item-pct">${pct}</span></div></div>`).join('')}
      </div></div>
    </div>
    ${renderCheckCard({ id: 'setting-show-request-metrics', helpId: 'request-metrics', key: 'showRequestMetrics', tip: 'requestSectionTip', checked: true })}
    <div class="setting-card setting-option-card metric-setting" data-setting-card="showTurnMetrics" data-layout-key="turnLayout" data-checked="${DEFAULT_SETTINGS.showTurnMetrics}" data-layout="columns">
      <div class="setting-head setting-pair-head">
        <div class="setting-pair-item"><label class="setting-check"><input id="setting-show-turn-metrics" name="showTurnMetrics" type="checkbox"${DEFAULT_SETTINGS.showTurnMetrics ? ' checked' : ''} aria-describedby="help-turn-metrics" /><span data-i18n="showTurnMetrics"></span></label></div>
        <div class="setting-opts">${renderSeg('turnLayout', LAYOUT_OPTIONS)}<span class="setting-opts-extra" data-for-layout="rows">${renderSeg('turnMarker', MARKER_OPTIONS)}</span></div>
        <span class="setting-help-dot" aria-hidden="true">?</span>
      </div>
      <div class="metric-help" id="help-turn-metrics" role="tooltip" data-i18n="turnSectionTip"></div>
    </div>
    <div class="pv-detail-pop" data-preview-group="turn" data-open="${DEFAULT_SETTINGS.showTurnMetrics}" aria-hidden="true">
      <div class="pv-detail-card pv-live"><div class="turn-bar-list">
        ${PV_TURN_ITEMS.map(([key, labelKey, value]) => `<div class="turn-bar-item" data-turn-row="${key}"><span class="turn-bar-line"></span><span class="turn-bar-label" data-i18n="${labelKey}"></span>${key === 'requests' ? '<span class="turn-bar-short" data-i18n="turnReqsShort" aria-hidden="true">Re</span>' : ''}<span class="turn-bar-val">${value}</span></div>`).join('')}
      </div></div>
    </div>

    <div class="settings-scope" data-settings-scope="optical" data-i18n="opticalSection"></div>
    ${renderPickCard('opticalLightTheme', [
      ['crystal', 'optCrystal', '<span data-i18n="optCrystal"></span>'],
      ['alabaster', 'optAlabaster', '<span data-i18n="optAlabaster"></span>'],
      ['native', 'optNative', '<span data-i18n="optNative"></span>'],
    ])}
    ${renderPickCard('opticalDarkTheme', [
      ['obsidian', 'optObsidian', '<span data-i18n="optObsidian"></span>'],
      ['warm', 'optWarm', '<span data-i18n="optWarm"></span>'],
      ['native', 'optNative', '<span data-i18n="optNative"></span>'],
    ])}
    ${renderCheckCard({ id: 'setting-optical-prism', key: 'opticalPrismRim', checked: DEFAULT_SETTINGS.opticalPrismRim })}
    ${renderCheckCard({ id: 'setting-optical-glass', key: 'opticalGlass', checked: DEFAULT_SETTINGS.opticalGlass })}
    ${renderCheckCard({ id: 'setting-optical-motion', key: 'opticalMotion', checked: DEFAULT_SETTINGS.opticalMotion })}
    ${renderCheckCard({ id: 'setting-optical-code', key: 'opticalCodeTools', checked: DEFAULT_SETTINGS.opticalCodeTools })}

    <div class="settings-scope" data-settings-scope="updates" data-i18n="updatesSection"></div>
    ${renderPickCard('updateChannel', [
      ['stable', 'updateChannelStable', '<span data-i18n="updateChannelStable"></span>'],
      ['preview', 'updateChannelPreview', '<span data-i18n="updateChannelPreview"></span>'],
      ['dev', 'updateChannelDev', '<span data-i18n="updateChannelDev"></span>'],
    ])}
    ${renderCheckCard({ id: 'setting-auto-check-updates', key: 'autoCheckUpdates', checked: DEFAULT_SETTINGS.autoCheckUpdates })}
    <div class="dev-box" data-upd-box>
      <div class="dev-row"><strong data-upd-ver>v${readCurrentPluginVersion()}</strong><span class="dev-msg" data-upd-status>准备就绪</span></div>
      <div class="dev-actions">
        <button type="button" class="dev-btn" data-upd-btn="check">立即检查</button>
        <button type="button" class="dev-btn dev-btn-primary" data-upd-btn="apply" hidden>一键更新</button>
      </div>
    </div>
  </section>

  ${buildDevConsoleMarkup({ version: readCurrentPluginVersion(), extensionsDir: extManager.dir })}

  </main>
  <script>
    ${getPresentationScript()}
    const presentation = globalThis.__agyPrismPresentation;
    ${renderFieldEditor.toString()}
    let prefs = ${JSON.stringify(DEFAULT_SETTINGS)};
    let labels = presentation.apply(document.body, prefs);
    let settingsLabels = presentation.dictionaries[prefs.settingsLanguage];
    let savingSettings = false;
    let settingsEpoch = 0;
    let lastData = null;
    const sidebarTabs = document.querySelector('.sidebar-tabs');
    let sidebarView = 'stats';
    const sidebarViews = ['stats', 'settings', 'dev'];
    const sidebarScroll = { stats: 0, settings: 0, dev: 0 };
    function apiOptions(path) {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token') || window.sidecar?.token || '';
      const query = new URLSearchParams();
      if (token) query.set('token', token);
      const sep = path.includes('?') ? '&' : '?';
      return { url: path + (query.size ? sep + query : ''), headers: token ? { 'X-Sidecar-Token': token } : {} };
    }
    function selectSidebarView(view, focus = false) {
      if (view !== 'stats' && view !== 'settings' && view !== 'dev') return;
      if (view !== sidebarView) {
        sidebarScroll[sidebarView] = window.scrollY;
        sidebarView = view;
        sidebarTabs.dataset.view = view;
        for (const name of sidebarViews) {
          const selected = name === view;
          const tab = document.getElementById('sidebar-tab-' + name);
          tab.setAttribute('aria-selected', String(selected));
          tab.tabIndex = selected ? 0 : -1;
          document.getElementById('sidebar-' + name).hidden = !selected;
        }
        renderCdpNotice();
        if (view === 'dev') {
          try { void devConsole?.refresh?.(); } catch {}
        }
        window.scrollTo({ top: sidebarScroll[view], behavior: 'instant' });
      }
      if (focus) document.getElementById('sidebar-tab-' + view).focus({ preventScroll: true });
    }
    for (const view of sidebarViews) {
      document.getElementById('sidebar-tab-' + view).addEventListener('click', () => selectSidebarView(view));
    }
    sidebarTabs.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const idx = sidebarViews.indexOf(sidebarView);
      const view = event.key === 'Home'
        ? 'stats'
        : event.key === 'End'
          ? 'dev'
          : event.key === 'ArrowLeft'
            ? sidebarViews[(idx + sidebarViews.length - 1) % sidebarViews.length]
            : sidebarViews[(idx + 1) % sidebarViews.length];
      selectSidebarView(view, true);
    });
    document.getElementById('row-cached').addEventListener('mouseenter', () => {
      if (lastData) document.getElementById('row-cached').title = presentation.cacheTooltip(lastData, labels, Date.now(), prefs);
    });
    for (const setting of document.querySelectorAll('.metric-setting')) {
      const resetHelp = () => {
        for (const other of document.querySelectorAll('.metric-setting')) other.dataset.helpDismissed = 'true';
        const help = setting.querySelector('.metric-help');
        if (help) {
          const roomAbove = setting.getBoundingClientRect().top - document.querySelector('.sidebar-nav').getBoundingClientRect().bottom;
          const below = roomAbove < help.getBoundingClientRect().height + 8;
          help.style.top = below ? 'calc(100% + 5px)' : 'auto';
          help.style.bottom = below ? 'auto' : 'calc(100% + 5px)';
        }
        setting.removeAttribute('data-help-dismissed');
      };
      setting.addEventListener('mouseenter', resetHelp);
      setting.addEventListener('focusin', resetHelp);
    }
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') for (const setting of document.querySelectorAll('.metric-setting')) setting.dataset.helpDismissed = 'true';
    });
    presentation.bindOpticalTooltips?.(document);
    function syncOpticalSurface(nextPrefs) {
      const isDark = document.body.classList.contains('vscode-dark') || Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      const picked = isDark ? nextPrefs?.opticalDarkTheme : nextPrefs?.opticalLightTheme;
      const valid = isDark ? ['obsidian', 'warm'] : ['crystal', 'alabaster'];
      if (valid.includes(picked)) document.body.dataset.optSurface = picked;
      else delete document.body.dataset.optSurface;
    }
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => syncOpticalSurface(prefs));
    let lastUpdateStatus = null;
    ${getDevConsoleClientScript()}
    function renderUpdateBox(st) {
      const box = document.querySelector('[data-upd-box]');
      if (!box || !st) return;
      lastUpdateStatus = st;
      const tDev = (k, fb) => {
        try { return devConsole?.t?.(k) || fb; } catch { return fb; }
      };
      const verEl = box.querySelector('[data-upd-ver]');
      const stEl = box.querySelector('[data-upd-status]');
      const applyBtn = box.querySelector('[data-upd-btn="apply"]');
      const checkBtn = box.querySelector('[data-upd-btn="check"]');
      if (verEl) verEl.textContent = 'v' + String(st.currentVersion || '');
      if (stEl) {
        stEl.textContent = st.applying
          ? tDev('updApplying', 'Updating...')
          : st.checking
            ? tDev('updChecking', 'Checking...')
            : st.error
              ? (tDev('updFailed', 'Failed: ') + st.error)
              : st.updateAvailable
                ? ((st.actionKind === 'switch' ? tDev('updSwitch', 'Switch to ') : tDev('updAvailable', 'New: ')) + (st.latest?.tag || ''))
                : (st.lastCheckedAt ? tDev('updUpToDate', 'Up to date') : tDev('updClickCheck', 'Click to check'));
      }
      if (applyBtn) {
        applyBtn.hidden = !st.updateAvailable || st.state === 'applied';
        applyBtn.disabled = Boolean(st.applying);
        applyBtn.textContent = st.actionKind === 'switch' ? tDev('updBtnSwitch', 'Switch') : tDev('updBtnApply', 'Update');
      }
      if (checkBtn) {
        checkBtn.disabled = Boolean(st.checking || st.applying);
        checkBtn.textContent = tDev('updBtnCheck', 'Check now');
      }
    }
    function applySettings(next) {
      prefs = { ...prefs, ...next };
      labels = presentation.apply(document.body, prefs);
      syncOpticalSurface(prefs);
      settingsLabels = presentation.dictionaries[prefs.settingsLanguage] || presentation.dictionaries['zh-CN'];
      sidebarTabs.lang = prefs.settingsLanguage;
      sidebarTabs.setAttribute('aria-label', settingsLabels.sidebarNavigation);
      document.getElementById('sidebar-tab-stats').textContent = settingsLabels.sidebarStats;
      document.getElementById('sidebar-tab-settings').textContent = settingsLabels.sidebarSettings;
      try { devConsole?.applyLocale?.(prefs.settingsLanguage || 'zh-CN'); } catch {}
      if (lastUpdateStatus) renderUpdateBox(lastUpdateStatus);
      else {
        const chkBtn = document.querySelector('[data-upd-btn="check"]');
        const stEl = document.querySelector('[data-upd-status]');
        if (chkBtn && devConsole?.t) chkBtn.textContent = devConsole.t('updBtnCheck');
        if (stEl && devConsole?.t) stEl.textContent = devConsole.t('updReady');
      }
      document.getElementById('sidebar-stats').lang = document.body.dataset.language;
      for (const select of document.querySelectorAll('.settings select[name]')) select.value = prefs[select.name];
      for (const checkbox of document.querySelectorAll('.settings input[name][type="checkbox"]')) {
        const checked = prefs[checkbox.name] === true;
        checkbox.checked = checked;
        const card = checkbox.closest('[data-setting-card]');
        if (card) card.dataset.checked = String(checked);
      }
      const speedCard = document.querySelector('[data-setting-card="showSpeed"]');
      if (speedCard) speedCard.dataset.speedFx = String(prefs.showSpeed !== false && prefs.speedAnimation === true);
      const speedAnimCard = document.querySelector('[data-setting-card="speedAnimation"]');
      if (speedAnimCard) speedAnimCard.dataset.parentOff = String(prefs.showSpeed === false);
      for (const card of document.querySelectorAll('.setting-option-card')) card.dataset.layout = prefs[card.dataset.layoutKey] === 'rows' ? 'rows' : 'columns';
      const contextPreview = document.querySelector('[data-preview-group="context"]');
      if (contextPreview) {
        contextPreview.dataset.open = String(prefs.showContextBreakdown !== false);
        contextPreview.dataset.layout = prefs.contextLayout === 'rows' ? 'rows' : 'columns';
      }
      renderFields();
      const turnPreview = document.querySelector('[data-preview-group="turn"]');
      if (turnPreview) turnPreview.dataset.open = String(prefs.showTurnMetrics !== false);
      updateControlState();
      for (const swatch of document.querySelectorAll('[data-pick-setting]')) {
        const active = String(prefs[swatch.dataset.pickSetting] === swatch.dataset.pickValue);
        swatch.dataset.active = active;
        swatch.setAttribute('aria-pressed', active);
        const label = settingsLabels[swatch.dataset.pickLabel] || ({ en: 'English', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', ja: '日本語' })[swatch.dataset.pickValue] || swatch.dataset.pickValue;
        const name = settingsLabels[swatch.dataset.pickSetting] + ': ' + label;
        swatch.setAttribute('aria-label', name);
        swatch.removeAttribute('title');
      }
      if (lastData) renderData(lastData);
    }
    async function saveSettings(patch) {
        if (savingSettings) return;
        const previous = { ...prefs };
        savingSettings = true;
        settingsEpoch++;
        applySettings(patch);
        updateControlState();
        try {
          const api = apiOptions('/api/settings');
          const res = await fetch(api.url, { method: 'POST', headers: { ...api.headers, 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
          const data = await res.json();
          if (!res.ok || data.error) throw new Error('Save failed');
          applySettings(data);
        } catch {
          applySettings(previous);
          window.alert(settingsLabels.saveFailed);
        } finally {
          settingsEpoch++;
          savingSettings = false;
          updateControlState();
        }
    }
    for (const select of document.querySelectorAll('.settings select[name], .settings input[name]')) {
      select.addEventListener('change', () => {
        const value = select.type === 'checkbox' ? select.checked : select.value;
        const patch = { [select.name]: value };
        if (select.name === 'showSpeed' && !value) patch.speedAnimation = false;
        void saveSettings(patch);
      });
    }
    const fieldEditor = document.querySelector('[data-field-editor]');
    const FIELD_KEYS = { label: 'columnLabel', value: 'columnValue', percent: 'columnPercent' };
    var fieldHtml = '';
    let draggedField = '';
    function renderFields() {
      const fieldEditor = document.querySelector('[data-field-editor]');
      if (!fieldEditor) return;
      const html = renderFieldEditor(prefs, settingsLabels);
      if (html === fieldHtml) return;
      // FLIP: animate rows from their old position so a moved row stays traceable.
      const before = new Map([...fieldEditor.children].map(row => [row.dataset.field, row.getBoundingClientRect().top]));
      fieldHtml = html;
      presentation.setSafeHtml(fieldEditor, presentation.rawHtml(html));
      for (const row of fieldEditor.children) {
        const delta = (before.get(row.dataset.field) ?? row.getBoundingClientRect().top) - row.getBoundingClientRect().top;
        if (!delta) continue;
        row.animate([{ transform: 'translateY(' + delta + 'px)' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
    }
    function fieldOrder() {
      return String(prefs.columnOrder || 'label,value,percent').split(',');
    }
    function visibleOrder(order) {
      return order.filter(field => prefs[FIELD_KEYS[field]] === true);
    }
    if (fieldEditor) {
      fieldEditor.addEventListener('click', event => {
        const toggle = event.target.closest('.pv-field-toggle');
        if (!toggle) return;
        const field = toggle.closest('.pv-field-row').dataset.field;
        const turnOn = prefs[FIELD_KEYS[field]] !== true;
        const order = fieldOrder().filter(f => f !== field);
        // Hidden lines drop to the end; a re-enabled line joins the end of the visible ones.
        order.splice(turnOn ? visibleOrder(order).length : order.length, 0, field);
        void saveSettings({ [FIELD_KEYS[field]]: turnOn, columnOrder: order.join(',') });
      });
      fieldEditor.addEventListener('dragstart', event => {
        const row = event.target.closest('.pv-field-row[draggable="true"]');
        if (!row) return;
        draggedField = row.dataset.field;
        row.dataset.dragging = 'true';
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', draggedField);
      });
      const clearDrop = () => { for (const row of fieldEditor.children) { delete row.dataset.drop; delete row.dataset.dragging; } };
      const dropTarget = event => {
        const row = event.target.closest('.pv-field-row[data-on="true"]');
        if (!row || !draggedField || row.dataset.field === draggedField) return null;
        const rect = row.getBoundingClientRect();
        return { row, place: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after' };
      };
      fieldEditor.addEventListener('dragover', event => {
        const target = dropTarget(event);
        for (const row of fieldEditor.children) if (row !== target?.row) delete row.dataset.drop;
        if (!target) return;
        event.preventDefault();
        target.row.dataset.drop = target.place;
      });
      fieldEditor.addEventListener('dragend', () => { clearDrop(); draggedField = ''; });
      fieldEditor.addEventListener('drop', event => {
        const target = dropTarget(event);
        clearDrop();
        if (!target) return;
        event.preventDefault();
        const order = fieldOrder().filter(f => f !== draggedField);
        order.splice(order.indexOf(target.row.dataset.field) + (target.place === 'after' ? 1 : 0), 0, draggedField);
        draggedField = '';
        void saveSettings({ columnOrder: order.join(',') });
      });
    }
    for (const swatch of document.querySelectorAll('[data-pick-setting]')) {
      swatch.addEventListener('click', () => {
        const key = swatch.dataset.pickSetting;
        const value = swatch.dataset.pickValue;
        if (prefs[key] !== value) void saveSettings({ [key]: value });
      });
    }
    async function refreshUpdateBox() {
      const box = document.querySelector('[data-upd-box]');
      if (!box) return;
      try {
        const api = apiOptions('/api/update/status');
        const res = await fetch(api.url, { headers: api.headers });
        if (!res.ok) return;
        const st = await res.json();
        renderUpdateBox(st);
      } catch {}
    }
    document.querySelector('[data-upd-btn="check"]')?.addEventListener('click', async () => {
      const api = apiOptions('/api/update/check');
      await fetch(api.url, { method: 'POST', headers: { ...api.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ channel: prefs.updateChannel }) });
      await refreshUpdateBox();
    });
    document.querySelector('[data-upd-btn="apply"]')?.addEventListener('click', async () => {
      const api = apiOptions('/api/update/apply');
      await fetch(api.url, { method: 'POST', headers: { ...api.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ channel: prefs.updateChannel }) });
      await refreshUpdateBox();
    });
    applySettings(prefs);
    try { void refreshUpdateBox(); } catch {}
    try { void devConsole?.refresh?.(); } catch {}
    function fmtK(n) {
      return presentation.formatTokens(n);
    }

    function fmtColK(n) {
      return presentation.formatTokens(n);
    }

    function makeRingSvg(frac) {
      const clamped = Math.max(0, Math.min(1, Number(frac || 0)));
      const r = 6.5;
      const c = 2 * Math.PI * r;
      const offset = c * (1 - clamped);
      const pctLeft = Math.round(clamped * 100);
      const color = pctLeft <= 10 ? '#ef4444' : (pctLeft <= 25 ? '#f59e0b' : '#4ea84e');
      return (
        '<svg width="18" height="18" viewBox="0 0 18 18" style="transform: rotate(-90deg); flex-shrink: 0;">' +
        '<circle cx="9" cy="9" r="' + r + '" fill="none" stroke="rgba(142,142,147,0.28)" stroke-width="2.2"/>' +
        '<circle cx="9" cy="9" r="' + r + '" fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linecap="round" ' +
        'stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"/>' +
        '</svg>'
      );
    }

    function formatGroupTitle(raw) {
      const s = String(raw || '').trim();
      if (s === 'Gemini Models') return 'Gemini';
      if (s.toLowerCase().startsWith('claude')) return 'Claude';
      return s;
    }

    function renderQuota(groups) {
      const root = document.getElementById('quota-root');
      if (!Array.isArray(groups) || groups.length === 0) {
        root.replaceChildren();
        return;
      }
      const windowOrder = { '5h': 0, weekly: 1 };
      const groupNodes = groups.map((g) => {
        const title = formatGroupTitle(g.displayName);
        const buckets = [...(g.buckets || [])].sort(
          (a, b) => (windowOrder[a.window] ?? 2) - (windowOrder[b.window] ?? 2)
        );
        const bucketNodes = buckets.map((b) => {
          const baseLabel =
            b.window === 'weekly'
              ? labels.weekly
              : b.window === '5h'
                ? labels.fiveHours
                : String(b.displayName || b.window || '')
                    .replace(/\\s*limit\\b/gi, '')
                    .replace(/\\b5h(?:ours)?\\b/gi, '5 Hours')
                    .trim();
          const resetShort = presentation.formatReset(b.resetTime, prefs);
          const pctLeft = Math.round((b.remainingFraction || 0) * 100);
          const color = pctLeft <= 10 ? '#ef4444' : pctLeft <= 25 ? '#f59e0b' : '#4ea84e';
          const indicator = presentation.appearance(prefs).quotaIndicator === 'bar'
            ? presentation.html\`<span class="quota-meter"><span style="width:\${Math.max(0, Math.min(100, pctLeft))}%;background:\${color}"></span></span>\`
            : presentation.safeSvg(makeRingSvg(b.remainingFraction));
          const tipJson = JSON.stringify({ pool: title, window: b.window, displayName: b.displayName, remainingFraction: b.remainingFraction, resetTime: b.resetTime });
          return presentation.html\`<div class="quota-bucket">  <div class="quota-line1" data-quota-tooltip="\${tipJson}">    <span class="quota-label">\${baseLabel}</span>    <span class="quota-right"><span class="notranslate" translate="no">\${pctLeft}%</span>\${indicator}</span>    <span class="quota-mid notranslate" translate="no">\${resetShort}</span>  </div></div>\`;
        });
        return presentation.html\`<div class="quota-group"><div class="quota-group-title">\${title}</div>\${bucketNodes}</div>\`;
      });
      presentation.setSafeHtml(root, presentation.html\`\${groupNodes}\`);
      presentation.applyQuotaTooltips(root, labels);
    }

    async function refresh() {
      const requestedSettingsEpoch = settingsEpoch;
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const token = urlParams.get('token') || '';
        const convId = window.sidecar?.conversationId || urlParams.get('conversationId') || '';
        const qs = new URLSearchParams();
        if (convId) qs.set('conversationId', convId);
        if (token) qs.set('token', token);
        const qStr = qs.toString() ? '?' + qs.toString() : '';
        const headers = token ? { 'X-Sidecar-Token': token } : {};
        const res = await fetch('/api/context' + qStr, { method: 'GET', headers });
        const d = await res.json();
        if (d.error) return;
        if (d.uiVersion && d.uiVersion !== __AGY_UI_VERSION__) {
          window.location.reload();
          return;
        }
        lastData = d;
        if (!savingSettings && requestedSettingsEpoch === settingsEpoch) applySettings(d.prefs);
        else renderData(d);
      } catch (e) {
        console.error(e);
      }
    }

    async function navigateConversation(convId) {
      if (!convId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(convId)) return false;
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const token = urlParams.get('token') || '';
        const qStr = token ? '?token=' + encodeURIComponent(token) : '';
        const headers = { 'Content-Type': 'application/json', ...(token ? { 'X-Sidecar-Token': token } : {}) };
        const res = await fetch('/api/navigate' + qStr, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            conversationId: convId,
            sourceConversationId: lastData?.conversationId || window.sidecar?.conversationId || urlParams.get('conversationId') || '',
          }),
        });
        const body = await res.json().catch(() => null);
        return Boolean(res.ok && body?.ok);
      } catch (e) {
        console.error(e);
        return false;
      }
    }

    function renderData(d) {
        presentation.renderSidebarStepModel(document.getElementById('model-step-bar'), d.stepModel, labels, d.composerModelText, d.subagentMeta, navigateConversation);
        presentation.renderContextTooltips(document.querySelector('.panel'), d, labels);
        presentation.renderAlerts(document.body, d, prefs, labels);
        presentation.renderGeneration(document.querySelector('.panel'), d.generation, labels, prefs);
        presentation.renderTurnMetrics(document.querySelector('.panel'), d.turnMetrics, labels, prefs);
        const maxCtx = d.maxContextTokens || 0;
        const ctx = d.contextTokens || 0;
        const cached = d.cachedIn || 0;
        const out = d.totalOutputTokens || 0;
        const think = d.totalThinkingTokens || 0;
        const turn0 = d.turn0Tokens || 0;
        const read = Math.max(0, ctx - turn0 - out - think);

        const hasMax = maxCtx > 0;
        const usedPct = hasMax ? Math.round((ctx / maxCtx) * 100) : 0;
        const usedPctExact = hasMax ? Math.min(100, (ctx / maxCtx) * 100) : 0;
        const compSum = read + out + think + turn0;
        const scale = compSum > 0 ? usedPctExact / compSum : 0;

        const pctStr = (val) => (hasMax ? Math.round((val / maxCtx) * 100) + '%' : (ctx === 0 ? '0%' : '--%'));
        const readPct = pctStr(read);
        const outPct = pctStr(out);
        const thinkPct = pctStr(think);
        const turn0Pct = pctStr(turn0);

        const usedPctEl = document.getElementById('used-pct');
        usedPctEl.textContent = (hasMax ? usedPct : ctx === 0 ? '0' : '--') + '%';

        document.getElementById('used-fraction').textContent = fmtK(ctx) + ' / ' + (hasMax ? fmtK(maxCtx) : '--');

        const dotCachedEl = document.getElementById('dot-cached');
        document.getElementById('seg-read').style.width = (read * scale).toFixed(2) + '%';
        document.getElementById('seg-out').style.width = (out * scale).toFixed(2) + '%';
        document.getElementById('seg-think').style.width = (think * scale).toFixed(2) + '%';
        document.getElementById('seg-turn0').style.width = (turn0 * scale).toFixed(2) + '%';
        const compactMarkEl = document.getElementById('compact-mark');
        if (compactMarkEl) {
          const compactAt = Number(d.compactionThresholdTokens) || 0;
          if (hasMax && compactAt > 0 && compactAt < maxCtx) {
            compactMarkEl.style.left = ((compactAt / maxCtx) * 100).toFixed(2) + '%';
            compactMarkEl.hidden = false;
          } else {
            compactMarkEl.hidden = true;
          }
        }

        const cache = presentation.cacheView(d, prefs);
        const valCacheHitEl = document.getElementById('val-cache-hit');
        const valCacheHitKEl = document.getElementById('val-cache-hit-k');
        if (dotCachedEl._agyLastSvg !== cache.iconSvg) {
          dotCachedEl._agyLastSvg = cache.iconSvg;
          presentation.setSafeHtml(dotCachedEl, presentation.safeSvg(cache.iconSvg));
        }
        valCacheHitEl.style.color = cache.valColor;
        valCacheHitEl.style.textDecoration = cache.valDeco;
        valCacheHitEl.style.opacity = cache.valOp;
        valCacheHitEl.textContent = cache.text;
        if (valCacheHitKEl) {
          valCacheHitKEl.style.color = cache.valColor || 'var(--muted-foreground, #8e8e93)';
          valCacheHitKEl.textContent = cache.countdown;
        }
        document.getElementById('row-cached').title = presentation.cacheTooltip(d, labels, Date.now(), prefs);

        document.getElementById('val-turn0-k').textContent = fmtColK(turn0);
        document.getElementById('val-read-k').textContent = fmtColK(read);
        document.getElementById('val-think-k').textContent = fmtColK(think);
        document.getElementById('val-out-k').textContent = fmtColK(out);
        document.getElementById('val-turn0-pct').textContent = turn0Pct;
        document.getElementById('val-read-pct').textContent = readPct;
        document.getElementById('val-think-pct').textContent = thinkPct;
        document.getElementById('val-out-pct').textContent = outPct;

        renderQuota(d.quotaGroups);
        presentation.renderSubagentsSection?.(document.getElementById('subagents-root'), d.subagents, labels, {
          convPath: d.conversationId || '',
          onNavigate: navigateConversation,
        });
        presentation.renderSidebarHistory(document.getElementById('history-root'), d.history, maxCtx, labels, Date.now(), d.conversationId || '');
        renderCdpNotice();
    }

    // Shown on all tabs; Settings & Dev follow settingsLanguage, Statistics follows display language.
    function renderCdpNotice() {
      const notice = document.getElementById('cdp-notice');
      notice.hidden = !['missing', 'unreachable', 'wsl_nat', 'ssh_headless'].includes(lastData?.deckCdp);
      if (notice.hidden) return;
      const isWslNat = lastData?.deckCdp === 'wsl_nat';
      const isSshHeadless = lastData?.deckCdp === 'ssh_headless';
      const titleEl = document.getElementById('cdp-notice-title');
      const bodyEl = document.getElementById('cdp-notice-body');
      const defaultSteps = document.getElementById('cdp-notice-default-steps');
      const wslSteps = document.getElementById('cdp-notice-wsl-steps');
      const sshSteps = document.getElementById('cdp-notice-ssh-steps');
      if (titleEl) titleEl.dataset.cdpI18n = isWslNat ? 'cdpWslNatTitle' : isSshHeadless ? 'cdpSshHeadlessTitle' : 'cdpTitle';
      if (bodyEl) bodyEl.dataset.cdpI18n = isWslNat ? 'cdpWslNatBody' : isSshHeadless ? 'cdpSshHeadlessBody' : 'cdpBody';
      if (defaultSteps) defaultSteps.hidden = isWslNat || isSshHeadless;
      if (wslSteps) wslSteps.hidden = !isWslNat;
      if (sshSteps) sshSteps.hidden = !isSshHeadless;
      const useSettingsLang = sidebarView === 'settings' || sidebarView === 'dev';
      const dict = useSettingsLang ? settingsLabels : labels;
      notice.lang = useSettingsLang ? prefs.settingsLanguage : document.body.dataset.language;
      for (const node of notice.querySelectorAll('[data-cdp-i18n]')) {
        const value = dict?.[node.dataset.cdpI18n];
        if (value && node.textContent !== value) node.textContent = value;
      }
    }

    function updateControlState() {
      const busy = savingSettings;
      for (const control of document.querySelectorAll('.settings select, .settings input, .settings button:not(.setting-help-dot)')) {
        const optionCard = control.closest('.setting-option-card');
        const detailPop = control.closest('.pv-detail-pop');
        const parentDisabled = (control.name === 'speedAnimation' && prefs.showSpeed === false)
          || (!!optionCard && !control.closest('.setting-pair-item') && optionCard.dataset.checked === 'false')
          || (!!detailPop && detailPop.dataset.open === 'false');
        control.disabled = busy || parentDisabled;
      }
    }
    refresh();
    setInterval(refresh, 1000);
  </script>
</body>
</html>`;

const UI_VERSION = createHash('sha256').update(UI_HTML_TEMPLATE).digest('hex').slice(0, 12);
const UI_HTML = UI_HTML_TEMPLATE.replaceAll('__AGY_UI_VERSION__', JSON.stringify(UI_VERSION));

export { inspectConversation, UI_HTML, UI_VERSION, parseGenRow, readConversationSnapshot };

const HEATMAP_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Insights · Agy Prism UI</title>
  <style>
    html, body { margin: 0; padding: 0; height: 100%; background: var(--background, #f8fafc); color: var(--foreground, #0f172a); font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
    #heatmap-root { height: 100%; }
  </style>
</head>
<body>
  <div id="heatmap-root"></div>
  <script>
    ${getHeatmapRendererScript()}
    const root = document.getElementById('heatmap-root');
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token') || '';
    let latestData = null;

    let pollTimer = null;
    let scanPolls = 0;
    let lastHmSig = '';
    let reqSeq = 0;
    let appliedSeq = 0;
    function scheduleNextPoll() {
      if (pollTimer) clearTimeout(pollTimer);
      const delay = latestData?.scanning
        ? Math.min(15000, 2000 * Math.pow(2, Math.min(3, scanPolls)))
        : 15000;
      pollTimer = setTimeout(() => { void loadHeatmap(false); }, delay);
    }

    async function loadHeatmap(force = false) {
      const mySeq = ++reqSeq;
      if (force) scanPolls = 0;
      const qs = new URLSearchParams();
      if (force) qs.set('force', '1');
      if (token) qs.set('token', token);
      const qStr = qs.toString() ? '?' + qs.toString() : '';
      const headers = token ? { 'X-Sidecar-Token': token } : {};
      try {
        const res = await fetch('/api/heatmap' + qStr, { method: 'GET', headers });
        const nextData = await res.json();
        if (mySeq < appliedSeq) return;
        appliedSeq = mySeq;
        latestData = nextData;
        scanPolls = latestData?.scanning ? Math.min(4, scanPolls + 1) : 0;
        const nextSig = String(latestData?.generatedAt || 0) + ':' + (latestData?.scanning ? '1' : '0');
        if (force || nextSig !== lastHmSig) {
          lastHmSig = nextSig;
          globalThis.__agyPrismHeatmapUI.renderFullHeatmap(root, latestData, {
            showClose: false,
            onRefresh: () => loadHeatmap(true),
          });
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (mySeq >= appliedSeq) scheduleNextPoll();
      }
    }

    globalThis.__agyPrismHeatmapUI.renderFullHeatmap(root, null, {
      showClose: false,
      onRefresh: () => loadHeatmap(true),
    });
    loadHeatmap(false);
  </script>
</body>
</html>`;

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
    const convId = data?.conversationId || app.config.conversationId || '';
    if (convId) latestConvId = convId;
    return {
      ...await inspectConversation(convId),
      deckCdp: deckInjector?.status?.() ?? 'unknown',
      composerModelText: deckInjector?.selectedModelText?.() || '',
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
