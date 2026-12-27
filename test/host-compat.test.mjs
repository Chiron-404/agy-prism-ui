import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { HOST_SELECTORS, HOST_SELECTORS_VERSION, getHostSelectorsScript } from '../agy-prism-ui/sidecars/agy_prism_ui/host_selectors.mjs';
import { resolveHeatmapNavPlacement } from '../agy-prism-ui/sidecars/agy_prism_ui/deck_injector.mjs';
import { createOpticalThemeEngine } from '../agy-prism-ui/sidecars/agy_prism_ui/optical_theme.mjs';
import {
  buildSelectorProbeExpression,
  evaluateReportStatus,
  formatSelectorReport,
  inspectHostSelectors,
} from '../scripts/check-host-selectors.mjs';

function makeFixtureDoc(variant = '2.38') {
  const makeNode = (tag, { id = '', classes = [], attrs = {}, text = '', style = { display: 'flex', flexDirection: 'column' } } = {}) => ({
    tagName: tag.toUpperCase(),
    id,
    classList: { contains: (c) => classes.includes(c) },
    classes,
    attrs,
    textContent: text,
    style,
    parentElement: null,
    children: [],
    getAttribute(k) { return this.attrs[k] ?? null; },
    append(...kids) {
      for (const k of kids) {
        k.parentElement = this;
        this.children.push(k);
      }
      return this;
    },
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    matches(sel) {
      for (const part of sel.split(',').map((s) => s.trim()).filter(Boolean)) {
        if (part.startsWith('.')) {
          if (this.classes.includes(part.slice(1))) return true;
          continue;
        }
        const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(part);
        if (attrMatch) {
          const val = this.getAttribute(attrMatch[1]);
          if (attrMatch[2] !== undefined ? val === attrMatch[2] : val !== null) return true;
          continue;
        }
        if (/^a\[href="([^"]+)"\]$/.test(part)) {
          const href = /^a\[href="([^"]+)"\]$/.exec(part)[1];
          if (this.tagName === 'A' && this.getAttribute('href') === href) return true;
          continue;
        }
        if (part.toLowerCase() === this.tagName.toLowerCase()) return true;
      }
      return false;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (sel === HOST_SELECTORS.composerFooterLeft) {
            if (c.parentElement?.classes.includes('agy-composer-footer') && c.parentElement.children[0] === c && c.tagName === 'DIV') {
              out.push(c);
            }
          } else if (c.matches(sel)) {
            out.push(c);
          }
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
  });

  const body = makeNode('body');
  const shell = makeNode('div', { classes: ['agy-inset-shell'] });
  const navList = makeNode('div', { attrs: { 'data-testid': 'sidebar-navigation-items' }, style: { display: 'flex', flexDirection: 'column' } });
  const newChat = makeNode('button', { attrs: { 'data-testid': 'new-conversation-button' }, text: 'New Conversation' });
  const automations = makeNode('a', { attrs: { href: '/automations' }, text: 'Automations' });

  let pluginsAnchor;
  let pluginsRow;
  if (variant === '2.37') {
    pluginsAnchor = makeNode('a', { attrs: { href: '/customizations' }, text: 'Customizations' });
    pluginsRow = pluginsAnchor;
  } else {
    pluginsAnchor = makeNode('a', { attrs: { href: '/customizations' }, text: 'Plugins' });
    pluginsRow = makeNode('div', { style: { display: 'flex', flexDirection: 'row' } });
    pluginsRow.append(pluginsAnchor);
  }
  const convRow = makeNode('div', { attrs: { 'data-testid': 'conversation-row-sidebar', 'data-cascade-id': 'conv-1' } });
  navList.append(newChat, automations, pluginsRow, convRow);

  const composer = makeNode('div', { classes: ['surface-composer'] });
  const composerCard = makeNode('div', { classes: ['surface-composer-card'] });
  const footer = makeNode('div', { classes: ['agy-composer-footer'] });
  const footerLeft = makeNode('div');
  const permTrigger = makeNode('button', { attrs: { 'data-testid': 'permissions-selector-trigger' } });
  const cancelBtn = makeNode('button', { attrs: { 'data-testid': 'input-cancel-button' } });
  footer.append(footerLeft, permTrigger, cancelBtn);
  composerCard.append(footer);
  composer.append(composerCard);

  const queuedCard = makeNode('div', { attrs: { 'data-testid': 'queued-messages-card' } });
  const ovToggle = makeNode('button', { attrs: { 'data-testid': 'toggle-overview-panel' } });
  const ovPanel = makeNode('aside', { attrs: { 'data-testid': 'overview-panel' } });
  const response = makeNode('div', { attrs: { 'data-testid': 'agent-response' } });
  const overlaySwitch = makeNode('button', { classes: ['agy-button'], attrs: { role: 'switch' } });

  shell.append(navList, composer, queuedCard, ovToggle, ovPanel, response, overlaySwitch);
  body.append(shell);

  return {
    body,
    navList,
    pluginsAnchor,
    pluginsRow,
    footerLeft,
    doc: {
      body,
      documentElement: body,
      querySelector: (sel) => body.querySelector(sel),
      querySelectorAll: (sel) => body.querySelectorAll(sel),
    },
  };
}

