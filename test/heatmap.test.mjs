import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildCacheDecayModels,
  buildHeatmapData,
  computeDynamicHeatmapScale,
  createHeatmapAggregator,
  estimateRequestCostUsd,
  normalizeCacheModelKey,
  readConversationHeatmapRecord,
  resolveCacheEstimate,
  resolveConversationSource,
} from '../agy-prism-ui/sidecars/agy_prism_ui/heatmap.mjs';
import { createHeatmapRenderer, HEATMAP_UI_VERSION, getHeatmapRendererScript } from '../agy-prism-ui/sidecars/agy_prism_ui/heatmap_ui.mjs';

function encodeVarint(value) {
  let v = BigInt(value);
  const out = [];
  while (v >= 0x80n) {
    out.push(Number(v & 0x7fn) | 0x80);
    v >>= 7n;
  }
  out.push(Number(v));
  return Buffer.from(out);
}

function fieldVarint(fn, value) {
  return Buffer.concat([encodeVarint((fn << 3) | 0), encodeVarint(value)]);
}

function fieldBytes(fn, buf) {
  return Buffer.concat([encodeVarint((fn << 3) | 2), encodeVarint(buf.length), buf]);
}

function buildStepMeta(sec) {
  return fieldBytes(1, fieldVarint(1, sec));
}

function buildGenRow({ stepIndices = [], modelId = '', modelName = '', uncachedIn = 0, cachedIn = 0, think = 0, reply = 0 }) {
  const usage = Buffer.concat([
    fieldVarint(2, uncachedIn),
    fieldVarint(3, think + reply),
    fieldVarint(5, cachedIn),
    fieldVarint(9, think),
    fieldVarint(10, reply),
  ]);
  const m1 = Buffer.concat([
    fieldBytes(4, usage),
    modelId ? fieldBytes(19, Buffer.from(modelId, 'utf8')) : Buffer.alloc(0),
    modelName ? fieldBytes(21, Buffer.from(modelName, 'utf8')) : Buffer.alloc(0),
  ]);
  const packedSteps = Buffer.concat(stepIndices.map(s => encodeVarint(s)));
  return Buffer.concat([
    fieldBytes(1, m1),
    packedSteps.length ? fieldBytes(2, packedSteps) : Buffer.alloc(0),
  ]);
}

test('buildHeatmapData computes totals, streaks, 52-week dynamic scaling, 14-day bars, and 12-month cumulative series', () => {
  const nowMs = new Date(2026, 10, 26, 12, 0, 0).getTime();
  const records = [
    {
      id: 'c1',
      source: 'app',
      isSubagent: false,
      days: {
        '2026-11-23': { in: 1_000_000, cache: 9_000_000, out: 100_000, think: 40_000, total: 10_100_000, costUsd: 5.5, reqs: 4 },
        '2026-11-24': { in: 2_000_000, cache: 18_000_000, out: 200_000, think: 80_000, total: 20_200_000, costUsd: 11.0, reqs: 6 },
        '2026-11-25': { in: 500_000, cache: 4_500_000, out: 50_000, think: 20_000, total: 5_050_000, costUsd: 2.75, reqs: 2 },
        '2026-11-26': { in: 3_000_000, cache: 27_000_000, out: 300_000, think: 120_000, total: 30_300_000, costUsd: 16.5, reqs: 8 },
      },
    },
    {
      id: 'c2',
      source: 'cli',
      isSubagent: true,
      days: {
        '2026-10-15': { in: 100_000, cache: 900_000, out: 20_000, think: 5_000, total: 1_020_000, costUsd: 0.6, reqs: 2 },
        '2026-11-26': { in: 500_000, cache: 4_500_000, out: 100_000, think: 30_000, total: 5_100_000, costUsd: 2.2, reqs: 3 },
      },
    },
  ];

  const data = buildHeatmapData(records, nowMs);
  const all = data.sources.all;
  assert.equal(all.totals.totalTokens, 71_770_000);
  assert.equal(all.totals.conversationCount, 2);
  assert.equal(all.totals.mainCount, 1);
  assert.equal(all.totals.subagentCount, 1);
  assert.equal(all.totals.cacheHitRate, 90);
  assert.equal(all.activity.activeDays, 5);
  assert.equal(all.activity.currentStreak, 4);
  assert.equal(all.activity.longestStreak, 4);
  assert.equal(all.activity.peakDay.d, '2026-11-26');
  assert.equal(all.activity.peakDay.t, 35_400_000);
  assert.equal(all.weeks52.days.length, 364);
  assert.equal(all.last14Days.length, 14);
  assert.equal(all.last14Days.at(-1).d, '2026-11-26');
  assert.equal(all.monthly.length, 12);
  assert.equal(all.monthly.at(-1).m, '2026-11');
  assert.equal(all.monthly.at(-1).cum, 71_770_000);

  assert.equal(all.weeks52.scale.levels, 6);
  assert.equal(all.weeks52.scale.thresholds.length, 6);
  const nov26Cell = all.weeks52.days.find(d => d.d === '2026-11-26');
  assert.equal(nov26Cell.l, all.weeks52.scale.levels);
  const nov25Cell = all.weeks52.days.find(d => d.d === '2026-11-25');
  assert.ok(nov25Cell.l >= 1 && nov25Cell.l < all.weeks52.scale.levels);

  assert.equal(data.counts.all, 2);
  assert.equal(data.counts.app, 1);
  assert.equal(data.counts.cli, 1);
  assert.equal(data.counts.ide, 0);
  assert.equal(data.sources.cli.totals.subagentCount, 1);
  assert.equal(data.byConversation.c1.t, 65_650_000);
  const [sy, sm, sd] = all.weeks52.days[0].d.split('-').map(Number);
  assert.equal(new Date(sy, sm - 1, sd).getDay(), 0);
});

