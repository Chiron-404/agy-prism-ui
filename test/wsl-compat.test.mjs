import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  discoverCrossBoundaryGeminiRootsAsync,
  getRuntimeScope,
  getWslDistroName,
  isCrossBoundaryPath,
  isWslEnvironment,
  listRunningWslDistrosAsync,
  parseWslDistroListOutput,
  resolveCdpPortFile,
  winPathToWslPath,
  withReadOnlySqlite,
  withReadOnlySqliteAsync,
} from '../agy-prism-ui/sidecars/agy_prism_ui/wsl_env.mjs';
import {
  buildRuntimeBundle,
  detectTargetRemoteScope,
  filterTargetsForScope,
  startDeckInjector,
} from '../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs';
import {
  createHeatmapAggregator,
  dedupeHeatmapRecords,
} from '../agy-prism-ui/sidecars/agy_prism_ui/heatmap.mjs';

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
function buildGenRow({ stepIndices = [], modelId = 'gemini-4-neon', modelName = 'Gemini 4 Neon', uncachedIn = 0, cachedIn = 0, think = 0, reply = 0 }) {
  const usage = Buffer.concat([
    fieldVarint(2, uncachedIn),
    fieldVarint(3, think + reply),
    fieldVarint(5, cachedIn),
    fieldVarint(9, think),
    fieldVarint(10, reply),
  ]);
  const m1 = Buffer.concat([
    fieldBytes(4, usage),
    fieldBytes(19, Buffer.from(modelId, 'utf8')),
    fieldBytes(21, Buffer.from(modelName, 'utf8')),
  ]);
  const packedSteps = Buffer.concat(stepIndices.map(s => encodeVarint(s)));
  return Buffer.concat([
    fieldBytes(1, m1),
    packedSteps.length ? fieldBytes(2, packedSteps) : Buffer.alloc(0),
  ]);
}
function createConvDb(dbPath, { sec, uncachedIn = 1000, cachedIn = 0, reply = 200, keepWalOpen = false }) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE steps (idx INTEGER PRIMARY KEY, metadata BLOB); CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
  db.prepare('INSERT INTO steps (idx, metadata) VALUES (?, ?)').run(0, buildStepMeta(sec));
  db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, buildGenRow({ stepIndices: [0], uncachedIn, cachedIn, reply }));
  if (!keepWalOpen) {
    db.close();
    return null;
  }
  return db;
}

test('wsl_env detects WSL, parses distro lists, converts paths, and classifies cross-boundary paths', () => {
  assert.equal(isWslEnvironment({ platform: 'win32', env: { WSL_DISTRO_NAME: 'Ubuntu' } }), false);
  assert.equal(isWslEnvironment({ platform: 'linux', env: { WSL_DISTRO_NAME: 'Ubuntu-24.04' } }), true);
  assert.equal(isWslEnvironment({ platform: 'linux', env: {}, readProcVersion: () => 'Linux 6.6-microsoft-standard-WSL2' }), true);
  assert.equal(isWslEnvironment({ platform: 'linux', env: {}, readProcVersion: () => 'Linux 6.8-generic' }), false);

  assert.equal(getWslDistroName({ platform: 'linux', env: { WSL_DISTRO_NAME: 'Ubuntu-24.04' } }), 'Ubuntu-24.04');
  assert.equal(getRuntimeScope({ platform: 'linux', env: { WSL_DISTRO_NAME: 'Ubuntu-24.04' } }), 'wsl:ubuntu-24.04');
  assert.equal(getRuntimeScope({ platform: 'win32', env: {} }), 'local');

  assert.equal(winPathToWslPath('C:\\Users\\Alice\\AppData\\Roaming'), '/mnt/c/Users/Alice/AppData/Roaming');
  assert.equal(winPathToWslPath('D:/Work/Repo/'), '/mnt/d/Work/Repo');
  assert.equal(winPathToWslPath('\\\\server\\share'), '');

  assert.equal(isCrossBoundaryPath('\\\\wsl.localhost\\Ubuntu-24.04\\home\\u\\.gemini\\a.db', { platform: 'win32' }), true);
  assert.equal(isCrossBoundaryPath('\\\\wsl$\\Ubuntu\\home\\u\\a.db', { platform: 'win32' }), true);
  assert.equal(isCrossBoundaryPath('C:\\Users\\Alice\\.gemini\\a.db', { platform: 'win32' }), false);
  assert.equal(isCrossBoundaryPath('/mnt/c/Users/Alice/.gemini/a.db', { platform: 'linux', isWsl: true }), true);
  assert.equal(isCrossBoundaryPath('/home/alice/.gemini/a.db', { platform: 'linux', isWsl: true }), false);
  assert.equal(isCrossBoundaryPath('/mnt/c/Users/Alice/.gemini/a.db', { platform: 'linux', isWsl: false }), false);

  // Strip UTF-16LE NULs, BOM, and ignore Docker utility distros
  const parsed = parseWslDistroListOutput('\uFEFFU\u0000b\u0000u\u0000n\u0000t\u0000u\u0000-\u00002\u00004\u0000.\u00000\u00004\u0000\r\n\u0000docker-desktop\r\ndocker-desktop-data\r\nDebian\r\nubuntu-24.04\r\n');
  assert.deepEqual(parsed, ['Ubuntu-24.04', 'Debian']);
});