test('host_selectors exports complete frozen selector registry and executes cleanly in VM', () => {
  assert.match(HOST_SELECTORS_VERSION, /^[0-9a-f]{12}$/);
  assert.equal(HOST_SELECTORS.version, HOST_SELECTORS_VERSION);
  assert.ok(getHostSelectorsScript().includes(`version !== ${JSON.stringify(HOST_SELECTORS_VERSION)}`));
  for (const key of [
    'composerFooterLeft', 'composerSurface', 'composerCard', 'permissionsTrigger',
    'cancelButton', 'queuedMessagesCard', 'overviewPanel', 'overviewToggle',
    'sidebarNavItems', 'sidebarPluginAnchors', 'conversationRow', 'newConversationBtn',
    'insetShell', 'agentResponse', 'browserHoleBody',
  ]) {
    assert.equal(typeof HOST_SELECTORS[key], 'string');
    assert.ok(HOST_SELECTORS[key].length > 0, `missing selector ${key}`);
  }

  const scope = {};
  vm.runInNewContext(getHostSelectorsScript(), scope);
  assert.equal(scope.__agyPrismHostSelectors.version, HOST_SELECTORS_VERSION);
  assert.equal(scope.__agyPrismHostSelectors.overviewToggle, HOST_SELECTORS.overviewToggle);
});

test('Antigravity 2.37 and 2.38 DOM fixtures satisfy all HOST_SELECTORS and Insights placement', () => {
  for (const variant of ['2.37', '2.38']) {
    const { doc, navList, pluginsAnchor, pluginsRow, footerLeft } = makeFixtureDoc(variant);
    assert.equal(doc.querySelector(HOST_SELECTORS.composerFooterLeft), footerLeft);
    assert.ok(doc.querySelector(HOST_SELECTORS.composerSurface));
    assert.ok(doc.querySelector(HOST_SELECTORS.composerCard));
    assert.ok(doc.querySelector(HOST_SELECTORS.permissionsTrigger));
    assert.ok(doc.querySelector(HOST_SELECTORS.cancelButton));
    assert.ok(doc.querySelector(HOST_SELECTORS.queuedMessagesCard));
    assert.ok(doc.querySelector(HOST_SELECTORS.overviewPanel));
    assert.ok(doc.querySelector(HOST_SELECTORS.overviewToggle));
    assert.ok(doc.querySelector(HOST_SELECTORS.sidebarNavItems));
    assert.ok(doc.querySelector(HOST_SELECTORS.conversationRow));
    assert.ok(doc.querySelector(HOST_SELECTORS.newConversationBtn));
    assert.ok(doc.querySelector(HOST_SELECTORS.insetShell));
    assert.ok(doc.querySelector(HOST_SELECTORS.agentResponse));

    const placed = resolveHeatmapNavPlacement(doc, (el) => el.style);
    assert.equal(placed.cust, pluginsAnchor);
    assert.equal(placed.navParent, navList);
    assert.equal(placed.anchorRow, pluginsRow);
  }

  const css = createOpticalThemeEngine().buildCss();
  assert.ok(css.includes('.agy-button:not([role="switch"])'));
});

