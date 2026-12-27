// Optional real-browser checks; runtime and node:test tests stay dependency-free.
// node test/browser-regressions.mjs [path to playwright module] [browser channel]
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UI_HTML, UI_VERSION } from '../agy-prism-ui/sidecars/agy_prism_ui/server.mjs';
import { DEFAULT_SETTINGS } from '../agy-prism-ui/sidecars/agy_prism_ui/settings.mjs';
import { buildRuntimeBundle, startDeckInjector } from '../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs';

const { chromium } = createRequire(import.meta.url)(process.argv[2] || 'playwright');
const launch = { headless: true, ...(process.argv[3] ? { channel: process.argv[3] } : {}) };
const owner = 1234;
const apply = (page, data) => page.evaluate(({ data, owner }) => globalThis.__agyPrismDeck.apply(data, location.pathname, owner), { data, owner });
const snapshot = () => ({
  uiVersion: UI_VERSION,
  contextTokens: 128000, maxContextTokens: 256000, cachedIn: 100000,
  turn0Tokens: 20000, totalOutputTokens: 24000, totalThinkingTokens: 12000,
  lastStepEpochMs: Date.now(),
  generation: { requestIndex: 4, tps: 100, output: 400, ttft: 1, streaming: 3, duration: 4 },
  turnSpeed: { userStepIndex: 20, generation: { requestIndex: 4, tps: 100 }, hasActiveStep: false, completedAtMs: Date.now() },
  prefs: { ...DEFAULT_SETTINGS, showSpeed: false },
  quotaGroups: [{ displayName: 'Gemini Models', buckets: [{ window: '5h', remainingFraction: .58 }, { window: 'weekly', remainingFraction: .55 }] }],
});

await test('Sidebar clears empty or missing quotas and renders a later fresh snapshot', async t => {
  const browser = await chromium.launch(launch);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const data = snapshot();
  await page.route('http://agy.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/context') return route.fulfill({ json: data });
    if (path === '/preload.js') return route.fulfill({ body: '' });
    return route.fulfill({ contentType: 'text/html', body: UI_HTML });
  });
  await page.goto('http://agy.test/');
  await page.waitForFunction(() => document.querySelectorAll('#quota-root .quota-group').length === 1);
  const quotas = data.quotaGroups;
  for (const empty of [[], null]) {
    data.quotaGroups = empty;
    await page.waitForFunction(() => document.getElementById('quota-root').childElementCount === 0, null, { timeout: 3000 });
    assert.equal(await page.locator('#quota-root').textContent(), '');
    data.quotaGroups = quotas;
    await page.waitForFunction(() => document.querySelectorAll('#quota-root .quota-group').length === 1);
  }
  assert.deepEqual(errors, []);
});

await test('Footer reveals and wider speed values never overlap the native controls', async t => {
  const browser = await chromium.launch(launch);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setContent(`<style>
    *{box-sizing:border-box}:root{--foreground:#eee;--muted-foreground:#aaa;--background:#141414;--card:#222;--border:#444}
    body{margin:16px;font:13px Arial}.agy-composer-footer{display:flex;align-items:center;gap:4px;padding:2px;position:absolute;bottom:40px}
    .footer-left{display:flex;align-items:center;flex:1;min-width:0}.model{display:flex;white-space:nowrap}
    .right{display:flex;align-items:center;gap:2px;flex-shrink:0}button{font:inherit;white-space:nowrap}
    [data-testid=permissions-selector-trigger]{display:flex;align-items:center;gap:4px;padding:6px;border:0;height:28px}
    [data-testid=permissions-selector-trigger] svg{width:14px;height:14px;flex-shrink:0}
    </style><div class="agy-composer-footer"><div class="footer-left"><button>+</button><div class="model"><button>Gemini 4 Argon Medium</button></div></div><div class="right"><button data-testid="permissions-selector-trigger"><svg></svg><span>Turbo</span><svg></svg></button><button>Send</button></div></div>`);
  await page.evaluate(buildRuntimeBundle(owner).code);
  const samples = () => page.evaluate(async () => {
    const gaps = [];
    for (let i = 0; i < 18; i++) {
      await new Promise(requestAnimationFrame);
      const strip = document.getElementById('agy-prism-host').shadowRoot.getElementById('deck-metrics-strip');
      const bounds = strip.getBoundingClientRect(), controls = document.querySelector('.right').getBoundingClientRect();
      if (bounds.width > 0) gaps.push(bounds.right - controls.left);
    }
    return gaps;
  });
  for (const width of [260, 300, 340, 380, 420, 460, 500, 540, 580]) {
    await page.locator('.agy-composer-footer').evaluate((element, value) => element.style.width = value + 'px', width);
    const data = snapshot();
    await apply(page, data);
    await page.waitForTimeout(250);
    data.prefs.showSpeed = true;
    await apply(page, data);
    assert.ok((await samples()).every(overlap => overlap <= 1), `Speed reveal overlaps at ${width}px`);
    data.turnSpeed.generation.tps = 10000;
    await apply(page, data);
    assert.ok((await samples()).every(overlap => overlap <= 1), `Wider text overlaps at ${width}px`);
  }
  assert.deepEqual(errors, []);
});

