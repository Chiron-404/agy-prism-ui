import { watch } from 'node:fs';
import { debugCatch } from './debug.mjs';

export const NO_QUOTA = Object.freeze({ quotaGroups: [], cloudPaygo: false });

export const DEFAULT_QUOTA_POLLER_OPTIONS = Object.freeze({
  idleTtlMs: 10_000,
  activeTtlMs: 2_000,
  burstTtlMs: 1_500,
  triggerCooldownMs: 1_000,
  activeWindowMs: 15_000,
  errorBackoffMs: 3_000,
  inlineWaitMs: 350,
  minGapMs: 500,
});

const CONV_DB_FILE_RE = /^([0-9a-zA-Z_-]+)\.db(?:-wal)?$/i;

/**
 * Computes a deterministic string fingerprint for a quota snapshot so value
 * changes can be detected across polls without deep-equality overhead.
 */
export function fingerprintQuota(quota) {
  if (!quota || typeof quota !== 'object') return '';
  const groups = Array.isArray(quota.quotaGroups) ? quota.quotaGroups : [];
  const parts = groups.map((g) => {
    const name = g?.displayName ?? '';
    const buckets = (Array.isArray(g?.buckets) ? g.buckets : [])
      .map((b) => `${b?.window ?? ''}:${b?.remainingFraction ?? ''}:${b?.resetTime ?? ''}`)
      .join(',');
    return `${name}[${buckets}]`;
  });
  return `${quota.cloudPaygo === true ? '1' : '0'}|${parts.join(';')}`;
}

/**
 * Creates an adaptive quota poller that speeds up polling during active turns,
 * multi-conversation DB/WAL activity bursts, or urgent step/request transitions,
 * while deduplicating in-flight RPCs and never blocking slow refreshes.
 */
