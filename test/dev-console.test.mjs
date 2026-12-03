import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { createDevStore } from '../agy-prism-ui/sidecars/agy_prism_ui/dev_config.mjs';
import { createExtensionManager, DEV_CONSOLE_I18N, sanitizeDiagnostics } from '../agy-prism-ui/sidecars/agy_prism_ui/dev_console.mjs';
import { UI_HTML } from '../agy-prism-ui/sidecars/agy_prism_ui/server.mjs';

test('DEV_CONSOLE_I18N maintains 100% key parity across en, zh-CN, zh-TW, and ja', () => {
  const baseKeys = Object.keys(DEV_CONSOLE_I18N.en).sort();
  for (const loc of ['en', 'zh-CN', 'zh-TW', 'ja']) {
    assert.ok(DEV_CONSOLE_I18N[loc], `missing locale ${loc}`);
    assert.deepEqual(Object.keys(DEV_CONSOLE_I18N[loc]).sort(), baseKeys, `key mismatch for ${loc}`);
    for (const k of baseKeys) {
      assert.equal(typeof DEV_CONSOLE_I18N[loc][k], 'string');
      assert.ok(DEV_CONSOLE_I18N[loc][k].length > 0, `empty translation ${loc}.${k}`);
    }
  }
});

test('createExtensionManager scans, filters, toggles, generates samples, and detects payload hash changes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-ext-mgr-'));
  const extDir = join(dir, 'extensions');
  try {
    const devStore = createDevStore(join(dir, 'dev_config.json'), join(dir, 'custom.css'));
    const mgr = createExtensionManager(extDir, devStore);

    assert.deepEqual(mgr.listFiles(), { dir: extDir, exists: false, files: [] });

    const sample1 = mgr.createSampleExtension();
    assert.equal(sample1.ok, true);
    assert.equal(sample1.created, true);
    assert.equal(sample1.name, 'hello-lens.js');
    assert.ok(readFileSync(sample1.path, 'utf8').includes('registerLens'));

    const sample2 = mgr.createSampleExtension();
    assert.equal(sample2.created, false);

    // Unsafe filename & oversized file filtering
    writeFileSync(join(extDir, 'bad name!.js'), 'console.log(1);');
    writeFileSync(join(extDir, 'huge.js'), 'x'.repeat(70000));

    const listing = mgr.listFiles();
    assert.equal(listing.exists, true);
    assert.equal(listing.files.length, 3);
    assert.equal(listing.files.find(f => f.name === 'hello-lens.js').enabled, true);
    assert.equal(listing.files.find(f => f.name === 'bad name!.js').skippedReason, 'invalid_name');
    assert.equal(listing.files.find(f => f.name === 'huge.js').skippedReason, 'too_large');

    const p1 = mgr.buildPayload(devStore.readConfig(), 0);
    assert.equal(p1.enabled, true);
    assert.equal(p1.scripts.length, 1);

    const toggled = mgr.toggleExtension('hello-lens.js', false);
    assert.equal(toggled.ok, true);
    const p2 = mgr.buildPayload(devStore.readConfig(), 0);
    assert.equal(p2.scripts.length, 0);
    assert.notEqual(p2.hash, p1.hash);

    mgr.toggleExtension('hello-lens.js', true);
    const p3 = mgr.buildPayload(devStore.readConfig(), 1);
    assert.equal(p3.scripts.length, 1);
    assert.notEqual(p3.hash, p1.hash);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sanitizeDiagnostics strips secrets and replaces home paths', () => {
  const home = homedir();
  const res = sanitizeDiagnostics({
    path: join(home, '.gemini', 'config'),
    token: 'secret-tok',
    csrf_token: 'abc',
    nested: { authorization: 'Bearer 123', ok: 'fine' },
  });
  assert.equal(res.path.startsWith('~'), true);
  assert.equal(res.path.includes(home), false);
  assert.equal('token' in res, false);
  assert.equal('csrf_token' in res, false);
  assert.equal('authorization' in res.nested, false);
  assert.equal(res.nested.ok, 'fine');
});

test('UI_HTML renders 3-tab Dev Console with 4 modules and valid inline JS', () => {
  for (const id of ['sidebar-tab-stats', 'sidebar-tab-settings', 'sidebar-tab-dev', 'sidebar-dev']) {
    assert.ok(UI_HTML.includes(`id="${id}"`), `missing ${id}`);
  }
  for (const attr of ['data-dev-runtime', 'data-dev-extensions', 'data-dev-inspector', 'data-dev-panel']) {
    assert.ok(UI_HTML.includes(attr), `missing ${attr}`);
  }
  const scriptStart = UI_HTML.indexOf('<script>');
  const scriptEnd = UI_HTML.lastIndexOf('</script>');
  assert.ok(scriptStart > 0 && scriptEnd > scriptStart);
  const js = UI_HTML.slice(scriptStart + '<script>'.length, scriptEnd);
  assert.doesNotThrow(() => new vm.Script(js));
});