test('resolveCdpPortFile falls back to Windows AppData inside WSL and respects override/native priority', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-wsl-cdp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const fakeMnt = join(dir, 'mnt');
  const winAppDataDir = join(fakeMnt, 'c', 'Users', 'Tester', 'AppData', 'Roaming', 'Antigravity');
  mkdirSync(winAppDataDir, { recursive: true });
  writeFileSync(join(winAppDataDir, 'DevToolsActivePort'), '55555\n/devtools/browser/abc\n');

  const execStub = (_file, _args, _opts, cb) => cb(null, 'C:\\Users\\Tester\\AppData\\Roaming\r\n');
  const resolved = await resolveCdpPortFile({
    platform: 'linux',
    env: { WSL_DISTRO_NAME: 'Ubuntu-24.04', XDG_CONFIG_HOME: join(dir, 'xdg') },
    homedir: join(dir, 'home'),
    mountPrefix: fakeMnt,
    execFileImpl: execStub,
  });
  assert.equal(resolved.source, 'wsl-windows');
  assert.equal(resolved.path.replaceAll('\\', '/'), `${fakeMnt.replaceAll('\\', '/')}/c/Users/Tester/AppData/Roaming/Antigravity/DevToolsActivePort`);

  // Explicit env override takes precedence
  const overridden = await resolveCdpPortFile({
    platform: 'linux',
    env: { WSL_DISTRO_NAME: 'Ubuntu-24.04', AGY_PRISM_CDP_PORT_FILE: '/custom/port' },
    homedir: join(dir, 'home'),
  });
  assert.equal(overridden.path, '/custom/port');
  assert.equal(overridden.source, 'override');

  // Native Linux DevToolsActivePort wins over Windows fallback (WSLg native Linux Antigravity)
  const nativeDir = join(dir, 'xdg', 'Antigravity');
  mkdirSync(nativeDir, { recursive: true });
  const nativePort = join(nativeDir, 'DevToolsActivePort');
  writeFileSync(nativePort, '44444\n');
  const nativeResolved = await resolveCdpPortFile({
    platform: 'linux',
    env: { WSL_DISTRO_NAME: 'Ubuntu-24.04', XDG_CONFIG_HOME: join(dir, 'xdg') },
    homedir: join(dir, 'home'),
    mountPrefix: fakeMnt,
    execFileImpl: execStub,
  });
  assert.equal(nativeResolved.source, 'native');
  assert.equal(nativeResolved.path, nativePort);
});