export function createQuotaPoller(loadFn, options = {}) {
  if (typeof loadFn !== 'function') {
    throw new TypeError('loadFn must be a function');
  }
  const cfg = { ...DEFAULT_QUOTA_POLLER_OPTIONS, ...options };
  const now = typeof cfg.now === 'function' ? cfg.now : Date.now;

  let cachedQuota = null;
  let lastFingerprint = null;
  let lastAttemptMs = 0;
  let lastAttemptOk = true;
  let lastQuotaChangeMs = 0;
  let loadStartedAtMs = 0;
  let urgentSeq = 0;
  let loadStartedUrgentSeq = 0;
  const recentConvs = new Map();
  let lastWriteMs = 0;
  const signalByConv = new Map();
  let inFlightPromise = null;

  function pruneRecentConvs(nowMs) {
    for (const [id, ts] of recentConvs) {
      if (nowMs - ts >= cfg.activeWindowMs) {
        recentConvs.delete(id);
      }
    }
  }

  function recordConversationWrite(convId, ts = now()) {
    const stamp = Number.isFinite(ts) ? ts : now();
    if (stamp > lastWriteMs) lastWriteMs = stamp;
    recentConvs.set(convId || '__unknown__', stamp);
    pruneRecentConvs(stamp);
  }

  function recordSignal(signals = {}) {
    const convId = typeof signals.convId === 'string' ? signals.convId : '';
    if (!convId) return;
    const stepEpochMs = Number(signals.stepEpochMs) || 0;
    const requestCount = Number(signals.requestCount) || 0;
    const errorKey = typeof signals.errorKey === 'string' ? signals.errorKey : '';
    if (signalByConv.has(convId)) {
      const prev = signalByConv.get(convId);
      if (
        stepEpochMs > prev.stepEpochMs ||
        requestCount > prev.requestCount ||
        (errorKey && errorKey !== prev.errorKey)
      ) {
        urgentSeq++;
      }
    }
    signalByConv.delete(convId);
    signalByConv.set(convId, { stepEpochMs, requestCount, errorKey });
    if (signalByConv.size > 32) {
      signalByConv.delete(signalByConv.keys().next().value);
    }
  }

  function resolveTtlMs(nowMs, signals = {}) {
    pruneRecentConvs(nowMs);
    recordSignal(signals);

    if (!lastAttemptOk) return cfg.errorBackoffMs;
    if (urgentSeq > loadStartedUrgentSeq) return cfg.triggerCooldownMs;
    if (
      recentConvs.size >= 2 ||
      (lastQuotaChangeMs > 0 && nowMs - lastQuotaChangeMs < cfg.activeWindowMs)
    ) {
      return cfg.burstTtlMs;
    }
    if (signals.active || (lastWriteMs > 0 && nowMs - lastWriteMs < cfg.activeWindowMs)) {
      return cfg.activeTtlMs;
    }
    return cfg.idleTtlMs;
  }

  function startLoad() {
    if (inFlightPromise) return inFlightPromise;
    loadStartedAtMs = now();
    loadStartedUrgentSeq = urgentSeq;
    inFlightPromise = (async () => {
      try {
        const res = await loadFn();
        const doneAt = now();
        lastAttemptMs = doneAt;
        lastAttemptOk = res?.ok !== false;
        if (res?.ok && res.quota) {
          const nextFp = fingerprintQuota(res.quota);
          if (lastFingerprint !== null && nextFp !== lastFingerprint) {
            lastQuotaChangeMs = doneAt;
          }
          lastFingerprint = nextFp;
          cachedQuota = res.quota;
        }
      } catch (err) {
        debugCatch('quota', 'load_fn', err);
        lastAttemptMs = now();
        lastAttemptOk = false;
      } finally {
        inFlightPromise = null;
      }
    })();
    return inFlightPromise;
  }

  async function getQuota(signals = {}) {
    const nowMs = now();
    if (cachedQuota === null) {
      recordSignal(signals);
      if (lastAttemptMs > 0 && !lastAttemptOk && nowMs - lastAttemptMs < cfg.errorBackoffMs) {
        return NO_QUOTA;
      }
      const pending = inFlightPromise || startLoad();
      await pending;
      return cachedQuota || NO_QUOTA;
    }

    const ttlMs = resolveTtlMs(nowMs, signals);
    const referenceMs = lastAttemptOk && loadStartedAtMs > 0 ? loadStartedAtMs : lastAttemptMs;
    const minGapMs = Math.max(0, Number(cfg.minGapMs) || 0);
    if (!inFlightPromise && (nowMs - referenceMs < ttlMs || nowMs - lastAttemptMs < minGapMs)) {
      return cachedQuota;
    }

    const pending = inFlightPromise || startLoad();
    const remainingWaitMs = cfg.inlineWaitMs <= 0
      ? 0
      : Math.max(0, cfg.inlineWaitMs - Math.max(0, now() - loadStartedAtMs));
    if (remainingWaitMs <= 0) {
      return cachedQuota;
    }

    let timer = null;
    try {
      const timeout = new Promise((resolve) => {
        timer = setTimeout(resolve, remainingWaitMs);
        timer.unref?.();
      });
      await Promise.race([pending, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    return cachedQuota;
  }

  function getState(nowMs = now()) {
    pruneRecentConvs(nowMs);
    return {
      hasCache: cachedQuota !== null,
      lastAttemptMs,
      lastAttemptOk,
      lastQuotaChangeMs,
      lastWriteMs,
      activeConvCount: recentConvs.size,
      inFlight: inFlightPromise !== null,
    };
  }

  return { getQuota, recordConversationWrite, getState };
}

/**
 * Watches Antigravity's conversation directory for SQLite .db / .db-wal writes
 * across all concurrent sessions, invoking onWrite(convId) safely without
 * keeping the Node.js event loop alive.
 */
export function startConversationActivityWatcher(convDir, onWrite) {
  if (!convDir || typeof onWrite !== 'function') return () => {};
  let watcher = null;
  try {
    watcher = watch(convDir, { persistent: false }, (_eventType, filename) => {
      if (!filename) return;
      const match = CONV_DB_FILE_RE.exec(String(filename));
      if (match) {
        try { onWrite(match[1]); } catch {}
      }
    });
    watcher.on?.('error', (err) => { debugCatch('quota', 'watcher_error', err, convDir); });
  } catch (err) {
    if (err?.code !== 'ENOENT') debugCatch('quota', 'watcher_start', err, convDir);
    return () => {};
  }
  return () => {
    try { watcher?.close(); } catch {}
    watcher = null;
  };
}
