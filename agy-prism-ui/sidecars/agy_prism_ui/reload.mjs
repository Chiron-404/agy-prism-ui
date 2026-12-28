import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const WATCHED_EXT_RE = /\.(mjs|js|json|html|css)$/;
const MAX_WATCH_DEPTH = 5;

function collectWatchedFiles(dir, depth = 0, out = []) {
  if (depth > MAX_WATCH_DEPTH) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectWatchedFiles(full, depth + 1, out);
    } else if (entry.isFile() && WATCHED_EXT_RE.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

// Installed files only. The installer holds this marker while copying a batch.
export function startSelfReloadWatcher(directory, onChanged, { pollMs = 1000, settleMs = 1500 } = {}) {
  const pluginDirectory = resolve(directory, '../..');
  const snapshot = () => {
    try {
      if (existsSync(join(pluginDirectory, '.update-in-progress'))) return null;
      const files = collectWatchedFiles(directory).sort();
      return JSON.stringify([...files, join(pluginDirectory, 'plugin.json')].map(file => {
        const stat = statSync(file);
        return [file, stat.mtimeMs, stat.size];
      }));
    } catch {
      // An install/uninstall may temporarily remove the directory or manifest.
      return null;
    }
  };
  let baseline = snapshot();
  const startedUnavailable = baseline === null;
  let pending = null;
  let changedAt = 0;
  const timer = setInterval(() => {
    const current = snapshot();
    if (current === null || current === baseline) { pending = null; return; }
    if (baseline === null && !startedUnavailable) { baseline = current; return; }
    if (current !== pending) { pending = current; changedAt = Date.now(); return; }
    if (Date.now() - changedAt < settleMs) return;
    clearInterval(timer);
    onChanged();
  }, pollMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
