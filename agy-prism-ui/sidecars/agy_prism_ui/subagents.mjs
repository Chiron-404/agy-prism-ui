// Subagent metadata decoding, parent-to-child spawn extraction, and
// stat-cached recursive telemetry summarization from local Antigravity SQLite DBs.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { classifyModelInfo, summarizeStepModelState } from './model_routing.mjs';
import { debugCatch } from './debug.mjs';

/**
 * @typedef {Object} SubagentMeta
 * @property {true} isSubagent
 * @property {'subagent'|'workflow'} sourceKind
 * @property {string} typeName
 * @property {string} role
 * @property {string} requestedModel
 * @property {number} configuredModelNum
 * @property {string} parentConversationId
 * @property {string} rootConversationId
 *
 * @typedef {Object} SpawnedSubagentRef
 * @property {string} conversationId
 * @property {string} role
 * @property {string} typeName
 * @property {string} requestedModel
 * @property {number} stepIdx
 * @property {number} stepStatus
 * @property {number|null} createdAtMs
 * @property {number|null} completedAtMs
 * @property {boolean} [killed]
 *
 * @typedef {Object} SubagentNode
 * @property {string} conversationId
 * @property {string} role
 * @property {string} typeName
 * @property {string} requestedModel
 * @property {'running'|'queued'|'completed'|'failed'|'interrupted'|'missing'|'unknown'} status
 * @property {boolean} exists
 * @property {boolean} readable
 * @property {number|null} startedAtMs
 * @property {number|null} endedAtMs
 * @property {number|null} durationSec
 * @property {Record<string, unknown>|null} model
 * @property {number} contextTokens
 * @property {number} maxContextTokens
 * @property {number} cachedIn
 * @property {number|null} cacheHitPct
 * @property {number} requestCount
 * @property {number|null} avgTps
 * @property {number} totalReadTokens
 * @property {number} totalThinkTokens
 * @property {number} totalWriteTokens
 * @property {number} totalTokens
 * @property {{ kind: string, diagnostic?: string }|null} requestError
 * @property {SubagentNode[]} children
 *
 * @typedef {Object} SubagentWorkflowGroup
 * @property {string} id
 * @property {number} stepIdx
 * @property {string} title
 * @property {'running'|'completed'|'failed'} status
 * @property {number} totalCount
 * @property {number} runningCount
 * @property {number} failedCount
 * @property {number} completedCount
 * @property {Array<{ shortName: string, effort: string|null, count: number }>} modelsSummary
 * @property {number} totalTokens
 * @property {number|null} durationSec
 * @property {SubagentNode[]} agents
 *
 * @typedef {Object} SubagentTree
 * @property {number} totalCount
 * @property {number} runningCount
 * @property {boolean} truncated
 * @property {SubagentNode[]} items
 * @property {SubagentWorkflowGroup[]} workflows
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE_STATUSES = new Set([1, 2, 8, 9, 11]);

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

function readVarint(buf, offset) {
  let val = 0n;
  let shift = 0n;
  let i = offset;
  while (i < buf.length && shift <= 63n) {
    const b = buf[i++];
    val |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [Number(val), i];
    shift += 7n;
  }
  return [null, buf.length];
}

function parsePbMap(buf) {
  const fields = new Map();
  if (!buf || !buf.length) return fields;
  const view = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  let i = 0;
  while (i < view.length) {
    try {
      const [tag, nextI] = readVarint(view, i);
      if (tag === null || nextI <= i) break;
      i = nextI;
      const fn = tag >>> 3;
      const wt = tag & 7;
      if (fn === 0) break;
      if (!fields.has(fn)) fields.set(fn, []);
      if (wt === 0) {
        const [val, nI] = readVarint(view, i);
        if (val === null || nI <= i) break;
        i = nI;
        fields.get(fn).push(val);
      } else if (wt === 2) {
        const [len, nI] = readVarint(view, i);
        if (len === null || nI <= i) break;
        i = nI;
        if (len < 0 || i + len > view.length) break;
        fields.get(fn).push(view.subarray(i, i + len));
        i += len;
      } else if (wt === 5) {
        if (i + 4 > view.length) break;
        fields.get(fn).push(view.subarray(i, i + 4));
        i += 4;
      } else if (wt === 1) {
        if (i + 8 > view.length) break;
        fields.get(fn).push(view.subarray(i, i + 8));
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

function pbString(map, fieldNum) {
  const val = map?.get(fieldNum)?.[0];
  return Buffer.isBuffer(val) ? val.toString('utf8').trim() : '';
}

function pbSubMap(map, fieldNum) {
  const val = map?.get(fieldNum)?.[0];
  return Buffer.isBuffer(val) ? parsePbMap(val) : null;
}

function pbNumber(map, fieldNum) {
  const val = map?.get(fieldNum)?.[0];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

function pbEpochMs(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) return null;
  const parts = parsePbMap(buf);
  if (!parts.has(1)) return null;
  return (parts.get(1)[0] || 0) * 1000 + (parts.get(2)?.[0] || 0) / 1e6;
}

/**
 * Decodes `trajectory_metadata_blob` (`id = 'main'`) to detect whether the
 * conversation is a subagent or workflow worker and extract its metadata.
 * @param {Uint8Array|Buffer|null|undefined} blobBuf
 * @param {string} [selfConvId]
 * @returns {SubagentMeta|null}
 */
