import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  NO_QUOTA,
  createQuotaPoller,
  fingerprintQuota,
  startConversationActivityWatcher,
} from '../agy-prism-ui/sidecars/agy_prism_ui/quota_poller.mjs';

function makeQuota(frac5h, fracWk = 0.9, resetTime = '2026-12-02T00:00:00Z') {
  return {
    cloudPaygo: false,
    quotaGroups: [
      {
        displayName: 'Gemini Models',
        buckets: [
          { window: '5h', remainingFraction: frac5h, resetTime },
          { window: 'weekly', remainingFraction: fracWk, resetTime },
        ],
      },
    ],
  };
}

test('cold start awaits loader and idle mode keeps 10s TTL', async () => {
  let clock = 1_000_000;
  let calls = 0;
  const poller = createQuotaPoller(
    async () => {
      calls++;
      return { ok: true, quota: makeQuota(1 - calls * 0.05) };
    },
    { now: () => clock },
  );

  const first = await poller.getQuota({ active: false });
  assert.equal(calls, 1);
  assert.equal(first.quotaGroups[0].buckets[0].remainingFraction, 0.95);

  clock += 9_000;
  const cached = await poller.getQuota({ active: false });
  assert.equal(calls, 1);
  assert.equal(cached.quotaGroups[0].buckets[0].remainingFraction, 0.95);

  clock += 1_000;
  const refreshed = await poller.getQuota({ active: false });
  assert.equal(calls, 2);
  assert.equal(refreshed.quotaGroups[0].buckets[0].remainingFraction, 0.9);
});

test('active conversation or single DB write uses 2s TTL and cools back to 10s after 15s', async () => {
  let clock = 1_000_000;
  let calls = 0;
  const poller = createQuotaPoller(
    async () => {
      calls++;
      // Keep constant quota value so burst change tail does not mask active->idle transition
      return { ok: true, quota: makeQuota(0.8) };
    },
    { now: () => clock },
  );

  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 1);

  // Active flag reduces TTL to 2_000ms
  clock += 1_500;
  await poller.getQuota({ convId: 'conv-1', active: true });
  assert.equal(calls, 1);

  clock += 500;
  await poller.getQuota({ convId: 'conv-1', active: true });
  assert.equal(calls, 2);

  // Single background DB write keeps 2_000ms TTL even when current view is idle
  poller.recordConversationWrite('other-conv', clock);
  clock += 2_000;
  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 3);

  // After 15_000ms activeWindowMs expires, returns to 10_000ms idle TTL
  clock += 15_000;
  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 4);

  clock += 8_000;
  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 4);
});

test('high-concurrency multi-conversation writes and quota changes drop TTL to 1.5s burst', async () => {
  let clock = 1_000_000;
  let calls = 0;
  let currentFrac = 0.9;
  const poller = createQuotaPoller(
    async () => {
      calls++;
      return { ok: true, quota: makeQuota(currentFrac) };
    },
    { now: () => clock },
  );

  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 1);

  // Two distinct conversations writing within 15s -> 1500ms burst TTL
  poller.recordConversationWrite('conv-a', clock);
  poller.recordConversationWrite('conv-b', clock);

  clock += 1_400;
  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 1);

  clock += 100;
  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 2);

  // Move past activeWindowMs for writes, then emit a quota change
  clock += 16_000;
  currentFrac = 0.82;
  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 3);
  assert.equal(poller.getState(clock).activeConvCount, 0);

  // Quota value just changed -> 1500ms tail without active DB writes
  clock += 1_500;
  await poller.getQuota({ convId: 'conv-1', active: false });
  assert.equal(calls, 4);
});

