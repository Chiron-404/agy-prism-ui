import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { classifyRequestError } from '../agy-prism-ui/sidecars/agy_prism_ui/errors.mjs';
import { createPresentation } from '../agy-prism-ui/sidecars/agy_prism_ui/ui.mjs';
import { summarizeConversationHistory } from '../agy-prism-ui/sidecars/agy_prism_ui/history.mjs';
import { parseGenRow, readConversationSnapshot } from '../agy-prism-ui/sidecars/agy_prism_ui/server.mjs';

test('request failure classification follows reported errors rather than quota percentages', () => {
  for (const [message, kind] of [
    ['quota exceeded', 'quota_exhausted'], ['429 Too Many Requests retry in 30s', 'rate_limited'],
    ['ECONNRESET', 'network_error'], ['401 Unauthorized', 'auth_error'], ['503 Service Unavailable', 'service_unavailable'],
    ['unexpected provider failure', 'unknown'], ['context canceled by user', 'canceled'],
    ['request failed: Post "https://<API>/v1internal:streamGenerateContent?alt=sse": context canceled', 'canceled'], ['User cancelled agent execution.', 'canceled'],
    ['input token count exceeds the maximum context length', 'context_overflow'], ['context deadline exceeded', 'network_error'],
    ['The input token count (737355) exceeds the maximum number of tokens allowed (524288)', 'context_overflow'],
    ['prompt is too long: 200001 tokens > 200000 maximum', 'context_overflow'],
    ['401 permission denied; quota access rejected', 'auth_error'], ['', 'none'],
  ]) assert.equal(classifyRequestError(message).kind, kind, message);
  assert.equal(classifyRequestError('429 retry in 30s').retryAfterSec, 30);
  assert.equal(classifyRequestError('429 Too Many Requests').retryAfterSec, null);
  assert.equal(classifyRequestError('failed at https://example.invalid/private?key=secret').diagnostic, 'failed at <API>');
});

test('colors and request failure lens are independent, with no cancellation/overflow failure lens', () => {
  const ui = createPresentation();
  const data = { contextTokens: 80, maxContextTokens: 100, requestError: classifyRequestError('429 Too Many Requests') };
  assert.equal(ui.alertView({ ...data, contextTokens: 75 }).contextTone, '');
  assert.equal(ui.alertView(data).contextTone, 'warning');
  assert.equal(ui.alertView(data).visible, true);
  assert.equal(ui.alertView(data, { showContextWarnings: false }).visible, true);
  assert.equal(ui.alertView(data, { showContextWarnings: false }).contextTone, '');
  assert.equal(ui.alertView(data, { showRequestErrors: false }).contextTone, 'warning');
  assert.equal(ui.alertView(data, { showRequestErrors: false }).visible, false);
  for (const percent of [95, 100, 125]) assert.equal(ui.alertView({ ...data, contextTokens: percent }).contextTone, 'error');
  assert.equal(ui.alertView({ ...data, contextTokens: 90 }).contextTone, 'warning');

  const compactData = { contextTokens: 400_000, maxContextTokens: 1_000_000, compactionThresholdTokens: 512_000, requestError: classifyRequestError('') };
  assert.equal(ui.alertView(compactData).contextTone, '');
  assert.equal(ui.alertView({ ...compactData, contextTokens: 409_600 }).contextTone, 'warning');
  assert.equal(ui.alertView({ ...compactData, contextTokens: 486_400 }).contextTone, 'error');

  for (const error of ['context canceled by user', 'maximum context length exceeded', '']) {
    assert.equal(ui.alertView({ ...data, requestError: classifyRequestError(error) }).visible, false);
  }
  const unknown = ui.alertView({ ...data, requestError: classifyRequestError('unknown failure') }, {}, ui.dictionaries['zh-CN']);
  assert.equal(unknown.label, '未知原因');
});