test('readConversationHeatmapRecord and createHeatmapAggregator decode SQLite protobuf rows and detect subagents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-hm-'));
  const appDir = join(dir, 'app');
  mkdirSync(appDir, { recursive: true });
  const dbPath = join(appDir, '11111111-1111-1111-1111-111111111111.db');
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
      CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);
      CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      CREATE TABLE parent_references (id INTEGER PRIMARY KEY);
      INSERT INTO parent_references (id) VALUES (1);
    `);
    const sec = Math.floor(new Date(2026, 10, 26, 9, 30, 0).getTime() / 1000);
    db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(sec));
    db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
      stepIndices: [0],
      modelId: 'gemini-4-neon',
      modelName: 'Gemini 4 Neon (High)',
      uncachedIn: 100_000,
      cachedIn: 900_000,
      think: 1_500,
      reply: 500,
    }));
  } finally {
    db.close();
  }

  try {
    const rec = readConversationHeatmapRecord(dbPath, 'app');
    assert.equal(rec.isSubagent, true);
    assert.equal(rec.days['2026-11-26'].total, 1_002_000);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-4-neon', '', { uncachedIn: 50_000, cachedIn: 50_000, totalOut: 2_000 }) - (3.0 * 0.05 + 0.15 * 0.05 + 15.0 * 0.002)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-4-neon', '', { uncachedIn: 100_000, cachedIn: 900_000, totalOut: 2_000 }) - (3.0 * 0.1 + 0.15 * 0.9 + 15.0 * 0.002)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-4-helium', 'Gemini Helium (High)', { uncachedIn: 100_000, cachedIn: 400_000, totalOut: 20_000 }) - (1.5 * 0.1 + 0.075 * 0.4 + 7.5 * 0.02)) < 1e-6);
    // Time-effective historical pricing: Argon & Carbon intro promo through 2026-11-30 UTC vs standard from 2026-12-01 UTC
    const nov2026 = Date.UTC(2026, 10, 20, 12, 0, 0);
    const dec2026 = Date.UTC(2026, 11, 1, 0, 0, 0);
    const jan2027 = Date.UTC(2027, 0, 1, 0, 0, 0);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-4-argon-trial', '', { uncachedIn: 100_000, cachedIn: 500_000, totalOut: 10_000, tsMs: nov2026 }) - (2.0 * 0.1 + 0.1 * 0.5 + 10.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-4-argon-trial', '', { uncachedIn: 100_000, cachedIn: 500_000, totalOut: 10_000, tsMs: dec2026 }) - (4.0 * 0.1 + 0.2 * 0.5 + 20.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-4-carbon', '', { uncachedIn: 100_000, cachedIn: 900_000, totalOut: 10_000, tsMs: nov2026 }) - (2.0 * 0.1 + 0.1 * 0.9 + 10.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-4-carbon', '', { uncachedIn: 100_000, cachedIn: 900_000, totalOut: 10_000, tsMs: dec2026 }) - (4.0 * 0.1 + 0.2 * 0.9 + 20.0 * 0.01)) < 1e-6);
    // Gemini 3.8 Flash intro through 2026-12-31 UTC vs 2027-01-01 UTC standard, and Gemini 3.5 Flash-Lite
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-3.8-flash-tiered', '', { uncachedIn: 1_000_000, cachedIn: 1_000_000, totalOut: 1_000_000, tsMs: dec2026 }) - (0.75 + 0.075 + 3.75)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-3.8-flash-tiered', '', { uncachedIn: 1_000_000, cachedIn: 1_000_000, totalOut: 1_000_000, tsMs: jan2027 }) - (1.5 + 0.15 + 7.5)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite', { uncachedIn: 1_000_000, cachedIn: 1_000_000, totalOut: 1_000_000, tsMs: dec2026 }) - (0.3 + 0.03 + 2.5)) < 1e-6);
    // Claude version-aware + era-aware pricing
    assert.ok(Math.abs(estimateRequestCostUsd('claude-opus-5-5-high', '', { uncachedIn: 100_000, cachedIn: 500_000, totalOut: 10_000, tsMs: dec2026 }) - (4.0 * 0.1 + 0.2 * 0.5 + 20.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude-opus-4-6', '', { uncachedIn: 100_000, cachedIn: 500_000, totalOut: 10_000, tsMs: dec2026 }) - (5.0 * 0.1 + 0.5 * 0.5 + 25.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude-opus-4-1', '', { uncachedIn: 100_000, cachedIn: 500_000, totalOut: 10_000, tsMs: dec2026 }) - (15.0 * 0.1 + 1.5 * 0.5 + 75.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude-opus', '', { uncachedIn: 100_000, cachedIn: 0, totalOut: 10_000, tsMs: Date.UTC(2026, 7, 1) }) - (5.0 * 0.1 + 25.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude-sonnet-5-5-high', '', { uncachedIn: 100_000, cachedIn: 500_000, totalOut: 10_000, tsMs: dec2026 }) - (2.0 * 0.1 + 0.1 * 0.5 + 10.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude-sonnet-4-6', '', { uncachedIn: 100_000, cachedIn: 500_000, totalOut: 10_000, tsMs: dec2026 }) - (3.0 * 0.1 + 0.3 * 0.5 + 15.0 * 0.01)) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude-sonnet', '', { uncachedIn: 100_000, cachedIn: 0, totalOut: 10_000, tsMs: Date.UTC(2026, 3, 1) }) - (3.0 * 0.1 + 15.0 * 0.01)) < 1e-6);
    // Argon g1-pro alias, underscore Claude variants, modelId priority over conflicting modelName, and Infinity guard
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-pro-orchestrator-g1-pro', '', { uncachedIn: 1_000_000, tsMs: nov2026 }) - 2.0) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('gemini-pro-orchestrator-g1-pro', 'Orchestrator', { uncachedIn: 1_000_000, tsMs: dec2026 }) - 4.0) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude_opus_5_high', '', { uncachedIn: 1_000_000, tsMs: dec2026 }) - 5.0) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude_opus_5_0_high', '', { uncachedIn: 1_000_000, tsMs: dec2026 }) - 5.0) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude_opus_5_20260724', '', { uncachedIn: 1_000_000, tsMs: dec2026 }) - 5.0) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude_sonnet_4_6', '', { uncachedIn: 1_000_000, tsMs: dec2026 }) - 3.0) < 1e-6);
    assert.ok(Math.abs(estimateRequestCostUsd('claude-opus-5-5-high', 'Claude Opus 5', { uncachedIn: 1_000_000, tsMs: dec2026 }) - 4.0) < 1e-6);
    assert.equal(estimateRequestCostUsd('gemini-4-carbon', '', { uncachedIn: Infinity, cachedIn: -5, totalOut: Number.NaN }), 0);

    const agg = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath: '',
      ttlMs: 60_000,
    });
    const snap1 = agg.getSnapshot({ nowMs: new Date(2026, 10, 26, 10, 0, 0).getTime() });
    assert.equal(snap1.sources.all.totals.totalTokens, 1_002_000);
    assert.equal(snap1.sources.all.totals.subagentCount, 1);
    const snap2 = agg.getSnapshot({ nowMs: new Date(2026, 10, 26, 10, 0, 5).getTime() });
    assert.strictEqual(snap2, snap1);

    // End-to-end SQLite historical pricing: same model across Nov 2026 promo vs Dec 2026 standard (timezone-agnostic local day key)
    const localDayKeyOf = (ms) => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const novUtcMs = Date.UTC(2026, 10, 28, 12, 0, 0);
    const decUtcMs = Date.UTC(2026, 11, 2, 12, 0, 0);
    const histDbPath = join(appDir, '22222222-2222-2222-2222-222222222222.db');
    const histDb = new DatabaseSync(histDbPath);
    try {
      histDb.exec('CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
      histDb.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(Math.floor(novUtcMs / 1000)));
      histDb.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(1, buildStepMeta(Math.floor(decUtcMs / 1000)));
      histDb.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
        stepIndices: [0],
        modelId: 'gemini-4-carbon',
        modelName: 'Gemini 4 Carbon (High)',
        uncachedIn: 1_000_000,
        cachedIn: 0,
        think: 0,
        reply: 100_000,
      }));
      histDb.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(1, buildGenRow({
        stepIndices: [1],
        modelId: 'gemini-4-carbon',
        modelName: 'Gemini 4 Carbon (High)',
        uncachedIn: 1_000_000,
        cachedIn: 0,
        think: 0,
        reply: 100_000,
      }));
    } finally {
      histDb.close();
    }
    const histRec = readConversationHeatmapRecord(histDbPath, 'app');
    const novDay = histRec.days[localDayKeyOf(novUtcMs)];
    const decDay = histRec.days[localDayKeyOf(decUtcMs)];
    assert.ok(Math.abs(novDay.costUsd - 3.0) < 1e-6, `expected $3.00 ($2 in + $1 out) in Nov promo, got ${novDay.costUsd}`);
    assert.ok(Math.abs(decDay.costUsd - 6.0) < 1e-6, `expected $6.00 ($4 in + $2 out) in Dec standard, got ${decDay.costUsd}`);

    // Unordered step references use min(stepTss) for current request and max(stepTss) for subsequent untimed fallback
    const straddleDbPath = join(appDir, '44444444-4444-4444-4444-444444444444.db');
    const straddleDb = new DatabaseSync(straddleDbPath);
    try {
      straddleDb.exec('CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
      straddleDb.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(Math.floor(Date.UTC(2026, 10, 30, 23, 59, 59) / 1000)));
      straddleDb.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(1, buildStepMeta(Math.floor(Date.UTC(2026, 11, 1, 0, 0, 1) / 1000)));
      // Reversed stepIndices [1, 0] still anchors current request on earliest step (Nov promo = $2),
      // while following untimed request inherits latest step (Dec standard = $4).
      straddleDb.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
        stepIndices: [1, 0],
        modelId: 'gemini-4-carbon',
        modelName: 'Gemini 4 Carbon (High)',
        uncachedIn: 1_000_000,
        cachedIn: 0,
        think: 0,
        reply: 0,
      }));
      straddleDb.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(1, buildGenRow({
        stepIndices: [99],
        modelId: 'gemini-4-carbon',
        modelName: 'Gemini 4 Carbon (High)',
        uncachedIn: 1_000_000,
        cachedIn: 0,
        think: 0,
        reply: 0,
      }));
    } finally {
      straddleDb.close();
    }
    const straddleRec = readConversationHeatmapRecord(straddleDbPath, 'app');
    const straddleTotalCost = Object.values(straddleRec.days).reduce((s, d) => s + d.costUsd, 0);
    assert.ok(Math.abs(straddleTotalCost - 6.0) < 1e-6, `expected $2 (min step) + $4 (max step inheritance) = $6.00, got ${straddleTotalCost}`);

    // Missing step timestamps must NOT drift pricing era even when DB file mtime is in Nov promo era vs Dec standard era
    const noTsDbPath = join(appDir, '33333333-3333-3333-3333-333333333333.db');
    const noTsDb = new DatabaseSync(noTsDbPath);
    try {
      noTsDb.exec('CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
      noTsDb.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
        stepIndices: [0],
        modelId: 'gemini-4-carbon',
        modelName: 'Gemini 4 Carbon (High)',
        uncachedIn: 1_000_000,
        cachedIn: 0,
        think: 0,
        reply: 100_000,
      }));
    } finally {
      noTsDb.close();
    }
    const novMtime = new Date(Date.UTC(2026, 10, 20, 12, 0, 0));
    utimesSync(noTsDbPath, novMtime, novMtime);
    const noTsNovRec = readConversationHeatmapRecord(noTsDbPath, 'app');
    const noTsNovDay = Object.values(noTsNovRec.days)[0];
    assert.ok(Math.abs(noTsNovDay.costUsd - 6.0) < 1e-6, `Nov mtime without step timestamps must still use deterministic standard rate ($6.00), got ${noTsNovDay.costUsd}`);

    const decMtime = new Date(Date.UTC(2026, 11, 23, 12, 0, 0));
    utimesSync(noTsDbPath, decMtime, decMtime);
    const noTsDecRec = readConversationHeatmapRecord(noTsDbPath, 'app');
    const noTsDecDay = Object.values(noTsDecRec.days)[0];
    assert.ok(Math.abs(noTsDecDay.costUsd - 6.0) < 1e-6, `Dec mtime without step timestamps must use standard rate ($6.00), got ${noTsDecDay.costUsd}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createHeatmapRenderer defaults to blue theme and renders both full dashboard and compact home card', () => {
  const ui = createHeatmapRenderer();
  assert.equal(ui.DEFAULT_THEME, 'blue');
  assert.deepEqual(Object.keys(ui.THEMES), ['blue', 'sunset', 'green', 'purple', 'aurora', 'ocean']);
  assert.deepEqual(Object.values(ui.THEMES).map(t => t.label), ['Cobalt', 'Ember', 'Emerald', 'Nebula', 'Aurora', 'Glacier']);
  for (const key of ['blue', 'aurora', 'ocean', 'sunset', 'green', 'purple']) {
    assert.equal(ui.THEMES[key].light.length, 6);
    assert.equal(ui.THEMES[key].dark.length, 6);
  }
  const data = buildHeatmapData([
    {
      id: 'c1',
      source: 'app',
      isSubagent: false,
      days: { '2026-11-26': { in: 500_000, cache: 4_500_000, out: 50_000, think: 20_000, total: 5_050_000, costUsd: 3.1, reqs: 5 } },
    },
  ], new Date(2026, 10, 26, 12, 0, 0).getTime());

  const full = ui.buildFullHtml(data, { themeName: 'blue', dark: false, showClose: true });
  assert.ok(full.includes('Insights'));
  assert.ok(full.includes('52 周活跃热力图'));
  assert.ok(full.includes('>Sun<'));
  assert.ok(!full.includes('>Mon<'));
  assert.ok(full.includes('>Tue<'));
  assert.ok(full.includes('>Thu<'));
  assert.ok(full.includes('>Sat<'));
  assert.ok(!full.includes('data-hm-detail'));
  assert.ok(full.includes('#155bd4') || full.includes('#0b2f7a'));
  assert.ok(full.includes('近 14 天用量'));
  assert.ok(!full.includes('>0</text>'));
  assert.ok(full.includes('hm-kpi-hover'));
  assert.ok(full.includes('hm-kpi-pop'));
  assert.ok(full.includes('left: -1px;'));
  assert.ok(full.includes('min-width: calc(100% + 2px);'));
  assert.ok(full.includes('box-sizing: border-box;'));
  assert.ok(full.includes('非缓存输入 (In)'));
  assert.ok(full.includes('缓存读取 (Cache)'));
  assert.ok(full.includes('输出 (Out)'));
  assert.ok(full.includes('月度趋势与累计曲线'));

  const optHtml = ui.buildFullHtml(data, { themeName: 'blue', dark: false, showClose: true, hasOpticalControl: true, optOpen: false });
  assert.ok(optHtml.includes('data-open="false"'));
  assert.ok(optHtml.includes('.hm-opt-pop[data-open="true"]'));
  for (const lbl of ['白昼', '晨光', '午夜', '暮色', '棱镜流光', '玻璃质感', '渐现动效']) {
    assert.ok(optHtml.includes(lbl), `missing updated optical label: ${lbl}`);
  }
  for (const old of ['冷晶', '暖白', '黑曜', '暖炭', '棱镜微光', '玻璃切面', '水墨动效']) {
    assert.ok(!optHtml.includes(old), `stale optical label still present: ${old}`);
  }

  const auroraFull = ui.buildFullHtml(data, { themeName: 'aurora', dark: false, showClose: true });
  assert.ok(auroraFull.includes('linearGradient'));
  assert.ok(auroraFull.includes('#7e22ce'));

  const home = ui.buildHomeHtml(data, { themeName: 'blue', dark: false, collapsed: false });
  assert.ok(home.includes('Insights'));
  assert.ok(!home.includes('完整看板 →'));
  assert.ok(home.includes('data-hm-home="toggle"'));
  assert.equal((home.match(/class="hm-cell"/g) || []).length, 84);
  assert.ok(home.includes('5.05M'));
  assert.ok(!home.includes('(In '));
  assert.ok(!home.includes('<title>'));
  assert.ok(home.includes('data-hm-hover-tip'));
  assert.ok(home.includes('data-hm-day-pop'));
  assert.ok(home.includes('.hm-home-card::after'));
  assert.ok(home.includes('data-collapsed="0"'));
  assert.ok(home.includes('hm-home-swap'));
  assert.ok(!home.includes('.hm-home-card:hover::before'));
  assert.ok(!home.includes('.hm-home-card:hover::after'));
  assert.ok(home.includes('var(--hm-near-alpha, 0)'));
  assert.ok(home.includes('filter: blur(9px)'));
  assert.ok(home.includes('border-radius: 21px'));
  assert.ok(!home.includes('z-index: 25;'));
  assert.ok(home.includes('font-weight: 500'));
  assert.ok(!home.includes('data-hm-theme='));
  assert.ok(!full.includes('<title>'));
  assert.ok(full.includes('data-hm-hover-tip'));
  assert.ok(full.includes('data-hm-day-pop'));

  const homeCollapsed = ui.buildHomeHtml(data, { themeName: 'blue', dark: false, collapsed: true });
  assert.ok(homeCollapsed.includes('data-collapsed="1"'));
  assert.ok(!homeCollapsed.includes('完整看板 →'));
  assert.ok(!homeCollapsed.includes('(In '));
  assert.ok(!homeCollapsed.includes('<title>'));
  assert.ok(homeCollapsed.includes('data-hm-hover-tip'));
  assert.ok(homeCollapsed.includes('data-hm-day-pop'));
  assert.equal((homeCollapsed.match(/class="hm-cell"/g) || []).length, 14);
});