await test('Pinned popovers fit a narrower clipping container and regain their width when it grows', async t => {
  const browser = await chromium.launch(launch);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  await page.setContent(`<style>
    body{font:13px Arial}#clipper{width:400px;overflow:hidden;position:absolute;bottom:50px;left:100px;padding-top:330px}
    .agy-composer-footer{display:flex;align-items:center;gap:4px}.footer-left{display:flex;align-items:center;flex:1;min-width:0}
    </style><div id="clipper"><div class="agy-composer-footer"><div class="footer-left"><button>Gemini</button></div><button>Send</button></div></div>`);
  await page.evaluate(buildRuntimeBundle(owner).code);
  const data = snapshot();
  data.prefs = { ...data.prefs, panelLayout: 'matched', quotaIndicator: 'bar', resetFormat: 'localized' };
  data.quotaGroups[0].buckets[0].resetTime = new Date(Date.now() + 5 * 86400000 + 3 * 3600000).toISOString();
  data.requestError = { kind: 'rate_limited', diagnostic: 'Too many requests: ' + 'x'.repeat(110) };
  assert.equal(await apply(page, data), true);
  const clipper = page.locator('#clipper');
  for (const name of ['Ctx', 'Quota', 'Error']) {
    const group = page.locator(`#agy-prism-host [data-el="grp${name}"]`);
    const panel = group.locator('.dk-pop');
    await group.locator('.dk-pill').click();
    const wide = await panel.boundingBox();
    assert.ok(wide.width >= 228);
    await clipper.evaluate(el => { el.style.width = '210px'; });
    await page.waitForFunction(name => {
      const root = document.getElementById('agy-prism-host').shadowRoot;
      const pop = root.querySelector(`[data-el="grp${name}"] .dk-pop`);
      const { left, right } = document.getElementById('clipper').getBoundingClientRect();
      const bounds = pop.getBoundingClientRect();
      return bounds.width > 0 && bounds.left >= left + 3 && bounds.right <= right - 3;
    }, name, { timeout: 2500 });
    assert.equal(await group.getAttribute('data-pinned'), 'true');
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `${name} content fits the constrained panel`);
    await clipper.evaluate(el => { el.style.width = '400px'; });
    await page.waitForFunction(({ name, width }) => {
      const root = document.getElementById('agy-prism-host').shadowRoot;
      return Math.abs(root.querySelector(`[data-el="grp${name}"] .dk-pop`).getBoundingClientRect().width - width) <= 1;
    }, { name, width: wide.width }, { timeout: 2500 });
    await page.keyboard.press('Escape');
  }
});

await test('A newer injector takes over the same bundle and rejects an in-flight write from the old owner', async t => {
  const browser = await chromium.launch(launch);
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setContent('<div class="agy-composer-footer" style="display:flex;width:600px"><div style="display:flex;flex:1"><button>Gemini</button></div><button>Send</button></div>');

  const directory = mkdtempSync(join(tmpdir(), 'agy-cdp-takeover-'));
  const portFile = join(directory, 'port');
  writeFileSync(portFile, '12345\n');
  const originals = { fetch: globalThis.fetch, WebSocket: globalThis.WebSocket };
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ id: 'page', type: 'page', url: 'http://127.0.0.1:12345/', webSocketDebuggerUrl: 'ws://mock' }] });
  globalThis.WebSocket = class {
    constructor() { queueMicrotask(() => { this.readyState = 1; this.onopen?.(); }); }
    async send(raw) {
      const { id, params: { expression } } = JSON.parse(raw);
      let value;
      try { value = await page.evaluate(expression); } catch {}
      this.onmessage?.({ data: JSON.stringify({ id, result: { result: { value } } }) });
    }
    close() { this.readyState = 3; this.onclose?.(); }
  };
  const data = contextTokens => ({ ...snapshot(), contextTokens, maxContextTokens: 1000 });
  const waiting = Promise.withResolvers();
  const release = Promise.withResolvers();
  let startedRace = false, superseded = false;
  const old = startDeckInjector(async () => {
    if (!startedRace) return data(100);
    waiting.resolve();
    await release.promise;
    return data(200);
  }, { portFile, instanceTs: owner, onSuperseded: () => { superseded = true; } });
  const newer = startDeckInjector(async () => data(800), { portFile, instanceTs: owner + 1 });
  try {
    await old.tick();
    const pill = page.locator('#agy-prism-host [data-k="pillCtx"]');
    assert.equal(await pill.textContent(), '10%');
    startedRace = true;
    const oldTick = old.tick();
    await waiting.promise;
    await newer.tick();
    assert.equal(await pill.textContent(), '80%');
    assert.equal(await page.evaluate(() => globalThis.__agyPrismDeck.owner), owner + 1);
    release.resolve();
    await oldTick;
    assert.equal(superseded, true);
    assert.equal(await pill.textContent(), '80%');
  } finally {
    release.resolve();
    await old.stop();
    await newer.stop();
    Object.assign(globalThis, originals);
    rmSync(directory, { recursive: true, force: true });
  }
});