function vi(value) {
  let n = BigInt(value); const bytes = [];
  while (n >= 128n) { bytes.push(Number(n & 127n) | 128); n >>= 7n; }
  return Buffer.from([...bytes, Number(n)]);
}
const field = (n, data) => Buffer.concat([vi(n * 8 + 2), vi(data.length), data]);
const vfield = (n, val) => Buffer.concat([vi(n * 8), vi(val)]);
const retry = text => field(17, field(3, Buffer.from(text)));

test('SQLite decodes the final RetryInfo.error and clears an earlier failed retry after success', () => {
  const error = parseGenRow(3, field(1, retry('429 Too Many Requests')));
  assert.equal(error.requestError.kind, 'rate_limited');
  const recovered = parseGenRow(3, field(1, Buffer.concat([retry('ECONNRESET'), retry('')])));
  assert.equal(recovered.requestError.kind, 'none');
  const cancelled = parseGenRow(4, field(1, retry('context canceled by user')));
  assert.equal(cancelled.requestError.kind, 'canceled');
});

test('readConversationSnapshot immediately reflects completed manual compaction before next gen_metadata row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-compact-'));
  const dbPath = join(dir, 'conv.db');
  const makeGen = ({ uncachedIn, cachedIn, think = 0, out = 0, lastStep, compactAt = 512_000 }) => {
    const usage = Buffer.concat([
      vfield(2, uncachedIn),
      vfield(3, think + out),
      vfield(5, cachedIn),
      vfield(9, think),
      vfield(10, out),
    ]);
    const kv = Buffer.concat([field(1, Buffer.from('last_step_index')), field(2, Buffer.from(String(lastStep)))]);
    const m1 = Buffer.concat([
      field(4, usage),
      field(9, field(10, vfield(4, compactAt))),
      field(19, Buffer.from('gemini-4-neon')),
      field(20, kv),
    ]);
    return Buffer.concat([field(1, m1), vfield(2, lastStep)]);
  };

  try {
    const db = new DatabaseSync(dbPath);
    db.exec(`
      CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
      CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, step_payload BLOB, metadata BLOB);
    `);
    const tsSec = Math.floor(Date.now() / 1000);
    const stepMeta = (extra = Buffer.alloc(0)) => Buffer.concat([field(1, vfield(1, tsSec)), extra]);
    db.prepare('INSERT INTO steps (idx, step_type, status, step_payload, metadata) VALUES (?, ?, ?, ?, ?)').run(0, 14, 3, Buffer.alloc(0), stepMeta());
    db.prepare('INSERT INTO steps (idx, step_type, status, step_payload, metadata) VALUES (?, ?, ?, ?, ?)').run(1, 15, 3, Buffer.alloc(0), stepMeta());
    db.prepare('INSERT INTO steps (idx, step_type, status, step_payload, metadata) VALUES (?, ?, ?, ?, ?)').run(10, 15, 3, Buffer.alloc(0), stepMeta());
    db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, makeGen({ uncachedIn: 20_000, cachedIn: 0, out: 1_000, lastStep: 1 }));
    db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(1, makeGen({ uncachedIn: 10_000, cachedIn: 470_000, think: 2_000, out: 3_000, lastStep: 10 }));

    // In-progress checkpoint (status = 2) must not prematurely reset context.
    db.prepare('INSERT INTO steps (idx, step_type, status, step_payload, metadata) VALUES (?, ?, ?, ?, ?)').run(
      11,
      23,
      2,
      field(30, field(5, Buffer.alloc(16_000))),
      stepMeta(field(9, vfield(10, 4_500))),
    );
    const pendingSnap = readConversationSnapshot(dbPath, false);
    assert.equal(pendingSnap.contextTokens, 480_000);
    assert.equal(pendingSnap.history.summary.compactionCount, 0);

    // Completed checkpoint (status = 3) newer than last gen_metadata drops context immediately.
    db.prepare('UPDATE steps SET status = 3 WHERE idx = 11').run();
    const compactSnap = readConversationSnapshot(dbPath, false);
    assert.equal(compactSnap.contextTokens, 24_500);
    assert.equal(compactSnap.cachedIn, 0);
    assert.equal(compactSnap.uncachedIn, 24_500);
    assert.equal(compactSnap.turn0Tokens, 24_500);
    assert.equal(compactSnap.totalOutputTokens, 0);
    assert.equal(compactSnap.totalThinkingTokens, 0);
    assert.equal(compactSnap.history.summary.compactionCount, 1);

    // Once next request arrives with lastStep >= 11, exact server tokens take over with no double count.
    db.prepare('INSERT INTO steps (idx, step_type, status, step_payload, metadata) VALUES (?, ?, ?, ?, ?)').run(12, 15, 3, Buffer.alloc(0), stepMeta());
    db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(2, makeGen({ uncachedIn: 13_000, cachedIn: 15_000, lastStep: 12 }));
    const postSnap = readConversationSnapshot(dbPath, false);
    assert.equal(postSnap.contextTokens, 28_000);
    assert.equal(postSnap.cachedIn, 15_000);
    assert.equal(postSnap.history.summary.compactionCount, 1);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('readConversationSnapshot handles multi-checkpoints, zero-usage errors, missing summary, and cleared overflow warnings', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-compact-edge-'));
  const makeGen = ({ uncachedIn, cachedIn = 0, out = 0, lastStep, assocStep = lastStep, retryErr = '' }) => {
    const usage = Buffer.concat([
      vfield(2, uncachedIn),
      vfield(3, out),
      vfield(5, cachedIn),
      vfield(10, out),
    ]);
    const kv = Buffer.concat([field(1, Buffer.from('last_step_index')), field(2, Buffer.from(String(lastStep)))]);
    const m1 = Buffer.concat([
      field(4, usage),
      field(9, field(10, vfield(4, 512_000))),
      field(19, Buffer.from('gemini-4-neon')),
      field(20, kv),
      ...(retryErr ? [retry(retryErr)] : []),
    ]);
    return Buffer.concat([field(1, m1), vfield(2, assocStep)]);
  };

  try {
    const tsSec = Math.floor(Date.now() / 1000);
    const stepMeta = (extra = Buffer.alloc(0)) => Buffer.concat([field(1, vfield(1, tsSec)), extra]);

    // 1. Two completed checkpoints + zero-usage error + stale context_overflow error
    const db1Path = join(dir, 'edge1.db');
    const db1 = new DatabaseSync(db1Path);
    db1.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);');
    db1.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(0, 14, 3, stepMeta());
    db1.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(1, 15, 3, stepMeta());
    db1.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(10, 15, 3, stepMeta());
    db1.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(0, makeGen({ uncachedIn: 20_000, out: 500, lastStep: 1 }));
    db1.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(1, makeGen({ uncachedIn: 480_000, out: 1_000, lastStep: 10, retryErr: 'input token count exceeds the maximum context length' }));
    db1.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(11, 23, 3, stepMeta(field(9, vfield(10, 4_500))));
    db1.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(12, 23, 3, stepMeta(field(9, vfield(10, 4_500))));
    // Zero-usage error after checkpoints must keep compactionCount = 2 and still clear stale overflow alert
    db1.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(2, makeGen({ uncachedIn: 0, cachedIn: 0, lastStep: 13, retryErr: 'rate limit exceeded' }));
    const snap1 = readConversationSnapshot(db1Path, false);
    assert.equal(snap1.contextTokens, 24_500);
    assert.equal(snap1.history.summary.compactionCount, 2);
    // Stale context_overflow was replaced by rate_limited here, verify standalone overflow too:
    db1.close();

    // 2. Standalone stale context_overflow clears on current alertView while preserved in history
    const db2Path = join(dir, 'edge2.db');
    const db2 = new DatabaseSync(db2Path);
    db2.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);');
    db2.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(0, 14, 3, stepMeta());
    db2.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(0, makeGen({ uncachedIn: 20_000, lastStep: 1 }));
    db2.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(1, makeGen({ uncachedIn: 520_000, lastStep: 5, retryErr: 'input token count exceeds the maximum context length' }));
    db2.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(6, 23, 3, stepMeta(field(9, vfield(10, 4_500))));
    const snap2 = readConversationSnapshot(db2Path, false);
    assert.equal(snap2.contextTokens, 24_500);
    assert.equal(snap2.requestError.kind, 'none');
    assert.equal(snap2.history.requests[1].errorKind, 'context_overflow');
    assert.equal(createPresentation().alertView(snap2, { showContextWarnings: true }).contextTone, '');
    db2.close();

    // 3. Checkpoint without replyTokens and without step_payload preserves measured context
    const db3Path = join(dir, 'edge3.db');
    const db3 = new DatabaseSync(db3Path);
    db3.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);');
    db3.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(0, 14, 3, stepMeta());
    db3.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(0, makeGen({ uncachedIn: 20_000, lastStep: 1 }));
    db3.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(1, makeGen({ uncachedIn: 480_000, lastStep: 5 }));
    db3.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(6, 23, 3, stepMeta());
    const snap3 = readConversationSnapshot(db3Path, false);
    assert.equal(snap3.contextTokens, 480_000);
    assert.equal(snap3.history.summary.compactionCount, 1);
    db3.close();

    // 4. Zero-usage context_overflow AFTER checkpoint must NOT be hidden by pre-overflow checkpoint
    const db4Path = join(dir, 'edge4.db');
    const db4 = new DatabaseSync(db4Path);
    db4.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);');
    db4.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(0, 14, 3, stepMeta());
    db4.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(0, makeGen({ uncachedIn: 20_000, lastStep: 1 }));
    db4.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(1, makeGen({ uncachedIn: 480_000, lastStep: 10 }));
    db4.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(11, 23, 3, stepMeta(field(9, vfield(10, 4_500))));
    db4.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(2, makeGen({ uncachedIn: 0, cachedIn: 0, lastStep: 12, retryErr: 'input token count exceeds the maximum context length' }));
    const snap4 = readConversationSnapshot(db4Path, false);
    assert.equal(snap4.requestError.kind, 'context_overflow');
    assert.equal(createPresentation().alertView(snap4, { showContextWarnings: true }).contextTone, 'error');
    db4.close();

    // 5. History avoids double-counting stepless drops and avoids skipping first stepped request past checkpoint
    const hSteplessDrop = summarizeConversationHistory(
      [
        { turn: 0, lastStepIndex: 1, contextTokens: 480_000, cachedIn: 0, uncachedIn: 480_000, requestError: { kind: 'none' }, generation: {} },
        { turn: 1, lastStepIndex: -1, contextTokens: 24_000, cachedIn: 0, uncachedIn: 24_000, requestError: { kind: 'none' }, generation: {} },
        { turn: 2, lastStepIndex: 12, contextTokens: 28_000, cachedIn: 15_000, uncachedIn: 13_000, requestError: { kind: 'none' }, generation: {} },
      ],
      [],
      [],
      [{ idx: 11, status: 3 }],
    );
    assert.equal(hSteplessDrop.summary.compactionCount, 1);

    const hFirstPastCp = summarizeConversationHistory(
      [
        { turn: 0, lastStepIndex: -1, contextTokens: 480_000, cachedIn: 0, uncachedIn: 480_000, requestError: { kind: 'none' }, generation: {} },
        { turn: 1, lastStepIndex: 12, contextTokens: 450_000, cachedIn: 0, uncachedIn: 450_000, requestError: { kind: 'none' }, generation: {} },
      ],
      [],
      [],
      [{ idx: 11, status: 3 }],
    );
    assert.equal(hFirstPastCp.summary.compactionCount, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('renderAlerts populates error popover fields, sets aria-label, and clears duplicate tooltip on error pill', () => {
  const ui = createPresentation();
  const makeNode = (initialAttrs = {}) => {
    const attrs = { ...initialAttrs };
    return {
      dataset: {},
      textContent: '',
      get title() { return attrs.title || ''; },
      set title(v) { if (v === '' || v == null) delete attrs.title; else attrs.title = String(v); },
      hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k),
      getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      removeAttribute: (k) => { delete attrs[k]; },
    };
  };
  const labelNode = { ...makeNode(), dataset: { requestError: 'label' } };
  const detailNode = { ...makeNode(), dataset: { requestError: 'detail' } };
  const diagNode = { ...makeNode(), dataset: { requestError: 'diagnostic' } };
  const pill = makeNode({ title: 'stale title', 'data-agy-tip': 'stale tip' });
  const group = {
    hidden: true,
    querySelector: (sel) => (sel === '.dk-pill' ? pill : null),
  };
  const root = {
    dataset: {},
    querySelectorAll: (sel) => {
      if (sel === '[data-request-error]') return [labelNode, detailNode, diagNode];
      return [];
    },
    querySelector: (sel) => (sel === '[data-el="grpError"]' ? group : null),
  };
  const err = classifyRequestError('transport error (ResourceExhausted, HTTP 429): Individual quota reached.');
  const view = ui.renderAlerts(root, { contextTokens: 1000, maxContextTokens: 100000, requestError: err }, { showRequestErrors: true }, ui.dictionaries['zh-CN']);

  assert.equal(view.visible, true);
  assert.equal(group.hidden, false);
  assert.equal(labelNode.textContent, '额度耗尽');
  assert.match(detailNode.textContent, /额度耗尽/);
  assert.match(diagNode.textContent, /ResourceExhausted/);
  assert.equal(pill.getAttribute('aria-label'), '请求失败: 额度耗尽');
  assert.equal(pill.hasAttribute('title'), false);
  assert.equal(pill.title, '');
  assert.equal(pill.hasAttribute('data-agy-tip'), false);
});