test('estimateRequestCostUsd prioritizes Hydrogen and Helium families over generic Orchestrator label and heatmap_ui renders r/th fields', () => {
  const directCost = estimateRequestCostUsd('gemini-4-hydrogen', 'Gemini 4 Hydrogen (High)', { uncachedIn: 0, cachedIn: 0, totalOut: 1_000_000 });
  const orchWorkerCost = estimateRequestCostUsd('gemini-4-hydrogen-worker', 'Gemini 4 Hydrogen (Orchestrator)', { uncachedIn: 0, cachedIn: 0, totalOut: 1_000_000 });
  const heliumOrchCost = estimateRequestCostUsd('gemini-4-helium', 'Gemini Helium (Orchestrator)', { uncachedIn: 0, cachedIn: 0, totalOut: 1_000_000 });
  assert.ok(Math.abs(directCost - 7.5) < 1e-6);
  assert.ok(Math.abs(orchWorkerCost - 7.5) < 1e-6);
  assert.ok(Math.abs(heliumOrchCost - 7.5) < 1e-6);

  const ui = createHeatmapRenderer();
  assert.match(HEATMAP_UI_VERSION, /^[0-9a-f]{12}$/);
  assert.equal(ui.version, HEATMAP_UI_VERSION);
  assert.ok(getHeatmapRendererScript().includes(`version !== ${JSON.stringify(HEATMAP_UI_VERSION)}`));
  // Verify safe template auto-escaping and CSS color sanitization on untrusted day data.
  const xssDayHtml = ui.buildDayPopInner(
    { d: '2026-12-01<img src=x onerror=alert(1)>', t: 500, i: 300, c: 100, o: 100, n: 1, usd: 0.05, l: 1 },
    ['#eff2f6', 'red;background:url(javascript:alert(1))'],
    'en',
  );
  assert.ok(!xssDayHtml.includes('<img'));
  assert.ok(xssDayHtml.includes('&lt;img'));
  assert.ok(!xssDayHtml.includes('javascript:alert(1)'));
  assert.ok(xssDayHtml.includes('background:transparent'));
  const fullOverlayHtml = ui.buildFullHtml({ sources: { all: { totals: {}, activity: {} } } }, { showClose: true });
  assert.ok(fullOverlayHtml.includes('.hm-swatch {'));
  assert.ok(fullOverlayHtml.includes('border: 0;'));
  assert.ok(fullOverlayHtml.includes('background: var(--hm-swatch);'));
  assert.ok(fullOverlayHtml.includes('background-origin: border-box;'));
  assert.ok(fullOverlayHtml.includes('background-repeat: no-repeat;'));
  assert.ok(!fullOverlayHtml.includes('border: 2px solid transparent;'));
  assert.ok(fullOverlayHtml.includes('class="hm-swatch" data-hm-theme="blue" data-active="true" style="--hm-swatch:linear-gradient('));
  assert.ok(fullOverlayHtml.includes('hm-shell'));
  assert.ok(fullOverlayHtml.includes('hm-shell-bar'));
  assert.ok(fullOverlayHtml.includes('hm-sheet'));
  assert.ok(fullOverlayHtml.includes('.hm-sheet::after'));
  assert.ok(fullOverlayHtml.includes('box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.12);'));
  assert.ok(fullOverlayHtml.includes('height: 46px;'));
  assert.ok(fullOverlayHtml.includes('-webkit-app-region: drag;'));
  assert.ok(fullOverlayHtml.includes('border-radius: 12px;'));
  assert.ok(fullOverlayHtml.includes('margin: 0 8px 8px var(--agy-hm-gap-left, var(--card-gap-left, 0px));'));
  assert.ok(fullOverlayHtml.includes('padding: 24px 24px 28px;'));
  assert.ok(fullOverlayHtml.includes('-webkit-app-region: no-drag;'));
  assert.ok(fullOverlayHtml.includes('app-region: no-drag;'));
  const darkOverlayHtml = ui.buildFullHtml({ sources: { all: { totals: {}, activity: {} } } }, { showClose: true, dark: true });
  assert.ok(darkOverlayHtml.includes('box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.12);'));
  const standaloneHtml = ui.buildFullHtml({ sources: { all: { totals: {}, activity: {} } } }, { showClose: false });
  assert.ok(!standaloneHtml.includes('hm-shell-bar'));
  assert.ok(!standaloneHtml.includes('hm-sheet'));
  assert.ok(standaloneHtml.includes('padding: 18px 22px 28px;'));
  assert.equal(typeof ui.buildDynamicPalette, 'function');
  assert.equal(typeof ui.cleanupHeatmapRoot, 'function');
  assert.equal(typeof ui.buildDayPopInner, 'function');

  // Zero-value suppression in daily popover
  const emptyDayHtml = ui.buildDayPopInner({ d: '2026-12-01', t: 0, i: 0, c: 0, o: 0, n: 0, usd: 0, l: 0 }, ui.THEMES.blue.light, 'en');
  assert.ok(!emptyDayHtml.includes('hm-dp-grid'));
  assert.ok(!emptyDayHtml.includes('hm-dp-bar'));
  const noCacheDayHtml = ui.buildDayPopInner({ d: '2026-12-02', t: 1000, i: 700, c: 0, o: 300, n: 1, usd: 0, l: 1 }, ui.THEMES.blue.light, 'en');
  assert.ok(noCacheDayHtml.includes('hm-dp-grid'));
  assert.ok(!noCacheDayHtml.includes(ui.HM_I18N.en.dpCache));
  assert.ok(!noCacheDayHtml.includes(ui.HM_I18N.en.dpEstCost));
  const fullDayHtml = ui.buildDayPopInner({ d: '2026-12-03', t: 2000, i: 500, c: 1000, o: 500, n: 2, usd: 0.42, l: 2 }, ui.THEMES.blue.light, 'en');
  assert.ok(fullDayHtml.includes(ui.HM_I18N.en.dpCache));
  assert.ok(fullDayHtml.includes(ui.HM_I18N.en.dpEstCost));
  const src = getHeatmapRendererScript();
  assert.ok(src.includes('day.r ?? day.reqs'));
  assert.ok(src.includes('day.th ?? day.k'));
  assert.ok(src.includes('hmOrigZ'));
  assert.ok(src.includes('_hmLastPointer'));
  assert.ok(src.includes('applyNearAt'));
  assert.ok(src.includes('buildHomeBodyHtml'));
  assert.ok(src.includes('refreshPointer'));
});

