import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { discoverCrossBoundaryGeminiRootsAsync, getWslDistroName, isCrossBoundaryPath, isWslEnvironment, readSqliteHeaderFingerprint, withReadOnlySqlite, withReadOnlySqliteAsync } from './wsl_env.mjs';
import { debugCatch } from './debug.mjs';

/**
 * @typedef {Object} HeatmapDayCell
 * @property {string} d - YYYY-MM-DD local date key
 * @property {number} dow - Day of week index (0 = Sunday .. 6 = Saturday)
 * @property {number} t - Total tokens
 * @property {number} i - Uncached input tokens
 * @property {number} c - Cached input tokens
 * @property {number} o - Output tokens
 * @property {number} th - Thinking tokens
 * @property {number} n - Conversation count
 * @property {number} r - Request count
 * @property {number} usd - Estimated API cost in USD
 * @property {number} l - Dynamic intensity level (0..N)
 * @property {1} [f] - Present and set to 1 for future dates beyond today
 *
 * @typedef {Object} HeatmapRecentDay
 * @property {string} d
 * @property {string} label
 * @property {number} t
 * @property {number} i
 * @property {number} c
 * @property {number} o
 * @property {number} n
 * @property {number} usd
 *
 * @typedef {Object} HeatmapMonthBucket
 * @property {string} m
 * @property {string} label
 * @property {number} t
 * @property {number} cum
 * @property {number} n
 * @property {number} usd
 *
 * @typedef {Object} HeatmapOriginItem
 * @property {string} id
 * @property {string} label
 * @property {number} conversations
 * @property {number} tokens
 * @property {'live'|'cached'} status
 *
 * @typedef {Object} HeatmapOriginsSummary
 * @property {'windows'|'wsl'|'macos'|'linux'} host
 * @property {string} hostLabel
 * @property {boolean} crossBoundary
 * @property {HeatmapOriginItem[]} items
 *
 * @typedef {Object} HeatmapSourceBucket
 * @property {{ totalTokens: number, inputTokens: number, cacheTokens: number, outputTokens: number, thinkingTokens: number, totalCostUsd: number, cacheHitRate: number, requestCount: number, conversationCount: number, mainCount: number, subagentCount: number }} totals
 * @property {{ activeDays: number, currentStreak: number, longestStreak: number, peakDay: { d: string, t: number }|null }} activity
 * @property {{ startDate: string, endDate: string, days: HeatmapDayCell[], scale: { levels: number, min: number, max: number, gamma: number, thresholds: number[] } }} weeks52
 * @property {HeatmapRecentDay[]} last14Days
 * @property {HeatmapMonthBucket[]} monthly
 *
 * @typedef {Object} CacheDecayEstimate
 * @property {string} modelKey
 * @property {string} modelLabel
 * @property {string} family
 * @property {number[]} probs
 * @property {number[]} bucketBounds
 * @property {number} warnSec
 * @property {number} coldSec
 * @property {number} crossMinSamples
 * @property {number} totalSamples
 * @property {'learned'|'prior'} source
 *
 * @typedef {Object} HeatmapSnapshot
 * @property {number} generatedAt
 * @property {boolean} [scanning]
 * @property {HeatmapOriginsSummary} [origins]
 * @property {{ all: HeatmapSourceBucket, app: HeatmapSourceBucket, ide: HeatmapSourceBucket, cli: HeatmapSourceBucket }} sources
 * @property {{ all: number, app: number, ide: number, cli: number }} counts
 * @property {Record<string, { t: number, i: number, c: number, o: number, r: number, usd: number }>} byConversation
 */

function readVarint(buf, offset) {
  let val = 0n;
  let shift = 0n;
  let i = offset;
  while (i < buf.length) {
    const b = buf[i++];
    val |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [Number(val), i];
    shift += 7n;
  }
  return [Number(val), i];
}