export function parseSubagentMeta(blobBuf, selfConvId = '') {
  if (!blobBuf || !blobBuf.length) return null;
  const bm = parsePbMap(blobBuf);
  const f4 = pbSubMap(bm, 4);
  const f8 = pbSubMap(bm, 8);
  const f12 = pbSubMap(bm, 12);
  const f12Inner = pbSubMap(f12, 1);

  const directParent = pbString(bm, 5);
  const rootConvId = pbString(bm, 6);
  const wfParent = pbString(f12Inner, 1);
  const wfFlag = pbNumber(f12, 3);
  const depthFlag = pbNumber(bm, 17);
  const sourceFlag = pbNumber(bm, 25);

  const typeName = pbString(f8, 1) || pbString(f4, 1);
  const role = pbString(f8, 2);
  const configuredModelNum = pbNumber(f8, 7);
  const requestedModel = pbString(f8, 12);

  const parentConversationId = isValidUuid(directParent)
    ? directParent
    : isValidUuid(wfParent)
      ? wfParent
      : (isValidUuid(rootConvId) && rootConvId !== selfConvId ? rootConvId : '');

  const isWorkflow = wfFlag === 1 || sourceFlag === 2 || (isValidUuid(wfParent) && !f8);
  const isSubagent = Boolean(
    f8 ||
    depthFlag >= 1 ||
    isWorkflow ||
    (isValidUuid(directParent) && directParent !== selfConvId) ||
    (isValidUuid(rootConvId) && selfConvId && rootConvId !== selfConvId)
  );

  if (!isSubagent) return null;

  return {
    isSubagent: true,
    sourceKind: isWorkflow ? 'workflow' : 'subagent',
    typeName: typeName || (isWorkflow ? 'workflow' : 'subagent'),
    role,
    requestedModel,
    configuredModelNum,
    parentConversationId: parentConversationId !== selfConvId ? parentConversationId : '',
    rootConversationId: isValidUuid(rootConvId) ? rootConvId : '',
  };
}