test('readConversationSnapshot scopes hasActiveStep, counts retries independently of turnMetrics, and tracks error step index', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-quota-signals-'));
  try {
    const dbPath = join(dir, 'signals.db');
    const db = new DatabaseSync(dbPath);
    db.exec('CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB); CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB); CREATE TABLE executor_metadata (idx INTEGER PRIMARY KEY, data BLOB);');
    const tsSec = Math.floor(Date.now() / 1000);
    const stepMeta = Buffer.concat([field(1, vfield(1, tsSec))]);

    // Turn 1 (idx 0..1): orphaned status-11 tool step idx=1; then Turn 2 (idx 2..3) completes cleanly
    db.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(0, 14, 3, stepMeta);
    db.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(1, 132, 11, stepMeta);
    db.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(2, 14, 3, stepMeta);
    db.prepare('INSERT INTO steps VALUES (?,?,?,?)').run(3, 15, 3, stepMeta);
    db.prepare('INSERT INTO executor_metadata VALUES (?,?)').run(0, Buffer.concat([vfield(1, 4), vfield(3, 3)]));

    // One gen_metadata row with 2 retry entries and a final error on step 3
    const usage = Buffer.concat([vfield(2, 100), vfield(3, 20), vfield(10, 20)]);
    const kv = Buffer.concat([field(1, Buffer.from('last_step_index')), field(2, Buffer.from('3'))]);
    const retry1 = field(17, Buffer.concat([field(3, Buffer.from('rate limit exceeded'))]));
    const retry2 = field(17, Buffer.concat([field(3, Buffer.from('rate limit exceeded'))]));
    const m1 = Buffer.concat([field(4, usage), field(19, Buffer.from('claude-opus-5-5-high')), field(20, kv), retry1, retry2]);
    db.prepare('INSERT INTO gen_metadata VALUES (?,?)').run(0, Buffer.concat([field(1, m1), vfield(2, 3)]));
    db.close();

    const snapNoTurn = readConversationSnapshot(dbPath, false);
    assert.equal(snapNoTurn.hasActiveStep, false, 'stale status-11 step from prior turn must not keep conversation active');
    assert.equal(snapNoTurn.totalRequestCount, 2, 'must count retry attempts even when showTurnMetrics is false');
    assert.equal(snapNoTurn.requestError.kind, 'rate_limited');
    assert.equal(snapNoTurn.requestErrorStepIndex, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