test('renderHomeHeatmapCard toggles in place, survives background refresh and storage errors, cancels rAF, and cleans up detached hosts', () => {
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  const prevMm = globalThis.matchMedia;

  const makeEl = (tag = 'div', rect = { left: 100, top: 100, right: 600, bottom: 260, width: 500, height: 160 }) => {
    const attrs = new Map();
    const styles = new Map();
    const listeners = new Map();
    return {
      tagName: tag,
      hidden: tag === 'hm-day-pop' || tag === 'hm-hover-tip',
      dataset: {},
      title: '',
      textContent: '',
      offsetWidth: 200,
      offsetHeight: 30,
      isConnected: true,
      style: {
        setProperty(k, v) { styles.set(k, String(v)); },
        getPropertyValue(k) { return styles.get(k) || ''; },
        removeProperty(k) { styles.delete(k); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      addEventListener(t, fn) {
        if (!listeners.has(t)) listeners.set(t, new Set());
        listeners.get(t).add(fn);
      },
      removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
      dispatch(t, ev = {}) {
        for (const fn of [...(listeners.get(t) || [])]) fn(ev);
      },
      getBoundingClientRect() { return rect; },
      querySelectorAll() { return []; },
      querySelector() { return null; },
    };
  };

  const makeHomeRoot = () => {
    let html = '';
    const listeners = new Map();
    const card = makeEl('card', { left: 100, top: 100, right: 600, bottom: 180, width: 500, height: 80 });
    const body = makeEl('body', { left: 100, top: 130, right: 600, bottom: 180, width: 500, height: 50 });
    const stats = makeEl('stats');
    const detail = makeEl('detail');
    const toggleBtn = makeEl('toggle');
    const openBtn = makeEl('open');
    const pop = makeEl('hm-day-pop');
    const tip = makeEl('hm-hover-tip');
    let bodyInner = '';
    Object.defineProperty(body, 'innerHTML', {
      get() { return bodyInner; },
      set(v) { bodyInner = String(v); },
    });
    const host = { isConnected: true, dataset: {}, style: {} };
    const root = {
      host,
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = String(v);
        const m = /class="hm-home-card"\s+data-collapsed="([01])"/.exec(html);
        if (m) card.setAttribute('data-collapsed', m[1]);
        else card.removeAttribute('data-collapsed');
      },
      addEventListener(t, fn) {
        if (!listeners.has(t)) listeners.set(t, new Set());
        listeners.get(t).add(fn);
      },
      removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
      dispatch(t, ev = {}) {
        for (const fn of [...(listeners.get(t) || [])]) fn(ev);
      },
      querySelector(sel) {
        if (sel === '.hm-home-card') return card;
        if (sel === '.hm-home-body') return body;
        if (sel === '.hm-home-stats') return stats;
        if (sel === '[data-hm-home-detail]') return detail;
        if (sel === '[data-hm-home="toggle"]') return toggleBtn;
        if (sel === '[data-hm-home="open"]') return openBtn;
        if (sel === '[data-hm-day-pop]') return pop;
        if (sel === '[data-hm-hover-tip]') return tip;
        return null;
      },
      querySelectorAll() { return []; },
    };
    return { root, card, body, toggleBtn };
  };

  const docListeners = new Map();
  let nextRafId = 1;
  const pendingRafs = new Map();
  const store = new Map();
  let failStorageWrite = false;

  globalThis.document = {
    documentElement: {},
    addEventListener(t, fn) {
      if (!docListeners.has(t)) docListeners.set(t, new Set());
      docListeners.get(t).add(fn);
    },
    removeEventListener(t, fn) { docListeners.get(t)?.delete(fn); },
  };
  globalThis.localStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) {
      if (failStorageWrite) throw new Error('quota');
      store.set(k, String(v));
    },
  };
  globalThis.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    pendingRafs.set(id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => { pendingRafs.delete(id); };
  globalThis.matchMedia = () => ({ matches: true }); // exercise reduced-motion settle rAF cancellation

  try {
    const ui = createHeatmapRenderer();
    const makeSnap = (genAt, hitRate) => ({
      generatedAt: genAt,
      sources: {
        all: {
          totals: { totalTokens: 1200, cacheHitRate: hitRate },
          activity: { currentStreak: 2, activeDays: 2, peakDay: { d: '2026-11-26', t: 1200 } },
          weeks52: { days: [{ d: '2026-11-26', t: 1200, i: 100, c: 900, o: 200, n: 1, l: 3 }] },
        },
      },
    });

    const { root, card, body, toggleBtn } = makeHomeRoot();
    // 1. Render expanded with non-numeric string cacheHitRate ("88.5") -> must coerce cleanly without throwing.
    ui.renderHomeHeatmapCard(root, makeSnap(1, '88.5'));
    assert.ok(root.innerHTML.includes('88.5%'));
    assert.equal(card.getAttribute('data-collapsed'), '0');

    // 2. Rapid double-click toggle preserves DOM nodes & flips state twice cleanly; cancel settle rAF on cleanup.
    toggleBtn.dispatch('click', { clientX: 550, clientY: 115 });
    assert.equal(card.getAttribute('data-collapsed'), '1');
    toggleBtn.dispatch('click', { clientX: 550, clientY: 115 });
    assert.equal(card.getAttribute('data-collapsed'), '0');

    // 3. Background polling snapshot refresh (generatedAt=2) updates body in-place without replacing card/toggleBtn.
    ui.renderHomeHeatmapCard(root, makeSnap(2, '91.2'));
    assert.strictEqual(root.querySelector('.hm-home-card'), card);
    assert.strictEqual(root.querySelector('[data-hm-home="toggle"]'), toggleBtn);
    assert.ok(body.innerHTML.includes('91.2%'));

    // 4. Failing localStorage.setItem keeps in-memory fallback so next poll does not revert toggle.
    failStorageWrite = true;
    toggleBtn.dispatch('click', { clientX: 550, clientY: 115 });
    assert.equal(card.getAttribute('data-collapsed'), '1');
    ui.renderHomeHeatmapCard(root, makeSnap(3, '91.2'));
    assert.equal(card.getAttribute('data-collapsed'), '1');
    assert.ok(pendingRafs.size > 0);

    // 5. cleanupHeatmapRoot cancels pending settle rAF & removes all document listeners.
    ui.cleanupHeatmapRoot(root);
    assert.equal(pendingRafs.size, 0);
    assert.equal(docListeners.get('click')?.size || 0, 0);
    assert.equal(docListeners.get('pointermove')?.size || 0, 0);

    // 6. Detached host self-cleans leaked document.click listener when clicked.
    const detached = makeHomeRoot();
    ui.renderHomeHeatmapCard(detached.root, makeSnap(4, 50));
    assert.equal(docListeners.get('click')?.size || 0, 1);
    detached.root.host.isConnected = false;
    for (const fn of [...(docListeners.get('click') || [])]) fn({ type: 'click' });
    assert.equal(docListeners.get('click')?.size || 0, 0);
    assert.equal(docListeners.get('pointermove')?.size || 0, 0);
  } finally {
    globalThis.document = prevDoc;
    globalThis.localStorage = prevLs;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
    globalThis.matchMedia = prevMm;
  }
});

