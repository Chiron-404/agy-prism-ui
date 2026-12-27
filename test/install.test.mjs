import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const script = fileURLToPath(new URL('../scripts/manage-plugin.ps1', import.meta.url));
const shippedManifest = new URL('../agy-prism-ui/sidecars/agy_prism_ui/sidecar.json', import.meta.url);
function runInstaller(action, plugins, profile) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Action', action, '-PluginsDirectory', plugins], {
    env: { ...process.env, USERPROFILE: profile, APPDATA: join(profile, 'AppData', 'Roaming') },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout;
}

test('Windows install/update/uninstall syncs plugin files and keeps preferences', { skip: process.platform !== 'win32' }, t => {
  const root = mkdtempSync(join(tmpdir(), 'agy installer '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plugins = join(root, '.gemini', 'config', 'plugins');
  const settingsDirectory = join(root, '.gemini', 'config', 'agy-prism-ui');
  mkdirSync(settingsDirectory, { recursive: true });
  const settingsFile = join(settingsDirectory, 'settings.json');
  writeFileSync(settingsFile, '{"language":"zh-CN"}');
  const destination = join(plugins, 'agy-prism-ui');
  const run = action => runInstaller(action, plugins, root);
  run('install');
  assert.ok(existsSync(join(destination, 'plugin.json')));
  assert.ok(existsSync(join(destination, 'sidecars', 'agy_prism_ui', 'reload.mjs')));
  for (const sub of ['views/sidebar_view.mjs', 'ui/locales.mjs', 'optical/styles.mjs', 'heatmap_ui/styles.mjs', 'deck/lens_styles.mjs']) {
    assert.ok(existsSync(join(destination, 'sidecars', 'agy_prism_ui', ...sub.split('/'))), `installed nested module: ${sub}`);
  }
  assert.equal(existsSync(join(destination, '.update-in-progress')), false);
  const serverFile = join(destination, 'sidecars', 'agy_prism_ui', 'server.mjs');
  writeFileSync(serverFile, '// outdated installed code');
  writeFileSync(join(destination, 'stale-file.txt'), 'left over from an old version');
  run('install');
  assert.equal(readFileSync(serverFile, 'utf8'), readFileSync(new URL('../agy-prism-ui/sidecars/agy_prism_ui/server.mjs', import.meta.url), 'utf8'));
  assert.equal(existsSync(join(destination, 'stale-file.txt')), false);
  assert.equal(existsSync(join(destination, '.update-in-progress')), false);
  run('uninstall');
  assert.equal(existsSync(destination), false);
  assert.equal(readFileSync(settingsFile, 'utf8'), '{"language":"zh-CN"}');
  run('uninstall');
});

test('Windows installer bypasses the wrapper only for non-ASCII executable paths', { skip: process.platform !== 'win32' }, t => {
  const profile = mkdtempSync(join(tmpdir(), '小生 Test '));
  t.after(() => rmSync(profile, { recursive: true, force: true }));
  const plugins = join(profile, '.gemini', 'config', 'plugins');
  const installed = join(plugins, 'agy-prism-ui', 'sidecars', 'agy_prism_ui', 'sidecar.json');
  const bin = join(profile, 'AppData', 'Roaming', 'Antigravity', 'bin');
  const wrapper = join(bin, 'agy-node.cmd');
  const exe = join(profile, 'Antigravity.exe');
  const sdk = join(profile, '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk');
  const loader = join(sdk, 'register_loader.js');
  mkdirSync(bin, { recursive: true });
  writeFileSync(exe, '');
  const original = readFileSync(shippedManifest, 'utf8');
  const install = () => runInstaller('install', plugins, profile);
  const setWrapper = path => writeFileSync(wrapper, '@echo off\nset ELECTRON_RUN_AS_NODE=1\n"' + path + '" %*\n');

  setWrapper(exe);
  assert.match(install(), /SDK loader not found.*register_loader\.js; keeping the default node command/);
  assert.equal(readFileSync(installed, 'utf8'), original);
  mkdirSync(sdk, { recursive: true });
  writeFileSync(loader, '');
  install();
  const manifest = JSON.parse(readFileSync(installed, 'utf8'));
  const defaults = JSON.parse(original);
  assert.equal(manifest.command, exe);
  assert.equal(manifest.env.ELECTRON_RUN_AS_NODE, '1');
  assert.ok(manifest.args[0].startsWith('--import=file:'));
  assert.equal(fileURLToPath(manifest.args[0].slice('--import='.length)), loader);
  assert.deepEqual(manifest.args.slice(1), defaults.args);
  assert.deepEqual(manifest.ui_config, defaults.ui_config);

  // Moving to an ASCII install path must undo the previous override on update.
  setWrapper('C:\\Program Files\\Antigravity\\Antigravity.exe');
  install();
  assert.equal(readFileSync(installed, 'utf8'), original);

  writeFileSync(wrapper, '@echo off\nunknown format\n');
  assert.match(install(), /Could not identify Antigravity\.exe/);
  assert.equal(readFileSync(installed, 'utf8'), original);
  rmSync(wrapper);
  assert.match(install(), /Could not read agy-node\.cmd/);
  assert.equal(readFileSync(installed, 'utf8'), original);
  assert.equal(readFileSync(shippedManifest, 'utf8'), original);
});

test('Windows uninstaller refuses to delete repository plugin source directory', { skip: process.platform !== 'win32' }, t => {
  const root = mkdtempSync(join(tmpdir(), 'agy-uninstall-guard-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scriptsDir = join(root, 'scripts');
  const srcDir = join(root, 'agy-prism-ui');
  mkdirSync(scriptsDir, { recursive: true });
  mkdirSync(srcDir, { recursive: true });
  const copiedScript = join(scriptsDir, 'manage-plugin.ps1');
  const manifestFile = join(srcDir, 'plugin.json');
  writeFileSync(copiedScript, readFileSync(script));
  writeFileSync(manifestFile, '{"id":"agy-prism-ui"}');

  const res = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', copiedScript, '-Action', 'uninstall', '-PluginsDirectory', root], {
    encoding: 'utf8',
  });
  assert.notEqual(res.status, 0);
  assert.equal(existsSync(manifestFile), true);
});

test('Windows installer -SyncWsl updates only already-installed WSL distros and keeps clean node sidecar manifest', { skip: process.platform !== 'win32' }, t => {
  const root = mkdtempSync(join(tmpdir(), '小生 wsl-sync '));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  const plugins = join(root, '.gemini', 'config', 'plugins');
  const fakeWslShare = join(root, 'fake-wsl-share');
  const ubuntuPlugin = join(fakeWslShare, 'Ubuntu-24.04', 'home', 'alice', '.gemini', 'config', 'plugins', 'agy-prism-ui');
  const ubuntuSettings = join(fakeWslShare, 'Ubuntu-24.04', 'home', 'alice', '.gemini', 'config', 'agy-prism-ui', 'settings.json');
  const debianHome = join(fakeWslShare, 'Debian', 'home', 'bob');
  mkdirSync(ubuntuPlugin, { recursive: true });
  mkdirSync(join(fakeWslShare, 'Ubuntu-24.04', 'home', 'alice', '.gemini', 'config', 'agy-prism-ui'), { recursive: true });
  mkdirSync(debianHome, { recursive: true });
  writeFileSync(join(ubuntuPlugin, 'plugin.json'), '{"id":"agy-prism-ui","version":"2.2.0"}');
  writeFileSync(join(ubuntuPlugin, 'stale.txt'), 'old');
  writeFileSync(ubuntuSettings, '{"language":"ja"}');

  // Even when Windows triggers non-ASCII Antigravity.exe override, WSL sync must keep shipped node manifest.
  const bin = join(root, 'AppData', 'Roaming', 'Antigravity', 'bin');
  const sdk = join(root, '.gemini', 'antigravity', 'lib', 'node_modules', 'sidecar_sdk');
  const exe = join(root, 'Antigravity.exe');
  mkdirSync(bin, { recursive: true });
  mkdirSync(sdk, { recursive: true });
  writeFileSync(exe, '');
  writeFileSync(join(sdk, 'register_loader.js'), '');
  writeFileSync(join(bin, 'agy-node.cmd'), `@echo off\n"${exe}" %*\n`);

  const runSync = (action) => {
    const res = spawnSync('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script,
      '-Action', action, '-PluginsDirectory', plugins,
      '-SyncWsl', '-WslShareRoot', fakeWslShare, '-WslDistros', 'Ubuntu-24.04,Debian',
    ], {
      env: { ...process.env, USERPROFILE: root, APPDATA: join(root, 'AppData', 'Roaming') },
      encoding: 'utf8',
    });
    assert.equal(res.status, 0, res.stdout + res.stderr);
    return res.stdout;
  };

  const outInstall = runSync('install');
  assert.match(outInstall, /Synced Agy Prism UI to WSL \(Ubuntu-24\.04\)/);
  assert.equal(existsSync(join(ubuntuPlugin, 'stale.txt')), false);
  assert.equal(existsSync(join(ubuntuPlugin, '.update-in-progress')), false);
  assert.equal(
    readFileSync(join(ubuntuPlugin, 'sidecars', 'agy_prism_ui', 'sidecar.json'), 'utf8'),
    readFileSync(shippedManifest, 'utf8'),
    'WSL sidecar.json must keep clean node command',
  );
  assert.equal(
    existsSync(join(debianHome, '.gemini', 'config', 'plugins', 'agy-prism-ui')),
    false,
    'must not create new installation in distro without existing plugin',
  );

  const outUninstall = runSync('uninstall');
  assert.match(outUninstall, /Removed Agy Prism UI from WSL \(Ubuntu-24\.04\)/);
  assert.equal(existsSync(ubuntuPlugin), false);
  assert.equal(readFileSync(ubuntuSettings, 'utf8'), '{"language":"ja"}', 'WSL preferences must be preserved on uninstall');

  // Verify PowerShell 5.1 NUL/BOM distro-list parsing directly (guards Replace(char,char) crash)
  const parseRes = spawnSync('powershell.exe', [
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
    `$src = Get-Content -LiteralPath '${script.replace(/'/g, "''")}' -Raw -Encoding UTF8; ` +
    `$m = [regex]::Match($src, '(?ms)function ConvertFrom-WslDistroListOutput\\b.*?^\\}'); ` +
    `Invoke-Expression $m.Value; ` +
    `$lines = @(([string]([char]0xFEFF) + 'U' + [char]0 + 'b' + [char]0 + 'u' + [char]0 + 'n' + [char]0 + 't' + [char]0 + 'u' + [char]0 + '-24.04'), 'docker-desktop', 'Debian', 'ubuntu-24.04'); ` +
    `(ConvertFrom-WslDistroListOutput -lines $lines) -join '|'`,
  ], { encoding: 'utf8' });
  assert.equal(parseRes.status, 0, parseRes.stdout + parseRes.stderr);
  assert.equal(parseRes.stdout.trim(), 'Ubuntu-24.04|Debian');

  // Verify reparse-point ancestor (junction on plugins/) is rejected without touching external target
  const outsideDir = join(root, 'outside-target');
  const outsidePlugin = join(outsideDir, 'agy-prism-ui');
  mkdirSync(outsidePlugin, { recursive: true });
  writeFileSync(join(outsidePlugin, 'plugin.json'), '{"id":"agy-prism-ui","version":"1.0.0"}');
  writeFileSync(join(outsidePlugin, 'keep.txt'), 'must-not-be-deleted');
  const linkConfigDir = join(fakeWslShare, 'Debian', 'home', 'bob', '.gemini', 'config');
  mkdirSync(linkConfigDir, { recursive: true });
  const linkPlugins = join(linkConfigDir, 'plugins');
  const mklink = spawnSync('cmd.exe', ['/c', 'mklink', '/J', linkPlugins, outsideDir], { encoding: 'utf8' });
  assert.equal(mklink.status, 0, mklink.stdout + mklink.stderr);
  runSync('install');
  assert.equal(readFileSync(join(outsidePlugin, 'keep.txt'), 'utf8'), 'must-not-be-deleted', 'linked ancestor must never be mirrored');
  runSync('uninstall');
  assert.equal(existsSync(join(outsidePlugin, 'keep.txt')), true, 'linked ancestor must never be recursively deleted');
});
