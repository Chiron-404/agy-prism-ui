import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseSubagentMeta,
  extractSpawnedSubagents,
  readSubagentSummary,
  collectSubagentTree,
  isValidUuid,
} from '../agy-prism-ui/sidecars/agy_prism_ui/subagents.mjs';
import { createSqliteSnapshotCache } from '../agy-prism-ui/sidecars/agy_prism_ui/sqlite_cache.mjs';
import { parseGenRow, readConversationSnapshot } from '../agy-prism-ui/sidecars/agy_prism_ui/server.mjs';
import { classifyRequestError } from '../agy-prism-ui/sidecars/agy_prism_ui/errors.mjs';
import { createPresentation } from '../agy-prism-ui/sidecars/agy_prism_ui/ui.mjs';
import { toView, isSubagentComposerEl, resolveSubagentPaneInfo } from '../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs';

function encodeVarint(n) {
  let v = BigInt(n);
  const bytes = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) b |= 0x80;
    bytes.push(b);
  } while (v > 0n);
  return Buffer.from(bytes);
}

function pbVarint(fieldNum, value) {
  return Buffer.concat([encodeVarint((fieldNum << 3) | 0), encodeVarint(value)]);
}

function pbBytes(fieldNum, bufOrStr) {
  const buf = Buffer.isBuffer(bufOrStr) ? bufOrStr : Buffer.from(String(bufOrStr), 'utf8');
  return Buffer.concat([encodeVarint((fieldNum << 3) | 2), encodeVarint(buf.length), buf]);
}

function makeGenMetadataBlob({ modelNum = 1530, modelId = 'gemini-4-hydrogen-tiered-high', modelName = 'Gemini 4 Hydrogen (High)', uncachedIn = 2000, cachedIn = 8000, thinkTokens = 400, outTokens = 600, ttftSec = 1, streamSec = 2 } = {}) {
  const usage = Buffer.concat([
    pbVarint(1, modelNum),
    pbVarint(2, uncachedIn),
    pbVarint(3, thinkTokens + outTokens),
    pbVarint(5, cachedIn),
    pbVarint(9, thinkTokens),
    pbVarint(10, outTokens),
  ]);
  const dur = (sec) => Buffer.concat([pbVarint(1, Math.floor(sec)), pbVarint(2, Math.round((sec % 1) * 1e9))]);
  const m1 = Buffer.concat([
    pbVarint(3, modelNum),
    pbBytes(4, usage),
    pbBytes(11, dur(ttftSec)),
    pbBytes(12, dur(streamSec)),
    pbBytes(19, modelId),
    pbBytes(21, modelName),
  ]);
  return Buffer.concat([pbBytes(1, m1), pbVarint(2, 1)]);
}

function makeStepMeta({ createdSec = 1798000000, completedSec = 1798000010, toolName = '', toolArgs = null, modelNum = 0 } = {}) {
  const parts = [
    pbBytes(1, pbVarint(1, createdSec)),
    pbBytes(7, pbVarint(1, completedSec)),
    pbBytes(8, pbVarint(1, completedSec)),
  ];
  if (toolName) {
    const tc = Buffer.concat([
      pbBytes(1, 'call_1'),
      pbBytes(2, toolName),
      ...(toolArgs ? [pbBytes(3, JSON.stringify(toolArgs))] : []),
    ]);
    parts.push(pbBytes(4, tc));
  }
  if (modelNum > 0) parts.push(pbVarint(11, modelNum));
  return Buffer.concat(parts);
}

function makeInvokePayload({ childId, role = '', typeName = '', model = '' }) {
  const kvParts = [];
  if (role) kvParts.push(pbBytes(1, Buffer.concat([pbBytes(1, 'Role'), pbBytes(2, role)])));
  if (typeName) kvParts.push(pbBytes(1, Buffer.concat([pbBytes(1, 'TypeName'), pbBytes(2, typeName)])));
  if (model) kvParts.push(pbBytes(1, Buffer.concat([pbBytes(1, 'Model'), pbBytes(2, model)])));
  const outText = `Created the following subagent:\n${JSON.stringify({ conversationId: childId }, null, 2)}`;
  const f140 = Buffer.concat([...kvParts, pbBytes(2, pbBytes(1, outText))]);
  return pbBytes(140, f140);
}

function makeWorkflowPayload({ title = '', agents = [] }) {
  const items = agents.map(a => pbBytes(10, pbBytes(4, Buffer.concat([
    pbBytes(1, a.conversationId),
    pbBytes(2, a.role || ''),
    pbBytes(3, a.typeName || 'workflow'),
  ]))));
  const f3 = Buffer.concat(items);
  const f140Parts = [];
  if (title) f140Parts.push(pbBytes(1, Buffer.concat([pbBytes(1, 'Description'), pbBytes(2, title)])));
  f140Parts.push(pbBytes(2, pbBytes(3, f3)));
  return pbBytes(140, Buffer.concat(f140Parts));
}