function parseJsonSafe(raw) {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Extracts spawned child conversation references from parent `steps` rows
 * (filtered to `invoke_subagent`, `run_workflow`, and `manage_subagents`).
 */
export function extractSpawnedSubagents(toolSteps = [], selfConvId = '') {
  const direct = [];
  const directById = new Map();
  const workflows = [];
  const killedIds = new Set();
  let killAllAtStep = -1;

  for (const step of toolSteps) {
    const toolName = step.toolName || '';
    const args = parseJsonSafe(step.toolArgsJson);
    const createdAtMs = Number.isFinite(step.createdAtMs) && step.createdAtMs > 0 ? step.createdAtMs : null;
    const completedAtMs = Number.isFinite(step.recordedCompletedAtMs || step.completedAtMs)
      ? (step.recordedCompletedAtMs || step.completedAtMs)
      : null;

    if (toolName === 'manage_subagents') {
      // Only apply kill effects after confirmed completion (status === 3).
      if (step.status !== 3) continue;
      const action = String(args.Action || args.action || '').trim().toLowerCase();
      if (action === 'kill_all') {
        killAllAtStep = Math.max(killAllAtStep, step.idx ?? 0);
      } else if (action === 'kill') {
        const ids = Array.isArray(args.ConversationIds || args.conversationIds)
          ? (args.ConversationIds || args.conversationIds)
          : [];
        for (const id of ids) {
          if (isValidUuid(id)) killedIds.add(id);
        }
      }
      continue;
    }

    if (toolName === 'invoke_subagent') {
      const pl = parsePbMap(step.stepPayload);
      const f140 = pbSubMap(pl, 140);
      const f140Out = pbSubMap(f140, 2);
      const outText = pbString(f140Out, 1);
      const m = /"conversationId"\s*:\s*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"/i.exec(outText);
      const childId = m?.[1] || '';
      if (!isValidUuid(childId) || childId === selfConvId) continue;

      let argRole = String(args.Role || args.role || '').trim();
      let argType = String(args.TypeName || args.typeName || '').trim();
      let argModel = String(args.Model || args.model || '').trim();
      // Fallback to protobuf key-value entries in f140.1 if toolArgsJson was truncated.
      if ((!argRole || !argType || !argModel) && f140?.has(1)) {
        for (const kvBuf of f140.get(1)) {
          const kv = parsePbMap(kvBuf);
          const k = pbString(kv, 1);
          const v = pbString(kv, 2);
          if (k === 'Role' && !argRole) argRole = v;
          else if (k === 'TypeName' && !argType) argType = v;
          else if (k === 'Model' && !argModel) argModel = v;
        }
      }

      if (!directById.has(childId)) {
        const entry = {
          conversationId: childId,
          stepIdx: step.idx ?? 0,
          role: argRole,
          typeName: argType || 'subagent',
          requestedModel: argModel,
          createdAtMs,
          completedAtMs,
          killedByParent: false,
        };
        direct.push(entry);
        directById.set(childId, entry);
      }
      continue;
    }

    if (toolName === 'run_workflow') {
      const pl = parsePbMap(step.stepPayload);
      const f140 = pbSubMap(pl, 140);
      const f140Out = pbSubMap(f140, 2);
      const f3 = pbSubMap(f140Out, 3);
      const items = f3?.get(10) || [];
      const seenWfIds = new Set();
      const agents = [];

      for (const itemBuf of items) {
        if (!Buffer.isBuffer(itemBuf)) continue;
        const item = parsePbMap(itemBuf);
        const agentMsg = pbSubMap(item, 4);
        if (!agentMsg) continue;
        const cid = pbString(agentMsg, 1);
        if (!isValidUuid(cid) || cid === selfConvId || seenWfIds.has(cid)) continue;
        seenWfIds.add(cid);
        agents.push({
          conversationId: cid,
          role: pbString(agentMsg, 2),
          typeName: pbString(agentMsg, 3) || 'workflow',
        });
      }

      if (agents.length === 0) continue;

      let title = String(args.Description || args.description || '').trim();
      if (!title && f140?.has(1)) {
        for (const kvBuf of f140.get(1)) {
          const kv = parsePbMap(kvBuf);
          if (pbString(kv, 1) === 'Description') {
            title = pbString(kv, 2);
            break;
          }
        }
      }
      if (!title) {
        const outText = pbString(f140Out, 1);
        const tm = /Workflow\s+"([^"]+)"/i.exec(outText);
        if (tm) title = tm[1].trim();
      }

      workflows.push({
        stepIdx: step.idx ?? 0,
        title: title || 'Workflow',
        stepStatus: step.status ?? 0,
        createdAtMs,
        completedAtMs,
        agents,
      });
    }
  }

  for (const item of direct) {
    if (killedIds.has(item.conversationId) || (killAllAtStep >= 0 && item.stepIdx < killAllAtStep)) {
      item.killedByParent = true;
    }
  }

  return { direct, workflows };
}

