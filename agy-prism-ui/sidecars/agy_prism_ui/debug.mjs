// Opt-in lightweight debug logging and bounded swallowed-error counters.
// Controlled at runtime via AGY_PRISM_DEBUG (e.g. "1", "*", or "wsl,heatmap,deck").

const MAX_ERROR_KEYS = 64;
const errorStats = new Map();
let totalSwallowedErrors = 0;

export function isDebugEnabled(scope = '', env = process.env) {
  const raw = String(env?.AGY_PRISM_DEBUG || '').trim().toLowerCase();
  if (!raw || raw === '0' || raw === 'false' || raw === 'off') return false;
  if (raw === '1' || raw === 'true' || raw === '*' || raw === 'all') return true;
  const target = String(scope || '').trim().toLowerCase();
  if (!target) return false;
  return raw.split(/[,\s]+/).some((token) => token === target || token === '*');
}

function safeString(value, fallback = '') {
  try {
    if (value == null) return fallback;
    if (typeof value === 'string') return value;
    if (typeof value === 'symbol') return value.toString();
    return String(value);
  } catch {
    try {
      return Object.prototype.toString.call(value);
    } catch {
      return fallback;
    }
  }
}

function formatErrorBrief(err) {
  try {
    if (!err) return 'unknown error';
    if (typeof err === 'string') return err.slice(0, 200);
    let code = '';
    let msg = '';
    if (typeof err === 'object') {
      try {
        if (err.code != null) code = `[${safeString(err.code)}] `;
      } catch {}
      try {
        if (err.message != null) msg = safeString(err.message);
      } catch {}
    }
    if (!msg) msg = safeString(err, 'unknown error');
    return `${code}${msg}`.slice(0, 200);
  } catch {
    return 'unknown error';
  }
}

/**
 * Records a swallowed exception on a non-fatal fallback path and emits a
 * single-line stderr diagnostic when AGY_PRISM_DEBUG matches `scope`.
 * Never throws.
 * @param {string} scope
 * @param {string} op
 * @param {unknown} err
 * @param {string|null} [detail]
 */
export function debugCatch(scope, op, err, detail = null) {
  try {
    const normScope = safeString(scope, 'core') || 'core';
    const normOp = safeString(op, 'unknown') || 'unknown';
    const key = `${normScope}:${normOp}`;
    const now = Date.now();
    const message = formatErrorBrief(err);
    let code = '';
    try {
      if (err && typeof err === 'object' && typeof err.code === 'string') code = err.code;
    } catch {}
    totalSwallowedErrors += 1;

    const existing = errorStats.get(key);
    if (existing) {
      existing.count += 1;
      existing.lastAt = now;
      existing.lastMessage = message;
      existing.lastCode = code;
      // Refresh insertion order for bounded LRU eviction.
      errorStats.delete(key);
      errorStats.set(key, existing);
    } else {
      if (errorStats.size >= MAX_ERROR_KEYS) {
        const oldestKey = errorStats.keys().next().value;
        if (oldestKey !== undefined) errorStats.delete(oldestKey);
      }
      errorStats.set(key, {
        scope: normScope,
        op: normOp,
        count: 1,
        lastAt: now,
        lastMessage: message,
        lastCode: code,
      });
    }

    if (isDebugEnabled(normScope)) {
      const detailStr = detail != null ? safeString(detail) : '';
      const suffix = detailStr ? ` (${detailStr.slice(0, 120)})` : '';
      console.error(`[agy-prism-ui][${normScope}] ${normOp}${suffix}: ${message}`);
    }
  } catch {
    // Diagnostic paths must never disrupt caller fallback semantics.
  }
}

/**
 * Returns a plain-object snapshot of swallowed error counters.
 * @returns {{ total: number, entries: Array<{ scope: string, op: string, count: number, lastAt: number, lastMessage: string, lastCode: string }> }}
 */
export function getDebugErrorStats() {
  return {
    total: totalSwallowedErrors,
    entries: [...errorStats.values()].map((item) => ({ ...item })),
  };
}

export function resetDebugErrorStats() {
  errorStats.clear();
  totalSwallowedErrors = 0;
}