function createConvDb(dbPath, { blob = null, steps = [], gens = [], executors = [] } = {}) {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE trajectory_metadata_blob (id TEXT PRIMARY KEY, data BLOB);
    CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB, step_payload BLOB);
    CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
    CREATE TABLE executor_metadata (idx INTEGER PRIMARY KEY, data BLOB);
  `);
  if (blob) {
    db.prepare("INSERT INTO trajectory_metadata_blob (id, data) VALUES ('main', ?)").run(blob);
  }
  const insStep = db.prepare('INSERT INTO steps (idx, step_type, status, metadata, step_payload) VALUES (?, ?, ?, ?, ?)');
  for (const s of steps) {
    insStep.run(s.idx, s.step_type, s.status, s.metadata || Buffer.alloc(0), s.step_payload || Buffer.alloc(0));
  }
  const insGen = db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)');
  for (const g of gens) insGen.run(g.idx, g.data);
  const insExec = db.prepare('INSERT INTO executor_metadata (idx, data) VALUES (?, ?)');
  for (const e of executors) insExec.run(e.idx, e.data);
  db.close();
}

test('parseSubagentMeta distinguishes root, invoke_subagent, and run_workflow blobs', () => {
  const rootId = '11111111-1111-4111-8111-111111111111';
  const childId = '22222222-2222-4222-8222-222222222222';
  const wfChildId = '33333333-3333-4333-8333-333333333333';

  const rootBlob = Buffer.concat([pbBytes(6, rootId), pbVarint(25, 1)]);
  assert.equal(parseSubagentMeta(rootBlob, rootId), null);

  const subBlob = Buffer.concat([
    pbBytes(4, pbBytes(1, 'browser')),
    pbBytes(5, rootId),
    pbBytes(6, rootId),
    pbBytes(8, Buffer.concat([
      pbBytes(1, 'browser'),
      pbBytes(2, 'Xuexitong Reader'),
      pbVarint(7, 1530),
      pbBytes(12, 'flash'),
    ])),
    pbVarint(17, 1),
  ]);
  const parsedSub = parseSubagentMeta(subBlob, childId);
  assert.deepEqual(parsedSub, {
    isSubagent: true,
    sourceKind: 'subagent',
    typeName: 'browser',
    role: 'Xuexitong Reader',
    requestedModel: 'flash',
    configuredModelNum: 1530,
    parentConversationId: rootId,
    rootConversationId: rootId,
  });

  const wfBlob = Buffer.concat([
    pbBytes(4, pbBytes(1, 'audio-transcriber')),
    pbBytes(6, rootId),
    pbBytes(12, Buffer.concat([
      pbBytes(1, Buffer.concat([pbBytes(1, rootId), pbVarint(2, 27)])),
      pbVarint(3, 1),
    ])),
    pbVarint(25, 2),
  ]);
  const parsedWf = parseSubagentMeta(wfBlob, wfChildId);
  assert.deepEqual(parsedWf, {
    isSubagent: true,
    sourceKind: 'workflow',
    typeName: 'audio-transcriber',
    role: '',
    requestedModel: '',
    configuredModelNum: 0,
    parentConversationId: rootId,
    rootConversationId: rootId,
  });

  assert.equal(isValidUuid(rootId), true);
  assert.equal(isValidUuid('../escape'), false);
});

test('extractSpawnedSubagents parses invoke_subagent, run_workflow, and manage_subagents kill', () => {
  const parentId = '11111111-1111-4111-8111-111111111111';
  const c1 = '22222222-2222-4222-8222-222222222222';
  const c2 = '33333333-3333-4333-8333-333333333333';
  const w1 = '44444444-4444-4444-8444-444444444444';
  const w2 = '55555555-5555-4555-8555-555555555555';

  const refs = extractSpawnedSubagents([
    {
      idx: 5,
      status: 3,
      toolName: 'invoke_subagent',
      toolArgsJson: JSON.stringify({ Role: 'Researcher', TypeName: 'research', Model: 'flash' }),
      stepPayload: makeInvokePayload({ childId: c1 }),
      createdAtMs: 1000,
    },
    {
      idx: 6,
      status: 3,
      toolName: 'invoke_subagent',
      toolArgsJson: '', // fallback to protobuf kvs
      stepPayload: makeInvokePayload({ childId: c2, role: 'Browser Bot', typeName: 'browser', model: 'inherit' }),
      createdAtMs: 2000,
    },
    {
      idx: 7,
      status: 3,
      toolName: 'manage_subagents',
      toolArgsJson: JSON.stringify({ Action: 'kill', ConversationIds: [c2] }),
      stepPayload: Buffer.alloc(0),
    },
    {
      idx: 10,
      status: 3,
      toolName: 'run_workflow',
      toolArgsJson: JSON.stringify({ Description: 'Batch Transcribe' }),
      stepPayload: makeWorkflowPayload({
        title: 'Batch Transcribe',
        agents: [
          { conversationId: w1, role: 'chunk 1/2', typeName: 'audio-transcriber' },
          { conversationId: w2, role: 'chunk 2/2', typeName: 'audio-transcriber' },
        ],
      }),
      createdAtMs: 3000,
      completedAtMs: 9000,
    },
  ], parentId);

  assert.equal(refs.direct.length, 2);
  assert.equal(refs.direct[0].conversationId, c1);
  assert.equal(refs.direct[0].requestedModel, 'flash');
  assert.equal(refs.direct[0].killedByParent, false);
  assert.equal(refs.direct[1].conversationId, c2);
  assert.equal(refs.direct[1].role, 'Browser Bot');
  assert.equal(refs.direct[1].killedByParent, true);

  assert.equal(refs.workflows.length, 1);
  assert.equal(refs.workflows[0].title, 'Batch Transcribe');
  assert.equal(refs.workflows[0].agents.length, 2);
  assert.equal(refs.workflows[0].agents[0].conversationId, w1);
});

test('collectSubagentTree aggregates real SQLite DBs, handles nested children, guards cycles, and uses configuredModelNum fallback', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-subagents-'));
  try {
    const parentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const childBrowserId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const childFreshId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const grandchildId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const wfWorkerId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

    // Child 1: completed browser subagent that also spawns a grandchild (which references parentId as a cycle test)
    createConvDb(join(dir, `${childBrowserId}.db`), {
      blob: Buffer.concat([
        pbBytes(5, parentId),
        pbBytes(6, parentId),
        pbBytes(8, Buffer.concat([pbBytes(1, 'browser'), pbBytes(2, 'Web Checker'), pbVarint(7, 1530), pbBytes(12, 'flash')])),
        pbVarint(17, 1),
      ]),
      steps: [
        { idx: 0, step_type: 101, status: 3, metadata: makeStepMeta({ createdSec: 1798000000, completedSec: 1798000001 }) },
        { idx: 1, step_type: 15, status: 3, metadata: makeStepMeta({ createdSec: 1798000002, completedSec: 1798000012, modelNum: 1530 }) },
        {
          idx: 2,
          step_type: 132,
          status: 3,
          metadata: makeStepMeta({ createdSec: 1798000005, completedSec: 1798000006, toolName: 'invoke_subagent', toolArgs: { Role: 'Nested Helper', TypeName: 'research', Model: 'inherit' } }),
          step_payload: makeInvokePayload({ childId: grandchildId }),
        },
      ],
      gens: [{ idx: 0, data: makeGenMetadataBlob({ modelNum: 1530, modelId: 'gemini-4-hydrogen-tiered-high', modelName: 'Gemini 4 Hydrogen (High)', uncachedIn: 2000, cachedIn: 8000, thinkTokens: 400, outTokens: 600, ttftSec: 1, streamSec: 4 }) }],
      executors: [{ idx: 0, data: Buffer.concat([pbVarint(1, 4), pbVarint(3, 2)]) }],
    });

    // Grandchild with intentional cycle back to parentId
    createConvDb(join(dir, `${grandchildId}.db`), {
      blob: Buffer.concat([
        pbBytes(5, childBrowserId),
        pbBytes(6, parentId),
        pbBytes(8, Buffer.concat([pbBytes(1, 'research'), pbBytes(2, 'Nested Helper'), pbVarint(7, 1532), pbBytes(12, 'inherit')])),
        pbVarint(17, 1),
      ]),
      steps: [
        { idx: 0, step_type: 101, status: 3, metadata: makeStepMeta({ createdSec: 1798000006, completedSec: 1798000007 }) },
        {
          idx: 1,
          step_type: 132,
          status: 3,
          metadata: makeStepMeta({ createdSec: 1798000007, completedSec: 1798000008, toolName: 'invoke_subagent', toolArgs: { Role: 'Cycle Back', TypeName: 'self' } }),
          step_payload: makeInvokePayload({ childId: parentId }),
        },
      ],
      gens: [{ idx: 0, data: makeGenMetadataBlob({ modelNum: 1532, modelId: 'gemini-4-neon', modelName: 'Gemini 4 Neon (High)' }) }],
      executors: [{ idx: 0, data: Buffer.concat([pbVarint(1, 4), pbVarint(3, 1)]) }],
    });

    // Child 2: brand-new running subagent with 0 gen_metadata rows yet (relies on configuredModelNum=1556)
    createConvDb(join(dir, `${childFreshId}.db`), {
      blob: Buffer.concat([
        pbBytes(5, parentId),
        pbBytes(6, parentId),
        pbBytes(8, Buffer.concat([pbBytes(1, 'self'), pbBytes(2, 'Fresh Worker'), pbVarint(7, 1556), pbBytes(12, 'inherit')])),
        pbVarint(17, 1),
      ]),
      steps: [
        { idx: 0, step_type: 101, status: 3, metadata: makeStepMeta({ createdSec: 1798000020, completedSec: 1798000020 }) },
        { idx: 1, step_type: 15, status: 2, metadata: makeStepMeta({ createdSec: 1798000021, completedSec: 1798000021 }) },
      ],
    });

    // Workflow worker
    createConvDb(join(dir, `${wfWorkerId}.db`), {
      blob: Buffer.concat([
        pbBytes(4, pbBytes(1, 'audio-transcriber')),
        pbBytes(6, parentId),
        pbBytes(12, Buffer.concat([pbBytes(1, pbBytes(1, parentId)), pbVarint(3, 1)])),
        pbVarint(25, 2),
      ]),
      steps: [{ idx: 0, step_type: 14, status: 3, metadata: makeStepMeta({ createdSec: 1798000030, completedSec: 1798000035 }) }],
      gens: [{ idx: 0, data: makeGenMetadataBlob({ modelNum: 1556, modelId: 'gemini-4-helium', modelName: 'Gemini Helium (High)' }) }],
      executors: [{ idx: 0, data: Buffer.concat([pbVarint(1, 4), pbVarint(3, 0)]) }],
    });

    // Parent DB
    createConvDb(join(dir, `${parentId}.db`), {
      blob: Buffer.concat([pbBytes(6, parentId), pbVarint(25, 1)]),
      steps: [
        { idx: 0, step_type: 14, status: 3, metadata: makeStepMeta({ createdSec: 1798000000, completedSec: 1798000000 }) },
        {
          idx: 1,
          step_type: 132,
          status: 3,
          metadata: makeStepMeta({ createdSec: 1798000000, completedSec: 1798000001, toolName: 'invoke_subagent', toolArgs: { Role: 'Web Checker', TypeName: 'browser', Model: 'flash' } }),
          step_payload: makeInvokePayload({ childId: childBrowserId }),
        },
        {
          idx: 2,
          step_type: 132,
          status: 3,
          metadata: makeStepMeta({ createdSec: 1798000020, completedSec: 1798000020, toolName: 'invoke_subagent', toolArgs: { Role: 'Fresh Worker', TypeName: 'self', Model: 'inherit' } }),
          step_payload: makeInvokePayload({ childId: childFreshId }),
        },
        {
          idx: 3,
          step_type: 132,
          status: 3,
          metadata: makeStepMeta({ createdSec: 1798000030, completedSec: 1798000040, toolName: 'run_workflow', toolArgs: { Description: 'Audio Batch' } }),
          step_payload: makeWorkflowPayload({ title: 'Audio Batch', agents: [{ conversationId: wfWorkerId, role: 'part 1/1', typeName: 'audio-transcriber' }] }),
        },
      ],
    });

    // Verify readConversationSnapshot on fresh child DB resolves model via configuredModelNum fallback
    const freshSnap = readConversationSnapshot(join(dir, `${childFreshId}.db`), true);
    assert.equal(freshSnap.subagentMeta.isSubagent, true);
    assert.equal(freshSnap.subagentMeta.parentConversationId, parentId);
    assert.equal(freshSnap.stepModel.shortName, 'Helium');
    assert.equal(freshSnap.stepModel.effort, 'High');

    // Verify parent snapshot + collectSubagentTree with stat cache
    const parentSnap = readConversationSnapshot(join(dir, `${parentId}.db`), true);
    assert.equal(parentSnap.subagentMeta, null);
    let readCalls = 0;
    const cache = createSqliteSnapshotCache((p) => {
      readCalls++;
      return readSubagentSummary(p, {
        parseGenRow,
        resolveModelContextTokens: () => 1_000_000,
        classifyRequestError,
      });
    }, { maxEntries: 16 });

    const tree = collectSubagentTree({
      parentConvId: parentId,
      spawnedRefs: parentSnap._spawnedSubagentRefs,
      convDir: dir,
      readSummary: (p) => cache.read(p, false),
    });

    assert.equal(tree.totalCount, 4); // 2 direct + 1 grandchild + 1 workflow worker
    assert.equal(tree.runningCount, 1);
    assert.equal(tree.items.length, 2);
    assert.equal(tree.items[0].model.shortName, 'Hydrogen');
    assert.equal(tree.items[0].model.effort, 'High');
    assert.equal(tree.items[0].cacheHitPct, 80);
    assert.equal(tree.items[0].children.length, 1);
    assert.equal(tree.items[0].children[0].conversationId, grandchildId);
    assert.equal(tree.items[0].children[0].children.length, 0); // cycle to parentId blocked
    assert.equal(tree.items[1].status, 'running');
    assert.equal(tree.items[1].model.shortName, 'Helium');
    assert.equal(tree.workflows.length, 1);
    assert.equal(tree.workflows[0].title, 'Audio Batch');
    assert.equal(tree.workflows[0].modelsSummary[0].shortName, 'Helium');

    // Second call must hit stat cache (0 additional SQLite reads)
    const callsAfterFirst = readCalls;
    collectSubagentTree({
      parentConvId: parentId,
      spawnedRefs: parentSnap._spawnedSubagentRefs,
      convDir: dir,
      readSummary: (p) => cache.read(p, false),
    });
    assert.equal(readCalls, callsAfterFirst);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('resolveActiveStepModel shows subagent direct models while keeping standalone main chats hidden', () => {
  const ui = createPresentation();
  const standalone = { isOrchestrator: false, phase: 'direct', shortName: 'Hydrogen', displayName: 'Gemini 4 Hydrogen (High)', effort: 'High', modelBreakdown: [] };

  // Ordinary main chat stays hidden
  assert.equal(ui.resolveActiveStepModel(standalone, 'Gemini 4 Hydrogen High', null), null);
  assert.equal(ui.resolveActiveStepModel(standalone, '', null), null);

  // Subagent direct chat shows with phase='subagent'
  const subMeta = {
    isSubagent: true,
    sourceKind: 'subagent',
    typeName: 'browser',
    role: 'Homework Reader',
    requestedModel: 'flash',
    parentConversationId: '11111111-1111-4111-8111-111111111111',
  };
  const activeSub = ui.resolveActiveStepModel(standalone, '', subMeta);
  assert.equal(activeSub.phase, 'subagent');
  assert.equal(activeSub.shortName, 'Hydrogen');
  assert.equal(activeSub.effort, 'High');
  assert.equal(activeSub.subagentMeta.role, 'Homework Reader');

  const view = ui.stepModelView(activeSub, ui.dictionaries['zh-CN']);
  assert.equal(view.phaseLabel, '子代理');
  assert.equal(view.pillMain, 'Hydrogen');
  assert.equal(view.pillEffort, 'High');

  // Popover renders role, requested -> actual mapping, and back-to-parent button
  const popEl = { innerHTML: '', replaceChildren() { this.innerHTML = ''; } };
  ui.renderStepModelPopover(popEl, activeSub, ui.dictionaries['zh-CN']);
  assert.ok(popEl.innerHTML.includes('Homework Reader'));
  assert.ok(popEl.innerHTML.includes('flash → Hydrogen · High'));
  assert.ok(popEl.innerHTML.includes('data-nav-conv="11111111-1111-4111-8111-111111111111"'));

  // Subagent running Orchestrator preserves Orchestrator plan/execute phase
  const orchStep = { isOrchestrator: true, phase: 'execute', shortName: 'Hydrogen', displayName: 'Hydrogen', effort: 'auto', modelBreakdown: [] };
  const activeOrchSub = ui.resolveActiveStepModel(orchStep, '', subMeta);
  assert.equal(activeOrchSub.phase, 'execute');
  assert.equal(activeOrchSub.subagentMeta.role, 'Homework Reader');
});

test('renderSubagentsSection renders direct rows & workflow groups, preserves expand state, resets on conv switch, and fires onNavigate', () => {
  const ui = createPresentation();
  const labels = ui.dictionaries['zh-CN'];

  const makeMockContainer = () => {
    let html = '';
    const listeners = new Map();
    const attrs = new Map();
    const detailsHidden = new Map();
    const makeBtn = (attrName, attrVal) => ({
      getAttribute: (k) => (k === attrName ? attrVal : attrs.get(`${attrName}:${attrVal}:${k}`) ?? null),
      setAttribute: (k, v) => attrs.set(`${attrName}:${attrVal}:${k}`, String(v)),
      addEventListener: (ev, fn) => listeners.set(`${attrName}:${attrVal}:${ev}`, fn),
      click() { listeners.get(`${attrName}:${attrVal}:click`)?.({ stopPropagation() {} }); },
    });
    const container = {
      hidden: true,
      get innerHTML() { return html; },
      set innerHTML(v) {
        html = v;
        listeners.clear();
        detailsHidden.clear();
      },
      replaceChildren() { html = ''; },
      querySelector(sel) {
        const mSub = /^\[data-sub-detail="([^"]+)"\]$/.exec(sel);
        if (mSub) {
          const id = mSub[1];
          return {
            get hidden() { return detailsHidden.get(`sub:${id}`) ?? true; },
            set hidden(v) { detailsHidden.set(`sub:${id}`, Boolean(v)); },
          };
        }
        const mWf = /^\[data-wf-body="([^"]+)"\]$/.exec(sel);
        if (mWf) {
          const id = mWf[1];
          return {
            get hidden() { return detailsHidden.get(`wf:${id}`) ?? true; },
            set hidden(v) { detailsHidden.set(`wf:${id}`, Boolean(v)); },
          };
        }
        return null;
      },
      querySelectorAll(sel) {
        const m = /^\[(data-[a-z-]+)\]$/.exec(sel);
        if (!m) return [];
        const attr = m[1];
        const re = new RegExp(`${attr}="([^"]+)"`, 'g');
        const out = [];
        let match;
        while ((match = re.exec(html))) out.push(makeBtn(attr, match[1]));
        return out;
      },
    };
    return { container, detailsHidden };
  };

  const cid = '22222222-2222-4222-8222-222222222222';
  const wid = '33333333-3333-4333-8333-333333333333';
  const subagents = {
    totalCount: 2,
    runningCount: 1,
    items: [{
      conversationId: cid,
      role: 'Browser Reader',
      typeName: 'browser',
      requestedModel: 'flash',
      status: 'running',
      exists: true,
      durationSec: 18,
      model: { shortName: 'Hydrogen', displayName: 'Gemini 4 Hydrogen (High)', modelId: 'gemini-4-hydrogen-tiered-high', effort: 'High', phase: 'subagent', isOrchestrator: false },
      contextTokens: 45000,
      maxContextTokens: 1_000_000,
      cacheHitPct: 78,
      requestCount: 3,
      avgTps: 110.5,
      totalReadTokens: 120000,
      totalThinkTokens: 5000,
      totalWriteTokens: 4000,
      totalTokens: 129000,
      requestError: null,
      children: [],
    }],
    workflows: [{
      id: 'wf-10',
      title: 'Transcribe 2 parts',
      status: 'completed',
      totalCount: 1,
      runningCount: 0,
      modelsSummary: [{ shortName: 'Helium', effort: 'High', count: 1 }],
      durationSec: 65,
      agents: [{
        conversationId: wid,
        role: 'part 1/1',
        typeName: 'audio-transcriber',
        requestedModel: '',
        status: 'completed',
        exists: true,
        durationSec: 60,
        model: { shortName: 'Helium', displayName: 'Gemini Helium (High)', modelId: 'gemini-4-helium', effort: 'High', phase: 'subagent', isOrchestrator: false },
        contextTokens: 20000,
        maxContextTokens: 1_000_000,
        cacheHitPct: 50,
        requestCount: 1,
        avgTps: 88,
        totalReadTokens: 20000,
        totalThinkTokens: 1000,
        totalWriteTokens: 2000,
        totalTokens: 23000,
        requestError: null,
        children: [],
      }],
    }],
  };

  const navigated = [];
  const { container, detailsHidden } = makeMockContainer();
  ui.renderSubagentsSection(container, subagents, labels, {
    convPath: '/c/parent-a',
    onNavigate: (id) => navigated.push(id),
  });
  assert.equal(container.hidden, false);
  assert.ok(container.innerHTML.includes('Browser Reader'));
  assert.ok(container.innerHTML.includes('Hydrogen · High'));
  assert.ok(container.innerHTML.includes('1 运行中'));
  assert.ok(container.innerHTML.includes('Transcribe 2 parts'));

  // Click expand on direct subagent & workflow group
  container.querySelectorAll('[data-sub-toggle]')[0].click();
  assert.equal(detailsHidden.get(`sub:${cid}`), false);
  container.querySelectorAll('[data-wf-toggle]')[0].click();
  assert.equal(detailsHidden.get('wf:wf-10'), false);

  // Click Open Session button
  container.querySelectorAll('[data-nav-conv]')[0].click();
  assert.deepEqual(navigated, [cid]);

  // Switch conversation resets expanded sets
  ui.renderSubagentsSection(container, subagents, labels, {
    convPath: '/c/parent-b',
    onNavigate: (id) => navigated.push(id),
  });
  assert.equal(container._expandedSubagents.size, 0);
  assert.equal(container._expandedWorkflows.size, 0);

  // Running subagent duration ticks must not trigger innerHTML rebuilds (prevents click swallowing)
  let writes = 0;
  const tracked = {
    hidden: false,
    _subagentsConvPath: '/c/parent-c',
    _subagentsKey: '',
    get innerHTML() { return this._html || ''; },
    set innerHTML(v) { writes++; this._html = v; },
    replaceChildren() { this._html = ''; },
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  ui.renderSubagentsSection(tracked, subagents, labels, { convPath: '/c/parent-c' });
  const writesAfterFirst = writes;
  const ticked = {
    ...subagents,
    items: [{ ...subagents.items[0], durationSec: 19 }],
  };
  ui.renderSubagentsSection(tracked, ticked, labels, { convPath: '/c/parent-c' });
  assert.equal(writes, writesAfterFirst);

  // Empty subagents hides section
  ui.renderSubagentsSection(container, null, labels, { convPath: '/c/parent-b' });
  assert.equal(container.hidden, true);
});