test('urgent step/request/error transitions trigger after 1s cooldown without firing on conversation switch', async () => {
  let clock = 1_000_000;
  let calls = 0;
  const poller = createQuotaPoller(
    async () => {
      calls++;
      return { ok: true, quota: makeQuota(0.75) };
    },
    { now: () => clock },
  );

  await poller.getQuota({ convId: 'conv-1', active: false, stepEpochMs: 100, requestCount: 1, errorKey: '' });
  assert.equal(calls, 1);

  // Switching conversation must NOT trigger urgent refresh even if counts are higher
  clock += 1_100;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 999, requestCount: 10, errorKey: '' });
  assert.equal(calls, 1);

  // Advancing requestCount on same conv before 1s cooldown stays queued until 1s elapses
  clock += 400; // elapsed since lastAttempt = 1500? Wait: lastAttempt=1_000_000, now=1_001_500 -> reset to fresh baseline first
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 999, requestCount: 10, errorKey: '' });

  // Reset timeline cleanly from last attempt
  const base = poller.getState(clock).lastAttemptMs;
  clock = base + 500;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 999, requestCount: 11, errorKey: '' });
  assert.equal(calls, 1); // still within 1000ms cooldown

  // At >=1000ms cooldown, pending urgent transition triggers refresh even if requestCount hasn't changed again
  clock = base + 1_000;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 999, requestCount: 11, errorKey: '' });
  assert.equal(calls, 2);

  // stepEpochMs advance after 1s also triggers immediate refresh
  clock += 1_000;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 1050, requestCount: 11, errorKey: '' });
  assert.equal(calls, 3);

  // New errorKey triggers after 1s
  clock += 1_000;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 1050, requestCount: 11, errorKey: 'rate_limited:5' });
  assert.equal(calls, 4);
});

test('fast RPC updates inline, slow RPC does not stall caller, and concurrent calls deduplicate', async () => {
  let clock = 1_000_000;
  let calls = 0;
  let releaseSlow = null;

  const poller = createQuotaPoller(
    async () => {
      calls++;
      if (calls === 1) {
        return { ok: true, quota: makeQuota(0.9) };
      }
      await new Promise((resolve) => { releaseSlow = resolve; });
      return { ok: true, quota: makeQuota(0.7) };
    },
    { now: () => clock, inlineWaitMs: 30 },
  );

  // Fast initial fetch
  const init = await poller.getQuota({ active: true });
  assert.equal(init.quotaGroups[0].buckets[0].remainingFraction, 0.9);
  assert.equal(calls, 1);

  // Trigger slow refresh (2 concurrent callers should share 1 RPC and return stale cache within ~30ms)
  clock += 2_500;
  const startedAt = Date.now();
  const [a, b] = await Promise.all([
    poller.getQuota({ active: true }),
    poller.getQuota({ active: true }),
  ]);
  const elapsed = Date.now() - startedAt;
  assert.equal(calls, 2);
  assert.ok(elapsed < 500, `slow RPC must not stall callers indefinitely (took ${elapsed}ms)`);
  assert.equal(a.quotaGroups[0].buckets[0].remainingFraction, 0.9);
  assert.equal(b.quotaGroups[0].buckets[0].remainingFraction, 0.9);
  assert.equal(poller.getState(clock).inFlight, true);

  // Finish background RPC and verify cache updated for next tick
  releaseSlow();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(poller.getState(clock).inFlight, false);
  const next = await poller.getQuota({ active: true });
  assert.equal(next.quotaGroups[0].buckets[0].remainingFraction, 0.7);
  assert.equal(calls, 2);
});

test('failed or throwing loader enforces 3s error backoff and preserves cache', async () => {
  let clock = 1_000_000;
  let mode = 'fail';
  let calls = 0;
  const poller = createQuotaPoller(
    async () => {
      calls++;
      if (mode === 'throw') throw new Error('network down');
      if (mode === 'fail') return { ok: false };
      return { ok: true, quota: makeQuota(0.88) };
    },
    { now: () => clock },
  );

  const coldFail = await poller.getQuota({ active: true });
  assert.deepEqual(coldFail, NO_QUOTA);
  assert.equal(calls, 1);

  clock += 2_000;
  await poller.getQuota({ active: true });
  assert.equal(calls, 1); // backed off for 3_000ms

  clock += 1_000;
  mode = 'ok';
  const recovered = await poller.getQuota({ active: true });
  assert.equal(calls, 2);
  assert.equal(recovered.quotaGroups[0].buckets[0].remainingFraction, 0.88);

  // Subsequent throw keeps cached quota and triggers 3_000ms backoff
  mode = 'throw';
  clock += 2_500;
  const preserved = await poller.getQuota({ active: true });
  assert.equal(calls, 3);
  assert.equal(preserved.quotaGroups[0].buckets[0].remainingFraction, 0.88);
  assert.equal(poller.getState(clock).lastAttemptOk, false);

  clock += 2_000;
  await poller.getQuota({ active: true });
  assert.equal(calls, 3);
});