await test('Lifecycle mount -> refresh -> remove host leaves zero leaked timers, observers, and global listeners', async t => {
  const browser = await chromium.launch(launch);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.setContent(`
    <div class="agy-inset-shell">
      <div>
        <aside>
          <div data-testid="sidebar-navigation-items" style="display:flex;flex-direction:column">
            <button data-testid="new-conversation-button">New Conversation</button>
            <a href="/plugins">Plugins</a>
          </div>
        </aside>
        <main>
          <div class="surface-composer">
            <div class="surface-composer-card">
              <div class="agy-composer-footer" style="display:flex;width:600px">
                <div style="display:flex;flex:1"><button>Gemini</button></div>
                <button>Send</button>
              </div>
            </div>
          </div>
        </main>
        <div class="agy-sheet"></div>
        <aside data-testid="overview-panel">
          <div>Header</div>
          <div></div>
        </aside>
      </div>
    </div>
  `);

  // Install tracker directly in the loaded document before injecting the runtime bundle
  // (page.addInitScript does not fire on page.setContent's document.open/write/close).
  await page.evaluate(() => {
    const tracker = {
      intervals: new Set(),
      timeouts: new Set(),
      rafs: new Set(),
      mutationObservers: new Set(),
      resizeObservers: new Set(),
    };
    const trackedRecords = new Map();
    globalThis.__agyLeakTracker = tracker;

    const origSetInterval = window.setInterval.bind(window);
    const origClearInterval = window.clearInterval.bind(window);
    window.setInterval = (...args) => {
      const id = origSetInterval(...args);
      tracker.intervals.add(id);
      return id;
    };
    window.clearInterval = (id) => {
      tracker.intervals.delete(id);
      return origClearInterval(id);
    };

    const origSetTimeout = window.setTimeout.bind(window);
    const origClearTimeout = window.clearTimeout.bind(window);
    window.setTimeout = (fn, delay, ...rest) => {
      let id;
      id = origSetTimeout((...cbArgs) => {
        tracker.timeouts.delete(id);
        return typeof fn === 'function' ? fn(...cbArgs) : undefined;
      }, delay, ...rest);
      tracker.timeouts.add(id);
      return id;
    };
    window.clearTimeout = (id) => {
      tracker.timeouts.delete(id);
      return origClearTimeout(id);
    };

    const origRaf = window.requestAnimationFrame.bind(window);
    const origCancelRaf = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      let id;
      id = origRaf((ts) => {
        tracker.rafs.delete(id);
        return cb(ts);
      });
      tracker.rafs.add(id);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      tracker.rafs.delete(id);
      return origCancelRaf(id);
    };

    const OrigMO = window.MutationObserver;
    window.MutationObserver = class TrackedMutationObserver extends OrigMO {
      observe(...args) {
        tracker.mutationObservers.add(this);
        return super.observe(...args);
      }
      disconnect() {
        tracker.mutationObservers.delete(this);
        return super.disconnect();
      }
    };

    const OrigRO = window.ResizeObserver;
    if (OrigRO) {
      window.ResizeObserver = class TrackedResizeObserver extends OrigRO {
        observe(...args) {
          tracker.resizeObservers.add(this);
          return super.observe(...args);
        }
        disconnect() {
          tracker.resizeObservers.delete(this);
          return super.disconnect();
        }
      };
    }

    const origAdd = EventTarget.prototype.addEventListener;
    const origRemove = EventTarget.prototype.removeEventListener;
    const keyOf = (target, type, opts) => {
      const cap = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
      return `${target === window ? 'win' : target === document ? 'doc' : 'other'}:${type}:${cap}`;
    };
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      if ((this === document || this === window) && typeof fn === 'function') {
        const k = keyOf(this, type, opts);
        if (!trackedRecords.has(k)) trackedRecords.set(k, new Set());
        trackedRecords.get(k).add(fn);
      }
      return origAdd.call(this, type, fn, opts);
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      if ((this === document || this === window) && typeof fn === 'function') {
        const k = keyOf(this, type, opts);
        trackedRecords.get(k)?.delete(fn);
      }
      return origRemove.call(this, type, fn, opts);
    };
    tracker.snapshot = () => {
      let listenerCount = 0;
      for (const set of trackedRecords.values()) listenerCount += set.size;
      return {
        intervals: tracker.intervals.size,
        timeouts: tracker.timeouts.size,
        rafs: tracker.rafs.size,
        mutationObservers: tracker.mutationObservers.size,
        resizeObservers: tracker.resizeObservers.size,
        globalListeners: listenerCount,
      };
    };
  });

  // 1. Mount runtime bundle and verify all shadow hosts render real content
  await page.evaluate(buildRuntimeBundle(owner).code);
  const baseData = snapshot();
  assert.equal(await apply(page, baseData), true);
  await page.evaluate(({ owner }) => {
    globalThis.__agyPrismDeck.applyOptical(
      { opticalLightTheme: 'crystal', opticalDarkTheme: 'obsidian', opticalPrismRim: true, opticalGlass: true, opticalMotion: true, opticalCodeTools: true },
      owner,
    );
    globalThis.__agyPrismDeck.applyHeatmap(
      { generatedAt: 1, sources: { all: { totals: { totalTokens: 1000 }, activity: { currentStreak: 1, activeDays: 1 }, weeks52: { days: [{ d: '2026-12-27', t: 1000, i: 400, c: 400, o: 200, n: 1, l: 2 }] } } } },
      owner,
    );
  }, { owner });

  assert.equal(await page.locator('#agy-prism-host [data-k="pillCtx"]').textContent(), '50%');
  assert.equal(await page.locator('#agy-overview-telemetry-host #ov-telemetry-wrap').count(), 1);
  assert.equal(await page.locator('#agy-heatmap-home-host .hm-home-card').count(), 1);

  // 2. Refresh payload and exercise interactive popover pin + Overview expansion
  const refreshed = { ...baseData, contextTokens: 180000, lastStepEpochMs: Date.now() };
  assert.equal(await apply(page, refreshed), true);
  assert.equal(await page.locator('#agy-prism-host [data-k="pillCtx"]').textContent(), '70%');

  await page.locator('#agy-prism-host [data-el="grpCtx"] .dk-pill').click();
  assert.equal(await page.locator('#agy-prism-host [data-el="grpCtx"]').getAttribute('data-pinned'), 'true');
  await page.locator('#agy-overview-telemetry-host #ov-toggle-btn').click();
  assert.equal(await page.locator('#agy-overview-telemetry-host #ov-toggle-btn').getAttribute('aria-expanded'), 'true');

  const mountedCounts = await page.evaluate(() => globalThis.__agyLeakTracker.snapshot());
  assert.ok(mountedCounts.intervals >= 1, 'expected active runtime interval while mounted');
  assert.ok(mountedCounts.mutationObservers >= 1, 'expected active MutationObserver while mounted');
  assert.ok(mountedCounts.resizeObservers >= 1, 'expected active ResizeObserver while mounted');
  assert.ok(mountedCounts.globalListeners >= 1, 'expected active document/window listeners while mounted');

  // 3a. Remove hosts first and verify detached home/popover self-cleanup drops listeners
  await page.evaluate(() => {
    document.getElementById('agy-heatmap-home-host')?.remove();
    document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: 10, clientY: 10 }));
  });
  const afterDetachedHome = await page.evaluate(() => globalThis.__agyLeakTracker.snapshot());
  assert.ok(
    afterDetachedHome.globalListeners < mountedCounts.globalListeners,
    `detached home host should release its document listeners (${afterDetachedHome.globalListeners} vs ${mountedCounts.globalListeners})`,
  );

  // 3b. Remove remaining hosts and run explicit runtime dispose
  await page.evaluate(() => {
    document.getElementById('agy-prism-host')?.remove();
    document.getElementById('agy-heatmap-page-host')?.remove();
    document.getElementById('agy-overview-telemetry-host')?.remove();
    globalThis.__agyPrismDeck?.dispose?.();
  });
  await page.waitForTimeout(320);

  const afterCounts = await page.evaluate(() => globalThis.__agyLeakTracker.snapshot());
  assert.equal(afterCounts.intervals, 0, `leaked intervals: ${JSON.stringify(afterCounts)}`);
  assert.equal(afterCounts.timeouts, 0, `leaked timeouts: ${JSON.stringify(afterCounts)}`);
  assert.equal(afterCounts.rafs, 0, `leaked rAFs: ${JSON.stringify(afterCounts)}`);
  assert.equal(afterCounts.mutationObservers, 0, `leaked MutationObservers: ${JSON.stringify(afterCounts)}`);
  assert.equal(afterCounts.resizeObservers, 0, `leaked ResizeObservers: ${JSON.stringify(afterCounts)}`);
  assert.equal(afterCounts.globalListeners, 0, `leaked global listeners: ${JSON.stringify(afterCounts)}`);
  assert.deepEqual(errors, []);
});