function resolveChildStatus(allSteps, executors, killedByParent = false) {
  // Scope active work to the latest consumed user input (excluding queued status 11),
  // matching server.mjs so queued follow-ups do not mask an in-flight response.
  const lastConsumedUserIdx = allSteps.reduce(
    (maxIdx, step) => (step.step_type === 14 && step.status !== 11 && step.idx > maxIdx ? step.idx : maxIdx),
    -1,
  );
  const lastTerminalExecutor = [...executors]
    .reverse()
    .find(item => ![0, 7, 12].includes(item.reason) && item.lastStepIndex >= lastConsumedUserIdx);
  const lastTerminalStep = lastTerminalExecutor?.lastStepIndex ?? -1;
  const activeScopeStart = Math.max(lastConsumedUserIdx, lastTerminalStep);
  const activeSteps = allSteps.filter(
    step => step.idx > activeScopeStart && step.step_type !== 14 && ACTIVE_STATUSES.has(step.status),
  );
  if (activeSteps.length > 0) {
    const onlyQueued = activeSteps.every(step => step.status === 11);
    return onlyQueued ? 'queued' : 'running';
  }
  const hasQueuedUserInput = allSteps.some(step => step.idx > activeScopeStart && step.step_type === 14 && step.status === 11);
  if (hasQueuedUserInput) return 'queued';
  if (lastTerminalExecutor) {
    if (lastTerminalExecutor.reason === 1) return 'failed';
    if ([2, 3, 6, 11].includes(lastTerminalExecutor.reason)) return 'interrupted';
    return 'completed';
  }
  if (killedByParent) return 'interrupted';
  const hasAnyDone = allSteps.some(step => step.status === 3 && step.step_type !== 101);
  if (hasAnyDone) return 'completed';
  return allSteps.length > 0 ? 'running' : 'unknown';
}

/**
 * Reads a compact telemetry + metadata summary from a single child conversation DB.
 * Intended to be wrapped by `createSqliteSnapshotCache(..., { maxEntries: 128 })`.
 */
