import test from 'node:test';
import assert from 'node:assert/strict';
import { debugCatch, getDebugErrorStats, isDebugEnabled, resetDebugErrorStats } from '../agy-prism-ui/sidecars/agy_prism_ui/debug.mjs';
import { createPresentation } from '../agy-prism-ui/sidecars/agy_prism_ui/ui.mjs';

test('debugCatch tracks bounded error counters and emits stderr only when AGY_PRISM_DEBUG matches', () => {
  resetDebugErrorStats();
  assert.equal(isDebugEnabled('wsl', {}), false);
  assert.equal(isDebugEnabled('wsl', { AGY_PRISM_DEBUG: '0' }), false);
  assert.equal(isDebugEnabled('wsl', { AGY_PRISM_DEBUG: '1' }), true);
  assert.equal(isDebugEnabled('wsl', { AGY_PRISM_DEBUG: '*' }), true);
  assert.equal(isDebugEnabled('wsl', { AGY_PRISM_DEBUG: 'heatmap,wsl' }), true);
  assert.equal(isDebugEnabled('deck', { AGY_PRISM_DEBUG: 'heatmap,wsl' }), false);

  const prevEnv = process.env.AGY_PRISM_DEBUG;
  const prevErr = console.error;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    delete process.env.AGY_PRISM_DEBUG;
    debugCatch('heatmap', 'parse_db', new Error('disk busy'), 'conv-1');
    assert.equal(logged.length, 0);

    process.env.AGY_PRISM_DEBUG = 'heatmap';
    debugCatch('heatmap', 'parse_db', Object.assign(new Error('locked'), { code: 'EBUSY' }), 'conv-2');
    debugCatch('deck', 'ws_send', new Error('closed'));
    assert.equal(logged.length, 1);
    assert.match(logged[0], /\[agy-prism-ui\]\[heatmap\] parse_db \(conv-2\): \[EBUSY\] locked/);

    const stats = getDebugErrorStats();
    assert.equal(stats.total, 3);
    const hmEntry = stats.entries.find((e) => e.scope === 'heatmap' && e.op === 'parse_db');
    assert.equal(hmEntry?.count, 2);
    assert.equal(hmEntry?.lastCode, 'EBUSY');

    // Bounded LRU cap (64 unique keys max)
    resetDebugErrorStats();
    delete process.env.AGY_PRISM_DEBUG;
    for (let i = 0; i < 80; i++) {
      debugCatch('test', `op_${i}`, new Error(`err ${i}`));
    }
    const capped = getDebugErrorStats();
    assert.equal(capped.total, 80);
    assert.equal(capped.entries.length, 64);
    assert.equal(capped.entries.some((e) => e.op === 'op_0'), false);
    assert.equal(capped.entries.some((e) => e.op === 'op_79'), true);

    // Never-throws guarantee on null-prototype objects, symbols, and throwing getters
    resetDebugErrorStats();
    process.env.AGY_PRISM_DEBUG = '*';
    const throwingErr = {};
    Object.defineProperty(throwingErr, 'message', { get() { throw new Error('boom'); } });
    Object.defineProperty(throwingErr, 'code', { get() { throw new Error('boom'); } });
    throwingErr.toString = () => { throw new Error('boom'); };
    assert.doesNotThrow(() => debugCatch('test', 'null_proto', Object.create(null), Object.create(null)));
    assert.doesNotThrow(() => debugCatch('test', 'sym', Symbol('s'), Symbol('d')));
    assert.doesNotThrow(() => debugCatch('test', 'throwing', throwingErr));
    assert.equal(getDebugErrorStats().total, 3);
  } finally {
    console.error = prevErr;
    if (prevEnv === undefined) delete process.env.AGY_PRISM_DEBUG;
    else process.env.AGY_PRISM_DEBUG = prevEnv;
    resetDebugErrorStats();
  }
});

test('safe html tagged template auto-escapes values, preserves nested fragments and valid SVGs, and blocks unsafe SVGs', () => {
  const ui = createPresentation();
  const unsafe = '<script>alert("xss")</script>';
  const nested = ui.html`<b>${'safe & sound'}</b>`;
  const doc = ui.html`<div title="${unsafe}">${nested}${['a<b', ui.rawHtml('<i>ok</i>'), false, null]}</div>`;
  assert.equal(
    doc.value,
    '<div title="&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"><b>safe &amp; sound</b>a&lt;b<i>ok</i></div>',
  );

  // Valid SVG is preserved (including transform style); unsafe SVGs & trailing HTML are stripped.
  const okSvg = '<svg width="10" height="10" viewBox="0 0 10 10" style="transform: rotate(-90deg); flex-shrink: 0;"><circle cx="5" cy="5" r="4"/></svg>';
  assert.equal(ui.safeSvg(okSvg).value, okSvg);
  assert.equal(ui.safeSvg('<svg onload="alert(1)"></svg>').value, '');
  assert.equal(ui.safeSvg('<svg><script>alert(1)</script></svg>').value, '');
  assert.equal(ui.safeSvg('<svg><foreignObject><div>x</div></foreignObject></svg>').value, '');
  assert.equal(ui.safeSvg('<svg></svg><img src=x onerror=1>').value, '');
  assert.equal(ui.safeSvg('<svg style="background:url(javascript:alert(1))"></svg>').value, '');
  assert.equal(ui.safeSvg('<svg><a href="javascript:alert(1)"></a></svg>').value, '');
  assert.equal(ui.safeSvg('<div>not svg</div>').value, '');

  // setSafeHtml escapes plain strings and clears on empty content.
  let cleared = false;
  const el = {
    innerHTML: '',
    textContent: '',
    replaceChildren() { cleared = true; this.innerHTML = ''; },
  };
  ui.setSafeHtml(el, '<img onerror=1>');
  assert.equal(el.innerHTML, '&lt;img onerror=1&gt;');
  ui.setSafeHtml(el, doc);
  assert.equal(el.innerHTML, doc.value);
  ui.setSafeHtml(el, ui.rawHtml(''));
  assert.equal(cleared, true);
  assert.equal(el.innerHTML, '');
});