test('computeDynamicHeatmapScale separates wide ranges, prevents 1% exaggeration, and handles edge cases', () => {
  // 1. Wide range mimicking 0.84M .. 169.03M (201x span)
  const wideTotals = [
    169_030_000, 97_060_000, 90_300_000, 89_310_000, 58_210_000, 56_530_000,
    40_600_000, 31_190_000, 29_540_000, 27_780_000, 18_070_000, 11_730_000,
    8_690_000, 8_290_000, 7_220_000, 5_000_000, 3_170_000, 840_000,
  ];
  const wide = computeDynamicHeatmapScale(wideTotals);
  assert.equal(wide.levels, 8);
  assert.equal(wide.thresholds.length, 8);
  assert.equal(wide.assign(169_030_000), 8);
  assert.ok(wide.assign(97_060_000) <= 6, `expected 97.06M <= 6, got ${wide.assign(97_060_000)}`);
  assert.equal(wide.assign(840_000), 1);
  assert.equal(wide.assign(0), 0);

  // Monotonicity & threshold consistency across sorted wide values
  const ascWide = [...wideTotals].sort((a, b) => a - b);
  for (let i = 0; i < ascWide.length; i++) {
    const lvl = wide.assign(ascWide[i]);
    assert.ok(lvl >= 1 && lvl <= wide.levels);
    if (i > 0) assert.ok(lvl >= wide.assign(ascWide[i - 1]));
    if (lvl < wide.levels) assert.ok(ascWide[i] <= wide.thresholds[lvl - 1]);
    if (lvl > 1) assert.ok(ascWide[i] > wide.thresholds[lvl - 2] || ascWide[i] >= wide.max);
  }

  // 2. Near-equal values [99M, 100M] must not exaggerate a 1% diff into min vs max tiers
  const nearEqual = computeDynamicHeatmapScale([99_000_000, 100_000_000]);
  assert.equal(nearEqual.levels, 4);
  assert.equal(nearEqual.assign(99_000_000), 4);
  assert.equal(nearEqual.assign(100_000_000), 4);

  // 3. Narrow [80M..100M], single day, empty, and tiny integers [1, 2]
  const narrow = computeDynamicHeatmapScale([80_000_000, 85_000_000, 90_000_000, 95_000_000, 100_000_000]);
  assert.equal(narrow.levels, 4);
  assert.ok(narrow.assign(100_000_000) >= narrow.assign(80_000_000));

  const single = computeDynamicHeatmapScale([5_050_000]);
  assert.equal(single.levels, 4);
  assert.equal(single.assign(5_050_000), 4);
  assert.equal(single.assign(0), 0);

  const empty = computeDynamicHeatmapScale([]);
  assert.equal(empty.levels, 5);
  assert.equal(empty.assign(1000), 0);

  const tiny = computeDynamicHeatmapScale([1, 2]);
  assert.equal(tiny.levels, 4);
  assert.equal(tiny.assign(2), 4);
  assert.equal(tiny.assign(1), 1);

  const tinyFrac = computeDynamicHeatmapScale([0.01, 0.02]);
  assert.equal(tinyFrac.levels, 4);
  assert.equal(tinyFrac.assign(0.02), 4);
  assert.equal(tinyFrac.assign(0.01), 1);
  assert.equal(tinyFrac.assign(Infinity), 0);
  assert.equal(tinyFrac.assign(NaN), 0);

  // Extreme isolated 1B peak must not flatten ordinary days [100k, 500k, 1M, 4M] to all level 1
  const extremePeak = computeDynamicHeatmapScale([100_000, 500_000, 1_000_000, 4_000_000, 1_000_000_000]);
  assert.equal(extremePeak.levels, 8);
  assert.equal(extremePeak.assign(1_000_000_000), 8);
  assert.ok(extremePeak.assign(4_000_000) >= 5 && extremePeak.assign(4_000_000) <= 7);
  assert.ok(extremePeak.assign(1_000_000) > extremePeak.assign(100_000));

  // Verify buildHeatmapData embeds scale matching cell levels
  const nowMs = new Date(2026, 10, 28, 12, 0, 0).getTime();
  const days = {};
  wideTotals.forEach((tok, idx) => {
    const d = new Date(2026, 10, 28 - idx);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days[key] = { in: tok * 0.1, cache: tok * 0.85, out: tok * 0.05, think: 0, total: tok, costUsd: 1, reqs: 5 };
  });
  const hm = buildHeatmapData([{ id: 'wide', source: 'app', isSubagent: false, days }], nowMs);
  const w52 = hm.sources.all.weeks52;
  assert.equal(w52.scale.levels, 8);
  const peakCell = w52.days.find(d => d.t === 169_030_000);
  const midHighCell = w52.days.find(d => d.t === 97_060_000);
  assert.equal(peakCell.l, 8);
  assert.ok(midHighCell.l <= 6);
});