test('filterTargetsForScope isolates local Windows windows from WSL/SSH windows', () => {
  assert.equal(detectTargetRemoteScope('Chat - repo - Antigravity'), null);
  assert.equal(detectTargetRemoteScope('Task - Ubuntu - Antigravity'), null);
  assert.equal(detectTargetRemoteScope('Chat - repo - Antigravity (WSL: Ubuntu-24.04)'), 'wsl:ubuntu-24.04');
  assert.equal(detectTargetRemoteScope('Chat - repo (WSL: My - Lab) - Antigravity'), 'wsl:my - lab');
  assert.equal(detectTargetRemoteScope('WSL: Ubuntu - Repo (SSH: devbox) - Antigravity'), 'ssh:devbox');
  assert.equal(detectTargetRemoteScope('Chat - repo [WSL: Debian] - Antigravity'), 'wsl:debian');
  assert.equal(detectTargetRemoteScope('Chat - repo (SSH: devbox) - Antigravity'), 'ssh:devbox');

  const targets = [
    { id: 'local-1', type: 'page', title: 'Task - Ubuntu-24.04 - Antigravity', url: 'http://127.0.0.1:5000/c/11111111-1111-1111-1111-111111111111', webSocketDebuggerUrl: 'ws://127.0.0.1:9999/1' },
    { id: 'wsl-1', type: 'page', title: 'Task - proj (WSL: Ubuntu-24.04) - Antigravity', url: 'http://localhost:5001/c/22222222-2222-2222-2222-222222222222', webSocketDebuggerUrl: 'ws://127.0.0.1:9999/2' },
    { id: 'ssh-1', type: 'page', title: 'Task - proj (SSH: devbox) - Antigravity', url: 'http://127.0.0.1:5002/c/33333333-3333-3333-3333-333333333333', webSocketDebuggerUrl: 'ws://127.0.0.1:9999/3' },
  ];

  assert.deepEqual(filterTargetsForScope(targets, 'local').map(t => t.id), ['local-1']);
  assert.deepEqual(filterTargetsForScope(targets, 'wsl:Ubuntu-24.04').map(t => t.id), ['wsl-1'], 'must not claim local project named Ubuntu-24.04');
  assert.deepEqual(filterTargetsForScope(targets, 'wsl:ubuntu-24.04').map(t => t.id), ['wsl-1']);
  assert.deepEqual(filterTargetsForScope(targets, 'wsl:Debian').map(t => t.id), [], 'must not hijack local window when multiple windows exist');
  assert.deepEqual(filterTargetsForScope([targets[0]], 'wsl:Debian').map(t => t.id), ['local-1'], 'single unmarked window fallback when no other pages exist');
  assert.deepEqual(filterTargetsForScope(targets, 'wsl').map(t => t.id), ['wsl-1'], 'bare wsl scope prefers WSL-tagged pages');
  assert.deepEqual(filterTargetsForScope(targets, 'unknown:scope').map(t => t.id), [], 'unknown scope returns empty list');
});