function parsePbMap(buf) {
  const fields = new Map();
  let i = 0;
  while (i < buf.length) {
    try {
      const [tag, nextI] = readVarint(buf, i);
      i = nextI;
      const fn = tag >>> 3;
      const wt = tag & 7;
      if (fn === 0) break;
      if (!fields.has(fn)) fields.set(fn, []);
      if (wt === 0) {
        const [val, nI] = readVarint(buf, i);
        i = nI;
        fields.get(fn).push(val);
      } else if (wt === 2) {
        const [len, nI] = readVarint(buf, i);
        i = nI;
        if (len < 0 || i + len > buf.length) break;
        fields.get(fn).push(buf.subarray(i, i + len));
        i += len;
      } else if (wt === 5) {
        fields.get(fn).push(buf.subarray(i, i + 4));
        i += 4;
      } else if (wt === 1) {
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

function readLengthDelimitedStrings(buf, targetFn) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    try {
      const [tag, nextI] = readVarint(buf, i);
      if (nextI <= i) break;
      i = nextI;
      const fn = tag >>> 3;
      const wt = tag & 7;
      if (fn === 0) break;
      if (wt === 0) {
        const [, nI] = readVarint(buf, i);
        if (nI <= i) break;
        i = nI;
      } else if (wt === 2) {
        const [len, nI] = readVarint(buf, i);
        i = nI;
        if (len < 0 || i + len > buf.length) break;
        if (fn === targetFn) out.push(buf.subarray(i, i + len).toString('utf8').trim());
        i += len;
      } else if (wt === 5) {
        if (i + 4 > buf.length) break;
        i += 4;
      } else if (wt === 1) {
        if (i + 8 > buf.length) break;
        i += 8;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return out;
}

export const PRICING_RULES = Object.freeze({
  'gemini-4-neon': Object.freeze({
    inputPerM: 3.0,
    cacheReadPerM: 0.15,
    outputPerM: 15.0,
  }),
  'gemini-4-argon': Object.freeze({
    inputPerM: 4.0,
    cacheReadPerM: 0.2,
    outputPerM: 20.0,
    history: Object.freeze([
      // Introductory promotional pricing through 2026-11-30 UTC
      Object.freeze({ untilMs: Date.UTC(2026, 11, 1), inputPerM: 2.0, cacheReadPerM: 0.1, outputPerM: 10.0 }),
    ]),
  }),
  'gemini-4-carbon': Object.freeze({
    inputPerM: 4.0,
    cacheReadPerM: 0.2,
    outputPerM: 20.0,
    history: Object.freeze([
      // Introductory promotional pricing through 2026-11-30 UTC
      Object.freeze({ untilMs: Date.UTC(2026, 11, 1), inputPerM: 2.0, cacheReadPerM: 0.1, outputPerM: 10.0 }),
    ]),
  }),
  'gemini-4-helium': Object.freeze({
    inputPerM: 1.5,
    cacheReadPerM: 0.075,
    outputPerM: 7.5,
  }),
  'gemini-4-hydrogen': Object.freeze({
    inputPerM: 1.5,
    cacheReadPerM: 0.075,
    outputPerM: 7.5,
  }),
  'gemini-3.8-flash': Object.freeze({
    inputPerM: 1.5,
    cacheReadPerM: 0.15,
    outputPerM: 7.5,
    history: Object.freeze([
      // Introductory pricing through 2026-12-31 UTC
      Object.freeze({ untilMs: Date.UTC(2027, 0, 1), inputPerM: 0.75, cacheReadPerM: 0.075, outputPerM: 3.75 }),
    ]),
  }),
  'gemini-3.5-flash-lite': Object.freeze({
    inputPerM: 0.3,
    cacheReadPerM: 0.03,
    outputPerM: 2.5,
  }),
  'claude-opus': Object.freeze({
    inputPerM: 4.0,
    cacheReadPerM: 0.2,
    outputPerM: 20.0,
    history: Object.freeze([
      // Opus 4 / 4.1 era prior to Opus 4.5 (2025-11)
      Object.freeze({ untilMs: Date.UTC(2025, 10, 1), inputPerM: 15.0, cacheReadPerM: 1.5, outputPerM: 75.0 }),
      // Opus 4.5–5.0 era prior to Opus 5.5 (2026-09-22)
      Object.freeze({ untilMs: Date.UTC(2026, 8, 22), inputPerM: 5.0, cacheReadPerM: 0.5, outputPerM: 25.0 }),
    ]),
  }),
  'claude-opus-4.5': Object.freeze({
    inputPerM: 5.0,
    cacheReadPerM: 0.5,
    outputPerM: 25.0,
  }),
  'claude-opus-4': Object.freeze({
    inputPerM: 15.0,
    cacheReadPerM: 1.5,
    outputPerM: 75.0,
  }),
  'claude-sonnet': Object.freeze({
    inputPerM: 2.0,
    cacheReadPerM: 0.1,
    outputPerM: 10.0,
    history: Object.freeze([
      // Sonnet 4.x era prior to Sonnet 5 (2026-06)
      Object.freeze({ untilMs: Date.UTC(2026, 5, 1), inputPerM: 3.0, cacheReadPerM: 0.3, outputPerM: 15.0 }),
    ]),
  }),
  'claude-sonnet-4': Object.freeze({
    inputPerM: 3.0,
    cacheReadPerM: 0.3,
    outputPerM: 15.0,
  }),
  'gpt': Object.freeze({
    inputPerM: 1.5,
    cacheReadPerM: 0.15,
    outputPerM: 6.0,
  }),
});

function matchSpecificPricingTag(raw = '') {
  const norm = String(raw || '').trim().toLowerCase().replace(/[_.\s]+/g, '-');
  if (!norm) return null;
  if (norm.includes('neon')) return PRICING_RULES['gemini-4-neon'];
  if (norm.includes('argon') || norm.includes('g1-pro')) return PRICING_RULES['gemini-4-argon'];
  if (norm.includes('helium')) return PRICING_RULES['gemini-4-helium'];
  if (norm.includes('flash-lite')) return PRICING_RULES['gemini-3.5-flash-lite'];
  if (/(?:^|-)3-8(?:-|$)/.test(norm) && norm.includes('flash')) return PRICING_RULES['gemini-3.8-flash'];
  if (norm.includes('hydrogen') || norm.includes('flash')) return PRICING_RULES['gemini-4-hydrogen'];
  if (norm.includes('carbon')) return PRICING_RULES['gemini-4-carbon'];
  if (norm.includes('opus')) {
    if (/opus-?4-[5-9](?:-|$)/.test(norm) || /opus-?5(?!(?:-[5-9])(?:-|$))(?:-|$)/.test(norm)) {
      return PRICING_RULES['claude-opus-4.5'];
    }
    if (/opus-?4(?:-|$)/.test(norm)) {
      return PRICING_RULES['claude-opus-4'];
    }
    return PRICING_RULES['claude-opus'];
  }
  if (norm.includes('sonnet')) {
    if (/sonnet-?4(?:-|$)/.test(norm)) return PRICING_RULES['claude-sonnet-4'];
    return PRICING_RULES['claude-sonnet'];
  }
  if (norm.includes('gpt') || norm.includes('codex')) return PRICING_RULES['gpt'];
  return null;
}

function matchPricingRule(modelId = '', modelName = '') {
  const byId = matchSpecificPricingTag(modelId);
  if (byId) return byId;
  const byName = matchSpecificPricingTag(modelName);
  if (byName) return byName;
  const combined = `${modelId} ${modelName}`;
  const byCombined = matchSpecificPricingTag(combined);
  if (byCombined) return byCombined;
  if (combined.toLowerCase().includes('orchestrator')) return PRICING_RULES['gemini-4-neon'];
  return null;
}

function resolvePricingRates(rule, tsMs) {
  if (!rule) return null;
  if (Array.isArray(rule.history) && Number.isFinite(tsMs) && tsMs > 0) {
    for (const entry of rule.history) {
      if (tsMs < entry.untilMs) return entry;
    }
  }
  return rule;
}

function cleanTokenCount(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function estimateRequestCostUsd(modelId = '', modelName = '', { uncachedIn = 0, cachedIn = 0, totalOut = 0, tsMs = 0 } = {}) {
  const rates = resolvePricingRates(matchPricingRule(modelId, modelName), tsMs);
  if (!rates) return 0;
  return (
    (cleanTokenCount(uncachedIn) / 1e6) * rates.inputPerM
    + (cleanTokenCount(cachedIn) / 1e6) * rates.cacheReadPerM
    + (cleanTokenCount(totalOut) / 1e6) * rates.outputPerM
  );
}

function toLocalDayKey(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateFromDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function dayKeyFromDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function computeDynamicHeatmapScale(positiveValues = []) {
  const sorted = (Array.isArray(positiveValues) ? positiveValues : [])
    .map(Number)
    .filter(v => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);

  if (!sorted.length) {
    return {
      levels: 5,
      min: 0,
      max: 0,
      gamma: 0.5,
      thresholds: [],
      assign: () => 0,
    };
  }

  const minVal = sorted[0];
  const maxVal = sorted[sorted.length - 1];

  if (maxVal <= minVal) {
    const levels = 4;
    const roundVal = (raw) => (maxVal >= 100 ? Math.max(1, Math.round(raw)) : Number(raw.toPrecision(4)));
    const rawThresholds = [
      roundVal(maxVal * 0.25),
      roundVal(maxVal * 0.5),
      roundVal(maxVal * 0.75),
      maxVal,
    ];
    const thresholds = [];
    let prev = 0;
    for (let i = 0; i < levels; i++) {
      const val = i === levels - 1 ? maxVal : Math.max(prev, Math.min(maxVal, rawThresholds[i]));
      thresholds.push(val);
      prev = val;
    }
    return {
      levels,
      min: minVal,
      max: maxVal,
      gamma: 1,
      thresholds,
      assign: (t) => {
        const v = Number(t);
        return Number.isFinite(v) && v > 0 ? levels : 0;
      },
    };
  }

  const ratio = maxVal / minVal;
  let levels;
  if (ratio <= 3) levels = 4;
  else if (ratio <= 12) levels = 5;
  else if (ratio <= 45) levels = 6;
  else if (ratio <= 140) levels = 7;
  else levels = 8;

  // Keep near-equal values in the same top tier while expanding [minVal, maxVal] once ratio >= 1.5x
  const blend = ratio <= 1.05 ? 0 : Math.min(1, (ratio - 1.05) / 0.45);
  const effMin = minVal * blend;
  const refIdx = sorted.length >= 8 ? Math.floor((sorted.length - 1) * 0.90) : sorted.length - 2;
  const upperBody = sorted[Math.max(0, Math.min(sorted.length - 2, refIdx))];
  const outlierJump = maxVal / upperBody;

  const roundBound = (raw) => (maxVal >= 100 ? Math.round(raw) : Number(raw.toPrecision(4)));
  const thresholds = [];
  let gamma;

  if (sorted.length >= 4 && outlierJump > 8) {
    // Isolate extreme top outliers in the highest tier so ordinary days keep full gradient resolution
    const subCap = Math.min(maxVal * 0.99, Math.max(upperBody * 1.5, sorted[sorted.length - 2]));
    const subLevels = levels - 1;
    const bodyRatio = Math.max(1.01, subCap / minVal);
    gamma = Math.max(0.40, Math.min(0.85, 0.85 - 0.16 * Math.log10(bodyRatio)));
    const lo = Math.pow(effMin, gamma);
    const hi = Math.pow(subCap, gamma);
    const span = Math.max(1e-18, hi - lo);
    let prev = 0;
    for (let k = 1; k <= subLevels; k++) {
      const raw = Math.pow(lo + (k / subLevels) * span, 1 / gamma);
      const val = Math.max(prev, Math.min(subCap, roundBound(raw)));
      thresholds.push(val);
      prev = val;
    }
    thresholds.push(maxVal);
  } else {
    gamma = Math.max(0.38, Math.min(0.85, 0.85 - 0.16 * Math.log10(Math.max(1.01, ratio))));
    const lo = Math.pow(effMin, gamma);
    const hi = Math.pow(maxVal, gamma);
    const span = Math.max(1e-18, hi - lo);
    let prev = 0;
    for (let k = 1; k <= levels; k++) {
      const raw = k === levels ? maxVal : Math.pow(lo + (k / levels) * span, 1 / gamma);
      const val = k === levels ? maxVal : Math.max(prev, Math.min(maxVal, roundBound(raw)));
      thresholds.push(val);
      prev = val;
    }
  }

  const assign = (t) => {
    const v = Number(t);
    if (!Number.isFinite(v) || v <= 0) return 0;
    if (v >= maxVal) return levels;
    for (let k = 0; k < levels - 1; k++) {
      if (v <= thresholds[k]) return k + 1;
    }
    return levels;
  };

  return {
    levels,
    min: minVal,
    max: maxVal,
    gamma: Number(gamma.toFixed(3)),
    thresholds,
    assign,
  };
}

function readVarintBounded(buf, offset, end) {
  let val = 0n;
  let shift = 0n;
  let i = offset;
  while (i < end) {
    const b = buf[i++];
    val |= BigInt(b & 0x7f) << shift;
    if ((b & 0x80) === 0) return [Number(val), i];
    shift += 7n;
    if (shift >= 64n) return null;
  }
  return null;
}

function readStepTimestampSec(buf) {
  if (!buf || !buf.length) return 0;
  const totalEnd = buf.length;
  let i = 0;
  while (i < totalEnd) {
    const tagRes = readVarintBounded(buf, i, totalEnd);
    if (!tagRes) break;
    const [tag, nextI] = tagRes;
    if (nextI <= i) break;
    i = nextI;
    const fn = tag >>> 3;
    const wt = tag & 7;
    if (fn === 0) break;
    if (wt === 0) {
      const valRes = readVarintBounded(buf, i, totalEnd);
      if (!valRes || valRes[1] <= i) break;
      i = valRes[1];
    } else if (wt === 2) {
      const lenRes = readVarintBounded(buf, i, totalEnd);
      if (!lenRes) break;
      const [len, nI] = lenRes;
      i = nI;
      if (len < 0 || i + len > totalEnd) break;
      if (fn === 1) {
        const end = i + len;
        let j = i;
        while (j < end) {
          const subTagRes = readVarintBounded(buf, j, end);
          if (!subTagRes) break;
          const [subTag, nextJ] = subTagRes;
          if (nextJ <= j) break;
          j = nextJ;
          const subFn = subTag >>> 3;
          const subWt = subTag & 7;
          if (subFn === 0) break;
          if (subWt === 0) {
            const subValRes = readVarintBounded(buf, j, end);
            if (!subValRes) break;
            const [val, nJ] = subValRes;
            if (subFn === 1) return val;
            if (nJ <= j) break;
            j = nJ;
          } else if (subWt === 2) {
            const subLenRes = readVarintBounded(buf, j, end);
            if (!subLenRes) break;
            const [subLen, nJ] = subLenRes;
            j = nJ;
            if (subLen < 0 || j + subLen > end) break;
            j += subLen;
          } else if (subWt === 5) {
            if (j + 4 > end) break;
            j += 4;
          } else if (subWt === 1) {
            if (j + 8 > end) break;
            j += 8;
          } else {
            break;
          }
        }
        return 0;
      }
      i += len;
    } else if (wt === 5) {
      if (i + 4 > totalEnd) break;
      i += 4;
    } else if (wt === 1) {
      if (i + 8 > totalEnd) break;
      i += 8;
    } else {
      break;
    }
  }
  return 0;
}

function fileStamp(path) {
  try {
    const s = statSync(path);
    let w = null;
    try {
      const ws = statSync(path + '-wal');
      if (ws.size > 0) w = ws;
    } catch (err) {
      if (err?.code !== 'ENOENT') return '';
    }
    return `${s.mtimeMs}:${s.size}:${w ? `${w.mtimeMs}:${w.size}` : ''}`;
  } catch {
    return '';
  }
}

export const CACHE_DECAY_BUCKETS = Object.freeze([
  { key: '0-1m', lo: 0, hi: 60 },
  { key: '1-2m', lo: 60, hi: 120 },
  { key: '2-3m', lo: 120, hi: 180 },
  { key: '3-5m', lo: 180, hi: 300 },
  { key: '5-10m', lo: 300, hi: 600 },
  { key: '10-20m', lo: 600, hi: 1200 },
  { key: '20-30m', lo: 1200, hi: 1800 },
  { key: '30-60m', lo: 1800, hi: 3600 },
  { key: '>60m', lo: 3600, hi: Infinity },
]);

const CACHE_BUCKET_BOUNDS = Object.freeze(CACHE_DECAY_BUCKETS.map(b => b.lo));
const CACHE_BUCKET_CENTERS = Object.freeze([30, 90, 150, 240, 450, 900, 1500, 2700, 4500]);

export function normalizeCacheModelKey(modelId = '', modelName = '') {
  const rawId = String(modelId || '').trim();
  const rawName = String(modelName || '').trim();
  const combined = `${rawId} ${rawName}`.toLowerCase();
  const family = /claude|opus|sonnet|haiku/.test(combined)
    ? 'claude'
    : /gemini|hydrogen|neon|argon|helium|lithium|orchestrator/.test(combined)
      ? 'gemini'
      : /gpt|openai|\bo1\b|\bo3\b|\bo4\b/.test(combined)
        ? 'gpt'
        : 'other';
  const key = (rawId || rawName || family).toLowerCase();
  const fallbackLabel = family === 'claude' ? 'Claude' : family === 'gemini' ? 'Gemini' : family === 'gpt' ? 'GPT' : 'Model';
  return { key, label: rawName || rawId || fallbackLabel, family };
}

export function getCachePriorCurve(family = 'other') {
  if (family === 'claude') {
    return { probs: [0.98, 0.94, 0.88, 0.45, 0.05, 0.02, 0.01, 0.01, 0.0], alpha: 6, hardCapSec: 360 };
  }
  if (family === 'gemini') {
    return { probs: [0.97, 0.88, 0.84, 0.75, 0.58, 0.42, 0.36, 0.30, 0.02], alpha: 5, hardCapSec: 3600 };
  }
  if (family === 'gpt') {
    return { probs: [0.97, 0.90, 0.84, 0.72, 0.45, 0.20, 0.10, 0.05, 0.01], alpha: 6, hardCapSec: 3600 };
  }
  return { probs: [0.96, 0.85, 0.78, 0.55, 0.30, 0.15, 0.10, 0.05, 0.01], alpha: 6, hardCapSec: 3600 };
}

function pavaNonIncreasing(values, weights) {
  const blocks = [];
  for (let i = 0; i < values.length; i++) {
    const w = Math.max(1e-6, Number(weights[i]) || 1);
    const v = Number(values[i]) || 0;
    blocks.push({ sumWV: w * v, sumW: w, count: 1 });
    while (blocks.length >= 2) {
      const curr = blocks[blocks.length - 1];
      const prev = blocks[blocks.length - 2];
      if ((prev.sumWV / prev.sumW) >= (curr.sumWV / curr.sumW)) break;
      blocks.pop();
      prev.sumWV += curr.sumWV;
      prev.sumW += curr.sumW;
      prev.count += curr.count;
    }
  }
  const out = [];
  for (const b of blocks) {
    const avg = Math.max(0, Math.min(1, b.sumWV / b.sumW));
    for (let k = 0; k < b.count; k++) out.push(Number(avg.toFixed(4)));
  }
  return out;
}

function findThresholdSec(probs, targetProb, fallbackSec) {
  if (!Array.isArray(probs) || probs.length === 0) return fallbackSec;
  if (probs[0] < targetProb) return CACHE_BUCKET_CENTERS[0];
  for (let i = 0; i < probs.length - 1; i++) {
    const p1 = probs[i];
    const p2 = probs[i + 1];
    if (p1 >= targetProb && p2 <= targetProb) {
      const span = p1 - p2;
      const frac = span > 1e-6 ? (p1 - targetProb) / span : 0;
      return Math.round(CACHE_BUCKET_CENTERS[i] + frac * (CACHE_BUCKET_CENTERS[i + 1] - CACHE_BUCKET_CENTERS[i]));
    }
  }
  return fallbackSec;
}

function finalizeCacheModel(modelKey, label, family, counts, source) {
  const prior = getCachePriorCurve(family);
  const smoothed = [];
  const weights = [];
  let totalSamples = 0;
  let crossMinSamples = 0;
  let warmPastCap = false;
  for (let i = 0; i < CACHE_DECAY_BUCKETS.length; i++) {
    const [n, warm] = counts[i] || [0, 0];
    totalSamples += n;
    if (i >= 1) crossMinSamples += n;
    if (CACHE_DECAY_BUCKETS[i].lo >= prior.hardCapSec && warm > 0) warmPastCap = true;
    const w = n + prior.alpha;
    smoothed.push((warm + prior.alpha * prior.probs[i]) / w);
    weights.push(w);
  }
  const probs = pavaNonIncreasing(smoothed, weights);
  const warnSec = Math.max(120, Math.min(3300, findThresholdSec(probs, 0.70, 180)));
  let coldSec = findThresholdSec(probs, 0.35, prior.hardCapSec);
  if (!warmPastCap) coldSec = Math.min(coldSec, prior.hardCapSec);
  coldSec = Math.max(warnSec + 60, coldSec);
  return {
    modelKey,
    modelLabel: label,
    family,
    probs,
    bucketBounds: [...CACHE_BUCKET_BOUNDS],
    warnSec,
    coldSec,
    crossMinSamples,
    totalSamples,
    source,
  };
}

export function buildCacheDecayModels(records = [], nowMs = Date.now()) {
  const cutoff30d = toLocalDayKey(nowMs - 30 * 86_400_000);
  const grouped = new Map();

  for (const r of records) {
    if (!r?.cacheStats || typeof r.cacheStats !== 'object') continue;
    for (const [modelKey, info] of Object.entries(r.cacheStats)) {
      if (!info || typeof info !== 'object') continue;
      let entry = grouped.get(modelKey);
      if (!entry) {
        entry = {
          family: info.family || 'other',
          label: info.label || modelKey,
          counts30d: Array.from({ length: CACHE_DECAY_BUCKETS.length }, () => [0, 0]),
          countsAll: Array.from({ length: CACHE_DECAY_BUCKETS.length }, () => [0, 0]),
        };
        grouped.set(modelKey, entry);
      } else if (info.label && info.label.length > entry.label.length) {
        entry.label = info.label;
      }
      for (const [dayKey, buckets] of Object.entries(info.days || {})) {
        const in30d = dayKey >= cutoff30d;
        for (let i = 0; i < CACHE_DECAY_BUCKETS.length; i++) {
          const [n, w] = buckets[i] || [0, 0];
          if (!n) continue;
          entry.countsAll[i][0] += n;
          entry.countsAll[i][1] += w;
          if (in30d) {
            entry.counts30d[i][0] += n;
            entry.counts30d[i][1] += w;
          }
        }
      }
    }
  }

  const out = Object.create(null);
  for (const [modelKey, entry] of grouped.entries()) {
    const cross30d = entry.counts30d.slice(1).reduce((s, x) => s + x[0], 0);
    const crossAll = entry.countsAll.slice(1).reduce((s, x) => s + x[0], 0);
    const useCounts = cross30d >= 10 ? entry.counts30d : entry.countsAll;
    const crossCount = cross30d >= 10 ? cross30d : crossAll;
    out[modelKey] = finalizeCacheModel(
      modelKey,
      entry.label,
      entry.family,
      useCounts,
      crossCount >= 10 ? 'learned' : 'prior',
    );
  }
  return out;
}

export function resolveCacheEstimate(cacheModels = null, modelId = '', modelName = '') {
  const { key, label, family } = normalizeCacheModelKey(modelId, modelName);
  if (cacheModels && cacheModels[key]) {
    return cacheModels[key];
  }
  const emptyCounts = Array.from({ length: CACHE_DECAY_BUCKETS.length }, () => [0, 0]);
  return finalizeCacheModel(key, label, family, emptyCounts, 'prior');
}

const VALID_HEATMAP_SOURCES = new Set(['app', 'ide', 'cli']);
const TRAJECTORY_SOURCE_IDE = new Set([
  20, // CORTEX_TRAJECTORY_SOURCE_CIDER
  22, // CORTEX_TRAJECTORY_SOURCE_VSCODE
  23, // CORTEX_TRAJECTORY_SOURCE_VISUAL_STUDIO
]);
const TRAJECTORY_SOURCE_CLI = 17; // CORTEX_TRAJECTORY_SOURCE_CLI

export function resolveConversationSource(rawSource, fallbackSource = 'app') {
  if (typeof rawSource === 'number' && Number.isFinite(rawSource)) {
    if (TRAJECTORY_SOURCE_IDE.has(rawSource)) return 'ide';
    if (rawSource === TRAJECTORY_SOURCE_CLI) return 'cli';
  } else if (typeof rawSource === 'string') {
    const trimmed = rawSource.trim();
    if (/^\d+$/.test(trimmed)) {
      const num = Number(trimmed);
      if (TRAJECTORY_SOURCE_IDE.has(num)) return 'ide';
      if (num === TRAJECTORY_SOURCE_CLI) return 'cli';
    } else {
      const upper = trimmed.toUpperCase();
      if (
        upper === 'CORTEX_TRAJECTORY_SOURCE_VSCODE'
        || upper === 'CORTEX_TRAJECTORY_SOURCE_VISUAL_STUDIO'
        || upper === 'CORTEX_TRAJECTORY_SOURCE_CIDER'
      ) {
        return 'ide';
      }
      if (upper === 'CORTEX_TRAJECTORY_SOURCE_CLI') return 'cli';
    }
  }
  return fallbackSource;
}

function parseConversationHeatmapFromDb(db, id, source, fallbackMs, subagentIds) {
    const hasGen = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='gen_metadata'").get();
    if (!hasGen) return null;
    const gens = db.prepare('SELECT idx, data FROM gen_metadata ORDER BY idx').all();
    if (!gens.length) return null;

    let resolvedSource = source;
    const metaCols = db.prepare('PRAGMA table_info(trajectory_meta)').all();
    if (metaCols.some(c => c.name === 'source')) {
      const metaRow = db.prepare('SELECT source FROM trajectory_meta LIMIT 1').get();
      if (metaRow && metaRow.source !== undefined && metaRow.source !== null) {
        resolvedSource = resolveConversationSource(metaRow.source, source);
      }
    }

    let isSubagent = subagentIds.has(id);
    if (!isSubagent) {
      try {
        const cols = db.prepare('PRAGMA table_info(parent_references)').all();
        const hasData = cols.some(c => c.name === 'data');
        if (hasData) {
          const rows = db.prepare('SELECT data FROM parent_references').all();
          for (const pr of rows) {
            try {
              const raw = pr?.data;
              if (!Buffer.isBuffer(raw) && !(raw instanceof Uint8Array)) continue;
              const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
              for (const parentCascadeId of readLengthDelimitedStrings(buf, 6)) {
                if (/^[0-9a-z_-]{6,}$/i.test(parentCascadeId) && parentCascadeId !== id) {
                  isSubagent = true;
                  break;
                }
              }
              if (isSubagent) break;
            } catch {}
          }
        } else if (cols.length > 0) {
          const pr = db.prepare('SELECT 1 FROM parent_references LIMIT 1').get();
          if (pr) isSubagent = true;
        }
      } catch {}
    }

    const stepTs = new Map();
    let firstConvStepTsMs = 0;
    try {
      for (const s of db.prepare('SELECT idx, metadata FROM steps WHERE metadata IS NOT NULL').iterate()) {
        if (!s.metadata) continue;
        const ts = readStepTimestampSec(s.metadata);
        if (ts) {
          const ms = ts * 1000;
          stepTs.set(s.idx, ms);
          if (!firstConvStepTsMs || ms < firstConvStepTsMs) firstConvStepTsMs = ms;
        }
      }
    } catch {}

    const days = Object.create(null);
    const cacheStats = Object.create(null);
    let hasUsage = false;
    let prevReq = null;
    let lastKnownStepTsMs = 0;

    for (const row of gens) {
      const top = parsePbMap(Buffer.from(row.data || []));
      if (!top.has(1)) continue;
      const m1 = parsePbMap(top.get(1)[0]);
      if (!m1.has(4)) continue;
      const u = parsePbMap(m1.get(4)[0]);
      const uncachedIn = u.get(2)?.[0] || 0;
      const cachedIn = u.get(5)?.[0] || 0;
      const thinkTokens = u.get(9)?.[0] || 0;
      const replyTokens = u.get(10)?.[0] || 0;
      const totalOut = u.get(3)?.[0] || (thinkTokens + replyTokens);
      if (uncachedIn + cachedIn + totalOut === 0) continue;

      hasUsage = true;
      const modelId = m1.has(19) && Buffer.isBuffer(m1.get(19)[0]) ? m1.get(19)[0].toString('utf8').trim() : '';
      const modelName = m1.has(21) && Buffer.isBuffer(m1.get(21)[0]) ? m1.get(21)[0].toString('utf8').trim() : '';

      const stepTss = [];
      for (const v of top.get(2) || []) {
        if (typeof v === 'number') {
          if (stepTs.has(v)) stepTss.push(stepTs.get(v));
        } else if (Buffer.isBuffer(v)) {
          for (let offset = 0; offset < v.length;) {
            const [stepIdx, next] = readVarint(v, offset);
            offset = next;
            if (stepTs.has(stepIdx)) stepTss.push(stepTs.get(stepIdx));
          }
        }
      }
      let firstTs = 0;
      let lastTs = 0;
      for (const t of stepTss) {
        if (!firstTs || t < firstTs) firstTs = t;
        if (t > lastTs) lastTs = t;
      }
      if (lastTs > 0) lastKnownStepTsMs = lastTs;
      const tsMs = firstTs > 0 ? firstTs : fallbackMs;
      // Never derive pricing era from mutable file mtimeMs; use DB step timestamps or 0 (standard rate).
      const pricingTsMs = firstTs > 0 ? firstTs : (lastKnownStepTsMs || firstConvStepTsMs || 0);
      const costUsd = estimateRequestCostUsd(modelId, modelName, { uncachedIn, cachedIn, totalOut, tsMs: pricingTsMs });

      const dayKey = toLocalDayKey(tsMs);
      const bucket = days[dayKey] || (days[dayKey] = { in: 0, cache: 0, out: 0, think: 0, total: 0, costUsd: 0, reqs: 0 });
      bucket.in += uncachedIn;
      bucket.cache += cachedIn;
      bucket.out += totalOut;
      bucket.think += thinkTokens;
      bucket.total += uncachedIn + cachedIn + totalOut;
      bucket.costUsd += costUsd;
      bucket.reqs += 1;

      const ctx = uncachedIn + cachedIn;
      if (ctx >= 4000 && firstTs > 0) {
        const modelInfo = normalizeCacheModelKey(modelId, modelName);
        if (prevReq && prevReq.key === modelInfo.key && ctx >= prevReq.ctx * 0.85) {
          const gapSec = (firstTs - prevReq.lastTs) / 1000;
          if (gapSec >= 0) {
            let bi = CACHE_DECAY_BUCKETS.length - 1;
            for (let k = 0; k < CACHE_DECAY_BUCKETS.length; k++) {
              if (gapSec >= CACHE_DECAY_BUCKETS[k].lo && gapSec < CACHE_DECAY_BUCKETS[k].hi) {
                bi = k;
                break;
              }
            }
            const warm = (cachedIn / prevReq.ctx) >= 0.5 ? 1 : 0;
            const entry = cacheStats[modelInfo.key] || (cacheStats[modelInfo.key] = {
              family: modelInfo.family,
              label: modelInfo.label,
              days: Object.create(null),
            });
            if (modelInfo.label.length > entry.label.length) entry.label = modelInfo.label;
            const dayArr = entry.days[dayKey] || (entry.days[dayKey] = Array.from({ length: CACHE_DECAY_BUCKETS.length }, () => [0, 0]));
            dayArr[bi][0] += 1;
            dayArr[bi][1] += warm;
          }
        }
        prevReq = { ctx, key: modelInfo.key, label: modelInfo.label, family: modelInfo.family, lastTs };
      }
    }

    if (!hasUsage) return null;
    return { id, source: resolvedSource, isSubagent, days, cacheStats };
}

export function readConversationHeatmapRecord(dbPath, source = 'app', subagentIds = new Set(), options = {}) {
  const id = basename(dbPath, '.db');
  let fallbackMs = 0;
  try { fallbackMs = statSync(dbPath).mtimeMs; } catch { fallbackMs = Date.now(); }

  const crossBoundary = options.crossBoundary ?? isCrossBoundaryPath(dbPath);
  try {
    return withReadOnlySqlite(dbPath, (db) => parseConversationHeatmapFromDb(db, id, source, fallbackMs, subagentIds), { crossBoundary });
  } catch {
    return undefined;
  }
}

export async function readConversationHeatmapRecordAsync(dbPath, source = 'app', subagentIds = new Set(), options = {}) {
  const id = basename(dbPath, '.db');
  let fallbackMs = 0;
  try { fallbackMs = statSync(dbPath).mtimeMs; } catch { fallbackMs = Date.now(); }

  const crossBoundary = options.crossBoundary ?? isCrossBoundaryPath(dbPath);
  try {
    return await withReadOnlySqliteAsync(dbPath, (db) => parseConversationHeatmapFromDb(db, id, source, fallbackMs, subagentIds), { crossBoundary });
  } catch {
    return undefined;
  }
}

function aggregateBucket(records, nowMs) {
  let totalTokens = 0;
  let inputTokens = 0;
  let cacheTokens = 0;
  let outputTokens = 0;
  let thinkingTokens = 0;
  let totalCostUsd = 0;
  let requestCount = 0;
  let conversationCount = 0;
  let mainCount = 0;
  let subagentCount = 0;

  const dayMap = new Map();

  for (const rec of records) {
    if (!rec || !rec.days) continue;
    const dayEntries = Object.entries(rec.days);
    if (dayEntries.length === 0) continue;
    conversationCount++;
    if (rec.isSubagent) subagentCount++;
    else mainCount++;

    const posNum = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    for (const [dayKey, d] of dayEntries) {
      const inTok = posNum(d.in);
      const cacheTok = posNum(d.cache);
      const outTok = posNum(d.out);
      const thinkTok = posNum(d.think);
      const rawTot = d.total;
      const totTok = rawTot === undefined || rawTot === null ? (inTok + cacheTok + outTok) : posNum(rawTot);
      const usd = posNum(d.costUsd);
      const reqs = posNum(d.reqs);

      inputTokens += inTok;
      cacheTokens += cacheTok;
      outputTokens += outTok;
      thinkingTokens += thinkTok;
      totalTokens += totTok;
      totalCostUsd += usd;
      requestCount += reqs;

      let agg = dayMap.get(dayKey);
      if (!agg) {
        agg = { in: 0, cache: 0, out: 0, think: 0, total: 0, costUsd: 0, reqs: 0, convs: 0 };
        dayMap.set(dayKey, agg);
      }
      agg.in += inTok;
      agg.cache += cacheTok;
      agg.out += outTok;
      agg.think += thinkTok;
      agg.total += totTok;
      agg.costUsd += usd;
      agg.reqs += reqs;
      agg.convs += 1;
    }
  }

  const promptTokens = inputTokens + cacheTokens;
  const cacheHitRate = promptTokens > 0 ? (cacheTokens / promptTokens) * 100 : 0;

  const nowDate = new Date(nowMs);
  const today = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const todayKey = dayKeyFromDate(today);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const yesterdayKey = dayKeyFromDate(yesterday);

  // Activity metrics across all recorded days
  const activeKeys = [...dayMap.entries()]
    .filter(([, v]) => v.total > 0)
    .map(([k]) => k)
    .sort();
  const activeSet = new Set(activeKeys);
  const activeDays = activeKeys.length;

  let currentStreak = 0;
  let cursor = activeSet.has(todayKey)
    ? new Date(today.getTime())
    : activeSet.has(yesterdayKey)
      ? new Date(yesterday.getTime())
      : null;
  while (cursor && activeSet.has(dayKeyFromDate(cursor))) {
    currentStreak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  let longestStreak = 0;
  let run = 0;
  let prevDayMs = null;
  for (const key of activeKeys) {
    const dt = dateFromDayKey(key);
    const ms = dt.getTime();
    if (prevDayMs !== null && Math.round((ms - prevDayMs) / 86_400_000) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prevDayMs = ms;
  }

  let peakDay = null;
  for (const [key, v] of dayMap.entries()) {
    if (!peakDay || v.total > peakDay.t) {
      peakDay = {
        d: key,
        t: v.total,
        i: v.in,
        c: v.cache,
        o: v.out,
        n: v.convs,
        usd: Number(v.costUsd.toFixed(2)),
      };
    }
  }

  // 52-week grid: Sunday-aligned start, ending on current week's Saturday (52 * 7 = 364 days)
  const dowSun = today.getDay();
  const endSaturday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + (6 - dowSun));
  const startSunday = new Date(endSaturday.getFullYear(), endSaturday.getMonth(), endSaturday.getDate() - 363);

  const windowCells = [];
  const positiveTotals = [];
  for (let idx = 0; idx < 364; idx++) {
    const cellDate = new Date(startSunday.getFullYear(), startSunday.getMonth(), startSunday.getDate() + idx);
    const key = dayKeyFromDate(cellDate);
    const isFuture = cellDate.getTime() > today.getTime();
    const bucket = !isFuture ? dayMap.get(key) : null;
    const total = bucket?.total || 0;
    if (total > 0) positiveTotals.push(total);
    windowCells.push({
      d: key,
      dow: idx % 7,
      t: total,
      i: bucket?.in || 0,
      c: bucket?.cache || 0,
      o: bucket?.out || 0,
      th: bucket?.think || 0,
      n: bucket?.convs || 0,
      r: bucket?.reqs || 0,
      usd: bucket ? Number(bucket.costUsd.toFixed(2)) : 0,
      l: 0,
      ...(isFuture ? { f: 1 } : {}),
    });
  }

  const scale = computeDynamicHeatmapScale(positiveTotals);
  for (const cell of windowCells) {
    cell.l = (cell.f || cell.t <= 0) ? 0 : scale.assign(cell.t);
  }

  // Last 14 calendar days
  const last14Days = [];
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = dayKeyFromDate(d);
    const bucket = dayMap.get(key);
    last14Days.push({
      d: key,
      label: key.slice(5),
      t: bucket?.total || 0,
      i: bucket?.in || 0,
      c: bucket?.cache || 0,
      o: bucket?.out || 0,
      n: bucket?.convs || 0,
      usd: bucket ? Number(bucket.costUsd.toFixed(2)) : 0,
    });
  }

  // Monthly rollup for the last 12 months with running cumulative sum across all history
  const monthMap = new Map();
  for (const [key, v] of dayMap.entries()) {
    const mk = key.slice(0, 7);
    const prev = monthMap.get(mk) || { t: 0, usd: 0, reqs: 0, convs: 0 };
    prev.t += v.total;
    prev.usd += v.costUsd;
    prev.reqs += v.reqs;
    prev.convs += v.convs;
    monthMap.set(mk, prev);
  }

  const windowMonths = [];
  for (let offset = 11; offset >= 0; offset--) {
    const d = new Date(today.getFullYear(), today.getMonth() - offset, 1);
    const mk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    windowMonths.push(mk);
  }
  const firstWindowMonth = windowMonths[0];
  let runningCum = 0;
  for (const [mk, v] of [...monthMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (mk < firstWindowMonth) runningCum += v.t;
  }
  const monthly = windowMonths.map(mk => {
    const v = monthMap.get(mk);
    const t = v?.t || 0;
    runningCum += t;
    return {
      m: mk,
      label: mk.slice(2),
      t,
      cum: runningCum,
      n: v?.convs || 0,
      usd: v ? Number(v.usd.toFixed(2)) : 0,
    };
  });

  return {
    totals: {
      totalTokens,
      inputTokens,
      cacheTokens,
      outputTokens,
      thinkingTokens,
      totalCostUsd: Number(totalCostUsd.toFixed(2)),
      cacheHitRate: Number(cacheHitRate.toFixed(1)),
      requestCount,
      conversationCount,
      mainCount,
      subagentCount,
    },
    activity: {
      activeDays,
      currentStreak,
      longestStreak,
      peakDay,
    },
    weeks52: {
      startDate: dayKeyFromDate(startSunday),
      endDate: dayKeyFromDate(endSaturday),
      days: windowCells,
      scale: {
        levels: scale.levels,
        min: scale.min,
        max: scale.max,
        gamma: scale.gamma,
        thresholds: scale.thresholds,
      },
    },
    last14Days,
    monthly,
  };
}

export function buildHeatmapData(records = [], nowMs = Date.now(), extra = {}) {
  const bySource = { app: [], ide: [], cli: [] };
  const byConversation = {};
  for (const r of records) {
    if (!r) continue;
    if (Object.hasOwn(bySource, r.source)) bySource[r.source].push(r);
    if (r.id && r.days) {
      let t = 0;
      let i = 0;
      let c = 0;
      let o = 0;
      let reqs = 0;
      let usd = 0;
      for (const d of Object.values(r.days)) {
        t += d.total || 0;
        i += d.in || 0;
        c += d.cache || 0;
        o += d.out || 0;
        reqs += d.reqs || 0;
        usd += d.costUsd || 0;
      }
      if (t > 0) {
        byConversation[r.id] = {
          t,
          i,
          c,
          o,
          r: reqs,
          usd: Number(usd.toFixed(2)),
        };
      }
    }
  }
  const all = aggregateBucket(records, nowMs);
  const app = aggregateBucket(bySource.app, nowMs);
  const ide = aggregateBucket(bySource.ide, nowMs);
  const cli = aggregateBucket(bySource.cli, nowMs);
  const result = {
    generatedAt: nowMs,
    sources: { all, app, ide, cli },
    counts: {
      all: all.totals.conversationCount,
      app: app.totals.conversationCount,
      ide: ide.totals.conversationCount,
      cli: cli.totals.conversationCount,
    },
    byConversation,
  };
  if (extra?.origins) result.origins = extra.origins;
  if (extra?.scanning) result.scanning = true;
  return result;
}

const HEATMAP_DISK_CACHE_VERSION = 4;

function recordTotalTokens(rec) {
  if (!rec || !rec.days) return 0;
  let sum = 0;
  for (const d of Object.values(rec.days)) {
    const t = Number(d?.total ?? ((Number(d?.in) || 0) + (Number(d?.cache) || 0) + (Number(d?.out) || 0)));
    if (Number.isFinite(t) && t > 0) sum += t;
  }
  return sum;
}

export function dedupeHeatmapEntries(entries = []) {
  // Group by conversation UUID and origin so cross-origin deduplication is completely
  // independent of enumeration order: pick one deterministic winning origin per UUID
  // ('local' wins over remote; among remote origins, higher aggregate tokens wins,
  // tie-breaking lexicographically by origin) and emit ALL same-origin records for that winner.
  const groupsById = new Map();
  const anonymous = [];
  for (const item of entries) {
    const rec = item?.record ?? item;
    if (!rec) continue;
    const origin = item?.origin || 'local';
    if (!rec.id) {
      anonymous.push({ record: rec, origin });
      continue;
    }
    let originMap = groupsById.get(rec.id);
    if (!originMap) {
      originMap = new Map();
      groupsById.set(rec.id, originMap);
    }
    let bucket = originMap.get(origin);
    if (!bucket) {
      bucket = { origin, entries: [], total: 0 };
      originMap.set(origin, bucket);
    }
    bucket.entries.push({ record: rec, origin });
    bucket.total += recordTotalTokens(rec);
  }

  const out = [];
  for (const originMap of groupsById.values()) {
    let winner = null;
    for (const bucket of originMap.values()) {
      if (!winner) {
        winner = bucket;
        continue;
      }
      const nextLocal = bucket.origin === 'local';
      const winLocal = winner.origin === 'local';
      if (nextLocal && !winLocal) {
        winner = bucket;
      } else if (nextLocal === winLocal) {
        if (bucket.total > winner.total || (bucket.total === winner.total && bucket.origin < winner.origin)) {
          winner = bucket;
        }
      }
    }
    if (winner) out.push(...winner.entries);
  }
  return [...out, ...anonymous];
}

export function dedupeHeatmapRecords(entries = []) {
  return dedupeHeatmapEntries(entries).map(e => e.record);
}

function resolveLocalHostOriginInfo(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform === 'win32') return { host: 'windows', hostLabel: 'Windows' };
  if (isWslEnvironment(options)) {
    const distro = getWslDistroName(options);
    return { host: 'wsl', hostLabel: distro ? `WSL (${distro})` : 'WSL' };
  }
  if (platform === 'darwin') return { host: 'macos', hostLabel: 'macOS' };
  return { host: 'linux', hostLabel: 'Linux' };
}

function formatOriginLabel(origin, hostLabel) {
  if (!origin || origin === 'local') return hostLabel;
  const lower = String(origin).toLowerCase();
  if (lower === 'windows') return 'Windows';
  if (lower === 'wsl') return 'WSL';
  if (lower.startsWith('wsl:')) return `WSL (${origin.slice(4)})`;
  return String(origin);
}

function buildOriginSummary(dedupedEntries = [], { offlineOrigins = null, platform, env } = {}) {
  const { host, hostLabel } = resolveLocalHostOriginInfo({ platform, env });
  const byOrigin = new Map();
  for (const item of dedupedEntries) {
    const rec = item?.record;
    if (!rec?.days || Object.keys(rec.days).length === 0) continue;
    const origin = item.origin || 'local';
    let acc = byOrigin.get(origin);
    if (!acc) {
      acc = {
        id: origin,
        label: formatOriginLabel(origin, hostLabel),
        conversations: 0,
        tokens: 0,
        status: origin !== 'local' && offlineOrigins?.has(origin) ? 'cached' : 'live',
      };
      byOrigin.set(origin, acc);
    }
    acc.conversations += 1;
    acc.tokens += recordTotalTokens(rec);
  }
  const items = [...byOrigin.values()].sort((a, b) => {
    if (a.id === 'local' && b.id !== 'local') return -1;
    if (a.id !== 'local' && b.id === 'local') return 1;
    return a.label.localeCompare(b.label);
  });
  return {
    host,
    hostLabel,
    crossBoundary: items.some(it => it.id !== 'local'),
    items,
  };
}

function yieldEventLoop() {
  return new Promise((resolve) => {
    if (typeof setImmediate === 'function') setImmediate(resolve);
    else setTimeout(resolve, 0);
  });
}

function resolveLocalTimeZoneKey() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) return tz;
  } catch {}
  return `offset:${new Date().getTimezoneOffset()}`;
}

export function createHeatmapAggregator(options = {}) {
  const rootGemini = join(homedir(), '.gemini');
  const sources = (options.sources || [
    { key: 'app', dir: join(rootGemini, 'antigravity', 'conversations') },
    { key: 'ide', dir: join(rootGemini, 'antigravity-ide', 'conversations') },
    { key: 'cli', dir: join(rootGemini, 'antigravity-cli', 'conversations') },
  ]).map(s => ({
    key: s.key,
    dir: s.dir,
    origin: s.origin || 'local',
    crossBoundary: Boolean(s.crossBoundary ?? isCrossBoundaryPath(s.dir)),
  }));
  const enableCrossBoundary = options.enableCrossBoundary ?? (!options.sources || typeof options.crossBoundaryDiscover === 'function');
  const discoverCrossBoundary = options.crossBoundaryDiscover || discoverCrossBoundaryGeminiRootsAsync;
  const summariesPath = options.summariesPath ?? join(rootGemini, 'antigravity', 'conversation_summaries.db');
  const cachePath = options.cachePath !== undefined
    ? (options.cachePath || '')
    : (options.sources ? '' : join(rootGemini, 'config', 'agy-prism-ui', 'heatmap-cache-v1.json'));
  const ttlMs = options.ttlMs ?? 15_000;
  const defaultSliceBudgetMs = Math.max(2, Number(options.sliceBudgetMs) || 12);
  const persistMinIntervalMs = Math.max(0, options.persistMinIntervalMs ?? 30_000);
  const cacheTimeZone = resolveLocalTimeZoneKey();

  const fileCache = new Map();
  let diskCacheLoaded = false;
  let diskDirty = false;
  let cacheRevision = 0;
  let persistedRevision = 0;
  let lastPersistAt = 0;
  let persistTimer = null;
  let persistChain = Promise.resolve();
  let summaryStamp = '';
  let cachedSubagentIds = new Set();
  let lastSnapshot = null;
  let progressiveSnapshot = null;
  let lastCacheModels = null;
  let lastBuildAt = 0;
  let warmupTimer = null;
  let inFlightScan = null;
  let pendingForceScan = null;
  let pendingForceNowMs = 0;
  let scanGeneration = 0;
  let scanRevision = 0;
  let finalizedRevision = 0;

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }

  function isValidCachedRecord(rec) {
    if (rec === null) return true;
    if (!isPlainObject(rec)) return false;
    if (typeof rec.id !== 'string' || !VALID_HEATMAP_SOURCES.has(rec.source)) return false;
    if (!isPlainObject(rec.days)) return false;
    for (const dayVal of Object.values(rec.days)) {
      if (!isPlainObject(dayVal)) return false;
    }
    if (rec.cacheStats !== undefined) {
      if (!isPlainObject(rec.cacheStats)) return false;
      for (const info of Object.values(rec.cacheStats)) {
        if (!isPlainObject(info)) return false;
        if (info.days !== undefined) {
          if (!isPlainObject(info.days)) return false;
          for (const buckets of Object.values(info.days)) {
            if (!Array.isArray(buckets) || buckets.length !== CACHE_DECAY_BUCKETS.length) return false;
            for (const pair of buckets) {
              if (!Array.isArray(pair) || pair.length < 2 || !Number.isFinite(Number(pair[0])) || !Number.isFinite(Number(pair[1]))) {
                return false;
              }
            }
          }
        }
      }
    }
    return true;
  }

  function loadDiskCache() {
    if (diskCacheLoaded) return;
    diskCacheLoaded = true;
    if (!cachePath || !existsSync(cachePath)) return;
    try {
      const raw = JSON.parse(readFileSync(cachePath, 'utf8'));
      const isLegacyV3 = isPlainObject(raw) && raw.version === 3 && isPlainObject(raw.entries);
      if (!isPlainObject(raw) || (!isLegacyV3 && raw.version !== HEATMAP_DISK_CACHE_VERSION) || !isPlainObject(raw.entries)) {
        return;
      }
      if (raw.tz && raw.tz !== cacheTimeZone) {
        return;
      }
      for (const [full, entry] of Object.entries(raw.entries)) {
        if (!isPlainObject(entry) || typeof entry.stamp !== 'string' || !entry.stamp) continue;
        if (!isValidCachedRecord(entry.record)) continue;
        const entryOrigin = typeof entry.origin === 'string' && entry.origin ? entry.origin : 'local';
        if (isLegacyV3) {
          // Preserve offline cross-boundary v3 entries as provisional fallbacks while forcing
          // reclassification as soon as their DBs become accessible.
          if (entryOrigin === 'local' || !entry.record) continue;
          fileCache.set(full, {
            stamp: entry.stamp,
            summaryBased: Boolean(entry.summaryBased),
            origin: entryOrigin,
            sourceKey: VALID_HEATMAP_SOURCES.has(entry.sourceKey) ? entry.sourceKey : '',
            needsReclassify: true,
            hdr: typeof entry.hdr === 'string' ? entry.hdr : '',
            hdrTried: Boolean(entry.hdrTried || entry.hdr),
            record: entry.record,
          });
          diskDirty = true;
          continue;
        }
        fileCache.set(full, {
          stamp: entry.stamp,
          summaryBased: Boolean(entry.summaryBased),
          origin: entryOrigin,
          sourceKey: VALID_HEATMAP_SOURCES.has(entry.sourceKey) ? entry.sourceKey : '',
          needsReclassify: Boolean(entry.needsReclassify),
          hdr: typeof entry.hdr === 'string' ? entry.hdr : '',
          hdrTried: Boolean(entry.hdrTried || entry.hdr),
          record: entry.record,
        });
      }
    } catch (err) {
      debugCatch('heatmap', 'load_disk_cache', err, cachePath);
    }
  }

  function serializeDiskCacheEntries() {
    const entries = Object.create(null);
    for (const [full, entry] of fileCache.entries()) {
      entries[full] = {
        stamp: entry.stamp,
        summaryBased: Boolean(entry.summaryBased),
        origin: entry.origin || 'local',
        ...(VALID_HEATMAP_SOURCES.has(entry.sourceKey) ? { sourceKey: entry.sourceKey } : {}),
        ...(entry.needsReclassify ? { needsReclassify: true } : {}),
        ...(entry.hdr ? { hdr: entry.hdr } : entry.hdrTried ? { hdrTried: true } : {}),
        record: entry.record,
      };
    }
    return JSON.stringify({ version: HEATMAP_DISK_CACHE_VERSION, tz: cacheTimeZone, entries });
  }

  function clearPersistTimer() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
  }

  function scheduleTrailingPersist(gen, delayMs) {
    if (!cachePath || !diskDirty || persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      if (gen !== scanGeneration || !diskDirty) return;
      persistDiskCacheAsync(gen, Date.now(), true).catch(() => {});
    }, Math.max(10, delayMs));
    persistTimer.unref?.();
  }

  function shouldPersistNow(nowMs, forceFlush = false) {
    if (!cachePath || !diskDirty) return false;
    if (forceFlush || lastPersistAt === 0) return true;
    return (nowMs - lastPersistAt) >= persistMinIntervalMs;
  }

  function persistDiskCacheSync(gen, targetRev, nowMs = Date.now()) {
    if (!cachePath || !diskDirty) return;
    if (!shouldPersistNow(nowMs)) {
      scheduleTrailingPersist(gen, persistMinIntervalMs - (nowMs - lastPersistAt));
      return;
    }
    clearPersistTimer();
    const tmp = `${cachePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    try {
      mkdirSync(dirname(cachePath), { recursive: true });
      writeFileSync(tmp, serializeDiskCacheEntries(), 'utf8');
      if (gen !== scanGeneration || targetRev < persistedRevision) {
        try { unlinkSync(tmp); } catch {}
        return;
      }
      renameSync(tmp, cachePath);
      lastPersistAt = nowMs;
      persistedRevision = Math.max(persistedRevision, targetRev);
      if (persistedRevision >= cacheRevision) diskDirty = false;
    } catch (err) {
      debugCatch('heatmap', 'persist_disk_cache_sync', err, cachePath);
      try { unlinkSync(tmp); } catch {}
    }
  }

  function persistDiskCacheAsync(gen, nowMs = Date.now(), forceFlush = false) {
    if (!cachePath || !diskDirty) return Promise.resolve();
    if (!shouldPersistNow(nowMs, forceFlush)) {
      scheduleTrailingPersist(gen, persistMinIntervalMs - (nowMs - lastPersistAt));
      return Promise.resolve();
    }
    clearPersistTimer();
    const targetRev = cacheRevision;
    const payload = serializeDiskCacheEntries();
    const next = persistChain.then(async () => {
      if (gen !== scanGeneration || targetRev < persistedRevision) return;
      const tmp = `${cachePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      try {
        await mkdir(dirname(cachePath), { recursive: true });
        await writeFile(tmp, payload, 'utf8');
        if (gen !== scanGeneration || targetRev < persistedRevision) {
          await unlink(tmp).catch(() => {});
          return;
        }
        await rename(tmp, cachePath);
        if (gen !== scanGeneration) {
          await unlink(cachePath).catch(() => {});
          return;
        }
        lastPersistAt = nowMs;
        persistedRevision = Math.max(persistedRevision, targetRev);
        if (persistedRevision >= cacheRevision) {
          diskDirty = false;
        } else {
          scheduleTrailingPersist(gen, persistMinIntervalMs);
        }
      } catch (err) {
        debugCatch('heatmap', 'persist_disk_cache_async', err, cachePath);
        await unlink(tmp).catch(() => {});
      }
    });
    persistChain = next.catch(() => {});
    return next;
  }

  function parseStampMeta(stampStr) {
    const parts = String(stampStr || '').split(':');
    if (parts.length < 2) return null;
    const mtimeMs = Number(parts[0]);
    const size = Number(parts[1]);
    if (!Number.isFinite(mtimeMs) || !Number.isFinite(size)) return null;
    const hasWalPart = Boolean(parts[2] || parts[3]);
    const walSize = parts[3] !== undefined && parts[3] !== '' ? Number(parts[3]) : 0;
    // A 0-byte -wal file contains zero uncommitted WAL frames (e.g. truncated after checkpoint
    // or left by read-only WAL opens), so main .db header + size remain authoritative.
    const hasWal = hasWalPart && (!Number.isFinite(walSize) || walSize > 0);
    return { mtimeMs, size, hasWal };
  }

  function loadPeerCacheMap(roots = []) {
    // Seed cross-boundary records from peer heatmap-cache-v1.json (e.g. Windows
    // cache read from WSL) so unchanged DBs skip full SQLite parsing over DrvFs/9P.
    // Key includes root.rootDir so multiple profiles sharing an origin never collide.
    const byOriginRootSourceId = new Map();
    for (const root of roots) {
      if (!root?.rootDir || !root?.origin) continue;
      const peerCacheFile = join(root.rootDir, 'config', 'agy-prism-ui', 'heatmap-cache-v1.json');
      if (!existsSync(peerCacheFile)) continue;
      try {
        const raw = JSON.parse(readFileSync(peerCacheFile, 'utf8'));
        if (!isPlainObject(raw) || raw.version !== HEATMAP_DISK_CACHE_VERSION || !isPlainObject(raw.entries)) continue;
        if (raw.tz && raw.tz !== cacheTimeZone) continue;
        for (const entry of Object.values(raw.entries)) {
          if (!isPlainObject(entry) || (entry.origin && entry.origin !== 'local')) continue;
          if (entry.needsReclassify) continue;
          if (!VALID_HEATMAP_SOURCES.has(entry.sourceKey)) continue;
          if (!isValidCachedRecord(entry.record) || !entry.record) continue;
          const meta = parseStampMeta(entry.stamp);
          if (!meta || meta.hasWal) continue;
          const mapKey = `${root.origin}|${root.rootDir}|${entry.sourceKey}|${entry.record.id}`;
          byOriginRootSourceId.set(mapKey, { meta, entry });
        }
      } catch (err) {
        debugCatch('heatmap', 'load_peer_cache', err, peerCacheFile);
      }
    }
    return byOriginRootSourceId;
  }

  function extractSubagentIdsFromDb(db, ids) {
    const hasSummaries = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='conversation_summaries'").get());
    if (hasSummaries) {
      for (const r of db.prepare("SELECT conversation_id FROM conversation_summaries WHERE (parent_conversation_id != '' AND parent_conversation_id != conversation_id) OR nesting_depth > 0").all()) {
        if (r.conversation_id) ids.add(r.conversation_id);
      }
    }
    const hasParents = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='conversation_parents'").get());
    if (hasParents) {
      const cols = db.prepare('PRAGMA table_info(conversation_parents)').all();
      const hasParentCol = cols.some(c => c.name === 'parent_id');
      const rows = hasParentCol
        ? db.prepare("SELECT conversation_id FROM conversation_parents WHERE parent_id != '' AND parent_id != conversation_id").all()
        : db.prepare('SELECT conversation_id FROM conversation_parents').all();
      for (const r of rows) {
        if (r.conversation_id) ids.add(r.conversation_id);
      }
    }
  }

  function collectExistingSummaryTargets(extraSummaries = []) {
    const summaryTargets = [];
    if (summariesPath) {
      summaryTargets.push({ path: summariesPath, crossBoundary: isCrossBoundaryPath(summariesPath) });
    }
    for (const s of extraSummaries) {
      if (s?.path) summaryTargets.push({ path: s.path, crossBoundary: Boolean(s.crossBoundary) });
    }
    const existing = [];
    const stampParts = [];
    let allProbesAuthoritative = true;
    for (const target of summaryTargets) {
      let stExists = false;
      try {
        statSync(target.path);
        stExists = true;
      } catch (err) {
        if (err?.code !== 'ENOENT' && err?.code !== 'ENOTDIR') {
          allProbesAuthoritative = false;
        }
      }
      if (!stExists) continue;
      const st = fileStamp(target.path);
      if (!st) {
        allProbesAuthoritative = false;
        continue;
      }
      existing.push(target);
      stampParts.push(`${target.path}=${st}`);
    }
    return { existing, jointStamp: stampParts.join('|'), allProbesAuthoritative };
  }

  function loadSubagentIds(extraSummaries = []) {
    const { existing, jointStamp, allProbesAuthoritative } = collectExistingSummaryTargets(extraSummaries);
    if (existing.length === 0) {
      if (allProbesAuthoritative) {
        cachedSubagentIds = new Set();
        summaryStamp = '';
      }
      return cachedSubagentIds;
    }
    if (allProbesAuthoritative && jointStamp && jointStamp === summaryStamp) return cachedSubagentIds;
    const ids = new Set();
    let allReadOk = allProbesAuthoritative;
    for (const target of existing) {
      try {
        withReadOnlySqlite(target.path, (db) => {
          extractSubagentIdsFromDb(db, ids);
        }, { crossBoundary: target.crossBoundary });
      } catch {
        allReadOk = false;
      }
    }
    if (allReadOk) {
      cachedSubagentIds = ids;
      summaryStamp = jointStamp;
    }
    return cachedSubagentIds;
  }

  async function loadSubagentIdsAsync(extraSummaries = [], gen = scanGeneration) {
    const { existing, jointStamp, allProbesAuthoritative } = collectExistingSummaryTargets(extraSummaries);
    if (existing.length === 0) {
      if (allProbesAuthoritative && gen === scanGeneration) {
        cachedSubagentIds = new Set();
        summaryStamp = '';
      }
      return cachedSubagentIds;
    }
    if (allProbesAuthoritative && jointStamp && jointStamp === summaryStamp) return cachedSubagentIds;
    const ids = new Set();
    let allReadOk = allProbesAuthoritative;
    for (const target of existing) {
      if (gen !== scanGeneration) return cachedSubagentIds;
      try {
        await withReadOnlySqliteAsync(target.path, (db) => {
          extractSubagentIdsFromDb(db, ids);
        }, { crossBoundary: target.crossBoundary });
      } catch {
        allReadOk = false;
      }
    }
    if (allReadOk && gen === scanGeneration) {
      cachedSubagentIds = ids;
      summaryStamp = jointStamp;
    }
    return cachedSubagentIds;
  }

  function collectDbWorkList(extraSources = []) {
    const items = [];
    const authoritativeDirs = new Set();
    const failedOrigins = new Set();
    const allSources = extraSources.length > 0 ? [...sources, ...extraSources] : sources;
    for (const { key, dir, origin = 'local', crossBoundary = false, rootDir = '' } of allSources) {
      if (!dir) continue;
      let files;
      try {
        files = readdirSync(dir);
        authoritativeDirs.add(dir);
      } catch (err) {
        if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') {
          authoritativeDirs.add(dir);
        } else {
          failedOrigins.add(origin);
        }
        continue;
      }
      for (const name of files) {
        if (!name.endsWith('.db')) continue;
        items.push({ key, full: join(dir, name), origin, crossBoundary, rootDir });
      }
    }
    return { items, authoritativeDirs, failedOrigins };
  }

  function tryPeerCacheHit(item, stamp, subagentIds, peerCache, state) {
    if (!peerCache || !item.crossBoundary) return false;
    const curMeta = parseStampMeta(stamp);
    if (!curMeta || curMeta.hasWal) return false;
    const id = basename(item.full, '.db');
    const hit = peerCache.get(`${item.origin}|${item.rootDir || ''}|${item.key}|${id}`);
    if (!hit) return false;
    if (hit.meta.size !== curMeta.size) return false;
    // Exact stamp + header soundness:
    // - Rollback-journal DBs (`v1:...`): always verify the 100-byte SQLite header even on mtime
    //   matches (catches sub-ms mutations), and allow surviving cross-FS mtime drift when header matches.
    // - WAL-mode DBs (`v2:...` or legacy entry without hdr): require exact bit-for-bit mtimeMs
    //   equality + exact size + 0-byte/absent -wal (never bypassing mtime check with v2 header).
    // - Always re-verify fileStamp after validation so a mid-check checkpoint cannot slip through.
    const verifiedHdr = typeof hit.entry.hdr === 'string' ? hit.entry.hdr : '';
    if (verifiedHdr.startsWith('v1:')) {
      const curHdr = readSqliteHeaderFingerprint(item.full);
      if (!curHdr || curHdr !== verifiedHdr) return false;
    } else {
      if (hit.meta.mtimeMs !== curMeta.mtimeMs) return false;
    }
    if (fileStamp(item.full) !== stamp) return false;
    let rec = hit.entry.record;
    const inSummaries = subagentIds.has(rec.id);
    let summaryBased = Boolean(hit.entry.summaryBased);
    if (inSummaries && !rec.isSubagent) {
      rec = { ...rec, isSubagent: true };
      summaryBased = true;
    } else if (!inSummaries && summaryBased) {
      return false;
    }
    fileCache.set(item.full, { stamp, summaryBased, origin: item.origin, sourceKey: item.key, hdr: verifiedHdr, hdrTried: Boolean(verifiedHdr), record: rec });
    state.dirty = true;
    state.records.push({ record: rec, origin: item.origin });
    return true;
  }

  function maybeBackfillLocalHeader(full, stamp, cached, crossBoundary, state) {
    if (crossBoundary || cached.hdr || cached.hdrTried) return cached.hdr || '';
    const meta = parseStampMeta(stamp);
    if (!meta || meta.hasWal) return '';
    const hdr = readSqliteHeaderFingerprint(full);
    if (fileStamp(full) !== stamp) return '';
    fileCache.set(full, { ...cached, hdr: hdr || '', hdrTried: true });
    state.dirty = true;
    return hdr;
  }

  function resolveCachedOrParse(item, subagentIds, state) {
    const { key, full, origin = 'local', crossBoundary = false } = item;
    state.seenPaths.add(full);
    const stamp = fileStamp(full);
    const cached = fileCache.get(full);
    if (!stamp) {
      if (cached?.record) {
        const effOrigin = cached.origin || origin;
        if (effOrigin !== 'local') state.fallbackOrigins.add(effOrigin);
        state.records.push({ record: cached.record, origin: effOrigin });
      }
      return;
    }
    if (cached && cached.stamp === stamp && !cached.needsReclassify) {
      const rec = cached.record;
      if (!rec) return;
      const hdr = maybeBackfillLocalHeader(full, stamp, cached, crossBoundary, state);
      const inSummaries = subagentIds.has(rec.id);
      if (inSummaries && !rec.isSubagent) {
        const updated = { ...rec, isSubagent: true };
        fileCache.set(full, { stamp, summaryBased: true, origin, sourceKey: key, hdr, hdrTried: Boolean(cached.hdrTried || hdr), record: updated });
        state.dirty = true;
        state.records.push({ record: updated, origin });
        return;
      }
      if (!inSummaries && cached.summaryBased) {
        // Subagent status previously came from summaries DB and is no longer there; re-read DB once.
      } else {
        if (cached.origin !== origin || cached.sourceKey !== key) {
          fileCache.set(full, { ...cached, origin, sourceKey: key, hdr });
          state.dirty = true;
        }
        state.records.push({ record: rec, origin });
        return;
      }
    }
    const metaBefore = parseStampMeta(stamp);
    const hdrBefore = metaBefore && !metaBefore.hasWal ? readSqliteHeaderFingerprint(full) : '';
    const record = readConversationHeatmapRecord(full, key, subagentIds, { crossBoundary });
    if (record === undefined) {
      if (cached?.record) {
        const effOrigin = cached.origin || origin;
        if (effOrigin !== 'local') state.fallbackOrigins.add(effOrigin);
        state.records.push({ record: cached.record, origin: effOrigin });
      }
      return;
    }
    const stableAfter = fileStamp(full) === stamp;
    const summaryBased = Boolean(record && record.isSubagent && subagentIds.has(record.id));
    if (stableAfter) {
      fileCache.set(full, {
        stamp,
        summaryBased,
        origin,
        sourceKey: key,
        hdr: hdrBefore,
        hdrTried: Boolean(metaBefore && !metaBefore.hasWal),
        record,
      });
      state.dirty = true;
    }
    if (record) state.records.push({ record, origin });
  }

  async function resolveCachedOrParseAsync(item, subagentIds, state, peerCache = null, gen = scanGeneration) {
    if (gen !== scanGeneration) return;
    const { key, full, origin = 'local', crossBoundary = false } = item;
    state.seenPaths.add(full);
    const stamp = fileStamp(full);
    const cached = fileCache.get(full);
    if (!stamp) {
      if (cached?.record) {
        const effOrigin = cached.origin || origin;
        if (effOrigin !== 'local') state.fallbackOrigins.add(effOrigin);
        state.records.push({ record: cached.record, origin: effOrigin });
      }
      return;
    }
    if (cached && cached.stamp === stamp && !cached.needsReclassify) {
      const rec = cached.record;
      if (!rec) return;
      const hdr = maybeBackfillLocalHeader(full, stamp, cached, crossBoundary, state);
      const inSummaries = subagentIds.has(rec.id);
      if (inSummaries && !rec.isSubagent) {
        const updated = { ...rec, isSubagent: true };
        fileCache.set(full, { stamp, summaryBased: true, origin, sourceKey: key, hdr, hdrTried: Boolean(cached.hdrTried || hdr), record: updated });
        state.dirty = true;
        state.records.push({ record: updated, origin });
        return;
      }
      if (!inSummaries && cached.summaryBased) {
        // Subagent status previously came from summaries DB and is no longer there; re-read DB once.
      } else {
        if (cached.origin !== origin || cached.sourceKey !== key) {
          fileCache.set(full, { ...cached, origin, sourceKey: key, hdr });
          state.dirty = true;
        }
        state.records.push({ record: rec, origin });
        return;
      }
    }
    if (tryPeerCacheHit(item, stamp, subagentIds, peerCache, state)) {
      return;
    }
    const metaBefore = parseStampMeta(stamp);
    const hdrBefore = metaBefore && !metaBefore.hasWal ? readSqliteHeaderFingerprint(full) : '';
    const record = crossBoundary
      ? await readConversationHeatmapRecordAsync(full, key, subagentIds, { crossBoundary })
      : readConversationHeatmapRecord(full, key, subagentIds, { crossBoundary: false });
    // Revalidate generation after async I/O so clearCache() cannot be repopulated by stale reads.
    if (gen !== scanGeneration) return;
    if (record === undefined) {
      if (cached?.record) {
        const effOrigin = cached.origin || origin;
        if (effOrigin !== 'local') state.fallbackOrigins.add(effOrigin);
        state.records.push({ record: cached.record, origin: effOrigin });
      }
      return;
    }
    const stableAfter = fileStamp(full) === stamp;
    const summaryBased = Boolean(record && record.isSubagent && subagentIds.has(record.id));
    if (stableAfter) {
      fileCache.set(full, {
        stamp,
        summaryBased,
        origin,
        sourceKey: key,
        hdr: hdrBefore,
        hdrTried: Boolean(metaBefore && !metaBefore.hasWal),
        record,
      });
      state.dirty = true;
    }
    if (record) state.records.push({ record, origin });
  }

  function buildProgressiveSnapshot(state, nowMs, { activeOrigins = null, authoritativeDirs = null, failedOrigins = null } = {}) {
    const combined = [...state.records];
    const offlineOrigins = new Set(state.fallbackOrigins || []);
    for (const [cachedPath, entry] of fileCache.entries()) {
      if (state.seenPaths.has(cachedPath) || !entry?.record) continue;
      const entryOrigin = entry.origin || 'local';
      const parentDir = dirname(cachedPath);
      const originOffline = entryOrigin !== 'local' && activeOrigins && !activeOrigins.has(entryOrigin);
      const originFailed = Boolean(failedOrigins?.has(entryOrigin));
      const dirNotEnumerated = Boolean(authoritativeDirs && !authoritativeDirs.has(parentDir));
      if (entryOrigin !== 'local') offlineOrigins.add(entryOrigin);
      if (originOffline || originFailed || dirNotEnumerated || entryOrigin !== 'local') {
        combined.push({ record: entry.record, origin: entryOrigin });
      }
    }
    const dedupedEntries = dedupeHeatmapEntries(combined);
    const dedupedRecords = dedupedEntries.map(e => e.record);
    const origins = buildOriginSummary(dedupedEntries, { offlineOrigins, platform: options.platform, env: options.env });
    try {
      return buildHeatmapData(dedupedRecords, nowMs, { origins, scanning: true });
    } catch (err) {
      debugCatch('heatmap', 'build_progressive_snapshot', err);
      return buildHeatmapData([], nowMs, { origins, scanning: true });
    }
  }

  function finalizeScan(state, nowMs, gen, rev, { asyncPersist = false, activeOrigins = null, authoritativeDirs = null, failedOrigins = null, completedAtMs = nowMs } = {}) {
    if (gen !== scanGeneration || rev < finalizedRevision) {
      return { snapshot: lastSnapshot, persistPromise: Promise.resolve() };
    }
    const offlineOrigins = new Set(state.fallbackOrigins || []);
    for (const [cachedPath, entry] of fileCache.entries()) {
      if (state.seenPaths.has(cachedPath)) continue;
      const entryOrigin = entry?.origin || 'local';
      const parentDir = dirname(cachedPath);
      const originOffline = entryOrigin !== 'local' && activeOrigins && !activeOrigins.has(entryOrigin);
      const originFailed = Boolean(failedOrigins?.has(entryOrigin));
      const dirNotEnumerated = Boolean(authoritativeDirs && !authoritativeDirs.has(parentDir));
      if (originOffline || originFailed || (dirNotEnumerated && entryOrigin !== 'local')) {
        // Cross-boundary distro is offline or encountered transient access errors:
        // retain cached records instead of erasing history.
        if (entryOrigin !== 'local') offlineOrigins.add(entryOrigin);
        if (entry?.record) {
          state.records.push({ record: entry.record, origin: entryOrigin });
        }
        continue;
      }
      if (entryOrigin === 'local' && dirNotEnumerated && failedOrigins?.has('local')) {
        if (entry?.record) {
          state.records.push({ record: entry.record, origin: entryOrigin });
        }
        continue;
      }
      fileCache.delete(cachedPath);
      state.dirty = true;
    }
    if (state.dirty) {
      cacheRevision++;
      diskDirty = true;
    }
    finalizedRevision = rev;
    const dedupedEntries = dedupeHeatmapEntries(state.records);
    const dedupedRecords = dedupedEntries.map(e => e.record);
    const origins = buildOriginSummary(dedupedEntries, { offlineOrigins, platform: options.platform, env: options.env });
    try {
      lastSnapshot = buildHeatmapData(dedupedRecords, nowMs, { origins });
    } catch (err) {
      debugCatch('heatmap', 'build_final_snapshot', err);
      lastSnapshot = buildHeatmapData([], nowMs, { origins });
    }
    progressiveSnapshot = null;
    try {
      lastCacheModels = buildCacheDecayModels(dedupedRecords, nowMs);
    } catch (err) {
      debugCatch('heatmap', 'build_cache_models', err);
      lastCacheModels = Object.create(null);
    }
    lastBuildAt = Math.max(nowMs, Number(completedAtMs) || nowMs);
    let persistPromise = Promise.resolve();
    if (diskDirty) {
      if (asyncPersist) persistPromise = persistDiskCacheAsync(gen, nowMs);
      else persistDiskCacheSync(gen, cacheRevision, nowMs);
    }
    return { snapshot: lastSnapshot, persistPromise };
  }

  function expandCrossBoundaryRoots(roots = []) {
    const extraSources = [];
    const extraSummaries = [];
    for (const entry of roots) {
      if (!entry?.rootDir || !entry?.origin) continue;
      const crossBoundary = entry.crossBoundary !== false;
      extraSources.push(
        { key: 'app', dir: join(entry.rootDir, 'antigravity', 'conversations'), origin: entry.origin, crossBoundary, rootDir: entry.rootDir },
        { key: 'ide', dir: join(entry.rootDir, 'antigravity-ide', 'conversations'), origin: entry.origin, crossBoundary, rootDir: entry.rootDir },
        { key: 'cli', dir: join(entry.rootDir, 'antigravity-cli', 'conversations'), origin: entry.origin, crossBoundary, rootDir: entry.rootDir },
      );
      extraSummaries.push({
        path: join(entry.rootDir, 'antigravity', 'conversation_summaries.db'),
        crossBoundary,
      });
    }
    return { extraSources, extraSummaries };
  }

  function getSnapshot({ force = false, nowMs = Date.now() } = {}) {
    loadDiskCache();
    if (!force && lastSnapshot && nowMs - lastBuildAt < ttlMs) {
      return lastSnapshot;
    }
    const gen = scanGeneration;
    const rev = ++scanRevision;
    const scanStartPerf = performance.now();
    const subagentIds = loadSubagentIds();
    const { items, authoritativeDirs, failedOrigins } = collectDbWorkList();
    const state = { seenPaths: new Set(), records: [], fallbackOrigins: new Set(), dirty: false };
    for (const item of items) {
      resolveCachedOrParse(item, subagentIds, state);
    }
    // Sync scan never spawns wsl.exe; preserve any previously cached cross-boundary entries.
    const activeOrigins = enableCrossBoundary ? new Set(['local']) : null;
    const completedAtMs = nowMs + Math.max(0, performance.now() - scanStartPerf);
    return finalizeScan(state, nowMs, gen, rev, { asyncPersist: false, activeOrigins, authoritativeDirs, failedOrigins, completedAtMs }).snapshot;
  }

  function getSnapshotAsync({ force = false, nowMs = Date.now(), sliceBudgetMs = defaultSliceBudgetMs } = {}) {
    loadDiskCache();
    // Prioritize in-flight and queued scans ahead of TTL reuse so a forced refresh
    // is never masked as completed by an ordinary poll arriving during the TTL window.
    if (inFlightScan) {
      if (!force) return inFlightScan;
      const queuedGen = scanGeneration;
      pendingForceNowMs = nowMs;
      if (!pendingForceScan) {
        const queued = inFlightScan.then(() => {
          if (pendingForceScan === queued) pendingForceScan = null;
          if (queuedGen !== scanGeneration) {
            return inFlightScan || lastSnapshot || getSnapshotAsync({ force: true, nowMs: Date.now(), sliceBudgetMs });
          }
          const targetNow = pendingForceNowMs || Date.now();
          pendingForceNowMs = 0;
          return getSnapshotAsync({ force: true, nowMs: targetNow, sliceBudgetMs });
        });
        pendingForceScan = queued;
        const clearQueued = () => {
          if (pendingForceScan === queued) pendingForceScan = null;
        };
        queued.then(clearQueued, clearQueued);
      }
      return pendingForceScan;
    }
    if (!force && lastSnapshot && nowMs - lastBuildAt < ttlMs) {
      return Promise.resolve(lastSnapshot);
    }
    const gen = scanGeneration;
    const rev = ++scanRevision;
    const scanStartPerf = performance.now();
    const budget = Math.max(2, Number(sliceBudgetMs) || defaultSliceBudgetMs);
    const finishObsolete = async () => {
      if (inFlightScan) return await inFlightScan;
      if (lastSnapshot) return lastSnapshot;
      return await getSnapshotAsync({ force: true, nowMs: Date.now(), sliceBudgetMs: budget });
    };
    const run = (async () => {
      let extraSources = [];
      let extraSummaries = [];
      let activeOrigins = null;
      let peerCache = null;
      if (enableCrossBoundary) {
        try {
          const discovered = await discoverCrossBoundary();
          if (discovered?.scannedCrossBoundary) {
            const roots = discovered.roots || [];
            const expanded = expandCrossBoundaryRoots(roots);
            extraSources = expanded.extraSources;
            extraSummaries = expanded.extraSummaries;
            activeOrigins = new Set(['local', ...(discovered.activeOrigins || [])]);
            peerCache = loadPeerCacheMap(roots);
          } else {
            activeOrigins = new Set(['local']);
          }
        } catch {
          activeOrigins = new Set(['local']);
        }
      }
      if (gen !== scanGeneration) return await finishObsolete();
      const subagentIds = await loadSubagentIdsAsync(extraSummaries, gen);
      if (gen !== scanGeneration) return await finishObsolete();
      const { items, authoritativeDirs, failedOrigins } = collectDbWorkList(extraSources);
      // Fast-pass ordering: process local DBs, disk-cached DBs, and peer-cacheable DBs
      // before uncached cross-boundary SQLite parses so progressive rendering shows
      // cached/local history immediately while active -wal / uncached remote DBs scan.
      const fastItems = [];
      const slowItems = [];
      for (const item of items) {
        const id = basename(item.full, '.db');
        const hasPeerCandidate = Boolean(item.crossBoundary && peerCache?.has(`${item.origin}|${item.rootDir || ''}|${item.key}|${id}`));
        const cachedEntry = fileCache.get(item.full);
        const hasReadyCache = Boolean(cachedEntry && !cachedEntry.needsReclassify);
        if (!item.crossBoundary || hasReadyCache || hasPeerCandidate) {
          fastItems.push(item);
        } else {
          slowItems.push(item);
        }
      }
      const orderedItems = slowItems.length > 0 ? [...fastItems, ...slowItems] : fastItems;
      const state = { seenPaths: new Set(), records: [], fallbackOrigins: new Set(), dirty: false };
      let sliceStart = performance.now();
      let lastProgressiveAt = 0;
      for (let idx = 0; idx < orderedItems.length; idx++) {
        if (gen !== scanGeneration) return await finishObsolete();
        if (slowItems.length > 0 && idx === fastItems.length && (state.records.length > 0 || fileCache.size > 0) && rev >= finalizedRevision) {
          progressiveSnapshot = { gen, rev, snap: buildProgressiveSnapshot(state, Date.now(), { activeOrigins, authoritativeDirs, failedOrigins }) };
          lastProgressiveAt = performance.now();
        }
        await resolveCachedOrParseAsync(orderedItems[idx], subagentIds, state, peerCache, gen);
        if (gen !== scanGeneration) return await finishObsolete();
        if (slowItems.length > 0 && idx >= fastItems.length && rev >= finalizedRevision && performance.now() - lastProgressiveAt >= 3000) {
          progressiveSnapshot = { gen, rev, snap: buildProgressiveSnapshot(state, Date.now(), { activeOrigins, authoritativeDirs, failedOrigins }) };
          lastProgressiveAt = performance.now();
        }
        if (idx + 1 < orderedItems.length && performance.now() - sliceStart >= budget) {
          await yieldEventLoop();
          sliceStart = performance.now();
        }
      }
      if (gen !== scanGeneration) return await finishObsolete();
      const completedAtMs = nowMs + Math.max(0, performance.now() - scanStartPerf);
      const { snapshot, persistPromise } = finalizeScan(state, nowMs, gen, rev, { asyncPersist: true, activeOrigins, authoritativeDirs, failedOrigins, completedAtMs });
      await persistPromise;
      return snapshot;
    })();
    inFlightScan = run;
    const clearInFlight = () => {
      if (inFlightScan === run) inFlightScan = null;
    };
    run.then(clearInFlight, () => {
      clearInFlight();
      if (progressiveSnapshot?.gen === gen && progressiveSnapshot?.rev === rev) progressiveSnapshot = null;
    });
    return run;
  }

  function getValidProgressiveSnap() {
    if (progressiveSnapshot && progressiveSnapshot.gen === scanGeneration && progressiveSnapshot.rev >= finalizedRevision) {
      return progressiveSnapshot.snap;
    }
    return null;
  }

  async function getProgressiveSnapshotAsync({ force = false, nowMs = Date.now(), waitMs = 250, sliceBudgetMs = defaultSliceBudgetMs } = {}) {
    loadDiskCache();
    if (!force && !inFlightScan && lastSnapshot && nowMs - lastBuildAt < ttlMs) {
      return lastSnapshot;
    }
    const scanPromise = getSnapshotAsync({ force, nowMs, sliceBudgetMs });
    scanPromise.catch(() => {});
    const budgetMs = Math.max(0, Number(waitMs) || 0);
    const buildFallbackScanning = () => {
      const validProg = getValidProgressiveSnap();
      if (validProg) return validProg;
      if (lastSnapshot) return { ...lastSnapshot, scanning: true };
      if (fileCache.size > 0) {
        const cachedOnly = [];
        const offlineOrigins = new Set();
        for (const entry of fileCache.values()) {
          if (!entry?.record) continue;
          const origin = entry.origin || 'local';
          if (origin !== 'local') offlineOrigins.add(origin);
          cachedOnly.push({ record: entry.record, origin });
        }
        const deduped = dedupeHeatmapEntries(cachedOnly);
        const origins = buildOriginSummary(deduped, { offlineOrigins, platform: options.platform, env: options.env });
        return buildHeatmapData(deduped.map(e => e.record), nowMs, { origins, scanning: true });
      }
      return buildHeatmapData([], nowMs, { scanning: true });
    };
    if (budgetMs <= 0) {
      return buildFallbackScanning();
    }
    let timer = null;
    try {
      const raced = await Promise.race([
        scanPromise.then(
          snap => ({ done: true, snap }),
          () => ({ done: true, snap: lastSnapshot || buildHeatmapData([], nowMs) }),
        ),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve({ done: false }), budgetMs);
          timer.unref?.();
        }),
      ]);
      if (raced.done) return raced.snap;
      return buildFallbackScanning();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function scheduleWarmup() {
    if (warmupTimer || inFlightScan) return;
    warmupTimer = setTimeout(() => {
      warmupTimer = null;
      Promise.resolve(getSnapshotAsync()).catch(() => {});
    }, 1500);
    warmupTimer.unref?.();
  }

  function getCacheEstimate(modelId = '', modelName = '', { nowMs = Date.now(), triggerWarmup = true } = {}) {
    if (!lastCacheModels) {
      if (triggerWarmup) scheduleWarmup();
    } else if (nowMs - lastBuildAt > 300_000 && triggerWarmup) {
      scheduleWarmup();
    }
    return resolveCacheEstimate(lastCacheModels, modelId, modelName);
  }

  return {
    getSnapshot,
    getSnapshotAsync,
    getProgressiveSnapshotAsync,
    getCacheEstimate,
    clearCache: () => {
      scanGeneration++;
      scanRevision++;
      finalizedRevision = scanRevision;
      inFlightScan = null;
      pendingForceScan = null;
      pendingForceNowMs = 0;
      if (warmupTimer) {
        clearTimeout(warmupTimer);
        warmupTimer = null;
      }
      clearPersistTimer();
      fileCache.clear();
      diskCacheLoaded = true;
      diskDirty = false;
      cacheRevision++;
      persistedRevision = cacheRevision;
      lastPersistAt = 0;
      summaryStamp = '';
      cachedSubagentIds = new Set();
      lastSnapshot = null;
      progressiveSnapshot = null;
      lastCacheModels = null;
      lastBuildAt = 0;
      if (cachePath) {
        try { unlinkSync(cachePath); } catch {}
        const clearGen = scanGeneration;
        const clearRev = persistedRevision;
        persistChain = persistChain.then(async () => {
          if (clearGen === scanGeneration && persistedRevision === clearRev) {
            await unlink(cachePath).catch(() => {});
          }
        }).catch(() => {});
      }
    },
  };
}