test('fingerprintQuota and startConversationActivityWatcher filter db/db-wal files safely', async () => {
  assert.notEqual(fingerprintQuota(makeQuota(0.9)), fingerprintQuota(makeQuota(0.89)));
  assert.equal(fingerprintQuota(makeQuota(0.9)), fingerprintQuota(makeQuota(0.9)));

  const dir = mkdtempSync(join(tmpdir(), 'agy-quota-watch-'));
  const seen = [];
  const stop = startConversationActivityWatcher(dir, (convId) => seen.push(convId));
  try {
    writeFileSync(join(dir, 'ignore-me.txt'), 'x');
    writeFileSync(join(dir, 'abc-123.db-shm'), 'shm');
    writeFileSync(join(dir, 'abc-123.db-wal'), 'wal');
    writeFileSync(join(dir, 'def-456.db'), 'db');

    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && (!seen.includes('abc-123') || !seen.includes('def-456'))) {
      await new Promise((r) => setTimeout(r, 25));
    }
    assert.ok(seen.includes('abc-123'));
    assert.ok(seen.includes('def-456'));
    assert.ok(!seen.includes('ignore-me'));
  } finally {
    stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('interleaved multi-conversation polling preserves per-conv urgent baselines and 32-entry LRU bounds', async () => {
  let clock = 1_000_000;
  let calls = 0;
  const poller = createQuotaPoller(
    async () => {
      calls++;
      return { ok: true, quota: makeQuota(0.8) };
    },
    { now: () => clock },
  );

  // Initial visit for conv-1 and conv-2 (switching to conv-2 must not trigger urgent refresh)
  await poller.getQuota({ convId: 'conv-1', active: false, stepEpochMs: 100, requestCount: 1, errorKey: '' });
  assert.equal(calls, 1);

  clock += 1_100;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 500, requestCount: 5, errorKey: '' });
  assert.equal(calls, 1);

  // Interleave back to conv-1 without change -> advance conv-1 requestCount
  clock += 100;
  await poller.getQuota({ convId: 'conv-1', active: false, stepEpochMs: 100, requestCount: 2, errorKey: '' });
  assert.equal(calls, 2);

  // Switch back to conv-2 with an urgent advance -> preserved baseline detects transition!
  clock += 1_000;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 500, requestCount: 6, errorKey: '' });
  assert.equal(calls, 3);

  // Fill remaining 30 slots (conv-3..conv-32), promote conv-1, then insert conv-33 -> conv-2 must be evicted
  for (let i = 3; i <= 32; i++) {
    await poller.getQuota({ convId: `conv-${i}`, active: false, stepEpochMs: 100, requestCount: 1, errorKey: '' });
  }
  await poller.getQuota({ convId: 'conv-1', active: false, stepEpochMs: 100, requestCount: 2, errorKey: '' }); // promotes conv-1
  await poller.getQuota({ convId: 'conv-33', active: false, stepEpochMs: 100, requestCount: 1, errorKey: '' }); // evicts conv-2
  assert.equal(calls, 3);

  // Wait 1_000ms (< 10_000ms idle TTL): revisiting evicted conv-2 with higher count must NOT trigger urgent refresh
  clock += 1_000;
  await poller.getQuota({ convId: 'conv-2', active: false, stepEpochMs: 999, requestCount: 99, errorKey: '' });
  assert.equal(calls, 3);

  // Wait past idle TTL? No, verify promoted conv-1 STILL remembers requestCount: 2 and triggers on requestCount: 3
  clock += 500;
  await poller.getQuota({ convId: 'conv-1', active: false, stepEpochMs: 100, requestCount: 3, errorKey: '' });
  assert.equal(calls, 4);
});