export function readSubagentSummary(dbPath, helpers) {
  const {
    parseGenRow,
    resolveModelContextTokens,
    classifyRequestError,
  } = helpers;

  const fileName = dbPath.split(/[\\/]/).pop() || '';
  const selfConvId = fileName.endsWith('.db') ? fileName.slice(0, -3) : '';
  const db = new DatabaseSync(dbPath, { readOnly: true });
  let meta = null;
  let rawRows = [];
  let allSteps = [];
  let executors = [];
  let spawnedRefs = { direct: [], workflows: [] };

  try {
    try {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='trajectory_metadata_blob'").get()) {
        const blobRow = db.prepare("SELECT data FROM trajectory_metadata_blob WHERE id = 'main'").get();
        if (blobRow?.data) meta = parseSubagentMeta(Buffer.from(blobRow.data), selfConvId);
      }
    } catch (err) {
      debugCatch('subagents', 'read_meta_blob', err, selfConvId);
    }

    rawRows = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx ASC').all();

    const spawnStepIndices = [];
    allSteps = db.prepare('SELECT idx, step_type, status, metadata FROM steps ORDER BY idx').all().map(step => {
      const fields = parsePbMap(Buffer.from(step.metadata || []));
      const stamp = fields.get(7)?.[0] || fields.get(8)?.[0];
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
        createdAtMs: pbEpochMs(fields.get(1)?.[0]),
        completedAtMs: pbEpochMs(stamp),
        recordedCompletedAtMs: pbEpochMs(fields.get(8)?.[0]),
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
        const stmt = db.prepare('SELECT step_payload FROM steps WHERE idx = ?');
        const spawnRows = [];
        for (const idx of spawnStepIndices) {
          const s = byIdx.get(idx);
          const payload = stmt.get(idx)?.step_payload ?? null;
          if (s) spawnRows.push({ ...s, stepPayload: payload ? Buffer.from(payload) : null });
        }
        spawnedRefs = extractSpawnedSubagents(spawnRows, selfConvId);
      } catch (err) {
        debugCatch('subagents', 'extract_spawned_refs', err, selfConvId);
      }
    }

    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='executor_metadata'").get()) {
      executors = db.prepare('SELECT data FROM executor_metadata ORDER BY idx').all().map(row => {
        const fields = parsePbMap(Buffer.from(row.data || []));
        return {
          reason: fields.get(1)?.[0] || 0,
          lastStepIndex: fields.size ? (fields.get(3)?.[0] ?? 0) : -1,
        };
      });
    }
  } finally {
    db.close();
  }

  const parsedRequests = [];
  let maxContextTokens = 0;
  let compactionThresholdTokens = 0;
  let latestModelId = '';
  let latestModelName = '';
  let latestUsedClaude = false;
  let latestRequestError = classifyRequestError('');
  let latestContext = 0;
  let latestCachedIn = 0;
  let totalReadTokens = 0;
  let totalThinkTokens = 0;
  let totalWriteTokens = 0;
  let totalOutputForTps = 0;
  let totalDurationForTps = 0;
  let requestCount = 0;

  for (const row of rawRows) {
    let parsed = null;
    try {
      parsed = parseGenRow(row.idx, row.data, false);
    } catch (err) {
      debugCatch('subagents', 'parse_gen_row', err, `${selfConvId}#${row.idx}`);
      continue;
    }
    if (!parsed) continue;
    parsedRequests.push(parsed);
    if (Number.isFinite(parsed.attemptCount) && parsed.attemptCount >= 0) {
      requestCount += parsed.attemptCount;
    }
    latestRequestError = parsed.requestError;
    if (parsed.compactionThresholdTokens > 0) compactionThresholdTokens = parsed.compactionThresholdTokens;
    if (parsed.modelId) latestModelId = parsed.modelId;
    if (parsed.modelName) latestModelName = parsed.modelName;
    if (parsed.usedClaude) latestUsedClaude = true;
    if (parsed.maxContextTokens > 0) maxContextTokens = parsed.maxContextTokens;
    if (parsed.contextTokens > 0) {
      latestContext = parsed.contextTokens;
      latestCachedIn = parsed.cachedIn || 0;
      totalReadTokens += parsed.contextTokens;
    }
    if (parsed.thinkTokens > 0) totalThinkTokens += parsed.thinkTokens;
    if (parsed.outTokens > 0) totalWriteTokens += parsed.outTokens;
    const g = parsed.generation;
    if (g && Number.isFinite(g.output) && g.output > 0 && Number.isFinite(g.ttft) && Number.isFinite(g.streaming)) {
      const dur = g.ttft + g.streaming;
      if (dur > 0) {
        totalOutputForTps += g.output;
        totalDurationForTps += dur;
      }
    }
  }

  const resolvedMax = resolveModelContextTokens(latestModelId, latestModelName, compactionThresholdTokens, latestUsedClaude);
  if (resolvedMax > 0) maxContextTokens = resolvedMax;

  const stepModel = summarizeStepModelState(parsedRequests, allSteps, null, {
    fallbackModelNum: meta?.configuredModelNum || 0,
  });
  const hasResolvedStepModel = Boolean(
    stepModel && (stepModel.modelNum > 0 || stepModel.modelId || (stepModel.displayName && stepModel.displayName !== 'Unknown'))
  );
  const fallbackModel = !hasResolvedStepModel && meta?.configuredModelNum > 0
    ? classifyModelInfo({ modelNum: meta.configuredModelNum })
    : null;
  const resolvedModel = hasResolvedStepModel ? stepModel : (fallbackModel || stepModel);

  const timestamps = allSteps
    .flatMap(s => [s.createdAtMs, s.recordedCompletedAtMs, s.completedAtMs])
    .filter(v => Number.isFinite(v) && v > 0);
  let startedAtMs = timestamps.length > 0 ? Math.min(...timestamps) : null;
  let endedAtMs = timestamps.length > 0 ? Math.max(...timestamps) : null;
  if (!startedAtMs) {
    try {
      const st = statSync(dbPath);
      startedAtMs = st.birthtimeMs || st.mtimeMs;
      endedAtMs = st.mtimeMs;
    } catch (err) {
      debugCatch('subagents', 'stat_fallback', err, selfConvId);
    }
  }

  const status = resolveChildStatus(allSteps, executors, false);
  const durationSec = startedAtMs && endedAtMs && endedAtMs >= startedAtMs
    ? (endedAtMs - startedAtMs) / 1000
    : null;
  const cacheHitPct = latestContext > 0 ? Math.round((latestCachedIn / latestContext) * 100) : null;
  const avgTps = totalDurationForTps > 0 ? totalOutputForTps / totalDurationForTps : null;

  return {
    conversationId: selfConvId,
    exists: true,
    meta,
    status,
    startedAtMs,
    endedAtMs,
    durationSec,
    model: resolvedModel
      ? {
          shortName: resolvedModel.shortName,
          displayName: resolvedModel.displayName,
          modelId: resolvedModel.modelId || '',
          modelNum: resolvedModel.modelNum || 0,
          effort: resolvedModel.effort || null,
          phase: resolvedModel.isOrchestrator ? resolvedModel.phase : 'subagent',
          isOrchestrator: Boolean(resolvedModel.isOrchestrator),
        }
      : null,
    contextTokens: latestContext,
    maxContextTokens,
    cachedIn: latestCachedIn,
    cacheHitPct,
    requestCount,
    avgTps,
    totalReadTokens,
    totalThinkTokens,
    totalWriteTokens,
    totalTokens: totalReadTokens + totalThinkTokens + totalWriteTokens,
    requestError: latestRequestError?.kind && latestRequestError.kind !== 'none' ? latestRequestError : null,
    spawnedRefs,
  };
}