test('collectSubagentTree distinguishes transient read failures from missing DBs, marks truncation, scopes user steps, and LRU refreshes hits', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-subagents-edge-'));
  try {
    const parentId = '11111111-1111-4111-8111-111111111111';
    const busyId = '22222222-2222-4222-8222-222222222222';
    const staleId = '33333333-3333-4333-8333-333333333333';
    const extraId = '44444444-4444-4444-8444-444444444444';

    // Existing DB on disk that transiently fails readSummary (returns null)
    createConvDb(join(dir, `${busyId}.db`), { steps: [{ idx: 0, step_type: 14, status: 3 }] });
    // Existing DB with stale active step before a later user step and no executor_metadata
    createConvDb(join(dir, `${staleId}.db`), {
      steps: [
        { idx: 0, step_type: 15, status: 2, metadata: makeStepMeta({ createdSec: 1798000000, completedSec: 1798000001 }) },
        { idx: 1, step_type: 14, status: 3, metadata: makeStepMeta({ createdSec: 1798000005, completedSec: 1798000005 }) },
        { idx: 2, step_type: 15, status: 3, metadata: makeStepMeta({ createdSec: 1798000006, completedSec: 1798000010 }) },
      ],
    });
    createConvDb(join(dir, `${extraId}.db`), { steps: [{ idx: 0, step_type: 14, status: 3 }] });

    // Stale active step before latest user step must NOT keep status stuck on running
    const staleSummary = readSubagentSummary(join(dir, `${staleId}.db`), {
      parseGenRow,
      resolveModelContextTokens: () => 1_000_000,
      classifyRequestError,
    });
    assert.equal(staleSummary.status, 'completed');

    // Transient null read keeps exists=true, readable=false, status='unknown' + truncation flagged when maxNodes=2
    const tree = collectSubagentTree({
      parentConvId: parentId,
      spawnedRefs: {
        direct: [
          { conversationId: busyId, role: 'Busy Child', typeName: 'self' },
          { conversationId: staleId, role: 'Stale Child', typeName: 'self' },
          { conversationId: extraId, role: 'Truncated Child', typeName: 'self' },
        ],
        workflows: [],
      },
      convDir: dir,
      readSummary: (p) => (p.includes(busyId) ? null : staleSummary),
      maxNodes: 2,
    });
    assert.equal(tree.truncated, true);
    assert.equal(tree.items.length, 2);
    assert.equal(tree.items[0].exists, true);
    assert.equal(tree.items[0].readable, false);
    assert.equal(tree.items[0].status, 'unknown');

    // True LRU eviction check: accessing A refreshes it ahead of B so C evicts B, not A
    let reads = 0;
    const lru = createSqliteSnapshotCache((p) => { reads++; return p; }, { maxEntries: 2 });
    const pA = join(dir, `${busyId}.db`);
    const pB = join(dir, `${staleId}.db`);
    const pC = join(dir, `${extraId}.db`);
    lru.read(pA, false); // reads=1, order: [A]
    lru.read(pB, false); // reads=2, order: [A, B]
    lru.read(pA, false); // hit! order: [B, A]
    lru.read(pC, false); // reads=3, evicts B -> order: [A, C]
    lru.read(pA, false); // must still hit A!
    assert.equal(reads, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('side-pane subagent detection matches active Full View header without picking sidebar IDs and hides quota', () => {
  const prevDoc = globalThis.document;
  try {
    const makeEl = (tag, { id = '', classes = [], attrs = {}, text = '' } = {}) => {
      const node = {
        tagName: tag.toUpperCase(),
        id,
        classes,
        attrs,
        _text: text,
        parentElement: null,
        children: [],
        classList: { contains: (c) => classes.includes(c) },
        get textContent() {
          return this.children.length ? [this._text, ...this.children.map(c => c.textContent)].filter(Boolean).join(' ') : this._text;
        },
        getAttribute(k) { return this.attrs[k] ?? null; },
        append(...kids) {
          for (const k of kids) { k.parentElement = this; this.children.push(k); }
          return this;
        },
        closest(sel) {
          let cur = this;
          while (cur) {
            if (cur.matches(sel)) return cur;
            cur = cur.parentElement;
          }
          return null;
        },
        matches(sel) {
          return sel.split(',').map(s => s.trim()).some(part => {
            if (part.startsWith('.')) return this.classes.includes(part.slice(1));
            const am = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(part);
            if (am) {
              const v = this.getAttribute(am[1]);
              return am[2] !== undefined ? v === am[2] : v !== null;
            }
            if (part.includes('[')) {
              const [tagPart, attrPart] = part.split('[');
              if (tagPart && this.tagName.toLowerCase() !== tagPart.toLowerCase()) return false;
              const inner = attrPart.replace(/\]$/, '');
              const [k, rawV] = inner.split('*=');
              if (rawV) return String(this.getAttribute(k) || '').includes(rawV.replace(/^"|"$/g, ''));
            }
            return part.toLowerCase() === this.tagName.toLowerCase();
          });
        },
        querySelectorAll(sel) {
          const out = [];
          const walk = (n) => {
            for (const c of n.children) {
              if (sel === '.agy-composer-footer > div:first-child') {
                if (c.parentElement?.classes.includes('agy-composer-footer') && c.parentElement.children[0] === c) out.push(c);
              } else if (c.matches(sel)) {
                out.push(c);
              }
              walk(c);
            }
          };
          walk(this);
          return out;
        },
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      };
      return node;
    };

    const body = makeEl('body');
    const shell = makeEl('div', { classes: ['agy-inset-shell'] });
    const sidebar = makeEl('aside', { attrs: { 'data-testid': 'sidebar-navigation-items' } });
    sidebar.append(makeEl('div', { attrs: { 'data-testid': 'conversation-row-sidebar', 'data-cascade-id': '99999999-9999-4999-8999-999999999999' }, text: 'Unrelated chat' }));

    const rightPane = makeEl('section');
    const tabBar = makeEl('div');
    tabBar.append(
      makeEl('button', { attrs: { role: 'tab', 'aria-selected': 'false' }, text: 'r_261222_2_1 p4/4 (27:16-36:21)' }),
      makeEl('button', { attrs: { role: 'tab', 'aria-selected': 'true' }, text: 'r_261222_2_1 p2/4 (09:05-18:11)' }),
    );
    const titleBar = makeEl('div');
    titleBar.append(
      makeEl('span', { text: 'r_261222_2_1 p2/4 (09:05-18:11)' }),
      makeEl('button', { text: 'Full View' }),
    );
    const composer = makeEl('div', { classes: ['surface-composer'] });
    composer.append(makeEl('textarea', { attrs: { placeholder: 'Message subagent, @ to mention, / for actions' } }));
    const footer = makeEl('div', { classes: ['agy-composer-footer'] });
    const footerLeft = makeEl('div');
    footerLeft.append(makeEl('button', { text: '+' }), makeEl('span', { text: 'audio-transcriber' }));
    footer.append(footerLeft);
    composer.append(footer);
    rightPane.append(tabBar, titleBar, composer);
    shell.append(sidebar, rightPane);
    body.append(shell);
    globalThis.document = { body, documentElement: body };

    assert.equal(isSubagentComposerEl(footerLeft), true);

    const parentId = 'c763d798-de6f-479e-b753-2276647cd462';
    const p2Id = 'c378c3be-56bd-49a2-b3eb-8f5a3256ad87';
    const p4Id = '99373fc2-e129-46d8-bfea-e797976e59e5';
    const subagents = {
      items: [],
      workflows: [{
        id: 'wf-27',
        title: 'Audio',
        agents: [
          { conversationId: p4Id, role: 'r_261222_2_1 p4/4 (27:16-36:21)', typeName: 'audio-transcriber' },
          { conversationId: p2Id, role: 'r_261222_2_1 p2/4 (09:05-18:11)', typeName: 'audio-transcriber' },
        ],
      }],
    };
    const info = resolveSubagentPaneInfo(footerLeft, subagents, parentId);
    assert.equal(info.convId, p2Id);
    assert.equal(info.matchedAgent.role, 'r_261222_2_1 p2/4 (09:05-18:11)');

    // Quota is hidden on both full-page subagents and side-pane subagents, but visible on normal chats
    const normalView = toView({ contextTokens: 1000, maxContextTokens: 1_000_000 });
    assert.equal(normalView.hideQuota, false);
    const fullSubView = toView({ contextTokens: 1000, maxContextTokens: 1_000_000, subagentMeta: { isSubagent: true } });
    assert.equal(fullSubView.hideQuota, true);
    const sideSubView = toView({ contextTokens: 1000, maxContextTokens: 1_000_000 }, { isSubagentPane: true, role: 'r_261222_2_1 p2/4 (09:05-18:11)', typeName: 'audio-transcriber' });
    assert.equal(sideSubView.hideQuota, true);
    assert.equal(sideSubView.subagentMeta.isSubagent, true);
    assert.equal(sideSubView.subagentMeta.role, 'r_261222_2_1 p2/4 (09:05-18:11)');

    // P1-1: Inactive tab carrying an earlier UUID must NOT win over the active selected tab
    tabBar.children[0].attrs['data-cascade-id'] = p4Id;
    tabBar.children[1].attrs['data-cascade-id'] = p2Id;
    assert.equal(resolveSubagentPaneInfo(footerLeft, subagents, parentId).convId, p2Id);

    // Inactive tab carries UUID while active tab has no UUID: must fall back to active header role (p2), not inactive p4!
    delete tabBar.children[1].attrs['data-cascade-id'];
    assert.equal(resolveSubagentPaneInfo(footerLeft, subagents, parentId).convId, p2Id);

    // P2-2: Typing "message subagent" in a parent draft must NOT classify parent composer as subagent composer
    const parentComposer = makeEl('div', { classes: ['surface-composer'] });
    const draft = makeEl('div', { attrs: { contenteditable: 'true', 'data-placeholder': 'Ask anything' }, text: 'How do I message subagent B?' });
    const parentFooter = makeEl('div', { classes: ['agy-composer-footer'] });
    const parentFooterLeft = makeEl('div');
    parentFooterLeft.append(makeEl('button', { text: 'Gemini Neon (High)' }));
    parentFooter.append(parentFooterLeft);
    parentComposer.append(draft, parentFooter);
    assert.equal(isSubagentComposerEl(parentFooterLeft), false);
  } finally {
    globalThis.document = prevDoc;
  }
});

test('handles malformed protobuf, preflight fallback, queued inputs, failed kills, depth truncation, missing step_payload, and in-place live updates', () => {
  // P2-3: Truncated generation blob [0x0a] must return null without throwing
  assert.equal(parseGenRow(0, Buffer.from([0x0a]), false), null);

  // P2-4: Non-completed manage_subagents kill_all must not mark children killed
  const parentId = '11111111-1111-4111-8111-111111111111';
  const c1 = '22222222-2222-4222-8222-222222222222';
  const unconfirmedKill = extractSpawnedSubagents([
    { idx: 1, status: 3, toolName: 'invoke_subagent', toolArgsJson: JSON.stringify({ Role: 'Worker', TypeName: 'self' }), stepPayload: makeInvokePayload({ childId: c1 }) },
    { idx: 2, status: 6, toolName: 'manage_subagents', toolArgsJson: JSON.stringify({ Action: 'kill_all' }), stepPayload: Buffer.alloc(0) },
  ], parentId);
  assert.equal(unconfirmedKill.direct[0].killedByParent, false);

  const dir = mkdtempSync(join(tmpdir(), 'agy-subagents-codex-'));
  try {
    // P2-4 & P2-5: Active response + queued user input stays running; preflight row with empty m1 keeps requestCount=0 and falls back to configuredModelNum
    const queuedChildId = 'aaaaaaaa-1111-4111-8111-111111111111';
    createConvDb(join(dir, `${queuedChildId}.db`), {
      blob: Buffer.concat([
        pbBytes(5, parentId),
        pbBytes(6, parentId),
        pbBytes(8, Buffer.concat([pbBytes(1, 'self'), pbBytes(2, 'Queued Worker'), pbVarint(7, 1556), pbBytes(12, 'inherit')])),
        pbVarint(17, 1),
      ]),
      steps: [
        { idx: 0, step_type: 101, status: 3, metadata: makeStepMeta({ createdSec: 1798000000, completedSec: 1798000001 }) },
        { idx: 1, step_type: 15, status: 2, metadata: makeStepMeta({ createdSec: 1798000002, completedSec: 1798000002 }) },
        { idx: 2, step_type: 14, status: 11, metadata: makeStepMeta({ createdSec: 1798000003, completedSec: 1798000003 }) },
      ],
      gens: [
        { idx: 0, data: Buffer.from([0x0a]) }, // malformed
        { idx: 1, data: pbBytes(1, Buffer.alloc(0)) }, // empty preflight row
      ],
    });
    const qSum = readSubagentSummary(join(dir, `${queuedChildId}.db`), {
      parseGenRow,
      resolveModelContextTokens: () => 1_000_000,
      classifyRequestError,
    });
    assert.equal(qSum.status, 'running');
    assert.equal(qSum.requestCount, 0);
    assert.equal(qSum.model.shortName, 'Helium');
    assert.equal(qSum.model.effort, 'High');

    // P3-3: Child DB without step_payload column still summarizes cleanly
    const noPayloadId = 'bbbbbbbb-2222-4222-8222-222222222222';
    const npDb = new DatabaseSync(join(dir, `${noPayloadId}.db`));
    npDb.exec(`
      CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER, metadata BLOB);
      CREATE TABLE gen_metadata (idx INTEGER PRIMARY KEY, data BLOB);
    `);
    npDb.prepare('INSERT INTO steps (idx, step_type, status, metadata) VALUES (?, ?, ?, ?)').run(
      0, 132, 3, makeStepMeta({ toolName: 'invoke_subagent', toolArgs: { Role: 'X' } }),
    );
    npDb.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)').run(0, makeGenMetadataBlob({ modelNum: 1530 }));
    npDb.close();
    const npSum = readSubagentSummary(join(dir, `${noPayloadId}.db`), {
      parseGenRow,
      resolveModelContextTokens: () => 1_000_000,
      classifyRequestError,
    });
    assert.equal(npSum.model.shortName, 'Hydrogen');

    // P3-1: Depth truncation sets truncated=true when maxDepth suppresses an unvisited descendant
    const d1 = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const d2 = '22222222-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const d3 = '33333333-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const d4 = '44444444-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    for (const [id, child] of [[d1, d2], [d2, d3], [d3, d4], [d4, null]]) {
      createConvDb(join(dir, `${id}.db`), {
        steps: child ? [{ idx: 0, step_type: 132, status: 3, metadata: makeStepMeta({ toolName: 'invoke_subagent', toolArgs: { Role: 'Depth' } }), step_payload: makeInvokePayload({ childId: child }) }] : [],
      });
    }
    const depthTree = collectSubagentTree({
      parentConvId: parentId,
      spawnedRefs: { direct: [{ conversationId: d1, role: 'L1', typeName: 'self' }], workflows: [] },
      convDir: dir,
      readSummary: (p) => readSubagentSummary(p, { parseGenRow, resolveModelContextTokens: () => 1_000_000, classifyRequestError }),
      maxDepth: 3,
    });
    assert.equal(depthTree.totalCount, 3);
    assert.equal(depthTree.truncated, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  // P2-7: Running subagent patches live duration/speed in-place without rebuilding innerHTML, while cacheHitPct triggers rebuild
  const ui = createPresentation();
  const labels = ui.dictionaries['zh-CN'];
  let htmlWrites = 0;
  const liveMeta = { textContent: '' };
  const liveSpeed = { textContent: '' };
  const liveContainer = {
    hidden: false,
    get innerHTML() { return this._html || ''; },
    set innerHTML(v) { htmlWrites++; this._html = v; },
    replaceChildren() { this._html = ''; },
    querySelector(sel) {
      if (sel === `[data-sub-live-meta="${c1}"]`) return liveMeta;
      if (sel === `[data-sub-live-speed="${c1}"]`) return liveSpeed;
      return null;
    },
    querySelectorAll: () => [],
  };
  const baseSub = {
    totalCount: 1,
    runningCount: 1,
    items: [{
      conversationId: c1, role: 'Live', typeName: 'browser', requestedModel: 'flash',
      status: 'running', exists: true, readable: true, durationSec: 12,
      model: { shortName: 'Hydrogen', displayName: 'Gemini 4 Hydrogen (High)', modelId: 'gemini-4-hydrogen-tiered-high', effort: 'High', phase: 'subagent', isOrchestrator: false },
      contextTokens: 10000, maxContextTokens: 1_000_000, cacheHitPct: 70, requestCount: 2, avgTps: 90.0,
      totalReadTokens: 10000, totalThinkTokens: 500, totalWriteTokens: 500, totalTokens: 11000, requestError: null, children: [],
    }],
    workflows: [],
  };
  ui.renderSubagentsSection(liveContainer, baseSub, labels, { convPath: '/c/p' });
  assert.equal(htmlWrites, 1);
  // Volatile duration + speed tick -> 0 innerHTML rebuilds, patched in place!
  ui.renderSubagentsSection(liveContainer, {
    ...baseSub,
    items: [{ ...baseSub.items[0], durationSec: 25, avgTps: 115.4 }],
  }, labels, { convPath: '/c/p' });
  assert.equal(htmlWrites, 1);
  assert.ok(liveMeta.textContent.includes('25s'));
  assert.ok(liveSpeed.textContent.includes('115.4 tok/s'));
  // Material static detail change (cacheHitPct) -> triggers rebuild!
  ui.renderSubagentsSection(liveContainer, {
    ...baseSub,
    items: [{ ...baseSub.items[0], cacheHitPct: 85 }],
  }, labels, { convPath: '/c/p' });
  assert.equal(htmlWrites, 2);
});