test('check-host-selectors probes HOST_SELECTORS via mock CDP and formats missing/optional/ok states', async () => {
  const { doc } = makeFixtureDoc('2.38');
  const expr = buildSelectorProbeExpression(HOST_SELECTORS);
  const vmResult = vm.runInNewContext(expr, {
    document: { ...doc, title: 'Antigravity' },
    location: { href: 'http://127.0.0.1:12345/c/test', pathname: '/c/test' },
  });
  assert.equal(vmResult.title, 'Antigravity');
  assert.equal(vmResult.results.composerFooterLeft.count, 1);
  assert.equal(vmResult.results.sidebarNavItems.count, 1);
  assert.equal(vmResult.results.browserHoleBody.count, 0);

  class MockWs {
    constructor(url) {
      this.url = url;
      queueMicrotask(() => this.onopen?.());
    }
    send(raw) {
      const msg = JSON.parse(raw);
      const value = vm.runInNewContext(msg.params.expression, {
        document: { ...doc, title: 'Antigravity' },
        location: { href: 'http://127.0.0.1:12345/c/test', pathname: '/c/test' },
      });
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id: msg.id, result: { result: { value } } }) }));
    }
    close() {}
  }

  const report = await inspectHostSelectors({
    portFile: '/mock/DevToolsActivePort',
    readFileImpl: () => '9222\n/devtools/browser/abc\n',
    fetchImpl: async () => ({
      ok: true,
      json: async () => [{ id: 'p1', type: 'page', title: 'Antigravity', url: 'http://127.0.0.1:12345/c/test', webSocketDebuggerUrl: 'ws://mock/p1' }],
    }),
    WebSocketImpl: MockWs,
  });

  assert.equal(report.version, HOST_SELECTORS_VERSION);
  assert.equal(report.port, 9222);
  assert.equal(report.targets.length, 1);
  const formatted = formatSelectorReport(report);
  assert.ok(formatted.includes('All core structural selectors matched.'));
  assert.ok(formatted.includes('0 (opt)'));
  assert.equal(evaluateReportStatus(report).exitCode, 0);

  // Missing core selector is explicitly reported as MISSING and exits non-zero.
  const brokenReport = {
    ...report,
    targets: [{
      ...report.targets[0],
      results: {
        ...report.targets[0].results,
        composerFooterLeft: { selector: HOST_SELECTORS.composerFooterLeft, count: 0, sample: '', error: null },
      },
    }],
  };
  const brokenText = formatSelectorReport(brokenReport);
  assert.ok(brokenText.includes('MISSING'));
  assert.ok(brokenText.includes('composerFooterLeft'));
  assert.equal(evaluateReportStatus(brokenReport).exitCode, 2);

  // Empty targets and null CDP probe results must never report success.
  assert.equal(evaluateReportStatus({ ...report, targets: [] }).exitCode, 2);
  class NullProbeWs {
    constructor() { queueMicrotask(() => this.onopen?.()); }
    send(raw) {
      const msg = JSON.parse(raw);
      queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id: msg.id, result: { result: { value: null } } }) }));
    }
    close() {}
  }
  const nullProbeReport = await inspectHostSelectors({
    portFile: '/mock/DevToolsActivePort',
    readFileImpl: () => '9222\n',
    fetchImpl: async () => ({
      ok: true,
      json: async () => [{ id: 'p1', type: 'page', title: 'Antigravity', url: 'http://127.0.0.1:12345/', webSocketDebuggerUrl: 'ws://mock/p1' }],
    }),
    WebSocketImpl: NullProbeWs,
  });
  assert.ok(nullProbeReport.targets[0].error);
  assert.equal(evaluateReportStatus(nullProbeReport).exitCode, 2);
  assert.ok(formatSelectorReport(nullProbeReport).includes('ERROR:'));
});