test('deck injector reports wsl_nat when Windows CDP port is unreachable from WSL and never supersedes across scopes', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-wsl-injector-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const portFile = join(dir, 'DevToolsActivePort');
  writeFileSync(portFile, '58169\n/devtools/browser/test\n');

  const originals = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket, error: console.error, log: console.log };
  console.error = console.log = () => {};
  t.after(() => {
    globalThis.fetch = originals.fetch;
    globalThis.WebSocket = originals.WebSocket;
    console.error = originals.error;
    console.log = originals.log;
  });

  // 1) wsl_nat on connection failure vs unreachable on HTTP 503 from reachable Windows CDP
  globalThis.fetch = async () => { throw new Error('connect ECONNREFUSED 127.0.0.1:58169'); };
  const natInjector = startDeckInjector(async () => ({}), {
    scope: 'wsl:Ubuntu-24.04',
    resolvePortFile: async () => ({ path: portFile, source: 'wsl-windows' }),
  });
  t.after(() => natInjector.stop());
  await natInjector.tick();
  assert.equal(natInjector.status(), 'wsl_nat');

  globalThis.fetch = async () => ({ ok: false, status: 503 });
  await natInjector.tick();
  assert.equal(natInjector.status(), 'unreachable', 'HTTP 503 proves TCP reachability and must not report wsl_nat');

  // 2) Cross-scope non-superseding + 30s backoff + normalized lowercase scope + scope-transition dispose
  let wslSuperseded = false;
  let sameScopeSuperseded = false;
  let wslSocketConnections = 0;
  let disposedOnTransition = false;
  const bundle = buildRuntimeBundle(100, 'wsl:Ubuntu-24.04');
  assert.ok(bundle.code.includes("return 'other_scope'"));
  assert.ok(bundle.code.includes('const SCOPE="wsl:ubuntu-24.04"'));

  class ScopeSocket {
    constructor() { this.readyState = 0; queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    send(raw) {
      const { id, params: { expression } } = JSON.parse(raw);
      let value = null;
      if (expression.includes('readState(100,"wsl:ubuntu-24.04")')) { wslSocketConnections++; value = 'other_scope'; }
      else if (expression.includes('readState(50,"local")')) value = 'superseded';
      else if (expression.includes('globalThis.__agyPrismDeck.dispose()')) { disposedOnTransition = true; value = true; }
      else if (expression.includes('function installRuntime')) value = true;
      else if (expression.includes('readState(200,"local")')) value = { owner: 200, hash: buildRuntimeBundle(200, 'local').hash, path: '/', hasFooter: false };
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value } } }) }));
    }
    close() { if (this.readyState !== 3) { this.readyState = 3; queueMicrotask(() => this.onclose?.()); } }
  }
  globalThis.WebSocket = ScopeSocket;
  let currentTitle = 'Chat - Antigravity';
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => [{ id: 'p1', type: 'page', title: currentTitle, url: 'http://127.0.0.1:5555/', webSocketDebuggerUrl: 'ws://127.0.0.1:58169/p1' }],
  });

  // Transition test: local injector attaches to p1, then p1 title switches to "(WSL: Ubuntu-24.04)"
  const origNow = Date.now;
  let fakeNow = 1_000_000;
  Date.now = () => fakeNow;
  t.after(() => { Date.now = origNow; });
  const transInj = startDeckInjector(async () => ({}), { portFile, instanceTs: 200, scope: 'local' });
  t.after(() => transInj.stop());
  await transInj.tick();
  currentTitle = 'Chat (WSL: Ubuntu-24.04) - Antigravity';
  fakeNow += 5000;
  await transInj.tick();
  assert.equal(disposedOnTransition, true, 'departing target that changed scope must dispose its runtime before retiring socket');
  currentTitle = 'Chat - Antigravity';

  const wslInj = startDeckInjector(async () => ({}), {
    portFile,
    instanceTs: 100,
    scope: 'wsl:Ubuntu-24.04',
    onSuperseded: () => { wslSuperseded = true; },
  });
  t.after(() => wslInj.stop());
  await wslInj.tick();
  await wslInj.tick();
  assert.equal(wslSuperseded, false, 'other_scope must retire socket without terminating the sidecar');
  assert.equal(wslSocketConnections, 1, 'other_scope target must back off instead of reconnecting every 1s tick');

  // 3) Missing DevToolsActivePort must NOT re-invoke resolvePortFile on every 1s tick (negative cache)
  let resolveCalls = 0;
  const missingInj = startDeckInjector(async () => ({}), {
    scope: 'wsl:Ubuntu-24.04',
    resolvePortFile: async () => { resolveCalls++; return { path: join(dir, 'nonexistent-port'), source: 'wsl-windows' }; },
  });
  t.after(() => missingInj.stop());
  await missingInj.tick();
  await missingInj.tick();
  assert.equal(missingInj.status(), 'missing');
  assert.equal(resolveCalls, 1, 'missing portFile must reuse 30s negative cache instead of rescanning every tick');

  const oldLocalInj = startDeckInjector(async () => ({}), {
    portFile,
    instanceTs: 50,
    scope: 'local',
    onSuperseded: () => { sameScopeSuperseded = true; },
  });
  t.after(() => oldLocalInj.stop());
  await oldLocalInj.tick();
  assert.equal(sameScopeSuperseded, true, 'same-scope older owner must still supersede cleanly');
});