test('buildDynamicPalette and heatmap UI render dynamic legend swatches and update in-place across scale level changes', () => {
  const ui = createHeatmapRenderer();
  for (const theme of Object.values(ui.THEMES)) {
    assert.deepEqual(ui.buildDynamicPalette(theme.light, 5), theme.light);
    assert.deepEqual(ui.buildDynamicPalette(theme.dark, 5), theme.dark);
    for (const n of [4, 6, 7, 8]) {
      for (const base of [theme.light, theme.dark]) {
        const pal = ui.buildDynamicPalette(base, n);
        assert.equal(pal.length, n + 1);
        assert.equal(pal[0], base[0]);
        assert.equal(pal[1], base[1]);
        assert.equal(pal[n], base[5]);
        for (const hex of pal) {
          assert.match(hex, /^#[0-9a-f]{6}$/i);
        }
      }
    }
  }

  const nowMs = new Date(2026, 10, 28, 12, 0, 0).getTime();
  const wideTotals = [
    169_030_000, 97_060_000, 90_300_000, 89_310_000, 58_210_000, 56_530_000,
    40_600_000, 31_190_000, 29_540_000, 27_780_000, 18_070_000, 11_730_000,
    8_690_000, 8_290_000, 7_220_000, 5_000_000, 3_170_000, 840_000,
  ];
  const days = {};
  wideTotals.forEach((tok, idx) => {
    const d = new Date(2026, 10, 28 - idx);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days[key] = { in: tok * 0.1, cache: tok * 0.85, out: tok * 0.05, think: 0, total: tok, costUsd: 1, reqs: 5 };
  });
  const wideData = buildHeatmapData([{ id: 'w', source: 'app', isSubagent: false, days }], nowMs);

  const full = ui.buildFullHtml(wideData, { themeName: 'blue', dark: false });
  assert.equal((full.match(/class="hm-legend-box"/g) || []).length, 9);
  assert.ok(full.includes('≤ '));
  assert.ok(full.includes(' – '));

  const home = ui.buildHomeHtml(wideData, { themeName: 'blue', dark: false, collapsed: false });
  assert.equal((home.match(/class="hm-legend-box"/g) || []).length, 9);

  // Verify renderHomeHeatmapCard updates in-place when scale.levels changes from 5 -> 8
  const prevDoc = globalThis.document;
  const prevLs = globalThis.localStorage;
  const makeNode = (tag) => {
    const attrs = new Map();
    const styles = new Map();
    const listeners = new Map();
    return {
      tagName: tag,
      hidden: false,
      dataset: {},
      textContent: '',
      innerHTML: '',
      isConnected: true,
      style: {
        setProperty(k, v) { styles.set(k, String(v)); },
        getPropertyValue(k) { return styles.get(k) || ''; },
        removeProperty(k) { styles.delete(k); },
      },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
      hasAttribute(k) { return attrs.has(k); },
      removeAttribute(k) { attrs.delete(k); },
      addEventListener(t, fn) {
        if (!listeners.has(t)) listeners.set(t, new Set());
        listeners.get(t).add(fn);
      },
      removeEventListener(t, fn) { listeners.get(t)?.delete(fn); },
      getBoundingClientRect() { return { left: 0, top: 0, right: 400, bottom: 120, width: 400, height: 120 }; },
      querySelectorAll() { return []; },
    };
  };
  const docListeners = new Map();
  globalThis.document = {
    documentElement: {},
    addEventListener(t, fn) {
      if (!docListeners.has(t)) docListeners.set(t, new Set());
      docListeners.get(t).add(fn);
    },
    removeEventListener(t, fn) { docListeners.get(t)?.delete(fn); },
  };
  globalThis.localStorage = { getItem: () => null, setItem() {} };

  try {
    let html = '';
    const card = makeNode('card');
    const body = makeNode('body');
    const stats = makeNode('stats');
    const detail = makeNode('detail');
    const toggle = makeNode('toggle');
    const open = makeNode('open');
    const pop = makeNode('pop');
    const tip = makeNode('tip');
    const root = {
      host: { isConnected: true, dataset: {}, style: {} },
      get innerHTML() { return html; },
      set innerHTML(v) { html = String(v); },
      addEventListener() {},
      removeEventListener() {},
      querySelector(sel) {
        if (sel === '.hm-home-card') return card;
        if (sel === '.hm-home-body') return body;
        if (sel === '.hm-home-stats') return stats;
        if (sel === '[data-hm-home-detail]') return detail;
        if (sel === '[data-hm-home="toggle"]') return toggle;
        if (sel === '[data-hm-home="open"]') return open;
        if (sel === '[data-hm-day-pop]') return pop;
        if (sel === '[data-hm-hover-tip]') return tip;
        return null;
      },
      querySelectorAll() { return []; },
    };

    const snap5 = {
      generatedAt: 1,
      sources: {
        all: {
          totals: { totalTokens: 5_000_000, cacheHitRate: 80 },
          activity: { currentStreak: 1, activeDays: 2, peakDay: { d: '2026-11-28', t: 4_000_000 } },
          weeks52: {
            scale: { levels: 5, min: 1_000_000, max: 4_000_000, gamma: 0.75, thresholds: [1_500_000, 2_000_000, 2_600_000, 3_300_000, 4_000_000] },
            days: [{ d: '2026-11-28', t: 4_000_000, i: 1, c: 2, o: 1, n: 1, l: 5 }],
          },
        },
      },
    };
    ui.renderHomeHeatmapCard(root, snap5);
    assert.equal((html.match(/class="hm-legend-box"/g) || []).length, 6);

    ui.renderHomeHeatmapCard(root, wideData);
    assert.strictEqual(root.querySelector('.hm-home-card'), card);
    assert.equal((body.innerHTML.match(/class="hm-legend-box"/g) || []).length, 9);

    // Same generatedAt AND same scale.levels, but changed thresholds & cell.l -> must still refresh in-place!
    const wideClone = structuredClone(wideData);
    wideClone.sources.all.weeks52.scale.thresholds = [
      1_000_000, 5_000_000, 15_000_000, 35_000_000, 65_000_000, 100_000_000, 135_000_000, 169_030_000,
    ];
    ui.renderHomeHeatmapCard(root, wideClone);
    assert.strictEqual(root.querySelector('.hm-home-card'), card);
    assert.ok(body.innerHTML.includes('135.00M – 169.03M'));

    ui.cleanupHeatmapRoot(root);
  } finally {
    globalThis.document = prevDoc;
    globalThis.localStorage = prevLs;
  }
});

test('Insights update UI renders channel controls, one-click update button, and Home update pill', () => {
  const ui = createHeatmapRenderer();
  const data = buildHeatmapData([], new Date(2026, 10, 28, 12, 0, 0).getTime());
  const updateStatus = {
    currentVersion: '2.0.3',
    currentChannel: 'stable',
    channel: 'stable',
    autoCheckUpdates: true,
    checking: false,
    applying: false,
    state: 'available',
    updateAvailable: true,
    actionKind: 'upgrade',
    latest: {
      tag: 'v2.0.4',
      channel: 'stable',
      summary: 'New release summary',
      htmlUrl: 'https://github.com/Chiron-404/agy-prism-ui/releases/tag/v2.0.4',
    },
    lastCheckedAt: Date.now(),
    nextCheckLabel: '19:00',
    error: '',
  };

  const full = ui.buildFullHtml(data, {
    hasUpdateControl: true,
    updateStatus,
    prefs: { updateChannel: 'stable', autoCheckUpdates: true },
  });
  assert.ok(full.includes('data-hm-action="update-toggle"'));
  assert.ok(full.includes('hm-upd-dot'));
  assert.ok(full.includes('data-upd-channel="stable"'));
  assert.ok(full.includes('data-upd-channel="preview"'));
  assert.ok(full.includes('data-upd-channel="dev"'));
  assert.ok(full.includes('data-upd-chk="autoCheckUpdates"'));
  assert.ok(full.includes('data-hm-action="update-apply"'));
  assert.ok(full.includes('一键更新'));
  assert.ok(full.includes('data-hm-action="update-check"'));

  const home = ui.buildHomeHtml(data, { updateStatus });
  assert.ok(home.includes('data-hm-home="update"'));
  assert.ok(home.includes('新版本 v2.0.4'));

  // Missing updateStatus must use current plugin.json version (never stale 2.1.4-dev) or empty string when omitted.
  const manifestVersion = JSON.parse(readFileSync(new URL('../agy-prism-ui/plugin.json', import.meta.url), 'utf8')).version;
  const noStatusDefault = ui.buildFullHtml(data, { hasUpdateControl: true });
  assert.ok(!noStatusDefault.includes('2.1.4-dev'));
  assert.ok(noStatusDefault.includes(`当前 v${manifestVersion}`));
  const noStatusEmpty = createHeatmapRenderer('').buildFullHtml(data, { hasUpdateControl: true });
  assert.ok(!noStatusEmpty.includes('2.1.4-dev'));
  assert.ok(noStatusEmpty.includes('<span class="hm-upd-ver"></span>'));
});

test('dynamic cache decay models learn per-sub-model curves, preserve monotonicity, and fall back safely', () => {
  const hydro = normalizeCacheModelKey('gemini-4-hydrogen-high', 'Gemini 4 Hydrogen (High)');
  const neon = normalizeCacheModelKey('gemini-4-neon-high', 'Gemini 4 Neon (High)');
  const claude = normalizeCacheModelKey('claude-opus-5-5', 'Claude Opus 5.5');
  assert.equal(hydro.family, 'gemini');
  assert.equal(neon.family, 'gemini');
  assert.equal(claude.family, 'claude');
  assert.notEqual(hydro.key, neon.key);

  const nowMs = new Date(2026, 11, 8, 12, 0, 0).getTime();
  const recentDay = '2026-12-07';
  const oldDay = '2026-10-01';

  const makeRow = (n, w) => [n, w];
  const emptyDay = () => Array.from({ length: 9 }, () => [0, 0]);
  const hydroBuckets = emptyDay();
  hydroBuckets[0] = makeRow(40, 39);
  hydroBuckets[1] = makeRow(12, 9);
  hydroBuckets[2] = makeRow(10, 6);
  hydroBuckets[3] = makeRow(10, 4);
  hydroBuckets[4] = makeRow(12, 2);
  hydroBuckets[5] = makeRow(8, 1);

  // Give Neon noisy non-monotonic data in 3-5m vs 5-10m to confirm PAVA smoothing.
  const neonOldBuckets = emptyDay();
  neonOldBuckets[0] = makeRow(30, 30);
  neonOldBuckets[3] = makeRow(10, 8);
  neonOldBuckets[4] = makeRow(12, 11);
  neonOldBuckets[5] = makeRow(8, 6);
  neonOldBuckets[7] = makeRow(6, 4);

  const models = buildCacheDecayModels([
    {
      cacheStats: {
        [hydro.key]: { family: 'gemini', label: hydro.label, days: { [recentDay]: hydroBuckets } },
        [neon.key]: { family: 'gemini', label: neon.label, days: { [oldDay]: neonOldBuckets } },
      },
    },
  ], nowMs);

  const hydroEst = resolveCacheEstimate(models, 'gemini-4-hydrogen-high', 'Gemini 4 Hydrogen (High)');
  const neonEst = resolveCacheEstimate(models, 'gemini-4-neon-high', 'Gemini 4 Neon (High)');
  const claudePrior = resolveCacheEstimate(models, 'claude-opus-5-5', 'Claude Opus 5.5');

  assert.equal(hydroEst.source, 'learned');
  assert.equal(neonEst.source, 'learned'); // Fell back to all-time because 30d had <10 cross-min samples
  assert.equal(claudePrior.source, 'prior');
  assert.ok(claudePrior.coldSec <= 360);
  assert.ok(neonEst.warnSec > hydroEst.warnSec);
  for (let i = 1; i < hydroEst.probs.length; i++) {
    assert.ok(hydroEst.probs[i - 1] >= hydroEst.probs[i], `hydro non-increasing at ${i}`);
    assert.ok(neonEst.probs[i - 1] >= neonEst.probs[i], `neon non-increasing at ${i}`);
  }

  // Test real SQLite extraction + aggregator getCacheEstimate
  const dir = mkdtempSync(join(tmpdir(), 'agy-cache-decay-'));
  try {
    const dbPath = join(dir, 'conv-cache.db');
    const db = new DatabaseSync(dbPath);
    db.exec('CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
    const baseSec = Math.floor(nowMs / 1000) - 3600;
    const stepStmt = db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)');
    const genStmt = db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)');
    const times = [baseSec, baseSec + 90, baseSec + 270];
    times.forEach((sec, idx) => {
      stepStmt.run(idx, fieldBytes(1, fieldVarint(1, sec)));
      const usage = Buffer.concat([
        fieldVarint(2, idx === 0 ? 10000 : 1000),
        fieldVarint(5, idx === 0 ? 0 : 9500),
        fieldVarint(3, 500),
      ]);
      const m1 = Buffer.concat([
        fieldVarint(3, 100),
        fieldBytes(4, usage),
        fieldBytes(19, Buffer.from('gemini-4-neon-high')),
        fieldBytes(21, Buffer.from('Gemini 4 Neon (High)')),
      ]);
      genStmt.run(idx, Buffer.concat([fieldBytes(1, m1), fieldVarint(2, idx)]));
    });
    db.close();

    const rec = readConversationHeatmapRecord(dbPath, 'app');
    assert.ok(rec?.cacheStats?.[neon.key]);
    const agg = createHeatmapAggregator({
      sources: [{ key: 'app', dir }],
      summariesPath: '',
    });
    const immediatePrior = agg.getCacheEstimate('gemini-4-neon-high', 'Gemini 4 Neon (High)', { triggerWarmup: false });
    assert.equal(immediatePrior.source, 'prior');
    agg.getSnapshot({ force: true, nowMs });
    const afterSnap = agg.getCacheEstimate('gemini-4-neon-high', 'Gemini 4 Neon (High)', { triggerWarmup: false });
    assert.equal(afterSnap.totalSamples, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('readConversationHeatmapRecord distinguishes compacted self-referential parent_references from real subagents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-hm-subagent-'));
  const appDir = join(dir, 'app');
  mkdirSync(appDir, { recursive: true });
  const mainId = 'aaaaaaaa-1111-2222-3333-444444444444';
  const badRowMainId = 'cccccccc-1111-2222-3333-444444444444';
  const subId = 'bbbbbbbb-1111-2222-3333-444444444444';
  const summariesPath = join(dir, 'conversation_summaries.db');
  const sec = Math.floor(new Date(2026, 11, 12, 10, 0, 0).getTime() / 1000);
  const prRow = (stepId, cascadeId) => Buffer.concat([
    fieldBytes(1, Buffer.from(stepId)),
    fieldVarint(3, 4),
    fieldVarint(5, 2),
    fieldBytes(6, Buffer.from(cascadeId)),
  ]);
  const fieldFixed32 = (fn, raw4) => Buffer.concat([Buffer.from([(fn << 3) | 5]), Buffer.from(raw4, 'utf8').subarray(0, 4)]);

  const writeDb = (id, parentRows) => {
    const p = join(appDir, `${id}.db`);
    const db = new DatabaseSync(p);
    try {
      db.exec(`
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
        CREATE TABLE parent_references (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(sec));
      db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
        stepIndices: [0],
        modelId: 'gemini-4-neon',
        modelName: 'Gemini 4 Neon (High)',
        uncachedIn: 5000,
        cachedIn: 5000,
        think: 500,
        reply: 200,
      }));
      const stmt = db.prepare('INSERT INTO parent_references (idx, data) VALUES (?, ?)');
      parentRows.forEach((val, idx) => stmt.run(idx, val));
    } finally {
      db.close();
    }
    return p;
  };

  try {
    // Main compacted conv has self-ref + fixed32 wire-type 5 fake field 6; must NOT count as subagent.
    const mainDbPath = writeDb(mainId, [
      prRow('step-0', mainId),
      Buffer.concat([fieldBytes(1, Buffer.from('step-fixed32')), fieldFixed32(6, 'abcd')]),
    ]);
    // Integer row followed by valid true-parent row must not swallow the valid row.
    const badRowChildDb = writeDb(badRowMainId, [42, prRow('step-1', mainId)]);
    // Real subagent that was itself compacted (self-ref in parent_references, distinct parent in summaries DB).
    const subDbPath = writeDb(subId, [prRow('step-0', subId)]);

    const sumDb = new DatabaseSync(summariesPath);
    try {
      sumDb.exec(`
        CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, parent_conversation_id TEXT NOT NULL DEFAULT '', nesting_depth INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE conversation_parents (conversation_id TEXT PRIMARY KEY, parent_id TEXT NOT NULL) WITHOUT ROWID;
      `);
      sumDb.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)').run(mainId, mainId, 0);
      sumDb.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)').run(subId, mainId, 1);
      sumDb.prepare('INSERT INTO conversation_parents VALUES (?, ?)').run(mainId, mainId);
      sumDb.prepare('INSERT INTO conversation_parents VALUES (?, ?)').run(subId, mainId);
    } finally {
      sumDb.close();
    }

    assert.equal(readConversationHeatmapRecord(mainDbPath, 'app').isSubagent, false);
    assert.equal(readConversationHeatmapRecord(badRowChildDb, 'app').isSubagent, true);

    const agg = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath,
      ttlMs: 60_000,
    });
    const snap = agg.getSnapshot({ force: true, nowMs: new Date(2026, 11, 12, 12, 0, 0).getTime() });
    assert.equal(snap.sources.all.totals.mainCount, 1);
    assert.equal(snap.sources.all.totals.subagentCount, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createHeatmapAggregator persists disk record cache across restarts and runs non-blocking chunked getSnapshotAsync', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-hm-cache-'));
  const appDir = join(dir, 'app');
  mkdirSync(appDir, { recursive: true });
  const cachePath = join(dir, 'heatmap-cache-v1.json');
  const summariesPath = join(dir, 'conversation_summaries.db');
  const sec = Math.floor(new Date(2026, 11, 18, 12, 0, 0).getTime() / 1000);

  const writeConv = (name, tokens) => {
    const p = join(appDir, `${name}.db`);
    const db = new DatabaseSync(p);
    try {
      db.exec('CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
      db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(sec));
      db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
        stepIndices: [0],
        modelId: 'gemini-4-neon',
        modelName: 'Gemini 4 Neon (High)',
        uncachedIn: tokens,
        cachedIn: 0,
        think: 100,
        reply: 200,
      }));
    } finally {
      db.close();
    }
    return p;
  };

  try {
    writeConv('11111111-1111-1111-1111-111111111111', 5000);
    writeConv('22222222-2222-2222-2222-222222222222', 8000);

    const nowMs = new Date(2026, 11, 18, 15, 0, 0).getTime();
    const agg1 = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath,
      cachePath,
      ttlMs: 60_000,
    });

    // Deduplicated async scan builds snapshot and persists disk cache
    const [snapA, snapB] = await Promise.all([
      agg1.getSnapshotAsync({ force: true, nowMs, sliceBudgetMs: 2 }),
      agg1.getSnapshotAsync({ force: false, nowMs, sliceBudgetMs: 2 }),
    ]);
    assert.strictEqual(snapA, snapB);
    assert.equal(snapA.sources.all.totals.totalTokens, 13_600);
    assert.equal(snapA.sources.all.totals.mainCount, 2);
    assert.equal(snapA.sources.all.totals.subagentCount, 0);

    const persisted = JSON.parse(readFileSync(cachePath, 'utf8'));
    assert.equal(persisted.version, 4);
    assert.equal(Object.keys(persisted.entries).length, 2);

    // New aggregator instance reloads from disk cache and self-heals subagent status from summaries DB
    const sumDb = new DatabaseSync(summariesPath);
    try {
      sumDb.exec('CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, parent_conversation_id TEXT NOT NULL DEFAULT \'\', nesting_depth INTEGER NOT NULL DEFAULT 0);');
      sumDb.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)').run('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 1);
    } finally {
      sumDb.close();
    }

    const agg2 = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath,
      cachePath,
      ttlMs: 60_000,
    });
    const snap2 = await agg2.getSnapshotAsync({ nowMs });
    assert.equal(snap2.sources.all.totals.totalTokens, 13_600);
    assert.equal(snap2.sources.all.totals.mainCount, 1);
    assert.equal(snap2.sources.all.totals.subagentCount, 1);

    // Adding a new DB updates cache incrementally
    writeConv('33333333-3333-3333-3333-333333333333', 2000);
    const snap3 = await agg2.getSnapshotAsync({ force: true, nowMs: nowMs + 1000 });
    assert.equal(snap3.sources.all.totals.totalTokens, 15_900);
    assert.equal(snap3.sources.all.totals.conversationCount, 3);

    // clearCache removes disk cache file; malformed matching-path cached entry is rejected & reparsed individually
    agg2.clearCache();
    assert.equal(existsSync(cachePath), false);
    const db1Path = join(appDir, '11111111-1111-1111-1111-111111111111.db');
    const st1 = statSync(db1Path);
    writeFileSync(cachePath, JSON.stringify({
      version: 4,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      entries: {
        [db1Path]: {
          stamp: `${st1.mtimeMs}:${st1.size}:`,
          summaryBased: false,
          record: { id: '11111111-1111-1111-1111-111111111111', source: 'app', isSubagent: false, days: { '2026-12-18': null } },
        },
      },
    }), 'utf8');
    const agg3 = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath,
      cachePath,
      ttlMs: 60_000,
      persistMinIntervalMs: 40,
    });
    const snap4 = await agg3.getSnapshotAsync({ nowMs: nowMs + 2000 });
    assert.equal(snap4.sources.all.totals.conversationCount, 3);
    assert.equal(snap4.sources.all.totals.totalTokens, 15_900);

    // Trailing throttled persistence flushes dirty writes arriving inside persistMinIntervalMs
    writeConv('44444444-4444-4444-4444-444444444444', 1000);
    const snap5 = await agg3.getSnapshotAsync({ force: true, nowMs: nowMs + 2005 });
    assert.equal(snap5.sources.all.totals.conversationCount, 4);
    await new Promise(r => setTimeout(r, 90));
    const trailingDisk = JSON.parse(readFileSync(cachePath, 'utf8'));
    assert.equal(Object.keys(trailingDisk.entries).length, 4);

    // Legacy v1 disk cache version is invalidated so historical costUsd recomputes under v2 pricing
    trailingDisk.version = 1;
    for (const entry of Object.values(trailingDisk.entries)) {
      if (entry?.record?.days) {
        for (const day of Object.values(entry.record.days)) day.costUsd = 9999;
      }
    }
    writeFileSync(cachePath, JSON.stringify(trailingDisk), 'utf8');
    const aggVer = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath,
      cachePath,
      ttlMs: 60_000,
    });
    const snapVer = await aggVer.getSnapshotAsync({ nowMs: nowMs + 2500 });
    assert.equal(snapVer.sources.all.totals.conversationCount, 4);
    assert.equal(snapVer.sources.all.totals.totalCostUsd, 0.07, 'stale v1 disk cache cost must be recomputed under v2 rates');
    const upgradedDisk = JSON.parse(readFileSync(cachePath, 'utf8'));
    assert.equal(upgradedDisk.version, 4);

    // clearCache followed immediately by sync getSnapshot must NOT lose the newly persisted v4 cache on next tick
    aggVer.clearCache();
    aggVer.getSnapshot({ nowMs: nowMs + 2600 });
    await new Promise(r => setImmediate(r));
    assert.equal(existsSync(cachePath), true, 'delayed clearCache unlink must not delete a newly persisted sync cache');
    assert.equal(JSON.parse(readFileSync(cachePath, 'utf8')).version, 4);

    // Timezone mismatch invalidates stale disk cache entries
    upgradedDisk.tz = 'Etc/GMT+12';
    writeFileSync(cachePath, JSON.stringify(upgradedDisk), 'utf8');
    const aggTz = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath,
      cachePath,
      ttlMs: 60_000,
    });
    const snapTz = await aggTz.getSnapshotAsync({ nowMs: nowMs + 3000 });
    assert.equal(snapTz.sources.all.totals.conversationCount, 4);

    // Truncated nested step timestamp (0A 01 08 10 01) must NOT over-read into 1970-01-01
    const badTsDbPath = join(appDir, '55555555-5555-5555-5555-555555555555.db');
    const badDb = new DatabaseSync(badTsDbPath);
    try {
      badDb.exec('CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
      badDb.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, Buffer.from([0x0a, 0x01, 0x08, 0x10, 0x01]));
      badDb.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
        stepIndices: [0],
        modelId: 'gemini-4-neon',
        modelName: 'Gemini 4 Neon (High)',
        uncachedIn: 500,
        cachedIn: 0,
        think: 0,
        reply: 100,
      }));
    } finally {
      badDb.close();
    }
    const badTsRec = readConversationHeatmapRecord(badTsDbPath, 'app');
    assert.ok(!('1970-01-01' in badTsRec.days), 'truncated nested varint must not decode timestamp from outer bytes');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('trajectory_meta.source classifies VS Code / Visual Studio / Cider conversations in antigravity dir as IDE and invalidates v3 cache', async () => {
  assert.equal(resolveConversationSource(22, 'app'), 'ide');
  assert.equal(resolveConversationSource(23, 'app'), 'ide');
  assert.equal(resolveConversationSource(20, 'app'), 'ide');
  assert.equal(resolveConversationSource('22', 'app'), 'ide');
  assert.equal(resolveConversationSource('CORTEX_TRAJECTORY_SOURCE_VSCODE', 'app'), 'ide');
  assert.equal(resolveConversationSource('CORTEX_TRAJECTORY_SOURCE_VISUAL_STUDIO', 'app'), 'ide');
  assert.equal(resolveConversationSource('CORTEX_TRAJECTORY_SOURCE_CIDER', 'app'), 'ide');
  assert.equal(resolveConversationSource(17, 'app'), 'cli');
  assert.equal(resolveConversationSource('CORTEX_TRAJECTORY_SOURCE_CLI', 'app'), 'cli');
  assert.equal(resolveConversationSource(1, 'app'), 'app');
  assert.equal(resolveConversationSource(1, 'ide'), 'ide');
  assert.equal(resolveConversationSource(0, 'cli'), 'cli');
  assert.equal(resolveConversationSource(null, 'app'), 'app');

  const dir = mkdtempSync(join(tmpdir(), 'agy-hm-ide-'));
  const appDir = join(dir, 'antigravity', 'conversations');
  const cachePath = join(dir, 'heatmap-cache-v1.json');
  mkdirSync(appDir, { recursive: true });

  const nowMs = new Date(2026, 11, 29, 22, 0, 0).getTime();
  const sec = Math.floor(nowMs / 1000);
  const writeMetaConv = (id, metaSource, tokens) => {
    const dbPath = join(appDir, `${id}.db`);
    const db = new DatabaseSync(dbPath);
    try {
      db.exec(`
        CREATE TABLE trajectory_meta (trajectory_id TEXT, cascade_id TEXT, trajectory_type INTEGER, source INTEGER);
        CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);
        CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      `);
      db.prepare('INSERT INTO trajectory_meta VALUES (?, ?, ?, ?)').run(`t-${id}`, id, 4, metaSource);
      db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(sec));
      db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({
        stepIndices: [0],
        modelId: 'gemini-4-neon',
        modelName: 'Gemini Neon (High)',
        uncachedIn: tokens,
        cachedIn: 0,
        think: 0,
        reply: 200,
      }));
    } finally {
      db.close();
    }
    return dbPath;
  };

  try {
    const vscodeDb = writeMetaConv('e3033218-6d84-449f-992c-eaf67181a996', 22, 4000);
    writeMetaConv('53cf04b8-e310-494d-a357-081ab675f49c', 1, 2000);
    writeMetaConv('57a87851-ed57-4b76-b833-7bf19bf1a93b', 17, 1000);

    // Seed a legacy v3 disk cache where the VS Code conversation was misclassified as 'app'
    const st = statSync(vscodeDb);
    writeFileSync(cachePath, JSON.stringify({
      version: 3,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      entries: {
        [vscodeDb]: {
          stamp: `${st.mtimeMs}:${st.size}:`,
          summaryBased: false,
          origin: 'local',
          record: {
            id: 'e3033218-6d84-449f-992c-eaf67181a996',
            source: 'app',
            isSubagent: false,
            days: { '2026-12-29': { in: 4000, cache: 0, out: 200, think: 0, total: 4200, costUsd: 0.01, reqs: 1 } },
          },
        },
      },
    }), 'utf8');

    const agg = createHeatmapAggregator({
      sources: [{ key: 'app', dir: appDir }],
      summariesPath: '',
      cachePath,
      ttlMs: 0,
      persistMinIntervalMs: 0,
    });
    const snap = await agg.getSnapshotAsync({ force: true, nowMs });
    assert.equal(snap.counts.all, 3);
    assert.equal(snap.counts.ide, 1, 'VS Code conversation (source=22) in antigravity dir must classify as ide');
    assert.equal(snap.counts.app, 1, 'Cascade desktop conversation (source=1) stays app');
    assert.equal(snap.counts.cli, 1, 'CLI conversation (source=17) classifies as cli');
    assert.equal(snap.sources.ide.totals.totalTokens, 4200);
    assert.equal(snap.sources.app.totals.totalTokens, 2200);
    assert.equal(snap.sources.cli.totals.totalTokens, 1200);

    const disk = JSON.parse(readFileSync(cachePath, 'utf8'));
    assert.equal(disk.version, 4);
    assert.equal(disk.entries[vscodeDb].sourceKey, 'app');
    assert.equal(disk.entries[vscodeDb].record.source, 'ide');

    // SQLite error while querying trajectory_meta must propagate (returning undefined) instead of caching fallback 'app'
    const brokenMetaDb = join(appDir, '66666666-6666-6666-6666-666666666666.db');
    {
      const db = new DatabaseSync(brokenMetaDb);
      try {
        db.exec(`
          CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB);
          CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
          CREATE VIEW trajectory_meta AS SELECT 22 AS source FROM nonexistent_missing_table;
        `);
        db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(sec));
        db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({ stepIndices: [0], uncachedIn: 500, reply: 100 }));
      } finally {
        db.close();
      }
    }
    assert.equal(readConversationHeatmapRecord(brokenMetaDb, 'app'), undefined, 'SQLite error reading trajectory_meta must return undefined instead of fallback app');

    // buildHeatmapData safely ignores prototype-chain source values like 'constructor'
    const safeProto = buildHeatmapData([{
      id: 'proto-1',
      source: 'constructor',
      isSubagent: false,
      days: { '2026-12-29': { in: 100, cache: 0, out: 50, think: 0, total: 150, costUsd: 0.01, reqs: 1 } },
    }], nowMs);
    assert.equal(safeProto.sources.all.totals.totalTokens, 150);
    assert.equal(safeProto.counts.app, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