test('cold-start concurrent urgent transition, shared 350ms inline deadline, and minGapMs floor', async () => {
  let clock = 1_000_000;
  let calls = 0;
  let releaseCold = null;
  let releaseSlow = null;

  const poller = createQuotaPoller(
    async () => {
      calls++;
      if (calls === 1) {
        await new Promise((r) => { releaseCold = r; });
        return { ok: true, quota: makeQuota(0.9) };
      }
      if (calls === 2) {
        return { ok: true, quota: makeQuota(0.85) };
      }
      if (calls === 3) {
        await new Promise((r) => { releaseSlow = r; });
        return { ok: true, quota: makeQuota(0.8) };
      }
      return { ok: true, quota: makeQuota(0.75) };
    },
    { now: () => clock, inlineWaitMs: 60, minGapMs: 500 },
  );

  // 1. Cold start begins with conv-a at requestCount=1; mid-flight caller advances requestCount=2
  const coldA = poller.getQuota({ convId: 'conv-a', active: false, requestCount: 1 });
  clock += 50;
  const coldB = poller.getQuota({ convId: 'conv-a', active: false, requestCount: 2 });
  releaseCold();
  await Promise.all([coldA, coldB]);
  assert.equal(calls, 1);

  // 1000ms after cold load started, urgent transition recorded mid-flight triggers follow-up load
  clock = 1_001_000;
  const afterCold = await poller.getQuota({ convId: 'conv-a', active: false, requestCount: 2 });
  assert.equal(calls, 2);
  assert.equal(afterCold.quotaGroups[0].buckets[0].remainingFraction, 0.85);

  // 2. Shared inline-wait deadline across 3 sequential callers joining a slow RPC
  clock += 2_000;
  await poller.getQuota({ convId: 'conv-a', active: true, requestCount: 2 });
  // Triggered slow call #3 -> first caller waits ~60ms, advancing wall time past loadStartedAtMs+60ms;
  // callers #2 and #3 must NOT sleep another 60ms each
  clock += 70; // simulated elapsed > inlineWaitMs (60ms) since loadStartedAtMs
  const t0 = Date.now();
  await poller.getQuota({ convId: 'conv-a', active: true, requestCount: 2 });
  await poller.getQuota({ convId: 'conv-a', active: true, requestCount: 2 });
  assert.ok(Date.now() - t0 < 40, 'subsequent joiners past shared inline deadline must return immediately');
  assert.equal(calls, 3);

  // 3. minGapMs floor: even if slow RPC finishes > activeTtlMs (2500ms >= 2000ms), enforce 500ms minGapMs
  clock += 2_500;
  releaseSlow();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(poller.getState(clock).inFlight, false);

  clock += 400; // < 500ms minGapMs -> still cached
  await poller.getQuota({ convId: 'conv-a', active: true, requestCount: 2 });
  assert.equal(calls, 3);

  clock += 100; // >= 500ms minGapMs -> triggers refresh #4
  await poller.getQuota({ convId: 'conv-a', active: true, requestCount: 2 });
  assert.equal(calls, 4);
});

test('slow successful RPC measures next TTL from loadStartedAtMs while errors backoff from doneAt', async () => {
  let clock = 1_000_000;
  let calls = 0;
  let mode = 'slow-ok';
  const poller = createQuotaPoller(
    async () => {
      calls++;
      if (calls === 1) return { ok: true, quota: makeQuota(0.9) };
      if (mode === 'slow-ok') {
        clock += 400; // RPC took 400ms
        return { ok: true, quota: makeQuota(0.85) };
      }
      clock += 400;
      return { ok: false };
    },
    { now: () => clock },
  );

  await poller.getQuota({ convId: 'c1', active: true });
  assert.equal(calls, 1);

  // At +2000ms: starts load at 1_002_000, completes at 1_002_400
  clock += 2_000;
  await poller.getQuota({ convId: 'c1', active: true });
  assert.equal(calls, 2);

  // At loadStartedAtMs + 2000ms (= 1_004_000, only 1600ms after doneAt), next active poll should fire
  clock = 1_004_000;
  mode = 'slow-fail';
  await poller.getQuota({ convId: 'c1', active: true });
  assert.equal(calls, 3); // started at 1_004_000, doneAt = 1_004_400

  // Failed attempt enforces errorBackoffMs (3000ms) from doneAt (1_004_400 -> 1_007_400)
  clock = 1_007_300;
  await poller.getQuota({ convId: 'c1', active: true });
  assert.equal(calls, 3);

  clock = 1_007_400;
  mode = 'slow-ok';
  await poller.getQuota({ convId: 'c1', active: true });
  assert.equal(calls, 4);
});