test('withReadOnlySqlite snapshots WAL databases safely and heatmap preserves offline WSL distro cache', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-wsl-hm-'));
  let liveWslDb = null;
  t.after(() => {
    try { liveWslDb?.close(); } catch {}
    rmSync(dir, { recursive: true, force: true });
  });

  const localGemini = join(dir, 'win-gemini');
  const localAppDir = join(localGemini, 'antigravity', 'conversations');
  const wslGemini = join(dir, 'wsl-gemini');
  const wslAppDir = join(wslGemini, 'antigravity', 'conversations');
  const wslCliDir = join(wslGemini, 'antigravity-cli', 'conversations');
  const cachePath = join(dir, 'heatmap-cache-v1.json');
  mkdirSync(localAppDir, { recursive: true });
  mkdirSync(wslAppDir, { recursive: true });
  mkdirSync(wslCliDir, { recursive: true });

  const nowMs = new Date(2026, 11, 20, 14, 0, 0).getTime();
  const sec = Math.floor(nowMs / 1000);

  // Local Windows app conversation + live WAL-open WSL app conversation + WSL CLI conversation
  createConvDb(join(localAppDir, '11111111-1111-1111-1111-111111111111.db'), { sec, uncachedIn: 2000, reply: 500 });
  liveWslDb = createConvDb(join(wslAppDir, '22222222-2222-2222-2222-222222222222.db'), { sec, uncachedIn: 4000, reply: 1000, keepWalOpen: true });
  createConvDb(join(wslCliDir, '33333333-3333-3333-3333-333333333333.db'), { sec, uncachedIn: 1000, reply: 200 });

  // WSL conversation_summaries.db marks conv 2222... as a subagent
  const wslSumPath = join(wslGemini, 'antigravity', 'conversation_summaries.db');
  const sumDb = new DatabaseSync(wslSumPath);
  sumDb.exec("CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, parent_conversation_id TEXT NOT NULL DEFAULT '', nesting_depth INTEGER NOT NULL DEFAULT 0);");
  sumDb.prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?)').run('22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 1);
  sumDb.close();

  // Direct & async snapshot read test on WAL-open DB (including async await inside callback & no callback retry)
  const rowCount = withReadOnlySqlite(
    join(wslAppDir, '22222222-2222-2222-2222-222222222222.db'),
    (db) => db.prepare('SELECT COUNT(*) AS c FROM gen_metadata').get().c,
    { crossBoundary: true, forceSnapshot: true },
  );
  assert.equal(rowCount, 1);
  const asyncRowCount = await withReadOnlySqliteAsync(
    join(wslAppDir, '22222222-2222-2222-2222-222222222222.db'),
    async (db) => {
      await new Promise(r => setTimeout(r, 5));
      return db.prepare('SELECT COUNT(*) AS c FROM gen_metadata').get().c;
    },
    { crossBoundary: true, forceSnapshot: true },
  );
  assert.equal(asyncRowCount, 1);
  let callbackCalls = 0;
  await assert.rejects(
    () => withReadOnlySqliteAsync(
      join(wslAppDir, '22222222-2222-2222-2222-222222222222.db'),
      () => { callbackCalls++; throw new Error('boom-callback'); },
      { crossBoundary: true, forceSnapshot: true },
    ),
    /boom-callback/,
  );
  assert.equal(callbackCalls, 1, 'snapshot wrapper must never re-execute a throwing callback');

  let wslRunning = true;
  const discoverStub = async () => (wslRunning
    ? { roots: [{ origin: 'wsl:Ubuntu-24.04', rootDir: wslGemini, crossBoundary: true }], activeOrigins: new Set(['wsl:Ubuntu-24.04']), scannedCrossBoundary: true }
    : { roots: [], activeOrigins: new Set(), scannedCrossBoundary: true });

  const agg1 = createHeatmapAggregator({
    sources: [{ key: 'app', dir: localAppDir }],
    summariesPath: join(localGemini, 'antigravity', 'conversation_summaries.db'),
    cachePath,
    ttlMs: 0,
    persistMinIntervalMs: 0,
    crossBoundaryDiscover: discoverStub,
  });

  // Pass 1: WSL is running -> aggregates local (2500) + WSL app (5000, subagent) + WSL cli (1200) = 8700
  const snap1 = await agg1.getSnapshotAsync({ force: true, nowMs });
  assert.equal(snap1.sources.all.totals.totalTokens, 8700);
  assert.equal(snap1.sources.all.totals.conversationCount, 3);
  assert.equal(snap1.sources.all.totals.subagentCount, 1);
  assert.equal(snap1.sources.cli.totals.totalTokens, 1200);
  assert.equal(snap1.sources.app.totals.totalTokens, 7500);

  const persisted = JSON.parse(readFileSync(cachePath, 'utf8'));
  assert.equal(persisted.version, 3);
  const wslEntries = Object.values(persisted.entries).filter(e => e.origin === 'wsl:Ubuntu-24.04');
  assert.equal(wslEntries.length, 2);

  // Pass 2: WSL stops (offline) + fresh aggregator reloads disk cache -> offline WSL records MUST be retained!
  wslRunning = false;
  const agg2 = createHeatmapAggregator({
    sources: [{ key: 'app', dir: localAppDir }],
    summariesPath: join(localGemini, 'antigravity', 'conversation_summaries.db'),
    cachePath,
    ttlMs: 0,
    persistMinIntervalMs: 0,
    crossBoundaryDiscover: discoverStub,
  });
  const snap2 = await agg2.getSnapshotAsync({ force: true, nowMs: nowMs + 1000 });
  assert.equal(snap2.sources.all.totals.totalTokens, 8700, 'offline WSL distro stats must remain in heatmap');
  assert.equal(snap2.sources.all.totals.conversationCount, 3);
  assert.equal(snap2.sources.cli.totals.totalTokens, 1200);

  // Sync getSnapshot must also preserve offline cross-boundary cache entries
  const syncSnap = agg2.getSnapshot({ force: true, nowMs: nowMs + 2000 });
  assert.equal(syncSnap.sources.all.totals.totalTokens, 8700);

  // Pass 3: WSL comes back online after CLI DB was deleted -> stale WSL CLI record IS evicted
  wslRunning = true;
  rmSync(join(wslCliDir, '33333333-3333-3333-3333-333333333333.db'), { force: true });
  const snap3 = await agg2.getSnapshotAsync({ force: true, nowMs: nowMs + 3000 });
  assert.equal(snap3.sources.all.totals.totalTokens, 7500);
  assert.equal(snap3.sources.cli.totals.conversationCount, 0);

  // Deleting the last summaries DB must clear stale subagent classification
  rmSync(wslSumPath, { force: true });
  const snapNoSum = await agg2.getSnapshotAsync({ force: true, nowMs: nowMs + 4000 });
  assert.equal(snapNoSum.sources.all.totals.subagentCount, 0);

  // Order-independent cross-origin deduplication: winning origin keeps ALL same-origin records, losers are dropped regardless of order
  const order1 = dedupeHeatmapRecords([
    { origin: 'wsl:a', record: { id: 'dup', source: 'app', days: { '2026-12-20': { total: 100 } } } },
    { origin: 'wsl:a', record: { id: 'dup', source: 'ide', days: { '2026-12-20': { total: 200 } } } },
    { origin: 'local', record: { id: 'dup', source: 'app', days: { '2026-12-20': { total: 10 } } } },
  ]);
  const order2 = dedupeHeatmapRecords([
    { origin: 'local', record: { id: 'dup', source: 'app', days: { '2026-12-20': { total: 10 } } } },
    { origin: 'wsl:a', record: { id: 'dup', source: 'app', days: { '2026-12-20': { total: 100 } } } },
    { origin: 'wsl:a', record: { id: 'dup', source: 'ide', days: { '2026-12-20': { total: 200 } } } },
  ]);
  assert.equal(order1.length, 1);
  assert.equal(order2.length, 1);
  assert.equal(order1[0].days['2026-12-20'].total, 10);
  assert.equal(order2[0].days['2026-12-20'].total, 10);

  const localMulti = dedupeHeatmapRecords([
    { origin: 'wsl:a', record: { id: 'same-id', source: 'app', days: { '2026-12-20': { total: 9999 } } } },
    { origin: 'local', record: { id: 'same-id', source: 'app', days: { '2026-12-20': { total: 1000 } } } },
    { origin: 'local', record: { id: 'same-id', source: 'ide', days: { '2026-12-20': { total: 2000 } } } },
  ]);
  assert.equal(localMulti.length, 2);
  assert.equal(localMulti.find(r => r.source === 'app').days['2026-12-20'].total, 1000);
  assert.equal(localMulti.find(r => r.source === 'ide').days['2026-12-20'].total, 2000);

  // Running distro list helper skips non-win32 cleanly
  assert.deepEqual(await listRunningWslDistrosAsync({ platform: 'linux' }), []);
  const noRoots = await discoverCrossBoundaryGeminiRootsAsync({ platform: 'darwin' });
  assert.equal(noRoots.scannedCrossBoundary, false);
  assert.deepEqual(noRoots.roots, []);
});