/**
 * Builds the complete subagent tree (direct subagents + grouped workflows + bounded recursion)
 * for a parent conversation. Returns `null` if no subagents were spawned.
 */
export function collectSubagentTree({
  parentConvId = '',
  spawnedRefs = null,
  convDir = '',
  readSummary,
  maxDepth = 3,
  maxNodes = 48,
} = {}) {
  if (!spawnedRefs) return null;
  const directRefs = Array.isArray(spawnedRefs.direct) ? spawnedRefs.direct : [];
  const workflowRefs = Array.isArray(spawnedRefs.workflows) ? spawnedRefs.workflows : [];
  if (directRefs.length === 0 && workflowRefs.length === 0) return null;

  const visited = new Set();
  if (parentConvId) visited.add(parentConvId);
  let nodeCount = 0;
  let truncated = false;

  const buildNode = (seed, depth) => {
    const cid = seed.conversationId;
    if (!isValidUuid(cid) || visited.has(cid)) return null;
    if (nodeCount >= maxNodes) {
      truncated = true;
      return null;
    }
    visited.add(cid);
    nodeCount++;

    const dbPath = convDir ? join(convDir, `${cid}.db`) : '';
    const hasFile = Boolean(dbPath && existsSync(dbPath));
    const summary = hasFile && typeof readSummary === 'function' ? readSummary(dbPath) : null;

    const meta = summary?.meta || null;
    const role = seed.role || meta?.role || seed.typeName || meta?.typeName || cid.slice(0, 8);
    const typeName = seed.typeName || meta?.typeName || 'subagent';
    const requestedModel = seed.requestedModel || meta?.requestedModel || '';
    let status = summary?.status || (hasFile ? 'unknown' : 'missing');
    if (seed.killedByParent && (status === 'running' || status === 'queued' || status === 'unknown')) {
      status = 'interrupted';
    }

    let children = [];
    if (summary?.spawnedRefs) {
      const childDirect = summary.spawnedRefs.direct || [];
      const childWfs = summary.spawnedRefs.workflows || [];
      if (depth < maxDepth) {
        for (const cSeed of childDirect) {
          const node = buildNode(cSeed, depth + 1);
          if (node) children.push(node);
        }
        for (const wf of childWfs) {
          for (const aSeed of wf.agents || []) {
            const node = buildNode(aSeed, depth + 1);
            if (node) children.push(node);
          }
        }
      } else {
        const suppressed = [
          ...childDirect,
          ...childWfs.flatMap(wf => wf.agents || []),
        ].some(seedRef => isValidUuid(seedRef?.conversationId) && !visited.has(seedRef.conversationId));
        if (suppressed) truncated = true;
      }
    }

    return {
      conversationId: cid,
      role,
      typeName,
      requestedModel,
      status,
      exists: hasFile,
      readable: Boolean(summary?.exists),
      startedAtMs: summary?.startedAtMs ?? seed.createdAtMs ?? null,
      endedAtMs: summary?.endedAtMs ?? seed.completedAtMs ?? null,
      durationSec: summary?.durationSec ?? null,
      model: summary?.model || null,
      contextTokens: summary?.contextTokens || 0,
      maxContextTokens: summary?.maxContextTokens || 0,
      cachedIn: summary?.cachedIn || 0,
      cacheHitPct: summary?.cacheHitPct ?? null,
      requestCount: summary?.requestCount || 0,
      avgTps: summary?.avgTps ?? null,
      totalReadTokens: summary?.totalReadTokens || 0,
      totalThinkTokens: summary?.totalThinkTokens || 0,
      totalWriteTokens: summary?.totalWriteTokens || 0,
      totalTokens: summary?.totalTokens || 0,
      requestError: summary?.requestError || null,
      children,
    };
  };

  const items = [];
  for (const ref of directRefs) {
    const node = buildNode(ref, 1);
    if (node) items.push(node);
  }

  const workflows = [];
  for (const wf of workflowRefs) {
    const agents = [];
    for (const aRef of wf.agents || []) {
      const node = buildNode(aRef, 1);
      if (node) agents.push(node);
    }
    if (agents.length === 0) continue;

    const modelCounts = new Map();
    let runningCount = 0;
    let failedCount = 0;
    let completedCount = 0;
    let totalTokens = 0;
    let minStart = Infinity;
    let maxEnd = 0;

    for (const a of agents) {
      if (a.status === 'running' || a.status === 'queued') runningCount++;
      else if (a.status === 'failed') failedCount++;
      else if (a.status === 'completed') completedCount++;
      totalTokens += a.totalTokens || 0;
      if (Number.isFinite(a.startedAtMs) && a.startedAtMs < minStart) minStart = a.startedAtMs;
      if (Number.isFinite(a.endedAtMs) && a.endedAtMs > maxEnd) maxEnd = a.endedAtMs;
      if (a.model?.shortName) {
        const key = `${a.model.shortName}|${a.model.effort || ''}`;
        const prev = modelCounts.get(key) || { shortName: a.model.shortName, effort: a.model.effort || null, count: 0 };
        prev.count++;
        modelCounts.set(key, prev);
      }
    }

    const wfStatus = runningCount > 0 || ACTIVE_STATUSES.has(wf.stepStatus)
      ? 'running'
      : failedCount > 0 && completedCount === 0
        ? 'failed'
        : 'completed';
    const startMs = wf.createdAtMs || (minStart < Infinity ? minStart : null);
    const endMs = wf.completedAtMs || (maxEnd > 0 ? maxEnd : null);
    const durationSec = startMs && endMs && endMs >= startMs ? (endMs - startMs) / 1000 : null;

    workflows.push({
      id: `wf-${wf.stepIdx}`,
      stepIdx: wf.stepIdx,
      title: wf.title || 'Workflow',
      status: wfStatus,
      totalCount: agents.length,
      runningCount,
      failedCount,
      completedCount,
      modelsSummary: [...modelCounts.values()].sort((a, b) => b.count - a.count),
      totalTokens,
      durationSec,
      agents,
    });
  }

  if (items.length === 0 && workflows.length === 0) return null;

  let totalCount = 0;
  let runningCount = 0;
  const countNode = (n) => {
    totalCount++;
    if (n.status === 'running' || n.status === 'queued') runningCount++;
    for (const c of n.children || []) countNode(c);
  };
  for (const item of items) countNode(item);
  for (const wf of workflows) {
    for (const a of wf.agents) countNode(a);
  }

  return {
    totalCount,
    runningCount,
    truncated,
    items,
    workflows,
  };
}
